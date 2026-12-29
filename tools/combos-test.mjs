#!/usr/bin/env node
/* tools/combos-test.mjs · combos for several people, and a combo dish that asks
 * its own steps (functions/api/_rules-combos.js).
 *
 * Pasta Corner, 29 Dec 2026: « Prépare ton Plat » inside a combo was sold
 * without its pasta nor its sauce, and a Duo could not take two dishes.
 *
 * One carte, shaped like theirs, goes through the real publisher
 * (sanitizeMenu + publicMenu), then the real till file, waiter file and
 * OrderPro helper build the same Duo, and the real server prices each of them:
 * the three must charge what they show, and the server must refuse a combo that
 * is short, too long, or carries a sauce the dish does not offer.
 *   node tools/combos-test.mjs */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { sanitizeMenu, publicMenu } from '../functions/api/menu.js';
import { priceOrder } from '../functions/api/order/_guest-pricing.js';
import * as C from '../functions/api/_rules-combos.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
let checks = 0;
const plain = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
const ok = (v, msg) => { assert.ok(v, msg); checks++; };
const eq = (a, b, msg) => { assert.deepEqual(plain(a), plain(b), msg); checks++; };

const choice = (itemId, extra = 0) => ({ itemId, extra });
const slot = (id, label, min, max, choices) => ({ id, label, min, max, choices });
const combo = (id, name, price, people, dishes, desserts) => ({ id, name, price, catId: 'combos', combo: true, comboPeople: people, comboBadge: 'Nouvel An',
  formula: { slots: [slot('s1', 'Plat', dishes, dishes, [choice('own'), choice('lasagne'), choice('champ')]), slot('s2', 'Boisson', dishes, dishes, [choice('coca'), choice('eau')]), slot('s3', 'Dessert', desserts, desserts, [choice('tira')])] } });
const raw = {
  cats: [{ id: 'plats', name: 'Plats' }, { id: 'combos', name: 'Combos' }],
  opts: [{ id: 'og', name: 'Extras', kind: 'one', required: false, choices: [{ id: 'parm', name: 'Extra Parmigiano', price: 13 }, { id: 'none', name: 'Sans', price: 0 }] }],
  items: [
    { id: 'own', name: 'Prépare ton Plat', price: 49, catId: 'plats', opts: ['og'], formula: { slots: [
      slot('sl_1', 'Pâtes', 1, 1, [choice('penne'), choice('spag')]),
      slot('sl_2', 'Sauce', 1, 2, [choice('arra'), choice('pesto', 15)]),
      slot('sl_3', 'Extra', 0, 1, [choice('poulet', 17)])] } },
    { id: 'lasagne', name: 'Lasagne', price: 65, catId: 'plats', opts: [] },
    { id: 'champ', name: 'Pappardelle aux champignons', price: 69, catId: 'plats', opts: [], formula: { slots: [slot('sl_1', 'Extra', 0, 1, [choice('poulet', 17)])] } },
    ...[['penne', 'Penne'], ['spag', 'Spaghetti'], ['arra', 'Arrabbiata'], ['pesto', 'Pesto'], ['poulet', 'Poulet']].map(([id, name]) => ({ id, name, price: 0, catId: 'plats', opts: [], formulaOnly: true })),
    { id: 'coca', name: 'Coca', price: 15, catId: 'plats', opts: [] }, { id: 'eau', name: 'Eau', price: 10, catId: 'plats', opts: [] },
    { id: 'tira', name: 'Tiramisù', price: 35, catId: 'plats', opts: [] },
    combo('solo', 'Solo', 99, 1, 1, 1), combo('duo', 'Duo', 179, 2, 2, 2), combo('friends', 'Friends', 349, 5, 5, 1),
    { id: 'menu', name: 'Menu du jour', price: 80, catId: 'plats', opts: [], formula: { slots: [slot('m1', 'Plat', 1, 1, [choice('lasagne')]), slot('m2', 'Boisson', 1, 2, [choice('coca'), choice('eau')])] } },
  ],
};
const menu = publicMenu(sanitizeMenu(plain(raw)), true);
const all = menu.items.concat(menu.formulaItems || []);
const item = (id) => all.find((i) => i.id === id);
eq([item('duo').comboPeople, item('duo').formula.slots.map((s) => [s.min, s.max])], [2, [[2, 2], [2, 2], [2, 2]]], 'the published combo says for how many, and the exact number of each step');
eq(sanitizeMenu({ items: [{ ...raw.items.at(-4), comboPeople: 40 }] }).items[0].comboPeople, undefined, 'a number of people out of range is not published');

