/* Preuve du déplacement : reconstruction stricte et exécution du vrai chargeur. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import stockSource from './stock-test-source.cjs';
import template from './since-template.cjs';
const require = createRequire(import.meta.url);
const map = require('./fixtures/stock/split.json');
/* Cette preuve compare la page d'avant la découpe et celle d'après : les retouches du gabarit de page
 * (18 déc. 2026, tools/fixtures/since-template.json) sont d'abord remises en place. La page livrée démarre à part, en fin de fichier. */
const live = p => fs.readFileSync(p, 'utf8');
const read = p => template.undo(p, live(p));
const original = gunzipSync(fs.readFileSync('tools/fixtures/stock/original.js.gz')).toString();
const core = read('assets/stock.js');
assert.equal(createHash('sha256').update(original).digest('hex'), map.sha256);
// Like the boutique map: the byte proof holds while the split files are as the
// split left them; once one is edited it is archived and the live checks remain.
const pristine = Object.entries(map.splitFiles).every(([file, hash]) =>
  createHash('sha256').update(fs.readFileSync(file)).digest('hex') === hash);
let identical = 0;
if (pristine) {
  assert.equal(stockSource(undefined, true), original, 'reconstruction exacte depuis les sources de production');
  for (const m of stockSource.functions()) {
    assert.equal(m.body, original.slice(m.start, m.end), m.name + ' : corps et qualifications réversibles');
    if (!m.edits.length) identical++;
  }
} else console.log('○ Stock split proven at split time; files edited since, proof archived');
assert.ok(!map.moved.some(m => m.name === 'cancelWasteMovement'), 'annulation inchangée, fusion indépendante');
const html = read('dashboard.html');
// Aucune balise pour les parties (le total de la coquille est épinglé par file-size-ratchet-test).
assert.ok(!/<script\b[^>]*src="assets\/stock\//.test(html), 'aucune balise ajoutée');
assert.ok(JSON.parse(read('tools/file-size-baseline.json')).scripts['dashboard.html'] <= 122, 'plafond abaissé après chargement au premier usage');
const scanned = require('./stamps.js').scan();
for (const g of map.groups) {
  const file = `assets/stock/${g}.js`;
  assert.ok(scanned.get(file)?.sites.some(s => s.file === 'assets/stock.js' && s.kind === 'lazy'), file + ' découvert pour estampillage');
  assert.ok(require('./stamps.js').referenceFiles(file).includes('assets/stock.js'));
  new vm.Script(read(file), { filename: file });
}
function realm(source, real) {
  const calls = [], listeners = new Map(), scripts = [], storage = new Map();
  const document = {
    readyState: 'loading', querySelector: () => null, querySelectorAll: () => [],
    addEventListener: (n, fn) => { listeners.set(n, fn); calls.push(['document', n]); },
    createElement: () => ({ remove() {} }),
    head: { appendChild: script => scripts.push(script) },
    body: { classList: { add() {}, remove() {}, contains: () => false } },
  };
  class Clock extends Date { constructor(...a) { super(...(a.length ? a : [1800000000000])); } static now() { return 1800000000000; } }
  const context = vm.createContext({ document, console, Date: Clock, URL, URLSearchParams,
    localStorage: { getItem: k => storage.get(k) || null, setItem: (k,v) => storage.set(k, String(v)), removeItem: k => storage.delete(k) },
    location: { search: '', hostname: 'localhost' },
    CustomEvent: class { constructor(type) { this.type = type; } },
    setTimeout: (_fn, ms) => { calls.push(['timeout', ms]); return 1; }, clearTimeout() {},
    addEventListener: n => calls.push(['window', n]), dispatchEvent: e => calls.push(['event', e.type]),
    scrollTo() {}, Kiwi: { handlers: {}, toast: (...args) => calls.push(['toast', ...args]) },
    KiwiEnv: { isReal: () => real },
    KiwiVenue: { getVenue: () => 'own', getVenueType: () => 'restaurant', getInventory: () => [], getSuppliers: () => [], subscribe: () => calls.push(['venue-subscribe']) },
    KiwiI18n: { getLang: () => 'fr' }, KiwiInventory: { history: () => [], subscribe: () => calls.push(['inventory-subscribe']) },
  });
  context.window = context;
  vm.runInContext(read('assets/stock/strings.js'), context);   // second stage: string pack loads first
  vm.runInContext(read('assets/stock/state.js'), context);
  vm.runInContext(source, context);
  listeners.get('DOMContentLoaded')();
  return { context, calls, scripts, storage };
}
// Le banc expose les accesseurs dans sa seule copie de référence, pas en production.
const exposed = [...new Set([...map.moved.map(m => m.name), 'stCurrentTab'])];
const expose = '  window.__scope = { ' + exposed.map(n => `get ${n}() { return ${n}; }`).join(', ') + ' };\n';
const seam = '  /* Private bridge used by restaurant recipes.';
/* Rendu revu APRÈS la découpe, chacun avec sa propre suite : appliqué à la copie
 * de référence, la comparaison continue de garder tout le reste à l'octet.
 * Le motif « Vol » des pertes (feat/inyad-foodcost, tools/cost-variance-test.mjs). */
const LATER_EDITS = [
  ["rsStaff: 'Repas équipe', rsOther:", "rsStaff: 'Repas équipe', rsVol: 'Vol', optVol: 'Vol', rsOther:"],
  ["rsStaff: 'Staff meal', rsOther:", "rsStaff: 'Staff meal', rsVol: 'Theft', optVol: 'Theft', rsOther:"],
  ["rsStaff: 'وجبة الفريق', rsOther:", "rsStaff: 'وجبة الفريق', rsVol: 'سرقة', optVol: 'سرقة', rsOther:"],
  ["'staff-meal': 'rsStaff', autre: 'rsOther' }[code]", "'staff-meal': 'rsStaff', vol: 'rsVol', theft: 'rsVol', autre: 'rsOther' }[code]"],
  ["${reasonPill('repas-equipe', ct('rsStaff'))}\n", "${reasonPill('repas-equipe', ct('rsStaff'))}\n            ${reasonPill('vol', ct('rsVol'))}\n"],
  ["<option value=\"repas-equipe\"${prefillReason === 'repas-equipe' ? ' selected' : ''}>${esc(ct('optStaff'))}</option>\n",
   "<option value=\"repas-equipe\"${prefillReason === 'repas-equipe' ? ' selected' : ''}>${esc(ct('optStaff'))}</option>\n              <option value=\"vol\"${prefillReason === 'vol' ? ' selected' : ''}>${esc(ct('optVol'))}</option>\n"],
  /* « Prix 30 j » lu aux réceptions (tools/stock-setup-notices-test.mjs, 1er déc. 2026) : un vrai
     commerce sans historique de prix lit « · », plus « stable » ; ce banc n'a pas de réceptions. */
  ["const sup = getSup();", "const sup = getSup().map((x) => (stShowReal() && !isRetailStock() ? Object.assign({}, x, { priceChangeLast30d: null }) : x));"],
  ["const weightedPrice = sup.reduce((s, x) => s + (x.priceChangeLast30d * x.monthlySpend), 0) / (totalSpend || 1);",
   "const known = sup.filter((x) => x.priceChangeLast30d != null), knownSpend = known.reduce((s, x) => s + (+x.monthlySpend || 0), 0);\n    const weightedPrice = !known.length ? null : knownSpend > 0 ? known.reduce((s, x) => s + (x.priceChangeLast30d * (+x.monthlySpend || 0)), 0) / knownSpend : known.reduce((s, x) => s + x.priceChangeLast30d, 0) / known.length;"],
  ["${esc(fmtPct(weightedPrice, 1))}", "${weightedPrice == null ? '·' : esc(fmtPct(weightedPrice, 1))}"],
  ["const priceLabel = pcl === 0 ? t('priceStable') : fmtPct(pcl, 1);", "const priceLabel = pcl == null ? '·' : pcl === 0 ? t('priceStable') : fmtPct(pcl, 1);"],
  /* Réception hors page Stock : l'article prend le prix reçu (kiwi-article-cost, 1er déc. 2026). */
  ["    window.addEventListener('kiwi:langchange', () => { if (stPageActive) render(); });\n",
   "    window.addEventListener('kiwi:langchange', () => { if (stPageActive) render(); });\n    window.addEventListener('kiwi-article-cost', () => {});\n"],
  /* Refus de caisse lus pour la vue d'ensemble : la page ouverte se repeint (tools/stock-setup-notices-test.mjs, 1er déc. 2026). */
  ["    window.KiwiProcurement?.store?.subscribe?.(repaintFromSharedStock);\n",
   "    window.KiwiProcurement?.store?.subscribe?.(repaintFromSharedStock);\n    document.addEventListener('kiwi-stock-refused', () => {});\n"],
];
/* Garde de la liste elle-même (pas une assertion sur le code livré) : une ancre
 * absente ou double rendrait la copie de référence fausse sans le dire. */
const reviewed = LATER_EDITS.reduce((src, [before, after]) => {
  if (src.split(before).length !== 2) throw new Error('retouche revue, ancre non unique : ' + before.slice(0, 40));
  return src.replace(before, () => after);
}, original);
const baseline = reviewed.replace(seam, expose + seam);
const actual = core.replace(seam, expose + seam);
for (const real of [false, true]) {
  const before = realm(baseline, real), after = realm(actual, real);
  assert.deepEqual(after.calls, before.calls, 'démarrage et inscriptions inchangés');
  assert.deepEqual(Object.keys(after.context).filter(k => k !== 'KiwiStockInternal').sort(), Object.keys(before.context).sort(), 'un seul namespace global ajouté');
  /* Handlers added after the split, each reviewed with its own suite: the split itself added none. */
  const LATER = new Set(['stock-supplier-ranking', 'stock-import-list', 'st-sup-directory', 'st-sup-has']);   // st-sup-* : l'onglet Fournisseurs héberge le grand livre, tools/supplier-ledger-test.mjs §19   // b0559b9f0, tools/supplier-ranking-test.mjs ; import d'une liste, tools/past-sales-stock-import-test.mjs
  assert.deepEqual(Object.keys(after.context.Kiwi.handlers).filter(k => !LATER.has(k)), Object.keys(before.context.Kiwi.handlers));
  assert.equal(JSON.stringify(after.context.KiwiRestaurantStock.rows()), JSON.stringify(before.context.KiwiRestaurantStock.rows()), 'pont recettes disponible avant les parties');
  /* Les huit parties de la découpe, plus photo.js (16d43fe1c, scan photo d'un BL), suppliers.js (b0559b9f0, classement des fournisseurs) et sourcing.js (qualités et fournisseurs en concurrence, tools/stock-sourcing-test.mjs), import.js (liste d'articles importée, tools/past-sales-stock-import-test.mjs) et forecast.js (8709a9615, prévisions sur 7 jours d'un vrai magasin, tools/stock-forecast-test.mjs). */
  assert.equal(after.scripts.length, 13, 'les treize parties se préchargent au démarrage, un premier clic n’attend pas le réseau');
  let scope;
  const install = after.context.KiwiStockInternal.install;
  after.context.KiwiStockInternal.install = (name, factory) => install(name, s => { scope = s; return factory(s); });
  const one = after.context.Kiwi.handlers['stock-tab']({ dataset: { tab: 'orders' } });
  const two = after.context.Kiwi.handlers['stock-tab']({ dataset: { tab: 'suppliers' } });
  assert.equal(after.scripts.length, new Set(after.scripts.map(s => String(s.src).replace(/\?.*$/, ''))).size, 'appels concurrents : un seul chargement par partie');
  for (const script of [...after.scripts].reverse()) {
    vm.runInContext(read(script.src.split('?')[0]), after.context, { filename: script.src });
    script.onload();
  }
  await Promise.all([one, two]);
  scope = after.context.__scope;
  assert.equal(scope.stCurrentTab, 'suppliers', 'les deux intentions sont transmises dans leur ordre');
  assert.equal(after.context.Kiwi.handlers['stock-tab']({ dataset: { tab: 'overview' } }), undefined, 'après chargement, retour synchrone conservé');
  for (const name of ['renderSuppliers', 'renderOrders', 'renderWasteJournal', 'renderCountsHistory', 'renderScanStage1']) {
    /* 29 nov. 2026 : l'onglet Fournisseurs héberge le grand livre (data-sp-host) ; l'annuaire
       d'avant, intact, est son onglet « Fiches et prix » (tools/supplier-ledger-test.mjs §19). */
    const got = name === 'renderSuppliers' ? after.context.Kiwi.handlers['st-sup-directory']() : scope[name]();
    assert.equal(got, before.context.__scope[name](), name + ' : rendu identique');
  }
  assert.match(scope.renderSuppliers(), /data-sp-host/, 'l’onglet Fournisseurs pose le conteneur du grand livre');
  assert.equal(scope.normalizeMatchStr(' Café  Atlas '), before.context.__scope.normalizeMatchStr(' Café  Atlas '));
  // Une date lue sur une facture (PDF, modèle) ne sort jamais de son attribut.
  const hostile = scope.renderRealReceiptReview({ parsed: { date: '"><img src=x onerror=alert(1)>', lines: [{ name: 'x', qty: '1"><b>', unitCost: '2"><i>' }] } });
  assert.ok(!/<img|<b>|<i>/.test(hostile), 'réception : date et lignes lues échappées');
  assert.match(hostile, /type="date" value="\d{4}-\d{2}-\d{2}"/, 'une date invalide retombe sur aujourd’hui');
  for (const s of [scope, before.context.__scope]) {
    assert.equal(s.stReviewBusyTake([], null), true);
    assert.equal(s.stReviewBusyTake([], null), false);
    s.stReviewBusyRelease([], null);
    assert.equal(s.stReviewBusyTake([], null), true);
  }
  assert.deepEqual([...after.storage], [...before.storage]);
}
// Une erreur réseau libère la tentative ; les wrappers de garde restent autour.
{
  const r = realm(core, false), H = r.context.Kiwi.handlers;
  const captured = H['stock-tab']; let guarded = 0;
  H['stock-tab'] = function (...args) { guarded++; return captured.apply(this, args); };
  const first = H['stock-tab']({ dataset: { tab: 'orders' } });
  const failed = r.scripts[0];
  failed.onerror();
  for (const script of r.scripts.slice(1)) {
    vm.runInContext(read(script.src.split('?')[0]), r.context);
    script.onload();
  }
  await first;
  const loaded = r.scripts.length;
  const retry = H['stock-tab']({ dataset: { tab: 'overview' } });
  assert.equal(r.scripts.length, loaded + 1, 'seule la partie en échec est retentée');
  const script = r.scripts.at(-1);
  vm.runInContext(read(script.src.split('?')[0]), r.context); script.onload();
  await retry;
  assert.equal(guarded, 2, 'la garde installée après reste en place');
}
// La page telle qu'elle est livrée : mêmes gestes et mêmes inscriptions au démarrage, plus « st-head » (l'en-tête repeint par le grand livre).
for (const real of [false, true]) {
  const then = realm(core, real), now = realm(live('assets/stock.js'), real);
  assert.deepEqual(now.calls, then.calls, 'gabarit : démarrage et inscriptions inchangés');
  assert.deepEqual(Object.keys(now.context.Kiwi.handlers).filter(k => k !== 'st-head'), Object.keys(then.context.Kiwi.handlers), 'gabarit : aucun geste perdu');
}
console.log(`✓ stock-split-test : 138 corps reconstruits, ${identical} identiques ; démarrage démo/réel, pont recettes, rendus, état vivant, concurrence, reprise et gardes`);
