import assert from 'node:assert/strict';
import {setup,sel,click,text,wait,layout} from './utils.mjs';
const app=await setup({showcase:true});
const attempts=[];
try {
  for(const lang of ['en','zh']) {
    const p=await app.make(396,880);
    const c=p.context();
    p.on('request',r=>{if(r.url().includes('/api/')) attempts.push('api')});
    await p.addInitScript(()=>{
      window.attempts=[];
      Object.defineProperty(navigator,'bluetooth',{value:{requestDevice(){window.attempts.push('bluetooth');throw Error()}}});
      indexedDB.open=()=>{window.attempts.push('indexedDB');throw Error()};
    });
    if(lang==="en") await p.goto(new URL("/orbit",p.url()).href);
    else await p.reload();
    await wait(p,'connect');
    if(lang==='en')await click(p,'lang');
    await p.waitForTimeout(550);
    assert.equal(await p.locator(sel('demo')).count(),0);
    assert.equal((await text(p,'device')).trim(),'Orbit R4-01');
    await layout(p,lang);
    await app.snap(p,'orbit-'+lang);
    await click(p,'connect');
    await wait(p,'pause');
    assert.equal((await text(p,'device')).trim(),'Orbit R4-01');
    await p.waitForTimeout(1870);
    await app.snap(p,'motion-'+lang);
    await p.waitForFunction(()=>document.querySelector('[data-test=avg]').innerText.includes('0.92'));
    await click(p,'pause');await click(p,'resume');
    await click(p,'finish');await wait(p,'raw');
    assert.equal(await text(p,'hits'),'1');
    await click(p,'back');await click(p,'record');await wait(p,'raw');
    assert.deepEqual(await p.evaluate(()=>window.attempts),[]);
    await p.reload();await click(p,'history');
    assert.equal(await p.locator(sel('record')).count(),0);
    await c.close();
  }
  assert.deepEqual(attempts,[]);
  console.log('PASS bilingual public simulation, one tap, no BLE, IndexedDB or API, temporary reports cleared on reload');
} finally {await app.close()}
