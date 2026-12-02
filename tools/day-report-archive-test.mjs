#!/usr/bin/env node
/* Rapport journalier · l'archive des Z, une ligne par journée (scorecard 91,
 * 2 Dec 2026).
 *
 * Le classeur `dayreports` est UN document borné (370 jours, 1,5 Mo) : passé
 * le budget, la caisse retire le détail des vieilles journées, puis les
 * journées elles-mêmes, et un refus 413 laisse le Z complet sur l'appareil
 * seulement. La table day_reports (migration 0043) garde chaque journée
 * entière, pour toujours, côté serveur :
 *   - POST /api/day-reports range des journées (31 au plus par appel) ;
 *   - une écriture ne perd jamais une clôture : une copie qui en oublie une,
 *     ou qui n'a plus le détail que l'archive a, laisse l'archive telle quelle ;
 *   - GET ?day= rend une journée, GET sans jour rend l'index ; le premier index
 *     d'un magasin reprend les journées du document (rattrapage) ;
 *   - mêmes portes que le document : la caisse appairée du magasin ou une
 *     session au palier gérant ; un autre magasin, personne ;
 *   - sans la migration, 503 not-migrated : la caisse garde le document seul.
 *   node tools/day-report-archive-test.mjs */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import vm from 'node:vm';
import { onRequestGet, onRequestPost, MAX_ROWS } from '../functions/api/day-reports.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCHEMA = fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8');
const SECRET = 'test-secret-day-report-archive';
const M = 'boutique-archive', OTHER = 'voisin-archive';
let n = 0; const ok = (c, m) => { n++; assert.ok(c, m); };

function world({ migrated = true } = {}) {
  const sql = new DatabaseSync(':memory:');
  sql.exec(SCHEMA);
  if (!migrated) sql.exec('DROP TABLE day_reports');
  const now = Date.now();
  const cfg = sql.prepare("INSERT INTO merchant_config (merchant, features, plan, type, name, status, till_epoch, updated_ts) VALUES (?, '{}', 'plus', 'boutique', ?, 'active', 0, ?)");
  cfg.run(M, 'Boutique Archive', now); cfg.run(OTHER, 'Voisin', now);
  class Stmt {
    constructor(q) { this.q = q; this.args = []; }
    bind(...a) { this.args = a.map((x) => (x === undefined ? null : x)); return this; }
    async first() { return sql.prepare(this.q).get(...this.args) ?? null; }
    async all() { return { results: sql.prepare(this.q).all(...this.args) }; }
    async run() { const r = sql.prepare(this.q).run(...this.args); return { meta: { changes: Number(r.changes) } }; }
  }
  const DB = { prepare: (q) => new Stmt(q), batch: async (list) => { const out = []; for (const s of list) out.push(await s.run()); return out; } };
  return { sql, env: { DB, AUTH_SECRET: SECRET } };
}
async function tillCookie(merchant) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const bytes = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode('kiwi-till-v1:' + merchant)));
  return 'kiwi_till=' + Array.from(bytes, (v) => v.toString(16).padStart(2, '0')).join('');
}
const day = (d, closed, extra) => ({ day: d, total: 1200, closedCount: closed, revisions: closed ? [{ closed: true, closedAt: Date.parse(d + 'T22:00:00Z'), sessionId: 's-' + d, terminalId: 't1' }] : [],
  categories: [{ name: 'Robes', total: 1200, products: [{ name: 'Robe lin', qty: 2, total: 1200 }] }], ...(extra || {}) });
const post = (env, body, cookie) => onRequestPost({ env, request: new Request('https://kiwi.test/api/day-reports', { method: 'POST', headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body) }) });
const get = (env, qs, cookie) => onRequestGet({ env, request: new Request('https://kiwi.test/api/day-reports?' + qs, { headers: cookie ? { cookie } : {} }) });
const body = async (r) => r.json();

const w = world();
const till = await tillCookie(M), otherTill = await tillCookie(OTHER);

/* ── Doors ─────────────────────────────────────────────────────────────── */
ok((await post(w.env, { merchant: M, days: { '2026-11-02': day('2026-11-02', 1) } })).status === 403, 'nobody signed in: refused');
ok((await post(w.env, { merchant: M, days: { '2026-11-02': day('2026-11-02', 1) } }, otherTill)).status === 403, "another shop's till: refused");
ok((await get(w.env, 'merchant=' + M + '&day=2026-11-02', otherTill)).status === 403, "another shop's till cannot read either");

