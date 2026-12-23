import { key, hash } from './auth.mjs';
import { readFileSync, writeFileSync, mkdirSync, chmodSync } from 'node:fs';
import { join } from 'node:path';
export function init(dir) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = join(dir, 'therapist.txt');
  function pass() {
    try {
      return readFileSync(file, 'utf8').trim();
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
      const value = key();
      writeFileSync(file, value + '\n', { mode: 0o600, flag: 'wx' });
      return value;
    }
  }
  const value = process.env.THERAPIST_KEY || pass();
  if (value.length < 24) throw Error('Use a private random THERAPIST_KEY of at least 24 characters.');
  if (!process.env.THERAPIST_KEY) chmodSync(file, 0o600);
  return { hash: hash(value), file };
}
