/* /auth/totp · Mon profil › « Vérification en deux étapes ».
 *
 *   GET                                  { available, enabled, recoveryLeft }
 *   POST { action:'start' }              { secret, uri }   secret neuf, pas encore actif
 *   POST { action:'confirm', code, password, signOutOthers? }   { ok, recovery:[10] }
 *        actif ; codes de secours montrés une fois. Le mot de passe actuel est
 *        exigé : une session volée ne peut pas verrouiller le patron dehors.
 *        signOutOthers (vrai par défaut) monte l'époque du compte, comme
 *        /auth/password : les sessions ouvertes sans le second facteur tombent,
 *        celle-ci reçoit un cookie neuf.
 *   POST { action:'disable', password, code }   { ok }   code d'application ou de secours
 *
 * Session de compte requise. Chaque mauvais code ou mot de passe compte dans le
 * limiteur partagé, domaine « totp ». Activation et désactivation écrivent un
 * audit (sans secret ni code) et préviennent l'adresse du compte par e-mail.
 * Le module : functions/auth/_totp.js. */
import { json, verifyPassword, activeAccountSession, limitCheck, limitFail, limitClear, rateLimitUnavailable, PASSWORD_MAX, makeSession, sessionCookie, sendMail } from './_lib.js';
import {
  readTotp, totpOn, useSecondFactor, newSecret, newRecoveryCodes, recoveryHash,
  sealSecret, openSecret, base32Decode, matchTotp, otpauthUri,
} from './_totp.js';

const audit = (env, aid, action) => env.DB.prepare(
  `INSERT INTO account_audit (account_id, merchant, action, prev, next, reason, actor, actor_id, detail, ts)
   VALUES (?,?,?,?,?,?,?,?,?,?)`
).bind(aid, '', action, '', '', '', 'client', '', '{}', Date.now()).run().catch(() => console.error('[totp] audit row not written'));

/* Un changement du second facteur que le patron n'a pas fait doit se voir. */
const notify = (env, email, on) => sendMail(env, {
  to: email,
  subject: on ? 'Kiwi · vérification en deux étapes activée' : 'Kiwi · vérification en deux étapes désactivée',
  text: 'Bonjour,\n\n' + (on
    ? 'La vérification en deux étapes vient d’être activée sur votre compte Kiwi. À chaque connexion, Kiwi demandera le code de votre application.'
    : 'La vérification en deux étapes vient d’être désactivée sur votre compte Kiwi. La connexion ne demande plus que le mot de passe.')
    + '\n\nSi ce n’est pas vous, changez votre mot de passe et écrivez-nous sur WhatsApp au +212 6 24 49 51 59.\n\n·L’équipe Kiwi',
}, 5000).catch(() => ({ ok: false }));

async function state(env, aid) {
  const row = await readTotp(env, aid);
  if (row && row.missing) return { available: false, enabled: false, recoveryLeft: 0 };
  let left = 0;
  try { left = totpOn(row) ? JSON.parse(row.recovery || '[]').length : 0; } catch (_) {}
  return { available: true, enabled: totpOn(row), recoveryLeft: left };
}

export async function onRequestGet({ request, env }) {
  if (!env || !env.DB || !env.AUTH_SECRET) return json({ error: 'not-configured' }, 503);
  const sess = await activeAccountSession(request, env);
  if (!sess) return json({ error: 'auth' }, 401);
  try { return json(await state(env, sess.aid)); } catch (_) { return json({ error: 'unavailable' }, 503); }
}

