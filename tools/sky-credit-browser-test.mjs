#!/usr/bin/env node
/* The credit book under the living sky: a customer opens from their line, and everything their page does is there.
 *
 *   node tools/sky-credit-browser-test.mjs
 *
 * Until 1 January 2027 a list whose first cell is a name that opens something lost that press when it was drawn again
 * (assets/sky/live.js): nobody could open a customer, so neither the language of their messages, nor the dates, nor the
 * limit could be reached. Real server, real presses: the four languages, dates agreed then saved, the limit, in French
 * on a computer and in Arabic on a phone. */
import assert from 'node:assert/strict';
import { openShop, sleep } from './shop-world.mjs';

const PIC = process.env.PICS, DAY = 864e5, soon = async (check, ms = 25000) => { const end = Date.now() + ms; for (;;) { try { return await check(); } catch (e) { if (Date.now() > end || e.code !== 'ERR_ASSERTION') throw e; await sleep(140); } } };
const press = async (page, sel, words) => { const box = () => page.evaluate((s, t) => { const e = [...document.querySelectorAll(s)].filter((x) => x.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && (!t || new RegExp(t).test(x.textContent.trim() || x.getAttribute('aria-label') || '')))[0]; if (!e) return null; if (!e.closest('.fm-foot')) e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return [Math.round(r.left + r.width / 2), Math.round(r.top + Math.min(r.height / 2, 40))]; }, sel, words || ''); let was = null;
  const p = await soon(async () => { const q = await box(); assert.ok(q, `nothing to press: ${sel} ${words || ''}`); const still = was && q[0] === was[0] && q[1] === was[1]; was = q; assert.ok(still, 'still moving: ' + sel); return q; }); await page.mouse.click(...p); };
const said = (page) => page.evaluate(() => { const e = document.querySelector('.pp.fm'); return e ? e.innerText.replace(/[\u2060-\u2069]/g, '').replace(/\s+/g, ' ') : ''; });

const shop = await openShop({ type: 'epicerie', plan: 'ultra', name: 'sky-credit' }), now = Date.now();
[['c-hassan', 'Hassan Idrissi', '0612345678'], ['c-zineb', 'Zineb Amrani', '0612345679'], ['c-omar', 'Omar Tazi', '']].forEach(([id, name, phone]) => shop.db.prepare('INSERT INTO clients (merchant, id, name, phone, visits, spend, first_seen, last_seen, updated_ts, srv_ts) VALUES (?,?,?,?,?,?,?,?,?,?)').run(shop.merchant, id, name, phone, 1, 0, now, now, now, now));
[['b1', 'c-hassan', '1000', 2150, 2], ['b2', 'c-zineb', '1001', 34000, 40], ['b3', 'c-omar', '1002', 9000, 1]].forEach(([id, who, ref, cents, ago]) => shop.db.prepare('INSERT INTO retail_balances (merchant, id, customer_id, ticket_ref, total_cents, created_ts, kind) VALUES (?,?,?,?,?,?,?)').run(shop.merchant, id, who, ref, cents, now - ago * DAY, 'credit'));
shop.db.prepare('INSERT INTO sales (id, merchant, amount, amount_cents, method, label, ref, ts, lines, channel, received_ts) VALUES (?,?,?,?,?,?,?,?,?,?,?)').run('pay1', shop.merchant, 100, 10000, 'cash', 'Règlement', 'R-1', now - DAY, '[]', 'counter', now - DAY);
shop.db.prepare("INSERT INTO retail_balance_receipts (merchant, balance_id, sale_id, amount_cents, method, status, created_ts) VALUES (?,?,?,?,?,'posted',?)").run(shop.merchant, 'b2', 'pay1', 10000, 'cash', now - DAY);
const account = (k) => shop.sql(`SELECT lang, limit_cents, schedule FROM credit_accounts WHERE customer_key = '${k}'`)[0] || {};
const book = async (t, size, lang) => {
  const d = await shop.dashboard(t, size, { lang, storage: { kiwiSky: '1' } }), { page } = d; await page.waitForFunction(() => document.documentElement.classList.contains('sk-ready') && window.KiwiSkyHome.up && !document.documentElement.hasAttribute('data-kiwi-later'), { timeout: 25000 });
  await page.evaluate(() => window.KiwiSkyTrip.open('credit')); await soon(async () => assert.ok(await page.evaluate(() => /Hassan|Zineb/.test((document.querySelector('.sk-own.is[data-own="credit"]') || {}).innerText || '')), 'the book is read'), 15000);
  await press(page, '.sk-own.is button', { fr: '^Tous les débiteurs$', ar: '^كل المدينين$' }[lang]); await soon(async () => assert.ok(await page.evaluate(() => /Hassan/.test(document.querySelector('.sk-own.is').textContent)), 'every customer is listed')); await sleep(500); return d;
};
const open = async (page, name) => { await press(page, '.sk-own.is .lv-w b', name); await soon(async () => assert.match(await said(page), new RegExp(name))); await sleep(900); }, close = async (page) => { await page.keyboard.press('Escape'); await soon(async () => assert.equal(await said(page), '')); await sleep(300); };

