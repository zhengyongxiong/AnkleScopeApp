import { startSample } from './utils.mjs';
// Capture the real, unmodified pages side by side. Data and server are ephemeral.
import { setup, wait, click, sel, text, QA } from './utils.mjs';
import { join } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const out = join(QA, 'tour');
mkdirSync(out, { recursive: true });
const a = await setup();
const data = {};
const record = (width, height) => ({ recordVideo: { dir: out, size: { width, height } } });
const hold = (ms) => new Promise((ok) => setTimeout(ok, ms));
try {
  const p = await a.make(396, 900, false, record(396, 900));
  const startP = Date.now();
  const d = await a.make(1188, 900, true, record(1188, 900));
  const startD = Date.now();
  const phone = p.video(),
    desk = d.video();
  await a.login(d);
  await click(d, 'invite');
  await d.locator(sel('alias')).fill('R4 · 07');
  await hold(300);
  const begin = Date.now();
  const marks = {};
  const mark = (s) => (marks[s] = +((Date.now() - begin) / 1000).toFixed(2));
  mark('start');
  await hold(1150);
  await click(d, 'generate');
  const pin = (await text(d, 'invitation')).replace(/\s+/g, '');
  await hold(580);
  await click(p, 'account');
  await hold(760);
  await click(p, 'pair');
  await hold(460);
  await p.locator(sel('code')).pressSequentially(pin, { delay: 105 });
  await p.locator(sel('consent')).check();
  await hold(1020);
  await click(p, 'pair-submit');
  await wait(p, 'unlink');
  await click(d, 'invite-done');
  await d.getByText('已绑定', { exact: true }).first().waitFor();
  mark('linked');
  await hold(930);
  await click(p, 'train');
  await hold(850);
  await startSample(p);
  mark('demo');
  await d.locator('.availability.live').waitFor();
  await hold(4700);
  await p.mouse.move(6, 5);
  await d.mouse.move(4, 4);
  await a.snap(p, 'training-zh');
  await a.snap(d, 'live-zh');
  await hold(4600);
  await a.snap(p, 'training2-zh');
  await a.snap(d, 'live2-zh');
  await hold(800);
  mark('language');
  await click(p, 'lang');
  await click(d, 'lang');
  await hold(3870);
  await a.snap(p, 'training-en');
  await a.snap(d, 'live-en');
  await hold(1700);
  await click(p, 'pause');
  mark('pause');
  await hold(650);
  await click(p, 'finish');
  await wait(d, 'desk-row');
  mark('save');
  await click(d, 'desk-row');
  await wait(d, 'raw');
  await hold(1900);
  await click(p, 'lang');
  await click(d, 'lang');
  await hold(2200);
  await a.snap(p, 'training-report');
  await a.snap(d, 'case-report');
  const getFile = p.waitForEvent('download');
  await click(p, 'raw');
  await (await getFile).saveAs(join(out, 'AnkleScope-R4-demo.csv'));
  await p.pdf({
    path: join(out, 'AnkleScope-R4-demo.pdf'),
    preferCSSPageSize: true,
    printBackground: true,
  });
  await d.locator('.report .back').click();
  await click(p, 'train');
  mark('second');
  await hold(650);
  await startSample(p);
  await hold(6400);
  await click(p, 'finish');
  await p.waitForTimeout(650);
  await click(p, 'history');
  await d.waitForFunction(() => document.querySelectorAll('[data-test=desk-row]').length === 2);
  await d.locator('.comparison').scrollIntoViewIfNeeded();
  await hold(950);
  await click(p, 'seg-elapsed');
  await click(d, 'seg-elapsed');
  await hold(1750);
  await click(p, 'seg-hits');
  await click(d, 'seg-hits');
  await hold(2200);
  mark('end');
  await hold(360);
  await Promise.all([p.context().close(), d.context().close()]);
  const pp = await phone.path(),
    dd = await desk.path();
  const vLen = (file) =>
    Number(
      execFileSync(
        'ffprobe',
        ['-v', 'error', '-of', 'default=nw=1:nk=1', '-show_entries', 'format=duration', file],
        { encoding: 'utf8' },
      ).trim(),
    );
  Object.assign(data, { pp, dd, marks, vp: vLen(pp), vd: vLen(dd), times: [startP, startD, begin] });
  writeFileSync(join(out, 'cuts.json'), JSON.stringify(data));
  console.log(data);
} finally {
  await a.close();
}
