#!/usr/bin/env node
/* What the owner writes as the loyalty reward is what the boutique and home-shop
 * tills give.
 *
 * 25 Dec 2026: both tills only knew a percentage. « 50 MAD de remise » took 10 %
 * off the ticket, a figure nobody had written; a card with several gifts gave the
 * cheapest article instead of the gift chosen; and a « 1 foulard offert » gave the
 * cheapest article of a ticket that had no scarf on it. Points kept by a stamp card
 * printed « Points 0 » on the receipt.
 *
 * The shipped reader (assets/retail-reward.js on assets/pos-sale.js › rewardRead),
 * the shipped client book, each till's own rewardDiscount() and the shipped receipt. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { deadlineVmSource, deadlineVmContext } from './deadline-vm-source.mjs';
import * as rules from '../functions/api/_rules-loyalty.js';

const ts = createRequire(import.meta.url)('../app/node_modules/typescript');
const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
let n = 0; const ok = async (name, fn) => { await fn(); n++; console.log('  ✓ ' + name); };

/* ── a real book with one client and one programme ── */
function shop(cfg, rec) {
  const book = 'mode', stores = {}, storage = new Map([['kiwiLive', '1'], ['kiwiLiveMerchant', book]]);
  const values = { fidelity: cfg, clients: { seq: 1, list: [{ id: 'c1', name: 'Test', phone: '0600000000', points: 0, stamps: 0, visits: 0, spend: 0, history: [], ...rec }] } };
  const window = { addEventListener() {}, dispatchEvent() {}, KiwiEnv: { isReal: () => true }, KiwiLive: { merchant: () => book, isOn: () => false, postSale() {} },
    KiwiStore: { currentVenue: () => book, define: (name, o) => stores[name] || (stores[name] = { get: () => (name in values ? values[name] : (o.blank ? o.blank() : null)), set: (v) => { values[name] = v; }, subscribe: () => () => {} }) } };
  const context = vm.createContext({ window, KiwiStore: window.KiwiStore, console, navigator: { onLine: false }, CustomEvent: class {},
    document: { documentElement: { lang: 'fr' }, body: { className: '' }, addEventListener() {}, querySelectorAll: () => [] },
    localStorage: { getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, String(v)), removeItem: (k) => storage.delete(k) },
    setInterval: () => 1, clearInterval() {}, setTimeout: () => 1, clearTimeout() {}, fetch: async () => { throw new Error('offline'); } });
  context.globalThis = context;
  for (const f of ['assets/clients-store.js', 'assets/loyalty-gift-steps.js', 'assets/pos-sale.js']) vm.runInContext(deadlineVmSource(read(f)), deadlineVmContext(context));
  globalThis.window = window;
  return window.KiwiClients;
}
const { cardLine, clientReward, rewardHint, rewardCost, rewardFits, toggleReward, dropEmptyReward } = await import('../assets/retail-reward.js');

/* ── each till's own function, on the shipped rule ── */
const P = { dress: { name: 'Robe Zellige', price: 450 }, scarf: { name: 'Foulard soie', price: 120 }, sock: { name: 'Chaussettes', price: 30 } };
function till(file, rule) {
  const src = read(file), ast = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true); let found;
  (function visit(node) { if (ts.isFunctionDeclaration(node) && node.name?.text === 'rewardDiscount') found = node.getText(ast); ts.forEachChild(node, visit); })(ast);
  return vm.runInNewContext('(' + found + ')', { P, rewardFits, lineUnit: (l) => P[l.pid].price * (100 - (l.remise || 0)) / 100, KiwiLoyaltyRules: rules, loyaltyRewardDiscount: rule });
}
const TILLS = { boutique: till('assets/pos-boutique.js'), maison: till('assets/pos-maison.js', rules.rewardDiscount) };
/* « Utiliser » on a ticket: what comes off, on both tills, and what the cashier reads. */
function use(...pids) {
  const out = Object.entries(TILLS).map(([name, off]) => {
    const t = { client: 'c1', lines: [] }, said = [], put = (rw) => { t.reward = rw; }, toast = (a, b, kind, desc) => said.push([a, desc || b, kind === 'warn' && '!'].filter(Boolean).join(' | '));
    const add = (p) => t.lines.push(typeof p === 'string' ? { pid: p, qty: 1 } : p);
    const cut = () => off(t, t.lines.reduce((s, l) => s + P[l.pid].price * (100 - (l.remise || 0)) / 100, 0));
    pids.forEach(add); toggleReward(t, put, cut, toast);
    return { off: t.reward ? cut() : null, said: said.join(), t, name, add, cut, pay: () => { said.length = 0; return [dropEmptyReward(t, cut(), put, toast), said.join(), t.reward]; } };
  });
  assert.deepEqual([out[0].off, out[0].said], [out[1].off, out[1].said], 'both tills agree');
  return out[0];
}
const amount = (reward) => ({ model: 'amount', amount: { perMad: 1, threshold: 100, reward } }), full = { points: 130, stamps: 10, visits: 10 };

