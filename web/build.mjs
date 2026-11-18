import { context, build } from 'esbuild';
import { copyFile, mkdir } from 'node:fs/promises';

const options = {
  entryPoints: ['src/main.jsx'],
  outfile: 'dist/assets/app.js',
  bundle: true,
  format: 'esm',
  jsx: 'automatic',
  target: 'es2022',
  minify: true,
  define: { 'process.env.NODE_ENV': '"production"' },
  loader: { '.png': 'dataurl' },
};

await mkdir('dist', { recursive: true });
await copyFile('index.html', 'dist/index.html');
if (process.argv.includes('--watch')) {
  const watcher = await context(options);
  await watcher.watch();
  console.log('Watching web/src/. Reload the dashboard to see changes.');
} else {
  await build(options);
  console.log('Built the AccessCampus dashboard in web/dist/.');
}
