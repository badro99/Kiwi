/* ── LE VERROU DU TABLEAU DE BORD, TENU PAR LE SERVEUR ────────────────────────
 *
 * La porte à quatre chiffres du tableau de bord n'était qu'un écran (constat du
 * 18 nov. 2026) : une session où personne n'avait tapé de code se lisait comme
 * le patron, et recharger la page (l'inactivité recharge, assets/idle-lock.js)
 * reverrouillait l'écran sans rien dire au serveur. Une API tapée dans la barre
 * d'adresse du comptoir rendait le chiffre d'affaires, la paie, les marges.
 *
 * Désormais :
 *   · chaque CHARGEMENT du tableau de bord verrouille la session (son sid), au
 *     middleware, avant de servir la page. L'app native (dont la page est
 *     embarquée et ne passe pas le middleware) le demande elle-même : POST
 *     /api/pin/lock ;
 *   · verrouillée, la session n'obtient que la porte (LOCK_OPEN) et ce que le
 *     comptoir lit déjà (TILL_PATHS du middleware et COUNTER_PATHS ci-dessous :
 *     une caisse ouverte sur la session du patron, au même comptoir, continue de
 *     vendre). Tout le reste répond 423 { error: 'locked' }, et le tableau de bord
 *     rejoue ces requêtes une fois le code tapé (assets/dashboard-startup-gate.js) ;
 *   · un code prouvé (/api/pin/verify) rouvre, au palier de ce code ; Face ID
 *     (/api/pin/face) rouvre au plus au palier qu'un code a prouvé sur CE sid ;
 *   · un compte qui n'a encore aucun code n'est pas touché (il doit pouvoir
 *     atteindre son installation), et s'il perd tous ses codes, la porte le
 *     laisse repartir (pin/verify « configured: false »).
 * Une base sans la table session_locks garde le comportement d'avant.
 * tools/dashboard-lock-test.mjs tient tout cela. */
import { readSession, readCookie, SESS_COOKIE, accountSlug, slugClaimedByOther } from './_lib.js';
import { isMissingTable } from '../api/print/_relay.js';

const SID_RE = /^[0-9a-f]{32}$/;

/* Les pages dont le chargement verrouille. */
export const DASHBOARD_PAGES = new Set(['/dashboard', '/dashboard.html']);

/* La porte elle-même : ce qu'il faut pour se déverrouiller, savoir qui on est,
 * ou reverrouiller. /auth/logout n'est pas une API : il passe toujours. */
export const LOCK_OPEN = new Set(['/api/pin/verify', '/api/pin/face', '/api/pin/lock', '/api/me']);

/* Les routes que la caisse appelle hors de TILL_PATHS (sa page, la cuisine, les
 * verticaux du REGISTRY de assets/pos-dispatch.js). Chaque handler les juge
 * lui-même ; une session verrouillée y garde le palier « locked », donc rien de
 * ce qu'un palier gérant ou patron ouvre (commissions, notifications…).
 * tools/dashboard-lock-test.mjs scanne la caisse : une route qu'elle appelle et
 * qui répondrait 423 fait échouer le test. */
export const COUNTER_PATHS = new Set([
  '/api/approvals', '/api/commissions', '/api/notifications', '/api/media', '/api/admin/roster',
  '/api/ozon/account', '/api/ozon/cities', '/api/ozon/exchange', '/api/ozon/notes', '/api/ozon/parcels',
  '/api/sale/method', '/api/sellers', '/api/shop/decide', '/api/shop/orders', '/api/stock-transfers',
  '/api/stock/lookup', '/api/till-payees', '/api/wallet/till-token', '/api/wallet/enroll',
  '/api/hotel/stays', '/api/hotel/stay-payments', '/api/hotel/tourist-tax',
]);

/* Une session verrouillée peut-elle atteindre ce chemin ? Comparaison EXACTE :
 * une variante (barre finale, majuscules) d'un chemin ouvert reste fermée. */
export function lockedMayPass(path, tillPaths) {
  return LOCK_OPEN.has(path) || COUNTER_PATHS.has(path) || !!(tillPaths && tillPaths.has(path));
}

function sidOf(sess) {
  return sess && sess.aid && SID_RE.test(String(sess.sid || '')) ? String(sess.sid) : '';
}

export async function readAccountSession(request, env) {
  if (!env || !env.AUTH_SECRET) return null;
  try { return await readSession(readCookie(request, SESS_COOKIE), env.AUTH_SECRET); } catch (_) { return null; }
}

