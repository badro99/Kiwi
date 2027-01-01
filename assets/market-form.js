/* Kiwi · market-form · la fiche article d'un supermarché (type « epicerie »).
 *
 * Partagée par le tableau de bord (assets/pages-pro-boutique.js) et la caisse
 * (assets/pos-boutique/inventory.js). Un supermarché ne range pas ses articles
 * par taille : il les vend à la pièce, au kilo ou au litre. Le choix écrit
 * `soldBy` sur l'article ('kg' | 'l' | vide) ; le prix devient alors celui du
 * kilo ou du litre, et la caisse demande le poids (pos-boutique/by-weight.js).
 *
 * « Non repris » : ce qu'on ne reprend pas au comptoir (légumes, pain, viande).
 * Au poids, c'est la règle ; à la pièce, l'exception. `noReturn` n'est écrit
 * que quand le patron dit le contraire de cette règle.
 *
 * Le type de déclinaison reste « taille unique », porté par une case cachée :
 * boutique-sizes.js lit ce même nom pour la quantité et le code-barres. */
import { ourIcon, guessKey } from './market-shelf.js?v=17';

const W = {
  fr: { nr: 'Non repris', nrSub: 'Le client ne peut pas le rendre : légumes, pain, viande, surgelé', how: 'Vendu', piece: 'À la pièce', pieceSub: 'Un code-barres, une pièce', kg: 'Au kilo', kgSub: 'La caisse demande le poids', l: 'Au litre', lSub: 'La caisse demande le volume',
    price: 'Prix de vente', priceKg: 'Prix du kilo', priceL: 'Prix du litre', costKg: 'Prix d’achat du kilo', costL: 'Prix d’achat du litre',
    desc: 'Le nom, le prix, le stock et le code-barres. L’article est tout de suite en caisse.', ph: 'Ex. Huile de table 1 L', cat: 'Ex. Épicerie salée' },
  en: { nr: 'Not returnable', nrSub: 'The customer cannot bring it back: vegetables, bread, meat, frozen food', how: 'Sold', piece: 'By the piece', pieceSub: 'One barcode, one piece', kg: 'By the kilo', kgSub: 'The till asks for the weight', l: 'By the litre', lSub: 'The till asks for the volume',
    price: 'Selling price', priceKg: 'Price per kilo', priceL: 'Price per litre', costKg: 'Cost per kilo', costL: 'Cost per litre',
    desc: 'Name, price, stock and barcode. The item is on the till straight away.', ph: 'E.g. Cooking oil 1 L', cat: 'E.g. Dry groceries' },
  ar: { nr: 'لا يُرجع', nrSub: 'لا يمكن للزبون إرجاعه: خضر، خبز، لحم، مجمدات', how: 'يباع', piece: 'بالقطعة', pieceSub: 'رمز واحد، قطعة واحدة', kg: 'بالكيلو', kgSub: 'الصندوق يطلب الوزن', l: 'باللتر', lSub: 'الصندوق يطلب الكمية',
    price: 'ثمن البيع', priceKg: 'ثمن الكيلو', priceL: 'ثمن اللتر', costKg: 'ثمن شراء الكيلو', costL: 'ثمن شراء اللتر',
    desc: 'الاسم والثمن والمخزون والرمز. السلعة تظهر في الصندوق مباشرة.', ph: 'مثال: زيت المائدة 1 لتر', cat: 'مثال: مواد غذائية' },
};
export const marketWords = (lang) => W[lang] || W.fr;
const unitOf = (p) => (p && (p.soldBy === 'kg' || p.soldBy === 'l') ? p.soldBy : '');
/* Repris ou non au comptoir. */
export const noReturn = (p) => (p && typeof p.noReturn === 'boolean' ? p.noReturn : !!unitOf(p));
/* Ce magasin est-il un supermarché ? Le métier du magasin ouvert (tableau de
   bord) ou celui de la caisse appairée. */
