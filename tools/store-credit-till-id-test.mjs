#!/usr/bin/env node
/* Un avoir (ou une carte cadeau) qui a payé une vente revient à la cliente quand cette vente est annulée ou
 * remboursée, avec le numéro que la caisse écrit vraiment (25 déc. 2026).
 *
 * La caisse paie l'avoir AVANT d'enregistrer la vente : elle le note sous son propre ticket (`sale-<uuid>`), alors
 * que la vente porte l'identifiant tiré par live-link.js › stableId (`sale-ref-<empreinte>-<fin>`). Les tests
 * d'avant donnaient le même identifiant aux deux ; en production, aucun des 14 paiements par avoir ne retrouvait
 * sa vente : annuler ou rembourser gardait l'argent. Rejoué ici sur les vraies routes, avec la vraie empreinte.
 * Rendu une fois et à une seule vente, par la caisse, le propriétaire ou la console Kiwi.
 *   node tools/store-credit-till-id-test.mjs */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = process.env.KIWI_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const from = (file) => import(pathToFileURL(path.join(ROOT, file)).href);
const { fixture } = await from('tools/server-money-fixture.mjs');
const { onRequestPost: cancel } = await from('functions/api/sale/cancel.js');
const { serverSaleId, creditRedemptions } = await from('functions/api/_store-credit-ledger.js');
const { makeSession, SESS_COOKIE } = await from('functions/auth/_lib.js');
let checks = 0;
const ok = (value, message, detail) => { assert.ok(value, message + (detail ? ' · ' + detail : '')); checks += 1; };
const now = Date.now(), DAY = 86400000;

/* 1 · la même empreinte des deux côtés : celle que la caisse calcule vraiment */
const live = fs.readFileSync(path.join(ROOT, 'assets/live-link.js'), 'utf8');
const src = live.slice(live.indexOf('  function stableId(merchantId, entry) {'));
const stableId = vm.runInNewContext('(' + src.slice(0, src.indexOf('\n  }\n') + 4).trim() + ')', { window: {}, uid: () => 'uid' });
for (const id of ['sale-f7c17b25-57d7-4478-901e-95601add5880', '32021', 'BQ-0042', 'visit-abc-123', 'bq-2026-12-25-7', 'é-1']) {
  assert.equal(serverSaleId('santos-store', id), stableId('santos-store', { id }), 'same server id for ' + id);
  checks++;
}
ok(serverSaleId('a', '42') !== serverSaleId('b', '42'), 'two shops with ticket 42 never share an id');

async function voidSale(f, id) {
  const cookie = `${SESS_COOKIE}=${await makeSession('money-owner', 'fake-server-money-secret')}`;
  const r = await cancel({ env: f.env, request: new Request('https://kiwi.test/api/sale/cancel', { method: 'POST',
    headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: JSON.stringify({ merchant: f.merchant, id, source: 'dashboard' }) }) });
  return { status: r.status, body: await r.json() };
}
const voucher = (f, code, cents) => f.sql.prepare(`INSERT INTO store_credits(id,merchant,code,customer_id,amount_cents,balance_cents,status,expires_ts,created_ts,updated_ts)
  VALUES(?,?,?,'client-fixture',?,?,'active',?,?,?)`).run('v-' + code, f.merchant, code, cents, cents, now + 30 * DAY, now, now);
const left = (f, code) => f.sql.prepare('SELECT balance_cents b, status s FROM store_credits WHERE code = ?').get(code);
/* Le geste d'une caisse : l'avoir d'abord, sous son ticket ; la vente ensuite, sous l'identifiant que live-link lui donne. */
async function sell(f, { local, sale = local, ref, code, credit, cash = 0, ts = now }) {
  const red = await f.call('credit', { action: 'redeem-batch', id: 'commit-' + local + ref, saleId: local, credits: [{ code, amountCents: credit }] });
  assert.equal(red.status, 200, JSON.stringify(red.body));
  f.sql.prepare("UPDATE store_credit_events SET ts = ? WHERE action = 'redeem' AND ref_id = ?").run(ts, local);
  const id = stableId(f.merchant, { id: sale });
  const parts = [{ method: 'credit', amountCents: credit }, ...(cash ? [{ method: 'cash', amountCents: cash }] : [])];
  const s = await f.call('sale', { id, amountCents: cash, amount: cash / 100, ticketAmountCents: credit + cash, method: cash ? 'split' : 'credit', ref, ts,
    ...(cash ? {} : { settlementKind: 'store-credit', creditAmountCents: credit }), paymentParts: parts, lines: [{ name: 'Foulard soie', qty: 1, total: (credit + cash) / 100 }] });
  assert.equal(s.status, 200, JSON.stringify(s.body));
  return id;
}

