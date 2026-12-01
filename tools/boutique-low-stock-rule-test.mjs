#!/usr/bin/env node
/* Caisse boutique · « Stock bas » veut dire la même chose partout.
 *
 * Avant (Fable, 1er déc. 2026) : 2 pièces ou moins sur la carte de vente, 3
 * sur la fiche « disponibilité », 5 dans l'Inventaire et les chiffres du
 * catalogue. Trois constantes pour une idée ; un article à 4 pièces était
 * « bas » dans l'Inventaire et « disponible » à la vente.
 *
 * Règle tenue ici : le seuil d'un article est son reorderLevel quand il en a
 * un (le champ du catalogue, déjà lu par l'épicerie et la pharmacie), sinon le
 * défaut de la boutique, 5. inv-tools.js porte la règle (lowAt, isLowStock) ;
 * la carte de vente, la fiche disponibilité, les lignes et les alertes de
 * l'Inventaire la lisent ; stats() du catalogue applique la même ; compat()
 * transmet reorderLevel à la caisse. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };

const tools = read('assets/pos-boutique/inv-tools.js');
const rule = (tools.match(/\/\* STOCK-BAS \*\/([\s\S]*?)\/\* \/STOCK-BAS \*\//) || [])[1];
ok(!!rule, 'inv-tools.js carries the rule between STOCK-BAS markers');
const R = new Function(rule.replace(/export /g, '') + '; return { LOW_STOCK_DEFAULT, lowAt, isLowStock };')();
ok(R.LOW_STOCK_DEFAULT === 5, 'the shop default is 5');
ok(R.lowAt({}) === 5 && R.lowAt(null) === 5 && R.lowAt({ reorderLevel: 0 }) === 5, 'no reorder level → the default');
ok(R.lowAt({ reorderLevel: 2 }) === 2 && R.lowAt({ reorderLevel: '8' }) === 8, 'a product reorder level wins');
ok(R.lowAt({ reorderLevel: -3 }) === 5 && R.lowAt({ reorderLevel: 'x' }) === 5, 'a nonsense level falls back to the default');
ok(R.isLowStock(4, {}) && R.isLowStock(5, {}) && !R.isLowStock(6, {}), '4 and 5 are low, 6 is not');
ok(!R.isLowStock(0, {}) && !R.isLowStock(-1, {}), 'out of stock is « épuisé », not « bas »');
ok(R.isLowStock(8, { reorderLevel: 10 }) && !R.isLowStock(3, { reorderLevel: 2 }), 'per-product level both ways');
ok(/n > 0 && n <= \(at \|\| LOW_STOCK_DEFAULT\)/.test(tools), 'Inventaire alerts read each product’s level');

const sales = read('assets/pos-boutique/sales.js');
ok(/import \{[^}]*\bisLowStock\b[^}]*\} from '\.\/inv-tools\.js\?v=\d+'/.test(sales), 'sales.js imports the rule');
ok(!/\bst <= 2\b/.test(sales) && !/\btot <= 3\b/.test(sales), 'no 2 or 3 left in sales.js');
ok(/isLowStock\(st, p\)/.test(sales), 'the sale card flag uses the rule');
ok(/isLowStock\(tot, p\)/.test(sales), 'the availability sheet uses the rule');

const inv = read('assets/pos-boutique/inventory.js');
ok(/import \{[^}]*\blowAt\b[^}]*\} from '\.\/inv-tools\.js\?v=\d+'/.test(inv), 'inventory.js imports lowAt');
ok(!/shown <= 5\b/.test(inv), 'no 5 left in the Inventaire row');
ok(/shown <= lowAt\(p\)/.test(inv), 'the Inventaire row uses lowAt');
ok(/\[k, stockOf\(P\[k\]\), lowAt\(P\[k\]\)\]/.test(inv), 'the alert list carries each level');

const cat = read('assets/boutique-catalog.js');
ok(!/else if \(s <= 5\) low\+\+/.test(cat), 'stats() lost its own 5');
ok(/\+p\.reorderLevel > 0 \? Math\.floor\(\+p\.reorderLevel\) : 5/.test(cat), 'stats() applies reorderLevel then 5');
ok(/reorderLevel: Math\.max\(0, Math\.floor\(\+p\.reorderLevel \|\| 0\)\)/.test(cat), 'compat() hands reorderLevel to the till');

console.log(`✓ boutique-low-stock-rule · ${n} checks`);
