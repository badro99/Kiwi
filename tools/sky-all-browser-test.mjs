#!/usr/bin/env node
// The windows every shop has, drawn for the sky (assets/sky/forms-all.js), and what happens to one that nobody drew
// (assets/sky/form.js, whole()): in a true shop it is drawn from what it says only if nothing of it is lost, otherwise it
// opens as it always did; in the demo it leads to the 404. An amount taken from the phone's bar is a sale in the books.
import assert from 'node:assert/strict';
import { harness, sleep } from './surface-matrix-lib.mjs';
import { openStore } from './page-template-lib.mjs';
import { openShop } from './shop-world.mjs';

const ready = (page) => page.waitForFunction(() => window.KiwiSkyForm && window.KiwiSkyHome && window.KiwiSkyHome.up, { timeout: 25000 });
const top = (page) => page.evaluate(() => { const p = [...document.querySelectorAll('.pp:not([inert])')].pop(); return p ? (p.querySelector('h2') || {}).textContent || '' : ''; });
const drawn = (page, title) => page.waitForFunction((t) => { const p = [...document.querySelectorAll('.pp.fm:not([inert])')].pop(); return !!p && (p.querySelector('h2') || {}).textContent === t; }, { timeout: 8000 }, title);
const nothing = (page) => page.waitForFunction(() => !document.querySelector('.pp,.kb-overlay-backdrop') && !window.KiwiSkyForm.up, { timeout: 8000 });
const inside = (page) => page.evaluate(() => { const r = document.querySelector('.pp').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight; });
const seen = (page, s) => page.evaluate((q) => [...document.querySelectorAll(q)].some((e) => e.checkVisibility({ visibilityProperty: true, opacityProperty: true })), s);
const amount = (page) => page.evaluate(() => document.querySelector('.fm-amt b').textContent.replace(/\s/g, ''));

