#!/usr/bin/env node
/* tools/sky-margin-browser-test.mjs · « Marge réelle » under the living sky (assets/sky/page-margin.js).
 * What is held here: the page says KiwiMarge.collect and nothing else; every part adds up to what it explains; a press on the
 * bar opens its line; what a change of price would leave is the shop's own books, moved; too few prices or a losing day are
 * told as they are; and the figures of the owner are drawn for the owner only. */
import * as L from './page-template-lib.mjs';
import { harness } from './surface-matrix-lib.mjs';
import assert from 'node:assert/strict';

const h = await harness('sky-margin'), zz = (t) => new Promise((r) => setTimeout(r, t));
const open = async (t, size, lang) => {
  const { ctx, page } = await L.openStore(h, 'cafe', { size, lang, locale: lang, data: { storage: { kiwiSky: '1', kiwiLang: lang } } }); t.defer(() => ctx.close()); t.watch(page);
  await page.waitForFunction(() => document.documentElement.classList.contains('sk-ready')); await page.waitForSelector('.sidebar [data-nav="marge"]'); await page.evaluate(() => document.querySelector('.sidebar [data-nav="marge"]').click()); await page.waitForSelector('.sk-own.is[data-own="marge"] .mg-bar'); await zz(700);
  return page;
};
/* an amount as it is written on the page, whatever its spaces, its sign and its currency */
const read = () => {
  const n = (e) => (e ? +e.textContent.replace(/[−-]/, '-').replace(/[^\d-]/g, '') : null), own = document.querySelector('.sk-own.is'), $$ = (s, r = own) => [...r.querySelectorAll(s)], roll = (e) => +(e.dataset.roll || '').replace(/[^\d-]/g, '');
  return { hero: roll(own.querySelector('.rp-big [data-roll]')), label: own.querySelector('.rp-date').textContent, bar: Object.fromEntries($$('.mg-bar>*').map((e) => [e.dataset.key, roll(e.querySelector('[data-roll]'))])), each: n(own.querySelector('[data-key="each"] header strong')), any: n(own.querySelector('[data-key="any"] header strong')), lines: Object.fromEntries($$('.mg-two .mg-r').map((r) => [r.dataset.key, n(r.querySelector('button>strong'))])), open: $$('.mg-r.on').map((r) => ({ k: r.dataset.key, dl: $$('dd', r).map(n), p: (r.querySelector('.in p') || {}).textContent || '' })), if: n(own.querySelector('[data-ifv]')) };
};
const books = (page, r) => page.evaluate((r) => { const c = window.KiwiMarge.collect(r); return { V: Object.fromEntries(c.wf.rows.map((x) => [x.key, x.value])), groups: c.groups.map((g) => ({ k: g.key, sold: g.salesTTC, left: g.contribution })) }; }, r), sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
const press = async (page, k) => { await page.evaluate((k) => document.querySelector(`.sk-own.is .mg-bar [data-mg="${k}"], .sk-own.is .mg-r>[data-mg="${k}"]`).click(), k); await zz(250); };
const bend = (page, f) => page.evaluate((f) => { const M = window.KiwiMarge; M.was = M.was || M.read; const r = M.was(), d = structuredClone(r.d), V = Object.fromEntries(d.wf.rows.map((x) => [x.key, x])); (0, eval)(f)(d, V); M.read = () => ({ d, range: r.range }); window.KiwiSkyLive.now(); }, f);

