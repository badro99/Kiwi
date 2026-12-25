/* Relevé de paie › la commission sur ventes (Fable, 1er déc. 2026 : « la
 * commission n'entre ni dans la paie ni dans l'appli employé », 4,5/10).
 *
 * Sur la vraie base (schema.sql), les vraies routes /api/pay-statements et
 * /api/commissions, le vrai calculateur de paie et le vrai module client :
 *   - la commission de la période (fiche Équipe × ventes nettes du vendeur)
 *     entre dans le brut, ligne « Commission sur ventes » sur le relevé ;
 *   - un vendeur payé à la seule commission a un brut, pas « taux non renseigné » ;
 *   - le relevé numéroté garde la commission ; une réimpression la montre ;
 *     une commission changée émet une correction, la même réimprime ;
 *   - commerce sans l'option : aucune ligne, rien ne change ;
 *   - commissions illisibles : rien n'est émis (un relevé immuable sans la
 *     commission due serait pire qu'un nouvel essai) ;
 *   - le serveur refuse une commission qui n'est pas un montant en centimes.
 * Local fixtures only. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import owners from './team-owners-test-source.cjs';
import planning from './planning-test-source.cjs';
import { DatabaseSync } from 'node:sqlite';
import { makeSession, SESS_COOKIE } from '../functions/auth/_lib.js';
import * as payRoute from '../functions/api/pay-statements.js';
import * as comRoute from '../functions/api/commissions.js';
import { businessBoundary } from '../functions/api/_business-day.js';
import { createArchive, requestIdFor, rowFromStatement } from '../assets/planning/pay-statement-archive.js';
import { statementRows, statementHtml, openPayStatement } from '../assets/planning/pay-statement.js';

let passed = 0;
const ok = (c, m) => { assert.ok(c, m); passed += 1; console.log('  ✓ ' + m); };

const suite = fs.readFileSync('tools/team-split-test.mjs', 'utf8');
const harness = suite.slice(suite.indexOf('function realm('), suite.indexOf("\nfor (const lang of ['fr'"));
const team = fs.readFileSync('assets/team/catalog.js', 'utf8') + '\n' + owners.runtimeSource(false);
const SECRET = 'pay-commission-secret-0123456789';
const sqlite = new DatabaseSync(':memory:');
sqlite.exec(fs.readFileSync('schema.sql', 'utf8'));
const DB = { prepare(sql) { let args = []; const st = { bind(...v) { args = v.map((x) => (x === undefined ? null : x)); return st; },
  run() { const r = sqlite.prepare(sql).run(...args); return { meta: { changes: Number(r.changes) } }; },
  first() { return sqlite.prepare(sql).get(...args) || null; }, all() { return { results: sqlite.prepare(sql).all(...args) }; } }; return st; },
  batch(list) { sqlite.exec('BEGIN IMMEDIATE'); try { const out = list.map((st) => st.run()); sqlite.exec('COMMIT'); return out; } catch (e) { sqlite.exec('ROLLBACK'); throw e; } } };
const env = { DB, AUTH_SECRET: SECRET };
const zone = 'Africa/Casablanca';
const period = { days: ['2026-10-05', '2026-10-06', '2026-10-07', '2026-10-08', '2026-10-09', '2026-10-10', '2026-10-11'] };
const label = { fr: 'Commission sur ventes', en: 'Sales commission', ar: 'عمولة المبيعات' };

for (const lang of ['fr', 'en', 'ar']) {
  const r = vm.runInNewContext('(' + harness + ')(source, lang)', { vm, console, source: team + '\n' + planning.planningRuntimeSource(), lang });
  const core = r.context.Kiwi.__teamCore;
  const vt = core.teamKey(r.venue);
  const hourly = { id: 'com-a', firstName: 'Salma', lastName: 'Idrissi', hourlyRate: 23.47, baseSalary: 0, commissionRate: 5 };
  const pure = { id: 'com-b', firstName: 'Rania', lastName: 'Tazi', commissionRate: 10 };
  const hours = r.context.__kiwiTeamV2.hoursByVenue[vt] = {};
  hours[hourly.id] = { '2026-10-05': 7 + 10 / 60 };

  /* 1 · statementRows: the commission is part of the gross */
  const rows = statementRows(core, r.venue, period, [hourly, pure], { [hourly.id]: 1234 }, { [hourly.id]: 5000, [pure.id]: 12000 });
  ok(rows[0].commission === 5000 && rows[0].gross === 16820 + 5000 && rows[0].net === 16820 + 5000 - 1234, `[${lang}] hourly pay plus commission make the gross, the advance comes off`);
  ok(rows[1].rated && rows[1].gross === 12000 && rows[1].net === 12000, `[${lang}] a commission-only seller has a gross, not « rate not entered »`);
  ok(statementRows(core, r.venue, period, [hourly], {}, { [hourly.id]: -3000 })[0].commission === 0, `[${lang}] refunds above sales never make a negative commission`);
  ok(statementRows(core, r.venue, period, [hourly])[0].commission === 0 && statementRows(core, r.venue, period, [hourly])[0].gross === 16820, `[${lang}] without commissions the statement is unchanged`);
  assert.throws(() => statementRows(core, r.venue, period, [hourly], { [hourly.id]: 21821 }, { [hourly.id]: 5000 }), /advance-exceeds-gross/);
  ok(statementRows(core, r.venue, period, [hourly], { [hourly.id]: 21820 }, { [hourly.id]: 5000 })[0].net === 0, `[${lang}] an advance may go up to the gross including the commission`);

  const html = statementHtml(core, r.venue, period, rows);
  ok((html.match(new RegExp(label[lang], 'g')) || []).length === 2 && html.includes(core.fmtPay(50)), `[${lang}] the statement shows « ${label[lang]} » with its amount`);
  ok(!statementHtml(core, r.venue, period, statementRows(core, r.venue, period, [hourly])).includes(label[lang]), `[${lang}] no commission, no commission line`);
}

