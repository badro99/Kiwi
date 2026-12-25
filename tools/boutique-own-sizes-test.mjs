#!/usr/bin/env node
/* Les tailles d'un article, dans l'ordre où on les lit.
 *
 *   node tools/boutique-own-sizes-test.mjs
 *
 * 25 décembre 2026, lu dans les vraies boutiques (des comptes, jamais des noms) : 119 articles de vêtement sur 750 n'ont
 * aucune lettre (36, 38, 40… ou 6 ans), et leur fiche montrait d'abord sept lignes vides, XXS à XXL. Aucune taille
 * hors de la grille (3XL, 44, 6 ans) ne pouvait s'ajouter à un article existant, et une taille ajoutée après coup se
 * rangeait en dernier, à la vente comme sur les étiquettes. Ici : la règle d'ordre, les lignes de l'écran, ce qu'on
 * tape. Les gestes sont dans boutique-own-sizes-browser-test.mjs. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { sortSizes } from '../functions/api/_rules-size-order.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const S = await import(pathToFileURL(path.join(ROOT, 'assets/boutique-sizes.js')).href);
let n = 0, bad = 0;
const test = (name, fn) => { try { fn(); n++; console.log('  ✓ ' + name); } catch (e) { bad++; console.log('  ✗ ' + name + '\n    ' + String(e.message).split('\n').slice(0, 14).join('\n    ')); } };
const plain = (x) => JSON.parse(JSON.stringify(x));

console.log('■ l’ordre');
test('les lettres, les nombres, les âges, puis le reste comme il a été créé', () => {
  const cases = [
    ['XL S 3XL XXS M L XXL XS 4XL', 'XXS XS S M L XL XXL 3XL 4XL'], ['42 36 40 38', '36 38 40 42'], ['38 37,5 37 37.5', '37 37,5 37.5 38'],
    ['2_ans 3_mois 18_mois 6_ans 10_ans', '3_mois 18_mois 2_ans 6_ans 10_ans'], ['6-12_mois 0-3_mois 3-6_mois', '0-3_mois 3-6_mois 6-12_mois'],
    ['6-12_mois 6-9_mois', '6-9_mois 6-12_mois'], ['90B 90A 85B', '85B 90A 90B'], ['M/L XS/S L/XL', 'XS/S M/L L/XL'], ['38 S TU M', 'TU S M 38'], ['Standard XL Grand S Petit', 'S XL Standard Grand Petit'], ['S Slim M', 'S M Slim'],
  ];
  const words = (s) => s.split(' ').map((x) => x.replace('_', ' '));
  assert.deepEqual(cases.map(([from]) => sortSizes(words(from))), cases.map(([, to]) => words(to)));
});
test('la liste reçue n’est pas touchée', () => { const l = ['L', 'S']; sortSizes(l); assert.deepEqual(l, ['L', 'S']); });

/* Le vrai catalogue, dans une page sans réseau. */
const store = new Map();
const el = () => ({ style: {}, dataset: {}, classList: { add() {}, remove() {}, contains: () => false }, setAttribute() {}, appendChild() {}, remove() {}, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] });
const win = {
  addEventListener() {}, removeEventListener() {}, dispatchEvent() {}, setTimeout, clearTimeout, navigator: { onLine: false }, TextDecoder,
  localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) },
  document: { addEventListener() {}, dispatchEvent() {}, createElement: el, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], head: el(), body: el(), readyState: 'complete', visibilityState: 'visible' },
  KiwiBarcode: (() => { let i = 0; return { nextInStoreEan: () => '200000000' + String(++i).padStart(4, '0'), detect: () => 'imported', isValidEan13: () => false }; })(),
  fetch: () => Promise.reject(new Error('offline')), CustomEvent: class { constructor(type, o) { this.type = type; this.detail = (o || {}).detail; } },
};
win.window = win;
const ctx = vm.createContext(win); ctx.globalThis = win;
process.on('unhandledRejection', () => {});
for (const rel of ['assets/boutique-catalog-till.js', 'assets/boutique-catalog.js']) new vm.Script(fs.readFileSync(path.join(ROOT, rel), 'utf8'), { filename: rel }).runInContext(ctx);
const CAT = win.KiwiBoutiqueCatalog;
const made = (name, kind, list) => { const p = CAT.addProduct({ name, priceMAD: 100, kind }); list.forEach(([size, colorId, stock, colorLabel, colorHex]) => CAT.ensureVariant({ productId: p.id, colorId, size, stock, colorLabel, colorHex })); return p.id; };
const shown = (pid, more) => plain(S.rows(CAT, pid, more).map((r) => r.size + (r.multi ? '·' + ((r.variant || r).colorLabel || '') : '') + (r.variant ? '' : '?')));