const wide = h.S.run('café wide fr', async (t) => {
  const page = await open(t, 'wide', 'fr'); t.step('the books of the page, and every part adds up');
  for (const range of ['aujourdhui', 'hier', 'trenteJours']) {
    await page.evaluate((r) => document.querySelector(`[data-mr-period="${r}"]`).click(), range); await zz(900); const { V } = await books(page, range), P = await page.evaluate(read);
    assert.ok(Math.abs(P.hero - V.net) <= 1, `${range}: ${P.hero} is what the calculation leaves, ${V.net}`); assert.equal(sum(P.bar), 100, `${range}: 100 MAD are shared out`); assert.ok(Math.abs(P.bar.left - V.net / V.ttc * 100) < 1);
    assert.equal(Math.round(V.ttc) + P.each + P.any, P.hero, `${range}: sold, less the two lists, is what is left`); assert.equal((P.lines.goods || 0) + P.lines.vat + P.lines.com + P.lines.pack, -P.each); assert.equal(P.lines.fixed + P.lines.labour, -P.any);
  }
  t.step('a past month and a quarter carry the wages of every one of their months');
  for (const [range, back] of [['moisDernier', [1]], ['trimestre', null]]) {
    await page.evaluate((r) => document.querySelector(`[data-mr-period="${r}"]`).click(), range); await zz(1600); const P = await page.evaluate(read);
    /* counted here from the team itself, month by month: base pay due, and the charges on it */
    const due = await page.evaluate((back) => { const D = window.KiwiDayReport, today = D.today(), [y, m] = today.split('-').map(Number), of = back || [0, 1, 2].filter((k) => Math.floor((m - 1 - k) / 3) === Math.floor((m - 1) / 3) && m - k > 0), rate = window.KiwiCharges.doc().social.rate; const pay = (L) => window.KiwiTeam.labour(L).baseDue * (1 + rate / 100); let sum = 0, past = 0, now = 0; for (const k of of) { const a = new Date(Date.UTC(y, m - 1 - k, 1)), n = new Date(Date.UTC(y, m - k, 0)).getUTCDate(), days = Array.from({ length: n }, (_, i) => new Date(+a + i * 864e5).toISOString().slice(0, 10)); sum += pay(days); const gone = days.filter((d) => d < today); if (gone.length) past += pay(gone); if (days.includes(today)) now = pay([today]); } return { all: sum, past, now }; }, back);
    /* the quarter under way: every day gone by in full, and no more than today on top (on 1 January there is only today) */
    assert.ok(due.all > 40000, 'the sample team is paid'); const said = P.lines.labour; assert.ok(back ? Math.abs(said - due.all) <= 2 : said > 0 && said >= due.past - 2 && said <= due.past + due.now + 2, `${range}: ${said} of wages, the team costs ${JSON.stringify(due)}`);
  }
  await page.evaluate(() => document.querySelector('[data-mr-period="trenteJours"]').click()); await zz(900);
  for (const k of ['goods', 'fixed', 'labour', 'com', 'w:p:glovo']) await press(page, k);
  const P = await page.evaluate(read), of = (k) => P.open.find((o) => o.k === k); assert.equal(P.open.length, 5, 'a press on the bar or on a line opens the line');
  for (const k of ['fixed', 'labour', 'com']) assert.equal(of(k).dl.reduce((a, b) => a + b, 0), P.lines[k], `${k}: its parts add up to it`);
  const G = of('p:glovo'), g = (await books(page, 'trenteJours')).groups.find((x) => x.k === 'p:glovo'); assert.equal(G.dl.slice(0, -1).reduce((a, b) => a + b, 0), G.dl[G.dl.length - 1], 'Glovo: sold, less what goes, is what is left'); assert.equal(G.dl[G.dl.length - 1], Math.round(g.left)); assert.match(G.p, /sur place/);
  await press(page, 'goods'); assert.ok(!(await page.evaluate(read)).open.some((o) => o.k === 'goods'), 'and closes it');
  /* prices up by ten: their VAT and their commissions go up with them, the goods do not */
  const { V } = await books(page, 'trenteJours'); await page.evaluate(() => { for (const [k, v] of [['ifP', 10], ['ifG', -5]]) { const i = document.querySelector(`[data-if="${k}"]`); i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); } }); const want = V.net + .1 * (V.ttc - V.vat - V.com) + .05 * V.goods; assert.ok(Math.abs((await page.evaluate(read)).if - want) <= 1, 'what it would leave');
  /* Rapports speaks of the same sales: the same amount before rent and wages, channel by channel, and it leads here on the same days */
  const text = (q) => page.evaluate((q) => { const e = document.querySelector(q); return e ? e.textContent : ''; }, q), until = (f, ...a) => page.waitForFunction(f, { timeout: 15000 }, ...a), num = (t) => +t.replace(/[^\d]/g, '');
  await page.evaluate(() => document.querySelector('.sidebar [data-nav="reports"]').click()); await until(() => document.querySelector('.rs-nav [data-kind="margin"]')); await page.evaluate(() => document.querySelector('.rs-nav [data-kind="margin"]').click()); await until(() => document.querySelector('.rs-all')); await page.evaluate(() => document.querySelector('.rs-per [data-per="hier"]').click());
  const Y = await books(page, 'hier'), fmt = String(Math.round(Y.V.contribution)); await until((n) => document.querySelector('.rs-say').textContent.replace(/[^\d]/g, '') === n, fmt); assert.equal(num(await text('.rs-big b')), Math.round(Y.V.contribution));
  const ways = await page.evaluate(() => [...document.querySelectorAll('.rs-sec.table')][0].innerText.replace(/[\s\u00a0\u202f]/g, '')); Y.groups.forEach((g) => assert.ok(ways.includes(Math.round(g.left) + 'MAD'), `${g.k}: ${Math.round(g.left)} in Rapports too`));
  await page.evaluate(() => document.querySelector('.rs-all').click()); await until((n) => { const e = document.querySelector('.sk-own.is[data-own="marge"] .rp-big [data-roll]'); return e && Math.abs(+e.dataset.roll.replace(/[^\d]/g, '') - n) <= 1; }, Math.round(Y.V.net)); assert.ok(await page.evaluate(() => document.querySelector('[data-mr-period="hier"]').classList.contains('on')));
  /* what is not counted yet is one press away, on the very shelf */
  await page.evaluate(() => document.querySelector('.mg-no [data-key="losses"]').click()); await until(() => { const o = document.querySelector('.sk-own.is'); return o && o.dataset.own === 'stock' && [...o.querySelectorAll('.on,[aria-pressed="true"]')].some((e) => /^Inventaires$/.test(e.textContent)); });
});

