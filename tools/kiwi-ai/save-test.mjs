/* Kiwi AI · ce que le patron valide : écrit une fois, au bon endroit, par lui seul.
 *
 *   node tools/kiwi-ai/save-test.mjs
 *
 * La vraie route (functions/api/agent/save.js) sur les deux commerces d'essai, avec de vraies sessions. */
import assert from 'node:assert/strict';
import { localShops } from './shop-local.mjs';
import { NOW } from './world.mjs';
import { openShop } from '../../functions/api/agent/_shop-data.js';
import { lookup } from '../../functions/api/agent/_door.js';
import { onRequestPost } from '../../functions/api/agent/save.js';
import { mergeDocs } from '../../assets/expenses/engine.js';
import { makeSession, tillToken, employeeToken, SESS_COOKIE, TILL_COOKIE, EMPLOYEE_COOKIE } from '../../functions/auth/_lib.js';

const L = await localShops(), KEY = 'banc-ecriture-kiwi-ai-secret-01', env = { ...L.env, AUTH_SECRET: KEY }, db = L.db, shop = L.shops.atlas.merchant, next = L.shops.nour.merchant, sid = (c) => c.repeat(32);
const sess = async (acc, s) => `${SESS_COOKIE}=${await makeSession(acc, KEY, 0, s)}`, owner = await sess('acc-atlas', sid('b')), neighbour = await sess('acc-nour', sid('e'));
const post = async (cookie, body, merchant = shop) => { const r = await onRequestPost({ env, request: new Request('https://kiwi.test/api/agent/save', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify({ merchant, ...body }) }) }); return { status: r.status, ...(await r.json()) }; };
const doc = (f, m = shop) => { const r = db.prepare('SELECT data FROM store_docs WHERE merchant = ? AND feature = ?').get(m, f); return r ? JSON.parse(r.data) : null; }, open = (k = 'atlas') => openShop(L.env, L.shops[k].merchant, { now: NOW }), ask = async (name, args, k) => lookup(await open(k), name, args, 'fr', { owner: true });
let n = 0; const test = async (name, fn) => { await fn(); n++; console.log('✓', name); };

