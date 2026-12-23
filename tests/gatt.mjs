// Chromium DevTools virtual peripheral. No substitution for the production Bluetooth API.
import assert from 'node:assert/strict';
import { setup, click, wait, text, sel } from './utils.mjs';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { SERVICE, NOTIFY } from '../shared/telemetry.mjs';
// The board firmware produces these 14-byte notifications from MPU register doubles.
const packets = JSON.parse(execFileSync('python3', ['-B', 'tests/board.py'], {encoding: 'utf8'}));
const app = await setup();
let phone;
try {
  const page = (phone = await app.make(393, 852));
  const desk = await app.make(1320, 940, true);
  await app.login(desk);
  await app.link(page, await app.code(desk, 'R4 Bench'));
  const cdp = await page.context().newCDPSession(page);
  const name = 'AnkleScope R4',
    address = '09:77:67:89:AB:01';
  const bcdp = await app.browser.newBrowserCDPSession();
  const send = (name, params) => bcdp.send('BluetoothEmulation.' + name, params);
  await send('enable', { state: 'powered-on', leSupported: true });
  console.log(
    'navigator.bluetooth and GATT',
    await page.evaluate(() => [!!navigator.bluetooth, typeof BluetoothRemoteGATTCharacteristic]),
  );
  await cdp.send('DeviceAccess.enable');
  await send('simulatePreconnectedPeripheral', {
    address,
    name,
    manufacturerData: [],
    knownServiceUuids: [SERVICE],
  });
  const { serviceId } = await send('addService', { address, serviceUuid: SERVICE });
  const { characteristicId } = await send('addCharacteristic', {
    serviceId,
    characteristicUuid: NOTIFY,
    properties: { read: true, notify: true },
  });
  await send('addDescriptor', {
    characteristicId,
    descriptorUuid: '00002902-0000-1000-8000-00805f9b34fb',
  });
  page.on('console', (msg) => {
    if (msg.text().startsWith('gatt:')) console.log(msg.text());
  });
  let prompts = 0,
    subscribed = 0,
    seq = 0,
    reads = 0;
  const events = [];
  cdp.on('DeviceAccess.deviceRequestPrompted', async (e) => {
    console.log('prompt', e.devices);
    const eligible = e.devices.find((d) => d.name === name || d.id === address);
    if (eligible && !prompts) {
      prompts++;
      await cdp.send('DeviceAccess.selectPrompt', { id: e.id, deviceId: eligible.id });
    }
  });
  bcdp.on('BluetoothEmulation.gattOperationReceived', async ({ address, type }) => {
    console.log('gatt', type);
    events.push(type);
    await send('simulateGATTOperationResponse', { address, type, code: 0 });
  });
  bcdp.on('BluetoothEmulation.characteristicOperationReceived', async ({ type, characteristicId }) => {
    if (type === 'subscribe-to-notifications') subscribed++;
    if (type !== 'read') {
      console.log('char', type);
      events.push(type);
    }
    const response = { type, characteristicId, code: 0 };
    if (type === 'read') {
      reads++;
      response.data = Buffer.from(packets[seq++], 'hex').toString('base64');
    }
    await send('simulateCharacteristicOperationResponse', response);
  });
  // CDP supports notification subscription but has no API to push a notification.
  // Retain the actual native object so CDP reads trigger the standard valuechanged event.
  await page.evaluate(() => {
    const original = BluetoothRemoteGATTCharacteristic.prototype.startNotifications;
    BluetoothRemoteGATTCharacteristic.prototype.startNotifications = async function (...args) {
      const result = await original.apply(this, args).catch((e) => {
        console.log('gatt:', e.toString());
        throw e;
      });
      window.testChr = result;
      return result;
    };
  });
  await click(page, 'connect');
  await page.waitForTimeout(350);

  await page.waitForFunction(() => !!window.testChr, null, { timeout: 5500 });
  assert.equal(subscribed, 1);
  assert.equal(prompts, 1);
  assert.deepEqual(events.slice(0, 3), ['connection', 'discovery', 'subscribe-to-notifications']);
  assert.equal(await page.locator(sel('start')).count(), 0, 'no button until a valid frame arrives');
  const read = () =>
    page.evaluate(async () => {
      await window.testChr.readValue();
    });
  await read();
  await wait(page, 'start');
  await click(page, 'start');
  await wait(page, 'pause');
  for (let i = 1; i < 30; i++) {
    await read();
    await page.waitForTimeout(40);
  }
  assert.equal(await text(page, 'hits'), '1');
  assert.equal((await text(page, 'avg')).replace(/\s/g, ''), '0.20s');
  assert.doesNotMatch(await text(page, 'device'), /%/);
  await app.snap(page, 'cdp-gatt');
  await send('simulateGATTDisconnection', { address });
  await wait(page, 'reconnect');
  const elapsed = await text(page, 'elapsed');
  await page.waitForTimeout(600);
  assert.equal(await text(page, 'elapsed'), elapsed);
  await click(page, 'finish');
  await wait(page, 'raw');
  assert.match(await page.locator('body').innerText(), /设备/);
  await wait(desk, 'desk-row');
  await click(desk, 'desk-row');
  await wait(desk, 'raw');
  const download = async (p) => {
    const event = p.waitForEvent('download');
    await click(p, 'raw');
    return readFileSync(await (await event).path(), 'utf8');
  };
  const csv = await download(page);
  assert.equal(csv, await download(desk));
  const rows = JSON.parse(
    execFileSync(
      'python3',
      ['-B', '-c', 'import csv,json,sys; print(json.dumps(list(csv.reader(sys.stdin))[1:]))'],
      { input: csv, encoding: 'utf8' },
    ),
  );
  assert.equal(rows.length, packets.length - 1); // Frame zero establishes readiness.
  rows.forEach((row, i) => {
    const bytes = Buffer.from(packets[i + 1], 'hex');
    assert.equal(row[1], 'ble');
    assert.equal(+row[5], bytes.readUInt16LE(2));
    assert.equal(+row[6], bytes.readUInt32LE(4));
    assert.equal(+row[7], bytes.readInt16LE(8) / 100);
    assert.equal(+row[8], bytes.readInt16LE(10) / 100);
    assert.equal(+row[11], bytes[1] & 1);
    assert.equal(row[14], '');
    assert.equal(+row[17], bytes[1]);
  });
  assert.deepEqual(rows.map(row => row[13]).filter(Boolean), ['200']);
  console.log(
    'PASS firmware loop, native GATT subscription, reads, contact & return, disconnection, pause, both CSVs match packets',
    JSON.stringify({ prompts, events, reads }),
  );
} catch (e) {
  if (phone) {
    console.log('visible', (await phone.locator('body').innerText()).slice(-300));
    await app.snap(phone, 'cdp-failed');
  }
  throw e;
} finally {
  await app.close();
}
