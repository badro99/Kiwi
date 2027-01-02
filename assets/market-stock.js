/* Kiwi · market-stock · le stock d'un supermarché, à la douchette.
 *
 * Un supermarché reçoit des articles qui portent déjà leur code-barres. Faire
 * entrer une livraison ou compter un rayon ne doit donc demander qu'une chose :
 * scanner. Un seul écran, le même à la caisse et au tableau de bord :
 *
 *   · Réception : chaque scan ajoute une pièce, « +12 » un carton, ou la
 *     quantité tapée. Le stock monte à la validation.
 *   · Comptage : chaque scan compte une pièce. À la validation, l'écran montre
 *     les écarts, puis le stock prend la quantité comptée.
 *   · Sortie : périmé, abîmé, rendu au fournisseur. Un motif pour la liste, et le
 *     stock baisse à la validation (assets/market-out.js).
 *   · Un code inconnu ouvre une fiche courte, sur place : le nom est proposé
 *     (functions/api/product-lookup.js), on met le prix, Entrée, article suivant.
 *
 * La saisie est un brouillon gardé sur l'appareil : fermer, recharger ou perdre
 * le réseau ne perd aucun scan. Rien ne touche le stock avant « Valider », et
 * chaque article écrit alors UN mouvement (réception ou comptage).
 *
 * Un comptage retient l'écart au moment où l'article est compté, pas à la
 * validation : une vente encaissée entre les deux reste déduite. */

import { scaleLabel, scaleKeys } from './pos-boutique/by-weight.js?v=8';
import { AISLES, plain, placeHtml, wirePlace, readPlace, ensureSupplier, supplierName, shelfPath, tops } from './market-shelf.js?v=17';
import { WHY, goodWhy, outWords, whyHtml } from './market-out.js?v=1';
export { AISLES, plain };

