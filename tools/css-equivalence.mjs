#!/usr/bin/env node
/* Kiwi · css-equivalence.mjs · did a stylesheet refactor change anything?
 *
 *   node tools/css-equivalence.mjs <base-checkout> [cell-regex] [--jobs N]
 *
 * Opens every screen of tools/css-screens.mjs twice, once served from
 * <base-checkout> (a worktree at the commit before the refactor) and once
 * from this checkout, and compares the computed style of every element,
 * shadow roots included, plus its ::before / ::after / ::placeholder /
 * ::marker. A pixel comparison only sees what is on screen; this sees the
 * rows below the fold, the hidden drawer, the colour of a border one pixel
 * wide. Removing an `!important`, folding two values into one token or
 * splitting a stylesheet is safe on a screen only when nothing differs here.
 *
 * Noise (a clock, a value drawn at load) is learned, not guessed: a property
 * that differs between two loads of the base is left out for that cell.
 *
 * Exit 0 when every cell is equal, 1 when one differs (the first differences
 * are printed: element path, property, base value → new value). Not a gate
 * suite: it needs a second checkout, so it is a tool for the refactor. */
import { serve, launch, cells, openCell } from './css-screens.mjs';

const args = process.argv.slice(2);
const jobsAt = args.indexOf('--jobs');
const jobs = jobsAt >= 0 ? Number(args.splice(jobsAt, 2)[1]) : 3;
const [baseRoot, filterSrc] = args;
if (!baseRoot) { console.error('usage: node tools/css-equivalence.mjs <base-checkout> [cell-regex] [--jobs N]'); process.exit(2); }

/* In the page: every element (document and open shadow roots), keyed by its
   path, with its computed style. `full` returns the values, otherwise a hash. */
function dump(full, only) {
  const SKIP = new Set(['SCRIPT', 'STYLE', 'LINK', 'META', 'TITLE', 'HEAD', 'NOSCRIPT', 'TEMPLATE']);
  const hash = (str) => { let h1 = 0xdeadbeef, h2 = 0x41c6ce57; for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); } h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909); h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909); return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36); };
  const props = Array.from(getComputedStyle(document.documentElement)).sort();   // custom properties come in load order
  const origin = location.origin;
  const want = only ? new Set(only) : null;
  const out = [];
  /* One string per element and pseudo: the values in a fixed property order,
     the server's origin taken out of url()s (the two checkouts run on two ports). */
  const valuesOf = (cs) => { let v = ''; for (const p of props) v += cs.getPropertyValue(p) + '\u0001'; return v.split(origin).join(''); };
  const recordOf = (el) => {
    const rec = { self: valuesOf(getComputedStyle(el)) };
    for (const ps of ['::before', '::after']) { const cs = getComputedStyle(el, ps); if (cs.content !== 'none' && cs.content !== 'normal') rec[ps] = valuesOf(cs); }
    if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') rec['::placeholder'] = valuesOf(getComputedStyle(el, '::placeholder'));
    if (getComputedStyle(el).display === 'list-item') rec['::marker'] = valuesOf(getComputedStyle(el, '::marker'));
    return rec;
  };
  const expand = (rec) => { const o = {}; for (const [k, v] of Object.entries(rec)) { const vals = v.split('\u0001'); const m = {}; props.forEach((p, i) => { m[p] = vals[i]; }); o[k] = m; } return o; };
  const visit = (root, prefix) => {
    const walk = (el, key) => {
      if (SKIP.has(el.tagName) || el.hasAttribute('data-css-screens')) return;
      if (!want || want.has(key)) { const rec = recordOf(el); out.push([key, full ? expand(rec) : hash(JSON.stringify(rec))]); }
      if (el.shadowRoot) visit(el.shadowRoot, key + '/#shadow');
      let i = 0;
      for (const c of el.children) { i++; walk(c, key + '/' + c.tagName.toLowerCase() + (c.id ? '#' + c.id : '') + ':' + i); }
    };
    let i = 0;
    for (const c of root.children) { i++; walk(c, prefix + '/' + c.tagName.toLowerCase() + (c.id ? '#' + c.id : '') + ':' + i); }
  };
  visit(document, '');
  return out;
}

const changedProps = (a, b) => {
  const out = [];
  for (const part of new Set([...Object.keys(a || {}), ...Object.keys(b || {})])) {
    const x = (a && a[part]) || {}, y = (b && b[part]) || {};
    for (const p of new Set([...Object.keys(x), ...Object.keys(y)])) if (x[p] !== y[p]) out.push([part === 'self' ? p : part + ' ' + p, x[p], y[p]]);
  }
  return out;
};

