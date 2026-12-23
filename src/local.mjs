// Summaries may be listed without materialising an entire training history.
// Store raw rows in 256-frame chunks. A live checkpoint only updates the tail.
const SIZE = 256;
let db;
function database() {
  if (db) return db;
  db = new Promise((resolve, reject) => {
    const req = indexedDB.open('anklescope-r4-v1', 2);
    req.onupgradeneeded = (e) => {
      const conn = req.result;
      if (!e.oldVersion) {
        conn.createObjectStore('sessions', { keyPath: 'id' }).createIndex('when', 'started');
        conn.createObjectStore('settings');
      }
      const chunks = conn.createObjectStore('frames');
      if (e.oldVersion === 1) {
        const cursor = req.transaction.objectStore('sessions').openCursor();
        cursor.onsuccess = () => {
          const c = cursor.result;
          if (!c) return;
          const { rows, ...meta } = c.value;
          for (let i = 0; i < rows.length; i += SIZE)
            chunks.put(rows.slice(i, i + SIZE), [meta.id, i / SIZE]);
          c.update({ ...meta, rowCount: rows.length });
          c.continue();
        };
      }
    };
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      req.result.onversionchange = () => {
        req.result.close();
        db = null;
      };
      resolve(req.result);
    };
  }).catch((e) => {
    db = null;
    throw e;
  });
  return db;
}
async function transact(name, mode, cb) {
  const conn = await database();
  return new Promise((resolve, reject) => {
    const tx = conn.transaction(name, mode);
    const req = cb(tx.objectStore(name));
    tx.oncomplete = () => resolve(req.result);
    tx.onabort = () => reject(tx.error || Error('storage'));
  });
}
export const getSetting = (k) => transact('settings', 'readonly', (s) => s.get(k));
export const setSetting = (k, v) =>
  transact('settings', 'readwrite', (s) => (v == null ? s.delete(k) : s.put(v, k)));
export const getSessions = () =>
  transact('sessions', 'readonly', (s) => s.index('when').getAll()).then((s) => s.reverse());
const range = (id) => IDBKeyRange.bound([id, 0], [id, Number.MAX_SAFE_INTEGER]);
async function transaction(mode, action) {
  const conn = await database();
  return new Promise((resolve, reject) => {
    const tx = conn.transaction(['sessions', 'frames'], mode);
    tx.onabort = () => reject(tx.error || Error('storage'));
    try {
      const done = action(tx.objectStore('sessions'), tx.objectStore('frames'));
      tx.oncomplete = () => {
        try {
          resolve(done?.());
        } catch (e) {
          reject(e);
        }
      };
    } catch (e) {
      tx.abort();
      reject(e);
    }
  });
}
export const getSession = (id) =>
  transaction('readonly', (meta, frames) => {
    const m = meta.get(id),
      f = frames.getAll(range(id));
    return () => {
      if (!m.result) return null;
      const rows = f.result.flat();
      if (rows.length !== m.result.rowCount) throw Error('storage');
      return { ...m.result, rows };
    };
  });
export function putSession({ rows, ...meta }, saved = 0) {
  const end = rows.length;
  return transaction('readwrite', (sessions, frames) => {
    for (let i = Math.floor(saved / SIZE) * SIZE; i < end; i += SIZE) {
      frames.put(rows.slice(i, Math.min(end, i + SIZE)), [meta.id, i / SIZE]);
    }
    sessions.put({ ...meta, rowCount: end });
    return () => end;
  });
}
export const removeSession = (id) =>
  transaction('readwrite', (sessions, frames) => {
    sessions.delete(id);
    frames.delete(range(id));
  });
export const markSaved = (id, owner) =>
  transaction('readwrite', (sessions) => {
    const req = sessions.get(id);
    req.onsuccess = () => {
      const r = req.result;
      if (r?.owner === owner && !r.draft) sessions.put({ ...r, sent: true });
    };
  });
export async function api(path, body, method = body === undefined ? 'GET' : 'POST', timeout = 8500) {
  const abort = new AbortController(),
    timer = setTimeout(() => abort.abort(), timeout);
  try {
    const r = await fetch('/api/' + path, {
      method,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      credentials: 'same-origin',
      headers: { 'X-AnkleScope': '1', 'Content-Type': 'application/json' },
      cache: 'no-store',
      signal: abort.signal,
    });
    const data = await r.json();
    if (!r.ok) throw Object.assign(Error(data.error || 'server'), { code: r.status });
    return data;
  } catch (e) {
    if (e.code && e.code >= 400) throw e;
    throw Error('offline');
  } finally {
    clearTimeout(timer);
  }
}
