#!/usr/bin/env node
// Kiwi AI under the living sky (assets/sky/ai.js, ai-shop.js, ai.css). In the sample, what the assistant says
// is added up from the very tickets the pages draw; the question typed on the home page is the one it answers;
// nothing of its old look is seen, nothing leaves the page, and the way back is always the page one came from.
// A shop that has sold nothing is told so. A true shop goes through its own door, to its own server, and the
// sample never speaks for it.
import assert from 'node:assert/strict';
import { harness, sleep } from './surface-matrix-lib.mjs';
import { openStore } from './page-template-lib.mjs';
import { openHost } from './kiwi-ai/host-kit.mjs';

const h = await harness('sky-ai');
const ready = (page) => page.waitForFunction(() => window.KiwiSkyAI && window.KiwiSkyAIShop && window.KiwiSkyTrip && window.KiwiSkyHome && window.KiwiSkyHome.up, { timeout: 25000 });
const press = (page, s) => page.evaluate((q) => { const e = [...document.querySelectorAll(q)].find((x) => x.checkVisibility()); if (!e) throw new Error('nothing at ' + q); e.click(); }, s);
const up = (page, q) => page.waitForFunction((s) => { const a = document.querySelector('kiwi-ai'); return a && document.documentElement.hasAttribute('data-sk-ai') && a.view && a.view.querySelector(':scope > :not(.passing) ' + s); }, { timeout: 15000 }, q);
const down = (page) => page.waitForFunction(() => !document.querySelector('kiwi-ai') && !document.documentElement.hasAttribute('data-sk-ai') && !document.documentElement.classList.contains('kiwi-ai-open') && getComputedStyle(document.querySelector('body>.app')).opacity === '1', { timeout: 8000 });
const n = (s) => +String(s).replace(/\D/g, '');
/* what the assistant shows: its figures, where its bar stands, whether the sheet covers the sky, and any trace of its first look */
const see = (page) => page.evaluate(() => {
  const a = document.querySelector('kiwi-ai'), k = a.k, P = a.view.querySelector(':scope > :not(.passing)'), $ = (s) => P.querySelector(s), t = (s) => ($(s) || { textContent: '' }).textContent.trim(), bar = a.form.getBoundingClientRect(), title = $('.title:not(:empty)') || $('.blank h2') || $('.hero.empty p') || a.view.querySelector('.title:not(:empty)');
  return { view: k.dataset.view, dir: k.dir, today: t('.hn strong'), stats: [...P.querySelectorAll('.hs b')].map((b) => b.textContent), tiles: [...P.querySelectorAll('.tiles b')].map((b) => b.textContent), said: P.innerText.replace(/[\u202f\u00a0]/g, ' '), bar: { top: bar.top, bottom: innerHeight - bar.bottom, left: bar.left, right: innerWidth - bar.right }, title: title && title.getBoundingClientRect().bottom, sheet: k.classList.contains('sk-sheet'), dressed: a.root.adoptedStyleSheets.length, glow: [...a.root.querySelectorAll('.glow')].some((g) => g.checkVisibility()), ground: getComputedStyle(k).backgroundImage + getComputedStyle(k).backgroundColor, wide: a.stage.scrollWidth - a.stage.clientWidth };
});
const plain = (r, why) => { assert.ok(r.dressed > 0, why + ': dressed'); assert.equal(r.glow, false, why + ': no green light'); assert.equal(r.ground, 'nonergba(0, 0, 0, 0)', why + ': the sky is seen through it'); assert.ok(r.wide <= 1, why + ': nothing sticks out'); };
/* the very tickets of the pages, added up here on their own */
const ledger = (page) => page.evaluate(() => {
  const D = window.KiwiDayReport, H = window.KiwiHomeChannels, z = D.today(), of = (d) => H.rows(D.dayBounds(d).from, D.dayBounds(D.shiftDay(d, 1)).from).filter((r) => r.ts <= Date.now()), sum = (L) => Math.round(L.reduce((t, r) => t + r.amount, 0)); let before = 0;
  for (let d = D.shiftDay(z, -1); d.slice(0, 7) === z.slice(0, 7); d = D.shiftDay(d, -1)) before += sum(of(d)); const L = of(z); return { today: sum(L), tickets: L.length, yesterday: sum(of(D.shiftDay(z, -1))), before, first: +z.slice(8) === 1 };
});

