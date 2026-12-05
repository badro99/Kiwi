#!/usr/bin/env node
/* Rating 22, analysis#A0 A1 B0 B2 : le coût simple (assets/simple-food-cost.js).
 *  A0 · un appareil qui refuse le stockage (plein, navigation privée) : la saisie
 *       n'est pas gardée au rechargement. La page le dit tout de suite avec un
 *       bouton Exporter, et l'échec d'enregistrement ne prétend plus « gardée ici ».
 *  A1 · les heures des versions se lisent dans le fuseau du commerce, pas celui
 *       de l'appareil d'un propriétaire en voyage.
 *  B0 · des entrées finies qui donnent un coût infini (lot minuscule, prix
 *       énorme) ou une conversion d'unité malformée : jamais un total « complet ».
 *  B2 · cas de non-régression aux extrêmes de l'arithmétique.
 * SFC_SRC remplace le fichier (preuve rouge avant). */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deadlineVmSource } from './deadline-vm-source.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const R = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const SRC = process.env.SFC_SRC ? fs.readFileSync(process.env.SFC_SRC, 'utf8') : R('assets/simple-food-cost.js');
let checks = 0;
const ok = (c, m, extra) => { assert.ok(c, m + (extra != null ? '\n      ' + String(extra).slice(0, 400) : '')); checks++; console.log('  ✓ ' + m); };
const flush = () => new Promise((r) => setImmediate(r));
console.log('simple-food-cost-resilience-test');

function world({ storageRefuses = false, zone = 'Asia/Tokyo' } = {}) {
  const listeners = {};
  const stub = () => ({ innerHTML: '', children: {} });
  const root = stub();
  root.querySelector = (sel) => {
    const m = sel.match(/^\[data-sfc-linecost="(\d+)"\]$/);
    if (m) return (root.children['lc' + m[1]] ||= stub());
    if (sel === '[data-sfc-summary-host]') return (root.children.summary ||= stub());
    if (sel === '[data-sfc-unkept]') return (root.children.unkept ||= stub());
    return null;
  };
  let mounted = false;
  const document = {
    documentElement: { lang: 'fr' }, head: { appendChild() {} }, body: { appendChild() {} },
    getElementById: () => null, createElement: () => ({ click() {}, remove() {}, set href(v) {}, set download(v) {} }),
    querySelector: (sel) => (sel === '[data-sfc-root]' && mounted ? root : null),
    addEventListener: (t, fn) => { (listeners[t] ||= []).push(fn); },
  };
  const disk = new Map([['kiwiAccountKey', 'owner@resto.ma']]);
  const localStorage = {
    getItem: (k) => (disk.has(k) ? disk.get(k) : null),
    setItem: (k, v) => { if (storageRefuses && k !== 'kiwiAccountKey') throw new Error('QuotaExceededError'); disk.set(k, String(v)); },
    removeItem: (k) => { disk.delete(k); },
  };
  let reply = () => ({ status: 200, body: { enabled: true, canEdit: true, sheets: [] } });
  const fetch = async (url, opts) => { const body = opts && opts.body ? JSON.parse(opts.body) : null; const r = reply(url, body); return { status: r.status, json: async () => r.body }; };
  const win = {
    KiwiEnv: { isReal: () => true }, KiwiConfig: { features: { simple_food_cost: true } }, KiwiI18n: { getLang: () => 'fr' },
    KiwiCloudDoc: { currentSlug: () => 'resto-test' }, KiwiMenuStore: { items: () => [] },
    KiwiReceipt: { config: () => ({ vat: { mode: 'rate', rate: 10, included: true } }) },
    KiwiDayReport: { today: () => '2026-10-11', timezone: () => zone },
    addEventListener: () => {}, Kiwi: { modal: () => ({ close() {}, el: { querySelector: () => null } }) },
  };
  win.window = win;
  const ctx = vm.createContext({ window: win, document, navigator: { onLine: true }, fetch, localStorage, console, setTimeout: (fn, ms) => (ms ? 0 : fn()), clearTimeout() {}, Intl, URL: { createObjectURL: () => 'blob:x', revokeObjectURL() {} }, Blob: class { constructor(p) { this.p = p; } } });
  vm.runInContext(R('assets/restaurant-units.js'), ctx, { filename: 'restaurant-units.js' });
  vm.runInContext(deadlineVmSource(SRC), ctx, { filename: 'simple-food-cost.js' });
  const F = win.KiwiSimpleFoodCost;
  const click = async (attrs) => { const el = { getAttribute: (k) => attrs[k], closest: (s) => (s === '[data-sfc]' ? el : s === '[data-sfc-root]' ? root : null) }; for (const fn of listeners.click) await fn({ target: el }); await flush(); };
  const input = (field, value, line) => {
    const row = line == null ? null : { getAttribute: () => String(line) };
    const el = { type: 'number', value: String(value), checked: false, getAttribute: (k) => (k === 'data-sfc-field' ? field : null),
      closest: (s) => (s === '[data-sfc-field]' ? el : s === '[data-sfc-root]' ? root : s === '[data-sfc-line]' ? row : null) };
    listeners.input.forEach((fn) => fn({ target: el }));
  };
  return { F, root, win, disk, click, input, setReply: (fn) => { reply = fn; },
    async mount() { F.panel(); mounted = true; await flush(); await flush(); } };
}

