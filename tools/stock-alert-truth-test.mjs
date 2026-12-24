#!/usr/bin/env node
import catalogKit from './catalog-kit.cjs';
import stockTestSource from './stock-test-source.cjs';
/* Stock · la ligne « rupture totale » dit vrai et se lit en sombre (owner, 2026-10-12).
 *
 * Le bouton « Commander en urgence » devenait un pavé noir sans texte au
 * survol en mode sombre : le survol passait à var(--paper), noir pur sous
 * Vexel, avec un texte --riad-deep. Et la ligne annonçait un « manque à
 * gagner » de coût d'achat × 3,2, une marge inventée, affichée « 0 MAD/jour »
 * dès que la consommation manquait. */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { createRequire } from 'node:module';
const { declaration } = createRequire(import.meta.url)('./js-declarations.cjs');
import { readStylesheet } from './stylesheet-source.cjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const js = stockTestSource(ROOT);
const html = fs.readFileSync(path.join(ROOT, 'dashboard.html'), 'utf8').replace(/<link rel="stylesheet" href="assets\/dashboard-shell\.css\?v=\d+"\s*\/?>(?:\s*<link rel="stylesheet" href="assets\/dashboard-shell-[a-z]+\.css\?v=\d+"\s*\/?>)*/, () => '<style>' + readStylesheet('assets/dashboard-shell.css') + '</style>');
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };

ok(!/\* 3\.2/.test(js) && !/dailyMissed/.test(js), 'no invented lost-revenue multiplier');
ok(!/perDayMissed|impactCost/.test(js), 'the « manque à gagner » wording is gone in every language');
/* The alert card itself (assets/stock/alerts.js renderAlertCard), run in each
 * language with the shipped strings (assets/stock/strings.js) and a recipe book. */
