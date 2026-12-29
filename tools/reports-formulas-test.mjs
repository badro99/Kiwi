#!/usr/bin/env node
/* reports-formulas-test · le rapport « Formules » (functions/api/_reports-formulas.js).
 *
 *   node tools/reports-formulas-test.mjs
 *
 * Ce qui est tenu : un choix proposé à deux étapes (« Sans Boisson » en
 * boisson froide ET en boisson chaude) va à l'étape encore libre de la
 * combinaison ; une vente d'avant l'id du choix (nom seul) tombe sur la même
 * ligne que les ventes avec id ; une étape facultative compte « Sans » ; une
 * ligne de formule sans choix écrits reste dans les ventes mais hors des
 * parts ; le CSV sort une ligne par choix. */
import assert from 'node:assert/strict';
import { assignSlots, buildFormulas, formulaMenus, formulasQuery } from '../functions/api/_reports-formulas.js';
import { reportCsv } from '../functions/api/_reports-csv.js';

let pass = 0;
const ok = (name, fn) => { fn(); pass += 1; console.log('  ok', name); };

const menu = { items: [
  { id: 'oj', name: 'Orange Juice' }, { id: 'cj', name: 'Carrot Juice' }, { id: 'no', name: 'Sans Boisson' },
  { id: 'lat', name: 'Latte' }, { id: 'tea', name: 'Moroccan tea' }, { id: 'pc', name: 'Pancake Chocolat' }, { id: 'hc', name: 'Honey Cake' },
  { id: 'nord', name: 'Le Nordique', formula: { slots: [
    { id: 'sl_1', label: 'Boisson froide', min: 1, max: 1, choices: [{ itemId: 'oj' }, { itemId: 'cj' }, { itemId: 'no' }] },
    { id: 'sl_2', label: 'Boisson chaude', min: 1, max: 1, choices: [{ itemId: 'lat' }, { itemId: 'tea' }, { itemId: 'no' }] },
    { id: 'sl_3', label: 'Douceur', min: 0, max: 1, choices: [{ itemId: 'pc' }, { itemId: 'hc' }] },
  ] } },
] };
const env = { DB: { prepare: () => ({ bind: () => ({ first: async () => ({ data: JSON.stringify(menu) }) }) }) } };
const site = { merchant: 'browse', name: 'Browse' };
const menus = await formulaMenus(env, [site]);
const slots = menus[0].formulas.get('nord').slots;
const comboMenu = { items: menu.items.concat([{ id: 'penne', name: 'Penne' }, { id: 'las', name: 'Lasagne' },
  { id: 'own', name: 'Prépare ton Plat', formula: { slots: [{ id: 'sl_1', label: 'Pâtes', min: 1, max: 1, choices: [{ itemId: 'penne' }] }] } },
  { id: 'duo', name: 'Duo', combo: true, formula: { slots: [{ id: 's1', label: 'Plat', min: 2, max: 2, choices: [{ itemId: 'own' }, { itemId: 'las' }] }, { id: 's2', label: 'Boisson', min: 2, max: 2, choices: [{ itemId: 'oj' }] }] } }]) };
const comboMenus = await formulaMenus({ DB: { prepare: () => ({ bind: () => ({ first: async () => ({ data: JSON.stringify(comboMenu) }) }) }) } }, [site]);

ok('un choix à deux étapes prend l’étape libre', () => {
  assert.deepEqual(assignSlots([{ i: 'oj', n: 'Orange Juice' }, { i: 'no', n: 'Sans Boisson' }], slots), [0, 1]);
  assert.deepEqual(assignSlots([{ i: 'no', n: 'Sans Boisson' }, { i: 'tea', n: 'Moroccan tea' }], slots), [0, 1]);
  assert.deepEqual(assignSlots([{ i: 'no', n: 'Sans Boisson' }, { i: 'no', n: 'Sans Boisson' }], slots), [0, 1]);
});
ok('une vente sans id retrouve son étape par le nom', () => {
  assert.deepEqual(assignSlots([{ i: '', n: 'orange juice' }, { i: '', n: 'Latte' }, { i: 'gone', n: 'Ancien gâteau' }], slots), [0, 1, -1]);
});

