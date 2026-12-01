#!/usr/bin/env node
/* La passation de la réception d'hôtel (assets/hotel/reception-shift.js et le
 * document `receptionshifts` de /api/store).
 *
 * Chaque réceptionniste ouvre son poste avec un fond de caisse, encaisse, puis
 * le clôture : espèces comptées, écart, et une note pour le poste suivant.
 * Tenu ici, sur la vraie route et une vraie base SQLite, puis sur les vraies
 * fonctions du module :
 *   · le document vit sur le serveur, partagé par les postes de la réception,
 *     écrit en comparer-et-échanger (deux appareils ne s'écrasent pas) ;
 *   · il n'existe que pour un hôtel ; un document qui n'en a pas la forme est refusé ;
 *   · les totaux d'un poste ne comptent que les encaissements de l'hôtel
 *     (canal « hotel »), entre l'ouverture et la clôture, par moyen ;
 *   · la clôture garde fond, attendu, compté, écart et note, même avec un
 *     écart (une clôture ne bloque jamais) ; le journal garde les 60 dernières ;
 *   · le poste suivant reprend les espèces comptées comme fond proposé. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const imp = (p) => import(pathToFileURL(path.join(ROOT, p)).href);
const { onRequestPost, onRequestGet } = await imp('functions/api/store.js');
const { tillToken } = await imp('functions/auth/_lib.js');
const RS = await imp('assets/hotel/reception-shift.js');

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };

const SECRET = 'reception-shift-secret-0123456789ab';
const now = Date.now();
const db = new DatabaseSync(':memory:');
db.exec(fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8'));
for (const [m, type] of [['riad-shift', 'hotel'], ['shop-shift', 'boutique']]) {
  db.prepare(`INSERT INTO merchant_config (merchant,features,type,name,status,till_epoch,updated_ts) VALUES (?,'{}',?,?,'active',0,?)`).run(m, type, m, now);
}
const env = { AUTH_SECRET: SECRET, DB: {
  prepare(q) {
    const st = db.prepare(q);
    return { bind(...p) { return {
      async first() { const r = st.get(...p); return r === undefined ? null : r; },
      async all() { return { results: st.all(...p) }; },
      async run() { const r = st.run(...p); return { meta: { changes: Number(r.changes) }, success: true }; },
    }; } };
  },
  async batch(stmts) { const out = []; for (const s of stmts) out.push(await s.run()); return out; },
} };
const cookie = async (m) => `kiwi_till=${await tillToken(SECRET, m)}`;
const post = async (m, data, baseRev) => {
  const res = await onRequestPost({ env, request: new Request('https://kiwi.test/api/store', { method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: await cookie(m), 'CF-Connecting-IP': '10.3.3.3' },
    body: JSON.stringify({ merchant: m, feature: 'receptionshifts', data, baseRev }) }) });
  return { status: res.status, body: await res.json() };
};
const get = async (m) => {
  const res = await onRequestGet({ env, request: new Request(`https://kiwi.test/api/store?merchant=${m}&feature=receptionshifts`,
    { headers: { Cookie: await cookie(m), 'CF-Connecting-IP': '10.3.3.3' } }), params: {} });
  return { status: res.status, body: await res.json() };
};

/* 1 · le document au serveur */
const opened = RS.openShift({ open: null, log: [] }, { by: 'Nadia', floatCents: 50000, at: now - 3600000 });
let r = await post('riad-shift', opened, 0);
eq(r.status, 200, 'the hotel keeps its shift document on the server');
r = await get('riad-shift');
eq([r.body.data.open.by, r.body.data.open.floatCents, r.body.rev], ['Nadia', 50000, 1], 'every reception desk reads the same open shift');
r = await post('riad-shift', { open: null, log: [] }, 0);
eq(r.status, 409, 'a second device writing from an old copy is refused (compare-and-swap)');
eq(r.body.data.open.by, 'Nadia', 'and receives the current shift to show');
eq((await post('shop-shift', opened, 0)).status, 403, 'a shop has no reception shift');
eq((await post('riad-shift', { cash: 1 }, 1)).status, 409, 'a document that is not a shift log is refused');

