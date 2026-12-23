import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import https from 'node:https';
import { launch } from '../server/start.mjs';

test('HTTPS on loopback validates pinned server certificate, serves shell and issues secure session cookie', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'as4-tls-')),
    cert = join(dir, 'test.pem'),
    key = join(dir, 'test.key');
  execFileSync(
    'openssl',
    [
      'req',
      '-x509',
      '-nodes',
      '-newkey',
      'rsa:2048',
      '-keyout',
      key,
      '-out',
      cert,
      '-days',
      '1',
      '-subj',
      '/CN=localhost',
      '-addext',
      'subjectAltName=IP:127.0.0.1,DNS:localhost',
    ],
    { stdio: 'ignore' },
  );
  const s = await launch({ dir, cert, key, port: 0 });
  const request = (path, body) =>
    new Promise((ok, no) => {
      const req = https.request(
        s.origin + path,
        {
          ca: readFileSync(cert),
          method: body ? 'POST' : 'GET',
          headers: { Origin: s.origin, 'X-AnkleScope': '1', 'Content-Type': 'application/json' },
        },
        (res) => {
          let text = '';
          res.on('data', (b) => (text += b));
          res.on('end', () => ok({ status: res.statusCode, headers: res.headers, text }));
        },
      );
      req.on('error', no);
      req.end(body ? JSON.stringify(body) : undefined);
    });
  try {
    const home = await request('/');
    assert.equal(home.status, 200);
    assert.match(home.text, /app.webmanifest/);
    const login = await request('/api/t/login', { secret: readFileSync(s.auth.file, 'utf8').trim() });
    assert.equal(login.status, 200);
    const flags = login.headers['set-cookie'][0].split('; ').slice(1);
    for (const field of ['SameSite=Strict', 'Secure', 'HttpOnly', 'Path=/api/', 'Max-Age=43200'])
      assert.ok(flags.includes(field));
  } finally {
    s.server.closeAllConnections();
    await new Promise((r) => s.server.close(r));
  }
});
