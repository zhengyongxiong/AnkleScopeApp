import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';
const browser = await chromium.launch();
const page = await browser.newPage();
for (const [file, w, s] of [
  ['icon192', 192, 0.84],
  ['icon512', 512, 0.84],
  ['maskable', 512, 0.71],
]) {
  const png = await page.evaluate(
    ({ w, s }) => {
      const c = document.createElement('canvas');
      c.width = c.height = w;
      const g = c.getContext('2d');
      g.scale(w / 512, w / 512);
      g.fillStyle = '#111419';
      g.fillRect(0, 0, 512, 512);
      g.translate(256, 256);
      g.scale(s, s);
      g.translate(-256, -256);
      function path(d, fill) {
        g.fillStyle = fill;
        g.fill(new Path2D(d), 'evenodd');
      }
      path(
        'M36 393 L198 119 H278 L318 393 H241 L236 337 H150 L120 393 Z M180 279 L230 279 L222 198 Z',
        '#ffffff',
      );
      path(
        'M329 119 L380 119 L327 277 L313 173 Z M416 119 L468 119 L365 393 L332 393 L327 355 Z',
        '#f1192e',
      );
      return c.toDataURL().split(',')[1];
    },
    { w, s },
  );
  writeFileSync('public/' + file + '.png', Buffer.from(png, 'base64'));
}
await browser.close();
