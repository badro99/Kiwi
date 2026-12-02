#!/usr/bin/env node
/* Kiwi · /api/reports?report=promotions · what each promotion did over a period,
 * read from the sale lines the till stamped (`pm`: id, name, full price).
 *
 * Held here, on the real schema and the real SQL:
 *   · per promotion: tickets that used it, units, what it gave away (full price
 *     minus what was paid), the sales of its lines and of its tickets;
 *   · the comparison period on the same row;
 *   · a voided sale, a refund, another merchant's sale and a line without a
 *     stamp never count;
 *   · the newest name of a promotion is the one shown;
 *   · the CSV export of the same report;
 *   · the same gate as every report: a paired till or a rival reads nothing.
 *   node tools/reports-promotions-test.mjs */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { makeSession, sessionCookie, tillToken } from '../functions/auth/_lib.js';
import * as route from '../functions/api/reports.js';

const ROOT = process.env.KIWI_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let n = 0;
const check = (ok, label, detail) => { assert.ok(ok, label + (detail !== undefined ? ' · ' + JSON.stringify(detail) : '')); n++; console.log('  ✓ ' + label); };

const sql = new DatabaseSync(':memory:');
sql.exec(fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8'));
const d1 = {
  prepare(q) {
    let a = [];
    const st = {
      bind(...v) { a = v.map((x) => (x === undefined ? null : x)); return st; },
      async first() { return sql.prepare(q).get(...a) ?? null; },
      async all() { return { results: sql.prepare(q).all(...a) }; },
      async run() { const r = sql.prepare(q).run(...a); return { success: true, meta: { changes: Number(r.changes) } }; },
    };
    return st;
  },
  async batch(list) { const out = []; for (const s of list) out.push(await s.all()); return out; },
};
const SECRET = 'reports-promotions-secret-0123456789';
const env = { AUTH_SECRET: SECRET, DB: d1 };
const now = Date.now();
const account = (id, email) => sql.prepare('INSERT INTO accounts (id, email, business, salt, hash, created_ts, status, session_epoch) VALUES (?, ?, ?, ?, ?, ?, ?, 0)')
  .run(id, email, id, 's', 'h', now, 'active');
account('acc-atlas', 'o@atlas.ma');
account('acc-rival', 'o@rival.ma');
const store = (m, aid) => sql.prepare(
  'INSERT INTO merchant_config (merchant, features, status, account_id, name, type, updated_ts, timezone, business_cutoff) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
).run(m, '{}', 'active', aid, m, 'restaurant', now, 'Africa/Casablanca', 5);
store('atlas-casa', 'acc-atlas');
store('rival', 'acc-rival');

const D = '2026-10-12', PREV = '2026-10-11';
const at = (day, h, m = 0) => Date.parse(day + 'T00:00:00Z') + h * 3600000 + m * 60000;
const insert = sql.prepare('INSERT INTO sales (id, merchant, amount, amount_cents, method, label, ts, lines, channel, void_ts) VALUES (?,?,?,?,?,?,?,?,?,?)');
const sale = (o) => insert.run(o.id, o.m || 'atlas-casa', Math.round(o.c / 100), o.c, 'cash', 'Vente', o.ts, JSON.stringify(o.lines || []), o.channel ?? null, o.void ?? null);
const deal = (n = '2 pour 1') => ({ i: 'deux', n, f: 45 });

/* The day: two tickets used the « 2 pour 1 », one the happy hour. */
sale({ id: 'a1', c: 4500, ts: at(D, 12), lines: [{ n: 'Tiramisù', q: 1, t: 45 }, { n: 'Tiramisù', q: 1, t: 0, pm: deal('2 pour 1 dessert') }] });
sale({ id: 'a2', c: 9500, ts: at(D, 13), lines: [{ n: 'Tiramisù', q: 1, t: 45 }, { n: 'Tiramisù', q: 1, t: 0, pm: deal() }, { n: 'Tajine', q: 1, t: 50 }] });
sale({ id: 'a3', c: 5100, ts: at(D, 18), lines: [{ n: 'Bière', q: 2, t: 36, pm: { i: 'hh', n: 'Happy hour', f: 50 } }, { n: 'Olives', q: 1, t: 15 }] });
/* Never counted: voided, a refund, another merchant, an unstamped line. */
sale({ id: 'v1', c: 4500, ts: at(D, 14), void: at(D, 15), lines: [{ n: 'Tiramisù', q: 1, t: 0, pm: deal() }] });
sale({ id: 'r1', c: -4500, ts: at(D, 16), channel: 'refund', lines: [{ n: 'Tiramisù', q: 1, t: 0, pm: deal() }] });
sale({ id: 'x1', m: 'rival', c: 4500, ts: at(D, 12), lines: [{ n: 'Tiramisù', q: 1, t: 0, pm: deal() }] });
sale({ id: 'a4', c: 3000, ts: at(D, 19), lines: [{ n: 'Café', q: 1, t: 30 }] });
/* The day before: one « 2 pour 1 ». */
sale({ id: 'p1', c: 4500, ts: at(PREV, 12), lines: [{ n: 'Tiramisù', q: 1, t: 45 }, { n: 'Tiramisù', q: 1, t: 0, pm: deal() }] });

const owner = sessionCookie(await makeSession('acc-atlas', SECRET));
const rival = sessionCookie(await makeSession('acc-rival', SECRET));
const till = `kiwi_till=${await tillToken(SECRET, 'atlas-casa')}`;
async function get(qs, cookie) {
  const request = new Request('https://k.invalid/api/reports?' + qs, { headers: cookie ? { Cookie: cookie } : {} });
  const res = await route.onRequestGet({ request, env });
  const text = await res.text();
  return { status: res.status, text, body: /json/.test(res.headers.get('Content-Type') || '') ? JSON.parse(text) : null };
}

const r = await get(`merchant=atlas-casa&report=promotions&from=${D}&to=${D}`, owner);
check(r.status === 200, 'the owner reads the promotions report', r.body);
const byId = Object.fromEntries((r.body.rows || []).map((x) => [x.id, x]));
const d = byId.deux, h = byId.hh;
check(r.body.rows.length === 2 && d && h, 'one row per promotion used that day, nothing else', r.body.rows);
check(d.uses === 2 && d.units === 2, '« 2 pour 1 »: two tickets, two units', d);
check(d.given === 9000, '« 2 pour 1 » gave away 90,00 MAD (two tiramisù at 45)', d);
check(d.lineSales === 0 && d.ticketSales === 14000, 'its free lines brought 0, the tickets that used it 140,00 MAD', d);
check(d.name === '2 pour 1', 'the newest name of the day is shown', d);
check(h.uses === 1 && h.units === 2 && h.given === 1400 && h.lineSales === 3600 && h.ticketSales === 5100, 'happy hour: 2 beers, 14,00 off, 36,00 of lines, a 51,00 ticket', h);
check(d.prevUses === 1 && d.prevGiven === 4500 && h.prevUses === 0, 'the day before on the same row', [d, h]);
check(r.body.totals.given === 10400 && r.body.totals.uses === 3, 'total given 104,00 MAD over three tickets', r.body.totals);
check(r.body.rows[0].id === 'deux', 'sorted by what was given away', r.body.rows.map((x) => x.id));

const csv = await get(`merchant=atlas-casa&report=promotions&from=${D}&to=${D}&format=csv&lang=fr`, owner);
check(csv.status === 200 && /2 pour 1/.test(csv.text) && /Happy hour/.test(csv.text) && /90,00/.test(csv.text), 'the CSV export lists both, amounts in MAD', csv.text.slice(0, 300));

check((await get(`merchant=atlas-casa&report=promotions&from=${D}&to=${D}`, till)).status >= 400, 'a paired till reads nothing');
check((await get(`merchant=atlas-casa&report=promotions&from=${D}&to=${D}`, rival)).status >= 400, 'another merchant reads nothing');
const empty = await get(`merchant=atlas-casa&report=promotions&from=2026-10-20&to=2026-10-20`, owner);
check(empty.status === 200 && empty.body.rows.length === 0 && empty.body.totals.given === 0, 'a day without promotions: no rows, zero');

console.log(`✓ reports-promotions-test · ${n} checks`);
