/* Kiwi AI · du papier photographié à la fiche de dépense. Côté serveur : ce que la boutique sait déjà (ses fournisseurs,
 * leurs ICE, ce qu'elle leur achète, les factures déjà saisies) complète ou corrige ce que la photo ne dit pas. */
import { mad, fold } from './sales.mjs';
import { add, dayName } from './period.mjs';
import { isCategory } from '../../expenses/engine.js';
import { spentOn } from './spent-on.mjs';
import { profileOf } from './tax-who.mjs';
import { validIce } from './tax-ma.mjs';
import { noteFor, readPaper, refOf } from './bill.mjs';
import { idOf } from './do.mjs';

/* Deux façons d'écrire le même fournisseur : « SAHEL BOISSONS SARL » et « Sahel ». Un mot de métier seul ne suffit pas :
 * « Boucherie » n'est pas forcément « Boucherie Najib », et deux « Al Baraka » ne sont pas la même maison. */
const FORM = new Set('sarl sarlau s.a.r.l sa sas snc au gie ste societe ets etablissement etablissements entreprise maroc morocco de du des la le les al el et and the d l'.split(' '));
const TRADE = new Set('boucherie boulangerie patisserie epicerie supermarche supermarket hypermarche marche grossiste station pharmacie quincaillerie droguerie restaurant cafe distribution distributions boissons electricite eau regie transport transports service services commerce trading import export magasin librairie papeterie imprimerie fournisseur مخبزة جزارة بقالة سوق محطة صيدلية'.split(' '));
const words = (n) => fold(n).split(/[^\p{L}\d.]+/u).filter((w) => w && !FORM.has(w));
export function sameName(a, b) { const A = words(a), B = words(b); if (!A.length || !B.length) return false; const [s, l] = A.length <= B.length ? [A, new Set(B)] : [B, new Set(A)]; return s.every((w) => l.has(w)) && (s.some((w) => !TRADE.has(w)) || s.length === l.size); }

const most = (L) => { const m = new Map(); L.forEach((v) => v && m.set(v, (m.get(v) || 0) + 1)); return [...m].sort((a, b) => b[1] - a[1])[0] || null; };
export async function paperCard(shop, raw, lang) {
  const doc = (await shop.doc('business')) || {}, mine = String((doc.legal && doc.legal.ice) || '').replace(/\D/g, ''), p = readPaper(raw, { today: shop.today, mine });
  if (p.kind === 'other') return { kind: 'other', what: p.what }; if (p.kind === 'quote' || p.kind === 'credit') return { kind: p.kind, supplier: p.supplier, total: mad(p.total), vat: mad(p.vat), number: p.number, top: p.top };
  const [suppliers, spent, P] = await Promise.all([shop.suppliers(), shop.spent(add(shop.today, -400), shop.today), profileOf(shop)]);
  /* Le fournisseur : son ICE d'abord, puis son nom, tel que la boutique l'écrit déjà. */
  const byIce = validIce(p.ice) ? suppliers.find((s) => String(s.ice || '').replace(/\D/g, '') === p.ice) : null, names = [...new Set([...suppliers.map((s) => s.name), ...spent.map((e) => e.supplier)].filter(Boolean))];
  const supplier = byIce ? byIce.name : names.find((n) => fold(n) === fold(p.supplier)) || names.find((n) => sameName(n, p.supplier)) || p.supplier, card = suppliers.find((s) => fold(s.name) === fold(supplier)), known = String((card && card.ice) || '').replace(/\D/g, '');
  /* L'ICE de la fiche vaut mieux qu'un ICE mal lu ou absent de la photo. */
  const unsure = p.doubts.includes('ice'), ice = validIce(known) && (!p.ice || unsure || known.slice(0, 9) === p.ice.slice(0, 9)) ? known : p.ice, other = validIce(known) && validIce(ice) && ice !== known, doubts = [...new Set([...p.doubts.filter((d) => d !== 'ice' || ice !== known), ...(other ? ['ice'] : [])])].filter((d) => d !== 'ice' || (p.vat > 0 && p.kind !== 'receipt')); /* sans TVA à récupérer, l'ICE ne sert à rien */
  const past = supplier ? spent.filter((e) => fold(e.supplier) === fold(supplier)) : [], cats = most(past.map((e) => e.category)), usual = cats && cats[1] > 1 && cats[1] === past.length ? cats[0] : null, category = usual || (isCategory(p.category) && p.category !== 'other' ? p.category : cats ? cats[0] : spentOn(`${p.what} ${supplier}`));
  /* Comment c'est payé : le papier, sinon l'habitude avec ce fournisseur ; un petit ticket est payé en espèces ; une facture muette se demande. */
  const ways = most(past.map((e) => e.method)), method = p.method || (ways && ways[1] === past.length && ways[1] > 1 ? ways[0] : p.kind !== 'invoice' && p.total < 500000 ? 'cash' : '');
  const cents = (e) => Math.round(e.cents ?? e.amountCents), twin = past.find((e) => p.number && fold(refOf(e.note)) === fold(p.number) && cents(e) === p.total) ? 'same' : past.find((e) => e.date === p.date && cents(e) === p.total) ? 'maybe' : null;
  const row = { date: p.date, amountCents: p.total, supplier, category, method, note: noteFor(p), vatCents: p.vat, source: 'scan' };
  return { kind: p.kind, top: p.top, card: { type: 'propose', kind: 'expense', id: idOf(JSON.stringify(row)), row, twin: !!twin, day: dayName(p.date, lang), scan: { kind: p.kind, ice, known: validIce(known) ? known : '', doubts, toMe: p.toMe, fits: p.fits, alt: p.alt, net: p.net, vat: P.done ? !!P.takesVat : null, ...(twin === 'same' ? { same: true } : {}) } } };
}
/* Tous les papiers d'une photo. */
export async function paperCards(shop, raws, lang) { const out = []; for (const r of raws) out.push(await paperCard(shop, r, lang)); return out; }
