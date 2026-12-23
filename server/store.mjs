import { DatabaseSync } from 'node:sqlite';
import { SCHEMA, workspace } from './workspace.mjs';
export { Failure } from './workspace.mjs';

export function openStore(location, auth, secure, clinic) {
  const db = new DatabaseSync(location);
  db.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=3000;');
  db.exec(SCHEMA);
  const run = (sql, ...params) => db.prepare(sql).run(...params);
  const get = (sql, ...params) => db.prepare(sql).get(...params);
  const all = (sql, ...params) => db.prepare(sql).all(...params);
  function transaction(cb) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = cb();
      db.exec('COMMIT');
      return result;
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }
  const service = workspace({ run, get, all, transaction }, auth, secure, clinic);
  return { handle: service.handle, close: () => db.close() };
}
