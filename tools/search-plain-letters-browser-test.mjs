#!/usr/bin/env node
// Nobody types the accents of a search. « creme » finds the crème brûlée, « oeuf » the tajine kefta œuf, « metro » the
// supplier Métro, « cafe » the customer Café Rif; and the name of a section finds what stands in it. Each search
// is typed in the field of its own page, in the sample shops, and what stays on the page is read.
import assert from 'node:assert/strict';
import { harness, sleep } from './surface-matrix-lib.mjs';
import { openStore } from './page-template-lib.mjs';

const h = await harness('search-plain-letters');
/* [page, the tab to press first, what is typed, a name that must stay, one that must go] */
const SHOPS = {
  cafe: [['menu', '', 'creme', 'Crème brûlée', 'Café noir'], ['menu', '', 'oeuf', 'Tajine kefta œuf', 'Café noir'], ['menu', '', 'BOISSONS', 'Café noir', 'Crème brûlée'], ['menu', '', 'entrees', 'Salade marocaine', 'Café noir'], ['stock', '', 'oeufs', 'Œufs', 'Poulet entier'], ['stock', 'Fournisseurs', 'metro', 'Métro Casablanca', 'Boucherie Errazi']],
  boutique: [['credit', 'Tous les débiteurs', 'cafe', 'Café Rif', ''], ['stock', 'Articles & stock', 'chale', 'Châle', 'Babouche']]
};
try {
  for (const [store, L] of Object.entries(SHOPS)) await h.S.run(store, async (t) => {
    const { ctx, page } = await openStore(h, store, { size: 'wide', data: { storage: { kiwiSky: '1', kiwiDemos: '1' } } }); t.defer(() => ctx.close()); t.watch(page);
    await page.waitForFunction(() => document.documentElement.classList.contains('sk-ready') && window.KiwiSkyTrip, { timeout: 25000 }); let at = '';
    for (const [nav, tab, typed, stays, goes] of L) {
      t.step(`${nav} ${tab}: « ${typed} » finds « ${stays} »`);
      if (at !== nav + tab) { await page.evaluate((n) => document.querySelector(`.sidebar [data-nav="${n}"]`).click(), nav); await page.waitForFunction((n) => { const o = document.querySelector('.sk-own.is[data-own]'); return document.documentElement.dataset.sky === 'page' && o && o.innerText.length > 120; }, { timeout: 25000 }, nav); await sleep(1200); if (tab) { await page.evaluate((x) => [...document.querySelectorAll('.sk-own.is[data-own] button')].find((b) => b.offsetWidth && b.textContent.trim().startsWith(x)).click(), tab); await sleep(1200); } at = nav + tab; }
      const f = await page.waitForFunction(() => [...document.querySelectorAll('.sk-own.is[data-own] input')].find((i) => i.checkVisibility() && /text|search/.test(i.type) && /cherch|client|article|fournisseur/i.test(i.placeholder)), { timeout: 15000 });
      const list = () => page.evaluate(() => { const o = document.querySelector('.sk-own.is[data-own]'), i = [...o.querySelectorAll('input')].find((x) => x.checkVisibility() && /cherch|client|article|fournisseur/i.test(x.placeholder)), y = i.getBoundingClientRect().bottom; return [...o.querySelectorAll('b,strong,h3,h4,span')].filter((x) => !x.children.length && x.checkVisibility() && x.getBoundingClientRect().top > y).map((x) => x.textContent.trim()).join('\n'); });
      const before = await list(); if (goes) assert.ok(before.includes(goes), `${goes} is on the page before anything is typed`); assert.ok(before.includes(stays), `${stays} is on the page before anything is typed`);
      await f.evaluate((e) => e.focus()); await page.keyboard.type(typed, { delay: 60 }); await sleep(900); const after = await list();
      assert.ok(after.includes(stays), `${typed}: ${stays} is found`); if (goes) assert.ok(!after.includes(goes), `${typed}: ${goes} is not what was asked for`);
      for (let n = typed.length; n; n--) await page.keyboard.press('Backspace'); await sleep(700);
    }
  });
} finally { await h.close(); }
await h.S.finish();
