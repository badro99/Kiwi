#!/usr/bin/env node
/* Kiwi · vérification en deux étapes du compte (TOTP, RFC 6238).
 *
 * Fable, 1er déc. 2026 (4/10) : « Mon profil montrait Non configurée sans
 * moyen de la configurer ; ajouter TOTP (WebCrypto HMAC, zéro coût) avec des
 * codes de secours ; cacher la ligne tant qu'elle ne marche pas. »
 * Ce fichier tient les vrais modules, sur SQLite :
 *   - le calcul suit les vecteurs de la RFC 6238 (SHA-1, 30 s, 6 chiffres) ;
 *   - le secret est scellé en base (AES-GCM), jamais en clair ;
 *   - activer : start donne l'URI otpauth, confirm exige un code juste et rend
 *     dix codes de secours une seule fois (la base n'en garde que des HMAC) ;
 *   - se connecter : le bon mot de passe seul répond totp-required sans session ;
 *     un mauvais code compte comme un échec ; un code déjà servi est refusé ;
 *     un code de secours marche une fois ;
 *   - un lien de réinitialisation ne contourne pas le second facteur ;
 *   - désactiver demande le mot de passe et un code ;
 *   - sans la table (base de prod pas encore migrée), personne n'a pu activer :
 *     la connexion reste celle d'avant, l'activation répond indisponible. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

import {
  base32Encode, base32Decode, totpCode, matchTotp, sealSecret, openSecret,
} from '../functions/auth/_totp.js';
import { onRequestGet as getTotp, onRequestPost as postTotp } from '../functions/auth/totp.js';
import { onRequestPost as postLogin } from '../functions/auth/login.js';
import { onRequestPost as postReset } from '../functions/auth/reset.js';
import { onRequestGet as getMe } from '../functions/api/me.js';
import { hashPassword, makeSession, SESS_COOKIE, makeResetToken, resetVerifierHash } from '../functions/auth/_lib.js';

const mails = [];
globalThis.fetch = async (url, init = {}) => {
  if (String(url).startsWith('https://mail.test/')) { mails.push(JSON.parse(init.body)); return new Response('{}', { status: 200 }); }
  throw new Error('unexpected fetch ' + url);
};
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SECRET = 'totp-test-secret-with-enough-length-42';
const failures = [];
function check(label, ok, detail = '') {
  if (ok) console.log('  ✓ ' + label);
  else { failures.push(label); console.log('  ✗ ' + label + (detail ? ` (${detail})` : '')); }
}

/* ── RFC 6238, annexe B (SHA-1, clé ASCII « 12345678901234567890 ») ── */
console.log('\nRFC 6238 vectors');
const rfcKey = new TextEncoder().encode('12345678901234567890');
for (const [t, want] of [[59, '287082'], [1111111109, '081804'], [1111111111, '050471'], [1234567890, '005924'], [2000000000, '279037']]) {
  const got = await totpCode(rfcKey, Math.floor(t / 30));
  check(`T=${t} gives ${want}`, got === want, got);
}
const round = base32Decode(base32Encode(rfcKey));
check('base32 round trip', Buffer.from(round).equals(Buffer.from(rfcKey)));
check('base32 reads spaces and lower case', Buffer.from(base32Decode('gezd gnbv gy3t qojq gezd gnbv gy3t qojq')).equals(Buffer.from(rfcKey)));

const now = 1_764_600_000_000;
const step = Math.floor(now / 30000);
const c0 = await totpCode(rfcKey, step);
check('the current code matches', await matchTotp(rfcKey, c0, now, 0) === step);
check('the previous code still matches (clock drift)', await matchTotp(rfcKey, await totpCode(rfcKey, step - 1), now, 0) === step - 1);
check('a code two steps old does not', await matchTotp(rfcKey, await totpCode(rfcKey, step - 2), now, 0) === 0);
check('a code already used does not match again', await matchTotp(rfcKey, c0, now, step) === 0);
check('garbage does not match', await matchTotp(rfcKey, '12a456', now, 0) === 0 && await matchTotp(rfcKey, '', now, 0) === 0);

