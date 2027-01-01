#!/usr/bin/env node
/* Kiwi · le tableau de bord sur un petit PC (assets/light-mode.js, assets/inventory-rows.js).
 * Épicerie de Guelmim, 1er janvier 2027 : i3, 4 Go, 4 947 articles. Les halos du tableau de bord
 * prenaient le processeur au repos, et l'inventaire dessinait tous les articles à chaque vente. */
import assert from 'node:assert/strict';
import { openShop, sleep } from './shop-world.mjs';

const shop = await openShop({ type: 'epicerie', plan: 'ultra', name: 'slow-pc-dashboard' }), { S } = shop, N = 1200;
const at = Date.now() - 9e8, products = [], variants = [];
for (let n = 0; n < N; n++) {
  products.push({ id: 'p' + n, name: 'Article ' + String(n).padStart(4, '0'), categoryId: 'c' + (n % 2), priceMAD: 5 + n % 40, cost: 4, kind: 'tu', format: 'piece', createdAt: at, metaAt: at });
  variants.push({ id: 'v' + n, productId: 'p' + n, colorId: 'unique', colorFamily: 'unique', size: 'TU', stock: 9, base: 9, baseAt: at, metaAt: at, barcodes: [{ code: String(6110000000000 + n), type: 'ean13', primary: true, at }] });
}
shop.db.prepare('UPDATE catalogs SET data = ? WHERE merchant = ?').run(JSON.stringify({ v: 1, categories: ['Épicerie', 'Boissons'].map((name, order) => ({ id: 'c' + order, name, order, color: '#0B6E4F', metaAt: at })), products, variants, seq: N + 1, removed: {}, moves: [] }), shop.merchant);

const endless = (p) => p.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && a.effect.getComputedTiming().iterations === Infinity).map((a) => a.animationName));
const lite = (p) => p.evaluate(() => document.documentElement.classList.contains('kiwi-lite'));
const list = (p) => p.$$eval('.bqx-row, .bqx-card', (a) => ({ n: a.length, twice: a.length - new Set(a.map((e) => e.dataset.arg)).size, last: a[a.length - 1]?.getAttribute('aria-label') }));
const down = async (p) => { await p.evaluate(() => { document.querySelector('#bqx-grid').lastElementChild.lastElementChild.scrollIntoView({ block: 'end', behavior: 'instant' }); }); await sleep(350); };
const pc = (p, cores, mem) => p.evaluateOnNewDocument((c, m) => {
  Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => c, configurable: true }); Object.defineProperty(navigator, 'deviceMemory', { get: () => m, configurable: true });
  Object.defineProperty(navigator, 'userAgent', { get: () => 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/141.0.0.0 Safari/537.36', configurable: true });
}, cores, mem);

try {
  await S.run('a small PC gets a calm dashboard, a good one keeps its light', async (t) => {
    const d = await shop.dashboard(t, 'desktop'), { page: p } = d;
    t.step('a good PC keeps every effect');
    await p.evaluate(() => localStorage.setItem('kiwiLite', '0')); await pc(p, 8, 8); await d.open();
    assert.equal(await lite(p), false); assert.ok((await endless(p)).length > 0, 'the living effects still run');
    t.step('4 processors, 4 GB, Windows: calm from the first paint, on every page');
    await p.evaluate(() => localStorage.removeItem('kiwiLite')); await pc(p, 4, 4); await d.open();
    assert.equal(await lite(p), true); assert.deepEqual(await endless(p), []);
    assert.equal(await p.$eval('.topbar', (e) => getComputedStyle(e).backdropFilter), 'none');
    for (const nav of ['reports', 'inventory', 'stock']) { await d.nav(nav); assert.deepEqual(await endless(p), [], nav); }
    assert.deepEqual(d.errors, []);
  });
  await S.run('the inventory draws 80 articles at a time and loses none', async (t) => {
    const d = await shop.dashboard(t, 'desktop', { nav: 'inventory' }), { page: p } = d;
    await d.until(() => document.querySelectorAll('.bqx-row, .bqx-card').length > 0);
    for (const view of ['grid', 'list']) {
      t.step(view); await p.evaluate((v) => document.querySelector(`[data-action="bqx-view"][data-arg="${v}"]`).click(), view); await sleep(300);
      const start = (await list(p)).n; assert.ok(start >= 80 && start <= 240, start + ' drawn on arrival'); await down(p); await down(p);
      const far = await list(p); assert.ok(far.n >= 240, `${far.n} drawn after two scrolls`); assert.equal(far.twice, 0);
      t.step(view + ': a sale keeps the place');
      const y = await p.evaluate(() => document.querySelector('#bqx-grid').getBoundingClientRect().top);
      await p.evaluate(() => { const C = window.KiwiBoutiqueCatalog; C.setStock(C.listVariants('p3')[0].id, 5 + Math.floor(Math.random() * 1000)); }); await sleep(700);
      assert.equal((await list(p)).n, far.n); assert.ok(Math.abs(await p.evaluate(() => document.querySelector('#bqx-grid').getBoundingClientRect().top) - y) < 60, 'the page did not jump');
    }
    t.step('to the very end'); for (let i = 0; i < 20 && (await list(p)).n < N; i++) await down(p);
    assert.deepEqual(await list(p), { n: N, twice: 0, last: 'Article ' + (N - 1) });
    t.step('a search looks in everything and starts again at the top');
    await p.evaluate(() => { const s = document.querySelector('.dash-genpage [data-bqx-search]'); s.value = 'Article 1199'; s.dispatchEvent(new Event('input', { bubbles: true })); }); await sleep(200);
    assert.deepEqual(await list(p), { n: 1, twice: 0, last: 'Article 1199' });
    await p.evaluate(() => { const s = document.querySelector('.dash-genpage [data-bqx-search]'); s.value = ''; s.dispatchEvent(new Event('input', { bubbles: true })); }); await sleep(200);
    assert.ok((await list(p)).n <= 240); assert.deepEqual(d.errors, []);
  });
} finally { await shop.stop(); await S.finish(); }
