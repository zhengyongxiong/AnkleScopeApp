import { chromium } from 'playwright';
import { launch } from '../server/start.mjs';
import { tmpdir } from 'node:os';
import { mkdtempSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
export const QA = process.env.AS_QA || join(tmpdir(), 'AnkleScope-QA');
export const sel = (k) => '[data-test="' + k + '"]';
export const click = (page, key) => page.locator(sel(key)).first().click();
export async function startSample(page) {
  await click(page, 'device');
  await click(page, 'sample-session');
}
export const text = (p, k) => p.locator(sel(k)).first().innerText();
export const wait = (p, k) => p.locator(sel(k)).first().waitFor({ state: 'visible' });
export async function setup(options = {}) {
  mkdirSync(QA, { recursive: true, mode: 0o700 });
  const dir = mkdtempSync(join(tmpdir(), 'asr4-e2e-'));
  const backend = await launch({ port: 0, dir });
  let browser;
  try {
    browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', ...(options.args || [])] });
  } catch (e) {
    backend.server.close();
    throw e;
  }
  const messages = [],
    failures = [],
    pageErrors = [],
    unexpected = [];
  const snap = async (p, name, fullPage = false) =>
    p.screenshot({ path: join(QA, name + '.png'), fullPage, animations: 'disabled' });
  async function make(width = 390, height = 844, desk = false, opts = {}) {
    const context = await browser.newContext({
      viewport: { width, height },
      isMobile: !desk,
      hasTouch: !desk,
      locale: 'zh-CN',
      ...opts,
    });
    const p = await context.newPage();
    p.setDefaultTimeout(6500);
    p.on('crash', () => console.error('CRASH', p.url()));
    p.on('console', (msg) => {
      if (['error', 'warning'].includes(msg.type()))
        messages.push(msg.type() + ' ' + msg.text().slice(0, 190));
    });
    p.on('requestfailed', (req) =>
      failures.push([new URL(req.url()).pathname, req.failure()?.errorText]),
    );
    p.on('response', (res) => {
      if (res.status() >= 400) unexpected.push([new URL(res.url()).pathname, res.status()]);
    });
    p.on('pageerror', (e) => {
      pageErrors.push(e.message);
      console.error('page error', e.message);
    });
    const path = desk ? '/therapist?mode=clinic' : options.showcase ? '/' : '/?mode=device';
    const r = await p.goto(backend.origin + path);
    assert.equal(r.status(), 200);
    assert.equal(p.url(), backend.origin + path);
    await p.getByText('AnkleScope', { exact: true }).first().waitFor();
    await p.waitForFunction(() => document.title.includes('AnkleScope / '));
    assert.equal(await p.locator('vite-error-overlay,nextjs-portal').count(), 0);
    assert.ok((await p.locator('body').innerText()).length > 12);
    return p;
  }
  const login = async (p) => {
    await p.locator(sel('password')).fill(readFileSync(backend.auth.file, 'utf8').trim());
    await click(p, 'login');
    await wait(p, 'invite');
  };
  const code = async (p, name = '队员 07') => {
    await click(p, 'invite');
    await p.locator(sel('alias')).fill(name);
    await click(p, 'generate');
    const code = (await text(p, 'invitation')).replace(/\s/g, '');
    assert.ok(/^\d{8}$/.test(code));
    await click(p, 'invite-done');
    return code;
  };
  const link = async (p, code, shot = false) => {
    await click(p, 'account');
    await click(p, 'pair');
    await p.locator(sel('code')).fill(code);
    assert.ok(await p.locator(sel('pair-submit')).isDisabled());
    await p.locator(sel('consent')).check();
    if (shot) await snap(p, 'pair');
    await click(p, 'pair-submit');
    await wait(p, 'unlink');
    await click(p, 'train');
  };
  const close = async () => {
    console.log(
      'QA directory',
      QA,
      'Console',
      messages.slice(0, 4),
      'HTTP',
      unexpected.slice(0, 4),
      'unhandled',
      pageErrors,
    );
    await browser.close();
    backend.server.closeAllConnections();
    await new Promise((r) => backend.server.close(r));
    assert.deepEqual(pageErrors, []);
  };
  return {
    make,
    browser,
    backend,
    snap,
    login,
    code,
    link,
    close,
    messages,
    failures,
    pageErrors,
    unexpected,
  };
}
export async function layout(p, label) {
  const result = await p.evaluate(() => ({
    width: innerWidth,
    height: innerHeight,
    body: document.body.scrollWidth,
    overflow: document.documentElement.scrollWidth - innerWidth,
    scroll: document.documentElement.scrollHeight - innerHeight,
    title: document.title,
    lang: document.documentElement.lang,
    clipped: [...document.querySelectorAll('button,h1,h2,nav,main,.word')]
      .filter((el) => el.clientWidth && el.scrollWidth > el.clientWidth + 2)
      .map((el) => el.innerText.slice(0, 30)),
  }));
  console.log(label, JSON.stringify(result));
  assert.ok(result.overflow <= 1);
  assert.deepEqual(result.clipped, []);
}
