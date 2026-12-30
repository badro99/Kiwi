#!/usr/bin/env node
// Every figure the new dashboard says of a real shop, against a count of its own books made here.
// The sample café cannot show these faults: it has always been open, gives nothing back and closes before midnight.
// A restaurant open for forty days, with shared payments, discounts, refunds, a cancelled ticket and sales
// after midnight, whose closing hour nobody ever set:
//   · home, orders and reports say the same net, the same number of orders and the same average as the books;
//   · the thirty days before it opened are never a comparison, anywhere (« 102 % de plus » on 30 Dec. 2026),
//     and the switch that shows them is not offered; the seven days before are one, to the same minute;
//   · the best sellers are those that brought in the most;
//   · a sale of two in the morning belongs to the evening before, in the reports too (they began the day at
//     midnight in a shop that had never set its hour);
//   · periods changed while a page is still arriving leave nothing out of its place (« MAD » over the figure).
import assert from 'node:assert/strict';
import { sleep } from './surface-matrix-lib.mjs';
import { openShop } from './shop-world.mjs';

const DAYS = 40, H = 36e5, D = 864e5, shop = await openShop({ type: 'restaurant', name: 'compte-juste' }), db = shop.db, now = Date.now();
/* the business day begins at five, and Morocco is on UTC */
const dayOf = (ts) => Math.floor((ts - 5 * H) / D), today = dayOf(now), book = [];
let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, pick = (L) => L[Math.floor(rnd() * L.length)];
const menu = JSON.parse(db.prepare('SELECT data FROM menus WHERE merchant = ?').get(shop.merchant).data).items.slice(0, 8);
const put = db.prepare('INSERT INTO sales (id, merchant, amount, amount_cents, gross_amount_cents, discount_amount_cents, discount_reason, method, payment_parts, label, ref, ts, lines, channel, tip_cents, void_ts, void_reason, received_ts) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)'),
  told = db.prepare("INSERT INTO sale_audit (merchant, sale_id, action, amount_cents, note, actor, ts) VALUES (?,?,'refund',?,?,?,?)");
db.exec('BEGIN');
for (let d = DAYS - 1, n = 0; d >= 0; d--) for (let k = 0; k < 9; k++) {
  /* the last one of each evening is rung up between midnight and three */
  const ts = Math.round((today - d) * D + (k === 8 ? 24 + rnd() * 3 : 9.5 + k * 1.6 + rnd()) * H); if (ts > now - 6e4) continue; n++;
  const L = Array.from({ length: 1 + Math.floor(rnd() * 3) }, () => { const m = pick(menu), q = 1 + Math.floor(rnd() * 3); return { i: m.id, n: m.name, q, t: Math.round(m.price * q * 100) / 100 }; }), gross = L.reduce((a, l) => a + Math.round(l.t * 100), 0);
  const off = n % 9 === 0 ? Math.round(gross * .333) : 0, net = gross - off, split = n % 11 === 0, a = Math.round(net * .4), dead = n % 37 === 0, id = 'juste' + n, channel = pick(['surplace', 'surplace', 'emporter', 'glovo', '']);
  put.run(id, shop.merchant, Math.round(net / 100), net, off ? gross : null, off || null, off ? 'commercial' : null, split ? 'split' : pick(['cash', 'cash', 'card']), split ? JSON.stringify([{ method: 'cash', amountCents: a }, { method: 'card', amountCents: net - a }]) : null, 'Table ' + (1 + n % 14), 'T' + n, ts, JSON.stringify(L), channel || null, null, dead ? ts + 3e5 : null, dead ? 'doublon' : null, ts + 500);
  if (dead) continue; book.push({ ts, day: dayOf(ts), net, L });
  if (n % 13 === 0) { const back = n % 2 ? net : Math.round(net * .3), at = Math.min(now - 3e4, ts + 18e5), rid = id + 'r'; put.run(rid, shop.merchant, -Math.round(back / 100), -back, null, null, null, 'cash', null, 'Remboursement · Table', 'T' + n, at, null, 'refund', null, null, null, at + 500); told.run(shop.merchant, id, back, rid, 'Salma', at); book.push({ ts: at, day: dayOf(at), net: -back, back: true, L: [] }); }
}
db.exec('COMMIT');
/* what the books say, from one day to another, up to a moment */
const count = (a, b, till = Infinity) => {
  const S = book.filter((x) => x.day >= a && x.day <= b && x.ts <= till), up = S.filter((x) => !x.back), it = {}; up.forEach((x) => x.L.forEach((l) => { it[l.n] = (it[l.n] || 0) + Math.round(l.t * 100); }));
  const net = S.reduce((s, x) => s + x.net, 0) / 100; return { net, orders: up.length, avg: Math.round(net / up.length), best: Object.entries(it).sort((x, y) => y[1] - x[1]).map((x) => x[0]) };
};
const SPAN = { hier: [today - 1, today - 1], septJours: [today - 6, today], trenteJours: [today - 29, today] };
const num = (t) => parseFloat(String(t).replace(/[^\d,−-]/g, '').replace('−', '-').replace(',', '.'));
const soon = async (check, ms = 25000) => { const end = Date.now() + ms; for (;;) { try { return await check(); } catch (e) { if (Date.now() > end || e.code !== 'ERR_ASSERTION') throw e; await sleep(250); } } };
const home = (page) => page.evaluate(() => {
  const seen = (e) => !!e && e.checkVisibility({ opacityProperty: true, visibilityProperty: true }), fig = (k) => { const e = document.querySelector(`.ns-f[data-fig="${k}"]`); return e ? { v: e.querySelector('.v').textContent, d: (e.querySelector('.d') || {}).textContent || '' } : null; }, pill = document.querySelector('.sk-pill'), week = document.querySelector('.sk-wk');
  const n = document.querySelector('.sk-num'), u = n.nextElementSibling.getBoundingClientRect().left - n.getBoundingClientRect().right;
  return { beside: u > 0 && u < 60, big: n.getAttribute('aria-label'), vs: seen(pill) ? pill.textContent : '', prev: window.KiwiSkyHome.data.prev, bars: !!window.KiwiSkyHome.data.b, tx: fig('tx'), avg: fig('panier'), goal: fig('goal'), switch: seen(document.querySelector('.sk-top [data-rev-compare-btn]')),
    best: [...document.querySelectorAll('.ns-p li b:first-child')].map((e) => e.textContent), hidden: week.classList.contains('on') || week.getAttribute('aria-hidden') === 'true' };
});
const own = (page, nav) => page.evaluate((n) => { const e = document.querySelector(`.sk-own.is[data-own="${n}"]`); return e ? e.innerText.replace(/[\s\u00a0\u202f]+/g, ' ') : ''; }, nav);
const go = (page, nav) => page.evaluate((n) => document.querySelector(`.sidebar nav [data-nav="${n}"]`).click(), nav);
const press = (page, sel, word) => page.evaluate((s, w) => { const b = [...document.querySelectorAll(s)].find((e) => e.checkVisibility() && (!w || e.textContent.trim() === w)); if (b) b.click(); return !!b; }, sel, word);
const said = (n) => new Intl.NumberFormat('fr-FR', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }).format(n).replace(/[\s\u00a0\u202f]/g, ' ');

