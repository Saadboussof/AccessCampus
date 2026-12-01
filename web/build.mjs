import { context, build } from 'esbuild';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { basename } from 'node:path';

const template = await readFile('index.html', 'utf8');

const publishShell = {
  name: 'publish-shell',
  setup(build) {
    build.onEnd(async ({ errors, metafile }) => {
      if (errors.length) return;
      const outputs = Object.keys(metafile.outputs);
      const script = outputs.find(path => path.endsWith('.js'));
      const styles = metafile.outputs[script]?.cssBundle;
      if (!styles) throw new Error('The dashboard build must emit JavaScript and CSS.');
      const html = template.replace('APP_SCRIPT', '/assets/' + basename(script))
        .replace('APP_STYLES', '/assets/' + basename(styles));
      await writeFile('dist/index.html.tmp', html);
      await rename('dist/index.html.tmp', 'dist/index.html');
    });
  },
};

const options = {
  entryPoints: ['src/main.jsx'],
  outdir: 'dist/assets',
  entryNames: 'app-[hash]',
  metafile: true,
  plugins: [publishShell],
  bundle: true,
  format: 'esm',
  jsx: 'automatic',
  target: 'es2022',
  minify: true,
  define: { 'process.env.NODE_ENV': '"production"' },
  loader: { '.png': 'dataurl' },
};

if (process.argv.includes('--watch')) {
  const watcher = await context(options);
  await watcher.watch();
  console.log('Watching web/src/. Reload the dashboard to see changes.');
} else {
  await build(options);
  console.log('Built the AccessCampus dashboard in web/dist/.');
}
