#!/usr/bin/env node
/* subscription-contract-test · « Mon Kiwi » lit le contrat d'abonnement que
 * God Mode a posé (Fable, 30 nov. 2026).
 *
 * L'écran disait « Facturé mensuellement · sans engagement » à tout le monde
 * et ne donnait ni prix, ni cycle, ni prochaine échéance. Le contrat est dans
 * merchant_config (subscription_kind, billing_cycle, subscription_start,
 * subscription_end, trial_start, trial_end, mrr) ; GET /api/config le renvoie
 * maintenant, au propriétaire seulement.
 *  1 · le calcul des échéances (functions/api/_subscription-contract.js) :
 *      fin de mois, année bissextile, cycle annuel, fin posée, essai ;
 *  2 · la vraie route, sur une vraie base SQLite tirée de schema.sql : le
 *      propriétaire (session signée) reçoit son contrat ; un appelant anonyme
 *      et une caisse appairée reçoivent null ; une base sans ces colonnes
 *      rend null sans casser le reste de la réponse.
 * Aucun vrai code ni vrai compte : un secret, un compte et un commerce
 * fabriqués pour la suite. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { addMonths, nextRenewal, periods, shapeContract } from '../functions/api/_subscription-contract.js';
import * as config from '../functions/api/config.js';
import { SESS_COOKIE, TILL_COOKIE, makeSession, tillToken } from '../functions/auth/_lib.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let checks = 0;
const ok = (yes, msg) => { assert.ok(yes, msg); checks++; console.log('  ✓ ' + msg); };
console.log('subscription-contract-test');

/* ── 1 · les échéances ── */
ok(addMonths('2026-01-31', 1) === '2026-02-28' && addMonths('2028-01-31', 1) === '2028-02-29' && addMonths('2026-03-31', 1) === '2026-04-30', 'un mois plus tard tombe sur la fin d\'un mois plus court, années bissextiles comprises');
ok(addMonths('2026-12-15', 1) === '2027-01-15' && addMonths('2026-02-28', 12) === '2027-02-28', 'le changement d\'année et le cycle annuel se comptent juste');
const monthly = { kind: 'paid', cycle: 'monthly', cycleSet: true, start: '2026-09-01', end: '' };
ok(nextRenewal(monthly, '2026-11-30') === '2026-12-01' && nextRenewal(monthly, '2026-12-01') === '2027-01-01', 'mensuel : la prochaine échéance est le prochain anniversaire du début, le jour même compte comme passé');
ok(nextRenewal({ ...monthly, cycle: 'annual' }, '2026-11-30') === '2027-09-01', 'annuel : un an après le début');
ok(nextRenewal({ ...monthly, end: '2026-12-15' }, '2026-11-30') === '2026-12-15' && nextRenewal({ ...monthly, end: '2026-10-01' }, '2026-11-30') === '2026-12-01', 'une fin de contrat posée et à venir l\'emporte ; passée, on retombe sur le cycle');
ok(nextRenewal({ kind: 'trial', trialEnd: '2026-12-10' }, '2026-11-30') === '2026-12-10' && nextRenewal({ kind: 'trial', trialEnd: '2026-11-01' }, '2026-11-30') === '', 'un essai donne sa date de fin, rien une fois passée');
ok(nextRenewal({ kind: 'paid', cycle: 'monthly', cycleSet: false, start: '2026-09-01' }, '2026-11-30') === '' && nextRenewal({ ...monthly, start: '' }, '2026-11-30') === '', 'sans cycle posé ou sans début, aucune date inventée');
const p = periods(monthly, '2026-11-30');
ok(p.length === 3 && p[0].from === '2026-11-01' && p[0].to === '2026-12-01' && p[2].from === '2026-09-01', 'l\'échéancier liste les périodes ouvertes, la plus récente d\'abord');
ok(periods({ ...monthly, start: '2020-01-01' }, '2026-11-30').length === 12 && periods({ kind: 'trial', start: '2026-09-01', cycleSet: true }, '2026-11-30').length === 0 && periods({ ...monthly, start: '2027-01-01' }, '2026-11-30').length === 0, 'douze périodes au plus, aucune pour un essai ni pour un contrat qui n\'a pas commencé');
const shaped = shapeContract({ plan: 'plus', subscription_kind: 'paid', billing_cycle: 'annual', subscription_start: '2026-02-03', subscription_end: 'demain', trial_end: null, mrr: 2988 }, '2026-11-30');
ok(shaped.cycle === 'annual' && shaped.yearly === 2988 && shaped.monthly === 249 && shaped.negotiated && shaped.end === '' && shaped.renews === '2027-02-03' && shaped.renewsKind === 'renewal' && shaped.periods.length === 1, 'annuel : le montant convenu est par an (comme la console le compte), 2 988 par an font 249 par mois ; une date illisible devient vide');
const proYear = shapeContract({ plan: 'pro', billing_cycle: 'annual', subscription_start: '2026-02-03' }, '2026-11-30');
ok(proYear.yearly === 4200 && proYear.monthly === 349 && !proYear.negotiated && proYear.prices.pro === 349 && proYear.prices.plus === 249 && proYear.prices.ultra === null, 'sans montant posé, le tarif annuel public : Pro 4 200 par an (pas 349 × 12), et chaque palier au prix de ce cycle');
const ending = shapeContract({ plan: 'plus', billing_cycle: 'monthly', subscription_start: '2026-09-01', subscription_end: '2026-12-15', mrr: 280 }, '2026-11-30');
ok(ending.renews === '2026-12-15' && ending.renewsKind === 'end' && ending.monthly === 280 && ending.yearly === null && ending.prices.pro === 399, 'une fin de contrat posée se dit « fin », pas « échéance » ; mensuel : 280 par mois, prix publics mensuels pour comparer');
ok(shapeContract({ billing_cycle: null, mrr: 0 }, '2026-11-30').monthly === null && shapeContract({ billing_cycle: null }, '2026-11-30').cycleSet === false && shapeContract(null, '2026-11-30') === null && shapeContract({ kind: 'trial', subscription_kind: 'trial', trial_end: '2026-12-10' }, '2026-11-30').renewsKind === 'trial', 'rien de posé : pas de montant, pas de cycle, null sans ligne ; un essai se dit « essai »');
/* Les tarifs du module sont ceux que la console facture. */
const overview = fs.readFileSync(path.join(root, 'functions/api/admin/overview.js'), 'utf8');
const table = (name) => Object.fromEntries([...overview.match(new RegExp('const ' + name + ' = \\{([^}]+)\\}'))[1].matchAll(/(\w+):\s*(\d+)/g)].map((m) => [m[1], Number(m[2])]));
const tier = table('TIER_PRICE'), annualTable = table('ANNUAL_PRICE');
ok(['basic', 'plus', 'pro', 'ultra'].every((t) => shapeContract({ plan: t, billing_cycle: 'monthly' }, '2026-11-30').monthly === tier[t]) && ['basic', 'plus', 'pro'].every((t) => shapeContract({ plan: t, billing_cycle: 'annual' }, '2026-11-30').monthly === annualTable[t]), 'les tarifs mensuels et annuels sont ceux de la console (TIER_PRICE, ANNUAL_PRICE)');

