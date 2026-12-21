#!/usr/bin/env node
/* packs-till-server-test · « Brunch it » (+50) on La Béné: tick the pack, then
 * one hot drink, one cold drink, one yogurt, each a real menu item.
 *
 * Browse, 21 Dec 2026. A pack is not an option and not a formula: a menu added
 * to a dish. It lives in the option library so the price, the bar routing and
 * the stock follow the existing paths, and the dish lists it in `item.packs`
 * so a till built before packs never sees it. This suite holds the one rule
 * (functions/api/_rules-packs.js), what publishing keeps, what the server
 * accepts and charges, and the till's real sheet against the server's price.
 *   node tools/packs-till-server-test.mjs */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { sanitizeMenu } from '../functions/api/menu.js';
import { normalizeOptionGroup } from '../functions/api/_rules-menu-schema.js';
import { priceOrder } from '../functions/api/order/_guest-pricing.js';
import { dishGroups, packReady, packStepsOf, packLabel, isPack, isPackStep } from '../functions/api/_rules-packs.js';

const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const between = (src, a, b) => {
  const from = src.indexOf(a), to = src.indexOf(b, from + a.length);
  return from < 0 || to < 0 ? 'SOURCE NOT FOUND' : src.slice(from, to);
};
let checks = 0;
const eq = (got, want, label) => { assert.deepEqual(JSON.parse(JSON.stringify(got)), want, label); checks++; };
const ok = (v, label) => { assert.ok(v, label); checks++; };

const raw = {
  stations: [{ id: 'k', name: 'Cuisine' }, { id: 'b', name: 'Bar' }], kitchenId: 'k',
  cats: [{ id: 'plats', name: 'Brunch', station: 'k' }, { id: 'boissons', name: 'Boissons', station: 'b' }],
  opts: [
    { id: 'lait', name: 'Lait', kind: 'one', required: false, choices: [{ id: 'entier', name: 'Entier' }, { id: 'avoine', name: 'Avoine', price: 5 }] },
    { id: 'brunch', name: 'Brunch it', pack: true, price: 50, steps: ['chaud', 'froid', 'yaourt'], kind: 'many', required: true, min: 1,
      choices: [{ id: 'brunch-on', name: 'Brunch it' }] },
    { id: 'chaud', name: 'Boisson chaude', packOf: 'brunch', price: 9, choices: [{ id: 'cap', name: 'Cappuccino', itemId: 'i-cap' }, { id: 'the', name: 'Thé', itemId: 'i-the' }] },
    { id: 'froid', name: 'Boisson froide', packOf: 'brunch', kind: 'many', max: 3, choices: [{ id: 'jus', name: "Jus d'orange", itemId: 'i-jus' }] },
    { id: 'yaourt', name: 'Yaourt', packOf: 'brunch', choices: [{ id: 'gran', name: 'Granola & Fruit', itemId: 'i-gran' }, { id: 'chia', name: 'Chia Bowl', itemId: 'i-chia' }] },
  ],
  items: [
    { id: 'bene', name: 'La Béné', catId: 'plats', price: 60, avail: true, opts: ['lait'], packs: ['brunch', 'brunch', 'ghost'] },
    { id: 'plain', name: 'Pancakes', catId: 'plats', price: 45, avail: true },
    { id: 'i-cap', name: 'Cappuccino', catId: 'boissons', price: 20, avail: true },
    { id: 'i-the', name: 'Thé', catId: 'boissons', price: 15, avail: true },
    { id: 'i-jus', name: "Jus d'orange", catId: 'boissons', price: 25, avail: true },
    { id: 'i-gran', name: 'Granola & Fruit', catId: 'plats', price: 30, avail: true },
    { id: 'i-chia', name: 'Chia Bowl', catId: 'plats', price: 30, avail: true },
  ],
};

/* ── publishing keeps a pack, and bends nothing ── */
const published = sanitizeMenu(raw);
const lib = new Map(published.opts.map((g) => [g.id, g]));
eq([lib.get('brunch').pack, lib.get('brunch').steps, lib.get('brunch').kind, lib.get('brunch').required, 'min' in lib.get('brunch'), lib.get('brunch').price],
  [true, ['chaud', 'froid', 'yaourt'], 'one', false, false, 50], 'a pack is an optional single box with its price and its steps in order');
eq(['chaud', 'froid', 'yaourt'].map((id) => [lib.get(id).packOf, lib.get(id).kind, lib.get(id).required, lib.get(id).min, 'price' in lib.get(id), 'max' in lib.get(id)]),
  [['brunch', 'one', true, 1, false, false], ['brunch', 'one', true, 1, false, false], ['brunch', 'one', true, 1, false, false]],
  'a step is one required choice, never priced or widened by the editor');
