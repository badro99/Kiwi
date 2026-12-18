#!/usr/bin/env node
/* ═════════════════════════════════════════════════════════════════════════════
 * Kiwi · GARDE-FOU · la règle des 5 photos (PHOTO_RULE, functions/api/_rules-photos.js)
 * ---------------------------------------------------------------------------
 * Kiwi Commerce promet au commerçant : « créez le produit dans votre
 * inventaire, il apparaît sur votre site ». Sur internet on ne vend pas avec
 * une seule photo, donc un produit en porte jusqu'à 5 (fondateur, 14 déc. 2026) :
 *
 *   · `photo`        la PREMIÈRE, la seule que lisent la caisse, l'inventaire,
 *                    le tableau de bord et Order Pro ;
 *   · `extraPhotos`  les photos 2 à 5, que la boutique en ligne SEULE montre
 *                    (/api/shop/catalog › photos = [photo, ...extraPhotos]).
 *
 * Une photo perdue ne lève RIEN : elle disparaît du site au premier aller-retour
 * entre la caisse, le tableau de bord et le serveur, et personne ne sait
 * pourquoi. Ce test rejoue les VRAIES fonctions des trois endroits qui la
 * portent (le catalogue du navigateur, les deux fusions, le nettoyage du
 * serveur) et la sortie de la boutique en ligne.
 * ═════════════════════════════════════════════════════════════════════════════ */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..');
const require = createRequire(import.meta.url);
const retailSource = require('./pos-retail-test-source.cjs');
let passed = 0;
const check = async (label, fn) => { await fn(); passed++; console.log('  ✓ ' + label); };
const U = (n) => `/api/media/shop/p${n}.jpg`;

/* ── le catalogue du navigateur, chargé comme dans catalog-merge-test.js ── */
function makeWindow() {
  const store = new Map();
  const localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k), get length() { return store.size; }, key: (i) => Array.from(store.keys())[i],
  };
  const el = () => ({ id: '', textContent: '', style: {}, setAttribute() {}, appendChild() {}, querySelector: () => null,
    querySelectorAll: () => [], addEventListener() {}, classList: { add() {}, remove() {} } });
  const doc = { addEventListener() {}, removeEventListener() {}, dispatchEvent: () => true, visibilityState: 'visible',
    readyState: 'complete', getElementById: () => null, createElement: el, querySelector: () => null,
    querySelectorAll: () => [], head: el(), body: el() };
  const win = { localStorage, document: doc, addEventListener() {}, removeEventListener() {},
    KiwiEnv: { isReal: () => false, local: true, hosted: false, demosAllowed: true }, setTimeout, clearTimeout,
    fetch: () => Promise.reject(new Error('hors ligne')),
    CustomEvent: class { constructor(t, o) { this.type = t; this.detail = (o || {}).detail; } }, navigator: { userAgent: 'node' } };
  win.window = win;
  return win;
}
function load(win, file) {
  const helper = fs.readFileSync(path.join(ROOT, 'assets/request-deadline.mjs'), 'utf8').replace('export ', '');
  const src = helper + '\n' + retailSource(fs.readFileSync(path.join(ROOT, file), 'utf8')).replaceAll("import('./request-deadline.mjs')", 'Promise.resolve({deadlineFetch})');
  new Function('window', 'document', 'localStorage', 'setTimeout', 'clearTimeout', 'fetch', 'CustomEvent', 'navigator', 'self', 'console', 'AbortController', src)(
    win, win.document, win.localStorage, win.setTimeout, win.clearTimeout, win.fetch, win.CustomEvent, win.navigator, win, console, AbortController);
}
const win = makeWindow();
// Le paquet de la caisse (parts + shelf) : la règle des photos y voyage, copiée de functions/api/_rules-photos.js.
for (const f of ['assets/barcode.js', 'assets/color-palette.js', 'assets/boutique-catalog-till.js', 'assets/boutique-catalog.js']) load(win, f);
const C = win.KiwiBoutiqueCatalog;
assert.ok(C && C.addProduct && C._merge, 'KiwiBoutiqueCatalog chargé');

