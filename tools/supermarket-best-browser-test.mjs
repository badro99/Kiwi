#!/usr/bin/env node
/* Kiwi · la caisse d'un supermarché montre d'abord ce qui se vend.
 *
 * Guelmim, 1er janvier 2027 : son pain, sa baguette et ses œufs n'ont pas de code-barres. Le caissier les
 * cherchait à la main (« 100… ») dans 4 953 articles, et « Meilleures ventes » attendait une semaine de ventes. */
import assert from 'node:assert/strict';
import { openShop, sleep } from './shop-world.mjs';

const SHOT = process.env.SHOT || '';
const shop = await openShop({ type: 'epicerie', plan: 'ultra', name: 'supermarket-best' }), { S } = shop;
const at = Date.now() - 9e8, products = [], variants = [];
[['Ail en poudre', 12], ['PAIN', 2.5, '1000'], ['BAGUETTE', 2, '1001'], ['PAIN SEMOULE', 1.5, '1002'], ['PAIN PETIT', 1, '1003'], ['Biscotte', 9], ['OUEF', 1.5, '3000'], ['Zaalouk', 15], ['HALWA 1dhs', 1], ['Brika', 1.5], ['BOUTA HDID KBIRA', 55, '2002'], ['BOUTA SRIRA', 15, '2004'], ['PONGE GRAND', 2], ['FROMAGE PIES', 1, '1007'], ['OUEF BALDI', 2.5, '3001'], ['CARTES RONDA', 2]].forEach(([name, priceMAD, code], n) => {
  products.push({ id: 'p' + n, name, categoryId: 'c0', priceMAD, cost: 1, kind: 'tu', createdAt: at, metaAt: at });
  variants.push({ id: 'v' + n, productId: 'p' + n, colorId: 'unique', colorFamily: 'unique', size: 'TU', stock: n === 2 ? 0 : 30, base: n === 2 ? 0 : 30, baseAt: at, metaAt: at, barcodes: code ? [{ code, type: 'imported', primary: true, at }] : [] });
});
shop.db.prepare('UPDATE catalogs SET data = ? WHERE merchant = ?').run(JSON.stringify({ v: 1, categories: [{ id: 'c0', name: 'Épicerie', order: 0, color: '#0B6E4F', metaAt: at }], products, variants, seq: 20, removed: {}, moves: [] }), shop.merchant);
/* Une seule matinée de ventes. */
const add = shop.db.prepare('INSERT INTO sales (id, merchant, amount, amount_cents, method, ts, lines, channel) VALUES (?, ?, 2, 200, \'cash\', ?, ?, \'counter\')');
[['p2', 26], ['p3', 8], ['p6', 7], ['p1', 3], ['p4', 2], ['p8', 2], ['p9', 1], ['p10', 1]].forEach(([i, q], n) => add.run('best' + n, shop.merchant, Date.now() - 36e5, JSON.stringify([{ n: i, q, t: 2, i }])));

try {
  await S.run('a new supermarket finds its best sellers first', async (t) => {
    const d = await shop.till(t), p = d.page;
    await p.waitForFunction(() => window.KiwiBoutiqueCatalog?.listProducts({}).length >= 8, { timeout: 30000 });
    await d.hit('^Ouvrir la caisse$'); await d.keys('300'); await d.hit('.', { sel: '[data-w=commit]' }); await sleep(2000);
    const cards = () => p.$$eval('#bq-gridwrap [data-bq-item] .bq-card-name', (l) => l.map((x) => x.textContent));
    t.step('the till opens on them, sold out bread included');
    await p.waitForSelector('#bq-cats .is-best.on', { timeout: 15000 }); await sleep(600); if (SHOT) await p.screenshot({ path: SHOT + '/best.png' });
    assert.deepEqual((await cards()).slice(0, 4), ['BAGUETTE', 'PAIN SEMOULE', 'OUEF', 'PAIN']); assert.equal((await cards()).length, 8);
    t.step('what has no barcode shows its own picture, the semolina bread a bread');
    const art = () => p.$$eval('#bq-gridwrap [data-bq-item]', (l) => Object.fromEntries(l.map((x) => [x.querySelector('.bq-card-name').textContent, (x.querySelector('img')?.src || '').replace(/^.*\/|\?.*$/g, '')])));
    await p.waitForFunction(() => /n-pain-semoule/.test(document.querySelector('#bq-gridwrap')?.innerHTML || ''), { timeout: 10000 });
    const a = await art(); assert.equal(a['PAIN SEMOULE'], 'n-pain-semoule.webp'); assert.equal(a.OUEF, 'n-oeuf.webp'); assert.equal(a.Brika, 'n-briquet.webp');
    t.step('« Tous » keeps them first too');
    await p.click('#bq-cats [data-bq-cat="tous"]'); await sleep(500);
    assert.deepEqual((await cards()).slice(0, 4), ['BAGUETTE', 'PAIN SEMOULE', 'OUEF', 'PAIN']); assert.equal((await cards()).length, products.length);
    await sleep(600); if (SHOT) await p.screenshot({ path: SHOT + '/tous.png' });
    t.step('the search follows the sales, and an exact code stays first');
    await p.click('input[placeholder="Rechercher un article"]'); await p.keyboard.type('100', { delay: 120 }); await sleep(700); if (SHOT) await p.screenshot({ path: SHOT + '/search.png' });
    assert.match(await p.evaluate(() => { const out = []; const walk = (r) => r.querySelectorAll('*').forEach((x) => { if (x.shadowRoot) walk(x.shadowRoot); if (x.tagName === 'IMG' && !x.closest('#bq-gridwrap')) out.push(x.src); }); walk(document); return out.join(' '); }), /n-pain-semoule\.webp.*n-pain-petit\.webp/, 'the list shows the same pictures as the grid');
    const names = ['PAIN', 'BAGUETTE', 'PAIN SEMOULE', 'PAIN PETIT'];
    const list = await p.evaluate((known) => { const seen = []; const walk = (r) => r.querySelectorAll('*').forEach((e) => { if (e.shadowRoot) walk(e.shadowRoot); if (!e.children.length && known.includes(e.textContent.trim()) && !e.closest('#bq-gridwrap') && e.getBoundingClientRect().height) seen.push([e.getBoundingClientRect().top, e.textContent.trim()]); }); walk(document); return seen.sort((a, b) => a[0] - b[0]).map((x) => x[1]); }, names);
    assert.deepEqual(list, ['BAGUETTE', 'PAIN SEMOULE', 'PAIN', 'PAIN PETIT']);
    assert.deepEqual(d.errors, []);
  });
} finally { await shop.stop(); await S.finish(); }