const W = {
  fr: { stock: 'Stock', in: 'Réception', count: 'Comptage', scan: 'Scannez, ou tapez un nom', cam: 'Scanner avec l’appareil photo', close: 'Fermer',
    inEmpty: 'Scannez le premier article', inHelp: 'Chaque scan ajoute une pièce. Pour un carton, scannez une fois puis touchez +12, ou tapez la quantité.',
    countEmpty: 'Scannez un rayon, article par article', countHelp: 'Chaque scan compte une pièce. Vous pouvez aussi taper la quantité. Les articles que vous ne scannez pas ne changent pas.',
    have: 'En stock', after: 'Après', theory: 'Kiwi en compte', less: 'Un de moins', more: 'Un de plus', qty: 'Quantité', dlc: 'Date limite', until: (d) => `À vendre avant le ${d}`, drop: 'Retirer de la liste', price: 'Prix de vente', perKg: 'Prix du kilo', perL: 'Prix du litre', cost: 'Prix d’achat', fix: 'Modifier le prix',
    piece: 'pièce', pieces: 'pièces', item: 'article', items: 'articles', doIn: 'Ajouter au stock', doCount: 'Voir les écarts', apply: 'Mettre le stock à jour', back: 'Continuer le comptage',
    gaps: 'Avant de valider', gapsHelp: 'Le stock prendra la quantité comptée.', same: (n) => (n > 1 ? `${n} articles sont justes.` : '1 article est juste.'), all: 'Tout est juste. Aucun écart.', cols: ['Article', 'Kiwi', 'Compté', 'Écart'],
    doneIn: (n, q) => `${q} ajoutées au stock, ${n}`, doneCount: 'Stock mis à jour', again: 'Continuer', newItem: 'Nouvel article', unknown: 'Ce code n’est pas encore dans l’inventaire.', nocode: 'Sans code-barres. Il se vend en touchant sa case à la caisse.',
    looking: 'Recherche du nom…', found: 'Nom proposé par Open Food Facts. Vérifiez-le.', name: 'Nom', namePh: 'Ex. Lait Jaouda 1 L', optional: 'facultatif', aisle: 'Rayon', noAisle: 'Sans rayon', usual: 'Rayons courants', newAisle: 'Autre rayon…', newAislePh: 'Nom du rayon',
    sold: 'Vendu', by: ['À la pièce', 'Au kilo', 'Au litre'], save: 'Enregistrer', skip: 'Passer', attach: 'Il existe déjà dans l’inventaire', attachPh: 'Tapez son nom', attached: 'Code ajouté à', refused: 'Ce code-barres ne peut pas être enregistré.',
    need: 'Il manque le nom ou le prix.', finish: 'Terminez cet article, ou touchez Passer.', dup: 'Un article porte déjà ce nom.', noCost: 'Sans prix d’achat, son bénéfice ne sera pas calculé.', ask: 'Demandez au responsable de l’ajouter.', create: (n) => `Créer « ${n} »`, none: 'Aucun article à ce nom.',
    whole: 'Le stock se tient au kilo entier.', wholeL: 'Le stock se tient au litre entier.', kept: 'ajouté à la liste', failed: 'Le stock n’a pas bougé. Réessayez.', wiped: 'Un article retiré du catalogue a été sauté.', clear: 'Tout effacer', sure: 'Effacer cette saisie ?', loss: 'Vendu moins cher qu’acheté.', worth: 'Marchandise reçue', noCostN: (n) => (n > 1 ? `${n} articles sans prix d’achat ne sont pas comptés.` : '1 article sans prix d’achat n’est pas compté.'), pay: 'Régler ou payer plus tard', bill: 'Ajouter sa facture' },
  en: { stock: 'Stock', in: 'Delivery', count: 'Count', scan: 'Scan, or type a name', cam: 'Scan with the camera', close: 'Close',
    inEmpty: 'Scan the first item', inHelp: 'Each scan adds one. For a box, scan once then tap +12, or type the quantity.',
    countEmpty: 'Scan an aisle, item by item', countHelp: 'Each scan counts one. You can also type the quantity. Items you do not scan stay as they are.',
    have: 'In stock', after: 'After', theory: 'Kiwi has', less: 'One less', more: 'One more', qty: 'Quantity', dlc: 'Use-by date', until: (d) => `Sell before ${d}`, drop: 'Remove from the list', price: 'Selling price', perKg: 'Price per kilo', perL: 'Price per litre', cost: 'Cost', fix: 'Change the price',
    piece: 'piece', pieces: 'pieces', item: 'item', items: 'items', doIn: 'Add to stock', doCount: 'See the differences', apply: 'Update the stock', back: 'Keep counting',
    gaps: 'Before you confirm', gapsHelp: 'Stock will take the counted quantity.', same: (n) => (n > 1 ? `${n} items are right.` : '1 item is right.'), all: 'Everything is right. No difference.', cols: ['Item', 'Kiwi', 'Counted', 'Difference'],
    doneIn: (n, q) => `${q} added to stock, ${n}`, doneCount: 'Stock updated', again: 'Continue', newItem: 'New item', unknown: 'This code is not in the inventory yet.', nocode: 'No barcode. It is sold by tapping its tile on the till.',
    looking: 'Looking up the name…', found: 'Name suggested by Open Food Facts. Check it.', name: 'Name', namePh: 'E.g. Jaouda milk 1 L', optional: 'optional', aisle: 'Aisle', noAisle: 'No aisle', usual: 'Usual aisles', newAisle: 'Another aisle…', newAislePh: 'Aisle name',
    sold: 'Sold', by: ['By the piece', 'By the kilo', 'By the litre'], save: 'Save', skip: 'Skip', attach: 'It is already in the inventory', attachPh: 'Type its name', attached: 'Code added to', refused: 'This barcode cannot be saved.',
    need: 'The name or the price is missing.', finish: 'Finish this item, or tap Skip.', dup: 'An item already has this name.', noCost: 'Without a cost, its profit cannot be worked out.', ask: 'Ask the manager to add it.', create: (n) => `Create “${n}”`, none: 'No item with this name.',
    whole: 'Stock is kept in whole kilos.', wholeL: 'Stock is kept in whole litres.', kept: 'added to the list', failed: 'Stock did not change. Try again.', wiped: 'An item removed from the catalogue was skipped.', clear: 'Clear all', sure: 'Clear this list?', loss: 'Sold for less than it costs.', worth: 'Goods received', noCostN: (n) => (n > 1 ? `${n} items without a cost are not included.` : '1 item without a cost is not included.'), pay: 'Pay now or later', bill: 'Add the bill' },
  ar: { stock: 'المخزون', in: 'استلام', count: 'جرد', scan: 'امسح الرمز أو اكتب الاسم', cam: 'المسح بالكاميرا', close: 'إغلاق',
    inEmpty: 'امسح أول سلعة', inHelp: 'كل مسح يضيف قطعة. للكرتونة، امسح مرة ثم اضغط +12 أو اكتب الكمية.',
    countEmpty: 'امسح الرف سلعة بسلعة', countHelp: 'كل مسح يحسب قطعة. يمكنك أيضا كتابة الكمية. السلع التي لا تمسحها لا تتغير.',
    have: 'في المخزون', after: 'بعد', theory: 'عند Kiwi', less: 'ناقص واحد', more: 'زائد واحد', qty: 'الكمية', dlc: 'تاريخ الصلاحية', until: (d) => `يباع قبل ${d}`, drop: 'حذف من القائمة', price: 'ثمن البيع', perKg: 'ثمن الكيلو', perL: 'ثمن اللتر', cost: 'ثمن الشراء', fix: 'تغيير الثمن',
    piece: 'قطعة', pieces: 'قطع', item: 'سلعة', items: 'سلع', doIn: 'إضافة إلى المخزون', doCount: 'عرض الفروق', apply: 'تحديث المخزون', back: 'متابعة الجرد',
    gaps: 'قبل التأكيد', gapsHelp: 'سيأخذ المخزون الكمية المحسوبة.', same: (n) => `${n} سلع مطابقة.`, all: 'كل شيء مطابق. لا فرق.', cols: ['السلعة', 'Kiwi', 'المحسوب', 'الفرق'],
    doneIn: (n, q) => `أضيفت ${q} إلى المخزون، ${n}`, doneCount: 'تم تحديث المخزون', again: 'متابعة', newItem: 'سلعة جديدة', unknown: 'هذا الرمز غير موجود في المخزون بعد.', nocode: 'بدون رمز. تباع بالضغط على خانتها في الصندوق.',
    looking: 'جاري البحث عن الاسم…', found: 'اسم مقترح من Open Food Facts. تحقق منه.', name: 'الاسم', namePh: 'مثال: حليب جودة 1 لتر', optional: 'اختياري', aisle: 'الرف', noAisle: 'بدون رف', usual: 'رفوف معتادة', newAisle: 'رف آخر…', newAislePh: 'اسم الرف',
    sold: 'يباع', by: ['بالقطعة', 'بالكيلو', 'باللتر'], save: 'حفظ', skip: 'تخطي', attach: 'موجودة من قبل في المخزون', attachPh: 'اكتب اسمها', attached: 'أضيف الرمز إلى', refused: 'لا يمكن حفظ هذا الرمز.',
    need: 'الاسم أو الثمن ناقص.', finish: 'أكمل هذه السلعة أو اضغط تخطي.', dup: 'توجد سلعة بهذا الاسم.', noCost: 'بدون ثمن الشراء لن يحسب ربحها.', ask: 'اطلب من المسؤول إضافتها.', create: (n) => `إنشاء « ${n} »`, none: 'لا توجد سلعة بهذا الاسم.',
    whole: 'المخزون بالكيلو الكامل.', wholeL: 'المخزون باللتر الكامل.', kept: 'أضيف إلى القائمة', failed: 'لم يتغير المخزون. حاول مجددا.', wiped: 'تم تخطي سلعة محذوفة.', clear: 'مسح الكل', sure: 'مسح هذه القائمة؟', loss: 'ثمن البيع أقل من ثمن الشراء.', worth: 'السلع المستلمة', noCostN: (n) => `${n} سلع بدون ثمن شراء غير محسوبة.`, pay: 'الأداء الآن أو لاحقا', bill: 'إضافة الفاتورة' },
};
const ICON = {
  add: 'M440-440H200v-80h240v-240h80v240h240v80H520v240h-80v-240Z',
  remove: 'M200-440v-80h560v80H200Z',
  close: 'm256-200-56-56 224-224-224-224 56-56 224 224 224-224 56 56-224 224 224 224-56 56-224-224-224 224Z',
  barcode_scanner: 'M40-120v-200h80v120h120v80H40Zm680 0v-80h120v-120h80v200H720ZM160-240v-480h80v480h-80Zm120 0v-480h40v480h-40Zm120 0v-480h80v480h-80Zm120 0v-480h120v480H520Zm160 0v-480h40v480h-40Zm80 0v-480h40v480h-40ZM40-640v-200h200v80H120v120H40Zm800 0v-120H720v-80h200v200h-80Z',
  photo_camera: 'M480-260q75 0 127.5-52.5T660-440q0-75-52.5-127.5T480-620q-75 0-127.5 52.5T300-440q0 75 52.5 127.5T480-260Zm0-80q-42 0-71-29t-29-71q0-42 29-71t71-29q42 0 71 29t29 71q0 42-29 71t-71 29ZM160-120q-33 0-56.5-23.5T80-200v-480q0-33 23.5-56.5T160-760h126l74-80h240l74 80h126q33 0 56.5 23.5T880-680v480q0 33-23.5 56.5T800-120H160Zm0-80h640v-480H638l-73-80H395l-73 80H160v480Zm320-240Z',
  edit: 'M200-200h57l391-391-57-57-391 391v57Zm-80 80v-170l528-527q12-11 26.5-17t30.5-6q16 0 31 6t26 18l55 56q12 11 17.5 26t5.5 30q0 16-5.5 30.5T817-647L290-120H120Zm640-584-56-56 56 56Zm-141 85-28-29 57 57-29-28Z',
  check: 'M382-240 154-468l57-57 171 171 367-367 57 57-424 424Z',
  delete: 'M280-120q-33 0-56.5-23.5T200-200v-520h-40v-80h200v-40h240v40h200v80h-40v520q0 33-23.5 56.5T680-120H280Zm400-600H280v520h400v-520ZM360-280h80v-360h-80v360Zm160 0h80v-360h-80v360ZM280-720v520-520Z',
  check_circle: 'm424-296 282-282-56-56-226 226-114-114-56 56 170 170Zm56 216q-83 0-156-31.5T197-197q-54-54-85.5-127T80-480q0-83 31.5-156T197-763q54-54 127-85.5T480-880q83 0 156 31.5T763-763q54 54 85.5 127T880-480q0 83-31.5 156T763-197q-54 54-127 85.5T480-80Zm0-80q134 0 227-93t93-227q0-134-93-227t-227-93q-134 0-227 93t-93 227q0 134 93 227t227 93Zm0-320Z',
  search: 'M784-120 532-372q-30 24-69 38t-83 14q-109 0-184.5-75.5T120-580q0-109 75.5-184.5T380-840q109 0 184.5 75.5T640-580q0 44-14 83t-38 69l252 252-56 56ZM380-400q75 0 127.5-52.5T560-580q0-75-52.5-127.5T380-760q-75 0-127.5 52.5T200-580q0 75 52.5 127.5T380-400Z',
  warning: 'm40-120 440-760 440 760H40Zm138-80h604L480-720 178-200Zm330.5-51.5Q520-263 520-280t-11.5-28.5Q497-320 480-320t-28.5 11.5Q440-297 440-280t11.5 28.5Q463-240 480-240t28.5-11.5ZM440-360h80v-200h-80v200Zm40-100Z',
};
const icon = (n) => `<svg viewBox="0 -960 960 960" aria-hidden="true"><path d="${ICON[n]}"/></svg>`;
/* Toucher une quantité la sélectionne : on tape le nouveau chiffre par-dessus. */
function pick(i) {
  const sel = () => { try { i.setSelectionRange(0, 99); } catch (_) {} }, was = i.value;
  sel(); i.addEventListener('mouseup', (e) => { e.preventDefault(); }, { once: true }); setTimeout(() => { if (document.activeElement === i && i.value === was) sel(); }, 0);
}
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ───────────── les règles, sans écran (tools/supermarket-stock-test.mjs) ───────────── */
/* L'étiquette d'une balance désigne l'article, pas une pièce de plus. */
export function scaleVariant(cat, code) {
  const l = scaleLabel(code); if (!l) return null;
  for (const k of scaleKeys(l)) {
    const h = cat.findByBarcode(k); if (h) return h.variant.id;
    const p = cat.listProducts({}).find((x) => x.sku && String(x.sku) === k), v = p && cat.getProduct(p.id).variants[0]; if (v) return v.id;
  }
  return null;
}
export const heldOf = (v) => Math.round(+((v && (v.ledgerStock ?? v.stock)) || 0) || 0);
/* « 12 », « 12,50 », « 1 250 » → nombre ; tout le reste → NaN. Vide → 0. */
export function money(raw) {
  const s = String(raw == null ? '' : raw).replace(/[\s\u00a0\u202f]/g, '').replace(',', '.');
  return s === '' ? 0 : /^\d{1,7}(\.\d{1,2})?$/.test(s) ? Number(s) : NaN;
}
/* Une quantité tapée : entière, jamais négative, bornée. */
export const wholeQty = (raw) => { const n = Math.round(Number(String(raw == null ? '' : raw).replace(/[\s\u00a0\u202f]/g, '').replace(',', '.'))); return Number.isFinite(n) ? Math.max(0, Math.min(99999, n)) : 0; };
/* Une date limite plausible, ou rien : « 0202-… » est une année en train d'être tapée. */
export const goodDay = (iso, now = Date.now()) => { const at = /^\d{4}-\d\d-\d\d$/.test(iso || '') ? new Date(iso + 'T12:00:00').getTime() : NaN; return at > now - 366 * 864e5 && at < now + 15 * 366 * 864e5 ? iso : ''; };
/* Ajoute `d` à la ligne de `vid`, et la met en tête. Un comptage note le stock vu. */
export function bump(lines, vid, d, seen) {
  const at = lines.findIndex((l) => l.v === vid), l = at < 0 ? { v: vid, q: 0 } : lines[at];
  if (at >= 0) lines.splice(at, 1);
  l.q = Math.max(0, Math.min(99999, l.q + d));
  if (seen != null) l.seen = seen;
  lines.unshift(l);
  return l;
}
/* Ce que la validation écrira : un mouvement par article, rien pour un zéro. */
export function plan(mode, lines) {
  return lines.map((l) => ({ v: l.v, d: mode === 'count' ? l.q - (l.seen || 0) : mode === 'out' ? -l.q : l.q, ...(mode === 'in' && goodDay(l.dlc) ? { until: new Date(l.dlc + 'T23:59:59').getTime() } : {}) })).filter((m) => m.d);
}
/* `why` : le motif d'une sortie (market-out.js), écrit en note avec ses mots. */
export function applyPlan(cat, mode, lines, actor, supplierId, why) {
  const out = mode === 'out' ? WHY[goodWhy(why)] : null, note = out ? outWords('fr').why[goodWhy(why)] : '';
  const known = new Map(); cat.listProducts({ includeArchived: true }).forEach((p) => { const d = cat.getProduct(p.id); if (d) d.variants.forEach((v) => known.set(v.id, v)); });
  const todo = plan(mode, lines), done = [], from = supplierId ? supplierName(supplierId) : '', fed = new Set(); let skipped = 0;
  cat.batch(() => todo.forEach((m) => {
    if (!known.has(m.v)) { skipped++; return; }
    if (cat.adjustStock(m.v, m.d, out ? out.why : mode === 'count' ? 'comptage' : 'reception', { actor: actor || '', ...(note ? { note } : {}), ...(from ? { supplier: from } : {}), ...(m.until ? { until: m.until } : {}) })) { done.push(m); if (from) fed.add(known.get(m.v).productId); } else skipped++;
  }));
  /* Qui livre l'article devient son fournisseur, s'il n'en avait pas. */
  if (from && !out) cat.batch(() => fed.forEach((pid) => { const d = cat.getProduct(pid); if (d && !d.product.supplierId) cat.updateProduct(pid, { supplierId }); }));
  return { done, skipped };
}
/* Ce que vaut une livraison, au prix d'achat. `blank` : les articles sans prix d'achat. */
export function worth(cat, done) {
  let cents = 0, blank = 0; const by = new Map(); cat.listProducts({ includeArchived: true }).forEach((p) => { const d = cat.getProduct(p.id); if (d) d.variants.forEach((v) => by.set(v.id, p)); });
  done.forEach((m) => { const p = by.get(m.v), c = Number(p && p.cost) || 0; if (c > 0) cents += Math.round(c * 100) * Math.abs(m.d); else blank++; });
  return { amount: cents / 100, blank };
}