/* { locked } | { locked: false, unavailable: true }. Table absente : pas verrouillé. */
export async function sessionLockState(env, sess) {
  const sid = sidOf(sess);
  if (!sid || !env || !env.DB) return { locked: false, unavailable: false };
  try {
    const row = await env.DB.prepare('SELECT 1 AS n FROM session_locks WHERE sid = ? AND account_id = ?')
      .bind(sid, String(sess.aid)).first();
    return { locked: !!row, unavailable: false };
  } catch (e) {
    if (isMissingTable(e)) return { locked: false, unavailable: false };
    return { locked: false, unavailable: true };
  }
}

/* Ce compte verrouille-t-il son tableau de bord ? Oui quand il a AU MOINS UN
 * code, de n'importe quel rôle, dans une boutique INSTALLÉE. Même périmètre que
 * verifyAccountPin (functions/auth/_lib.js). Une boutique encore « pending » et
 * sans type est une installation interrompue : /api/me la dit non installée
 * (onboarded: false) et l'assistant d'installation s'ouvre par-dessus l'écran
 * de code (assets/onboarding.js) ; la verrouiller enfermerait l'assistant (ses
 * écritures en 423). Inconnu ou panne : oui (une porte fermée vaut mieux qu'une
 * porte ouverte par une base qui tousse). */
export async function accountHasCodes(env, aid) {
  let accSlug = '';
  try {
    const acc = await env.DB.prepare('SELECT business FROM accounts WHERE id = ?').bind(aid).first();
    if (acc && acc.business) accSlug = await accountSlug(env, acc.business, aid);
    if (accSlug && await slugClaimedByOther(env, accSlug, aid)) accSlug = '';
  } catch (_) { accSlug = ''; }
  try {
    const any = await env.DB.prepare(
      `SELECT 1 AS n FROM staff_pins p LEFT JOIN merchant_config c ON c.merchant = p.merchant
        WHERE (c.account_id = ? OR p.merchant = ?)
          AND NOT (COALESCE(c.status, '') = 'pending' AND TRIM(COALESCE(c.type, '')) = '') LIMIT 1`
    ).bind(String(aid), accSlug).first();
    return !!any;
  } catch (_) {
    try {
      return !!(await env.DB.prepare('SELECT 1 AS n FROM staff_pins WHERE merchant = ? LIMIT 1').bind(accSlug).first());
    } catch (__) { return true; }
  }
}

/* Verrouille cette session, si le compte a un code. Au mieux : une base qui ne
 * répond pas ne doit pas empêcher la page de se charger. Vrai si verrouillée. */
export async function lockSession(env, sess) {
  const sid = sidOf(sess);
  if (!sid || !env || !env.DB) return false;
  if (!(await accountHasCodes(env, sess.aid))) return false;
  try {
    await env.DB.prepare(
      `INSERT INTO session_locks (sid, account_id, locked_ts) VALUES (?, ?, ?)
       ON CONFLICT(sid) DO UPDATE SET account_id = excluded.account_id, locked_ts = excluded.locked_ts`
    ).bind(sid, String(sess.aid), Date.now()).run();
    return true;
  } catch (_) { return false; }
}

/* Rouvre cette session. Vrai quand elle n'est plus verrouillée (table absente
 * comprise) ; faux quand la base n'a pas pu l'écrire. */
export async function unlockSession(request, env) {
  const sess = await readAccountSession(request, env);
  const sid = sidOf(sess);
  if (!sid || !env.DB) return false;
  try {
    await env.DB.prepare('DELETE FROM session_locks WHERE sid = ? AND account_id = ?').bind(sid, String(sess.aid)).run();
    return true;
  } catch (e) { return isMissingTable(e); }
}

/* La même requête, sans le cookie de session : une session verrouillée ne suit
 * pas un opérateur dans sa console (les handlers le liraient avant lui). */
export function withoutSession(request) {
  const cookie = request.headers.get('Cookie') || '';
  const kept = cookie.split(';').map((c) => c.trim()).filter((c) => c && c.split('=')[0].trim() !== SESS_COOKIE).join('; ');
  const headers = new Headers(request.headers);
  if (kept) headers.set('Cookie', kept); else headers.delete('Cookie');
  return new Request(request, { headers });
}

export function lockedResponse() {
  return new Response(JSON.stringify({ error: 'locked' }), {
    status: 423,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}
