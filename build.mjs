import { build } from 'esbuild';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.join(root, 'dist');
await fs.mkdir(distDir, { recursive: true });

const result = await build({
  entryPoints: [path.join(root, 'src/main.js')],
  bundle: true,
  format: 'iife',
  target: ['chrome110'],
  minify: true,
  legalComments: 'none',
  write: false,
  loader: {
    '.wasm': 'binary',
  },
  define: {
    'process.env.NODE_ENV': '"production"',
  },
  plugins: [
    {
      name: 'node-module-shim',
      setup(builder) {
        builder.onResolve({ filter: /^node:module$/ }, () => ({
          path: 'node:module',
          namespace: 'node-shim',
        }));
        builder.onLoad({ filter: /.*/, namespace: 'node-shim' }, () => ({
          contents:
            'export function createRequire() { throw new Error("createRequire is not available in the browser"); }',
          loader: 'js',
        }));
      },
    },
  ],
  logLevel: 'info',
});

const js = result.outputFiles[0].text;
const css = await fs.readFile(path.join(root, 'src/styles.css'), 'utf8');
const template = await fs.readFile(path.join(root, 'src/index.html'), 'utf8');

if (!template.includes('/*__STYLES__*/') || !template.includes('<!--__SCRIPT__-->')) {
  throw new Error('В шаблоне не найдены маркеры для сборочных файлов');
}

let html = template.replace('/*__STYLES__*/', () => css);
html = html.replace('<!--__SCRIPT__-->', () =>
  `<script>${js.replace(/<\/script/gi, '<\\/script')}</script>`,
);

const outFile = path.join(distDir, 'Kubik3D.html');
await fs.writeFile(outFile, html, 'utf8');
const bytes = (await fs.stat(outFile)).size;
console.log(`\nГотово: ${outFile}`);
console.log(`Размер: ${(bytes / 1024 / 1024).toFixed(2)} МБ`);

const external = /(src|href)="(?!data:|#|\.\/|about:)[^"]+"/gi;
const matches = [...html.matchAll(external)];
if (matches.length) {
  console.warn('Внешние ссылки в HTML:', matches.slice(0, 5).map((m) => m[0]));
}
