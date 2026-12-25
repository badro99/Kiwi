/* Kiwi AI · les tableaux d'un fichier. Une colonne dit ce qu'elle porte (texte, date, dirhams, taux), et le PDF
 * comme Excel l'écrivent selon ce type. Le dossier du comptable (files.mjs) et les listes (files-lists.mjs)
 * partagent le journal des ventes et la liste des dépenses. L : 'fr' | 'en' | 'ar'. */
import { monthName, monthEnd } from './period.mjs';
import { mad } from './sales.mjs';
import { nameOf, side } from './names.mjs';
import { splitTtc } from './tax-ma.mjs';

export const col = {
  t: (label, w) => ({ label, kind: 'text', w }), c: (label, w) => ({ label, kind: 'code', w }), d: (label) => ({ label, kind: 'date' }), p: (label) => ({ label, kind: 'pct' }),
  n: (label, sum = false) => ({ label, kind: 'n', sum }), m: (label, sum = true) => ({ label, kind: 'mad', sum }),
};
/* `paper: false` garde la colonne dans Excel et l'enlève du papier ; `only: 'xlsx'` fait de même pour un tableau entier. */
export const table = (id, title, columns, rows, o = {}) => ({ id, title, columns, rows, ...o });
export const ascii = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
export const clean = (v, n = 120) => String(v == null ? '' : v).replace(/[\s\u0000-\u001f]+/g, ' ').trim().slice(0, n);
/* Le nom d'un fichier dit sa période : 2026-11, 2026-T4, 2026. */
export function slug(from, to) {
  const y = from.slice(0, 4), m = from.slice(0, 7), n = to.slice(0, 7); if (from === to) return from;
  if (from.slice(8) === '01' && to === monthEnd(n) && y === n.slice(0, 4)) { const a = +m.slice(5), b = +n.slice(5); if (a === b) return m; if (a % 3 === 1 && b === a + 2) return `${y}-T${b / 3}`; if (a === 1 && b === 12) return y; }
  return `${from}-a-${to}`;
}
export const Up = (s) => s.charAt(0).toUpperCase() + s.slice(1);

const H = {
  day: ['Jour', 'Day', 'اليوم'], month: ['Mois', 'Month', 'الشهر'], tickets: ['Tickets', 'Receipts', 'التذاكر'], sold: ['Ventes', 'Sales', 'المبيعات'], back: ['Remboursements', 'Refunds', 'المبالغ المستردة'], net: ['Net TTC', 'Net, VAT included', 'الصافي مع الضريبة'], plain: ['Net', 'Net', 'الصافي'],
  ht: ['Hors taxe à {p}', 'Before VAT at {p}', 'دون الضريبة بنسبة {p}'], vat: ['TVA {p}', 'VAT {p}', 'الضريبة {p}'], none: ['Sans TVA', 'No VAT', 'بلا ضريبة'], days: ['Ventes, jour par jour', 'Sales, day by day', 'المبيعات يوما بيوم'],
  date: ['Date', 'Date', 'التاريخ'], supplier: ['Fournisseur', 'Supplier', 'المورد'], cat: ['Catégorie', 'Category', 'النوع'], ref: ['N° facture', 'Invoice no.', 'رقم الفاتورة'], note: ['Note', 'Note', 'ملاحظة'], hts: ['Hors taxe', 'Before VAT', 'دون الضريبة'], tva: ['TVA', 'VAT', 'الضريبة'], ttc: ['TTC', 'Total', 'المجموع'], by: ['Payé par', 'Paid by', 'طريقة الأداء'], photo: ['Photo', 'Photo', 'الصورة'], pay: ['Par moyen de paiement', 'By payment type', 'حسب طريقة الأداء'], way: ['Moyen', 'Payment type', 'طريقة الأداء'], taken: ['Encaissé', 'Taken', 'المقبوض'], left: ['Reste', 'Kept', 'الباقي'], costs: ['Dépenses et achats', 'Expenses and purchases', 'المصاريف والمشتريات'],
};
export const words = (D) => (k, L, v = {}) => D[k][side(L)].replace(/\{(\w+)\}/g, (_, x) => v[x]);
const t = words(H), rateOf = (r, L) => (L === 'en' ? `${r / 100}%` : L === 'ar' ? `${r / 100}%` : `${String(r / 100).replace('.', ',')} %`);

