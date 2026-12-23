import { testLinked } from './linked.mjs';
import { startSample } from './utils.mjs';
// Run a disposable, local Wrangler instance. No account, public port or remote resources.
import { chromium } from 'playwright';
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createServer } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import { click, sel, wait, text, layout } from './utils.mjs';
import { simulatedFrame } from '../src/demo.mjs';
import { decode } from '../shared/telemetry.mjs';

const dir = mkdtempSync(join(tmpdir(), 'ankle-cf-'));
const shots = process.env.AS_QA || dir;
mkdirSync(shots, { recursive: true });
const key = randomBytes(32).toString('hex');
const rotated = randomBytes(32).toString('hex');
const file = join(dir, 'test.env');
const server = createServer().listen(0, '127.0.0.1');
await once(server, 'listening');
const port = server.address().port;
server.close();
const root = 'http://127.0.0.1:' + port;
let proc, browser, logs = '';
async function start(secret) {
  writeFileSync(file, 'THERAPIST_KEY=' + secret + '\n', { mode: 0o600 });
  const child = spawn(process.execPath, [
    'node_modules/wrangler/bin/wrangler.js', 'dev', '--local', '--ip', '127.0.0.1',
    '--port', String(port), '--inspector-port', '0', '--env-file', file,
    '--persist-to', join(dir, 'state'), '--show-interactive-dev-session=false',
  ], {
    env: { ...process.env, WRANGLER_SEND_METRICS: 'false', WRANGLER_HIDE_BANNER: 'true',
           WRANGLER_LOG_PATH: join(dir,'logs'), CI: 'true' },
    stdio: ['ignore','pipe','pipe'],
    detached: true,
  });
  proc = child;
  for (const stream of [child.stdout,child.stderr]) stream.on('data', (s) => { logs = (logs+s).slice(-3500); });
  for (let i = 0; i < 120 && child.exitCode === null; i++) {
    try {
      const r = await fetch(root + '/');
      if (r.status === 200 && (await r.text()).includes('app.webmanifest')) return;
    } catch {}
    await delay(200);
  }
  throw Error('Local Worker failed to start');
}
async function stop() {
  if (!proc || proc.exitCode !== null || proc.signalCode) return;
  const exit = once(proc,'exit');
  process.kill(-proc.pid,'SIGTERM');
  await exit;
  await delay(250);
}
const client = () => {
  let cookie;
  return async (url, body, expected=200) => {
    const resp = await fetch(root+'/api/'+url,{
      method:body ? 'POST':'GET',
      headers:{'Content-Type':'application/json', 'X-AnkleScope':'1', Origin:root, ...(cookie?{cookie}:{})},
      body:body ? JSON.stringify(body) : undefined
    });
    const data = await resp.json();
    assert.equal(resp.status, expected, url+' returned '+resp.status+' '+(data.error||''));
    assert.equal(resp.headers.get('cache-control'), 'no-store');
    if (resp.headers.has('set-cookie')) {
      const token=resp.headers.get('set-cookie');
      assert.match(token, /HttpOnly.*SameSite=Strict.*Secure/);
      cookie=token.split(';')[0];
    }
    return data;
  };
};
const scan = (image) => execFileSync('python3', [
  '-c','import cv2,sys;print(cv2.QRCodeDetector().detectAndDecode(cv2.imread(sys.argv[1]))[0])',image
],{encoding:'utf8'}).trim();

