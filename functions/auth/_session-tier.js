/* ── LE PALIER D'UNE SESSION · qui a déverrouillé ce tableau de bord ──────────
 *
 * La session du compte (kiwi_sess) est celle du patron : elle reste ouverte sur
 * l'appareil du comptoir, et la porte du tableau de bord (un code à 4 chiffres)
 * n'était qu'un écran. Un gérant ou une réceptionniste qui déverrouillait avec
 * SON code recevait une vue réduite, mais le serveur répondait à cet appareil
 * comme au patron : chiffre d'affaires, paie, codes de toute l'équipe, clés.
 *
 * Désormais le code prouvé (POST /api/pin/verify, ou Face ID via /api/pin/face)
 * inscrit côté serveur le PALIER de cette session (son sid) :
 *     owner > manager > reception
 * et les routes du patron le lisent. Le palier vit en base, pas dans un cookie :
 * effacer ses cookies ne rend pas le palier du patron, cela déconnecte.
 *
 * Lecture :
 *   · pas de session            → rien à restreindre (caisse appairée, opérateur,
 *                                 employé : chacun a ses propres règles) ;
 *   · pas de ligne pour ce sid  → 'owner' : un appareil d'avant ce palier, ou un
 *                                 compte sans code, garde exactement son accès ;
 *   · table absente             → 'owner' (base pas encore migrée : on retombe sur
 *                                 le comportement d'avant au lieu de couper tout le
 *                                 monde au déploiement, comme session_revocations) ;
 *   · toute autre erreur        → indisponible : une route du patron refuse.
 *
 * Ce que le palier ne fait PAS : il ne remplace aucune preuve existante (code de
 * responsable d'un remboursement, caisse appairée, opérateur). Ce qu'une caisse
 * appairée lit déjà (TILL_PATHS du middleware) n'est pas restreint ici : le
 * comptoir le lit de toute façon. */
import { readSession, readCookie, SESS_COOKIE, json } from './_lib.js';
import { isMissingTable } from '../api/print/_relay.js';
import { routePermission, sessionPerson, decide, askedMerchant, permissionDenied } from '../api/_permissions.js';
import { sessionLockState } from './_dashboard-lock.js';

/* 'locked' : le tableau de bord de cette session attend son code
 * (functions/auth/_dashboard-lock.js). Sous tous les paliers : rien ne s'ouvre. */
const RANK = { locked: 0, reception: 1, manager: 2, owner: 3 };
const SID_RE = /^[0-9a-f]{32}$/;

export function tierRank(tier) { return RANK[tier] || 0; }

/* Le palier d'un rôle prouvé. Toute autre valeur n'ouvre rien. */
export function tierForAccess(access) {
  return access === 'owner' || access === 'manager' || access === 'reception' ? access : '';
}

async function sessionOf(request, env) {
  if (!env || !env.AUTH_SECRET) return null;
  try {
    const sess = await readSession(readCookie(request, SESS_COOKIE), env.AUTH_SECRET);
    return sess && sess.aid && SID_RE.test(String(sess.sid || '')) ? sess : null;
  } catch (_) { return null; }
}

/* { tier: 'owner'|'manager'|'reception'|'locked'|null, unavailable? } · null = pas de session. */
export async function sessionTier(request, env) {
  const sess = await sessionOf(request, env);
  if (!sess) return { tier: null };
  const lock = await sessionLockState(env, sess);
  if (lock.unavailable) return { tier: null, unavailable: true };
  if (lock.locked) return { tier: 'locked', staffId: '' };
  try {
    const row = await env.DB.prepare('SELECT tier, staff_id FROM session_tiers WHERE sid = ? AND account_id = ?')
      .bind(sess.sid, String(sess.aid)).first();
    const tier = row && tierForAccess(String(row.tier || ''));
    /* staffId : la fiche dont le code a ouvert ce palier (jamais le code), pour signer un geste. */
    return { tier: tier || 'owner', staffId: tier && row.staff_id ? String(row.staff_id) : '' };
  } catch (e) {
    if (isMissingTable(e)) return { tier: 'owner' };
    return { tier: null, unavailable: true };
  }
}

