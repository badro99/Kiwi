/* ═══════════════════════════════════════════════════════════════════════════
 * Kiwi · LES TAILLES D'UN PRODUIT BOUTIQUE · un seul écran, deux surfaces
 * ---------------------------------------------------------------------------
 * Un carton de hoodies arrive. L'équipe crée le produit avec la quantité du
 * carton, puis, sur la même fenêtre au centre, écrit le nombre de pièces à côté
 * de chaque taille (XXS à XXL, ou les pointures). Kiwi crée un code-barres par
 * taille et imprime autant d'étiquettes que de pièces.
 *
 * Remplace le geste « Ajouter une variante » couleur × taille, que la plupart
 * des boutiques ne prenaient pas le temps de faire. Un produit = une couleur :
 * la couleur est dans le nom (« Hoodie noir »). Les déclinaisons créées ici
 * portent la couleur neutre ONE_COLOR, que les tickets et les étiquettes
 * taisent ; les anciens produits gardent leurs couleurs telles quelles.
 *
 * Règles du propriétaire (2026-10-29) :
 *  · à la création, la somme des tailles doit égaler la quantité totale, sinon
 *    rien n'est enregistré et un message le dit ;
 *  · une taille laissée à 0 n'est pas créée, elle n'apparaît donc pas à la
 *    caisse ; une taille vendue jusqu'à 0 reste une taille, et reste affichée ;
 *  · sur un produit existant, le nombre tapé s'AJOUTE au stock (réception).
 *
 * Module ES, importé par la caisse (pos-boutique/inventory.js) et par le
 * tableau de bord (pages-pro-boutique.js) : même balisage, même CSS.
 * ═══════════════════════════════════════════════════════════════════════════ */

import * as SPLIT from './boutique-size-split.js?v=5';
import * as CODES from './boutique-size-codes.js?v=4';
const plainWord = (x) => String(x == null ? '' : x).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
import * as COLORS from './boutique-size-colors.js?v=8';
import * as DRAFT from './boutique-drafts.js?v=4';
import { sheetWords, marketShop, shelfWord } from './market-form.js?v=123';
/* Le formulaire « Nouveau produit » garde sa saisie (caisse et tableau de bord). */
export const rememberForm = DRAFT.rememberForm;

export const ONE_COLOR = 'unique';
const GRID = {
  taille: ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL'],
  pointure: ['36', '37', '38', '39', '40', '41', '42', '43', '44', '45'],
};
/* Taille unique (et tout type qui n'a pas de grille) : une seule ligne. */
export const hasGrid = (kind) => !!GRID[kind];
export const gridOf = (kind) => (GRID[kind] || ['TU']).slice();

const T = {
  fr: {
    total: 'Quantité totale', totalHint: 'Le nombre de pièces reçues, à répartir par taille juste après. Vous ne savez pas ? Laissez vide, le stock se complète plus tard.',
    totalHintTu: 'Le nombre de pièces en stock. Vous ne savez pas ? Laissez vide, le stock se complète plus tard.',
    totalErr: 'Indiquez un nombre entier de pièces, ou laissez vide.',
    size: 'Taille', tu: 'Taille unique', have: (n) => `${n} en stock`, add: 'Pièces', addMore: 'À ajouter', stepUp: 'Ajouter une pièce', stepDown: 'Retirer une pièce',
    split: (a, b) => `${a} sur ${b} répartie${b > 1 ? 's' : ''}`,
    received: (n, one) => (n ? `${n} pièce${n > 1 ? 's' : ''} à ajouter` : one ? 'Écrivez le nombre de pièces reçues.' : 'Écrivez le nombre de pièces reçues à côté de chaque taille.'),
    mismatch: (a, b) => `Les tailles font ${a} pièce${a > 1 ? 's' : ''}, alors que la quantité totale est de ${b}. Corrigez les tailles pour enregistrer.`,
    force: (n) => `Enregistrer ${n} pièce${n > 1 ? 's' : ''} quand même`,
    none: 'Écrivez au moins une quantité.',
    removed: (n) => `${n} pièce${n > 1 ? 's' : ''} à retirer`, removedDesc: (n) => `${n} retirée${n > 1 ? 's' : ''}`,
    tooMany: 'On ne peut pas retirer plus que le stock de la taille.',
    bad: 'Un nombre entier de pièces, 0 ou plus.',
    hintCreate: 'Une taille laissée vide n’apparaît pas à la caisse.',
    save: 'Enregistrer', saving: 'Enregistrement…',
    saved: 'Stock enregistré', savedDesc: (n, c) => `${n} pièce${n > 1 ? 's' : ''}${c ? ` · ${c} ${c > 1 ? 'nouveaux codes' : 'nouveau code'}-barres` : ''}`,
    print: (n) => (n ? `Imprimer ${n} étiquette${n > 1 ? 's' : ''}` : 'Aucune étiquette à imprimer'),
    printDirty: 'Enregistrez avant d’imprimer.',
    printN: (n) => ['Imprimer', n > 1 ? 'étiquettes' : 'étiquette'], fresh: 'nouvelles pièces',
    printAsk: 'Imprimer des étiquettes', printAll: (n) => `Tout le stock · ${n}`, lastIn: (n) => `Dernière réception : +${n} pièce${n > 1 ? 's' : ''}`,
    addSize: 'Ajouter une taille', sizeEx: '3XL, ou 38, 40, 42', newCode: 'Code créé à l’enregistrement', noCode: 'Aucun code', makeCode: 'Créer le code-barres', reg: 'Lier un code existant', del: 'Supprimer',
    out: 'Épuisée', empty: 'Aucune taille pour l’instant.',
    colors: 'Couleurs', addColor: 'Couleur', addColors: 'Plusieurs couleurs ?', noColor: 'Sans couleur', removeColor: (c) => `Retirer ${c}`,
    shopColors: 'Vos couleurs', findColor: 'Chercher : 05, fuchsia…', families: 'Familles', exact: 'Couleur exacte', exactName: 'Nom, ex. 05 Fuchsia', exactHex: 'Teinte', exactAdd: 'Ajouter', exactNone: 'Aucune couleur trouvée',
    stockCol: 'En stock', after: (a, b) => `${a} → ${b} en stock`,
    dropAsk: (c) => `Retirer ${c} et ses tailles ?`, dropOk: 'Retirer', cancel: 'Annuler', dropTip: (c) => `Retirer ${c} (épuisée)`,
    codeKey: 'Codes-barres : après le 2, deux chiffres pour la couleur ; avant le dernier, deux pour la taille. Le milieu est celui de l’article.',
  },
  en: {
    total: 'Total quantity', totalHint: 'How many pieces came in, split by size right after. Not sure? Leave it empty and add the stock later.',
    totalHintTu: 'How many pieces are in stock. Not sure? Leave it empty and add the stock later.',
    totalErr: 'Enter a whole number of pieces, or leave it empty.',
    size: 'Size', tu: 'One size', have: (n) => `${n} in stock`, add: 'Pieces', addMore: 'To add', stepUp: 'Add one piece', stepDown: 'Remove one piece',
    split: (a, b) => `${a} of ${b} assigned`,
    received: (n, one) => (n ? `${n} piece${n > 1 ? 's' : ''} to add` : one ? 'Write how many pieces came in.' : 'Write how many pieces came in next to each size.'),
    mismatch: (a, b) => `The sizes add up to ${a} piece${a > 1 ? 's' : ''}, but the total quantity is ${b}. Fix the sizes to save.`,
    force: (n) => `Save ${n} piece${n > 1 ? 's' : ''} anyway`,
    none: 'Enter at least one quantity.',
    removed: (n) => `${n} piece${n > 1 ? 's' : ''} to remove`, removedDesc: (n) => `${n} removed`,
    tooMany: 'You cannot remove more than the size has in stock.',
    bad: 'A whole number of pieces, 0 or more.',
    hintCreate: 'A size left empty does not show on the till.',
    save: 'Save', saving: 'Saving…',
    saved: 'Stock saved', savedDesc: (n, c) => `${n} piece${n > 1 ? 's' : ''}${c ? ` · ${c} new barcode${c > 1 ? 's' : ''}` : ''}`,
    print: (n) => (n ? `Print ${n} label${n > 1 ? 's' : ''}` : 'No labels to print'),
    printDirty: 'Save before printing.',
    printN: (n) => ['Print', n > 1 ? 'labels' : 'label'], fresh: 'new pieces',
    printAsk: 'Print labels', printAll: (n) => `Whole stock · ${n}`, lastIn: (n) => `Last delivery: +${n} piece${n > 1 ? 's' : ''}`,
    addSize: 'Add a size', sizeEx: '3XL, or 38, 40, 42', newCode: 'Code created on save', noCode: 'No code', makeCode: 'Create the barcode', reg: 'Link an existing code', del: 'Delete',
    out: 'Sold out', empty: 'No sizes yet.',
    colors: 'Colours', addColor: 'Colour', addColors: 'Several colours?', noColor: 'No colour', removeColor: (c) => `Remove ${c}`,
    shopColors: 'Your colours', findColor: 'Search: 05, fuchsia…', families: 'Families', exact: 'Exact colour', exactName: 'Name, e.g. 05 Fuchsia', exactHex: 'Shade', exactAdd: 'Add', exactNone: 'No colour found',
    stockCol: 'In stock', after: (a, b) => `${a} → ${b} in stock`,
    dropAsk: (c) => `Remove ${c} and its sizes?`, dropOk: 'Remove', cancel: 'Cancel', dropTip: (c) => `Remove ${c} (sold out)`,
    codeKey: 'Barcodes: after the 2, two digits for the colour; before the last, two for the size. The middle is the item’s.',
  },
  ar: {
    total: 'الكمية الإجمالية', totalHint: 'عدد القطع المستلمة، وتوزّعها حسب المقاس مباشرة بعد ذلك. لا تعرف العدد؟ اتركه فارغاً وأكمل المخزون لاحقاً.',
    totalHintTu: 'عدد القطع في المخزون. لا تعرف العدد؟ اتركه فارغاً وأكمل المخزون لاحقاً.',
    totalErr: 'أدخل عدداً صحيحاً من القطع، أو اتركه فارغاً.',
    size: 'المقاس', tu: 'مقاس واحد', have: (n) => `${n} في المخزون`, add: 'القطع', addMore: 'للإضافة', stepUp: 'إضافة قطعة', stepDown: 'إزالة قطعة',
    split: (a, b) => `${a} من ${b} موزّعة`,
    received: (n, one) => (n ? `${n} قطعة للإضافة` : one ? 'اكتب عدد القطع المستلمة.' : 'اكتب عدد القطع المستلمة بجانب كل مقاس.'),
    mismatch: (a, b) => `مجموع المقاسات ${a} قطعة، والكمية الإجمالية ${b}. صحّح المقاسات للحفظ.`,
    force: (n) => `احفظ ${n} قطعة كما عددتها`,
    none: 'أدخل كمية واحدة على الأقل.',
    removed: (n) => `${n} قطعة للسحب`, removedDesc: (n) => `سُحبت ${n}`,
    tooMany: 'لا يمكن سحب أكثر من مخزون المقاس.',
    bad: 'عدد صحيح من القطع، 0 أو أكثر.',
    hintCreate: 'المقاس الفارغ لا يظهر في الصندوق.',
    save: 'حفظ', saving: 'جارٍ الحفظ…',
    saved: 'تم حفظ المخزون', savedDesc: (n, c) => `${n} قطعة${c ? ` · ${c} رمز شريطي جديد` : ''}`,
    print: (n) => (n ? `طباعة ${n} ملصق` : 'لا ملصقات للطباعة'),
    printDirty: 'احفظ قبل الطباعة.',
    printN: () => ['طباعة', 'ملصق'], fresh: 'القطع الجديدة',
    printAsk: 'طباعة الملصقات', printAll: (n) => `كل المخزون · ${n}`, lastIn: (n) => `آخر استلام: +${n} قطعة`,
    addSize: 'إضافة مقاس', sizeEx: '3XL أو 38، 40، 42', newCode: 'يُنشأ الرمز عند الحفظ', noCode: 'بلا رمز', makeCode: 'إنشاء الرمز الشريطي', reg: 'ربط رمز موجود', del: 'حذف',
    out: 'نفد', empty: 'لا مقاسات بعد.',
    colors: 'الألوان', addColor: 'لون', addColors: 'عدة ألوان؟', noColor: 'بلا لون', removeColor: (c) => `إزالة ${c}`,
    shopColors: 'ألوانك', findColor: 'ابحث: 05، فوشيا…', families: 'العائلات', exact: 'لون بالضبط', exactName: 'الاسم، مثلا 05 فوشيا', exactHex: 'الدرجة', exactAdd: 'أضف', exactNone: 'لا يوجد لون بهذا الاسم',
    stockCol: 'في المخزون', after: (a, b) => `${a} ← ${b} في المخزون`,
    dropAsk: (c) => `إزالة ${c} ومقاساته؟`, dropOk: 'إزالة', cancel: 'إلغاء', dropTip: (c) => `إزالة ${c} (نفد)`,
    codeKey: 'الرموز الشريطية: بعد الرقم 2، رقمان للون؛ وقبل الأخير، رقمان للمقاس. الوسط خاص بالمنتج.',
  },
};
export const words = (lang) => T[lang] || T.fr;

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* « 12 », «  », « 3,5 » → { n } entier ≥ 0, { empty }, ou { bad }. */
export function pieces(raw) {
  const s = String(raw == null ? '' : raw).trim();
  if (!s) return { n: 0, empty: true };
  if (!/^\d{1,5}$/.test(s)) return { bad: true };
  return { n: parseInt(s, 10) };
}