/* 2 · annuler : la carte retrouve son argent, une fois */
{
  const f = await fixture(ROOT); voucher(f, 'CC-GIFT-2345', 20000);
  const id = await sell(f, { local: 'sale-f7c17b25-57d7-4478-901e-95601add5880', ref: '1000', code: 'CC-GIFT-2345', credit: 14950 });
  ok(left(f, 'CC-GIFT-2345').b === 5050, 'the card pays 149.50');
  ok(f.sql.prepare("SELECT ref_id r FROM store_credit_events WHERE action = 'redeem'").get().r !== id, 'the till wrote its own ticket, not the server id');
  const c = await voidSale(f, id);
  ok(c.status === 200, 'the owner cancels the sale', JSON.stringify(c.body));
  ok(left(f, 'CC-GIFT-2345').b === 20000, 'the 149.50 are back on the card', JSON.stringify(left(f, 'CC-GIFT-2345')));
  ok((await voidSale(f, id)).status === 409 && left(f, 'CC-GIFT-2345').b === 20000, 'a second cancel gives nothing more');
}

/* 3 · rembourser : la part en avoir retourne sur l'avoir, le reste en argent */
{
  const f = await fixture(ROOT); voucher(f, 'AV-MIX', 4000);
  const id = await sell(f, { local: 'sale-aaaaaaaa-1111-4222-8333-bbbbbbbbbbbb', ref: '1001', code: 'AV-MIX', credit: 4000, cash: 10950 });
  ok(left(f, 'AV-MIX').s === 'consumed', 'the credit is used up');
  const seen = await creditRedemptions(f.env, f.merchant, id);
  ok(seen.length === 1 && seen[0].cents === 4000 && seen[0].code === 'AV-MIX', 'the sale knows which credit paid', JSON.stringify(seen));
  const r = await f.refund('refund-mix', id, 14950);
  ok(r.status === 200, 'the whole ticket can be refunded, not only its cash', JSON.stringify(r.body));
  ok(left(f, 'AV-MIX').b === 4000 && left(f, 'AV-MIX').s === 'active', 'its 40.00 return to the credit', JSON.stringify(left(f, 'AV-MIX')));
}

/* 4 · les caisses d'avant le 26 nov. écrivaient le numéro imprimé : la seule vente à avoir de ce numéro, à ce moment */
{
  const f = await fixture(ROOT); voucher(f, 'AV-OLD', 9000);
  const id = await sell(f, { local: '32021', sale: 'sale-cccccccc-1111-4222-8333-dddddddddddd', ref: '32021', code: 'AV-OLD', credit: 9000 });
  ok((await voidSale(f, id)).status === 200 && left(f, 'AV-OLD').b === 9000, 'an older till ticket number finds its sale');
}
{
  const f = await fixture(ROOT); voucher(f, 'AV-FAR', 9000);
  await f.call('credit', { action: 'redeem-batch', id: 'commit-far', saleId: '7', credits: [{ code: 'AV-FAR', amountCents: 9000 }] });
  f.sql.prepare("UPDATE store_credit_events SET ts = ? WHERE ref_id = '7'").run(now - 3 * DAY);
  voucher(f, 'AV-NEAR', 9000);
  const id = await sell(f, { local: 'sale-eeeeeeee-1111-4222-8333-ffffffffffff', ref: '7', code: 'AV-NEAR', credit: 9000 });
  ok((await voidSale(f, id)).status === 200 && left(f, 'AV-NEAR').b === 9000 && left(f, 'AV-FAR').b === 0, 'the same number three days earlier is another ticket');
}
{
  const f = await fixture(ROOT); voucher(f, 'AV-CASH', 9000);
  await f.call('credit', { action: 'redeem-batch', id: 'commit-cash', saleId: '88', credits: [{ code: 'AV-CASH', amountCents: 9000 }] });
  f.insert('sale-ref-1-x', 9000, { method: 'cash', ref: '88', ts: now });
  ok((await voidSale(f, 'sale-ref-1-x')).status === 200 && left(f, 'AV-CASH').b === 0, 'a cash ticket with that number takes no credit');
}
{
  const f = await fixture(ROOT); voucher(f, 'AV-T1', 9000); voucher(f, 'AV-T2', 9000);
  const a = await sell(f, { local: '55', sale: 'sale-10101010-1111-4222-8333-101010101010', ref: '55', code: 'AV-T1', credit: 9000 });
  const b = await sell(f, { local: 'sale-20202020-1111-4222-8333-202020202020', ref: '55', code: 'AV-T2', credit: 8000, ts: now - 60000 });
  ok((await creditRedemptions(f.env, f.merchant, a)).length === 0, 'two credit tickets with one printed number: neither is guessed');
  ok((await creditRedemptions(f.env, f.merchant, b)).map((x) => x.code).join() === 'AV-T2', 'the exact number still finds its own');
}

