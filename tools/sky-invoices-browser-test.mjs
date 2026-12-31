#!/usr/bin/env node
/* Facturation, under the living sky (assets/sky/page-invoices.js, forms-invoice.js).
 * In an invented real restaurant: a half-written invoice stays in view, is taken up again, saved, issued, part-paid, and
 * every figure on the page is the one the server holds; without a connection nothing is claimed. A manager is not shown the
 * door. In the sample café, on a phone in Arabic: a missing field says so where it is missing, and the letter typed next is kept.
 *   node tools/sky-invoices-browser-test.mjs */
import assert from 'node:assert/strict';
import { openShop } from './shop-world.mjs';
import { harness, sleep } from './surface-matrix-lib.mjs';
import { openStore } from './page-template-lib.mjs';

const soon = async (check, ms = 9000) => { const end = Date.now() + ms; for (;;) { try { return await check(); } catch (e) { if (Date.now() > end || e.code !== 'ERR_ASSERTION') throw e; await sleep(140); } } };
/* pressed where it stands, with the pointer, once it has stopped moving */
const press = async (page, sel, at = 0) => { const box = () => page.evaluate((s, i) => { const e = [...document.querySelectorAll(s)].filter((x) => x.checkVisibility({ visibilityProperty: true }) && !x.closest('.inv-overlay'))[i]; if (!e) return null; if (!e.closest('.fm-foot')) e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return [Math.round(r.left + r.width / 2), Math.round(r.top + Math.min(r.height / 2, 40))]; }, sel, at); let was = null;
  const p = await soon(async () => { const q = await box(); assert.ok(q, 'nothing to press: ' + sel); const still = was && q[0] === was[0] && q[1] === was[1]; was = q; assert.ok(still, 'still moving: ' + sel); return q; }); await page.mouse.click(...p); };
const MAIN = '.pp.iv .fm-foot .k button, .pp.iv .fm-foot button.k', win = (page) => page.evaluate(() => { const e = document.querySelector('.pp.iv'); return e ? e.innerText.replace(/\s+/g, ' ') : ''; });
const page0 = (page) => page.evaluate(() => { const o = document.querySelector('.sk-own.is[data-own="invoicing"]'), b = o && o.querySelector('.rp-big b[data-roll]'), /* without the marks that only tell which way to read */ said = (e) => e.innerText.replace(/[\u2060-\u2069]/g, '').replace(/\s+/g, ' '); return o && { all: said(o), big: b && window.KiwiSkyDrawing.count(b.dataset.roll), rows: [...o.querySelectorAll('.iv-r')].map(said), stats: (window.KiwiSkyPages.invoicing.state.M || {}).stats || null }; });
const named = (page) => page.evaluate(() => (document.querySelector('.pp.iv .fm-t input') || {}).value);
const shut = async (page) => { await page.keyboard.press('Escape'); await soon(async () => assert.equal(await win(page), '', 'the window has gone')); };
const type = (page, v) => page.keyboard.type(v, { delay: 45 });