/* ── Write and read one day ────────────────────────────────────────────── */
let r = await post(w.env, { merchant: M, days: { '2026-11-02': day('2026-11-02', 1), '2026-11-03': day('2026-11-03', 0) } }, till);
let j = await body(r);
ok(r.status === 200 && j.ok && JSON.stringify(j.saved.sort()) === '["2026-11-02","2026-11-03"]', 'the till archives two days: ' + JSON.stringify(j));
r = await get(w.env, 'merchant=' + M + '&day=2026-11-02', till); j = await body(r);
ok(r.status === 200 && j.report && j.report.categories[0].products[0].name === 'Robe lin', 'one day comes back whole, detail included');
ok((await get(w.env, 'merchant=' + M + '&day=2026-10-01', till)).status === 404, 'a day never archived: 404');

/* ── Never lose a closure, never lose detail ───────────────────────────── */
r = await post(w.env, { merchant: M, days: { '2026-11-02': day('2026-11-02', 0) } }, till); j = await body(r);
ok(JSON.stringify(j.kept) === '["2026-11-02"]' && !j.saved.length, 'a copy that forgot a closure leaves the archive as it was');
r = await get(w.env, 'merchant=' + M + '&day=2026-11-02', till); j = await body(r);
ok(j.report.closedCount === 1, 'the closure is still there');
const trimmed = day('2026-11-02', 1, { detailTrimmed: true }); delete trimmed.categories;
r = await post(w.env, { merchant: M, days: { '2026-11-02': trimmed } }, till); j = await body(r);
ok(JSON.stringify(j.kept) === '["2026-11-02"]', 'a trimmed copy (old day compacted on the till) does not replace the full one');
r = await post(w.env, { merchant: M, days: { '2026-11-03': day('2026-11-03', 1) } }, till); j = await body(r);
ok(JSON.stringify(j.saved) === '["2026-11-03"]', 'a later closure on the same day replaces the earlier copy');

/* A closed day only changes with a new closure (security review, 2 Dec). */
r = await post(w.env, { merchant: M, days: { '2026-11-03': day('2026-11-03', 1, { total: 999999 }) } }, till); j = await body(r);
ok(JSON.stringify(j.kept) === '["2026-11-03"]', 'a closed day rewritten with other figures and no new closure is kept as it was');
r = await get(w.env, 'merchant=' + M + '&day=2026-11-03', till); j = await body(r);
ok(j.report.total === 1200, 'the figures of the closed Z did not move');
const second = day('2026-11-03', 2); second.revisions.push({ closed: true, closedAt: Date.parse('2026-11-03T23:30:00Z'), sessionId: 's-2', terminalId: 't1' });
r = await post(w.env, { merchant: M, days: { '2026-11-03': second } }, till); j = await body(r);
ok(JSON.stringify(j.saved) === '["2026-11-03"]', 'a second closure of the day (next service) is archived');

