#!/usr/bin/env node
import retailSource from './pos-retail-test-source.cjs';
/* Kiwi · une vente ne peut consommer que produit × taille × couleur choisie. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let passed = 0;
const ok = (value, message) => {
  if (!value) { console.error('  ✗ ' + message); process.exitCode = 1; }
  else passed++;
};
const eq = (actual, expected, message) => ok(actual === expected,
  `${message} — attendu ${JSON.stringify(expected)}, obtenu ${JSON.stringify(actual)}`);

function browser() {
  const store = new Map();
  const localStorage = {
    getItem: (k) => store.has(k) ? store.get(k) : null,
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    get length() { return store.size; },
    key: (i) => Array.from(store.keys())[i],
  };
  const node = () => ({ style: {}, classList: { add() {}, remove() {} }, appendChild() {}, addEventListener() {}, setAttribute() {} });
  const document = {
    addEventListener() {}, dispatchEvent() {}, createElement: node,
    getElementById: () => null, querySelector: () => null, querySelectorAll: () => [],
    head: node(), body: node(),
  };
  const window = {
    document, localStorage, addEventListener() {}, removeEventListener() {},
    KiwiEnv: { isReal: () => false, local: true, hosted: false, demosAllowed: true },
    CustomEvent: class { constructor(type, opts) { this.type = type; this.detail = (opts || {}).detail; } },
    navigator: { userAgent: 'node' }, setTimeout, clearTimeout,
    fetch: () => Promise.reject(new Error('offline test')),
  };
  window.window = window;
  return window;
}

function load(win, rel) {
  const src = retailSource(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
  const run = new Function('window', 'document', 'localStorage', 'CustomEvent', 'navigator',
    'setTimeout', 'clearTimeout', 'fetch', 'self', 'console', src);
  run(win, win.document, win.localStorage, win.CustomEvent, win.navigator,
    win.setTimeout, win.clearTimeout, win.fetch, win, console);
}

const win = browser();
load(win, 'assets/barcode.js');
load(win, 'assets/color-palette.js');
load(win, 'assets/boutique-catalog-parts.js');
load(win, 'assets/boutique-catalog.js');
const C = win.KiwiBoutiqueCatalog;
const product = C.addProduct({ name: 'Polo Stretch test', priceMAD: 400 });
const blackS = C.addVariant({ productId: product.id, colorId: 'noir', size: 'S', stock: 0 });
const whiteS = C.addVariant({ productId: product.id, colorId: 'blanc', size: 'S', stock: 6 });
C.addVariant({ productId: product.id, colorId: 'noir', size: 'M', stock: 2 });
C.addVariant({ productId: product.id, colorId: 'nuit', size: 'L', stock: 1 });
C.addVariant({ productId: product.id, colorId: 'bleu', size: 'L', stock: 2 });

eq(C.compat().P[product.id].sizes.S, 6, 'la carte produit peut garder le total de S toutes couleurs');
eq(C.variantStock(product.id, 'S', 'noir'), 0, 'le modal lit zéro pour le S noir');
eq(C.variantStock(product.id, 'S', 'blanc'), 6, 'le modal lit six pour le S blanc');
eq(C.variantStock(product.id, 'M', 'noir'), 2, 'le M noir reste indépendant');
eq(C.variantStock(product.id, 'L', 'bleu'), 3, 'les tons d’une même famille sont additionnés');
eq(C.adjustVariantStock(product.id, 'S', 'noir', -1), false, 'une vente S noir épuisée est refusée');
eq(C.listVariants(product.id).find((v) => v.id === whiteS.id).stock, 6,
  'le refus ne prélève jamais une pièce blanche');

C.setStock(blackS.id, 2);
eq(C.adjustVariantStock(product.id, 'S', 'noir', -2), true, 'deux S noirs disponibles peuvent être vendus');
eq(C.variantStock(product.id, 'S', 'noir'), 0, 'la déclinaison noire atteint zéro');
eq(C.variantStock(product.id, 'S', 'blanc'), 6, 'la déclinaison blanche reste intacte après la vente noire');
eq(C.adjustVariantStock(product.id, 'L', 'bleu', -4), false, 'une famille refuse une quantité supérieure à son total');
eq(C.variantStock(product.id, 'L', 'bleu'), 3, 'un refus ne décrémente aucune déclinaison à moitié');
eq(C.adjustVariantStock(product.id, 'L', 'bleu', -3), true, 'une famille peut vider plusieurs tons sans changer de couleur');
eq(C.variantStock(product.id, 'L', 'bleu'), 0, 'les trois pièces bleues ont été décrémentées');
eq(C.adjustVariantStock(product.id, 'S', 'bleu', 1), false,
  'un retour sans couleur appariable ne crédite pas une autre couleur de même taille');
eq(C.variantStock(product.id, 'S', 'blanc'), 6,
  'le retour à rapprocher laisse le stock blanc intact');

const pos = retailSource(fs.readFileSync(path.join(ROOT, 'assets/pos-boutique.js'), 'utf8'));
ok(pos.includes('availableStock(pid, cfg.size, cfg.color, state.ticket)'),
  'l’ajout au ticket vérifie couleur × taille');
/* Vendre hors stock (2026-11-23) : la pièce au comptoir prouve que le compte est faux. */
ok(!pos.includes('ticketStockIssue') && pos.includes("sale.id, 'vente', true)"),
  'le paiement ne refuse plus une vente sur un compte faux ; la vente sort même sous zéro');
