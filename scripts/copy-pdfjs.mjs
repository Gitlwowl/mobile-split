// PDF.js の cMap（日本語等）と標準フォントを public/pdfjs にコピーする。
// 実行時に CDN を使わず、Service Worker で事前キャッシュするため。
import { cpSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'node_modules', 'pdfjs-dist');
const dest = join(root, 'public', 'pdfjs');

for (const dir of ['cmaps', 'standard_fonts']) {
  const from = join(src, dir);
  if (!existsSync(from)) throw new Error(`pdfjs-dist/${dir} が見つかりません。npm install を実行してください。`);
  mkdirSync(join(dest, dir), { recursive: true });
  cpSync(from, join(dest, dir), { recursive: true });
}
console.log('PDF.js の cMap / 標準フォントを public/pdfjs にコピーしました');
