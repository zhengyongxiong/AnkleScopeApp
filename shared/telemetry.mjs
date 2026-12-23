// R4 / GATT v1. Coordinates follow the Fusion model: right = r, forward = -p.
// A contact always comes from the limit switch, never from a computed angle.
export const SERVICE = 'a6f40001-6af8-4a53-9a4a-616e6b6c6501';
export const NOTIFY = 'a6f40002-6af8-4a53-9a4a-616e6b6c6501';
export const FRAME_SIZE = 14;
export const MAX_ROWS = 45000; // 30 minutes at the nominal rate of 25 Hz
export const LOSS_MS = 250;
export const CENTER_DEG = 0.5;
export const HOLD_MS = 200;
export const SENSOR = 2;
export const LIMIT = 4;
export const CONTACT = 1;
export const DEMO = 8;
const DEG = Math.PI / 180;
const integer = (x, a, b) => Number.isInteger(x) && x >= a && x <= b;
export const level = (right, forward) =>
  Math.acos(Math.cos(right * DEG) * Math.cos(forward * DEG)) / DEG;
export function frameBytes(seq, ms, right, forward, flags, battery = 255) {
  const v = new DataView(new ArrayBuffer(FRAME_SIZE));
  v.setUint8(0, 1);
  v.setUint8(1, flags);
  v.setUint16(2, seq, true);
  v.setUint32(4, ms, true);
  v.setInt16(8, Math.round(100 * right), true);
  v.setInt16(10, Math.round(100 * forward), true);
  v.setUint8(12, battery);
  v.setUint8(13, 0);
  return v;
}
// Compact, lossless row layout, shared by IndexedDB, HTTP and the server.
// [sequence, device_ms, right_cdeg, forward_cdeg, flags, battery, newSegment]
export function checkRow(row) {
  if (!Array.isArray(row) || row.length !== 7) throw Error('frame');
  const [seq, ms, r, f, flags, battery, part] = row;
  if (
    !integer(seq, 0, 65535) ||
    !integer(ms, 0, 4294967295) ||
    !integer(r, -9000, 9000) ||
    !integer(f, -9000, 9000) ||
    !integer(flags, 0, 15) ||
    !(battery === 255 || integer(battery, 0, 100)) ||
    !integer(part, 0, 1) ||
    (flags & CONTACT && !(flags & LIMIT))
  )
    throw Error('frame');
  if (!(flags & SENSOR)) throw Error('sensor');
  return row;
}
export function decode(view) {
  if (!view || view.byteLength !== FRAME_SIZE || view.getUint8(0) !== 1 || view.getUint8(13) !== 0)
    throw Error('protocol');
  return checkRow([
    view.getUint16(2, true),
    view.getUint32(4, true),
    view.getInt16(8, true),
    view.getInt16(10, true),
    view.getUint8(1),
    view.getUint8(12),
    0,
  ]);
}
export function snapshot(row) {
  if (!row) return null;
  return {
    right: row[2] / 100,
    forward: row[3] / 100,
    angle: level(row[2] / 100, row[3] / 100),
    contact: !!(row[4] & CONTACT),
    limit: !!(row[4] & LIMIT),
    battery: row[5] === 255 ? null : row[5],
  };
}
export function delta(last, next) {
  const diff = (next[0] - last[0]) & 65535,
    ms = (next[1] - last[1]) >>> 0;
  if (!diff || diff > 32767 || !ms || ms > 0x7fffffff) return null;
  return { diff, ms, broken: ms > LOSS_MS || diff > 1 };
}
export function newState() {
  return {
    last: null,
    count: 0,
    elapsed: 0,
    breaks: 0,
    missing: 0,
    peak: 0,
    sum: 0,
    measured: 0,
    hits: 0,
    recovered: 0,
    totalReturn: 0,
    lastReturn: null,
    stable: null,
    candidate: null,
    candidateAt: null,
    released: null,
    center: null,
  };
}
function resetContact(s) {
  s.stable = s.candidate = s.candidateAt = s.released = s.center = null;
  s.knownHit = false;
  s.earlyCenter = null;
}
// Returns a graph point or null for duplicates / late packets. Don't span gaps,
// manual pauses or partial switch edges. Require 40 ms stable on both edges.
export function ingest(s, row) {
  checkRow(row);
  let cut = !s.last || !!row[6];
  if (!cut) {
    const d = delta(s.last, row);
    if (!d) return null;
    if (d.broken) {
      s.missing += d.diff - 1;
      s.breaks++;
      cut = true;
    }
    if (d.ms <= LOSS_MS) s.elapsed += d.ms;
  }
  if (cut) resetContact(s);
  const m = snapshot(row),
    t = s.elapsed;
  s.last = row;
  s.count++;
  s.peak = Math.max(m.angle, s.peak);
  s.sum += m.angle;
  const point = { t, ...m, cut, hit: false, returnMs: null };
  if (!m.limit) {
    resetContact(s);
    return point;
  }
  s.measured++;
  if (s.candidate !== m.contact) {
    s.candidate = m.contact;
    s.candidateAt = t;
    if (!m.contact && s.stable === true && s.knownHit) s.earlyCenter = null;
  }
  if (!m.contact && s.stable === true && s.knownHit) {
    if (m.angle <= CENTER_DEG + 1e-8) s.earlyCenter ??= t;
    else s.earlyCenter = null;
  }
  if (m.contact) {
    s.center = null;
  }
  if (s.stable !== m.contact && t - s.candidateAt >= 40) {
    if (s.stable === false && m.contact) {
      s.hits++;
      point.hit = true;
      s.released = null;
      s.knownHit = true;
    }
    if (s.stable === true && !m.contact && s.knownHit) {
      s.released = s.candidateAt;
      s.knownHit = false;
      s.center = s.earlyCenter;
    }
    s.stable = m.contact;
  }
  if (s.released !== null && !m.contact && m.angle <= CENTER_DEG + 1e-8) {
    s.center ??= t;
    if (t - s.center >= HOLD_MS) {
      s.lastReturn = point.returnMs = s.center - s.released;
      s.totalReturn += s.lastReturn;
      s.recovered++;
      s.released = null;
      s.center = null;
    }
  } else {
    s.center = null;
  }
  return point;
}
export function metrics(s) {
  return {
    elapsed: s.elapsed,
    peak: s.count ? s.peak : null,
    mean: s.count ? s.sum / s.count : null,
    hits: s.measured ? s.hits : null,
    recovered: s.recovered,
    avg: s.recovered ? s.totalReturn / s.recovered : null,
    lastReturn: s.lastReturn,
    count: s.count,
    measured: s.measured,
    missing: s.missing,
    breaks: s.breaks,
  };
}
export function analyze(rows, source, withPoints = true) {
  if (
    !Array.isArray(rows) ||
    !rows.length ||
    rows.length > MAX_ROWS ||
    !['ble', 'demo'].includes(source)
  )
    throw Error('rows');
  const s = newState(),
    points = [];
  for (const row of rows) {
    if (!!(checkRow(row)[4] & DEMO) !== (source === 'demo')) throw Error('source');
    const pt = ingest(s, row);
    if (!pt) throw Error('order');
    if (withPoints) points.push(pt);
  }
  return { metrics: metrics(s), points };
}
export const sessionId = (v) =>
  typeof v === 'string' && /^[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(v);
export function validateSession({ id, started, source, side, rows, finished }, now = Date.now()) {
  if (
    !sessionId(id) ||
    !integer(started, 1577836800000, now + 300000) ||
    !integer(finished, started, now + 300000) ||
    !['L', 'R', 'U'].includes(side)
  )
    throw Error('metadata');
  const { metrics: m } = analyze(rows, source, false);
  if (m.elapsed < 200 || m.elapsed > 3600000 || m.elapsed > finished - started + 5000)
    throw Error('duration');
  return m;
}