/* Ce qu'une étiquette ou un ticket dit d'une déclinaison : la taille seule
   quand elle porte la couleur neutre, « Couleur · Taille » sinon. Au
   supermarché, un article n'a pas de taille : rien, ou « Prix du kilo »
   (propriétaire, 1er janv. 2027 : « pourquoi tout est en taille unique ? »). */
export { marketShop };
export function variantWords(v, lang, p) {
  if (!v) return '';
  if (/^(TU)?$/.test(String(v.size || '')) && marketShop()) return shelfWord(lang, p);
  if (String(v.colorId || '') !== ONE_COLOR) return `${v.colorLabel} · ${v.size}`;   // un ancien produit : comme avant
  return String(v.size || '') === 'TU' ? words(lang).tu : String(v.size || '');
}

/* L'option du commerçant ; hors compte réel (démo, essai local), la clé
   kiwiSizeColors = '1' de ce navigateur l'allume aussi. */
export function sizeColorsOn() {
  try {
    const c = typeof window !== 'undefined' ? window.KiwiConfig : null;
    if (c && c.features && c.features.boutiqueSizeColors === true) return true;
    const env = typeof window !== 'undefined' ? window.KiwiEnv : null;
    if (env && typeof env.isReal === 'function' && env.isReal()) return false;
    return localStorage.getItem('kiwiSizeColors') === '1';
  } catch (_) { return false; }
}

/* Les tailles à montrer, dans l'ordre où on les lit : celles de l'article, celles qu'on vient d'ajouter
   (`more`), et la grille (XXS à XXL, ou les pointures) tant que l'article s'en sert ou n'a encore rien. Une
   robe en 36 à 42 montrait sept lignes vides avant les siennes (103 articles réels, 25 déc. 2026). */
export function sizesFor(cat, d, more) {
  const grid = gridOf(d.product.kind), rank = (s) => (grid.indexOf(s) + 1 || 999);
  const own = d.variants.map((v) => String(v.size)).concat(more || []).filter((s, i, l) => l.indexOf(s) === i);
  const named = own.filter((s) => s !== 'TU');
  const all = own.concat(!named.length || named.some((s) => grid.includes(s)) ? grid.filter((s) => !own.includes(s)) : []);
  return cat.sortSizes ? cat.sortSizes(all) : all.sort((a, b) => rank(a) - rank(b));
}
/* « 3xl » devient 3XL, « 38, 40, 42 » ou « 38 40 42 » font trois tailles, « 6 ans » en reste une. */
export function sizesTyped(raw) {
  const s = String(raw || '').replace(/\s+/g, ' ').trim(), short = /^(?:\d?x*[sml]|tu)$/i;
  const words = s.split(' ');
  const list = words.length > 1 && words.every((w) => /^\d{1,3}$/.test(w) || short.test(w)) ? words : s.split(/[,;،؛]/);
  return list.map((x) => x.trim().slice(0, 12)).filter(Boolean).map((x) => (short.test(x) ? x.toUpperCase() : x));   // 12 signes : ce que le serveur garde
}

/* Les lignes de l'écran. Un ancien produit à plusieurs couleurs ne reçoit pas les lignes vides de la grille
   (on ne saurait pas de quelle couleur) ; une taille ajoutée, elle, arrive dans chacune. */
export function rows(cat, pid, more) {
  const d = cat.getProduct(pid);
  if (!d) return [];
  const sizes = sizesFor(cat, d, more), at = (r) => sizes.indexOf(String(r.size));
  const colorIds = [];
  d.variants.forEach((v) => { if (!colorIds.includes(String(v.colorId))) colorIds.push(String(v.colorId)); });
  const multi = colorIds.length > 1;
  const out = d.variants.map((v) => ({ key: v.id, size: String(v.size), colorId: String(v.colorId), variant: v, multi }));
  if (!multi) sizes.forEach((s) => { if (!out.some((r) => r.size === s)) out.push({ key: 'new:' + s, size: s, colorId: colorIds[0] || ONE_COLOR, variant: null, multi }); });
  else (more || []).forEach((s) => colorIds.forEach((id) => {
    if (out.some((r) => r.size === s && r.colorId === id)) return;
    const like = d.variants.find((v) => String(v.colorId) === id);
    out.push({ key: `new:${id}:${s}`, size: s, colorId: id, colorLabel: like.colorLabel, colorHex: like.colorHex, variant: null, multi });
  }));
  return out.sort((a, b) => at(a) - at(b));
}

let cssDone = false;
export function css() {
  if (cssDone || typeof document === 'undefined') return;
  cssDone = true;
  const style = document.createElement('style');
  style.id = 'kiwi-boutique-sizes-css';
  style.textContent = `
.kbs { --kbs-card: color-mix(in srgb, var(--paper, #F7F5F0) 55%, #fff); --kbs-field: var(--paper, #F7F5F0); --kbs-line: var(--n-200, #E2DED5);
  display: grid; gap: 12px; color: var(--ink, #0A0F0D); font-family: var(--sans, 'Inter Tight', system-ui, sans-serif); }
html[data-theme="dark"] .kbs, body[data-vexel-mode="dark"] .kbs { --kbs-card: #151C18; --kbs-field: #0B100E; --kbs-line: #2A332E; }
.kbs-top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 16px; padding: 12px 14px; border: 1px solid var(--kbs-line); border-radius: 14px; background: var(--kbs-card); }
.kbs-top b { font-size: 15px; font-weight: 600; font-variant-numeric: tabular-nums; }
.kbs-top span { font-size: 12.5px; color: var(--n-600, #5D6661); }
.kbs-count { font-size: 13px; font-weight: 600; font-variant-numeric: tabular-nums; color: var(--n-700, #3E4642); }
.kbs-count.is-ok { color: var(--atlas, #0B6E4F); }
.kbs-count.is-over { color: var(--danger, #cb5238); }
.kbs-list { list-style: none; margin: 0; padding: 0; border: 1px solid var(--kbs-line); border-radius: 14px; background: var(--kbs-card); overflow: hidden; }
.kbs-row { display: grid; grid-template-columns: 64px minmax(0, 1fr) 168px; align-items: center; gap: 12px; padding: 10px 14px; }
.kbs-row + .kbs-row { border-top: 1px solid var(--kbs-line); }
.kbs-size { font-size: 15px; font-weight: 600; letter-spacing: .01em; }
.kbs-size small { display: block; font-size: 11.5px; font-weight: 500; color: var(--n-500, #77807B); letter-spacing: 0; }
.kbs-mid { display: grid; gap: 3px; min-width: 0; font-size: 12px; color: var(--n-600, #5D6661); }
.kbs-have { font-variant-numeric: tabular-nums; }
.kbs-have.is-out { color: var(--danger, #cb5238); font-weight: 600; }
.kbs-code { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; min-width: 0; }
.kbs-code svg { height: 20px; width: auto; max-width: 120px; }
:is(html[data-theme="dark"], html[data-caisse-theme="dark"]) .kbs-code svg { height: 26px; padding: 3px 6px; border-radius: 5px; background: #F7F5F0; box-sizing: border-box; }
.kbs-code code { font-family: var(--mono, 'JetBrains Mono', ui-monospace, monospace); font-size: 11.5px; color: var(--n-700, #3E4642); }
.kbs-code .kbs-pending { color: var(--n-500, #77807B); }
.kbs-bc { box-sizing: border-box; width: 100%; max-width: 240px; height: 38px; padding: 0 10px; border: 1px solid var(--kbs-line); border-radius: 10px; background: var(--kbs-field);
  color: var(--ink, #0A0F0D); font: 500 13px var(--mono, 'JetBrains Mono', ui-monospace, monospace); }
.kbs-bc:focus { outline: none; border-color: var(--atlas, #0B6E4F); box-shadow: 0 0 0 3px color-mix(in srgb, var(--atlas, #0B6E4F) 18%, transparent); }
.kbs-bc[aria-invalid="true"] { border-color: var(--danger, #B42318); }
.kbm .kbs-bc { display: block; max-width: none; height: 32px; margin-top: 6px; font-size: 12px; }
.kbs-link { padding: 0; border: 0; background: none; color: var(--atlas, #0B6E4F); font: 600 11.5px var(--sans, inherit); cursor: pointer; }
.kbs-link:hover { text-decoration: underline; }
.kbs-del { justify-self: start; padding: 8px 0; margin: -8px 0; color: var(--danger, #B42318); font-weight: 500; }
.kbs-in { box-sizing: border-box; width: 100%; height: 42px; padding: 0 12px; border: 1px solid var(--kbs-line); border-radius: 10px; background: var(--kbs-field);
  color: var(--ink, #0A0F0D); font: 600 15px var(--sans, inherit); text-align: center; font-variant-numeric: tabular-nums; }
.kbs-add { position: relative; display: block; }
.kbs-step { display: flex; align-items: center; gap: 6px; }
.kbs-step > .kbs-in, .kbs-step > .kbs-add { width: 72px; flex: none; }
.kbs-step .kbs-in { text-align: center; }
.kbs-st { display: grid; place-items: center; width: 42px; height: 42px; padding: 0; border: 1px solid var(--kbs-line); border-radius: 10px; background: var(--kbs-field); color: var(--atlas, #0B6E4F); cursor: pointer; touch-action: manipulation; -webkit-tap-highlight-color: transparent; }
.kbs-st svg { width: 20px; height: 20px; fill: currentColor; }
.kbs-st:active { background: color-mix(in srgb, var(--atlas, #0B6E4F) 12%, var(--kbs-field)); }
.kbs-st:focus-visible { outline: 0; border-color: var(--atlas, #0B6E4F); box-shadow: 0 0 0 3px color-mix(in srgb, var(--atlas, #0B6E4F) 16%, transparent); }
.kbs-add::before { content: '+'; position: absolute; inset-inline-start: 12px; top: 50%; transform: translateY(-50%); font: 700 16px var(--sans, inherit); color: var(--atlas, #0B6E4F); pointer-events: none; }
.kbs-add .kbs-in { padding-inline-start: 26px; border-style: dashed; background: color-mix(in srgb, var(--atlas, #0B6E4F) 5%, var(--kbs-field)); }
.kbs-add .kbs-in:focus, .kbs-add .kbs-in:not(:placeholder-shown) { border-style: solid; }
.kbs.is-restock .kbs-have { font-size: 14px; font-weight: 600; color: var(--ink, #0A0F0D); }
.kbs.is-restock .kbs-have.is-out { color: var(--danger, #cb5238); }
.kbm .kbs-add { max-width: 74px; margin: 0 auto; }
.kbm .kbs-step { justify-content: center; gap: 4px; }
.kbm .kbs-step > .kbs-in, .kbm .kbs-step > .kbs-add { width: 64px; margin: 0; }
.kbm .kbs-st { width: 36px; height: 38px; border-radius: 9px; }
.kbm .kbs-st svg { width: 18px; height: 18px; }
@media (max-width: 560px) { .kbm .kbs-step { flex-wrap: wrap; } .kbm .kbs-step > .kbs-in, .kbm .kbs-step > .kbs-add { order: -1; flex: 1 0 100%; max-width: none; } .kbm .kbs-step .kbs-in { max-width: none; } }
.kbm .kbs-add::before { inset-inline-start: 9px; }
.kbm .kbs-add .kbs-in { padding-inline-start: 20px; }
.kbs-have.is-up, .kbs.is-restock .kbs-have.is-up, .kbm td small.is-up { color: var(--atlas, #0B6E4F); font-weight: 600; }
.kbs-have.is-down, .kbs.is-restock .kbs-have.is-down, .kbm td small.is-down { color: var(--danger, #cb5238); font-weight: 600; }
.kbs-add.is-minus::before { content: ''; }
.kbs-add.is-minus .kbs-in { color: var(--danger, #cb5238); }
.kbc-chip.is-ask { border-color: var(--danger, #cb5238); color: var(--danger, #cb5238); }
.kbc-chip.is-ask button.kbc-ok { width: auto; height: 22px; padding: 0 9px; border-radius: 999px; background: var(--danger, #cb5238); color: #fff; font: 600 12px var(--sans, inherit); }
.kbs-in::placeholder { color: var(--n-400, #9AA09D); font-weight: 400; }
.kbs-in:focus { outline: 0; border-color: var(--atlas, #0B6E4F); box-shadow: 0 0 0 3px color-mix(in srgb, var(--atlas, #0B6E4F) 16%, transparent); }
.kbs-in[aria-invalid="true"] { border-color: var(--danger, #cb5238); }
.kbs-colhead { display: grid; grid-template-columns: 64px minmax(0, 1fr) 168px; gap: 12px; padding: 0 14px; font-size: 11px; font-weight: 600; letter-spacing: .06em; text-transform: uppercase; color: var(--n-500, #77807B); }
.kbs-colhead span:last-child { text-align: center; }
.kbs-msg { margin: 0; font-size: 12.5px; line-height: 1.45; color: var(--n-600, #5D6661); }
.kbs-msg.is-err { padding: 10px 12px; border-radius: 10px; color: var(--danger, #cb5238); font-weight: 600; background: color-mix(in srgb, var(--danger, #cb5238) 8%, transparent); }
.kbs-msg[hidden] { display: none; }
.kbs-acts { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; }
.kbs-btn { display: inline-flex; align-items: center; justify-content: center; gap: 7px; min-height: 42px; padding: 0 16px; border: 1px solid var(--kbs-line); border-radius: 12px;
  background: var(--kbs-field); color: var(--n-700, #3E4642); font: 600 13.5px var(--sans, inherit); cursor: pointer; }
.kbs-btn:hover:not(:disabled) { border-color: var(--atlas, #0B6E4F); color: var(--atlas, #0B6E4F); }
.kbs-btn.is-main { border-color: var(--riad, #053B2C); background: var(--atlas, #0B6E4F); color: var(--on-atlas, #fff); }
.kbs-btn.is-main:hover:not(:disabled) { color: #fff; background: var(--riad, #053B2C); }
.kbs-btn:disabled { opacity: .5; cursor: not-allowed; }
.kbs-btn svg { width: 18px; height: 18px; fill: currentColor; }
.kbs-btn .kbs-n { font-size: 16px; font-weight: 700; font-variant-numeric: tabular-nums; }
.kbs-row.is-at, .kbm td.is-at { background: color-mix(in srgb, var(--atlas, #0B6E4F) 9%, transparent); }
.kbs-more { display: flex; gap: 8px; }
.kbs-more .kbs-in { flex: 0 1 240px; text-align: start; font-weight: 500; }
.kbs-top .kbs-last { font-weight: 700; color: var(--atlas, #0B6E4F); }
.kbs-btn:focus-visible, .kbs-link:focus-visible { outline: 2px solid var(--atlas, #0B6E4F); outline-offset: 2px; }
@media (max-width: 560px) {
  .kbs-row, .kbs-colhead { grid-template-columns: 52px minmax(0, 1fr) 148px; gap: 10px; padding-inline: 12px; }
  .kbs-step { gap: 4px; } .kbs-step > .kbs-in, .kbs-step > .kbs-add { width: 60px; } .kbs-st { width: 40px; height: 40px; }
  .kbs-in { font-size: 16px; }
  .kbs-acts .kbs-btn { flex: 1 1 100%; }
}`;
  document.head.appendChild(style);
}

