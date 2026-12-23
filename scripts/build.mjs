import { build } from 'esbuild';
import { cpSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
process.chdir(fileURLToPath(new URL('..', import.meta.url)));
mkdirSync('dist', { recursive: true });
cpSync('public', 'dist', { recursive: true });
await build({
  absWorkingDir: process.cwd(),
  bundle: true,
  entryPoints: ['src/index.jsx'],
  outfile: 'dist/orbit-sync.js',
  target: ['chrome100'],
  minify: true,
  define: { 'process.env.NODE_ENV': '"production"' },
  legalComments: 'inline',
  jsx: 'automatic',
  logLevel: 'info',
});
const files = [...readdirSync('public'), 'orbit-sync.js', 'orbit-sync.css'].sort().map((k) => '/' + k);
const script = readFileSync('scripts/worker.js', 'utf8');
const hash = createHash('sha256').update(script);
for (const x of files) hash.update(readFileSync('dist' + x));
writeFileSync(
  'dist/sw.js',
  script.replace('ASSETS', JSON.stringify(files)).replace('CACHE_KEY', hash.digest('hex').slice(0, 16)),
);