const shop = await openShop({ type: 'restaurant', name: 'sky-invoices' });
/* a shop that has never sold shows its first steps, not what waits */ { const at = Date.now() - 6e5; shop.db.prepare('INSERT INTO sales (id, merchant, amount, amount_cents, method, label, ref, ts, lines, channel, received_ts) VALUES (?,?,?,?,?,?,?,?,?,?,?)').run('iv-sale', shop.merchant, 60, 6000, 'cash', 'Harira', 'KW-1', at, '[]', 'dining', at); }
await shop.S.run('an invoice, from its first letter to its payment', async (t) => {
  const { page, errors } = await shop.dashboard(t, 'desktop', { storage: { kiwiSky: '1' } }); await page.waitForFunction(() => document.documentElement.classList.contains('sk-ready') && window.KiwiSkyHome.up, { timeout: 25000 });
  const docs = () => shop.sql('SELECT id, status, number, ttc_cents, customer FROM invoice_docs WHERE merchant = ?', shop.merchant);

  t.step('the page opens from the foot of the home, and an empty register claims nothing'); await sleep(1500); await press(page, '[data-ns="foot"] [data-to="invoicing"]'); await soon(async () => { const P = await page0(page); assert.ok(P && P.rows.length === 0 && /première facture/i.test(P.all), JSON.stringify(P)); assert.ok(!/\b0\sMAD/.test(P.all), P.all); });

  t.step('half written, then closed: it is in view, with the way to go on'); await press(page, '.iv-b [data-iv="new"]'); await press(page, '.pp.iv .fm-t input'); await type(page, 'Riad des Palmiers'); await press(page, '.pp.iv .iv-l input', 0); await type(page, 'Dîner de groupe'); await press(page, '.pp.iv .iv-l input', 1); await page.evaluate(() => document.activeElement.select()); await type(page, '12'); await press(page, '.pp.iv .iv-l input', 2); await type(page, '250');
  await soon(async () => assert.match(await win(page), /3\s?600/)); await sleep(700); await shut(page); await soon(async () => { const P = await page0(page); assert.equal(await win(page), ''); assert.ok(P.rows.some((r) => /Riad des Palmiers/.test(r) && /pas encore enregistrée/i.test(r)), String(P.rows)); }); assert.equal(docs().length, 0);

  t.step('taken up again, it is whole; saved, it is a draft on the server'); await press(page, '.iv-r .lv-do button', 0); await soon(async () => { assert.equal(await named(page), 'Riad des Palmiers'); assert.match(await win(page), /3\s?600/); }); await press(page, '.pp.iv .fm-foot button', 0); await soon(async () => { const D = docs(); assert.equal(D.length, 1); assert.equal(D[0].status, 'draft'); assert.equal(D[0].ttc_cents, 360000); assert.equal(D[0].number, null); });
  await soon(async () => assert.match(await win(page), /brouillon/i)); await shut(page); await soon(async () => { const P = await page0(page); assert.equal(P.rows.length, 1, String(P.rows)); assert.match(P.rows[0], /Brouillon, daté/); assert.equal(P.stats.due, 0); });

  t.step('issued: its number is the server’s, and the page says who owes it'); await press(page, '.iv-r', 0); await press(page, MAIN); await soon(async () => assert.match(await win(page), /Émettre cette facture/)); await press(page, MAIN); const no = await soon(async () => { const D = docs(); assert.equal(D[0].status, 'issued'); assert.ok(D[0].number); return D[0].number; }); await soon(async () => assert.ok((await win(page)).replace(/\u2060/g, '').includes(no)));

  t.step('a part of it is paid: the window it comes back to is the invoice, up to date'); await press(page, MAIN); await soon(async () => assert.match(await win(page), /Enregistrer un paiement/)); await press(page, '.pp.iv .fm-n input'); await page.evaluate(() => document.activeElement.select()); await type(page, '600'); await press(page, MAIN); await soon(async () => { assert.equal((shop.sql('SELECT SUM(amount_cents) s FROM invoice_payments WHERE merchant = ?', shop.merchant)[0] || {}).s, 60000); const x = await win(page); assert.match(x, /Reste à payer 3\s?000/); assert.match(x, /Paiements reçus/); });
  await shut(page); await soon(async () => { const P = await page0(page); assert.equal(P.stats.due, 300000); assert.equal(P.big, 3000); assert.match(P.rows[0], /Reste 3\s?000/); assert.match(P.all, /Encaissé ce mois 600/); });

  t.step('a line answers the keyboard too'); await page.evaluate(() => document.querySelector('.iv-r').focus()); await page.keyboard.press('Enter'); await soon(async () => assert.match(await win(page), /Riad des Palmiers/)); await sleep(700); await shut(page); await soon(async () => assert.equal(await win(page), ''));

  t.step('past its date, the home says who has not paid; one press opens that invoice, and once it is paid the line has left'); const ago = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10); shop.sql('UPDATE invoice_docs SET due_date = ? WHERE merchant = ?', ago(10), shop.merchant);
  const line = () => page.evaluate(() => { const b = document.querySelector('[data-ns="due"] [data-to="invoicing"]'); return b && b.checkVisibility() ? b.innerText.replace(/\s+/g, ' ') : ''; }), home = async () => { await press(page, '.sidebar [data-nav="accueil"]'); await page.waitForFunction(() => document.documentElement.dataset.sky === 'home', { timeout: 9000 }); };
  await home(); await soon(async () => assert.match(await line(), /^3\s?000 MAD impayés Facture de Riad des Palmiers, échue depuis le .+ Voir la facture/)); await sleep(1500); const same = await page.evaluate(() => new Promise((f) => { const b = document.querySelector('[data-ns="due"] [data-to="invoicing"]'); setTimeout(() => f(b.isConnected), 2500); })); assert.ok(same, 'nothing new: the line is not drawn again');
  await press(page, '[data-ns="due"] [data-to="invoicing"]'); await soon(async () => { const x = await win(page); assert.match(x, /Riad des Palmiers/); assert.match(x, /En retard de (9|10|11) jours/); }); const mid = await page.evaluate(() => { const r = document.querySelector('.pp.iv').getBoundingClientRect(); return Math.abs(r.left + r.width / 2 - innerWidth / 2); }); assert.ok(mid < 3, 'nobody pressed a button of this page for it: it stands in the middle, ' + mid);
  await press(page, MAIN); await soon(async () => assert.match(await win(page), /Enregistrer un paiement/)); await press(page, MAIN); await soon(async () => { assert.equal((shop.sql('SELECT SUM(amount_cents) s FROM invoice_payments WHERE merchant = ?', shop.merchant)[0] || {}).s, 360000); assert.match(await win(page), /Entièrement réglée/); }); await shut(page); await home(); await soon(async () => assert.equal(await line(), '', 'paid: it waits for nobody')); await press(page, '[data-ns="foot"] [data-to="invoicing"]'); await soon(async () => assert.equal((await page0(page)).rows.length, 1));

  t.step('without a connection, a document that cannot be read says so and nothing opens'); await page.setOfflineMode(true); await press(page, '.iv-r', 0); await page.waitForFunction(() => /Sans connexion, ce document/.test((document.querySelector('.kiwi-toasts') || {}).innerText || ''), { timeout: 12000 }); assert.equal(await win(page), ''); assert.ok(!/rien n’a été enregistré/.test(await page.evaluate(() => document.body.innerText))); await page.setOfflineMode(false);
  assert.deepEqual(errors, []);
});