const CLOSE_SVG = '<svg viewBox="0 -960 960 960" aria-hidden="true"><path d="m256-200-56-56 224-224-224-224 56-56 224 224 224-224 56 56-224 224 224 224-56 56-224-224-224 224Z"/></svg>';
const PLUS_SVG = '<svg viewBox="0 -960 960 960" aria-hidden="true"><path d="M440-440H200v-80h240v-240h80v240h240v80H520v240h-80v-240Z"/></svg>';
const MINUS_SVG = '<svg viewBox="0 -960 960 960" aria-hidden="true"><path d="M200-440v-80h560v80H200Z"/></svg>';
const PRINT_SVG = '<svg viewBox="0 -960 960 960" aria-hidden="true"><path d="M640-640v-120H320v120h-80v-200h480v200h-80Zm-480 80h640-640Zm560 100q17 0 28.5-11.5T760-500q0-17-11.5-28.5T720-540q-17 0-28.5 11.5T680-500q0 17 11.5 28.5T720-460Zm-80 260v-160H320v160h320Zm80 80H240v-160H80v-240q0-51 35-85.5t85-34.5h560q51 0 85.5 34.5T880-520v240H720v160Zm80-240v-160q0-17-11.5-28.5T760-560H200q-17 0-28.5 11.5T160-520v160h80v-80h480v80h80Z"/></svg>';

/* Monte l'écran des tailles dans `host`.
   o: { cat, pid, lang, target (création : quantité totale annoncée),
        barcodeSvg(code) → svg, primary(v) → code, label(pid, v) → étiquette,
        print(labels), register(vid), toast(title, desc), onSaved(),
        readOnly (la caisse sans le droit d'inventaire : on lit, on imprime),
        at (la variante scannée : sa ligne est marquée) }
   Rend { refresh(), dirty() }. */
/* La dernière réception de chaque article, gardée après la fermeture de la
   fiche : la rouvrir pour imprimer ne sort que les nouvelles pièces, pas tout
   le stock (Santos, 31/10 : épuisé, +50, et 100 étiquettes sorties). Deux
   réceptions avant d'imprimer s'additionnent ; après l'impression, la
   suivante repart de zéro. */
const RKEY = 'kiwiLabelReceipt:';
const RECEIPTS = {};

/* Les codes du fournisseur, taille par taille. « Il a déjà un code » sur un
   article en tailles : la répartition qui suit donne à chaque taille un champ
   où la douchette écrit (ou où l'on tape), au lieu de « Code créé à
   l'enregistrement ». Une taille laissée vide reçoit un code Kiwi. Le choix
   passe du formulaire à la grille par readCode() → createProduct() → OWN. */
const OWN = new Set();
let pendingOwn = false;
const OW = {
  fr: { ph: 'Scannez ou tapez le code', hint: 'Scannez l’étiquette de chaque taille. Une taille laissée vide reçoit un code Kiwi.',
    bad: (z) => `${z} : code illisible. Rescannez, ou tapez-le à la main.`, taken: (z, n) => `${z} : ce code est déjà porté par ${n}.`,
    twice: (z) => `${z} : ce code est déjà donné à une autre taille.`, empty: (z) => `${z} : écrivez ses pièces, ou effacez son code.` },
  en: { ph: 'Scan or type the code', hint: 'Scan each size’s label. A size left empty gets a Kiwi code.',
    bad: (z) => `${z}: unreadable code. Scan again, or type it.`, taken: (z, n) => `${z}: this code already belongs to ${n}.`,
    twice: (z) => `${z}: this code is already given to another size.`, empty: (z) => `${z}: enter its pieces, or clear its code.` },
  ar: { ph: 'امسح الرمز أو اكتبه', hint: 'امسح ملصق كل مقاس. المقاس المتروك فارغاً يأخذ رمز Kiwi.',
    bad: (z) => `${z}: رمز غير مقروء. أعد المسح أو اكتبه.`, taken: (z, n) => `${z}: هذا الرمز مستعمل لـ ${n}.`,
    twice: (z) => `${z}: هذا الرمز معطى لمقاس آخر.`, empty: (z) => `${z}: اكتب عدد قطعه، أو امسح رمزه.` },
};
/* Le code tapé pour une taille : lisible, libre dans le magasin. */
function judgeTyped(cat, raw) {
  const KB = typeof window !== 'undefined' ? window.KiwiBarcode : null;
  const code = String(raw || '').trim();
  const val = KB && KB.validate ? KB.validate(code) : { ok: true, code };
  if (!val.ok) return { bad: 'bad' };
  const hit = cat && cat.findByBarcode ? cat.findByBarcode(val.code || code) : null;
  if (hit) return { bad: 'taken', who: [hit.product && hit.product.name, hit.variant && hit.variant.size].filter(Boolean).join(' · ') };
  return { code: val.code || code };
}
const storeReceipt = (pid, r) => { RECEIPTS[pid] = r; try { localStorage.setItem(RKEY + pid, JSON.stringify(r)); } catch (_) { /* mémoire seule */ } return r; };
export function lastReceipt(pid) {
  if (!pid) return null;
  if (RECEIPTS[pid]) return RECEIPTS[pid];
  try { const r = JSON.parse(localStorage.getItem(RKEY + pid) || 'null'); if (r && r.got && typeof r.got === 'object') return (RECEIPTS[pid] = r); } catch (_) { /* rien de gardé */ }
  return null;
}
export function noteReceipt(pid, got) {
  const prev = lastReceipt(pid);
  const sum = Object.assign({}, prev && !prev.printed ? prev.got : {});
  Object.keys(got || {}).forEach((k) => { if (got[k] > 0) sum[k] = (sum[k] || 0) + got[k]; });
  return storeReceipt(pid, { at: Date.now(), printed: false, got: sum });
}
export function markReceiptPrinted(pid) { const r = lastReceipt(pid); if (r && !r.printed) storeReceipt(pid, Object.assign({}, r, { printed: true })); }
/* Étiquettes par taille : les pièces reçues (got) quand une réception est
   donnée, sinon le stock de chaque taille. La fiche et la ligne d'inventaire
   (pos-boutique/inventory.js) comptent avec cette même règle. */
/* Le compte affiché est le compte signé : une taille vendue une fois de plus
   que reçue lit -1, comme l'ancienne caisse (owner, 23/11/2026). La vente, elle,
   la traite comme vide (v.stock reste à 0). */
export const haveCount = (v) => (v ? Math.round(Number(v.ledgerStock ?? v.stock) || 0) : 0);
const sgn = (k) => (k < 0 ? '−' + Math.abs(k) : k);
/* Les étiquettes sortent couleur par couleur (propriétaire, 25 nov. 2026) :
   on imprime une couleur, on colle ses tailles, puis la suivante. Les couleurs
   dans l'ordre du catalogue, les tailles dans l'ordre de la grille. */
export function colourOrder(variants, kind) {
  const sizes = sizesFor((typeof window !== 'undefined' && window.KiwiBoutiqueCatalog) || {}, { product: { kind }, variants: variants || [] });
  const rank = (s) => sizes.indexOf(String(s));
  const cols = [];
  (variants || []).forEach((v) => { const k = String(v.colorId || ''); if (!cols.includes(k)) cols.push(k); });
  return (variants || []).slice().sort((a, b) => cols.indexOf(String(a.colorId || '')) - cols.indexOf(String(b.colorId || '')) || rank(a.size) - rank(b.size));
}
export const labelCounts = (variants, got) => (variants || []).map((v) => [v, got ? (got[v.id] || 0) : Math.max(0, Math.floor(+v.stock || 0))]);
/* « Imprimer N étiquettes », le nombre mis à part ; « · nouvelles pièces » pour une réception. */
export function printLabelHtml(t, n, fresh) {
  if (!n) return esc(t.print(0));
  const [verb, noun] = t.printN(n);
  return `${esc(verb)} <b class="kbs-n">${n}</b> ${esc(noun)}${fresh ? ` · ${esc(t.fresh)}` : ''}`;
}

