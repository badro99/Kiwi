#!/usr/bin/env node
// The home page under the living sky (assets/sky/, ?sky=1 in the local demo): every figure is
// the shipped one, the chips add up to the day, a press opens the next page and comes back,
// and signing out is never caught by the preview. The sheet below is drawn from nothing: no shipped
// block shows, its parts add up to the day, and no ring, outline, oval or cut word is left on it.
// The calendar reads exactly the days that were chosen, and the code screen types into the shipped
// field without ever showing a digit.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { harness, sleep } from './surface-matrix-lib.mjs';
import { openStore } from './page-template-lib.mjs';

const h = await harness('sky-home');
/* a loaded machine is slower, never wrong: a check is asked again until it holds, or fifteen seconds have passed */
const soon = async (check, ms = 15000) => { const end = Date.now() + ms; for (;;) { try { return await check(); } catch (e) { if (Date.now() > end || e.code !== 'ERR_ASSERTION') throw e; await sleep(300); } } };
const cents = (v) => Math.round(v * 100) / 100;
const read = (page) => page.evaluate(() => {
  const n = (t) => parseFloat(String(t).replace(/[^\d,.-]/g, '').replace(',', '.')), c = window.KiwiDateRange.home().chart, C = window.KiwiHomeChannels.read(), S = window.KiwiSkyHome.data;
  return { shown: n(document.querySelector('.sk-num').getAttribute('aria-label')), value: c.value, bars: S.a.reduce((x, y) => x + y, 0), channels: C.total, known: C.known, chips: [...document.querySelectorAll('.sk-ch b')].map((b) => n(b.textContent)),
    books: window.KiwiHomeChannels.read().list.map((c) => Math.round(window.KiwiHomeChannels.rows(...window.KiwiDateRange.bounds()).filter((x) => x.channel === c.id).reduce((q, x) => q + x.amount, 0))), sky: document.documentElement.dataset.sky };
});
/* the small things: a ring, an outline, a circle that is not round, a word cut in two */
const flaws = (page) => page.evaluate(() => {
  const out = [], see = (x) => { const m = /rgba?\(([^)]+)\)/.exec(x), v = m ? m[1].split(/[ ,/]+/).map(Number) : []; return v.length === 3 || v[3] > .08; };
  for (const e of document.querySelectorAll('.ns *, .sk-top *, .topbar *, .sidebar nav *, .sk-cal *')) {
    if (e.closest('svg') || e.matches(':focus,:focus-within')) continue; const b = e.getBoundingClientRect(), c = getComputedStyle(e); if (b.width < 5 || b.height < 5 || c.visibility === 'hidden' || !e.checkVisibility({ opacityProperty: true })) continue; const name = e.tagName + '.' + e.className + ' ' + Math.round(b.width) + 'x' + Math.round(b.height);
    for (const p of [null, '::before', '::after']) { const q = getComputedStyle(e, p); if (p && /^(none|normal)$/.test(q.content)) continue; if (parseFloat(q.borderTopWidth) > 0 && q.borderTopStyle !== 'none' && see(q.borderTopColor)) out.push('border ' + name); const m = /^(rgba?\([^)]+\)) 0px 0px 0px [\d.]+px/.exec(q.boxShadow); if (m && see(m[1])) out.push('ring ' + name); }
    if (c.borderTopLeftRadius === '50%' && Math.abs(b.width - b.height) > .6 && (see(c.backgroundColor))) out.push('oval ' + name);
    if (!e.children.length && e.textContent.trim() && /hidden|clip/.test(c.overflowX) && c.display !== 'inline' && e.scrollWidth > e.clientWidth + 1 && !e.closest('.ns-m, .topbar .ph')) out.push('cut ' + name + ' ' + e.textContent.trim());
  } return [...new Set(out)];
});
try {
  await Promise.all([['cafe', 'wide', 'dark'], ['boutique', 'wide', 'light'], ['cafe', 'phone', 'light']].map(([store, size, theme]) => h.S.run([store, size, theme].join(' '), async (t) => {
    const { ctx, page } = await openStore(h, store, { size, theme, data: { storage: { kiwiSky: '1' } } });
    t.defer(() => ctx.close()); t.watch(page);
    await page.waitForFunction(() => document.documentElement.classList.contains('sk-ready') && window.KiwiSkyHome.data, { timeout: 20000 });
    for (const range of ['aujourdhui', 'septJours', 'trenteJours', 'hier']) {
      t.step(range + ': one truth for the figure, the bars, the chips and the rings');
      await page.evaluate((r) => document.querySelector('.sk-top [data-range="' + r + '"]').click(), range); await sleep(1200);
      await soon(async () => { const r = await read(page);
      assert.equal(r.shown, cents(r.value), 'the big figure is the published amount');
      assert.ok(Math.abs(r.bars - r.value) < 1.01 || range === 'aujourdhui', 'the bars add up to it (' + r.bars + ' / ' + r.value + ')');
      assert.equal(r.known, true); assert.ok(Math.abs(r.channels - r.value) < .02, 'the channels share exactly that amount');
      assert.ok(Math.abs(r.chips.reduce((a, b) => a + b, 0) - r.value) <= r.chips.length, 'the chips add up to it, rounded to the dirham');
      assert.deepEqual(r.chips, r.books, 'each chip is the sum of its own tickets');
      const n = await page.evaluate(() => { const v = (e) => parseFloat(e.firstElementChild.textContent.replace(/[^\d,]/g, '').replace(',', '.')), L = (q) => [...document.querySelectorAll(q)].map(v); return { team: L('.ns-t .ns-e b'), prod: L('.ns-p>li>b'), old: [...document.querySelectorAll('.dash-standard > *')].filter((e) => e.offsetWidth && !e.matches('.sk-top,.sk-rule,.ns')).length }; });
      assert.ok(Math.abs(n.team.reduce((a, b) => a + b, 0) - r.value) <= n.team.length, 'the team shares out the very same day (' + n.team + ' / ' + r.value + ')');
      assert.ok(n.prod.length && n.prod.reduce((a, b) => a + b, 0) <= r.value + n.prod.length, 'the best sellers never exceed it'); assert.equal(n.old, 0, 'no shipped block shows on the new sheet'); });
    }
    t.step('the same weekday a week before: the tickets say so, for today and for yesterday, and for nothing else');
    const weekday = (range) => page.evaluate((range) => {
      const D = window.KiwiDayReport, B = window.KiwiSkyBooks, sum = (a, z) => B.tickets(a, z).reduce((n, r) => n + Math.round(r.amount * 100), 0) / 100, over = range === 'hier', day = D.shiftDay(D.today(), over ? -1 : 0), a = D.dayBounds(day), b = D.dayBounds(D.shiftDay(day, -7)), S = window.KiwiSkyHome.data;
      const was = sum(b.from, over ? b.to : Math.min(b.to, b.from + Date.now() - a.from)), p = document.querySelector('.sk-wk'), e = p.firstElementChild, r = e.getBoundingClientRect();
      return { t: p.classList.contains('on') ? e.textContent : '', want: was > 0 ? Math.round((S.value / was - 1) * 100) : null, name: new Intl.DateTimeFormat('fr-FR', { weekday: 'long', timeZone: 'UTC' }).format(new Date(day + 'T12:00:00Z')), fits: r.left >= 0 && r.right <= innerWidth };
    }, range);
    for (const range of ['aujourdhui', 'hier']) {
      await page.evaluate((r) => document.querySelector('.sk-top [data-range="' + r + '"]').click(), range); await sleep(900);
      await soon(async () => { const k = await weekday(range); assert.ok(k.want != null, 'the sample has a week of past'); assert.equal(k.t, k.want ? `${Math.abs(k.want)}\u00a0% ${k.want < 0 ? 'de moins' : 'de plus'} que ${k.name} dernier${range === 'hier' ? '' : ' à cette heure'}` : `Autant que ${k.name} dernier${range === 'hier' ? '' : ' à cette heure'}`, range); assert.equal(k.fits, true, 'the line stays on the screen'); });
    }
    await page.evaluate(() => document.querySelector('.sk-top [data-range="septJours"]').click()); await soon(async () => assert.equal((await weekday('hier')).t, '', 'seven days have no weekday')); await page.evaluate(() => document.querySelector('.sk-top [data-range="aujourdhui"]').click()); await soon(async () => assert.notEqual((await weekday('aujourdhui')).t, ''));
    await page.evaluate(() => document.querySelector('.sk-ch button').click()); await soon(async () => assert.equal((await weekday('aujourdhui')).t, '', 'one channel is not the whole day')); await page.evaluate(() => document.querySelector('.sk-ch button').click()); await soon(async () => assert.notEqual((await weekday('aujourdhui')).t, ''));
    t.step('the calendar: nine chosen days are nine days');
    await page.evaluate(() => { scrollTo(0, 0); document.querySelector('.sk-top .dr-pill-custom').click(); }); await page.waitForSelector('.sk-cal .drp-day', { timeout: 25000 }); await sleep(900); await soon(async () => assert.deepEqual(await flaws(page), [], 'nothing ugly on the calendar')); assert.equal(await page.evaluate(() => { const b = document.querySelector('.sk-cal [data-drp-apply]').getBoundingClientRect(); return !!document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2).closest('.sk-cal'); }), true, 'nothing lies over the calendar');
    /* a phone shows one month: the day may be in the one before, or after */
    const pick = (ago) => page.evaluate((ago) => { const D = new Date(Date.now() - ago * 864e5), iso = [D.getFullYear(), D.getMonth() + 1, D.getDate()].map((n) => String(n).padStart(2, '0')).join('-'), at = () => document.querySelector(`.sk-cal .drp-day[data-day="${iso}"]`);
      for (const way of ['prev', 'next']) for (let i = 0; i < 3 && !at(); i++) { const b = document.querySelector(`.sk-cal [data-nav="${way}"]`); if (b && !b.disabled) b.click(); } at().click(); return iso; }, ago);
    assert.deepEqual(await page.evaluate(() => { const e = document.querySelector('.sk-cal .drp-day.is-today'), b = e.getBoundingClientRect(); return [document.querySelectorAll('.sk-cal .drp-month').length, !!document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2).closest('.drp-day.is-today')]; }), [size === 'phone' ? 1 : 2, true], 'today is in sight as soon as it opens');
    await pick(11); await sleep(150); await pick(3); await sleep(150); await page.evaluate(() => document.querySelector('.sk-cal [data-drp-apply]').click()); await sleep(1200);
    await soon(async () => { const nine = await read(page), said = await page.evaluate(() => ({ n: window.KiwiSkyHome.data.a.length, vs: document.querySelector('.sk-vs').textContent, open: !!document.querySelector('.sk-cal') }));
    assert.deepEqual([said.n, said.open], [9, false]); assert.match(said.vs, /9 jours d’avant/); assert.ok(Math.abs(nine.bars - nine.value) < 1.01, 'the nine bars add up to the figure'); assert.equal(nine.shown, cents(nine.value)); });
    await page.evaluate(() => document.querySelector('.sk-top [data-range="aujourdhui"]').click()); await sleep(900);
    t.step('one press on a day is enough, and the calendar is leaving before the bars move'); await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }]);
    await page.evaluate(() => document.querySelector('.sk-top .dr-pill-custom').click()); await page.waitForSelector('.sk-cal .drp-day'); await sleep(900); const one = await pick(6); await sleep(100);
    await page.evaluate(() => { const p = document.querySelector('.sk-cal'), y = p.getBoundingClientRect().top; window.__leaving = null; document.addEventListener('kiwi:sky-turn', () => { window.__leaving = !p.isConnected || +getComputedStyle(p).opacity < .8 || p.getBoundingClientRect().top - y > 40; }, { once: true }); document.querySelector('.sk-cal [data-drp-apply]').click(); });
    await soon(async () => { const day = await read(page), S = await page.evaluate(() => ({ kept: localStorage.kiwiCustomRange || [...Object.keys(localStorage)].filter((k) => /customrange/i.test(k)).map((k) => localStorage[k])[0], gone: !document.querySelector('.sk-cal, .dr-sheet-veil'), leaving: window.__leaving, by: window.KiwiSkyHome.data.by }));
      assert.deepEqual(S, { kept: one + '|' + one, gone: true, leaving: true, by: 'h' }); assert.equal(day.shown, cents(day.value)); });
    await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]); await page.evaluate(() => document.querySelector('.sk-top [data-range="aujourdhui"]').click()); await sleep(900);
    t.step('no ring, no outline, no oval, no cut word');
    await page.evaluate(() => { document.querySelectorAll('.ns-wait').forEach((e) => e.classList.remove('ns-wait')); }); await soon(async () => assert.deepEqual(await flaws(page), []));
    t.step('a press opens the next page, Escape comes back to the same day');
    const bar = () => page.evaluate(() => [...document.querySelectorAll('.topbar button')].filter((e) => e.checkVisibility()).map((e) => e.className.split(' ')[0])), top = await bar();
    const before = (await read(page)).shown; await page.evaluate(() => document.querySelector('.vexel-report-btn').click());
    await page.waitForFunction(() => document.documentElement.dataset.sky === 'page', { timeout: 25000 }); assert.equal(await page.$eval('.sk-own.is', (e) => e.dataset.own), 'rapport');
    await page.keyboard.press('Escape'); await page.waitForFunction(() => document.documentElement.dataset.sky === 'home', { timeout: 25000 }); assert.equal((await read(page)).shown, before); await soon(async () => assert.deepEqual(await bar(), top, 'the top bar is the one of the home again'));
    t.step('the same page in English and in Arabic: same hours, same orders, same amounts');
    const facts = () => page.evaluate(() => { document.querySelectorAll('.ns-wait').forEach((e) => e.classList.remove('ns-wait')); return { hours: [...document.querySelectorAll('.ns-o i')].map((e) => e.style.getPropertyValue('--s')), at: [...document.querySelectorAll('.ns-row')].map((e) => e.dataset.at) }; }), say = async (l) => { await page.evaluate((l) => window.KiwiI18n.setLang(l), l); await sleep(1500); return facts(); };
    /* in Arabic the sign keeps to its number: it would be drawn at the far end of it */
    await say('ar'); await soon(async () => assert.match(await page.$eval('.sk-vs b', (e) => e.textContent), /^\u2066[+−][\d.,\u00a0\u202f ]+\u2069/)); await say('fr');
    for (const lang of ['en', 'ar']) await soon(async () => { const fr = await say('fr'); assert.ok(fr.hours.length > 3 && fr.at.length > 3); assert.deepEqual(await say(lang), fr, lang); }, 40000); await say('fr');
    t.step('signing out is left alone');
    const out = await page.evaluate(() => { const a = document.querySelector('.merchant-logout'); let reached = false; const f = (e) => { reached = true; e.preventDefault(); e.stopImmediatePropagation(); }; a.addEventListener('click', f); a.click(); a.removeEventListener('click', f); return reached && document.documentElement.dataset.sky === 'home'; });
    assert.equal(out, true, 'the preview does not swallow the sign-out link');
  })));
  await h.S.run('every script of the sky has its own version number', async () => {
    /* « sheet.js?v=1 » for a whole night: a browser that had been here kept the old script under the new styles (29 Dec 2026) */
    const list = fs.readFileSync(new URL('../dashboard.html', import.meta.url), 'utf8').match(/\['assets\/sky\/gsap[^\]]*\]/)[0].match(/assets\/sky\/[\w.-]+/g), sealed = fs.readFileSync(new URL('./asset-stamps.json', import.meta.url), 'utf8');
    for (const f of fs.readdirSync(new URL('../assets/sky/', import.meta.url)).filter((x) => /\.(js|css)$/.test(x))) { assert.ok(sealed.includes('"assets/sky/' + f + '"'), f + ' is watched by bump-stamp'); if (f.endsWith('.js')) assert.ok(list.includes('assets/sky/' + f), f + ' is loaded'); }
  });
  await h.S.run('a card put away: one stays at home, the others slide to its place, and no promise takes it', async (t) => {
    const { ctx, page } = await openStore(h, 'cafe', { size: 'wide', data: { storage: { kiwiSky: '1', kiwiDemos: '1' } } }); t.defer(() => ctx.close()); t.watch(page); await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }]);
    await page.waitForFunction(() => window.KiwiSkyHome && window.KiwiSkyHome.up && document.querySelector('[data-ns-x]')); const cards = () => page.evaluate(() => [...document.querySelectorAll('.ns-y article')].filter((e) => e.checkVisibility()).map((e) => e.querySelector('[data-ns-x]').dataset.nsX));
    await page.evaluate(() => document.querySelector('[data-ns-x]').scrollIntoView({ block: 'center' })); await sleep(1600); const all = await cards(); assert.ok(all.length > 1, 'cards to put away: ' + all);
    await page.evaluate(() => { const o = Element.prototype.animate; window.__slid = []; Element.prototype.animate = function (k, ...a) { if (this.matches('.ns-y article')) window.__slid.push(k[0].transform); return o.call(this, k, ...a); }; });
    for (let i = 1; i <= all.length; i++) {
      t.step('put away ' + all[i - 1]); await page.click('[data-ns-x]'); await soon(async () => assert.deepEqual(await cards(), all.slice(i))); await sleep(700);
      assert.equal(await page.evaluate(() => document.documentElement.dataset.sky), 'home', 'still at home'); assert.deepEqual(await cards(), all.slice(i), 'nothing comes to take its place');
      if (i < all.length) { const S = await page.evaluate(() => window.__slid.splice(0)); assert.equal(S.length, all.length - i); assert.ok(S.some((x) => !/translate\(0px, ?0px\)/.test(x)), 'they slide: ' + S); assert.equal(await page.evaluate(() => [...document.querySelectorAll('.ns-y,.ns-y h4,.ns-y p')].filter((e) => e.getAttribute('style')).length), 0, 'and nothing is left of the move'); }
    }
    assert.equal(await page.evaluate(() => document.querySelector('.ns-you').checkVisibility()), false, 'the part leaves with its last card');
  });
  await h.S.run('the code screen', async (t) => {
    const { ctx, page } = await openStore(h, 'cafe', { data: { storage: { kiwiSky: '1' } } }); t.defer(() => ctx.close()); t.watch(page);
    await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForSelector('.sk-pad button', { timeout: 20000 }); await page.waitForFunction(() => window.__kiwiLock && window.KiwiSkyHome && window.KiwiSkyHome.up, { timeout: 20000 });
    t.step('each key fills the next dot and nothing on the page tells which key'); const press = () => page.evaluate(() => { const L = [...document.querySelectorAll('.sk-pad button[data-k]:not([data-k=x])')], b = L[Math.floor(Math.random() * 3) + 3]; b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true })); });
    for (let i = 1; i < 4; i++) { await press(); await sleep(60); assert.deepEqual(await page.$$eval('.kiwi-pin-cell', (L) => L.map((c) => c.classList.contains('is-filled') + c.textContent)), [0, 1, 2, 3].map((k) => k < i ? 'true•' : 'false')); }
    await page.evaluate(() => document.querySelector('.sk-pad [data-k=x]').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }))); await sleep(60); assert.equal(await page.$$eval('.kiwi-pin-cell.is-filled', (L) => L.length), 2, 'the erase key takes one back');
    t.step('the door opens on the home page'); await press(); await press(); await page.waitForFunction(() => document.documentElement.classList.contains('sk-ready') && !document.querySelector('.kiwi-lock'), { timeout: 12000 }); assert.equal((await read(page)).sky, 'home');
  });
  await h.S.run('online, only the shop named in the page has it, and no link or setting gives it to another', async () => {
    const page = fs.readFileSync(new URL('../dashboard.html', import.meta.url), 'utf8'), code = page.split('<script>').find((x) => x.includes('var demosAllowed')).split('</script>')[0];
    const on = (hostname, shop, search = '?sky=1', set = {}, knows = true) => { const at = {}, CSS = { supports: () => knows }, cls = new Set(), root = { setAttribute: (k, v) => { at[k] = v; }, getAttribute: (k) => at[k], classList: { add: (x) => cls.add(x), contains: (x) => cls.has(x), remove() {} } }, kept = { kiwiSky: '1', ...(shop ? { kiwiLiveMerchant: shop } : {}), ...set };
      vm.runInNewContext(code, { document: { documentElement: root, querySelectorAll: () => [], querySelector: () => null, addEventListener() {} }, location: { protocol: 'https:', hostname, search, pathname: '/dashboard.html' }, localStorage: { getItem: (k) => kept[k] ?? null, setItem: (k, v) => { kept[k] = v; }, removeItem: (k) => { delete kept[k]; } }, sessionStorage: { getItem: () => null, setItem() {} }, URLSearchParams, Date, CSS, window: { CSS }, matchMedia: () => ({ matches: false }), navigator: { language: 'fr' } }); return 'data-sky' in at; };
    assert.equal(on('localhost'), true, 'the check itself sees it on'); for (const host of ['kiwi-os.com', 'kiwi-maroc.pages.dev', 'www.kiwi-os.com']) {
      assert.equal(on(host, 'amira-cafe', ''), true, host + ': the test account has it'); assert.equal(on(host, 'amira-cafe', '?sky=0'), false, host + ': it can be turned off'); assert.equal(on(host, 'amira-cafe', '', { kiwiSky: '0' }), false, host + ': and stays off'); assert.equal(on(host, 'amira-cafe', '', {}, false), false, host + ': an iPad too old for its colours keeps today’s look');
      for (const other of [undefined, 'cafe-atlas', 'amira-boutique', 'amira-cafe-2', 'xamira-cafe', 'AMIRA-CAFE']) assert.equal(on(host, other), false, host + ' ' + other); assert.equal(on(host, 'amira-cafe', '?merchant=cafe-atlas'), false, host + ': another shop asked for');
    }
  });
} finally { await h.close(); await h.S.finish(); }