const browser = await launch();
if (!browser) { console.log('○ skip: Chromium or puppeteer-core unavailable'); process.exit(0); }
const base = await serve(baseRoot);
const mine = await serve(process.cwd());
const list = cells(filterSrc ? new RegExp(filterSrc) : null);
let bad = 0, i = 0;

async function load(server, cell) {
  for (let attempt = 0; ; attempt++) {
    try { return await openCell(browser, server.base, cell); }
    catch (e) { if (attempt >= 1) throw e; }
  }
}

/* A page that still changes (a class added a second after load, a late
   render) is read again until two reads half a second apart agree. */
async function settled(page) {
  let prev = JSON.stringify(await page.evaluate(dump, false, null));
  for (let k = 0; k < 12; k++) {
    await new Promise((r) => setTimeout(r, 500));
    const cur = JSON.stringify(await page.evaluate(dump, false, null));
    if (cur === prev) return JSON.parse(cur);
    prev = cur;
  }
  return JSON.parse(prev);
}

async function compare(cell) {
  const [a, b] = await Promise.all([load(base, cell), load(mine, cell)]);
  try {
    const [ha, hb] = await Promise.all([settled(a.page), settled(b.page)]);
    const ma = new Map(ha), mb = new Map(hb);
    const missing = ha.filter(([k]) => !mb.has(k)).map(([k]) => k), extra = hb.filter(([k]) => !ma.has(k)).map(([k]) => k);
    const diff = ha.filter(([k, h]) => mb.has(k) && mb.get(k) !== h).map(([k]) => k);
    if (!diff.length) { console.log(`  ✓ ${cell.key} · ${ha.length} elements equal${missing.length + extra.length ? ` · ${missing.length + extra.length} nodes in one load only (live page)` : ''}`); return; }
    /* Learn the noise: a second load of the base, same cell. */
    const n = await load(base, cell);
    let noisy;
    try {
      await settled(n.page);
      const [fa, fn] = await Promise.all([a.page.evaluate(dump, true, diff), n.page.evaluate(dump, true, diff)]);
      const mn = new Map(fn);
      noisy = new Map(fa.map(([k, rec]) => [k, new Set(changedProps(rec, mn.get(k)).map(([p]) => p))]));
      var fullA = new Map(fa);
    } finally { await n.ctx.close(); }
    const fb = new Map(await b.page.evaluate(dump, true, diff));
    if (process.env.KIWI_EQ_DEBUG) { const c = {}; for (const k of diff) for (const [p, x, y] of changedProps(fullA.get(k), fb.get(k))) { c[p] = c[p] || [0, x, y]; c[p][0]++; } console.log(cell.key, JSON.stringify(Object.entries(c).sort((u, v) => v[1][0] - u[1][0]).slice(0, 5)).slice(0, 600)); }
    const real = [];
    for (const k of diff) {
      if (!fullA.has(k) || !fb.has(k)) continue;   // the node moved between two reads: a live page, not a style
      const ch = changedProps(fullA.get(k), fb.get(k)).filter(([p]) => !(noisy.get(k) || new Set()).has(p));
      if (ch.length) real.push([k, ch]);
    }
    /* A stylesheet cannot add or remove an element: a node present in one load
       only (a toast, a list that grew) is the live page, never the CSS. */
    const moved = missing.length || extra.length ? ` · ${missing.length + extra.length} nodes in one load only (live page)` : '';
    if (!real.length) { console.log(`  ✓ ${cell.key} · ${ha.length} elements equal${diff.length ? ` (${diff.length} only differ like two loads of the base do)` : ''}${moved}`); return; }
    bad++;
    console.log(`  ✗ ${cell.key} · ${real.length} elements differ${moved}`);
    for (const [k, ch] of real.slice(0, 12)) {
      console.log('      ' + k.split('/').slice(-4).join('/'));
      for (const [p, x, y] of ch.slice(0, 6)) console.log(`        ${p}: ${x} → ${y}`);
    }
  } finally { await a.ctx.close(); await b.ctx.close(); }
}

async function worker() {
  while (i < list.length) {
    const cell = list[i++];
    try { await compare(cell); }
    catch (e) { bad++; console.log(`  ✗ ${cell.key} · could not compare: ${String(e && e.message || e).split('\n')[0]}`); }
  }
}
await Promise.all(Array.from({ length: Math.max(1, jobs) }, worker));
await browser.close(); base.close(); mine.close();
console.log(bad ? `✗ css-equivalence · ${bad} of ${list.length} cells differ` : `✓ css-equivalence · ${list.length} cells, every computed style equal`);
process.exit(bad ? 1 : 0);
