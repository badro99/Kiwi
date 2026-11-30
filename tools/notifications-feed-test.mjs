/* La cloche d'un vrai commerce (functions/api/notifications.js,
 * assets/notifications-feed.js, rating 494) : ce qui s'est passé ces 24 heures,
 * compté sur les lignes que Kiwi écrit déjà, pour un seul commerce, sans nom de
 * client ni code, et une table absente qui retire sa ligne sans casser le reste. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { DatabaseSync } from 'node:sqlite';
import { notificationsFor, onRequestGet } from '../functions/api/notifications.js';

let n = 0;
const ok = async (name, fn) => { await fn(); n++; console.log('  ✓ ' + name); };
const DAY = 86400000, now = Date.UTC(2026, 11, 1, 12);
function fixture({ withHotel = true } = {}) {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE print_jobs (id TEXT, merchant TEXT, status TEXT, created_ts INTEGER, error TEXT);
    CREATE TABLE web_orders (id TEXT, merchant TEXT, status TEXT, created_ts INTEGER);
    CREATE TABLE orders (id TEXT, merchant TEXT, status TEXT, created_ts INTEGER, customer TEXT);
    ${withHotel ? 'CREATE TABLE hotel_reservations (merchant TEXT, id TEXT, status TEXT, created_ts INTEGER, customer_name TEXT);' : ''}
    CREATE TABLE store_docs (merchant TEXT, feature TEXT, data TEXT);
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
  q("INSERT INTO store_docs VALUES ('shop','reservations',?)", JSON.stringify({ list: [{ createdAt: now - 3600e3 }, { createdAt: now - 3 * DAY }, { createdAt: now - 60e3, status: 'cancelled' }] }));
  q("INSERT INTO sale_void_history VALUES ('v1','shop',?, 4500, 'erreur')", now - 7200e3);
  q("INSERT INTO sale_void_history VALUES ('v2','shop',?, 1500, 'erreur')", now - 3600e3);
  const D1 = { prepare(sql) { let args = []; const st = { bind(...v) { args = v; return st; },
    async first() { return db.prepare(sql).get(...args) ?? null; }, async all() { return { results: db.prepare(sql).all(...args) }; } }; return st; } };
  return D1;
}
const byKind = (items) => Object.fromEntries(items.map((x) => [x.kind, x]));

await ok('the last 24 hours, for this shop only, counted from real rows', async () => {
  const { items } = await notificationsFor(fixture(), 'shop', now);
  const k = byKind(items);
  assert.equal(k['print-failed'].n, 2, 'failed and expired, not done, not older, not the other shop');
  assert.equal(k['web-orders'].n, 1);
  assert.equal(k['orders-pending'].n, 1);
  assert.equal(k.bookings.n, 2, 'one hotel stay and one table, cancelled ones and old ones left out');
  assert.equal(k.voids.n, 2); assert.equal(k.voids.cents, 6000);
  assert.equal(k.refunds, undefined, 'no refund, no line');
  assert.deepEqual(k['web-orders'].nav, { action: 'nav-weborders' });
});
await ok('no client name, phone or reason leaves the server', async () => {
  const body = JSON.stringify(await notificationsFor(fixture(), 'shop', now));
  for (const leak of ['Souad', '0600000000', 'Lucía', 'timeout', 'erreur']) assert.ok(!body.includes(leak), leak);
});
await ok('a table prod does not have yet drops its line, the rest still answers', async () => {
  const { items } = await notificationsFor(fixture({ withHotel: false }), 'shop', now);
  const k = byKind(items);
  assert.equal(k.bookings.n, 1, 'tables still counted'); assert.equal(k['print-failed'].n, 2);
});
await ok('the route refuses a bad slug and a store the session does not own', async () => {
  const env = { DB: fixture(), AUTH_SECRET: 'x'.repeat(40) };
  assert.equal((await onRequestGet({ request: new Request('https://x/api/notifications?merchant=../x'), env })).status, 400);
  assert.equal((await onRequestGet({ request: new Request('https://x/api/notifications?merchant=shop'), env })).status, 403);
  const perms = fs.readFileSync('functions/api/_permissions.js', 'utf8'), tier = fs.readFileSync('functions/auth/_session-tier.js', 'utf8');
  assert.match(perms, /\['\/api\/notifications', 'GET', 'reports\.revenue'\]/); assert.match(tier, /\['\/api\/notifications', 'manager'\]/);
});
await ok('the drawer says it in three languages, with the right plural and the way to fix it', () => {
  for (const [lang, one, many, view] of [['fr', '1 ticket non imprimé', '2 tickets non imprimés', 'Voir'], ['en', '1 ticket not printed', '2 tickets not printed', 'View'], ['ar', '1 تذكرة لم تُطبع', '2 تذاكر لم تُطبع', 'عرض']]) {
    const window = { KiwiI18n: { getLang: () => lang } };
    vm.runInNewContext(fs.readFileSync('assets/notifications-feed.js', 'utf8'), { window, document: { hidden: true, querySelector: () => null }, setInterval: () => 0, fetch: async () => ({ ok: false }) });
    const F = window.KiwiNotifFeed;
    assert.ok(F.itemHtml({ kind: 'print-failed', n: 1, at: now - 600e3 }, now).includes(one));
    const h = F.itemHtml({ kind: 'print-failed', n: 2, at: now - 600e3, nav: { action: 'settings' } }, now);
    assert.ok(h.includes(many) && h.includes(view) && h.includes('data-action="settings"'));
    assert.equal(F.itemHtml({ kind: 'unknown-kind', n: 3 }, now), '', 'an unknown kind from a newer server shows nothing');
    assert.ok(!/—/.test(h));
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
  assert.ok(!JSON.stringify(due).includes('Salma') && !JSON.stringify(due).includes('Youssef'), 'a count and a day, no name');
  const ended = contractsDue({ members: [{ id: 'x', contract: 'CDD', endDate: '2026-11-25' }, { id: 'y', contract: 'CDD', endDate: '2026-11-01' }] }, at);
  assert.equal(ended.n, 1); assert.equal(ended.days, -5, 'ended 5 days ago still counts, over 14 days does not');
  assert.equal(contractsDue('{bad json', at), null); assert.equal(contractsDue(JSON.stringify({ members: [doc.members[2], doc.members[3]] }), at), null);
  assert.equal(contractsDue({ members: [{ id: 'z', contract: 'CDD', endDate: '2026-11-30' }] }, Date.parse('2026-11-30T23:59:00Z')).days, 0, 'still today until midnight in Casablanca');
});
await ok('the drawer words a contract notice by its nearest day', () => {
  for (const [lang, soon, ended, today] of [['fr', 'dans 12 jours', 'depuis 5 jours', 'aujourd’hui'], ['en', 'in 12 days', '5 days ago', 'today'], ['ar', 'الأيام المتبقية: 12', 'مرّت على نهايته: 5', 'اليوم']]) {
    const window = { KiwiI18n: { getLang: () => lang } };
    vm.runInNewContext(fs.readFileSync('assets/notifications-feed.js', 'utf8'), { window, document: { hidden: true, querySelector: () => null }, setInterval: () => 0, fetch: async () => ({ ok: false }) });
    const F = window.KiwiNotifFeed;
    assert.ok(F.itemHtml({ kind: 'contracts', n: 2, days: 12, nav: { action: 'nav-equipe' } }, now).includes(soon), lang + ' soon');
    assert.ok(F.itemHtml({ kind: 'contracts', n: 1, days: -5 }, now).includes(ended), lang + ' ended');
    assert.ok(F.itemHtml({ kind: 'contracts', n: 1, days: 0 }, now).includes(today), lang + ' today');
    assert.ok(F.itemHtml({ kind: 'contracts', n: 2, days: 12, nav: { action: 'nav-equipe' } }, now).includes('data-action="nav-equipe"'));
  }
});

console.log(`notifications-feed: ${n} passed`);