/* 2 · the server keeps the commission in the immutable snapshot */
const M = 'pay-com-shop';
sqlite.prepare("INSERT INTO accounts (id, email, business, salt, hash, created_ts, status) VALUES ('acc-com', 'com@example.test', 'TEST KIWI', 's', 'h', 1, 'active')").run();
sqlite.prepare("INSERT INTO merchant_config (merchant, account_id, features, name, type, status, till_epoch, updated_ts) VALUES (?, 'acc-com', ?, 'TEST KIWI', 'boutique', 'active', 0, 1)").run(M, JSON.stringify({ sellerCommissions: true }));
const cookie = SESS_COOKIE + '=' + await makeSession('acc-com', SECRET);
const members = [
  { id: 'com-a', firstName: 'Salma', lastName: 'Idrissi', hourlyRate: 23.47, baseSalary: 0, commissionRate: 5 },
  { id: 'com-b', firstName: 'Rania', lastName: 'Tazi', commissionRate: 10 },
];
sqlite.prepare("INSERT INTO store_docs (merchant, feature, data, rev, updated_ts) VALUES (?, 'team', ?, 1, 1)").run(M, JSON.stringify({ members }));
const at = businessBoundary('2026-10-06', 5, zone) + 3 * 3600e3;
const sale = (id, cents, sellerId, sellerName, ts = at) => sqlite.prepare('INSERT INTO sales (id, merchant, amount, amount_cents, method, ts, seller_id, seller_name) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
  .run(id, M, Math.round(cents / 100), cents, 'cash', ts, sellerId, sellerName);
sale('s1', 100000, 'com-a', 'Salma Idrissi');        // 1 000 MAD × 5 % = 50 MAD
sale('s2', 120000, 'com-b', 'Rania Tazi');            // 1 200 MAD × 10 % = 120 MAD
sale('s3', 999900, 'com-b', 'Rania Tazi', businessBoundary('2026-10-12', 5, zone) + 3600e3);   // outside the week

let comStatus = null;
const transport = async (url, options = {}) => {
  const u = new URL(url, 'https://kiwi.test');
  const request = new Request(u, { method: options.method || 'GET', headers: { ...options.headers, Cookie: cookie }, body: options.body });
  if (u.pathname === '/api/commissions') {
    if (comStatus) return new Response(JSON.stringify({ error: comStatus === 503 ? 'unavailable' : 'feature-off', sellers: [] }), { status: comStatus });
    return comRoute.onRequestGet({ request, env });
  }
  return payRoute[options.method === 'POST' ? 'onRequestPost' : 'onRequestGet']({ request, env });
};
const archive = createArchive(M, transport);
const got = await archive.commissions(period);
ok(got['com-a'] === 5000 && got['com-b'] === 12000 && Object.keys(got).length === 2, 'archive.commissions reads the real report for the period: ' + JSON.stringify(got));

const issueRaw = (rows) => payRoute.onRequestPost({ env, request: new Request('https://kiwi.test/api/pay-statements', { method: 'POST',
  headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify({ merchant: M, action: 'issue', periodStart: '2026-09-01', periodEnd: '2026-09-07', rows }) }) });
const bad = { memberId: 'com-z', memberName: 'Z', hours: 0, rateCents: null, baseCents: 0, grossCents: 500, advanceCents: 0, netCents: 500, rated: 1 };
ok((await issueRaw([{ ...bad, commissionCents: -5 }])).status === 400 && (await issueRaw([{ ...bad, commissionCents: 1.5 }])).status === 400
  && (await issueRaw([{ ...bad, commissionCents: 600 }])).status === 400, 'the server refuses a commission that is negative, not in centimes, or above the gross');
ok(requestIdFor(period, [{ ...bad, commissionCents: 100 }]) !== requestIdFor(period, [{ ...bad, commissionCents: 200 }])
  && requestIdFor(period, [bad]) === requestIdFor(period, [{ ...bad, commissionCents: 0 }]), 'a different commission is a different request; none keeps the old request id');

/* 3 · the real print flow */
const r = vm.runInNewContext('(' + harness + ')(source, lang)', { vm, console, source: team + '\n' + planning.planningRuntimeSource(), lang: 'fr' });
const core = r.context.Kiwi.__teamCore;
r.context.__kiwiTeamV2.hoursByVenue[core.teamKey(r.venue)] = { 'com-a': { '2026-10-05': 7 + 10 / 60 } };
let appended, form;
const controls = { '[data-pay-close]': {}, '[data-pay-save]': {}, '[data-pay-print]': {}, '[data-pay-member]': { value: '*' }, '.kiwi-modal-body': { appendChild: (f) => { appended = f; } } };
const inputs = members.map((m) => ({ value: '0', reportValidity: () => true, getAttribute: () => m.id, parentElement: null }));
globalThis.window = { KiwiVenue: { getCurrentVenueData: () => r.venue }, __kiwiTeamV2: { periodKind: 'week' } };
globalThis.document = { createElement: () => ({ style: {}, setAttribute() {}, contentDocument: { fonts: { ready: Promise.resolve() } }, contentWindow: { focus() {}, print() {} } }) };
globalThis.__store = new Map();
globalThis.localStorage = { getItem: (k) => globalThis.__store.get(k) ?? null, setItem: (k, v) => globalThis.__store.set(k, v) };
const toasts = [];
const uiCore = { ...core, paidMembers: () => members, buildPeriod: () => period, toast: (m) => toasts.push(m),
  modal: (o) => { form = o; return { el: { querySelector: (s) => controls[s], querySelectorAll: (s) => (s === '[data-pay-advance]' ? inputs : []), appendChild: (f) => { appended = f; }, addEventListener() {} }, close() {} }; } };
const count = () => sqlite.prepare('SELECT COUNT(*) n FROM pay_statements WHERE merchant = ? AND period_start = ?').get(M, '2026-10-05').n;
const tick = () => new Promise((res) => setTimeout(res, 20));

comStatus = 503;
openPayStatement(uiCore, '*', archive); await tick();
toasts.length = 0;
await controls['[data-pay-print]'].onclick();
ok(count() === 0 && toasts.length === 1 && /commission/i.test(toasts[0]), 'commissions unreadable: nothing is issued, and the toast says why');

comStatus = null;
await controls['[data-pay-print]'].onclick();
const stored = sqlite.prepare('SELECT member_id, gross_cents, net_cents, snapshot, number FROM pay_statements WHERE merchant = ? AND period_start = ? ORDER BY seq').all(M, '2026-10-05');
const snap = Object.fromEntries(stored.map((s) => [s.member_id, JSON.parse(s.snapshot)]));
ok(stored.length === 2 && stored[0].gross_cents === 16820 + 5000 && snap['com-a'].commissionCents === 5000 && snap['com-b'].commissionCents === 12000,
  'printing issues numbered statements whose gross and snapshot carry the commission');
ok((appended.srcdoc.match(/Commission sur ventes/g) || []).length === 2 && appended.srcdoc.includes(stored[0].number), 'the printed statements show the commission line and the server number');
const back = rowFromStatement({ memberId: 'com-a', memberName: 'Salma Idrissi', number: stored[0].number, grossCents: stored[0].gross_cents, advanceCents: 0, netCents: stored[0].net_cents, rated: 1, snapshot: snap['com-a'] });
ok(back.commission === 5000 && statementHtml(core, r.venue, period, [back]).includes('Commission sur ventes'), 'a reprint from the archive shows the stored commission');

openPayStatement(uiCore, '*', archive); await tick();
await controls['[data-pay-print]'].onclick();
ok(count() === 2, 'the same commission reprints the same statements, no new number');

sale('s4', 50000, 'com-b', 'Rania Tazi');   // one more sale in the week: +50 MAD of commission
openPayStatement(uiCore, '*', archive); await tick();
await controls['[data-pay-print]'].onclick();
const fix = sqlite.prepare("SELECT gross_cents, replaces_id FROM pay_statements WHERE merchant = ? AND member_id = 'com-b' ORDER BY seq DESC").get(M);
ok(count() === 3 && fix.gross_cents === 17000 && fix.replaces_id, 'a changed commission issues a correction naming the statement it replaces');

/* 4 · a merchant without the option: no line at all */
sqlite.prepare("UPDATE merchant_config SET features = '{}' WHERE merchant = ?").run(M);
ok(Object.keys(await archive.commissions(period)).length === 0, 'without « Commissions vendeurs », the period has no commission');
comStatus = 403;
ok(Object.keys(await archive.commissions(period)).length === 0, 'a refused read (option off) is no commission, not an error');

delete globalThis.window; delete globalThis.document;
console.log(`\npay-statement-commission: ${passed} passed`);
