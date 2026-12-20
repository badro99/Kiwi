/* Cinq indicateurs au maximum (20 déc. 2026) : le vrai code de dateRange.js est
   exécuté sur d'anciennes sélections. La mise en page reste dans kpi-card-layout-test.mjs. */
import assert from 'node:assert/strict';
import fs from 'node:fs';

const core = fs.readFileSync(new URL('../assets/dateRange.js', import.meta.url), 'utf8');
const block = core.slice(core.indexOf('  const KPI_MAX ='), core.indexOf('  function saveKpiLayout'));
const keys = ['tx', 'panier', 'marge', 'success', 'ratio', 'regulars', 'profit', 'revenue'];
const run = (saved) => new Function('loadKpiLayouts', 'KPI_CATALOG', block + '\nreturn { KPI_MAX, fitKpiKeys, getKpiLayout };')(() => ({ shop: saved }), Object.fromEntries(keys.map((k) => [k, {}])));
assert.equal(run().KPI_MAX, 5);
assert.deepEqual(run(['tx', 'regulars', 'panier', 'marge', 'success', 'ratio']).getKpiLayout('shop'), ['tx', 'panier', 'marge', 'success', 'ratio'], 'an old six keeps the five the owner saw');
assert.deepEqual(run(['tx', 'panier', 'marge', 'success', 'ratio', 'profit']).getKpiLayout('shop'), ['tx', 'panier', 'marge', 'success', 'ratio'], 'an old six without regulars loses the last one');
assert.deepEqual(run(['regulars', 'panier', 'marge', 'success', 'ratio']).getKpiLayout('shop'), ['regulars', 'panier', 'marge', 'success', 'ratio'], 'a chosen « Clients réguliers » stays');
assert.equal(run(['tx', 'panier', 'gone', 'marge', 'success']).getKpiLayout('shop'), null, 'fewer than five valid choices falls back to the trade defaults');

console.log('kpi-five-max-test: 5 controls passed');
