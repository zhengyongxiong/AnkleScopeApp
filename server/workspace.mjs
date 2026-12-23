import { randomUUID } from 'node:crypto';
import { hash, invitation, key, compare, getCookie, setCookie } from './auth.mjs';
import { validateSession, sessionId, analyze } from '../shared/telemetry.mjs';

export class Failure extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}
function need(condition, code = 400, msg = 'badRequest') {
  if (!condition) throw new Failure(code, msg);
}
const T = 'as_therapist',
  P = 'as_patient',
  DAY = 86400000;
const number = (value, min = 0, max = 3600000) => Number.isFinite(value) && value >= min && value <= max;
const inRange = (time, now) =>
  Number.isSafeInteger(time) && time > 1577836800000 && time <= now + 300000;
const recordView = (r) => ({
  id: r.id,
  source: r.source,
  side: r.side,
  started: r.started,
  finished: r.finished,
  received: r.received,
  metrics: JSON.parse(r.stats),
  ...(r.samples ? { rows: JSON.parse(r.samples) } : {}),
});
export const SCHEMA = `
  CREATE TABLE IF NOT EXISTS people(id TEXT PRIMARY KEY,alias TEXT NOT NULL,created INTEGER NOT NULL, joined INTEGER);
  CREATE TABLE IF NOT EXISTS auth(digest TEXT PRIMARY KEY, role TEXT NOT NULL, person TEXT REFERENCES people(id) ON DELETE CASCADE,expires INTEGER NOT NULL, binding TEXT);
  CREATE UNIQUE INDEX IF NOT EXISTS one_phone ON auth(person) WHERE person IS NOT NULL;
  CREATE TABLE IF NOT EXISTS invites(digest TEXT PRIMARY KEY, person TEXT UNIQUE NOT NULL REFERENCES people(id) ON DELETE CASCADE,expires INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY,person TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
    source TEXT NOT NULL,side TEXT NOT NULL,started INTEGER NOT NULL,finished INTEGER NOT NULL,received INTEGER NOT NULL,
    stats TEXT NOT NULL, samples TEXT NOT NULL,digest TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS by_patient ON sessions(person,started DESC);
`;