export function mount(host, o) {
  if (!host || !o || !o.cat) return null;
  css();
  const cat = o.cat;
  const t = sheetWords(words(o.lang), o.lang, ((o.pid && cat.getProduct && cat.getProduct(o.pid)) || {}).product);   // supermarché : ni taille, ni « Ajouter une taille »
  /* Par défaut : le moteur de codes-barres partagé (assets/barcode.js). */
  const KB = () => (typeof window !== 'undefined' && window.KiwiBarcode) || null;
  o = Object.assign({
    barcodeSvg: (code) => (KB() ? KB().svg(code, { height: 20, module: 1, showText: false }) : ''),
    primary: (v) => cat.primaryBarcode(v),
    print: (labels) => KB() && KB().printLabels(labels, { copies: 1 }),
  }, o);
  const pid = o.pid;
  let target = o.target > 0 ? Math.floor(o.target) : 0;
  let busy = false;
  const ro = !!o.readOnly;
  if (ro) target = 0;
  /* Les couleurs (boutique-size-colors.js) : une colonne par couleur. */
  const pal = COLORS.palette(cat);
  let cols = null;
  let cellList = [];
  let carry = null;   // { values, quick } : ce qui était tapé, repris après un ajout de couleur
  let more = [];      // les tailles ajoutées à la main (« 3XL », « 44 »), pas encore enregistrées
  let palOpen = false; // la palette reste ouverte d'un choix à l'autre
  /* La répartition rapide et les couleurs s'allument par commerçant (option
     « boutiqueSizeColors » de la console). Éteinte : l'écran d'avant, à l'identique. */
  const rich = !ro && sizeColorsOn();
  /* Le brouillon de CE produit (boutique-drafts.js) : la quantité totale d'une
     création pas encore répartie, les couleurs ajoutées, chaque nombre tapé.
     Fermer la fenêtre par erreur ne perd plus le comptage (propriétaire, 25 nov.). */
  const DKEY = 'sizes:' + pid;
  const firstTarget = target;
  let draftBack = false;
  const saved = ro ? null : DRAFT.readDraft(DKEY);
  if (saved && cat.getProduct(pid)) {
    if (!target && saved.target > 0) target = Math.floor(saved.target);
    if (rich && Array.isArray(saved.cols) && saved.cols.length && saved.cols.every((c) => c && typeof c.key === 'string')) cols = saved.cols;
    if (Array.isArray(saved.more)) more = saved.more.filter((s) => typeof s === 'string' && s).slice(0, 40);
    const any = (m) => m && typeof m === 'object' && Object.keys(m).length > 0;
    if (any(saved.values) || any(saved.codes) || saved.quick) carry = { values: saved.values || {}, codes: saved.codes || {}, quick: String(saved.quick || '') };
    draftBack = !!carry || target !== firstTarget;
  }
  const persist = () => {
    if (ro || busy) return;
    const values = {}, codes = {};
    host.querySelectorAll('[data-kbs-in]').forEach((i) => { if (String(i.value).trim()) values[i.getAttribute('data-kbs-in')] = i.value; });
    host.querySelectorAll('[data-kbs-bc]').forEach((i) => { if (String(i.value).trim()) codes[i.getAttribute('data-kbs-bc')] = i.value; });
    const qi = host.querySelector('[data-kbsp-quick]');
    const quick = qi ? String(qi.value || '').trim() : '';
    if (!target && !Object.keys(values).length && !Object.keys(codes).length && !quick) { DRAFT.clearDraft(DKEY); return; }
    DRAFT.writeDraft(DKEY, { target, values, codes, quick, more, cols: rich ? cols : null });
  };
  host.addEventListener('input', persist);
  const ow = OW[o.lang] || OW.fr;
  const typing = () => target > 0 && !ro && (!!o.ownCodes || OWN.has(pid));

  /* « + Couleur » : les nuances du magasin (son nuancier et celles déjà au
     catalogue), cherchables par numéro ou par nom ; les familles ; et une
     couleur exacte à créer (teinte + nom), qui rejoint le nuancier. */
  const palHtml = () => {
    const t = words(o.lang);
    const dotOf = (c) => `<span class="kbc-dot" style="--dot:${esc(c.hex)}"></span>`;
    const shop = COLORS.shopColors(cat).filter((c) => !cols.some((k) => k.id === c.id));
    const fams = pal.filter((c) => !COLORS.hasFamily(cols, c));
    return `${shop.length ? `<div class="kbc-sec"><span class="kbc-l">${esc(t.shopColors)}</span>${shop.length > 12 ? `<input type="search" class="kbc-find" data-kbc-find autocomplete="off" placeholder="${esc(t.findColor)}" aria-label="${esc(t.findColor)}" />` : ''}
      <div class="kbc-list" data-kbc-list>${shop.map((c) => `<button type="button" class="kbc-sw" data-kbc-exact="${esc(c.id)}" data-label="${esc(c.label)}">${dotOf(c)}${esc(c.label)}</button>`).join('')}<span class="kbc-none" data-kbc-none hidden>${esc(t.exactNone)}</span></div></div>` : ''}
      ${fams.length ? `<div class="kbc-sec"><span class="kbc-l">${esc(t.families)}</span><div class="kbc-list">${fams.map((c) => `<button type="button" class="kbc-sw" data-kbc-pick="${esc(c.id)}">${dotOf(c)}${esc(COLORS.labelOf(c, o.lang))}</button>`).join('')}</div></div>` : ''}
      <div class="kbc-sec"><span class="kbc-l">${esc(t.exact)}</span><div class="kbc-new">
        <input type="color" value="#C93A6E" data-kbc-hex aria-label="${esc(t.exactHex)}" />
        <input type="text" class="kbc-name" data-kbc-name maxlength="40" autocomplete="off" placeholder="${esc(t.exactName)}" aria-label="${esc(t.exactName)}" />
        <button type="button" class="kbs-btn" data-kbc-make>${esc(t.exactAdd)}</button></div></div>`;
  };

  let showNew = false;
  const draw = () => {
    const d = cat.getProduct(pid);
    if (!d) { host.innerHTML = ''; return; }
    const creating = target > 0;
    if (rich && !cols) cols = COLORS.columns(cat, pid, o.lang, pal);
    if (rich) COLORS.css();
    cellList = ro ? [] : rich ? COLORS.cells(cat, pid, cols, sizesFor(cat, d, more)) : rows(cat, pid, more);
    const list = ro ? rows(cat, pid) : rich ? cellList.map((c) => Object.assign({ multi: false }, c)) : cellList;
    const shown = ro ? list.filter((r) => r.variant) : list;
    const matrix = rich && cols.length > 1;
    const sizeList = [];
    shown.forEach((r) => { if (!sizeList.includes(r.size)) sizeList.push(r.size); });
    const colName = (c) => (c.unique ? t.noColor : c.label);
    const dot = (c) => `<span class="kbc-dot" style="--dot:${esc(c.unique || !c.hex ? '#E2DED4' : c.hex)}"></span>`;
    /* Les codes qui se lisent (boutique-size-codes.js) : le code de la couleur
       dans sa pastille, celui de la taille à côté d'elle, et dans chaque case le
       code-barres avec ces deux codes en vert. */
    const plan = rich ? CODES.planner(cat, pid, sizeList) : null;
    const famOf = (c) => (!c || c.unique ? 'unique' : (c.family || c.id));
    const digDot = (c) => `<span class="kbc-dot kbm-dig${c.unique || c.light || !c.hex ? ' is-light' : ''}" style="--dot:${esc(c.unique || !c.hex ? '#E2DED4' : c.hex)}">${plan && plan.item ? CODES.colorCode(famOf(c)) : ''}</span>`;
    const codeOf = (r) => {
      const code = r.variant ? o.primary(r.variant) : '';
      if (!code) return '';
      const bits = CODES.parts(code);
      if (!bits) return `<code class="kbm-code">${esc(code)}</code>`;
      return `<code class="kbm-code">${bits[0]}<b>${bits[1]}</b>${bits[2]}<b>${bits[3]}</b>${bits[4]}</code>`;
    };
    /* Supprimer une taille : la confirmation de la caisse (o.remove), jamais
       pendant la création ni en lecture seule. */
    const delOf = (r, label) => (!ro && !creating && o.remove && r.variant
      ? `<button type="button" class="kbs-link kbs-del" data-kbs-del="${esc(r.variant.id)}" aria-label="${esc(t.del)} · ${esc(label)}">${esc(t.del)}</button>` : '');
    /* Réassort : la case dit « + » et reste vide, pour qu'on ne la lise pas
       comme le stock. À la création, c'est la quantité : « 0 » reste. */
    const field = (key, col, aria, label) => {
      const i = `<input class="kbs-in" type="text" inputmode="numeric" autocomplete="off" maxlength="6" placeholder="${creating ? '0' : ''}" data-kbs-in="${esc(key)}" data-kbs-col="${esc(col)}" aria-label="${esc(aria)}" />`;
      const box = creating ? i : `<span class="kbs-add">${i}</span>`;
      /* Un − et un + d'une pièce, la même règle que les flèches du clavier
         (boutique-size-split.js) ; propriétaire, 18 nov. 2026. Le tableau
         taille × couleur les garde aussi, en plus serré (21 nov. 2026). */
      if (label == null) return box;
      const btn = (d, name, svg) => `<button type="button" class="kbs-st" data-kbs-step="${d}" data-kbs-for="${esc(key)}" aria-label="${esc(name)} · ${esc(label)}">${svg}</button>`;
      return `<span class="kbs-step">${btn(-1, t.stepDown, MINUS_SVG)}${box}${btn(1, t.stepUp, PLUS_SVG)}</span>`;
    };
    /* « Code existant » aussi sur une taille dont le code a été généré par Kiwi :
       le code du fournisseur scanné passe devant, le généré reste en second. */
    const regOf = (v) => (!ro && !creating && o.register && v && (v.barcodes || []).length && !(v.barcodes || []).some((b) => b.primary && b.type !== 'ean13'))
      ? `<button type="button" class="kbs-link" data-kbs-reg="${esc(v.id)}">${esc(t.reg)}</button>` : '';
    const anySmart = rich && shown.some((r) => r.variant && /<b>/.test(codeOf(r)));
    const rowsHtml = matrix ? '' : shown.map((r) => {
      const v = r.variant;
      const stock = haveCount(v);
      const code = v ? o.primary(v) : '';
      const sizeLabel = r.size === 'TU' ? t.tu : r.size;
      const colorName = r.multi ? (v || r).colorLabel || '' : '';
      const colorLine = r.multi ? `<small>${esc(colorName)}</small>` : '';
      const have = v
        ? `<span class="kbs-have${stock > 0 ? '' : ' is-out'}" data-kbs-have="${esc(r.key)}" data-st="${stock}">${esc(stock ? t.have(sgn(stock)) : t.out)}</span>`
        : '';
      const codeHtml = !v && typing()
        ? `<span class="kbs-code"><input class="kbs-bc" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="64" placeholder="${esc(ow.ph)}" data-kbs-bc="${esc(r.key)}" aria-label="${esc(ow.ph)} · ${esc(sizeLabel)}" /></span>`
        : code
        ? `<span class="kbs-code">${o.barcodeSvg ? o.barcodeSvg(code) : ''}${rich ? codeOf(r) : `<code>${esc(code)}</code>`}${regOf(v)}</span>`
        : `<span class="kbs-code"><span class="kbs-pending">${esc(v ? t.noCode : t.newCode)}</span>${v && o.register ? `<button type="button" class="kbs-link" data-kbs-reg="${esc(v.id)}">${esc(t.reg)}</button>` : ''}</span>`;
      return `<li class="kbs-row" data-kbs-row="${esc(r.key)}">
        <span class="kbs-size">${esc(sizeLabel)}${colorLine}</span>
        <span class="kbs-mid">${have}${codeHtml}${delOf(r, sizeLabel + (r.multi ? ' · ' + colorName : ''))}</span>
        ${ro ? '<span></span>' : field(r.key, r.col || '', `${t.add} · ${sizeLabel}`, sizeLabel + (r.multi ? ' · ' + colorName : ''))}
      </li>`;
    }).join('');
    const matrixHtml = !matrix ? '' : `<div class="kbm-scroll" data-kbm-scroll><table class="kbm"><thead><tr><th></th>${cols.map((c) => `<th scope="col">${digDot(c)}${esc(colName(c))}<small data-kbm-tot="${esc(c.key)}"></small></th>`).join('')}</tr></thead><tbody>${sizeList.map((size) => {
      const sl = size === 'TU' ? t.tu : size;
      return `<tr><th scope="row">${esc(sl)}<span class="kbm-sd">${esc(plan ? plan.sizeOf(size) : '')}</span></th>${cols.map((c) => {
        const r = shown.find((x) => x.size === size && x.col === c.key);
        if (!r) return '<td></td>';
        const st = haveCount(r.variant);
        return `<td>${field(r.key, c.key, `${t.add} · ${sl} · ${colName(c)}`, `${sl} · ${colName(c)}`)}${!r.variant && typing() ? `<input class="kbs-bc" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="64" placeholder="${esc(ow.ph)}" data-kbs-bc="${esc(r.key)}" aria-label="${esc(ow.ph)} · ${esc(sl)} · ${esc(colName(c))}" />` : ''}${r.variant ? `<small class="${st > 0 ? '' : 'is-out'}" data-kbs-have="${esc(r.key)}" data-st="${st}">${esc(st ? t.have(sgn(st)) : t.out)}</small>${codeOf(r)}${regOf(r.variant)}${delOf(r, sl + ' · ' + colName(c))}` : ''}</td>`;
      }).join('')}</tr>`;
    }).join('')}</tbody></table></div>${anySmart ? `<p class="kbm-key">${esc(t.codeKey)}</p>` : ''}`;
    const used = (k) => shown.some((r) => r.col === k && r.variant);
    /* Une couleur épuisée qu'on ne recommandera pas : on peut la retirer. */
    const soldOut = (k) => !creating && used(k) && shown.every((r) => r.col !== k || !r.variant || !(+r.variant.stock > 0));
    const colorsHtml = !rich ? '' : `<div class="kbc" data-kbc>
      <div class="kbc-row"><span class="kbc-l">${esc(t.colors)}</span>${cols.filter((c) => !c.unique).map((c) => `<span class="kbc-chip">${dot(c)}${esc(c.label)}${!used(c.key) ? `<button type="button" data-kbc-del="${esc(c.key)}" aria-label="${esc(t.removeColor(c.label))}">${CLOSE_SVG}</button>` : soldOut(c.key) ? `<button type="button" data-kbc-drop="${esc(c.key)}" data-label="${esc(c.label)}" aria-label="${esc(t.dropTip(c.label))}" title="${esc(t.dropTip(c.label))}">${CLOSE_SVG}</button>` : ''}</span>`).join('')}
        <button type="button" class="kbc-add" data-kbc-add aria-expanded="${palOpen ? 'true' : 'false'}">${PLUS_SVG}<span>${esc(cols.every((c) => c.unique) ? t.addColors : t.addColor)}</span></button></div>
      <div class="kbc-pal" data-kbc-pal${palOpen ? '' : ' hidden'}>${palHtml()}</div>
    </div>`;
    const printable = printCount();
    const rec = lastReceipt(pid);
    /* Aucun code : rien à imprimer, et le bouton gris ne disait pas pourquoi. On propose de créer le code. */
    const bare = !creating && !ro && !!o.makeCodes && shown.some((r) => r.variant) && shown.every((r) => !r.variant || !o.primary(r.variant));
    const fresh = rec ? Object.keys(rec.got).reduce((s, k) => s + (rec.got[k] || 0), 0) : 0;
    const allN = rec || t.noSizes ? printCount(true) : 0;
    /* Un carton à répartir : la bande de boutique-size-split.js sous les cases. */
    const splitOn = rich && shown.length > 1;
    /* Le stock total est déjà sous le nom de l'article, sur les deux écrans : il ne se redit pas ici. */
    const top = (creating ? `<span>${esc(t.total)} <b>${target}</b></span>` : rec && fresh ? `<span class="kbs-last">${esc(t.lastIn(fresh))}</span>` : '')
      + (ro ? '' : '<span class="kbs-count" data-kbs-count aria-live="polite"></span>');
    const page = () => `<div class="kbs${creating || ro ? '' : ' is-restock'}" data-kbs>
      ${top ? `<div class="kbs-top">${top}</div>` : ''}
      ${draftBack ? DRAFT.noteHtml(o.lang) : ''}
      ${colorsHtml}
      ${matrix ? matrixHtml : shown.length ? `<div class="kbs-colhead" aria-hidden="true"><span>${esc(t.size)}</span><span>${creating ? '' : esc(t.stockCol)}</span><span>${ro ? '' : esc(creating ? t.add : t.addMore)}</span></div>
      <ul class="kbs-list">${rowsHtml}</ul>` : `<p class="kbs-msg">${esc(t.empty)}</p>`}
      ${ro || t.noSizes ? '' : `<div class="kbs-more"><button type="button" class="kbs-btn" data-kbs-more>${PLUS_SVG}<span>${esc(t.addSize)}</span></button></div>`}
      ${splitOn ? '<div data-kbs-split></div>' : ''}
      ${typing() ? `<p class="kbs-msg" data-kbs-bc-hint>${esc(ow.hint)}</p>` : ''}
      <p class="kbs-msg" data-kbs-msg>${creating && list.length > 1 ? esc(t.hintCreate) : ''}</p>
      <div class="kbs-acts">
        ${allN && allN !== printable ? `<button type="button" class="kbs-btn" data-kbs-print-all>${esc(t.printAll(allN))}</button>` : ''}
        ${bare ? `<button type="button" class="kbs-btn" data-kbs-make>${PLUS_SVG}<span>${esc(t.makeCode)}</span></button>` : `<button type="button" class="kbs-btn" data-kbs-print${printable ? '' : ' disabled'}>${PRINT_SVG}<span>${printHtml(printable, !!rec && !t.noSizes)}</span></button>`}
        ${ro ? '' : `<button type="button" class="kbs-btn is-main" data-kbs-save>${esc(t.save)}</button>`}
      </div>
    </div>`;
    /* Plus de quatre couleurs : la grille défile de côté ; un redessin garde
       la position, une couleur ajoutée se montre (propriétaire, 25 nov.). */
    const wasX = (host.querySelector('[data-kbm-scroll]') || {}).scrollLeft || 0;
    host.innerHTML = page();
    const sc = host.querySelector('[data-kbm-scroll]');
    if (sc) {
      sc.scrollLeft = wasX;
      const last = showNew && sc.querySelector('thead th:last-child');
      if (last) sc.scrollLeft = (getComputedStyle(sc).direction === 'rtl' ? -1 : 1) * sc.scrollWidth;
    }
    showNew = false;
    const back = carry; carry = null;
    if (back) host.querySelectorAll('[data-kbs-in]').forEach((i) => { const v = back.values[i.getAttribute('data-kbs-in')]; if (v) i.value = v; });
    if (back && back.codes) host.querySelectorAll('[data-kbs-bc]').forEach((i) => { const v = back.codes[i.getAttribute('data-kbs-bc')]; if (v) i.value = v; });
    wire();
    /* Une seule case à la création (taille unique, une couleur) : les pièces y
       sont déjà, « Enregistrer » suffit ; « + Couleur » les répartit. */
    if (creating && rich && !back && cellList.length === 1) {
      const only = host.querySelector('[data-kbs-in]');
      if (only) { only.value = String(target); only.dispatchEvent(new Event('input', { bubbles: true })); }
    }
    if (splitOn) {
      SPLIT.mountSplit(host.querySelector('[data-kbs-split]'), {
        root: host, target, lang: o.lang,
        cells: shown.map((r) => ({ key: r.key, size: r.size, col: r.col })),
        sizes: sizeList.map((size) => ({ size, label: size === 'TU' ? t.tu : size })),
        cols,
        curve: () => SPLIT.curveFor(cat, pid, sizeList),
        colorShares: () => SPLIT.colorSharesFor(cat, cols),
        parse: (text) => COLORS.parseColored(text, sizeList, cols, pal, SPLIT.parseQuick),
        onAddColors: (fams, text) => addColors(fams, text),
        quick: back && back.quick,
      });
    }
    persist();
    const note = host.querySelector('[data-kbd-clear]');
    if (note) { DRAFT.draftCss(); note.addEventListener('click', () => { DRAFT.clearDraft(DKEY); draftBack = false; carry = null; cols = null; target = firstTarget; draw(); }); }
    if (back && back.quick) return;
    if (creating) { const first = host.querySelector(splitOn ? '[data-kbsp-quick]' : '[data-kbs-in]'); if (first) setTimeout(() => first.focus({ preventScroll: true }), 40); }
  };

  /* Ajouter ou retirer une colonne de couleur, sans perdre ce qui est tapé. */
  const keep = (quick) => {
    const values = {};
    host.querySelectorAll('[data-kbs-in]').forEach((i) => { if (String(i.value).trim()) values[i.getAttribute('data-kbs-in')] = i.value; });
    const codes = {};
    host.querySelectorAll('[data-kbs-bc]').forEach((i) => { if (String(i.value).trim()) codes[i.getAttribute('data-kbs-bc')] = i.value; });
    carry = { values, codes, quick: quick || '' };
  };
  function addColors(fams, quick) {
    const fresh = fams.filter((c) => (c.exact ? !cols.some((k) => k.id === c.id) : !COLORS.hasFamily(cols, c))).map((c) => (c.exact ? c : COLORS.columnOf(c, o.lang)));
    if (!fresh.length) return;
    const d = cat.getProduct(pid);
    const neutralUsed = d && d.variants.some((v) => String(v.colorId || COLORS.UNIQUE) === COLORS.UNIQUE);
    if (!neutralUsed) cols = cols.filter((c) => !c.unique);
    cols = cols.concat(fresh);
    showNew = true;
    keep(quick);
    draw();
  }
  /* Une taille que la grille n'a pas (3XL, 44, 6 ans). Déjà là : le curseur va dans sa case. */
  function addSizes(raw) {
    const same = (a, b) => plainWord(a).replace(/\s/g, '') === plainWord(b).replace(/\s/g, '');
    const list = sizesTyped(raw).filter((s, i, l) => l.findIndex((x) => same(x, s)) === i);
    if (!list.length) return;
    const fresh = list.filter((s) => !cellList.some((r) => same(r.size, s)));
    if (fresh.length) {
      const typed = cellList.filter((r) => { const i = host.querySelector(`[data-kbs-in="${CSS.escape(r.key)}"]`); return i && String(i.value).trim(); }).map((r) => r.size);
      more = more.concat(typed, fresh).filter((s, i, l) => l.indexOf(s) === i);   // une case déjà remplie garde sa ligne
      keep('');
      draw();
    }
    const r = cellList.find((x) => same(x.size, list[0])), f = r && host.querySelector(`[data-kbs-in="${CSS.escape(r.key)}"]`);
    if (f) { f.scrollIntoView({ block: 'nearest' }); setTimeout(() => f.focus({ preventScroll: true }), 60); }
  }
  function removeColor(key) {
    cols = cols.filter((c) => c.key !== key);
    if (!cols.length) cols = [COLORS.uniqueColumn()];
    keep('');
    draw();
  }

  /* Étiquettes : les pièces de la dernière réception (lastReceipt), sinon le
     stock de chaque taille. « Tout le stock » reste à portée, à côté. */
  const labelPlan = (all) => {
    const d = cat.getProduct(pid);
    if (!d) return [];
    /* Au supermarché, l'étiquette est celle du rayon : une par article, comme à la caisse, même à 0 en stock. */
    if (t.noSizes && !all) return d.variants.filter((v) => o.primary(v)).map((v) => [v, 1]);
    const rec = all ? null : lastReceipt(pid);
    return labelCounts(colourOrder(d.variants, d.product.kind), rec && rec.got).filter(([v, n]) => n > 0 && o.primary(v));
  };
  function printCount(all) { return labelPlan(all).reduce((s, [, n]) => s + n, 0); }
  /* Au supermarché le nombre se choisit après le bouton, à la caisse comme au tableau de bord : il n'en annonce aucun. */
  const printHtml = (n, fresh) => (n && t.noSizes && o.pick ? esc(t.printAsk) : printLabelHtml(t, n, fresh));

  /* Réassort : le − descend sous zéro et retire du stock d'une taille qui en
     a (propriétaire, 25 nov. : « que le moins puisse enlever l'ancien stock
     aussi »), jamais plus que ce qu'elle a. À la création, rien à retirer. */
  const room = (key) => {
    if (target > 0) return 0;
    const r = cellList.find((x) => x.key === key);
    return r && r.variant ? Math.max(0, haveCount(r.variant)) : 0;
  };
  const signed = (inp) => {
    const raw = String(inp.value == null ? '' : inp.value).trim();
    const m = /^[-−](\d{1,5})$/.exec(raw);
    if (!m) return pieces(raw);
    const k = +m[1];
    if (!k) return { n: 0, empty: true };
    return k <= room(inp.getAttribute('data-kbs-in')) ? { n: -k } : { bad: true, over: true };
  };
  const read = () => {
    const out = []; let sum = 0, pos = 0, neg = 0, bad = false, over = false;
    host.querySelectorAll('[data-kbs-in]').forEach((inp) => {
      const r = signed(inp);
      inp.setAttribute('aria-invalid', r.bad ? 'true' : 'false');
      if (r.bad) { bad = true; if (r.over) over = true; return; }
      if (r.n) { out.push({ key: inp.getAttribute('data-kbs-in'), n: r.n }); sum += r.n; if (r.n > 0) pos += r.n; else neg -= r.n; }
    });
    return { out, sum, bad, over, pos, neg };
  };
  const dirty = () => Array.from(host.querySelectorAll('[data-kbs-in]')).some((i) => String(i.value).trim() !== '');

  const say = (msg, err) => {
    const m = host.querySelector('[data-kbs-msg]');
    if (!m) return;
    if (!msg && target > 0 && host.querySelectorAll('[data-kbs-in]').length > 1) msg = t.hintCreate;
    m.textContent = msg || '';
    m.classList.toggle('is-err', !!err);
    m.hidden = !msg;
    if (err) m.setAttribute('role', 'alert'); else m.removeAttribute('role');
  };
  const paintCount = () => {
    host.querySelectorAll('[data-kbm-tot]').forEach((th) => {
      const k = th.getAttribute('data-kbm-tot');
      let n = 0;
      host.querySelectorAll(`[data-kbs-col="${CSS.escape(k)}"]`).forEach((i) => { const r = pieces(i.value); if (r.n) n += r.n; });
      th.textContent = n ? String(n) : '';
    });
    host.querySelectorAll('[data-kbs-have]').forEach((h) => {
      const k = h.getAttribute('data-kbs-have');
      const i = host.querySelector(`[data-kbs-in="${CSS.escape(k)}"]`);
      const st = +h.getAttribute('data-st') || 0;
      const r = i ? signed(i) : { n: 0 };
      const up = !!(r.n > 0 && target <= 0), down = !!(r.n < 0);
      h.textContent = up || down ? t.after(sgn(st), sgn(st + r.n)) : st ? t.have(sgn(st)) : t.out;
      h.classList.toggle('is-up', up);
      h.classList.toggle('is-down', down);
      h.classList.toggle('is-out', !up && !down && st <= 0);
    });
    const c = host.querySelector('[data-kbs-count]');
    const { sum, pos, neg } = read();
    if (c) {
      c.textContent = target > 0 ? t.split(sum, target) : neg ? [pos ? t.received(pos) : '', t.removed(neg)].filter(Boolean).join(' · ') : t.received(sum, host.querySelectorAll('[data-kbs-in]').length === 1);
      c.classList.toggle('is-ok', target > 0 ? sum === target : pos > 0 || neg > 0);
      c.classList.toggle('is-over', target > 0 && sum > target);
    }
    const pb = host.querySelector('[data-kbs-print]');
    if (pb) {
      const n = printCount();
      const block = dirty();
      pb.disabled = !n || block;
      pb.title = block && n ? t.printDirty : '';
    }
    const pa = host.querySelector('[data-kbs-print-all]');
    if (pa) { pa.disabled = dirty(); pa.title = pa.disabled ? t.printDirty : ''; }
  };

  /* Le comptage ne tombe pas sur la quantité annoncée à la création : on peut
     enregistrer ce qui a été compté (propriétaire, 25 nov. : « laisse-moi le
     faire quand même »). Le bouton n'apparaît qu'après le refus. */
  const offerForce = (sum) => {
    const acts = host.querySelector('.kbs-acts');
    if (!acts || !sum) return;
    let b = acts.querySelector('[data-kbs-force]');
    if (!b) {
      b = document.createElement('button');
      b.type = 'button'; b.className = 'kbs-btn'; b.setAttribute('data-kbs-force', '');
      b.addEventListener('click', () => save(true));
      acts.insertBefore(b, acts.querySelector('[data-kbs-save]'));
    }
    b.textContent = t.force(sum);
  };
  const save = (force) => {
    if (busy) return;
    const { out, sum, bad, over } = read();
    if (bad) { say(over ? t.tooMany : t.bad, true); return; }
    if (target > 0 && sum !== target && force !== true) { say(t.mismatch(sum, target), true); offerForce(sum); return; }
    if (!out.length) { say(t.none, true); return; }
    const typed = readTyped(out);
    if (!typed) return;
    const scanned = typing();
    busy = true;
    const btn = host.querySelector('[data-kbs-save]');
    if (btn) { btn.disabled = true; btn.textContent = t.saving; }
    const list = cellList;
    const got = {};
    let codes = 0, removed = 0;
    const run = () => {
      const plan = rich ? CODES.planner(cat, pid, list.map((x) => x.size)) : null;
      out.forEach(({ key, n }) => {
        const r = list.find((x) => x.key === key);
        if (!r) return;
        let v = r.variant;
        if (n < 0) { if (v && cat.adjustStock && cat.adjustStock(v.id, n, 'ajust')) removed -= n; return; }   // retirée du stock existant
        if (v) cat.receiveStock(v.id, n);
        else {
          const ev = cat.ensureVariant(Object.assign({ productId: pid, colorId: r.colorId, size: r.size, stock: n },
            r.colorLabel ? { colorLabel: r.colorLabel, colorHex: r.colorHex } : {}));
          v = ev && ev.variant;
          if (v && !ev.created) cat.receiveStock(v.id, n);
        }
        if (!v) return;
        const fam = rich ? (() => { const c = cols.find((k) => k.key === r.col); return !c || c.unique ? 'unique' : (c.family || c.id); })() : '';
        const kept = !!(typed[key] && !o.primary(v) && (cat.attachBarcode(v.id, typed[key]) || {}).ok);
        if (kept) codes++;
        else if (!o.primary(v) && cat.generateBarcode(v.id, plan ? plan.code(fam, r.size, v.colorId) : undefined)) codes++;
        got[v.id] = (got[v.id] || 0) + n;
      });
    };
    if (cat.batch) cat.batch(run); else run();
    busy = false;
    target = 0;
    more = [];
    draftBack = false;
    DRAFT.clearDraft(DKEY);
    OWN.delete(pid);
    if (scanned && o.scan && o.scan.disarm) o.scan.disarm(onScan);
    if (Object.keys(got).length) noteReceipt(pid, got);   // un retrait seul n'est pas une réception à étiqueter
    draw();
    const total = Object.keys(got).reduce((s, k) => s + got[k], 0);
    if (o.toast) o.toast(t.saved, [total ? t.savedDesc(total, codes) : '', removed ? t.removedDesc(removed) : ''].filter(Boolean).join(' · '));
    if (o.onSaved) o.onSaved({ received: got, codes });
  };

  /* Les codes tapés, vérifiés avant d'écrire quoi que ce soit : { clé: code },
     ou null après avoir marqué la case fautive. */
  const sizeOf = (key) => { const r = cellList.find((x) => x.key === key); if (!r) return ''; const z = r.size === 'TU' ? t.tu : r.size; const c = cols && cols.length > 1 ? cols.find((k) => k.key === r.col) : null; return c ? `${z} · ${c.unique ? t.noColor : c.label}` : z; };
  function readTyped(out) {
    const res = {}, seen = {};
    const ins = Array.from(host.querySelectorAll('[data-kbs-bc]'));
    for (const inp of ins) {
      const key = inp.getAttribute('data-kbs-bc'), raw = String(inp.value || '').trim();
      inp.setAttribute('aria-invalid', 'false');
      if (!raw) continue;
      const fail = (msg) => { inp.setAttribute('aria-invalid', 'true'); inp.focus(); say(msg, true); return null; };
      if (!out.some((x) => x.key === key)) return fail(ow.empty(sizeOf(key)));
      const j = judgeTyped(cat, raw);
      if (j.bad) return fail(j.bad === 'taken' ? ow.taken(sizeOf(key), j.who) : ow.bad(sizeOf(key)));
      if (seen[j.code]) return fail(ow.twice(sizeOf(key)));
      seen[j.code] = true; res[key] = j.code;
    }
    return res;
  }
  /* La douchette (caisse : o.scan) : le code va dans la case du code qui a le
     curseur, sinon dans celle de la taille dont on tape les pièces, sinon dans
     la première case vide ; puis le curseur passe à la suivante. */
  function onScan(raw) {
    const code = String(raw || '').trim();
    if (!code || !host.isConnected) return;
    const all = Array.from(host.querySelectorAll('[data-kbs-bc]'));
    if (!all.length) return;
    const a = document.activeElement;
    let inp = a && a.hasAttribute && a.hasAttribute('data-kbs-bc') && host.contains(a) ? a : null;
    /* Les chiffres de la rafale sont déjà tombés dans la case des pièces : elle
       reprend ce qu'elle valait avant la rafale. */
    if (a && a.hasAttribute && a.hasAttribute('data-kbs-in') && a._snap != null && a.value !== a._snap) { a.value = a._snap; a.dispatchEvent(new Event('input', { bubbles: true })); }
    if (!inp && a && a.hasAttribute && a.hasAttribute('data-kbs-in')) inp = all.find((x) => x.getAttribute('data-kbs-bc') === a.getAttribute('data-kbs-in')) || null;
    if (!inp) inp = all.find((x) => !String(x.value).trim()) || null;
    if (!inp) return;
    inp.value = code;
    nextCode(inp, all);
  }
  function nextCode(inp, all) {
    const raw = String(inp.value || '').trim();
    const j = raw ? judgeTyped(cat, raw) : null;
    inp.setAttribute('aria-invalid', j && j.bad ? 'true' : 'false');
    if (j && j.bad) { say(j.bad === 'taken' ? ow.taken(sizeOf(inp.getAttribute('data-kbs-bc')), j.who) : ow.bad(sizeOf(inp.getAttribute('data-kbs-bc'))), true); inp.focus(); return; }
    say('');
    const i = all.indexOf(inp);
    const next = all.slice(i + 1).find((x) => !String(x.value).trim());
    if (next) next.focus(); else inp.blur();
  }

  function wire() {
    host.querySelectorAll('[data-kbs-bc]').forEach((inp, i, all) => {
      inp.addEventListener('input', () => { inp.setAttribute('aria-invalid', 'false'); say(''); });
      /* Une douchette finit par « Entrée » : on vérifie, on passe à la taille
         suivante, jamais on n'enregistre. */
      inp.addEventListener('keydown', (e) => { if (e.key !== 'Enter') return; const done = e.defaultPrevented; e.preventDefault(); e.stopPropagation(); if (!done) nextCode(inp, Array.from(all)); });   // déjà pris par la douchette de la caisse : onScan
    });
    if (typing() && o.scan && o.scan.arm) o.scan.arm(onScan);
    host.querySelectorAll('[data-kbs-in]').forEach((inp, i, all) => {
      inp.addEventListener('input', () => { const neg = room(inp.getAttribute('data-kbs-in')) > 0 && /^\s*[-−]/.test(inp.value); inp.value = (neg ? '-' : '') + inp.value.replace(/[^\d]/g, '').slice(0, 5); if (inp.parentElement) inp.parentElement.classList.toggle('is-minus', neg); say(''); paintCount(); const f = host.querySelector('[data-kbs-force]'); if (f) f.remove(); });
      inp.addEventListener('keydown', (e) => {
        const now = Date.now(); if (now - (inp._kt || 0) > 120) inp._snap = inp.value; inp._kt = now;   // valeur d'avant une rafale de douchette
        if (e.key !== 'Enter' || e.defaultPrevented) return;   // un scan pris par la caisse n'enregistre pas
        e.preventDefault();
        const next = all[i + 1];
        if (next) next.focus(); else save();
      });
    });
    host.querySelectorAll('[data-kbs-step]').forEach((b) => b.addEventListener('click', () => {
      const inp = host.querySelector(`[data-kbs-in="${CSS.escape(b.getAttribute('data-kbs-for'))}"]`);
      if (!inp) return;
      const raw = inp.value.trim().replace('−', '-');
      const now = /^-?\d+$/.test(raw) ? +raw : 0;
      const v = Math.max(-room(inp.getAttribute('data-kbs-in')), Math.min(99999, now + Number(b.getAttribute('data-kbs-step'))));
      inp.value = v ? String(v) : '';
      inp.dispatchEvent(new Event('input', { bubbles: true }));
    }));
    const sb = host.querySelector('[data-kbs-save]'); if (sb) sb.addEventListener('click', save);
    const printPlan = (all) => {
      if (dirty()) { say(t.printDirty, true); return; }
      /* La caisse boutique choisit couleur × taille avant d'imprimer
         (pos-boutique/label-picker.js) ; ailleurs, l'impression directe. */
      if (o.pick) { o.pick(all, all ? printCount(true) : 1); return; }
      const labels = [];
      labelPlan(all).forEach(([v, n]) => { const l = o.label(pid, v); if (l) for (let k = 0; k < n; k++) labels.push(l); });
      if (labels.length && o.print) { o.print(labels); if (!all) markReceiptPrinted(pid); }
    };
    const pb = host.querySelector('[data-kbs-print]');
    if (pb) pb.addEventListener('click', () => printPlan(false));
    const mk = host.querySelector('[data-kbs-make]');
    if (mk) mk.addEventListener('click', () => { if (dirty()) { say(t.printDirty, true); return; } o.makeCodes(); });
    const pa = host.querySelector('[data-kbs-print-all]');
    if (pa) pa.addEventListener('click', () => printPlan(true));
    const mb = host.querySelector('[data-kbs-more]');
    if (mb) mb.addEventListener('click', () => {
      const box = mb.parentNode;
      box.innerHTML = `<input class="kbs-in" type="text" autocomplete="off" autocapitalize="characters" maxlength="60" placeholder="${esc(t.sizeEx)}" aria-label="${esc(t.addSize)}" /><button type="button" class="kbs-btn">${esc(t.exactAdd)}</button>`;
      const inp = box.firstElementChild;
      box.lastElementChild.addEventListener('click', () => addSizes(inp.value));
      inp.addEventListener('keydown', (e) => { if (e.key !== 'Enter' || e.defaultPrevented) return; e.preventDefault(); addSizes(inp.value); });
      inp.focus();
    });
    const add = host.querySelector('[data-kbc-add]');
    const palEl = host.querySelector('[data-kbc-pal]');
    if (add && palEl) add.addEventListener('click', () => { palEl.hidden = !palEl.hidden; palOpen = !palEl.hidden; add.setAttribute('aria-expanded', String(!palEl.hidden)); if (!palEl.hidden) { const f = palEl.querySelector('button'); if (f) f.focus(); } });
    host.querySelectorAll('[data-kbc-pick]').forEach((b) => b.addEventListener('click', () => { const c = pal.find((x) => x.id === b.getAttribute('data-kbc-pick')); if (c) addColors([c], ''); }));
    host.querySelectorAll('[data-kbc-exact]').forEach((b) => b.addEventListener('click', () => {
      addColors([COLORS.exactColumn(cat, { id: b.getAttribute('data-kbc-exact'), label: b.dataset.label })], '');
    }));
    const find = host.querySelector('[data-kbc-find]');
    if (find) find.addEventListener('input', () => {
      const q = plainWord(find.value);
      let n = 0;
      host.querySelectorAll('[data-kbc-exact]').forEach((b) => {
        const words = plainWord(b.dataset.label).split(/\s+/);
        /* « 05 » ou « 5 » : la nuance 05, pas la 105. */
        const hit = !q || (/^\d+$/.test(q) ? (/^\d+$/.test(words[0]) && (words[0].startsWith(q) || +words[0] === +q))
          : words.some((w) => w.startsWith(q)) || plainWord(b.dataset.label).includes(q));
        b.hidden = !hit; if (hit) n++;
      });
      const none = host.querySelector('[data-kbc-none]'); if (none) none.hidden = n > 0;
    });
    const make = host.querySelector('[data-kbc-make]');
    if (make) {
      const nameEl = host.querySelector('[data-kbc-name]');
      const go = () => {
        const hexEl = host.querySelector('[data-kbc-hex]');
        const id = COLORS.exactId(hexEl && hexEl.value);
        if (!id) return;
        const col = COLORS.exactColumn(cat, { id, label: nameEl && nameEl.value });
        COLORS.rememberColor(col);
        addColors([col], '');
      };
      make.addEventListener('click', go);
      if (nameEl) nameEl.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
    }
    host.querySelectorAll('[data-kbc-del]').forEach((b) => b.addEventListener('click', () => removeColor(b.getAttribute('data-kbc-del'))));
    /* Retirer une couleur épuisée : deux touches, la seconde efface ses tailles. */
    host.querySelectorAll('[data-kbc-drop]').forEach((b) => b.addEventListener('click', () => {
      const key = b.getAttribute('data-kbc-drop');
      const chip = b.closest('.kbc-chip');
      if (!chip || chip.classList.contains('is-ask')) return;
      chip.classList.add('is-ask');
      chip.innerHTML = '<span></span><button type="button" class="kbc-ok"></button><button type="button">' + CLOSE_SVG + '</button>';
      const [ok, no] = chip.querySelectorAll('button');
      chip.querySelector('span').textContent = t.dropAsk(b.dataset.label || '');
      ok.textContent = t.dropOk;
      no.setAttribute('aria-label', t.cancel);
      no.addEventListener('click', () => { keep(''); draw(); });
      ok.addEventListener('click', () => {
        const ids = cellList.filter((r) => r.col === key && r.variant && !(+r.variant.stock > 0)).map((r) => r.variant.id);
        const run = () => ids.forEach((id) => cat.deleteVariant(id));
        if (cat.batch) cat.batch(run); else run();
        removeColor(key);
        if (o.onSaved) o.onSaved({ received: {}, codes: 0 });
      });
      ok.focus();
    }));
    host.querySelectorAll('[data-kbs-reg]').forEach((b) => b.addEventListener('click', () => o.register && o.register(b.getAttribute('data-kbs-reg'))));
    host.querySelectorAll('[data-kbs-del]').forEach((b) => b.addEventListener('click', () => o.remove && o.remove(b.getAttribute('data-kbs-del'))));
    paintCount();
    if (target <= 0) say('');
  }

  draw();
  /* La taille qu'on vient de scanner se reconnaît dans la liste. */
  const seen = o.at && host.querySelector(`[data-kbs-row="${CSS.escape(o.at)}"], [data-kbs-in="${CSS.escape(o.at)}"]`), here = seen && seen.closest('.kbs-row, td');
  if (here) { here.classList.add('is-at'); setTimeout(() => here.scrollIntoView({ block: 'nearest' }), 0); }
  /* Une vente ailleurs rafraîchit la fiche : jamais pendant qu'on écrit une quantité ou le nom d'une taille. */
  const naming = () => { const i = host.querySelector('.kbs-more input'); return !!i && (i === document.activeElement || !!i.value.trim()); };
  return {
    refresh() { if (!dirty() && !busy && !naming()) draw(); },
    dirty,
  };
}

