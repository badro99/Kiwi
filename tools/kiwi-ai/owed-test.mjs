/* Kiwi AI · l'argent à payer : ce que la boutique doit, les chèques, « assez pour tout payer ? », et le paiement d'un fournisseur.
 *
 *   node tools/kiwi-ai/owed-test.mjs
 *
 * Trois règles tenues ici : le même chiffre que la page Fournisseurs, au centime, après chaque geste ; la TVA d'une facture revient
 * une seule fois, au moment où elle est payée ; et un geste fait deux fois ne compte qu'une. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { localShops } from './shop-local.mjs';
import { NOW } from './world.mjs';
import { openShop } from '../../functions/api/agent/_shop-data.js';
import { owe, pay } from '../../functions/api/agent/_bills.js';
import { onRequestPost } from '../../functions/api/agent/save.js';
import { listSuppliers, supplierScorecard } from '../../functions/api/_suppliers.js';
import { moveCheque } from '../../functions/api/_cheques.js';
import { makeSession, SESS_COOKIE } from '../../functions/auth/_lib.js';
import { words } from '../../assets/kiwi-ai/core/known.mjs';
import { understand } from '../../assets/kiwi-ai/core/intent.mjs';
import { runTool } from '../../assets/kiwi-ai/core/tools.mjs';
import { say, sayRow } from '../../assets/kiwi-ai/core/say.mjs';
import { houses } from '../../assets/kiwi-ai/core/house.mjs';
import { owing } from '../../assets/kiwi-ai/core/owed.mjs';
import { tight } from '../../assets/kiwi-ai/core/tight.mjs';
import { settle } from '../../assets/kiwi-ai/core/settle.mjs';

let n = 0; const test = async (name, fn) => { await fn(); n++; console.log('✓', name); }, LANGS = ['fr', 'en', 'ar', 'dj', 'az'], BY = 'Propriétaire', TODAY = '2026-12-24', DAYS = { civil: TODAY, business: TODAY };
const L = await localShops(), W = (await words(await openShop(L.env, L.shops.atlas.merchant, { now: NOW }))).card;

await test('les phrases, dans les cinq écritures', () => {
  const calls = (u) => (u.sure ? '' : '? ') + (u.reply ? 'reply:' + u.reply : (u.calls || []).map((c) => c.name + JSON.stringify(c.args)).join(' + ')), bad = []; let k = 0;
  for (const line of fs.readFileSync(new URL('./owed-phrases.txt', import.meta.url), 'utf8').split('\n')) {
    if (!line.trim() || line[0] === '#') continue; const [said, want] = line.split(' => '), [first, next] = said.split(' >> '), a = understand(first.trim(), W, null), u = next ? understand(next.trim(), W, a) : a, got = calls(u), parts = want.trim().split(' ');
    const no = parts.filter((p) => p[0] === '!'), yes = parts.filter((p) => p[0] !== '!' && p !== '?'), fine = no.every((p) => !got.includes(p.slice(1))) && yes.every((p) => got.includes(p)) && (parts.includes('?') ? !u.sure : u.sure || !yes.length); k++; if (!fine) bad.push(`${said}\n   voulu ${want}\n   eu    ${got}`);
  }
  assert.ok(k > 200, k + ' phrases'); assert.equal(bad.length, 0, bad.length + ' fausses :\n' + bad.join('\n'));
});

await test('le nom d’une maison : dit en court, mal écrit, ou d’une autre', () => {
  const N = ['Boucherie El Amal', 'Boucherie Najib', 'Distrib Boissons', 'Emballages Plus', 'Froid Service Maroc', 'Maroc Connect', 'Torréfaction Médina', 'Volailles Chaouia', 'Karim Lahlou', 'Hôtel Al Boustane', 'Atlas Froid SARL', 'Lydec', 'Al Baraka', 'Al Baraka Services'];
  for (const [q, want] of [['Atlas Froid', 'Atlas Froid SARL'], ['froid service', 'Froid Service Maroc'], ['Froid', 'Froid Service Maroc|Atlas Froid SARL'], ['distrib', 'Distrib Boissons'], ['distribe boisson', 'Distrib Boissons'], ['Distrib Boissons Casablanca', 'Distrib Boissons'], ['la boucherie', 'Boucherie El Amal|Boucherie Najib'], ['boucherie najib', 'Boucherie Najib'], ['boucherie Alami', ''], ['Karim Alaoui', ''], ['karim', 'Karim Lahlou'], ['torefaction medina', 'Torréfaction Médina'], ['Connect', 'Maroc Connect'], ['lidec', 'Lydec'], ['redal', ''], ['al baraka', 'Al Baraka'], ['voailles chaouia', 'Volailles Chaouia'], ['', ''], ['maroc', '']]) assert.equal(houses(q, N).join('|'), want, q);
});

/* Un commerce neuf par essai : ce que Kiwi dit de chaque fournisseur, en centimes, et ce qu'en dit la page Fournisseurs. */
async function books(key = 'atlas') {
  const X = await localShops({ fresh: true }), M = X.shops[key].merchant, open = (now = NOW) => openShop(X.env, M, { now }), B = { env: X.env, M, open, db: X.db };
  B.kiwi = async () => Object.fromEntries((await owing(await open())).filter((s) => s.cents).map((s) => [s.name, s.cents]));
  B.page = async () => { const out = {}, all = await listSuppliers(X.env, M, {}); for (const s of all.suppliers || all) { const c = await supplierScorecard(X.env, M, s.id); if (c.balanceCents) out[s.name] = c.balanceCents; } return out; };
  B.same = async (why) => { const k = await B.kiwi(); assert.deepEqual(Object.entries(k).sort(), Object.entries(await B.page()).sort(), 'la page Fournisseurs dit autre chose : ' + why); return k; };
  B.id = async (name) => String((await (await open()).suppliers()).find((s) => s.name === name).id);
  B.debts = async (name) => ((await owing(await open())).find((s) => s.name === name) || { debts: [] }).debts;
  /* La TVA des factures de Kiwi AI, jour par jour. */
  B.vat = async () => (await (await open()).bills('2026-12-01', '2027-02-28')).filter((e) => /^k_/.test(e.id)).map((e) => [e.date, e.vatCents]).sort();
  B.cheques = async () => (await (await open()).cheques()).filter((c) => c.given && c.status === 'issued').map((c) => [c.name, c.cents, c.date]);
  B.owe = (id, row) => owe(X.env, M, { id, row: { supplier: 'Distrib Boissons', amountCents: 120000, vatCents: 20000, date: '2026-12-23', category: 'drinks', note: 'Facture n° F-77', source: 'manual', ...row } }, BY); B.pay = (id, x, now = NOW) => pay(X.env, M, { id, date: TODAY, method: 'transfer', ...x }, BY, now); B.unpay = (id) => pay(X.env, M, { id, off: true }, BY, NOW + 9000);
  return B;
}
const no = (p, code) => assert.rejects(p, (e) => { assert.equal(e.code, code); return true; });

