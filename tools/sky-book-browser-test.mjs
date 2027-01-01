#!/usr/bin/env node
// Réservations and « Ce qui vous attend » under the living sky (assets/sky/page-book.js, due.js). An answer given on
// the page is the one the shop's diary keeps; a refusal is asked twice; a line of the home page leads to what it speaks of.
import assert from 'node:assert/strict';
import { harness, sleep } from './surface-matrix-lib.mjs';
import { openStore } from './page-template-lib.mjs';
import { cutText } from './sky-cut-lib.mjs';

const h = await harness('sky-book');
/* missing receipts are asked for from the 25th on (due.js): before that day the page lives on the 27th, at the same hour */
const mid = () => { const d = new Date().getDate(); if (d >= 25) return; const R = Date, off = (27 - d) * 864e5; window.Date = class extends R { constructor(...a) { if (a.length) super(...a); else super(R.now() + off); } static now() { return R.now() + off; } }; };
const start = async (size, lang, before) => { const r = await openStore(h, 'cafe', { size, lang, data: { before, storage: { kiwiSky: '1', kiwiLang: lang } } }); await r.page.waitForFunction(() => window.KiwiSkyDue && window.KiwiSkyHome && window.KiwiSkyHome.up, { timeout: 25000 }); return r; };
const nav = async (page, id) => { await page.evaluate((x) => document.querySelector(`.sidebar nav [data-nav="${x}"]`).click(), id); await page.waitForFunction((x) => window.KiwiSkyTrip.page === x && document.querySelector('.sk-own.is [data-b]'), { timeout: 15000 }, id); await sleep(600); };
const asks = (page) => page.evaluate(() => [...document.querySelectorAll('.sk-own.is [data-b=asks] .bk')].map((e) => e.dataset.key.slice(2)));
const kept = (page, id) => page.evaluate((id) => window.KiwiReservations.get().bookings.find((b) => b.id === id).status, id);
const press = (page, id, sel) => page.evaluate((id, sel) => document.querySelector(`.sk-own.is .bk[data-key="b:${id}"] ${sel}`).click(), id, sel);

try {
  await h.S.run('an answer on the page is the answer the diary keeps', async (t) => {
    const { ctx, page } = await start('wide', 'fr'); t.defer(() => ctx.close()); t.watch(page); await nav(page, 'reservations');
    t.step('nobody has touched a booking later than now'); assert.equal(await page.evaluate(() => window.KiwiReservations.get().bookings.filter((b) => b.updatedAt > Date.now()).length), 0);
    const L = await asks(page); assert.ok(L.length > 2, 'the sample café has requests waiting: ' + L.length);
    t.step('« Confirmer »'); await press(page, L[1], '[data-book-set=confirmed]'); await sleep(250); assert.equal(await kept(page, L[1]), 'confirmed'); assert.equal((await asks(page)).includes(L[1]), false);
    t.step('« Refuser » is asked twice, and the first press changes nothing'); await press(page, L[0], '[data-book-sure]'); await sleep(250); assert.equal(await kept(page, L[0]), 'requested'); await press(page, L[0], '[data-book-sure]'); await sleep(250); assert.equal(await kept(page, L[0]), 'cancelled'); assert.equal((await asks(page)).includes(L[0]), false);
    t.step('left alone, the question goes away'); await press(page, L[2], '[data-book-sure]'); await sleep(4300); assert.equal(await page.evaluate((id) => document.querySelector(`.bk[data-key="b:${id}"] [data-book-sure]`).textContent.trim(), L[2]), 'Refuser'); assert.equal(await kept(page, L[2]), 'requested');
    t.step('« Tout confirmer » shows them all, then answers those it showed'); const say = () => page.evaluate(() => (document.querySelector('.sk-own.is [data-book-every]') || {}).textContent || ''), every = () => page.evaluate(() => document.querySelector('.sk-own.is [data-book-every]').click()), waiting = () => page.evaluate(() => window.KiwiReservations.get().bookings.filter((b) => b.status === 'requested').map((b) => b.id));
    const was = await waiting(); assert.equal(await say(), 'Tout confirmer'); await every(); await sleep(250); assert.equal(await say(), `Confirmer les ${was.length} ?`); assert.deepEqual((await asks(page)).sort(), [...was].sort()); assert.deepEqual(await waiting(), was, 'nothing is answered yet');
    const late = await page.evaluate((id) => { const R = window.KiwiReservations, d = R.get(), base = JSON.parse(JSON.stringify(d)), b = d.bookings.find((x) => x.id === id); d.bookings.push({ ...b, id: 'just-now', code: 'ZZ', updatedAt: Date.now() }); R.set(d, base); return 'just-now'; }, was[0]);
    await every(); await sleep(300); assert.deepEqual(await waiting(), [late], 'one that arrived meanwhile still waits for its own answer');
    t.step('no word is cut'); assert.deepEqual(await page.evaluate(cutText), []);
  });
  await h.S.run('a line of the home page leads to what it speaks of', async (t) => {
    const { ctx, page } = await start('wide', 'fr', mid); t.defer(() => ctx.close()); t.watch(page);
    const n = await page.evaluate(() => { const d = window.KiwiStore.get('expenses', 'cafeAtlas'), m = window.KiwiDayReport.today().slice(0, 7); return d.list.filter((x) => String(x.date).startsWith(m) && !x.receiptKey && !x.deleted).length; }); assert.ok(n > 0 && n < 12, 'a few purchases of the month have no receipt: ' + n);
    t.step('the cheques the shop has signed are in the list it is shown'); assert.ok(await page.evaluate(() => { let L = []; dispatchEvent(new CustomEvent('kiwi:sample', { detail: { page: 'cheques', take: (x) => { L = x; } } })); return L.filter((c) => c.direction === 'issued').length; }) > 5);
    t.step('the lines past the third are folded, and unfold where they are'); const due = () => page.evaluate(() => [...document.querySelectorAll('[data-ns=due] [data-to]')].map((b) => b.dataset.ask)); await page.waitForSelector('[data-ns=due] [data-ns-more]', { timeout: 15000 }); assert.equal((await due()).length, 3);
    await page.evaluate(() => document.querySelector('[data-ns-more]').click()); await sleep(900); assert.equal(await page.evaluate(() => document.documentElement.dataset.sky), 'home'); const all = await due(); assert.ok(all.length > 3 && all.includes('bare'), all.join());
    t.step('« Retrouver les tickets » opens the purchases that have none, on screen'); await page.evaluate(() => document.querySelector('[data-ns=due] [data-ask=bare]').click());
    await page.waitForFunction(() => document.querySelector('.sk-own.is[data-own=expenses] [data-bare="1"].on'), { timeout: 15000 }); await sleep(1500);
    const r = await page.evaluate(() => { const l = document.querySelector('.sk-own.is [data-b=list]'), box = l.closest('.sk-in'), b = box.getBoundingClientRect(), y = l.getBoundingClientRect(); return { count: +document.querySelector('.sk-own.is [data-bare="1"] b').textContent, top: Math.round(y.top - b.top), end: box.scrollHeight - box.clientHeight - box.scrollTop < 2, high: innerHeight }; });
    assert.ok(r.count > 0); assert.ok(r.top >= 0 && (r.top < 60 || r.end && r.top < r.high * .7), 'the list is in front of the eyes, or the page has nothing more below: ' + JSON.stringify(r));
  });
} finally { await h.close(); }
await h.S.finish();
