import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { click, sel, text, wait, layout } from './utils.mjs';

export async function testLinked(root) {
  const b = await chromium.launch({args:['--enable-unsafe-swiftshader']});
  const dir = mkdtempSync(join(tmpdir(),'studio-sync-'));
  const shots = process.env.AS_QA || dir;
  try {
    const desk = await b.newPage({viewport:{width:1440,height:900}});
    const phone = await b.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
    const errors = [];
    for (const p of [desk,phone]) {
      p.setDefaultTimeout(10500);
      p.on('pageerror',e => { errors.push(e.message); console.error(e.message); });
      p.on('request',req => { if(req.url().includes('/api/')) errors.push('api'); });
      p.on('console',m => { if (m.type()==='error') console.log(m.text().replace(/[a-f0-9]{32}/g,'***')); });
    }
    const phase = s => desk.locator('[data-test=remote][data-phase='+s+']').waitFor();
    await desk.goto(root+'/therapist/link');
    await wait(desk,'qr');
    await desk.locator(sel('qr')).screenshot({path:join(dir,'link.png')});
    const link = execFileSync('python3',['-c','import cv2,sys;print(cv2.QRCodeDetector().detectAndDecode(cv2.imread(sys.argv[1]))[0])', join(dir,'link.png')],{encoding:'utf8'}).trim();
    assert.ok(link && link===await desk.locator(sel('room-link')).getAttribute('href'), 'scan');
    assert.equal(await desk.locator('.studioLabel').count(),0);
    await phone.goto(link);
    await phase('idle');
    await layout(phone,'Linked phone');
    console.log('paired');
    const start = Date.now();
    await click(phone,'start');
    await phase('run');
    console.log('start click to desk',Date.now()-start,'ms');
    await desk.waitForFunction(()=>document.querySelector('[data-test=avg]')?.innerText.includes('0.92'));
    await phone.waitForTimeout(2000);
    await click(phone,'pause');
    await phase('paused');
    for(const id of ['elapsed','hits','avg','roll','pitch','angle']) assert.equal(await text(desk,id),await text(phone,id),id);
    await desk.screenshot({path:join(shots,'linked-desk.png')});
    await phone.screenshot({path:join(shots,'linked-phone.png')});
    await click(phone,'resume');
    await phase('run');
    await phone.waitForTimeout(900);
    await click(phone,'finish');
    await phase('done');
    await wait(phone,'raw');
    assert.equal(await desk.locator(sel('desk-row')).count(),7);
    await click(desk,'desk-row');
    await wait(desk,'raw');
    const csv = async p => {
      const dl = p.waitForEvent('download');
      await click(p,'raw');
      return readFileSync(await (await dl).path());
    };
    const [a,other] = await Promise.all([csv(phone),csv(desk)]);
    assert.ok(a.equals(other),'both CSV files match');
    console.log('same CSV bytes',a.length);
    await click(phone,'train');
    await click(phone,'start');
    await phase('run');
    assert.equal(await text(desk,'elapsed'),'00:00');
    await click(phone,'lang');
    await click(desk,'lang');
    await layout(desk,'English');
    await phone.close();
    await phase('waiting');
    await click(desk,'pair-studio');
    await click(desk,'unlink-studio');
    await wait(desk,'playback');
    assert.deepEqual(errors,[]);
    console.log('PASS sync, pause, resume, report, second take, disconnect');
  } finally { await b.close(); }
}
if (process.env.STUDIO_URL) await testLinked(process.env.STUDIO_URL);
