#!/usr/bin/env node
// Mutation vérifiée : itemOptGroups() retourne [] pour un groupe existant.
// Anciennes assertions vertes, exécution rouge ; octets livrés restaurés ensuite.
require('node:module').createRequire(__filename)('./text2-runtime.cjs').run('menu-ordering-surfaces');
const orderProTestSource = require('./orderpro-test-source.cjs');
const serveurTestSource = require('./serveur-test-source.cjs');
'use strict';

const caisseTestSource = require('./caisse-test-source.cjs');
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
let failed = 0;
function ok(label, value) { if (value) console.log('✓ ' + label); else { console.error('✗ ' + label); failed++; } }

const caisse = caisseTestSource(read('kiwi-caisse.html'));
const serveur = serveurTestSource(read('kiwi-serveur.html'));
const orderpro = orderProTestSource(root);

ok('caisse preserves published subcategory identity', /subId: sub \? sub\.id/.test(caisse) && /subPills\.id = 'subcat-pills'/.test(caisse));
ok('caisse filters the selected subcategory', /!activeSub \|\| m\.subId === activeSub/.test(caisse));
ok('caisse preserves and opens composed formulas', /formula: it\.formula \|\| null/.test(caisse) && /function openCaisseFormula/.test(caisse));
ok('caisse combines formula stages and regular options', /const groups = itemOptGroups\(item\)/.test(caisse) && /Formule & options/.test(caisse) && /opts,\s*optSig:\s*optSig\(opts\)/.test(caisse));
ok('employee app preserves and renders subcategories', /subId: it\.subId \|\| null/.test(serveur) && /id='subcat-pills'/.test(serveur));
ok('employee app keeps its composed formula flow', /function openFormulaSheet/.test(serveur) && /itemHasFormula\(id\)/.test(serveur));
ok('employee app combines formula stages and regular options', /optSel: \{\}/.test(serveur) && /data-fml-opt-group/.test(serveur) && /opts: opts\.map/.test(serveur));
ok('OrderPro publishes nested filters on a separate row',
  /class="menu-subtabs"/.test(orderpro)
    && /function renderMenuSubtabs\(categoryId\)/.test(orderpro)
    && /MENU_SUBTABS\.set\(String\(c\.id\), subtabs\)/.test(orderpro)
    && /m\.subId === subFilter/.test(orderpro));
ok('OrderPro maps composed formula slots into customer choices', /const formulaOptions =/.test(orderpro) && /OPT\[g\.key\] = g/.test(orderpro));
ok('OrderPro combines regular options with formula stages', /(?:filter\(Boolean\)|dishOptions\(it\)\)?)\.concat\(formulaOptions\)/.test(orderpro));

if (failed) process.exit(1);
console.log('Menu ordering surfaces regression checks passed.');