await check('5 photos au plus : la 1re dans `photo`, les 4 suivantes dans `extraPhotos`, sans doublon', () => {
  const p = C.addProduct({ name: 'Caftan', priceMAD: 900, photo: U(1), extraPhotos: [U(1), U(2), '', U(3), U(4), U(5), U(6), U(7)] });
  assert.equal(p.photo, U(1));
  assert.deepEqual(p.extraPhotos, [U(2), U(3), U(4), U(5)]);
  assert.deepEqual(C.photosOf(p), [U(1), U(2), U(3), U(4), U(5)]);
  assert.equal(C.MAX_PHOTOS, 5);
});

await check('un produit à une photo ne porte pas de champ `extraPhotos` (catalogues de 3 000 articles)', () => {
  const p = C.addProduct({ name: 'Ceinture', priceMAD: 120, photo: U(9) });
  assert.equal(p.photo, U(9));
  assert.ok(!('extraPhotos' in p));
});

await check('la caisse change la photo : seule la 1re est remplacée, les autres restent pour le site', () => {
  const p = C.addProduct({ name: 'Djellaba', priceMAD: 700, photo: U(1), extraPhotos: [U(2), U(3)] });
  C.updateProduct(p.id, { photo: U(8) });
  const q = C.getProduct(p.id).product;
  assert.equal(q.photo, U(8));
  assert.deepEqual(q.extraPhotos, [U(2), U(3)]);
});

await check('la 1re photo retirée : la suivante devient la photo de la caisse, jamais de galerie sans couverture', () => {
  const p = C.addProduct({ name: 'Babouches', priceMAD: 250, photo: U(1), extraPhotos: [U(2), U(3)] });
  C.updateProduct(p.id, { photo: '' });
  const q = C.getProduct(p.id).product;
  assert.equal(q.photo, U(2));
  assert.deepEqual(q.extraPhotos, [U(3)]);
});

await check('la caisse ne reçoit que la 1re photo (compat())', () => {
  const p = C.addProduct({ name: 'Foulard', priceMAD: 90, photo: U(1), extraPhotos: [U(2)] });
  const item = C.compat().P[p.id];
  assert.ok(item, 'article présent sur la caisse');
  assert.equal(item.photo, U(1));
  assert.ok(!('extraPhotos' in item) && !('photos' in item));
});

/* ── les deux fusions : navigateur et serveur ───────────────────────────── */
const rules = await import(pathToFileURL(path.join(ROOT, 'functions/api/_rules-catalog.js')).href);
const T0 = Date.now() - 3600e3;
const doc = (prod) => ({ v: 1, seq: 0, removed: {}, moves: [], categories: [],
  products: [Object.assign({ id: 'p0', name: 'Kimono', priceMAD: 500, metaAt: T0 }, prod)], variants: [] });
const clone = (x) => JSON.parse(JSON.stringify(x));
for (const [who, merge] of [['navigateur', (a, b) => C._merge(clone(a), clone(b))], ['serveur', (a, b) => rules.mergeDocs(clone(a), clone(b), Date.now()).doc]]) {
  await check(`fusion ${who} : des photos plus récentes arrivent avec la couverture`, () => {
    const mine = doc({ photo: U(1), mediaAt: T0 });
    const theirs = doc({ photo: U(1), extraPhotos: [U(2), U(3)], mediaAt: T0 + 1000 });
    const out = merge(mine, theirs).products[0];
    assert.equal(out.photo, U(1));
    assert.deepEqual(out.extraPhotos, [U(2), U(3)]);
  });
  await check(`fusion ${who} : une copie plus ancienne n'efface pas les photos 2 à 5`, () => {
    const mine = doc({ photo: U(1), extraPhotos: [U(2), U(3)], mediaAt: T0 + 1000 });
    const theirs = doc({ photo: U(1), mediaAt: T0 });
    assert.deepEqual(merge(mine, theirs).products[0].extraPhotos, [U(2), U(3)]);
  });
  await check(`fusion ${who} : des photos retirées plus tard partent partout`, () => {
    const mine = doc({ photo: U(1), extraPhotos: [U(2), U(3)], mediaAt: T0 });
    const theirs = doc({ photo: U(1), mediaAt: T0 + 1000 });
    assert.ok(!('extraPhotos' in merge(mine, theirs).products[0]));
  });
}