/* Le produit d'une boutique au tableau de bord : une fenêtre au centre
   (Kiwi.modal), plus le tiroir à droite. Une seule à la fois.
   o: { modal, modalClass, foot, extraHtml, heading() → [titre, sous-titre],
        mount (les options de mount()), onClose(api) }.
   Rend { pid, alive(), refresh(), close() } ; le titre suit chaque refresh. */
let dash = null;
export function openDashboard(o) {
  if (dash) dash.close();
  const hd = (o.heading && o.heading()) || ['', ''];
  const m = o.modal({ title: hd[0], desc: esc(hd[1]), width: 680, body: `${o.topHtml ? `<div data-kbs-top>${o.topHtml()}</div>` : ''}<div data-kbs-host></div>${o.extraHtml || ''}`, foot: o.foot });
  if (!m || !m.el) return null;
  if (o.modalClass) m.el.classList.add(o.modalClass);
  const head = () => {
    const top = o.topHtml && m.el.querySelector('[data-kbs-top]'); if (top) top.innerHTML = o.topHtml();
    const now = o.heading && o.heading();
    if (!now) return;
    const h = m.el.querySelector('.kiwi-modal-head h3'); if (h) h.textContent = now[0];
    const d = m.el.querySelector('.kiwi-modal-head p'); if (d) d.textContent = now[1];
  };
  const view = mount(m.el.querySelector('[data-kbs-host]'), Object.assign({}, o.mount, {
    onSaved: (r) => { head(); if (o.mount.onSaved) o.mount.onSaved(r); },
  }));
  const api = {
    pid: o.mount.pid,
    alive: () => m.el.isConnected,
    refresh() { head(); if (view) view.refresh(); },
    close() { m.close(); },
  };
  dash = api;
  if (typeof MutationObserver === 'function') {
    const mo = new MutationObserver(() => {
      if (m.el.isConnected) return;
      mo.disconnect();
      if (dash === api) dash = null;
      if (o.onClose) o.onClose(api);
    });
    mo.observe(document.body, { childList: true });
  }
  return api;
}

