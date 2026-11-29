#!/usr/bin/env node
/* Loyalty gift steps (owner, 29 Nov 2026): « un tiramisu à la 3e visite, un
 * plat à la 10e ». A visit card can name several gifts, each at its own visit.
 * A gift not taken stays waiting (it is never lost and never blocks the next
 * one), and the card starts again after the last step.
 *
 * Stamps are never burnt on a stepped card: each gift is a row in
 * client_reward_events whose ref starts « gift-<visit>- », and the server
 * counts those rows against what the visits earned. A single-gift card keeps
 * the historical burn. Runs the shared rule, the real /api/clients handlers on
 * node:sqlite, and the real till store in a vm.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import maisonSource from './pos-maison-test-source.cjs';
import { deadlineVmSource, deadlineVmContext } from './deadline-vm-source.mjs';
import { makeSession, sessionCookie } from '../functions/auth/_lib.js';
import { onRequestPost as clientsPost, onRequestGet as clientsGet } from '../functions/api/clients.js';
import { giftSteps, giftAt, giftState } from '../functions/api/_rules-loyalty-gifts.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let checks = 0;
const check = (ok, msg) => { checks += 1; assert.ok(ok, msg); console.log(`  ✓ ${msg}`); };

const TIRAMISU = { at: 3, kind: 'item', label: 'Tiramisu offert', names: ['Tiramisu'], ids: ['it_9'] };
const PLAT = { at: 10, kind: 'category', label: 'Un plat au choix', names: ['Tajine poulet citron', 'Pasta carbonara'], ids: [] };
const CFG = { model: 'visit', visit: { target: 10, reward: 'Un plat au choix', steps: [PLAT, TIRAMISU] } };

console.log('\nLa règle partagée');
{
  const steps = giftSteps(CFG);
  check(steps.length === 2 && steps[0].at === 3 && steps[1].at === 10, 'steps come back sorted by visit');
  check(giftSteps({ model: 'visit', visit: { steps: [TIRAMISU] } }).length === 0, 'a single step is the classic card, not a stepped one');
  check(giftSteps({ model: 'amount', visit: CFG.visit }).length === 0, 'steps only exist on a visit card');
  check(giftSteps({ model: 'visit', visit: { steps: [TIRAMISU, { ...TIRAMISU, label: 'twice' }, PLAT] } }).length === 2, 'two gifts on the same visit keep the first');
  check(giftSteps({ model: 'visit', visit: { steps: [{ at: 0, label: 'x' }, { at: 'a', label: 'y' }, PLAT] } }).length === 0, 'a step without a visit number is dropped');
  check(giftAt('gift-3-redemption:c1:s:T1') === 3 && giftAt('redemption:c1:s:T1') === 0, 'the visit is read from the ref');

  let s = giftState(CFG, 2, []);
  check(s.pending.length === 0 && s.next.at === 3 && s.next.left === 1, 'two visits: nothing yet, the tiramisu is one visit away');
  s = giftState(CFG, 4, []);
  check(s.pending.length === 1 && s.pending[0].label === 'Tiramisu offert' && s.next.at === 10 && s.next.left === 6, 'four visits: the tiramisu waits, the dish is six visits away');
  s = giftState(CFG, 4, ['gift-3-redemption:c1:s:T4']);
  check(s.pending.length === 0, 'the tiramisu given, nothing waits');
  s = giftState(CFG, 13, ['gift-3-a']);
  check(s.pending.length === 2 && s.pending[0].at === 3 && s.pending[1].at === 10, 'thirteen visits, one tiramisu taken: a second tiramisu and the dish wait (the card started again)');
  s = giftState(CFG, 12, ['redemption:c1:s:old']);
  check(s.pending.length === 1 && s.pending[0].at === 3, 'a ref without a step (a till on the previous version) pays the last step');
  check(giftState(CFG, 10, []).pos === 0 && giftState(CFG, 13, []).pos === 3, 'the card position restarts after the last step');
}

console.log('\nLe serveur');
const SECRET = 'gift-steps-secret', MERCHANT = 'gift-steps-merchant';
const owner = sessionCookie(await makeSession('gift-owner', SECRET)).split(';')[0];
function facade(raw) {
  return {
    prepare(sql) {
      let args = [];
      const st = {
        bind(...v) { args = v.map((x) => x === undefined ? null : x); return st; },
        async first() { return raw.prepare(sql).get(...args) || null; },
        async all() { return { results: raw.prepare(sql).all(...args) }; },
        async run() { const r = raw.prepare(sql).run(...args); return { success: true, meta: { changes: Number(r.changes || 0) } }; },
      };
      return st;
    },
    async batch(list) {
      raw.exec('BEGIN IMMEDIATE');
      try { const out = []; for (const s of list) out.push(await s.run()); raw.exec('COMMIT'); return out; }
      catch (e) { raw.exec('ROLLBACK'); throw e; }
    },
  };
}
function server(cfg, stamps) {
  const raw = new DatabaseSync(':memory:');
  raw.exec(maisonSource(fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8')));
  const now = Date.now();
  raw.prepare('INSERT INTO accounts (id,email,name,business,salt,hash,created_ts) VALUES (?,?,?,?,?,?,?)')
    .run('gift-owner', 'gift@example.test', 'Owner', 'Store', 's', 'h', now);
  raw.prepare('INSERT INTO merchant_config (merchant,features,type,status,name,account_id,updated_ts) VALUES (?,?,?,?,?,?,?)')
    .run(MERCHANT, '{}', 'restaurant', 'active', 'Store', 'gift-owner', now);
  raw.prepare('INSERT INTO store_docs (merchant,feature,data,rev,updated_ts) VALUES (?,?,?,?,?)')
    .run(MERCHANT, 'fidelity', JSON.stringify(cfg), 1, now);
  raw.prepare('INSERT INTO clients (merchant,id,name,points,stamps,visits,spend,updated_ts,srv_ts) VALUES (?,?,?,?,?,?,?,?,?)')
    .run(MERCHANT, 'c1', 'Client', 0, stamps, stamps, 0, now, 1);
  const env = { DB: facade(raw), AUTH_SECRET: SECRET };
  const post = async (body) => {
    const res = await clientsPost({ env, request: new Request('https://kiwi.test/api/clients', {
      method: 'POST', headers: { cookie: owner, 'content-type': 'application/json' },
      body: JSON.stringify({ merchant: MERCHANT, ...body }) }) });
    return { status: res.status, body: await res.json() };
  };
  const get = async (since = 0) => {
    const res = await clientsGet({ env, request: new Request(`https://kiwi.test/api/clients?merchant=${MERCHANT}&since=${since}`, { headers: { cookie: owner } }) });
    const body = await res.json(); if (!body.clients) throw Error('GET ' + res.status + ' ' + JSON.stringify(body)); return body;
  };
  const stampsNow = () => Number(raw.prepare('SELECT stamps FROM clients WHERE merchant=? AND id=?').get(MERCHANT, 'c1').stamps);
  return { post, get, stampsNow, raw };
}
const redeem = (s, ref) => s.post({ redemption: { clientId: 'c1', ref } });
{
  const s = server(CFG, 4);
  let r = await redeem(s, 'gift-3-redemption:c1:s:T1');
  check(r.status === 200 && s.stampsNow() === 4, 'the tiramisu is given at visit 4 and no stamp is burnt');
  r = await redeem(s, 'gift-3-redemption:c1:s:T2');
  check(r.status !== 200 && r.body.error === 'reward-not-ready', 'a second tiramisu on the same card is refused');
  r = await redeem(s, 'gift-10-redemption:c1:s:T3');
  check(r.status !== 200, 'the dish is refused before the tenth visit');
  r = await redeem(s, 'gift-3-redemption:c1:s:T1');
  check(r.status === 200 && r.body.replayed, 'a replayed gift answers as before');
  r = await redeem(s, 'gift-7-redemption:c1:s:T9');
  check(r.status !== 200, 'a visit with no gift on the card is refused');
  const page = await s.get(0);
  const row = page.clients.find((c) => c.id === 'c1');
  check(row && Array.isArray(row.gift_refs) && row.gift_refs.length === 1 && row.gift_refs[0] === 'gift-3-redemption:c1:s:T1', 'the client row lists every gift taken, whatever the cursor');
  const later = await s.get(Number(row.srv_ts) - 1);
  check(later.clients.some((c) => c.id === 'c1'), 'giving a gift moves the client row, so other tills see it');
}
{
  const s = server(CFG, 13);
  check((await redeem(s, 'gift-3-a')).status === 200 && (await redeem(s, 'gift-3-b')).status === 200, 'thirteen visits: two tiramisus');
  check((await redeem(s, 'gift-3-c')).status !== 200, 'not a third');
  check((await redeem(s, 'redemption:c1:s:old-till')).status === 200 && s.stampsNow() === 13, 'a till on the previous version gives the last step, without burning stamps');
  check((await redeem(s, 'gift-10-x')).status !== 200, 'and that dish counts: a second one is refused');
}
for (const odd of ['GIFT-10-', 'Gift-3-', 'gift-010-', 'gift-03-', 'gift-+3-', 'gift-3x-']) {
  const s = server(CFG, 13);
  const a = await redeem(s, odd + 'a'), b = await redeem(s, odd + 'b');
  check(a.status !== 200 && b.status !== 200, 'a ref spelt otherwise (' + odd + '…) is refused, so it cannot slip gifts past the count');
  check((await redeem(s, 'gift-10-ok')).status === 200, 'and the real dish is still there after it (' + odd + '…)');
}
check(giftAt('gift-03-a') === 0 && giftAt('GIFT-3-a') === 0 && giftAt('gift-3-a') === 3, 'only the canonical spelling names a visit');
{
  const s = server({ model: 'visit', visit: { target: 3, reward: 'Tiramisu offert' } }, 4);
  const r = await redeem(s, 'redemption:c1:s:T1');
  check(r.status === 200 && s.stampsNow() === 1, 'a single-gift card still burns its stamps, as before');
}

console.log('\nLa caisse');
{
  const book = 'gift-till';
  const storage = new Map([['kiwiLive', '1'], ['kiwiLiveMerchant', book]]);
  const values = { clients: { list: [{ id: 'c1', name: 'Yasmine', stamps: 4, visits: 4 }], seq: 1 }, fidelity: CFG };
  const stores = {}, calls = [];
  const window = { addEventListener() {}, KiwiLive: { isOn: () => true, merchant: () => book },
    KiwiStore: { currentVenue: () => book, define(name, opts) {
      return stores[name] ||= { get: () => values[name] || opts.blank?.(), set: (v) => { values[name] = v; }, subscribe() {} };
    } } };
  const context = vm.createContext({ window, KiwiStore: window.KiwiStore, console, navigator: { onLine: true },
    localStorage: { getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, String(v)), removeItem: (k) => storage.delete(k) },
    setInterval() {}, setTimeout() { return 0; }, clearTimeout() {},
    fetch: async (url, opts) => { const body = opts?.body && JSON.parse(opts.body); if (body?.redemption) calls.push(body.redemption.ref); return { ok: true, status: 200, json: async () => ({ clients: [] }) }; } });
  vm.runInContext(deadlineVmSource(fs.readFileSync(path.join(ROOT, 'assets/clients-store.js'), 'utf8')), deadlineVmContext(context));
  const KC = window.KiwiClients;
  check(KC.gifts(KC.get('c1', book), KC.config(book)) === null && KC.progress(KC.get('c1', book), KC.config(book)) === 0.4, 'before the gift module plugs in, the card reads as the classic card of its last step (4 / 10)');
  context.document = { addEventListener() {} };
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'assets/loyalty-gift-steps.js'), 'utf8'), context);
  let g = KC.gifts(KC.get('c1', book), KC.config(book));
  check(g && g.pending.length === 1 && g.pending[0].at === 3, 'the till sees the tiramisu waiting');
  check(KC.progress(KC.get('c1', book), KC.config(book)) === 1, 'a waiting gift reads as a ready card');
  const ref = KC.redemptionRef('c1', 'T5');
  check(/^gift-3-/.test(ref), 'the redemption ref names the gift it pays: ' + ref);
  KC.redeem('c1', book, { ref });
  await new Promise(setImmediate);
  const rec = KC.get('c1', book);
  check(Number(rec.stamps) === 4, 'giving the gift burns no stamp on the till either');
  g = KC.gifts(rec, KC.config(book));
  check(g.pending.length === 0 && g.next.at === 10 && g.next.left === 6, 'after the tiramisu, the dish is six visits away');
  check(JSON.parse(storage.get('kiwi:clients-redemptions:v1:' + book) || '[]').some((e) => e.ref === ref && e.stamps === 0), 'the redemption is queued for the server under the same ref, burning nothing');
  KC.redeem('c1', book, { ref: KC.redemptionRef('c1', 'T6') });
  check(KC.gifts(KC.get('c1', book), KC.config(book)).pending.length === 0 && Number(KC.get('c1', book).stamps) === 4, 'with nothing waiting, redeem gives nothing');
}

console.log('\nLe bouton de la caisse restaurant');
{
  const SRC = fs.readFileSync(path.join(ROOT, 'assets/caisse-loyalty-reward.js'), 'utf8');
  const run = (stamps, refs, cart) => {
    const lab = { textContent: '' }, btn = { hidden: true, setAttribute() {}, classList: { toggle() {} }, addEventListener() {} }, toasts = [];
    const rec = { id: 'c1', stamps };
    const ctx = { console, Promise, setTimeout, clearTimeout, navigator: { onLine: true },
      document: { readyState: 'complete', getElementById: (id) => (id === 'rp-reward' ? btn : id === 'rp-reward-label' ? lab : null), addEventListener() {} },
      KiwiClients: { loyaltyOn: () => true, config: () => CFG, get: () => rec, progress: () => 1, gifts: (r, c) => giftState(c, r.stamps, refs),
        redemptionRef: () => 'gift-3-r', bookId: () => 'b' },
      mode: 'vrap', cart, tables: {}, selectedId: null, vrapDiscount: null,
      saleClient: { id: 'c1', ctx: 'note' }, currentCashier: { id: 's' }, saleContextKey: () => 'note', clientsOn: () => true,
      toast: (m, sub) => toasts.push(m + (sub ? ' | ' + sub : '')), renderCart() {}, renderRightPanel() {}, refreshTableNode() {} };
    ctx.currentOrder = () => ({ setDiscount(d) { ctx.vrapDiscount = d ? JSON.parse(JSON.stringify(d)) : null; } });
    ctx.window = ctx;
    vm.createContext(ctx); vm.runInContext(SRC, ctx);
    ctx.KiwiSaleReward.paint();
    return { ctx, lab, btn, toasts };
  };
  let t = run(4, [], [{ name: 'Tajine poulet citron', price: 85, qty: 1 }, { name: 'Tiramisu', price: 35, qty: 1 }, { name: 'Thé', price: 12, qty: 1 }]);
  check(!t.btn.hidden && /Tiramisu offert/.test(t.lab.textContent), 'the button offers the tiramisu, not the last step');
  t.ctx.KiwiSaleReward.toggle();
  check(t.ctx.vrapDiscount && t.ctx.vrapDiscount.amount === 35, 'it takes the tiramisu off (35 MAD), not the cheaper tea');
  t = run(4, [], [{ name: 'Thé', price: 12, qty: 1 }]);
  t.ctx.KiwiSaleReward.toggle();
  check(!t.ctx.vrapDiscount && t.toasts.some((m) => /Tiramisu/.test(m)), 'without a tiramisu on the note, it asks for one');
  t = run(10, ['gift-3-a'], [{ name: 'Pasta carbonara', price: 78, qty: 1 }, { name: 'Tajine poulet citron', price: 85, qty: 1 }]);
  check(/Un plat au choix/.test(t.lab.textContent), 'at the tenth visit, the dish is offered');
  t.ctx.KiwiSaleReward.toggle();
  check(t.ctx.vrapDiscount && t.ctx.vrapDiscount.amount === 78, 'one dish of the category comes off');
  t = run(5, ['gift-3-a'], [{ name: 'Tiramisu', price: 35, qty: 1 }]);
  check(t.btn.hidden, 'nothing waiting: no button');
}

console.log(`\n✓ loyalty-gift-steps · ${checks} checks`);
