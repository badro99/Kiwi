#!/usr/bin/env node
import briefingSource from './briefing-test-source.cjs';
import coreTestSource from './core-test-source.cjs';
import caisseTestSource from './caisse-test-source.cjs';
import fs from 'node:fs';
import vm from 'node:vm';
import { DatabaseSync } from 'node:sqlite';
import { migrated } from './fixtures/migrated-tables.cjs';
import { makeSession, sessionCookie } from '../functions/auth/_lib.js';
import { onRequestPost as salePost } from '../functions/api/sale.js';
import { onRequestGet as feedGet } from '../functions/api/feed.js';

const briefing = briefingSource();
const live = coreTestSource.readFileSync(new URL('../assets/live-link.js', import.meta.url), 'utf8');
const venues = coreTestSource.readFileSync(new URL('../assets/venues.js', import.meta.url), 'utf8');
const caisse = caisseTestSource(coreTestSource.readFileSync(new URL('../kiwi-caisse.html', import.meta.url), 'utf8'));
const pairing = coreTestSource.readFileSync(new URL('../assets/caisse-pairing.js', import.meta.url), 'utf8');
const schema = coreTestSource.readFileSync(new URL('../schema.sql', import.meta.url), 'utf8');
const audit = coreTestSource.readFileSync(new URL('../docs/audits/AUDIT_AI.md', import.meta.url), 'utf8');
let checks = 0;
function ok(condition, message) { if (!condition) throw new Error(message); checks += 1; }
function boot() {
  const document = { readyState: 'loading', addEventListener() {}, querySelector() { return null; }, getElementById() { return null; }, head: { appendChild() {} }, createElement() { return { setAttribute() {}, appendChild() {}, addEventListener() {} }; } };
  const window = { document, console, setTimeout, clearTimeout, addEventListener() {}, KiwiEnv: { isReal: () => true }, KiwiAccount: { get: () => ({ id: 'acct-a', role: 'owner' }) }, KiwiVenue: { getVenue: () => 'venue-a' }, localStorage: { getItem() { return null; }, setItem() {} } };
  window.window = window;
  vm.runInContext(briefing, vm.createContext({ window, document, console, setTimeout, clearTimeout, Date, Math, JSON, isFinite }), { filename: 'briefing.js' });
  return window.KiwiBriefing._test;
}
const T = boot();
const fixture = { day: '2026-08-20', current: { gross: 100000, discount: 10000, discountedCount: 3, actors: { 'staff:manager-a': 7000, 'staff:manager-b': 3000 } }, baselineShares: [2, 3, 2, 3] };
const line = T.discountShareRule(fixture);
ok(!!line, '10 percent share against low baseline emits');
ok(line.roles.length === 1 && line.roles[0] === 'owner', 'per-actor trust signal is owner-only');
ok(/Surtout accordées par une personne absente de l’équipe actuelle \(réf\. ager-a\)/.test(line.copy.fr) && !/staff:/.test(line.copy.fr), 'without a roster entry the line gives a short reference, never the raw id');
const ROSTER = [{ id: 'manager-a', name: 'Samira B.', role: 'Responsable' }, { id: 'manager-b', name: 'Youssef', role: 'Caissier' }];
const named = T.discountShareRule({ ...fixture, roster: ROSTER });
ok(/Surtout accordées par Samira B\./.test(named.copy.fr) && /Mostly granted by Samira B\./.test(named.copy.en) && /منحها أساساً: Samira B\./.test(named.copy.ar), 'with the roster the line names the person, in FR, EN and AR');
ok(T.actorName('manager-b', ROSTER).fr === 'Youssef', 'the till’s bare roster id resolves too');
ok(T.actorName('account:acct-a', ROSTER).fr === 'le compte propriétaire' && T.actorName('operator:op1', ROSTER).en === 'a Kiwi operator', 'owner and operator are named for what they are');
ok(T.actorName('', ROSTER).fr === 'une personne non identifiée', 'no id: unidentified, nothing invented');
ok(!/pin|code|password/i.test(JSON.stringify(T.actorName('manager-a', [{ id: 'manager-a', name: 'Samira B.', pinCode: '0000', password: 'x' }]))), 'only the name leaves the roster');
ok(/5 %/.test(line.copy.fr) && /2×/.test(line.copy.fr), 'line states both thresholds');
ok(!line.action, 'discount signal never acts');
ok(line.evidence.count === 3 && /discount_amount_cents/.test(line.evidence.source), 'evidence carries count and source');
ok(!!T.normalizeLine(line), 'line survives evidence normalization');
ok(T.visibleLines([line], 'owner').length === 1 && T.visibleLines([line], 'manager').length === 0 && T.visibleLines([line], 'staff').length === 0, 'only owner can see it');
ok(T.discountShareRule({ ...fixture, current: { ...fixture.current, discountedCount: 1 } }) === null, 'single discount suppresses');
ok(T.discountShareRule({ ...fixture, current: { ...fixture.current, discount: 4000 } }) === null, 'share below five percent suppresses');
ok(T.discountShareRule({ ...fixture, baselineShares: [7, 8, 6, 7] }) === null, 'share that does not double baseline suppresses');
ok(T.discountShareRule({ ...fixture, baselineShares: [2, 3] }) === null, 'fewer than three comparable days suppresses');
ok(/live\.backfillComplete/.test(briefing) && /D\.lastClosedDay\(\)/.test(briefing), 'production requires finished backfill and the 5 h-aware closed day');
ok(/function salesRows[\s\S]{0,260}?KiwiSales\.list\(id\)/.test(briefing), 'production denominator is active-venue scoped');