/* Les styles du formulaire de création, repris de ceux du tableau de bord
   (pages-pro-boutique.js, _bqxPfCss) sous .kbs-form : la caisse ne charge pas
   ce fichier-là, et le formulaire doit être le même aux deux endroits. */
let formCssDone = false;
export function formCss() {
  if (formCssDone || typeof document === 'undefined') return;
  formCssDone = true;
  css();
  const style = document.createElement('style');
  style.id = 'kiwi-boutique-sizes-form-css';
  style.textContent = `
.kbs-form { --pf-card: color-mix(in srgb, var(--paper, #F7F5F0) 55%, #fff); --pf-field: var(--paper, #F7F5F0); padding: 4px 20px 8px; max-height: min(68vh, 720px); overflow-y: auto; }
html[data-theme="dark"] .kbs-form, body[data-vexel-mode="dark"] .kbs-form { --pf-card: #151C18; --pf-field: #0B100E; }
.kbs-form select.bqx-pf-in { appearance: auto; }
.kbs-form .bqx-pf { display: grid; grid-template-columns: minmax(0, 1fr) 248px; gap: 18px; align-items: start; color: var(--ink); }
.kbs-form .bqx-pf-main { display: grid; gap: 14px; min-width: 0; }
.kbs-form .bqx-pf-sec { min-width: 0; padding: 16px 18px 4px; border: 1px solid var(--n-200); border-radius: 14px; background: var(--pf-card); }
.kbs-form .bqx-pf-sec > h4 { margin: 0 0 12px; font: 600 14.5px var(--sans); letter-spacing: -0.01em; color: var(--ink); }
.kbs-form .bqx-pf-grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 0 12px; align-items: start; }
.kbs-form .bqx-pf .bqx-pf-f { display: grid; grid-template-columns: minmax(0, 1fr); gap: 5px; align-content: start; min-width: 0; margin: 0 0 14px; }
.kbs-form .bqx-pf-l { display: flex; align-items: baseline; gap: 6px; font-size: 12px; font-weight: 600; color: var(--n-600); }
.kbs-form .bqx-pf-tag { font-size: 11px; font-weight: 500; color: var(--n-400, var(--n-500)); }
.kbs-form .bqx-pf-in { box-sizing: border-box; width: 100%; height: 40px; padding: 0 12px; border: 1px solid var(--n-200); border-radius: 10px; background: var(--pf-field); color: var(--ink); font: 500 13.5px var(--sans); transition: border-color 140ms, box-shadow 140ms; }
.kbs-form .bqx-pf-in::placeholder { color: var(--n-400, var(--n-500)); font-weight: 400; }
.kbs-form .bqx-pf-in:focus { outline: 0; border-color: var(--atlas); box-shadow: 0 0 0 3px color-mix(in srgb, var(--atlas) 16%, transparent); }
.kbs-form .bqx-pf-in[aria-invalid="true"] { border-color: var(--danger, #cb5238); box-shadow: 0 0 0 3px color-mix(in srgb, var(--danger, #cb5238) 14%, transparent); }
.kbs-form .bqx-pf-hint { font-size: 11.5px; line-height: 1.45; color: var(--n-500); }
.kbs-form .bqx-pf-err { font-size: 11.5px; font-weight: 600; line-height: 1.35; color: var(--danger, #cb5238); }
.kbs-form .bqx-pf-err[hidden], .kbs-form .bqx-pf [hidden] { display: none; }
.kbs-form .bqx-pf-money { position: relative; display: block; }
.kbs-form .bqx-pf-money .bqx-pf-in { padding-inline-end: 50px; font-variant-numeric: tabular-nums; }
.kbs-form .bqx-pf-unit { position: absolute; inset-inline-end: 12px; top: 50%; transform: translateY(-50%); font: 500 12px var(--sans); color: var(--n-500); pointer-events: none; }
.kbs-form .bqx-pf-gap { margin: -4px 0 14px; font-size: 12px; line-height: 1.45; color: var(--n-600); font-variant-numeric: tabular-nums; }
.kbs-form .bqx-pf-gap.is-neg { color: var(--danger, #cb5238); font-weight: 600; }
.kbs-form .bqx-pf-gap.is-none { color: var(--n-500); }
.kbs-form .bqx-pf-choices { display: grid; grid-template-columns: repeat(auto-fit, minmax(128px, 1fr)); gap: 8px; }
.kbs-form .bqx-pf-choice { position: relative; display: grid; gap: 2px; min-width: 0; padding: 10px 12px; padding-inline-start: 36px; border: 1px solid var(--n-200); border-radius: 12px; background: var(--pf-field); cursor: pointer; transition: border-color 140ms, box-shadow 140ms; }
.kbs-form .bqx-pf-choice input { position: absolute; inset-inline-start: 12px; top: 12px; width: 16px; height: 16px; margin: 0; accent-color: var(--atlas); cursor: pointer; }
.kbs-form .bqx-pf-choice b { font: 600 13px/1.3 var(--sans); color: var(--ink); }
.kbs-form .bqx-pf-choice small { font-size: 11.5px; line-height: 1.35; color: var(--n-500); }
.kbs-form .bqx-pf-choice:hover { border-color: color-mix(in srgb, var(--atlas) 50%, var(--n-200)); }
.kbs-form .bqx-pf-choice:has(input:checked) { border-color: var(--atlas); box-shadow: inset 0 0 0 1px var(--atlas); }
.kbs-form .bqx-pf-choice:has(input:focus-visible) { outline: 2px solid var(--atlas); outline-offset: 2px; }
.kbs-form .bqx-pf-choices[aria-invalid="true"] .bqx-pf-choice { border-color: var(--danger, #cb5238); }
.kbs-form .bqx-pf-side { position: sticky; top: 0; display: grid; gap: 12px; min-width: 0; }
.kbs-form .bqx-pf-card { padding: 12px; border: 1px solid var(--n-200); border-radius: 14px; background: var(--pf-card); }
.kbs-form .bqx-pf-thumb { display: grid; place-items: center; aspect-ratio: 4 / 3; overflow: hidden; border-radius: 10px; background: color-mix(in srgb, var(--tint, #9AA09D) 14%, var(--pf-field)); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--tint, #9AA09D) 12%, var(--n-200)); }
.kbs-form .bqx-pf-thumb img, .kbs-form .bqx-pf-thumb video { display: block; width: 100%; height: 100%; object-fit: cover; }
.kbs-form .bqx-pf-thumb .bqx-ini { font-size: 30px; }
.kbs-form .bqx-pf-pn { margin: 10px 2px 0; font: 600 14.5px/1.3 var(--sans); letter-spacing: -0.01em; color: var(--ink); overflow-wrap: anywhere; }
.kbs-form .bqx-pf-pn.is-empty { font-weight: 500; color: var(--n-400, var(--n-500)); }
.kbs-form .bqx-pf-pm { display: flex; align-items: center; gap: 6px; margin: 3px 2px 0; font-size: 12px; color: var(--n-500); }
.kbs-form .bqx-pf-pm .bqx-dot { background: var(--cat, #9AA09D); }
.kbs-form .bqx-pf-pp { margin: 8px 2px 2px; font: 600 18px/1 var(--sans); letter-spacing: -0.015em; color: var(--ink); font-variant-numeric: tabular-nums; }
.kbs-form .bqx-pf-pp small { font-size: 11px; font-weight: 500; letter-spacing: 0; color: var(--n-500); }
.kbs-form .bqx-pf-pp.is-empty { color: var(--n-400, var(--n-500)); }
.kbs-form .bqx-pf-macts { display: grid; gap: 6px; margin-top: 12px; }
.kbs-form .bqx-pf-btn { display: inline-flex; align-items: center; justify-content: center; gap: 7px; height: 36px; padding: 0 10px; border: 1px solid var(--n-200); border-radius: 10px; background: var(--pf-field); color: var(--n-700); font: 500 12.5px var(--sans); cursor: pointer; transition: border-color 140ms, color 140ms; }
.kbs-form .bqx-pf-btn:hover { border-color: var(--atlas); color: var(--atlas); }
.kbs-form .bqx-pf-btn:focus-visible { outline: 2px solid var(--atlas); outline-offset: 2px; }
.kbs-form .bqx-pf-btn.is-del:hover { border-color: var(--danger, #cb5238); color: var(--danger, #cb5238); }
.kbs-form .bqx-pf-btn:disabled { opacity: .55; cursor: progress; }
.kbs-form .bqx-pf-mhint { margin: 10px 2px 0; font-size: 11.5px; line-height: 1.45; color: var(--n-500); }
.kbs-form .bqx-pf-mmsg { margin: 6px 2px 0; font-size: 11.5px; font-weight: 600; line-height: 1.4; color: var(--n-700); }
.kbs-form .bqx-pf-mmsg:empty { display: none; }
@media (max-width: 760px) {
.kbs-form .bqx-pf { grid-template-columns: 1fr; }
.kbs-form .bqx-pf-side { position: static; }
.kbs-form .bqx-pf-card { display: grid; grid-template-columns: 112px minmax(0, 1fr); column-gap: 12px; align-items: start; }
.kbs-form .bqx-pf-thumb { grid-row: span 3; aspect-ratio: 1; }
.kbs-form .bqx-pf-pn { margin-top: 2px; }
.kbs-form .bqx-pf-macts, .kbs-form .bqx-pf-mhint, .kbs-form .bqx-pf-mmsg { grid-column: 1 / -1; }
.kbs-form .bqx-pf-macts { grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); }
}
@media (max-width: 560px) {
.kbs-form .bqx-pf-grid { grid-template-columns: 1fr; }
.kbs-form .bqx-pf-in, .kbs-form .kiwi-backdrop.bqx-pf-modal .bqx-pf .kiwi-select-trigger { font-size: 16px; }
.kbs-form .bqx-pf-sec { padding: 14px 14px 2px; }
}
`;
  document.head.appendChild(style);
}

