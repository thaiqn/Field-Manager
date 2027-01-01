// Bundles each page's script from client/ into public/js/.
import { build } from 'esbuild';
import { rmSync } from 'node:fs';

rmSync('public/js', { recursive: true, force: true });
await build({
  entryPoints: ['landing.js', 'create-meet.js', 'qr.js', 'demo.js', 'print-app.jsx', 'director-app.jsx', 'admin-app.jsx', 'official-app.jsx', 'spectator-app.jsx', 'results-app.jsx', 'display-app.jsx'].map(f => 'client/' + f),
  outdir: 'public/js', chunkNames: 'shared-[hash]',
  bundle: true, splitting: true, format: 'esm', minify: true, target: 'es2020',
  define: { 'process.env.NODE_ENV': '"production"' }, logLevel: 'info',
});
