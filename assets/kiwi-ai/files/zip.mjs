/* Kiwi AI · écrire un ZIP, la forme de tout fichier Excel. Compressé quand le navigateur sait le faire, tel quel sinon. */
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
export function crc32(b) { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
async function deflate(b) {
  if (typeof CompressionStream !== 'function') return null; let s; try { s = new CompressionStream('deflate-raw'); } catch (_) { return null; }   // Safari 15 ne connaît pas « deflate-raw »
  const out = new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(s)).arrayBuffer()); return out.length < b.length ? out : null;
}
/* files : [{ name, data: Uint8Array | string, raw? }]. `raw` : déjà compressé (une photo), on n'essaie pas. La date est fixe : mêmes chiffres, même fichier. */
export async function zip(files) {
  const enc = new TextEncoder(), parts = [], central = []; let at = 0;
  for (const f of files) {
    const body = typeof f.data === 'string' ? enc.encode(f.data) : f.data, small = f.raw ? null : await deflate(body), data = small || body, name = enc.encode(f.name), sum = crc32(body);
    const head = (size, sig, o) => { const b = new Uint8Array(size + name.length), d = new DataView(b.buffer); d.setUint32(0, sig, true); if (o) d.setUint16(4, 20, true); const p = o ? 6 : 4; d.setUint16(p, 20, true); d.setUint16(p + 2, 0x0800, true); d.setUint16(p + 4, small ? 8 : 0, true); d.setUint16(p + 8, 33, true); d.setUint32(p + 10, sum, true); d.setUint32(p + 14, data.length, true); d.setUint32(p + 18, body.length, true); d.setUint16(p + 22, name.length, true); if (o) d.setUint32(42, at, true); b.set(name, size); return b; };
    parts.push(head(30, 0x04034b50, false), data); central.push(head(46, 0x02014b50, true)); at += 30 + name.length + data.length;
  }
  const size = central.reduce((s, c) => s + c.length, 0), end = new Uint8Array(22), d = new DataView(end.buffer); d.setUint32(0, 0x06054b50, true); d.setUint16(8, files.length, true); d.setUint16(10, files.length, true); d.setUint32(12, size, true); d.setUint32(16, at, true);
  const all = [...parts, ...central, end], out = new Uint8Array(all.reduce((s, p) => s + p.length, 0)); let o = 0; for (const p of all) { out.set(p, o); o += p.length; } return out;
}
