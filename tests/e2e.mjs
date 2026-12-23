import { startSample } from './utils.mjs';
import { setup, click, layout, wait, sel, text, QA } from './utils.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
const a = await setup(),
  { make, snap, login, code, link } = a;
const waitCount = (p, n) =>
  p.waitForFunction((n) => document.querySelectorAll('[data-test=desk-row]').length === n, n, {
    timeout: 8000,
  });
const hasText = async (p, label) =>
  p.getByText(label, { exact: true }).first().waitFor({ timeout: 8000 });
async function csv(p, test, expected) {
  const wait = p.waitForEvent('download');
  await click(p, test);
  const file = await wait;
  const body = readFileSync(await file.path(), 'utf8');
  assert.match(body, expected);
  assert.ok(body.split('\r\n').length > 6);
  return body;
}
async function appCheck(p) {
  await p.evaluate(() => navigator.serviceWorker.ready);
  const current = await p.evaluate(async () => {
    const manifest = await (await fetch(document.querySelector('link[rel=manifest]').href)).json();
    const assets = (await caches.keys()).filter((k) => k.startsWith('as-r4-'));
    const files = (await (await caches.open(assets[0])).keys()).map((req) => new URL(req.url).pathname);
    return { standalone: manifest.display, files, control: !!navigator.serviceWorker.controller };
  });
  assert.equal(current.standalone, 'standalone');
  assert.equal(
    current.files.some((f) => f.includes('/api')),
    false,
  );
  for (const file of [
    '/index.html',
    '/orbit-sync.js',
    '/orbit-sync.css',
    '/heel.bin',
    '/icon192.png',
    '/maskable.png',
  ])
    assert.ok(current.files.includes(file));
  await p.waitForFunction(() => !!navigator.serviceWorker.controller);
}
try {
  const p = await make(393, 852),
    d = await make(1350, 960, true);
  await appCheck(p);
  await login(d);
  await startSample(p);
  await p.waitForTimeout(680);
  await click(p, 'finish');
  await wait(p, 'raw');
  await hasText(p, '仅本机');
  await click(p, 'train');
  const pin = await code(d, 'Team 07');
  await link(p, pin);
  await p.locator(sel('sync-state')).getByText('已绑定').waitFor();
  await startSample(p);
  await p.waitForTimeout(1700);
  await d.locator('.availability.live').waitFor();
  assert.match(await d.locator('.personData').innerText(), /模拟记录/);
  await p.waitForFunction(() => document.querySelector('[data-test=avg]').innerText.includes('0.92'));
  await click(p, 'lang');
  await hasText(p, 'Pause');
  await click(p, 'pause');
  const t = await text(p, 'elapsed');
  await p.waitForTimeout(1220);
  assert.equal(await text(p, 'elapsed'), t);
  await click(p, 'resume');
  await p.waitForTimeout(1100);
  await click(p, 'finish');
  await wait(p, 'raw');
  await hasText(p, 'Synced');
  await waitCount(d, 1);
  assert.equal(await text(p, 'hits'), '1');
  assert.match(await text(p, 'avg'), /0.92/);
  assert.equal(await text(p, 'elapsed'), await text(d, 'elapsed'));
  const s1 = await csv(p, 'raw', /elapsed_ms/);
  await click(d, 'lang');
  await click(d, 'desk-row');
  await wait(d, 'raw');
  const copy = await csv(d, 'raw', /right_deg/);
  assert.equal(s1, copy, 'The phone and dashboard must expose identical raw records.');
  const pdf = await d.pdf({
    path: join(QA, 'QA-EN.pdf'),
    preferCSSPageSize: true,
    printBackground: true,
  });
  assert.ok(pdf.length > 30000);
  await d.locator('.report .back').click();
  await click(p, 'history');
  await click(p, 'seg-ble');
  assert.equal(await p.locator(sel('record')).count(), 0);
  await click(p, 'seg-demo');
  assert.equal(await p.locator(sel('record')).count(), 2);
  await click(p, 'seg-hits');
  await snap(p, 'progress');
  console.log(
    'PASS both roles linked, local pre-consent data stayed private, CSV bytes identical, PDF, pause, progress, language',
  );
  await click(p, 'train');
  await p.context().setOffline(true);
  await p.reload();
  await wait(p, 'connect');
  await hasText(p, 'Offline');
  assert.equal(await p.locator('html').getAttribute('lang'), 'en');
  await startSample(p);
  await p.waitForTimeout(3720);
  await click(p, 'finish');
  await hasText(p, 'Pending');
  await waitCount(d, 1);
  await p.reload();
  await click(p, 'history');
  await click(p, 'seg-demo');
  await hasText(p, 'Pending');
  await snap(p, 'offline');
  await p.context().setOffline(false);
  await waitCount(d, 2);
  await p.waitForFunction(() => document.querySelectorAll('.syncLabel.sent').length === 2);
  await click(p, 'account');
  await click(p, 'retry');
  await click(p, 'retry');
  await p.waitForTimeout(1550);
  await waitCount(d, 2);
  await click(p, 'train');
  await click(p, 'lang');
  await startSample(p);
  await p.waitForTimeout(2600);
  await p.reload();
  await click(p, 'history');
  await click(p, 'seg-demo');
  await hasText(p, '草稿');
  await click(p, 'record');
  await p.getByText('保存已恢复的训练').click();
  await waitCount(d, 3);
  await hasText(p, '已同步');
  await appCheck(p);
  console.log(
    'PASS offline app shell, durable queue, reconnect exactly once, interrupted session rescue, cache excludes API',
  );
  await click(d, 'lang');
  await click(p, 'train');
  await startSample(p);
  await p.waitForTimeout(11300);
  await snap(p, 'demo-zh');
  await snap(d, 'console-zh');
  await click(d, 'lang');
  await click(p, 'lang');
  await snap(p, 'demo-en');
  await snap(d, 'console-en');
  await click(d, 'live');
  await d.locator('.availability.live').waitFor();
  await click(p, 'finish');
  await click(d, 'all');
  await waitCount(d, 4);
  await click(p, 'history');
  await snap(p, 'history-en');
  await click(p, 'lang');
  await snap(p, 'history-zh');
  await click(d, 'lang');
  await click(d, 'desk-row');
  await snap(d, 'desk-zh-report');
  await d.locator('.report .back').click();
  await click(d, 'manage');
  await click(d, 'revoke');
  await click(d, 'confirm-manage');
  await click(p, 'account');
  await click(p, 'retry');
  await wait(p, 'pair');
  await click(p, 'train');
  await startSample(p);
  await p.waitForTimeout(700);
  await click(p, 'finish');
  await hasText(p, '仅本机');
  await waitCount(d, 4);
  const pin2 = await code(d, 'Test R4');
  await click(p, 'train');
  await link(p, pin2);
  await click(p, 'account');
  await hasText(p, 'Test R4');
  await click(p, 'unlink');
  await click(p, 'confirm-unlink');
  await wait(p, 'pair');
  await click(d, 'logout');
  await wait(d, 'password');
  assert.deepEqual(a.unexpected, []);
  assert.deepEqual(
    a.messages.filter((s) => s.startsWith('error') && !s.includes('ERR_INTERNET_DISCONNECTED')),
    [],
  );
  console.log('PASS live monitoring, revocation, no backfill to new user, unlink, clinician logout');
} catch (e) {
  for (const [i, c] of a.browser.contexts().entries()) {
    const p = c.pages()[0];
    if (p)
      try {
        console.log(i, (await p.locator('body').innerText()).slice(0, 600));
        await snap(p, 'fail-' + i);
      } catch {}
  }
  throw e;
} finally {
  await a.close();
}
