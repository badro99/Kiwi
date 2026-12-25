/* Kiwi AI · fabriquer un fichier, sur l'appareil. Ce morceau ne se charge qu'au premier « PDF » ou « Excel »
 * (assets/kiwi-ai/kiwi-ai-files.js) : l'assistant s'ouvre sans le porter.
 *
 *   make(doc, as, { day, photo }) → { name, type, data, left }
 *   as    : 'pdf' | 'xlsx' | 'simpl' (le relevé des déductions pour SIMPL-TVA) | 'zip' (le dossier du comptable)
 *   photo : (id) → { type, bytes } ou null ; left : combien de photos n'ont pas pu être jointes */
import { pdf, needsArabic } from './pdf.mjs';
import { xlsx } from './xlsx.mjs';
import { simplZip } from './simpl.mjs';
import { zip } from './zip.mjs';

const V = '/assets/vendor/month-report/', TYPE = { pdf: 'application/pdf', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', zip: 'application/zip' };
const once = new Map(), keep = (k, make) => { if (!once.has(k)) once.set(k, make().catch((e) => { once.delete(k); throw e; })); return once.get(k); };
/* La bibliothèque PDF du rapport de fin de mois, déjà dans Kiwi, et ses polices. */
const library = () => keep('lib', () => new Promise((ok, no) => { if (window.jspdf) return ok(window.jspdf); const s = document.createElement('script'); s.src = V + 'jspdf.umd.min.js'; s.onload = () => (window.jspdf ? ok(window.jspdf) : no(new Error('pdf'))); s.onerror = () => no(new Error('pdf')); document.head.append(s); }));
const font = (f) => keep(f, async () => { const r = await fetch(V + f + '.ttf'); if (!r.ok) throw new Error('font'); const b = new Uint8Array(await r.arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode.apply(null, b.subarray(i, i + 32768)); return btoa(s); });
async function paper(doc, day) { const [{ jsPDF }, regular, bold, arabic] = await Promise.all([library(), font('InterTight-Regular'), font('InterTight-Semibold'), needsArabic(doc) ? font('IBMPlexSansArabic-Regular') : null]); return pdf(doc, { jsPDF, fonts: { regular, bold, arabic }, day }); }

/* Les photos arrivent quatre par quatre et s'arrêtent à 45 Mo : un téléphone doit pouvoir porter et envoyer le dossier. */
const HEAVY = 45e6, EXT = { 'image/png': '.png', 'image/webp': '.webp' };
async function pictures(list, photo) {
  const out = [], todo = [...list].reverse(); let size = 0, left = 0; if (!photo) return { out, left: list.length };
  const work = async () => { for (let p; (p = todo.shift());) { if (size > HEAVY) { left++; continue; } let r = null; try { r = await photo(p.id); } catch (_) { /* comptée plus bas */ } if (!r || !r.bytes.length) { left++; continue; } size += r.bytes.length; out.push({ name: 'factures/' + p.name + (EXT[r.type] || '.jpg'), data: r.bytes, raw: true }); } };
  await Promise.all([work(), work(), work(), work()]); return { out: out.sort((a, b) => (a.name < b.name ? -1 : 1)), left };
}
export async function make(doc, as, { day, photo } = {}) {
  if (as === 'pdf') return { name: doc.file + '.pdf', type: TYPE.pdf, data: await paper(doc, day), left: 0 };
  if (as === 'xlsx') return { name: doc.file + '.xlsx', type: TYPE.xlsx, data: await xlsx(doc, day), left: 0 };
  if (as === 'simpl') { if (!doc.simpl) throw new Error('simpl'); return { name: `SIMPL-TVA-${doc.simpl.year}-${String(doc.simpl.period).padStart(2, '0')}.zip`, type: TYPE.zip, data: await simplZip(doc.simpl), left: 0 }; }
  const [p, x, L, s] = await Promise.all([paper(doc, day), xlsx(doc, day), pictures(doc.photos || [], photo), doc.simpl ? simplZip(doc.simpl) : null]);
  return { name: doc.file + '.zip', type: TYPE.zip, left: L.left, data: await zip([{ name: doc.file + '.pdf', data: p, raw: true }, { name: doc.file + '.xlsx', data: x, raw: true }, ...(s ? [{ name: 'SIMPL-TVA-releve-des-deductions.zip', data: s, raw: true }] : []), ...L.out]) };
}