/* ── the rule ── */
const find = (id) => all.find((i) => i.id === id && i.avail !== false) || null;
ok(C.isComposed(item('solo'), find) && C.isComposed(item('duo'), find) && !C.isComposed(item('menu'), find) && !C.isComposed(item('own'), find), 'combos open the combo sheet, ordinary formulas keep theirs');
/* The combo's price is the price, everywhere. At Pasta Corner the extras are paid on top. */
const PC = 'pasta-corner';
const ctx = { find, groups: (d) => (d.opts || []).map((id) => menu.opts.find((g) => g.id === id)).filter(Boolean) };
const duo = item('duo');
let st = C.comboStart(duo, ctx);
eq(st.units.s3.map((u) => u.id), ['tira', 'tira'], 'the only dessert is taken twice on its own');
const tap = (k, id) => C.comboTap(duo, ctx, st, k, id);
const missing = () => C.comboMissing(C.comboBlocks(duo, ctx, st)).map((m) => [m.label, m.left, m.n]);
eq(missing(), [['Plat', 2, 0], ['Boisson', 2, 0]], 'it asks for two dishes and two drinks');
tap('s1', 'own');
eq(missing(), [['Plat', 1, 0], ['Pâtes', 1, 1], ['Sauce', 1, 1], ['Boisson', 2, 0]], 'the dish to compose asks its pasta and its sauce');
tap('s1', 'own');
eq(tap('s1', 'lasagne'), false, 'a third dish is refused');
tap('s1.1.sl_1', 'penne'); tap('s1.1.sl_2', 'pesto'); tap('s1.2.sl_1', 'spag'); tap('s1.2.sl_2', 'arra'); tap('s1.2.sl_2', 'pesto'); tap('s1.2.sl_3', 'poulet'); tap('s1.1.o:og', 'parm');
tap('s2', 'coca');
eq(missing(), [['Boisson', 1, 0]], 'one drink is still missing');
tap('s2', 'coca');
eq(missing(), [], 'complete');
const atPc = { ...ctx, store: PC };
eq([C.comboExtra(duo, ctx, st), C.comboExtra(duo, atPc, st)], [0, 13 + 17], 'nothing is added to the price of a combo; at Pasta Corner the two extras are, never the sauces');
const shown = (c) => C.comboBlocks(duo, c, st).flatMap((b) => b.choices.filter((x) => x.extra).map((x) => [x.name, x.extra]));
eq([shown(ctx), shown(atPc)], [[], [['Poulet', 17], ['Extra Parmigiano', 13], ['Poulet', 17], ['Extra Parmigiano', 13]]], 'no « +15 » on a choice that costs nothing more');
eq([C.comboCovers(duo, PC, 'Suppléments', false), C.comboCovers(duo, PC, 'Sauce', false), C.comboCovers(duo, PC, 'Extravagance', false), C.comboCovers(item('menu'), 'pasta', 'Sauce', false)], [false, true, true, false], 'an extra goes by its name too; an ordinary formula covers nothing');
const parts = C.comboParts(duo, ctx, st, 'fx');
eq(parts.map((p) => [p.name, p.slotLabel]), [['Prépare ton Plat', 'Plat 1'], ['Penne', 'Plat 1 · Pâtes'], ['Pesto', 'Plat 1 · Sauce'], ['Prépare ton Plat', 'Plat 2'], ['Spaghetti', 'Plat 2 · Pâtes'], ['Arrabbiata', 'Plat 2 · Sauce'], ['Pesto', 'Plat 2 · Sauce'], ['Poulet', 'Plat 2 · Extra'],
  ['Coca', 'Boisson'], ['Coca', 'Boisson'], ['Tiramisù', 'Dessert'], ['Tiramisù', 'Dessert']], 'each dish, then what was chosen for it');
