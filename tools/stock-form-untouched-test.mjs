#!/usr/bin/env node
/* Page Stock · « Modifier l'article » n'écrit que ce que le commerçant a changé.
 *
 * 25 déc. 2026. La fiche montrait le stock lu à l'ouverture et le réécrivait à l'enregistrement : pour changer un
 * seuil d'alerte pendant le service, le patron remettait en rayon tout ce qui s'était vendu entre-temps, en boutique
 * comme au restaurant. Une boutique y trouvait aussi une unité, des calories et des allergènes, et corriger le total
 * d'une robe en quatre tailles envoyait l'écart sur la première.
 *
 * Le VRAI formulaire (assets/stock/catalog.js) tourne ici sur un DOM de poche ; seuls le stock et le catalogue sont feints.
 *   node tools/stock-form-untouched-test.mjs */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

/* DOM de poche : les balises du formulaire, trouvées par attribut. */
function page(html) {
  const els = [];
  const tags = /<(\w+)((?:\s+[\w:-]+(?:="[^"]*"|=[^\s">]+)?)*)\s*\/?>/g;
  for (let m; (m = tags.exec(html));) {
    const attrs = new Map([...m[2].matchAll(/([\w:-]+)(?:="([^"]*)"|=([^\s">]+))?/g)].map((a) => [a[1], a[2] ?? a[3] ?? '']));
    const on = {};
    const el = { tag: m[1], attrs, textContent: '', hidden: attrs.has('hidden'), value: attrs.get('value') || '',
      dataset: Object.fromEntries([...attrs].filter(([k]) => k.startsWith('data-')).map(([k, v]) => [k.slice(5).replace(/-(\w)/g, (_, c) => c.toUpperCase()), v])),
      getAttribute: (k) => attrs.get(k) ?? null, setAttribute: (k, v) => attrs.set(k, String(v)), removeAttribute: (k) => attrs.delete(k), hasAttribute: (k) => attrs.has(k),
      addEventListener: (type, fn) => { (on[type] ||= []).push(fn); }, dispatchEvent: (e) => { (on[e.type] || []).forEach((fn) => fn({ preventDefault() {}, currentTarget: el, target: el })); return true; },
      click: () => el.dispatchEvent({ type: 'click' }), focus: () => { el.focused = true; }, classList: { add() {}, toggle() {} }, querySelector: (sel) => find(sel)[0] || null, querySelectorAll: (sel) => find(sel) };
    if (m[1] === 'select') {
      const body = html.slice(tags.lastIndex, html.indexOf('</select>', tags.lastIndex)), options = [...body.matchAll(/<option value="([^"]*)"([^>]*)>/g)];
      el.value = (options.find((o) => /selected/.test(o[2])) || options[0] || [])[1] || '';
    }
    els.push(el);
  }
  const find = (sel) => {
    const last = sel.trim().split(/\s+/).pop(), [, name, , value] = last.match(/^\[([\w-]+)(="([^"]*)")?\]$/) || [];
    return name ? els.filter((e) => e.attrs.has(name) && (value === undefined || e.attrs.get(name) === value)) : [];
  };
  return { html, classList: { add() {} }, querySelector: (sel) => find(sel)[0] || null, querySelectorAll: find };
}

let factory;
const said = [], opened = [];
const forms = [];
const window = { KiwiStockInternal: { install: (_, f) => { factory = f; } }, Kiwi: {
  handlers: { 'bqx-open': (_, id) => opened.push(id) }, toast: (m) => said.push(m),
  modal: (o) => { const el = page(o.body + o.foot); forms.push(el); return { el }; } } };
const document = { querySelectorAll: () => [], querySelector: () => null, getElementById: () => null, createElement: () => ({ setAttribute() {}, dataset: {} }), head: { appendChild() {} } };
vm.runInNewContext(fs.readFileSync(process.env.STOCK_FORM || 'assets/stock/catalog.js', 'utf8'), { window, document, console, Date, setTimeout: () => 0, Event: class { constructor(type) { this.type = type; } } });

