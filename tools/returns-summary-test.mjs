#!/usr/bin/env node
/* Retours · une boutique ancienne ne se relit pas en entier (r22, returns#A1).
 *
 * returns-ledger.js lisait TOUTES les pages du registre pour la période (tout
 * l'historique sans sélecteur) et les gardait en mémoire, et la tuile « Taux
 * retour » de l'accueil passait par la même lecture pour additionner les
 * avoirs : 6 000 retours, douze requêtes, à chaque minute. Ici, le vrai
 * GET /api/sale/refund sur node:sqlite et le vrai returns-ledger.js :
 *  · la tuile lit `summary=avoirs` : UNE requête, la somme par quart d'heure,
 *    exacte au centime sur chaque fenêtre de journée ou d'heure, sans les avoirs
 *    d'une vente annulée, bornée par la période demandée ;
 *  · la page s'arrête à MAX_PAGES pages (5 000 retours, les plus récents), la
 *    liste porte `truncated`, et cette lecture partielle ne remplace pas la
 *    somme de la tuile ;
 *  · une période courte se lit en entier, sans `truncated`.
 * Rouge sur l'ancien returns-ledger.js (douze requêtes pour la tuile, 6 000
 * lignes en mémoire pour la page). */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { DatabaseSync } from 'node:sqlite';

let checks = 0;
const ok = (c, m, d) => { assert.ok(c, m + (d !== undefined ? ' · ' + JSON.stringify(d) : '')); checks++; console.log('  ✓ ' + m); };
console.log('■ Retours · la tuile additionne côté serveur, la page s’arrête aux plus récents (tools/returns-summary-test.mjs)');

const src = fs.readFileSync('functions/api/sale/refund.js', 'utf8');
const db = new DatabaseSync(':memory:');
db.exec(`CREATE TABLE sales(id TEXT, merchant TEXT, ref TEXT, void_ts INTEGER);
 CREATE TABLE sale_audit(note TEXT, ts INTEGER, amount_cents INTEGER, amount REAL, reason TEXT, sale_id TEXT, actor TEXT, merchant TEXT, action TEXT);
 CREATE TABLE store_credit_events(id TEXT, ts INTEGER, amount_cents INTEGER, ref_id TEXT, actor TEXT, merchant TEXT, action TEXT, credit_id TEXT);
 CREATE TABLE store_credits(id TEXT, merchant TEXT, reason TEXT);`);
db.exec("INSERT INTO sales VALUES ('sale','shop','T-1',NULL), ('voided','shop','T-2',1), ('other','elsewhere','T-3',NULL); INSERT INTO store_credits VALUES ('credit','shop','return'), ('credit','elsewhere','return');");
const DAY = 86400000, T0 = Date.UTC(2026, 10, 1);
/* 3 000 refunds and 3 000 credit notes over ten days, odd cents, odd times. */
let seed = 7;
const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
for (let i = 0; i < 3000; i++) {
  const ts = T0 + Math.floor(rnd() * 10 * DAY);
  db.prepare("INSERT INTO sale_audit VALUES (?, ?, ?, 0, 'return', 'sale', 'a', 'shop', 'refund')").run('r' + i, ts, 100 + Math.floor(rnd() * 9000));
  db.prepare("INSERT INTO store_credit_events VALUES (?, ?, ?, 'sale', 'a', 'shop', 'issue', 'credit')").run('c' + i, T0 + Math.floor(rnd() * 10 * DAY), 101 + Math.floor(rnd() * 9000));
}
/* A credit note on a cancelled sale, and another merchant's: never in the tile. */
db.prepare("INSERT INTO store_credit_events VALUES ('cv', ?, 99999, 'voided', 'a', 'shop', 'issue', 'credit')").run(T0 + DAY);
db.prepare("INSERT INTO store_credit_events VALUES ('co', ?, 77777, 'other', 'a', 'elsewhere', 'issue', 'credit')").run(T0 + DAY);
const truth = (f, to) => Number(db.prepare("SELECT COALESCE(SUM(e.amount_cents),0) AS c FROM store_credit_events e JOIN sales s ON s.merchant = e.merchant AND s.id = e.ref_id WHERE e.merchant = 'shop' AND e.action = 'issue' AND s.void_ts IS NULL AND e.ts >= ? AND e.ts < ?").get(f, to).c);

const env = { DB: { prepare(sql) { return { bind(...a) { return { all: async () => ({ results: db.prepare(sql).all(...a) }) }; } }; } } };
const ctx = vm.createContext({ URL, entitledMerchant: async () => 'shop', json: (data, status = 200) => ({ data, status }) });
vm.runInContext(src.slice(src.indexOf('export async function onRequestGet')).replace('export ', ''), ctx);