const fc = (...xs) => JSON.stringify(xs);
const rows = [
  { pd: 'c', site: 0, fk: 'nord', fname: 'Le Nordique', fc: fc({ n: 'Orange Juice', q: 1, t: 0, i: 'oj' }, { n: 'Latte', q: 1, t: 0, i: 'lat' }, { n: 'Pancake Chocolat', q: 1, t: 0, i: 'pc' }), n: 5, q: 5, t: 59500, tickets: 5 },
  /* La même combinaison écrite avant l'id du choix. */
  { pd: 'c', site: 0, fk: 'nord', fname: 'Le Nordique', fc: fc({ n: 'Orange Juice', q: 1, t: 0 }, { n: 'Latte', q: 1, t: 0 }), n: 2, q: 2, t: 23800, tickets: 2 },
  /* Deux formules sur une ligne, un supplément payant. */
  { pd: 'c', site: 0, fk: 'nord', fname: 'Le Nordique', fc: fc({ n: 'Sans Boisson', q: 2, t: 0, i: 'no' }, { n: 'Moroccan tea', q: 2, t: 0, i: 'tea' }, { n: 'Honey Cake', q: 2, t: 40, i: 'hc' }), n: 1, q: 2, t: 27800, tickets: 1 },
  /* Ancienne caisse : la formule, sans ses choix. */
  { pd: 'c', site: 0, fk: 'nord', fname: 'Le Nordique', fc: '[]', n: 1, q: 1, t: 11900, tickets: 1 },
  { pd: 'p', site: 0, fk: 'nord', fname: 'Le Nordique', fc: fc({ n: 'Carrot Juice', q: 1, t: 0, i: 'cj' }, { n: 'Latte', q: 1, t: 0, i: 'lat' }), n: 4, q: 4, t: 47600, tickets: 4 },
];
const d = buildFormulas({ sites: [site] }, rows, [{ pd: 'c', gross: 300000 }, { pd: 'p', gross: 100000 }], menus);
const f = d.rows[0];
const step = (label) => f.slots.find((s) => s.label === label);
const pick = (label, name) => step(label).choices.find((c) => c.name === name);

ok('les ventes comptent toutes les formules, les parts seulement celles avec choix', () => {
  assert.equal(f.units, 10); assert.equal(f.seen, 9); assert.equal(f.prevUnits, 4);
  assert.equal(f.sales, 123000); assert.equal(d.totals.share, 41);
});
ok('avec ou sans id : une seule ligne par choix', () => {
  assert.equal(pick('Boisson froide', 'Orange Juice').units, 7);
  assert.equal(Math.round(pick('Boisson froide', 'Orange Juice').share), 78);
  assert.equal(pick('Boisson chaude', 'Latte').units, 7);
  assert.equal(pick('Boisson chaude', 'Latte').prevUnits, 4);
  assert.equal(pick('Boisson froide', 'Sans Boisson').units, 2);
  assert.equal(pick('Boisson froide', 'Sans Boisson').none, true);
  assert.equal(step('Boisson chaude').choices.some((c) => c.name === 'Sans Boisson'), false);
});
ok('étape facultative : « Sans » et les suppléments', () => {
  assert.equal(step('Douceur').skipped, 2);
  assert.equal(pick('Douceur', 'Honey Cake').extras, 4000);
  assert.equal(f.extras, 4000);
});
ok('le trio préféré et la phrase', () => {
  assert.deepEqual(f.topCombo.names, ['Orange Juice', 'Latte', 'Pancake Chocolat']);
  assert.match(d.headline.fr, /^Le Nordique est la formule la plus vendue \(10 sur 10\), surtout avec Orange Juice et Latte\.$/);
  assert.ok(d.headline.en && d.headline.ar);
});
ok('le CSV : une ligne par choix, « Sans » compris', () => {
  const csv = reportCsv('formulas', d, 'fr', {});
  assert.ok(csv.startsWith('﻿"Formule";"Étape";"Choix"'));
  assert.match(csv, /"Douceur";"Sans · Douceur";"2"/);
  assert.match(csv, /"";"Boisson froide";"Orange Juice";"7"/);
});
ok('rien vendu : une phrase, pas de carte', () => {
  const e = buildFormulas({ sites: [site] }, [], [], menus);
  assert.equal(e.rows.length, 0);
  assert.equal(e.headline.fr, 'Aucune formule vendue sur cette période.');
});
ok('la requête regroupe dans D1, ventes seules', () => {
  const sql = formulasQuery();
  assert.match(sql, /s\.rf = 0/);
  assert.match(sql, /GROUP BY pd, site, fk, fc/);
});
ok('un combo pour deux : les étapes d’un plat se comptent sous ce plat', () => {
  const duo = { id: 'duo', fc: fc({ n: 'Prépare ton Plat', q: 1, t: 0, i: 'own' }, { n: 'Penne', q: 1, t: 0, i: 'penne' }, { n: 'Lasagne', q: 1, t: 0, i: 'las' }, { n: 'Orange Juice', q: 1, t: 0, i: 'oj' }, { n: 'Orange Juice', q: 1, t: 0, i: 'oj' }) };
  const r = buildFormulas({ sites: [site] }, [{ pd: 'c', site: 0, fk: 'duo', fname: 'Duo', fc: duo.fc, n: 3, q: 3, t: 53700, tickets: 3 }], [{ pd: 'c', gross: 53700 }], comboMenus).rows[0];
  assert.deepEqual(r.slots.map((s) => [s.label, s.choices.map((c) => [c.name, c.units, c.share])]), [
    ['Plat', [['Lasagne', 3, 50], ['Prépare ton Plat', 3, 50]]], ['Boisson', [['Orange Juice', 6, 100]]], ['Prépare ton Plat · Pâtes', [['Penne', 3, 100]]]]);
  assert.equal(r.other.length, 0);
});
console.log(`reports-formulas-test · ${pass} ok`);