/* Le nom d'un code-barres fabricant, demandé au serveur (functions/api/product-lookup.js). null sans réseau. */
export async function lookupProduct(merchant, code) {
  try { const r = await fetch(`/api/product-lookup?merchant=${encodeURIComponent(merchant || '')}&code=${encodeURIComponent(code)}`, { credentials: 'same-origin' }); return r.ok ? await r.json() : null; } catch (_) { return null; }
}

/* ───────────── le brouillon ───────────── */
const KEY = (m) => 'kiwi:marketStock:v1:' + (m || 'local');
export function readDraft(merchant) {
  try {
    const d = JSON.parse(localStorage.getItem(KEY(merchant)) || 'null');
    const ok = (a) => (Array.isArray(a) ? a : []).filter((l) => l && typeof l.v === 'string' && Number.isFinite(l.q)).slice(0, 2000);
    return { in: ok(d && d.in), count: ok(d && d.count), out: ok(d && d.out), why: goodWhy(d && d.why), outSupplier: (d && typeof d.outSupplier === 'string' && d.outSupplier) || '', aisle: (d && d.aisle) || '', supplier: (d && typeof d.supplier === 'string' && d.supplier) || '' };
  } catch (_) { return { in: [], count: [], out: [], why: goodWhy(), outSupplier: '', aisle: '', supplier: '' }; }
}
function writeDraft(merchant, d) { try { localStorage.setItem(KEY(merchant), JSON.stringify(d)); } catch (_) { /* mémoire pleine : la saisie reste à l'écran */ } }
/* Le nombre d'articles d'une saisie laissée en route, pour le bouton de l'inventaire. */
export const pendingStock = (merchant, mode) => readDraft(merchant)[mode === 'count' || mode === 'out' ? mode : 'in'].length;

/* ───────────── la douchette ───────────── */
/* Une rafale tapée au clavier, où que soit le curseur. Les chiffres se lisent à
   la touche physique : une douchette réglée en QWERTY sur un clavier français
   tape « &é" » pour « 123 ». Le champ qui a reçu la rafale retrouve sa valeur. */
function wedge(isOpen, onCode) {
  let buf = '', last = 0, start = 0, field = null, was = '';
  const typable = (el) => el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') && typeof el.value === 'string';
  const key = (e) => {
    if (!isOpen() || e.ctrlKey || e.metaKey || e.altKey) { buf = ''; return; }
    const now = e.timeStamp || Date.now();
    if (now - last > 120) buf = '';
    last = now;
    if (e.key === 'Enter') {
      const code = buf, n = code.length, fast = n >= 4 && (now - start) / n < 55; buf = '';
      if (!fast) return;
      e.preventDefault(); e.stopImmediatePropagation();
      if (typable(field) && field.isConnected) { field.value = was; field.dispatchEvent(new Event('input', { bubbles: true })); }
      onCode(code);
      return;
    }
    const c = e.code || '', ch = /^(Digit|Numpad)\d$/.test(c) ? c.slice(-1) : e.key && e.key.length === 1 ? e.key : '';
    if (!ch) return;
    if (!buf) { start = now; field = e.target; was = typable(field) ? field.value : ''; }
    buf += ch;
  };
  window.addEventListener('keydown', key, true);
  return () => window.removeEventListener('keydown', key, true);
}
/* Un code inconnu s'entend : la personne regarde le rayon, pas l'écran. */
let audio = null;
function buzz() {
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime;
    o.frequency.value = 220; g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    o.connect(g); g.connect(audio.destination); o.start(t); o.stop(t + 0.23);
  } catch (_) {}
}

let live = null;   // un seul écran à la fois
export const stockScanOpen = () => !!live;

