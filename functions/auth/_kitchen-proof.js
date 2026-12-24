/* ── L'ÉCRAN CUISINE A SA PROPRE PREUVE, PAS CELLE DE LA CAISSE ─────────────
 * Un écran cuisine s'appairait avec le même code que la caisse et recevait la
 * même preuve (`kiwi_till`). Une tablette posée au passe pouvait donc ouvrir la
 * caisse, encaisser, rembourser, lire le carnet clients : tout ce que la preuve
 * de caisse ouvre. Le code « Écran cuisine » (pairings.role = 'cuisine') donne
 * maintenant un cookie À PART, `kiwi_kds`, qu'aucune vérification de caisse ne
 * lit. Il n'ouvre que :
 *   - la page kiwi-cuisine ;
 *   - GET /api/config (le nom du commerce, ses réglages) ;
 *   - GET /api/order/queue en lecture cuisine, et POST /api/order/queue pour
 *     les seuls gestes du passe (KITCHEN_STATUSES, fireCourse, ackVoid) ;
 *   - GET /api/live/ticket, le laissez-passer d'une minute de la ligne directe
 *     de SON commerce, qui dit « une commande a bougé » et ne porte aucune donnée.
 * Ce cookie n'entre dans aucun autre handler : un oubli ici REFUSE, il n'ouvre
 * rien (tools/kitchen-proof-test.mjs tient la liste).
 *
 * Même révocation que la caisse : le millésime du commerçant (« Dépairer
 * tout ») et l'appareil (till_devices.revoked_ts) entrent dans la signature
 * ou sont relus à chaque requête. */
import { hmacHex, readCookie, tillEpoch, tillDeviceRevoked, DEVICE_ID } from './_lib.js';

export const KDS_COOKIE = 'kiwi_kds';
export const KDS_PAGES = new Set(['/kiwi-cuisine', '/kiwi-cuisine.html']);
export const KDS_PATHS = new Set(['/api/config', '/api/order/queue', '/api/live/ticket']);
/* Les seuls changements d'état qu'envoie le passe (kiwi-cuisine.html sendBump). */
export const KITCHEN_STATUSES = new Set(['cooking', 'ready', 'recall', 'served']);

function sameHex(a, b) {
  a = String(a || ''); b = String(b || '');
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function newKitchenDevice() {
  const a = new Uint8Array(18);
  crypto.getRandomValues(a);
  return 'kds-' + Array.from(a, (x) => x.toString(16).padStart(2, '0')).join('');
}

export async function kitchenToken(secret, merchant, epoch, deviceId) {
  const n = Math.max(0, Math.round(Number(epoch) || 0));
  const d = String(deviceId || '');
  if (!secret || !merchant || !DEVICE_ID.test(d)) return '';
  const sig = await hmacHex(secret, 'kiwi-kds-v1:' + String(merchant) + ':' + n + ':' + d);
  return n + '.' + d + '.' + sig;
}

export function kitchenCookie(value) {
  return `${KDS_COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${365 * 86400}`;
}
export function clearKitchenCookie() {
  return `${KDS_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}

/** { ok, deviceId } quand la requête prouve l'écran cuisine de `merchant`. */
export async function kitchenVerification(request, env, merchant) {
  const secret = env && env.AUTH_SECRET;
  if (!secret || !merchant) return { ok: false };
  const got = readCookie(request, KDS_COOKIE);
  if (!got) return { ok: false };
  const parts = String(got).split('.');
  if (parts.length !== 3 || !DEVICE_ID.test(parts[1])) return { ok: false };
  const epoch = await tillEpoch(env, merchant);
  if (!Number.isFinite(epoch)) return { ok: false, unavailable: true };
  if (!sameHex(got, await kitchenToken(secret, merchant, epoch, parts[1]))) return { ok: false };
  const revoked = await tillDeviceRevoked(env, merchant, parts[1]);
  if (revoked === null) return { ok: false, unavailable: true };
  return revoked ? { ok: false, revoked: true } : { ok: true, deviceId: parts[1] };
}

export async function isKitchenFor(request, env, merchant) {
  try { return (await kitchenVerification(request, env, merchant)).ok; } catch (_) { return false; }
}

/* Le corps d'un POST /api/order/queue que l'écran cuisine a le droit
 * d'envoyer : un seul geste du passe, et rien d'autre à côté. Un corps qui
 * porte en plus un encaissement, une création de bon ou une annulation de
 * ligne est refusé en entier, pas « nettoyé ». */
const KITCHEN_KEYS = new Set(['merchant', 'id', 'status', 'station', 'fireCourse', 'ackVoid']);
export function kitchenGesture(b) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) return false;
  if (Object.keys(b).some((k) => !KITCHEN_KEYS.has(k))) return false;
  const gestures = ['status', 'fireCourse', 'ackVoid'].filter((k) => b[k] != null);
  if (gestures.length !== 1) return false;
  if (b.status != null) return KITCHEN_STATUSES.has(String(b.status)) && typeof b.id === 'string';
  if (b.fireCourse != null) return typeof b.fireCourse === 'object' && b.id == null;
  return typeof b.ackVoid === 'object' && b.id == null;
}

/* La porte du site (functions/_middleware.js) : un écran cuisine appairé
 * passe sur la page cuisine et ses trois API, et nulle part ailleurs. */
export async function kitchenMayPass(request, env, path, store) {
  if (!store || !(KDS_PAGES.has(path) || KDS_PATHS.has(path))) return false;
  if (path !== '/api/order/queue' && request.method !== 'GET' && request.method !== 'HEAD') return false;
  if (!readCookie(request, KDS_COOKIE)) return false;
  return isKitchenFor(request, env, store);
}
