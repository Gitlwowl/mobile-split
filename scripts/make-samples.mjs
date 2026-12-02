// 動作テスト用のサンプル PDF（5ページ）と画像（3枚）を test-samples/ に生成する
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { canvas } from './png.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'test-samples');
mkdirSync(out, { recursive: true });

// ---- PDF ----
function makePdf(pages) {
  const objs = [];
  const add = (s) => {
    objs.push(s);
    return objs.length;
  };
  const catalog = add(''); // 1
  const pagesObj = add(''); // 2
  const font = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const kids = [];
  pages.forEach((p, i) => {
    const content = [
      '0 0.32 0.76 rg 40 742 515 60 re f',
      'BT /F1 28 Tf 1 1 1 rg 56 762 Td (' + p.title + ') Tj ET',
      ...p.lines.map((l, j) => `BT /F1 16 Tf 0.1 0.1 0.1 rg 56 ${690 - j * 28} Td (${l}) Tj ET`),
      `0.9 0.94 1 rg 56 120 ${100 + i * 80} 200 re f`,
      `BT /F1 12 Tf 0.3 0.3 0.3 rg 260 40 Td (Page ${i + 1} / ${pages.length}) Tj ET`,
    ].join('\n');
    const stream = add(`<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}\nendstream`);
    kids.push(
      add(
        `<< /Type /Page /Parent ${pagesObj} 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${font} 0 R >> >> /Contents ${stream} 0 R >>`,
      ),
    );
  });
  objs[catalog - 1] = `<< /Type /Catalog /Pages ${pagesObj} 0 R >>`;
  objs[pagesObj - 1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`;

  let body = '%PDF-1.4\n';
  const offsets = [];
  objs.forEach((o, i) => {
    offsets.push(Buffer.byteLength(body));
    body += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = Buffer.byteLength(body);
  body += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  offsets.forEach((o) => (body += `${String(o).padStart(10, '0')} 00000 n \n`));
  body += `trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body, 'latin1');
}

const pages = Array.from({ length: 5 }, (_, i) => ({
  title: `Sample Slide ${i + 1}`,
  lines: [
    'MobileSplit test document.',
    `This is page ${i + 1}. Use Next / Prev to move.`,
    'Zoom in to check the text stays sharp.',
    ...Array.from({ length: 12 }, (_, k) => `Line ${k + 1}: lorem ipsum dolor sit amet, consectetur.`),
  ],
}));
writeFileSync(join(out, 'sample-slides.pdf'), makePdf(pages));

// ---- 画像 ----
const colors = [
  [0, 81, 195, 255],
  [26, 127, 55, 255],
  [190, 60, 30, 255],
];
colors.forEach((col, i) => {
  const c = canvas(900, 1200, [250, 250, 245, 255]);
  c.rect(0, 0, 900, 140, col);
  for (let k = 0; k < 30; k++) c.rect(60, 200 + k * 32, k % 5 === 4 ? 420 : 780, 12, [60, 60, 60, 255]);
  // ページ番号ブロック
  for (let k = 0; k <= i; k++) c.rect(60 + k * 80, 1120, 60, 40, col);
  writeFileSync(join(out, `textbook-${i + 1}.png`), c.png());
});

console.log('test-samples/ にサンプルを生成しました');
