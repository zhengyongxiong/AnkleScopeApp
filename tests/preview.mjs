import { startSample } from './utils.mjs';
import { setup, click, wait, layout, sel, QA } from './utils.mjs';
const app = await setup();
const { make, login, link, snap, code } = app;
try {
  const p = await make(390, 844),
    d = await make(1280, 890, true);
  await snap(p, 'phone');
  await layout(p, 'Phone');
  await snap(d, 'login');
  await login(d);
  await snap(d, 'home');
  await layout(d, 'Dashboard');
  const pin = await code(d);
  await link(p, pin, true);
  await snap(p, 'paired');
  await startSample(p);
  await p.waitForTimeout(4400);
  await snap(p, 'recording');
  await layout(p, 'during');
  await snap(d, 'watch');
  await layout(d, 'live');
  await click(p, 'lang');
  await snap(p, 'english');
  await click(p, 'finish');
  await wait(p, 'raw');
  await snap(p, 'report', true);
  await d.locator(sel('desk-row')).first().waitFor({ timeout: 6500 });
  await snap(d, 'logged', true);
  await click(d, 'desk-row');
  await snap(d, 'therapist-report');
  await d.pdf({ path: QA + '/desk.pdf', preferCSSPageSize: true, printBackground: true });
  await p.pdf({ path: QA + '/phone.pdf', preferCSSPageSize: true, printBackground: true });
  console.log('printed PDFs');
  await d.locator('.report .back').click();
  console.log('closed desk');
  await click(p, 'history');
  await snap(p, 'history', true);
  for (const [w, h] of [
    [320, 568],
    [360, 740],
    [375, 667],
    [412, 915],
    [480, 800],
  ]) {
    const other = await make(w, h);
    await other.waitForTimeout(350);
    await snap(other, 'p' + w, true);
    await layout(other, 'p' + w);
    await click(other, 'lang');
    await layout(other, 'en' + w);
    await other.context().close();
  }
} catch (e) {
  for (const [i, c] of app.browser.contexts().entries()) {
    const p = c.pages()[0];
    if (p)
      try {
        console.log('visible', i, (await p.locator('body').innerText()).slice(0, 390));
        await snap(p, 'problem-' + i);
      } catch {}
  }
  throw e;
} finally {
  await app.close();
}