await test('ce qu’on doit : le même total que la page Fournisseurs, après chaque geste et chaque retour', async () => {
  const B = await books(), D = await B.id('Distrib Boissons'), start = await B.same('au départ'); assert.equal(start['Distrib Boissons'], 786000); assert.equal(start['Emballages Plus'], -15000);
  const steps = [['une facture', () => B.owe('k_b1', {}), 906000], ['500 en espèces sur elle', () => B.pay('k_p1', { supplierId: D, amountCents: 50000, method: 'cash', bill: 'k_b1' }), 856000], ['2 000 par virement', () => B.pay('k_p2', { supplierId: D, amountCents: 200000 }), 656000], ['3 000 par chèque', () => B.pay('k_p3', { supplierId: D, amountCents: 300000, method: 'cheque', cheque: { date: '2026-12-30' } }), 356000], ['trop payé', () => B.pay('k_p4', { supplierId: D, amountCents: 900000 }), -544000]];
  for (const [why, go, want] of steps) { await go(); assert.equal((await B.same(why))['Distrib Boissons'], want, why); }
  for (const [id, want] of [['k_p4', 356000], ['k_p3', 656000], ['k_p2', 856000], ['k_p1', 906000]]) { await B.unpay(id); assert.equal((await B.same('retour ' + id))['Distrib Boissons'], want, id); }
  await owe(B.env, B.M, { id: 'k_b1', off: true }, BY); assert.deepEqual(await B.same('tout repris'), start);
});
await test('le même appui deux fois ne paie qu’une fois, et reprendre deux fois ne rend qu’une fois', async () => {
  const B = await books(), D = await B.id('Distrib Boissons'); await B.owe('k_b1', {}); await B.owe('k_b1', {}); assert.equal((await B.same('facture notée deux fois'))['Distrib Boissons'], 906000);
  await owe(B.env, B.M, { id: 'k_b1', off: true }, BY); await B.owe('k_b1', { amountCents: 130000 }); assert.equal((await B.same('annulée puis renotée, corrigée'))['Distrib Boissons'], 916000); await B.owe('k_b1', {}); assert.equal((await B.same('corrigée encore'))['Distrib Boissons'], 906000);
  for (const [id, x] of [['k_a', { amountCents: 100000 }], ['k_c', { amountCents: 100000, method: 'cheque', cheque: { date: '2027-01-04' } }]]) { const one = await B.pay(id, { supplierId: D, ...x }), two = await B.pay(id, { supplierId: D, ...x, amountCents: 999 }, NOW + 4000); assert.deepEqual(two.plan, one.plan, id + ' : le même plan'); }
  assert.equal((await B.same('deux appuis'))['Distrib Boissons'], 706000); assert.equal((await B.cheques()).filter((c) => c[0] === 'Distrib Boissons').length, 1); await B.unpay('k_a'); await no(B.unpay('k_a'), 'gone'); assert.equal((await B.same('repris'))['Distrib Boissons'], 806000);
});
await test('la TVA revient le jour du paiement, part par part, sans un centime de trop', async () => {
  const B = await books(), D = await B.id('Distrib Boissons'); await B.owe('k_b1', { amountCents: 100001, vatCents: 16667 }); assert.deepEqual(await B.vat(), [], 'pas payée, pas de TVA'); let total = 0;
  for (const [id, cents] of [['k_1', 33333], ['k_2', 33333], ['k_3', 33335]]) { const r = await B.pay(id, { supplierId: D, amountCents: cents, bill: 'k_b1' }); assert.equal(r.rows.length, 1); total += r.rows[0].row.vatCents; assert.ok(Math.abs(r.rows[0].row.vatCents - 16667 / 3) < 2); } assert.equal(total, 16667);
  await no(owe(B.env, B.M, { id: 'k_b1', off: true }, BY), 'paid'); await no(B.owe('k_b1', { amountCents: 130000 }), 'paid');
});
await test('un chèque : une seule trace, la TVA attend sa date, et annulé ailleurs il rend la dette', async () => {
  const B = await books(), D = await B.id('Distrib Boissons'); await B.owe('k_b1', {}); const r = await B.pay('k_q', { supplierId: D, amountCents: 120000, method: 'cheque', bill: 'k_b1', cheque: { date: '2027-01-15', number: '0012345' } }); assert.deepEqual(r.rows, [], 'aucune dépense en plus du chèque');
  assert.deepEqual((await B.cheques()).find((c) => c[0] === 'Distrib Boissons'), ['Distrib Boissons', 120000, '2027-01-15']); assert.deepEqual(await B.vat(), [['2027-01-15', 20000]]); assert.equal((await B.same('chèque donné'))['Distrib Boissons'], 786000);
  const c = (await (await B.open()).cheques()).find((x) => x.name === 'Distrib Boissons'); await moveCheque(B.env, B.M, c.id, { requestId: 'essai-01', to: 'cancelled' }, { actor: BY, only: '', today: DAYS }); assert.equal((await B.kiwi())['Distrib Boissons'], 906000); assert.deepEqual(await B.vat(), []);
});
await test('un chèque débité ne se reprend plus ; revenu impayé, il redevient une dette', async () => {
  const B = await books(), V = await B.id('Volailles Chaouia'); for (const id of ['k_x', 'k_y']) await B.pay(id, { supplierId: V, amountCents: 100000, method: 'cheque', cheque: { date: TODAY, number: id } }); const all = (await (await B.open()).cheques()).filter((x) => x.name === 'Volailles Chaouia'); assert.equal(all.length, 2);
  await moveCheque(B.env, B.M, all.find((c) => c.number === 'k_x').id, { requestId: 'essai-02', to: 'debited' }, { actor: BY, only: '', today: DAYS }); await no(B.unpay('k_x'), 'cashed'); const was = (await B.same('débité'))['Volailles Chaouia']; assert.equal(was, 38000);
  await moveCheque(B.env, B.M, all.find((c) => c.number === 'k_y').id, { requestId: 'essai-03', to: 'rejected', reason: 'sans provision' }, { actor: BY, only: '', today: DAYS }); assert.equal((await B.same('revenu'))['Volailles Chaouia'], 138000);
});
await test('ce que la route refuse : rien, trop vieux, demain, sans moyen, un inconnu, et tout autre que le patron', async () => {
  const B = await books(), D = await B.id('Distrib Boissons'), before = await B.same('avant'), P = { supplierId: D, amountCents: 1000 };
  for (const [x, code] of [[{ ...P, amountCents: 0 }, 'amount'], [{ ...P, amountCents: -5 }, 'amount'], [{ ...P, amountCents: 10.5 }, 'amount'], [{ ...P, date: '2026-13-01' }, 'day'], [{ ...P, date: '2026-12-29' }, 'day'], [{ ...P, method: 'troc' }, 'method'], [{ ...P, supplierId: 'personne' }, 'supplier'], [{ ...P, method: 'cheque', cheque: { date: '2027-02-31' } }, 'due']]) await no(B.pay('k_non', x), code);
  for (const [row, code] of [[{ amountCents: 0 }, 'amount'], [{ supplier: ' ' }, 'supplier'], [{ date: 'hier' }, 'day'], [{ due: '2026-02-30' }, 'due'], [{ vatCents: 120000 }, 'vat']]) await no(B.owe('k_non', row), code);
  const KEY = 'banc-dettes-kiwi-ai-secret-01', env = { ...B.env, AUTH_SECRET: KEY }, sid = (c) => c.repeat(32); B.db.prepare('INSERT INTO staff_pins (id, merchant, pin, name, role, created_ts) VALUES (?,?,?,?,?,?)').run('pin-dette', B.M, 'sans-code', 'Sara Banc', 'Manager', NOW); B.db.prepare('INSERT INTO session_tiers (sid, account_id, tier, staff_id, updated_ts) VALUES (?,?,?,?,?)').run(sid('a'), 'acc-atlas', 'manager', 'pin-dette', NOW);
  const post = async (acc, s, body) => (await onRequestPost({ env, request: new Request('https://kiwi.test/api/agent/save', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: `${SESS_COOKIE}=${await makeSession(acc, KEY, 0, s)}` }, body: JSON.stringify({ merchant: B.M, ...body }) }) })).status;
  for (const [acc, s] of [['acc-atlas', sid('a')], ['acc-nour', sid('e')]]) for (const body of [{ op: 'pay', id: 'k_non', ...P, date: TODAY, method: 'cash' }, { op: 'owe', id: 'k_non', row: { supplier: 'X', amountCents: 100, date: TODAY } }]) assert.equal(await post(acc, s, body), 403, acc + ' ' + body.op);
  assert.deepEqual(await B.same('après'), before);
});
await test('le paiement règle la facture choisie, puis les plus anciennes, et garde le reste en avance', () => {
  const D = [{ id: 'a', cents: 300, date: '2026-11-01' }, { id: 'b', cents: 500, date: '2026-12-01', bill: 'b' }, { id: 'c', cents: 200, date: '2026-12-10' }], got = (c, f) => { const r = settle(D, c, f); return [r.parts.map((p) => p.id + p.cents).join(' '), r.rest]; };
  assert.deepEqual(got(400), ['a300 b100', 0]); assert.deepEqual(got(400, 'b'), ['b400', 0]); assert.deepEqual(got(700, 'b'), ['b500 a200', 0]); assert.deepEqual(got(1300), ['a300 b500 c200', 300]); assert.deepEqual(got(0), ['', 0]);
});

