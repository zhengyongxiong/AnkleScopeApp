import { frameBytes, SENSOR, LIMIT, CONTACT, DEMO } from '../shared/telemetry.mjs';
// Deliberate sandbox, never entered by the BLE connection or on a connection error.
// Runs the same 25 Hz notification format as a device, with the simulation bit set.
export function simulatedFrame(n, profile) {
  const phase = n * 0.04 * (profile?.pace ?? 1),
    rep = Math.floor(phase / 4.8),
    t = phase % 4.8;
  const amplitude = [5.9, 4.35, 5.65, 5.35, 4.85, 5.85][rep % 6];
  const duration = [3.15, 3.75, 3.85, 3.45][rep % 4];
  const a = amplitude * (profile?.scale ?? 1) * Math.sin(Math.PI * Math.min(1, Math.max(0, t - 0.4) / duration)) ** 2;
  const phi = rep * 2.27 + t * 0.24 - 0.36 + (profile?.rotation ?? 0);
  return frameBytes(
    n & 65535,
    (n * 40) >>> 0,
    a * Math.cos(phi),
    a * Math.sin(phi),
    SENSOR | LIMIT | DEMO | (a >= 5.1 ? CONTACT : 0),
  );
}