const base = {
  name: 'Tajine', sellingPrice: 110, vatIncluded: true, vatRate: 10, portions: 4, targetPct: 30,
  lines: [{ id: 'a', name: 'Poulet', type: 'food', packPrice: 60, packQty: 1, packUnit: 'kg', useQty: 800, useUnit: 'g', yieldPct: 80, priceDate: '2026-10-01' }],
};
/* 9 h UTC le 10 octobre : 18:00 à Tokyo, jamais 09:00 ni 10:00. */
const SHEET = { id: 'fc-1', name: 'Tajine', kind: 'sheet', version: 2, archived: false, updatedTs: Date.UTC(2026, 9, 10, 9), updatedBy: 'Propriétaire', data: base };

/* A0 · stockage refusé */
{
  const w = world({ storageRefuses: true });
  w.setReply(() => ({ status: 200, body: { enabled: true, canEdit: true, sheets: [SHEET] } }));
  await w.mount();
  await w.click({ 'data-sfc': 'open', 'data-id': 'fc-1' });
  ok(!/data-sfc-state="draft-unkept"/.test(w.root.innerHTML), 'a sheet just opened, nothing typed: no warning');
  w.input('packPrice', '75', 0);
  ok(/data-sfc-state="draft-unkept"/.test(w.root.children.unkept ? w.root.children.unkept.innerHTML : ''), 'the first keystroke the device cannot keep shows the warning in place, without a repaint', w.root.children.unkept && w.root.children.unkept.innerHTML);
  ok(/data-sfc="export-sheet"/.test(w.root.children.unkept.innerHTML), 'the warning carries the Export button (the recovery path)');
  w.setReply(() => ({ status: 503, body: { error: 'unavailable' } }));
  await w.click({ 'data-sfc': 'save' });
  ok(!/Votre saisie est gardée ici/.test(w.root.innerHTML), 'a failed save no longer says the input is kept here', w.root.innerHTML.slice(0, 300));
  ok(/n’a pas pu garder votre saisie/.test(w.root.innerHTML) && /Exportez la fiche/.test(w.root.innerHTML), 'it says the device could not keep it and points to export');
  ok(/data-sfc-state="draft-unkept"/.test(w.root.innerHTML), 'after a full repaint the warning is still there');
}
/* A0 · stockage normal : le message habituel reste vrai */
{
  const w = world();
  w.setReply(() => ({ status: 200, body: { enabled: true, canEdit: true, sheets: [SHEET] } }));
  await w.mount();
  await w.click({ 'data-sfc': 'open', 'data-id': 'fc-1' });
  w.input('packPrice', '75', 0);
  w.setReply(() => ({ status: 503, body: { error: 'unavailable' } }));
  await w.click({ 'data-sfc': 'save' });
  ok(/Votre saisie est gardée ici/.test(w.root.innerHTML) && !/data-sfc-state="draft-unkept"/.test(w.root.innerHTML), 'with storage working, the failed save still says kept here (it is), no warning');
  ok([...w.disk.keys()].some((k) => k !== 'kiwiAccountKey'), 'and the draft really is on the device');
}
/* A1 · le fuseau du commerce */
{
  const w = world({ zone: 'Asia/Tokyo' });
  w.setReply(() => ({ status: 200, body: { enabled: true, canEdit: true, sheets: [SHEET] } }));
  await w.mount();
  await w.click({ 'data-sfc': 'open', 'data-id': 'fc-1' });
  ok(/18:00/.test(w.root.innerHTML) && !/09:00|10:00/.test(w.root.innerHTML), 'the version time reads in the store zone (Tokyo 18:00), not the device zone', (w.root.innerHTML.match(/Version 2[^<]*/) || [''])[0]);
  const w2 = world({ zone: 'Not/AZone' });
  w2.setReply(() => ({ status: 200, body: { enabled: true, canEdit: true, sheets: [SHEET] } }));
  await w2.mount();
  await w2.click({ 'data-sfc': 'open', 'data-id': 'fc-1' });
  ok(/10:00/.test(w2.root.innerHTML), 'an invalid store zone falls back to Casablanca (10:00 in October), never a blank time');
}
/* B0 · B2 · extrêmes de l'arithmétique */
{
  const { F, win } = world();
  const conv = win.KiwiRestaurantUnits.convert;
  const line = (o) => ({ id: 'x', name: 'X', type: 'food', packPrice: 1, packQty: 1, packUnit: 'kg', useQty: 1, useUnit: 'kg', priceDate: '2026-10-01', ...o });
  let c = F.compute({ ...base, lines: [line({ packPrice: 1e308, packQty: 1e-10 })] }, { convert: conv, today: '2026-10-11' });
  ok(c.lines[0].cost === null && c.lines[0].reason === 'overflow', 'a huge price over a tiny pack: the line cost is unknown with reason overflow, never Infinity', JSON.stringify(c.lines[0]));
  ok(!c.complete && c.total === null && c.perPortion === null && c.status === 'incomplete', 'and the sheet is not complete, total unknown');
  c = F.compute({ ...base, lines: [line({ packPrice: 1e308 }), line({ id: 'y', packPrice: 1e308 })] }, { convert: conv, today: '2026-10-11' });
  ok(c.overflow === true && !c.complete && c.total === null && c.knownPerPortion === null, 'two finite lines whose sum overflows: not complete, no Infinity anywhere', JSON.stringify({ t: c.total, k: c.known, kp: c.knownPerPortion }));
  ok(Number.isFinite(c.known), 'the known amount is never Infinity');
  c = F.compute({ ...base, lines: [line({ packPrice: 1e300 })], targetPct: 1e-320 }, { convert: conv, today: '2026-10-11' });
  ok(c.suggested === null, 'a near-zero target cannot produce an infinite suggested price', c.suggested);
  for (const bad of [NaN, Infinity, -5, 'abc', true, '']) {
    c = F.compute({ ...base, lines: [line()] }, { convert: () => bad, today: '2026-10-11' });
    ok(c.lines[0].cost === null && c.lines[0].reason === 'unit' && !c.complete, 'a conversion returning ' + JSON.stringify(String(bad)) + ' is an incompatible unit, never a cost');
  }
  c = F.compute({ ...base, lines: [line()] }, { convert: () => '0.5', today: '2026-10-11' });
  ok(c.lines[0].cost === 0.5, 'a numeric string from the converter is still read as a quantity');
  const all = JSON.stringify(F.compute({ ...base, lines: [line({ packPrice: Number.MAX_VALUE, packQty: Number.MIN_VALUE })] }, { convert: conv, today: '2026-10-11' }), (k, v) => (typeof v === 'number' && !Number.isFinite(v) ? 'NONFINITE' : v));
  ok(!all.includes('NONFINITE'), 'MAX_VALUE over MIN_VALUE: no field of the result is non-finite');
}
/* les trois langues ont les nouvelles lignes */
{
  for (const k of ['saveErrorUnkept', 'draftUnkept', 'rOverflow']) ok((SRC.match(new RegExp("\\b" + k + ": '", 'g')) || []).length === 3, 'FR, EN and AR carry ' + k);
}
console.log(`✓ simple-food-cost-resilience-test · ${checks} checks`);