/* 2 · les totaux du poste */
const sales = [
  { amount: 400, method: 'cash', channel: 'hotel', ts: now - 3000000 },
  { amountCents: 125050, method: 'card', channel: 'hotel', ts: now - 2000000 },
  { amount: 90, method: 'cash', channel: '', ts: now - 1000000 },          // le restaurant de l'hôtel : pas la réception
  { amount: 300, method: 'cash', channel: 'hotel', ts: now - 7200000 },    // avant l'ouverture
  { amount: 200, method: 'transfer', channel: 'hotel', ts: now - 500000 },
];
const totals = RS.shiftTotals(sales, now - 3600000, now);
eq([totals.cashCents, totals.cardCents, totals.otherCents, totals.count], [40000, 125050, 20000, 3], 'only the hotel payments taken during the shift, by method');

/* 3 · la clôture */
const doc = { open: opened.open, log: [] };
const closed = RS.closeShift(doc, { by: 'Youssef', countedCents: 89000, note: 'Ch. 12 part tôt, taxi réservé 6h', at: now, totals });
eq(closed.open, null, 'the shift is closed');
const h = closed.log[0];
eq([h.by, h.closedBy, h.floatCents, h.expectedCents, h.countedCents, h.gapCents], ['Nadia', 'Youssef', 50000, 90000, 89000, -1000], 'float, expected cash, counted, gap');
eq([h.cashCents, h.cardCents, h.otherCents, h.count], [40000, 125050, 20000, 3], 'the payments by method stay on the handover');
eq(h.note, 'Ch. 12 part tôt, taxi réservé 6h', 'with the note for the next shift');
eq(RS.suggestedFloat(closed), 89000, 'the next shift is offered the counted cash as its float');
let many = { open: null, log: [] };
for (let i = 0; i < 70; i++) many = RS.closeShift(RS.openShift(many, { by: 'R' + i, floatCents: 0, at: now + i }), { by: 'R' + i, countedCents: 0, note: '', at: now + i + 1, totals: RS.shiftTotals([], 0, 0) });
eq([many.log.length, many.log[0].by], [60, 'R69'], 'the log keeps the last 60 handovers, newest first');
ok(RS.openShift(closed, { by: '', floatCents: -5, at: now }).open.floatCents === 0 && RS.openShift(closed, { by: '', floatCents: 5, at: now }).open.by, 'a negative float is zero and a shift always has a name');
ok(RS.closeShift({ open: null, log: [] }, { by: 'X', countedCents: 0, note: '', at: now, totals }).open === null, 'closing with no open shift changes nothing');
r = await post('riad-shift', closed, 1);
eq([r.status, (await get('riad-shift')).body.data.log[0].note], [200, 'Ch. 12 part tôt, taxi réservé 6h'], 'the handover is saved for the next receptionist');

/* 4 · le journal est une pièce de caisse : le serveur en garde la vérité */
db.prepare(`INSERT INTO merchant_config (merchant,features,type,name,status,till_epoch,updated_ts) VALUES ('riad-guard','{}','hotel','riad-guard','active',0,?)`).run(now);
const postAs = async (data, baseRev) => {
  const res = await onRequestPost({ env, request: new Request('https://kiwi.test/api/store', { method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: await cookie('riad-guard'), 'CF-Connecting-IP': '10.3.3.4' },
    body: JSON.stringify({ merchant: 'riad-guard', feature: 'receptionshifts', data, baseRev }) }) });
  return { status: res.status, body: await res.json() };
};
const sale = (id, cents, method, ts, channel = 'hotel', voided = null) => db.prepare(
  'INSERT INTO sales (id, merchant, amount, amount_cents, method, ts, channel, void_ts) VALUES (?,?,?,?,?,?,?,?)').run(id, 'riad-guard', Math.round(cents / 100), cents, method, ts, channel, voided);
