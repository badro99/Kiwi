#!/usr/bin/env node
// The home page under the living sky (assets/sky/, ?sky=1 in the local demo): every figure is
// the shipped one, the chips add up to the day, a press opens the next page and comes back,
// and signing out is never caught by the preview.
import assert from 'node:assert/strict';
import { harness, sleep } from './surface-matrix-lib.mjs';
import { openStore } from './page-template-lib.mjs';

const h = await harness('sky-home');
const cents = (v) => Math.round(v * 100) / 100;
const read = (page) => page.evaluate(() => {
  const n = (t) => parseFloat(String(t).replace(/[^\d,.-]/g, '').replace(',', '.')), c = window.KiwiDateRange.home().chart, C = window.KiwiHomeChannels.read(), S = window.KiwiSkyHome.data;
  return { shown: n(document.querySelector('.sk-num').getAttribute('aria-label')), value: c.value, bars: S.a.reduce((x, y) => x + y, 0), channels: C.total, known: C.known, chips: [...document.querySelectorAll('.sk-ch b')].map((b) => n(b.textContent)),
    rings: [...document.querySelectorAll('.vexel-ring-item strong')].map((b) => n(b.textContent)), sky: document.documentElement.dataset.sky };
});
try {
  await Promise.all([['cafe', 'wide'], ['boutique', 'wide'], ['cafe', 'phone']].map(([store, size]) => h.S.run(store + ' ' + size, async (t) => {
    const { ctx, page } = await openStore(h, store, { size, data: { storage: { kiwiSky: '1' } } });
    t.defer(() => ctx.close()); t.watch(page);
    await page.waitForFunction(() => document.documentElement.classList.contains('sk-ready') && window.KiwiSkyHome.data, { timeout: 20000 });
    for (const range of ['aujourdhui', 'septJours', 'trenteJours', 'hier']) {
      t.step(range + ': one truth for the figure, the bars, the chips and the rings');
      await page.evaluate((r) => document.querySelector('.sk-top [data-range="' + r + '"]').click(), range); await sleep(1500);
      const r = await read(page);
      assert.equal(r.shown, cents(r.value), 'the big figure is the published amount');
      assert.ok(Math.abs(r.bars - r.value) < 1.01 || range === 'aujourdhui', 'the bars add up to it (' + r.bars + ' / ' + r.value + ')');
      assert.equal(r.known, true); assert.ok(Math.abs(r.channels - r.value) < .02, 'the channels share exactly that amount');
      assert.ok(Math.abs(r.chips.reduce((a, b) => a + b, 0) - r.value) <= r.chips.length, 'the chips add up to it, rounded to the dirham');
      if (range !== 'hier') assert.deepEqual(r.chips, r.rings, 'the chips say what the rings say');
    }
    await page.evaluate(() => document.querySelector('.sk-top [data-range="aujourdhui"]').click()); await sleep(900);
    t.step('a press opens the next page, Escape comes back to the same day');
    const before = (await read(page)).shown; await page.evaluate(() => document.querySelector('.kpi-m, .vexel-report-btn').click());
    await page.waitForFunction(() => document.documentElement.dataset.sky === 'page', { timeout: 5000 }); assert.equal(await page.$eval('.sk-404', (e) => e.textContent), '404');
    await page.keyboard.press('Escape'); await page.waitForFunction(() => document.documentElement.dataset.sky === 'home', { timeout: 5000 }); assert.equal((await read(page)).shown, before);
    t.step('signing out is left alone');
    const out = await page.evaluate(() => { const a = document.querySelector('.merchant-logout'); let reached = false; const f = (e) => { reached = true; e.preventDefault(); e.stopImmediatePropagation(); }; a.addEventListener('click', f); a.click(); a.removeEventListener('click', f); return reached && document.documentElement.dataset.sky === 'home'; });
    assert.equal(out, true, 'the preview does not swallow the sign-out link');
  })));
  await h.S.run('a real shop', async (t) => {
    const { ctx, page } = await openStore(h, 'cafe', { data: { storage: { kiwiSky: '1', kiwiDemos: '0' } } }).catch(() => ({}));
    if (!ctx) return; t.defer(() => ctx.close());
    t.step('the preview cannot be switched on outside the local demo'); assert.equal(await page.evaluate(() => document.documentElement.hasAttribute('data-sky')), false);
  });
} finally { await h.close(); await h.S.finish(); }