const h = await harness('sky-all'), shop = await openShop({ type: 'restaurant', name: 'sky-all' });
try {
  await h.S.run('the keys, the invoice, the bars', async (t) => {
    const { ctx, page } = await openStore(h, 'cafe', { size: 'wide', data: { storage: { kiwiSky: '1' } } }); t.defer(() => ctx.close()); t.watch(page); await ready(page); await sleep(500);
    t.step('an amount is typed on the keyboard: a thousand is written as one, never a third decimal'); await page.keyboard.press('n'); await drawn(page, 'Encaisser un montant'); assert.equal(await page.$eval('.fm-pays button', (b) => b.disabled), true);
    for (const k of ['1', '2', '5', '0', '.', '5', '0', '9', 'Backspace']) await page.keyboard.press(k); await page.waitForFunction(() => document.querySelector('.fm-amt b').textContent.replace(/\s/g, '') === '1250,5', { timeout: 4000 }); assert.equal(await page.$eval('.fm-pays button', (b) => b.disabled), false); assert.ok(await inside(page)); await page.keyboard.press('Escape'); await nothing(page);
    t.step('« ? » names the pages as the menu does, each one once'); await page.keyboard.type('?'); await drawn(page, 'Raccourcis clavier'); const names = await page.$$eval('.fm-hot:last-child li>span:first-child', (L) => L.map((e) => e.textContent)); assert.ok(names.includes('Commandes') && names.includes('Dépenses et chèques'), names.join()); assert.equal(new Set(names).size, names.length); await page.keyboard.press('Escape'); await nothing(page);
    t.step('and a key pressed twice goes there'); await page.keyboard.press('g'); await page.keyboard.press('s'); await page.waitForFunction(() => window.KiwiSkyTrip.page === 'stock', { timeout: 8000 });
    t.step('an invoice: a wrong number is refused where one has just pressed, the right one leaves as it was typed'); await page.evaluate(() => { window.KiwiInvoice.promptCustomer('KW-1').then((c) => { window.__who = c; }); }); await drawn(page, 'Facture pour la vente KW-1'); const field = async (v) => { await page.evaluate(() => { const i = document.querySelectorAll('.pp.fm input')[1]; i.focus(); i.select(); }); await page.keyboard.type(v); await sleep(120); await page.evaluate(() => { const k = document.querySelector('.pp.fm .fm-foot .k'); (k.querySelector('button') || k).click(); }); };
    await field('123'); await page.waitForSelector('.pp.fm .fm-foot .fm-say.bad', { timeout: 4000 }); await field('001234567000062'); await nothing(page); assert.deepEqual(await page.evaluate(() => window.__who), { name: '', ice: '001234567000062', if: '' });
    t.step('offline and not sent: both are said at the foot of the screen, and leave when it is over'); await page.evaluate(() => window.dispatchEvent(new CustomEvent('kiwi:doc-unsaved', { detail: { feature: 'menu', unsaved: true } }))); await page.setOfflineMode(true); await page.waitForFunction(() => document.querySelectorAll('.sk-notes>*').length === 2, { timeout: 5000 }); await sleep(700);
    const at = await page.$$eval('.sk-notes>*', (L) => L.map((e) => { const r = e.getBoundingClientRect(); return [r.top > innerHeight / 2, r.bottom < innerHeight, e.hasAttribute('style')]; })); assert.deepEqual(at, [[true, true, false], [true, true, false]]);
    await page.setOfflineMode(false); await page.evaluate(() => window.dispatchEvent(new CustomEvent('kiwi:doc-unsaved', { detail: { feature: 'menu', unsaved: false } }))); await page.waitForFunction(() => !document.querySelector('.sk-notes>*'), { timeout: 5000 });
  });
  await h.S.run('the demo', async (t) => {
    const { ctx, page } = await openStore(h, 'cafe', { size: 'wide', data: { storage: { kiwiSky: '1', kiwiDemos: '1' } } }); t.defer(() => ctx.close()); t.watch(page); await ready(page); await sleep(500); assert.equal(await page.evaluate(() => document.documentElement.classList.contains('kiwi-local-demo')), true);
    t.step('a window nobody drew is not there in the demo'); await page.evaluate(() => window.Kiwi.modal({ title: 'Une fenêtre inconnue', body: '<p>Rien de tel.</p>' })); await page.waitForFunction(() => { const e = document.querySelector('.sk-404'); return !!e && e.checkVisibility({ opacityProperty: true }); }, { timeout: 8000 });
  });
  await shop.S.run('a true shop, on a phone', async (t) => {
    const { page } = await shop.dashboard(t, 'phone', { storage: { kiwiSky: '1' } }); await ready(page); await sleep(800);
    t.step('the middle of the bar takes an amount, and the amount is in the books'); await (await page.$('.kw-tab[data-kw-tab="vente"]')).click(); await drawn(page, 'Encaisser un montant'); await sleep(600); assert.ok(await inside(page));
    for (const k of ['4', '5', ',', '5']) { const b = await page.evaluateHandle((x) => [...document.querySelectorAll('.fm-pad button')].find((e) => e.textContent === x), k); await b.click(); } await page.waitForFunction(() => document.querySelector('.fm-amt b').textContent === '45,5', { timeout: 4000 }); assert.equal(await amount(page), '45,5'); await (await page.$('.fm-pays button')).click(); await nothing(page);
    let row = null; for (let i = 0; i < 40 && !row; i++) { row = shop.db.prepare("SELECT * FROM sales WHERE merchant = ? ORDER BY ts DESC LIMIT 1").get(shop.merchant); if (!row) await sleep(250); } assert.ok(row, 'a sale'); assert.equal(Number(row.amount_cents), 4550);
    t.step('a page of the menu lights « Menu » in the bar, the home lights the home'); for (const [id, tab] of [['reports', 'menu'], ['transactions', 'commandes'], ['accueil', 'accueil']]) { await page.evaluate((x) => document.querySelector(`.sidebar nav [data-nav="${x}"]`).click(), id); await page.waitForFunction((x) => document.querySelector('.kw-tab.on').dataset.kwTab === x, { timeout: 8000 }, tab); }
    await sleep(900); const open = (o) => page.evaluate((x) => { window.Kiwi.modal(x); }, o), shut = () => page.evaluate(() => { if (window.KiwiSkyPop.up) window.KiwiSkyPop.close(); document.querySelectorAll('body>.kiwi-backdrop').forEach((e) => { const b = e.querySelector('.kiwi-modal-close'); if (b) b.click(); }); });
    t.step('a window nobody drew: its field, its words and its button are all there, so it is drawn'); await open({ title: 'Régler une chose', body: '<p>Une phrase pour dire laquelle.</p><label>Quantité<input type="number" id="any-q" value="3"></label>', foot: '<button class="kb ghost" data-dismiss>Annuler</button><button class="kb primary" id="any-ok">Garder</button>' });
    await drawn(page, 'Régler une chose'); assert.equal(await page.evaluate(() => window.KiwiSkyForm.any), true); assert.equal(await seen(page, 'body>.kiwi-backdrop'), false); await page.evaluate(() => { document.querySelector('#any-ok').onclick = () => { window.__kept = document.querySelector('#any-q').value; document.querySelector('body>.kiwi-backdrop .kiwi-modal-close').click(); }; const i = document.querySelector('.pp.fm input'); i.focus(); i.select(); }); await page.keyboard.type('12'); await sleep(150); await page.evaluate(() => { const k = document.querySelector('.pp.fm .fm-foot .k'); (k.querySelector('button') || k).click(); }); await nothing(page); assert.equal(await page.evaluate(() => window.__kept), '12');
    t.step('one that holds a table cannot be read whole: it opens as it always did, and everything in it can be used'); await open({ title: 'Un tableau', body: '<table><tr><td>Lundi</td><td>120 MAD</td></tr></table>' }); await page.waitForFunction(() => { const e = document.querySelector('body>.kiwi-backdrop'); return !!e && !e.inert && e.checkVisibility({ visibilityProperty: true }); }, { timeout: 6000 }); assert.equal(await top(page), ''); assert.equal(await page.evaluate(() => document.documentElement.dataset.sky), 'home'); await shut();
  });
} finally { await h.close(); await shop.stop(); }
process.exit(Math.max(await shop.S.finish({ exit: false }), await h.S.finish({ exit: false })));
