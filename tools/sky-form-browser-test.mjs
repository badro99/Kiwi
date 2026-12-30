#!/usr/bin/env node
// The windows under the living sky (assets/sky/form.js, form-kit.js, forms-*.js). What is written in the drawing
// is what today's window saves, to the last decimal; that window is never seen and never reached; one that turns
// into another is drawn again; leaving, by the key or by a page, leaves nothing behind; and in three languages,
// on a phone and on a wide screen, no word is cut.
import assert from 'node:assert/strict';
import { harness, sleep } from './surface-matrix-lib.mjs';
import { openStore } from './page-template-lib.mjs';
import { cutText } from './sky-cut-lib.mjs';

const h = await harness('sky-form');
const start = async (store, o = {}) => { const { lang = 'fr', size = 'wide', theme } = o, r = await openStore(h, store, { size, lang, theme, data: { storage: { kiwiSky: '1', kiwiLang: lang } } }); await r.page.waitForFunction(() => window.KiwiSkyForm && window.KiwiSkyHome && window.KiwiSkyHome.up, { timeout: 25000 }); return r; };
const nav = async (page, id) => { await page.evaluate((x) => document.querySelector(`.sidebar nav :is([data-nav="${x}"],[data-action="${x}"])`).click(), id); await page.waitForFunction((x) => window.KiwiSkyTrip.page === x, { timeout: 15000 }, id); await sleep(500); };
/* a press on what is on screen, the topmost window first */
const press = async (page, s) => { const ok = await page.evaluate((s) => { const V = [...document.querySelectorAll('.pp:not([inert])')].pop() || document.querySelector('.sk-own.is'), B = [...V.querySelectorAll('button,a')].filter((e) => e.checkVisibility() && !e.disabled), T = (e) => (e.textContent.trim() || e.getAttribute('aria-label') || '').replace(/\s+/g, ' '), e = B.find((x) => T(x) === s) || B.find((x) => T(x).startsWith(s)); if (e) e.click(); return !!e; }, s); assert.ok(ok, 'nothing to press: ' + s); await sleep(420); };
const shown = (page) => page.waitForFunction(() => window.KiwiSkyForm.up && document.querySelector('.pp.fm .fm-g'), { timeout: 8000 });
const write = async (page, label, t) => { const ok = await page.evaluate((l) => { const F = [...document.querySelectorAll('.pp.fm [data-k]')].reverse(), says = (e) => { const s = e.querySelector('label>span,label b,.l'); return s && e.querySelector('[data-i]') ? s.textContent.trim() : ''; }, c = F.find((e) => says(e) === l) || F.find((e) => says(e).startsWith(l)) || (l === '*' && document.querySelector('.pp.fm .fm-t,.pp.fm .fm-n')), i = c && c.querySelector('[data-i]'); if (i) { i.focus(); i.select(); } return !!i; }, label); assert.ok(ok, 'no field: ' + label); await page.keyboard.type(t); await sleep(160); };
/* today's window is there, and neither the eye nor the hand can reach it */
const unseen = (page) => page.evaluate(() => [...document.querySelectorAll('.kiwi-backdrop,.kiwi-drawer-backdrop')].every((n) => n.inert && getComputedStyle(n).visibility === 'hidden' && getComputedStyle(n.firstElementChild || n).visibility === 'hidden'));
const nothing = (page) => page.waitForFunction(() => !document.querySelector('.pp,.kiwi-backdrop,.kiwi-drawer-backdrop') && !window.KiwiSkyForm.up, { timeout: 6000 });
const cuts = (page) => page.evaluate(cutText);

