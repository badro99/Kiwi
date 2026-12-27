#!/usr/bin/env node
/* Kiwi Commerce · un site sur mesure relié pièce par pièce à la caisse.
 *
 *   functions/api/shop/_links.js     le document `weblinks` et sa lecture
 *   functions/api/shop/catalog.js    liveShop : seules les pièces reliées partent
 *   functions/api/shop/_lib.js       checkLines : seules elles se commandent, par lots entiers
 *   functions/api/shop/_settings.js  le tarif local (Tanger 20, ailleurs 35)
 *
 * Sans aucun lien, rien ne change pour les boutiques Kiwi Commerce classiques. */
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { cleanWebLinks, resolveLinks, MAX_LOT } from '../functions/api/shop/_links.js';
import { liveShop } from '../functions/api/shop/catalog.js';
import { checkLines } from '../functions/api/shop/_lib.js';
import { cleanStorefront, deliveryFor } from '../functions/api/shop/_settings.js';

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log('  ✓ ' + name); };

const catalog = {
  categories: [{ id: 'c1', name: 'Art de table' }],
  products: [
    { id: 'p-pot', name: 'POT CORAIL 3341-BL', priceMAD: 450, photo: '/api/media/vogue/pot.jpg' },
    { id: 'p-verre', name: 'VERRE BOHEMIA 22CL', priceMAD: 60, photo: '/api/media/vogue/verre.jpg' },
    { id: 'p-nophoto', name: 'ASSIETTE KARACA', priceMAD: 120, photo: '' },
    { id: 'p-off', name: 'VASE GALET', priceMAD: 300, photo: '/api/media/vogue/vase.jpg', online: false },
    { id: 'p-two', name: 'BOUGIE BAOBAB', priceMAD: 900, photo: '/api/media/vogue/b.jpg' },
    { id: 'p-free', name: 'NON RELIÉ', priceMAD: 10, photo: '/api/media/vogue/x.jpg' },
  ],
  variants: [
    { id: 'v-pot', productId: 'p-pot', size: 'TU', stock: 2 },
    { id: 'v-verre', productId: 'p-verre', size: 'TU', stock: 30 },
    { id: 'v-nophoto', productId: 'p-nophoto', size: 'TU', stock: 5 },
    { id: 'v-off', productId: 'p-off', size: 'TU', stock: 5 },
    { id: 'v-two-a', productId: 'p-two', size: 'S', stock: 1 },
    { id: 'v-two-b', productId: 'p-two', size: 'L', stock: 0 },
    { id: 'v-free', productId: 'p-free', size: 'TU', stock: 9 },
  ],
};

ok('cleanWebLinks keeps only well-formed links, lots bounded, « pas en caisse » kept', () => {
  const d = cleanWebLinks({
    site: 'https://badro99.github.io/vogue-home', extra: 1,
    links: {
      'pot-corail-marine': { p: 'p-pot', n: 0 }, 'set-6-verres': { p: 'p-verre', n: 6 }, 'trop': { p: 'p-verre', n: 99 },
      'introuvable': { x: true }, 'Bad Slug': { p: 'p-pot' }, 'vide': { p: '' }, 'bougie-l': { p: 'p-two', v: 'v-two-b', junk: 'y' },
    },
  }, 5);
  assert.equal(d.site, 'https://badro99.github.io/vogue-home/');
  assert.deepEqual(Object.keys(d).sort(), ['links', 'site', 'updatedTs']);
  assert.deepEqual(d.links['pot-corail-marine'], { p: 'p-pot', v: '', n: 1 });
  assert.equal(d.links['set-6-verres'].n, 6);
  assert.equal(d.links.trop.n, MAX_LOT);
  assert.deepEqual(d.links.introuvable, { x: true });
  assert.ok(!('Bad Slug' in d.links) && !('vide' in d.links));
  assert.deepEqual(d.links['bougie-l'], { p: 'p-two', v: 'v-two-b', n: 1 });
  assert.equal(cleanWebLinks({ site: 'javascript:alert(1)' }).site, '');
  assert.equal(cleanWebLinks({ site: 'http://evil.example/' }).site, '');
  assert.equal(cleanWebLinks({ site: 'http://localhost:8836/vogue-home/' }).site, 'http://localhost:8836/vogue-home/');
});

const doc = cleanWebLinks({ links: {
  'pot-corail-marine': { p: 'p-pot' }, 'set-6-verres': { p: 'p-verre', n: 6 }, 'assiette': { p: 'p-nophoto' },
  'vase': { p: 'p-off' }, 'bougie-ambigue': { p: 'p-two' }, 'bougie-s': { p: 'p-two', v: 'v-two-a' }, 'fantome': { p: 'p-gone' }, 'ailleurs': { x: true },
} });
const links = resolveLinks(catalog, doc);

ok('resolveLinks: a link needs a live product WITH a photo and one clear variant', () => {
  assert.deepEqual(links.map((l) => l.slug).sort(), ['bougie-s', 'pot-corail-marine', 'set-6-verres']);
  assert.equal(links.find((l) => l.slug === 'set-6-verres').n, 6);
  assert.equal(resolveLinks(catalog, cleanWebLinks({ links: { a: { x: true } } })), null, 'no real link → classic shop');
  assert.equal(resolveLinks(catalog, null), null);
});

ok('liveShop sends only the linked pieces and the link table', () => {
  const shop = liveShop(catalog, null, links);
  assert.deepEqual(shop.products.map((p) => p.id).sort(), ['p-pot', 'p-two', 'p-verre']);
  assert.deepEqual(shop.variants.map((v) => v.id).sort(), ['v-pot', 'v-two-a', 'v-verre'], 'the unlinked size L stays off');
  assert.deepEqual(shop.links.find((l) => l.slug === 'pot-corail-marine'), { slug: 'pot-corail-marine', productId: 'p-pot', variantId: 'v-pot', n: 1 });
  assert.equal(shop.variants.find((v) => v.id === 'v-pot').stock, 2);
});

