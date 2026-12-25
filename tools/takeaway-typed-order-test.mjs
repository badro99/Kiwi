#!/usr/bin/env node
/* The counter order being typed, and the ones that wait (assets/caisse/counter-flow.js).
 *
 * 25 Dec 2026: opening a table, or another order of the board, erased the typed
 * order; a look at the floor took off its discount and its client. An order now
 * keeps all it carries until it is paid. The screen story is played in
 * takeaway-typed-order-browser-test.mjs; here, the shipped block runs in a vm on
 * what that story does not show: comment, sur place / à emporter, pager, promo
 * code, platform, split, the saved day, and « Reprendre ». */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = fs.readFileSync(path.join(root, 'assets/caisse/counter-flow.js'), 'utf8');
const from = src.indexOf('const takeawayDraft ='), to = src.indexOf("if (typeof document !== 'undefined'", from);
assert.ok(from > 0 && to > from, 'the block is in the counter file');

const J = (v) => JSON.parse(JSON.stringify(v));
class El {
  constructor() { this.kids = []; this.attrs = {}; this.on = {}; this.textContent = ''; }
  setAttribute(k, v) { this.attrs[k] = v; }
  appendChild(e) { this.kids.push(e); e.up = this; return e; }
  addEventListener(k, fn) { this.on[k] = fn; }
  remove() { this.up.kids = this.up.kids.filter((e) => e !== this); }
  querySelector(s) { return this.kids.find((e) => s === '[data-vrap-wiped]' && 'data-vrap-wiped' in e.attrs) || null; }
  get says() { return this.textContent + this.kids.map((e) => e.says).join(' · '); }
  find(cls) { return this.className === cls ? this : this.kids.map((e) => e.find(cls)).find(Boolean); }
}
function counter() {
  const stack = new El(), saved = [], counterS = { comment: '', type: '', pager: 0, hand: false };
  const c = {
    console, setTimeout: () => 1, clearTimeout() {}, mode: 'vrap', vrapView: 'builder', vrapEditingNum: null, cart: [], vrapDiscount: null,
    saleClient: null, vrapSplits: new Map(), carteState: { codeBill: '', codePromos: [] }, dlvCtx: null, kdsOrders: [],
    counterState: () => counterS, counterTr: (s) => s, kdsEsc: (s) => String(s), money: (n) => Math.round(n * 100) / 100, fmtMAD: (n) => n + ' MAD',
    vrapDiscountAmount: (gross, of) => { const d = of || c.vrapDiscount; return !d ? 0 : d.kind === 'pct' ? Math.round(gross * d.value) / 100 : d.value; },
    saveVrapEdits: () => saved.push(c.vrapEditingNum), renderMenu() {}, renderCart() {}, renderSaleClient() {}, renderVrapBoard() {},
    setVrapView: (v) => { c.vrapView = v; }, setMode: (m) => { c.mode = m; if (m === 'vrap') c.api.takeawayBack(); },
    dlvBadge: (o) => ` [${o.delivery.name}]`, dlvName: (id) => id.toUpperCase(),
    document: { getElementById: (id) => (id === 'toast-stack' ? stack : null), createElement: () => new El() },
  };
  c.currentOrder = () => ({ replaceCart: (l) => { c.cart = J(l); }, setDiscount: (d) => { c.vrapDiscount = d ? J(d) : null; }, setEditing: (n) => { c.vrapEditingNum = n; } });
  c.clearCart = () => { c.currentOrder().replaceCart([]); c.currentOrder().setDiscount(null); c.carteState.codePromos = []; c.api.takeawayForget(); };
  vm.createContext(c);
  vm.runInContext(src.slice(from, to) + '\nthis.api = { takeawayDraft, takeawayWaiting, takeawayPark, takeawayBack, takeawayContinue, takeawayWipe, takeawayForget, takeawayKeep, takeawayRestore, takeawayKeepDiscount, takeawayDue, takeawayCutBadge, takeawayDraftCards };', c);
  return { c, stack, saved, S: counterS, ...c.api };
}
const type = (t) => {   // an order carrying everything the till can put on it
  t.c.cart = [{ uid: 'ln1', name: 'Tajine poulet', price: 72.5, qty: 1, note: 'sans oignon' }, { uid: 'ln2', name: 'Menu midi', price: 25, qty: 1, kind: 'formula' }, { uid: 'ln2', name: 'Harira', price: 0, qty: 1, kind: 'formula-part' }];
  t.c.vrapDiscount = { kind: 'pct', value: 10, reason: 'Geste commercial' };
  t.c.api.takeawayDraft.client = { id: 'c1', name: 'Salma' };
  t.c.saleClient = { id: 'c1', name: 'Salma', ctx: 'vrap:new' };
  t.c.carteState.codeBill = 'vrap'; t.c.carteState.codePromos = [{ code: 'MIDI' }];
  Object.assign(t.S, { comment: 'allergie arachide', type: 'surplace', pager: 7, hand: true });
  t.c.dlvCtx = { id: 'glovo', ref: '4471' };
  t.c.vrapSplits.set('new', { parts: [{ amount: 48.75 }, { amount: 48.75 }] });
};
const all = (t) => J([t.c.cart, t.c.vrapDiscount, t.c.api.takeawayDraft.client, t.c.carteState.codePromos, t.S, t.c.dlvCtx, t.c.vrapSplits.get('new') || null]);
const EMPTY = [[], null, null, [], { comment: '', type: '', pager: 0, hand: false }, null, null];

