// Generates the PNG home-screen icons with no image libraries (just zlib).
// Full-bleed square so iOS/Android can apply their own mask. Run: npm run icons
import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';

const BG = [0x1f, 0x6f, 0x5c];
const FG = [0xf8, 0xf4, 0xea];

function crc32(buf) {
  let c,
    crc = 0xffffffff;
  for (const b of buf) {
    c = (crc ^ b) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

// Shape in unit coords (0..1): speech bubble (ellipse + tail) with a small fish cut out.
function inside(x, y) {
  const bx = (x - 0.5) / 0.32,
    by = (y - 0.47) / 0.26;
  const bubble = bx * bx + by * by <= 1;
  // tail: triangle under the bubble, bottom left
  const tail = y > 0.6 && y < 0.8 && x > 0.3 && x < 0.42 && x - 0.3 < (0.8 - y) * 0.6 + 0.0 && x > 0.3 + (y - 0.6) * 0.05;
  // fish body (ellipse) + tail triangle, cut out of the bubble
  const fx = (x - 0.46) / 0.12,
    fy = (y - 0.47) / 0.07;
  const fishBody = fx * fx + fy * fy <= 1;
  const fishTail = x > 0.57 && x < 0.66 && Math.abs(y - 0.47) < (x - 0.57) * 0.9;
  const eyeX = (x - 0.41) / 0.018,
    eyeY = (y - 0.46) / 0.018;
  const eye = eyeX * eyeX + eyeY * eyeY <= 1;
  const fish = (fishBody || fishTail) && !eye;
  return (bubble || tail) && !fish;
}

function png(size) {
  const ss = 4; // supersampling for smooth edges
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      let hits = 0;
      for (let sy = 0; sy < ss; sy++)
        for (let sx = 0; sx < ss; sx++) if (inside((x + (sx + 0.5) / ss) / size, (y + (sy + 0.5) / ss) / size)) hits++;
      const t = hits / (ss * ss);
      const o = y * (size * 3 + 1) + 1 + x * 3;
      for (let c = 0; c < 3; c++) raw[o + c] = Math.round(BG[c] * (1 - t) + FG[c] * t);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const out = new URL('../public/', import.meta.url);
for (const [name, size] of [
  ['icon-192.png', 192],
  ['icon-512.png', 512],
  ['apple-touch-icon.png', 180],
]) {
  writeFileSync(new URL(name, out), png(size));
  console.log('wrote', name);
}