ok(new Set(parts.map((p) => p.lineId)).size === parts.length && parts.every((p) => p.lineId.length <= 60 && p.formulaSlotId.length <= 40), 'every line has its own short id');
C.comboLess(st, 's1', '', 1);
eq([st.units.s1.length, C.comboBlocks(duo, ctx, st).find((b) => b.key === 's1.1.sl_1').choices.find((c) => c.count).name], [1, 'Spaghetti'], 'taking the first dish away keeps the answers of the second');
ok(!C.comboReady(item('solo'), { ...ctx, find: (id) => (id === 'tira' ? null : find(id)) }), 'the only dessert sold out: the combo cannot be finished');

/* ── the server ── */
const env = { DB: { prepare: () => ({ bind() { return this; }, first: async () => ({ data: JSON.stringify(sanitizeMenu(plain(raw))), updated_ts: 1 }) }) } };
const price = (lines, store = PC) => priceOrder(env, store, lines, { now: 1, publicCaller: false });
const wire = (id, state, qty = 1, uid = 'fx') => [{ id, qty, kind: 'formula', formulaUid: uid }].concat(C.comboParts(item(id), ctx, state, uid).map((p) => ({ id: p.id, qty, kind: 'formula-part', formulaUid: uid, formulaSlotId: p.formulaSlotId, lineId: p.lineId, slotLabel: p.slotLabel,
  optionChoices: p.picks.map((o) => ({ group: o.g, label: o.cn })) })));
const full = () => { const s = C.comboStart(duo, ctx); [['s1', 'own'], ['s1', 'own'], ['s1.1.sl_1', 'penne'], ['s1.1.sl_2', 'pesto'], ['s1.2.sl_1', 'spag'], ['s1.2.sl_2', 'arra'], ['s1.1.o:og', 'parm'], ['s2', 'coca'], ['s2', 'eau']].forEach(([k, id]) => C.comboTap(duo, ctx, s, k, id)); return s; };
let r = await price(wire('duo', full()));
eq([r.total, r.invalidOptions, r.lines.length], [179 + 13, [], 11], 'Pasta Corner: the server charges the combo and its extra, not the sauce');
r = await price(wire('duo', full()), 'pasta');
eq([r.total, r.invalidOptions, r.lines.length], [179, [], 11], 'any other store: the server charges the combo, nothing more');
const dear = plain(raw); dear.items.find((i) => i.id === 'duo').formula.slots[0].choices[0].extra = 40; dear.items.find((i) => i.id === 'duo').opts = ['og'];
const dearEnv = { DB: { prepare: () => ({ bind() { return this; }, first: async () => ({ data: JSON.stringify(sanitizeMenu(dear)), updated_ts: 1 }) }) } };
const dearLines = wire('duo', full()); dearLines[0].optionChoices = [{ group: 'og', label: 'Extra Parmigiano' }];
r = await priceOrder(dearEnv, 'pasta', dearLines, { now: 1 });
eq([r.total, r.invalidOptions], [179, []], '… even with a dearer dish in a step, or an option on the combo itself');
r = await priceOrder(dearEnv, PC, dearLines, { now: 1 });
eq(r.total, 179 + 13 + 13, '… and at Pasta Corner that option is an extra too');
r = await price([{ id: 'own', qty: 1, kind: 'formula', formulaUid: 'z' }, { id: 'penne', qty: 1, kind: 'formula-part', formulaUid: 'z', formulaSlotId: 'sl_1' }, { id: 'pesto', qty: 1, kind: 'formula-part', formulaUid: 'z', formulaSlotId: 'sl_2' }], 'pasta');
eq([r.total, r.invalidOptions], [49 + 15, []], 'outside a combo the dish keeps its paid sauce');
r = await price(wire('duo', full(), 2));
eq([r.total, r.invalidOptions], [2 * (179 + 13), []], 'two Duos on one line');
const bad = async (what, change) => { const lines = wire('duo', full()); r = await price(change(lines) || lines); eq([r.total, r.invalidOptions.length > 0], [0, true], 'refused: ' + what); };
await bad('one dish instead of two', (l) => l.filter((x) => x.slotLabel !== 'Plat 2' && !String(x.slotLabel).startsWith('Plat 2 ')));
await bad('three drinks', (l) => l.concat({ ...l.find((x) => x.id === 'coca'), lineId: 'x' }));
await bad('a dish without its sauce', (l) => l.filter((x) => x.slotLabel !== 'Plat 1 · Sauce'));
await bad('a sauce the dish does not offer', (l) => l.map((x) => (x.slotLabel === 'Plat 1 · Sauce' ? { ...x, id: 'coca' } : x)));
await bad('steps on a dish that was not taken', (l) => l.concat({ ...l.find((x) => x.slotLabel === 'Plat 1 · Pâtes'), formulaSlotId: 's1.3.sl_1' }));
r = await price([{ id: 'solo', qty: 1, kind: 'formula', formulaUid: 'o' }, ...['own', 'coca', 'tira'].map((id, i) => ({ id, qty: 1, kind: 'formula-part', formulaUid: 'o', formulaSlotId: 's' + (i + 1) }))]);
eq([r.total, r.invalidOptions], [99, []], 'a till still on yesterday\'s page keeps selling a Solo');
r = await price([{ id: 'menu', qty: 1, kind: 'formula', formulaUid: 'm' }, { id: 'lasagne', qty: 1, kind: 'formula-part', formulaUid: 'm', formulaSlotId: 'm1' }, { id: 'coca', qty: 1, kind: 'formula-part', formulaUid: 'm', formulaSlotId: 'm2' }]);
eq([r.total, r.invalidOptions], [80, []], 'an ordinary formula is priced as before');

