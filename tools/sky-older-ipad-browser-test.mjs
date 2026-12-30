#!/usr/bin/env node
// The new look on an iPad last updated in 2023: no checkVisibility, no idle callback, no drawing in a thread of its own.
// The home is drawn, its chips answer, pages, the bell, the search and a window open, and nothing throws. Older still,
// where its colours cannot be mixed, the shop keeps today's look, whole.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { harness, sleep } from './surface-matrix-lib.mjs';
import { openStore } from './page-template-lib.mjs';

const h = await harness('sky-older-ipad');
/* what Safari 16 does not have */
const older = () => { delete Element.prototype.checkVisibility; delete window.requestIdleCallback; delete window.cancelIdleCallback; delete window.OffscreenCanvas; delete HTMLCanvasElement.prototype.transferControlToOffscreen; };
const oldest = () => { const was = CSS.supports.bind(CSS); CSS.supports = (...a) => (/color-mix/.test(a.join(' ')) ? false : was(...a)); };
const see = (page, sel) => page.waitForFunction((s) => [...document.querySelectorAll(s)].some((e) => e.getClientRects().length && getComputedStyle(e).visibility === 'visible'), { timeout: 15000 }, sel);
const nav = async (page, id) => { await page.evaluate((x) => document.querySelector(`.sidebar nav [data-nav="${x}"]`).click(), id); await see(page, `.sk-own.is[data-own="${id}"] h2, .sk-own.is[data-own="${id}"] h3`); await sleep(500); };

try {
  await h.S.run('an iPad of 2023 has the whole new look', async (t) => {
    const { ctx, page } = await openStore(h, 'cafe', { size: 'tablet', data: { storage: { kiwiSky: '1' }, before: older } }); t.defer(() => ctx.close()); t.watch(page);
    await page.waitForFunction(() => window.KiwiSkyHome && window.KiwiSkyHome.up, { timeout: 25000 });
    t.step('what it did not know is given to it, and says the same thing'); assert.deepEqual(await page.evaluate(() => { const e = document.createElement('div'); e.innerHTML = '<p style="opacity:0"><b>a</b></p><p style="display:none"><b>b</b></p><p style="visibility:hidden"><b>c</b></p><p><b>d</b></p>'; document.body.append(e); const L = [...e.querySelectorAll('b')], r = [L.map((b) => b.checkVisibility()), L.map((b) => b.checkVisibility({ opacityProperty: true, visibilityProperty: true }))]; e.remove(); return [...r, L[3].checkVisibility()]; }), [[true, false, true, true], [false, false, false, true], false]);
    t.step('the sales are drawn, and a chosen channel redraws them'); const ink = () => page.evaluate(() => { const c = document.querySelector('.sk-plot canvas'), x = c && c.getContext('2d'); if (!x) return -1; const d = x.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 40) if (d[i] > 20) n += 1; return n; }); assert.ok(await ink() > 40, 'the bars are on the screen'); await page.evaluate(() => document.querySelector('.sk-ch button').click()); await sleep(1200); assert.ok(await ink() > 40);
    for (const id of ['transactions', 'stock', 'menu', 'reservations']) { t.step('page ' + id); await nav(page, id); }
    t.step('the bell and the search open'); await page.evaluate(() => document.querySelector('.topbar [data-action="notifications"]').click()); await see(page, '.pp.bl'); await page.keyboard.press('Escape'); await page.waitForFunction(() => !document.querySelector('.pp.bl'), { timeout: 8000 }); await page.keyboard.down('Control'); await page.keyboard.press('k'); await page.keyboard.up('Control'); await see(page, '.fd'); await page.keyboard.press('Escape');
  });
  await h.S.run('older still, today’s look stays, whole', async (t) => {
    const { ctx, page } = await openStore(h, 'cafe', { size: 'tablet', data: { storage: { kiwiSky: '1' }, before: oldest } }); t.defer(() => ctx.close()); t.watch(page);
    assert.deepEqual(await page.evaluate(() => [document.documentElement.hasAttribute('data-sky'), !!document.querySelector('script[src*="assets/sky/"], link[href*="assets/sky/"]'), !!document.querySelector('.sidebar [data-nav="transactions"]').getClientRects().length]), [false, false, true]);
  });
  await h.S.run('no file of the new look is written with what such an iPad cannot even read', async () => {
    /* a look-behind in one regular expression, and Safari before 16.4 refuses the whole file */
    const L = fs.readdirSync(new URL('../assets/sky/', import.meta.url)).filter((f) => f.endsWith('.js') && !/gsap/.test(f)); assert.ok(L.length > 60);
    assert.deepEqual(L.filter((f) => /\(\?<[=!]/.test(fs.readFileSync(new URL('../assets/sky/' + f, import.meta.url), 'utf8'))), []);
  });
} finally { await h.close(); }
await h.S.finish();