const phone = h.S.run('café phone ar', async (t) => {
  const page = await open(t, 'phone', 'ar'); t.step('a losing day, too few prices, and another person');
  await bend(page, '(d, V) => { V.fixed.value = 9800; V.net.value = V.contribution.value - V.labour.value - 9800; }'); await zz(500); let P = await page.evaluate(read);
  assert.equal(P.label, 'ينقصك'); assert.ok(P.hero > 0 && !('left' in P.bar), 'nothing is left: the bar does not say it is'); assert.ok(sum(P.bar) > 100, 'more goes than comes in'); assert.equal(P.each + P.any + Math.round((await books(page, 'aujourdhui')).V.ttc), -P.hero);
  assert.ok(!(await page.evaluate(() => /مدفوعة/.test(document.querySelector('.sk-own.is .lv-hero').textContent))), 'the rent is not said to be paid on a losing day');
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.sk-own.is *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.left < -1 || r.right > innerWidth + 1); }).map((e) => e.className)), [], 'nothing is wider than the phone');
  await bend(page, "(d, V) => { d.wf.tooFew = true; d.wf.costedPct = 32; for (const k of ['goods', 'contribution', 'net']) { V[k].value = null; V[k].state = 'toofew'; } }"); await zz(400); const few = await page.evaluate(() => { const o = document.querySelector('.sk-own.is'); return { bar: !!o.querySelector('.mg-bar'), if: !!o.querySelector('.mg-if'), go: !!o.querySelector('[data-half="menu"][data-ask="recipes"]'), t: o.textContent }; }); assert.ok(!few.bar && !few.if && few.go && few.t.includes('32'), 'no margin is made up when prices are missing');
  await page.evaluate(() => { window.KiwiMarge.read = window.KiwiMarge.was; window.__kiwiRole = 'manager'; window.KiwiSkyLive.now(); }); await zz(300); assert.ok(!(await page.evaluate(() => !!document.querySelector('.sk-own.is :is(.mg-bar,.mg-if)'))), 'the owner’s figures are the owner’s');
});
await Promise.all([wide, phone]); await h.close(); await h.S.finish();