await ok('« 50 MAD de remise » takes 50 MAD off, never more than the ticket, and « −10 % » still ten per cent', () => {
  shop(amount('50 MAD de remise'), full);
  assert.equal(use('dress').off, 50); assert.equal(use('sock').off, 30);
  assert.equal(rewardHint(clientReward('c1')), 'Remise fidélité sur ce ticket');
  shop(amount('−10 %'), full); assert.equal(use('dress').off, 45);
});

await ok('a gift written without a figure takes nothing off: the cashier hands it over, the card is still spent', () => {
  shop(amount('Un tote bag offert'), full);
  const u = use('dress'); assert.deepEqual([u.off, u.said], [0, 'Récompense appliquée | Un tote bag offert']);
  assert.equal(rewardHint(clientReward('c1')), 'Cadeau à remettre avec ce ticket');
  assert.deepEqual([u.pay()[0], u.t.reward.label, rewardCost(u.t.reward)], [false, 'Un tote bag offert', 'Points débités à l’encaissement']);
});

await ok('« 1 offert » on a scarf card gives a scarf, and asks for one when the ticket has none', () => {
  shop({ model: 'product', product: { item: 'Foulard', target: 10, reward: '1 offert' } }, full);
  assert.equal(use('sock', 'scarf', 'dress').off, 120);
  assert.deepEqual([use('sock').off, use('sock').said], [null, 'Ajoutez l’article de la récompense au ticket | Foulard | !']);
});

await ok('a visit card « 1 offert » gives the cheapest article still to be paid', () => {
  shop({ model: 'visit', visit: { target: 10, reward: '1 offert' } }, full);
  assert.equal(use('dress', 'scarf').off, 120);
  assert.equal(use('dress', { pid: 'sock', qty: 1, remise: 100 }).off, 450, 'an article already given is not the gift');
  assert.equal(rewardCost(use('dress').t.reward), 'Carte utilisée à l’encaissement');
});

await ok('a scarf card counts the articles linked to the programme too, whatever their name became', () => {
  shop({ model: 'product', product: { item: 'Écharpe', ids: ['scarf'], target: 10, reward: '1 offert' } }, full);
  assert.equal(use('sock', 'scarf', 'dress').off, 120);
});

await ok('a card with several gifts gives the one that waits', () => {
  const steps = [{ at: 3, kind: 'discount', label: '−15 %' }, { at: 10, kind: 'item', label: 'Foulard soie offert', names: ['Foulard soie'] }];
  shop({ model: 'visit', visit: { target: 10, reward: '1 offert', steps } }, { visits: 3, stamps: 3 });
  assert.equal(use('dress').off, 67.5);
  shop({ model: 'visit', visit: { target: 10, reward: '1 offert', steps } }, { visits: 10, stamps: 10, giftRefs: ['gift-3-redemption:c1:s:A'] });
  assert.equal(use('sock', 'scarf', 'dress').off, 120);
  assert.equal(use('sock').said, 'Ajoutez l’article de la récompense au ticket | Foulard soie | !');
});

await ok('no card full, no programme: nothing to use', () => {
  shop(amount('−10 %'), { points: 40 }); assert.equal(use('dress').said, 'Pas encore de récompense pour cette cliente | !');
  shop({ ...amount('−10 %'), auto: true }, full); assert.equal(clientReward('c1'), null);
  assert.equal(clientReward('passage'), null);
});