/* ── le nettoyage du serveur (POST /api/catalog) ────────────────────────── */
const { __test: server } = await import(pathToFileURL(path.join(ROOT, 'functions/api/catalog.js')).href);
await check('le serveur garde les photos 2 à 5, en coupe au-delà de 5 et fait monter la suivante', () => {
  const kept = server.sanitize(doc({ photo: U(1), extraPhotos: [U(2), U(3), U(4), U(5), U(6)] })).products[0];
  assert.equal(kept.photo, U(1));
  assert.deepEqual(kept.extraPhotos, [U(2), U(3), U(4), U(5)]);
  const promoted = server.sanitize(doc({ photo: '', extraPhotos: [U(2), U(3)] })).products[0];
  assert.equal(promoted.photo, U(2));
  assert.deepEqual(promoted.extraPhotos, [U(3)]);
  assert.ok(!('extraPhotos' in server.sanitize(doc({ photo: U(1) })).products[0]));
});

/* ── la boutique en ligne : le seul lecteur des photos 2 à 5 ────────────── */
const { liveShop } = await import(pathToFileURL(path.join(ROOT, 'functions/api/shop/catalog.js')).href);
await check('/api/shop/catalog envoie `photos` (couverture d’abord, 5 au plus) et garde `photo`', () => {
  const cat = server.sanitize(doc({ photo: U(1), extraPhotos: [U(2), U(3)] }));
  const p = liveShop(cat, null, null).products[0];
  assert.equal(p.photo, U(1));
  assert.deepEqual(p.photos, [U(1), U(2), U(3)]);
  const one = liveShop(server.sanitize(doc({ photo: U(1) })), null, null).products[0];
  assert.deepEqual(one.photos, [U(1)]);
  const none = liveShop(server.sanitize(doc({})), null, null).products[0];
  assert.deepEqual(none.photos, []);
});

/* ── la fiche produit du tableau de bord ────────────────────────────────── */
/* Le vrai module de la fiche, monté sur un DOM réduit à ce qu'il touche. */
const { mountMedia, shopOn } = await import(pathToFileURL(path.join(ROOT, 'assets/pages-pro/product-media.js')).href);
function fakeEl() {
  const on = {};
  return { on, dataset: {}, style: {}, hidden: true, innerHTML: '', textContent: '', classList: { add() {}, remove() {}, toggle() {} },
    addEventListener: (type, fn) => { on[type] = fn; }, appendChild() {}, querySelector: () => null, querySelectorAll: () => [], focus() {}, click() {} };
}
async function sheetOf(features, extra = {}) {
  const parts = {}, crops = [], sent = [];
  globalThis.document = { getElementById: () => null, createElement: fakeEl, head: fakeEl() };
  globalThis.window = { KiwiConfig: { features }, KiwiOrderPro: { uploadMedia: async (file) => { sent.push(file); return { ok: true, url: U(7) }; } } };
  const form = { isConnected: true, querySelector: (sel) => (parts[sel] = parts[sel] || fakeEl()) };
  const media = mountMedia(form, { photo: U(1), extraPhotos: [U(2), U(3)] }, { lang: 'fr', orderPro: () => false, tillReads: () => true, onPaint() {},
    editor: async () => ({ editPhoto: async (job) => { crops.push(job); return { file: { name: 'crop.jpg' } }; } }), ...extra });
  media.paint();
  return { media, crops, sent, sec: parts['[data-bqx-shop-photos]'], acts: parts['[data-bqx-photo-acts]'] };
}

await check('la fiche n’offre 5 photos qu’avec la boutique en ligne et n’efface rien sans elle', async () => {
  const sheet = fs.readFileSync(path.join(ROOT, 'assets/pages-pro-boutique.js'), 'utf8');
  assert.match(sheet, /data-bqx-shop-photos hidden/, 'la section est cachée tant que le module ne l’ouvre pas');
  const off = await sheetOf(undefined), on = await sheetOf({ commerce: true });
  assert.equal(off.sec.hidden, true, 'sans boutique en ligne la section reste cachée');
  assert.equal(off.sec.innerHTML, '', 'et vide : ni vignette ni éditeur');
  assert.equal(off.media.value().extraPhotos, undefined, 'sans elle `undefined`, celles déjà posées restent');
  assert.equal(on.sec.hidden, false, 'avec elle, la section s’ouvre');
  assert.deepEqual(on.media.value(), { photo: U(1), video: '', extraPhotos: [U(2), U(3)] }, 'les photos 2 à 5 partent avec la boutique en ligne');
  assert.equal((sheet.match(/\.\.\.\(_bqxMedia \? _bqxMedia\.value\(\) : \{\}\)/g) || []).length, 2, 'création ET modification enregistrent la photo par le module');
});