/* ── Bounds ────────────────────────────────────────────────────────────── */
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
r = await post(w.env, { merchant: M, days: { '2026-02-30': day('2026-02-30', 0), '2019-12-31': day('2019-12-31', 0), [iso(Date.now() + 3 * 86400000)]: day('2026-01-01', 0) } }, till); j = await body(r);
ok(j.refused.length === 3 && j.refused.every((x) => x.why === 'bad-day') && !j.saved.length, 'no impossible date, nothing before 2020, nothing days ahead');
r = await post(w.env, { merchant: M, days: { [iso(Date.now() + 86400000)]: day('2026-01-01', 0) } }, till); j = await body(r);
ok(j.saved.length === 1, 'tomorrow (a till ahead of UTC near midnight) is accepted');
{
  const w4 = world();
  const ins = w4.sql.prepare("INSERT INTO day_reports (merchant, day, data, closed_count, updated_ts) VALUES (?, ?, '{}', 0, 1)");
  const start = Date.UTC(2020, 0, 1);
  for (let i = 0, n = 0; n < MAX_ROWS; i++) { const d = iso(start + i * 86400000); if (d === iso(Date.now())) continue; ins.run(M, d); n++; }
  r = await post(w4.env, { merchant: M, days: { [iso(Date.now())]: day('2026-01-01', 0) } }, till); j = await body(r);
  ok(j.refused.length === 1 && j.refused[0].why === 'archive-full', 'a store at its row cap: a NEW day is refused by name');
  r = await post(w4.env, { merchant: M, days: { [iso(start)]: day('2020-01-01', 1) } }, till); j = await body(r);
  ok(j.saved.length === 1, 'an existing day still updates at the cap');
}
r = await post(w.env, { merchant: M, days: { 'nope': day('2026-11-04', 1), '2026-11-05': 'text' } }, till); j = await body(r);
ok(r.status === 200 && JSON.stringify(j.refused.map((x) => x.day).sort()) === '["2026-11-05","nope"]' && !j.saved.length, 'a bad key or a non-object is refused by name');
const huge = day('2026-11-06', 1, { pad: 'x'.repeat(450000) });
r = await post(w.env, { merchant: M, days: { '2026-11-06': huge } }, till); j = await body(r);
ok(j.refused.length === 1 && j.refused[0].why === 'too-large', 'one day over 400 000 characters is refused, not truncated');
const many = {}; for (let i = 1; i <= 32; i++) many['2026-10-' + String(i).padStart(2, '0')] = day('2026-10-01', 0);
ok((await post(w.env, { merchant: M, days: many }, till)).status === 413, 'more than 31 days in one call: 413');

/* ── Index and catch-up from the document ──────────────────────────────── */
const w2 = world();
const doc = { days: { '2026-09-10': day('2026-09-10', 1), '2026-09-11': day('2026-09-11', 2) } };
w2.sql.prepare("INSERT INTO store_docs (merchant, feature, data, rev, updated_ts) VALUES (?, 'dayreports', ?, 1, ?)").run(M, JSON.stringify(doc), Date.now());
r = await get(w2.env, 'merchant=' + M, till); j = await body(r);
ok(r.status === 200 && JSON.stringify(j.days.map((d) => d.day)) === '["2026-09-10","2026-09-11"]', 'the first index catches up the days held in the document: ' + JSON.stringify(j.days));
ok(j.days[1].closedCount === 2 && !('report' in j.days[0]), 'the index lists, it does not ship whole reports');
r = await get(w2.env, 'merchant=' + M + '&from=2026-09-11&to=2026-09-30', till); j = await body(r);
ok(JSON.stringify(j.days.map((d) => d.day)) === '["2026-09-11"]', 'from / to bound the index');
ok(w2.sql.prepare('SELECT COUNT(*) AS c FROM day_reports WHERE merchant = ?').get(OTHER).c === 0, 'no other shop gets anything');

/* ── Without the migration ─────────────────────────────────────────────── */
const w3 = world({ migrated: false });
r = await post(w3.env, { merchant: M, days: { '2026-11-02': day('2026-11-02', 1) } }, till);
ok(r.status === 503 && (await body(r)).error === 'not-migrated', 'no table yet: 503 not-migrated, the till keeps its document');
ok((await get(w3.env, 'merchant=' + M, till)).status === 503, 'and the index says the same');

/* ── The migration and the schema agree ────────────────────────────────── */
ok(/CREATE TABLE IF NOT EXISTS day_reports/.test(SCHEMA), 'schema.sql has the table');
ok(fs.readdirSync(path.join(ROOT, 'migrations')).some((f) => /^\d{4}_day_reports\.sql$/.test(f)), 'and a numbered migration creates it');
ok(/day-reports/.test(fs.readFileSync(path.join(ROOT, 'functions/_fast-routes.js'), 'utf8')), 'the route is in the fast table');