const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
globalThis.document = { addEventListener() {}, documentElement: { lang: 'fr' } };
globalThis.window = { Kiwi: { handlers: {} }, KiwiVenue: { getVenue: () => 'shop' }, KiwiCloudDoc: { currentSlug: () => 'shop' } };
const asked = [];
globalThis.fetch = async (url) => {
  asked.push(new URL(url, 'https://local'));
  const r = await ctx.onRequestGet({ request: { url: 'https://local' + url }, env });
  return { ok: r.status === 200, status: r.status, json: async () => JSON.parse(JSON.stringify(r.data)) };
};
const ledger = await import('../assets/returns-ledger.js');
const tile = () => JSON.parse(store.get('kiwi:returnsLedger'));
const sumIn = (list, f, to) => list.reduce((n, r) => n + (r.ts >= f && r.ts < to ? Math.round(r.amount * 100) : 0), 0);

/* 1 · the tile, over the whole history */
assert.equal(await ledger.warmCreditReturns(null), true);
ok(asked.length === 1 && asked[0].searchParams.get('summary') === 'avoirs', 'the home tile costs one request for 6 000 returns', asked.map((u) => u.search.slice(0, 60)));
const all = tile().list;
ok(sumIn(all, 0, Infinity) === truth(0, 8.64e15), 'its total is the exact sum of every credit note, to the centime, cancelled sale and other shop left out', { tile: sumIn(all, 0, Infinity), truth: truth(0, 8.64e15) });
ok(all.length <= 10 * 96 && all.every((r) => r.ts % 900000 === 0), 'at most one line per quarter hour, on the quarter hour', all.length);
const windows = [[T0, T0 + DAY], [T0 + 3 * DAY + 5 * 3600000, T0 + 4 * DAY + 5 * 3600000], [T0 + 2 * DAY + 3600000 * 13.5, T0 + 2 * DAY + 3600000 * 14.25], [T0 + DAY * 9 + 3600000 * 5.75, T0 + 11 * DAY]];
ok(windows.every(([f, to]) => sumIn(all, f, to) === truth(f, to)), 'any day, business day (5 h), hour or quarter-hour window sums exactly', windows.map(([f, to]) => [sumIn(all, f, to), truth(f, to)]));

/* 2 · the tile, for a selected period */
ledger.invalidateReturnsLedger(); asked.length = 0;
const week = [T0 + 2 * DAY, T0 + 9 * DAY];
await ledger.warmCreditReturns(week);
ok(asked.length === 1 && asked[0].searchParams.get('since') === String(week[0]) && asked[0].searchParams.get('until') === String(week[1]), 'a selected period travels with the summary request');
ok(tile().list.every((r) => r.ts >= week[0] && r.ts < week[1]) && sumIn(tile().list, ...week) === truth(...week), 'and the server sums only inside it');

/* 3 · the page over the whole history stops at the most recent */
const before = store.get('kiwi:returnsLedger');
asked.length = 0;
const page = await ledger.readReturnsLedger('shop');
const newest = db.prepare("SELECT MAX(ts) AS t FROM (SELECT ts FROM sale_audit UNION ALL SELECT ts FROM store_credit_events WHERE ref_id != 'voided' AND merchant = 'shop')").get().t;
ok(asked.length === ledger.MAX_PAGES && page.length === ledger.MAX_PAGES * 500 && page.truncated === true, 'the returns page reads ten pages (5 000 returns) and says the list is cut', { requests: asked.length, rows: page.length, truncated: page.truncated });
ok(page[0].ts === newest && page.every((r, i) => i === 0 || page[i - 1].ts >= r.ts), 'the most recent first, nothing skipped at the top');
ok(store.get('kiwi:returnsLedger') === before, 'a cut list does not replace the tile’s exact sum');

/* 4 · a short period is read whole */
asked.length = 0;
const day = [T0 + 4 * DAY, T0 + 5 * DAY];
const one = await ledger.readReturnsLedger('shop', day);
const rows = Number(db.prepare("SELECT (SELECT COUNT(*) FROM sale_audit WHERE ts >= ? AND ts < ?) + (SELECT COUNT(*) FROM store_credit_events e JOIN sales s ON s.merchant = e.merchant AND s.id = e.ref_id WHERE e.merchant = 'shop' AND s.void_ts IS NULL AND e.ts >= ? AND e.ts < ?) AS n").get(...day, ...day).n);
ok(one.length === rows && !one.truncated && asked.length === Math.ceil((rows + 1) / 500), 'one day is read whole, not marked cut', { rows, got: one.length, requests: asked.length });
ok(sumIn(tile().list, ...day) === truth(...day), 'and it may refresh the tile, exactly');

/* 5 · the route */
const bad = await ctx.onRequestGet({ request: { url: 'https://local/api/sale/refund?merchant=shop&summary=avoirs&since=x' }, env });
ok(bad.status === 400, 'a malformed period is refused in summary mode too');
db.close();
console.log(`✓ returns-summary · ${checks} checks`);
