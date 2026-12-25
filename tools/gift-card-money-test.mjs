#!/usr/bin/env node
/* L'argent d'une carte cadeau, du jour où elle est vendue au jour où elle est dépensée (25 déc. 2026).
 *
 * Jusque-là la carte vendue n'entrait dans aucun chiffre : on attendait qu'elle soit dépensée pour la compter, et
 * la dépense valait déjà 0, comme tout avoir. Rejoué ici avec la vente que la caisse fabrique vraiment
 * (assets/pos-boutique/gift-card.js), le numéro que live-link lui donne, et les vraies routes :
 *   · l'argent compte une fois, le jour où la carte est vendue, dans son moyen de paiement ;
 *   · la carte dépensée n'ajoute rien ;
 *   · annuler la vente d'une carte intacte retire la carte ; dépensée, l'annulation est refusée, même si une autre
 *     caisse la dépense pendant qu'on annule ; elle ne se « rembourse » jamais, sinon elle resterait bonne à dépenser,
 *     et sa ligne ne donne pas d'avoir ; la console Kiwi suit la même règle, tout ou rien ;
 *   · un article du catalogue nommé « Carte cadeau » reste un article ;
 *   · une boutique « à la vente » compte les articles le jour où la carte les paie, et la carte vendue à part.
 *   node tools/gift-card-money-test.mjs */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = process.env.KIWI_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const from = (file) => import(pathToFileURL(path.join(ROOT, file)).href);
const { fixture } = await from('tools/server-money-fixture.mjs');
const { giftSale, giftSalePost } = await from('assets/pos-boutique/gift-card.js');
const { onRequestPost: cancel } = await from('functions/api/sale/cancel.js');
const { summarize } = await from('functions/api/sales-summary.js');
const { baseCte } = await from('functions/api/_reports-sql.js');
const { makeSession, SESS_COOKIE, managerRefundProof } = await from('functions/auth/_lib.js');
let checks = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks += 1; };
const ok = (v, m) => { assert.ok(v, m); checks += 1; };

const live = fs.readFileSync(path.join(ROOT, 'assets/live-link.js'), 'utf8');
const src = live.slice(live.indexOf('  function stableId(merchantId, entry) {'));
const stableId = vm.runInNewContext('(' + src.slice(0, src.indexOf('\n  }\n') + 4).trim() + ')', { window: {}, uid: () => 'uid' });
const SECRET = 'fake-server-money-secret', UUID = (n) => `f7c17b25-57d7-4478-901e-9560${String(n).padStart(8, '0')}`;

