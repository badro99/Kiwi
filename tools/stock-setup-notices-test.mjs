#!/usr/bin/env node
/* Kiwi · page Stock : ce qui reste à régler se voit (tools/stock-setup-notices-test.mjs)
 *
 * 1er décembre 2026, restaurants en production :
 *   · une fiche technique incomplète ne se chiffrait pas et ne sortait rien du
 *     stock, sans un mot sur la page Stock. Elle est listée, raison par raison,
 *     avec le bouton qui ouvre l'article à corriger ;
 *   · un mouvement refusé à la caisse (sans code responsable) est montré au
 *     patron, lu sur /api/inventory/movements?view=refused ;
 *   · « Prix 30 j » valait 0 pour tous les fournisseurs. Il se lit aux
 *     réceptions du registre, « · » sans historique (jamais « stable »), et un
 *     encart « Prix en hausse » nomme l'article, la hausse et les plats touchés ;
 *   · « mettre à jour le coût » à la réception écrit enfin le prix sur
 *     l'article lui-même, sur les deux chemins de réception.
 * Il charge assets/stock/alerts.js, assets/stock/purchasing.js,
 * et assets/stock/state.js.
 */
import catalogKit from './catalog-kit.cjs';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
console.log('■ Page Stock : fiches incomplètes, refus de caisse, prix en hausse (tools/stock-setup-notices-test.mjs)');
let pass = 0, fail = 0;
function ok(cond, name, detail) {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (detail ? ' · ' + detail : '')); }
}
const esc = (v) => String(v == null ? '' : v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const baseS = () => ({
  kit: () => catalogKit(),
  esc, t: (k) => k, svg: (k) => `<i data-ico="${k}"></i>`, lang: () => 'fr', currentVenueId: () => 'v1',
  fmtMad: (n) => (Math.round(n * 100) / 100).toFixed(2) + ' MAD', fmtPct: (n, d) => Number(n).toFixed(d) + ' %',
  fmtUnit: (q, u) => q + ' ' + u, ctUnit: (u) => u, fmtDateShort: () => '01/12', stShowReal: () => true, isRetailStock: () => false,
  stOverlayScope: () => 'v1', itemHistory: () => [], catLabel: (c) => c,
  getInv: () => [{ id: 'persil', name: 'Persil', unit: 'botte' }, { id: 'poulet', name: 'Poulet', unit: 'kg' }, { id: 'tomate', name: 'Tomate', unit: 'kg' }],
});
function install(file, S, window, document = { dispatchEvent() {} }) {
  let api = null;
  window.KiwiStockInternal = { install: (_, factory) => { api = factory(S); } };
  window.window = window;
  vm.runInNewContext(read(file), { window, document, CustomEvent: class { constructor(type) { this.type = type; } }, fetch: window.fetch, Date, Math, JSON, Map, Set, Promise, Number, String, Array, Object, encodeURIComponent });
  return api;
}

/* 1 · fiches incomplètes + refus de caisse dans le bandeau de la vue d'ensemble */
{
  let rendered = 0; const urls = [];
  const S = baseS();
  /* stock.js écoute kiwi-stock-refused et repeint la page si elle est ouverte. */
  const document = { dispatchEvent: (e) => { if (e && e.type === 'kiwi-stock-refused') rendered++; } };
  const window = {
    KiwiCloudDoc: { currentSlug: () => 'resto-test' },
    KiwiRestaurantRecipes: { diagnose: () => [
      { itemId: 'tajine', itemName: 'Tajine', kind: 'dish', issues: [
        { name: 'Persil', why: 'unit', stockId: 'persil', stockName: 'Persil', recipeUnit: 'g', stockUnit: 'botte' },
        { name: 'Sel', why: 'price', stockId: 'sel', stockName: 'Sel' }] },
      { itemId: 'prep-sauce', itemName: 'Sauce', kind: 'prep', issues: [{ name: 'Crème', why: 'unlinked' }] },
    ] },
  };
  window.fetch = (url) => { urls.push(url); return Promise.resolve({ ok: true, json: async () => ({ refused: [{ id: 'loss-a', itemId: 'tomate', qty: -2, reason: 'loss', why: 'reason-forbidden', ts: 1, label: 'Caisse 1' }] }) }); };
  const api = install('assets/stock/alerts.js', S, window, document);
  const first = api.setupNotices() + api.setupList();   // le bandeau, puis le détail dans la carte « à régler »
  ok(/2 fiches techniques incomplètes/.test(first), 'le bandeau compte les fiches incomplètes', first.slice(0, 300));
  ok(first.includes('unité incompatible : recette g, stock botte') && first.includes('prix manquant') && first.includes('aucun article du stock'), 'chaque raison est dite, unité de la recette contre unité du stock');
  ok(/data-action="stock-edit-item" data-item-id="persil"/.test(first) && /data-action="stock-edit-item" data-item-id="sel"/.test(first), 'un bouton ouvre chaque article à corriger');
  ok(first.includes('data-action="nav-menu"'), 'un bouton ouvre les fiches techniques');
  ok(!/—/.test(first) && !/italic/.test(first), 'ni tiret cadratin ni italique');
  ok(urls.length === 1 && urls[0] === '/api/inventory/movements?view=refused&merchant=resto-test', 'les refus de caisse sont demandés au serveur', urls.join(','));
  await new Promise((r) => setTimeout(r, 5));
  ok(rendered === 1, 'la page se redessine quand les refus arrivent');
  const second = api.setupNotices() + api.setupList();
  ok(/1 mouvement de caisse non pris en compte/.test(second) && second.includes('Tomate') && second.includes('Perte') && second.includes('code responsable requis') && second.includes('Caisse 1'), 'le refus de caisse est montré : article, motif, raison, caisse', second.slice(second.indexOf('data-stock-till-refused'), second.indexOf('data-stock-till-refused') + 900));
  ok(urls.length === 1, 'pas de nouvelle requête dans la minute');
  const retail = install('assets/stock/alerts.js', Object.assign(baseS(), { isRetailStock: () => true }), Object.assign({}, window));
  ok(retail.setupNotices() + retail.setupList() === '', 'rien côté boutique');
  const demo = install('assets/stock/alerts.js', Object.assign(baseS(), { stShowReal: () => false }), Object.assign({}, window));
  ok(demo.setupNotices() + demo.setupList() === '', 'rien en démo');
  const overview = read('assets/stock/overview.js'), core = read('assets/stock.js');
  ok(/\$\{setupNotices\(\)\}/.test(overview) && /\$\{setupList\(\)\}/.test(overview) && /retailProcurementDoc, setupNotices, setupList, stShowReal/.test(overview), 'la vue d\'ensemble du restaurant affiche le bandeau');
  ok(/setupNotices\(\) \{ return stockParts\.alerts \? stockParts\.alerts\.setupNotices\(\) : ''; \}/.test(core), 'stock.js relaie le bandeau des alertes vers la vue d\'ensemble, lu à l\'appel');
  ok(/document\.addEventListener\('kiwi-stock-refused', repaintFromSharedStock\)/.test(core), 'stock.js repeint la page ouverte quand les refus arrivent');
}

/* 2 · prix sur 30 jours lus aux réceptions, plats touchés */
{
  const day = 86400000, now = Date.now();
  const rows = [
    { reason: 'receipt', itemId: 'poulet', unitCost: 60, occurredTs: now - 40 * day, meta: { supplierName: 'Boucherie Atlas' } },
    { reason: 'receipt', itemId: 'poulet', unitCost: 75, occurredTs: now - 2 * day, meta: { supplierName: 'Boucherie Atlas' } },
    { reason: 'receipt', itemId: 'tomate', unitCost: 10, occurredTs: now - 20 * day, meta: { supplierName: 'Marché' } },
    { reason: 'receipt', itemId: 'tomate', unitCost: 8, occurredTs: now - 3 * day, meta: { supplierName: 'Marché' } },
    { reason: 'receipt', itemId: 'persil', unitCost: 3, occurredTs: now - 3 * day, meta: { supplierName: 'Herbes' } },
    { reason: 'sale', itemId: 'poulet', qty: -1, occurredTs: now - day },
  ];
  const window = {
    KiwiInventory: { between: () => rows },
    KiwiRestaurantRecipes: {
      all: () => [{ itemId: 'brochette', itemName: 'Brochette', portions: 1 }, { itemId: 'prep-x', kind: 'prep', itemName: 'Fond' }],
      usagePerPortion: (rec) => (rec.itemId === 'brochette' ? { poulet: 0.2 } : { poulet: 1 }),
    },
  };
  const api = install('assets/stock/purchasing.js', baseS(), window);
  const trend = api.priceTrend30d(now);
  ok(trend.articles.length === 1 && trend.articles[0].itemId === 'poulet' && trend.articles[0].pct === 25, 'poulet : 60 avant la fenêtre, 75 dedans, +25 %', JSON.stringify(trend.articles));
  ok(trend.bySupplier.get('boucherie atlas') === 25 && trend.bySupplier.get('marché') === -20, 'tendance par fournisseur, hausse comme baisse');
  ok(!trend.bySupplier.has('herbes'), 'un seul prix reçu : on ne sait pas, pas de tendance');
  const html = api.renderPriceRises();
  ok(html.includes('Prix en hausse · 1 article') && html.includes('Poulet') && html.includes('+25.0 %'), 'l\'encart « Prix en hausse » nomme l\'article et la hausse', html.slice(0, 400));
  ok(html.includes('Brochette +3.00 MAD') && !html.includes('Fond'), 'les plats touchés, au coût d\'une portion (0,2 kg × 15 MAD), sans les préparations');
  const quiet = install('assets/stock/purchasing.js', baseS(), { KiwiInventory: { between: () => [] }, KiwiRestaurantRecipes: window.KiwiRestaurantRecipes });
  ok(quiet.renderPriceRises() === '' && quiet.priceTrend30d().bySupplier.size === 0, 'sans historique, rien ne s\'invente');
  const blind = install('assets/stock/purchasing.js', baseS(), {});
  ok(blind.priceTrend30d().articles.length === 0, 'sans registre, la lecture ne casse pas');
  const row = blind.renderSupRow({ id: 's', name: 'Herbes', priceChangeLast30d: null, monthlySpend: 0, rating: null });
  ok(/class="st-sup-price" data-l="colSupPrice">·</.test(row) && !row.includes('priceStable'), 'sans tendance connue, la colonne affiche « · », pas « stable »', row.slice(row.indexOf('st-sup-price'), row.indexOf('st-sup-price') + 80));
}

/* 3 · « mettre à jour le coût » écrit le prix sur l'article, aux deux réceptions */
{
  const state = read('assets/stock/state.js');
  const src = state.slice(state.indexOf('function applyReceiptCosts'), state.indexOf('function stIntakePostAllOwner'));
  const overrides = { poulet: { suppliers: [{ id: 'c1' }] } }; let saved = 0;
  const S = { isRetailStock: () => false, stSaveOverlay: () => { saved++; }, stItemOverrides: overrides };
  const fn = vm.runInNewContext(`(function(){ ${src}; return applyReceiptCosts; })()`, { stShowReal: () => true, Date, Math, Object });
  const n = fn(S, [{ itemId: 'poulet', cost: 75.123456 }, { itemId: 'tomate', cost: 0 }, { itemId: '', cost: 3 }]);
  ok(n === 1 && overrides.poulet.costPerUnit === 75.1235 && overrides.poulet.suppliers.length === 1 && overrides.poulet.updatedAt > 0, 'le prix reçu devient le coût de l\'article, la carte fournisseur reste', JSON.stringify(overrides));
  ok(saved === 1 && !overrides.tomate, 'une seule sauvegarde, rien pour un prix nul');
  ok(fn(Object.assign({}, S, { isRetailStock: () => true }), [{ itemId: 'poulet', cost: 9 }]) === 0, 'rien côté boutique (le catalogue porte son propre coût)');
  ok((state.match(/try { S\.stockState\.applyReceiptCosts\(S, /g) || []).length === 2, 'state.js l\'appelle sur le guichet et sur le chemin historique');
  ok(/kiwi-stock-changed', \(\) => healSoon\(\)/.test(read('assets/restaurant-recipes.js')), 'le coût des plats suit au kiwi-stock-changed de la sauvegarde');
}

console.log(`\n${fail ? '✗' : '✓'} ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
