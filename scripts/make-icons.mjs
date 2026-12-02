// アプリアイコン（白背景・青の上下分割パネル）を生成する
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { canvas } from './png.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'public', 'icons');
mkdirSync(out, { recursive: true });

const BLUE = [0, 81, 195, 255]; // DADS 系の青 (#0051C3)
const LIGHT = [232, 241, 254, 255];
const WHITE = [255, 255, 255, 255];

function icon(size) {
  const c = canvas(size, size, WHITE);
  const s = size / 512;
  // 外枠
  c.roundRect(72 * s, 72 * s, 368 * s, 368 * s, 48 * s, BLUE);
  // 上下 3 つのパネル
  const inner = { x: 100 * s, w: 312 * s };
  const panes = [
    [100, 96],
    [208, 96],
    [316, 96],
  ];
  panes.forEach(([y, h], i) => {
    c.roundRect(inner.x, y * s, inner.w, h * s, 16 * s, i === 2 ? WHITE : LIGHT);
  });
  // 3 枚目（原稿）に文字の線
  for (let i = 0; i < 3; i++) c.rect(128 * s, (336 + i * 22) * s, (i === 2 ? 150 : 256) * s, 8 * s, BLUE);
  return c.png();
}

writeFileSync(join(out, 'icon-192.png'), icon(192));
writeFileSync(join(out, 'icon-512.png'), icon(512));
writeFileSync(join(out, 'apple-touch-icon.png'), icon(180));
writeFileSync(
  join(root, 'public', 'favicon.svg'),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" fill="#fff"/><rect x="72" y="72" width="368" height="368" rx="48" fill="#0051C3"/><rect x="100" y="100" width="312" height="96" rx="16" fill="#E8F1FE"/><rect x="100" y="208" width="312" height="96" rx="16" fill="#E8F1FE"/><rect x="100" y="316" width="312" height="96" rx="16" fill="#fff"/></svg>\n`,
);
console.log('アイコンを生成しました');
