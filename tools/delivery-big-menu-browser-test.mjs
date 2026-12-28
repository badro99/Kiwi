#!/usr/bin/env node
/* Une grande carte sur Glovo reste fluide (Jon's Burgers, 28 décembre 2026).
 *
 *   node tools/delivery-big-menu-browser-test.mjs
 *
 * « Il a touché Glovo plusieurs fois, il faut une minute pour entrer, et changer de catégorie prend une éternité. »
 * La caisse demandait le prix Glovo de chaque choix de toute la bibliothèque d'options, pour chaque plat, et chaque
 * question relisait et redécodait tous les prix : 79 976 lectures pour ouvrir Glovo, l'écran figé pendant ce temps.
 * On compte les lectures plutôt que des secondes : le compte est le même sur toute machine. Et les prix restent justes. */
import assert from 'node:assert/strict';
import { openShop, sleep } from './shop-world.mjs';

const w = await openShop({ type: 'restaurant', name: 'delivery-big-menu' });
const at = Date.now(), menu = JSON.parse(w.db.prepare('SELECT data FROM menus WHERE merchant = ?').get(w.merchant).data);
const cats = Array.from({ length: 8 }, (_, i) => ({ id: 'big' + i, name: 'Rayon ' + (i + 1) }));
const group = (id, name, extra) => ({ id, name, kind: 'one', required: false, choices: Array.from({ length: 10 }, (_, k) => ({ id: `${id}_${k}`, name: `${name} ${k + 1}`, price: 5 })), ...extra });
const opts = [...Array.from({ length: 24 }, (_, i) => group('og' + i, 'Sauce ' + (i + 1))),
  { id: 'pk', name: 'Brunch it', pack: true, price: 50, steps: ['st'], choices: [{ id: 'pk_oui', name: 'Brunch it', price: 50 }] },
  group('st', 'Boisson du pack', { packOf: 'pk', required: true })];
const dishes = Array.from({ length: 80 }, (_, i) => ({ id: 'd' + i, name: 'Plat ' + (i + 1), price: 40, catId: 'big' + (i % 8), avail: true, ...(i % 4 ? { opts: ['og' + (i % 24), 'og' + ((i + 7) % 24)] } : {}), ...(i === 1 ? { packs: ['pk'] } : {}) }));
w.db.prepare('UPDATE menus SET data = ? WHERE merchant = ?').run(JSON.stringify({ ...menu, cats: [...(menu.cats || []), ...cats], items: [...menu.items, ...dishes], opts: [...(menu.opts || []), ...opts] }), w.merchant);
w.doc('delivery', { v: 1, platforms: { glovo: { on: true, at }, yassir: { on: true, at } }, house: { on: false, at }, updatedAt: at,
  prices: Object.fromEntries(dishes.map((d) => [d.id, { by: { glovo: 52 }, at }])), choices: { og1_0: { by: { glovo: 9 }, at } } });

const flat = (s) => String(s || '').replace(/[\s\u00a0\u202f\u2066-\u2069]+/g, ' ').trim();
const FEW = 80;   // une poignée par peinture ; il y en avait des dizaines de milliers

try {
  await w.S.run('ouvrir Glovo, changer de rayon, ajouter un plat : les prix sont lus une fois, et justes', async (t) => {
    const d = await w.till(t, 'tablet');
    await d.hit('^Ouvrir la caisse$'); await d.keys('500'); await d.hit('.', { sel: '[data-w=commit]', after: 900 });
    await d.page.evaluate(() => { window.__reads = 0; const get = Storage.prototype.getItem; Storage.prototype.getItem = function (k) { if (/^kiwi:delivery:/.test(k)) window.__reads++; return get.apply(this, arguments); }; });
    const reads = async (what, act) => { await d.page.evaluate(() => { window.__reads = 0; }); await act(); await sleep(1200); const n = await d.page.evaluate(() => window.__reads); assert.ok(n <= FEW, `${what} : ${n} lectures des prix, ${FEW} au plus`); };

    await d.hit('^\\s*Livraison\\s*$', { after: 700 });
    await reads('ouvrir Glovo', () => d.tap('[data-kdl-pick="glovo"]', { after: 900 }));
    const rayon = (n) => d.hit(`^Rayon ${n}\\b`, { sel: 'button,[role=tab],[data-cat]' });
    await reads('changer de rayon', () => rayon(3)); await reads('changer encore de rayon', () => rayon(2));
    assert.match(flat(await d.page.evaluate(() => document.querySelector('k-menu-grid').shadowRoot.querySelector('[data-item="d1"]').innerText)), /52,00/, 'le plat est au prix Glovo');

    t.step('les options du plat : prix Glovo quand le patron en a mis un, celui de la salle sinon, et son pack');
    const asked = await d.page.evaluate(() => { const item = menuItems.find((m) => m.id === 'd1'); const see = (picked) => itemOptGroups(item, picked).map((g) => [g.id, g.choices[0].price]); return [see(), see({ pk: ['pk_oui'] })]; });
    assert.deepEqual(asked[0].map((g) => g[0]), ['og1', 'og8', 'pk']); assert.deepEqual(asked[0].slice(0, 2).map((g) => g[1]), [9, 5]);
    assert.deepEqual(asked[1].map((g) => g[0]), ['og1', 'og8', 'pk', 'st'], 'le pack coché amène son étape');

    t.step('un prix changé se voit tout de suite, même dans le même geste');
    assert.deepEqual(await d.page.evaluate(() => { const D = window.KiwiDelivery, was = D.priceOf('d1', 'glovo'); D.setItemPrices('d1', { glovo: 60 }); return [was, D.priceOf('d1', 'glovo')]; }), [52, 60]);

    await rayon(1); await reads('ajouter un plat', () => d.hit('.', { sel: '.tile[data-item="d0"]' }));
    assert.equal(await d.page.evaluate(() => currentTotal()), 52);
    assert.deepEqual(d.errors, []);
  });
} finally { await w.stop(); }
w.S.finish();