ok('liveShop without links is unchanged (whole catalogue, no link table)', () => {
  const shop = liveShop(catalog, null, null);
  assert.equal(shop.products.length, 6);
  assert.ok(!('links' in shop));
  const big = { products: Array.from({ length: 3039 }, (_, i) => ({ id: 'p' + i, name: 'P' + i, priceMAD: 1, photo: '/api/media/a/b.jpg' })), variants: [] };
  assert.equal(liveShop(big, null, null).products.length, 1000);
  const deep = [{ slug: 'x', productId: 'p2999', variantId: 'v', n: 1 }];
  assert.deepEqual(liveShop(big, null, deep).products.map((p) => p.id), ['p2999'], 'a linked piece past the first 1000 still goes');
});

ok('checkLines: linked pieces only, whole lots only, prices from the till', () => {
  assert.equal(checkLines(catalog, [{ variantId: 'v-free', quantity: 1, unitCents: 1000 }], links).error, 'unknown-variant');
  assert.equal(checkLines(catalog, [{ variantId: 'v-free', quantity: 1, unitCents: 1000 }], null).error, undefined, 'classic shop still sells it');
  const two = checkLines(catalog, [{ variantId: 'v-verre', quantity: 12, unitCents: 6000 }], links);
  assert.equal(two.error, undefined);
  assert.equal(two.subtotalCents, 72000);
  assert.equal(checkLines(catalog, [{ variantId: 'v-verre', quantity: 7, unitCents: 6000 }], links).error, 'bad-line', 'not a whole lot');
  assert.equal(checkLines(catalog, [{ variantId: 'v-verre', quantity: 66, unitCents: 6000 }], links).error, 'bad-line', 'over 10 lots');
  assert.equal(checkLines(catalog, [{ variantId: 'v-pot', quantity: 1, unitCents: 40000 }], links).error, 'price-changed');
  assert.equal(checkLines(catalog, [{ variantId: 'v-pot', quantity: 1, unitCents: 45000 }], links).subtotalCents, 45000);
});

ok('the local delivery fee: Tanger 20, elsewhere 35, chosen by Kiwi from the city', () => {
  const s = cleanStorefront({ shipping: { feeMAD: 35, freeFromMAD: null, localFeeMAD: 20, localCities: 'Tanger, tanger ; Tangier' } }, 1);
  assert.deepEqual(s.shipping, { feeMAD: 35, freeFromMAD: null, localFeeMAD: 20, localCities: ['Tanger', 'Tangier'] });
  assert.equal(deliveryFor(s, 'TANGER', 45000), 2000);
  assert.equal(deliveryFor(s, ' tangér ', 45000), 2000);
  assert.equal(deliveryFor(s, 'Casablanca', 45000), 3500);
  const free = cleanStorefront({ shipping: { feeMAD: 35, freeFromMAD: 2000, localFeeMAD: 20, localCities: ['Tanger'] } }, 1);
  assert.equal(deliveryFor(free, 'Rabat', 200000), 0);
  const classic = cleanStorefront({ shipping: { feeMAD: 19, freeFromMAD: 500 } }, 1);
  assert.equal(classic.shipping.localFeeMAD, null);
  assert.equal(deliveryFor(classic, 'Tanger', 1000), null, 'no local fee → the storefront decides, as before');
});

/* 27 déc. 2026 : l'onglet proposait le site de Vogue Home à toutes les boutiques,
   et Santos l'a enregistré comme le sien. */
const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
ok('l’onglet Relier n’existe que pour la boutique dont le site est sur mesure', () => {
  const orders = read('assets/pages-pro/boutique-web-orders.js');
  const table = /const CUSTOM_SITES = (\{[^}]*\});/.exec(orders);
  assert.deepEqual(Object.keys(vm.runInNewContext('(' + table[1] + ')')), ['la-maison-en-vogue']);
  assert.match(orders, /\$\{customSite\(\) \? tab\('link'/);
  assert.match(orders, /if \(state\.tab === 'link' && !customSite\(\)\) state\.tab = 'overview';/);
  assert.doesNotMatch(read('assets/pages-pro/boutique-web-link.js'), /https:\/\/badro99/);
});
ok('changer d’établissement ne garde ni le site ni les liens du précédent', () => {
  const node = () => ({ style: {}, textContent: '', setAttribute() {}, appendChild() {} });
  const window = { Kiwi: { toast() {} } };
  vm.runInNewContext(read('assets/pages-pro/boutique-web-link.js'), { window, URL, console, setTimeout, fetch: () => new Promise(() => {}),
    document: { getElementById: () => null, createElement: node, head: node(), querySelector: () => null, querySelectorAll: () => [], addEventListener() {} } });
  const WL = window.KiwiWebLink;
  WL.body({ slug: 'la-maison-en-vogue', site: 'https://a.example/', render() {} });
  Object.assign(WL._state, { loading: false, loaded: true, site: 'https://a.example/', links: { pot: { p: 'x' } }, rev: 7, pieces: [{ slug: 'pot', name: 'Pot' }] });
  WL.body({ slug: 'autre', site: '', render() {} });
  assert.equal(WL._state.site, ''); assert.equal(WL._state.rev, 0);
  assert.equal(Object.keys(WL._state.links).length, 0); assert.equal(WL._state.pieces.length, 0);
});

console.log(`web-links-test: ${n} checks passed`);
