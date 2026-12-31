#!/usr/bin/env node
/* Every dashboard subpage, in every trade, obeys the one page template
 * (docs/specs/page-template.md). Real browser, demo data, pinned clock.
 * The baseline (tools/page-template-baseline.json) holds what is still owed,
 * per page and rule; it only goes down (KIWI_UPDATE_TEMPLATE_BASELINE=1).
 *
 * By hand: --store a,b --nav x,y --size wide|laptop|portrait|phone --lang fr|en|ar
 *          --theme light|dark --shots <dir> --json <file> --all (print every issue) */
import fs from 'node:fs';
import path from 'node:path';
import { harness, root, SIZES } from './surface-matrix-lib.mjs';
import { STORES, SHARED, openStore, navsOf, openNav, audit, seedExpenses, dataPages } from './page-template-lib.mjs';

const arg = (k, d = '') => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : (process.argv[i + 1] || '').startsWith('--') || process.argv[i + 1] === undefined ? '1' : process.argv[i + 1]; };
const hand = process.argv.length > 2;
/* A misspelt size used to fall back in silence and prove nothing. */
for (const [k, d, ok] of [['size', 'wide', Object.keys(SIZES)], ['lang', 'fr', ['fr', 'en', 'ar']], ['theme', 'light', ['light', 'dark']]]) if (!ok.includes(arg(k, d))) { console.error(`✗ unknown --${k} "${arg(k, d)}", expected ${ok.join(', ')}`); process.exit(2); }
const file = path.join(root, 'tools/page-template-baseline.json');
const base = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { issues: {}, actions: {} };
const h = await harness('page-template');
const results = {};
/* Destinations that are not a page of their own. Any other one the guard never opened is a page
 * nobody looks at: four of them kept the old design for months (18 Dec 2026). */
const NOT_A_PAGE = {
  accueil: 'the home page, outside the template by decision', assistant: 'full-screen panel',
  orders: 'opens the home page', terminals: 'opens the home page', 'transactions-day': 'opens the home page',
  hotes: 'opens clients-directory', conformite: 'opens the daily report', reglements: 'opens the daily report', fournisseurs: 'a tab of the stock page',
  suppliers: 'the old grocery sheet: the supermarket uses fournisseurs', weighed: 'the old grocery sheet: the supermarket weighs from the product page',
};
const offered = new Set(), opened = new Set();

/* Which cells to visit: a page shared by every trade is measured once. */
const cells = [];
const one = { size: arg('size', 'wide'), locale: arg('lang', 'fr'), theme: arg('theme', 'light') };
if (hand) for (const s of arg('store', 'cafe').split(',')) cells.push({ store: s, navs: arg('nav') ? arg('nav').split(',') : null, ...one });
else {
  for (const s of Object.keys(STORES)) cells.push({ store: s, own: s !== 'cafe', size: 'wide', locale: 'fr', theme: 'light' });
  for (const s of ['cafe', 'boutique', 'spa', 'hotel', 'pressing']) cells.push({ store: s, own: s !== 'cafe', size: 'phone', locale: 'fr', theme: 'light' });
  /* The other shapes of the same page: Arabic and dark, a small laptop, a tablet held upright. */
  for (const s of ['cafe', 'hotel']) cells.push({ store: s, own: s !== 'cafe', size: 'wide', locale: 'ar', theme: 'dark' });
  for (const s of ['cafe', 'hotel']) cells.push({ store: s, own: s !== 'cafe', size: 'laptop', locale: 'fr', theme: 'light' });
  for (const s of ['cafe', 'spa']) cells.push({ store: s, own: s !== 'cafe', size: 'portrait', locale: 'ar', theme: 'light' });
}
/* Then the pages the server fills, with the invented answers of tools/page-template-data/. */
const DATA = await dataPages();
for (const c of cells.slice()) for (const [nav, d] of Object.entries(DATA)) {
  if (d.stores.includes(c.store) && (!c.navs || c.navs.includes(nav))) cells.push({ ...c, own: false, navs: [nav], data: d });
}
const shots = arg('shots'); if (shots) fs.mkdirSync(shots, { recursive: true });