/* Refait à la main : jour après jour, ce qui rentre, puis ce qui sort. */
const byHand = (card, have) => { let v = Math.round(have * 100), low = Infinity, day = null; for (const f of card.flow) { v += Math.round(f.v * 100); for (const r of card.rows) if ((r.date < card.flow[0].d ? card.flow[0].d : r.date) === f.d) v -= Math.round(r.amount * 100); if (v < low) { low = v; day = f.d; } } return { end: v / 100, low: low / 100, day }; };
await test('« assez pour tout payer ? » : le jour le plus juste, refait à la main sur un et deux mois', async () => {
  for (const key of ['atlas', 'nour']) for (const until of [undefined, '2027-01']) {
    const shop = await openShop(L.env, L.shops[key].merchant, { now: NOW }), r = await runTool(shop, 'cash_ahead', { until }, 'fr'), c = r.card, H = byHand(c, 0), T = tight(c.flow, c.rows, 0), where = key + ' ' + (until || 'ce mois'); assert.equal(c.flow[0].d, TODAY); assert.equal(c.flow.at(-1).d, until ? '2027-01-31' : '2026-12-31', where);
    assert.ok(Math.abs(T.end - H.end) < 0.02 && Math.abs(T.low - H.low) < 0.02, `${where} : ${JSON.stringify([T.end, T.low, H])}`); assert.equal(T.day, H.day, where); assert.ok(Math.abs(c.rows.reduce((t, x) => t + x.amount, 0) - r.facts.total_to_pay) < 0.02);
    const need = r.facts.cash_needed_today_to_be_safe || 0; assert.ok(byHand(c, need).low >= 0, where + ' : la somme annoncée suffit'); if (need) assert.ok(byHand(c, need - 100).low < 0, where + ' : cent dirhams de moins ne suffisent pas');
    for (const have of [0, 12000, 40000, need]) { const f = (await runTool(shop, 'cash_ahead', { until, cash_now: have }, 'fr')).facts, h = byHand(c, have); assert.equal(f.enough, h.low >= 0, `${where} avec ${have}`); if (h.low >= 0) assert.ok(Math.abs(f.cash_left_after_everything - h.end) < 0.02); else { assert.ok(Math.abs(f.short_by + h.low) < 0.02); assert.equal(f.short_on, h.day); } }
  }
});
await test('une dette ne se paie pas deux fois : ni son chèque, ni sa charge du mois', async () => {
  const B = await books(), rows = async () => (await runTool(await B.open(), 'cash_ahead', { until: '2027-01' }, 'fr')).card.rows, sum = (R) => Math.round(R.reduce((t, x) => t + x.amount, 0) * 100), was = sum(await rows()), D = await B.id('Distrib Boissons');
  await B.pay('k_c', { supplierId: D, amountCents: 300000, method: 'cheque', cheque: { date: '2027-01-10' } }); assert.equal(sum(await rows()), was, 'le chèque remplace la dette'); await B.unpay('k_c'); await B.pay('k_v', { supplierId: D, amountCents: 300000 }); assert.equal(sum(await rows()), was - 300000);
});
await test('les phrases : cinq écritures, aucun trou, et le montant de la fiche', async () => {
  const shop = await openShop(L.env, L.shops.atlas.merchant, { now: NOW }), digits = (t) => t.replace(/(?<=\d)[\s\u202f\u00a0,](?=\d{3})/g, '');
  for (const [tool, args, want] of [['owed', {}, 13120], ['owed', { supplier: 'Distrib' }, 7860], ['cheques', {}, 6700], ['cash_ahead', {}, 70576], ['cash_ahead', { cash_now: 40000 }, 10155], ['cash_ahead', { cash_now: 12000 }, 17845], ['change', { kind: 'pay', supplier: 'Distrib', amount: 2000 }, 5860], ['change', { kind: 'pay', supplier: 'Distrib', amount: 9000 }, 1140], ['change', { kind: 'owe', supplier: 'Atlas Froid', amount: 3000, due: '2027-01-15' }, 3000]]) for (const l of LANGS) {
    const t = say(tool, { ...(await runTool(shop, tool, args, l)), args }, l), at = `${tool} ${JSON.stringify(args)} ${l} : ${t}`; assert.ok(t && !/undefined|NaN|null|\[object|nobody named|no date given/.test(t), at); assert.ok(digits(t).includes(String(want)), at); assert.ok(!/[\u2014\u2013]/.test(t), 'pas de tiret long : ' + at); assert.equal((t.match(/\*\*/g) || []).length % 2, 0, at); if (['fr', 'en', 'az'].includes(l)) assert.ok(!/[\u0621-\u064a]/.test(t), at); }
  for (const x of [{ id: 'owed', amount: 3000, first: 'Distrib Boissons', late: 10, more: 1 }, { id: 'owed', amount: 3000, first: 'Distrib Boissons', days: 2, due: '2026-12-26' }, { id: 'cheque', given: true, amount: 4200, first: 'Torréfaction Médina', days: 1, due: '2026-12-25' }, { id: 'cheque', given: false, amount: 3600, first: 'Hôtel Al Boustane', days: 0, due: TODAY, more: 2 }]) for (const l of ['fr', 'en', 'ar']) { const r = sayRow(x, l); assert.ok(r && r.title && r.text && r.button && !/undefined|NaN/.test(JSON.stringify(r)), l + ' ' + JSON.stringify(r)); }
});
console.log(`l'argent à payer : ${n} groupes, tout est juste.`);
