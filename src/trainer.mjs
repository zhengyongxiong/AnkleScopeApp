import { Radio } from './radio.mjs';
import {
  getSetting,
  setSetting,
  getSessions,
  getSession,
  putSession,
  removeSession,
  api,
  markSaved,
} from './session-store.mjs';
import { phoneRelay } from './relay.mjs';
import { showcase, studioRoom } from './mode.mjs';
import { ingest, metrics, newState, snapshot, MAX_ROWS } from '../shared/telemetry.mjs';

const zero = () => ({ points: [], metric: metrics(newState()), now: null });
const online = () => navigator.onLine;
const onLoopback = () => ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
const shortRecord = ({ id, owner, started, finished, side, source, metrics, draft, sent }) => ({
  id,
  owner,
  started,
  finished,
  side,
  source,
  metrics,
  draft,
  sent,
});
const stopErrors = new Set(['expired', 'scope', 'invalid', 'conflict']);
export class Trainer {
  constructor() {
    this.state = {
      phase: 'idle',
      link: null,
      clinic: 'AnkleScope Lab',
      side: 'R',
      ready: false,
      working: false,
      records: [],
      conn: { phase: 'off' },
      notice: '',
      syncError: '',
      online: online(),
      ...zero(),
    };
    this.listeners = new Set();
    this.radio = new Radio(this.connection, this.frame);
    if (studioRoom) this.relay = phoneRelay(this, studioRoom);
    this.init();
  }
  subscribe = (fn) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  get = () => this.state;
  patch = (changes) => {
    this.state = { ...this.state, ...changes };
    this.listeners.forEach((fn) => fn());
  };
  notice = (notice) => this.patch({ notice });
  async init() {
    try {
      const [link, side] = await Promise.all([getSetting('link'), getSetting('side')]);
      await this.records();
      this.patch({ link, side: side || 'R', ready: true });
    } catch {
      this.patch({ notice: 'storage', ready: true, noStorage: true });
    }
    this.recheck();
    window.addEventListener('online', this.recheck);
    window.addEventListener('pageshow', (e) => {
      if (e.persisted) location.reload();
    });
    window.addEventListener('offline', () => this.patch({ online: false }));
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        if (this.state.phase === 'run') this.pause('hidden');
      } else this.recheck();
    });
    window.addEventListener('pagehide', () => {
      if (this.state.phase === 'run') this.pause('hidden');
      this.radio.disconnect();
      this.release?.();
      this.release = null;
    });
    setInterval(() => {
      if (!document.hidden && (online() || onLoopback())) this.recheck();
    }, 12000);
    setInterval(() => {
      if (this.state.phase === 'run') {
        this.saveDraft();
        this.live();
      }
    }, 1100);
  }
  async records() {
    const values = await getSessions();
    this.patch({ records: values.filter((v) => v.id !== this.session?.id).map(shortRecord) });
  }
  recheck = async () => {
    if (showcase) return;
    if (!online() && !onLoopback()) return this.patch({ online: false });
    if (this.checking || this.linkBusy) return;
    const old = this.epoch ?? 0;
    this.checking = true;
    try {
      const { linked, clinic } = await api('p/me');
      if (old !== (this.epoch ?? 0)) return;
      const before = this.state.link;
      if (before?.binding !== linked?.binding) {
        await setSetting('link', linked);
        if (before && this.session?.owner === before.binding) this.notice('revoked');
      }
      this.patch({ online: true, clinic, link: linked });
      if (linked) await this.sync();
    } catch (e) {
      this.patch({ online: false });
    } finally {
      this.checking = false;
    }
  };
  async bind(code) {
    this.linkBusy = true;
    this.epoch = (this.epoch || 0) + 1;
    try {
      const { linked } = await api('p/link', { code, consent: true });
      await setSetting('link', linked);
      this.patch({ link: linked, online: true, syncError: '' });
    } finally {
      this.linkBusy = false;
    }
  }
  async unlink() {
    this.linkBusy = true;
    this.epoch = (this.epoch || 0) + 1;
    try {
      await api('p/unlink', { owner: this.state.link?.binding });
      await setSetting('link', null);
      this.patch({ link: null, syncError: '' });
    } finally {
      this.linkBusy = false;
    }
  }
  chooseSide = (side) => {
    if (!this.session) {
      this.patch({ side });
      setSetting('side', side).catch(() => this.notice('storage'));
    }
  };
  connection = (conn) => {
    if (conn.phase === 'on' && this.session) {
      const different =
        conn.source !== this.session.source ||
        (conn.source === 'ble' && this.sessionDevice && this.radio.device?.id !== this.sessionDevice);
      if (different) {
        this.radio.disconnect('different');
        return;
      }
    }
    if (conn.phase === 'off' && this.state.phase === 'run') this.pause();
    this.patch({
      conn,
      ...(conn.phase === 'off' ? { now: null } : {}),
      ...(conn.error ? { notice: conn.error } : {}),
    });
    if (!this.session && conn.phase === 'off') this.patch(zero());
  };
  connect = () => {
    if (showcase) return this.demo();
    this.notice('');
    return this.radio.connect();
  };
  disconnect = () => {
    this.radio.disconnect();
    this.notice('');
  };
  demo = () => {
    this.notice('');
    this.radio.demo();
    this.start();
  };
  frame = (row) => {
    const running = this.state.phase === 'run';
    if (this.state.phase === 'paused' && this.state.now && this.state.conn.phase === 'on') {
      return;
    }
    if (running) {
      if (this.first) {
        row[6] = 1;
        this.first = false;
      }
      const point = ingest(this.calc, row);
      if (!point) return;
      this.session.rows.push(row);
      this.graph.push(point);
      this.relay?.publish();
      if (this.graph.length > 305) this.graph.shift();
      if (this.session.rows.length >= MAX_ROWS || this.calc.elapsed >= 1800000) {
        this.pause('max');
        return;
      }
    }
    const time = performance.now();
    if (
      this.lastView &&
      time - this.lastView < (showcase ? 30 : 70) &&
      this.state.now &&
      !!(row[4] & 1) === this.state.now.contact
    )
      return;
    this.lastView = time;
    this.patch({
      now: snapshot(row),
      ...(running ? { points: this.graph.slice(), metric: metrics(this.calc) } : {}),
    });
  };
  start = () => {
    if (this.session || this.state.conn.phase !== 'on' || !this.state.ready || this.state.noStorage)
      return;
    if (this.acquiring) return;
    if (showcase || !navigator.locks) return this.begin();
    this.acquiring = true;
    navigator.locks
      .request('as-r4-recording', { ifAvailable: true }, (lock) => {
        this.acquiring = false;
        if (!lock) {
          if (this.state.conn.source === 'demo') this.radio.disconnect();
          this.notice('busy');
          return;
        }
        if (this.state.conn.phase !== 'on' || this.session) return;
        return new Promise((release) => {
          this.release = release;
          this.begin();
        });
      })
      .catch(() => {
        this.acquiring = false;
        this.notice('busy');
      });
  };
  begin = () => {
    const source = this.state.conn.source;
    this.savedRows = 0;
    this.sessionDevice = this.radio.device?.id;
    this.session = {
      id: crypto.randomUUID(),
      source,
      side: this.state.side,
      started: Date.now(),
      rows: [],
      owner: this.state.link?.binding || null,
    };
    this.calc = newState();
    this.graph = [];
    this.first = true;
    this.patch({
      phase: 'run',
      notice: '',
      points: [],
      metric: metrics(this.calc),
      source,
      owner: this.session.owner,
      full: false,
    });
    this.relay?.publish();
    this.screen(true);
  };
  async screen(on) {
    try {
      if (!on) {
        await this.wake?.release();
        this.wake = null;
        return;
      }
      if (navigator.wakeLock) {
        const lock = await navigator.wakeLock.request('screen');
        if (this.state.phase === 'run') this.wake = lock;
        else await lock.release();
      }
    } catch {}
  }
  pause = (notice = '') => {
    if (this.state.phase !== 'run') return;
    this.patch({
      phase: 'paused',
      notice,
      full: notice === 'max',
      metric: metrics(this.calc),
      points: this.graph.slice(),
    });
    this.relay?.publish();
    this.radio.demoPaused = true;
    this.screen(false);
    this.saveDraft();
    this.live(true);
  };
  resume = () => {
    if (this.state.phase !== 'paused' || this.state.full) return;
    if (this.session.source === 'demo' && this.state.conn.source !== 'demo') this.radio.demo();
    if (this.state.conn.phase !== 'on' || this.session.source !== this.state.conn.source) return;
    this.first = true;
    this.radio.demoPaused = false;
    this.patch({ phase: 'run', notice: '' });
    this.relay?.publish();
    this.screen(true);
  };
  async saveDraft() {
    if (showcase || !this.session || this.calc.elapsed < 200) return;
    const item = { ...this.session, draft: true, finished: Date.now(), metrics: metrics(this.calc) };
    try {
      const end = await putSession(item, this.savedRows);
      if (this.session?.id === item.id) this.savedRows = Math.max(this.savedRows, end);
    } catch {
      this.notice('storage');
    }
  }
  async live(stop = false) {
    const s = this.session;
    if (
      !s?.owner ||
      s.owner !== this.state.link?.binding ||
      !this.state.online ||
      (!stop && (this.livePending || s.rows.length < 2))
    )
      return;
    const m = metrics(this.calc);
    const body = stop
      ? { id: s.id, owner: s.owner, stop: true }
      : { ...s, rows: s.rows.slice(-300), elapsed: m.elapsed, hits: m.hits, avg: m.avg };
    this.livePending = true;
    try {
      await api('p/live', body, 'POST', 3500);
    } catch (e) {
      if (e.message === 'offline') this.patch({ online: false });
      else if (['expired', 'scope'].includes(e.message)) this.recheck();
    } finally {
      this.livePending = false;
    }
  }
  async finish(discard = false) {
    if (!this.session || this.state.working) return;
    if (this.state.phase === 'run') this.pause();
    if (!discard && this.calc.elapsed < 200) {
      this.notice('short');
      return;
    }
    this.patch({ working: true });
    const s = { ...this.session, finished: Date.now(), metrics: metrics(this.calc), draft: false };
    try {
      if (discard) await removeSession(s.id);
      else await putSession(s, this.savedRows);
      this.relay?.finish(s, discard);
      this.session = null;
      this.calc = null;
      this.graph = [];
      this.release?.();
      this.release = null;
      const demo = s.source === 'demo';
      if (demo) this.radio.disconnect();
      else if (this.radio.last) this.patch({ now: snapshot(this.radio.last) });
      this.patch({
        phase: 'idle',
        source: null,
        owner: null,
        notice: '',
        full: false,
        points: [],
        metric: metrics(newState()),
      });
      await this.records();
      if (!discard) this.sync();
      return discard ? null : s;
    } catch {
      this.notice('storage');
    } finally {
      this.patch({ working: false });
    }
  }
  async rescue(item) {
    const save = async () => {
      const current = await getSession(item.id);
      if (!current?.draft || current.id === this.session?.id) throw Error('busy');
      await putSession({ ...current, draft: false }, current.rows.length);
      await this.records();
      this.sync();
    };
    if (!navigator.locks) return save();
    return navigator.locks.request('as-r4-recording', { ifAvailable: true }, (lock) => {
      if (!lock) throw Error('busy');
      return save();
    });
  }
  async remove(id) {
    if (this.session?.id === id) return;
    const remove = async () => {
      await removeSession(id);
      await this.records();
    };
    if (!navigator.locks || !this.state.records.find((r) => r.id === id)?.draft) return remove();
    return navigator.locks.request('as-r4-recording', { ifAvailable: true }, (lock) => {
      if (!lock) throw Error('busy');
      return remove();
    });
  }
  sync = async () => {
    if (this.syncing) {
      this.rerun = true;
      return;
    }
    const binding = this.state.link?.binding;
    if (!binding || !this.state.records.some((x) => x.owner === binding && !x.sent && !x.draft)) return;
    this.syncing = true;
    this.patch({ syncError: '', sending: true });
    try {
      const list = await getSessions();
      for (const meta of list.reverse()) {
        if (meta.draft || meta.sent || meta.owner !== binding || this.state.link?.binding !== binding)
          continue;
        const item = await getSession(meta.id);
        if (!item || item.sent || item.draft || item.owner !== binding) continue;
        try {
          const result = await api('p/sessions', { ...item, metrics: undefined }, 'POST', 20000);
          if (result.id !== item.id) throw Error('server');
          await markSaved(item.id, binding);
        } catch (e) {
          if (!['invalid', 'conflict'].includes(e.message)) throw e;
          this.patch({ syncError: e.message });
        }
      }
      this.patch({ online: true });
    } catch (e) {
      const syncError = stopErrors.has(e.message) ? e.message : 'offline';
      this.patch({ syncError, ...(syncError === 'offline' ? { online: false } : {}) });
    } finally {
      this.syncing = false;
      this.patch({ sending: false });
      await this.records().catch(() => this.notice('storage'));
      if (this.rerun) {
        this.rerun = false;
        this.sync();
      }
    }
  };
}
