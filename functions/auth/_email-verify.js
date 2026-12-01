/* Kiwi · confirmer l'adresse e-mail du propriétaire (1er déc. 2026).
 *
 * Une adresse mal saisie à l'inscription passait inaperçue jusqu'au jour où le
 * commerçant demandait un nouveau mot de passe et ne recevait rien. Chaque
 * concurrent en libre-service confirme l'adresse ; Kiwi le fait maintenant,
 * sans jamais bloquer ni la caisse ni le tableau de bord.
 *
 * ── LE LIEN ─────────────────────────────────────────────────────────────────
 * Sans table : `payload.signature`, où payload = base64url({a: compte, x:
 * échéance}) et signature = HMAC(AUTH_SECRET, payload + l'adresse ACTUELLE du
 * compte). L'adresse n'apparaît jamais dans l'URL, et un lien envoyé à une
 * ancienne adresse cesse de valoir dès que l'adresse change. Sept jours ;
 * le rejouer ne fait rien de plus (la confirmation est idempotente).
 *
 * ── L'ÉTAT ──────────────────────────────────────────────────────────────────
 * Une ligne `store_docs` au nom du compte (feature « email-verified »), comme
 * « signup-plan » : aucune migration, et aucune route /api/store ne la sert
 * (elle n'est pas dans FEATURES). { email, verifiedTs, sentTs }.
 * tools/email-verify-test.mjs */

import { hmacHex, sendMail } from './_lib.js';

export const VERIFY_TTL_MS = 7 * 864e5;
export const VERIFY_RESEND_MS = 2 * 60e3;
export const VERIFY_FEATURE = 'email-verified';
const SUPPORT_WA = '+212 6 24 49 51 59';