r = await postAs({ open: null, log: [{ id: 'shift-1', by: 'Faux', floatCents: 0, cashCents: 0, expectedCents: 0, countedCents: 0, gapCents: 0, note: 'inventé' }] }, 0);
eq(r.status, 409, 'a handover cannot be written for a shift that was never open on the server');
r = await postAs(RS.openShift({ open: null, log: [] }, { by: 'Nadia', floatCents: 50000, at: Date.now() + 3 * 3600000 }), 0);
eq(r.status, 200, 'opening is accepted');
let rev = r.body.rev; let srv = r.body.data;
ok(srv.open.openedAt <= Date.now() && srv.open.openedAt > Date.now() - 60000, 'an opening dated in the future is set to the server time (it would leave out the shift’s takings)');
eq((await postAs({ open: { ...srv.open, floatCents: 1000 }, log: [] }, rev)).status, 409, 'an open shift cannot have its float rewritten');
eq((await postAs({ open: null, log: [] }, rev)).status, 409, 'nor be dropped without a handover');
sale('g1', 40000, 'cash', srv.open.openedAt + 1); sale('g2', 12500, 'card', srv.open.openedAt + 2); sale('g3', 30000, 'cash', srv.open.openedAt + 3, 'hotel', Date.now());
sale('g4', 9000, 'cash', srv.open.openedAt + 4, 'restaurant'); sale('g5', 7000, 'cash', srv.open.openedAt - 3600000);
await new Promise((res) => setTimeout(res, 5));
const lie = RS.closeShift(srv, { by: 'Youssef', countedCents: 50000, note: 'RAS', at: Date.now(), totals: { cashCents: 0, cardCents: 0, otherCents: 0, count: 0 } });
lie.log[0].floatCents = 90000;
r = await postAs(lie, rev);
eq(r.status, 200, 'the close is saved');
const h2 = r.body.data.log[0];
eq([h2.by, h2.closedBy, h2.floatCents, h2.cashCents, h2.cardCents, h2.count, h2.expectedCents, h2.countedCents, h2.gapCents, h2.note],
  ['Nadia', 'Youssef', 50000, 40000, 12500, 2, 90000, 50000, -40000, 'RAS'],
  'the server rebuilds the handover from its open shift and recounts the hotel takings: the cash the device left out shows as a gap');
ok(h2.closedAt >= srv.open.openedAt && !h2.unchecked, 'closing time and totals are the server’s');
rev = r.body.rev; srv = r.body.data;
eq((await postAs({ open: null, log: [{ ...srv.log[0], note: 'tout va bien', gapCents: 0 }] }, rev)).status, 409, 'a saved handover cannot be edited');
eq((await postAs({ open: null, log: [] }, rev)).status, 409, 'nor deleted');
eq((await postAs({ open: null, log: 'x' }, rev)).status, 400, 'a malformed log is refused');
eq((await get('riad-guard')).body.data.log[0].gapCents, -40000, 'the stored handover is unchanged');

/* 5 · recomptage impossible : la clôture n'est pas enregistrée avec les chiffres de l'appareil */
r = await postAs(RS.openShift(srv, { by: 'Salma', floatCents: 20000, at: Date.now() }), rev);
rev = r.body.rev; srv = r.body.data;
const realPrepare = env.DB.prepare;
env.DB.prepare = (q) => { if (/FROM sales/.test(q)) throw new Error('D1 down'); return realPrepare.call(env.DB, q); };
r = await postAs(RS.closeShift(srv, { by: 'Salma', countedCents: 20000, note: '', at: Date.now(), totals: { cashCents: 0, cardCents: 0, otherCents: 0, count: 0 } }), rev);
env.DB.prepare = realPrepare;
eq([r.status, r.body.error], [503, 'shift-totals-unavailable'], 'when the sales cannot be recounted, the close is refused for a retry, never saved from the device’s figures');
const after = (await get('riad-guard')).body;
eq([after.rev, after.data.open && after.data.open.by, after.data.log.length], [rev, 'Salma', 1], 'the shift stays open and the log is unchanged');

console.log(`✓ reception shift handover · ${checks} checks`);
