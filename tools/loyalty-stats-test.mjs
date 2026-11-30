/* Programme de fidélité › « Résultats du programme » (functions/api/loyalty-stats.js,
 * assets/loyalty-performance.js): every figure is a count over the ledgers the
 * programme writes, scoped to one merchant, behind the revenue guard. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { loyaltyStats, onRequestGet } from '../functions/api/loyalty-stats.js';

const db = new DatabaseSync(':memory:');
db.exec(`CREATE TABLE client_purchase_events (merchant TEXT, ref TEXT, client_id TEXT, amount INTEGER DEFAULT 0, points INTEGER DEFAULT 0,
  stamps INTEGER DEFAULT 0, visits INTEGER DEFAULT 1, created_ts INTEGER, srv_ts INTEGER DEFAULT 0, method TEXT DEFAULT '', items TEXT DEFAULT '[]', sale_ref TEXT DEFAULT '');
CREATE TABLE client_reward_events (merchant TEXT, ref TEXT, client_id TEXT, points_delta INTEGER DEFAULT 0, stamps_delta INTEGER DEFAULT 0, created_ts INTEGER, srv_ts INTEGER DEFAULT 0);
CREATE TABLE sales (id TEXT, merchant TEXT, amount REAL, amount_cents INTEGER, ts INTEGER, void_ts INTEGER, channel TEXT);`);
const D1 = {
  prepare(sql) { let args = []; const st = { bind(...v) { args = v; return st; },
    async first() { return db.prepare(sql).get(...args) ?? null; }, async all() { return { results: db.prepare(sql).all(...args) }; } }; return st; },
};
const DAY = 86400000, now = Date.UTC(2026, 11, 1, 12);
const P = db.prepare('INSERT INTO client_purchase_events (merchant, ref, client_id, amount, points, stamps, visits, created_ts) VALUES (?,?,?,?,?,?,?,?)');
let r = 0;
const buy = (m, c, daysAgo, amount, stamps = 1, visits = 1) => P.run(m, 'p' + (r++), c, amount, 0, stamps, visits, now - daysAgo * DAY);
// a: member since 50 days, came back this month. b: member seen 40 days ago, not back. c: new this month.
buy('shop', 'a', 50, 100); buy('shop', 'a', 40, 80); buy('shop', 'a', 5, 120);
buy('shop', 'b', 45, 60);
buy('shop', 'c', 3, 40); buy('shop', 'c', 2, 50, 1, 0); // second row is a duplicate (visits 0)
buy('shop', 'z', 4, 999, 0); // identified client who never earned: not a member
buy('other', 'a', 2, 5000); // another merchant
db.prepare('INSERT INTO client_reward_events VALUES (?,?,?,?,?,?,0)').run('shop', 'r1', 'a', 0, -10, now - 6 * DAY);
db.prepare('INSERT INTO client_reward_events VALUES (?,?,?,?,?,?,0)').run('shop', 'r2', 'a', 0, -10, now - 70 * DAY);
db.prepare('INSERT INTO client_reward_events VALUES (?,?,?,?,?,?,0)').run('shop', 'r3', 'c', 0, 1, now - 2 * DAY);
const S = db.prepare('INSERT INTO sales VALUES (?,?,?,?,?,?,?)');
S.run('s1', 'shop', 500, 50000, now - 3 * DAY, null, 'pos'); S.run('s2', 'shop', 300, 30000, now - 1 * DAY, now, 'pos');
S.run('s3', 'shop', -100, -10000, now - 1 * DAY, null, 'refund'); S.run('s4', 'shop', 900, 90000, now - 40 * DAY, null, 'pos');
S.run('s5', 'other', 900, 90000, now - 2 * DAY, null, 'pos');

let pass = 0; const ok = async (name, fn) => { await fn(); pass += 1; console.log('  ✓ ' + name); };
const s = await loyaltyStats(D1, 'shop', now);
await ok('members are clients who earned, one merchant only', () => {
  assert.equal(s.members, 3); assert.equal(s.newMembers30, 1);
});
await ok('active members, visits and spend over 30 days (duplicates are not visits)', () => {
  assert.equal(s.activeMembers30, 2); assert.equal(s.memberVisits30, 2); assert.equal(s.memberSpendCents30, 16000);
});
await ok('share of takings excludes voided sales, refunds and other days', () => {
  assert.equal(s.takingsCents30, 50000); assert.equal(s.memberShare30, 16000 / 50000);
});
await ok('rewards given count only handed-over rewards in the window', () => {
  assert.equal(s.rewards30, 1); assert.equal(s.rewardStamps30, 10);
});
await ok('return rate: members seen 31 to 60 days ago who came back', () => {
  assert.equal(s.returnBase, 2); assert.equal(s.returnRate, 0.5);
});
await ok('new members by week: eight buckets, the newest last', () => {
  assert.equal(s.newMembersByWeek.length, 8); assert.equal(s.newMembersByWeek.reduce((a, b) => a + b, 0), 3); // a (50 d), b (45 d), c (3 d)
  assert.equal(s.newMembersByWeek[7], 1);
});
await ok('an empty book answers zeros and nulls, never a made-up rate', async () => {
  const e = await loyaltyStats(D1, 'empty', now);
  assert.equal(e.members, 0); assert.equal(e.memberShare30, null); assert.equal(e.returnRate, null);
});
await ok('the route refuses another merchant and a bad slug', async () => {
  const env = { DB: D1, AUTH_SECRET: 'x'.repeat(40) };
  const res = await onRequestGet({ request: new Request('https://k/api/loyalty-stats?merchant=shop'), env });
  assert.equal(res.status, 403);
  const bad = await onRequestGet({ request: new Request('https://k/api/loyalty-stats?merchant=..%2Fx'), env });
  assert.equal(bad.status, 400);
});
await ok('the route sits behind the revenue right and the manager tier', () => {
  assert.match(fs.readFileSync('functions/api/_permissions.js', 'utf8'), /\['\/api\/loyalty-stats', 'GET', 'reports\.revenue'\]/);
  assert.match(fs.readFileSync('functions/auth/_session-tier.js', 'utf8'), /\['\/api\/loyalty-stats', 'manager'\]/);
});
await ok('the panel shows only on a real session and has its words in FR, EN and AR', () => {
  const ui = fs.readFileSync('assets/loyalty-performance.js', 'utf8');
  assert.match(ui, /if \(!real\(\) \|\|/);
  for (const k of ['title', 'members', 'share', 'rewards', 'back', 'none']) assert.equal((ui.match(new RegExp('\\b' + k + ': ', 'g')) || []).length, 3, k);
});
console.log(`loyalty-stats: ${pass} passed`);