export async function onRequestPost({ request, env }) {
  if (!env || !env.DB || !env.AUTH_SECRET) return json({ error: 'not-configured' }, 503);
  const sess = await activeAccountSession(request, env);
  if (!sess) return json({ error: 'auth' }, 401);
  let body;
  try { body = await request.json(); } catch (_) { return json({ error: 'bad-json' }, 400); }
  const action = String((body && body.action) || '');
  const code = String((body && body.code) || '').slice(0, 40);
  const aid = sess.aid;

  let row;
  try { row = await readTotp(env, aid); } catch (_) { return json({ error: 'unavailable' }, 503); }
  if (row && row.missing) return json({ error: 'totp-unavailable' }, 503);

  if (action === 'start') {
    if (totpOn(row)) return json({ error: 'already-on' }, 409);
    let acc;
    try { acc = await env.DB.prepare('SELECT email FROM accounts WHERE id = ?').bind(aid).first(); } catch (_) { return json({ error: 'unavailable' }, 503); }
    if (!acc) return json({ error: 'auth' }, 401);
    const secret = newSecret();
    try {
      await env.DB.prepare(
        `INSERT INTO account_totp (account_id, secret, enabled_ts, last_step, recovery, created_ts) VALUES (?, ?, NULL, 0, '[]', ?)
         ON CONFLICT(account_id) DO UPDATE SET secret = excluded.secret, last_step = 0, recovery = '[]', created_ts = excluded.created_ts
         WHERE account_totp.enabled_ts IS NULL`
      ).bind(aid, await sealSecret(secret, env.AUTH_SECRET), Date.now()).run();
    } catch (_) { return json({ error: 'unavailable' }, 503); }
    return json({ secret, uri: otpauthUri(acc.email, secret) });
  }

  const tooMany = await limitCheck(request, env, 'totp');
  if (tooMany) return tooMany;
  const wrong = async (error) => (await limitFail(request, env, 'totp')) ? json({ error }, 400) : rateLimitUnavailable();

  if (action === 'confirm') {
    if (!row) return json({ error: 'not-started' }, 400);
    if (totpOn(row)) return json({ error: 'already-on' }, 409);
    const password = String((body && body.password) || '');
    if (password.length > PASSWORD_MAX) return wrong('wrong-current');
    let acc;
    try { acc = await env.DB.prepare('SELECT email, salt, hash FROM accounts WHERE id = ?').bind(aid).first(); } catch (_) { return json({ error: 'unavailable' }, 503); }
    if (!acc || !(await verifyPassword(password, acc.salt, acc.hash))) return wrong('wrong-current');
    let step = 0;
    try { step = await matchTotp(base32Decode(await openSecret(row.secret, env.AUTH_SECRET)), code, Date.now(), 0); } catch (_) {}
    if (!step) return wrong('bad-code');
    const recovery = newRecoveryCodes();
    const hashes = await Promise.all(recovery.map((c) => recoveryHash(env.AUTH_SECRET, aid, c)));
    try {
      const r = await env.DB.prepare('UPDATE account_totp SET enabled_ts = ?, last_step = ?, recovery = ? WHERE account_id = ? AND enabled_ts IS NULL')
        .bind(Date.now(), step, JSON.stringify(hashes), aid).run();
      if (Number(r && r.meta && r.meta.changes) !== 1) return json({ error: 'already-on' }, 409);
    } catch (_) { return json({ error: 'unavailable' }, 503); }
    await limitClear(request, env, 'totp');
    await audit(env, aid, 'totp-on');
    await notify(env, acc.email, true);
    const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
    if (!(body && body.signOutOthers === false)) {
      try {
        const r = await env.DB.prepare('UPDATE accounts SET session_epoch = COALESCE(session_epoch, 0) + 1 WHERE id = ? RETURNING session_epoch').bind(aid).first();
        const epoch = Math.max(0, Math.round(Number(r && r.session_epoch) || 0));
        headers['Set-Cookie'] = sessionCookie(await makeSession(aid, env.AUTH_SECRET, epoch, sess.sid));
      } catch (_) { console.error('[totp] other sessions not signed out'); }
    }
    return new Response(JSON.stringify({ ok: true, recovery }), { status: 200, headers });
  }

  if (action === 'disable') {
    if (!totpOn(row)) return json({ ok: true });
    const password = String((body && body.password) || '');
    if (password.length > PASSWORD_MAX) return wrong('wrong-current');
    let acc;
    try { acc = await env.DB.prepare('SELECT email, salt, hash FROM accounts WHERE id = ?').bind(aid).first(); } catch (_) { return json({ error: 'unavailable' }, 503); }
    if (!acc || !(await verifyPassword(password, acc.salt, acc.hash))) return wrong('wrong-current');
    let ok = false;
    try { ok = await useSecondFactor(env, aid, row, code); } catch (_) { return json({ error: 'unavailable' }, 503); }
    if (!ok) return wrong('bad-code');
    try { await env.DB.prepare('DELETE FROM account_totp WHERE account_id = ?').bind(aid).run(); } catch (_) { return json({ error: 'unavailable' }, 503); }
    await limitClear(request, env, 'totp');
    await audit(env, aid, 'totp-off');
    await notify(env, acc.email, false);
    return json({ ok: true });
  }
  return json({ error: 'bad-action' }, 400);
}
