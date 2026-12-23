#!/usr/bin/env node
/* epicerie-day-margin-test · the Journée screen shows the margin of the day
 * when the purchase price is known (scorecard 413).
 *
 * Before: Journée showed what came in and what the book owes, never what the
 * day leaves once the goods are paid for. Now dayMargin() reads today's sales
 * from the shared journal, values each line at its share of the ticket actually
 * cashed (discount, wholesale price list, gift at 0) and takes the purchase
 * price from the inventory card (per kilo or litre for weighed goods). Lines
 * without a purchase price are counted apart and never guessed.
 *
 * Runs the real dayMargin() source of assets/pos-epicerie.js in a sandbox. */
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import tillLanguage from './caisse-lang-source.cjs';

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const src = fs.readFileSync('assets/pos-epicerie.js', 'utf8');
const fnSrc = (src.match(/  function dayMargin\(\) \{[\s\S]*?\n  \}\n/) || [''])[0];
ok(!!fnSrc, 'dayMargin() exists in pos-epicerie.js');

function run(sales, ITEMS, { real = true, day = {} } = {}) {
  const ctx = vm.createContext({ ITEMS, day, pvReal: () => real, r2: (n) => Math.round(n * 100) / 100, window: { KiwiPosSale: { today: () => sales } } });
  vm.runInContext(fnSrc + ';this.out = dayMargin();', ctx);
  return ctx.out;
}
const ITEMS = { huile: { cost: 19 }, sucre: { cost: 0 }, olives: { cost: 22, unit: 'weigh' }, the: {} };

{
  const m = run([{ total: 48, lines: [{ itemId: 'huile', qty: 2, total: 48 }] }], ITEMS);
  ok(m.margin === 10 && m.sales === 48 && m.cost === 38, 'two oils at 24, bought at 19: 10 MAD of margin on 48 (got ' + JSON.stringify(m) + ')');
}
{
  const m = run([{ total: 15, lines: [{ itemId: 'olives', qty: 0.5, total: 15 }] }], ITEMS);
  ok(m.margin === 4 && m.cost === 11, 'half a kilo of olives at 30/kg, bought at 22/kg: 4 MAD');
}
{
  const m = run([{ total: 36, lines: [{ itemId: 'huile', qty: 1, total: 24 }, { itemId: 'sucre', qty: 1, total: 12 }] }], ITEMS);
  ok(m.sales === 24 && m.uncosted === 12 && m.margin === 5, 'sugar has no purchase price: kept apart (12), never guessed');
}
{
  const m = run([{ total: 43.2, lines: [{ itemId: 'huile', qty: 2, total: 48 }] }], ITEMS);
  ok(m.sales === 43.2 && m.margin === 5.2, 'a 10 % discount on the ticket comes off the margin, not off the price list');
}
{
  const m = run([{ total: 0, method: 'offert', lines: [{ itemId: 'huile', qty: 1, total: 24 }] }], ITEMS);
  ok(m.margin === -19 && m.sales === 0, 'a bottle given away costs its purchase price: −19');
}
{
  const m = run([{ total: -24, lines: [{ itemId: 'huile', qty: -1, total: -24 }] }, { total: 48, lines: [{ itemId: 'huile', qty: 2, total: 48 }] }], ITEMS);
  ok(m.margin === 5 && m.sales === 24, 'a refund line takes its margin back');
}
{
  const m = run([{ total: 9, lines: [{ itemId: 'gone', qty: 1, total: 9 }, { itemId: 'the', qty: 1, total: 0 }] }], ITEMS);
  ok(m.uncosted === 9 && m.sales === 0 && m.margin === 0, 'an item no longer in the catalogue counts as unknown cost');
}
ok(run([], ITEMS).sales === 0, 'no sale: nothing');
{
  const seed = { margin: 1, sales: 2, cost: 1, uncosted: 0 };
  ok(run([{ total: 48, lines: [{ itemId: 'huile', qty: 2, total: 48 }] }], ITEMS, { real: false, day: { especes: 10, carte: 0, margin: seed } }) === seed, 'demo shows its seeded figure, the journal is not read');
  ok(run([], ITEMS, { real: false, day: { especes: 0, carte: 0, margin: seed } }).sales === 0, 'demo before the first sale of the business day: no seeded margin next to a 0 MAD recette');
}

/* The real catalogue brings the purchase price, the card is drawn, no em dash. */
ok(/cost: \+p\.cost > 0 \? \+p\.cost : 0 \}/.test(src), 'rebuildReal() copies the inventory purchase price onto the till item');
const card = (src.match(/<div class="ep-jr-stat[^"]*" id="ep-jr-margin">[\s\S]*?\n            <\/div>\n/) || [''])[0];
ok(/Marge du jour/.test(card) && /dayMargin\(\)/.test(src.slice(src.indexOf('function renderJournee'))), 'Journée draws a « Marge du jour » card from dayMargin()');
ok(!/—/.test(card), 'no em dash in the card');
ok(/data-icon="percent"/.test(card) && fs.existsSync('assets/icons/material/percent.svg'), 'its icon is a vendored Material symbol');
const lang = tillLanguage();
for (const k of ['Marge du jour', "{n} % sur {n} MAD vendus au prix d\\'achat connu", "{n} MAD sans prix d\\'achat", "Posez le prix d\\'achat dans l\\'inventaire", 'Aucune vente encore', 'Inconnue']) ok(lang.includes(`'${k}': [`), 'caisse-lang translates ' + k);
ok(/\.ep-jr-stats \{ display: grid; grid-template-columns: repeat\(4, 1fr\);/.test(fs.readFileSync('assets/pos-epicerie.css', 'utf8')), 'four cards across on a wide screen (two by two on a phone)');

console.log('✓ épicerie day margin: ' + checks + ' checks');