await test('le patron seul écrit : ni gérant, ni caisse, ni employé, ni voisin, ni tableau de bord verrouillé', async () => {
  db.prepare('INSERT INTO staff_pins (id, merchant, pin, name, role, created_ts) VALUES (?,?,?,?,?,?)').run('pin-ecrit', shop, 'sans-code', 'Sara Banc', 'Manager', NOW);
  db.prepare('INSERT INTO session_tiers (sid, account_id, tier, staff_id, updated_ts) VALUES (?,?,?,?,?)').run(sid('a'), 'acc-atlas', 'manager', 'pin-ecrit', NOW); db.prepare('INSERT INTO session_locks (sid, account_id, locked_ts) VALUES (?,?,?)').run(sid('d'), 'acc-atlas', NOW);
  const before = JSON.stringify([doc('kiwiai'), doc('expenses')]), row = { date: '2026-12-24', amountCents: 5000, category: 'other', method: 'cash' };
  for (const [who, cookie] of [['personne', ''], ['une caisse', `${TILL_COOKIE}=${await tillToken(KEY, shop)}`], ['un employé', `${EMPLOYEE_COOKIE}=${await employeeToken(KEY, { merchant: shop, staffId: 'x' })}`], ['le voisin', neighbour], ['un gérant', await sess('acc-atlas', sid('a'))], ['un tableau verrouillé', await sess('acc-atlas', sid('d'))]])
    for (const body of [{ op: 'note', id: 'n-1', text: 'x' }, { op: 'tax', answers: { regime: 'ae' } }, { op: 'expense', id: 'kai_1', row }, { op: 'bill', id: 'e1', ref: 'F-1' }]) assert.equal((await post(cookie, body)).status, 403, `${who} écrit ${body.op}`);
  assert.equal(JSON.stringify([doc('kiwiai'), doc('expenses')]), before); assert.equal((await post(owner, { op: 'note', id: 'n-1', text: 'x' }, next)).status, 403, 'pas chez le voisin');
});
await test('l’objectif, le rappel et la note : gardés, relus par Kiwi, effacés', async () => {
  const g = await post(owner, { op: 'goal', month: '2027-01', amount: 260000 }); assert.equal(g.status, 200); const G = await ask('goal', { month: '2027-01' }); assert.equal(G.card.goal, 260000); assert.equal(G.card.saved, true);
  await post(owner, { op: 'reminder', id: 'r-1', text: 'Appeler le plombier', day: '2026-12-24' }); await post(owner, { op: 'reminder', id: 'r-2', text: 'Payer Sysco', day: '2026-12-30' }); const today = async () => (await ask('today_list', {})).card.rows.filter((r) => r.id === 'reminder').map((r) => r.text);
  assert.deepEqual(await today(), ['Appeler le plombier'], 'le rappel sort le jour dit, pas avant'); await post(owner, { op: 'reminder', id: 'r-1', done: true }); assert.deepEqual(await today(), []); assert.equal(doc('kiwiai').reminders.length, 2); await post(owner, { op: 'reminder', id: 'r-1', done: false }); assert.deepEqual(await today(), ['Appeler le plombier'], 'annuler le remet');
  await post(owner, { op: 'note', id: 'n-1', text: 'Fermé  le\u0000 1er janvier' }); assert.deepEqual(doc('kiwiai').notes.map((x) => x.text), ['Fermé le 1er janvier']); await post(owner, { op: 'note', id: 'n-1', off: true }); await post(owner, { op: 'goal', month: '2027-01', amount: null }); assert.deepEqual([doc('kiwiai').notes, doc('kiwiai').goals], [[], {}]);
  assert.equal(doc('kiwiai').tax.regime, 'reel', 'le reste du document ne bouge pas');
});
await test('l’entretien : une réponse remplace l’autre, null efface, une valeur imprévue est refusée', async () => {
  assert.equal((await post(owner, { op: 'tax', answers: { tvaMonthly: false } })).tax.tvaMonthly, false); assert.match((await ask('taxes', { what: 'vat' })).card.title, /trimestre/i, 'la TVA passe au trimestre'); assert.equal((await post(owner, { op: 'tax', answers: { tvaMonthly: null } })).tax.tvaMonthly, undefined); await post(owner, { op: 'tax', answers: { tvaMonthly: true } });
  for (const answers of [{ regime: 'paradis' }, { dependents: 40 }, { dependents: '2' }, { startedOn: 'hier' }, { startedOn: '2026-02-31' }, { vat: 'oui' }, { vatCredit: -4 }, {}, { __proto__: { regime: 'ae' } }, { admin: true }]) assert.equal((await post(owner, { op: 'tax', answers })).status, 400, JSON.stringify(answers));
  assert.equal(doc('kiwiai').tax.regime, 'reel'); assert.equal(doc('kiwiai').tax.admin, undefined);
});
await test('« je ne sais pas », le crédit de départ et « c’est déposé » : gardés, relus, effacés d’un geste', async () => {
  const was = doc('kiwiai').tax, r = await post(owner, { op: 'tax', answers: { older: true, vatCredit: 1200.505, vatCreditFrom: '2026-11', unsure: ['vat', 'vat', 'code', 'opened'] } }); assert.deepEqual([r.tax.older, r.tax.vatCredit, r.tax.vatCreditFrom, r.tax.unsure], [true, 1200.51, '2026-11', ['vat', 'opened']]);
  assert.equal((await ask('taxes', { what: 'vat' })).card.carried, 1200.51); assert.deepEqual((await ask('taxes', { what: 'profile' })).card.answers.unsure, ['vat', 'opened']);
  for (const answers of [{ unsure: 'vat' }, { vatCreditFrom: '2026-13' }, { vatCreditFrom: 202611 }, { older: 1 }, { vatRate: 14 }, { vatRate: '20' }]) assert.equal((await post(owner, { op: 'tax', answers })).status, 400, JSON.stringify(answers));
  const f = await post(owner, { op: 'filed', id: 'tva:2026-11', amount: 13519.5, credit: 0 }); assert.equal(f.status, 200); assert.equal(f.filed['tva:2026-11'].amount, 13519.5); assert.ok(!(await ask('taxes', { what: 'dates' })).card.rows.some((x) => x.id === 'tva:2026-11')); assert.equal((await ask('taxes', { what: 'vat', period: '2026-12' })).card.carried, 0);
  const off = await post(owner, { op: 'filed', id: 'tva:2026-11', off: true }); assert.deepEqual(off.filed, {}); assert.ok((await ask('taxes', { what: 'dates' })).card.rows.some((x) => x.id === 'tva:2026-11'), 'annuler remet la date');
  for (const id of ['tva', 'tva:2026-13', 'tva:2026-T5', 'loyer:2026-11', '__proto__', 'tva:2026-11 ', { x: 1 }, null]) assert.equal((await post(owner, { op: 'filed', id })).status, 400, JSON.stringify(id)); assert.equal((await post(neighbour, { op: 'filed', id: 'tva:2026-11' })).status, 403);
  /* « Tout effacer » : il ne reste que l'heure ; on remet ensuite les réponses d'avant. */
  const bare = await post(owner, { op: 'tax', answers: Object.fromEntries(Object.keys(r.tax).filter((k) => k !== 'at').map((k) => [k, null])) }); assert.deepEqual(Object.keys(bare.tax), ['at']); assert.equal((await ask('taxes', { what: 'profile' })).card.done, false);
  const { at, activity, ...back } = was; await post(owner, { op: 'tax', answers: { ...back, activity } }); assert.equal(doc('kiwiai').tax.regime, 'reel'); assert.equal(doc('kiwiai').tax.unsure, undefined);
});
await test('une dépense : dans le registre de la page Dépenses, une seule fois, et elle se retire', async () => {
  const row = { date: '2026-12-24', amountCents: 120000, category: 'supplier', method: 'transfer', supplier: 'Distrib Boissons', note: 'Facture DB-991', vatCents: 20000 }, body = { op: 'expense', id: 'kai_test1', row }, was = doc('expenses').list.length, spent = async () => (await ask('expenses', { period: 'today' })).facts.total;
  const before = await spent(), one = await post(owner, body); assert.equal(one.status, 200); assert.equal(one.row.source, 'manual'); await post(owner, body); assert.equal(doc('expenses').list.length, was + 1, 'un double appui n’ajoute rien'); assert.equal(await spent(), before + 1200); assert.deepEqual(mergeDocs(doc('expenses'), { list: [] }).list.find((r) => r.id === 'kai_test1').note, 'Facture DB-991', 'la page Dépenses la garde telle quelle');
  const off = await post(owner, { op: 'expense', id: 'kai_test1', off: true }); assert.equal(off.row.deleted, true); assert.ok(off.row.updatedAt > one.row.updatedAt); assert.equal(await spent(), before); assert.equal(mergeDocs(doc('expenses'), { list: [one.row] }).list.find((r) => r.id === 'kai_test1').deleted, true, 'un autre appareil en retard ne la fait pas revenir');
  for (const bad of [{ ...row, amountCents: 0 }, { ...row, amountCents: 1.5 }, { ...row, amountCents: '900' + 'x' }, { ...row, date: '2026-13-01' }, { ...row, vatCents: 130000 }]) assert.equal((await post(owner, { op: 'expense', id: 'kai_bad', row: bad })).status, 400, JSON.stringify(bad)); assert.ok(!doc('expenses').list.some((r) => r.id === 'kai_bad'));
});
await test('le relevé du fournisseur suit : inscrit une fois, retiré avec la dépense, jamais bloquant', async () => {
  const L2 = () => db.prepare("SELECT direction, amount_cents, archived FROM money_ledger WHERE merchant = ? AND expense_id = 'kai_rel' AND archived = 0 ORDER BY direction").all(shop).map((r) => [r.direction, r.amount_cents]), row = { date: '2026-12-23', amountCents: 84000, category: 'drinks', method: 'transfer', supplier: 'Distrib Boissons', note: '' };
  const { createSupplier } = await import('../../functions/api/_suppliers.js'); if (!db.prepare('SELECT 1 FROM suppliers WHERE merchant = ? AND name = ?').get(shop, 'Distrib Boissons')) await createSupplier(env, shop, { name: 'Distrib Boissons' }, { source: 'banc' });
  const one = await post(owner, { op: 'expense', id: 'kai_rel', row }); assert.equal(one.linked, true); assert.deepEqual(L2(), [['in', 84000], ['out', 84000]]); await post(owner, { op: 'expense', id: 'kai_rel', row }); assert.equal(L2().length, 2, 'un double appui ne double pas le relevé');
  await post(owner, { op: 'expense', id: 'kai_rel', off: true }); assert.deepEqual(L2(), []); const none = await post(owner, { op: 'expense', id: 'kai_sans', row: { ...row, supplier: 'Marjane' } }); assert.deepEqual([none.status, none.linked], [200, false], 'un nom sans fiche n’en crée pas une'); await post(owner, { op: 'expense', id: 'kai_sans', off: true });
});
await test('une facture complétée devient déductible : le numéro, puis l’ICE du fournisseur', async () => {
  const V = async () => (await ask('taxes', { what: 'vat', period: '2026-11' })).card, a = await V(), noRef = a.refused.find((b) => b.fix && b.why.includes('no-ref')), noIce = a.refused.find((b) => b.fix && b.why.includes('no-ice')); assert.ok(noRef && noIce, JSON.stringify(a.refused));
  const r = await post(owner, { op: 'bill', id: noRef.id, ref: 'DB-2231' }); assert.equal(r.status, 200, JSON.stringify(r)); const b = await V(); assert.ok(Math.abs(b.in - a.in - noRef.vat) < 0.01, 'sa TVA passe dans les factures'); assert.ok(b.due < a.due); assert.ok(!b.refused.some((x) => x.id === noRef.id));
  await post(owner, { op: 'bill', id: noIce.id, ice: '001 523 456 000 023' }); const c = await V(); assert.ok(!c.refused.some((x) => x.id === noIce.id && x.why.includes('no-ice'))); assert.equal(db.prepare('SELECT ice FROM suppliers WHERE merchant = ? AND name = ?').get(shop, noIce.supplier).ice, '001523456000023');
  for (const bad of [{ ref: '<b>' }, { ref: 'sans' }, { ice: '123' }, {}]) assert.equal((await post(owner, { op: 'bill', id: noRef.id, ...bad })).status, 400, JSON.stringify(bad)); assert.equal((await post(owner, { op: 'bill', id: 'inconnue', ref: 'F-12' })).status, 404);
});
await test('« c’est déposé » garde la marque des factures comptées, et rien d’autre', async () => {
  const c = (await ask('taxes', { what: 'vat', period: '2026-11' })).card, f = async (x, id = 'tva:2026-11') => { const r = await post(owner, { op: 'filed', id, amount: c.due, credit: 0, ...x }); assert.equal(r.status, 200); return r.filed[id].bills; }; assert.ok(c.counted.length >= 4);
  assert.equal(await f({ bills: c.counted }), c.counted); assert.equal(await f({ bills: '' }), ''); for (const bills of [undefined, 7, ['ab12'], 'abc', 'AB12', 'ab 1', '<b>x', 'ab12'.repeat(1501)]) assert.equal(await f({ bills }), undefined, String(bills).slice(0, 12)); assert.equal(await f({ bills: 'ab12' }, 'cnss:2026-11'), undefined, 'la CNSS n’a pas de factures'); for (const id of ['tva:2026-11', 'cnss:2026-11']) await post(owner, { op: 'filed', id, off: true }); assert.deepEqual(doc('kiwiai').filed, {});
});
await test('une facture sans numéro, payée par chèque ou en deux fois : son numéro la suit', async () => {
  const D = String(db.prepare('SELECT id FROM suppliers WHERE merchant = ? AND name = ?').get(shop, 'Volailles Chaouia').id), V = async () => (await ask('taxes', { what: 'vat', period: '2026-12' })).card, row = { supplier: 'Volailles Chaouia', date: '2026-12-20', category: 'meat', note: 'Dindes', source: 'manual' }, ok = async (b) => { const r = await post(owner, b); assert.equal(r.status, 200, JSON.stringify(r)); return r; };
  await ok({ op: 'owe', id: 'k_chq', row: { ...row, amountCents: 120000, vatCents: 20000 } }); await ok({ op: 'pay', id: 'p_chq', supplierId: D, amountCents: 120000, method: 'cheque', date: '2026-12-23', bill: 'k_chq', cheque: { date: '2026-12-23', number: '771' } }); const a = await V(), gap = a.refused.find((b) => b.id.startsWith('p_chq')); assert.deepEqual([gap.why, gap.vat], [['no-ref'], 200]);
  await ok({ op: 'bill', id: gap.id, ref: 'VC-901' }); const b = await V(); assert.ok(!b.refused.some((x) => x.id === gap.id)); assert.ok(Math.abs(b.in - a.in - 200) < 0.01); assert.equal(doc('kiwiai').bills.k_chq.ref, 'VC-901');
  /* Moitié maintenant, moitié plus tard : le numéro donné entre les deux vaut pour les deux, et la page Fournisseurs le montre. */
  await ok({ op: 'owe', id: 'k_two', row: { ...row, amountCents: 240000, vatCents: 40000 } }); await ok({ op: 'pay', id: 'p_un', supplierId: D, amountCents: 120000, method: 'transfer', date: '2026-12-23', bill: 'k_two' }); const c = await V(), half = c.refused.find((x) => x.id.startsWith('p_un')); assert.ok(half.fix); await ok({ op: 'bill', id: half.id, ref: 'VC-902' });
  assert.equal(db.prepare("SELECT ref FROM money_ledger WHERE merchant = ? AND idem_key LIKE 'kiwi:k_two:%' AND archived = 0").get(shop).ref, 'VC-902'); await ok({ op: 'pay', id: 'p_deux', supplierId: D, amountCents: 120000, method: 'card', date: '2026-12-24', bill: 'k_two' }); const d = await V(); assert.ok(!d.refused.some((x) => /^p_/.test(x.id)), JSON.stringify(d.refused)); assert.ok(Math.abs(d.in - b.in - 400) < 0.01, 'acompte et solde : le même numéro, deux paiements, deux parts');
  assert.equal((await post(owner, { op: 'bill', id: 'p_un_9', ref: 'F-12' })).status, 404); for (const id of ['p_deux', 'p_un', 'p_chq']) await ok({ op: 'pay', id, off: true }); for (const id of ['k_chq', 'k_two']) await ok({ op: 'owe', id, off: true }); assert.equal((await V()).in, a.in);
});
await test('deux écritures en même temps : aucune ne se perd', async () => {
  const R = await Promise.all([1, 2, 3].map((i) => post(owner, { op: 'note', id: 'para-' + i, text: 'note ' + i }))), kept = doc('kiwiai').notes.map((x) => x.id).sort(); assert.deepEqual(R.filter((r) => r.status === 200).length, kept.length); assert.deepEqual(kept, ['para-1', 'para-2', 'para-3']);
});
await test('relire les prix avant d’appliquer : le patron et qui a le droit, avec le seul prix', async () => {
  const S = await open(), menu = (await S.menu()).items.slice(0, 2), ids = menu.map((i) => i.id), r = await lookup(S, 'now', { ids: [...ids, 'rien'] }, 'fr', { owner: true }); assert.deepEqual(r.card.rows.map((x) => [x.id, x.price]), menu.map((i) => [i.id, i.price]));
  assert.ok((await lookup(S, 'now', { ids }, 'fr', { owner: false, may: async (p) => p === 'catalog.price' })).card.rows.every((x) => Object.keys(x).sort().join() === 'id,on,price,src')); assert.equal((await lookup(S, 'now', { ids }, 'fr', { owner: false, may: async () => false })).ask, 'owner-only'); assert.equal((await lookup(S, 'now', { ids }, 'fr', null)).ask, 'owner-only');
});
await test('le numéro CNSS et la famille d’un salarié : au patron seul, sur le bulletin, jamais au modèle ni sur la page de stockage', async () => {
  const S = await open(), who = (await S.team()).members.find((m) => m.pay > 0), put = (more, cookie = owner) => post(cookie, { op: 'person', id: who.id, ...more }), was = doc('kiwiai');
  for (const [name, cookie] of [['personne', ''], ['le voisin', neighbour], ['une caisse', `${TILL_COOKIE}=${await tillToken(KEY, shop)}`], ['un gérant', await sess('acc-atlas', sid('a'))]]) assert.equal((await put({ cnss: '123456789' }, cookie)).status, 403, name);
  const one = await put({ cnss: ' 123 456 789 ' }); assert.equal(one.status, 200); assert.deepEqual([doc('kiwiai').people[who.id].cnss, doc('kiwiai').people[who.id].family], ['123456789', undefined]); await put({ family: 3 }); assert.deepEqual([doc('kiwiai').people[who.id].cnss, doc('kiwiai').people[who.id].family], ['123456789', 3], 'l’un ne touche pas à l’autre');
  for (const bad of [{ cnss: '123' }, { cnss: '12345678901' }, { family: 7 }, { family: -1 }, { family: '2' }, { family: 1.5 }]) assert.equal((await put(bad)).status, 400, JSON.stringify(bad)); for (const id of ['__', '', null, 'a b', { x: 1 }, '__proto__', 'constructor']) assert.equal((await post(owner, { op: 'person', id, family: 1 })).status, 400, JSON.stringify(id)); assert.equal(doc('kiwiai').people[who.id].family, 3);
  /* Le bulletin les porte ; ce que lit le modèle, non. */
  const F = await lookup(await open(), 'file', { kind: 'payslip', person: who.name, period: '2026-11' }, 'fr', { owner: true }); assert.equal(F.card.person.cnss, '123456789'); assert.doesNotMatch(JSON.stringify(F.facts), /123456789/); const T2 = await lookup(await open(), 'team', {}, 'fr', { owner: true }); assert.doesNotMatch(JSON.stringify(T2), /123456789/);
  const { onRequestGet } = await import('../../functions/api/store.js'), r = await onRequestGet({ env, request: new Request(`https://kiwi.test/api/store?merchant=${shop}&feature=kiwiai`, { headers: { Cookie: `${TILL_COOKIE}=${await tillToken(KEY, shop)}` } }) }); assert.ok(r.status >= 400, `une caisse lit la mémoire : ${r.status}`); assert.doesNotMatch(await r.text(), /123456789/);
  await put({ cnss: null, family: 0 }); assert.equal(doc('kiwiai').people[who.id], undefined, 'vidé, il ne reste rien'); assert.deepEqual({ ...doc('kiwiai'), people: undefined, at: undefined }, { ...was, people: undefined, at: undefined });
});
console.log(`\n${n} groupes, tout est juste.`);
