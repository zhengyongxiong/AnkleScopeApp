import { startSample } from './utils.mjs';
import { setup, click, layout, wait, sel, text, QA } from './utils.mjs';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { frameBytes, decode } from '../shared/telemetry.mjs';
import { analyze } from '../shared/telemetry.mjs';
const a = await setup(),
  { make, snap } = a;
try {
  const p = await make(375, 740),
    d = await make(1220, 960, true);
  await a.login(d);
  await a.link(p, await a.code(d, 'Lab 04'));
  // Exercise the same browser event listener as a GATT peripheral, with timing
  // and frame-loss faults not controllable through Chromium's native CDP adapter.
  await p.evaluate(() => {
    window.injectPeripheral = ({ id = 'R4-1', fault } = {}) => {
      class Device extends EventTarget {
        constructor() {
          super();
          this.id = id;
          this.name = 'AnkleScope R4';
          this.c = new EventTarget();
          this.c.properties = { notify: true };
          this.c.startNotifications = async () => this.c;
          this.gatt = {
            connected: false,
            connect: async () => {
              this.gatt.connected = true;
              if (fault === 'noService') throw new DOMException('No service', 'NotFoundError');
              return { getPrimaryService: async () => ({ getCharacteristic: async () => this.c }) };
            },
            disconnect: () => {
              this.gatt.connected = false;
              this.dispatchEvent(new Event('gattserverdisconnected'));
            },
          };
        }
        send(list) {
          for (const bytes of list) {
            this.c.value = new DataView(Uint8Array.from(bytes).buffer);
            this.c.dispatchEvent(new Event('characteristicvaluechanged'));
          }
        }
      }
      window.dev = new Device();
      Object.defineProperty(navigator, 'bluetooth', {
        configurable: true,
        value: { requestDevice: async () => window.dev },
      });
    };
  });
  const connect = async (id = 'R4-1', reconnect = false) => {
    await p.evaluate((id) => window.injectPeripheral({ id }), id);
    await click(p, reconnect ? 'reconnect' : 'connect');
    await p.getByText('等待数据', { exact: true }).waitFor();
  };
  const send = async (list) => p.evaluate((list) => dev.send(list), list);
  const bytes = (n, f = 6, right = 2.4, front = -1.5) =>
    Array.from(new Uint8Array(frameBytes(n, n * 40, right, front, f, 81).buffer));
  await connect();
  await send([[2, 8]]);
  await p.getByText(/数据格式与/).waitFor();
  assert.equal(await p.locator(sel('start')).count(), 0);
  await connect();
  await send([bytes(0, 0)]);
  await p.getByText(/设备未就绪/).waitFor();
  await connect();
  await send([bytes(0, 14)]);
  await p.getByText(/来源标记/).waitFor();
  await connect();
  await send([bytes(0, 2)]);
  await p.getByText(/未接入触点/).waitFor();
  await click(p, 'start');
  await wait(p, 'pause');
  // model true packet arrival over 2 blocks using 510 10ms samples.
  let seq = 0;
  const frames = Array.from({ length: 521 }, (_, i) =>
    Array.from(new Uint8Array(frameBytes(++seq, 40 + i * 10, Math.sin(i / 40) * 4, 1.2, 2).buffer)),
  );
  for (let k = 0; k < frames.length; k += 50) {
    await send(frames.slice(k, k + 50));
    if (k === 100) await send([frames[98], frames[99]]);
    await p.waitForTimeout(475);
  }
  assert.equal(await text(p, 'hits'), '—');
  assert.equal(await text(p, 'avg'), '—');
  await wait(p, 'reconnect');
  await p.getByText(/已停止计时/).waitFor();
  const duration = await text(p, 'elapsed');
  await connect('R4-2', true);
  await send([bytes(0, 2)]);
  await p.getByText(/请选择开始/).waitFor();
  assert.equal(await text(p, 'elapsed'), duration);
  await connect('R4-1', true);
  await send([bytes(0)]);
  await click(p, 'resume');
  const next = [1, 2, 3, 4, 5, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25];
  await send(next.map((n) => bytes(n, n >= 11 && n < 14 ? 7 : 6, n < 16 ? 4 : 0, 0)));
  await p.waitForTimeout(150);
  await click(p, 'finish');
  await wait(p, 'raw');
  await wait(d, 'desk-row');
  assert.equal(await text(p, 'hits'), '1');
  assert.equal(await text(p, 'elapsed'), await text(d, 'elapsed'));
  const download = p.waitForEvent('download');
  await click(p, 'raw');
  const file = await download;
  const csv = readFileSync(await file.path(), 'utf8');
  assert.equal(csv.split('\r\n').length, 521 + next.length + 1);
  assert.match(await p.locator('.stats').innerText(), /2 \/ 1/);
  await p.reload();
  await click(p, 'history');
  await click(p, 'record');
  await wait(p, 'raw');
  assert.match(await p.locator('.stats').innerText(), /544/);
  assert.equal(await text(p, 'hits'), '1');
  console.log(
    'PASS streaming fault injection, no false success on malformed bytes, invalid IMU or demo bit, no sensor count without switch, stale auto-pause, BLE device identity on resume, duplicates, loss, 544 frames across 3 blocks, both roles agree',
  );
  await click(p, 'train');
  await startSample(p);
  await wait(p, 'pause');
  const other = await p.context().newPage();
  await other.goto(a.backend.origin + "/?mode=device");
  await startSample(other);
  await other.getByText(/另一个窗口/).waitFor();
  await other.close();
  await p.waitForTimeout(300);
  await p.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await wait(p, 'resume');
  await p.getByText(/页面进入后台/).waitFor();
  await p.evaluate(() => {
    delete document.hidden;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await click(p, 'resume');
  await p.waitForTimeout(1200);
  await click(p, 'finish');
  await wait(p, 'raw');
  console.log('PASS parallel recording refused, visibility change pauses, resume and completion');
} catch (e) {
  for (const [i, c] of a.browser.contexts().entries()) {
    const page = c.pages()[0];
    if (page) console.log(i, (await page.locator('body').innerText()).slice(0, 530));
  }
  throw e;
} finally {
  await a.close();
}
