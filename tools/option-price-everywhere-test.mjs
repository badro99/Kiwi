#!/usr/bin/env node
/* option-price-everywhere-test · the price of an option itself, once per dish.
 *
 * Browse (20 Dec 2026): « Boissons à volonté · 50 MAD », optional on any dish,
 * two drinks and a yogurt for one price. An option group may carry `price`,
 * added ONCE as soon as one of its choices is picked. The danger is a surface
 * that forgets it: a bill that does not match the order, a table that will not
 * close, an option given away on the QR page. So the same dish with the same
 * picks is ordered here through the real code of each surface, and every total
 * must equal the one the server charges.
 *   node tools/option-price-everywhere-test.mjs */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { sanitizeMenu } from '../functions/api/menu.js';
import { normalizeOptionGroup } from '../functions/api/_rules-menu-schema.js';
import { priceOrder } from '../functions/api/order/_guest-pricing.js';
import { buildGlovoMenu } from '../functions/api/channel/glovo/_glovo-menu.js';

const require = createRequire(import.meta.url);
const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const between = (src, a, b) => {
  const from = src.indexOf(a), to = src.indexOf(b, from + a.length);
  return from < 0 || to < 0 ? 'SOURCE NOT FOUND' : src.slice(from, to);   // not JavaScript: the vm refuses it
};
let checks = 0;
const eq = (got, want, label) => { assert.deepEqual(JSON.parse(JSON.stringify(got)), want, label); checks++; };
const ok = (v, label) => { assert.ok(v, label); checks++; };

const choice = (id, name, price = 0) => ({ id, name, price });
const published = sanitizeMenu({
  opts: [
    { id: 'boissons', name: 'Boissons à volonté', kind: 'many', required: false, price: 50, max: 3,
      choices: [choice('coca', 'Coca'), choice('jus', 'Jus frais', 5), choice('yaourt', 'Yaourt'), choice('the', 'Thé')] },
    { id: 'cuisson', name: 'Cuisson', kind: 'one', required: false, price: 12.5, choices: [choice('a', 'À point'), choice('b', 'Bien cuit', 3)] },
    { id: 'sauce', name: 'Sauces', kind: 'many', required: false, choices: [choice('h', 'Harissa'), choice('m', 'Mayo', 4)] },
  ],
  cats: [{ id: 'c', name: 'Plats' }],
  items: [
    { id: 'dish', name: 'Burger', catId: 'c', price: 60, avail: true, opts: ['boissons', 'cuisson', 'sauce'] },
    { id: 'frites', name: 'Frites', catId: 'c', price: 20, avail: true },
    { id: 'menu', name: 'Menu', catId: 'c', price: 90, avail: true, opts: ['boissons', 'sauce'],
      formula: { slots: [{ id: 's1', label: 'Accompagnement', min: 1, max: 1, choices: [{ itemId: 'frites', extra: 7 }] }] } },
  ],
});
const lib = new Map(published.opts.map((g) => [g.id, g]));
eq([lib.get('boissons').price, lib.get('cuisson').price, 'price' in lib.get('sauce')], [50, 12.5, false],
  'publishing keeps the price of an option, and a free option is written exactly as before');

/* ── the server ── */
const env = { DB: { prepare: () => ({ bind() { return this; }, first: async () => ({ data: JSON.stringify(published), updated_ts: 1 }) }) } };
const optionChoices = (picks) => Object.entries(picks).flatMap(([group, ids]) => ids.map((choiceId) => ({ group, choiceId, label: lib.get(group).choices.find((c) => c.id === choiceId).name })));
async function server(picks, qty = 1) {
  const r = await priceOrder(env, 'shop', [{ id: 'dish', qty, optionChoices: optionChoices(picks) }], { now: 1, publicCaller: true });
  assert.deepEqual([r.unknown, r.invalidOptions], [[], []]);
  return { unit: r.lines[0].unitPrice, total: r.total };
}

/* ── the till: the real mapping of the published menu, the real sheet ── */
const catalogue = read('assets/caisse/catalogue.js');
const till = vm.createContext({
  d: published, carteState: {}, menuItems: published.items, window: {}, mode: 'vrap',
  document: { createElement: () => ({ className: '', classList: { add() {}, remove() {} }, setAttribute() {}, querySelector: () => null, innerHTML: '', onclick: null }), body: { appendChild() {} } },
  kdsEsc: String, fmtMAD: (n) => n + ' MAD', newLineUid: (() => { let n = 0; return () => 'u' + (++n); })(),
  nativeHapticLight() {}, promoPrice: (_i, price) => ({ price, promo: null }), promoKey: () => '', renderMenu() {}, renderCart() {}, cart: [],
});
till.document.querySelector = () => null;
vm.runInContext(`let optVeil = null;
  const currentOrder = () => ({ patchLine: (l, p) => Object.assign(l, p), append: (list, ...lines) => list.push(...lines) });
  ${between(catalogue, '      carteState.opts = (Array.isArray(d.opts)', '      const stIds')}
  ${between(catalogue, '    function itemOptGroups(item) {', '    const optText')}
  ${between(catalogue, '    function pushCartLine(item, opts) {', '    function standaloneMenuItem(')}
  ${between(catalogue, '    function formulaInitialSelections(', '    function openCaisseFormula(')}
  ${between(catalogue, '    function openCaisseFormula(', '    /* Slice B')}
  this.groups = itemOptGroups; this.sheet = openOptSheet; this.push = pushCartLine; this.formula = openCaisseFormula; this.veil = () => optVeil;`, till);
