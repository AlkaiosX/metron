import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
await build({
  entryPoints: [path.join(root, 'scripts/friends-firebase-entry.js')],
  outfile: path.join(root, 'static/friends-firebase.mjs'),
  bundle: true, minify: true, format: 'esm', platform: 'browser',
  target: ['es2020'], legalComments: 'external', sourcemap: false
});
console.log('Built the local Friends Firebase SDK.');
