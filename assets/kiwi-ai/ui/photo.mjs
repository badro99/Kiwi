/* Kiwi AI · la photo d'une facture, avant qu'elle parte. Le modèle regarde chaque image en petit : une page entière
 * y perd ses petites lettres, et l'ICE est presque toujours en bas, en tout petit. On envoie donc la page réduite,
 * pour la vue d'ensemble, et quatre morceaux plus nets, qui se recouvrent un peu pour ne couper aucune ligne. */
const WORK = 2400, VIEW = 960, KEEP = 1600, THUMB = 420, OVER = 0.08;

const board = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high'; return [c, g]; };
const drawn = (img, W, H, max) => { const k = Math.min(1, max / Math.max(W, H)), [c, g] = board(W * k, H * k); g.drawImage(img, 0, 0, c.width, c.height); return c; };
/* Un morceau de l'image, bord long `max`. La toile est vidée aussitôt : un iPhone n'en garde que quelques-unes. */
function piece(src, sx, sy, sw, sh, max, q = 0.8) { const k = Math.min(1, max / Math.max(sw, sh)), [c, g] = board(sw * k, sh * k); g.drawImage(src, sx, sy, sw, sh, 0, 0, c.width, c.height); const url = c.toDataURL('image/jpeg', q); c.width = c.height = 0; return url; }

/* ── ouvrir : une photo, une photo d'iPhone que l'ordinateur ne connaît pas, un PDF ── */
const script = (src, ready) => (ready() ? Promise.resolve(ready()) : new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = () => (ready() ? ok(ready()) : no(new Error(src))); s.onerror = () => { s.remove(); no(new Error(src)); }; document.head.append(s); }));
const head = async (file, a, b) => new TextDecoder('latin1').decode(await file.slice(a, b).arrayBuffer());
async function heic(file) {
  if (!/^(heic|heix|hevc|hevx|heim|heis|mif1|msf1)$/.test((await head(file, 8, 12)).trim())) throw new Error('image');
  const make = await script('/assets/vendor/libheif/libheif.min.js?v=1', () => window.libheif), lib = await make(), im = new lib.HeifDecoder().decode(new Uint8Array(await file.arrayBuffer()))[0], w = im.get_width(), h = im.get_height(), [c, g] = board(w, h), data = g.createImageData(w, h);
  await new Promise((ok, no) => im.display(data, (d) => (d ? ok() : no(new Error('heic'))))); g.putImageData(data, 0, 0); return c;
}
/* La première page, et la dernière dessous quand il y en a plusieurs : le fournisseur est sur l'une, le total sur l'autre. */
async function pdf(file) {
  const lib = await script('/assets/vendor/pdfjs/pdf.min.js', () => window.pdfjsLib); lib.GlobalWorkerOptions.workerSrc = '/assets/vendor/pdfjs/pdf.worker.min.js';
  const doc = await lib.getDocument({ data: await file.arrayBuffer(), isEvalSupported: false }).promise, L = [];
  for (const n of [...new Set([1, doc.numPages])]) { const p = await doc.getPage(n), v = p.getViewport({ scale: 1 }), s = p.getViewport({ scale: Math.min(4, WORK / Math.max(v.width, v.height)) }), [c, g] = board(s.width, s.height); await p.render({ canvasContext: g, viewport: s }).promise; L.push(c); }
  if (L.length < 2) return L[0]; const [c, g] = board(Math.max(...L.map((p) => p.width)), L.reduce((t, p) => t + p.height, 0)); let y = 0; for (const p of L) { g.drawImage(p, 0, y); y += p.height; } return c;
}
export async function load(file) {
  if ((await head(file, 0, 5)) === '%PDF-') return pdf(file);
  const url = URL.createObjectURL(file); let img = new Image();
  try { img.src = url; await img.decode(); } catch (_) { img = await heic(file); } finally { URL.revokeObjectURL(url); }
  return drawn(img, img.naturalWidth || img.width, img.naturalHeight || img.height, WORK);
}
/* Le haut du papier est à droite, à gauche ou en bas de la photo : le remettre en haut. */
export function turn(src, top) { const side = top !== 'down', [c, g] = board(side ? src.height : src.width, side ? src.width : src.height); g.translate(c.width / 2, c.height / 2); g.rotate({ right: -1, left: 1, down: 2 }[top] * Math.PI / 2); g.drawImage(src, -src.width / 2, -src.height / 2); src.width = src.height = 0; return c; }

/* Un ticket est une longue bande : quatre tranches les unes sous les autres. Une page : ses quatre quarts. */
export function slices(c) {
  const W = c.width, H = c.height, long = H > W * 2 ? [1, 4] : W > H * 2 ? [4, 1] : [2, 2], [nx, ny] = long, w = Math.round(W * (nx > 1 ? 1 / nx + OVER : 1)), h = Math.round(H * (ny > 1 ? 1 / ny + OVER : 1)), at = (n, i, all, one) => (n > 1 ? Math.round((all - one) * i / (n - 1)) : 0);
  return { page: piece(c, 0, 0, W, H, VIEW), parts: Array.from({ length: 4 }, (_, i) => piece(c, at(nx, i % nx, W, w), at(ny, Math.floor(i / nx), H, h), w, h, VIEW)) };
}
export const thumb = (c) => piece(c, 0, 0, c.width, c.height, THUMB, 0.75), keep = (c) => piece(c, 0, 0, c.width, c.height, KEEP, 0.82);
export const readable = (f) => /^image\/|^application\/pdf$/.test(f.type) || /\.(?:heic|heif|jpe?g|png|webp|pdf)$/i.test(f.name || '');