for (const column of ['gross_amount_cents INTEGER', 'discount_amount_cents INTEGER', 'discount_reason TEXT', 'discount_actor_id TEXT']) ok(schema.includes(column), `schema includes nullable ${column}`);
ok(!/gross_amount_cents INTEGER NOT NULL|discount_amount_cents INTEGER NOT NULL|discount_reason TEXT NOT NULL|discount_actor_id TEXT NOT NULL/.test(schema), 'all four schema additions are nullable');
/* The server half runs: POST /api/sale and GET /api/feed on the migrated schema. */
{
  const makeDb = (sql) => ({ prepare(query) { let args = []; return { bind(...v) { args = v; return this; },
    async first() { return sql.prepare(query).get(...args) || null; }, async all() { return { results: sql.prepare(query).all(...args) }; },
    async run() { return { meta: { changes: Number(sql.prepare(query).run(...args).changes) } }; } }; },
    async batch(list) { const out = []; for (const x of list) out.push(await x.run()); return out; } });
  const merchant = 'discount-banc';
  const boot = async (lagging) => {
    const sql = new DatabaseSync(':memory:');
    migrated(sql);
    if (lagging) for (const c of ['gross_amount_cents', 'discount_amount_cents', 'discount_reason', 'discount_actor_id']) sql.exec('ALTER TABLE sales DROP COLUMN ' + c);
    const env = { DB: makeDb(sql), AUTH_SECRET: 'discount-synthetic-secret' };
    sql.prepare('INSERT INTO accounts(id,email,business,salt,hash,created_ts) VALUES(?,?,?,?,?,?)').run('owner', 'd@example.test', 'D', 's', 'h', 1);
    sql.prepare('INSERT INTO merchant_config(merchant,account_id,features,type,status,updated_ts) VALUES(?,?,?,?,?,?)').run(merchant, 'owner', '{}', 'restaurant', 'active', 1);
    const headers = { Cookie: sessionCookie(await makeSession('owner', env.AUTH_SECRET)).split(';')[0], 'Content-Type': 'application/json' };
    return {
      sql,
      sale: async (b) => { const res = await salePost({ env, request: new Request('https://k/api/sale', { method: 'POST', headers, body: JSON.stringify({ merchant, ...b }) }) }); return { status: res.status, body: await res.json() }; },
      feed: async () => (await (await feedGet({ env, request: new Request('https://k/api/feed?merchant=' + merchant + '&from=0', { headers }) })).json()).sales,
    };
  };
  const t = await boot(false);
  const net = { amountCents: 7000, method: 'cash', ts: Date.now(), label: 'Tajine' };
  const disc = (over) => ({ grossAmountCents: 10000, discountAmountCents: 3000, discountReason: 'commercial', actorId: 'staff:manager-a', ...over });
  const good = await t.sale({ id: 'd1', ref: '1', ...net, ...disc() });
  ok(good.status === 200, 'server stores a 30 MAD discount on 100 MAD with its reason and manager');
  const row = t.sql.prepare('SELECT gross_amount_cents g, discount_amount_cents d, discount_reason r, discount_actor_id a FROM sales').get();
  ok(row.g === 10000 && row.d === 3000 && row.r === 'commercial' && row.a === 'staff:manager-a', 'the four facts land in their columns');
  const err = async (id, over) => { const res = await t.sale({ id, ref: id, ...net, ...disc(over) }); return res.status === 400 && res.body.error; };
  ok(await err('d2', { grossAmountCents: 5000, discountAmountCents: 6000 }) === 'bad-discount-amount', 'server rejects discount greater than gross');
  ok(await err('d3', { discountAmountCents: 2000 }) === 'bad-discount-amount', 'server validates gross minus discount against net');
  ok(await err('d4', { discountReason: 'vip' }) === 'bad-discount-reason', 'server validates reason enum');
  ok(await err('d5', { actorId: '1234' }) === 'bad-discount-actor', 'server refuses a four-digit actor code');
  ok(t.sql.prepare('SELECT COUNT(*) n FROM sales').get().n === 1, 'no refused sale was written');
  const fed = (await t.feed()).find((x) => x.id === 'd1');
  ok(fed && fed.grossAmountCents === 10000 && fed.discountAmountCents === 3000 && fed.discountReason === 'commercial' && fed.actorId === 'staff:manager-a',
    'feed reads all four columns and projects camel-case dashboard fields');
  const lag = await boot(true);
  const kept = await lag.sale({ id: 'd6', ref: '6', ...net, ...disc() });
  ok(kept.status === 200 && lag.sql.prepare('SELECT amount_cents a FROM sales').get().a === 7000, 'server falls back when optional columns lag: the sale is never lost');
}
ok(/body\.grossAmountCents/.test(live) && /body\.discountAmountCents/.test(live) && /body\.actorId/.test(live), 'durable outbox forwards all facts');
ok(/sale\.grossAmountCents/.test(venues) && /!\/\^\\d\{4\}\$\//.test(venues), 'dashboard ledger preserves validated facts and rejects codes');
ok(/lastManager = \{ id: String\(who\.id/.test(pairing), 'manager authorization retains verified id');
ok(/const author = \(\) => String\(\(!own && window\.KiwiCaissePairing\?\.lastManager/.test(caisse) && /actorId: author\(\)/.test(caisse), 'caisse freezes the verified manager id on discount');
ok(/function activeSaleDiscount[\s\S]{0,1000}?owed = money\(Math\.max\(0, gross - elsewhere\)\)[\s\S]{0,300}?grossAmountCents: minor\(owed\)/.test(caisse), 'caisse derives gross and discount from immutable sale lines, less what another device collected');
ok(/ALTER TABLE sales ADD COLUMN gross_amount_cents INTEGER/.test(audit) && /l'encaissement n'attend jamais/.test(audit), 'AUDIT_AI records exact migration and fail-soft sale behavior');

console.log(`briefing-discounts-test: ${checks} controls passed`);