/* Le palier qu'un code a PROUVÉ sur ce sid, verrou ou pas : la ligne seule.
 * { tier: 'owner'|'manager'|'reception'|'' } ('' = aucun code tapé ici), ou
 * { unavailable }. Face ID ne rouvre jamais au-dessus (functions/api/pin/face.js). */
export async function provenTier(request, env) {
  const sess = await sessionOf(request, env);
  if (!sess) return { tier: '' };
  try {
    const row = await env.DB.prepare('SELECT tier FROM session_tiers WHERE sid = ? AND account_id = ?')
      .bind(sess.sid, String(sess.aid)).first();
    return { tier: (row && tierForAccess(String(row.tier || ''))) || '' };
  } catch (e) {
    return isMissingTable(e) ? { tier: '' } : { tier: '', unavailable: true };
  }
}

/* Vrai quand la session (s'il y en a une) atteint ce palier. Sans session : vrai,
 * l'appelant juge avec ses propres preuves. Base indisponible : faux. */
export async function sessionTierAtLeast(request, env, need) {
  const st = await sessionTier(request, env);
  if (st.unavailable) return false;
  if (!st.tier) return true;
  return tierRank(st.tier) >= tierRank(need);
}

/* Inscrit le palier que le code vient de prouver sur cet appareil. Au mieux :
 * une base pas migrée ne doit pas empêcher d'ouvrir le tableau de bord. */
export async function recordSessionTier(request, env, access, staffId) {
  const tier = tierForAccess(access);
  const sess = await sessionOf(request, env);
  if (!tier || !sess || !env.DB) return false;
  const now = Date.now();
  try {
    await env.DB.prepare(
      `INSERT INTO session_tiers (sid, account_id, tier, staff_id, updated_ts) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(sid) DO UPDATE SET account_id = excluded.account_id, tier = excluded.tier,
         staff_id = excluded.staff_id, updated_ts = excluded.updated_ts`
    ).bind(sess.sid, String(sess.aid), tier, String(staffId || '').slice(0, 80), now).run();
  } catch (_) { return false; }
  /* Pas de ménage à l'âge : une session renouvelée garde son sid indéfiniment, et
   * une ligne effacée rendrait le palier du patron à un comptoir resté ouvert. */
  return true;
}

/* Face ID garde ou baisse le palier de cette session, jamais il ne le relève : sa
 * marque vaut pour tout le compte et n'est liée à aucun appareil, donc qui en
 * copie une ne doit rien gagner. Remonter (réception → patron) demande un code. */
export async function lowerSessionTier(request, env, access) {
  const tier = tierForAccess(access);
  if (!tier) return false;
  const st = await sessionTier(request, env);
  if (st.unavailable || !st.tier || tierRank(tier) >= tierRank(st.tier)) return false;
  return recordSessionTier(request, env, tier, '');
}

/* ── LES ROUTES DU PATRON ─────────────────────────────────────────────────────
 * Palier minimal par route, pour une requête portée par la session du compte.
 * Calqué sur ce que chaque vue montre (dashboard-shell.css, reception-view.js) :
 *   manager  · le chiffre d'affaires, l'IA, les canaux, l'appairage retiré,
 *              les rapports d'économat, le briefing du matin ;
 *   owner    · les marges, la paie en montants, le mois comptable, les clés
 *              (connecteur, canal, comptable), l'annuaire, l'onboarding, la
 *              suppression du compte, Shopify.
 * Ce qui n'est pas listé garde ses règles d'aujourd'hui. */