await ok('armed on an empty ticket it follows the articles; the gift article gone, the card is not spent for nothing', () => {
  shop({ model: 'product', product: { item: 'Foulard', target: 10, reward: '1 offert' } }, full);
  const u = use(); assert.equal(u.said, 'Récompense appliquée | 1 offert');
  u.add('sock'); u.add('scarf'); assert.deepEqual([u.cut(), u.pay()[0]], [120, false]);
  u.t.lines.pop();
  assert.deepEqual(u.pay(), [true, 'Ajoutez l’article de la récompense au ticket | Foulard | !', null]);
  assert.equal(u.pay()[0], false, 'the second tap goes to the payment');
  u.t.reward = { clientId: 'someone-else', kind: 'free' }; assert.equal(u.pay()[0], false, 'the reward of a client no longer on the ticket never blocks');
  for (const f of ['assets/pos-boutique.js', 'assets/pos-maison.js']) assert.match(read(f), /const tot = ticketTotals\(t\);\s+if \(dropEmptyReward\(t, tot\.reward,/, f + ' asks before charging');
});

/* ── the receipt under the client's name ── */
const doc = { readyState: 'loading', addEventListener() {}, getElementById: () => null, createElement: () => ({}) }, win = { document: doc }, mem = new Map();
const paper = vm.createContext({ window: win, document: doc, console, localStorage: { getItem: (k) => mem.get(k) || null, setItem: (k, v) => mem.set(k, String(v)), key: () => null, length: 0 },
  sessionStorage: { getItem: () => null, setItem() {} }, setTimeout: () => 0, clearTimeout() {}, Uint8Array, Uint8ClampedArray, Promise, Date, TextEncoder });
for (const f of ['assets/escpos.js', 'assets/receipt.js', 'assets/receipt-whatsapp.js']) vm.runInContext(read(f), paper);
const R = win.KiwiReceipt, { withLoyalty } = await import('../assets/pos-boutique/receipt-doc.js');
const slip = (customer) => { const d = R.build({ ref: 'B-7', lines: [{ qty: 1, name: 'Foulard', total: 120 }], total: 120, pay: [], customer }); return R.html(d) + '\n' + Buffer.from(R.escpos(d)).toString('latin1'); };

await ok('a stamp card reads « Carte fidélité 4/10 » on both papers, never « Points 0 »', () => {
  shop({ model: 'visit', visit: { target: 10, reward: '1 offert' } }, { stamps: 4, visits: 4 });
  const text = slip(withLoyalty({ id: 'c1', name: 'Test', points: 0 }, { points: 0, earned: 0 }));
  assert.equal(text.match(/4\/10/g).length, 2); assert.doesNotMatch(text, /Points|Encore/);
  shop({ model: 'visit', visit: { target: 10, reward: '1 offert' } }, { stamps: 10, visits: 10 });
  assert.match(slip(withLoyalty({ id: 'c1', name: 'Test', points: 0 }, null)), /10\/10[\s\S]*prête pour la prochaine visite/);
});

await ok('the till reads the card out in its own unit: stamps, points, or nothing at all', () => {
  const line = () => cardLine({ id: 'c1', points: 0 });
  shop({ model: 'product', product: { item: 'Foulard', target: 5, reward: '1 offert' } }, { stamps: 5 }); assert.equal(line(), '5/5 tampons');
  shop(amount('−10 %'), full); assert.equal(line(), '130 pts');
  shop({ ...amount('−10 %'), auto: true }, full); assert.equal(line(), '');
  assert.equal(cardLine({ id: 'demo', points: 40 }), '40 pts', 'the demo keeps its own cards');
});

await ok('a shop without a programme prints the name and nothing else', () => {
  shop({ ...amount('−10 %'), auto: true }, full);
  const text = slip(withLoyalty({ id: 'c1', name: 'Test', points: 130 }, { points: 130, earned: 12 }));
  assert.match(text, /Test/); assert.doesNotMatch(text, /Points|130/);
});

await ok('the restaurant puts the client under a receipt already frozen, and nothing else of it moves', () => {
  const sale = (clientId) => ({ clientId, rc: R.snapshot(R.build({ ref: '7', lines: [{ qty: 1, name: 'Tajine', total: 80 }], total: 80, pay: [] })) });
  const KC = shop(amount('−10 %'), { points: 88 }), entry = sale('c1'), before = JSON.stringify(entry.rc);
  Object.assign(win, { KiwiPosSale: window.KiwiPosSale, KiwiClients: KC });
  R.ext.client(entry, 8);
  const { customer, ...rest } = entry.rc;
  assert.deepEqual([JSON.stringify(rest), { ...customer }], [before, { name: 'Test', phone: '0600000000', owed: 0, points: 88, earned: 8, toGo: 12 }]);
  const doc = R.fromSnapshot(entry.rc);
  assert.match(R.html(doc), /Test[\s\S]*88 \(\+8\)[\s\S]*Encore 12 points/);
  assert.match(R.ext.wa.text(doc), /Points · 88 \(\+8\)\nEncore 12 points/, 'the WhatsApp receipt says the same as the paper');
  const other = sale('nobody'); R.ext.client(other, 0); assert.equal(other.rc.customer, undefined);
});

console.log(`retail-loyalty-reward: ${n} cases`);
