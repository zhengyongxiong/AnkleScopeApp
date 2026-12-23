import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { launch } from '../server/start.mjs';
import { simulatedFrame } from '../src/demo.mjs';
import { decode } from '../shared/telemetry.mjs';
const makeSession = (owner, n = 112) => ({
  owner,
  id: randomUUID(),
  side: 'L',
  started: Date.now() - n * 40,
  finished: Date.now(),
  source: 'demo',
  rows: Array.from({ length: n }, (_, i) => decode(simulatedFrame(i))),
  metrics: { hits: 990, elapsed: 2, avg: 740 },
});
const dir = () => mkdtempSync(join(tmpdir(), 'r4-api-'));
async function stop(app) {
  app.server.closeAllConnections();
  await new Promise((r) => app.server.close(r));
}
const client = (app) => {
  let cookies = {};
  return async (path, payload = {}, expected = 200, options = {}) => {
    const method = options.get ? 'GET' : 'POST';
    const resp = await fetch(app.origin + '/api/' + path, {
      method,
      headers: {
        origin: app.origin,
        'content-type': 'application/json',
        'X-AnkleScope': '1',
        cookie: Object.values(cookies).join('; '),
        ...options.headers,
      },
      ...(method === 'POST' ? { body: JSON.stringify(payload) } : {}),
    });
    const value = await resp.json();
    assert.equal(resp.status, expected, path + ' ' + (value.error || ''));
    if (resp.headers.has('set-cookie')) {
      const k = resp.headers.get('set-cookie');
      assert.match(k, /HttpOnly.*SameSite=Strict/);
      const c = k.split(';')[0];
      cookies[c.split('=')[0]] = c;
    }
    assert.equal(resp.headers.get('cache-control'), 'no-store');
    return value;
  };
};
async function prepare(t) {
  const s = await launch({ dir: dir(), port: 0 });
  t.after(() => stop(s));
  const clinician = client(s),
    patient = client(s);
  const secret = readFileSync(s.auth.file, 'utf8').trim();
  await clinician('t/login', { secret });
  const invitation = await clinician('t/invite', { alias: 'Participant XYZ' });
  const { linked } = await patient('p/link', { code: invitation.code, consent: true });
  return { s, clinician, patient, invitation, linked };
}
test('private fields stay off the public route, origin and cookie checks', async (t) => {
  const s = await launch({ dir: dir(), port: 0 });
  t.after(() => stop(s));
  const visit = client(s);
  const res = await fetch(s.origin + '/therapist');
  assert.ok(res.ok);
  assert.equal(res.headers.get('x-frame-options'), 'DENY');
  for (const path of [
    '/therapist.txt',
    '/.private/therapist.txt',
    '/training.sqlite',
    '/package.json',
    '/server/start.mjs',
    '/node_modules/react/package.json',
  ]) {
    assert.equal((await fetch(s.origin + path)).status, 404);
  }
  assert.equal(statSync(s.auth.file).mode & 0o777, 0o600);
  assert.equal(statSync(s.dir).mode & 0o777, 0o700);
  await visit('t/users', {}, 401, { get: true });
  await visit('p/sessions', makeSession('dummy'), 401);
  await visit('t/login', { secret: 'bad' }, 401);
  await visit('t/me', {}, 403, { get: true, headers: { origin: 'https://another.example' } });
  await visit('p/link', {}, 403, { headers: { 'X-AnkleScope': '0' } });
  await visit('t/login', { secret: 'test'.repeat(1200) }, 413);
  await visit('p/link', { code: '12345678', consent: false }, 400);
  await visit('p/link', { code: '1234567x', consent: true }, 400);
  assert.equal((await visit('p/me', {}, 200, { get: true })).linked, null);
  await assert.rejects(launch({ dir: dir(), host: '0.0.0.0', port: 0 }), /requires TLS/);
});
test('invite is single-use, patient cannot see the caseload, grants cannot cross or survive revocation', async (t) => {
  const { s, clinician, patient, invitation, linked } = await prepare(t);
  const second = client(s);
  await second('p/link', { code: invitation.code, consent: true }, 400);
  await patient('t/users', {}, 401, { get: true });
  await patient('t/invite', { alias: 'wrong' }, 401);
  await patient('p/sessions', makeSession(randomUUID()), 403);
  const again = await clinician('t/invite', { id: linked.id });
  const { linked: newOwner } = await second('p/link', { code: again.code, consent: true });
  assert.notEqual(newOwner.binding, linked.binding);
  await patient('p/sessions', makeSession(linked.binding), 401);
  await second('p/sessions', makeSession(linked.binding), 403);
  await second('p/sessions', makeSession(newOwner.binding));
  const recs = await clinician('t/person/' + linked.id, {}, 200, { get: true });
  assert.equal(recs.records.length, 1);
  await clinician('t/revoke', { id: linked.id });
  await second('p/sessions', makeSession(newOwner.binding), 401);
  await clinician('t/logout');
  await clinician('t/users', {}, 401, { get: true });
});
test('SQLite recomputes session summary, verifies rows, deduplicates identical retries and clears live view', async (t) => {
  const { s, clinician, patient, linked } = await prepare(t);
  const r = makeSession(linked.binding);
  const live = { ...r, elapsed: 4440, hits: 1, avg: 920 };
  await patient('p/live', live);
  const view = async () => clinician('t/person/' + linked.id, {}, 200, { get: true });
  assert.equal((await view()).live.elapsed, 4440);
  await patient('p/sessions', { ...r, source: 'ble' }, 422);
  await patient('p/sessions', { ...r, rows: [r.rows[0], r.rows[0]] }, 422);
  await patient('p/sessions', { ...r, side: 'B' }, 422);
  const added = await patient('p/sessions', r);
  assert.equal(added.duplicate, false);
  assert.equal(added.metrics.hits, 1);
  assert.equal(added.metrics.avg, 920);
  assert.equal(added.metrics.elapsed, 4440);
  assert.equal((await patient('p/sessions', r)).duplicate, true);
  await patient('p/sessions', { ...r, side: 'R' }, 409);
  await patient('p/live', live);
  const detail = await view();
  assert.equal(detail.records.length, 1);
  assert.equal(detail.live, null);
  const saved = await clinician('t/session/' + r.id, {}, 200, { get: true });
  assert.deepEqual(saved.rows, r.rows);
  assert.deepEqual(saved.metrics, added.metrics);
  await patient('p/unlink', { owner: linked.binding });
  await patient('p/sessions', r, 401);
  assert.equal((await view()).records.length, 1);
  await clinician('t/delete', { id: linked.id });
  await clinician('t/session/' + r.id, {}, 404, { get: true });
  assert.equal((await clinician('t/users', {}, 200, { get: true })).patients.length, 0);
});
test('full 45,000-frame upload, restart, two separate participant records and independent invitations', async () => {
  const path = dir(),
    s = await launch({ dir: path, port: 0 });
  const secret = readFileSync(s.auth.file, 'utf8').trim(),
    c = client(s);
  const full = makeSession(null, 45000);
  try {
    await c('t/login', { secret });
    const first = await c('t/invite', { alias: 'A' });
    const newer = await c('t/invite', { id: first.id });
    const other = await c('t/invite', { alias: 'B' });
    assert.notEqual(newer.code, other.code);
    const p = client(s);
    await p('p/link', { consent: true, code: first.code }, 400);
    const { linked } = await p('p/link', { consent: true, code: newer.code });
    full.owner = linked.binding;
    const record = await p('p/sessions', full);
    assert.equal(record.metrics.count, 45000);
    assert.equal((await c('t/person/' + other.id, {}, 200, { get: true })).records.length, 0);
  } finally {
    await stop(s);
  }
  const restart = await launch({ dir: path, port: 0 });
  try {
    const another = client(restart);
    await another('t/login', { secret });
    const result = await another('t/session/' + full.id, {}, 200, { get: true });
    assert.equal(result.rows.length, 45000);
    assert.equal(result.metrics.hits, 250);
  } finally {
    await stop(restart);
  }
});
test('auth and invitation rate limits', async (t) => {
  const { s } = await prepare(t);
  const outsider = client(s);
  for (let i = 0; i < 10; i++) await outsider('t/login', { secret: 'bad' }, 401);
  await outsider('t/login', { secret: 'bad' }, 429);
});