const sealed = await sealSecret('JBSWY3DPEHPK3PXP', SECRET);
check('the secret is sealed, never stored in clear', !sealed.includes('JBSWY3DPEHPK3PXP') && await openSecret(sealed, SECRET) === 'JBSWY3DPEHPK3PXP');
let wrongKey = false;
try { await openSecret(sealed, SECRET + 'x'); } catch (_) { wrongKey = true; }
check('another server secret cannot open it', wrongKey);

/* ── Les routes, sur SQLite ── */
function makeDb(withTable = true) {
  const db = new DatabaseSync(':memory:');
  db.exec(fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8'));
  if (!withTable) db.exec('DROP TABLE account_totp');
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
  return { db, env: { DB, AUTH_SECRET: SECRET, MAIL_WEBHOOK: 'https://mail.test/hook' } };
}

const PASS = 'portail-vert-du-riad-42';
async function seed(db) {
  const { salt, hash } = await hashPassword(PASS);
  db.prepare(`INSERT INTO accounts (id, email, name, business, salt, hash, created_ts, status, session_epoch)
              VALUES ('acc-1', 'patron@test.kiwi', 'Patron', 'TEST KIWI', ?, ?, 1, 'active', 0)`).run(salt, hash);
}
let ipN = 1;
const call = async (fn, url, { method = 'POST', body, cookie } = {}) => {
  const headers = { 'Content-Type': 'application/json', 'CF-Connecting-IP': `10.1.0.${ipN++ % 250}` };
  if (cookie) headers.Cookie = `${SESS_COOKIE}=${cookie}`;
  const res = await fn({ request: new Request('https://kiwi.test' + url, { method, headers, body: body ? JSON.stringify(body) : undefined }), env: cur.env });
  return { res, body: await res.json().catch(() => ({})) };
};
let cur = makeDb();
await seed(cur.db);
const cookie = await makeSession('acc-1', SECRET, 0);

console.log('\nEnrolment');
let r = await call(getTotp, '/auth/totp', { method: 'GET' });
check('status needs a session', r.res.status === 401);
r = await call(getTotp, '/auth/totp', { method: 'GET', cookie });
check('a new account starts without the second factor', r.res.status === 200 && r.body.enabled === false && r.body.available === true, JSON.stringify(r.body));

r = await call(postTotp, '/auth/totp', { body: { action: 'start' }, cookie });
const b32 = r.body.secret || '';
check('start returns a secret and an otpauth URI for the authenticator app', r.res.status === 200 && /^[A-Z2-7]{32}$/.test(b32)
  && r.body.uri === `otpauth://totp/Kiwi:patron%40test.kiwi?secret=${b32}&issuer=Kiwi&algorithm=SHA1&digits=6&period=30`, JSON.stringify(r.body));
const row = cur.db.prepare("SELECT * FROM account_totp WHERE account_id = 'acc-1'").get();
check('the stored secret is sealed and not yet active', row && !row.secret.includes(b32) && row.enabled_ts === null);
const key = base32Decode(b32);
const code = async (offset = 0) => totpCode(key, Math.floor(Date.now() / 30000) + offset);

r = await call(postTotp, '/auth/totp', { body: { action: 'confirm', code: await code(), password: 'pas-le-bon' }, cookie });
check('confirm needs the current password (a stolen session cannot lock the owner out)', r.res.status === 400 && r.body.error === 'wrong-current', JSON.stringify(r.body));
r = await call(postTotp, '/auth/totp', { body: { action: 'confirm', code: '000000', password: PASS }, cookie });
check('confirm refuses a wrong code', r.res.status === 400 && r.body.error === 'bad-code', JSON.stringify(r.body));
r = await call(getTotp, '/auth/totp', { method: 'GET', cookie });
check('still off after a wrong code', r.body.enabled === false);

const otherDevice = await makeSession('acc-1', SECRET, 0);
r = await call(postTotp, '/auth/totp', { body: { action: 'confirm', code: await code(), password: PASS }, cookie });
const recovery = r.body.recovery || [];
const fresh1 = (r.res.headers.get('Set-Cookie') || '').match(/kiwi_sess=([^;]+)/);
const live = fresh1 ? fresh1[1] : cookie;
check('confirm turns it on and hands ten recovery codes once', r.res.status === 200 && r.body.ok === true && recovery.length === 10
  && recovery.every((c) => /^[a-hjkmnp-z2-9]{5}-[a-hjkmnp-z2-9]{5}$/.test(c)) && new Set(recovery).size === 10, JSON.stringify(r.body));
const stored = cur.db.prepare("SELECT * FROM account_totp WHERE account_id = 'acc-1'").get();
check('the base keeps only hashes of the recovery codes', stored.enabled_ts > 0 && recovery.every((c) => !stored.recovery.includes(c)) && JSON.parse(stored.recovery).length === 10);
r = await call(getTotp, '/auth/totp', { method: 'GET', cookie: live });
check('status says on, ten codes left', r.body.enabled === true && r.body.recoveryLeft === 10, JSON.stringify(r.body));
r = await call(postTotp, '/auth/totp', { body: { action: 'start' }, cookie: live });
check('start cannot overwrite an active secret', r.res.status === 409);
check('turning it on signs out the other devices by default', cur.db.prepare("SELECT session_epoch FROM accounts WHERE id='acc-1'").get().session_epoch === 1);
check('and hands this device a fresh session', !!fresh1);
r = await call(getTotp, '/auth/totp', { method: 'GET', cookie: otherDevice });
check('an older session no longer passes', r.res.status === 401);
check('the account e-mail is told it was turned on', mails.length === 1 && mails[0].to === 'patron@test.kiwi' && /activée/.test(mails[0].subject) && !/—/.test(mails[0].text), JSON.stringify(mails));
check('enabling writes an audit row', cur.db.prepare("SELECT COUNT(*) AS n FROM account_audit WHERE action = 'totp-on'").get().n === 1);

r = await call(getMe, '/api/me', { method: 'GET', cookie: live });
check('/api/me tells Mon profil the second factor is on', r.body.authenticated === true && r.body.twoStep === 'on', JSON.stringify(r.body).slice(0, 200));

console.log('\nSign-in');
const login = (extra = {}) => call(postLogin, '/auth/login', { body: { email: 'patron@test.kiwi', password: PASS, ...extra } });
r = await login();
check('the right password alone asks for the code and opens no session', r.res.status === 401 && r.body.error === 'totp-required' && !r.res.headers.get('Set-Cookie'), JSON.stringify(r.body));
r = await call(postLogin, '/auth/login', { body: { email: 'patron@test.kiwi', password: 'pas-le-bon', code: await code() } });
check('a right code never rescues a wrong password', r.res.status === 401 && r.body.error === 'bad-creds');
const before = cur.db.prepare("SELECT COUNT(*) AS n FROM pair_attempts WHERE ip LIKE 'login|%'").get().n;
r = await login({ code: '123456' });
check('a wrong code is refused', r.res.status === 401 && r.body.error === 'bad-code' && !r.res.headers.get('Set-Cookie'), JSON.stringify(r.body));
check('and counted by the login limiter', cur.db.prepare("SELECT COUNT(*) AS n FROM pair_attempts WHERE ip LIKE 'login|%'").get().n > before);
// The step just used by confirm cannot be replayed: sign in with the next one.
const fresh = await code(1);
r = await login({ code: fresh });
check('the right code opens the session', r.res.status === 200 && /kiwi_sess|=/.test(r.res.headers.get('Set-Cookie') || ''), JSON.stringify(r.body));
r = await login({ code: fresh });
check('the same code cannot be used twice', r.res.status === 401 && r.body.error === 'bad-code');
r = await login({ code: recovery[0].toUpperCase().replace('-', ' ') });
check('a recovery code works (any case, space or dash)', r.res.status === 200, JSON.stringify(r.body));
r = await login({ code: recovery[0] });
check('a recovery code works once', r.res.status === 401 && r.body.error === 'bad-code');
r = await call(getTotp, '/auth/totp', { method: 'GET', cookie: live });
check('nine recovery codes left', r.body.recoveryLeft === 9, JSON.stringify(r.body));

console.log('\nPassword reset');
const { token, selector, verifier } = makeResetToken();
const verifierHash = await resetVerifierHash(SECRET, verifier);
cur.db.prepare(`INSERT INTO reset_tokens (selector, account_id, verifier, created_ts, expires_ts, used_ts, actor, actor_id)
                VALUES (?, 'acc-1', ?, ?, ?, NULL, 'operator', 'op')`).run(selector, verifierHash, Date.now(), Date.now() + 3600e3);
r = await call(postReset, '/auth/reset', { body: { token, password: 'nouveau-portail-du-riad-7' } });
check('a reset link changes the password but opens no session past the second factor', r.res.status === 200 && r.body.ok === true && r.body.signIn === true && !r.res.headers.get('Set-Cookie'), JSON.stringify(r.body));

console.log('\nTurning it off');
const cookie2 = await makeSession('acc-1', SECRET, Number(cur.db.prepare("SELECT session_epoch FROM accounts WHERE id='acc-1'").get().session_epoch));
r = await call(postTotp, '/auth/totp', { body: { action: 'disable', password: 'nouveau-portail-du-riad-7', code: '000000' }, cookie: cookie2 });
check('disable refuses a wrong code', r.res.status === 400 && r.body.error === 'bad-code', JSON.stringify(r.body));
r = await call(postTotp, '/auth/totp', { body: { action: 'disable', password: 'mauvais', code: recovery[1] }, cookie: cookie2 });
check('disable refuses a wrong password', r.res.status === 400 && r.body.error === 'wrong-current', JSON.stringify(r.body));
r = await call(postTotp, '/auth/totp', { body: { action: 'disable', password: 'nouveau-portail-du-riad-7', code: recovery[1] }, cookie: cookie2 });
check('password plus a recovery code turns it off', r.res.status === 200 && r.body.ok === true, JSON.stringify(r.body));
check('the account e-mail is told it was turned off', mails.length === 2 && /désactivée/.test(mails[1].subject), JSON.stringify(mails.map((m) => m.subject)));
check('the secret is gone', !cur.db.prepare("SELECT * FROM account_totp WHERE account_id = 'acc-1'").get());
r = await call(postLogin, '/auth/login', { body: { email: 'patron@test.kiwi', password: 'nouveau-portail-du-riad-7' } });
check('the password alone signs in again', r.res.status === 200);

console.log('\nBefore the prod migration');
cur = makeDb(false);
await seed(cur.db);
r = await call(postLogin, '/auth/login', { body: { email: 'patron@test.kiwi', password: PASS } });
check('no table: sign-in works as before', r.res.status === 200, JSON.stringify(r.body));
r = await call(getTotp, '/auth/totp', { method: 'GET', cookie });
check('no table: status says unavailable', r.res.status === 200 && r.body.available === false && r.body.enabled === false, JSON.stringify(r.body));
r = await call(postTotp, '/auth/totp', { body: { action: 'start' }, cookie });
check('no table: activation answers unavailable', r.res.status === 503 && r.body.error === 'totp-unavailable', JSON.stringify(r.body));

r = await call(getMe, '/api/me', { method: 'GET', cookie });
check('no table: /api/me says nothing, so the profile row stays hidden', r.body.authenticated === true && r.body.twoStep === '', JSON.stringify(r.body).slice(0, 200));

console.log(failures.length ? `\n✗ account-totp: ${failures.length} failure(s)` : '\n✓ account-totp: all checks passed');
process.exit(failures.length ? 1 : 0);
