/* La cloche d'un vrai commerce (functions/api/notifications.js,
 * assets/notifications-feed.js ; rating 494, refaite après l'audit du 9 déc. 2026).
 *  · « À traiter » : incident du guet d'impression, tickets en échec, caisse muette,
 *    commandes en attente, accords demandés, écart de clôture, contrats ;
 *  · « Dernières 24 heures » : réservations, ventes annulées (sales.void_ts, sans la
 *    formation), plats annulés en cuisine, remboursements ;
 *  · lu / non lu gardé par commerce sur le serveur, jamais en arrière, jamais par
 *    le mode opérateur ;
 *  · un seul commerce, sans nom de client ni code, et une table absente retire sa
 *    ligne sans casser le reste. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { DatabaseSync } from 'node:sqlite';
import { notificationsFor, onRequestGet, onRequestPost, markSeen, unreadCount, printIncidentKind, TRAINING_VOIDS } from '../functions/api/notifications.js';
import { serviceDay } from '../functions/api/print/_watch.js';
import { businessDate } from '../functions/api/_business-day.js';
import { reviewDay } from '../functions/api/_z-review.js';
import { teamChecked } from '../functions/api/_team-check.js';
import { closeChecked, alertCloseGap } from '../functions/api/_close-gap-alert.js';

let n = 0;
const ok = async (name, fn) => { await fn(); n++; console.log('  ✓ ' + name); };
const DAY = 86400000, now = Date.UTC(2026, 11, 1, 12);
const d1 = (db) => ({ prepare(sql) { let args = []; const st = { bind(...v) { args = v; return st; },
  async first() { return db.prepare(sql).get(...args) ?? null; }, async all() { return { results: db.prepare(sql).all(...args) }; },
  async run() { return db.prepare(sql).run(...args); } }; return st; } });

/* Old minimal fixture: most tables absent (prod lagging schema.sql). */
function fixture({ withHotel = true } = {}) {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE print_jobs (id TEXT, merchant TEXT, status TEXT, created_ts INTEGER, error TEXT);
    CREATE TABLE web_orders (id TEXT, merchant TEXT, status TEXT, created_ts INTEGER);
    CREATE TABLE orders (id TEXT, merchant TEXT, status TEXT, created_ts INTEGER, customer TEXT);
    ${withHotel ? 'CREATE TABLE hotel_reservations (merchant TEXT, id TEXT, status TEXT, created_ts INTEGER, customer_name TEXT);' : ''}
    CREATE TABLE store_docs (merchant TEXT, feature TEXT, data TEXT, rev INTEGER NOT NULL DEFAULT 1, updated_ts INTEGER, PRIMARY KEY (merchant, feature));
    CREATE TABLE sale_void_history (id TEXT, merchant TEXT, voided_ts INTEGER, amount_cents INTEGER, reason TEXT);
    CREATE TABLE payment_refunds (id TEXT, merchant TEXT, amount_cents INTEGER, created_ts INTEGER);`);
  const q = (sql, ...a) => db.prepare(sql).run(...a);
  q("INSERT INTO print_jobs VALUES ('p1','shop','failed',?, 'timeout')", now - 3600e3);
  q("INSERT INTO print_jobs VALUES ('p2','shop','expired',?, '')", now - 7200e3);
  q("INSERT INTO print_jobs VALUES ('p3','shop','done',?, '')", now - 600e3);
  q("INSERT INTO print_jobs VALUES ('p4','shop','failed',?, '')", now - 2 * DAY);   // too old
  q("INSERT INTO print_jobs VALUES ('p5','other','failed',?, '')", now - 600e3);   // another shop
  q("INSERT INTO web_orders VALUES ('w1','shop','pending',?)", now - 3 * DAY);        // pending stays pending, whatever its age
  q("INSERT INTO web_orders VALUES ('w2','shop','accepted',?)", now - 600e3);
  q("INSERT INTO orders VALUES ('o1','shop','pending',?, '{\"name\":\"Souad\",\"phone\":\"0600000000\"}')", now - 900e3);
  if (withHotel) {
    q("INSERT INTO hotel_reservations VALUES ('shop','h1','confirmed',?, 'Lucía Marín')", now - 5 * 3600e3);
    q("INSERT INTO hotel_reservations VALUES ('shop','h2','cancelled',?, 'X')", now - 5 * 3600e3);
  }
  q("INSERT INTO store_docs (merchant, feature, data) VALUES ('shop','reservations',?)", JSON.stringify({ list: [{ createdAt: now - 3600e3 }, { createdAt: now - 3 * DAY }, { createdAt: now - 60e3, status: 'cancelled' }] }));
  q("INSERT INTO sale_void_history VALUES ('v1','shop',?, 4500, 'erreur')", now - 7200e3);
  q("INSERT INTO sale_void_history VALUES ('v2','shop',?, 1500, 'erreur')", now - 3600e3);
  q("INSERT INTO sale_void_history VALUES ('v3','shop',?, 9900, 'formation')", now - 3600e3);
  return d1(db);
}

/* The real schema, every source filled once. */
function full() {
  const db = new DatabaseSync(':memory:');
  db.exec(fs.readFileSync('schema.sql', 'utf8'));
  const q = (sql, ...a) => db.prepare(sql).run(...a);
  const task = (id, m, day, title, status, at) => q(`INSERT INTO operator_tasks (id, merchant, signal_key, title, status, source_ts, mutation_id, created_ts, updated_ts, created_by)
    VALUES (?, ?, ?, ?, ?, ?, 'mu', ?, ?, 'system:print-watch')`, id, m, 'print:' + day, title, status, at, at, at);
  task('t1', 'shop', serviceDay(now), 'Pont d’impression hors ligne · shop', 'open', now - 1800e3);
  task('t2', 'shop', serviceDay(now - 3 * DAY), 'Impression bloquée · shop', 'open', now - 3 * DAY);       // another day
  task('t3', 'other', serviceDay(now), 'Impression bloquée · other', 'open', now - 60e3);                    // another shop
  task('t4', 'slow', serviceDay(now), 'Impression lente · slow', 'open', now - 60e3);                        // a delay, not news
  task('t5', 'fixed', serviceDay(now), 'Impression bloquée · fixed', 'resolved', now - 60e3);                // already solved
  const dev = (id, app, label) => q(`INSERT INTO device_health (merchant, device_id, app, label, first_seen_ts, last_seen_ts) VALUES ('shop', ?, ?, ?, 1, 1)`, id, app, label);
  dev('d1', 'caisse', 'Caisse comptoir'); dev('d2', 'dashboard', 'iPad du patron'); dev('d3', 'serveur', 'Téléphone salle');
  const alarm = (id, dev, opened, closed = 0, code = 'device-offline') => q(`INSERT INTO device_alerts (id, merchant, device_id, code, opened_ts, closed_ts) VALUES (?, 'shop', ?, ?, ?, ?)`, id, dev, code, opened, closed);
  alarm('a1', 'd1', now - 1200e3); alarm('a2', 'd2', now - 600e3); alarm('a3', 'd3', now - 5 * DAY); alarm('a4', 'd3', now - 600e3, now - 300e3);
  alarm('a5', 'd1', now - 60e3, 0, 'printer-unconfigured');
  const z = (day, term, rep, srv, at, status = 'mismatch') => q(`INSERT INTO z_reconciliations (merchant, business_day, terminal_id, reported_count, reported_cents, server_count, server_cents, missing_count, missing_cents, mismatch_count, extra_count, status, result_json, updated_ts)
    VALUES ('shop', ?, ?, 1, ?, 1, ?, 1, 0, 0, 0, ?, '{}', ?)`, day, term, rep, srv, status, at);
  z('2026-11-30', 'T1', 50000, 45000, now - 20 * 3600e3); z('2026-11-30', 'T2', 10000, 9000, now - 19 * 3600e3);
  z('2026-11-28', 'T1', 3000, 2000, now - 3 * DAY); z('2026-11-29', 'T1', 3000, 3000, now - 2 * DAY, 'ok'); z('2026-11-10', 'T1', 9, 1, now - 21 * DAY);
  q(`INSERT INTO owner_approvals (id, merchant, kind, label, amount_cents, requested_by, status, created_ts) VALUES ('ap1','shop','cash-out','Fournisseur',20000,'Yassine','pending',?)`, now - 300e3);
  q(`INSERT INTO owner_approvals (id, merchant, kind, status, created_ts) VALUES ('ap2','shop','cancel-sale','refused',?)`, now - 300e3);
  const sale = (id, cents, voidAt, reason) => q(`INSERT INTO sales (id, merchant, amount, amount_cents, method, ts, void_ts, void_reason) VALUES (?, 'shop', ?, ?, 'cash', ?, ?, ?)`, id, Math.round(cents / 100), cents, now - DAY, voidAt, reason);
  sale('s1', 12000, now - 3600e3, 'erreur de saisie'); sale('s2', 3050, now - 1800e3, ''); sale('s3', 99900, now - 600e3, 'onboarding');
  sale('s4', 4000, now - 3 * DAY, 'erreur'); sale('s5', 7000, null, null);
  q(`INSERT INTO kitchen_voids (id, merchant, order_id, table_no, item_name, qty, price, status, created_ts) VALUES ('k1','shop','o','4','Tajine',2,85,'approved',?)`, now - 900e3);
  q(`INSERT INTO kitchen_voids (id, merchant, order_id, table_no, item_name, qty, price, status, created_ts) VALUES ('k2','shop','o','4','Thé',1,15,'rejected',?)`, now - 900e3);
  q(`INSERT INTO payment_refunds (id, merchant, reference, number, amount_cents, created_ts) VALUES ('r1','shop','ref','N1',2500,?)`, now - 7200e3);
  /* 24 Dec 2026: an out-of-rules discount was written down and only Kiwi's own console showed it. */
  const flag = (sale, action, ts, m = 'shop') => q(`INSERT INTO sale_audit (merchant, sale_id, action, reason, ts) VALUES (?, ?, ?, 'x', ?)`, m, sale, action, ts);
  flag('s5', 'discount-policy', now - 500e3); flag('s5', 'price-list-policy', now - 400e3); flag('s4', 'discount-policy', now - 3 * DAY); flag('s1', 'basket-flag', now - 500e3); flag('zz', 'discount-policy', now - 500e3, 'other');
  const right = (change) => q(`INSERT INTO staff_permission_audit (merchant, ts, actor, actor_label, subject, subject_label, change) VALUES ('shop', ?, 'a', 'a', 'a', 'a', ?)`, now - 300e3, JSON.stringify(change));
  right({ kind: 'unauthorized', permission: 'sales.discount', ref: 's5', percent: 40 }); right({ kind: 'unauthorized', permission: 'sales.discount', ref: 's2', percent: 30 });
  right({ kind: 'unauthorized', permission: 'sales.void', ref: 's1' }); right({ kind: 'granted', permission: 'sales.discount', ref: 's1' });
  return { D1: d1(db), db };
}
const byKind = (items) => Object.fromEntries(items.map((x) => [x.kind, x]));

/* ── server ─────────────────────────────────────────────────────────────── */
await ok('the last 24 hours, for this shop only, counted from real rows', async () => {
  const { items } = await notificationsFor(fixture(), 'shop', now);
  const k = byKind(items);
  assert.equal(k['print-failed'].n, 2, 'failed and expired, not done, not older, not the other shop');
  assert.equal(k['web-orders'].n, 1); assert.equal(k['web-orders'].oldest, now - 3 * DAY, 'the oldest wait is told');
  assert.equal(k['orders-pending'].n, 1);
  assert.equal(k.bookings.n, 2, 'one hotel stay and one table, cancelled ones and old ones left out');
  assert.equal(k.voids.n, 2); assert.equal(k.voids.cents, 6000, 'a training void is not a loss');
  assert.equal(k.refunds, undefined, 'no refund, no line');
  assert.deepEqual(k['web-orders'].nav, { action: 'nav-weborders' });
  assert.deepEqual(k['print-failed'].nav, { action: 'nav-terminaux' }, 'a failed ticket opens the devices page, not the root of Settings');
});
await ok('every source the server knows, on the real schema', async () => {
  const { items } = await notificationsFor(full().D1, 'shop', now);
  const k = byKind(items);
  assert.deepEqual({ sub: k['print-incident'].sub, at: k['print-incident'].at, nav: k['print-incident'].nav.action }, { sub: 'offline', at: now - 1800e3, nav: 'nav-terminaux' });
  assert.equal(k['till-offline'].n, 1, 'the till counts; the owner’s iPad, a closed alarm, an old one and printer noise do not');
  assert.equal(k['till-offline'].label, 'Caisse comptoir');
  assert.equal(k.approvals.n, 1); assert.deepEqual(k.approvals.nav, { action: 'owner-approvals' });
  const gaps = items.filter((x) => x.kind === 'z-gap');
  assert.deepEqual(gaps.map((x) => x.day), ['2026-11-30', '2026-11-28'], 'one line per day with a gap this week, the matching day and the old one left out');
  assert.deepEqual({ day: gaps[0].day, cents: gaps[0].cents, nav: gaps[0].nav }, { day: '2026-11-30', cents: 6000, nav: { action: 'nav-transactions-day', arg: '2026-11-30' } });
  assert.equal(k.voids.n, 2, 'sales.void_ts: today’s two voids, not the onboarding clean-up, not the old one');
  assert.equal(k.voids.cents, 15050);
  assert.equal(k['kitchen-voids'].n, 2, 'two dishes'); assert.equal(k['kitchen-voids'].cents, 17000);
  assert.equal(k.refunds.n, 1); assert.equal(k.refunds.cents, 2500);
  assert.deepEqual([k.discounts.n, k.discounts.cents, k.discounts.severity], [2, 10050, 'info'], 'two sales outside the owner’s rules today, each counted once');
  const sev = items.map((x) => x.severity);
  assert.ok(sev.lastIndexOf('action') < sev.indexOf('info'), 'things to handle come first');
  for (const it of items) assert.ok(it.id && it.id.startsWith(it.kind + ':'), 'stable id ' + it.kind);
  const quiet = byKind((await notificationsFor(full().D1, 'slow', now)).items);
  assert.equal(quiet['print-incident'], undefined, '« Impression lente » stays in the operator queue');
  assert.equal(byKind((await notificationsFor(full().D1, 'fixed', now)).items)['print-incident'], undefined, 'a resolved incident is gone');
});
await ok('a closing to check rings once, only when closed, and « C’est vérifié » ends it', async () => {
  const { D1, db } = full();
  const gaps = async (at = now) => (await notificationsFor(D1, 'shop', at)).items.filter((x) => x.kind === 'z-gap');
  const set = (day, json, updated) => db.prepare("UPDATE z_reconciliations SET result_json = ?, updated_ts = ? WHERE merchant = 'shop' AND business_day = ?").run(JSON.stringify(json), updated, day);
  const today = businessDate(now);
  set('2026-11-30', { closed: true, since: now - 5 * 3600e3 }, now);
  assert.equal((await gaps())[0].at, now - 5 * 3600e3, 'a re-send a moment ago is not a new alert');
  db.prepare(`INSERT INTO z_reconciliations (merchant, business_day, terminal_id, reported_count, reported_cents, server_count, server_cents, missing_count, missing_cents, mismatch_count, extra_count, status, result_json, updated_ts)
    VALUES ('shop', ?, 'open', 266, 2194100, 0, 0, 0, 0, 0, 0, 'mismatch', '{"closed":false}', ?)`).run(today, now);
  assert.ok(!(await gaps()).some((x) => x.cents === 2194100 || x.cents === 2200100), 'a service still open is not a closing to check');
  assert.equal((await gaps(now + DAY)).find((x) => x.day === today).cents >= 2194100, true, 'left open and still short the day after: told');
  assert.equal((await reviewDay(D1, 'shop', '2026-11-30; DROP', 'owner', now)).ok, false);
  assert.deepEqual(await reviewDay(D1, 'shop', '2026-11-28', 'owner', now), { ok: true, day: '2026-11-28' });
  assert.ok(!(await gaps()).some((x) => x.day === '2026-11-28'), 'checked: gone');
  assert.ok((await gaps()).some((x) => x.day === '2026-11-30'), 'the other day stays');
  await reviewDay(D1, 'shop', '2026-11-30', 'operator', now);
  assert.ok(!(await gaps()).some((x) => x.day === '2026-11-30' || x.day === '2026-11-28'), 'two checks, neither erases the other');
  const grow = (cents) => db.prepare("UPDATE z_reconciliations SET reported_cents = server_cents + ? WHERE merchant = 'shop' AND business_day = '2026-11-28'").run(cents);
  grow(1400); assert.ok(!(await gaps()).some((x) => x.day === '2026-11-28'), 'within 5 MAD: quiet');
  grow(9000); assert.ok((await gaps()).some((x) => x.day === '2026-11-28'), 'a bigger gap is news');
  assert.equal((await notificationsFor(D1, 'other', now)).items.some((x) => x.kind === 'z-gap'), false);
});
/* 25 Dec 2026: the bell said closing gaps would appear there, and money missing from a drawer never did. */
await ok('a drawer closed short, over or uncounted is in the bell for three days, until « C’est vérifié »', async () => {
  const { D1, db } = full(), who = (id, m, name, role) => db.prepare('INSERT INTO staff_pins (id, merchant, name, role, pin, created_ts) VALUES (?, ?, ?, ?, ?, 1)').run(id, m, name, role, 'sealed-' + id);
  who('st1', 'shop', 'Sara', 'cashier'); who('own', 'shop', 'Nadia', 'owner');
  const close = (id, ts, expected, counted, actor = 'st1', reason = null, m = 'shop') => db.prepare(`INSERT INTO cash_session_events (id, merchant, session_id, terminal_id, event_type, expected_cents, counted_cents, gap_cents, gap_reason, actor_id, opened_ts, occurred_ts)
    VALUES (?, ?, 's', 't', 'close', ?, ?, ?, ?, ?, 1, ?)`).run(id, m, expected, counted, counted == null ? null : counted - expected, reason, actor, ts);
  close('c1', now - 3600e3, 57250, 52250, 'st1', 'change'); close('c2', now - 7200e3, 40000, 41000); close('c3', now - 60e3, 40000, 40099);
  close('c4', now - 4 * DAY, 40000, 30000); close('c5', now - 1800e3, 30000, null); close('c6', now - 1700e3, 30000, null, 'own'); close('c7', now - 60e3, 40000, 30000, 'st1', null, 'other');
  /* What the server saw when the closing came in: who a code proved, and when. The row itself only holds what the till declares. */
  const seen = (ref, byId, by, gapCents = -1000) => alertCloseGap({ DB: D1 }, 'shop', { ref, byId, by, gapCents, expectedCents: 30000, countedCents: gapCents == null ? null : 29000, at: now });
  for (const [ref, id, name, gap] of [['c1', 'st1', 'Sara'], ['c2', 'st1', 'Sara'], ['c5', 'st1', 'Sara', null], ['c6', 'own', 'Nadia', null]]) await seen(ref, id, name, gap);
  const lines = async () => (await notificationsFor(D1, 'shop', now)).items.filter((x) => x.kind === 'close-gap');
  const [un, short, over, ...rest] = await lines();
  assert.deepEqual([un.ref, short.ref, over.ref, rest.length], ['c5', 'c1', 'c2', 0], 'newest first; coins, an old closing, the owner who does not count and another shop stay out');
  assert.deepEqual([short.cents, short.expected, short.counted, short.by, short.reason, short.nav], [-5000, 57250, 52250, 'Sara', 'change', { action: 'nav-rapport', arg: '2026-12-01' }]);
  assert.deepEqual([un.cents, un.counted], [null, null], 'an uncounted drawer is not a gap of zero');
  const said = (l, it) => feed(l).itemHtml(it, now).replace(/<[^>]+>/g, ' ').replace(/[\s\u00a0\u202f]+/g, ' ');
  assert.match(said('fr', short), /Il manque 50 MAD à la clôture Attendu 572,50 MAD, compté 522,50 MAD\. Clôture faite par Sara\. Motif : erreur de monnaie rendue\./);
  assert.match(said('en', over), /Till closed 10 MAD over Expected 400 MAD, counted 410 MAD\. Closed by Sara\./);
  assert.match(said('fr', un), /Caisse fermée sans compter Attendu 300 MAD\. Personne n’a compté le tiroir\./);
  for (const l of ['fr', 'en', 'ar']) for (const it of [un, short, over]) { const h = feed(l).itemHtml(it, now); assert.ok(h.includes(`data-notif-ok="close:${it.ref}"`) && h.includes('data-notif-arg="2026-12-01"') && !/—|\{\w+\}|undefined|null/.test(h), l + ' ' + it.ref); }
  await reviewDay(D1, 'shop', '2026-11-30', 'owner', now);
  assert.equal((await closeChecked(D1, 'shop', 'c7', 'owner', now)).ok, false, 'another shop’s closing'); assert.equal((await closeChecked(D1, 'shop', 'c1") --', 'owner', now)).ok, false);
  assert.deepEqual(await closeChecked(D1, 'shop', 'c1', 'owner', now), { ok: true, close: 'c1' }); await closeChecked(D1, 'shop', 'c5', 'operator', now);
  assert.deepEqual((await lines()).map((x) => x.ref), ['c2'], 'checked ones are gone, the other stays');
  assert.ok(!(await notificationsFor(D1, 'shop', now)).items.some((x) => x.kind === 'z-gap' && x.day === '2026-11-30'), 'and the day checked before stays checked');
  /* A till declares the owner's identifier, an odd identifier for the closing, or an old date: none of them hides it. */
  close('c8', now - 900e3, 30000, null, 'own'); close('constructor', now - 800e3, 40000, 20000); close('c9', now - 10 * DAY, 40000, 20000);
  assert.deepEqual((await lines()).map((x) => x.ref + ':' + x.by), ['constructor:', 'c8:', 'c2:Sara'], 'an owner nobody proved is no excuse, and no name is written that no code proved');
  assert.doesNotMatch(said('fr', (await lines())[1]), /Clôture faite par/);
  await seen('c9', '', '');
  assert.deepEqual((await lines()).map((x) => x.ref), ['constructor', 'c8', 'c2', 'c9'], 'received today, dated ten days ago: a till back from being offline is heard');
  for (let i = 0; i < 14; i++) { close('own-' + i, now - i * 1000, 30000, null, 'own'); await seen('own-' + i, 'own', 'Nadia', null); }
  assert.deepEqual((await lines()).map((x) => x.ref), ['constructor', 'c8', 'c2', 'c9'], 'fourteen closings that need nothing do not push out the ones that do');
  await closeChecked(D1, 'shop', 'constructor', 'owner', now); assert.deepEqual((await lines()).map((x) => x.ref), ['c8', 'c2', 'c9']);
  await closeChecked(D1, 'shop', 'c8', 'owner', now + 40 * DAY);
  assert.deepEqual(Object.keys(JSON.parse(db.prepare("SELECT data FROM store_docs WHERE merchant = 'shop' AND feature = 'z-reviewed'").get().data).closes), ['c8'], 'what was checked more than thirty days ago leaves the document');
});
await ok('the incident words match what the print watch writes', () => {
  const src = fs.readFileSync('functions/api/print/_watch.js', 'utf8');
  const title = (key) => (src.match(new RegExp(key + ":\\s*\\{\\s*title:\\s*'([^']+)'")) || [])[1];
  assert.equal(printIncidentKind(title('offline') + ' · shop'), 'offline');
  assert.equal(printIncidentKind(title('stuck') + ' · shop'), 'stuck');
  assert.equal(printIncidentKind(title('slow') + ' · shop'), '');
  assert.equal(printIncidentKind(title('direct') + ' · shop'), 'direct', 'an iPad that could not reach its printer');
  assert.deepEqual(TRAINING_VOIDS, ['onboarding', 'formation', 'test', 'training']);
});
await ok('no client name, phone, reason or approver leaves the server', async () => {
  for (const db of [fixture(), full().D1]) {
    const body = JSON.stringify(await notificationsFor(db, 'shop', now));
    for (const leak of ['Souad', '0600000000', 'Lucía', 'timeout', 'erreur', 'Yassine', 'Fournisseur', 'Tajine']) assert.ok(!body.includes(leak), leak);
  }
});
await ok('a table prod does not have yet drops its line, the rest still answers', async () => {
  const { items } = await notificationsFor(fixture({ withHotel: false }), 'shop', now);
  const k = byKind(items);
  assert.equal(k.bookings.n, 1, 'tables still counted'); assert.equal(k['print-failed'].n, 2);
});
await ok('read state: per shop, shared by every device, never backwards, never in the future', async () => {
  const { D1 } = full();
  let r = await notificationsFor(D1, 'shop', now);
  assert.equal(r.seenAt, 0); assert.equal(r.unread, r.items.length);
  assert.deepEqual(await markSeen(D1, 'shop', now - 1000e3, now), { ok: true, seenAt: now - 1000e3 });
  r = await notificationsFor(D1, 'shop', now);
  assert.equal(r.unread, unreadCount(r.items, now - 1000e3)); assert.ok(r.unread > 0 && r.unread < r.items.length);
  assert.deepEqual(await markSeen(D1, 'shop', now - 5000e3, now), { ok: true, seenAt: now - 1000e3 }, 'an older device cannot move it back');
  assert.equal((await markSeen(D1, 'shop', now + DAY, now)).seenAt, now, 'a clock ahead is clamped to now');
  assert.equal((await notificationsFor(D1, 'shop', now)).unread, 0);
  assert.equal((await notificationsFor(D1, 'other', now)).seenAt, 0, 'another shop keeps its own');
  assert.equal((await markSeen(D1, 'shop', 'x', now)).ok, false);
});
await ok('the routes refuse a bad slug and a store the session does not own', async () => {
  const env = { DB: fixture(), AUTH_SECRET: 'x'.repeat(40) };
  assert.equal((await onRequestGet({ request: new Request('https://x/api/notifications?merchant=../x'), env })).status, 400);
  assert.equal((await onRequestGet({ request: new Request('https://x/api/notifications?merchant=shop'), env })).status, 403);
  const post = (body) => onRequestPost({ request: new Request('https://x/api/notifications', { method: 'POST', body }), env });
  assert.equal((await post('{nope')).status, 400);
  assert.equal((await post(JSON.stringify({ merchant: '../x', seenAt: now }))).status, 400);
  assert.equal((await post(JSON.stringify({ merchant: 'shop', seenAt: now }))).status, 403);
  const perms = fs.readFileSync('functions/api/_permissions.js', 'utf8'), tier = fs.readFileSync('functions/auth/_session-tier.js', 'utf8');
  assert.match(perms, /\['\/api\/notifications', '\*', 'reports\.revenue'\]/, 'reading and marking read need the revenue right');
  assert.match(tier, /\['\/api\/notifications', 'manager'\]/);
  const route = fs.readFileSync('functions/api/notifications.js', 'utf8');
  assert.match(route, /if \(operator\) return json\(\{ ok: true, seenAt: null, operator: true \}\)/, 'God mode never marks the owner’s bell read');
});

/* ── client ─────────────────────────────────────────────────────────────── */
function feed(lang, extra = {}) {
  const store = new Map();
  const window = { KiwiI18n: { getLang: () => lang }, addEventListener() {}, ...extra };
  const document = { hidden: true, querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, body: {} };
  vm.runInNewContext(fs.readFileSync('assets/notifications-feed.js', 'utf8'), {
    window, document, setInterval: () => 0, setTimeout: () => 0, clearTimeout: () => {}, fetch: async () => ({ ok: false }),
    MutationObserver: class { observe() {} }, Intl, Date,
    localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) },
  });
  return window.KiwiNotifFeed;
}
await ok('the drawer says it in three languages, with the right plural and the way to fix it', () => {
  for (const [lang, one, many, view] of [['fr', '1 ticket non imprimé', '2 tickets non imprimés', 'Voir'], ['en', '1 ticket not printed', '2 tickets not printed', 'View'], ['ar', '1 تذكرة لم تُطبع', '2 تذاكر لم تُطبع', 'عرض']]) {
    const F = feed(lang);
    assert.ok(F.itemHtml({ kind: 'print-failed', n: 1, at: now - 600e3 }, now).includes(one));
    const h = F.itemHtml({ kind: 'print-failed', n: 2, at: now - 600e3, nav: { action: 'nav-terminaux' } }, now);
    assert.ok(h.includes(many) && h.includes(view) && h.includes('data-notif-go="nav-terminaux"'), lang);
    assert.equal(F.itemHtml({ kind: 'unknown-kind', n: 3 }, now), '', 'an unknown kind from a newer server shows nothing');
    for (const [kind, extra] of [['print-incident', { sub: 'offline' }], ['print-incident', { sub: 'stuck' }], ['print-incident', { sub: 'direct' }], ['till-offline', { label: 'Caisse' }], ['web-orders', { oldest: now - 3600e3 }],
      ['orders-pending', {}], ['approvals', {}], ['z-gap', { day: '2026-11-30', cents: 6000, reported: 56000, server: 50000, missing: 2 }], ['bookings', {}], ['voids', { cents: 15050 }], ['kitchen-voids', { cents: 17000 }], ['refunds', { cents: 2500 }], ['discounts', { cents: 9000 }]]) {
      const html = F.itemHtml({ kind, n: 1, at: now - 600e3, ...extra }, now);
      assert.ok(html.includes('class="notif'), lang + ' ' + kind);
      assert.ok(!/—|\{\w+\}|undefined|NaN/.test(html), lang + ' ' + kind + ' reads clean: ' + html);
    }
    assert.equal(F.itemHtml({ kind: 'print-incident', sub: 'slow', n: 1 }, now), '', 'a sub-kind it does not know shows nothing');
  }
});
await ok('a store whose team cards lost information is told, and the line ends by itself or with « C’est vérifié »', async () => {
  const db = new DatabaseSync(':memory:'); db.exec(fs.readFileSync('schema.sql', 'utf8'));
  const D = d1(db), cut = (id) => ({ id, firstName: 'Selam', pinCode: '4321', function: 'Caissier' }), full = (id) => ({ ...cut(id), baseSalary: 0, email: '', contract: 'CDI' });
  const put = (f, d, m = 'jon') => db.prepare("INSERT OR REPLACE INTO store_docs (merchant, feature, data, rev, updated_ts) VALUES (?, ?, ?, 1, 1)").run(m, f, JSON.stringify(d));
  const of = async (m = 'jon') => (await notificationsFor(D, m, now)).items.filter((x) => x.kind === 'team-check');
  put('team', { members: [cut('a'), cut('b'), full('c'), { ...cut('d'), deleted: true }] }); put('team', { members: [cut('a')] }, 'other');
  assert.deepEqual(await of(), [], 'nobody is told without the operator’s flag');
  put('team-check', { at: now - 1000 });
  const [it] = await of();
  assert.deepEqual([it.n, it.severity, it.nav.action], [2, 'action', 'nav-equipe']);
  assert.ok(!/Selam|4321/.test(JSON.stringify(it))); assert.deepEqual(await of('other'), []);
  for (const [lang, word] of [['fr', 'pas tout'], ['en', 'not all of it'], ['ar', 'وليس كلها']]) {
    const h = feed(lang).itemHtml(it, now);
    assert.ok(h.includes(word) && h.includes('data-notif-go="nav-equipe"') && h.includes('data-notif-ok="team-check"') && !/—|\{\w+\}|undefined/.test(h), lang);
  }
  put('team', { members: [full('a'), cut('b')] }); assert.equal((await of())[0].n, 1, 'one card filled in');
  await teamChecked(D, 'jon', 'owner', now); assert.deepEqual(await of(), []);
  put('team-check', { at: now - 1000 }); put('team', { members: [full('a'), full('b')] }); assert.deepEqual(await of(), [], 'all filled in: it ends by itself');
});
await ok('a closing says both amounts and offers « C’est vérifié »', () => {
  for (const [lang, okWord] of [['fr', 'C’est vérifié'], ['en', 'All checked'], ['ar', 'تم التحقق']]) {
    const h = feed(lang).itemHtml({ kind: 'z-gap', n: 1, at: now, day: '2026-11-30', cents: 6000, reported: 56000, server: 50000, missing: 2, nav: { action: 'nav-transactions-day', arg: '2026-11-30' } }, now);
    assert.ok(h.includes('data-notif-ok="2026-11-30"') && h.includes(okWord) && h.includes('560') && h.includes('500'), lang);
  }
  assert.ok(feed('fr').itemHtml({ kind: 'z-gap', n: 1, at: now, day: '2026-11-30', cents: 0, reported: 56000, server: 56000 }, now).includes('totaux sont égaux'));
  assert.ok(!feed('fr').itemHtml({ kind: 'voids', n: 1, at: now, cents: 100 }, now).includes('data-notif-ok'));
});
await ok('unread lines carry the dot, read ones do not; times read like a person', () => {
  const F = feed('fr');
  assert.ok(F.itemHtml({ kind: 'voids', n: 1, at: now - 60e3, cents: 100 }, now, now - 120e3).includes('notif unread'));
  assert.ok(!F.itemHtml({ kind: 'voids', n: 1, at: now - 60e3, cents: 100 }, now, now).includes('notif unread'));
  assert.equal(F.when(now - 20e3, now), 'à l’instant');
  assert.equal(F.when(now - 12 * 60e3, now), 'il y a 12 min');
  assert.equal(F.when(now - 3 * 3600e3, now), 'il y a 3 h');
  assert.equal(F.unreadOf({ items: [{ kind: 'voids', at: 5 }, { kind: 'refunds', at: 15 }, { kind: 'future-kind', at: 20 }], seenAt: 10 }), 1, 'counts unread lines it can show, not kinds');
});
await ok('two groups, and the selected day’s Z already in the page is not told twice', () => {
  const F = feed('fr');
  const items = [{ kind: 'z-gap', severity: 'action', n: 1, at: now, day: '2026-11-30', cents: 100, nav: { action: 'nav-transactions-day', arg: '2026-11-30' } },
    { kind: 'web-orders', severity: 'action', n: 1, at: now }, { kind: 'voids', severity: 'info', n: 1, at: now, cents: 100 }];
  const h = F.listHtml({ items, now, seenAt: 0 }, '');
  assert.ok(h.indexOf('À traiter') < h.indexOf('commande en ligne') && h.indexOf('commande en ligne') < h.indexOf('Dernières 24 heures') && h.indexOf('Dernières 24 heures') < h.indexOf('vente annulée'));
  assert.ok(h.includes('data-notif-arg="2026-11-30"'));
  const z = '<div class="notif" data-z="2026-11-30">Z</div>';
  const h2 = F.listHtml({ items, now, seenAt: 0 }, z);
  assert.ok(h2.includes(z) && !h2.includes('data-notif-kind="z-gap"'), 'the page’s own Z line wins');
  assert.equal(F.listHtml({ items: [], now }, ''), '', 'nothing, so the drawer shows its empty state');
  const G = feed('fr', { KiwiZReconciliation: { reference: () => ({ day: '2026-11-30' }) } });
  const h3 = G.listHtml({ items, now, seenAt: 0 }, '<div class="notif unread" id="kiwi-z-reconciliation-alert">Écart</div>');
  assert.ok(!h3.includes('data-notif-kind="z-gap"'), 'the day comes from z-reconciliation.js, its alert has no date in it');
});
await ok('the drawer words a contract notice by its nearest day', () => {
  for (const [lang, soon, ended, today] of [['fr', 'dans 12 jours', 'depuis 5 jours', 'aujourd’hui'], ['en', 'in 12 days', '5 days ago', 'today'], ['ar', 'الأيام المتبقية: 12', 'مرّت على نهايته: 5', 'اليوم']]) {
    const F = feed(lang);
    assert.ok(F.itemHtml({ kind: 'contracts', n: 2, days: 12, nav: { action: 'nav-equipe' } }, now).includes(soon), lang + ' soon');
    assert.ok(F.itemHtml({ kind: 'contracts', n: 1, days: -5 }, now).includes(ended), lang + ' ended');
    assert.ok(F.itemHtml({ kind: 'contracts', n: 1, days: 0 }, now).includes(today), lang + ' today');
    assert.ok(F.itemHtml({ kind: 'contracts', n: 2, days: 12, nav: { action: 'nav-equipe' } }, now).includes('data-notif-go="nav-equipe"'));
  }
});
await ok('fixed-term contracts: ending within 30 days or ended in the last 14, counted on the Moroccan day, never a name', async () => {
  const { contractsDue } = await import('../functions/api/notifications.js');
  const at = Date.parse('2026-11-30T23:30:00Z');
  const doc = { removed: [{ id: 'gone' }], members: [
    { id: 'a', firstName: 'Salma', contract: 'CDD', endDate: '2026-12-10' },
    { id: 'b', firstName: 'Youssef', contract: 'Stage', endDate: '2026-12-01' },
    { id: 'c', firstName: 'Imane', contract: 'CDD', endDate: '2027-02-01' },
    { id: 'd', firstName: 'Karim', contract: 'CDI', endDate: '2026-12-02' },
    { id: 'gone', firstName: 'Old', contract: 'CDD', endDate: '2026-12-03' },
    { id: 'e', firstName: 'Del', contract: 'CDD', endDate: '2026-12-04', deleted: true },
    { id: 'f', firstName: 'Nora', contract: 'Stage', endDate: 'not-a-date' },
  ] };
  const due = contractsDue(JSON.stringify(doc), at);
  assert.deepEqual({ kind: due.kind, n: due.n, days: due.days, nav: due.nav.action }, { kind: 'contracts', n: 2, days: 1, nav: 'nav-equipe' });
  assert.ok(due.at > 0 && due.at <= at, 'a stable day, so the line is new once');
  assert.ok(!JSON.stringify(due).includes('Salma') && !JSON.stringify(due).includes('Youssef'), 'a count and a day, no name');
  const ended = contractsDue({ members: [{ id: 'x', contract: 'CDD', endDate: '2026-11-25' }, { id: 'y', contract: 'CDD', endDate: '2026-11-01' }] }, at);
  assert.equal(ended.n, 1); assert.equal(ended.days, -5, 'ended 5 days ago still counts, over 14 days does not');
  assert.equal(contractsDue('{bad json', at), null); assert.equal(contractsDue(JSON.stringify({ members: [doc.members[2], doc.members[3]] }), at), null);
  assert.equal(contractsDue({ members: [{ id: 'z', contract: 'CDD', endDate: '2026-11-30' }] }, Date.parse('2026-11-30T23:59:00Z')).days, 0, 'still today until midnight in Casablanca');
});
await ok('the bell is loaded with the page, stamped, and no hard-coded copy is left', () => {
  const startup = fs.readFileSync('assets/pages/dashboard-startup.js', 'utf8'), sw = fs.readFileSync('kiwi-sw.js', 'utf8');
  const v = (startup.match(/'assets\/notifications-feed\.js\?v=(\d+)'/) || [])[1];
  assert.ok(v, 'in the dashboard startup list'); assert.ok(sw.includes(`'/assets/notifications-feed.js?v=${v}'`), 'precached at the same stamp');
  for (const f of ['assets/interactive/handlers.js', 'assets/z-reconciliation.js']) assert.ok(!/notifications-feed\.js\?v=/.test(fs.readFileSync(f, 'utf8')), f + ' loads no second copy');
  const src = fs.readFileSync('assets/notifications-feed.js', 'utf8');
  assert.ok(!/—/.test(src.replace(/\/\*[\s\S]*?\*\//g, '')), 'no em dash in what the bell says');
  assert.ok(!/font-style:\s*italic/.test(src));
});

console.log(`notifications-feed: ${n} passed`);
