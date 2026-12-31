#!/usr/bin/env node
// Price lists, on the drawn screens. The sample shop has no server: the page stopped at « unavailable », and behind that
// dead end stood a window nobody had drawn and a column that said a margin where it promised a price. The sample now
// answers by the server's own rules (assets/price-lists-demo.js, against functions/api/_price-lists.js), and everything
// one can do on the page is done here: read, change a price, work the list out again, create one, remove it.
import assert from 'node:assert/strict';
import { harness, sleep } from './surface-matrix-lib.mjs';
import { openStore } from './page-template-lib.mjs';
import { derivePrice } from '../functions/api/_price-lists.js';

const h = await harness('sky-prices');
try {
  await h.S.run('price lists: each figure in its column, and nothing leads to « not built »', async (t) => {
    const { ctx, page } = await openStore(h, 'boutique', { size: 'wide', data: { storage: { kiwiSky: '1', kiwiDemos: '1' } } }); t.defer(() => ctx.close()); t.watch(page);
    await page.waitForFunction(() => window.KiwiSkyHome && window.KiwiSkyHome.up, { timeout: 25000 }); await sleep(900);
    const says = (re, what) => page.waitForFunction((s) => new RegExp(s).test(((document.querySelector('.pp') || document.querySelector('.sk-own.is[data-own]') || {}).innerText || '').replace(/\s+/g, ' ')), { timeout: 8000 }, re).catch(() => assert.fail(what));
    const press = async (label, where = '.sk-own.is') => { const ok = await page.evaluate((l, w) => { const L = [...document.querySelectorAll(w)].pop(), b = L && [...L.querySelectorAll('button')].find((x) => x.checkVisibility() && x.innerText.replace(/\s+/g, ' ').trim() === l); if (b) b.click(); return !!b; }, label, where); assert.ok(ok, `« ${label} » is there`); await sleep(500); };
    const drawn = async (what) => assert.deepEqual(await page.evaluate(() => [document.documentElement.dataset.sky === 'page' && !window.KiwiSkyTrip.page && !document.querySelector('.pp'), !!document.querySelector('.kiwi-backdrop:not([data-sk-src])')]), [false, false], what + ' is drawn');

    t.step('the lists'); await page.evaluate(() => document.querySelector('.sidebar nav [data-nav="pricelists"]').click()); await says('Revendeurs', 'the sample has a list'); await press('Ouvrir'); await says('Prix d’achat', 'its prices come');
    const shelf = await page.evaluate(() => window.KiwiBoutiqueCatalog.listProducts().filter((p) => !p.archived).slice(0, 6).map((p) => [p.name, Math.round(p.priceMAD * 100)]));
    const rows = () => page.evaluate(() => [...document.querySelectorAll('.sk-own.is .lv-wr .lv-tr0')].map((r) => { const C = [...r.children], n = (e) => window.KiwiSkyDrawing.count(e.querySelector('span').textContent); return [C[0].innerText.trim(), Math.round(n(C[2]) * 100), Math.round(100 * r.querySelector('input').value.replace(',', '.'))]; }));
    const R = new Map((await rows()).map((r) => [r[0], r])); assert.ok(R.size > 5, R.size + ' articles');
    for (const [name, cents] of shelf) assert.deepEqual(R.get(name), [name, cents, derivePrice(cents, -15, 100)], `${name}: the main price stands in its column, and the list follows the server’s rule`);

    t.step('worked out again'); await press('Voir l’effet, puis appliquer'); await drawn('what the calculation will do'); await says('Recalculer à −10.%.*Appliquer à \\d+ articles', 'it says how many prices change'); await press('Appliquer à 20 articles', '.pp').catch(async () => { await page.evaluate(() => [...document.querySelectorAll('.pp button')].find((b) => /^Appliquer/.test(b.innerText)).click()); });
    await page.waitForFunction(() => !document.querySelector('.pp'), { timeout: 6000 }); await sleep(700); const after = new Map((await rows()).map((r) => [r[0], r])); for (const [name, cents] of shelf) assert.equal(after.get(name)[2], derivePrice(cents, -10, 100), name + ' has its new price');

    t.step('one more, then gone'); await press('Tous les tarifs'); await says('Nouveau tarif', 'back to the lists'); await press('Nouveau tarif'); await drawn('a new list'); await page.waitForSelector('.pp.fm .fm-t input', { timeout: 5000 }); await sleep(900); await page.focus('.pp.fm .fm-t input'); await page.keyboard.type('Gros', { delay: 25 }); await press('Créer le tarif', '.pp');
    await page.waitForFunction(() => !document.querySelector('.pp') && /Gros/.test(document.querySelector('.sk-own.is').innerText), { timeout: 6000 }).catch(() => assert.fail('the new list opens')); await sleep(700); await press('Retirer ce tarif'); await drawn('the question before a list goes'); await says('Retirer « Gros »', 'it names what goes'); await press('Retirer', '.pp');
    await page.waitForFunction(() => !document.querySelector('.pp') && !/Gros/.test(document.querySelector('.sk-own.is').innerText), { timeout: 6000 }).catch(() => assert.fail('it is gone'));

    t.step('one article in every list'); await press('Par article'); await says('Choisissez un article', 'it says how to begin'); await page.focus('.sk-own.is input'); await page.keyboard.type(shelf[0][0].slice(0, 3).toLowerCase(), { delay: 110 }); await says(shelf[0][0], 'the name typed finds it (nobody was listening to that field)'); await press(shelf[0][0]); await says('Prix principal.*Revendeurs', 'its price in both lists');
    await page.evaluate(() => document.activeElement.blur()); await sleep(400); await page.focus('.sk-own.is input'); await page.evaluate(() => document.querySelector('.sk-own.is input').select()); await page.keyboard.type('zorro', { delay: 110 }); await says('Aucun article ne correspond', 'a name nothing carries is said so');

    t.step('what was sold'); await press('Ventes'); await says('Tout est vendu au prix principal', 'nothing is invented');
  });
} finally { await h.close(); }
await h.S.finish();