await shop.S.run('the manager is not shown a door that is shut', async (t) => {
  /* late again, and still not a word of it to a manager */ shop.sql('DELETE FROM invoice_payments WHERE merchant = ?', shop.merchant);
  const { page, errors } = await shop.dashboard(t, 'desktop', { who: 'manager', storage: { kiwiSky: '1' } }); await page.waitForFunction(() => document.documentElement.classList.contains('sk-ready') && window.KiwiSkyRole.is === 'manager' && window.KiwiSkyHome.up, { timeout: 25000 }); await sleep(1500);
  assert.equal(await page.evaluate(() => !!document.querySelector('[data-to="invoicing"]')), false); assert.equal(await page.evaluate(() => window.KiwiSkyTrip.open('invoicing')), false); assert.deepEqual(errors, []);
});
await shop.stop();

const h = await harness('sky-invoices-sample');
try {
  await h.S.run('an English thousand is a thousand, and the bar never covers the title', async (t) => {
    const { ctx, page } = await openStore(h, 'cafe', { size: 'tablet', lang: 'en', locale: 'en', data: { storage: { kiwiSky: '1', kiwiDemos: '1' } } }); t.defer(() => ctx.close()); t.watch(page); await page.waitForFunction(() => document.documentElement.classList.contains('sk-ready') && window.KiwiSkyHome.data, { timeout: 25000 }); await page.evaluate(() => window.KiwiSkyTrip.open('invoicing', null, document.querySelector('[data-to="invoicing"]')));
    await soon(async () => { const P = await page0(page); assert.ok(P && P.rows.length > 1); const owed = await page.evaluate(() => window.KiwiInvoicing.list().filter((d) => d.type === 'invoice' && d.status === 'issued').reduce((a, d) => a + d.balanceCents, 0)); assert.ok(owed > 1e5); assert.equal(P.stats.due, owed); assert.equal(P.big * 100, owed); });
    await soon(async () => { const [a, b] = await page.evaluate(() => ['#sk-h1', '.iv-top'].map((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom }; })); assert.ok(b.l >= a.r + 10 || b.t >= a.b - 6, JSON.stringify([a, b])); });
    assert.deepEqual(await page.evaluate(() => ['2,698 MAD', '15,852.50 MAD', '15 852,50 MAD', '15.852 د.م.', '45,50', '940'].map((x) => window.KiwiSkyDrawing.count(x))), [2698, 15852.5, 15852.5, 15852, 45.5, 940]);
  });
  await h.S.run('the sample café, on a phone, in Arabic', async (t) => {
    const { ctx, page } = await openStore(h, 'cafe', { size: 'phone', lang: 'ar', locale: 'ar', data: { storage: { kiwiSky: '1', kiwiDemos: '1' } } }); t.defer(() => ctx.close()); t.watch(page); await page.waitForFunction(() => document.documentElement.classList.contains('sk-ready') && window.KiwiSkyHome.data, { timeout: 25000 });
    t.step('who owes, and the lines agree with the figure'); await page.evaluate(() => window.KiwiSkyTrip.open('invoicing', null, document.querySelector('[data-ns="foot"] [data-to="invoicing"]') || undefined)); await soon(async () => { const P = await page0(page); assert.ok(P && P.rows.length > 1); assert.equal(P.big * 100, P.stats.due); });
    t.step('issued with nothing written: the field that is missing says so, and the next letter stays'); await press(page, '.iv-top [data-iv="new"]'); await press(page, MAIN); await soon(async () => assert.ok(await page.evaluate(() => { const b = document.querySelector('.pp.iv .fm-t.bad'); return b && b.innerText.trim().length > 3; }), 'the name that is missing says it')); await press(page, '.pp.iv .fm-t input'); await type(page, 'مطعم النخيل'); await soon(async () => assert.equal(await named(page), 'مطعم النخيل'));
    t.step('no word sticks out of the window'); const out = await page.evaluate(() => { const V = document.querySelector('.pp.iv').getBoundingClientRect(); return [...document.querySelectorAll('.pp.iv *')].filter((e) => e.checkVisibility() && !e.childElementCount && e.textContent.trim()).filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.left < V.left - 1 || r.right > V.right + 1); }).map((e) => e.textContent.trim().slice(0, 40)); }); assert.deepEqual(out, []);
    t.step('its half-written line can be wiped, and brought back'); await shut(page); await soon(async () => assert.ok((await page0(page)).rows.some((r) => /مطعم النخيل/.test(r)))); await press(page, '.iv-r [data-iv="wipe"]'); await soon(async () => assert.ok(!(await page0(page)).rows.some((r) => /مطعم النخيل/.test(r)))); await soon(async () => assert.ok(await page.evaluate(() => { const b = document.querySelector('.kiwi-toasts button:not([aria-label])'); if (b) b.click(); return !!b; }), 'the way back is offered')); await soon(async () => assert.ok((await page0(page)).rows.some((r) => /مطعم النخيل/.test(r))));
  });
} finally { await h.close(); }
process.exit(Math.max(await shop.S.finish({ exit: false }), await h.S.finish({ exit: false })));
