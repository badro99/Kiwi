/* Accueil › « Stock à recommander » : jours de stock (item 484,
 * assets/daterange/cards.js).
 *   · restaurant : stock ÷ (usage théorique des recettes sur 7 jours ÷ 7) ;
 *   · boutique : stock ÷ (unités vendues sur 14 jours ÷ 14), par article, les
 *     tickets « Livraison reçue » exclus (ils rejouent la vente livrée) ;
 *   · rien de consommé ou une rupture : pas de chiffre inventé ;
 *   · la carte l'écrit dans les trois langues, en rouge sous deux jours. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = fs.readFileSync(path.join(root, 'assets/daterange/cards.js'), 'utf8');
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; console.log('  ✓ ' + m); };

function load({ type, items = [], prods = [], stock = {}, sales = [], lang = 'fr' }) {
  const card = { innerHTML: '<div>orig</div>' };
  const window = {
    KiwiVenue: { getVenueType: () => type },
    KiwiRestaurantStock: { items: () => items },
    KiwiBoutiqueCatalog: { use() {}, listProducts: () => prods, productStock: (id) => stock[id] },
  };
  const ctx = { window, document: { querySelector: (s) => (s === '[data-stock-card]' ? card : null) }, Date, Math, Number, String, Map, Array, Object, JSON };
  vm.runInNewContext(src, ctx);
  const state = {
    ownData: () => true, getLang: () => lang, LOW_STOCK_SEUIL: 5,
    realSalesList: () => sales, escTxt: (s) => String(s), frInt: (v) => String(Math.round(v)), curUnit: () => 'MAD',
    tradeStr: (_, v) => v, STOCK_EMPTY: { fr: {} }, STOCK_TITLE_STR: { fr: 'Stock à recommander', en: 'Restock', ar: 'مخزون' },
    STOCK_SUB_STR: { fr: (k) => k + ' articles', en: (k) => k + ' items', ar: (k) => k + '' },
    RUPTURE_STR: { fr: 'Rupture', en: 'Out of stock', ar: 'نفاد' }, LOWSTK_STR: { fr: (t) => 'Seuil ' + t, en: (t) => 'Threshold ' + t, ar: (t) => 'الحد ' + t },
  };
  state.realLowStock = () => api.realLowStock();
  const api = window.__kiwiHomeRenderers.cards(state);
  return { api, card };
}

const day = 86400000, now = Date.now();
/* restaurant: 3 kg left, 10.5 kg used over 7 days = 1.5 kg/day → 2 days */
const r = load({ type: 'restaurant', items: [
  { id: 't', name: 'Tomates', currentStock: 3, reorderLevel: 5, unit: 'kg', theoreticalUsage: 10.5 },
  { id: 'o', name: 'Oignons', currentStock: 1, reorderLevel: 4, unit: 'kg', theoreticalUsage: 0 },
  { id: 's', name: 'Sel', currentStock: 0, reorderLevel: 1, unit: 'kg', theoreticalUsage: 2 },
] });
const rows = r.api.realLowStock().rows;
const by = Object.fromEntries(rows.map((x) => [x.id, x]));
ok(by.t.cover === 2, 'restaurant: 3 kg left at 1.5 kg a day (recipes, 7 days) is 2 days of stock');
ok(by.o.cover === null, 'nothing used over the week: no figure is invented');
ok(by.s.cover === null, 'a stock-out has no cover; the line says « Rupture »');
r.api.renderStock();
ok(/data-stock-cover[^>]*>≈ 2 j de stock</.test(r.card.innerHTML), 'the card writes « ≈ 2 j de stock » after the threshold');
ok(!/Oignons[\s\S]{0,400}data-stock-cover/.test(r.card.innerHTML.split('Sel')[0].split('Tomates').pop() || '') && (r.card.innerHTML.match(/data-stock-cover/g) || []).length === 1, 'only the line with a measured usage carries a cover');

/* boutique: 14 days of sales, a delivery collection ticket replays its basket and is not counted */
const sales = [
  { ts: now - 2 * day, lines: [{ itemId: 'p1', qty: 3 }, { itemId: 'p2', qty: 1 }] },
  { ts: now - 9 * day, lines: [{ itemId: 'p1', qty: 4 }] },
  { ts: now - 20 * day, lines: [{ itemId: 'p1', qty: 50 }] },
  { ts: now - 1 * day, label: 'Livraison reçue · #12', method: 'cash', lines: [{ itemId: 'p1', qty: 7 }] },
];
const b = load({ type: 'boutique', lang: 'en', prods: [{ id: 'p1', name: 'Hoodie' }, { id: 'p2', name: 'Cap' }, { id: 'p3', name: 'Scarf' }], stock: { p1: 1, p2: 4, p3: 2 }, sales });
const brow = Object.fromEntries(b.api.realLowStock().rows.map((x) => [x.id, x]));
ok(brow.p1.cover === 2, 'boutique: 1 left, 7 sold in 14 days (older sales and the collection ticket left out) is 2 days');
ok(brow.p2.cover === 56, 'boutique: 4 left, 1 sold in 14 days is 56 days');
ok(brow.p3.cover === null, 'boutique: nothing sold in 14 days, no figure');
b.api.renderStock();
ok(/≈ 2 days left/.test(b.card.innerHTML) && /≈ 56 days left/.test(b.card.innerHTML), 'English card: « ≈ 2 days left »');
ok(/color:inherit;">≈ 2 days/.test(b.card.innerHTML) && /color:inherit;">≈ 56 days/.test(b.card.innerHTML), 'the colour stays quiet from two days on');
const tight = load({ type: 'restaurant', lang: 'ar', items: [{ id: 'm', name: 'Menthe', currentStock: 1, reorderLevel: 3, unit: 'botte', theoreticalUsage: 7 }] });
tight.api.renderStock();
ok(/color:var\(--danger\);">≈ 1 يوم من المخزون/.test(tight.card.innerHTML), 'Arabic, and red under two days (1 bunch at 1 a day)');
const under = load({ type: 'restaurant', items: [{ id: 'm', name: 'Menthe', currentStock: 1, reorderLevel: 3, unit: 'botte', theoreticalUsage: 21 }] });
under.api.renderStock();
ok(/moins d’un jour de stock/.test(under.card.innerHTML), 'under a day says so instead of « ≈ 0 j »');
ok(!/—/.test(src.slice(src.indexOf('function daysOfCover'), src.indexOf('function realLowStock'))), 'no em dash');
console.log(`stock-cover: ${n} passed`);
