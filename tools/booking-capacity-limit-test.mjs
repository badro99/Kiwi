// Rating 22, booking#A0 : la route publique réécrivait le document des réservations en
// coupant en silence au-delà de 120 services, 120 ressources et 60 ressources par service :
// une réservation en ligne effaçait de la capacité réservable. Désormais la réécriture garde
// tout, et le push du propriétaire qui ferait grandir le document au-delà est refusé par son
// nom (booking-limit), sans rien couper ; un document déjà au-delà qui ne grandit pas passe.
// Vraies fonctions : la route publique (functions/api/booking.js) et store.js.
// BOOKING_SRC / STORE_SRC : preuve rouge avant (copies à l'ancienne).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fixture } from './server-money-fixture.mjs';

const ROOT = new URL('..', import.meta.url).pathname;
const load = async (env, rel) => {
  if (!process.env[env]) return import('../' + rel);
  const tmp = path.join(ROOT, path.dirname(rel), '.zz-' + env.toLowerCase() + '-' + process.pid + '.js');
  fs.writeFileSync(tmp, fs.readFileSync(process.env[env]));
  try { return await import(tmp); } finally { fs.rmSync(tmp, { force: true }); }
};
const { onRequestPost } = await load('BOOKING_SRC', 'functions/api/booking.js');
const { onRequestPost: storePost } = await load('STORE_SRC', 'functions/api/store.js');

let controls = 0;
const ok = (c, m) => { assert.ok(c, m); controls += 1; console.log('  ✓ ' + m); };
const DAY = 86400000;

class Statement {
  constructor(db, sql) { this.db = db; this.sql = sql; this.args = []; }
  bind(...a) { this.args = a; return this; }
  async first() { return null; }
  async run() {
    if (this.sql.startsWith('UPDATE store_docs')) {
      const [data, rev, , merchant, expected] = this.args;
      if (merchant !== this.db.merchant || expected !== this.db.rev) return { meta: { changes: 0 } };
      this.db.doc = JSON.parse(data); this.db.rev = rev; return { meta: { changes: 1 } };
    }
    return { meta: { changes: 1 } };
  }
}
class MockDB {
  constructor(doc) { this.merchant = 'test-shop'; this.doc = doc; this.rev = 1; }
  prepare(sql) { return new Statement(this, sql); }
  async batch(statements) {
    if (statements?.length && !statements[0].sql.startsWith('SELECT data')) { const out = []; for (const s of statements) out.push(await s.run()); return out; }
    const days = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
    const week = Object.fromEntries(days.map((d) => [d, { open: true, periods: [{ from: '09:00', to: '18:00' }] }]));
    return [
      { results: [{ data: JSON.stringify(this.doc), rev: this.rev }] },
      { results: [{ data: JSON.stringify({ week, exceptions: [] }) }] },
      { results: [{ name: 'Test Shop', type: 'boutique' }] },
      { results: [{ data: JSON.stringify({ members: [], shifts: {} }) }] },
      { results: [] },
    ];
  }
}
const days = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const week = Object.fromEntries(days.map((d) => [d, { open: true, periods: [{ from: '09:00', to: '18:00' }] }]));
const baseDoc = (bookings) => ({
  v: 1,
  settings: { published: true, confirmation: 'instant', minNoticeMinutes: 0, windowDays: 365, cancellationHours: 12, slotStep: 15, updatedAt: 1 },
  services: [{ id: 'svc-cut', name: 'Coupe', duration: 30, price: 80, deposit: 20, capacity: 1, resourceIds: ['res-a'], active: true, updatedAt: 1 }],
  resources: [{ id: 'res-a', name: 'Amal', kind: 'person', capacity: 1, active: true, week, updatedAt: 1 }],
  blocked: [], bookings,
});
const many = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const resIds = many(70, (i) => 'res-' + i);
const bigDoc = () => ({
  v: 1,
  settings: { published: true, confirmation: 'instant', minNoticeMinutes: 0, windowDays: 365, cancellationHours: 12, slotStep: 15, updatedAt: 1 },
  services: [{ id: 'svc-cut', name: 'Coupe', duration: 30, price: 80, deposit: 0, capacity: 1, resourceIds: resIds, active: true, updatedAt: 1 },
    ...many(129, (i) => ({ id: 'svc-' + i, name: 'Soin ' + i, duration: 30, price: 0, deposit: 0, capacity: 1, resourceIds: [], active: true, updatedAt: 1 }))],
  resources: many(130, (i) => ({ id: 'res-' + i, name: 'Pro ' + i, kind: 'person', capacity: 1, active: true, week, updatedAt: 1 })),
  blocked: [], bookings: [],
});
function slotAt(i) {
  const d = new Date(Date.now() + (3 + i) * DAY); d.setUTCHours(10, 0, 0, 0); return d.getTime();
}
async function book(db, n) {
  const res = await onRequestPost({ request: new Request('https://kiwi-os.com/api/booking', { method: 'POST',
    headers: { 'CF-Connecting-IP': '203.0.113.' + (10 + n), 'Content-Type': 'application/json' },
    body: JSON.stringify({ merchant: 'test-shop', ref: 'public-ref-cap-' + n, serviceId: 'svc-cut', startAt: slotAt(n), partySize: 1, customer: { name: 'Nora', phone: '+212612345678', email: '' } }) }), env: { DB: db } });
  return { status: res.status, body: await res.json() };
}
{
  const db = new MockDB(bigDoc());
  const r = await book(db, 1);
  ok(r.status === 200 && r.body.ok, 'a public booking on a venue with 130 services and 130 resources goes through');
  ok(db.doc.services.length === 130, 'the rewrite keeps all 130 services (was cut to 120): ' + db.doc.services.length);
  ok(db.doc.resources.length === 130, 'and all 130 resources (was cut to 120): ' + db.doc.resources.length);
  ok(db.doc.services[0].resourceIds.length === 70, 'and every resource of a service (was cut to 60): ' + db.doc.services[0].resourceIds.length);
}

