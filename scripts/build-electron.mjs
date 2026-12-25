import esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const outDir = path.resolve('dist-electron');
fs.mkdirSync(outDir, { recursive: true });

await esbuild.build({
  entryPoints: ['electron/main.ts'],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  outfile: path.join(outDir, 'main.cjs'),
  external: ['electron', 'sql.js', 'mammoth', 'unpdf', 'xlsx'],
  sourcemap: true,
});

await esbuild.build({
  entryPoints: ['electron/preload.ts'],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  outfile: path.join(outDir, 'preload.cjs'),
  external: ['electron'],
  sourcemap: true,
});

console.log('[build-electron] Built dist-electron/main.cjs and dist-electron/preload.cjs');