/* Le geste de la caisse : la carte au registre avec l'accord du responsable, puis sa ligne au journal. */
async function sellCard(f, n, cents, method = 'cash') {
  const id = 'gift:' + UUID(n);
  const approval = await managerRefundProof(SECRET, { merchant: f.merchant, staffId: 'st-1', staffName: 'Responsable', staffRole: 'manager',
    refundId: id, originalSaleId: 'gift:' + id, amountCents: cents, refundMethod: 'avoir' });
  const r = await f.call('credit', { action: 'gift', id, amountCents: cents, method, approval });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const kept = giftSale({ ...r.body.credit, id }, cents / 100, method, 'Nadia', Date.now()), post = giftSalePost(kept, method);
  const saleId = stableId(f.merchant, { id: post.id });
  const s = await f.call('sale', { ...post, id: saleId, ts: +new Date(post.time) });
  assert.equal(s.status, 200, JSON.stringify(s.body));
  return { code: r.body.credit.code, saleId, kept, post };
}
async function spend(f, card, cents, ref) {
  const local = 'sale-' + UUID(9000 + ref);
  const r = await f.call('credit', { action: 'redeem-batch', id: 'commit-' + ref, saleId: local, credits: [{ code: card.code, amountCents: cents }] });
  if (r.status !== 200) return r;
  return f.call('sale', { id: stableId(f.merchant, { id: local }), amount: 0, amountCents: 0, ticketAmountCents: cents, method: 'credit', ref: String(ref), ts: Date.now(),
    settlementKind: 'store-credit', creditAmountCents: cents, paymentParts: [{ method: 'credit', amountCents: cents }], lines: [{ name: 'Foulard soie', qty: 1, total: cents / 100 }] });
}
/* `between` : ce qu'une autre caisse fait entre la lecture de la carte et l'écriture de l'annulation. */
async function voidSale(f, id, between) {
  const env = between ? { ...f.env, DB: { ...f.env.DB, batch: async (st) => { const go = between; between = null; if (go) await go(); return f.env.DB.batch(st); } } } : f.env;
  const r = await cancel({ env, request: new Request('https://kiwi.test/api/sale/cancel', { method: 'POST',
    headers: { Cookie: `${SESS_COOKIE}=${await makeSession('money-owner', SECRET)}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ merchant: f.merchant, id, source: 'dashboard' }) }) });
  return { status: r.status, error: (await r.json()).error };
}
const card = (f, code) => { const r = f.sql.prepare('SELECT balance_cents b, status s FROM store_credits WHERE code = ?').get(code); return [r.b, r.s]; };

/* 1 · comptée une fois, le jour où elle est vendue */
{
  const f = await fixture(ROOT);
  const cash = await sellCard(f, 1, 30000), tpe = await sellCard(f, 2, 20000, 'card');
  eq(f.net(), 50000, 'both cards are in the day’s money');
  const row = f.row(cash.saleId);
  eq([row.method, row.amount_cents, row.label, row.ref], ['cash', 30000, 'Carte cadeau ' + cash.kept.id, cash.kept.id], 'under their way of paying');
  eq([f.row(tpe.saleId).method, tpe.kept.methods, cash.kept.methods], ['card', 'carte', 'espèces'], 'the card payment is not cash, at the till or on the server');
  ok(!JSON.stringify([row, cash.kept, cash.post]).includes(cash.code), 'the full code, worth money, is written in no sale');
  eq((await f.call('sale', { ...cash.post, id: cash.saleId, ts: +new Date(cash.post.time) })).status, 200, 'a lost answer is sent again');
  eq(f.net(), 50000, 'and counts once');
  eq((await spend(f, cash, 12000, 1)).status, 200, 'the card pays a scarf');
  eq([f.net(), card(f, cash.code)], [50000, [18000, 'active']], 'spending it adds nothing: that money came in with the card');

  /* 2 · annuler, rembourser */
  eq(await voidSale(f, cash.saleId), { status: 409, error: 'gift-card-used' }, 'a card already used cannot be taken back');
  eq([f.net(), card(f, cash.code)], [50000, [18000, 'active']], 'and nothing moved');
  eq((await voidSale(f, tpe.saleId)).status, 200, 'an untouched card can');
  eq([f.net(), card(f, tpe.code)], [30000, [0, 'cancelled']], 'the money leaves the day and the card dies with it');
  ok((await spend(f, tpe, 1000, 2)).status >= 400, 'the cancelled card pays nothing');
  eq(f.sql.prepare("SELECT action, amount_cents c FROM store_credit_events WHERE code = ? ORDER BY ts, rowid").all(tpe.code).map((e) => e.action + ' ' + e.c), ['issue 20000', 'cancel 20000'], 'the register says why');
  await voidSale(f, tpe.saleId);
  eq(f.sql.prepare("SELECT COUNT(*) n FROM store_credit_events WHERE code = ? AND action = 'cancel'").get(tpe.code).n, 1, 'cancelling twice writes it once');
  const back = await f.refund('refund-card', cash.saleId, 30000);
  eq([back.status, back.body.error], [409, 'gift-card-cancel'], 'the line of a card is never refunded: the card would stay good to spend');
}

/* 3 · une autre caisse dépense la carte pendant qu'on l'annule : la carte n'est jamais dépensée ET reprise */
{
  const f = await fixture(ROOT), c = await sellCard(f, 3, 20000);
  let paid = null;
  const undone = await voidSale(f, c.saleId, async () => { paid = await spend(f, c, 5000, 3); });
  eq([paid.status, undone], [200, { status: 409, error: 'gift-card-used' }], 'the other till was first: the cancel is refused and says why');
  eq([f.net(), card(f, c.code)], [20000, [15000, 'active']], 'the card keeps what is left, its money stays in the day');
}

/* 3 bis · la console Kiwi sort des ventes par lots : même règle, et tout ou rien */
{
  const f = await fixture(ROOT), used = await sellCard(f, 4, 20000), whole = await sellCard(f, 5, 30000);
  const kiwi = async (body, env) => { const r = await f.call('admin', { reason: 'formation', ...body }, 'operator', env); return [r.status, r.body.error || '']; };
  await spend(f, used, 5000, 4);
  eq([await kiwi({ action: 'void', ids: [whole.saleId, used.saleId] }), f.net(), card(f, whole.code), card(f, used.code)],
    [[409, 'gift-card-used'], 50000, [30000, 'active'], [15000, 'active']], 'a used card keeps the whole selection in the books');
  const late = await sellCard(f, 6, 10000), batch = f.env.DB.batch;
  let paid = null;
  f.env.DB.batch = async (st) => { f.env.DB.batch = batch; paid = await spend(f, late, 1000, 5); return batch(st); };
  eq([await kiwi({ action: 'void', ids: [whole.saleId, late.saleId] }), paid.status, f.net(), card(f, whole.code), card(f, late.code)],
    [[409, 'gift-card-used'], 200, 60000, [30000, 'active'], [9000, 'active']], 'a till spends one card meanwhile: nothing at all leaves the books');
  f.env.DB.batch = batch;
  eq([await kiwi({ action: 'void', ids: [whole.saleId] }), f.net(), card(f, whole.code)], [[200, ''], 30000, [0, 'cancelled']], 'an untouched card dies with its sale');
  eq([await kiwi({ action: 'restore', ids: [whole.saleId] }), f.net(), card(f, whole.code)], [[409, 'credit-restore-unsupported'], 30000, [0, 'cancelled']], 'and that sale does not come back without its card');
  const id = 'avoir-' + UUID(7), approval = await managerRefundProof(SECRET, { merchant: f.merchant, staffId: 'st-1', staffName: 'Responsable', staffRole: 'manager',
    refundId: id, originalSaleId: late.saleId, amountCents: 10000, refundMethod: 'avoir' });
  const twice = await f.call('credit', { action: 'issue', id, originalSaleId: late.saleId, amountCents: 10000, approval });
  eq([twice.status, twice.body.error], [409, 'gift-card-cancel'], 'the line of a card never gives a store credit: the card would be spent twice');
}

/* 3 ter · une ligne qui nomme une carte encore bonne, sans la désigner : la carte d'abord */
{
  const f = await fixture(ROOT), c = await sellCard(f, 8, 20000);
  f.insert('odd-line', 20000, { label: 'Carte cadeau CC-' + c.code.slice(-4), ref: 'odd' });
  eq([await voidSale(f, 'odd-line'), card(f, c.code)], [{ status: 409, error: 'gift-card-unresolved' }, [20000, 'active']], 'it is not guessed, and it does not leave a card good to spend');
  const kiwi = await f.call('admin', { action: 'void', ids: ['odd-line'], reason: 'formation' }, 'operator');
  eq([kiwi.status, kiwi.body.error, card(f, c.code)], [409, 'gift-card-unresolved', [20000, 'active']], 'nor by the console, which would cancel somebody’s card');
  eq((await voidSale(f, c.saleId)).status, 200, 'the card goes with its own sale');
  eq((await voidSale(f, 'odd-line')).status, 200, 'then nothing holds the other line');
  f.insert('no-card', 5000, { label: 'Carte cadeau CC-ZZZZ', ref: 'none' });
  eq((await voidSale(f, 'no-card')).status, 200, 'no such card in the shop: an ordinary line');
}

/* 4 · un article nommé « Carte cadeau » reste un article : il se rembourse, il compte partout */
{
  const f = await fixture(ROOT);
  f.insert('plain-article', 15000, { label: 'Carte cadeau', ref: '77' });
  const r = await f.refund('refund-article', 'plain-article', 15000);
  eq([r.status, f.net()], [200, 0], 'an ordinary article called « Carte cadeau » is refunded like any other');
}

/* 5 · une boutique « à la vente » : les articles comptent le jour où la carte les paie */
{
  const T0 = Date.UTC(2026, 11, 25, 10), at = (h) => T0 + h * 3600000;
  const sales = [
    { ts: at(0), amount: 300, method: 'cash', label: 'Carte cadeau CC-4TBW', paymentParts: [{ method: 'cash', amountCents: 30000 }] },
    { ts: at(1), amount: 0, method: 'credit', label: 'Foulard soie', paymentParts: [{ method: 'credit', amountCents: 12000 }] },
    { ts: at(2), amount: 80, method: 'cash', label: 'Carte cadeau', paymentParts: [{ method: 'cash', amountCents: 8000 }] },
  ];
  const tiles = (on) => {
    const w = { KiwiVenue: { revenueAtSale: () => on }, KiwiDayReportVat: {} };
    vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'assets/sales-history.js'), 'utf8'), { window: w });
    return w.KiwiSalesMath.statsFromSales(sales, [], T0 - 1, T0 + 86400000);
  };
  eq([tiles(false).revenue, tiles(false).count], [380, 3], 'the usual shop: the money of the day it came in');
  eq([tiles(true).revenue, tiles(true).count], [200, 2], 'an « à la vente » shop: the scarf and the article, not the card');
  const rows = sales.map((s) => ({ ts: s.ts, amount: s.amount, amount_cents: s.amount * 100, method: s.method, label: s.label, payment_parts: JSON.stringify(s.paymentParts) }));
  const server = (on) => summarize(rows, T0 - 1, T0 + 86400000, 5, 'Africa/Casablanca', on).days.reduce((n, d) => n + d.cents, 0);
  eq([server(false), server(true)], [38000, 20000], 'the server’s summary follows the same rule');
  const sql = baseCte({ sites: [{ buckets: ['a'], cur: { from: 0, to: 1 }, prev: { from: 0, to: 1 }, atSale: true }] });
  const text = typeof sql === 'string' ? sql : sql.sql || JSON.stringify(sql);
  ok(text.includes("label LIKE 'Carte cadeau CC-%'"), 'and so do Reports');
  const plain = baseCte({ sites: [{ buckets: ['a'], cur: { from: 0, to: 1 }, prev: { from: 0, to: 1 } }] });
  ok(!(typeof plain === 'string' ? plain : plain.sql || JSON.stringify(plain)).includes('Carte cadeau'), 'Reports of every other shop count the card like any money');
}

console.log(`✓ gift card money · ${checks} checks`);