function alertCards() {
  const w = { addEventListener() {} };
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'assets/stock/strings.js'), 'utf8'), { window: w });
  const STR = w.KiwiStockStrings;
  let L = 'fr', asked = 0;
  const S = { lang: () => L, esc: (v) => String(v == null ? '' : v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])),
    t: (k, ...a) => { const v = (STR[L] || STR.fr)[k] != null ? (STR[L] || STR.fr)[k] : STR.fr[k]; return typeof v === 'function' ? v(...a) : v != null ? v : k; },
    statusOf: (it) => it.status, daysOfStock: () => 3, currentStockFor: (it) => it.stock, fmtUnit: (q, u) => `${Math.round(q * 1000) / 1000} ${u}`,
    kit: () => catalogKit(), svg: () => '', catLabel: (c) => c, fmtDateShort: (d) => String(d), actualLastDelivery: () => null,
    /* the real helper of stock.js, in a restaurant */
    servesDishes: vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'assets/stock.js'), 'utf8').match(/const servesDishes = .*;/)[0] + ' servesDishes', { window: { KiwiConfig: { type: 'restaurant' } } }) };
  const book = [{ itemName: 'Pizza', ingredients: [{ stock: 'farine' }] }, { itemName: 'Calzone', ingredients: [{ stock: 'farine' }] }, { itemName: 'Salade', ingredients: [{ stock: 'tomate' }] }];
  let api = null;
  const win = { KiwiStockInternal: { install: (_, fn) => { api = fn(S); } },
    KiwiRestaurantRecipes: { all: () => { asked++; return book; }, stockFor: (line) => ({ id: line.stock }) } };
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'assets/stock/alerts.js'), 'utf8'), { window: win, console });
  return { none: (lang) => STR[lang].impactNone, card: (lang, it) => { L = lang; asked = 0; const html = api.renderAlertCard(it); return { html, text: html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '), asked }; } };
}
const cards = alertCards();
const flourOut = { id: 'farine', name: 'Farine', category: 'sec', unit: 'kg', status: 'out', stock: 0, parLevel: 10, usageThisWeek: 0 };
const blocks = { fr: '2 plats en dépendent : Pizza, Calzone', en: '2 dishes depend on it: Pizza, Calzone', ar: 'أطباق تعتمد عليه: Pizza, Calzone' };
for (const lang of ['fr', 'en', 'ar']) {
  const out = cards.card(lang, flourOut);
  ok(out.text.includes(blocks[lang]) && !/MAD/.test(out.text), `${lang}: the rupture line names the dishes it blocks, and no money figure`);
  const unused = cards.card(lang, { ...flourOut, id: 'sel', name: 'Sel' });
  ok(!unused.text.includes('Pizza') && cards.none(lang).length > 10 && unused.text.includes(cards.none(lang).replace(/\s+/g, ' ')), `${lang}: an item no recipe uses says so, it never names a dish`);
}
const low = cards.card('fr', { ...flourOut, status: 'low', stock: 2 });
ok(low.asked === 0 && !low.text.includes('Pizza'), 'only a rupture asks which dishes it blocks');
/* What dishesUsing() answers, run from the shipped file against a recipe book. */
{
  const src = fs.readFileSync(path.join(ROOT, 'assets/stock/alerts.js'), 'utf8');
  const body = declaration(src.slice(src.indexOf('function dishesUsing(')), 'dishesUsing');
  const run = (R, it) => vm.runInNewContext(body + '\n;dishesUsing(it)', { window: { KiwiRestaurantRecipes: R }, it });
  const flour = { id: 'farine' };
  const book = [
    { itemName: 'Pizza', ingredients: [{ stock: 'farine' }] },
    { itemName: 'Pâte maison', kind: 'prep', ingredients: [{ stock: 'farine' }] },
    { itemName: 'Salade', ingredients: [{ stock: 'tomate' }] },
    { itemName: 'Pizza', ingredients: [{ stock: 'farine' }] },
    { itemName: 'Calzone', ingredients: [{ stock: 'farine' }] },
  ];
  const lines = { all: () => book, stockFor: (line) => ({ id: line.stock }) };
  ok(JSON.stringify(run(lines, flour)) === JSON.stringify(['Pizza', 'Calzone']), 'blocked dishes are the recipes whose lines use the item: a prep is not a dish, a dish is named once');
  const viaPrep = { ...lines, usesStock: (r, id) => r.itemName === 'Lasagne' || r.ingredients.some((l) => l.stock === id) };
  book.push({ itemName: 'Lasagne', ingredients: [{ prep: 'Pâte maison' }] });
  ok(run(viaPrep, flour).includes('Lasagne') && !run(lines, flour).includes('Lasagne'), 'with usesStock, a dish that reaches the item through a prep is named too');
  ok(run({ all: () => [], stockFor: () => null }, flour) === null, 'no recipes: no claim at all (null, never an empty list)');
  ok(run(undefined, flour) === null && run(lines, {}) === null, 'no recipe module or no item id: no claim');
  ok(JSON.stringify(run(lines, { id: 'sel' })) === '[]', 'recipes exist but none uses the item: an honest empty list');
}
{
  const quiet = cards.card('en', flourOut), busy = cards.card('en', { ...flourOut, usageThisWeek: 14 });
  ok(!/Usual use/.test(quiet.text) && busy.text.includes('Usual use: 2 kg per day'), 'daily use is shown only when the week has a real figure');
}
ok(!/\.st-btn\.primary:hover \{ background: var\(--paper\); color: var\(--riad-deep\); \}/.test(html), 'the dark hover never paints the button with the page colour');
ok(/html\[data-vexel-mode="dark"\] \.st-btn\.primary:hover \{ background: color-mix\(in srgb, var\(--mint\) 82%, #fff\); color: var\(--riad-deep\); \}/.test(html), 'dark hover lightens the mint and keeps a dark label');
/* 18 Dec 2026 (page template): the suggested order has no button paint of its own, it uses the shared button. */
ok(!/st-suggest/.test(html) && /class="kb sm"[^>]*data-action="stock-/.test(fs.readFileSync(path.join(ROOT, 'assets/stock/purchasing.js'), 'utf8')), 'the suggested order carries the shared button');
console.log(`✓ stock alert truth: ${n} checks`);
