import assert from 'node:assert/strict';
import { setup, click, text, sel, wait, layout } from './utils.mjs';
const app = await setup();
try {
  const p = await app.browser.newPage({viewport:{width:1440,height:900}});
  p.setDefaultTimeout(6000);
  const calls = [];
  p.on('request', r => { if (r.url().includes('/api/')) calls.push(r.url()); });
  p.on('pageerror', e => app.pageErrors.push(e.message));
  await p.addInitScript(() => {
    window.dbOpened = false;
    indexedDB.open = () => { window.dbOpened = true; throw Error('Unexpected DB access'); };
  });
  await p.goto(app.backend.origin + '/therapist');
  await wait(p, 'playback');
  assert.equal(await p.locator(sel('password')).count(), 0);
  assert.equal(await p.locator(sel('person')).count(), 6);
  assert.equal(await p.locator(sel('desk-row')).count(), 6);
  const start = await text(p,'elapsed');
  await p.waitForFunction(s => document.querySelector('[data-test=elapsed]').innerText !== s, start);
  await click(p,'playback');
  const frozen = await text(p,'angle');
  await p.waitForTimeout(300);
  assert.equal(await text(p,'angle'),frozen);
  await layout(p,'Studio');
  await app.snap(p,'studio');
  await click(p,'replay');
  assert.equal(await text(p,'elapsed'),'00:00');
  await p.waitForFunction(()=>document.querySelector('[data-test=avg]').innerText.includes('0.92'));
  await click(p,'lang');
  await p.locator(sel('person')).nth(1).click();
  assert.equal(await p.locator('h1').innerText(),'Leo Chen');
  for (const w of [1280, 820, 390, 360]) {
    await p.setViewportSize({width:w,height:820});
    await p.waitForTimeout(200);
    await layout(p,'Studio '+w);
    if (w === 390) await app.snap(p,'studio-mobile');
  }
  await click(p,'progress');
  await p.locator('.trend').waitFor();
  await layout(p,'Progress');
  await p.setViewportSize({width:1366,height:860});
  await p.waitForTimeout(300);
  await app.snap(p,'studio-progress');
  await click(p,'desk-row');
  await wait(p,'print');
  const download = p.waitForEvent('download');
  await click(p,'raw');
  assert.match((await download).suggestedFilename(),/^AnkleScope-demo-.*csv$/);
  await p.locator('.reportNav .back').click();
  await wait(p,'desk-row');
  assert.deepEqual(calls,[]);
  assert.equal(await p.evaluate(()=>window.dbOpened),false);
  console.log('PASS public therapist no login or database, playback, bilingual, progress, CSV');
} finally { await app.close(); }
