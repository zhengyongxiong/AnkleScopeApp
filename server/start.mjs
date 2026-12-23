import http from 'node:http';
import https from 'node:https';
import { existsSync, readFileSync, statSync, createReadStream } from 'node:fs';
import { resolve, join, extname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { init } from './identity.mjs';
import { openStore, Failure } from './store.mjs';
import { headers, limitFor } from './http.mjs';
const root = fileURLToPath(new URL('..', import.meta.url));
const types = {
  '.js': 'text/javascript',
  '.html': 'text/html',
  '.css': 'text/css',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
  '.bin': 'application/octet-stream',
  '.woff2': 'font/woff2',
};
function json(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}
async function body(req, path) {
  if (req.method === 'GET') return {};
  if (req.method !== 'POST' || req.headers['content-type']?.split(';')[0] !== 'application/json')
    throw new Failure(415, 'type');
  const max = limitFor(path);
  if (Number(req.headers['content-length']) > max) throw new Failure(413, 'large');
  let n = 0;
  const chunks = [];
  for await (const part of req) {
    n += part.length;
    if (n > max) throw new Failure(413, 'large');
    chunks.push(part);
  }
  try {
    const v = JSON.parse(Buffer.concat(chunks).toString());
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw Error();
    return v;
  } catch {
    throw new Failure(400, 'badRequest');
  }
}
export async function launch({
  dir = process.env.AS_DATA || join(root, '.private'),
  host = process.env.AS_HOST || '127.0.0.1',
  port = Number(process.env.PORT || 8787),
  dist = join(root, 'dist'),
  cert = process.env.AS_CERT,
  key = process.env.AS_KEY,
  origin = process.env.AS_ORIGIN,
  clinic = process.env.AS_CLINIC || 'AnkleScope Lab',
} = {}) {
  const tls = !!(cert && key);
  if ((cert || key) && !tls) throw Error('Set both AS_CERT and AS_KEY.');
  if (!['127.0.0.1', '::1', 'localhost'].includes(host) && (!tls || !origin))
    throw Error('A network listener requires TLS and AS_ORIGIN.');
  if (origin && (!tls || new URL(origin).protocol !== 'https:' || new URL(origin).origin !== origin))
    throw Error('Use a canonical HTTPS AS_ORIGIN, without trailing slash.');
  const auth = init(dir),
    store = openStore(join(dir, 'training.sqlite'), auth, tls, clinic);
  const allowed = new Set();
  const handle = async (req, res) => {
    for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
    try {
      const base = (tls ? 'https' : 'http') + '://' + req.headers.host;
      if (!allowed.has(base) || (req.headers.origin && req.headers.origin !== base))
        return json(res, 403, { error: 'origin' });
      const path = new URL(req.url, base).pathname;
      if (path.startsWith('/api/')) {
        if (
          req.headers['x-anklescope'] !== '1' ||
          (req.method === 'POST' && req.headers.origin !== base)
        )
          throw new Failure(403, 'origin');
        const payload = await body(req, path);
        return json(res, 200, store.handle(req, res, path, payload));
      }
      if (!['GET', 'HEAD'].includes(req.method)) throw new Failure(405, 'method');
      const resource = ['/', '/orbit', '/orbit/', '/orbit/link', '/therapist/link', '/therapist', '/therapist/', '/qr', '/qr/'].includes(path) ? '/index.html' : path;
      if (!/^\/[a-z0-9][\w.-]*$/i.test(resource) || !types[extname(resource)])
        throw new Failure(404, 'missing');
      const file = resolve(dist, resource.slice(1));
      if (!existsSync(file) || !statSync(file).isFile()) throw new Failure(404, 'missing');
      if (resource === '/sw.js') res.setHeader('Service-Worker-Allowed', '/');
      res.writeHead(200, {
        'Content-Type': types[extname(resource)],
        'Content-Length': statSync(file).size,
        'Cache-Control': 'no-cache',
      });
      if (req.method === 'HEAD') return res.end();
      createReadStream(file)
        .on('error', () => res.destroy())
        .pipe(res);
    } catch (e) {
      if (!res.headersSent && !res.destroyed)
        json(res, e instanceof Failure ? e.code : 500, {
          error: e instanceof Failure ? e.message : 'server',
        });
      if (!(e instanceof Failure)) console.error('API error', e.code || e.name);
    }
  };
  const server = tls
    ? https.createServer({ cert: readFileSync(cert), key: readFileSync(key) }, handle)
    : http.createServer(handle);
  server.requestTimeout = 20000;
  server.on('close', store.close);
  try {
    await new Promise((ok, no) => {
      server.once('error', no);
      server.listen(port, host, ok);
    });
  } catch (e) {
    store.close();
    throw e;
  }
  const number = server.address().port;
  for (const addr of ['127.0.0.1', 'localhost', '[::1]'])
    allowed.add(new URL((tls ? 'https' : 'http') + '://' + addr + ':' + number).origin);
  if (origin) allowed.add(origin);
  return { server, origin: origin || [...allowed][0], dir, auth, port: number };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.umask(0o077);
  const { origin, auth } = await launch();
  console.log('AnkleScope R4  ' + origin + '   ' + origin + '/therapist?mode=clinic');
  if (!process.env.THERAPIST_KEY) console.log('康复师登录密钥仅保存在本机  ' + auth.file);
}
