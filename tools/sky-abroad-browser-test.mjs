#!/usr/bin/env node
// An owner abroad. The same sample at the same instant, read on a screen in Casablanca and on one in New York: every hour,
// every day and every sum must be those of the shop. The bell said « 15:00, now » in Berlin while the till was at 14:00.
import assert from 'node:assert/strict';
import { harness, sleep } from './surface-matrix-lib.mjs';
import { openStore } from './page-template-lib.mjs';

const h = await harness('sky-abroad'), PAGES = ['transactions', 'equipe', 'payroll', 'reservations', 'stock', 'expenses'];
const words = (page, sel) => page.evaluate((sel) => { const e = [...document.querySelectorAll(sel)].find((x) => x.checkVisibility()); return e ? e.innerText.replace(/[\u00a0\u202f \t]+/g, ' ').split(/\n+/).map((x) => x.trim()).filter(Boolean) : []; }, sel);
/* what ticks by the minute may differ by one between two readings */
const still = (L) => L.map((x) => x.replace(/\d+ (min|h( \d\d)?)\b/g, '…').replace(/il y a .*/, '…'));
async function read(t, zone) {
  const { ctx, page } = await openStore(h, 'cafe', { size: 'wide', data: { zone, storage: { kiwiSky: '1', kiwiDemos: '1' } } }); t.defer(() => ctx.close()); t.watch(page);
  await page.waitForFunction(() => window.KiwiSkyHome && window.KiwiSkyHome.up && document.querySelector('.ns-f[data-fig="tx"]'), { timeout: 25000 }); await sleep(2500);
  const out = { zone: await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone), shop: await page.evaluate(() => new Date(window.KiwiHours.wall(Date.now())).toTimeString().slice(0, 5)), row: (await words(page, '.ns-figs')) };
  await page.evaluate(() => document.querySelector('.topbar .bell,.topbar [aria-label*="otification"]').click()); await page.waitForSelector('.pp.bl .bl-t', { visible: true }); out.bell = await words(page, '.pp.bl'); await page.keyboard.press('Escape'); await page.waitForFunction(() => !document.querySelector('.pp'));
  for (const n of PAGES) { await page.evaluate((n) => document.querySelector(`.sidebar nav [data-nav="${n}"]`).click(), n); await page.waitForFunction(() => { const e = document.querySelector('.sk-own.is[data-own]'); return e && e.checkVisibility({ visibilityProperty: true }) && e.innerText.length > 200; }, { timeout: 15000 }); await sleep(1600); out[n] = await words(page, '.sk-own.is[data-own]'); }
  return out;
}
try {
  await h.S.run('the sample read from Casablanca and from New York', async (t) => {
    const [here, away] = await Promise.all([read(t, 'Africa/Casablanca'), read(t, 'America/New_York')]); assert.equal(away.zone, 'America/New_York');
    t.step('« now » in the bell is the hour of the shop'); const at = away.bell.indexOf('Maintenant'); assert.ok(at > 0, away.bell.join(' | ')); const m = (x) => +x.slice(0, 2) * 60 + +x.slice(3, 5); assert.ok(Math.abs(m(away.bell[at - 1]) - m(away.shop)) <= 1, away.bell[at - 1] + ' said, ' + away.shop + ' at the shop');
    for (const k of ['row', 'bell', ...PAGES]) { t.step(k + ': the same words'); const a = still(here[k]), b = still(away[k]); assert.ok(a.length > 3, k + ' was read'); assert.deepEqual(b, a, k); }
  });
} finally { await h.close(); }
await h.S.finish();
