// Generates PWA PNG icons using only Node built-ins (zlib + hand-rolled PNG encoder).
// Usage: node tools/make-icons.js   (writes icons/icon-192.png, icon-512.png, maskable-512.png)
// The geometry mirrors icons/icon.svg (minus the "便" glyph, which is replaced by a simple badge).
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'icons');

const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const C = {
  bg: hex('#fffaf0'), green: hex('#3f8f4a'), orange: hex('#f0731f'), white: hex('#ffffff'),
  wall: hex('#f3e6cc'), glass: hex('#bfe3f0'), door: hex('#2f6b38'), ground: hex('#6b5d4f'),
};

// Shape tests in normalized 0..1 coordinates.
const rect = (x0, y0, x1, y1) => (x, y) => x >= x0 && x < x1 && y >= y0 && y < y1;
const rrect = (x0, y0, x1, y1, r) => (x, y) => {
  if (!(x >= x0 && x < x1 && y >= y0 && y < y1)) return false;
  const cx = Math.min(Math.max(x, x0 + r), x1 - r), cy = Math.min(Math.max(y, y0 + r), y1 - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
};
const circle = (cx, cy, r) => (x, y) => (x - cx) ** 2 + (y - cy) ** 2 <= r * r;

// Storefront layers (bottom to top), shared by all variants.
function storefront() {
  const L = [];
  L.push([C.wall, rect(0.18, 0.40, 0.82, 0.84)]);
  L.push([C.green, rrect(0.12, 0.16, 0.88, 0.38, 0.04)]);           // sign board
  L.push([C.white, circle(0.5, 0.27, 0.075)]);                         // sign badge
  L.push([C.orange, circle(0.5, 0.27, 0.045)]);
  L.push([C.orange, rect(0.12, 0.38, 0.88, 0.43)]);                   // orange stripe
  // striped awning with scalloped edge
  const n = 6, w = 0.76 / n;
  for (let i = 0; i < n; i++) {
    const x0 = 0.12 + i * w, col = i % 2 ? C.white : C.green;
    L.push([col, rect(x0, 0.43, x0 + w, 0.49)]);
    L.push([col, circle(x0 + w / 2, 0.49, w / 2)]);
  }
  L.push([C.glass, rrect(0.23, 0.58, 0.47, 0.76, 0.015)]);            // window
  L.push([C.white, rect(0.345, 0.58, 0.355, 0.76)]);
  L.push([C.door, rrect(0.55, 0.57, 0.77, 0.84, 0.015)]);             // door
  L.push([C.glass, rect(0.58, 0.61, 0.74, 0.78)]);
  L.push([C.ground, rect(0.08, 0.84, 0.92, 0.88)]);
  return L;
}

function scene(maskable) {
  const layers = [];
  if (maskable) {
    layers.push([C.bg, () => true]); // full bleed
    // Keep content inside the 80% safe zone.
    for (const [col, f] of storefront()) layers.push([col, (x, y) => f((x - 0.1) / 0.8, (y - 0.1) / 0.8)]);
  } else {
    layers.push([C.bg, rrect(0, 0, 1, 1, 0.18)]);
    layers.push(...storefront());
  }
  return layers;
}

function render(size, layers, ss = 4) {
  const buf = Buffer.alloc(size * size * 4);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const x = (px + (sx + 0.5) / ss) / size, y = (py + (sy + 0.5) / ss) / size;
          for (let i = layers.length - 1; i >= 0; i--) {
            if (layers[i][1](x, y)) { const c = layers[i][0]; r += c[0]; g += c[1]; b += c[2]; a += 255; break; }
          }
        }
      }
      const n = ss * ss, o = (py * size + px) * 4;
      // un-premultiply so edge colors stay correct against transparency
      const k = a ? 255 / a : 0;
      buf[o] = Math.round(r * k); buf[o + 1] = Math.round(g * k); buf[o + 2] = Math.round(b * k);
      buf[o + 3] = Math.round(a / n);
    }
  }
  return buf;
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(bufs) {
  let c = 0xffffffff;
  for (const b of bufs) for (let i = 0; i < b.length; i++) c = CRC_TABLE[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32([t, data]));
  return Buffer.concat([len, t, data, crc]);
}
function encodePNG(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0; // 8-bit RGBA
  const stride = size * 4, raw = Buffer.alloc((stride + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (stride + 1)] = 0; // filter: none
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0)),
  ]);
}

mkdirSync(OUT, { recursive: true });
for (const [name, size, maskable] of [['icon-192.png', 192, false], ['icon-512.png', 512, false], ['maskable-512.png', 512, true]]) {
  const png = encodePNG(size, render(size, scene(maskable)));
  writeFileSync(join(OUT, name), png);
  console.log(`wrote icons/${name} (${size}x${size}, ${png.length} bytes)`);
}