eq(published.items.find((i) => i.id === 'bene').packs, ['brunch', 'ghost'], 'a dish keeps its packs, once each');
ok(!('packs' in published.items.find((i) => i.id === 'plain')), 'a dish without packs keeps its old shape');
eq('pack' in lib.get('lait') || 'packOf' in lib.get('lait') || 'steps' in lib.get('lait'), false, 'an ordinary option is written exactly as before');
eq(normalizeOptionGroup({ id: 'x', name: 'X', pack: true, steps: ['a', 'a', 'b', 'c', 'd', 'e', 'f', 'g', ''] }).steps, ['a', 'b', 'c', 'd', 'e', 'f'], 'six steps at most, no repeat, no blank');
ok(!('pack' in normalizeOptionGroup({ id: 'x', name: 'X', pack: 'yes' })), 'only a real `true` makes a pack');
eq(sanitizeMenu({ opts: Array.from({ length: 70 }, (_, i) => ({ id: 'g' + i, name: 'G' + i, choices: [{ id: 'c' + i, name: 'C' }] })) }).opts.length, 70,
  'packs take room in the library: 70 groups survive publishing (the cap was 40)');

/* ── the rule ── */
const L = published.opts;
const bene = published.items.find((i) => i.id === 'bene');
eq(dishGroups(bene, L).map((g) => g.id), ['lait', 'brunch'], 'closed pack: its steps are not asked');
eq(dishGroups(bene, L, () => true).map((g) => g.id), ['lait', 'brunch', 'chaud', 'froid', 'yaourt'], 'ticked pack: its steps follow it, in order');
eq(dishGroups({ opts: ['chaud', 'brunch', 'lait'] }, L, () => true).map((g) => g.id), ['lait'], 'a step or a pack listed among options is never asked from there');
ok(!packReady(lib.get('brunch'), L.filter((g) => g.id !== 'froid')), 'a missing step withdraws the pack');
ok(!packReady(lib.get('brunch'), L, (c) => c.id !== 'jus'), 'a step with nothing left to choose withdraws the pack');
ok(packReady(lib.get('brunch'), L, (c) => c.id !== 'cap'), 'a step keeps the pack while one choice is left');
eq(packStepsOf({ ...lib.get('brunch'), steps: ['chaud', 'lait', 'chaud'] }, L).map((g) => g.id), ['chaud'], 'a step belongs to its own pack only');
eq([packLabel(lib.get('brunch'), lib.get('brunch').choices[0]), packLabel(lib.get('chaud'), { name: 'Thé' })], ['Brunch it', 'Boisson chaude: Thé'], 'labels');
eq([isPack(lib.get('brunch')), isPackStep(lib.get('brunch')), isPack(lib.get('chaud')), isPackStep(lib.get('chaud')), isPack(lib.get('lait')), isPackStep(lib.get('lait'))],
  [true, false, false, true, false, false], 'kinds');

/* ── the server ── */
const db = (menu) => ({ DB: { prepare: () => ({ bind() { return this; }, first: async () => ({ data: JSON.stringify(menu), updated_ts: 1 }) }) } });
const env = db(published);
const pick = (group, choiceId) => ({ group, choiceId, label: lib.get(group).choices.find((c) => c.id === choiceId).name });
const FULL = [pick('brunch', 'brunch-on'), pick('chaud', 'cap'), pick('froid', 'jus'), pick('yaourt', 'gran')];
const order = (optionChoices, id = 'bene', e = env) => priceOrder(e, 'browse', [{ id, qty: 1, optionChoices }], { now: 1, publicCaller: true });
let r = await order([]);
eq([r.total, r.invalidOptions], [60, []], 'no pack: the dish alone');
r = await order(FULL);
eq([r.total, r.invalidOptions, r.lines.length], [110, [], 1], 'pack with its three choices: +50, one line');
eq(r.lines[0].options, "Brunch it · Boisson chaude: Cappuccino · Boisson froide: Jus d'orange · Yaourt: Granola & Fruit", 'the kitchen reads the pack once, then each step');
eq(r.lines[0].visuals.map((v) => [v.name, v.station || '', v.itemId || '']),
  [['Brunch it', '', ''], ['Cappuccino', 'b', 'i-cap'], ["Jus d'orange", 'b', 'i-jus'], ['Granola & Fruit', '', '']],
  'the drinks go to the bar, the yogurt stays with the dish in the kitchen');
