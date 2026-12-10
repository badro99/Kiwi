// POST /auth/login — verify credentials, start a session.
// Body JSON: { email, password, code? }. With two-step verification on, the right
// password alone answers 401 totp-required (no session); `code` is the app's six
// digits or a recovery code (functions/auth/_totp.js).
import { PASSWORD_MAX, verifyPassword, makeSession, sessionCookie, json, normEmail, limitCheck, limitFail, limitClear, targetKey, rateLimitUnavailable } from './_lib.js';
import { readTotp, totpOn, useSecondFactor } from './_totp.js';
import { crossSite } from './_cross-site.js';

export async function onRequestPost(context) {
  const { request, env } = context;
  const secret = env.AUTH_SECRET;
  if (!env.DB || !secret) return json({ error: 'not-configured' }, 503);
  if (crossSite(request)) return json({ error: 'cross-site' }, 403);   // functions/auth/_cross-site.js

  let body;
  try { body = await request.json(); } catch (_) { return json({ error: 'bad-json' }, 400); }
  const email = normEmail(body.email);
  const password = String(body.password || '');

  // Reject hostile oversized inputs before a DB lookup or limiter storage read.
  // These are malformed bounds, not credential attempts.
  if (email.length > 254 || password.length > PASSWORD_MAX) {
    return json({ error: 'bad-creds' }, 401);
  }

  // Sans plafond, le mot de passe d'un commerçant se devine au script — et sa
  // boutique, ce sont ses ventes et ses clients. Compteur par IP, fenêtre de
  // 15 min ; une connexion réussie l'efface, donc un oubli honnête ne coûte rien.
  /* Le compteur était rattaché à l'IP SEULE, et `limitClear` supprimait la ligne
   * à chaque succès : quiconque possède un compte alternait sept essais contre
   * la victime et une connexion chez lui, indéfiniment depuis une seule adresse.
   * Deux compteurs désormais : celui de la SOURCE, qui ne s'efface jamais, et
   * celui de la CIBLE, que seule la réussite de CETTE adresse remet à zéro. */
  const blocked = await limitCheck(request, env, 'login');
  if (blocked) return blocked;

  const target = await targetKey(secret, 'login', email);
  const blockedTarget = target ? await limitCheck(request, env, 'login', target) : null;
  if (blockedTarget) return blockedTarget;
  const failBoth = async () => {
    const sourceOk = await limitFail(request, env, 'login');
    const targetOk = !target || await limitFail(request, env, 'login', target);
    return sourceOk && targetOk;
  };

  let row;
  try {
    row = await env.DB.prepare('SELECT id, salt, hash, session_epoch FROM accounts WHERE email = ?').bind(email).first();
  } catch (_) {
    return json({ error: 'auth-unavailable' }, 503);
  }
  // Verify even when the row is missing to avoid leaking which emails exist.
  const ok = row
    ? await verifyPassword(password, row.salt, row.hash)
    : await verifyPassword(password, '00', '00');
  if (!row || !ok) {
    if (!await failBoth()) return rateLimitUnavailable();
    return json({ error: 'bad-creds' }, 401);
  }
  /* Second facteur. Une lecture en panne répond 503 : jamais une connexion
     sans le code qu'un compte a demandé. */
  let totp;
  try { totp = await readTotp(env, row.id); } catch (_) { return json({ error: 'auth-unavailable' }, 503); }
  if (totpOn(totp)) {
    const code = String(body.code || '').slice(0, 40);
    if (!code.trim()) return json({ error: 'totp-required' }, 401);
    let passed = false;
    try { passed = await useSecondFactor(env, row.id, totp, code); } catch (_) { return json({ error: 'auth-unavailable' }, 503); }
    if (!passed) {
      if (!await failBoth()) return rateLimitUnavailable();
      return json({ error: 'bad-code' }, 401);
    }
  }
  // Seul le compteur de la CIBLE s'efface : celui de la source garde sa mémoire.
  if (target) await limitClear(request, env, 'login', target);

  const token = await makeSession(row.id, secret, row.session_epoch);
  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'Set-Cookie': sessionCookie(token),
    },
  });
}