/* o : { cat, merchant, mode, code, lang, money(n), actor, photo(p, ready), camera(cb) | null, mayCreate, mayCount, blindCount(), mayOut, askOut(), onClose } */
export function openStockScan(o) {
  if (live) { live.close(); }
  css();
  const t = { ...(W[o.lang] || W.fr), ...outWords(o.lang) }, cat = o.cat, draft = readDraft(o.merchant);
  const st = { mode: o.mode === 'count' || o.mode === 'out' ? o.mode : 'in', form: null, edit: '', dlc: '', step: 'list', say: '', bad: false, hits: [] };
  const lines = () => draft[st.mode];
  const save = () => writeDraft(o.merchant, draft);
  const veil = document.createElement('div');
  veil.className = 'mks-veil';
  veil.innerHTML = `<section class="mks" role="dialog" aria-modal="true" aria-label="${esc(t.stock)}" ${o.lang === 'ar' ? 'dir="rtl"' : ''}>
      <header class="mks-head"><h2>${esc(t.stock)}</h2>
        <div class="mks-seg" data-lens-demo role="group" aria-label="${esc(t.stock)}">${['in', 'count', 'out'].map((m) => `<button type="button" data-lens-item data-mks-mode="${m}">${esc(t[m])}</button>`).join('')}</div>
        <button type="button" class="mks-x" data-mks-close aria-label="${esc(t.close)}">${icon('close')}</button></header>
      <div class="mks-find"><label class="mks-scan">${icon('barcode_scanner')}<input data-mks-find autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="done" placeholder="${esc(t.scan)}" aria-label="${esc(t.scan)}"></label>
        ${o.camera ? `<button type="button" class="mks-cam" data-mks-cam aria-label="${esc(t.cam)}">${icon('photo_camera')}</button>` : ''}<div class="mks-hits" data-mks-hits hidden></div></div>
      <div class="mks-from" data-mks-from hidden></div>
      <div class="mks-body" data-mks-body></div>
      <p class="mks-say" data-mks-say role="status" aria-live="polite" hidden></p>
      <footer class="mks-foot" data-mks-foot></footer></section>`;
  document.body.appendChild(veil);
  const back = document.activeElement, q = (s) => veil.querySelector(s), find = q('[data-mks-find]');

  /* ── lecture du catalogue ── */
  let seenDb = null;
  function index() {
    if (seenDb) return seenDb;
    const by = new Map();
    cat.listProducts({}).forEach((p) => { const d = cat.getProduct(p.id); if (d) d.variants.forEach((v) => by.set(v.id, { p: d.product, v, one: d.variants.length <= 1, aisle: d.category ? shelfPath(cat, d.category.id) : '' })); });
    return (seenDb = by);
  }
  const unit = (p, n) => (p.soldBy === 'kg' ? 'kg' : p.soldBy === 'l' ? 'L' : n == null ? '' : Math.abs(n) > 1 ? t.pieces : t.piece);
  const variant = (r) => (r.one ? '' : [r.v.size, r.v.colorLabel].filter((x) => x && !/^(tu|unique)$/i.test(x)).join(' · '));
  const words = (r) => plain(`${r.p.name} ${r.p.marque || ''} ${variant(r)} ${r.p.sku || ''}`);
  const search = (text) => { const w = plain(text).split(' ').filter(Boolean); return w.length ? [...index().values()].filter((r) => { const s = words(r); return w.every((x) => s.includes(x)); }).slice(0, 8) : []; };
  const pic = (p) => { const own = p.photo && !/^(icon:|cintre)/.test(p.photo) ? p.photo : ''; const src = own || (o.photo && o.photo(p, () => paint())) || ''; return src ? `<img src="${esc(src)}" alt="" loading="lazy">` : `<b>${esc(plain(p.name).slice(0, 1).toUpperCase() || '?')}</b>`; };

  /* ── un code arrive ── */
  function take(raw) {
    const code = String(raw == null ? '' : raw).trim(); if (!code) return;
    hideHits(); find.value = '';
    if (st.step !== 'list') { st.step = 'list'; }
    if (st.form) {
      if (st.form.code === code) { const i = q('[data-mks-f="qty"]'); if (i) i.value = wholeQty(i.value) + 1; return; }
      if (!saveForm(true)) { say(t.finish, true); buzz(); return; }
    }
    const hit = cat.findByBarcode(code), scale = hit ? null : scaleVariant(cat, code);
    if (hit) { add(hit.variant.id, hit.product.soldBy ? 0 : 1); return; }
    if (scale) { add(scale, 0); return; }
    unknown(code);
  }
  function add(vid, d) {
    seenDb = null;
    const r = index().get(vid); if (!r) return;
    bump(lines(), vid, d, st.mode === 'count' ? heldOf(r.v) : null);
    save(); say(''); st.edit = st.dlc = ''; paint();
    if (!d) { const i = q('[data-mks-qty]'); if (i) { i.focus(); i.select(); } }   // au poids : la quantité se tape
    q('[data-mks-body]').scrollTop = 0;
  }
  function unknown(code) {
    buzz();
    if (st.mode === 'out') { say(`${code} · ${t.outUnknown}`, true); return; }
    if (!o.mayCreate) { say(`${code} · ${t.unknown} ${t.ask}`, true); return; }
    openForm(code, '');
  }

  /* ── la fiche courte ── */
  function openForm(code, name) {
    st.form = { code, by: '', attach: false, typed: !!name };
    paint();
    const n = q('[data-mks-f="name"]'); if (name) n.value = name;
    (name ? q('[data-mks-f="price"]') : n).focus({ preventScroll: true });
    q('[data-mks-body]').scrollTop = 0;
    if (code) lookup(code);
  }
  async function lookup(code) {
    const note = q('[data-mks-note]'); if (note) note.textContent = t.looking;
    const d = await lookupProduct(o.merchant, code);
    if (!st.form || st.form.code !== code) return;
    const n = q('[data-mks-f="name"]'), now = q('[data-mks-note]'); if (now) now.textContent = d && d.found ? t.found : t.unknown;
    if (!d || !d.found || !n || n.value.trim()) return;
    n.value = d.name; check();
    const sel = q('[data-mks-f="aisle"]');
    if (sel && AISLES[d.aisle] && !sel.dataset.touched) { const has = tops(cat).find((c) => AISLES[d.aisle].some((x) => plain(x) === plain(c.name))); sel.value = has ? has.id : '+' + d.aisle; sel.dispatchEvent(new Event('change', { bubbles: true })); delete sel.dataset.touched; }
    if (document.activeElement === n) q('[data-mks-f="price"]').focus({ preventScroll: true });
  }
  function formHtml() {
    const f = st.form, inp = (k, label, extra, tag) => `<label class="mks-f"><span data-mks-l="${k}">${esc(label)}${tag ? ` <small>${esc(tag)}</small>` : ''}</span><input data-mks-f="${k}" autocomplete="off" ${extra}></label>`;
    return `<form class="mks-form" data-mks-form novalidate>
      <div class="mks-form-h"><b>${esc(t.newItem)}</b>${f.code ? `<code>${esc(f.code)}</code>` : ''}<span data-mks-note>${esc(f.code ? t.unknown : t.nocode)}</span></div>
      ${f.attach ? `<label class="mks-f"><span>${esc(t.attach)}</span><input data-mks-attach autocomplete="off" placeholder="${esc(t.attachPh)}"></label><div class="mks-att" data-mks-att></div>` : `
      ${inp('name', t.name, `maxlength="80" placeholder="${esc(t.namePh)}" enterkeyhint="next"`)}
      <div class="mks-by" data-lens-demo role="group" aria-label="${esc(t.sold)}">${['', 'kg', 'l'].map((b, i) => `<button type="button" data-lens-item data-mks-by="${b}" class="${f.by === b ? 'on' : ''}" aria-pressed="${f.by === b}">${esc(t.by[i])}</button>`).join('')}</div>
      <div class="mks-3">${inp('price', t.price, 'inputmode="decimal" enterkeyhint="next"')}${inp('cost', t.cost, 'inputmode="decimal" enterkeyhint="next"', t.optional)}${inp('qty', t.qty, 'inputmode="numeric" enterkeyhint="done" value="1"')}</div>
      <div class="msf-2">${placeHtml({ cat, lang: o.lang, categoryId: draft.aisle, ui: 'mks', only: 'aisle', attr: { aisle: 'data-mks-f="aisle"', newaisle: 'data-mks-f="newaisle"' } })}</div>`}
      <p class="mks-warn" data-mks-warn hidden></p>
      <div class="mks-form-a"><button type="button" class="mks-b" data-mks-skip>${esc(t.skip)}</button>${f.code && !f.attach ? `<button type="button" class="mks-link" data-mks-toattach>${esc(t.attach)}</button>` : ''}
        ${f.attach ? '' : `<button type="submit" class="mks-b is-main">${esc(t.save)}</button>`}</div></form>`;
  }
  const val = (k) => { const i = q(`[data-mks-f="${k}"]`); return i ? i.value.trim() : ''; };
  /* Les avertissements sont à côté du bouton ; seuls un nom et un prix sont exigés. */
  function check(strict) {
    const f = st.form; if (!f || f.attach) return false;
    const name = val('name'), price = money(val('price')), cost = money(val('cost')), ok = !!name && price > 0 && cost >= 0;
    const twin = name && [...index().values()].some((r) => plain(r.p.name) === plain(name));
    const w = q('[data-mks-warn]'), msg = strict && !ok ? t.need : twin ? t.dup : price > 0 && cost > price ? t.loss : '';
    w.hidden = !msg; w.textContent = msg; w.classList.toggle('is-bad', !!(strict && !ok));
    q('[data-mks-f="name"]').setAttribute('aria-invalid', String(!!(strict && !name))); q('[data-mks-f="price"]').setAttribute('aria-invalid', String(!!(strict && !(price > 0)))); q('[data-mks-f="cost"]').setAttribute('aria-invalid', String(!(cost >= 0)));
    return ok;
  }
  /* Enregistre la fiche. `quiet` : appelé par le scan suivant. */
  function saveForm(quiet) {
    const f = st.form;
    if (!check(true)) { const bad = q('.mks-form [aria-invalid="true"]'); if (bad && !quiet) bad.focus(); return false; }
    let aisle = '', made = null, coded = true;
    const qty = wholeQty(val('qty')), by = f.by;
    cat.batch(() => {
      aisle = readPlace(q('[data-mks-form]'), { cat, lang: o.lang }).categoryId || '';
      const p = cat.addProduct({ name: val('name'), categoryId: aisle || null, kind: 'tu', priceMAD: money(val('price')), cost: money(val('cost')), soldBy: by, ...(st.mode === 'in' && draft.supplier ? { supplierId: draft.supplier } : {}) });
      const ev = p && cat.ensureVariant({ productId: p.id, colorId: 'unique', size: 'TU', stock: 0 });
      if (ev && ev.variant) { made = { v: ev.variant.id, name: p.name }; if (f.code) coded = !!(cat.attachBarcode(ev.variant.id, f.code) || {}).ok; }
    });
    if (!made) { say(t.failed, true); return false; }
    draft.aisle = aisle; st.form = null; seenDb = null;
    if (qty > 0 || st.mode === 'count') bump(lines(), made.v, qty, st.mode === 'count' ? 0 : null);
    save(); paint(); say(coded ? `${made.name} · ${t.kept}` : t.refused, !coded);
    if (!quiet) refocus();
    return true;
  }
  function attachTo(vid) {
    const r = index().get(vid), res = cat.attachBarcode(vid, st.form.code);
    if (!res || !res.ok) { say(t.refused, true); return; }
    st.form = null; add(vid, r.p.soldBy ? 0 : 1); say(`${t.attached} ${r.p.name}`); refocus();
  }

  /* ── l'écran ── */
  const delta = (l) => (st.mode === 'count' ? l.q - (l.seen || 0) : st.mode === 'out' ? -l.q : l.q);
  function row(l, i) {
    const r = index().get(l.v); if (!r) return '';
    const p = r.p, have = heldOf(r.v), n = delta(l), to = have + n, sub = [r.aisle, variant(r), `${o.money(p.priceMAD)}${p.soldBy ? ' / ' + unit(p) : ''}`].filter(Boolean).join(' · ');
    const chips = i || p.soldBy ? '' : `<div class="mks-chips">${[6, 12, 24].map((c) => `<button type="button" data-mks-add="${c}">+${c}</button>`).join('')}</div>`;
    const edit = st.edit === l.v ? `<div class="mks-3 mks-ed"><label class="mks-f"><span>${esc(p.soldBy === 'kg' ? t.perKg : p.soldBy === 'l' ? t.perL : t.price)}</span><input data-mks-e="priceMAD" inputmode="decimal" value="${esc(String(p.priceMAD).replace('.', ','))}"></label><label class="mks-f"><span>${esc(t.cost)}</span><input data-mks-e="cost" inputmode="decimal" value="${p.cost ? esc(String(p.cost).replace('.', ',')) : ''}"></label></div>` : '';
    return `<li class="mks-row${i ? '' : ' is-top'}" data-mks-v="${esc(l.v)}"><span class="mks-pic">${pic(p)}</span>
      <span class="mks-n"><b>${esc(p.name)}</b><small>${esc(sub)}${o.mayCreate && st.mode !== 'out' ? ` <button type="button" class="mks-link is-in" data-mks-edit>${esc(t.fix)}</button>` : ''}${st.mode === 'in' ? ` <button type="button" class="mks-link is-in" data-mks-dlc="${esc(l.dlc || '')}">${esc(l.dlc ? t.until(day(l.dlc)) : t.dlc)}</button>` : ''}</small></span>
      <span class="mks-to" data-mks-to>${after(p, have, l, n, to)}</span>
      <span class="mks-step"><button type="button" data-mks-add="-1" aria-label="${esc(t.less)}">${icon('remove')}</button><input data-mks-qty inputmode="numeric" value="${l.q}" aria-label="${esc(t.qty)} · ${esc(p.name)}"><button type="button" data-mks-add="1" aria-label="${esc(t.more)}">${icon('add')}</button></span>
      <button type="button" class="mks-del" data-mks-del aria-label="${esc(t.drop)}">${icon('delete')}</button>${chips}${edit}${st.mode === 'in' && st.dlc === l.v ? `<div class="mks-3 mks-ed"><label class="mks-f"><span>${esc(t.dlc)}</span><input type="date" data-mks-until value="${esc(l.dlc || '')}"></label></div>` : ''}${!i && p.soldBy ? `<small class="mks-whole">${esc(p.soldBy === 'l' ? t.wholeL : t.whole)}</small>` : ''}</li>`;
  }
  const day = (iso) => { const at = new Date(iso + 'T12:00:00'); return new Intl.DateTimeFormat({ en: 'en-GB', ar: 'ar-MA' }[o.lang] || 'fr-FR', { day: 'numeric', month: 'short', ...(Math.abs(at - Date.now()) > 300 * 864e5 ? { year: 'numeric' } : {}) }).format(at); };
  function after(p, have, l, n, to) {
    const u = unit(p) ? ' ' + unit(p) : '';
    return st.mode === 'count' ? `<small>${esc(t.theory)}</small><b>${l.seen || 0}${u}</b>${n ? `<i class="${n < 0 ? 'is-down' : 'is-up'}">${n > 0 ? '+' : '−'}${Math.abs(n)}</i>` : ''}` : `<small>${esc(t.have)}</small><b>${have}${u}${n ? ` <em>${to}${u}</em>` : ''}</b>`;
  }
  const totals = () => { let pieces = 0; lines().forEach((l) => { const r = index().get(l.v); if (r) pieces += r.p.soldBy ? 0 : l.q; }); return { n: lines().length, pieces }; };
  const sumHtml = (T) => (T.n ? `<b>${esc(nItems(T.n))}</b> ${T.pieces ? esc(nPieces(T.pieces)) : ''} <button type="button" class="mks-link is-in" data-mks-clear>${esc(t.clear)}</button>` : '');
  const nItems = (n) => `${n} ${n > 1 ? t.items : t.item}`, nPieces = (n) => `${n} ${n > 1 ? t.pieces : t.piece}`;
  function gapsHtml() {
    const rows = lines().map((l) => ({ l, r: index().get(l.v) })).filter((x) => x.r).map((x) => ({ ...x, d: x.l.q - (x.l.seen || 0) })), off = rows.filter((x) => x.d), same = rows.length - off.length;
    if (!off.length) return `<div class="mks-empty"><span class="mks-ok">${icon('check_circle')}</span><b>${esc(t.all)}</b></div>`;
    return `<div class="mks-gaps"><b>${esc(t.gaps)}</b><p>${esc(t.gapsHelp)} ${same ? esc(t.same(same)) : ''}</p><table><thead><tr>${t.cols.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${off.map((x) => `<tr><td>${esc(x.r.p.name)}</td><td>${x.l.seen || 0}</td><td>${x.l.q}</td><td class="${x.d < 0 ? 'is-down' : 'is-up'}">${x.d > 0 ? '+' : '−'}${Math.abs(x.d)}</td></tr>`).join('')}</tbody></table></div>`;
  }
  function paint() {
    if (!live) return;
    veil.querySelectorAll('[data-mks-mode]').forEach((b) => { const on = b.dataset.mksMode === st.mode; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
    const body = q('[data-mks-body]'), foot = q('[data-mks-foot]'), T = totals(), keep = st.form && q('[data-mks-form]');
    q('.mks-find').hidden = st.step !== 'list'; from();
    if (st.step === 'gaps') {
      body.innerHTML = gapsHtml();
      foot.innerHTML = `<button type="button" class="mks-b" data-mks-back>${esc(t.back)}</button><button type="button" class="mks-b is-main" data-mks-apply>${esc(t.apply)}</button>`;
      return;
    }
    if (st.step === 'done') {
      body.innerHTML = `<div class="mks-empty"><span class="mks-ok">${icon('check_circle')}</span><b>${esc(st.say)}</b>${st.bad ? `<p>${esc(t.wiped)}</p>` : ''}${st.due ? `<p class="mks-due"><span>${esc(t.worth)} · ${esc(st.due.supplier.name)}</span><strong>${esc(o.money(st.due.amount))}</strong></p>${st.due.blank ? `<p>${esc(t.noCostN(st.due.blank))}</p>` : ''}` : ''}${st.lost ? `<p>${esc(t.outWorth)} · ${esc(o.money(st.lost.amount))}</p>${st.lost.blank ? `<p>${esc(t.noCostN(st.lost.blank))}</p>` : ''}` : ''}</div>`;
      foot.innerHTML = `<button type="button" class="mks-b" data-mks-again>${esc(t.again)}</button>${st.due ? `<button type="button" class="mks-b" data-mks-close>${esc(t.close)}</button><button type="button" class="mks-b is-main" data-mks-pay>${esc(o.bill ? t.bill : t.pay)}</button>` : `<button type="button" class="mks-b is-main" data-mks-close>${esc(t.close)}</button>`}`;
      return;
    }
    const list = T.n ? `<ul class="mks-list">${lines().slice(0, 200).map(row).join('')}</ul>` : st.form ? '' : `<div class="mks-empty"><span>${icon('barcode_scanner')}</span><b>${esc(t[st.mode + 'Empty'])}</b><p>${esc(t[st.mode + 'Help'])}</p></div>`;
    if (keep && keep.dataset.a === String(st.form.attach) && keep.dataset.c === st.form.code) { while (keep.nextSibling) keep.nextSibling.remove(); keep.insertAdjacentHTML('afterend', list); }
    else { body.innerHTML = (st.form ? formHtml() : '') + list; const f = q('[data-mks-form]'); if (f) { f.dataset.a = String(st.form.attach); f.dataset.c = st.form.code; } }
    foot.innerHTML = `<span class="mks-sum">${sumHtml(T)}</span>
      <button type="button" class="mks-b is-main" data-mks-go${T.n && !st.form ? '' : ' disabled'}>${esc(st.mode === 'count' ? t.doCount : st.mode === 'out' ? t.doOut : t.doIn)}</button>`;
  }
  /* Qui livre, ou pourquoi ça sort et chez qui ça repart : choisi une fois pour toute la liste, gardé avec elle. */
  const supKey = () => (st.mode === 'out' ? 'outSupplier' : 'supplier'), asks = () => st.mode === 'in' || (st.mode === 'out' && !!WHY[draft.why].sup);
  function from() {
    const box = q('[data-mks-from]'), on = st.mode !== 'count' && st.step === 'list', out = st.mode === 'out', id = draft[supKey()]; box.hidden = !on;
    const sig = [st.mode, out ? draft.why : '', asks() ? id : ''].join('|');
    if (on && box.dataset.of !== sig) { box.dataset.of = sig; box.innerHTML = (out ? whyHtml(o.lang, draft.why, esc) : '') + (asks() ? placeHtml({ cat, lang: o.lang, supplierId: id, ui: 'mks', only: 'supplier', noNew: !o.mayCreate }) : ''); }
  }
  function setFrom(id) { draft[supKey()] = id || ''; save(); from(); }
  function say(text, bad) { const s = q('[data-mks-say]'); s.hidden = !text; s.textContent = text || ''; s.classList.toggle('is-bad', !!bad); }
  const coarse = () => { try { return matchMedia('(pointer: coarse)').matches; } catch (_) { return false; } };
  const refocus = () => { if (!coarse()) find.focus({ preventScroll: true }); else if (document.activeElement && veil.contains(document.activeElement)) document.activeElement.blur(); };
  function hideHits() { const h = q('[data-mks-hits]'); h.hidden = true; h.innerHTML = ''; st.hits = []; }
  function showHits() {
    const v = find.value.trim(), h = q('[data-mks-hits]');
    if (v.length < 2 || /^\d+$/.test(v)) { hideHits(); return; }
    st.hits = search(v);
    h.innerHTML = st.hits.map((r) => `<button type="button" data-mks-hit="${esc(r.v.id)}"><span class="mks-pic">${pic(r.p)}</span><span class="mks-n"><b>${esc(r.p.name)}</b><small>${esc([variant(r), o.money(r.p.priceMAD)].filter(Boolean).join(' · '))}</small></span><span>${heldOf(r.v)}</span></button>`).join('')
      + (o.mayCreate && st.mode !== 'out' ? `<button type="button" class="is-new" data-mks-new>${icon('add')}<span>${esc(t.create(v))}</span></button>` : st.hits.length ? '' : `<p>${esc(t.none)}</p>`);
    h.hidden = false;
  }

  function validate() {
    const typed = q('[data-msf-newsup]'); if (asks() && typed && !typed.closest('[hidden]') && typed.value.trim()) setFrom(ensureSupplier(typed.value));
    const by = asks() ? draft[supKey()] : '', out = st.mode === 'out', res = applyPlan(cat, st.mode, lines(), o.actor, by, draft.why);
    if (!res.done.length && plan(st.mode, lines()).length) { say(t.failed, true); return; }
    const T = totals();
    st.say = st.mode === 'count' ? t.doneCount : out ? t.doneOut(T.pieces ? nPieces(T.pieces) : nItems(T.n)) : t.doneIn(nItems(T.n), T.pieces ? nPieces(T.pieces) : nItems(T.n)); st.bad = !!res.skipped;
    st.lost = out && res.done.length ? worth(cat, res.done) : null; if (st.lost && !(st.lost.amount > 0)) st.lost = null;
    const w = by && !out && o.onPay && res.done.length ? worth(cat, res.done) : null; st.due = w && w.amount > 0 ? { ...w, supplier: { id: by, name: supplierName(by) } } : null;
    draft[st.mode] = []; if (out) draft.why = goodWhy(); if (st.mode !== 'count') setFrom(''); save(); seenDb = null; st.step = 'done'; say(''); paint();
  }
  const lineOf = (el) => { const r = el.closest('[data-mks-v]'); return r && lines().find((l) => l.v === r.dataset.mksV); };
  function setQty(l, n) { l.q = Math.max(0, Math.min(99999, n)); if (st.mode === 'count') { const r = index().get(l.v); if (r) l.seen = heldOf(r.v); } save(); }

  veil.addEventListener('click', (e) => {
    if (e.target === veil) { close(); return; }
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if ('mksClose' in d) close();
    else if (d.mksMode) {
      if (d.mksMode === 'count' && o.mayCount === false && o.blindCount) { close(); o.blindCount(); return; }
      if (d.mksMode === 'out' && o.mayOut === false && o.askOut) { close(); o.askOut(); return; }
      if (st.form && d.mksMode !== st.mode) { say(t.finish, true); return; }
      st.mode = d.mksMode; st.step = 'list'; st.edit = ''; say(''); paint(); refocus();
    } else if ('mksCam' in d) o.camera((c) => take(c));
    else if (d.mksHit) { hideHits(); find.value = ''; if (st.form) { say(t.finish, true); return; } const r = index().get(d.mksHit); add(d.mksHit, r && r.p.soldBy ? 0 : 1); refocus(); }
    else if ('mksNew' in d) { const n = find.value.trim(); hideHits(); find.value = ''; if (st.form) { say(t.finish, true); return; } openForm('', n); }
    else if (d.mksAdd) { const l = lineOf(b); if (l) { setQty(l, l.q + Number(d.mksAdd)); paint(); } }
    else if ('mksDel' in d) { const l = lineOf(b); if (l) { draft[st.mode] = lines().filter((x) => x !== l); save(); paint(); } }
    else if ('mksEdit' in d) { const l = lineOf(b); if (l) { st.edit = st.edit === l.v ? '' : l.v; paint(); const i = q('[data-mks-e]'); if (i) { i.focus(); i.select(); } } }
    else if ('mksDlc' in d) { const l = lineOf(b); if (l) { st.dlc = st.dlc === l.v ? '' : l.v; paint(); const i = q('[data-mks-until]'); if (i) i.focus(); } }
    else if ('mksBy' in d) { st.form.by = d.mksBy; veil.querySelectorAll('[data-mks-by]').forEach((x) => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-pressed', String(on)); }); q('[data-mks-l="price"]').textContent = d.mksBy === 'kg' ? t.perKg : d.mksBy === 'l' ? t.perL : t.price; }
    else if ('mksSkip' in d) { st.form = null; say(''); paint(); refocus(); }
    else if ('mksToattach' in d) { const typed = (q('[data-mks-f=name]') || {}).value || ''; st.form.attach = true; paint(); const a = q('[data-mks-attach]'); a.value = typed.trim(); a.focus(); if (a.value) a.dispatchEvent(new Event('input', { bubbles: true })); }
    else if (d.mksAtt) attachTo(d.mksAtt);
    else if ('mksClear' in d) { if (b.dataset.sure) { draft[st.mode] = []; save(); say(''); paint(); } else { b.dataset.sure = '1'; b.textContent = t.sure; b.classList.add('is-bad'); } }
    else if ('mksGo' in d) { if (st.mode === 'count') { st.step = 'gaps'; say(''); paint(); q('[data-mks-body]').scrollTop = 0; } else validate(); }
    else if ('mksBack' in d) { st.step = 'list'; paint(); }
    else if ('mksApply' in d) validate();
    else if ('mksPay' in d) { const due = st.due; close(); o.onPay(due.supplier, due.amount); }
    else if ('mksAgain' in d) { st.step = 'list'; paint(); refocus(); }
  });
  veil.addEventListener('submit', (e) => { e.preventDefault(); saveForm(); });
  veil.addEventListener('input', (e) => {
    const i = e.target, d = i.dataset;
    if (i === find) showHits();
    else if ('mksQty' in d) {
      const l = lineOf(i); if (!l) return; setQty(l, wholeQty(i.value));
      const r = index().get(l.v), have = heldOf(r.v), n = delta(l); i.closest('[data-mks-v]').querySelector('[data-mks-to]').innerHTML = after(r.p, have, l, n, have + n);
      const s = q('.mks-sum'); if (s) s.innerHTML = sumHtml(totals());   // « Tout effacer » reste là pendant qu'on tape une quantité
    } else if ('mksUntil' in d) {   // « input », pas « change » : la douchette qui tape dans ce champ lui rend sa valeur par là
      const l = lineOf(i); if (!l) return; l.dlc = goodDay(i.value); save(); const b = i.closest('[data-mks-v]').querySelector('[data-mks-dlc]'); b.textContent = l.dlc ? t.until(day(l.dlc)) : t.dlc; b.dataset.mksDlc = l.dlc || '';
    } else if ('mksAttach' in d) q('[data-mks-att]').innerHTML = search(i.value).map((r) => `<button type="button" data-mks-att="${esc(r.v.id)}"><b>${esc(r.p.name)}</b><small>${esc([variant(r), o.money(r.p.priceMAD)].filter(Boolean).join(' · '))}</small></button>`).join('');
    else if (d.mksF) check();
  });
  veil.addEventListener('change', (e) => {
    const i = e.target, d = i.dataset;
    if (d.mksF === 'aisle') i.dataset.touched = '1';
    else if ('mksWhy' in d) { draft.why = goodWhy(i.value); save(); from(); refocus(); }
    else if ('msfSup' in d) { if (i.value !== 'new') setFrom(i.value); }
    else if ('msfNewsup' in d) { const id = ensureSupplier(i.value); if (id) setFrom(id); }
    else if (d.mksE) { const l = lineOf(i), r = l && index().get(l.v), n = money(i.value); if (!r) return; if (!(n >= 0) || (d.mksE === 'priceMAD' && !(n > 0))) { i.setAttribute('aria-invalid', 'true'); return; } i.setAttribute('aria-invalid', 'false'); if (n !== Number(r.p[d.mksE] || 0)) { cat.updateProduct(r.p.id, { [d.mksE]: n }); seenDb = null; } }
  });
  veil.addEventListener('focusin', (e) => { if ('mksQty' in e.target.dataset || e.target.dataset.mksF === 'qty') pick(e.target); });
  veil.addEventListener('keydown', (e) => {
    e.stopPropagation();   // les raccourcis de la caisse et du tableau de bord ne voient pas cette saisie
    if (document.querySelector('.bq-cam,.mksc-cam')) return;
    if (e.key === 'Escape') { if (!q('[data-mks-hits]').hidden) hideHits(); else if (st.edit || st.dlc) { st.edit = st.dlc = ''; paint(); } else close(); return; }
    if (e.key === 'Tab') { const all = [...veil.querySelectorAll('button:not([disabled]),input,select')].filter((x) => x.offsetParent); const a = all[0], z = all[all.length - 1]; if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); } return; }
    if (e.key !== 'Enter' || e.isComposing) return;
    const i = e.target, d = i.dataset || {};
    if (i === find) { e.preventDefault(); const v = i.value.trim(); if (!v) return; if (/^[0-9][0-9A-Za-z-]{3,}$/.test(v) || cat.findByBarcode(v)) take(v); else if (st.hits.length === 1) { const r = st.hits[0]; hideHits(); i.value = ''; add(r.v.id, r.p.soldBy ? 0 : 1); } else showHits(); }
    else if ('mksQty' in d) { e.preventDefault(); paint(); refocus(); }
    else if ('mksUntil' in d) { e.preventDefault(); st.dlc = ''; paint(); refocus(); }
    else if (d.mksE) { e.preventDefault(); i.dispatchEvent(new Event('change', { bubbles: true })); if (d.mksE === 'priceMAD') q('[data-mks-e="cost"]').focus(); else { st.edit = ''; paint(); refocus(); } }
    else if (d.mksF === 'name' || d.mksF === 'price' || d.mksF === 'cost') { e.preventDefault(); q(`[data-mks-f="${{ name: 'price', price: 'cost', cost: 'qty' }[d.mksF]}"]`).focus(); }
  });

  wirePlace(veil, { cat, lang: o.lang });
  const offScan = wedge(() => !!live && live.veil === veil, take);
  const offCat = cat.subscribe(() => { seenDb = null; const a = document.activeElement; if (!(a && veil.contains(a) && a.tagName === 'INPUT' && a !== find)) paint(); });
  function close() { if (!live || live.veil !== veil) return; live = null; offScan(); offCat(); save(); veil.remove(); try { if (back && back.isConnected) back.focus({ preventScroll: true }); } catch (_) {} if (o.onClose) o.onClose(); }
  live = { veil, close };
  paint();
  if (o.code) take(o.code); else refocus();
  return { close, take };
}

export function css() {
  if (document.getElementById('mks-css')) return;
  const s = document.createElement('style'); s.id = 'mks-css';
  s.textContent = `
.mks-veil, .mks-step { --m-bg: var(--k-bg, var(--paper, #F7F5F0)); --m-card: var(--k-surface-1, color-mix(in srgb, var(--paper, #F7F5F0) 45%, #fff)); --m-soft: var(--k-surface-2, color-mix(in srgb, var(--ink, #0A0F0D) 5%, var(--paper, #F7F5F0))); --m-line: var(--k-line, var(--n-200, #E2DED5));
  --m-ink: var(--k-ink-1, var(--ink, #0A0F0D)); --m-ink2: var(--k-ink-2, var(--n-600, #56605B)); --m-act: var(--atlas, #0B6E4F); --m-tint: color-mix(in srgb, var(--atlas, #0B6E4F) 9%, transparent); --m-bad: var(--danger, #B4452E); }
html[data-theme="dark"] .mks-veil, body[data-vexel-mode="dark"] .mks-veil, html[data-theme="dark"] .mks-step, body[data-vexel-mode="dark"] .mks-step { --m-bg: #101613; --m-card: #18201C; --m-soft: #1F2824; --m-line: #2C3631; --m-ink: #F1F0EA; --m-ink2: #A9B2AD; --m-act: #4FC596; --m-tint: rgba(79,197,150,.13); --m-bad: #F08F78; }
.mks-veil { position: fixed; inset: 0; z-index: 8000; display: grid; place-items: center; padding: 20px; background: rgba(10,15,13,.46); }
.mks-veil *, .mks-step * { box-sizing: border-box; }
.mks { display: flex; flex-direction: column; width: min(780px, 100%); height: min(860px, 100%); overflow: hidden; border-radius: 22px; background: var(--m-bg); color: var(--m-ink); font: 500 15px/1.4 var(--sans, 'Inter Tight', system-ui, sans-serif); box-shadow: 0 24px 70px rgba(10,15,13,.28); }
.mks svg, .mks-step svg { width: 22px; height: 22px; fill: currentColor; flex: none; }
.mks button, .mks-step button { font: inherit; color: inherit; cursor: pointer; touch-action: manipulation; -webkit-tap-highlight-color: transparent; }
.mks-from { padding: 0 22px 10px; } .mks-from[hidden] { display: none; } .mks-from .mks-f { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: center; gap: 12px; margin: 0; } .mks-from .mks-f + .mks-f { margin-top: 8px; }
.mks-due { display: flex; align-items: baseline; justify-content: center; gap: 12px; } .mks-due strong { font-size: 20px; color: var(--m-ink); }
.mks-head { display: flex; align-items: center; gap: 16px; padding: 16px 18px 12px 22px; }
.mks-head h2 { margin: 0; font: 600 21px/1.2 var(--sans, inherit); letter-spacing: -.01em; color: var(--m-ink); }
.mks-seg, .mks-by { position: relative; display: flex; padding: 4px; border-radius: 14px; background: var(--m-soft); }
.mks-seg { margin-inline: auto; }
.mks-seg button, .mks-by button { position: relative; z-index: 1; min-height: 44px; padding: 0 20px; border: 0; border-radius: 11px; background: none; color: var(--m-ink2); font-weight: 600; white-space: nowrap; }
.mks-by button { flex: 1; padding: 0 8px; }
.mks-seg button.on, .mks-by button.on { color: var(--m-ink); background: var(--m-card); box-shadow: 0 1px 3px rgba(10,15,13,.12); }
.mks-x { display: grid; place-items: center; width: 44px; height: 44px; padding: 0; border: 0; border-radius: 12px; background: var(--m-soft); }
.mks-find { position: relative; display: flex; gap: 10px; padding: 0 22px 14px; }
.mks-scan { flex: 1; min-width: 0; display: flex; align-items: center; gap: 12px; height: 58px; padding: 0 16px; border: 1.5px solid var(--m-line); border-radius: 16px; background: var(--m-card); color: var(--m-act); }
.mks-scan:focus-within { border-color: var(--m-act); }
.mks-scan input { flex: 1; min-width: 0; height: 100%; padding: 0; border: 0; outline: 0; background: none !important; box-shadow: none !important; color: var(--m-ink) !important; font: 500 17px var(--sans, inherit); }
.mks-cam { display: grid; place-items: center; width: 58px; padding: 0; border: 0; border-radius: 16px; background: var(--m-act); }
.mks .mks-cam { color: #F7F5F0; }
.mks-find[hidden] { display: none; }
body > .bq-cam, .mksc-cam { z-index: 8600 !important; }
.mks-hits { position: absolute; inset-inline: 22px; top: 62px; z-index: 5; max-height: 380px; overflow: auto; padding: 6px; border: 1px solid var(--m-line); border-radius: 16px; background: var(--m-card); box-shadow: 0 16px 40px rgba(10,15,13,.18); }
.mks-hits[hidden] { display: none; }
.mks-hits > button { display: grid; grid-template-columns: 44px minmax(0,1fr) auto; align-items: center; gap: 12px; width: 100%; min-height: 56px; padding: 6px 12px 6px 6px; border: 0; border-radius: 11px; background: none; text-align: start; font-variant-numeric: tabular-nums; }
.mks-hits > button:hover, .mks-hits > button:focus-visible { background: var(--m-soft); }
.mks-hits > .is-new { grid-template-columns: 44px minmax(0,1fr); color: var(--m-act); font-weight: 600; } .mks-hits > .is-new svg { justify-self: center; }
.mks-hits p { margin: 0; padding: 14px; color: var(--m-ink2); }
.mks-hits .mks-pic { width: 44px; height: 44px; }
.mks-body { flex: 1; min-height: 0; overflow: auto; padding: 0 22px 16px; overscroll-behavior: contain; }
.mks-empty { display: grid; justify-items: center; align-content: center; gap: 8px; min-height: 300px; padding: 24px; text-align: center; color: var(--m-ink2); }
.mks-empty > span { display: grid; place-items: center; width: 76px; height: 76px; margin-bottom: 6px; border-radius: 22px; background: var(--m-tint); color: var(--m-act); } .mks-empty > span svg { width: 38px; height: 38px; }
.mks-empty b { font-size: 19px; font-weight: 600; color: var(--m-ink); } .mks-empty p { max-width: 42ch; margin: 0; }
.mks-list { display: grid; gap: 8px; margin: 0; padding: 0; list-style: none; }
.mks-row { display: grid; grid-template-columns: 52px minmax(0,1fr) auto auto 40px; align-items: center; gap: 8px 12px; padding: 10px 6px 10px 10px; border: 1px solid var(--m-line); border-radius: 16px; background: var(--m-card); }
.mks-row.is-top { border-color: var(--m-act); background: linear-gradient(var(--m-tint), var(--m-tint)), var(--m-card); }
.mks-pic { display: grid; place-items: center; width: 52px; height: 52px; overflow: hidden; border-radius: 12px; background: var(--m-soft); color: var(--m-ink2); } .mks-pic img { width: 100%; height: 100%; object-fit: contain; }
.mks-n { display: grid; gap: 2px; min-width: 0; } .mks-n b { overflow: hidden; font-weight: 600; font-size: 16px; line-height: 1.3; color: var(--m-ink); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; } .mks-n small, .mks-to small, .mks-whole { font-size: 13px; color: var(--m-ink2); font-variant-numeric: tabular-nums; }
.mks-to { display: grid; justify-items: end; min-width: 78px; text-align: end; font-variant-numeric: tabular-nums; } .mks-to b { font-size: 15px; font-weight: 600; white-space: nowrap; } .mks-to em { font-style: normal; color: var(--m-act); } .mks-to em::before { content: '→ '; color: var(--m-ink2); } [dir="rtl"] .mks-to em::before { content: '← '; }
.mks-to i { font-style: normal; font-size: 13px; font-weight: 600; } .mks .is-up { color: var(--m-act); } .mks .is-down { color: var(--m-bad); }
.mks-step { display: inline-flex; align-items: center; padding: 3px; border-radius: 13px; background: var(--m-soft); color: var(--m-ink); }
.mks-step button { display: grid; place-items: center; width: 44px; height: 44px; padding: 0; border: 0; border-radius: 10px; background: var(--m-card); }
.mks-step button:active { background: var(--m-tint); }
.mks-step input { width: 58px; height: 44px; padding: 0; border: 0; border-radius: 8px; outline: 0; background: none !important; box-shadow: none; text-align: center; color: var(--m-ink); font: 600 19px var(--sans, inherit); font-variant-numeric: tabular-nums; }
.mks-step input:focus { box-shadow: inset 0 0 0 2px var(--m-act); }
.mks-del { display: grid; place-items: center; width: 40px; height: 44px; padding: 0; border: 0; background: none; } .mks .mks-del { color: var(--m-ink2); }
.mks-chips { grid-column: 2 / -1; display: flex; justify-content: flex-end; gap: 8px; padding-inline-end: 40px; } .mks-chips button { min-width: 68px; min-height: 44px; border: 1px solid var(--m-line); border-radius: 12px; background: var(--m-card); font-weight: 600; font-variant-numeric: tabular-nums; } .mks-chips button:active { background: var(--m-tint); }
.mks-whole { grid-column: 2 / -1; }
.mks-link { min-height: 44px; padding: 0 6px; border: 0; background: none; font-weight: 600; text-align: start; } .mks .mks-link { color: var(--m-act); } .mks-link.is-in { min-height: 0; padding: 6px 2px; margin: -6px 0; font-size: inherit; } .mks .mks-link.is-bad { color: var(--m-bad); }
.mks-form { display: grid; gap: 12px; margin-bottom: 12px; padding: 16px; border: 1.5px solid var(--m-act); border-radius: 18px; background: var(--m-card); }
.mks-form-h { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 12px; } .mks-form-h b { font-size: 17px; font-weight: 600; } .mks-form-h code { font: 500 14px var(--mono, 'JetBrains Mono', ui-monospace, monospace); } .mks-form-h span { flex: 1 1 100%; font-size: 13.5px; color: var(--m-ink2); }
.mks-f { display: grid; gap: 5px; min-width: 0; } .mks-f[hidden] { display: none; } .mks-f > span { font-size: 13px; font-weight: 600; color: var(--m-ink2); } .mks-f small { font-weight: 500; font-size: 12.5px; }
.mks-f input, .mks-f select { width: 100%; height: 50px; padding: 0 14px; border: 1px solid var(--m-line); border-radius: 12px; outline: 0; background-color: var(--m-bg) !important; color: var(--m-ink); font: 500 16px var(--sans, inherit); box-shadow: none; } .mks-f input:focus, .mks-f select:focus { border-color: var(--m-act); box-shadow: 0 0 0 3px var(--m-tint); } .mks-f input[aria-invalid="true"] { border-color: var(--m-bad); }
.mks-3 { display: grid; grid-template-columns: repeat(3, minmax(0,1fr)); gap: 10px; align-items: end; } .mks-ed { grid-column: 2 / -1; grid-template-columns: repeat(2, minmax(0,1fr)); padding-inline-end: 40px; }
.mks-warn { margin: 0; font-size: 14px; color: var(--m-ink2); } .mks-warn.is-bad { color: var(--m-bad); font-weight: 600; }
.mks-form-a { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; } .mks-form-a .is-main { margin-inline-start: auto; }
.mks-att { display: grid; gap: 6px; } .mks-att button { display: flex; justify-content: space-between; align-items: center; gap: 12px; min-height: 50px; padding: 0 14px; border: 0; border-radius: 12px; background: var(--m-soft); text-align: start; } .mks-att b { font-weight: 600; } .mks-att small { color: var(--m-ink2); white-space: nowrap; }
.mks-say { margin: 0 22px 10px; padding: 11px 14px; border-radius: 12px; background: var(--m-tint); color: var(--m-act); font-weight: 600; font-size: 14.5px; } .mks-say.is-bad { background: color-mix(in srgb, var(--m-bad) 11%, transparent); color: var(--m-bad); } .mks-say[hidden] { display: none; }
.mks-foot { display: flex; align-items: center; justify-content: flex-end; gap: 12px; padding: 14px 22px calc(16px + env(safe-area-inset-bottom)); border-top: 1px solid var(--m-line); background: var(--m-card); }
.mks-sum { flex: 1; color: var(--m-ink2); font-variant-numeric: tabular-nums; } .mks-sum b { font-weight: 600; color: var(--m-ink); margin-inline-end: 6px; }
.mks-b { min-height: 52px; padding: 0 22px; border: 0; border-radius: 14px; background: var(--m-soft); font-weight: 600; } .mks .mks-b.is-main { background: #0B6E4F; color: #F7F5F0; } .mks-b:disabled { opacity: .42; cursor: default; }
.mks button:focus-visible, .mks-step button:focus-visible { outline: 2px solid var(--m-act); outline-offset: 2px; }
.mks-gaps b { font-size: 19px; font-weight: 600; } .mks-gaps p { margin: 4px 0 14px; color: var(--m-ink2); } .mks-gaps table { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; } .mks-gaps th { padding: 8px 6px; border: 0; background: none; text-align: end; font-size: 13px; font-weight: 600; color: var(--m-ink2); } .mks-gaps td { padding: 13px 6px; border: 0; border-top: 1px solid var(--m-line); text-align: end; font-weight: 600; } .mks-gaps th:first-child, .mks-gaps td:first-child { text-align: start; }
@media (max-width: 640px) { .mks-veil { padding: 0; } .mks { width: 100%; height: 100%; border-radius: 0; padding-top: env(safe-area-inset-top); } .mks-head { gap: 8px; padding: 12px 14px 10px; } .mks-head h2 { display: none; } .mks-seg { margin: 0; flex: 1; } .mks-seg button { flex: 1; padding: 0 8px; } .mks-find { padding-inline: 14px; } .mks-hits { inset-inline: 14px; } .mks-body { padding-inline: 14px; }
  .mks-row { grid-template-columns: 48px minmax(0,1fr) auto; } .mks-row .mks-to { grid-column: 3; grid-row: 1; } .mks-row > .mks-step { grid-column: 2; justify-self: start; } .mks-row > .mks-del { grid-column: 3; justify-self: end; } .mks-chips, .mks-ed, .mks-whole { grid-column: 1 / -1; padding-inline-end: 0; } .mks-chips { justify-content: flex-start; } .mks-chips button { flex: 1; }
  .mks-3:not(.mks-ed) { grid-template-columns: 1fr 1fr; } .mks-say { margin-inline: 14px; } .mks-foot { padding-inline: 14px; } .mks-b { padding-inline: 16px; } .mks-form-a .mks-link { order: 3; flex: 1 1 100%; } }
@media (prefers-reduced-motion: no-preference) { .mks { animation: mks-in .22s cubic-bezier(.2,.8,.3,1); } @keyframes mks-in { from { transform: translateY(14px); opacity: 0; } } }`;
  document.head.appendChild(s);
}
