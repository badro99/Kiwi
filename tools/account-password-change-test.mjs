#!/usr/bin/env node
/* Kiwi · « Mot de passe › Modifier » dans Mon profil (functions/auth/password.js).
 *
 * Le lien disait « Lien de changement de mot de passe envoyé par SMS » et
 * n'envoyait rien : Kiwi n'a pas de canal SMS (note Fable du 30 nov. 2026,
 * 2/10). Ce fichier tient la vraie route, sur SQLite, avec les vrais helpers :
 *   - sans session de compte active : 401, rien ne change ;
 *   - mauvais mot de passe actuel : 400 wrong-current, compté par le limiteur ;
 *   - nouveau mot de passe faible : 400 weak (même politique que l'inscription) ;
 *   - succès : l'ancien ne marche plus, le nouveau oui, les liens de
 *     réinitialisation encore ouverts sont périmés, un audit est écrit ;
 *   - « déconnecter mes autres appareils » : l'époque monte et seule la session
 *     renvoyée reste valide ; sans la case, les autres sessions vivent ;
 *   - et le tableau de bord n'affiche plus jamais le faux toast SMS. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

import { onRequestPost as postPassword } from '../functions/auth/password.js';
import { hashPassword, verifyPassword, makeSession, activeAccountSession, SESS_COOKIE } from '../functions/auth/_lib.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SECRET = 'password-change-test-secret-32-chars!';
const failures = [];
function check(label, ok, detail = '') {
  if (ok) console.log('  ✓ ' + label);
  else { failures.push(label); console.log('  ✗ ' + label + (detail ? ` — ${detail}` : '')); }
}

const db = new DatabaseSync(':memory:');
db.exec(fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8'));
const normalize = (sql) => String(sql).replace(/\s+/g, ' ').trim();
const DB = {
  prepare(sql) {
    const q = normalize(sql);
    let args = [];
    const stmt = {
      bind(...v) { args = v; return stmt; },
      async first() { const r = db.prepare(q).get(...args); return r === undefined ? null : r; },
      async all() { return { results: db.prepare(q).all(...args) }; },
      async run() { const r = db.prepare(q).run(...args); return { success: true, meta: { changes: Number(r.changes) } }; },
    };
    return stmt;
  },
};
const env = { DB, AUTH_SECRET: SECRET };

const OLD = 'ancien-mot-de-passe-solide';
const NEW = 'nouveau-portail-vert-42';
const { salt, hash } = await hashPassword(OLD);
db.prepare(`INSERT INTO accounts (id, email, name, business, salt, hash, created_ts, status, session_epoch)
            VALUES ('acc-1', 'patron@test.kiwi', 'Patron', 'TEST KIWI', ?, ?, 1, 'active', 0)`).run(salt, hash);
db.prepare(`INSERT INTO reset_tokens (selector, account_id, verifier, created_ts, expires_ts, used_ts, actor, actor_id)
            VALUES ('sel-open', 'acc-1', 'x', 1, ?, NULL, 'client', '')`).run(Date.now() + 3600e3);

const ip = (n) => `10.0.0.${n}`;
async function req(body, cookie, n = 1) {
  const headers = { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip(n) };
  if (cookie) headers.Cookie = `${SESS_COOKIE}=${cookie}`;
  const res = await postPassword({ request: new Request('https://kiwi.test/auth/password', { method: 'POST', headers, body: JSON.stringify(body) }), env });
  return { res, body: await res.json().catch(() => ({})) };
}
const stored = () => db.prepare("SELECT salt, hash, session_epoch FROM accounts WHERE id = 'acc-1'").get();
const sessionOk = async (tok) => !!(await activeAccountSession(new Request('https://kiwi.test/', { headers: { Cookie: `${SESS_COOKIE}=${tok}` } }), env));

const phone = await makeSession('acc-1', SECRET, 0);
const laptop = await makeSession('acc-1', SECRET, 0);

console.log('\nAccount password change');

let r = await req({ current: OLD, password: NEW }, null);
check('no session: 401', r.res.status === 401, String(r.res.status));
check('no session: password unchanged', await verifyPassword(OLD, stored().salt, stored().hash));

r = await req({ current: 'pas-le-bon-mot-de-passe', password: NEW }, phone, 2);
check('wrong current password: 400 wrong-current', r.res.status === 400 && r.body.error === 'wrong-current', JSON.stringify(r.body));
const fails = db.prepare("SELECT COUNT(*) AS n FROM pair_attempts WHERE ip LIKE 'password|%'").get();
check('wrong current password is counted by the limiter', Number(fails.n) >= 1);

r = await req({ current: OLD, password: 'court' }, phone, 3);
check('weak new password: 400 weak', r.res.status === 400 && r.body.error === 'weak' && r.body.reason === 'short', JSON.stringify(r.body));
r = await req({ current: OLD, password: OLD }, phone, 3);
check('same password again: 400 same', r.res.status === 400 && r.body.error === 'same', JSON.stringify(r.body));
check('refusals leave the password as it was', await verifyPassword(OLD, stored().salt, stored().hash));

r = await req({ current: OLD, password: NEW }, phone, 4);
check('valid change: 200 ok', r.res.status === 200 && r.body.ok === true, JSON.stringify(r.body));
check('new password works', await verifyPassword(NEW, stored().salt, stored().hash));
check('old password no longer works', !(await verifyPassword(OLD, stored().salt, stored().hash)));
check('epoch untouched without « other devices »', Number(stored().session_epoch) === 0);
check('other sessions stay signed in without « other devices »', await sessionOk(laptop));
const open = db.prepare("SELECT used_ts FROM reset_tokens WHERE selector = 'sel-open'").get();
check('open reset links are spent', !!open.used_ts);
const audit = db.prepare("SELECT action, actor FROM account_audit WHERE account_id = 'acc-1' ORDER BY ts DESC LIMIT 1").get();
check('an audit row records the change', audit && audit.action === 'password' && audit.actor === 'client', JSON.stringify(audit));
const rowText = JSON.stringify(db.prepare('SELECT * FROM account_audit').all());
check('the audit never holds a password', !rowText.includes(NEW) && !rowText.includes(OLD));

const NEWER = 'troisieme-cle-du-riad-77';
r = await req({ current: NEW, password: NEWER, signOutOthers: true }, phone, 5);
check('with « other devices »: 200 ok', r.res.status === 200 && r.body.ok === true, JSON.stringify(r.body));
check('with « other devices »: epoch goes up', Number(stored().session_epoch) === 1);
check('with « other devices »: the laptop is signed out', !(await sessionOk(laptop)));
const cookie = String(r.res.headers.get('Set-Cookie') || '');
const fresh = (cookie.match(new RegExp(SESS_COOKIE + '=([^;]+)')) || [])[1] || '';
check('with « other devices »: this device gets a fresh session', fresh && await sessionOk(fresh));

const src = ['assets/account.js', 'assets/account-actions.js'].map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n');
check('dashboard no longer claims an SMS was sent', !/envoyé par SMS|sent by SMS/.test(src));
check('dashboard posts to /auth/password', src.includes("'/auth/password'"));
check('dashboard no longer shows a 2FA row it cannot set up', !/SMS activé|twofa:/.test(src));

if (failures.length) { console.log(`\n✗ ${failures.length} failed`); process.exit(1); }
console.log('\n✓ account password change holds');