/* ── the till ── */
const till = vm.createContext({ window: {}, menuItems: all, carteState: { formulaItems: all, opts: menu.opts }, itemOptGroups: ctx.groups, newLineUid: (() => { let n = 0; return () => 'u' + (++n); })(), currentMerchantSlug: () => PC });
vm.runInContext(read('assets/caisse/combos.js') + '\nthis.opens = tillComboOpens; this.lines = tillComboLines; this.ctx = tillComboCtx; this.R = KiwiCombos;', till);
eq([till.opens(item('solo')), till.opens(item('menu')), till.opens(item('own'))], [true, false, false], 'the till opens its combo sheet for combos only');
const sent = (lines) => lines.map((l) => ({ ...l, optionChoices: (l.opts || []).map((o) => ({ group: o.g || o.group, label: o.cn || o.label })), opts: undefined }));
const rung = till.lines(duo, till.ctx(), full(), null);
r = await price(sent([rung.parent, ...rung.parts]));
eq([rung.parent.price, r.total, r.invalidOptions], [192, 192, []], 'the till shows what the server charges');
eq(rung.parts.filter((p) => p.formulaExtra).map((p) => [p.name, p.formulaExtra]), [['Prépare ton Plat', 13]], 'each supplement sits on its own line of the receipt');
eq(r.lines.filter((l) => l.formulaExtra).map((l) => [l.name, l.formulaExtra]), [['Prépare ton Plat', 13]], '… and the server says the same');
const again = till.R.comboStart(duo, till.ctx(), { parts: rung.parts, opts: rung.parent.opts });
const edited = till.lines(duo, till.ctx(), again, rung);
eq([edited.parent, edited.parts], [rung.parent, rung.parts], 'reopening the line and saving changes nothing, ids included');

/* ── the waiter app ── */
const lib = Object.fromEntries(menu.opts.map((g) => [g.id, { name: g.name, kind: g.kind === 'many' ? 'multi' : 'radio', required: !!g.required, price: 0, max: 0, vals: g.choices.map((c) => ({ n: c.name, p: +c.price || 0, emoji: '' })) }]));
const sv = vm.createContext({ window: {}, menuItems: all, svFormulaItems: all, optionGroups: lib, optsSig: (o) => o.map((x) => x.label).join('|'), newLineUid: (() => { let n = 0; return () => 'w' + (++n); })(), svSlug: () => PC });
vm.runInContext(read('assets/serveur/combos.js') + '\nthis.opens = svComboOpens; this.lines = svComboLines; this.ctx = svComboCtx; this.R = svCombos();', sv);
eq([sv.opens(item('duo')), sv.opens(item('menu'))], [true, false], 'the waiter app opens it for combos only');
const ws = sv.R.comboStart(duo, sv.ctx());
[['s1', 'own'], ['s1', 'lasagne'], ['s1.1.sl_1', 'penne'], ['s1.1.sl_2', 'pesto'], ['s1.1.o:og', 'Extra Parmigiano'], ['s2', 'coca'], ['s2', 'coca']].forEach(([k, id]) => sv.R.comboTap(duo, sv.ctx(), ws, k, id));
const wl = sv.lines(duo, sv.ctx(), ws);
r = await price(sent(wl));
eq([wl[0].price, r.total, r.invalidOptions], [192, 192, []], 'the waiter app shows what the server charges');
till.currentMerchantSlug = () => 'pasta'; sv.svSlug = () => 'pasta';
eq([till.lines(duo, till.ctx(), full(), null).parent.price, sv.lines(duo, sv.ctx(), ws)[0].price], [179, 179], 'in any other store both say 179');

