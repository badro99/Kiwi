/* Supermarché · Sortie de stock (Ayoub, TALIBI's MARKET, 2 janvier 2027).
 *
 * Ce qui quitte le rayon sans être vendu : périmé, abîmé, rendu au fournisseur,
 * pris pour le magasin. On scanne comme à la réception, on dit pourquoi une fois
 * pour toute la liste, et chaque article écrit UN mouvement au registre, avec le
 * motif que la page Mouvements connaît déjà (assets/maison-stock-movements.js).
 * « Périmé » est une perte ; le mot exact reste écrit dans la note.
 * L'écran lui-même est celui de la réception (assets/market-stock.js). */

/* id → le mot du registre. `sup` : on demande à quel fournisseur. */
export const WHY = {
  perime: { why: 'perte' },
  abime: { why: 'casse' },
  retour: { why: 'retour-f', sup: true },
  interne: { why: 'interne' },
  autre: { why: 'corr-' },
};
export const goodWhy = (w) => (Object.prototype.hasOwnProperty.call(WHY, w) ? w : 'perime');

const W = {
  fr: { out: 'Sortie', outWhy: 'Motif', outEmpty: 'Scannez l’article qui sort', outHelp: 'Périmé, abîmé, rendu au fournisseur : choisissez le motif, scannez, mettez la quantité. Le stock baisse à la validation.',
    doOut: 'Sortir du stock', doneOut: (q) => `Sorti du stock : ${q}`, outWorth: 'Valeur au prix d’achat', outUnknown: 'Ce code n’est pas dans l’inventaire.', outAsk: 'Sortie de stock',
    why: { perime: 'Périmé', abime: 'Abîmé ou cassé', retour: 'Retour au fournisseur', interne: 'Pris pour le magasin', autre: 'Autre' } },
  en: { out: 'Stock out', outWhy: 'Reason', outEmpty: 'Scan the item that leaves', outHelp: 'Expired, damaged, returned to the supplier: choose the reason, scan, set the quantity. Stock goes down when you confirm.',
    doOut: 'Take out of stock', doneOut: (q) => `Taken out of stock: ${q}`, outWorth: 'Value at cost', outUnknown: 'This code is not in the inventory.', outAsk: 'Stock out',
    why: { perime: 'Expired', abime: 'Damaged or broken', retour: 'Returned to supplier', interne: 'Used by the shop', autre: 'Other' } },
  ar: { out: 'إخراج', outWhy: 'السبب', outEmpty: 'امسح السلعة الخارجة', outHelp: 'منتهية الصلاحية، تالفة، مرجعة إلى المورد: اختر السبب، امسح، وضع الكمية. ينقص المخزون عند التأكيد.',
    doOut: 'إخراج من المخزون', doneOut: (q) => `خرج من المخزون: ${q}`, outWorth: 'القيمة بثمن الشراء', outUnknown: 'هذا الرمز غير موجود في المخزون.', outAsk: 'إخراج من المخزون',
    why: { perime: 'منتهي الصلاحية', abime: 'تالف أو مكسور', retour: 'إرجاع إلى المورد', interne: 'استعمال المتجر', autre: 'سبب آخر' } },
};
export const outWords = (lang) => W[lang] || W.fr;

/* Le motif, une fois pour toute la liste. */
export function whyHtml(lang, now, esc) {
  const t = outWords(lang);
  return `<label class="mks-f"><span>${esc(t.outWhy)}</span><select data-mks-why>${Object.keys(WHY).map((k) => `<option value="${k}"${k === now ? ' selected' : ''}>${esc(t.why[k])}</option>`).join('')}</select></label>`;
}
