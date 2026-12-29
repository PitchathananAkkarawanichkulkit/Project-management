import esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const outDir = path.resolve('dist-server');
fs.mkdirSync(outDir, { recursive: true });

await esbuild.build({
  entryPoints: ['server/index.ts'],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  outfile: path.join(outDir, 'server.cjs'),
  external: ['sql.js', 'mammoth', 'unpdf', 'xlsx', 'mssql', 'msnodesqlv8', 'pg'],
  sourcemap: true,
});

console.log('[build-server] Built dist-server/server.cjs');
