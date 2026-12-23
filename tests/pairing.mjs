import { startSample } from './utils.mjs';
import { setup, click, layout, wait, sel, text, QA } from './utils.mjs';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
const a = await setup(),
  { login, make, snap } = a;
try {
  const d = await make(1270, 930, true);
  await login(d);
  await click(d, 'invite');
  await d.locator(sel('alias')).fill('R4 · 08');
  await click(d, 'generate');
  const code = (await text(d, 'invitation')).replace(/\s/g, '');
  const file = join(QA, 'qr.png');
  await d.locator(sel('qr')).screenshot({ path: file });
  const url = execFileSync(
    'python3',
    [
      '-c',
      'import cv2,sys; print(cv2.QRCodeDetector().detectAndDecode(cv2.imread(sys.argv[1]))[0])',
      file,
    ],
    { encoding: 'utf8' },
  ).trim();
  const u = new URL(url);
  assert.equal(u.hostname, 'localhost');
  assert.equal(u.hash, '#pair=' + code);
  assert.equal(u.search, '?mode=device');
  const p = await make(375, 740);
  await p.goto(url);
  await wait(p, 'consent');
  assert.equal(await p.locator(sel('code')).inputValue(), code);
  assert.equal(new URL(p.url()).hash, '');
  assert.equal(await p.locator(sel('consent')).isChecked(), false);
  assert.ok(await p.locator(sel('pair-submit')).isDisabled());
  await p.locator(sel('consent')).check();
  await click(p, 'pair-submit');
  await wait(p, 'unlink');
  await click(d, 'invite-done');
  await d.getByText('已绑定', { exact: true }).first().waitFor();
  await snap(p, 'account-paired');
  await click(p, 'lang');
  await p.goto(url);
  await p.locator('dialog').waitFor();
  assert.match(await p.locator('dialog').innerText(), /Already paired/);
  await click(p, 'close');
  await click(p, 'train');
  await startSample(p);
  await p.waitForTimeout(730);
  await click(p, 'finish');
  await wait(d, 'desk-row');
  for (const w of [1340, 966, 792, 680, 412, 375, 320]) {
    await d.setViewportSize({ width: w, height: 830 });
    if (w <= 760 && (await d.locator('.people').isVisible())) await click(d, 'person');
    await d.waitForTimeout(250);
    await layout(d, 'Therapist ' + w);
    await click(d, 'lang');
    await d.waitForTimeout(250);
    await layout(d, 'Other language ' + w);
    await snap(d, 'customer-' + w);
  }
  console.log(
    'PASS QR pixels decoded, browser opened exact link, explicit opt-in, fragment removed, cross-origin loopback phone and workspace, narrow layouts.',
  );
} finally {
  await a.close();
}
