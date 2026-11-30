#!/usr/bin/env node
/* Caisse › Réservations : marquer un client arrivé ou absent
 * (functions/api/reservations/arrival.js).
 *
 * Le patron veut voir à la caisse les réservations prises sur le lien Kiwi
 * (30 nov. 2026). La caisse lit déjà une vue du carnet sans téléphone, courriel
 * ni lien « gérer ma réservation » (functions/api/_reservations-view.js). Pour
 * dire « ils sont là » ou « ils ne sont pas venus », elle ne réécrit PAS tout le
 * carnet (un document à arbitrage, gardé contre la double réservation) : elle
 * envoie un seul geste, et le serveur ne change que le statut de CETTE
 * réservation. Tenu ici, contre la vraie route et un D1 SQLite :
 *   - une caisse appairée marque arrivé, puis annule (retour à « confirmée ») ;
 *   - « absent » est refusé avant l'heure de la réservation ;
 *   - une réservation annulée, terminée ou inconnue ne bouge pas ;
 *   - un séjour d'hôtel est refusé : il passe par la réception ;
 *   - rien d'autre ne change dans le document, contacts et liens compris ;
 *   - la réponse ne rend ni téléphone, ni courriel, ni lien ;
 *   - sans caisse appairée ni session : refus ; une caisse d'un autre magasin
 *     ne touche pas ce carnet. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sqlite = new DatabaseSync(':memory:');
sqlite.exec(fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8'));
const DB = {
  prepare(sql) {
    let args = [];
    return {
      bind(...v) { args = v; return this; },
      async first() { return sqlite.prepare(sql).get(...args) || null; },
      async all() { return { results: sqlite.prepare(sql).all(...args) }; },
      async run() { const r = sqlite.prepare(sql).run(...args); return { success: true, meta: { changes: Number(r.changes) } }; },
    };
  },
  async batch(statements) { return Promise.all(statements.map((statement) => statement.run())); },
};
const env = { DB, AUTH_SECRET: 'synthetic-reservation-arrival-only' };
const MERCHANT = 'resa-arrival-fixture', OTHER = 'resa-arrival-other';
for (const m of [MERCHANT, OTHER]) sqlite.prepare("INSERT INTO merchant_config(merchant, features, status, till_epoch, updated_ts) VALUES (?, '{}', 'active', 0, ?)").run(m, Date.now());
const AUTH = await import(pathToFileURL(path.join(ROOT, 'functions/auth/_lib.js')).href);
const ROUTE = await import(pathToFileURL(path.join(ROOT, 'functions/api/reservations/arrival.js')).href);
const cookieFor = async (m) => `${AUTH.TILL_COOKIE}=${await AUTH.tillToken(env.AUTH_SECRET, m)}`;
const TILL = await cookieFor(MERCHANT), STRANGER = await cookieFor(OTHER);

const now = Date.now(), H = 3600e3;
const booking = (id, over) => ({ id, code: 'K' + id, customer: { name: 'Client ' + id, phone: '0661234567', email: id + '@mail.test' },
  serviceId: 'svc', resourceId: 'tpl-floor-t4', startAt: now + H, endAt: now + 3 * H, partySize: 4, status: 'confirmed', source: 'public',
  note: 'anniversaire', manageToken: 'tok' + id + 'x'.repeat(20), publicRef: 'ref-' + id, hotel: null, createdAt: now - H, updatedAt: now - H, ...over });
const DOC = { v: 1, settings: { published: true }, services: [{ id: 'svc', name: 'Table' }], resources: [{ id: 'tpl-floor-t4', name: 'Table 4', kind: 'table', capacity: 4 }], blocked: [],
  bookings: [booking('a'), booking('late', { startAt: now - H, endAt: now + H }), booking('gone', { status: 'cancelled' }), booking('req', { status: 'requested' }),
    booking('stay', { hotel: { roomTypeName: 'Double', checkIn: '2026-12-01', checkOut: '2026-12-02' } })] };
sqlite.prepare("INSERT INTO store_docs(merchant, feature, data, rev, updated_ts) VALUES (?, 'reservations', ?, 1, ?)").run(MERCHANT, JSON.stringify(DOC), now);
const stored = () => JSON.parse(sqlite.prepare("SELECT data FROM store_docs WHERE merchant = ? AND feature = 'reservations'").get(MERCHANT).data);

async function post(body, cookie = TILL) {
  const headers = { 'Content-Type': 'application/json' };
  if (cookie) headers.Cookie = cookie;
  const res = await ROUTE.onRequestPost({ env, request: new Request('https://kiwi.test/api/reservations/arrival', { method: 'POST', headers, body: JSON.stringify(body) }) });
  return { status: res.status, body: await res.json(), text: '' };
}

let n = 0;
const ok = async (label, fn) => { await fn(); n++; console.log('  ✓ ' + label); };
console.log('■ Caisse › Réservations : arrivé / absent (tools/till-reservation-arrival-test.mjs)');

await ok('a paired till marks a guest arrived; only that status and its time change', async () => {
  const before = stored();
  const r = await post({ merchant: MERCHANT, id: 'a', status: 'checked_in' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.status, 'checked_in');
  const after = stored(), a = after.bookings.find((b) => b.id === 'a');
  assert.equal(a.status, 'checked_in');
  assert.ok(a.updatedAt > now - H);
  const strip = (d) => ({ ...d, bookings: d.bookings.map((b) => b.id === 'a' ? { ...b, status: '', updatedAt: 0 } : b) });
  assert.deepEqual(strip(after), strip(before), 'contacts, tokens, other bookings and settings untouched');
});

await ok('the answer carries no phone, e-mail or manage link', async () => {
  const r = await post({ merchant: MERCHANT, id: 'a', status: 'checked_in' });
  const text = JSON.stringify(r.body);
  assert.ok(!/0661234567|@mail\.test|tok|ref-/.test(text), text);
});

await ok('undo: arrived goes back to confirmed', async () => {
  const r = await post({ merchant: MERCHANT, id: 'a', status: 'confirmed' });
  assert.equal(r.status, 200);
  assert.equal(stored().bookings.find((b) => b.id === 'a').status, 'confirmed');
});

await ok('no-show is refused before the booked time, accepted after it', async () => {
  const early = await post({ merchant: MERCHANT, id: 'a', status: 'no_show' });
  assert.equal(early.status, 409);
  assert.equal(early.body.error, 'too-early');
  const late = await post({ merchant: MERCHANT, id: 'late', status: 'no_show' });
  assert.equal(late.status, 200);
  assert.equal(stored().bookings.find((b) => b.id === 'late').status, 'no_show');
});

await ok('a request still awaiting confirmation can be marked arrived (the guest is there)', async () => {
  const r = await post({ merchant: MERCHANT, id: 'req', status: 'checked_in' });
  assert.equal(r.status, 200);
});

await ok('cancelled, unknown, hotel stay and unknown status are refused, the document untouched', async () => {
  const before = JSON.stringify(stored());
  assert.equal((await post({ merchant: MERCHANT, id: 'gone', status: 'checked_in' })).status, 409);
  assert.equal((await post({ merchant: MERCHANT, id: 'nope', status: 'checked_in' })).status, 404);
  const stay = await post({ merchant: MERCHANT, id: 'stay', status: 'checked_in' });
  assert.equal(stay.status, 409); assert.equal(stay.body.error, 'hotel-stay');
  assert.equal((await post({ merchant: MERCHANT, id: 'a', status: 'cancelled' })).status, 400);
  assert.equal((await post({ merchant: MERCHANT, id: 'a', status: 'completed' })).status, 400);
  assert.equal(JSON.stringify(stored()), before);
});

await ok('no till and no session: refused; another store\'s till cannot touch this book', async () => {
  const before = JSON.stringify(stored());
  assert.equal((await post({ merchant: MERCHANT, id: 'a', status: 'checked_in' }, '')).status, 403);
  assert.equal((await post({ merchant: MERCHANT, id: 'a', status: 'checked_in' }, STRANGER)).status, 403);
  assert.equal(JSON.stringify(stored()), before);
});

await ok('a malformed request is a 400, not a crash', async () => {
  const res = await ROUTE.onRequestPost({ env, request: new Request('https://kiwi.test/api/reservations/arrival', { method: 'POST', headers: { Cookie: TILL }, body: '{' }) });
  assert.equal(res.status, 400);
});

console.log(`✓ till-reservation-arrival · ${n} checks`);