/* ── The till's side (assets/day-report-archive.js) ────────────────────── */
const CLIENT = fs.readFileSync(path.join(ROOT, 'assets/day-report-archive.js'), 'utf8');
function tillSide({ isReal = true, answer } = {}) {
  const store = new Map(), posts = [], listeners = {};
  const win = {
    KiwiDayReport: { isReal: () => isReal, storeSlug: () => M },
    addEventListener: (t, fn) => { (listeners[t] ||= []).push(fn); },
  };
  const sandbox = {
    window: win, JSON, Math, Object, String, Promise,
    localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)) },
    fetch: async (url, opts) => {
      const b = JSON.parse(opts.body); posts.push(b);
      const a = answer ? answer(b) : { status: 200, body: { ok: true, saved: Object.keys(b.days), kept: [], refused: [] } };
      if (a === 'offline') throw new Error('offline');
      return { ok: a.status === 200, status: a.status, json: async () => a.body };
    },
  };
  vm.runInNewContext(CLIENT, sandbox);
  const A = win.KiwiDayReportArchive;
  const write = async (doc) => { (listeners['kiwi-day-report-write'] || []).forEach((fn) => fn({ detail: { doc, slug: M } })); await A.flush(M); await new Promise((r) => setTimeout(r, 0)); };
  return { A, posts, write, store };
}
const book = (over) => ({ days: { '2026-11-01': day('2026-11-01', 1), '2026-11-02': day('2026-11-02', 1), ...(over || {}) } });
let t = tillSide();
await t.write(book({ '2026-08-01': Object.assign(day('2026-08-01', 1), { detailTrimmed: true }) }));
ok(t.posts.length === 1 && JSON.stringify(Object.keys(t.posts[0].days).sort()) === '["2026-11-01","2026-11-02"]', 'the first write sends every day the till holds, except a compacted one');
ok(t.posts[0].merchant === M, 'for this shop');
await t.write(book());
ok(t.posts.length === 1, 'the same book again: nothing sent');
await t.write(book({ '2026-11-02': day('2026-11-02', 2) }));
ok(t.posts.length === 2 && JSON.stringify(Object.keys(t.posts[1].days)) === '["2026-11-02"]', 'only the day that changed goes');
const many2 = {}; for (let i = 1; i <= 23; i++) many2['2026-09-' + String(i).padStart(2, '0')] = day('2026-09-01', 0);
t = tillSide(); await t.write({ days: many2 });
ok(t.posts.length === 3 && t.posts.every((p) => Object.keys(p.days).length <= 10), 'sent ten days at a time (23 days: three calls)');
t = tillSide({ isReal: false }); await t.write(book());
ok(t.posts.length === 0, 'never from the demo');
let down = true;
t = tillSide({ answer: (b) => (down ? 'offline' : { status: 200, body: { ok: true, saved: Object.keys(b.days), kept: [], refused: [] } }) });
await t.write(book());
ok(t.posts.length === 1, 'offline: tried once');
down = false; await t.A.flush(M);
ok(t.posts.length === 2 && Object.keys(t.posts[1].days).length === 2, 'back online: the waiting days go, nothing lost');
await t.write(book());
ok(t.posts.length === 2, 'and are not sent twice');
t = tillSide({ answer: () => ({ status: 503, body: { error: 'not-migrated' } }) });
await t.write(book()); await t.write(book({ '2026-11-03': day('2026-11-03', 1) }));
ok(t.posts.length === 1, 'no migration yet: the till stops asking until the next load');
t = tillSide({ answer: (b) => ({ status: 200, body: { ok: true, saved: [], kept: Object.keys(b.days), refused: [] } }) });
await t.write(book()); await t.write(book());
ok(t.posts.length === 1, 'a day the archive kept (it has better) is not sent again');

/* ── Wiring ────────────────────────────────────────────────────────────── */
const DR = fs.readFileSync(path.join(ROOT, 'assets/day-report.js'), 'utf8');
const wa = DR.slice(DR.indexOf('function writeAll('), DR.indexOf('function writeAll(') + 400);
ok(wa.indexOf("'kiwi-day-report-write'") > 0 && wa.indexOf("'kiwi-day-report-write'") < wa.indexOf('pruneToBudget(doc)'), 'the book announces itself BEFORE it prunes');
ok(/<link rel="preload" as="script" href="assets\/day-report-archive\.js\?v=\d+" data-caisse-script>/.test(fs.readFileSync(path.join(ROOT, 'kiwi-caisse.html'), 'utf8')), 'the till loads the archive');
ok(/'\/assets\/day-report-archive\.js\?v=\d+'/.test(fs.readFileSync(path.join(ROOT, 'kiwi-sw.js'), 'utf8')), 'and keeps it offline');

console.log('✓ day-report-archive: ' + n + ' checks');