try {
  await Promise.all([
    h.S.run('the sample: the same tickets, on a desk', async (t) => {
      const { ctx, page } = await openStore(h, 'cafe', { size: 'wide', data: { storage: { kiwiSky: '1' } } }); t.defer(() => ctx.close()); t.watch(page); const out = []; page.on('request', (r) => { if (/\/api\//.test(r.url())) out.push(r.url()); }); await ready(page); const own = await ledger(page), home = await page.evaluate(() => document.querySelector('.sk-num').getAttribute('aria-label') || document.querySelector('.sk-num').textContent), sent = () => out.filter((u) => /agent|ai\b/.test(u));
      t.step('it opens on the figures of the page it covers'); await press(page, '.topbar .ai-btn'); await up(page, '.hero .hn strong'); await sleep(900); let r = await see(page); plain(r, 'home'); assert.equal(n(r.today), own.today); assert.equal(n(r.today), n(home)); assert.equal(n(r.stats[0]), own.tickets); assert.equal(n(r.tiles[0]), own.yesterday); if (!own.first) assert.equal(n(r.tiles[1]), own.before);
      t.step('the question bar stands under the greeting, and the page is gone from under it'); assert.ok(r.bar.top > r.title && r.bar.top - r.title < 60, JSON.stringify(r.bar) + r.title); assert.equal(r.sheet, false); assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('body>.app')).visibility), 'hidden');
      t.step('scrolled: the bar comes down'); await page.evaluate(() => document.querySelector('kiwi-ai').stage.scrollTo(0, 400)); await sleep(900); r = await see(page); assert.ok(r.bar.bottom < 60 && r.bar.bottom > 0, JSON.stringify(r.bar)); await page.evaluate(() => document.querySelector('kiwi-ai').stage.scrollTo(0, 0)); await sleep(700); assert.ok((await see(page)).bar.top < 400);
      t.step('Escape: the page is back, and the button has the hand again'); await page.keyboard.press('Escape'); await down(page); assert.equal(await page.evaluate(() => document.documentElement.style.overflow + (history.state && history.state.skai || '')), '');
      t.step('the question typed on the home page is the one it answers'); await page.evaluate(() => { const i = document.querySelector('.ns-form input'); i.scrollIntoView({ block: 'center' }); i.focus(); }); await page.keyboard.type('combien hier ?'); await page.keyboard.press('Enter'); await up(page, '.it .say'); await page.waitForFunction((v) => document.querySelector('kiwi-ai').view.innerText.replace(/\D/g, '').includes(String(v)), { timeout: 8000 }, own.yesterday); await sleep(700); r = await see(page); plain(r, 'talk'); assert.match(r.said, /combien hier/); assert.equal(r.sheet, true); assert.ok(r.bar.bottom < 60); assert.equal(await page.evaluate(() => document.querySelector('.ns-form input').value), '');
      t.step('the browser’s own back: first the assistant’s first page, then the page underneath'); await page.goBack().catch(() => {}); await sleep(900); if (await page.evaluate(() => !!document.querySelector('kiwi-ai'))) { assert.equal((await see(page)).view, 'home'); await page.goBack().catch(() => {}); } await down(page); assert.match(page.url(), /dashboard\.html/);
      t.step('a question offered on the home page'); const word = await page.evaluate(() => { const b = document.querySelector('.ns-form button[data-go]:not([data-go=send])'); b.click(); return b.dataset.word; }); await up(page, '.it .say'); assert.ok((await see(page)).said.includes(word.replace(/[\u202f\u00a0]/g, ' ')), word);
      t.step('the taxes, on the sky'); await page.evaluate(() => document.querySelector('kiwi-ai').go('tax')); await up(page, '.iv .opt'); await sleep(900); r = await see(page); plain(r, 'taxes'); assert.equal(r.sheet, false); assert.ok(r.bar.bottom < 60);
      t.step('what it keeps in mind, on the sheet; a new question, on the sky'); await page.evaluate(() => document.querySelector('kiwi-ai').go('memory')); await up(page, '.mt'); await sleep(800); r = await see(page); plain(r, 'memory'); assert.equal(r.sheet, true); await page.evaluate(() => document.querySelector('kiwi-ai').rail.querySelector('.new').click()); await up(page, '.blank'); await sleep(800); r = await see(page); assert.equal(r.sheet, false); assert.ok(r.bar.top > r.title && r.bar.top - r.title < 60);
      t.step('what is spent, owed, paid and who comes: the figures of the pages'); const both = await page.evaluate(async () => {
        const D = window.KiwiDayReport, today = D.today(), S = window.KiwiStore, V = window.KiwiVenue.getCurrentVenueData().id, take = (name) => { let x = null; dispatchEvent(new CustomEvent('kiwi:sample', { detail: { page: name, take: (v) => { x = v; } } })); return x; }; let people = null; document.dispatchEvent(new CustomEvent('kiwi-clients-ask', { detail: { take: (v) => { people = v; } } }));
        const A = await window.KiwiSkyAIShop.call([{ name: 'expenses', args: { period: 'this_month' } }, { name: 'owed', args: {} }, { name: 'cheques', args: { what: 'given' } }, { name: 'customers', args: {} }, { name: 'team', args: {} }, { name: 'team', args: { period: 'last_month' } }], 'fr'), f = A.map((x) => x.facts || x.error || {});
        const month = S.get('expenses', V).list.filter((x) => !x.deleted && x.date.slice(0, 7) === today.slice(0, 7) && x.date <= today), slips = take('cheques').filter((c) => c.direction === 'issued' && c.status === 'issued'), sum = (L, k) => Math.round(L.reduce((n, x) => n + k(x), 0)), best = [...people].sort((a, b) => b.spend - a.spend)[0];
        return { said: JSON.stringify(f), facts: f, want: { spent: sum(month, (x) => x.amountCents) / 100, owed: sum(take('owed').make({ sup: (id) => id, l: (id, ago, way, c, kind, how, ref, o) => ({ c: (way === 'in' ? 1 : -1) * c, wait: !!(o && o.pending) }) }).lines, (x) => x.c) / 100, given: sum(slips, (c) => c.amountCents) / 100, slips: slips.length, best: best.name, spend: best.spend, pay: window.KiwiTeam.labour([today]).baseMass, both: take('debts').list.flatMap((s) => s.debts.map((d) => 'smp-chq-' + d.id.slice(4))).filter((k) => take('cheques').some((c) => c.id === k)) } };
      }); const { want: B, facts: [spent, owed, slips, who, team, last] } = both;
      assert.ok(B.spent > 0 && B.owed > 0 && B.given > 0 && B.pay > 0, JSON.stringify(B)); assert.equal(spent.total, B.spent, both.said); assert.equal(owed.total_owed, B.owed); assert.deepEqual([slips.given_not_debited_yet.count, slips.given_not_debited_yet.total], [B.slips, B.given]); assert.deepEqual([who.best[0].name, who.best[0].spent], [B.best, B.spend]); assert.ok(last.people.every((m) => m.hours > 120), 'last month was worked from its first day: ' + JSON.stringify(last.people.map((m) => m.hours))); assert.equal(team.people.reduce((n, m) => n + m.monthly_pay_net, 0), B.pay, 'the pay of the Team page'); assert.deepEqual(B.both, [], 'a delivery still owed has no cheque');
      t.step('nothing was asked of a server'); assert.deepEqual(sent(), []); await page.evaluate(() => document.querySelector('kiwi-ai').close()); await down(page);
      t.step('a sale rung up since: the next opening has it'); const more = await page.evaluate(async () => { const a = await window.KiwiSkyAIShop.call([{ name: 'home' }, { name: 'words' }], 'fr'), b = await window.KiwiSkyAIShop.call([{ name: 'home' }], 'fr'); return [a[0].card.total, b[0].card.total]; }); assert.equal(more[0], more[1], 'what was made ready is what is counted now');
    }),
    h.S.run('the sample, in Arabic, dark, on a phone; and calm', async (t) => {
      const { ctx, page } = await openStore(h, 'cafe', { size: 'phone', lang: 'ar', data: { storage: { kiwiSky: '1', kiwiLang: 'ar', kiwiDashTheme: 'dark' } } }); t.defer(() => ctx.close()); t.watch(page); await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]); await ready(page); const own = await ledger(page);
      t.step('from the bar at the bottom'); await press(page, '[data-kw-tab=ai]'); await up(page, '.hero .hn strong'); await sleep(400); const r = await see(page); assert.match(r.said, /^\s*(?:صباح|مساء) الخير رشيد\s*$/m, 'the greeting is said once, with the name'); plain(r, 'phone'); assert.equal(r.dir, 'rtl'); assert.equal(n(r.today), own.today); assert.ok(r.bar.bottom < 40 && r.bar.left >= 0 && r.bar.right >= 0, JSON.stringify(r.bar));
      t.step('nothing moves on its own'); assert.equal(await page.evaluate(() => document.querySelector('kiwi-ai').k.getAnimations({ subtree: true }).filter((a) => a.effect.getTiming().iterations === Infinity && a.playState === 'running').length), 0);
      t.step('and nothing of the page shows through'); assert.deepEqual(await page.evaluate(() => [...document.body.children].filter((e) => !e.matches('kiwi-ai,.sk-au,script,style,template') && e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && e.getBoundingClientRect().height > 2 && e.getBoundingClientRect().top < innerHeight && e.getBoundingClientRect().bottom > 0 && e.getBoundingClientRect().left < innerWidth && e.getBoundingClientRect().right > 0).map((e) => e.tagName + '.' + e.className)), []);
    }),
    h.S.run('a shop that has sold nothing', async (t) => {
      const { ctx, page } = await openStore(h, 'bakery', { size: 'phone', data: { storage: { kiwiSky: '1' } } }); t.defer(() => ctx.close()); t.watch(page); await ready(page);
      t.step('a welcome, not one figure'); await press(page, '[data-kw-tab=ai]'); await up(page, '.hero.empty'); await sleep(600); const r = await see(page); plain(r, 'empty'); assert.doesNotMatch(r.said, /\bMAD\b|≈/);
      t.step('« Ouvrir » leaves the assistant for the page itself'); await page.evaluate(() => { const L = [...document.querySelector('kiwi-ai').view.querySelectorAll('.sig')]; L[L.length - 1].click(); }); await down(page); await page.waitForFunction(() => document.documentElement.dataset.sky !== 'home', { timeout: 10000 });
    })
  ]);
} finally { await h.close(); }

