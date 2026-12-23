import { DurableObject } from 'cloudflare:workers';
import { MAX_ROWS, sessionId } from '../shared/telemetry.mjs';

// Only a playback cursor can cross this boundary. No raw data, text, credentials or storage.
function cursor(raw) {
  if (typeof raw !== 'string' || raw.length > 8192) return;
  const { phase, id, started, finished, count, cuts, side } = JSON.parse(raw);
  if (phase === 'idle') return { phase };
  if (!['run', 'paused', 'done'].includes(phase) || !sessionId(id) ||
      !['R', 'L', 'U'].includes(side) || !Number.isInteger(count) || count < 0 || count > MAX_ROWS ||
      !Number.isSafeInteger(started) || Math.abs(Date.now() - started) > 86400000 ||
      !Array.isArray(cuts) || cuts.length > 1024 ||
      cuts.some((n,i) => !Number.isInteger(n) || n <= (cuts[i - 1] ?? 0) || n >= count)) return;
  const packet = { phase, id, started, count, cuts, side };
  if (phase === 'done') {
    if (!Number.isSafeInteger(finished) || finished < started || finished > started + 86400000 ||
        count < 6) return;
    packet.finished = finished;
  }
  return packet;
}

export class StudioRelay extends DurableObject {
  fetch(request) {
    const role = new URL(request.url).searchParams.get('role');
    const [client, socket] = Object.values(new WebSocketPair());
    const previous = this.ctx.getWebSockets(role);
    this.ctx.acceptWebSocket(socket, [role]);
    socket.serializeAttachment({ role, since: Date.now() });
    for (const old of previous) old.close(4001, 'Replaced');
    const peer = this.peer(role);
    socket.send(peer ? 'ready' : 'waiting');
    peer?.send('ready');
    return new Response(null, { status: 101, webSocket: client });
  }
  peer(role) {
    return this.ctx.getWebSockets(role === 'desk' ? 'phone' : 'desk')
      .find(s => s.readyState === 1);
  }
  webSocketMessage(socket, message) {
    const meta = socket.deserializeAttachment();
    const now = Date.now();
    if (now - meta.since > 7200000) return socket.close(4002, 'Expired');
    if (message === 'ping') return socket.send('pong');
    if (meta.role !== 'phone') return socket.close(1008, 'Read only');
    if (now - (meta.window ?? 0) >= 1000) { meta.window = now; meta.sent = 0; }
    if (++meta.sent > 60) return socket.close(1008, 'Rate');
    socket.serializeAttachment(meta);
    let data;
    try { data = cursor(message); } catch {}
    if (!data) return socket.close(1008, 'Invalid cursor');
    this.peer('phone')?.send(JSON.stringify(data));
  }
  webSocketClose(socket) {
    const { role } = socket.deserializeAttachment();
    if (!this.ctx.getWebSockets(role).some(s => s !== socket && s.readyState === 1))
      this.peer(role)?.send('waiting');
    if (socket.readyState === 2) socket.close(1000);
  }
  webSocketError(socket) { this.webSocketClose(socket); }
}