/* 5 · un paiement par avoir n'appartient qu'à une vente, et ne se rend qu'une fois */
{
  const f = await fixture(ROOT), local = 'sale-30303030-1111-4222-8333-303030303030', parts = [{ method: 'credit', amountCents: 9000 }]; voucher(f, 'AV-ONE', 20000);
  const id = await sell(f, { local, ref: '60', code: 'AV-ONE', credit: 9000 });
  f.insert(local, 0, { method: 'credit', ref: '60', parts });
  ok((await voidSale(f, local)).status === 200 && left(f, 'AV-ONE').b === 11000, 'a second row naming the same payment gives nothing back', JSON.stringify(left(f, 'AV-ONE')));
  ok((await voidSale(f, id)).status === 200 && left(f, 'AV-ONE').b === 20000, 'the sale it paid does, once');
}
{
  const f = await fixture(ROOT), local = 'sale-40404040-1111-4222-8333-404040404040', parts = [{ method: 'credit', amountCents: 9000 }]; voucher(f, 'AV-LATE', 20000);
  const red = await f.call('credit', { action: 'redeem-batch', id: 'commit-late', saleId: local, credits: [{ code: 'AV-LATE', amountCents: 9000 }] });
  f.insert(local, 0, { method: 'credit', ref: '61', parts });
  ok(red.status === 200 && (await voidSale(f, local)).status === 200 && left(f, 'AV-LATE').b === 20000, 'a row under the till’s own number, alone, gives it back');
  f.insert(stableId(f.merchant, { id: local }), 0, { method: 'credit', ref: '61', parts });
  const refunded = await f.refund('refund-late', stableId(f.merchant, { id: local }), 9000);
  ok(refunded.status === 409 && left(f, 'AV-LATE').b === 20000, 'nor by a refund of the other row', JSON.stringify([refunded.body, left(f, 'AV-LATE')]));
  ok((await voidSale(f, stableId(f.merchant, { id: local }))).status === 200 && left(f, 'AV-LATE').b === 20000, 'the same payment is not given back a second time', JSON.stringify(left(f, 'AV-LATE')));
}

{
  const f = await fixture(ROOT), local = 'sale-70707070-1111-4222-8333-707070707070', parts = [{ method: 'credit', amountCents: 9000 }]; voucher(f, 'AV-BACK', 20000);
  await f.call('credit', { action: 'redeem-batch', id: 'commit-back', saleId: local, credits: [{ code: 'AV-BACK', amountCents: 9000 }] });
  f.insert(local, 0, { method: 'credit', ref: '64', parts });
  ok((await f.refund('refund-back', local, 9000)).status === 200 && left(f, 'AV-BACK').b === 20000, 'a refund of the row under the till’s number gives it back');
  f.insert(stableId(f.merchant, { id: local }), 0, { method: 'credit', ref: '64', parts });
  ok((await voidSale(f, stableId(f.merchant, { id: local }))).status === 200 && left(f, 'AV-BACK').b === 20000, 'and the other row has nothing left to give', JSON.stringify(left(f, 'AV-BACK')));
}
{
  const f = await fixture(ROOT); voucher(f, 'AV-WAS', 20000);
  const id = await sell(f, { local: 'sale-80808080-1111-4222-8333-808080808080', ref: '65', code: 'AV-WAS', credit: 9000 });
  f.sql.prepare("INSERT INTO store_credit_events(id,merchant,credit_id,code,action,amount_cents,balance_after_cents,ref_id,ts) VALUES(?,?,'v-AV-WAS','AV-WAS','adjust',9000,20000,?,?)").run(`void:${f.merchant}:${id}:v-AV-WAS`, f.merchant, id, now);
  ok((await creditRedemptions(f.env, f.merchant, id)).length === 0, 'a payment given back under the older name is not given back again');
}