const H = await openHost();
try {
  await h.S.run('a true shop: its own door, its own server', async (t) => {
    const d = await H.dash('atlas', 'desktop', 'fr', { storage: { kiwiSky: '1' } }), page = d.page; t.defer(() => d.close()); const asked = []; page.on('request', (r) => { if (/\/api\/agent/.test(r.url())) asked.push(r.url()); }); await page.waitForFunction(() => window.KiwiSkyAI && document.documentElement.classList.contains('sk-ready'), { timeout: 25000 });
    assert.deepEqual(await page.evaluate(() => [window.KiwiSkyAI.trial, window.KiwiAIHost.can()]), [false, true]);
    t.step('the figures are the server’s'); await page.evaluate(() => document.querySelector('.topbar .ai-btn').click()); await up(page, '.hero .hs'); await d.settle(900); const r = await see(page); plain(r, 'true shop'); assert.equal(n(r.today), 1188); assert.ok(asked.length > 0, 'the server was asked'); assert.ok(r.bar.top > r.title && r.bar.top - r.title < 60);
    t.step('a question, then out'); await d.ask('combien hier ?'); await sleep(500); assert.equal((await see(page)).sheet, true); await page.evaluate(() => document.querySelector('kiwi-ai').close()); await down(page); assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.kiwi-drawer')].filter((e) => e.checkVisibility()).length), 0);
  });
} finally { await H.stage.stop(); }
await h.S.finish();
