import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

// Generates a crisp 256x256 PNG embedded in a standard Windows .ico file
// Royal-blue gradient rounded square with clean white geometric "PM" / signal mark
const size = 256;
const rgba = Buffer.alloc(size * size * 4);

function setPx(x, y, r, g, b, a = 255) {
  if (x < 0 || y < 0 || x >= size || y >= size) return;
  const idx = (y * size + x) * 4;
  if (a === 255) {
    rgba[idx] = r;
    rgba[idx + 1] = g;
    rgba[idx + 2] = b;
    rgba[idx + 3] = 255;
  } else {
    const alpha = a / 255;
    const inv = 1 - alpha;
    rgba[idx] = Math.round(r * alpha + rgba[idx] * inv);
    rgba[idx + 1] = Math.round(g * alpha + rgba[idx + 1] * inv);
    rgba[idx + 2] = Math.round(b * alpha + rgba[idx + 2] * inv);
    rgba[idx + 3] = Math.min(255, Math.round(a + rgba[idx + 3] * inv));
  }
}

function fillRoundedRect(x0, y0, w, h, radius, colorFn) {
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) {
      const rx = Math.max(x0 + radius - x, 0, x - (x0 + w - radius - 1));
      const ry = Math.max(y0 + radius - y, 0, y - (y0 + h - radius - 1));
      const dist = Math.hypot(rx, ry);
      if (dist <= radius) {
        const edgeAlpha = dist > radius - 1.5 ? Math.max(0, Math.min(255, Math.round((radius - dist) * 170))) : 255;
        const [r, g, b] = colorFn(x, y);
        setPx(x, y, r, g, b, edgeAlpha);
      }
    }
  }
}

// Background rounded square (Royal Blue gradient #456CF7 -> #3451D1)
fillRoundedRect(12, 12, 232, 232, 54, (x, y) => {
  const t = (x + y) / (2 * size);
  return [
    Math.round(69 + (52 - 69) * t),
    Math.round(108 + (81 - 108) * t),
    Math.round(247 + (209 - 247) * t),
  ];
});

// Clean white dashboard cards icon motif inside
// Top bar
fillRoundedRect(54, 58, 148, 36, 12, () => [255, 255, 255]);
// Accent dot inside top bar
fillRoundedRect(70, 70, 12, 12, 6, () => [67, 97, 238]);
fillRoundedRect(92, 72, 66, 8, 4, () => [191, 219, 254]);

// Bottom-left card (mint accent bar)
fillRoundedRect(54, 108, 66, 90, 14, () => [255, 255, 255]);
fillRoundedRect(68, 126, 38, 10, 5, () => [16, 185, 129]);
fillRoundedRect(68, 148, 30, 8, 4, () => [203, 213, 225]);
fillRoundedRect(68, 166, 38, 8, 4, () => [203, 213, 225]);

// Bottom-right card (coral + indigo bars)
fillRoundedRect(134, 108, 68, 90, 14, () => [255, 255, 255]);
fillRoundedRect(148, 126, 40, 10, 5, () => [251, 146, 60]);
fillRoundedRect(148, 148, 40, 10, 5, () => [99, 102, 241]);
fillRoundedRect(148, 170, 28, 10, 5, () => [244, 114, 182]);

// Encode PNG
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crcBuf]);
}

const rawRows = Buffer.alloc(size * (size * 4 + 1));
for (let y = 0; y < size; y++) {
  rawRows[y * (size * 4 + 1)] = 0; // filter none
  rgba.copy(rawRows, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(size, 0);
ihdr.writeUInt32BE(size, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 6; // RGBA
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  pngChunk('IHDR', ihdr),
  pngChunk('IDAT', zlib.deflateSync(rawRows)),
  pngChunk('IEND', Buffer.alloc(0)),
]);

// Wrap PNG inside a standard Windows ICO header (1 image, 256x256)
const icoHeader = Buffer.alloc(22);
icoHeader.writeUInt16LE(0, 0); // reserved
icoHeader.writeUInt16LE(1, 2); // ICO type
icoHeader.writeUInt16LE(1, 4); // 1 entry
icoHeader[6] = 0; // 256 width
icoHeader[7] = 0; // 256 height
icoHeader[8] = 0; // color palette
icoHeader[9] = 0; // reserved
icoHeader.writeUInt16LE(1, 10); // color planes
icoHeader.writeUInt16LE(32, 12); // bpp
icoHeader.writeUInt32LE(png.length, 14); // size
icoHeader.writeUInt32LE(22, 18); // offset

const outDir = path.resolve('build');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'icon.png'), png);
fs.writeFileSync(path.join(outDir, 'icon.ico'), Buffer.concat([icoHeader, png]));
console.log('Generated build/icon.ico and build/icon.png');
