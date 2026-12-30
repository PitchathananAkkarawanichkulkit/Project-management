import esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const outDir = path.resolve('api');
fs.mkdirSync(outDir, { recursive: true });

await esbuild.build({
  entryPoints: ['server/vercelApi.ts'],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  outfile: path.join(outDir, 'index.js'),
  external: ['pg', 'pg-native', 'mammoth', 'unpdf', 'xlsx', 'sql.js', 'mssql', 'msnodesqlv8'],
  footer: {
    js: '\nif (module.exports && typeof module.exports.default === "function") { module.exports = module.exports.default; }\n',
  },
  sourcemap: false,
});

console.log('[build-api] Built api/index.js for Vercel Serverless');
