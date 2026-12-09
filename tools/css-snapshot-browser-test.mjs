#!/usr/bin/env node
/* Kiwi · css-snapshot-browser-test · the screens a stylesheet change must not move.
 *
 * Every screen of tools/css-screens.mjs (the dashboard and its pages, the
 * floor plan, the tills in both designs, the serveur, the public site,
 * OrderPro), light and dark, phone and desktop, compared with its baseline
 * in tools/__screenshots__/css-snapshot/. Demo data only, the clock pinned to
 * 15:00 on a fixed day, animations at rest: two runs paint the same pixels.
 *
 * Written for the CSS clean-up of December 2026 (fold the skins, drop the
 * `!important`, split the big stylesheets with no visible change), and kept
 * as a guard: a stylesheet edit that moves a screen nobody meant to move goes
 * red here. When the change is meant, rerun with KIWI_UPDATE_SNAPSHOTS=1 and
 * look at the new pictures before committing them. For a finer check while
 * refactoring (every element's computed style, off screen too) use
 * tools/css-equivalence.mjs against a checkout of the base commit.
 *
 *   node tools/css-snapshot-browser-test.mjs [cell-regex]
 */
import { serve, launch, cells, openCell, ROOT } from './css-screens.mjs';
import { suite, expectScreenshot } from './browser-trace.mjs';

console.log('css-snapshot-browser-test');
const browser = await launch();
if (!browser) { console.log('○ skip: Chromium or puppeteer-core unavailable, browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }
const server = await serve(ROOT);
const s = suite('css-snapshot', { browser });
const list = cells(process.argv[2] ? new RegExp(process.argv[2]) : null);
const jobs = Math.max(1, Number(process.env.KIWI_CSS_SNAPSHOT_JOBS || 3));
let next = 0, checked = 0;

async function worker() {
  while (next < list.length) {
    const cell = list[next++];
    await s.run(cell.key, async (t) => {
      t.step('open ' + cell.key);
      const { ctx, page } = await openCell(browser, server.base, cell);
      t.defer(() => ctx.close());
      t.watch(page);
      /* 0.2 % of the screen may differ: the stock page's weekly material cost
         is computed from the live clock and moves a digit or two between runs. */
      const r = await expectScreenshot(t, page, cell.key, { page });
      checked++;
      console.log(`  ✓ ${cell.key}${r.written ? ' (baseline written)' : ''}`);
    });
  }
}
await Promise.all(Array.from({ length: jobs }, worker));
server.close();
console.log(`✓ css-snapshot-browser-test · ${checked} of ${list.length} screens match their baseline`);
await s.finish();
