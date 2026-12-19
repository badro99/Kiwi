/* La console opérateur demande le code à chaque entrée (19 déc. 2026).
 *
 * Le cookie opérateur vivait 30 jours (12 h depuis) : sur un navigateur où le code avait été tapé une
 * fois, ouvrir https://kiwi-os.com/kiwi-admin montrait tout à qui tenait l'ordinateur.
 * Le bon code donne maintenant, EN PLUS du cookie, un laissez-passer que la page garde
 * pour son seul onglet (sessionStorage, assets/admin-api.js) et joint à chaque lecture :
 *   · sans cookie opérateur, les pages de la console ne sont pas servies : à leur place,
 *     l'écran de code et rien d'autre, même à un commerçant connecté ;
 *   · sans laissez-passer valide, /api/admin répond 403, cookie ou pas.
 * Il est signé, porte l'opérateur et son échéance, et ne vaut rien sans le cookie du même
 * opérateur. Seule exception : /api/admin/roster, que le tableau de bord appelle en vue
 * opérateur ; il écrit l'équipe d'un commerce et ne rend jamais un code.
 * tools/console-pass-test.mjs. */
import { hmacHex, json, namedOperatorId, timingSafeEqualHex } from './_lib.js';

export const CONSOLE_PASS_HEADER = 'X-Kiwi-Console';
export const CONSOLE_PASS_MS = 12 * 3600 * 1000;
const PAGE = /^\/kiwi-(?:admin|admin-followups|health)(?:\.html)?\/?$/i;
const API = /^\/api\/admin(?:\/|$)/i;
const OPEN_API = new Set(['/api/admin/roster']);
const sign = (secret, body) => hmacHex(secret, 'kiwi-console-pass-v1:' + body);

export async function mintConsolePass(secret, opId, now = Date.now()) {
  const body = encodeURIComponent(String(opId)) + '.' + (now + CONSOLE_PASS_MS);
  return body + '.' + await sign(secret, body);
}
export async function consolePassValid(secret, opId, pass, now = Date.now()) {
  const m = /^([^.]+)\.(\d{13})\.([0-9a-f]{64})$/.exec(String(pass || ''));
  if (!m || !opId || m[1] !== encodeURIComponent(String(opId)) || Number(m[2]) <= now) return false;
  return timingSafeEqualHex(m[3], await sign(secret, m[1] + '.' + m[2]));
}

/* → une réponse qui arrête la requête, ou null. */
export async function consoleDoor(request, env, rawPath) {
  let path = rawPath; try { path = decodeURIComponent(rawPath); } catch (_) {}
  const page = PAGE.test(path) && (request.method === 'GET' || request.method === 'HEAD');
  if (!page && (!API.test(path) || OPEN_API.has(path))) return null;
  const opId = await namedOperatorId(request, env);
  if (page) return opId ? null : doorPage();
  if (!opId) return null;   // pas opérateur : la porte habituelle refuse
  return await consolePassValid(env.AUTH_SECRET, opId, request.headers.get(CONSOLE_PASS_HEADER)) ? null : json({ error: 'forbidden', why: 'console-locked' }, 403);
}

function doorPage() {
  return new Response('<!doctype html><html lang="fr" data-operator-door><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">'
    + '<meta name="robots" content="noindex, nofollow"><title>Kiwi</title><link href="https://fonts.googleapis.com/css2?family=Inter+Tight:wght@400;500;600;700&display=swap" rel="stylesheet"><style>body{margin:0;min-height:100vh;background:#0A0F0D}</style></head>'
    + '<body><script src="/assets/operator-access.js?door=1"></script></body></html>',
  { status: 401, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}