/* Le journal, un jour ou un mois par ligne : ce qui est vendu, repris, la TVA par taux, et par où l'argent est entré. */
/* Par moyen de paiement : encaissé, rendu, ce qui reste. La dernière colonne fait les ventes nettes. */
export function wayTable(D, L) {
  const by = new Map(), at = (k) => by.get(k) || by.set(k, [0, 0]).get(k); for (const d of D) { for (const [k, c] of Object.entries(d.paid)) at(k)[0] += c; for (const [k, c] of Object.entries(d.given)) at(k)[1] += c; }
  const rows = [...by].filter(([, [net, back]]) => net || back).sort((a, b) => b[1][0] - a[1][0]), back = rows.some(([, x]) => x[1]);
  return rows.length ? table('pay', t('pay', L), [col.t(t('way', L), 24), ...(back ? [col.m(t('taken', L)), col.m(t('back', L))] : []), col.m(t(back ? 'left' : 'taken', L))], rows.map(([k, [net, b]]) => [nameOf('pay', k, L), ...(back ? [mad(net + b), mad(b)] : []), mad(net)])) : null;
}
export function journalTable(D, L, { months = false, vat = true, title = t('days', L), id = 'days', ...o } = {}) {
  const rates = vat ? [...new Set(D.flatMap((d) => d.rates.map(([r]) => r)))].sort((x, y) => x - y) : [], totals = new Map(); for (const d of D) for (const [k, c] of Object.entries(d.paid)) totals.set(k, (totals.get(k) || 0) + c);
  const ways = [...totals].filter(([, c]) => c).sort((x, y) => y[1] - x[1]).map(([k]) => k), by = new Map(), paper = ways.length + rates.length * 2 < 7;
  for (const d of D) {
    const key = months ? d.day.slice(0, 7) : d.day, x = by.get(key) || { n: 0, pos: 0, neg: 0, net: 0, r: {}, paid: {} }; for (const k of ['n', 'pos', 'neg', 'net']) x[k] += d[k];
    for (const [r, c] of d.rates) { const s = splitTtc(Math.abs(c), r), k = c < 0 ? -1 : 1, y = x.r[r] || (x.r[r] = { ht: 0, vat: 0 }); y.ht += k * s.ht; y.vat += k * s.vat; }
    for (const k of ways) x.paid[k] = (x.paid[k] || 0) + (d.paid[k] || 0); by.set(key, x);
  }
  const columns = [months ? col.t(t('month', L), 18) : col.d(t('day', L)), col.n(t('tickets', L), true), col.m(t('sold', L)), col.m(t('back', L)), col.m(t(vat ? 'net' : 'plain', L)), ...rates.flatMap((r) => (r ? [col.m(t('ht', L, { p: rateOf(r, L) })), col.m(t('vat', L, { p: rateOf(r, L) }))] : [col.m(t('none', L))])), ...ways.map((k) => ({ ...col.m(nameOf('pay', k, L)), paper }))];
  return table(id, title, columns, [...by].map(([k, x]) => [months ? Up(monthName(k, L)) : k, x.n, mad(x.pos), mad(x.neg), mad(x.net), ...rates.flatMap((r) => { const y = x.r[r] || { ht: 0, vat: 0 }; return r ? [mad(y.ht), mad(y.vat)] : [mad(y.ht)]; }), ...ways.map((w) => mad(x.paid[w] || 0))]), { wide: true, ...o });
}

/* Le numéro d'une facture se lit dans la note, là où la page Dépenses l'écrit (tax.mjs › refOf). Le nom de la photo
 * dans le dossier dit la date, le fournisseur et le numéro : on la retrouve sans ouvrir le tableau. */
export function costTable(rows, L, { ice = new Map(), refOf, whatOf, photos: withPhotos = false }) {
  const seen = new Map(), photos = [], out = [...rows].sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0)).map((e) => {
    const ref = refOf(e.note); let photo = '';
    if (withPhotos && e.receiptKey) { const base = [e.date, ascii(e.supplier) || 'sans-nom', ascii(ref)].filter(Boolean).join('-'), n = (seen.get(base) || 0) + 1; seen.set(base, n); photo = base + (n > 1 ? '-' + n : ''); photos.push({ id: e.id, name: photo }); }
    const v = Number(e.vatCents) || 0; return [e.date, clean(e.supplier, 80), ice.get(clean(e.supplier).toLowerCase()) || '', nameOf('cat', e.category || 'other', L), ref, clean(whatOf(e.note), 90), mad(e.amountCents - v), mad(v), mad(e.amountCents), nameOf('pay', e.method || '?', L), ...(withPhotos ? [photo] : [])];
  });
  const columns = [col.d(t('date', L)), col.t(t('supplier', L), 24), { ...col.c('ICE', 17), paper: false }, col.t(t('cat', L), 18), col.c(t('ref', L), 13), { ...col.t(t('note', L), 34), paper: false }, col.m(t('hts', L)), col.m(t('tva', L)), col.m(t('ttc', L)), col.t(t('by', L), 12), ...(withPhotos ? [{ ...col.t(t('photo', L), 30), paper: false }] : [])];
  return { photos, table: table('costs', t('costs', L), columns, out, { wide: true }) };
}
