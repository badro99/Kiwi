#!/usr/bin/env node
/* tools/till-shared-paths-test.mjs · une caisse appairée lit ses propres réglages sans la session du patron.
 *
 *   node tools/till-shared-paths-test.mjs
 *
 * Nuit simulée 7 (7 déc.) : la caisse du comptoir, appairée sans session
 * patron (le cas d'une tablette au comptoir), appelait toutes les trente
 * secondes /api/forecast (la prévision de préparation), au démarrage
 * /api/approvals?settings=1 et /api/permissions, et déposait ses journées sur
 * /api/day-reports. Les quatre handlers reconnaissent une caisse (tenantFor,
 * isTillFor, entitledMerchant allowTill), mais la porte du site ne les lui
 * ouvrait pas : 401. Et un 401 sur une lecture met en pause TOUTES les
 * lectures de l'appareil pendant trente minutes (assets/kiwi-env.js), le flux
 * des ventes et la file des commandes compris : le « Rapport du jour » de la
 * caisse s'arrêtait à 12 907,50 MAD quand le serveur en comptait 20 599,50, et
 * deux tables payées restaient dues.
 *
 * Ces routes servent aussi le tableau de bord du patron, qui peut y écrire
 * (droits de l'équipe, réglages d'accord) : elles ne vont donc pas dans
 * TILL_PATHS, qui laisse aussi passer une session verrouillée. Une caisse
 * appairée y passe ; une session verrouillée n'y passe qu'avec une preuve de
 * caisse, et sans sa session (le handler la juge comme une caisse). */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { TILL_COOKIE, TILL_STORE_COOKIE, SESS_COOKIE, tillDeviceToken, makeSession, readSession } from '../functions/auth/_lib.js';
import * as gateModule from '../functions/_middleware.js';

const { onRequest: middleware, TILL_PATHS } = gateModule;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let failures = 0, checks = 0;
const check = (label, cond, detail) => { checks++; if (cond) console.log('  ✓ ' + label); else { failures++; console.log('  ✗ ' + label + (detail ? '\n      ' + detail : '')); } };