try {
  await Promise.all([
    h.S.run('a café: what is written is what is saved', async (t) => {
      const { ctx, page } = await start('cafe'); t.defer(() => ctx.close()); t.watch(page);
      t.step('someone joins: their name is written at the top as it is typed'); await nav(page, 'equipe'); await press(page, 'Ajouter un membre'); await shown(page); assert.equal(await unseen(page), true); await write(page, 'Prénom', 'Salma'); await write(page, 'Nom', 'Idrissi'); await page.waitForFunction(() => document.querySelector('.pp.fm h2').textContent === 'Salma Idrissi', { timeout: 3000 }); assert.equal(await page.evaluate(() => document.querySelector('.pp.fm .fm-av').textContent), 'SI');
      t.step('the key that leaves takes both windows'); await page.keyboard.press('Escape'); await nothing(page);
      t.step('a figure is written as it is read, and kept as it is counted'); await nav(page, 'stock'); await page.evaluate(() => { const i = window.KiwiStockOperatingDay.catalogue().find((x) => x.name === 'Agneau épaule'); window.Kiwi.handlers['stock-item-detail']({ dataset: { itemId: i.id } }); }); await shown(page); await press(page, 'Commander'); await page.waitForFunction(() => document.querySelector('.pp.fm .fm-st'), { timeout: 5000 }); await write(page, 'Quantité', '12,5');
      const q = await page.evaluate(() => [document.querySelector('[data-stock-qo-qty]').value, document.querySelector('.pp.fm .fm-st [data-i]').value, document.querySelector('[data-stock-qo-total]').textContent.trim(), document.querySelector('.pp.fm .fm-sum b').textContent.trim()]); assert.equal(q[0], '12.5'); assert.equal(q[1], '12,5'); assert.equal(q[2].replace(/\s/g, ''), q[3].replace(/\s/g, '')); assert.ok(/\d/.test(q[3]));
      t.step('one more'); await page.evaluate(() => document.querySelectorAll('.pp.fm .fm-st .fm-ib')[1].click()); await sleep(200); const m = await page.evaluate(() => [document.querySelector('[data-stock-qo-qty]').value, document.querySelector('.pp.fm .fm-st [data-i]').value]); assert.ok(+m[0] > 12.5); assert.equal(m[1], m[0].replace('.', ',')); await page.keyboard.press('Escape'); await nothing(page);
      t.step('a loss takes the stock down by as much'); 
      const left = () => page.evaluate(() => { const i = window.KiwiRestaurantStock.items().find((x) => x.name === 'Merguez'); return Math.round(i.currentStock * 10) / 10; }), before = await left();
      await press(page, 'Pertes'); await press(page, 'Déclarer une perte'); await shown(page); await press(page, 'Merguez'); await write(page, 'Quantité', '1,5'); await press(page, 'Casse'); await press(page, 'Enregistrer la perte'); await nothing(page);
      const after = await left(); assert.ok(before > 1.5); assert.equal(Math.round((before - after) * 100) / 100, 1.5);
      t.step('a window that turns into another is drawn again, with its own button'); await press(page, 'Stock'); await press(page, 'Autres actions'); await press(page, 'Scanner un bon'); await shown(page); assert.ok(await page.$('.pp.fm .fm-dz')); await press(page, 'Saisir manuellement'); await page.waitForFunction(() => document.querySelectorAll('.pp.fm .fm-card').length === 3 && document.querySelector('.pp.fm .fm-foot .k'), { timeout: 6000 }); assert.equal(await page.evaluate(() => document.querySelector('.pp.fm .fm-foot .k').textContent.trim()), 'Enregistrer la réception');
      t.step('a page that is left takes its window with it'); await nav(page, 'clients-directory'); await nothing(page);
      t.step('the loyalty card fills with what is written'); await press(page, 'Fidélité'); await shown(page); await press(page, 'Un produit'); await write(page, 'Quantité', '6'); await page.waitForFunction(() => document.querySelectorAll('.pp.fm .fm-loy .dots>i').length === 6, { timeout: 4000 }); assert.ok(/^6 /.test(await page.evaluate(() => document.querySelector('.pp.fm .fm-loy b').textContent)));
    }),
    h.S.run('a week that is proposed, and one more shop', async (t) => {
      const { ctx, page } = await start('cafe'); t.defer(() => ctx.close()); t.watch(page); await nav(page, 'payroll');
      const shifts = () => page.evaluate(() => { const S = window.__kiwiTeamV2.shiftsByVenue.restaurant; return Object.values(S).reduce((n, d) => n + Object.keys(d).length, 0); }), main = () => page.evaluate(() => { const b = [...document.querySelectorAll('.pp.fm .fm-foot .k')].map((e) => (e.localName === 'button' ? e : e.querySelector('button'))).filter(Boolean).pop(); b.click(); return b.textContent.trim(); }), text = () => page.evaluate(() => document.querySelector('.pp.fm').innerText);
      t.step('the hours of each one, before anything is written'); await press(page, 'Répartir équitablement'); await shown(page); await main(); await page.waitForFunction(() => document.querySelectorAll('.pp.fm .fm-bars > div').length > 3, { timeout: 8000 }); assert.equal(await unseen(page), true);
      const said = Number((await page.evaluate(() => document.querySelector('.pp.fm h2').textContent)).match(/^\d+/)[0]); assert.ok(said > 0); await main(); await nothing(page); 
      t.step('a gap is filled by the lines that stay ticked, and only by them'); await page.evaluate(() => { const T = window.__kiwiTeamV2, S = T.shiftsByVenue.restaurant, at = new Date().toISOString(); for (const m of Object.values(S)) for (const d of Object.keys(m)) delete m[d]; T.planningByVenue.restaurant.coverageRules.push({ id: 'cov-t', label: 'Midi', role: '', minimum: 2, start: '12:00', end: '16:00', weekdays: [1, 2, 3, 4, 5, 6, 0], active: true, createdAt: at, updatedAt: at }); window.Kiwi.handlers['kt-plan-optimize'](); }); await shown(page); assert.equal(await unseen(page), true);
      const all = await page.$$eval('.pp.fm .fm-tm', (L) => L.length), before = await shifts(); assert.equal(before, 0); assert.ok(all > 3); await (await page.$('.pp.fm .fm-tm .fm-ib')).click(); await page.waitForFunction((n) => document.querySelectorAll('.pp.fm .fm-tm.out').length === 1 && document.querySelector('.pp.fm').innerText.includes(`${n - 1} services`), { timeout: 4000 }, all);
      for (let i = 0; i < 2 && await page.$('.pp.fm'); i++) { await main(); await sleep(700); } await nothing(page); assert.equal(await shifts(), all - 1);
      t.step('one more shop: asked for from the card of the menu, it is the one on screen once it is made'); await nav(page, 'home').catch(() => page.evaluate(() => document.querySelector('.sidebar nav [data-nav="accueil"]').click())); await sleep(600); await page.click('.sidebar .loc-switch'); await page.waitForSelector('.pp [data-do="add"]', { timeout: 5000 }); await page.click('.pp [data-do="add"]'); await shown(page); assert.equal(await unseen(page), true); await press(page, 'Boutique');
      assert.ok(/Ajouter un établissement/.test(await text())); await page.type('.pp.fm input', 'Dar Zitoun'); await write(page, 'Ville', 'Rabat'); await main(); await page.waitForFunction(() => { const v = window.KiwiVenue.getCurrentVenueData(); return v && v.name === 'Dar Zitoun' && v.location === 'Rabat' && v.type === 'boutique'; }, { timeout: 8000 }); await nothing(page);
    }),
    ...[['fr', 'phone', 'dark'], ['ar', 'wide', 'light'], ['en', 'phone', 'light']].map(([lang, size, theme]) => h.S.run(`no word is cut: ${lang}, ${size}, ${theme}`, async (t) => {
      const { ctx, page } = await start('cafe', { lang, size, theme }); t.defer(() => ctx.close()); t.watch(page);
      for (const [id, f] of [['equipe', '[data-action="kt-add-member"]'], ['clients-directory', '[data-action="clients-loyalty"],[data-action*="loyal"]'], ['stock', '[data-stock-tools],[data-action="stock-more"]']]) { t.step(id); await nav(page, id); const ok = await page.evaluate((s) => { const e = document.querySelector(s); if (e) e.click(); return !!e; }, f); if (!ok) continue; await sleep(700); if (!await page.evaluate(() => window.KiwiSkyForm.up)) continue; assert.equal(await unseen(page), true); assert.deepEqual(await cuts(page), []); await page.keyboard.press('Escape'); await nothing(page); }
    }))
  ]);
} finally { await h.close(); }
await h.S.finish();