let n = 0;
const test = (name, fn) => { fn(); n++; console.log('  ✓ ' + name); };

test('something else opens: the typed order waits with all it carries, the till is empty, and it comes back whole', () => {
  const t = counter(); type(t); const before = all(t);
  t.takeawayPark();
  assert.deepEqual(all(t), EMPTY, 'nothing of it stays on the next note'); assert.equal(t.c.saleClient, null); assert.equal(t.takeawayWaiting.length, 1);
  assert.equal(t.takeawayBack(), true); assert.deepEqual(all(t), before); assert.equal(t.takeawayWaiting.length, 0);
});

test('an empty note, or a delivery fee alone, never becomes a waiting order', () => {
  const t = counter(); t.takeawayPark(); assert.equal(t.takeawayWaiting.length, 0);
  t.c.cart = [{ uid: 'ln9', kind: 'fee', name: 'Frais de livraison', price: 15, qty: 1 }]; t.takeawayPark();
  assert.equal(t.takeawayWaiting.length, 0); assert.deepEqual(t.c.cart, []); assert.equal(t.takeawayBack(), false);
});

test('an open board order keeps its additions and is never taken for a typed one', () => {
  const t = counter(); t.c.vrapEditingNum = 12; t.c.cart = [{ uid: 'ln1', name: 'Kefta', price: 68, qty: 1 }];
  t.takeawayPark(); assert.deepEqual(t.saved, [12]); assert.equal(t.c.vrapEditingNum, null); assert.equal(t.takeawayWaiting.length, 0);
});

test('two waiting orders: the last one laid down first, each by its own card, none over an order in progress', () => {
  const t = counter(), put = (name) => { t.c.cart = [{ uid: name, name, price: 10, qty: 1 }]; t.takeawayPark(); };
  put('Thé'); put('Café'); assert.match(t.takeawayDraftCards(), /data-vrap-draft="0"[^]*1× Thé[^]*data-vrap-draft="1"[^]*1× Café/);
  t.takeawayBack(); assert.equal(t.c.cart[0].name, 'Café');
  t.takeawayContinue(t.takeawayWaiting.splice(0, 1)[0]); assert.equal(t.c.cart[0].name, 'Thé'); assert.equal(t.takeawayWaiting[0].cart[0].name, 'Café', 'the one in hand takes its place on the board');
  t.takeawayBack(); assert.equal(t.c.cart[0].name, 'Thé', 'an order in progress is not replaced');
});

test('its card says who, what, the discount, the platform and what is left to pay', () => {
  const t = counter(); type(t);
  const card = t.takeawayDraftCards().replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  assert.equal(card, 'Commande en cours [GLOVO] · Salma Pas encore envoyé Remise −9.75 MAD 1× Tajine poulet · 1× Menu midi 87.75 MAD Continuer');
});

test('the saved day brings everything back after a reload', () => {
  const t = counter(); type(t); t.takeawayPark(); type(t); const before = all(t);
  const day = J({ cart: t.c.cart, vrapDiscount: t.c.vrapDiscount, vrapTyped: t.takeawayKeep() });
  const u = counter(); u.c.cart = day.cart; u.c.vrapDiscount = day.vrapDiscount; u.takeawayRestore(day);
  assert.deepEqual(all(u), before); assert.equal(u.takeawayWaiting.length, 1); assert.equal(u.takeawayWaiting[0].client.name, 'Salma');
  const old = counter(); old.c.cart = J(day.cart); old.takeawayRestore({}); assert.equal(old.c.cart.length, 3, 'a day saved by an older version keeps its dishes');
  assert.equal(counter().takeawayKeep(), undefined, 'nothing typed, nothing written');
});

test('the cross empties it, « Reprendre » gives it back whole, from the floor too', () => {
  const t = counter(); type(t); const before = all(t);
  t.takeawayWipe(); assert.deepEqual(all(t).slice(0, 4), EMPTY.slice(0, 4)); assert.match(t.stack.says, /Commande effacée · 1× Tajine poulet · 1× Menu midi · Reprendre/);
  t.stack.find('toast-action').on.click(); assert.deepEqual(all(t), before); assert.equal(t.stack.kids.length, 0, 'the message leaves');
  t.takeawayWipe(); t.c.mode = 'salle'; t.stack.find('toast-action').on.click(); assert.equal(t.c.mode, 'vrap'); assert.deepEqual(all(t), before);
  counter().takeawayWipe();   // nothing typed: nothing to say
});

test('a board order keeps its own discount until it is paid, and loses the one that is taken off', () => {
  const t = counter(), o = { num: 8, total: 97.5, paid: false }; t.c.vrapDiscount = { kind: 'pct', value: 10 };
  t.takeawayKeepDiscount(o); assert.equal(o.total, 97.5, 'the total stays gross'); assert.equal(t.takeawayDue(o), 87.75); assert.match(t.takeawayCutBadge(o), /Remise −9.75 MAD/);
  t.c.vrapDiscount = null; t.takeawayKeepDiscount(o); assert.equal('discount' in o, false); assert.equal(t.takeawayDue(o), 97.5); assert.equal(t.takeawayCutBadge(o), '');
  assert.equal(t.takeawayDue({ total: 87.75, paid: true, discount: { kind: 'pct', value: 10 } }), 87.75, 'paid, the total is what was paid');
});

console.log(`takeaway-typed-order: ${n} cases`);