r = await order([pick('lait', 'avoine'), ...FULL]);
eq(r.total, 115, 'an option supplement and the pack add up');
r = await order(FULL.map(({ group, label }) => ({ group, label })));
eq([r.total, r.invalidOptions], [110, []], 'the till sends names, not ids: same price');
for (const [label, picks] of [
  ['the pack without its drinks', FULL.slice(0, 1)],
  ['the pack with one step unanswered', FULL.slice(0, 3)],
  ['a drink without the pack (a free drink)', FULL.slice(1)],
  ['two hot drinks in one step', [...FULL, pick('chaud', 'the')]],
  ['the same choice twice', [...FULL, pick('yaourt', 'gran')]],
]) {
  r = await order(picks);
  eq([r.total, r.invalidOptions], [0, ['La Béné']], 'refused: ' + label);
}
r = await order(FULL, 'plain');
eq(r.invalidOptions, ['Pancakes'], 'a pack the dish does not offer is refused');
const soldOut = sanitizeMenu({ ...raw, items: raw.items.map((i) => (i.id === 'i-jus' ? { ...i, avail: false } : i)) });
r = await order(FULL, 'bene', db(soldOut));
eq(r.invalidOptions, ['La Béné'], 'the only cold drink sold out: the pack is no longer sold');
r = await order([], 'bene', db(soldOut));
eq(r.total, 60, '… and the dish itself still sells');
const capOut = sanitizeMenu({ ...raw, items: raw.items.map((i) => (i.id === 'i-cap' ? { ...i, avail: false } : i)) });
r = await order(FULL, 'bene', db(capOut));
eq(r.unavailable, ['Cappuccino'], 'a sold-out drink inside a pack is named');
r = await order([pick('brunch', 'brunch-on'), pick('chaud', 'the'), pick('froid', 'jus'), pick('yaourt', 'chia')], 'bene', db(capOut));
eq(r.total, 110, '… and another hot drink completes the pack');