try {
  await start('');
  await client()('t/me',null,503);
  await testLinked(root);
  await stop();
  await start(key);
  for (const route of ['/','/qr','/qr/','/therapist','/therapist/','/index.html','/orbit-sync.js','/sw.js','/heel.bin']) {
    const r = await fetch(root+route,{redirect:'manual'});
    assert.equal(r.status, 200, route);
    assert.equal(r.headers.get('x-frame-options'),'DENY');
    if (route === '/heel.bin') assert.deepEqual(Buffer.from(await r.arrayBuffer()),readFileSync('public/heel.bin'));
  }
  for (const path of ['/.private/therapist.txt','/.dev.vars','/server/worker.mjs','/wrangler.jsonc']) {
    assert.equal((await fetch(root+path)).status,404);
  }
  const stranger=client(), clinician=client(), participant=client();
  await stranger('t/users',null,401);
  await stranger('t/login',{secret:'invalid'},401);
  await stranger('t/login',{secret:'invalid'.repeat(1000)},413);
  await clinician('t/login',{secret:key});
  const invite=await clinician('t/invite',{alias:'CF Bench'});
  const {linked}=await participant('p/link',{code:invite.code,consent:true});
  await stranger('p/link',{code:invite.code,consent:true},400);
  const id=randomUUID(), rec={
    owner:linked.binding, started:Date.now()-1800000, finished:Date.now(), id, source:'demo',side:'R',
    rows:Array.from({length:45000},(_,n)=>decode(simulatedFrame(n))),
  };
  assert.equal((await participant('p/sessions',rec)).metrics.count,45000);
  await stop();
  await start(key);
  assert.equal((await clinician('t/session/'+id)).rows.length,45000);
  assert.equal((await participant('p/sessions',rec)).duplicate,true);
  await clinician('t/delete',{id:linked.id});
  await clinician('t/session/'+id,null,404);
  await participant('p/sessions',rec,401);
  await stop();
  await start(rotated);
  await clinician('t/users',null,401);
  await stranger('t/login',{secret:key},401);
  console.log('PASS Workerd assets, missing secret, cookies, one-use binding, 45k frames, SQLite restart, duplicate, revoke and delete');
  browser = await chromium.launch({args:['--enable-unsafe-swiftshader']});
  const desk=await browser.newPage({viewport:{width:1240,height:900}});
  const phone=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const errors = [];
  for(const p of [desk,phone]) {
    p.on('pageerror',e=>errors.push(e.message));
    p.setDefaultTimeout(8500);
  }
  await desk.goto(root+'/qr?test=1#debug');
  await wait(desk,'qr');
  await desk.evaluate(()=>navigator.serviceWorker.ready);
  await layout(desk,'Public QR');
  await desk.screenshot({path:join(shots,'qr-page.png')});
  const download=desk.waitForEvent('download');
  await click(desk,'save-qr');
  const image=await download;
  const svg=readFileSync(await image.path(),'utf8');
  assert(!svg.includes('secret') && !svg.includes('pair='));
  const rendered = await browser.newPage();
  await rendered.setContent(svg);
  await rendered.locator('svg').screenshot({path:join(dir,'exported-qr.png')});
  await rendered.close();
  await desk.locator(sel('qr')).screenshot({path:join(dir,'entry.png')});
  const entry = scan(join(dir,'entry.png'));
  assert.equal(entry,'http://localhost:'+port+'/orbit');
  assert.equal(scan(join(dir,'exported-qr.png')),entry);
  // Closed-loop test of the HTTPS hostname logic, with no public service or DNS.
  const publicPage = await browser.newPage({serviceWorkers:'block'});
  await publicPage.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.hostname !== 'r4.example.test') return route.abort();
    const response = await fetch(root+url.pathname);
    await route.fulfill({status:response.status,contentType:response.headers.get('Content-Type'),
      body:Buffer.from(await response.arrayBuffer())});
  });
  await publicPage.goto('https://r4.example.test/qr?user=ignore#pair=12345678');
  await publicPage.locator(sel('qr')).screenshot({path:join(dir,'public-qr.png')});
  assert.equal(scan(join(dir,'public-qr.png')), 'https://r4.example.test/orbit');
  assert.doesNotMatch(await publicPage.locator('body').innerText(), /localhost|USB|12345678/);
  await publicPage.close();
  await phone.goto(entry);
  await wait(phone,'connect');
  assert.equal(await phone.locator(sel('consent')).count(),0);
  await phone.goto(root+'/qr');
  await click(phone,'lang');
  await layout(phone,'Mobile QR English');
  await phone.screenshot({path:join(shots,'qr-mobile.png')});
  await desk.goto(root+'/therapist?mode=clinic');
  await desk.locator(sel('password')).fill(rotated);
  await click(desk,'login');
  await click(desk,'invite');
  await desk.locator(sel('alias')).fill('Test 08');
  await click(desk,'generate');
  await desk.locator(sel('qr')).screenshot({path:join(dir,'invitation.png')});
  const link=scan(join(dir,'invitation.png'));
  assert(link.startsWith(new URL(entry).origin+'/?mode=device#pair='));
  await phone.goto(link);
  await wait(phone,'consent');
  assert.equal(await phone.locator(sel('consent')).isChecked(),false);
  await phone.locator(sel('consent')).check();
  await click(phone,'pair-submit');
  await wait(phone,'unlink');
  await click(desk,'invite-done');
  await click(phone,'train');
  await startSample(phone);
  await desk.locator('.availability.live').waitFor();
  await desk.waitForFunction(()=>document.querySelector('[data-test=avg]')?.innerText.includes('0.92'),null,{timeout:12000});
  await click(phone,'finish');
  await wait(desk,'desk-row');
  await wait(phone,'raw');
  assert.equal(await text(phone,'hits'),await text(desk,'hits'));
  assert.equal(await text(phone,'avg'),await text(desk,'avg'));
  assert.deepEqual(errors,[]);
  console.log('PASS public QR, local scan and consent, two Chromium profiles, live, finish and metrics');
} catch (e) {
  console.error(logs.replaceAll(key,'[hidden]').replaceAll(rotated,'[hidden]').replace(/THERAPIST_KEY[^\n]+/g,'[hidden]'));
  throw e;
} finally {
  await browser?.close();
  await stop();
}
