import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  SERVICE,
  NOTIFY,
  analyze,
  ingest,
  decode,
  level,
  MAX_ROWS,
  frameBytes,
  snapshot,
  newState,
  metrics,
  validateSession,
} from '../shared/telemetry.mjs';
import { simulatedFrame } from '../src/demo.mjs';
const row = (n, closed = false, r = 0, f = 0) => [n, n * 40, r * 100, f * 100, closed ? 7 : 6, 255, 0];
const unpack = (hex) => {
  const bytes = Buffer.from(hex, 'hex');
  return decode(new DataView(bytes.buffer, bytes.byteOffset, bytes.length));
};
test('firmware, app and server agree on axes, wire fields, clock wraps and physical events', () => {
  const output = execFileSync('python3', ['-B', 'tests/firmware.py'], { encoding: 'utf8' });
  const d = JSON.parse(output);
  assert.equal(d.service, SERVICE);
  assert.equal(d.notify, NOTIFY);
  const rows = d.frames.map(unpack),
    { metrics: m } = analyze(rows, 'ble');
  assert.deepEqual(rows[6], [0, 160, 580, -134, 7, 86, 0]);
  assert.equal(m.hits, 1);
  assert.equal(m.recovered, 1);
  assert.equal(m.avg, 200);
  assert.equal(m.elapsed, 1160);
  assert.equal(m.missing, 0);
  assert.equal(m.breaks, 0);
  assert.deepEqual(unpack(d.no_switch), [1, 40, -272, 211, 2, 255, 0]);
  assert.throws(() => unpack(d.fault), /sensor/);
});
test('Fusion R4 angle convention and actual membrane edge conditions', () => {
  assert.ok(Math.abs(level(3, 4) - 4.99853688) < 0.0001);
  for (const phi of [0, 38, 71, 132, 225, 313]) {
    const a = Math.PI / 180,
      t = 6 * a,
      u = phi * a;
    const r = Math.asin(Math.sin(t) * Math.cos(u)) / a,
      f = Math.atan2(Math.sin(t) * Math.sin(u), Math.cos(t)) / a;
    assert.ok(Math.abs(level(r, f) - 6) < 1e-8);
  }
  const samples = [
    false,
    false,
    true,
    false,
    true,
    true,
    true,
    true,
    false,
    false,
    false,
    false,
    false,
    false,
    false,
  ];
  const result = analyze(
    samples.map((closed, i) => row(i, closed, i < 8 ? 6 : 0)),
    'ble',
  );
  assert.equal(result.metrics.hits, 1);
  assert.equal(result.metrics.recovered, 1);
  assert.equal(result.metrics.avg, 0);
  assert.equal(
    analyze(
      [0, 1, 2, 3, 4].map((n) => row(n, false, 7)),
      'ble',
    ).metrics.hits,
    0,
  );
  assert.equal(
    analyze(
      [true, true, true, false, false, false, false, false, false, false].map((x, i) => row(i, x)),
      'ble',
    ).metrics.avg,
    null,
  );
});
test('no inferred contacts, rejected malformed frames, truncated and malformed data', () => {
  for (const v of [
    null,
    new DataView(new ArrayBuffer(10)),
    new DataView(new ArrayBuffer(14)),
    frameBytes(0, 0, 0, 0, 7, 101),
    frameBytes(1, 0, 0, 0, 3),
    frameBytes(0, 0, 0, 0, 0),
  ])
    assert.throws(() => decode(v));
  assert.throws(() => analyze([row(0)], 'demo'), /source/);
  assert.throws(() => analyze([decode(simulatedFrame(0))], 'ble'), /source/);
  const r = decode(frameBytes(0, 0, -4, 4, 2));
  assert.equal(snapshot(r).battery, null);
  assert.equal(analyze([r], 'ble').metrics.hits, null);
  const arr = [...r];
  arr[2] = '4';
  assert.throws(() => analyze([arr], 'ble'));
  assert.throws(() => analyze([row(0), row(0)], 'ble'), /order/);
  assert.throws(() => analyze([row(0)], 'other'), /rows/);
});
test('manual pause, packet loss and late frames do not fabricate returns or elapsed time', () => {
  const s = newState();
  for (let n = 0; n < 6; n++) ingest(s, row(n, n >= 3, 5));
  assert.equal(metrics(s).hits, 1);
  assert.equal(ingest(s, row(5)), null);
  assert.equal(ingest(s, row(2)), null);
  for (let n = 16; n < 25; n++) ingest(s, row(n));
  const restart = row(200);
  restart[6] = 1;
  ingest(s, restart);
  assert.equal(metrics(s).avg, null);
  assert.equal(s.missing, 10);
  assert.equal(s.breaks, 1);
  assert.equal(s.elapsed, 520);
  assert.equal(ingest(s, row(201)).t, 560);
});
test('demo exercises genuine decoder, 30 minute boundary, loss-free metrics', () => {
  const rec = Array.from({ length: MAX_ROWS }, (_, n) => decode(simulatedFrame(n)));
  const { metrics: m } = analyze(rec, 'demo', false);
  assert.equal(m.count, 45000);
  assert.equal(m.breaks, 0);
  assert.equal(m.elapsed, 1799960);
  assert.equal(m.hits, 250);
  assert.ok(m.recovered > 245 && m.avg > 0 && m.peak > 5.8);
  assert.throws(() => analyze([...rec, rec[0]], 'demo'));
});

test('incomplete physical return is excluded if paused before the center dwell', () => {
  const a = [
    false,
    false,
    true,
    true,
    false,
    false,
    false,
    false,
    false,
    false,
    false,
    false,
    false,
    false,
  ].map((on, i) => row(i, on, i < 5 ? 5 : 0));
  a[8][6] = 1;
  const m = analyze(a, 'ble').metrics;
  assert.equal(m.hits, 1);
  assert.equal(m.avg, null);
  assert.equal(m.recovered, 0);
});
