#!/usr/bin/env node
/* Kiwi · l'inventaire physique d'un supermarché, à la caisse.
 *
 * Guelmim, 1er janvier 2027 : des Pringles sur un cintre, « Sans couleur · TU » sous chaque nom,
 * et un brouillon « sauvé à 10:19 » quand la caisse disait 09:19. L'écran de comptage dessinait
 * les articles d'un supermarché comme ceux d'une boutique. C'est l'écran d'un caissier : qui a
 * droit à l'inventaire reçoit le comptage du supermarché (assets/market-stock.js). */
import assert from 'node:assert/strict';
import { openShop, sleep } from './shop-world.mjs';

const SHOT = process.env.SHOT || '';
const shop = await openShop({ type: 'epicerie', plan: 'ultra', name: 'supermarket-count' }), { S } = shop;
const at = Date.now() - 9e8, products = [], variants = [];
['Pringles Paprika 165g', 'Pringles Hot & Spicy 165g', 'Tomates', 'Lait entier 1L', 'Xqz 12'].forEach((name, n) => {
  products.push({ id: 'p' + n, name, categoryId: 'c0', priceMAD: 20 + n, cost: 15, kind: 'tu', createdAt: at, metaAt: at });
  variants.push({ id: 'v' + n, productId: 'p' + n, colorId: 'unique', colorFamily: 'unique', size: 'TU', stock: 9, base: 9, baseAt: at, metaAt: at, barcodes: [{ code: String(5053990100000 + n), type: 'ean13', primary: true, at }] });
});
/* Une vraie couleur et une vraie taille se lisent toujours. */
products.push({ id: 'p9', name: 'Tablier', categoryId: 'c0', priceMAD: 90, cost: 40, kind: 'taille', createdAt: at, metaAt: at });
variants.push({ id: 'v9', productId: 'p9', colorId: 'noir', colorFamily: 'noir', size: 'M', stock: 2, base: 2, baseAt: at, metaAt: at, barcodes: [] });
shop.db.prepare('UPDATE catalogs SET data = ? WHERE merchant = ?').run(JSON.stringify({ v: 1, categories: [{ id: 'c0', name: 'Épicerie', order: 0, color: '#0B6E4F', metaAt: at }], products, variants, seq: 20, removed: {}, moves: [] }), shop.merchant);

try {
  await S.run('a supermarket counts its shelves with its own pictures and words', async (t) => {
    const d = await shop.till(t), p = d.page;
    await p.waitForFunction(() => window.KiwiPosInventoryCount && window.KiwiBoutiqueCatalog?.listProducts({}).length >= 6, { timeout: 30000 });
    await d.hit('^Ouvrir la caisse$'); await d.keys('300'); await d.hit('.', { sel: '[data-w=commit]' }); await sleep(1500); await d.hit('.', { sel: '[data-id=inventaire]' }); await sleep(900);
    /* L'appareil avance d'une heure sur le magasin, comme Chrome 109 au Maroc. */
    await p.evaluate(() => { const D = window.KiwiDayReport, real = D.wall; D.wall = (x) => new Date(+real(x) - 3600000); });
    await p.evaluate(() => window.KiwiPosInventoryCount.open({ engine: 'boutique' }));
    await p.waitForSelector('#sk-modal-box .kcnt-card .mk-ini, #sk-modal-box .kcnt-card .mk-pic', { timeout: 20000 }); await sleep(1500);
    const cards = () => p.$$eval('#sk-modal-box .kcnt-card', (l) => l.map((c) => ({ name: c.querySelector('b').textContent, chip: c.querySelector('.kcnt-chip')?.textContent || '', src: c.querySelector('.kcnt-ph img')?.getAttribute('src') || '', ini: c.querySelector('.mk-ini')?.textContent || '' })));
    t.step('no hanger, no size');
    let all = await cards(); if (SHOT) await p.screenshot({ path: SHOT + '/count.png' });
    assert.equal(all.length, 6);
    for (const c of all) { assert.ok(!/cintre|retail-photos|retail-icons/.test(c.src), c.name + ' ' + c.src); assert.ok(c.src || c.ini, c.name + ' has a picture or its initials'); }
    assert.deepEqual(all.filter((c) => c.chip).map((c) => [c.name, c.chip.toLowerCase()]), [['Tablier', 'noir · m']]);
    assert.equal(all.find((c) => c.name.startsWith('Xqz')).ini, 'X1');
    t.step('the draft says the time of the shop');
    await p.evaluate(() => document.querySelector('#sk-modal-box .kcnt-card [data-step="1"]').click()); await p.evaluate(() => document.querySelector('#pos-cnt-save-btn').click()); await sleep(400);
    const said = (await p.$eval('#sk-modal-box .kcnt-prog small', (e) => e.textContent)).match(/(\d\d):(\d\d)/);
    const want = await p.evaluate(() => { const x = window.KiwiDayReport.wall(new Date()); return x.getHours() * 60 + x.getMinutes(); });
    assert.ok(Math.abs(said[1] * 60 + +said[2] - want) <= 1, said[0]);
    t.step('the summary too');
    await p.evaluate(() => document.querySelector('#pos-cnt-review-btn').click()); await sleep(500); if (SHOT) await p.screenshot({ path: SHOT + '/review.png' });
    assert.ok(!/Sans couleur|TU\b/.test(await p.$eval('#sk-modal-box', (e) => e.innerText)));
    assert.equal(await p.$$eval('#sk-modal-box .kcnt-rv-ph img[src*="cintre"]', (l) => l.length), 0);
    assert.deepEqual(d.errors, []);
  });
} finally { await shop.stop(); await S.finish(); }