/* ── the till: the real mapping, the real sheet, the real pack file ── */
const catalogue = read('assets/caisse/catalogue.js');
const packsJs = read('assets/caisse/packs.js');
const html = { v: '' };
const till = vm.createContext({
  d: published, carteState: {}, menuItems: published.items, window: {}, mode: 'vrap',
  onSale: new Set(published.items.filter((i) => i.avail !== false).map((i) => i.id)),
  document: { createElement: () => ({ className: '', classList: { add() {}, remove() {} }, setAttribute() {}, querySelector: () => null, onclick: null,
    set innerHTML(v) { html.v = v; }, get innerHTML() { return html.v; } }), body: { appendChild() {} }, querySelector: () => null },
  kdsEsc: (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'), fmtMAD: (n) => n + ' MAD',
  newLineUid: (() => { let n = 0; return () => 'u' + (++n); })(),
  nativeHapticLight() {}, promoPrice: (_i, price) => ({ price, promo: null }), promoKey: () => '', renderMenu() {}, renderCart() {}, cart: [],
});
vm.runInContext(`let optVeil = null;
  const currentOrder = () => ({ patchLine: (l, p) => Object.assign(l, p), append: (list, ...lines) => list.push(...lines) });
  ${between(catalogue, '      carteState.opts = (Array.isArray(d.opts)', '      const stIds')}
  ${packsJs}
  ${between(catalogue, '    function itemOptGroups(', '    function nativeHapticLight')}
  ${between(catalogue, '    function pushCartLine(item, opts) {', '    function standaloneMenuItem(')}
  this.groups = itemOptGroups; this.sheet = openOptSheet; this.push = pushCartLine; this.veil = () => optVeil; this.label = lineLabel; this.note = kitchenNote;`, till);
eq(till.carteState.opts.find((g) => g.id === 'brunch').steps, ['chaud', 'froid', 'yaourt'], 'the till keeps the pack and its steps from the published menu');
eq(till.groups(bene).map((g) => g.id), ['lait', 'brunch'], 'the till asks the options, then offers the pack');
eq(till.groups(published.items.find((i) => i.id === 'plain')).length, 0, 'a dish without options or packs goes straight to the bill');
const tap = (attrs) => till.veil().onclick({ target: { closest: (sel) => {
  const k = sel.slice(1, -1);
  if (!(k in attrs)) return null;
  return { getAttribute: (n) => attrs[n], dataset: { og: attrs['data-og'], oc: attrs['data-oc'] } };
} } });
const shown = () => Number(/(?:Ajouter|Valider) · ([\d.]+) MAD/.exec(html.v)[1]);
const blocked = () => /data-opt-ok disabled/.test(html.v);
let chosen = null;
till.sheet(bene, till.groups(bene), (_i, c) => { chosen = c; });
ok(/Ajouter le pack/.test(html.v) && /Boisson chaude, Boisson froide, Yaourt/.test(html.v), 'the pack shows as one box that says what it holds');
ok(!/Cappuccino/.test(html.v), 'closed pack: no drink on the sheet');
eq([shown(), blocked()], [60, false], 'nothing ticked: the dish price, and it can go as it is');
tap({ 'data-og': 'brunch', 'data-oc': 'brunch-on' });
ok(/Pack ajouté/.test(html.v) && /Cappuccino/.test(html.v) && /Chia Bowl/.test(html.v) && /opt-step/.test(html.v), 'ticked: the three steps open under it');
eq([shown(), blocked()], [110, true], 'ticked: +50, and it waits for the three choices');
ok(/À choisir : Boisson chaude, Boisson froide, Yaourt/.test(html.v), 'the sheet says what is missing');
tap({ 'data-og': 'chaud', 'data-oc': 'cap' }); tap({ 'data-og': 'froid', 'data-oc': 'jus' });
eq(blocked(), true, 'two of three: still waiting');
tap({ 'data-og': 'yaourt', 'data-oc': 'gran' });
eq([shown(), blocked()], [110, false], 'all answered');
tap({ 'data-og': 'brunch', 'data-oc': 'brunch-on' });
ok(!/Cappuccino/.test(html.v), 'untick: the steps leave');
eq([shown(), blocked()], [60, false], 'untick: back to the dish price');
tap({ 'data-og': 'brunch', 'data-oc': 'brunch-on' });
eq(blocked(), true, 'tick again: the steps start empty, no drink comes back on its own');
tap({ 'data-og': 'chaud', 'data-oc': 'cap' }); tap({ 'data-og': 'froid', 'data-oc': 'jus' }); tap({ 'data-og': 'yaourt', 'data-oc': 'gran' });
tap({ 'data-og': 'lait', 'data-oc': 'avoine' });
eq(shown(), 115, 'an option and the pack on the same sheet');
tap({ 'data-opt-ok': '' });
eq(chosen.map((o) => [o.g, o.c, o.p]), [['lait', 'avoine', 5], ['brunch', 'brunch-on', 50], ['chaud', 'cap', 0], ['froid', 'jus', 0], ['yaourt', 'gran', 0]],
  'the choices go in the owner\'s order, the pack price once');
till.push(bene, chosen);
eq([till.cart.length, till.cart[0].price, 'kind' in till.cart[0]], [1, 115, false], 'one ordinary line on the bill, priced like the server');
r = await order(chosen.map((o) => ({ group: o.g, label: o.cn })));
eq(r.total, till.cart[0].price, 'the server charges what the till shows');
eq(till.label(till.cart[0]), "La Béné (Avoine · Brunch it · Cappuccino · Jus d'orange · Granola & Fruit)", 'the receipt reads the pack and what was chosen');
eq(till.note(till.cart[0]), "Avoine · Brunch it · Cappuccino · Jus d'orange · Granola & Fruit", 'the kitchen reads the same');
/* Offered (« Offrir »): a pack line is an ordinary line, so the reread of
   20 Dec (discounts.js giftAwareLine) keeps it at 0 when the server, which
   never knows about a gift, sends back its 115. */
const gifts = vm.createContext({});
vm.runInContext(between(read('assets/caisse/discounts.js'), '    function giftAwareLine(', '    /* Pose l'), gifts);
const offeredLine = { ...till.cart[0], price: 0, offered: 115, qty: 1 };
eq(vm.runInContext('giftAwareLine', gifts)([offeredLine], offeredLine, { unitPrice: 115, qty: 1 }), { qty: 1, price: 0, offered: 115, move: '' },
  'an offered pack stays offered when the server reads it back at its price');
/* « Modifier les options » on that line: everything comes back ticked. */
chosen = null;
till.sheet(bene, till.groups(bene), (_i, c) => { chosen = c; }, till.cart[0].opts);
eq([shown(), blocked(), /Cappuccino/.test(html.v)], [115, false, true], 'editing the line reopens the pack with its choices');
tap({ 'data-opt-ok': '' });
eq(chosen.map((o) => o.c), ['avoine', 'brunch-on', 'cap', 'jus', 'gran'], 'and gives them back unchanged');
/* A pack that cannot be finished is not offered. */
till.onSale.delete('i-jus');
vm.runInContext(between(catalogue, '      carteState.opts = (Array.isArray(d.opts)', '      const stIds'), till);
eq(till.groups(bene).map((g) => g.id), ['lait'], 'the only cold drink sold out: the till stops offering the pack');
ok(/const groups = itemOptGroups\(item\)\.filter\(g => !g\.pack\);/.test(between(catalogue, '    function openCaisseFormula(', '    function formulaGroup(')), 'a formula never offers a pack');

/* ── wiring ── */
const shell = read('kiwi-caisse.html'), sw = read('kiwi-sw.js');
ok(/href="assets\/caisse\/packs\.js\?v=\d+" data-caisse-script/.test(shell) && /'\/assets\/caisse\/packs\.js\?v=\d+'/.test(sw), 'the till loads its pack file and keeps it offline');
console.log(`packs-till-server-test: ${checks} checks passed`);
