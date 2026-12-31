#!/usr/bin/env node
// Every page of the menu and every tab of it, in two sample shops: each is a drawn page, never a 404, and whatever can
// be pressed or written in has a name of its own, read by a screen reader or by a voice (« Plats, English » for a
// field of the translations: its line and its column).
import assert from 'node:assert/strict';
import { harness, sleep } from './surface-matrix-lib.mjs';
import { openStore } from './page-template-lib.mjs';

const h = await harness('sky-names'), ROW = '.sk-own.is[data-own] .lv-tabs, .sk-own.is[data-own] [role=tablist]';
const unnamed = (page) => page.evaluate(() => {
  const root = document.documentElement.dataset.sky === 'home' ? document.querySelector('#kw-main') : document.querySelector('.sk-own.is[data-own]'), T = (e) => (e ? e.textContent.trim() : ''), L = [...root.querySelectorAll('input,select,textarea,button,[role=button],a[href]')].filter((e) => !e.closest('[inert]') /* what waits behind the home cannot be reached */ && e.checkVisibility({ visibilityProperty: true }));
  return { n: L.length, bad: L.filter((e) => { const f = /INPUT|SELECT|TEXTAREA/.test(e.tagName); return !(e.getAttribute('aria-label') || (e.getAttribute('aria-labelledby') || '').split(' ').map((i) => i && T(document.getElementById(i))).join('') || [...(e.labels || [])].map(T).join('') || e.title || (f ? e.placeholder : T(e))).trim(); }).map((e) => `${e.localName}.${e.className} in « ${T(e.parentElement).slice(0, 60)} »`) };
});
try {
  await Promise.all(['cafe', 'boutique'].map((store) => h.S.run(store, async (t) => {
    const { ctx, page } = await openStore(h, store, { size: 'wide', data: { storage: { kiwiSky: '1', kiwiDemos: '1' } } }); t.defer(() => ctx.close()); t.watch(page);
    await page.waitForFunction(() => document.documentElement.classList.contains('sk-ready') && window.KiwiSkyTrip, { timeout: 25000 }); await sleep(1200); let seen = 0;
    const look = async (where) => { const r = await unnamed(page); seen += r.n; assert.deepEqual(r.bad, [], `${where}: everything has a name`); };
    t.step('the home'); await look('the home');
    const navs = await page.evaluate(() => [...document.querySelectorAll('.sidebar nav a[data-nav]')].filter((a) => !a.hidden && a.dataset.nav !== 'accueil').map((a) => a.dataset.nav)); assert.ok(navs.length > 10, 'the menu was read');
    for (const nav of navs) {
      t.step(nav); await page.evaluate((x) => document.querySelector(`.sidebar [data-nav="${x}"]`).click(), nav); await page.waitForFunction(() => { const o = document.querySelector('.sk-own.is[data-own]'); return document.documentElement.dataset.sky === 'page' && window.KiwiSkyTrip.page && o && o.innerText.length > 60; }, { timeout: 25000 }); await sleep(900); await look(nav);
      const tabs = await page.evaluate((q) => { const g = document.querySelector(q); return g ? [...g.querySelectorAll('button')].map((b) => b.textContent.trim()) : []; }, ROW);
      for (const tab of tabs.slice(1)) { const ok = await page.evaluate((q, x) => { const g = document.querySelector(q), b = g && [...g.querySelectorAll('button')].find((e) => e.textContent.trim() === x); if (b) b.click(); return !!b; }, ROW, tab); if (!ok) continue; await sleep(700); assert.ok(await page.evaluate(() => !!window.KiwiSkyTrip.page), `${nav}, ${tab}: a drawn page`); await look(`${nav}, ${tab}`); }
    }
    assert.ok(seen > 500, `${seen} buttons and fields were read`);
  })));
} finally { await h.close(); }
await h.S.finish();