export function marketShop() {
  try { const T = window.KiwiStoreTemplates; if (T && T.currentTrade && T.currentTrade()) return String(T.currentTrade()) === 'epicerie'; } catch (_) { /* caisse */ }
  try { return String((window.KiwiConfig || {}).type || '') === 'epicerie'; } catch (_) { return false; }
}
/* Ce qu'une étiquette de rayon dit à côté du nom : rien à la pièce, « Prix du kilo » au poids. Jamais une taille. */
export const shelfWord = (lang, p) => { const w = marketWords(lang), u = unitOf(p); return u === 'kg' ? w.priceKg : u === 'l' ? w.priceL : ''; };
/* Les mots de la fiche stock (boutique-sizes.js) pour un article sans taille. */
const SHEET = {
  fr: { size: 'Vendu', tu: ['À la pièce', 'Au kilo', 'Au litre'], got: 'Écrivez la quantité reçue.', add: 'à ajouter', cut: 'à retirer' },
  en: { size: 'Sold', tu: ['By the piece', 'By the kilo', 'By the litre'], got: 'Type the quantity received.', add: 'to add', cut: 'to remove' },
  ar: { size: 'يباع', tu: ['بالقطعة', 'بالكيلو', 'باللتر'], got: 'اكتب الكمية المستلمة.', add: 'للإضافة', cut: 'للسحب' },
};
export function sheetWords(t, lang, p) {
  if (!marketShop() || !p || (p.kind && p.kind !== 'tu')) return t;
  const s = SHEET[lang] || SHEET.fr, u = unitOf(p), by = u === 'l' ? 'L' : u;
  return { ...t, noSizes: true, size: s.size, tu: s.tu[u === 'kg' ? 1 : u === 'l' ? 2 : 0], received: (n, one) => (!n ? s.got : by ? `${n} ${by} ${s.add}` : t.received(n, one)), removed: (n) => (by ? `${n} ${by} ${s.cut}` : t.removed(n)) };
}
export const perWord = (p) => (unitOf(p) ? ' / ' + (unitOf(p) === 'l' ? 'L' : 'kg') : '');

export function soldByHtml(lang, p) {
  const w = marketWords(lang), now = unitOf(p), kind = String((p && p.kind) || 'tu').replace(/[^a-z]/g, '');
  const card = (v, name, sub) => `<label class="bqx-pf-choice"><input type="radio" name="mk-sold" value="${v}"${v === now ? ' checked' : ''} data-mk-sold /><b>${name}</b><small>${sub}</small></label>`;
  return `<div class="bqx-pf-f">
      <input type="radio" name="bqx-pf-kind" value="${kind}" checked data-bqx-kind hidden />
      <span class="bqx-pf-l" id="mk-sold-l">${w.how}</span>
      <div class="bqx-pf-choices" role="radiogroup" aria-labelledby="mk-sold-l">${card('', w.piece, w.pieceSub)}${card('kg', w.kg, w.kgSub)}${card('l', w.l, w.lSub)}</div>
    </div>
    <label class="bqx-pf-choice" style="display:flex;flex-direction:column;margin-bottom:14px"><input type="checkbox" data-mk-nr${noReturn(p) ? ' checked' : ''} /><b>${w.nr}</b><small>${w.nrSub}</small></label>`;
}
/* undefined : la fiche ne pose pas la question (une boutique), rien à écrire. */
export function soldByOf(root) {
  if (!root || !root.querySelector('[data-mk-sold]')) return undefined;
  const on = root.querySelector('[data-mk-sold]:checked');
  return on ? on.value : '';
}
/* undefined : pas demandé. null : la règle suffit, rien à écrire. */
export function noReturnOf(root) {
  const box = root && root.querySelector('[data-mk-nr]');
  if (!box) return undefined;
  return box.checked === !!soldByOf(root) ? null : box.checked;
}
/* Le nom des deux champs de prix suit le choix. */
export function wireSoldBy(root, lang) {
  if (soldByOf(root) === undefined) return;
  const w = marketWords(lang);
  const labelOf = (sel) => { const f = root.querySelector(sel), box = f && f.closest('.bqx-pf-f'); return box && box.querySelector('.bqx-pf-l'); };
  const price = labelOf('[data-bqx-price],[data-bqi-price]'), cost = labelOf('[data-bqx-cost],[data-bqi-cost]');
  const costWas = cost ? cost.textContent : '';
  const say = () => {
    const u = soldByOf(root);
    if (price) price.textContent = u === 'kg' ? w.priceKg : u === 'l' ? w.priceL : w.price;
    if (cost) cost.textContent = u === 'kg' ? w.costKg : u === 'l' ? w.costL : costWas;
  };
  /* Passer « au kilo » coche « Non repris », tant que le patron n'y a pas touché. */
  const nr = root.querySelector('[data-mk-nr]');
  let mine = !!nr && noReturnOf(root) !== null;
  if (nr) nr.addEventListener('change', () => { mine = true; });
  root.querySelectorAll('[data-mk-sold]').forEach((r) => r.addEventListener('change', () => { say(); if (nr && !mine) nr.checked = !!soldByOf(root); }));
  say();
}

/* La photo d'épicerie d'un article qui n'a pas la sienne : son icône si nous
   connaissons son code-barres, sinon une photo d'après son nom (KiwiStockPics) :
   la caisse la charge elle-même, le tableau de bord ici, une fois. */
let asked = false;
export function groceryPhoto(p, onReady) {
  const own = ourIcon(p, onReady); if (own) return own;
  const K = window.KiwiStockPics;
  if (K) { const key = guessKey(K, { name: p && p.name }); return key ? K.src(key) : ''; }
  if (!asked) {
    asked = true;
    import(new URL('assets/stock-pics.js?v=15', document.baseURI).href).then(() => { if (onReady) onReady(); }).catch(() => {});
  }
  return '';
}