ok(pos.includes('const st = availableStock(p.id, s, sheet.color, sheet.tk);'),
  'les nombres du modal suivent la couleur sélectionnée (sans les pièces de la ligne rouverte, sheet.tk)');
ok(!pos.includes('const st = p.sizes[s];'),
  'le modal n’affiche plus le total toutes couleurs');
/* seul un bon d'avoir passe avant ce refus : il paie la vente en cours, il n'y ajoute rien (till-scan-browser-test le joue) */
ok(/function commitEan\(raw\) \{\s*(?:const bon = bonCode\(raw\);[^\n]*\n\s*)?if \(state\.checkoutBusy/.test(pos),
  'le champ douchette lui-même refuse un scan derrière le paiement');

if (!process.exitCode) console.log(`✓ stock boutique par déclinaison : ${passed} contrôles`);

const beforeFraction = C.listVariants(product.id).find(v => v.id === whiteS.id).stock;
eq(C.receiveStock(whiteS.id, 1.5).ok, false, 'fractional receipt refused');
eq(C.listVariants(product.id).find(v => v.id === whiteS.id).stock, beforeFraction, 'fractional receipt preserves stock');
eq(C.adjustVariantStock(product.id, 'S', 'blanc', -1.5), false, 'fractional sale refused');
eq(C.listVariants(product.id).find(v => v.id === whiteS.id).stock, beforeFraction, 'fractional sale preserves stock');

/* Vente hors stock : sans le drapeau, une sortie au-delà du compte est refusée et ne bouge rien ;
   avec lui (la vente encaissée), elle sort quand même, la fiche montre 0 et le registre l'écart. */
C.setStock(whiteS.id, 1);
eq(C.adjustVariantStock(product.id, 'S', 'blanc', -2), false, 'sortie au-delà du compte refusée sans drapeau');
eq(C.listVariants(product.id).find(v => v.id === whiteS.id).stock, 1, 'refus sans effet');
eq(C.adjustVariantStock(product.id, 'S', 'blanc', -2, { oversell: true, why: 'vente', ref: 'T-1' }), true, 'vente hors stock acceptée');
const oversold = C.listVariants(product.id).find(v => v.id === whiteS.id);
eq(oversold.stock, 0, 'la fiche montre 0');
eq(oversold.ledgerStock, -1, 'le registre garde l’écart à recompter');
C.setStock(whiteS.id, beforeFraction);

for (const lang of ['fr', 'en', 'ar']) {
  let visible = '';
  win.KiwiI18n = { getLang: () => lang, T: { [lang]: { 'catalog.wholeUnits': 'translated-' + lang } } };
  win.alert = text => { visible = text; };
  eq(C.setStock(whiteS.id, 2.5), null, 'fractional inventory refused');
  eq(visible, 'translated-' + lang, 'visible message uses dashboard language');
  win.KiwiCaisseLang = { tr: () => 'till-' + lang };
  eq(C.adjustStock(whiteS.id, .5), null, 'fractional adjustment refused');
  eq(visible, 'till-' + lang, 'visible message uses till language');
  delete win.KiwiCaisseLang;
  eq(C.addVariant({ productId: product.id, colorId: 'test', size: 'F', stock: 1.5 }), null, 'fractional creation refused');
  eq(C.updateVariant(whiteS.id, { stock: 1.5 }), null, 'fractional update refused');
  eq(C.ensureVariant({ productId: product.id, colorId: 'test', size: 'F', stock: 1.5 }).variant, null, 'fractional ensure refused');
}