async function visit(c) {
  const { ctx, page } = await openStore(h, c.store, c);
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  try {
    if (c.data?.prepare) await c.data.prepare(page);
    const navs = c.navs || (await navsOf(page)).filter((n) => !c.own || !SHARED.includes(n));
    if (!hand) for (const k of await page.evaluate(() => Object.keys(window.Kiwi.handlers))) if (k.startsWith('nav-')) offered.add(k.slice(4));
    for (const nav of navs) {
      opened.add(nav);
      const key = [c.store, nav + (c.data ? '+data' : ''), c.size, c.locale, c.theme].join('/');
      try {
        errors.length = 0;
        await openNav(page, nav);
        if (nav === 'expenses' && c.store === 'cafe') { await seedExpenses(page); await openNav(page, 'reports'); await openNav(page, nav); }
        const r = await audit(page);
        if (errors.length) r.issues.push({ rule: 'error', at: 'script', got: errors[0].slice(0, 160), n: errors.length });
        results[key] = r;
        const shoot = async (name) => {
          if (!shots) return;
          const size = await page.evaluate(() => ({ w: innerWidth, h: Math.min(3200, Math.max(innerHeight, document.documentElement.scrollHeight)) }));
          await page.screenshot({ path: path.join(shots, name.replaceAll('/', '-') + '.png'), clip: { x: 0, y: 0, width: size.w, height: size.h }, captureBeyondViewport: true });
        };
        await shoot(key);
        /* Every tab of the page counts as a page: a hidden view drifts unseen. */
        const views = await page.evaluate(() => [...document.querySelectorAll('#kw-main .kpg-tabs [data-kpg-item]')].filter((e) => e.offsetWidth).length);
        for (let i = 1; i < views; i++) {
          errors.length = 0;
          const gone = await page.evaluate((n) => { const t = [...document.querySelectorAll('#kw-main .kpg-tabs [data-kpg-item]')].filter((e) => e.offsetWidth)[n]; if (!t || t.disabled) return true; t.click(); return false; }, i);
          if (gone) break;
          await new Promise((ok) => setTimeout(ok, 900));
          const v = await audit(page);
          if (errors.length) v.issues.push({ rule: 'error', at: 'script', got: errors[0].slice(0, 160), n: errors.length });
          const name = key.replace('/' + c.size + '/', '~' + i + '/' + c.size + '/');
          results[name] = v; r.actions = [...new Set([...r.actions, ...v.actions])].sort();
          await shoot(name);
        }
        /* Inner views of a filled page: one list, one order, one customer. */
        for (const [n, sel] of (c.data?.steps || []).entries()) {
          errors.length = 0;
          const name = key.replace('/' + c.size + '/', '.' + (n + 1) + '/' + c.size + '/');
          if (typeof sel === 'string') { if (n === 0 && views) await page.evaluate(() => { const t = [...document.querySelectorAll('#kw-main .kpg-tabs [data-kpg-item]')].find((e) => e.offsetWidth); if (t) t.click(); }); await new Promise((ok) => setTimeout(ok, 700)); await page.waitForSelector(sel, { timeout: 8000 }); await page.evaluate((q) => document.querySelector(q).click(), sel); }
          else await sel(page);
          await new Promise((ok) => setTimeout(ok, 900));
          const v = await audit(page);
          if (errors.length) v.issues.push({ rule: 'error', at: 'script', got: errors[0].slice(0, 160), n: errors.length });
          results[name] = v; await shoot(name);
        }
      } catch (e) { results[key] = { issues: [{ rule: 'open', at: nav, got: e.message.slice(0, 160), n: 1 }], actions: [] }; }
    }
  } finally { await ctx.close().catch(() => {}); }
}
const queue = cells.slice();
await Promise.all([0, 1, 2].map(async () => { while (queue.length) await visit(queue.shift()); }));
await h.close();

const count = (r) => r.issues.reduce((o, i) => { o[i.rule] = (o[i.rule] || 0) + i.n; return o; }, {});
const keys = Object.keys(results).sort();
if (arg('json')) fs.writeFileSync(arg('json'), JSON.stringify(results, null, 1));
if (process.env.KIWI_UPDATE_TEMPLATE_BASELINE === '1' && !hand) {
  const issues = {}, actions = {};
  for (const k of keys) { const c = count(results[k]); for (const r of Object.keys(c)) if (base.issues[k] && !(c[r] <= (base.issues[k][r] ?? 0)) && Object.keys(base.issues).length) { console.log(`  ✗ ${k} · ${r} rose to ${c[r]}; the baseline only goes down`); process.exitCode = 1; } if (Object.keys(c).length) issues[k] = c; if (/\/wide\/fr\/light$/.test(k) && !k.includes('~')) actions[k] = [...new Set([...(base.actions[k] || []), ...results[k].actions])].sort(); }
  if (!process.exitCode) { fs.writeFileSync(file, JSON.stringify({ note: 'What each page still owes the page template. Only goes down. actions: the functions a page offered, none may disappear.', issues, actions }, null, 1) + '\n'); console.log('✓ baseline written, ' + keys.length + ' pages'); }
  process.exit(process.exitCode || 0);
}
let red = 0, owed = 0;
const unseen = [...offered].filter((n) => !opened.has(n) && !NOT_A_PAGE[n]).sort();
if (unseen.length) { red++; console.log('✗ pages no one checks: ' + unseen.join(', ') + ' · add tools/page-template-data/<name>.mjs, or say why in NOT_A_PAGE'); }
for (const k of keys) {
  const c = count(results[k]), b = hand ? {} : base.issues[k] || {};
  const bad = Object.keys(c).filter((r) => c[r] > (b[r] || 0));
  const lost = (base.actions[k] || []).filter((a) => !results[k].actions.includes(a));
  owed += Object.values(c).reduce((a, n) => a + n, 0);
  if (!bad.length && !lost.length) { if (hand) console.log('✓ ' + k); continue; }
  red++;
  console.log(`✗ ${k} · ${results[k].title || ''} · ${bad.map((r) => r + ' ' + c[r] + (b[r] ? ' (was ' + b[r] + ')' : '')).join(', ')}`);
  for (const i of results[k].issues.filter((x) => bad.includes(x.rule)).slice(0, arg('all') ? 400 : 12)) console.log(`    ${i.rule.padEnd(9)} ${i.at} · ${i.got}${i.n > 1 ? ' ×' + i.n : ''}`);
  if (lost.length) console.log('    lost functions: ' + lost.join(', '));
}
console.log(red ? `\n✗ ${red} of ${keys.length} pages break the template (${owed} points)` : `✓ ${keys.length} subpages follow the page template${owed ? ` (${owed} points still owed in the baseline)` : ''}`);
process.exit(red ? 1 : 0);