// The Node server and Cloudflare Durable Object share one synchronous SQLite API.
// Keep live samples in memory for seven seconds. Only finished sessions persist.
export function workspace({ run, get, all, transaction }, auth, secure, clinic) {
  const live = new Map(), failures = new Map();
  function throttle(req, role, now, ok) {
    const addr = role + '-' + req.socket.remoteAddress;
    const entry = failures.get(addr);
    if (entry && entry.until > now && entry.count >= 10) throw new Failure(429, 'rate');
    if (ok) failures.delete(addr);
    else if (entry?.until > now) entry.count++;
    else failures.set(addr, { until: now + 60000, count: 1 });
  }
  function clean() {
    const now = Date.now();
    for (const [id, rec] of live) if (now - rec.seen > 10000) live.delete(id);
    for (const [addr, item] of failures) if (item.until <= now) failures.delete(addr);
    run('DELETE FROM auth WHERE expires<=?', now);
    run('DELETE FROM invites WHERE expires<=?', now);
  }
  let nextClean = 0;
  // Rotating the workspace secret invalidates prior therapist logins.
  const sessionDigest = (role, value) => role === T ? hash(auth.hash + ':' + value) : hash(value);
  function issue(res, role, person, now) {
    const secret = key(),
      seconds = role === T ? 12 * 3600 : (30 * DAY) / 1000,
      expires = now + seconds * 1000;
    const binding = person ? randomUUID() : null;
    run('INSERT INTO auth VALUES(?,?,?,?,?)', sessionDigest(role, secret), role, person, expires, binding);
    setCookie(res, role, secret, seconds, secure);
    return { expires, binding };
  }
  function active(id, now, full = false) {
    const current = live.get(id);
    if (!current || now - current.seen > 7000) return null;
    if (full) return current;
    return { source: current.source, seen: current.seen, elapsed: current.elapsed };
  }
  function handle(req, res, path, b) {
    const method = req.method,
      now = Date.now();
    if (now >= nextClean) {
      clean();
      nextClean = now + 30000;
    }
    const role = path.startsWith('/api/t/') ? T : P;
    const cookie = sessionDigest(role, getCookie(req, role));
    const token = get('SELECT * FROM auth WHERE digest=? AND role=? AND expires>?', cookie, role, now);
    const route = method + ' ' + path;
    if (route === 'POST /api/t/login') {
      const ok = typeof b.secret === 'string' && compare(hash(b.secret), auth.hash);
      throttle(req, T, now, ok);
      need(ok, 401, 'login');
      run('DELETE FROM auth WHERE digest=? AND role=?', cookie, T);
      issue(res, T, null, now);
      return { ok: true };
    }
    if (route === 'GET /api/t/me') return { ok: !!token, clinic };
    if (route === 'POST /api/t/logout') {
      run('DELETE FROM auth WHERE digest=? AND role=?', cookie, T);
      setCookie(res, T, '', 0, secure);
      return { ok: true };
    }
    if (route === 'GET /api/p/me') {
      if (!token) return { clinic, linked: null };
      const user = get('SELECT id,alias FROM people WHERE id=?', token.person);
      return { clinic, linked: { ...user, binding: token.binding, expires: token.expires, clinic } };
    }
    if (route === 'POST /api/p/link') {
      need(b.consent === true && typeof b.code === 'string' && /^\d{8}$/.test(b.code));
      need(!token, 409, 'already');
      const invite = get('SELECT * FROM invites WHERE digest=? AND expires>?', hash(b.code), now);
      throttle(req, P, now, !!invite);
      need(invite, 400, 'invite');
      return transaction(() => {
        const id = invite.person;
        run('DELETE FROM invites WHERE person=?', id);
        run('DELETE FROM auth WHERE person=?', id);
        live.delete(id);
        run('UPDATE people SET joined=? WHERE id=?', now, id);
        const user = get('SELECT id,alias FROM people WHERE id=?', id);
        return { linked: { ...user, ...issue(res, P, id, now), clinic } };
      });
    }
    need(token, 401, 'expired');
    if (role === T) {
      if (route === 'GET /api/t/users') {
        const patients = all(
          `SELECT p.*,a.expires,i.expires AS pending,
          (SELECT COUNT(*) FROM sessions s WHERE s.person=p.id AND s.source='ble') AS count,
          (SELECT COUNT(*) FROM sessions s WHERE s.person=p.id AND s.source='demo') AS demos,
          (SELECT MAX(s.received) FROM sessions s WHERE s.person=p.id) AS latest
          FROM people p LEFT JOIN auth a ON a.person=p.id AND a.expires>?
          LEFT JOIN invites i ON i.person=p.id AND i.expires>? ORDER BY p.created DESC`,
          now,
          now,
        );
        return { patients: patients.map((p) => ({ ...p, live: active(p.id, now) })), clinic };
      }
      if (route === 'POST /api/t/invite') {
        const id = b.id || randomUUID();
        need(sessionId(id));
        const alias = typeof b.alias === 'string' ? b.alias.trim() : '';
        if (b.id) need(get('SELECT id FROM people WHERE id=?', id), 404, 'missing');
        else
          need(
            alias && [...alias].length <= 32 && !/[\x00-\x1F\x7F\u202a-\u202e\u2066-\u2069]/.test(alias),
            400,
            'alias',
          );
        return transaction(() => {
          if (!b.id) run('INSERT INTO people(id,alias,created) VALUES(?,?,?)', id, alias, now);
          let code;
          do {
            code = invitation();
          } while (get('SELECT 1 FROM invites WHERE digest=?', hash(code)));
          const expires = now + 10 * 60000;
          run('DELETE FROM invites WHERE person=?', id);
          run('INSERT INTO invites VALUES (?,?,?)', hash(code), id, expires);
          return { code, id, expires, alias: get('SELECT alias FROM people WHERE id=?', id).alias };
        });
      }
      if (route === 'POST /api/t/revoke' || route === 'POST /api/t/delete') {
        need(sessionId(b.id));
        transaction(() => {
          run('DELETE FROM invites WHERE person=?', b.id);
          run('DELETE FROM auth WHERE person=?', b.id);
          if (path.endsWith('/delete')) run('DELETE FROM people WHERE id=?', b.id);
        });
        live.delete(b.id);
        return { ok: true };
      }
      const id = path.split('/').at(-1);
      if (method === 'GET' && path === '/api/t/person/' + id && sessionId(id)) {
        need(get('SELECT id FROM people WHERE id=?', id), 404, 'missing');
        const records = all(
          'SELECT id,source,side,started,finished,received,stats FROM sessions WHERE person=? ORDER BY started DESC',
          id,
        );
        return { id, records: records.map(recordView), live: active(id, now, true) };
      }
      if (method === 'GET' && path === '/api/t/session/' + id && sessionId(id)) {
        const r = get('SELECT * FROM sessions WHERE id=?', id);
        need(r, 404, 'missing');
        return { person: r.person, ...recordView(r) };
      }
    } else {
      // Bind every write to the exact grant under which a session was started.
      need(b.owner === token.binding, 403, 'scope');
      const person = token.person;
      if (route === 'POST /api/p/unlink') {
        run('DELETE FROM auth WHERE digest=?', cookie);
        live.delete(person);
        setCookie(res, P, '', 0, secure);
        return { ok: true };
      }
      if (route === 'POST /api/p/live') {
        need(sessionId(b.id));
        if (b.stop) {
          if (live.get(person)?.id === b.id) live.delete(person);
          return { ok: true };
        }
        need(
          inRange(b.started, now) &&
            ['L', 'R', 'U'].includes(b.side) &&
            number(b.elapsed) &&
            (b.hits === null || (Number.isInteger(b.hits) && number(b.hits, 0, 45000))) &&
            (b.avg === null || number(b.avg)) &&
            Array.isArray(b.rows) &&
            b.rows.length <= 310,
        );
        let tail;
        try {
          tail = analyze(b.rows, b.source, true);
        } catch {
          throw new Failure(422, 'invalid');
        }
        need(b.elapsed >= tail.metrics.elapsed);
        if (get('SELECT id FROM sessions WHERE id=?', b.id)) return { ok: true };
        const prev = live.get(person);
        if (prev?.id === b.id && prev.elapsed > b.elapsed) return { ok: true };
        live.set(person, {
          id: b.id,
          seen: now,
          source: b.source,
          side: b.side,
          started: b.started,
          elapsed: b.elapsed,
          hits: b.hits,
          avg: b.avg,
          rows: b.rows,
        });
        return { ok: true };
      }
      if (route === 'POST /api/p/sessions') {
        let stats;
        try {
          stats = validateSession(b, now);
        } catch {
          throw new Failure(422, 'invalid');
        }
        const digest = hash(JSON.stringify([b.id, b.started, b.finished, b.side, b.source, b.rows]));
        const old = get('SELECT digest,person FROM sessions WHERE id=?', b.id);
        if (old) need(old.person === person && old.digest === digest, 409, 'conflict');
        else
          run(
            'INSERT INTO sessions VALUES(?,?,?,?,?,?,?,?,?,?)',
            b.id,
            person,
            b.source,
            b.side,
            b.started,
            b.finished,
            now,
            JSON.stringify(stats),
            JSON.stringify(b.rows),
            digest,
          );
        if (live.get(person)?.id === b.id) live.delete(person);
        return { id: b.id, duplicate: !!old, metrics: stats };
      }
    }
    throw new Failure(404, 'missing');
  }
  return { handle, clean };
}