try {
  assert.equal(db.prepare('SELECT business_cutoff AS c FROM merchant_config WHERE merchant = ?').get(shop.merchant).c, null, 'nobody ever set this shop’s closing hour');
  await shop.S.run('a restaurant open for forty days, counted twice', async (t) => {
    const { page, errors } = await shop.dashboard(t, 'desktop', { lang: 'fr', storage: { kiwiSky: '1' } });
    await page.waitForFunction(() => document.documentElement.classList.contains('sk-ready') && window.KiwiSkyHome.data, { timeout: 40000 });
    for (const [range, [a, b]] of Object.entries(SPAN)) {
      t.step(`home, ${range}`); await soon(async () => assert.ok(await page.evaluate((r) => { window.KiwiDateRange.setDateRange(r); return window.KiwiDateRange.getDateRange() === r; }, range)));
      const c = count(a, b), n = b - a + 1, was = count(a - n, b - n, now - n * D), late = b === today ? was : count(a - n, b - n);
      await soon(async () => {
        const h = await home(page); assert.equal(num(h.big), c.net, 'the big figure'); assert.ok(h.beside, 'its unit stands beside it, even when the period was changed while the page was opening'); assert.ok(h.tx && h.avg, 'its figures are drawn'); assert.equal(num(h.tx.v), c.orders, 'orders'); assert.equal(num(h.avg.v), c.avg, 'the average, net of refunds'); assert.ok(h.hidden, 'the line about last week is not read aloud when it is not shown');
        if (h.goal && h.goal.v.startsWith('100')) assert.ok(!/Reste/.test(h.goal.d), 'a goal is at 100 % once it is reached, not before');
        if (range === 'trenteJours') { assert.equal(h.vs, '', 'no comparison with days before the shop opened'); assert.ok(!h.bars && !h.switch, 'nor bars of it, nor the switch that shows them'); assert.ok(!/%/.test(h.tx.d + h.avg.d), 'nor under the figures'); assert.deepEqual(h.best, c.best.slice(0, h.best.length), 'the best sellers, by what they brought in'); assert.ok(h.best.length >= 5); }
        else { const p = Math.abs((c.net / late.net - 1) * 100); assert.ok(h.switch); assert.ok(Math.abs(num(h.vs) - p) < .16, `${h.vs} for ${p.toFixed(2)} %`); assert.ok(Math.abs(h.prev - late.net) < .005, 'the period before, to the same minute'); }
      });
    }
    t.step('orders say the same'); await go(page, 'transactions'); await soon(async () => assert.ok(await press(page, '.sk-own.is[data-own="transactions"] button', '30 jours')));
    const m = count(...SPAN.trenteJours); await soon(async () => { const x = await own(page, 'transactions'); assert.ok(x.includes(said(m.net)), 'the net'); assert.match(x, new RegExp(`Commandes ${m.orders} `)); assert.match(x, new RegExp(`Panier moyen ${m.avg} `)); });
    await soon(async () => assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.sk-own.is[data-own="transactions"] .op-figs>*')].map((e) => getComputedStyle(e).transform).filter((x) => x !== 'none')), [], 'its figures are in their place'));
    t.step('and so do the reports'); await go(page, 'reports'); await soon(async () => assert.ok(await press(page, '.rs-nav button[data-kind="summary"]')));
    await soon(async () => assert.ok(await press(page, '.rs-per [data-per="hier"]'))); const y = count(...SPAN.hier);
    await soon(async () => { const x = await own(page, 'reports'); assert.match(x, new RegExp(`Tickets ${y.orders} `), 'a sale of two in the morning belongs to the evening before'); assert.ok(x.includes(said(Math.round(y.net))), 'yesterday’s net'); });
    assert.ok(await press(page, '.rs-per [data-per="trenteJours"]'));
    await soon(async () => { const x = await own(page, 'reports'); assert.ok(x.includes(said(Math.round(m.net))), 'thirty days’ net'); assert.match(x, /commence plus tôt que votre première vente/); assert.ok(!/en hausse|en baisse|nouveau/.test(x), 'no trend is drawn from half a period'); assert.match(x, /première vente le/); });
    assert.deepEqual(errors, []);
  });
} finally { await shop.stop(); }
await shop.S.finish();