/* ── OrderPro ── */
const op = vm.createContext({ document: { getElementById: () => null, addEventListener() {} }, localStorage: { getItem: () => null, setItem() {} }, navigator: { language: 'fr' }, location: { search: '' }, console, setTimeout, setInterval: () => 0 });
op.window = op; op.globalThis = op;
vm.runInContext(read('assets/orderpro-menu.js'), op);
const O = op.KiwiOrderMenu.combo;
await op.KiwiOrderMenu.configure({ menu: {} }, PC);
eq([O.option(item('menu'), all, menu.opts), O.option(item('solo'), all.filter((i) => i.id !== 'tira'), menu.opts)], [null, false], 'an ordinary formula keeps its sheet; a combo nobody can finish is not shown');
const q = O.option(duo, all, menu.opts);
ok(q && q.combo, 'the Duo is sold although it has one dessert only');
let v = '';
eq(O.missing(q, v).map((m) => [m.label, m.left]), [['Plat', 2], ['Boisson', 2], ['Dessert', 2]], 'the guest starts from nothing');
for (const a of [['+', 's1', 'own'], ['+', 's1', 'own'], ['+', 's1.1.sl_1', 'penne'], ['+', 's1.1.sl_2', 'pesto'], ['+', 's1.1.o:og', 'parm'], ['+', 's1.2.sl_1', 'spag'], ['+', 's1.2.sl_2', 'arra'], ['+', 's2', 'coca'], ['+', 's2', 'coca'], ['+', 's3', 'tira'], ['+', 's3', 'tira'], ['-', 's2', 'coca'], ['+', 's2', 'eau']]) v = O.tap(q, v, JSON.stringify(a));
eq([O.missing(q, v), O.extra(q, v), O.lost(q, v)], [[], 13, false], 'complete, with its one paid extra');
eq(O.own(q, [{ label: 'Extras', required: false, price: 5, choices: [{ id: 'a', delta: 9 }] }, { label: 'Cuisson', required: true, price: 5, choices: [{ id: 'b', delta: 9 }] }]).map((g) => [g.price, g.choices[0].delta]), [[5, 9], [0, 0]], 'the options of the combo itself follow the same rule');
r = await price([{ id: 'duo', qty: 1, kind: 'formula', formulaUid: 'g' }].concat(O.parts(q, v, 'g').map((p) => ({ id: p.id, qty: 1, kind: 'formula-part', formulaUid: 'g', formulaSlotId: p.formulaSlotId, lineId: p.lineId, slotLabel: p.slotLabel, optionChoices: p.picks.map((o) => ({ group: o.g, choiceId: o.c, label: o.cn })) }))));
eq([r.total, r.invalidOptions], [192, []], 'the guest pays what the page shows');
await op.KiwiOrderMenu.configure({ menu: {} }, 'pasta');
eq(O.extra(q, v), 0, 'in any other store the guest pays the combo, nothing more');
ok(O.lost(O.option(duo, all.filter((i) => i.id !== 'pesto'), menu.opts), v), 'a sauce sold out while it sits in the basket is noticed');
const html = O.html(q, v, { t: (k) => k, esc: String, money: (n) => n + ' MAD', group: (g) => g, icon: () => '', choice: (_id, name) => name });
ok(/2 \/ 2/.test(html) && /×2/.test(html) && /combo-less/.test(html), 'the sheet counts, repeats and takes away');

/* ── wiring ── */
ok(/href="assets\/caisse\/combos\.js\?v=\d+" data-caisse-script/.test(read('kiwi-caisse.html')) && /'\/assets\/caisse\/combos\.js\?v=\d+'/.test(read('kiwi-sw.js')), 'the till loads its combo file and keeps it offline');
ok(/svComboOpens\(item\)/.test(read('assets/serveur/service.js')) && /function openSvCombo/.test(read('assets/serveur/lang.js')), 'the waiter bundles carry it');
console.log(`combos-test: ${checks} checks passed`);