await shop.S.run('a customer of the credit book, from their line to what is agreed with them', async (t) => {
  const { page, errors } = await book(t, 'desktop', 'fr');
  t.step('their line opens their page, drawn for this look'); await open(page, 'Hassan Idrissi'); if (PIC) await page.screenshot({ path: PIC + '/cr1.png' });
  const one = await said(page); assert.match(one, /21,50 ?MAD/); assert.match(one, /Aucun règlement pour l’instant/); assert.match(one, /Achat, ticket 1000/); assert.doesNotMatch(one, /21,5 MAD|·/);
  t.step('the language of their messages'); await press(page, '.pp.fm button', '^English$'); await soon(async () => assert.equal(account('c-hassan').lang, 'en')); await press(page, '.pp.fm button', '^العربية$'); await soon(async () => assert.equal(account('c-hassan').lang, 'ar'));
  t.step('dates: nothing to save before something was written, then its button is the black one'); assert.doesNotMatch(await said(page), /Enregistrer/); await press(page, '.pp.fm button', '^Fixer des dates$'); await soon(async () => assert.match(await said(page), /Enregistrer les dates/)); await sleep(500); if (PIC) await page.screenshot({ path: PIC + '/cr2.png' });
  await press(page, '.pp.fm .fm-card input', ''); await page.evaluate(() => document.activeElement.select()); await page.keyboard.type('10', { delay: 45 }); await soon(async () => assert.match(await said(page), /Reste 11,50 ?MAD sans date/));
  await press(page, '.pp.fm button', '^Ajouter une date$'); await soon(async () => assert.equal(await page.evaluate(() => document.querySelectorAll('.pp.fm .fm-card').length), 2)); await sleep(400); if (PIC) await page.screenshot({ path: PIC + '/cr3.png' });
  await press(page, '.pp.fm .fm-card .s6:last-child input', ''); await page.keyboard.type('Après la paie', { delay: 30 }); await sleep(300); if (PIC) await page.screenshot({ path: PIC + '/cr3.png' });
  await press(page, '.pp.fm .fm-foot .k button', ''); await soon(async () => { const S = JSON.parse(account('c-hassan').schedule || '[]'); assert.deepEqual(S.map((r) => [r.originalCents, r.note]), [[1000, 'Après la paie'], [1150, '']]); });
  await soon(async () => { const s = await said(page); assert.doesNotMatch(s, /Enregistrer les dates/); assert.match(s, /À payer avant le/); });
  t.step('the limit'); await press(page, '.pp.fm [data-k="cr-cap"] input', ''); await page.keyboard.type('500', { delay: 45 }); await press(page, '.pp.fm button', '^Enregistrer le plafond$'); await soon(async () => assert.equal(account('c-hassan').limit_cents, 50000)); await sleep(700); if (PIC) await page.screenshot({ path: PIC + '/cr4.png' }); await close(page);
  t.step('who is late, and who has paid something'); await open(page, 'Zineb Amrani'); const two = await said(page); assert.match(two, /240 ?MAD/); assert.match(two, /10 jours de retard/); assert.match(two, /Dernier règlement le/); assert.match(two, /− ?100 ?MAD/); if (PIC) await page.screenshot({ path: PIC + '/cr5.png' }); await close(page);
  t.step('without a number, nothing pretends to be sent'); await open(page, 'Omar Tazi'); const three = await said(page); assert.match(three, /Aucun numéro sur sa fiche/); assert.doesNotMatch(three, /Envoyer le relevé/); await close(page);
  assert.deepEqual(errors, []);
});
await shop.S.run('the same page in Arabic, on a phone', async (t) => {
  const { page, errors } = await book(t, 'phone', 'ar'); await open(page, 'Zineb Amrani'); if (PIC) await page.screenshot({ path: PIC + '/cr6.png' });
  const s = await said(page); assert.match(s, /240 ?درهم/); assert.match(s, /تأخير 10 أيام/); assert.match(s, /شراء، تذكرة 1001/); assert.doesNotMatch(s, /MAD|جدول الدفع/); assert.ok(await page.evaluate(() => { const e = document.querySelector('.pp.fm'); return [...e.querySelectorAll('*')].every((x) => { const r = x.getBoundingClientRect(); return !r.width || x.closest('svg') || r.left >= -1 && r.right <= innerWidth + 1; }); }), 'nothing leaves the screen');
  assert.ok(await page.evaluate(() => !document.querySelector('.kiwi-drawer-backdrop:not([data-sk-src])')), 'the old window stays out of sight'); await close(page); await open(page, 'Hassan Idrissi'); if (PIC) await page.screenshot({ path: PIC + '/cr7.png' }); assert.deepEqual(errors, []);
});
process.exit(await shop.S.finish({ exit: false }));