await check('le seul interrupteur est « Boutique en ligne » de God mode (features.commerce), éteint par défaut', () => {
  /* Fondateur, 14 déc. 2026 : « only available when the God mode online store
     toggle is enabled ». La fiche lit features.commerce ; c'est la clé que God
     mode écrit, celle que le serveur de la boutique lit, et un nouvel
     établissement naît sans elle. Renommer l'une sans l'autre casse ce test. */
  const kit = fs.readFileSync(path.join(ROOT, 'assets/admin/console-kit.js'), 'utf8');
  const shopLib = fs.readFileSync(path.join(ROOT, 'functions/api/shop/_lib.js'), 'utf8');
  const config = fs.readFileSync(path.join(ROOT, 'functions/api/config.js'), 'utf8');
  assert.match(kit, /\{ key:'commerce', label:'Boutique en ligne', off:true,/, 'le module de God mode');
  assert.match(shopLib, /\.commerce === true/, 'la boutique en ligne côté serveur');
  assert.match(config, /NEW_STORE_FEATURES = \{[\s\S]*?commerce: false,/, 'un nouvel établissement naît éteint');
  for (const features of [undefined, {}, { commerce: false }, { commerce: 'true' }, { commerce: 1 }]) {
    globalThis.window = { KiwiConfig: { features } };
    assert.equal(shopOn(), false, 'comparaison stricte : ' + JSON.stringify(features));
  }
  globalThis.window = { KiwiConfig: { features: { commerce: true } } };
  assert.equal(shopOn(), true, 'allumé par God mode seulement');
});

await check('l’éditeur de photo ne sert que la boutique en ligne et rend un nouveau fichier', async () => {
  const editor = fs.readFileSync(path.join(ROOT, 'assets/pages-pro/photo-editor.js'), 'utf8');
  /* L'éditeur ne s'ouvre que depuis la section du site, jamais depuis le bloc de la caisse. */
  const off = await sheetOf({ commerce: false });
  assert.equal(off.sec.on.click, undefined, 'sans boutique en ligne, aucun geste ne mène à l’éditeur');
  assert.ok(!off.acts.innerHTML.includes('data-bqx-sp-edit'), 'ni dans le bloc de la caisse');
  /* Le recadrage remplace la photo à sa place : la principale reste la principale. */
  const on = await sheetOf({ commerce: true });
  assert.ok(on.sec.innerHTML.includes('data-bqx-sp-edit="1"'), 'chaque vignette a son bouton');
  on.sec.on.click({ target: { closest: (sel) => (sel === '[data-bqx-sp-edit]' ? { dataset: { bqxSpEdit: '1' } } : null) } });
  for (let i = 0; i < 20 && !on.sent.length; i++) await new Promise((r) => setImmediate(r));
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(on.crops, [{ src: U(2), lang: 'fr' }], 'un seul éditeur, sur la photo touchée');
  assert.deepEqual(on.media.value(), { photo: U(1), video: '', extraPhotos: [U(7), U(3)] }, 'la 2e photo remplacée à sa place');
  /* Cinq formats, Original d'abord ; un JPEG d'au plus 2048 px, sur fond blanc. */
  assert.match(editor, /\['orig', 0, 'original', ''\], \['1:1', 1,/);
  assert.match(editor, /const MAX_OUT = 2048/);
  assert.match(editor, /new File\(\[blob\], `photo-\$\{Date\.now\(\)\}\.jpg`, \{ type: 'image\/jpeg' \}\)/);
});

await check('les deux copies de la fusion et le paquet de la caisse portent la règle', () => {
  for (const f of ['assets/boutique-catalog-parts.js', 'assets/boutique-catalog-till.js', 'functions/api/_rules-catalog.js']) {
    const s = fs.readFileSync(path.join(ROOT, f), 'utf8');
    assert.ok(s.includes('extraOf(kept) !== extraOf(e)') && s.includes('kept.extraPhotos = e.extraPhotos.slice(0, 4)'), f);
  }
});

console.log(`product-photos-test: ${passed} checks passed`);
