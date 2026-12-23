import { decode, ingest, metrics, newState } from '../shared/telemetry.mjs';
import { simulatedFrame } from './demo.mjs';

// One socket per browser. The phone remains authoritative, including after a reconnect.
export function connectRoom(room, role, status, receive) {
  const url = new URL('/studio-sync', location.origin);
  url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  url.searchParams.set('role', role);
  url.searchParams.set('room', room);
  let socket, retry, heartbeat, last, closed = false, ready = false;
  function send(value) {
    if (ready && socket?.readyState === 1 && socket.bufferedAmount < 32768)
      socket.send(JSON.stringify(value));
  }
  function open() {
    if (closed) return;
    status('connecting');
    socket = new WebSocket(url);
    last = Date.now();
    heartbeat = setInterval(() => {
      if (Date.now() - last > 13000) socket.close();
      else if (socket.readyState === 1) socket.send('ping');
    }, 4000);
    socket.onmessage = ({ data }) => {
      if (closed) return;
      last = Date.now();
      if (data === 'pong') return;
      if (data === 'ready' || data === 'waiting') {
        ready = data === 'ready';
        status(data);
        if (ready && role === 'phone') receive(null, send);
      } else if (role === 'desk') receive(JSON.parse(data));
    };
    socket.onclose = ({ code }) => {
      clearInterval(heartbeat);
      ready = false;
      if (closed) return;
      if ([4001,4002,1008].includes(code)) return status('ended');
      status('offline');
      retry = setTimeout(open, 1200);
    };
  }
  open();
  return {
    send,
    close() {
      closed = true;
      clearTimeout(retry);
      clearInterval(heartbeat);
      socket?.close();
    },
  };
}

export function phoneRelay(trainer, room) {
  let last = { phase: 'idle' }, cuts = [], seen = 0;
  function publish() {
    const s = trainer.session;
    if (s?.source === 'demo') {
      if (last.id !== s.id) { cuts = []; seen = 0; }
      for (; seen < s.rows.length; seen++) if (seen && s.rows[seen][6]) cuts.push(seen);
      last = {phase: trainer.state.phase, id:s.id, side:s.side, started:s.started, cuts, count:seen};
    }
    link.send(last);
  }
  const link = connectRoom(room, 'phone', relay => trainer.patch({relay}), publish);
  // Repeat terminal states to cover temporary loss and a late desktop reconnect.
  const timer = setInterval(() => { if (trainer.state.phase !== 'run') publish(); }, 2000);
  window.addEventListener('pagehide', () => { clearInterval(timer); link.close(); }, {once:true});
  return {
    publish,
    finish(item, discard) {
      publish();
      last = discard ? { phase:'idle' } : { ...last, phase:'done', finished:item.finished };
      link.send(last);
    },
  };
}

// Rebuild only frames the phone has actually recorded. Radio emits sample zero
// before Trainer.begin, so row zero is R4 sample one. Each cut resets the return detector.
export function decoder() {
  let state, rows, points, id;
  return packet => {
    if (packet.phase === 'idle') {
      id = null;
      return packet;
    }
    if (packet.id !== id || packet.count < rows.length) {
      id = packet.id;
      state = newState();
      rows = [];
      points = [];
    }
    for (let n = rows.length; n < packet.count; n++) {
      const row = decode(simulatedFrame(n + 1));
      if (!n || packet.cuts.includes(n)) row[6] = 1;
      rows.push(row);
      points.push(ingest(state, row));
      if (points.length > 301) points.shift();
    }
    return { ...packet, source: 'demo', rows, points: points.slice(), metrics: metrics(state) };
  };
}