/* Le formulaire de création, pour la caisse : le même que celui du tableau de
   bord (Article, Prix, Stock), avec la carte d'aperçu à droite où la photo de
   la caisse se choisit (retail-icon-picker.js). Le tableau de bord garde son
   propre formulaire, qui porte en plus la photo, la vidéo et la référence. */
const F = {
  fr: { title: 'Nouveau produit', desc: 'Créez le produit avec la quantité reçue, puis répartissez-la par taille.',
    secItem: 'Article', secPrice: 'Prix', secStock: 'Stock', name: 'Nom du produit', ph: 'Ex. Hoodie noir', nameErr: 'Donnez un nom au produit.',
    cat: 'Catégorie', catNone: 'Sans catégorie', catHint: 'Elle devient le rayon de la caisse.', kind: 'Déclinaison',
    kinds: { taille: ['Vêtement', 'Tailles XXS à XXL'], pointure: ['Chaussure', 'Pointures'], tu: ['Taille unique', 'Sans taille'] },
    price: 'Prix de vente', priceErr: 'Indiquez un prix de vente supérieur à 0.', cost: 'Coût d’achat', optional: 'facultatif', costErr: 'Indiquez ce que vous avez payé la pièce : sans le coût d’achat, Kiwi ne calcule ni votre marge ni la valeur de votre stock.',
    cancel: 'Annuler', create: 'Créer le produit' },
  en: { title: 'New product', desc: 'Create the product with the quantity received, then split it by size.',
    secItem: 'Item', secPrice: 'Price', secStock: 'Stock', name: 'Product name', ph: 'E.g. Black hoodie', nameErr: 'Give the product a name.',
    cat: 'Category', catNone: 'No category', catHint: 'It becomes the till’s shelf.', kind: 'Variants by',
    kinds: { taille: ['Clothing', 'Sizes XXS to XXL'], pointure: ['Shoes', 'Shoe sizes'], tu: ['One size', 'No size'] },
    price: 'Selling price', priceErr: 'Enter a selling price above 0.', cost: 'Purchase cost', optional: 'optional', costErr: 'Enter what you paid for one piece: without the purchase cost, Kiwi can work out neither your margin nor your stock value.',
    cancel: 'Cancel', create: 'Create product' },
  ar: { title: 'منتج جديد', desc: 'أنشئ المنتج بالكمية المستلمة، ثم وزّعها حسب المقاس.',
    secItem: 'السلعة', secPrice: 'السعر', secStock: 'المخزون', name: 'اسم المنتج', ph: 'مثال: هودي أسود', nameErr: 'أدخل اسماً للمنتج.',
    cat: 'الفئة', catNone: 'بدون فئة', catHint: 'تصبح رفّاً في الصندوق.', kind: 'التنويع حسب',
    kinds: { taille: ['ملابس', 'المقاسات من XXS إلى XXL'], pointure: ['أحذية', 'مقاسات الأحذية'], tu: ['مقاس واحد', 'بدون مقاس'] },
    price: 'سعر البيع', priceErr: 'أدخل سعر بيع أكبر من 0.', cost: 'تكلفة الشراء', optional: 'اختياري', costErr: 'أدخل ما دفعته مقابل القطعة: بدون تكلفة الشراء لا يحسب Kiwi هامش ربحك ولا قيمة مخزونك.',
    cancel: 'إلغاء', create: 'إنشاء المنتج' },
};
export const formWords = (lang) => F[lang] || F.fr;

/* Deux articles du même nom (Santos, 26 nov. 2026 : en renommant les articles
   en codes, CHE0001 a été créé une seconde fois sans que rien ne le dise). Le
   nom se compare sans casse, sans accents ni espaces doublés ; `exceptId` est
   l'article qu'on corrige. Les trois formulaires de la caisse et celui du
   tableau de bord le disent sous le champ, et refusent d'enregistrer. */
