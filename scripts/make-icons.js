// 生成应用图标：深红底上一个地天泰卦（下三阳爻，上三阴爻）。
// 用法：node scripts/make-icons.js（需要 Node 22 以上）
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const BG = [0x8c, 0x2f, 0x1b];
const FG = [0xf6, 0xf4, 0xee];
const OUT = path.join(__dirname, '..', 'public');

// 爻都画在中间 80% 的安全区里，安卓把图标裁成圆形也不会切到。
const LEFT = 0.24;
const RIGHT = 0.76;
const TOP = 0.25;
const BAR = 0.06;
const GAP = 0.036;
const SPLIT = 0.11;

function isBar(u, v) {
  if (u < LEFT || u > RIGHT) return false;
  for (let i = 0; i < 6; i++) {
    const top = TOP + i * (BAR + GAP);
    if (v >= top && v <= top + BAR) {
      const yin = i < 3;
      return !(yin && Math.abs(u - 0.5) < SPLIT / 2);
    }
  }
  return false;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(zlib.crc32(body));
  return Buffer.concat([len, body, crc]);
}

function png(size) {
  const SS = 4;
  const row = size * 3 + 1;
  const raw = Buffer.alloc(row * size);
  for (let y = 0; y < size; y++) {
    raw[y * row] = 0;
    for (let x = 0; x < size; x++) {
      let hits = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          if (isBar((x + (sx + 0.5) / SS) / size, (y + (sy + 0.5) / SS) / size)) hits++;
        }
      }
      const t = hits / (SS * SS);
      for (let c = 0; c < 3; c++) raw[y * row + 1 + x * 3 + c] = Math.round(BG[c] + (FG[c] - BG[c]) * t);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // 每个颜色通道 8 位
  ihdr[9] = 2; // RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

for (const [name, size] of [['icon-192.png', 192], ['icon-512.png', 512], ['apple-touch-icon.png', 180]]) {
  fs.writeFileSync(path.join(OUT, name), png(size));
  console.log('已生成 public/' + name);
}