const dish = published.items.find((i) => i.id === 'dish');
const tap = (attrs) => till.veil().onclick({ target: { closest: (sel) => {
  const key = sel.slice(1, -1);
  if (!(key in attrs)) return null;
  return { getAttribute: (n) => attrs[n], dataset: { og: attrs['data-og'], oc: attrs['data-oc'], fslot: attrs['data-fslot'], fchoice: attrs['data-fchoice'] } };
} } });
const tapChoices = (picks) => Object.entries(picks).forEach(([g, ids]) => ids.forEach((c) => tap({ 'data-og': g, 'data-oc': c })));
const shownTotal = () => Number(/(?:Ajouter|Valider) · ([\d.]+) MAD/.exec(till.veil().innerHTML)[1]);
function caisse(picks, preset) {
  let got = null;
  till.sheet(dish, till.groups(dish), (_i, chosen) => { got = chosen; }, preset);
  if (!preset) tapChoices(picks);
  const shown = shownTotal();
  tap({ 'data-opt-ok': '' });
  till.cart.length = 0;
  till.push(dish, got);
  eq(till.cart[0].price, shown, 'the till charges what its own button said');
  return { unit: till.cart[0].price, opts: got };
}

/* ── the waiter app ── */
const carte = read('assets/serveur/carte.js');
const waiter = vm.createContext({ d: published, allItems: published.items, optionGroups: {}, itemOptions: { dish: dish.opts } });
vm.runInContext(`${between(carte, '    function optsFromSel(', '\n    }\n')}\n    }\n
  ${between(carte, '      const lib = {}', '      optionGroups = lib;')} optionGroups = lib;
  ${between(read('assets/serveur-app.js'), '    const optsExtra =', '\n')}
  this.unit = (sel) => ${dish.price} + optsExtra(optsFromSel('dish', sel));`, waiter);
function serveur(picks) {
  const sel = {};
  for (const id of dish.opts) {
    const g = lib.get(id), names = (picks[id] || []).map((c) => g.choices.find((x) => x.id === c).name);
    sel[id] = g.kind === 'many' ? new Set(names) : (names[0] || null);
  }
  return waiter.unit(sel);
}

/* ── the QR page ── */
let Draft = null;
vm.runInNewContext(read('assets/orderpro/draft.js'), { KiwiOrderMenu: { orderProParts: { run: (_n, f) => { Draft = f(); } } } });
const menuJs = read('assets/orderpro/menu.js');
const page = vm.createContext({ data: published, allItems: published.items, OPT: {}, groups: new Map(), onSale: new Set(published.items.map((i) => i.id)) });
vm.runInContext(between(menuJs, '      (Array.isArray(data.opts) ? data.opts : []).forEach(g => {', '      /* Every language'), page);
function orderpro(picks) {
  const customizerItem = { price: dish.price, options: dish.opts.map((id) => page.OPT[id]) };
  const scope = { customizerItem, customizerSelections: Object.fromEntries(customizerItem.options.map((o) => [o.key, o.type === 'multi' ? [] : ''])) };
  const draft = Draft.create(scope);
  for (const [g, ids] of Object.entries(picks)) ids.forEach((c) => draft.selectChoice(g, c, page.OPT[g].type));
  return { unit: draft.customizerUnitPrice(), selections: scope.customizerSelections };
}

const cases = [
  ['nothing picked', {}, 60],
  ['a free option only', { sauce: ['h'] }, 60],
  ['one drink', { boissons: ['coca'] }, 110],
  ['two drinks and a yogurt, one price', { boissons: ['coca', 'the', 'yaourt'] }, 110],
  ['a choice keeps its own supplement on top', { boissons: ['jus', 'yaourt'], sauce: ['m'] }, 119],
  ['picked in another order', { boissons: ['yaourt', 'jus'] }, 115],
  ['a single-choice option with a price', { cuisson: ['b'] }, 75.5],
  ['every option at once', { boissons: ['coca', 'jus', 'the'], cuisson: ['a'], sauce: ['h', 'm'] }, 131.5],
];
for (const [label, picks, want] of cases) {
  eq((await server(picks)).unit, want, `server · ${label}`);
  eq((await server(picks, 3)).total, want * 3, `server × 3 · ${label}`);
  const c = caisse(picks);
  eq(c.unit, want, `till · ${label}`);
  eq(caisse({}, c.opts).unit, want, `till, options reopened and confirmed · ${label}`);
  eq(serveur(picks), want, `waiter app · ${label}`);
  eq(orderpro(picks).unit, want, `QR page · ${label}`);
}

