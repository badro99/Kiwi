/* La taille d'une image WebP ou PNG, lue dans son en-tête : les pages du site
 * réservent la place de chaque image sans recopier ses dimensions à la main. */
import fs from 'node:fs';

const known = new Map();
export function imageSize(file) {
  if (!known.has(file)) known.set(file, read(file));
  return known.get(file);
}

function read(file) {
  const b = fs.readFileSync(file);
  if (b.toString('latin1', 1, 4) === 'PNG') return [b.readUInt32BE(16), b.readUInt32BE(20)];
  const kind = b.toString('latin1', 12, 16);
  if (kind === 'VP8X') return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
  if (kind === 'VP8L') { const n = b.readUInt32LE(21); return [1 + (n & 0x3fff), 1 + ((n >>> 14) & 0x3fff)]; }
  if (kind === 'VP8 ') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
  throw new Error(`${file} : format d'image inconnu`);
}