const MIN_TIER = new Map([
  ['/api/sales-summary', 'manager'],
  ['/api/loyalty-stats', 'manager'],
  ['/api/notifications', 'manager'],
  ['/api/whats-new', 'owner'],        // la vidéo « Nouveautés » : le patron seul
  ['/api/search', 'manager'],
  ['/api/reports', 'manager'],       // coûts et marges : le patron seul, tranché dans la route
  ['/api/invoices', 'manager'],
  ['/api/hotel/performance', 'manager'],
  ['/api/hotel/channels', 'manager'],
  ['/api/inventory/hotel-reports', 'manager'],
  ['/api/pair/revoke', 'manager'],
  ['/api/pair/devices', 'manager'],  // retirer une caisse par sa fiche, comme /api/pair/revoke (CodeRabbit #53)
  ['/api/order/activity', 'manager'],  // annulations et remboursements avec montants (#48)
  ['/api/catalog/batch', 'manager'],   // la carte en masse, prix compris (#28)
  ['/api/pair/create', 'manager'],   // une caisse appairée lit les documents de gestion
  ['/api/push/morning', 'manager'],
  ['/api/foodcost', 'owner'],
  ['/api/cost-variance', 'owner'],    // les mêmes marges que /api/foodcost (#29)
  ['/api/pay-statements', 'owner'],
  ['/api/commissions', 'owner'],      // commissions vendeurs : des montants de paie
  ['/api/month-report', 'owner'],
  ['/api/comptable/access', 'owner'],
  ['/api/agent/keys', 'owner'],
  ['/api/channel/keys', 'owner'],
  ['/api/directory/listing', 'owner'],
  ['/api/account/deletion-request', 'owner'],
  ['/api/account/onboarding-draft', 'owner'],
  ['/api/shopify/connect', 'owner'],
  ['/api/shopify/connect-direct', 'owner'],
]);

/* Le chemin est ramené à une seule forme avant la lecture de la carte : une barre
 * finale, une barre doublée, un caractère encodé ou des majuscules ne doivent pas
 * faire passer une route du patron à côté de son palier. */
export function routeMinTier(rawPath) {
  let path = String(rawPath || '');
  try { path = new URL(decodeURIComponent(path).replace(/\/{2,}/g, '/'), 'https://kiwi.invalid').pathname; } catch (_) {}
  path = path.toLowerCase().replace(/\/+$/, '');
  if (MIN_TIER.has(path)) return MIN_TIER.get(path);
  /* L'IA coûte et lit les livres : gérant au moins. */
  if (path === '/api/ai' || path.indexOf('/api/ai/') === 0) return 'manager';
  return '';
}

/* Appelée par le middleware pour une requête /api que la session du compte vient
 * de faire passer. null = continuer ; sinon la réponse de refus. */
/* Les droits par personne passent AVANT le palier (functions/api/_permissions.js
 * › ROUTE_PERMS) : pour une session déverrouillée par le code d'une personne
 * retrouvée, dans une boutique dont le patron a configuré les droits, c'est
 * son droit qui ouvre ou ferme la route. Sinon : undefined, le palier décide. */
async function permissionBlock(request, env, path) {
  let clean = String(path || '');
  try { clean = new URL(decodeURIComponent(clean).replace(/\/{2,}/g, '/'), 'https://kiwi.invalid').pathname; } catch (_) {}
  const perm = routePermission(clean.toLowerCase().replace(/\/+$/, ''), request.method);
  if (!perm) return undefined;
  const who = await sessionPerson(request, env);
  if (!who || who.owner) return undefined;
  if (who.unavailable) return json({ error: 'tier-unavailable' }, 503);
  if (!who.staff) return undefined;
  /* Toujours la boutique de la personne, lue en base. Un merchant nommé par la
     requête (adresse ou corps) qui n'est pas le sien est un refus, jamais un
     repli sur la règle d'avant : nommer une boutique sans configuration ne
     doit rien ouvrir. Les routes relisent le corps elles-mêmes (sessionGuard). */
  const store = who.staff.merchant;
  let asked = askedMerchant(request);
  if (!asked && request.method !== 'GET' && request.method !== 'HEAD') {
    try { const b = await request.clone().json(); asked = String((b && b.merchant) || '').slice(0, 64); } catch (_) { asked = ''; }
  }
  if (!store || (asked && asked !== store)) return permissionDenied(perm);
  const ruling = await decide(env, store, who.staff, perm, false);
  if (ruling.unavailable) return json({ error: 'permissions-unavailable' }, 503);
  if (!ruling.configured) return undefined;   // SA boutique n'a rien configuré : le palier décide
  return ruling.ok ? null : permissionDenied(perm);
}

export async function tierBlock(request, env, path) {
  const ruled = await permissionBlock(request, env, path);
  if (ruled !== undefined) return ruled;
  const need = routeMinTier(path);
  if (!need) return null;
  const st = await sessionTier(request, env);
  if (st.unavailable) return json({ error: 'tier-unavailable' }, 503);
  if (!st.tier || tierRank(st.tier) >= tierRank(need)) return null;
  return json({ error: 'tier', need, tier: st.tier }, 403);
}
