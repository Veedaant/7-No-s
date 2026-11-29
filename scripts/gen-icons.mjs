// Generates the PWA icons (no dependencies). Run: npm run icons
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

const OUT = new URL('../apps/web/public/icons/', import.meta.url);
mkdirSync(OUT, { recursive: true });

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};
const png = (w, h, rgba) => {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6;
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
};

// A bold "7" as a polygon in unit coordinates.
const SEVEN = [[0.27, 0.23], [0.75, 0.23], [0.75, 0.335], [0.54, 0.79], [0.40, 0.79], [0.59, 0.335], [0.27, 0.335]];
const inPoly = (x, y, poly) => {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};
const inRoundRect = (x, y, r) => {
  const cx = Math.min(Math.max(x, r), 1 - r), cy = Math.min(Math.max(y, r), 1 - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
};
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));

function render(size, { maskable }) {
  const buf = Buffer.alloc(size * size * 4);
  const SS = 3;
  const c1 = [31, 107, 255], c2 = [14, 165, 233];
  const scale = maskable ? 0.78 : 1;
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
        const x = (px + (sx + 0.5) / SS) / size, y = (py + (sy + 0.5) / SS) / size;
        if (!maskable && !inRoundRect(x, y, 0.22)) continue;
        const bg = mix(c1, c2, (x + y) / 2);
        const ux = 0.5 + (x - 0.5) / scale, uy = 0.5 + (y - 0.5) / scale;
        const white = inPoly(ux, uy, SEVEN);
        const col = white ? [200, 243, 29] : bg;
        r += col[0]; g += col[1]; b += col[2]; a += 1;
      }
      const i = (py * size + px) * 4;
      const n = SS * SS;
      if (a) { buf[i] = r / a; buf[i + 1] = g / a; buf[i + 2] = b / a; buf[i + 3] = Math.round((a / n) * 255); }
    }
  }
  return png(size, size, buf);
}

writeFileSync(new URL('icon-192.png', OUT), render(192, { maskable: false }));
writeFileSync(new URL('icon-512.png', OUT), render(512, { maskable: false }));
writeFileSync(new URL('icon-maskable-512.png', OUT), render(512, { maskable: true }));
writeFileSync(new URL('apple-touch-icon.png', OUT), render(180, { maskable: true }));
console.log('Icons written to apps/web/public/icons');
