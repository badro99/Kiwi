#!/usr/bin/env node
/* Une part d'addition encaissée au téléphone, annulée à la caisse, puis réglée de nouveau.
 *
 *   node tools/share-cancelled-elsewhere-test.mjs
 *
 * Joué à la main le 25 décembre 2026, table 2, 140,50 MAD en deux parts de 70,25 :
 *   · le téléphone gardait « 1 / 2 réglées » pour toujours : le serveur lui disait combien
 *     la visite avait réglé, jamais quelle part était annulée. Il n'encaissait plus que
 *     l'autre moitié ;
 *   · réglée de nouveau dans la minute, la part portait la référence de l'annulée
 *     (« 1 · Part 1 ») : la caisse sortait les DEUX de son journal, son Z comptait 70,25 MAD
 *     d'espèces en moins et le stock revenait deux fois ;
 *   · dans Annuler une vente, elle s'appelait « 11 · Part 1 » : aucune table où la chercher.
 * Le vrai GET /api/order/queue sur le vrai schéma, et les vraies fonctions du téléphone et de la caisse. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import caisseTestSource from './caisse-test-source.cjs';
import serveurSource from './serveur-source.cjs';
import { declaration } from './js-declarations.cjs';
import { employeeToken, EMPLOYEE_COOKIE, tillToken, TILL_COOKIE } from '../functions/auth/_lib.js';
import * as queue from '../functions/api/order/queue.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let checks = 0;
const ok = (cond, msg, detail) => { assert.ok(cond, msg + (detail === undefined ? '' : ' · ' + JSON.stringify(detail))); checks++; console.log('  ✓ ' + msg); };

/* ── 1 · le serveur nomme les ventes annulées d'une visite ouverte ─────────── */
const SECRET = 'test-secret-for-this-process-only', M = 'resto-part', STAFF = 'mem-sara', NOW = Date.now();
const db = new DatabaseSync(':memory:');
db.exec(fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8'));
const env = { AUTH_SECRET: SECRET, DB: {
  prepare(sql) {
    let args = [];
    const st = {
      bind(...a) { args = a.map((v) => (v === undefined ? null : v)); return st; },
      first() { const r = db.prepare(sql).get(...args); return r === undefined ? null : r; },
      all() { return { results: db.prepare(sql).all(...args) }; },
      run() { const r = db.prepare(sql).run(...args); return { success: true, meta: { changes: r.changes } }; },
      _exec() { return /^\s*(SELECT|WITH)/i.test(sql) ? { success: true, ...st.all() } : st.run(); },   /* comme D1 : un lot rend aussi ses lectures */
    };
    return st;
  },
  batch(list) { return list.map((s) => s._exec()); },
} };
const exec = (sql, ...a) => db.prepare(sql).run(...a);
const doc = (feature, data) => exec('INSERT OR REPLACE INTO store_docs (merchant, feature, data, rev, updated_ts) VALUES (?, ?, ?, 1, ?)', M, feature, JSON.stringify(data), NOW);
exec('INSERT INTO merchant_config (merchant, features, updated_ts) VALUES (?, ?, ?)', M, JSON.stringify({ orderpro: true }), NOW);
exec('INSERT INTO menus (merchant, data, updated_ts) VALUES (?, ?, ?)', M, JSON.stringify({ stations: [{ id: 'kitchen' }], kitchenId: 'kitchen',
  cats: [{ id: 'c1', station: 'kitchen' }], items: [{ id: 'i1', name: 'Tajine', price: 72.5, catId: 'c1', avail: true }, { id: 'i2', name: 'Kefta', price: 68, catId: 'c1', avail: true }] }), NOW);
const member = { id: STAFF, firstName: 'Sara', lastName: 'K', email: 's@k.c', function: 'Serveur', venueSlug: M };
doc('employee-access', { members: [member] }); doc('team', { members: [member] });
doc('attendance', { entries: [{ memberId: STAFF, inTs: NOW - 3600000 }] });
doc('floorplan', { tables: [{ num: '2' }, { num: '3' }], staff: [] });
const till = `${TILL_COOKIE}=${await tillToken(SECRET, M)}`;
const waiter = `${EMPLOYEE_COOKIE}=${await employeeToken(SECRET, { merchant: M, staffId: STAFF })}`;
const call = async (method, query, body, cookie) => {
  const request = new Request('https://kiwi.test/api/order/queue' + query, { method, headers: { 'Content-Type': 'application/json', Cookie: cookie }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const r = await (method === 'POST' ? queue.onRequestPost : queue.onRequestGet)({ request, env });
  return r.json().catch(() => null);
};
const round = async (id, table) => {
  await call('POST', '', { merchant: M, create: { id, mode: 'table', table, server: 'Sara', lines: [{ uid: id + 'a', id: 'i1', name: 'Tajine', qty: 1, unitPrice: 72.5 }, { uid: id + 'b', id: 'i2', name: 'Kefta', qty: 1, unitPrice: 68 }] } }, till);
  return String((db.prepare('SELECT session_id FROM orders WHERE id = ?').get(id) || {}).session_id || '');
};
const visit = await round('ord-table-2', '2'), other = await round('ord-table-3', '3');
assert.ok(visit && other && visit !== other, 'deux tables ouvertes');
const sale = (id, session, voided) => exec("INSERT INTO sales (id, merchant, amount, amount_cents, method, label, ref, ts, session_id, void_ts) VALUES (?, ?, 70.25, 7025, 'cash', 'x', '1 · Part 1', ?, ?, ?)", id, M, NOW, session, voided ? NOW : null);
const seat = async (cookie, role, id) => ((await call('GET', `?merchant=${M}&since=0${role}`, null, cookie)).sessions || []).find((s) => String(s.id) === id);
sale('part-1', visit);
let phoneSeat = await seat(waiter, '&role=service', visit);
ok(phoneSeat.creditCents === 7025 && !('voided' in phoneSeat), 'une part réglée : 70,25 déjà payés, rien d\'annulé à dire', phoneSeat);
exec('UPDATE sales SET void_ts = ? WHERE id = ?', NOW, 'part-1');
phoneSeat = await seat(waiter, '&role=service', visit);
ok(phoneSeat.creditCents == null && JSON.stringify(phoneSeat.voided) === '["part-1"]', 'annulée à la caisse : plus rien de payé, et le téléphone reçoit son numéro', phoneSeat);
sale('part-1b', visit);
phoneSeat = await seat(waiter, '&role=service', visit);
ok(phoneSeat.creditCents === 7025 && JSON.stringify(phoneSeat.voided) === '["part-1"]', 'réglée de nouveau : seule la nouvelle compte, l\'ancienne reste nommée', phoneSeat);
ok(!('voided' in (await seat(waiter, '&role=service', other))), 'la table voisine ne reçoit rien');
ok(!('voided' in (await seat(till, '', visit))) && (await seat(till, '', visit)).creditCents === 7025, 'la caisse garde sa réponse d\'avant : elle connaît ses annulations');

/* ── 2 · le téléphone rouvre la part, et elle seule ────────────────────────── */
const follow = fs.readFileSync(path.join(ROOT, 'assets/serveur/open-table-follow.mjs'), 'utf8').replace(/^export /gm, '');
const names = serveurSource.core('    const madFormat', '    /* ---------- Employee language');
function phone(lang = 'fr') {
  const c = vm.createContext({ Object, Array, String, Number, Set, Map, JSON, Math, Intl, RegExp, SV_DEMO: false, tables: { 2: {}, T4: {}, 'Terrasse 3': {} },
    tableSplits: new Map(), serviceTableSessions: new Map([['2', 'v1'], ['T4', 'v4']]), splitState: {}, forgotten: [], painted: 0, said: [], stored: [],
    localStorage: { setItem: (k, v) => c.stored.push(v), getItem: () => null, removeItem() {} },
    serviceNorm: (v) => String(v || '').trim().toLowerCase(), employeePick: (fr, en, ar) => ({ fr, en, ar })[lang], toast: (m) => c.said.push(m),
    employeePaymentRefForget: (k) => c.forgotten.push(k), renderSplitFlow: () => { c.painted++; }, svSplitKey: () => 'k', splitStorageKey: () => 'k', svSlug: () => 'resto' });
  vm.runInContext(names + '\n' + serveurSource.functions(['serviceTableId', 'saveSplitFlow']) + '\n' + follow, c);
  return c;
}
const flow = (visitId) => ({ v: 2, mode: 'equal', totalCents: 14050, id: 'f1', visit: visitId, paidCount: 1,
  parts: [{ amountCents: 7025, tipCents: 300, paid: true, payMethod: 'cash', saleId: 'part-1' }, { amountCents: 7025, tipCents: 0, paid: false, payMethod: null }] });
{
  const c = phone(); const saved = flow('v1');
  c.tableSplits.set('2', saved); c.splitState = { tableId: '2', flow: { id: 'f1', visit: 'v1', parts: saved.parts, paidCount: 1 } };
  c.__s = [{ id: 'v1', mode: 'table', table: '2', voided: ['part-1'] }];
  vm.runInContext('releaseVoidedShares(__s)', c);
  const split = c.tableSplits.get('2'), p = split.parts[0];
  ok(split.paidCount === 0 && p.paid === false && p.payMethod === null && !p.saleId, 'la part annulée redevient à régler (0 / 2)', split);
  ok(p.amountCents === 7025 && p.tipCents === 300 && split.parts.length === 2, 'son montant et son pourboire ne bougent pas');
  ok(JSON.stringify(c.forgotten) === '["2:split:0"]', 'le prochain paiement prend un numéro neuf, pas celui de la vente annulée', c.forgotten);
  ok(c.splitState.flow.paidCount === 0 && c.painted === 1, 'la fiche de partage ouverte se redessine');
  ok(c.said.length === 1 && c.said[0] === 'Table 2 · part 1 annulée à la caisse, à encaisser de nouveau', 'et le serveur le lit', c.said);
  Object.assign(split.parts[0], { paid: true, payMethod: 'cash', saleId: 'part-1b' }); split.paidCount = 1;
  vm.runInContext('releaseVoidedShares(__s)', c);
  ok(c.tableSplits.get('2').parts[0].paid === true && c.said.length === 1, 'réglée de nouveau, elle reste réglée : la même liste, relue à chaque sondage, ne la rouvre plus');
}
{
  const c = phone(); c.tableSplits.set('2', flow('v0')); c.__s = [{ id: 'v1', mode: 'table', table: '2', voided: ['part-1'] }];
  vm.runInContext('releaseVoidedShares(__s); releaseVoidedShares(undefined); releaseVoidedShares([{ id: "v9", table: "9", voided: ["x"] }, { id: "v1", table: "2" }])', c);
  ok(c.tableSplits.get('2').parts[0].paid === true && !c.said.length, 'le partage d\'une autre visite, une table inconnue, une réponse sans annulation : rien ne bouge');
}
for (const [lang, re] of [['en', /^Table 2 · share 1 cancelled at the till, collect it again$/], ['ar', /^الطاولة 2 · أُلغي الجزء 1 في الصندوق، يجب تحصيله من جديد$/]]) {
  const c = phone(lang); c.tableSplits.set('2', flow('v1')); c.__s = [{ id: 'v1', mode: 'table', table: '2', voided: ['part-1'] }];
  vm.runInContext('releaseVoidedShares(__s)', c);
  ok(re.test(c.said[0]), `en ${lang} aussi`, c.said);
}

/* ── 3 · les mots et les montants du téléphone ────────────────────────────── */
{
  const c = phone(), say = (code) => vm.runInContext(code, c).replace(/[\u00a0\u202f]/g, ' ');
  ok(say('fmtMAD(140.5)') === '140,50 MAD' && say('fmtMAD(72.5)') === '72,50 MAD', '140,50 se lit 140,50, plus 141');
  ok(say('fmtMAD(68)') === '68 MAD' && say('fmtMAD(1240)') === '1 240 MAD' && say('fmtMAD(0.1 + 0.2)') === '0,30 MAD' && say('fmtMAD(null)') === '0 MAD', 'un montant rond reste court');
  ok(say('svTable("2")') === 'Table 2' && say('svTable("T4")') === 'T4' && say('svTable("Terrasse 3")') === 'Terrasse 3', '« 2 » se lit « Table 2 », un nom se lit tel quel');
  ok(say('svSaleLabel("2", "11")') === 'Table 2 #11' && say('svSaleLabel("2", "11", 1)') === 'Table 2 #11 · part 1' && say('svSaleLabel("T4", "Commande")') === 'Table T4', 'le nom d\'une vente est celui que la caisse écrit');
}

/* ── 4 · la caisse ne sort que la vente annulée ───────────────────────────── */
const live = caisseTestSource.FILES.map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n');
function register(journal) {
  const back = [];
  const c = vm.createContext({ Object, Array, String, Number, Set, Map, Date, JSON, Math, RegExp, Boolean, journal, back, activeCloudSaleIds: new Set(),
    storeIsReal: () => true, currentMerchantSlug: () => M, $: () => null, refundOriginalFor: () => null, renderShiftStats() {}, renderJournal() {}, persistShift() {}, saveProvisional() {}, refreshOpenReconciliationModals() {},
    money: (n) => Math.round((Number(n) || 0) * 100) / 100, console,
    window: { KiwiPosSale: { refMatcher: (refs) => { const s = new Set(refs.map(String)); return (r) => s.has(String(r)); } }, KiwiLive: { saleIdFor: (e) => e.serverSaleId || '' }, KiwiInventoryConsumption: { reverse: (ref, note, ids) => back.push(ids[0]) } } });
  vm.runInContext(['reconcileVoids', 'cloudSaleJournalEntry'].map((n) => declaration(live, n)).join('\n'), c);
  return c;
}
{
  const c = register([]), at = NOW - 60000;
  const feed = (id, ts, extra = {}) => ({ id, ts, amount: 70.25, amountCents: 7025, method: 'cash', label: '1 · Part 1', ref: '1 · Part 1', orderRef: '1 · Part 1', origin: 'employee', ...extra });
  c.__a = feed('part-1', at); c.__b = feed('part-1b', at + 20000);
  vm.runInContext('journal.push(cloudSaleJournalEntry(__a), cloudSaleJournalEntry(__b))', c);
  c.__v = [{ id: 'part-1', ref: '1 · Part 1', voidTs: at + 10000 }];
  const poll = () => vm.runInContext("reconcileVoids(['1 · Part 1'], ['part-1'], __v)", c);
  poll(); poll();
  ok(c.journal[0].voided === true && c.journal[0].voidAuthority === 'server', 'la part annulée sort du journal');
  ok(!c.journal[1].voided, 'celle réglée vingt secondes après, sous la même référence, y reste : ses espèces comptent au Z');
  ok(JSON.stringify(c.back) === '["part-1"]', 'le stock revient une fois, pour la vente annulée', c.back);
}
{
  const c = register([{ id: 'local-1', ref: '260907-9999-Q1', time: new Date(NOW - 60000), amount: 35 }]);
  c.__v = [{ id: 'srv-1', ref: '260907-9999-Q1', voidTs: NOW }];
  vm.runInContext("reconcileVoids(['260907-9999-Q1'], ['srv-1'], __v)", c);
  ok(c.journal[0].voided === true && c.journal[0].voidAuthority === 'ref', 'une vente dont la caisse ignore encore le numéro suit toujours sa référence de ticket');
}
{
  const c = register([]), name = (s) => { c.__s = { id: 'x', ts: NOW, amount: 1, ...s }; return vm.runInContext('cloudSaleJournalEntry(__s).label', c); };
  ok(name({ label: 'Table 3 #2', ref: '2', orderRef: '2' }) === 'Table 3 #2', 'réglée au téléphone, une vente se lit « Table 3 #2 » à la caisse, plus « 2 »');
  ok(name({ label: 'OrderPro', ref: 'OP-12', orderRef: 'OP-12' }) === 'OP-12' && name({ label: 'À emporter #25', ref: '86', orderRef: 'À emporter #25' }) === 'À emporter #25' && name({}) === 'Vente', 'les autres gardent leur nom');
}
console.log(`✓ share-cancelled-elsewhere-test : ${checks} contrôles`);