/* A formula keeps its own supplements and adds the option once, reopened or not. */
const menu = published.items.find((i) => i.id === 'menu');
let parent = null, parts = null;
till.formula(menu, (p, ps) => { parent = p; parts = ps; });
tap({ 'data-fslot': 's1', 'data-fchoice': '0' });
tapChoices({ boissons: ['coca', 'yaourt'] });
eq(shownTotal(), 147, 'the formula sheet shows 90 + 7 + 50');
tap({ 'data-formula-ok': '' });
eq([parent.price, parts.length, parts[0].price], [147, 1, 0], 'the formula is charged once, on its parent line');
till.formula(menu, (p) => { parent = p; }, { parent, parts });
tap({ 'data-formula-ok': '' });
eq(parent.price, 147, 'reopening the formula does not add the option a second time');
const priced = await priceOrder(env, 'shop', [
  { id: 'menu', qty: 1, kind: 'formula', formulaUid: 'f1', optionChoices: optionChoices({ boissons: ['coca', 'yaourt'] }) },
  { id: 'frites', qty: 1, kind: 'formula-part', formulaUid: 'f1', formulaSlotId: 's1' },
], { now: 1 });
eq(priced.total, 147, 'the server prices the same formula the same way');

/* « Maximum de choix »: the fourth pick is refused on every screen. */
const four = { boissons: ['coca', 'jus', 'yaourt', 'the'] };
eq(caisse(four).opts.map((o) => o.c), ['coca', 'jus', 'yaourt'], 'the till stops at the maximum');
eq(orderpro(four).selections.boissons.length, 3, 'the QR page stops at the maximum');
const core = read('assets/serveur-app.js');
eq(core.split('s.size < def.max').length - 1 + core.split('s.size<def.max').length - 1, 2, 'both waiter sheets stop at the maximum');
const over = await priceOrder(env, 'shop', [{ id: 'dish', qty: 1, optionChoices: optionChoices(four) }], { now: 1 });
eq(over.invalidOptions, ['Burger'], 'the server refuses more than the maximum');

/* The other trades' tills (vertical-state) read the same menu. */
const store = { kiwiPairedVenue: JSON.stringify({ slug: 'shop' }) };
const win = { addEventListener() {}, KiwiEnv: { isReal: () => true } };
const vctx = vm.createContext({ window: win, localStorage: { getItem: (k) => store[k] || null, setItem() {}, removeItem() {} }, document: { addEventListener() {}, getElementById: () => ({}), createElement: () => ({}), head: { appendChild() {} } }, setInterval() {}, console });
const vertical = read('assets/vertical-state.js');
vm.runInContext(`var carteMoney = (n) => n + ' MAD';\n${between(vertical, '  function escHtml(', '  function css() {')}
  function css() {}
  this.map = function (d) { var groups = Object.create(null); ${between(vertical, '    (Array.isArray(d.opts) ? d.opts : []).forEach(function (g) {', '    d.items.forEach(')} return groups; };
  this.extra = optionsExtra; this.toggle = optionsToggle; this.html = optionsHtml;`, vctx);
const vg = Object.values(vctx.map(JSON.parse(JSON.stringify(published))));
for (const [label, picks, want] of cases) {
  const chosen = {};
  Object.entries(picks).forEach(([g, ids]) => ids.forEach((c) => vctx.toggle(vg, chosen, g, c)));
  eq(60 + vctx.extra(vg, chosen), want, `other trades · ${label}`);
}
ok(/\+50 MAD/.test(vctx.html(vg, {})), 'the other trades show the price of the option');

/* The rule in the menu editor: set, keep through an edit, clear. */
globalThis.window = undefined;
const rules = require('../assets/menu-catalog.js');
const group = { id: 'g', name: 'Boissons', kind: 'many', required: false, choices: [] };
eq(rules.patchGroup(group, { price: '50' }).price, 50, 'the editor sets a price');
eq(rules.patchGroup({ ...group, price: 50 }, { name: 'Softs' }).price, 50, 'renaming keeps it');
eq('price' in rules.patchGroup({ ...group, price: 50 }, { price: '' }), false, 'clearing the box makes the option free again');
eq('price' in normalizeOptionGroup({ ...group, price: -4 }), false, 'a negative price is no price');

/* Glovo has no price per group: one choice carries it, several choices stay out. */
const glovo = buildGlovoMenu(published);
const impact = (id) => (glovo.menu.attributes.find((a) => a.id === id) || {}).price_impact;
eq([impact('cuisson.a'), impact('cuisson.b'), impact('boissons.coca')], [12.5, 15.5, null], 'Glovo charges a single choice exactly, and never offers « several for one price » free');
ok(glovo.skipped.some((s) => s.id === 'boissons'), 'the option left out of Glovo is reported');

/* Every order screen says the price before the tap. */
till.sheet(dish, till.groups(dish), () => {});
ok(/data-opt-price>\+50 MAD/.test(till.veil().innerHTML), 'the till shows +50 MAD beside the option');
ok(read('assets/serveur/menu.js').split('+${fmtMAD(def.price)}').length === 3, 'both waiter sheets show it');
ok(/opt\.price \? ` <span class="delta">\+\$\{money\(opt\.price\)\}/.test(menuJs), 'the QR page shows it');

console.log(`✓ option-price-everywhere-test · ${checks} checks`);
