import assert from 'node:assert/strict';
import { setup, wait } from './utils.mjs';
const app = await setup();
try {
  const phone = await app.make(412, 892);
  await phone.evaluate(() => navigator.serviceWorker.ready);
  await phone.waitForFunction(() => !!navigator.serviceWorker.controller);
  await wait(phone, 'connect');
  const session = await phone.context().newCDPSession(phone);
  const res = await session.send('Page.getAppManifest');
  console.log('Manifest', res.url, 'errors', res.errors);
  assert.equal(res.errors.length, 0);
  const { installabilityErrors } = await session.send('Page.getInstallabilityErrors');
  console.log('Installability', installabilityErrors);
  assert.equal(installabilityErrors.length, 0);
  const checks = await phone.evaluate(async () => {
    const manifest = await (await fetch('/app.webmanifest')).json();
    return Promise.all(
      manifest.icons.map(async (i) => {
        const img = new Image();
        img.src = i.src;
        await img.decode();
        return i.sizes === img.width + 'x' + img.height;
      }),
    );
  });
  assert.deepEqual(checks, [true, true, true]);
  console.log('PASS Chromium installability, service worker and decoded icons.');
} finally {
  await app.close();
}