/* Le push du propriétaire. */
const f = await fixture(ROOT);
const { makeSession, SESS_COOKIE } = await import('../functions/auth/_lib.js');
const owner = `${SESS_COOKIE}=${await makeSession('money-owner', f.env.AUTH_SECRET)}`;
let rev = 0;
const push = async (doc) => {
  const res = await storePost({ env: f.env, request: new Request('https://kiwi.test/api/store', { method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: owner },
    body: JSON.stringify({ merchant: f.merchant, feature: 'reservations', data: doc, baseRev: rev }) }) });
  const body = await res.json().catch(() => ({}));
  if (res.status === 200 && body.rev) rev = body.rev;
  return { status: res.status, body };
};
const stored = () => { const row = f.sql.prepare("SELECT data FROM store_docs WHERE merchant=? AND feature='reservations'").get(f.merchant); return row ? JSON.parse(row.data) : null; };
const doc = (s, r, ids = 1) => ({ v: 1, settings: { published: false }, services: many(s, (i) => ({ id: 'svc-' + i, name: 'S' + i, duration: 30, resourceIds: i ? [] : many(ids, (k) => 'res-' + k), active: true })), resources: many(r, (i) => ({ id: 'res-' + i, name: 'R' + i, kind: 'person', active: true })), blocked: [], bookings: [] });

let r = await push(doc(120, 120, 60));
ok(r.status === 200, 'the owner saves exactly 120 services, 120 resources, 60 per service (' + r.status + ' ' + JSON.stringify(r.body).slice(0, 80) + ')');
r = await push(doc(121, 120, 60));
ok(r.status === 400 && r.body.error === 'booking-limit' && r.body.field === 'services' && r.body.max === 120, 'a 121st service is refused by name (booking-limit, services, 120)');
ok(stored().services.length === 120, 'and nothing was written or cut');
r = await push(doc(120, 121, 60));
ok(r.status === 400 && r.body.error === 'booking-limit' && r.body.field === 'resources', 'a 121st resource is refused by name');
r = await push(doc(120, 120, 61));
ok(r.status === 400 && r.body.error === 'booking-limit' && r.body.field === 'resourceIds' && r.body.max === 60, 'a 61st resource on one service is refused by name');
f.sql.prepare("UPDATE store_docs SET data=? WHERE merchant=? AND feature='reservations'").run(JSON.stringify(doc(125, 120, 60)), f.merchant);
r = await push(doc(125, 120, 60));
ok(r.status === 200 && stored().services.length === 125, 'a legacy document already at 125 services that does not grow still saves, whole');
r = await push(doc(126, 120, 60));
ok(r.status === 400 && r.body.error === 'booking-limit', 'but it may not grow further');
f.close();
console.log(`✓ booking-capacity-limit-test · ${controls} checks (public rewrite keeps all capacity; owner growth past 120/120/60 refused by name)`);
