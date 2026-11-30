/* /auth/password · « Mot de passe › Modifier » depuis Mon profil.
 *
 *   POST { current, password, signOutOthers? }   (session de compte requise)
 *     200 { ok:true }                       changé ; cookie de session reposé
 *     400 { error:'wrong-current' }         l'actuel ne correspond pas
 *     400 { error:'weak', reason }          même politique que l'inscription
 *     400 { error:'same' }                  le nouveau est l'ancien
 *     401 { error:'auth' }                  pas de session de compte valide
 *
 * Le lien du tableau de bord affichait « Lien de changement de mot de passe
 * envoyé par SMS » et n'envoyait rien : Kiwi n'a pas de canal SMS. Le
 * changement se fait maintenant ici, en connaissant l'actuel.
 *
 * Les autres appareils restent connectés par défaut : une caisse ouverte avec
 * ce compte ne doit pas tomber en plein service parce que le patron change son
 * mot de passe depuis son téléphone. La case « déconnecter mes autres
 * appareils » monte l'époque du compte, comme /auth/reset, et seule la session
 * renvoyée ici reste valide.
 *
 * Les liens « mot de passe oublié » encore ouverts sont périmés, un audit est
 * écrit (sans aucun mot de passe), et chaque mauvais « actuel » compte dans le
 * limiteur partagé, domaine « password ». */
import {
  PASSWORD_MAX, json, hashPassword, verifyPassword, passwordProblem,
  makeSession, sessionCookie, activeAccountSession,
  limitCheck, limitFail, limitClear, rateLimitUnavailable,
} from './_lib.js';

export async function onRequestPost({ request, env }) {
  if (!env || !env.DB || !env.AUTH_SECRET) return json({ error: 'not-configured' }, 503);
  const sess = await activeAccountSession(request, env);
  if (!sess) return json({ error: 'auth' }, 401);

  let body;
  try { body = await request.json(); } catch (_) { return json({ error: 'bad-json' }, 400); }
  const current = String((body && body.current) || '');
  const password = String((body && body.password) || '');
  const signOutOthers = !!(body && body.signOutOthers === true);
  if (current.length > PASSWORD_MAX || password.length > PASSWORD_MAX) return json({ error: 'weak', reason: 'long' }, 400);

  const tooMany = await limitCheck(request, env, 'password');
  if (tooMany) return tooMany;

  let acc;
  try {
    acc = await env.DB.prepare('SELECT id, email, business, salt, hash FROM accounts WHERE id = ?').bind(sess.aid).first();
  } catch (_) { return json({ error: 'unavailable' }, 503); }
  if (!acc) return json({ error: 'auth' }, 401);

  if (!(await verifyPassword(current, acc.salt, acc.hash))) {
    if (!await limitFail(request, env, 'password')) return rateLimitUnavailable();
    return json({ error: 'wrong-current' }, 400);
  }
  const problem = passwordProblem(password, { email: acc.email, business: acc.business });
  if (problem) return json({ error: 'weak', reason: problem }, 400);
  if (password === current) return json({ error: 'same' }, 400);

  const { salt, hash } = await hashPassword(password);
  let epoch;
  try {
    const sql = signOutOthers
      ? 'UPDATE accounts SET salt = ?, hash = ?, session_epoch = COALESCE(session_epoch, 0) + 1 WHERE id = ? RETURNING session_epoch'
      : 'UPDATE accounts SET salt = ?, hash = ? WHERE id = ? RETURNING session_epoch';
    const r = await env.DB.prepare(sql).bind(salt, hash, acc.id).first();
    if (!r) return json({ error: 'update-failed' }, 500);
    epoch = Math.max(0, Math.round(Number(r.session_epoch) || 0));
  } catch (_) { return json({ error: 'update-failed' }, 500); }

  const now = Date.now();
  try {
    await env.DB.prepare('UPDATE reset_tokens SET used_ts = ? WHERE account_id = ? AND used_ts IS NULL').bind(now, acc.id).run();
  } catch (_) { console.error('[password] could not spend open reset links for an account'); }
  try {
    await env.DB.prepare(
      `INSERT INTO account_audit (account_id, merchant, action, prev, next, reason, actor, actor_id, detail, ts)
       VALUES (?,?,?,?,?,?,?,?,?,?)`
    ).bind(acc.id, '', 'password', '', '', '', 'client', '', JSON.stringify({ signOutOthers }), now).run();
  } catch (_) { console.error('[password] could not write the audit row'); }
  await limitClear(request, env, 'password');

  /* Même sid : cet appareil reste la même session, seule l'époque a pu bouger. */
  const token = await makeSession(acc.id, env.AUTH_SECRET, epoch, sess.sid);
  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Set-Cookie': sessionCookie(token) },
  });
}
