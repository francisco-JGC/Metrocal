/**
 * Genera los iconos PNG de la PWA sin dependencias externas.
 *
 * Son marcadores de posicion con la marca provisional. Deben sustituirse por
 * los activos oficiales de Metrocal antes de cualquier despliegue publico.
 *
 * Uso: node scripts/generate-icons.mjs
 */
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'icons');

const BACKGROUND = [15, 23, 42]; // slate-900
const FOREGROUND = [248, 250, 252]; // slate-50
const ACCENT = [56, 189, 248]; // sky-400

function crc32(buf) {
  let c;
  const table =
    crc32.table ??
    (crc32.table = Array.from({ length: 256 }, (_, n) => {
      c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      return c >>> 0;
    }));
  let crc = 0xffffffff;
  for (const byte of buf) crc = table[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const typeAndData = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(typeAndData));
  return Buffer.concat([length, typeAndData, crc]);
}

function encodePng(size, pixelAt) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  let offset = 0;
  for (let y = 0; y < size; y++) {
    raw[offset++] = 0; // filtro "none"
    for (let x = 0; x < size; x++) {
      const [r, g, b, a] = pixelAt(x, y, size);
      raw[offset++] = r;
      raw[offset++] = g;
      raw[offset++] = b;
      raw[offset++] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // profundidad
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** Dibuja una "M" estilizada con un punto de acento, sobre fondo solido. */
function makePixelFn({ padding }) {
  return (x, y, size) => {
    const u = x / size;
    const v = y / size;
    const inner = padding;
    const span = 1 - 2 * inner;
    const nx = (u - inner) / span;
    const ny = (v - inner) / span;

    if (nx >= 0 && nx <= 1 && ny >= 0.18 && ny <= 0.82) {
      const stroke = 0.16;
      const legs = Math.abs(nx - 0.08) < stroke / 2 || Math.abs(nx - 0.92) < stroke / 2;
      const left = Math.abs(ny - 0.18 - (nx - 0.08) * 1.9) < stroke && nx <= 0.5;
      const right = Math.abs(ny - 0.18 - (0.92 - nx) * 1.9) < stroke && nx >= 0.5;
      if (legs || left || right) return [...FOREGROUND, 255];
    }
    const dx = u - 0.78;
    const dy = v - 0.76;
    if (dx * dx + dy * dy < 0.0062) return [...ACCENT, 255];
    return [...BACKGROUND, 255];
  };
}

mkdirSync(OUT_DIR, { recursive: true });
const targets = [
  { name: 'icon-192.png', size: 192, padding: 0.14 },
  { name: 'icon-512.png', size: 512, padding: 0.14 },
  // El icono maskable necesita margen para la zona segura circular (~20%).
  { name: 'icon-maskable-512.png', size: 512, padding: 0.24 },
];

for (const target of targets) {
  const png = encodePng(target.size, makePixelFn({ padding: target.padding }));
  writeFileSync(join(OUT_DIR, target.name), png);
  console.log(`generado ${target.name} (${target.size}x${target.size}, ${png.length} bytes)`);
}