const normName = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
export function nameTaken(cat, name, exceptId) {
  const n = normName(name);
  if (!n || !cat || typeof cat.listProducts !== 'function') return null;
  return cat.listProducts().find((p) => p && p.id !== exceptId && normName(p.name) === n) || null;
}
const TAKEN = {
  fr: (n) => `« ${n} » existe déjà dans l’inventaire. Donnez un autre nom.`,
  en: (n) => `“${n}” is already in the inventory. Choose another name.`,
  ar: (n) => `«${n}» موجود من قبل في المخزون. اختر اسماً آخر.`,
};
/* Branche la vérification sur un champ « Nom » : le message apparaît dès la
   frappe. Rend check(), à appeler au moment d'enregistrer : l'article qui
   porte déjà ce nom, ou null. */
export function wireNameCheck(input, cat, lang, exceptId) {
  if (!input || !input.parentNode) return () => null;
  const t = TAKEN[lang] || TAKEN.fr;   // FR / EN / AR
  const takenEl = document.createElement('span');
  takenEl.setAttribute('data-kbs-name-taken', '');
  takenEl.setAttribute('role', 'alert');
  takenEl.style.cssText = 'display:none;font-size:11.5px;font-weight:600;line-height:1.35;margin-top:4px;color:var(--danger, #cb5238)';
  input.parentNode.appendChild(takenEl);
  const check = () => {
    const p = nameTaken(typeof cat === 'function' ? cat() : cat, input.value, exceptId);
    takenEl.style.display = p ? 'block' : 'none';
    takenEl.textContent = p ? t(p.name) : '';
    if (p) input.setAttribute('aria-invalid', 'true');
    else if (input.getAttribute('aria-invalid') === 'true' && input.value.trim()) input.setAttribute('aria-invalid', 'false');
    return p;
  };
  input.addEventListener('input', check);
  if (input.value.trim()) check();
  return check;
}

/* Le bloc « Stock › Quantité totale », identique sur les deux formulaires. */
export function totalFieldHtml(lang, kind) {
  const t = words(lang);
  return `<section class="bqx-pf-sec" data-kbs-total-sec>
    <h4>${esc(formWords(lang).secStock)}</h4>
    <label class="bqx-pf-f">
      <span class="bqx-pf-l">${esc(t.total)}<span class="bqx-pf-tag">${esc(formWords(lang).optional)}</span></span>
      <input class="bqx-pf-in" type="text" inputmode="numeric" autocomplete="off" maxlength="5" placeholder="24" data-kbs-total aria-describedby="kbs-total-err kbs-total-hint" />
      <span class="bqx-pf-err" id="kbs-total-err" data-kbs-total-err hidden>${esc(t.totalErr)}</span>
      <span class="bqx-pf-hint" id="kbs-total-hint" data-kbs-total-hint>${esc(hasGrid(kind) ? t.totalHint : t.totalHintTu)}</span>
    </label>
  </section>`;
}
/* Lit la quantité totale. Facultative (owner, 25 nov. 2026 : beaucoup ne
   savent pas combien de pièces ils ont) : vide vaut 0, le produit se crée et
   le stock se complète plus tard. Rend null, champ en erreur, seulement pour
   un texte qui n'est pas un entier. */
export function readTotal(root) {
  const inp = root && root.querySelector('[data-kbs-total]');
  if (!inp) return null;
  const r = pieces(inp.value);
  const ok = !r.bad;
  inp.setAttribute('aria-invalid', ok ? 'false' : 'true');
  const err = root.querySelector('[data-kbs-total-err]');
  if (err) err.hidden = ok;
  return ok ? (r.n || 0) : null;
}
/* Le texte d'aide suit la déclinaison choisie. */
export function wireTotal(root, lang) {
  const t = words(lang);
  const inp = root && root.querySelector('[data-kbs-total]');
  if (!inp) return;
  inp.addEventListener('input', () => {
    inp.value = inp.value.replace(/[^\d]/g, '').slice(0, 5);
    inp.setAttribute('aria-invalid', 'false');
    const err = root.querySelector('[data-kbs-total-err]'); if (err) err.hidden = true;
  });
  root.querySelectorAll('input[name="bqx-pf-kind"]').forEach((r) => r.addEventListener('change', () => {
    const h = root.querySelector('[data-kbs-total-hint]');
    if (h && r.checked) h.textContent = hasGrid(r.value) ? t.totalHint : t.totalHintTu;
  }));
}

/* Crée le produit et, pour un produit sans grille, son unique taille avec
   tout le stock et son code. Rend { product, needsGrid }. */
export function createProduct(cat, data, total, existing) {
  let p = null, kept = false;
  /* Couleurs allumées : un article en taille unique passe aussi par l'écran
     des couleurs, ses pièces prêtes à répartir entre ses nuances (Elham Brand,
     22 nov. 2026 : six châles tombaient en « Sans couleur » avant qu'elle ait
     pu choisir). Un code fournisseur déjà collé, lui, se pose tout de suite. */
  const split = sizeColorsOn() && !existing && total > 0;
  const run = () => {
    p = cat.addProduct(data);
    if (p && !hasGrid(p.kind) && !split) {
      const ev = cat.ensureVariant({ productId: p.id, colorId: ONE_COLOR, size: 'TU', stock: total });
      if (!ev || !ev.variant) return;
      /* Le code déjà collé sur l'article : on le garde, rien à réimprimer. */
      if (existing) { const r = cat.attachBarcode(ev.variant.id, existing); kept = !!(r && r.ok); }
      if (!kept) cat.generateBarcode(ev.variant.id, sizeColorsOn() ? CODES.planner(cat, p.id, ['TU']).code('unique', 'TU') : undefined);
    }
  };
  if (cat.batch) cat.batch(run); else run();
  const needsGrid = !!(p && (hasGrid(p.kind) || split));
  if (needsGrid && pendingOwn && !existing) OWN.add(p.id);
  pendingOwn = false;
  return { product: p, needsGrid, kept };
}

/* Le code-barres à la création, identique à la caisse et au tableau de bord :
   Kiwi en génère un, ou l'article porte déjà celui du fournisseur. Pour un
   article en tailles, chaque taille a son étiquette : elle se scanne ensuite
   dans la grille, avec « Code existant ». */
const BCF = {
  fr: { sec: 'Code-barres', gen: 'Générer un code Kiwi', genSub: 'Pour un article sans étiquette.',
    own: 'Il a déjà un code', ownSub: 'Étiquette du fournisseur, rien à réimprimer.',
    label: 'Code de l’article', ph: 'Scannez l’étiquette ou tapez le code', hint: 'La douchette écrit directement dans ce champ.',
    grid: 'Chaque taille a son propre code : à l’écran suivant, chaque taille a sa case, scannez son étiquette.',
    empty: 'Scannez ou tapez le code de l’article.', bad: 'Code illisible. Rescannez, ou tapez-le à la main.',
    taken: (n) => `Ce code est déjà porté par ${n}.`, ok: 'Code lu, il sera gardé tel quel.' },
  en: { sec: 'Barcode', gen: 'Generate a Kiwi code', genSub: 'For an item with no label.',
    own: 'It already has one', ownSub: 'Supplier label, nothing to reprint.',
    label: 'Item code', ph: 'Scan the label or type the code', hint: 'The scanner types straight into this field.',
    grid: 'Each size has its own code: on the next screen every size has its own field, scan its label there.',
    empty: 'Scan or type the item’s code.', bad: 'Unreadable code. Scan again, or type it.',
    taken: (n) => `This code already belongs to ${n}.`, ok: 'Code read, it will be kept as is.' },
  ar: { sec: 'الرمز الشريطي', gen: 'توليد رمز Kiwi', genSub: 'لسلعة بلا ملصق.',
    own: 'لديها رمز مسبقاً', ownSub: 'ملصق المورّد، لا حاجة لإعادة الطباعة.',
    label: 'رمز السلعة', ph: 'امسح الملصق أو اكتب الرمز', hint: 'يكتب الماسح مباشرة في هذا الحقل.',
    grid: 'لكل مقاس رمزه الخاص: في الشاشة التالية لكل مقاس خانته، امسح ملصقه فيها.',
    empty: 'امسح رمز السلعة أو اكتبه.', bad: 'رمز غير مقروء. أعد المسح أو اكتبه.',
    taken: (n) => `هذا الرمز مستعمل لـ ${n}.`, ok: 'تمت قراءة الرمز، وسيُحفظ كما هو.' },
};
const bcWords = (lang) => BCF[lang] || BCF.fr;
export function codeFieldHtml(lang, kind) {
  const w = bcWords(lang);
  const grid = hasGrid(kind);
  return `<section class="bqx-pf-sec" data-kbs-bc-sec>
    <h4>${esc(w.sec)}</h4>
    <div class="bqx-pf-f">
      <div class="bqx-pf-choices" role="radiogroup" aria-label="${esc(w.sec)}">
        <label class="bqx-pf-choice"><input type="radio" name="kbs-bc" value="gen" checked data-kbs-bc /><b>${esc(w.gen)}</b><small>${esc(w.genSub)}</small></label>
        <label class="bqx-pf-choice"><input type="radio" name="kbs-bc" value="own" data-kbs-bc /><b>${esc(w.own)}</b><small>${esc(w.ownSub)}</small></label>
      </div>
    </div>
    <label class="bqx-pf-f" data-kbs-bc-own style="display:none">
      <span class="bqx-pf-l">${esc(w.label)}</span>
      <input class="bqx-pf-in" autocomplete="off" spellcheck="false" maxlength="64" placeholder="${esc(w.ph)}" data-kbs-bc-in aria-describedby="kbs-bc-msg" style="font-family:var(--mono, ui-monospace, monospace)${grid ? ';display:none' : ''}" />
      <span class="bqx-pf-hint" id="kbs-bc-msg" data-kbs-bc-msg>${esc(grid ? w.grid : w.hint)}</span>
    </label>
  </section>`;
}
/* Le verdict du code : lisible, et libre dans ce magasin. */
function judgeCode(cat, raw) {
  const KB = typeof window !== 'undefined' ? window.KiwiBarcode : null;
  const code = String(raw || '').trim();
  if (!code) return { bad: 'empty' };
  const val = KB && KB.validate ? KB.validate(code) : { ok: true, code };
  if (!val.ok) return { bad: 'bad' };
  const hit = cat && cat.findByBarcode ? cat.findByBarcode(val.code || code) : null;
  if (hit) return { bad: 'taken', who: [hit.product && hit.product.name, hit.variant && hit.variant.size].filter(Boolean).join(' · ') };
  return { code: val.code || code };
}
function sayCode(root, lang, j) {
  const w = bcWords(lang);
  const note = root.querySelector('[data-kbs-bc-msg]'), inp = root.querySelector('[data-kbs-bc-in]');
  if (!note || !inp) return;
  const kind = (root.querySelector('input[name="bqx-pf-kind"]:checked') || {}).value || 'taille';
  const bad = j && j.bad;
  note.className = bad ? 'bqx-pf-err' : 'bqx-pf-hint';
  note.textContent = !j ? (hasGrid(kind) ? w.grid : w.hint) : bad ? (bad === 'taken' ? w.taken(j.who) : w[bad]) : w.ok;
  note.style.color = j && !bad ? 'var(--atlas, #0B6E4F)' : '';
  inp.setAttribute('aria-invalid', bad ? 'true' : 'false');
}
/* `onOwn(on, input)` : la caisse y branche sa douchette quand le champ s'ouvre. */
export function wireCode(root, cat, lang, onOwn) {
  const box = root && root.querySelector('[data-kbs-bc-own]');
  const inp = root && root.querySelector('[data-kbs-bc-in]');
  if (!box || !inp) return;
  const sync = () => {
    const own = ((root.querySelector('[data-kbs-bc]:checked') || {}).value === 'own');
    const kind = (root.querySelector('input[name="bqx-pf-kind"]:checked') || {}).value || 'taille';
    const typed = own && !hasGrid(kind);
    box.style.display = own ? '' : 'none';
    inp.style.display = typed ? '' : 'none';
    sayCode(root, lang, typed && inp.value.trim() ? judgeCode(cat, inp.value) : null);
    if (onOwn) onOwn(typed, inp);
    if (typed) setTimeout(() => inp.focus(), 20);
  };
  root.querySelectorAll('[data-kbs-bc], input[name="bqx-pf-kind"]').forEach((r) => r.addEventListener('change', sync));
  inp.addEventListener('input', () => sayCode(root, lang, inp.value.trim() ? judgeCode(cat, inp.value) : null));
  /* Une douchette finit par « Entrée » : elle ne doit pas valider le formulaire. */
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); sayCode(root, lang, judgeCode(cat, inp.value)); } });
}
/* Rend { code } ('' : Kiwi génère), ou null après avoir marqué l'erreur. */
export function readCode(root, cat, lang) {
  const inp = root && root.querySelector('[data-kbs-bc-in]');
  const own = root && ((root.querySelector('[data-kbs-bc]:checked') || {}).value === 'own');
  pendingOwn = !!(inp && own && inp.style.display === 'none');   // en tailles : les codes se scannent dans la grille
  if (!inp || !own || inp.style.display === 'none') return { code: '' };
  const j = judgeCode(cat, inp.value);
  sayCode(root, lang, j);
  return j.bad ? null : { code: j.code };
}
/* Le code tapé par la douchette quand le champ n'avait pas le focus. */
export function putCode(root, cat, lang, raw) {
  const inp = root && root.querySelector('[data-kbs-bc-in]');
  if (!inp || inp.style.display === 'none') return;
  inp.value = String(raw || '').trim();
  sayCode(root, lang, judgeCode(cat, inp.value));
}