const sql = new DatabaseSync(':memory:');
sql.exec(fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8'));
const now = Date.now();
const SHOP = 'till-shared';
sql.prepare("INSERT INTO accounts (id, email, business, salt, hash, created_ts, status) VALUES ('acc-ts', 'owner@shared.invalid', 'Till Shared', 'x', 'y', ?, 'active')").run(now);
sql.prepare("INSERT INTO merchant_config (merchant, features, status, account_id, plan, updated_ts) VALUES (?, '{}', 'active', 'acc-ts', 'pro', ?)").run(SHOP, now);
/* Un code patron (fixture), pour que charger le tableau de bord verrouille la session. */
sql.prepare("INSERT INTO staff_pins (id, merchant, pin, name, role, created_ts) VALUES ('p1', ?, '4821', 'Patron', 'owner', ?)").run(SHOP, now);
const DB = { prepare(q) { let a = []; return {
  bind(...v) { a = v.map((x) => (x === undefined ? null : x)); return this; },
  async first() { return sql.prepare(q).get(...a) ?? null; },
  async all() { return { results: sql.prepare(q).all(...a) }; },
  async run() { const r = sql.prepare(q).run(...a); return { success: true, meta: { changes: Number(r.changes) } }; },
}; }, async batch(list) { const out = []; for (const s of list) out.push(await s.run()); return out; } };
const SECRET = 'till-shared-fixture-only';
const env = { AUTH_SECRET: SECRET, DB };

const till = `${TILL_COOKIE}=${await tillDeviceToken(SECRET, SHOP, 0, 'term_tillshared000000001')}; ${TILL_STORE_COOKIE}=${SHOP}`;
async function gate(p, { cookie = '', method = 'GET', doc = false } = {}) {
  let seen = null;
  const headers = { Cookie: cookie, Accept: doc ? 'text/html' : 'application/json' };
  if (doc) headers['Sec-Fetch-Dest'] = 'document';
  const request = new Request('https://k.invalid' + p, { method, headers, ...(method === 'POST' ? { body: '{}' } : {}) });
  const res = await middleware({ request, env, next: async (r) => { seen = r || request; return new Response('app'); } });
  return { passed: !!seen, status: res.status, cookie: seen ? (seen.headers.get('Cookie') || '') : '' };
}

const READS = ['/api/forecast', '/api/approvals?settings=1', '/api/permissions'];
console.log('Une caisse appairée, sans session patron');
for (const p of READS) {
  const r = await gate(p + (p.includes('?') ? '&' : '?') + 'merchant=' + SHOP, { cookie: till });
  check(`elle lit ${p.split('?')[0]} (plus de 401 qui gèle ses lectures)`, r.passed, String(r.status));
}
const up = await gate('/api/day-reports', { cookie: till, method: 'POST' });
check('elle dépose ses journées sur /api/day-reports', up.passed, String(up.status));
const back = await gate('/api/day-reports?merchant=' + SHOP, { cookie: till });
check('et les relit', back.passed, String(back.status));
const other = await gate('/api/forecast?merchant=' + SHOP, { cookie: `${TILL_COOKIE}=${await tillDeviceToken(SECRET, 'autre-shop', 0, 'term_tillshared000000001')}; ${TILL_STORE_COOKIE}=${SHOP}` });
check('une preuve d\'un autre magasin reste dehors', !other.passed, String(other.status));
check('sans aucune preuve : toujours la porte', !(await gate('/api/permissions?merchant=' + SHOP)).passed);
/* Les routes du patron que la caisse appelle aussi restent fermées à une caisse seule. */
for (const p of ['/api/notifications', '/api/admin/roster', '/api/stock/lookup', '/api/ozon/account', '/api/me']) {
  check(`${p} reste au patron`, !(await gate(p + '?merchant=' + SHOP, { cookie: till })).passed);
}
/* Et celles que leur handler juge pour une caisse s'ouvrent à elle. */
for (const p of ['/api/sellers', '/api/commissions', '/api/stock-transfers', '/api/shop/orders', '/api/hotel/stays', '/api/ozon/parcels']) {
  check(`une caisse seule atteint ${p}`, (await gate(p + '?merchant=' + SHOP, { cookie: till })).passed);
}

console.log('\nChaque handler juge lui-même la caisse');
const shared = gateModule.TILL_SHARED_PATHS || new Set();
check('la liste existe et porte les quatre routes', ['/api/forecast', '/api/approvals', '/api/permissions', '/api/day-reports'].every((p) => shared.has(p)), [...shared].join(', '));
const TILL_AWARE = /isTillFor|tillVerification|tenantFor\(|allowTill|requireTill/;
for (const p of shared) {
  const base = path.join(ROOT, 'functions', p);
  const file = [base + '.js', path.join(base, 'index.js')].find((f) => fs.existsSync(f));
  const src = file ? fs.readFileSync(file, 'utf8') : '';
  /* Une règle peut vivre dans un voisin privé (`./_lib.js`) : on le lit aussi. */
  const siblings = file ? [...src.matchAll(/from '\.\/(_[\w-]+\.js)'/g)].map((m) => path.join(path.dirname(file), m[1])).filter((f) => fs.existsSync(f)) : [];
  check(`${p} reconnaît une caisse`, [src, ...siblings.map((f) => fs.readFileSync(f, 'utf8'))].some((x) => TILL_AWARE.test(x)), file || 'no handler file');
  check(`${p} reste hors de TILL_PATHS (une session verrouillée n'y passe pas seule)`, !TILL_PATHS.has(p));
}

console.log('\nUne session patron verrouillée');
const token = await makeSession('acc-ts', SECRET);
const sid = (await readSession(token, SECRET)).sid;
const sess = `${SESS_COOKIE}=${token}`;
await gate('/dashboard.html', { cookie: sess, doc: true });
check('charger le tableau de bord verrouille bien la session (montage du test)', !!sql.prepare('SELECT 1 FROM session_locks WHERE sid = ?').get(sid));
const alone = await gate('/api/permissions?merchant=' + SHOP, { cookie: sess });
check('seule, elle n\'atteint pas les droits de l\'équipe (423, inchangé)', !alone.passed && alone.status === 423, String(alone.status));
const alonePost = await gate('/api/permissions', { cookie: sess, method: 'POST' });
check('ni ne les modifie', !alonePost.passed, String(alonePost.status));
const withTill = await gate('/api/permissions?merchant=' + SHOP, { cookie: sess + '; ' + till });
check('sur la caisse appairée, la lecture passe', withTill.passed, String(withTill.status));
check('mais sans la session verrouillée : le handler voit une caisse, pas le patron', withTill.passed && !withTill.cookie.includes(SESS_COOKIE + '='), withTill.cookie.slice(0, 80));

if (failures) { console.log(`\ntill-shared-paths : ${failures} échec(s) sur ${checks}`); process.exit(1); }
console.log(`✓ till-shared-paths : ${checks} contrôles`);
