import { build } from 'esbuild';
import { cp, mkdir, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');

async function runBuild() {
  await rm(distDir, { recursive: true, force: true });
  await mkdir(path.join(distDir, 'lib'), { recursive: true });

  await cp(path.join(rootDir, 'manifest.json'), path.join(distDir, 'manifest.json'));
  await cp(path.join(rootDir, 'icons'), path.join(distDir, 'icons'), { recursive: true });
  await cp(path.join(rootDir, 'background'), path.join(distDir, 'background'), { recursive: true });
  await cp(path.join(rootDir, 'content'), path.join(distDir, 'content'), { recursive: true });
  await cp(path.join(rootDir, 'popup'), path.join(distDir, 'popup'), { recursive: true });
  await cp(path.join(rootDir, 'lib', 'local-intelligence.js'), path.join(distDir, 'lib', 'local-intelligence.js'));
  await cp(path.join(rootDir, 'lib', 'vault.js'), path.join(distDir, 'lib', 'vault.js'));

  const outBundle = path.join(distDir, 'lib', 'docx-bundler.js');
  await build({
    entryPoints: [path.join(rootDir, 'lib', 'docx-bundler.js')],
    bundle: true,
    minify: true,
    format: 'esm',
    platform: 'browser',
    target: ['chrome120'],
    outfile: outBundle,
  });

  const info = await stat(outBundle);
  const kb = (info.size / 1024).toFixed(1);
  console.log(`Build complete -> dist/ (docx-bundler.js: ${kb} KB)`);
  console.log('Load dist/ as an unpacked extension at chrome://extensions');
}

runBuild().catch((err) => {
  console.error(err);
  process.exit(1);
});