/* Deux ventes portent le même paiement, et l'autre est rendue PENDANT que celle-ci l'est : l'avoir ne revient qu'une fois. */
for (const [code, name, mine, other] of [
  ['AV-VR', 'a cancel, while the other row is refunded', (f, id) => voidSale(f, id), (f, id) => f.refund('refund-VR', id, 9000)],
  ['AV-RV', 'a refund, while the other row is cancelled', (f, id) => f.refund('refund-RV', id, 9000), (f, id) => voidSale(f, id)],
  ['AV-RR', 'a refund, while the other row is refunded', (f, id) => f.refund('refund-R1', id, 9000), (f, id) => f.refund('refund-R2', id, 9000)],
  ['AV-VV', 'a cancel, while the other row is cancelled', (f, id) => voidSale(f, id), (f, id) => voidSale(f, id)],
]) {
  const f = await fixture(ROOT), local = `sale-31313131-1111-4222-8333-3131313131${code.charCodeAt(3) % 10}${code.charCodeAt(4) % 10}`, parts = [{ method: 'credit', amountCents: 9000 }], batch = f.env.DB.batch; voucher(f, code, 20000);
  await f.call('credit', { action: 'redeem-batch', id: 'commit-' + code, saleId: local, credits: [{ code, amountCents: 9000 }] });
  f.insert(local, 0, { method: 'credit', ref: '71', parts });
  const twin = stableId(f.merchant, { id: local }); let meanwhile = null;
  f.env.DB.batch = async (st) => { f.env.DB.batch = batch; f.insert(twin, 0, { method: 'credit', ref: '71', parts }); meanwhile = await other(f, twin); return batch(st); };
  const first = await mine(f, local); f.env.DB.batch = batch;
  ok(meanwhile && meanwhile.status === 200 && left(f, code).b === 20000, name + ': given back once', JSON.stringify([first, meanwhile, left(f, code)]));
  const again = await mine(f, local);
  ok(left(f, code).b === 20000 && again.status !== 500, name + ': asked again, still once, with a real answer', JSON.stringify([again, left(f, code)]));
}

/* 6 · la console Kiwi sort la vente : l'avoir revient aussi, moins ce qu'un remboursement a déjà remis */
{
  const kiwi = (f, action, id, more = {}) => f.call('admin', { action, ids: [id], reason: 'formation', ...more }, 'operator');
  const f = await fixture(ROOT); voucher(f, 'AV-KIWI', 9000);
  const id = await sell(f, { local: 'sale-50505050-1111-4222-8333-505050505050', ref: '62', code: 'AV-KIWI', credit: 9000 });
  const out = await kiwi(f, 'void', id);
  ok(out.status === 200 && left(f, 'AV-KIWI').b === 9000 && left(f, 'AV-KIWI').s === 'active', 'taking the sale out gives the credit back', JSON.stringify([out, left(f, 'AV-KIWI')]));
  const again = await kiwi(f, 'restore', id);
  ok(again.status === 409 && again.body.error === 'credit-restore-unsupported' && left(f, 'AV-KIWI').b === 9000, 'the sale does not come back over money the customer may have spent since');
  voucher(f, 'AV-HALF', 10000);
  const half = await sell(f, { local: 'sale-60606060-1111-4222-8333-606060606060', ref: '63', code: 'AV-HALF', credit: 10000, cash: 5000 });
  const back = await f.refund('refund-half', half, 9000);
  ok(back.status === 200 && left(f, 'AV-HALF').b === 4000, 'a refund returns 50 in cash and 40 on the credit', JSON.stringify([back.body, left(f, 'AV-HALF')]));
  ok((await kiwi(f, 'void', half)).status === 200 && left(f, 'AV-HALF').b === 10000, 'the console adds the 60 still missing, not the whole 100', JSON.stringify(left(f, 'AV-HALF')));
  voucher(f, 'AV-RACE', 10000);
  const race = await sell(f, { local: 'sale-90909090-1111-4222-8333-909090909090', ref: '66', code: 'AV-RACE', credit: 10000 }), batch = f.env.DB.batch;
  f.env.DB.batch = async (st) => { f.env.DB.batch = batch; await f.refund('refund-race', race, 4000); return batch(st); };
  const lost = await kiwi(f, 'void', race); f.env.DB.batch = batch;
  ok(lost.status === 500 && left(f, 'AV-RACE').b === 4000 && !f.row(race).void_ts, 'a refund at the till meanwhile: the console changes nothing', JSON.stringify([lost, left(f, 'AV-RACE')]));
  ok((await kiwi(f, 'void', race)).status === 200 && left(f, 'AV-RACE').b === 10000, 'asked again, it gives back what is missing');
  const cash = 'plain-cash'; f.insert(cash, 5000);
  ok((await kiwi(f, 'void', cash)).status === 200 && (await kiwi(f, 'restore', cash)).status === 200, 'an ordinary sale still leaves and comes back');
}

console.log(`✓ store-credit-till-id-test · ${checks} checks`);