/* `shelf` : le stock vivant, celui que la caisse fait bouger pendant que la fiche est ouverte. */
function open(item, { shelf, catalogue = null } = {}) {
  const live = { stock: shelf }, wrote = { counted: [], sizes: [], product: [], overlay: {}, override: {}, closed: 0 };
  const S = new Proxy({
    STR: { fr: { btnCancel: 'Annuler' } }, lang: () => 'fr', esc: (s) => String(s ?? '').replace(/"/g, '&quot;'), svg: () => '',
    t: (k, ...a) => (k === 'itemReorderAt' ? 'alerte à ' + a[0] : k), fmtUnit: (n, u) => `${n} ${u}`, ctUnit: (u) => u, fmtMad: (n) => n + ' MAD',
    allCategories: () => [{ id: 'legumes', label: 'Légumes' }, { id: 'robes', label: 'Robes' }], allergenKeys: () => ['gluten'], nutritionKeys: ['kcal'], stDeletedCategories: new Set(),
    getSup: () => [], getInv: () => [item], currentStockFor: () => live.stock, stockUnit: (u) => u, stockUnitOptions: (u) => `<option value="${u}" selected>${u}</option>`,
    retailCatalog: () => catalogue && { listVariants: () => catalogue.variants, lowAt: (p) => (p.reorderLevel >= 1 ? p.reorderLevel : 5), updateProduct: (id, patch) => wrote.product.push({ id, ...patch }) },
    retailSetProductStock: (id, n, why) => wrote.sizes.push([id, n, why]), countStock: (it, n) => wrote.counted.push([it.id, n]),
    stItemOverrides: wrote.overlay, stStockOverrides: wrote.override, stUserItems: [], stDeletedItems: new Set(), stCategoryOverrides: {}, stSaveOverlay() {}, stOverlayScope: () => 'shop', stOverlayRaw: () => null,
    stDemoNote: () => '', stShowReal: () => true, stPageActive: false, stockMovements: { itemHistory: () => [] }, stockSourcing: null,
  }, { get: (o, k) => (k in o ? o[k] : () => '') });
  factory(S).openItemForm(item);
  const scope = forms.at(-1), field = (k) => scope.querySelector(`[data-stock-add-${k}]`);
  return { scope, live, wrote, field, type: (k, v) => { field(k).value = v; field(k).dispatchEvent({ type: 'input' }); }, save: () => scope.querySelector('[data-stock-add-confirm]').click(),
    error: (k) => { const e = scope.querySelector(`[data-st-if-err="${k}"]`); return e.hidden ? '' : e.textContent; } };
}
let n = 0;
const ok = (name, fn) => { fn(); n++; console.log('  ✓ ' + name); };
const tomate = { id: 'i_tomate', name: 'Tomates', category: 'legumes', unit: 'kg', supplier: '', parLevel: 24, reorderLevel: 12, costPerUnit: 9 };
const foulard = { id: 'p_foulard', retail: true, name: 'Foulard soie', category: 'robes', unit: 'pièce', supplier: '', parLevel: 8, reorderLevel: 2, costPerUnit: 60 };
const lina = { ...foulard, id: 'p_lina', name: 'Robe Lina' };
const one = { variants: [{ id: 'v1' }] }, four = { variants: [{ id: 'v36' }, { id: 'v38' }, { id: 'v40' }, { id: 'v42' }] };

console.log('restaurant');
ok('un seuil changé pendant le service garde ce que la cuisine a consommé', () => {
  const f = open(tomate, { shelf: 18 });
  assert.equal(f.field('current').value, '18');
  f.live.stock = 14.5;                       // 3,5 kg partis en cuisine, fiche ouverte
  f.type('reorder', '20'); f.save();
  assert.deepEqual(f.wrote.counted, [], 'aucun comptage inventé');
  assert.equal(f.wrote.override.i_tomate, 14.5); assert.equal(f.wrote.overlay.i_tomate.currentStock, 14.5);
  assert.equal(f.wrote.overlay.i_tomate.reorderLevel, 20);
  assert.equal(said.at(-1), 'editItemToast');
});
ok('un stock corrigé à la main est compté, un champ vidé garde le stock du moment', () => {
  const f = open(tomate, { shelf: 18 });
  f.live.stock = 14.5; f.type('current', '16,5'); f.save();
  assert.deepEqual(f.wrote.counted, [['i_tomate', 16.5]]); assert.equal(f.wrote.override.i_tomate, 16.5);
  const g = open(tomate, { shelf: 18 });
  g.live.stock = 14.5; g.type('current', ''); g.save();
  assert.deepEqual(g.wrote.counted, []); assert.equal(g.wrote.override.i_tomate, 14.5);
});
ok('un nombre illisible est refusé sous son champ, rien n’est écrit', () => {
  const f = open(tomate, { shelf: 18 });
  f.type('reorder', 'douze'); f.save();
  assert.equal(f.error('reorder'), 'itemNumBad'); assert.ok(f.field('reorder').focused); assert.deepEqual(f.wrote.overlay, {});
  f.type('reorder', '12'); assert.equal(f.error('reorder'), '', 'le refus s’efface dès qu’on écrit'); f.save();
  assert.equal(f.wrote.overlay.i_tomate.reorderLevel, 12);
});
ok('la fiche d’un restaurant garde son unité et sa valeur nutritive', () => {
  const f = open(tomate, { shelf: 18 });
  assert.ok(f.field('unit')); assert.match(f.scope.html, /data-stock-grams/); assert.ok(!f.scope.querySelector('[data-st-if-sizes]'));
});

console.log('boutique');
ok('un seuil changé pendant une vente garde la vente', () => {
  const f = open(foulard, { shelf: 18, catalogue: one });
  f.live.stock = 17; f.type('reorder', '17'); f.save();
  assert.deepEqual(f.wrote.sizes, [], 'le stock n’est pas réécrit');
  assert.equal(f.wrote.product.length, 1); assert.equal(f.wrote.product[0].reorderLevel, 17); assert.equal(f.wrote.product[0].parLevel, 8);
});
ok('un stock corrigé s’enregistre, une demi-pièce non', () => {
  const f = open(foulard, { shelf: 18, catalogue: one });
  f.type('current', '20'); f.save();
  assert.deepEqual(f.wrote.sizes, [['p_foulard', 20, 'comptage']]); assert.equal(f.wrote.product.length, 1);
  const g = open(foulard, { shelf: 18, catalogue: one });
  g.type('current', '2,5'); g.save();
  assert.deepEqual(g.wrote.product, [], 'la fiche reste ouverte, rien d’enregistré à moitié'); assert.equal(g.wrote.sizes[0][1], 2.5, 'le refus vient de la règle des pièces entières');
});
ok('plusieurs tailles : le total se lit, chaque taille se corrige chez elle', () => {
  const f = open(lina, { shelf: 20, catalogue: four });
  assert.equal(f.field('current'), null, 'aucun total à falsifier'); assert.match(f.scope.html, /<b class="st-if-read">20 pièce<\/b>/);
  f.type('reorder', '6'); f.save();
  assert.deepEqual(f.wrote.sizes, []); assert.equal(f.wrote.product[0].reorderLevel, 6);
  f.scope.querySelector('[data-st-if-sizes]').click(); assert.deepEqual(opened, ['p_lina']);
});
ok('ni litres, ni calories sur une robe ; un coût vidé garde l’ancien', () => {
  const f = open(foulard, { shelf: 18, catalogue: one });
  assert.equal(f.field('unit'), null); assert.doesNotMatch(f.scope.html, /data-stock-grams|allerg/i);
  f.type('cost', ''); f.save();
  assert.ok(!('cost' in f.wrote.product[0])); f.type('cost', '65'); f.save(); assert.equal(f.wrote.product[1].cost, 65);
});
ok('le seuil dit à partir de quand Kiwi prévient, vide compris', () => {
  const f = open(foulard, { shelf: 18, catalogue: one }), hint = f.scope.querySelector('[data-st-if-reorder-hint]');
  assert.equal(hint.textContent, 'alerte à 2 pièce'); f.type('reorder', '17'); assert.equal(hint.textContent, 'alerte à 17 pièce');
  f.type('par', ''); f.type('reorder', ''); assert.equal(hint.textContent, 'alerte à 5 pièce', 'la règle de la boutique');
});

console.log(`stock-form-untouched: ${n} passed`);
