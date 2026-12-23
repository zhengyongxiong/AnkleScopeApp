// One clinic, one SQLite-backed Durable Object. The browser and the API stay on one origin.
export { StudioRelay } from './relay.mjs';
import { DurableObject } from 'cloudflare:workers';
import { hash } from './auth.mjs';
import { workspace, SCHEMA, Failure } from './workspace.mjs';
import { headers, limitFor } from './http.mjs';

const fail = (status, error) => Response.json({ error }, { status, headers });
const configured = (env) =>
  typeof env.THERAPIST_KEY === 'string' && env.THERAPIST_KEY.trim().length >= 24;
const local = (url) => ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
const shell = new Set(['/', '/orbit', '/orbit/', '/orbit/link', '/therapist/link', '/therapist', '/therapist/', '/qr', '/qr/']);
const assets = new Set([
  '/index.html', '/app.webmanifest', '/orbit-sync.js', '/orbit-sync.css', '/sw.js',
  '/heel.bin', '/heel.webp', '/wearable.webp', '/icon192.png', '/icon512.png', '/maskable.png',
]);

async function payload(request, path) {
  if (request.method === 'GET') return {};
  if (request.method !== 'POST' ||
      request.headers.get('Content-Type')?.split(';')[0] !== 'application/json') {
    throw new Failure(415, 'type');
  }
  const limit = limitFor(path);
  if (Number(request.headers.get('Content-Length')) > limit) throw new Failure(413, 'large');
  if (!request.body) throw new Failure(400, 'badRequest');
  const reader = request.body.getReader(), decoder = new TextDecoder();
  let length = 0, text = '';
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > limit) {
      await reader.cancel();
      throw new Failure(413, 'large');
    }
    text += decoder.decode(value, { stream: true });
  }
  try {
    const result = JSON.parse(text + decoder.decode());
    if (!result || typeof result !== 'object' || Array.isArray(result)) throw Error();
    return result;
  } catch {
    throw new Failure(400, 'badRequest');
  }
}

export class TrainingWorkspace extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    if (!configured(env)) return;
    const { storage } = ctx;
    const { sql } = storage;
    sql.exec(SCHEMA);
    const adapter = {
      run: (query, ...args) => sql.exec(query, ...args),
      get: (query, ...args) => sql.exec(query, ...args).toArray()[0],
      all: (query, ...args) => sql.exec(query, ...args).toArray(),
      transaction: (fn) => storage.transactionSync(fn),
    };
    this.service = workspace(
      adapter, { hash: hash(env.THERAPIST_KEY.trim()) }, true, env.AS_CLINIC || 'AnkleScope Lab',
    );
  }

  async fetch(request) {
    if (!this.service) return fail(503, 'setup');
    try {
      const path = new URL(request.url).pathname;
      const data = await payload(request, path);
      const req = {
        method: request.method,
        headers: { cookie: request.headers.get('Cookie') || '' },
        socket: { remoteAddress: request.headers.get('CF-Connecting-IP') || 'local' },
      };
      const out = new Headers(headers);
      const result = this.service.handle(req, { setHeader: (k, v) => out.set(k, v) }, path, data);
      return Response.json(result, { headers: out });
    } catch (e) {
      if (e instanceof Failure) return fail(e.code, e.message);
      return fail(500, 'server');
    }
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.protocol !== 'https:' && !local(url)) {
      if (request.method !== 'GET' && request.method !== 'HEAD') return fail(403, 'origin');
      url.protocol = 'https:';
      return Response.redirect(url.href, 308);
    }
    if (url.pathname === '/studio-sync') {
      if (request.method !== 'GET' || request.headers.get('Upgrade')?.toLowerCase() !== 'websocket' ||
          request.headers.get('Origin') !== url.origin) return fail(403, 'origin');
      const room = url.searchParams.get('room'), role = url.searchParams.get('role');
      if (!/^[a-f0-9]{32}$/.test(room || '') || !['desk', 'phone'].includes(role)) return fail(400, 'room');
      const relay = env.STUDIO.get(env.STUDIO.idFromName(room));
      return relay.fetch(new Request(url, { headers: { Upgrade: 'websocket' } }));
    }
    if (url.pathname.startsWith('/api/')) {
      const origin = request.headers.get('Origin');
      if (request.headers.get('X-AnkleScope') !== '1' ||
          (origin && origin !== url.origin) ||
          (request.method === 'POST' && origin !== url.origin)) return fail(403, 'origin');
      if (!configured(env) || !env.WORKSPACE) return fail(503, 'setup');
      const id = env.WORKSPACE.idFromName('anklescope-r4');
      return env.WORKSPACE.get(id).fetch(request);
    }
    if (!['GET', 'HEAD'].includes(request.method)) return fail(405, 'method');
    if (shell.has(url.pathname)) url.pathname = '/index.html';
    if (!assets.has(url.pathname)) return fail(404, 'missing');
    // Forward no cookies or authorization headers to static storage.
    url.search = '';
    const asset = await env.ASSETS.fetch(new Request(url, { method: request.method }));
    const res = new Response(asset.body, asset);
    for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
    res.headers.set('Cache-Control', 'no-cache');
    if (url.pathname === '/sw.js') res.headers.set('Service-Worker-Allowed', '/');
    return res;
  },
};