console.log('■ les lignes de l’écran');
test('un vêtement en 36 à 42 montre ses tailles, sans XXS à XXL', () => {
  assert.deepEqual(shown(made('Robe chiffres', 'taille', [['42', 'bleu', 1], ['36', 'bleu', 2], ['40', 'bleu', 0], ['38', 'bleu', 3]])), ['36', '38', '40', '42']);
});
test('un vêtement en lettres garde la grille, à compléter', () => {
  assert.deepEqual(shown(made('Robe lettres', 'taille', [['M', 'bleu', 1], ['3XL', 'bleu', 1]])), ['XXS?', 'XS?', 'S?', 'M', 'L?', 'XL?', 'XXL?', '3XL']);
});
test('sans taille encore, ou en taille unique, la grille est proposée', () => {
  assert.deepEqual(shown(made('Robe neuve', 'taille', [])).length, 7);
  assert.deepEqual(shown(made('Robe TU', 'taille', [['TU', 'bleu', 1]])).slice(0, 3), ['TU', 'XXS?', 'XS?']);
});
test('une chaussure garde ses pointures, 46 se range après 45', () => {
  assert.deepEqual(shown(made('Babouche', 'pointure', [['46', 'noir', 1], ['37,5', 'noir', 1], ['41', 'noir', 1]])), ['36?', '37?', '37,5', '38?', '39?', '40?', '41', '42?', '43?', '44?', '45?', '46']);
});
test('une taille ajoutée à la main se range à sa place', () => {
  assert.deepEqual(shown(made('Robe ajout', 'taille', [['36', 'bleu', 1], ['38', 'bleu', 1]]), ['44', '34']), ['34?', '36', '38', '44?']);
});
test('deux couleurs : pas de ligne vide, et la taille ajoutée arrive dans chacune', () => {
  const pid = made('Abaya deux couleurs', 'taille', [['S', 'noir', 1, 'Noir', '#111111'], ['M', 'noir', 1, 'Noir', '#111111'], ['S', 'beige', 1, 'Beige', '#D8C3A5']]);
  const names = CAT.getProduct(pid).variants.map((v) => v.colorLabel);
  assert.deepEqual([shown(pid).length, shown(pid, ['3XL']).slice(-2)], [3, [`3XL·${names[0]}?`, `3XL·${names[2]}?`]]);
  const r = S.rows(CAT, pid, ['3XL']).slice(-1)[0];
  assert.deepEqual([r.colorId, r.colorHex], ['beige', CAT.getProduct(pid).variants[2].colorHex]);
});

console.log('■ ailleurs');
test('à la vente et sur les étiquettes, la taille ajoutée après coup est à sa place', () => {
  const pid = made('Robe vente', 'taille', [['S', 'bleu', 1], ['L', 'bleu', 1], ['37,5', 'bleu', 1], ['38', 'bleu', 1], ['XS', 'bleu', 1], ['37', 'bleu', 1]]);
  const till = CAT.compat().P[pid], want = ['XS', 'S', 'L', '37', '37,5', '38'];
  win.KiwiBoutiqueCatalog = CAT; globalThis.window = win;
  try { assert.deepEqual([plain(till.sizeList), plain(S.colourOrder(CAT.getProduct(pid).variants, 'taille').map((v) => v.size))], [want, want]); } finally { delete globalThis.window; }
});

console.log('■ ce qu’on tape');
test('une ou plusieurs tailles, en majuscules quand ce sont des lettres', () => {
  const cases = { '3xl': ['3XL'], '38, 40, 42': ['38', '40', '42'], '38 40 42': ['38', '40', '42'], 's m 3xl': ['S', 'M', '3XL'], '6 ans': ['6 ans'], '6 ans, 8 ans': ['6 ans', '8 ans'],
    '38؛40، 42': ['38', '40', '42'], ' Standard ': ['Standard'], 'tu': ['TU'], ',': [], '': [], 'très très longue taille': ['très très lo'] };
  assert.deepEqual(Object.fromEntries(Object.keys(cases).map((k) => [k, S.sizesTyped(k)])), cases);
});

console.log(`\nboutique-own-sizes-test : ${n} réussis, ${bad} en échec`);
process.exit(bad ? 1 : 0);