const enc = new TextEncoder();
const b64url = (s) => btoa(String.fromCharCode(...enc.encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64url = (s) => new TextDecoder().decode(Uint8Array.from(atob(String(s).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)));
function sameHex(a, b) {
  a = String(a || ''); b = String(b || '');
  if (a.length !== b.length || !a.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
/* Le nom et le commerce sont saisis par qui s'inscrit, et l'adresse n'est pas
   encore confirmée : sans ce filtre, n'importe qui pouvait faire envoyer par Kiwi
   un lien ou un message de son choix à l'adresse d'un tiers. Une ligne, courte,
   sans caractère de contrôle ; un texte qui ressemble à un lien ou à une adresse
   n'est pas repris (la salutation reste neutre). */
export function mailSafe(s) {
  if (/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(String(s || ''))) return '';   // un vrai nom n'a pas de retour à la ligne
  const t = String(s || '').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!t || t.length > 40 || /[@<>\\/]|https?:|www\.|\b[a-z0-9-]+\.(?:[a-z]{2,})\b/i.test(t)) return '';
  return t;
}
const sign = (secret, payload, email) => hmacHex(secret, 'kiwi-verify-email-v1:' + payload + ':' + String(email || '').toLowerCase());

export async function makeVerifyToken(secret, accountId, email, now = Date.now()) {
  const payload = b64url(JSON.stringify({ a: String(accountId), x: now + VERIFY_TTL_MS }));
  return payload + '.' + await sign(secret, payload, email);
}

/* Le compte que nomme le lien, sans rien vérifier : l'appelant relit son adresse
   en base, puis appelle checkVerifyToken. Un lien malformé → null. */
export function verifyTokenAccount(token) {
  const s = String(token || ''), dot = s.indexOf('.');
  if (dot <= 0 || s.length > 600) return null;
  try {
    const p = JSON.parse(unb64url(s.slice(0, dot)));
    return p && typeof p.a === 'string' && p.a && Number.isFinite(+p.x) ? { accountId: p.a, exp: +p.x } : null;
  } catch (_) { return null; }
}
export async function checkVerifyToken(secret, token, email, now = Date.now()) {
  const head = verifyTokenAccount(token);
  if (!head || !email) return false;
  const s = String(token), dot = s.indexOf('.');
  if (!sameHex(s.slice(dot + 1), await sign(secret, s.slice(0, dot), email))) return false;
  return head.exp > now;
}

export async function readEmailState(env, accountId) {
  try {
    const row = await env.DB.prepare('SELECT data FROM store_docs WHERE merchant = ? AND feature = ?').bind(accountId, VERIFY_FEATURE).first();
    const d = row && row.data ? JSON.parse(row.data) : null;
    return d && typeof d === 'object' ? d : {};
  } catch (_) { return {}; }
}
async function writeEmailState(env, accountId, state) {
  await env.DB.prepare(
    `INSERT INTO store_docs (merchant, feature, data, rev, updated_ts) VALUES (?, ?, ?, 1, ?)
     ON CONFLICT(merchant, feature) DO UPDATE SET data = excluded.data, rev = store_docs.rev + 1, updated_ts = excluded.updated_ts`
  ).bind(accountId, VERIFY_FEATURE, JSON.stringify(state), Date.now()).run();
}
/* Confirmée = la dernière adresse confirmée est l'adresse actuelle. */
export function isVerified(state, email) {
  return !!(state && state.verifiedTs && String(state.email || '').toLowerCase() === String(email || '').toLowerCase());
}
export async function markVerified(env, accountId, email) {
  const state = await readEmailState(env, accountId);
  if (isVerified(state, email)) return state;
  const next = { ...state, email: String(email).toLowerCase(), verifiedTs: Date.now() };
  await writeEmailState(env, accountId, next);
  return next;
}

/* L'e-mail de bienvenue porte le lien et les trois premiers pas ; un renvoi ne
   porte que le lien. N'envoie rien sans sortie e-mail (MAIL_WEBHOOK). */
export async function sendVerifyMail(env, origin, acc, { welcome = false } = {}) {
  if (!env.MAIL_WEBHOOK || !acc || !acc.id || !acc.email) return { ok: false, reason: 'unconfigured' };
  const now = Date.now();
  const state = await readEmailState(env, acc.id);
  if (isVerified(state, acc.email)) return { ok: true, already: true };
  if (+state.sentTs && now - state.sentTs < VERIFY_RESEND_MS && String(state.sentTo || '') === acc.email.toLowerCase()) return { ok: false, reason: 'wait' };
  const link = origin + '/auth/verify-email?t=' + await makeVerifyToken(env.AUTH_SECRET, acc.id, acc.email, now);
  const who = mailSafe(acc.business) || 'votre commerce';
  const name = mailSafe(acc.name);
  const hello = name ? 'Bonjour ' + name + ',' : 'Bonjour,';
  const text = welcome
    ? hello + '\n\nBienvenue sur Kiwi. Votre compte pour ' + who + ' est prêt.\n\n'
      + 'Confirmez votre adresse e-mail en ouvrant ce lien (il sert si vous oubliez un jour votre mot de passe) :\n\n' + link + '\n\n'
      + 'Pour bien démarrer :\n'
      + '1. Ajoutez vos produits ou votre carte depuis le tableau de bord.\n'
      + '2. Appairez votre caisse (tablette, téléphone ou ordinateur) avec le code à 6 chiffres.\n'
      + '3. Faites une première vente : elle apparaît aussitôt dans le tableau de bord.\n\n'
      + 'Une question ? Écrivez-nous sur WhatsApp au ' + SUPPORT_WA + '.\n\n'
      + 'Le lien est valable sept jours. Si vous n’avez pas créé de compte Kiwi, ignorez ce message.\n\n·L’équipe Kiwi'
    : hello + '\n\nVoici le lien pour confirmer votre adresse e-mail Kiwi pour ' + who + ' :\n\n' + link + '\n\n'
      + 'Il est valable sept jours. Si vous n’avez rien demandé, ignorez ce message.\n\n·L’équipe Kiwi';
  const sent = await sendMail(env, { to: acc.email, subject: welcome ? 'Bienvenue sur Kiwi · confirmez votre e-mail' : 'Kiwi · confirmez votre adresse e-mail', text });
  if (sent.ok) { try { await writeEmailState(env, acc.id, { ...state, sentTs: now, sentTo: acc.email.toLowerCase() }); } catch (_) {} }
  return sent;
}
