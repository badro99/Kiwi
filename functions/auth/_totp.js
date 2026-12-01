/* Vérification en deux étapes du compte : un code d'application (TOTP,
 * RFC 6238 : HMAC-SHA1, 30 s, 6 chiffres), avec dix codes de secours.
 *
 * Zéro coût : WebCrypto suffit, pas de SMS, pas de service tiers. Le secret
 * est scellé en base (AES-GCM, clé dérivée de AUTH_SECRET sous son propre
 * libellé) ; les codes de secours ne sont gardés qu'en HMAC.
 *
 * Un code sert une fois : la base retient le dernier pas de 30 s accepté
 * (last_step) et la mise à jour est conditionnelle, donc deux requêtes qui
 * présentent le même code ne passent pas toutes les deux. Un code de secours
 * est retiré de la liste par une mise à jour conditionnelle elle aussi.
 *
 * Avant la migration de prod (table account_totp absente), personne n'a pu
 * activer le second facteur : readTotp() rend null pour « pas de table » et
 * l'activation répond indisponible. Toute AUTRE erreur de lecture remonte,
 * pour que la connexion réponde 503 au lieu de sauter le second facteur.
 * tools/account-totp-test.mjs */
import { hmacHex } from './_lib.js';

const enc = new TextEncoder(), dec = new TextDecoder();
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export const TOTP_STEP_MS = 30000;
export const RECOVERY_COUNT = 10;

export function base32Encode(bytes) {
  let bits = 0, value = 0, out = '';
  for (const b of bytes) {
    value = (value << 8) | b; bits += 8;
    while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}
export function base32Decode(text) {
  const clean = String(text || '').toUpperCase().replace(/[\s=-]/g, '');
  let bits = 0, value = 0;
  const out = [];
  for (const ch of clean) {
    const i = B32.indexOf(ch);
    if (i < 0) throw new Error('totp-base32');
    value = (value << 5) | i; bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return new Uint8Array(out);
}

export async function totpCode(keyBytes, step) {
  const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const msg = new Uint8Array(8);
  let s = Math.floor(step);
  for (let i = 7; i >= 0; i--) { msg[i] = s & 255; s = Math.floor(s / 256); }
  const h = new Uint8Array(await crypto.subtle.sign('HMAC', key, msg));
  const o = h[h.length - 1] & 15;
  const n = ((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 1000000).padStart(6, '0');
}

/* Le pas accepté (> lastStep), ou 0. Une minute de dérive tolérée de part et
   d'autre : le pas courant, celui d'avant, celui d'après. */
export async function matchTotp(keyBytes, code, nowMs, lastStep = 0) {
  const c = String(code || '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(c)) return 0;
  const step = Math.floor(nowMs / TOTP_STEP_MS);
  for (const s of [step, step - 1, step + 1]) {
    if (s > lastStep && await totpCode(keyBytes, s) === c) return s;
  }
  return 0;
}

async function sealKey(secret) {
  if (!secret || String(secret).length < 24) throw new Error('totp-key-missing');
  const raw = await crypto.subtle.digest('SHA-256', enc.encode('kiwi-totp-seal-v1\0' + String(secret)));
  return crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}
const b64 = (bytes) => btoa(String.fromCharCode(...bytes));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export async function sealSecret(b32, authSecret) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const body = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await sealKey(authSecret), enc.encode(String(b32)));
  return `v1.${b64(iv)}.${b64(new Uint8Array(body))}`;
}
export async function openSecret(sealed, authSecret) {
  const p = String(sealed || '').split('.');
  if (p.length !== 3 || p[0] !== 'v1') throw new Error('totp-seal-format');
  return dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(p[1]) }, await sealKey(authSecret), unb64(p[2])));
}

export function newSecret() { return base32Encode(crypto.getRandomValues(new Uint8Array(20))); }
/* Sans i, l, o, 0 ni 1 : un code recopié à la main ne se lit pas de travers. */
const RECOVERY_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
export function newRecoveryCodes() {
  return Array.from({ length: RECOVERY_COUNT }, () => {
    const s = Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => RECOVERY_ALPHABET[b % RECOVERY_ALPHABET.length]).join('');
    return s.slice(0, 5) + '-' + s.slice(5);
  });
}
const normRecovery = (code) => String(code || '').toLowerCase().replace(/[\s-]/g, '');
export function recoveryHash(authSecret, accountId, code) {
  return hmacHex(authSecret, 'kiwi-totp-recovery-v1:' + accountId + ':' + normRecovery(code));
}
export function otpauthUri(email, b32) {
  return `otpauth://totp/Kiwi:${encodeURIComponent(email)}?secret=${b32}&issuer=Kiwi&algorithm=SHA1&digits=6&period=30`;
}

const missingTable = (e) => /no such table:?\s*account_totp/i.test(String((e && e.message) || e));
/* null : pas de ligne, ou table pas encore créée. `{ missing:true }` dit lequel. */
export async function readTotp(env, accountId) {
  try {
    const row = await env.DB.prepare('SELECT account_id, secret, enabled_ts, last_step, recovery FROM account_totp WHERE account_id = ?').bind(accountId).first();
    return row || null;
  } catch (e) {
    if (missingTable(e)) return { missing: true };
    throw e;
  }
}
export const totpOn = (row) => !!(row && !row.missing && row.enabled_ts);

/* Le second facteur d'un compte actif : un code d'application ou un code de
   secours. Consomme ce qui a servi, de façon atomique. → true | false */
export async function useSecondFactor(env, accountId, row, code, nowMs = Date.now()) {
  if (!totpOn(row)) return false;
  const raw = String(code || '').trim();
  if (/^\d{6}$/.test(raw.replace(/\s/g, ''))) {
    let key;
    try { key = base32Decode(await openSecret(row.secret, env.AUTH_SECRET)); } catch (_) { return false; }
    const step = await matchTotp(key, raw, nowMs, Number(row.last_step) || 0);
    if (!step) return false;
    const r = await env.DB.prepare('UPDATE account_totp SET last_step = ? WHERE account_id = ? AND last_step < ?').bind(step, accountId, step).run();
    return Number(r && r.meta && r.meta.changes) === 1;
  }
  if (normRecovery(raw).length !== 10) return false;
  const h = await recoveryHash(env.AUTH_SECRET, accountId, raw);
  let list = [];
  try { list = JSON.parse(row.recovery || '[]'); } catch (_) { return false; }
  if (!Array.isArray(list) || !list.includes(h)) return false;
  const next = JSON.stringify(list.filter((x) => x !== h));
  const r = await env.DB.prepare('UPDATE account_totp SET recovery = ? WHERE account_id = ? AND recovery = ?').bind(next, accountId, row.recovery).run();
  return Number(r && r.meta && r.meta.changes) === 1;
}
