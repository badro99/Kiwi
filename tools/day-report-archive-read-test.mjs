#!/usr/bin/env node
/* Rapport journalier · une vieille journée se relit dans l'archive du serveur (scorecard 91, 2 Dec 2026).
 *
 * Le classeur local est borné : passé le budget, une journée perd son détail (detailTrimmed) ou
 * disparaît. L'archive /api/day-reports la garde entière. Tenu ici :
 *   - KiwiDayReportArchive.cached(slug, day) est synchrone et vide tant que rien n'est relu ;
 *   - want() demande la journée UNE fois, prévient à l'arrivée, ne redemande pas en boucle,
 *     et retente après 5 minutes un échec ou une absence ;
 *   - jamais sur la démo, jamais pour une date mal formée ;
 *   - le Rapport journalier (day-report-dash.js › resolve) prend la version complète quand la
 *     copie locale manque ou est compactée, et se redessine quand elle arrive.
 *   node tools/day-report-archive-read-test.mjs */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = fs.readFileSync(path.join(ROOT, 'assets/day-report-archive.js'), 'utf8');
let n = 0; const ok = (c, m) => { n++; assert.ok(c, m); };
const tick = () => new Promise((r) => setTimeout(r, 0));

function boot({ real = true, reply } = {}) {
  const calls = [];
  let now = 1_000_000;
  const window = { KiwiDayReport: { isReal: () => real, storeSlug: () => 'boutique-x' }, addEventListener() {} };
  const fetch = async (url) => {
    calls.push(url);
    const r = reply ? reply(url) : null;
    if (r === 'throw') throw new Error('offline');
    return { ok: !!r, json: async () => r };
  };
  const ctx = vm.createContext({ window, fetch, localStorage: { getItem: () => null, setItem() {} }, Date: { now: () => now }, JSON, Object, Math, String, Promise, encodeURIComponent });
  vm.runInContext(SRC, ctx, { filename: 'day-report-archive.js' });
  return { A: window.KiwiDayReportArchive, dr: window.KiwiDayReport, calls, advance: (ms) => { now += ms; } };
}

const FULL = { day: '2025-11-03', total: 1840, closedCount: 1, categories: [{ name: 'Robes', products: [{ name: 'Robe lin', qty: 2, total: 1200 }] }] };

/* 1 · une journée relue arrive une fois, et cached() la rend ensuite */
{
  const w = boot({ reply: (u) => (u.includes('day=2025-11-03') ? { ok: true, report: FULL } : null) });
  ok(w.dr.archive === w.A, 'the archive registers itself on KiwiDayReport for the dashboard');
  ok(w.A.cached('boutique-x', '2025-11-03') === null, 'nothing cached before a read');
  let painted = null;
  ok(w.A.want('boutique-x', '2025-11-03', (r) => { painted = r; }) === true, 'the first want asks the server');
  ok(w.A.want('boutique-x', '2025-11-03', () => {}) === false, 'a second want while pending does not ask again');
  await tick(); await tick();
  ok(painted && painted.total === 1840, 'done() receives the full day');
  ok(w.A.cached('boutique-x', '2025-11-03').categories[0].products[0].name === 'Robe lin', 'cached() returns the full day synchronously');
  ok(w.A.want('boutique-x', '2025-11-03', () => {}) === false && w.calls.length === 1, 'a known day is never fetched again');
  ok(/merchant=boutique-x&day=2025-11-03/.test(w.calls[0]), 'the read names the store and the day');
}
/* 2 · absence ou panne : pas de boucle, nouvel essai après 5 minutes */
{
  const w = boot({ reply: () => 'throw' });
  w.A.want('boutique-x', '2025-10-01', () => {}); await tick(); await tick();
  ok(w.A.cached('boutique-x', '2025-10-01') === null, 'a failed read caches nothing');
  ok(w.A.want('boutique-x', '2025-10-01', () => {}) === false, 'no retry storm right after a failure');
  w.advance(5 * 60 * 1000 + 1);
  ok(w.A.want('boutique-x', '2025-10-01', () => {}) === true && w.calls.length === 2, 'retried after 5 minutes');
}
/* 2b · fill() : la copie locale tant que rien n'est relu, la journée complète ensuite */
{
  const w = boot({ reply: () => ({ ok: true, report: FULL }) });
  const trimmed = { day: '2025-11-03', detailTrimmed: true, total: 1840 };
  let arrived = 0;
  ok(w.A.fill('boutique-x', '2025-11-03', trimmed, () => { arrived++; }) === trimmed, 'fill() keeps the trimmed copy until the full day is read');
  await tick(); await tick();
  ok(arrived === 1 && w.A.fill('boutique-x', '2025-11-03', trimmed, () => {}).categories, 'then returns the full day');
}
/* 3 · jamais sur la démo, jamais une date mal formée */
{
  const demo = boot({ real: false, reply: () => ({ ok: true, report: FULL }) });
  ok(demo.A.want('boutique-x', '2025-11-03', () => {}) === false && demo.calls.length === 0, 'the demo never reads the archive');
  const w = boot({ reply: () => ({ ok: true, report: FULL }) });
  ok(w.A.want('boutique-x', '2025-11-3', () => {}) === false && w.A.want('', '2025-11-03', () => {}) === false && w.calls.length === 0, 'a malformed day or no store asks nothing');
}
/* 4 · le Rapport journalier s'en sert */
{
  const dash = fs.readFileSync(path.join(ROOT, 'assets/day-report-dash.js'), 'utf8');
  const resolve = dash.slice(dash.indexOf('function resolve(day)'), dash.indexOf('if (archivedDay(day))', dash.indexOf('function resolve(day)')));
  ok(/if \(!snap \|\| snap\.detailTrimmed\) snap = d\.archive \? d\.archive\.fill\(d\.storeSlug\(\), day, snap,/.test(resolve), 'resolve() takes the archived day when the local copy is missing or trimmed');
  ok(/fill\([^\n]*function \(\) \{ if \(current === day[^}]*render\(day\)/.test(resolve), 'and redraws that same day when it arrives');
  const startup = fs.readFileSync(path.join(ROOT, 'assets/pages/dashboard-startup.js'), 'utf8');
  ok(/'assets\/day-report-archive\.js\?v=\d+'/.test(startup), 'the dashboard loads the archive module');
}
console.log(`✓ day-report-archive-read · ${n} checks`);
