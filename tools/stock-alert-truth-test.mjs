#!/usr/bin/env node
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
for (const lang of ['fr', 'en', 'ar']) {
  const start = js.indexOf(`    ${lang}: {`);
  ok(start > 0 && /impactBlocks: \(n, names\)/.test(js.slice(start, start + 60000)) && /impactNone:/.test(js.slice(start, start + 60000)), `${lang}: the rupture line names the dishes it blocks`);
}
ok(/const blocked = isOut \? dishesUsing\(it\) : null;/.test(js), 'only a rupture asks which dishes it blocks');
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
ok(/const dailyUse = \+it\.usageThisWeek > 0 \?/.test(js), 'daily use is shown only when the week has a real figure');
ok(!/\.st-btn\.primary:hover \{ background: var\(--paper\); color: var\(--riad-deep\); \}/.test(html), 'the dark hover never paints the button with the page colour');
ok(/html\[data-vexel-mode="dark"\] \.st-btn\.primary:hover \{ background: color-mix\(in srgb, var\(--mint\) 82%, #fff\); color: var\(--riad-deep\); \}/.test(html), 'dark hover lightens the mint and keeps a dark label');
ok(/html\[data-vexel-mode="dark"\] \.st-suggest-acts \.st-btn\.primary:hover \{ background: color-mix/.test(html), 'the suggested-order button follows');
console.log(`✓ stock alert truth: ${n} checks`);
