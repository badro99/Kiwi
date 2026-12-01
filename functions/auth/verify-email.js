/* /auth/verify-email · confirmer l'adresse du propriétaire (functions/auth/_email-verify.js).
 *
 *   GET  ?t=<lien>  → ouvert depuis l'e-mail, sans session : confirme et renvoie au
 *                     tableau de bord (?email=verified, ou ?email=expired pour un
 *                     lien périmé, faux ou visant une ancienne adresse ; même réponse
 *                     pour les trois, rien n'apprend qu'un compte existe).
 *   POST            → « Renvoyer le lien », depuis la session du propriétaire :
 *                     { ok, verified } ou { ok, sent, mail, wait }.
 * Le limiteur compte chaque essai (lien ouvert ou renvoi demandé), huit par
 * quart d'heure par adresse IP, comme « mot de passe oublié ». */
import { json, activeAccountSession, limitCheck, limitFail, rateLimitUnavailable } from './_lib.js';
import { verifyTokenAccount, checkVerifyToken, markVerified, readEmailState, isVerified, sendVerifyMail } from './_email-verify.js';

const back = (request, state) => new Response(null, {
  status: 302,
  headers: { Location: new URL('/dashboard.html?email=' + state, request.url).toString(), 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' },
});

export async function onRequestGet(context) {
  const { request, env } = context;
  if (!env.DB || !env.AUTH_SECRET) return json({ error: 'not-configured' }, 503);
  const blocked = await limitCheck(request, env, 'verify-email');
  if (blocked) return blocked;
  const token = new URL(request.url).searchParams.get('t') || '';
  const head = verifyTokenAccount(token);
  let acc = null;
  if (head) {
    try { acc = await env.DB.prepare('SELECT id, email, status FROM accounts WHERE id = ?').bind(head.accountId).first(); } catch (_) { return json({ error: 'unavailable' }, 503); }
  }
  if (!acc || (acc.status && acc.status !== 'active') || !await checkVerifyToken(env.AUTH_SECRET, token, acc.email)) {
    if (!await limitFail(request, env, 'verify-email')) return rateLimitUnavailable();
    return back(request, 'expired');
  }
  try { await markVerified(env, acc.id, acc.email); } catch (_) { return json({ error: 'unavailable' }, 503); }
  return back(request, 'verified');
}

export async function onRequestPost(context) {
  const { request, env } = context;
  if (!env.DB || !env.AUTH_SECRET) return json({ error: 'not-configured' }, 503);
  const sess = await activeAccountSession(request, env);
  if (!sess || !sess.aid) return json({ error: 'unauthenticated' }, 401);
  const blocked = await limitCheck(request, env, 'verify-email');
  if (blocked) return blocked;
  let acc;
  try { acc = await env.DB.prepare('SELECT id, email, name, business FROM accounts WHERE id = ?').bind(sess.aid).first(); } catch (_) { return json({ error: 'unavailable' }, 503); }
  if (!acc) return json({ error: 'unauthenticated' }, 401);
  if (isVerified(await readEmailState(env, acc.id), acc.email)) return json({ ok: true, verified: true });
  if (!await limitFail(request, env, 'verify-email')) return rateLimitUnavailable();
  const sent = await sendVerifyMail(env, new URL(request.url).origin, acc);
  return json({ ok: true, verified: false, sent: !!sent.ok, wait: sent.reason === 'wait', mail: !!env.MAIL_WEBHOOK });
}