/* ── 2 · la vraie route ── */
const sql = new DatabaseSync(':memory:');
sql.exec(fs.readFileSync(path.join(root, 'schema.sql'), 'utf8'));
const wrap = (db, breakOn) => ({
  prepare(q) {
    if (breakOn && breakOn.test(q)) throw new Error('no such column');
    let a = [];
    return {
      bind(...v) { a = v.map((x) => (x === undefined ? null : x)); return this; },
      async first() { return db.prepare(q).get(...a) ?? null; },
      async all() { return { results: db.prepare(q).all(...a) }; },
      async run() { const r = db.prepare(q).run(...a); return { success: true, meta: { changes: Number(r.changes) } }; },
    };
  },
});
const SECRET = randomBytes(24).toString('hex');
const now = Date.now();
sql.prepare("INSERT INTO accounts (id, email, salt, hash, created_ts, business, status) VALUES ('acc-contract', 'contrat@example.test', 'x', 'x', ?, 'Contrat Test', 'active')").run(now);
const merchant = 'contrat-test';
sql.prepare("INSERT INTO merchant_config (merchant, features, plan, status, updated_ts, subscription_kind, billing_cycle, subscription_start, mrr) VALUES (?, '{}', 'plus', 'active', ?, 'paid', 'monthly', '2026-09-01', 280)").run(merchant, now);
try { sql.prepare('UPDATE merchant_config SET account_id = ? WHERE merchant = ?').run('acc-contract', merchant); } catch (_) {}
const get = async (cookie, env = { DB: wrap(sql), AUTH_SECRET: SECRET }) => {
  const headers = cookie ? { cookie } : {};
  const res = await config.onRequestGet({ env, request: new Request('https://k.invalid/api/config?merchant=' + merchant, { headers }) });
  assert.equal(res.status, 200);
  return res.json();
};
const owner = await get(`${SESS_COOKIE}=${await makeSession('acc-contract', SECRET)}`);
ok(owner.contract && owner.contract.kind === 'paid' && owner.contract.cycle === 'monthly' && owner.contract.monthly === 280 && owner.contract.start === '2026-09-01', `le propriétaire reçoit son contrat (${JSON.stringify(owner.contract && { cycle: owner.contract.cycle, monthly: owner.contract.monthly })})`);
ok(/^\d{4}-\d{2}-01$/.test(owner.contract.renews) && Array.isArray(owner.contract.periods) && owner.contract.periods.length >= 1, 'avec sa prochaine échéance et son échéancier');
const anon = await get('');
ok(anon.contract === null && anon.plan === 'plus', 'un appelant anonyme ne le reçoit pas (le reste de la réponse est là)');
const till = await get(`${TILL_COOKIE}=${await tillToken(SECRET, merchant, 0)}`);
ok(till.contract === null, 'une caisse appairée ne le reçoit pas non plus');
const oldDb = await get(`${SESS_COOKIE}=${await makeSession('acc-contract', SECRET)}`, { DB: wrap(sql, /subscription_kind/), AUTH_SECRET: SECRET });
ok(oldDb.contract === null && oldDb.plan === 'plus', 'une base sans ces colonnes rend null et garde la formule');

console.log(`\nsubscription-contract: ${checks} passed`);
