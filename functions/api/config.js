import { pollMode } from './_poll-mode.js';
// GET /api/config?merchant=slug — the client apps' own config read.
//
// Returns { features, pins } for one merchant so the caisse/serveur/dashboard can
// (a) hide modules an operator toggled off and (b) name the staff on the roster.
// This is NOT operator-gated: any authenticated same-origin session reaches it
// (the site gate already stands in front of every request), and a merchant only
// ever reads its own slug. Absent config ⇒ empty, and every app falls back to its
// current hardcoded behavior — so this endpoint being missing (GitHub Pages,
// local static) changes nothing.
//
// THE ROSTER CARRIES NO CODES. `pins` used to ship the four-digit staff code
// itself, so every till, every dashboard and every browser extension on the shop
// floor held the credential that opens the money drawer — and kiwi-sw.js could
// bank it in the HTTP cache on the way past. Each row is now { name, role } only:
// enough to say WHO is on the roster, never enough to become them. Whether a code
// is correct is answered SERVER-SIDE and nowhere else — by three verifiers that all
// live in functions/auth/_lib.js, never in a route and never in the browser:
// verifyStaffPin (a till code, `{merchant, pin}` — reached by POST /api/pin/verify
// and by the manager override in POST /api/sale/cancel), verifyAccountPin (the
// account-wide dashboard lock, `{pin}` alone, also via /api/pin/verify) and
// findEmployeeCredential (the employee app's e-mail + code login, via POST
// /api/employee). Each one is rate-limited, tells the caller nothing but yes/no +
// the identity it proved, and never echoes a code back. Add a fourth entry point
// if you must, but add it BY CALLING one of those three — a comparison written
// inline in a route is a comparison nobody reviewed.
// Anything that needs to CHANGE a code goes through POST /api/config (write-only)
// or the operator console. Do not reintroduce `pin` into these projections; the
// SELECTs below are deliberately narrow and tools/config-pin-projection-test.mjs
// fails the build if a code finds its way back in.

import { validZone, DEFAULT_ZONE, DEFAULT_CUTOFF } from './_business-day.js';
import { endedStaff } from '../auth/_staff-codes.js';
import { withGuests } from '../auth/_shared-team.js';
import {
  json, activeAccountSession, slugMerchant, accountSlug, isOperator, isTillFor,
  employeeRoleOpensTill,
} from '../auth/_lib.js';
import { publishStaffCredentials, accountOwnerRole, codesToRedo } from './_staff-publication.js'; import { withExistingTeam } from './_wizard-keeps-team.js';
import { sessionTierAtLeast } from '../auth/_session-tier.js';
import { codeHolds } from './_permissions.js';
import { codeWriteRefusal } from './_access.js';
import { Countries, merchantCountry } from './_country.js';   // pays d'exploitation (owner, 24/11/2026)
import { subscriptionContract } from './_subscription-contract.js';
import { trialOf, readTrial, moroccoDay, startTrial } from './_trial.js';
import { watchConfig } from './_config-moved.js';

/* ── Ce qu'un établissement TOUT NEUF reçoit ────────────────────────────────
 * Quatre modules qui ne servent qu'à une partie des clients : un snack de quartier
 * n'a ni terminal de paiement à recenser, ni dossier de conformité, ni cartes de
 * dépenses, et Order Pro ouvre la carte au téléphone
 * des passants. Les laisser allumés d'office, c'est livrer un labyrinthe et
 * quatre pages vides ; l'opérateur les rallume module par module quand le client
 * en a réellement besoin (kiwi-admin.html › Fonctionnalités).
 *
 * L'inverse de tout le reste : ailleurs une clé absente veut dire ALLUMÉ. Ici on
 * écrit `false` EXPLICITEMENT dans la fiche, et seulement à sa création. C'est ce
 * qui permet de ne toucher à aucun client existant — leur fiche est déjà là, elle
 * n'est jamais réécrite (le ON CONFLICT ne touche pas `features`), et un client
 * qui utilise déjà ses réservations les garde.
 */
const NEW_STORE_FEATURES = {
  terminaux: false,
  conformite: false,
  depenses: false,
  orderpro: false,
  reservations: false,
  commerce: false,
  /* Caisse boutique et maison : un nouveau magasin encaisse en espèces et par
     carte ; virement, chèque, livraison et avance s'allument dans God mode
     (assets/retail-avance.js › retailModes). Sans effet pour un restaurant. */
  payVirement: false,
  payCheque: false,
  payLivraison: false,
  retailAvance: false,
};

/* La date à partir de laquelle un COMPTE est « nouveau ».
 * Un client qui s'inscrit après cette date n'a jamais connu l'ancienne
 * configuration, donc sa première boutique part avec les cinq modules coupés,
 * même si le navigateur ne nous dit rien (vieux cache, deuxième appareil).
 * Pour un compte plus ancien on ne devine pas : seul un signal explicite du
 * client (`fresh`, envoyé à la création d'un établissement) déclenche les
 * valeurs par défaut. Un compte d'avant qui recharge simplement son tableau de
 * bord ne doit rien voir changer. */
const NEW_ACCOUNT_FROM = 1785110400000;   // 2026-07-27T00:00:00Z

/* Who owns a store slug?
 *   '<acc-id>' → claimed by that account
 *   ''         → a row exists but is unclaimed (a pre-registry row, or a store an
 *                operator seeded) — adoptable by the first account that syncs it
 *   null       → no row at all (a brand-new store, or the registry columns aren't
 *                migrated yet) — also adoptable
 * Never throws: on a database that hasn't run the ALTERs, the SELECT fails and we
 * answer null, which lands every caller back on exactly today's behaviour. */
async function storeOwner(env, slug) {
  try {
    const row = await env.DB.prepare('SELECT account_id FROM merchant_config WHERE merchant = ?')
      .bind(slug).first();
    return row ? (row.account_id || '') : null;
  } catch (_) { return null; }
}

/* Stamp the store's identity — owner + display name — without touching its
 * features, plan or type. First write wins on account_id: once a store belongs to
 * an account it is locked to it, so a second merchant can never take over a slug
 * that is already someone's shop. The result is read back after the atomic
 * upsert; dependent PIN/document writes are allowed only if the winning owner is
 * this account. A registry write that cannot be verified is a 503, never a
 * cross-tenant fallback. */
async function claimStore(env, merchant, accountId, name, seed) {
  try {
    await env.DB.prepare(
      `INSERT INTO merchant_config (merchant, features, plan, type, account_id, name, status, updated_ts)
       VALUES (?, ?, NULL, NULL, ?, ?, ?, ?)
       ON CONFLICT(merchant) DO UPDATE SET
         account_id = CASE
           WHEN merchant_config.account_id IS NULL OR merchant_config.account_id = excluded.account_id
           THEN excluded.account_id ELSE merchant_config.account_id END,
         name       = COALESCE(NULLIF(excluded.name, ''), merchant_config.name),
         updated_ts = excluded.updated_ts
       WHERE merchant_config.account_id IS NULL OR merchant_config.account_id = excluded.account_id`
    ).bind(merchant, seed ? JSON.stringify(NEW_STORE_FEATURES) : '{}',
           accountId, String(name || ''), seed ? 'pending' : null, Date.now()).run();
    const row = await env.DB.prepare('SELECT account_id FROM merchant_config WHERE merchant = ?')
      .bind(merchant).first();
    const owner = row && row.account_id ? String(row.account_id) : '';
    return owner === String(accountId) ? { ok: true } : { ok: false, owner };
  } catch (_) {
    /* The registry is an authorization boundary. Do not write into a requested
       tenant when its ownership cannot be read or claimed. */
    try {
      await env.DB.prepare(
        `INSERT INTO merchant_config (merchant, features, plan, type, account_id, name, updated_ts)
         VALUES (?, ?, NULL, NULL, ?, ?, ?)
         ON CONFLICT(merchant) DO UPDATE SET
           account_id = COALESCE(merchant_config.account_id, excluded.account_id),
           name       = COALESCE(NULLIF(excluded.name, ''), merchant_config.name),
           updated_ts = excluded.updated_ts
         WHERE merchant_config.account_id IS NULL OR merchant_config.account_id = excluded.account_id`
      ).bind(merchant, seed ? JSON.stringify(NEW_STORE_FEATURES) : '{}',
             accountId, String(name || ''), Date.now()).run();
      const row = await env.DB.prepare('SELECT account_id FROM merchant_config WHERE merchant = ?')
        .bind(merchant).first();
      const owner = row && row.account_id ? String(row.account_id) : '';
      return owner === String(accountId) ? { ok: true } : { ok: false, owner };
    } catch (__) { return { ok: false, unavailable: true }; }
  }
}

/* Rattrapage de la course décrite plus haut : la fiche existait déjà, mais
 * personne ne l'avait encore réglée. N'écrase JAMAIS une configuration —
 * la condition SQL exige que `features` soit encore vide. */
async function seedBlankFeatures(env, merchant) {
  try {
    await env.DB.prepare(
      `UPDATE merchant_config SET features = ?, updated_ts = ?
        WHERE merchant = ? AND (features IS NULL OR TRIM(features) = '' OR TRIM(features) = '{}')`
    ).bind(JSON.stringify(NEW_STORE_FEATURES), Date.now(), merchant).run();
  } catch (_) { /* pré-migration → on reste sur le comportement d'avant */ }
}

/* Une deuxième boutique du même propriétaire naissait sans la répartition
 * rapide tailles × couleurs que la première utilise déjà : le propriétaire
 * retrouvait l'ancien écran et ne savait pas pourquoi (Santos Store
 * Casablanca, 2026-11-19). On reprend CETTE préférence d'affichage, et
 * seulement depuis un établissement ACTIF du même compte et du même métier.
 * Les accès (caisseInventoryAdmin…) ne se recopient pas : ils restent une
 * décision prise à l'activation. */
const INHERITED_TRADE_OPTIONS = ['boutiqueSizeColors'];
async function inheritTradeOptions(env, merchant, accountId, type) {
  type = String(type || '').trim();
  if (!type || !accountId) return;
  try {
    const rs = await env.DB.prepare(
      `SELECT features FROM merchant_config
        WHERE account_id = ? AND merchant <> ? AND type = ? AND (status IS NULL OR status <> 'pending')`
    ).bind(accountId, merchant, type).all();
    const want = {};
    for (const r of (rs && rs.results) || []) {
      let f = {};
      try { f = JSON.parse(r.features || '{}') || {}; } catch (_) { f = {}; }
      for (const k of INHERITED_TRADE_OPTIONS) if (f[k] === true) want[k] = true;
    }
    if (!Object.keys(want).length) return;
    const row = await env.DB.prepare('SELECT features FROM merchant_config WHERE merchant = ? AND account_id = ?')
      .bind(merchant, accountId).first();
    if (!row) return;
    let mine = {};
    try { mine = JSON.parse(row.features || '{}') || {}; } catch (_) { mine = {}; }
    let changed = false;
    for (const k of Object.keys(want)) if (!(k in mine)) { mine[k] = true; changed = true; }
    if (changed) {
      await env.DB.prepare('UPDATE merchant_config SET features = ?, updated_ts = ? WHERE merchant = ? AND account_id = ?')
        .bind(JSON.stringify(mine), Date.now(), merchant, accountId).run();
    }
  } catch (_) { /* pré-migration ou lecture impossible → rien n'est hérité */ }
}

export async function onRequestGet(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  if (!env.DB) return json({ features: {}, pins: [] }); // no backend → neutral
  let merchant = (url.searchParams.get('merchant') || '').trim();

  // Whose config is this? The response carries the staff ROSTER — who works at
  // this shop — so the slug must never be taken on the client's word when we can
  // do better. The signed-in account is authoritative and OVERRIDES an explicit
  // ?merchant=: the site gate admits every merchant (and the shared staff
  // passcode), so honouring the parameter let any account read any other
  // account's roster just by knowing its slug. (It once read their four-digit
  // codes too; those no longer leave the database — see the file header.)
  //
  // That first fix left one door open for months: `operator` below still
  // counted the SHARED team passcode as God mode, so a browser that had been
  // through "Accès équipe" read any store's PINs anyway. isOperator() now
  // requires a named operator code. It also fixes the "code
  // incorrect" case where a stale kiwiLiveMerchant from a different account in
  // the same browser made the lock validate against the wrong store's PINs.
  //   · account session → that account's own slug, always.
  //   · operator (God mode) → ?merchant= honoured; that is what the console is.
  //   · no session (a paired caisse) → ?merchant= is still honoured for the
  //     FEATURE FLAGS and the type, which are not secrets and which a till needs
  //     to hide modules the operator switched off. The roster, however, is only
  //     returned when the caller can PROVE it is that merchant: an account
  //     session, an operator, or the httpOnly till token that /api/pair/redeem
  //     hands out (see isTillFor). Knowing a slug is no longer enough to read who
  //     works at a store.
  //
  //     Tills paired BEFORE this shipped carry no token, so they receive an
  //     empty `pins` until they re-pair. That degrades gracefully and opens
  //     nothing: entering a code is verified against /api/pin/verify regardless,
  //     and a session-less caisse uses these rows only for staff NAMES, which
  //     already fall back to "Caissier" / "Serveur N" when the list is empty.
  let sessionMerchant = '';
  let sessionAid = '';
  if (env.AUTH_SECRET) {
    try {
      const sess = await activeAccountSession(request, env);
      if (sess && sess.aid) {
        const acc = await env.DB.prepare('SELECT business FROM accounts WHERE id = ?').bind(sess.aid).first();
        if (acc && acc.business) { sessionMerchant = await accountSlug(env, acc.business, sess.aid); sessionAid = sess.aid; }
      }
    } catch (_) { /* fall through to neutral */ }
  }
  const operator = await isOperator(request, env);

  /* The dashboard owner code belongs to the ACCOUNT, not to the store selected
   * in the sidebar. Resolve it here from the signed account's registry instead
   * of asking the browser to enumerate stores from /api/me: legacy/partially
   * registered stores can be absent from that list even though their config row
   * is correctly attached to the account. Managers are deliberately excluded;
   * their code remains scoped to the active store below. */
  if (url.searchParams.get('accountPins') === 'owners') {
    if (!sessionAid) return json({ pins: [] }, 401);
    let rows = [];
    try {
      const result = await env.DB.prepare(
        /* Deux lectures indexées (idx_pins_merchant, idx_config_account) au lieu
           d'un OR sur deux tables, qui parcourait staff_pins en entier (toutes
           les boutiques) à chaque démarrage de caisse. Mêmes lignes : la seconde
           branche écarte la boutique déjà lue (IS NOT : sûr pour un slug absent). */
        `SELECT name, role FROM (
           SELECT p.name, p.role, p.created_ts FROM staff_pins p WHERE p.merchant = ?2
           UNION ALL
           SELECT p.name, p.role, p.created_ts FROM merchant_config c JOIN staff_pins p ON p.merchant = c.merchant
            WHERE c.account_id = ?1 AND p.merchant IS NOT ?2)
          ORDER BY created_ts`
      ).bind(sessionAid, sessionMerchant).all();
      rows = result.results || [];
    } catch (_) {
      // Pre-registry database: the account's original slug is still safe and
      // preserves the former single-store behaviour until migrations land.
      try {
        const result = await env.DB.prepare(
          'SELECT id, name, role FROM staff_pins WHERE merchant = ? ORDER BY created_ts'
        ).bind(sessionMerchant).all();
        rows = result.results || [];
      } catch (_) {}
    }
    return json({ pins: rows.filter((row) => accountOwnerRole(row.role)) });
  }

  // A login can hold SEVERAL établissements, and each one is its own store with
  // its own type, its own modules and its own staff. So the account slug is no
  // longer the only slug a merchant may read — it may read any store it OWNS.
  // That is what the registry is for: ownership is checked against the database,
  // never taken on the client's word, so this widens what a merchant can reach by
  // exactly their own shops and nothing else. An unowned slug still snaps back to
  // the account's own store, which is what closed the cross-account PIN read.
  let ownsRequested = false;
  if (sessionAid && merchant && merchant !== sessionMerchant) {
    ownsRequested = (await storeOwner(env, merchant)) === sessionAid;
  }
  if (sessionMerchant && !operator && !ownsRequested) merchant = sessionMerchant;
  if (!merchant) return json({ features: {}, pins: [], pinGateConfigured: false });

  // May this caller read THIS merchant's staff roster? Its own session, another
  // of its own stores, the operator console, or a till that redeemed a pairing
  // code for this store. The codes themselves are never in the answer, but a
  // roster is still a list of the shop's employees by name.
  const mayReadPins = (merchant === sessionMerchant) || ownsRequested || operator
    || (await isTillFor(request, env, merchant));

  let features = {};
  let pins = [];
  let type = '';
  let pinGateConfigured = false;
  /* The subscription is an entitlement, so it comes from D1 with the rest of
   * the store identity.  A UI-side constant can decorate a demo; it must never
   * unlock a paid operation for a real merchant.  Empty means "not resolved"
   * (not Ultra), while an existing legacy row with no explicit plan is Basic. */
  let plan = '';
  /* Whether the row states its tier outright. A legacy row with no explicit
   * plan reads as Basic for feature display, but venue-count enforcement
   * (POST below, and the client's pre-check) must only fire on an explicit
   * basic/pro — otherwise every legacy second store is refused. Ticket #0010. */
  let planExplicit = false;
  /* Cet établissement est-il suspendu ? On le DIT au client plutôt que de le
   * laisser deviner à partir d'une suite de refus. Un écran qui explique vaut
   * mieux qu'un écran qui bugue. */
  let suspended = false;
  let subscription = 'active';
  let trial;
  let timezone = '';
  let businessCutoff = null;
  try {
    let cfg;
    try {
      cfg = await env.DB.prepare(
        `SELECT features, plan, type, status FROM merchant_config WHERE merchant = ?`
      ).bind(merchant).first();
    } catch (_) {
      // `status` was added after feature flags. Until that migration reaches a
      // database, keep returning the flags instead of silently turning every
      // module back on for the merchant.
      cfg = await env.DB.prepare(
        `SELECT features, plan, type FROM merchant_config WHERE merchant = ?`
      ).bind(merchant).first();
    }
    if (cfg && cfg.features) { try { features = JSON.parse(cfg.features) || {}; } catch (_) {} }
    if (cfg && cfg.type) type = cfg.type;
    if (cfg) {
      const rawPlan = String(cfg.plan || '').trim().toLowerCase();
      planExplicit = ['basic', 'plus', 'pro', 'ultra', 'ultimate'].includes(rawPlan);
      plan = planExplicit
        ? rawPlan
        : 'basic';
    }
    if (cfg && String(cfg.status || '') === 'suspended') suspended = true;
    if (cfg && String(cfg.status || '') === 'pending') subscription = 'pending';
    /* L'essai de 15 jours (_trial.js) : celui de l'inscription rend le magasin actif puis, échu, « expired » (tableau de bord en lecture seule) ; posé à la main sur un magasin actif, il ne fait que compter. */
    const tr = cfg ? trialOf(await readTrial(env, merchant), moroccoDay()) : null;
    if (tr && tr.auto) subscription = tr.expired ? 'expired' : 'trial';
    if (tr && (tr.auto || (!tr.expired && subscription === 'active'))) trial = { end: tr.end, daysLeft: tr.daysLeft, expired: tr.expired };
    // Separate query: the column arrives lazily with the first till report.
    try {
      const tz = await env.DB.prepare('SELECT timezone FROM merchant_config WHERE merchant = ?').bind(merchant).first();
      timezone = validZone(tz && tz.timezone);
    } catch (_) {}
    try {
      const row = await env.DB.prepare('SELECT business_cutoff FROM merchant_config WHERE merchant = ?').bind(merchant).first();
      if (Number.isInteger(row?.business_cutoff) && row.business_cutoff >= 0 && row.business_cutoff <= 12)
        businessCutoff = row.business_cutoff;
    } catch (_) {}

    if (mayReadPins) {
      const rows = await env.DB.prepare(
        `SELECT id, name, role FROM staff_pins WHERE merchant = ? ORDER BY created_ts`
      ).bind(merchant).all();
      // Older databases may still contain waiter/kitchen rows. Never send them
      // to a till: employee login remains available through the separate
      // private employee-access roster.
      const ended = await endedStaff(env, merchant).catch(() => new Set());   // dernier jour passé : plus dans la liste de la caisse, donc plus de code hors ligne (base muette : un nom de trop, jamais une liste vide)
      pins = (rows.results || []).filter((row) => employeeRoleOpensTill(row.role) && !ended.has(row.id));
      const access = await env.DB.prepare(
        "SELECT 1 AS configured FROM store_docs WHERE merchant = ? AND feature = 'employee-access' LIMIT 1"
      ).bind(merchant).first();
      // A mirror row means the owner deliberately configured an employee
      // roster. Even if none is a cashier, do not interpret that as “no security”.
      pinGateConfigured = !!access || pins.length > 0;
      if (features.sharedTeam === true) pins = await withGuests(env, merchant, pins, employeeRoleOpensTill);   // God mode, éteint par défaut
    }
  } catch (_) { /* table missing / db error → neutral config */ }

  /* `timezone` and `businessCutoff` above stay what the store PUBLISHED: '' and
   * null until its till reports. Current callers read that silence (the till
   * reports its own clock when it differs from the stored one; a dashboard
   * adopts only a cutoff the till actually published). `businessDay` is the day
   * the ledger counts on, resolved by the same rule as merchantZone() and
   * merchantCutoff() in _business-day.js: a store with no row gets 5 and
   * Africa/Casablanca, flagged as defaults. Additive: no existing field moves. */
  /* Le pays d'exploitation : devise, TVA/IVA, identifiant fiscal (assets/country-catalog.js). Maroc par défaut. */
  const country = await merchantCountry(env, merchant);
  /* Le contrat d'abonnement (cycle, échéance, prix convenu) : au propriétaire seulement, jamais à une caisse (_subscription-contract.js). */
  const contract = merchant && ((sessionMerchant && merchant === sessionMerchant) || ownsRequested || operator) ? await subscriptionContract(env, merchant, '', plan) : null;
  return json({ features, pins, pinGateConfigured, type, plan, contract, pollMode: mayReadPins ? await pollMode(env, merchant) : "live", planExplicit, suspended, timezone, businessCutoff,
    country, countryProfile: Countries.profile(country),
    businessDay: {
      cutoff: businessCutoff === null ? DEFAULT_CUTOFF : businessCutoff,
      zone: timezone || DEFAULT_ZONE,
      cutoffIsDefault: businessCutoff === null,
      zoneIsDefault: !timezone,
    },
    subscription: { state: subscription, active: subscription === 'active' || subscription === 'trial', ...(trial && merchant && ((sessionMerchant && merchant === sessionMerchant) || ownsRequested || operator) ? { trial } : {}) } });
}

// POST /api/config — a merchant syncs ONE OF ITS STORES up to the server so the
// operator console (God mode) can see it. Body JSON (all fields optional, sent
// independently):
//   { merchant: "cafe-nord" }              — WHICH store this sync is about
//   { name: "Café Nord" }                  — that store's display name
//   { pins: [{ code|pin, name, role }] }   — full replace of this store's PINs
//   { type: "boutique" }                   — the onboarding business subtype
//   { fresh: true }                        — this store is being CREATED right now
//
// `fresh` is the only thing that distinguishes "a shop that has just been opened"
// from "a shop that has existed for months and is merely saying hello". It decides
// whether the row is born with NEW_STORE_FEATURES (five modules off) or with the
// historic everything-on. Never trust it to turn anything ON: it only ever writes
// defaults into a row that has no configuration at all.
//
// `merchant` is a request, not a fact: the server accepts it only when the slug
// is free or already belongs to this account (see storeOwner/claimStore), and
// answers 403 otherwise. Anything else — absent, or another merchant's shop —
// falls back to the account's own slug, which is the pre-registry behaviour.
//
// It has to work this way because one login holds several établissements. The
// merchant used to be derived from accounts.business alone, so a client who added
// a second shop wrote BOTH shops into one row: the boutique's onboarding
// overwrote the restaurant's type, and the two shared a single staff list. The
// session still decides WHO is writing; the body now says WHICH of their stores.
//
// Each field is applied ONLY when present: a type-only sync never touches PINs,
// and a pins-only sync never touches the type. (Before, an absent `pins` was read
// as an empty list and wiped every PIN — so a type sync would have deleted them.)
// No session / no DB ⇒ neutral no-op so static hosts are unaffected.
export async function onRequestPost(context) {
  const { request, env } = context;
  if (!env.DB || !env.AUTH_SECRET) return json({ error: 'not-configured' }, 503);

  const sess = await activeAccountSession(request, env);
  if (!sess || !sess.aid) return json({ error: 'unauthorized' }, 401);

  const acc = await env.DB.prepare('SELECT business, created_ts FROM accounts WHERE id = ?').bind(sess.aid).first();
  if (!acc) return json({ error: 'unauthorized' }, 401);
  const accSlug = await accountSlug(env, acc.business, sess.aid);
  if (!accSlug) return json({ error: 'business-required' }, 403);   // un compte sans nom ne réclame pas le magasin partagé 'client'

  let body;
  try { body = await request.json(); } catch (_) { return json({ error: 'bad-json' }, 400); }
  /* Les codes de l'équipe ne changent pas depuis un tableau de bord qu'une
   * réceptionniste a déverrouillé (functions/auth/_session-tier.js) : sans ce
   * refus, elle se donnerait un code de patron. Refusé AVANT toute écriture. */
  if (Array.isArray(body && body.pins) && !(await sessionTierAtLeast(request, env, 'manager'))) {
    return json({ error: 'tier', need: 'manager' }, 403);
  }
  /* Un code à intitulé de propriétaire (« Propriétaire », « Direction »…) ouvre
   * le tableau de bord au palier du patron (faceAccessTier). Sous ce palier, une
   * session ne peut ni en créer, ni en renommer, ni en recoder un : ces lignes
   * de la liste sont ignorées, et celles déjà en base restent telles quelles
   * (_staff-publication.js garde les codes propriétaire d'une liste qui n'en a
   * pas). Sinon un gérant se donnerait le palier du patron. */
  let ownerTitled = [];   // les lignes écartées, que codeHolds juge : inchangées, ignorées ; neuves ou recodées, refusées (403)
  if (Array.isArray(body && body.pins) && !(await sessionTierAtLeast(request, env, 'owner'))) {
    ownerTitled = body.pins.filter((p) => p && accountOwnerRole(String(p.role || '').trim().slice(0, 24)));
    body.pins = body.pins.filter((p) => !(p && accountOwnerRole(String(p.role || '').trim().slice(0, 24))));
  }

  // Which of this account's stores is being synced?
  /** @type {import('../../types/tenant').MerchantInput} */
  let merchant = accSlug;
  let storeName = String(acc.business || '').trim().slice(0, 120);
  const wanted = String((body && body.merchant) || '').trim().slice(0, 80);
  const wantedName = String((body && body.name) || '').trim().slice(0, 120);
  if (wanted && wanted !== accSlug) {
    const owner = await storeOwner(env, wanted);
    // A slug already claimed by someone else is refused outright rather than
    // quietly redirected — a sync that lands on the wrong store is how the
    // two-shop corruption happened.
    if (owner !== null && owner !== '' && owner !== sess.aid) {
      return json({ error: 'merchant-not-yours' }, 403);
    }
    /* '' = une fiche existe déjà mais n'appartient à personne : c'est une
       boutique PRÉPARÉE PAR L'OPÉRATEUR pour un client (admin/config.js insère
       sans account_id). Elle était adoptable par le premier venu — et `wanted`
       arrive tel quel du corps de la requête. N'importe quel commerçant connecté
       pouvait donc envoyer {merchant:"cafe-rif"}, prendre la boutique que
       l'opérateur venait de configurer pour un autre, écrire SES codes PIN
       dedans et les relire ensuite. Le vrai commerçant, lui, se prenait un 403
       sur sa propre boutique. Les slugs se devinent : ils dérivent du nom
       commercial.
       Une fiche réservée ne se prend donc plus que par le compte dont le nom
       commercial donne ce slug. Un slug SANS fiche (null) reste librement
       créable : personne n'a rien préparé dessus. L'opérateur garde la main pour
       rattacher explicitement une fiche à un compte (admin/config.js). */
    if (owner === '') {          // on est déjà dans la branche wanted !== accSlug
      return json({ error: 'merchant-reserved' }, 403);
    }
    /* Pas de fiche (null), mais le slug est celui qu'un AUTRE compte a réservé à
       son inscription (accounts.business_slug) : il est à lui avant même sa
       première synchronisation. Le prendre ici l'enfermait dehors de son propre
       établissement (CodeRabbit, 9 déc. 2026). Base illisible : comme avant. */
    if (owner === null) {
      let reserved = null;
      try {
        reserved = await env.DB.prepare('SELECT id FROM accounts WHERE business_slug = ? AND id <> ? LIMIT 1')
          .bind(wanted, sess.aid).first();
      } catch (_) { reserved = null; }
      if (reserved && reserved.id) return json({ error: 'merchant-reserved' }, 403);
    }
    /* ── VÉRIFICATION DU PLAFOND D'ÉTABLISSEMENTS PAR OFFRE ───────────────
     * Règles :
     *   - Basic (199 MAD)  : 1 établissement max
     *   - Pro (399 MAD)    : 1 établissement max (même que Basic)
     *   - Ultra (1 499 MAD): Illimité
     *   - Ultimate         : Illimité
     *   - NULL / vide      : Illimité (propriété de sécurité permissive pour l'existant)
     *
     * Seul un compte portant explicitement une offre 'basic' ou 'pro' est bloqué
     * à la création d'un 2e établissement. Un établissement déjà possédé n'est
     * jamais bloqué en mise à jour (owner === sess.aid). */
    if (owner !== sess.aid) {
      try {
        const existingStores = await env.DB.prepare(
          "SELECT plan FROM merchant_config WHERE account_id = ? AND (status IS NULL OR status != 'suspended')"
        ).bind(sess.aid).all();
        const rows = existingStores.results || [];
        const activeCount = rows.length;
        const explicitPlans = rows
          .map((r) => String(r.plan || '').trim().toLowerCase())
          .filter((p) => ['basic', 'plus', 'pro', 'ultra', 'ultimate'].includes(p));

        const isUltraOrUltimate = explicitPlans.includes('ultra') || explicitPlans.includes('ultimate');
        const isExplicitBasicOrPro = !isUltraOrUltimate && (explicitPlans.includes('basic') || explicitPlans.includes('plus') || explicitPlans.includes('pro'));

        if (isExplicitBasicOrPro && activeCount >= 1) {
          const tier = explicitPlans.includes('pro') ? 'pro' : (explicitPlans.includes('plus') ? 'plus' : 'basic');
          return json({ error: 'plan-limit-exceeded', limit: 'venues', max: 1, tier }, 403);
        }
      } catch (_) { /* fail-soft permissif */ }
    }

    /* ── LE GARDE-FOU DU MAGASIN FANTÔME ──────────────────────────────────
     * `owner === null` : aucune fiche sous ce slug. Deux situations très
     * différentes se ressemblent ici, et il a fallu un incident pour les
     * distinguer.
     *
     *   · une VRAIE création — le client vient d'ouvrir un établissement.
     *     Elle arrive avec `fresh: true` (merchant-config.js › registerNewStore,
     *     appelé par venues.js › createVenue et par l'inscription).
     *   · un magasin qui a simplement changé de NOM. Le slug se calculait
     *     depuis le nom affiché, donc corriger l'orthographe de son enseigne
     *     présentait au serveur un slug inconnu. On lui fabriquait alors un
     *     établissement neuf et vide : le 28 juillet 2026, une cliente a
     *     rectifié « Cafe Amira » en « Amira Café » et s'est retrouvée avec un
     *     troisième établissement dans la console, tandis que son historique
     *     — clôtures, plan de salle, codes équipe, ventes — restait orphelin
     *     sous l'ancien slug.
     *
     * La cause est corrigée côté client (le slug est désormais gravé sur
     * l'établissement et ne suit plus le nom), mais un navigateur qui tourne
     * encore sur l'ancien cache referait exactement la même chose. Alors on
     * refuse ici : un compte qui possède DÉJÀ des magasins ne peut pas en créer
     * un de plus sans le dire. On n'écrit rien et on ne se rabat sur rien —
     * se rabattre sur le slug du compte rangerait les codes du café dans la
     * boutique, ce qui est pire que ne rien faire. L'appel est fire-and-forget :
     * un refus ne casse aucun écran.
     *
     * Un compte sans aucune fiche enregistrée (client d'avant le registre, base
     * pas encore migrée) passe librement : c'est lui qui dit bonjour pour la
     * première fois. */
    if (owner === null && !(body && body.fresh === true)) {
      let known = 0;
      try {
        const r = await env.DB.prepare(
          'SELECT COUNT(*) AS n FROM merchant_config WHERE account_id = ?'
        ).bind(sess.aid).first();
        known = (r && Number(r.n)) || 0;
      } catch (_) { known = 0; }   // colonne absente ⇒ comportement d'avant
      if (known > 0) return json({ error: 'merchant-unknown', merchant: wanted }, 404);
    }
    merchant = wanted;
    storeName = wantedName || wanted;
  } else if (wantedName) {
    storeName = wantedName;
  }
  // Register the store against its owner before writing anything into it, so a
  // shop the console has never seen shows up under the right client the moment it
  // syncs — even if this particular call carries neither pins nor a type.
  //
  // If the claim CANNOT be recorded (the registry columns aren't migrated yet on
  // this database), stay on the account's own slug. There would otherwise be a
  // window — new code deployed, ALTERs not yet run — where writes went to the
  // store slug while reads still came from the account slug, and a merchant would
  // watch their own PINs and modules vanish. Better to keep the old single-store
  // behaviour intact until the column exists.
  /* Cet établissement naît-il maintenant ?
   *   · `fresh` — le client vient de créer la boutique (onboarding, ou le
   *     sélecteur d'établissement du tableau de bord). C'est le signal qui couvre
   *     la deuxième boutique d'un client déjà installé.
   *   · compte récent — une inscription postérieure à NEW_ACCOUNT_FROM. Filet de
   *     sécurité pour un navigateur qui tourne encore sur un ancien cache : un
   *     nouveau client repart toujours de la bonne configuration.
   * Ni l'un ni l'autre ⇒ on ne présume rien, et la fiche naît « tout allumé »,
   * exactement comme avant. */
  const wantSeed = (body && body.fresh === true)
    || Number(acc.created_ts || 0) >= NEW_ACCOUNT_FROM;

  /* Une fiche qui naît maintenant reçoit l'essai de 15 jours (_trial.js) ; une fiche existante, jamais. */
  let bornNow = false;
  if (wantSeed) { try { bornNow = !(await env.DB.prepare('SELECT 1 AS x FROM merchant_config WHERE merchant = ?').bind(merchant).first()); } catch (_) {} }
  const claimed = await claimStore(env, merchant, sess.aid, storeName, wantSeed);
  if (!claimed.ok) {
    if (claimed.owner && claimed.owner !== sess.aid) return json({ error: 'merchant-not-yours' }, 409);
    return json({ error: 'merchant-ownership-unavailable' }, 503);
  }
  if (wantSeed) await seedBlankFeatures(env, merchant);
  if (bornNow) await startTrial(env, merchant, sess.aid);
  if (body && body.fresh === true) await inheritTradeOptions(env, merchant, sess.aid, body.type);

  // City is supplied by the owner during creation, but never replaces an
  // operator-entered location. Keep the write scoped to the claimed row.
  const city = typeof (body && body.city) === 'string' ? body.city.trim().slice(0, 120) : '';
  if (city && body.fresh === true) {
    try {
      await env.DB.prepare(
        "UPDATE merchant_config SET city = ?, updated_ts = ? WHERE merchant = ? AND account_id = ? AND (city IS NULL OR TRIM(city) = '')"
      ).bind(city, Date.now(), merchant, sess.aid).run();
    } catch (_) { return json({ error: 'city-write-failed' }, 503); }
  }

  const result = { ok: true, merchant };
  const announce = await watchConfig(env, merchant, body);

  // ── PINs (only when the client actually sent a list) ───────────────────────
  if (Array.isArray(body && body.pins)) {
    const shut = await codeWriteRefusal(request, env, merchant); if (shut) return shut;   // la porte des codes (_access.js) : qui ne lit pas les codes de CETTE boutique ne les publie pas
    const holdCodes = await codeHolds(request, env, merchant, body, ownerTitled); if (holdCodes instanceof Response) return holdCodes; // hors du patron : homonyme d'un propriétaire refusé, identité nouvelle retenue AVANT publication, fermé en cas de doute (_permissions.js)
    const ownerTier = await sessionTierAtLeast(request, env, 'owner');
    body.replaceOwner = body.replaceOwner === true && ownerTier;   // « remplacer le propriétaire » : le patron seul (le wizard)
    if (body.fresh === true && !bornNow) { const full = await withExistingTeam(env, merchant, body.pins); if (!full) return json({ error: 'staff-unavailable' }, 503); body.pins = full; }   // assistant relancé : l'équipe garde ses codes (Mabs, 7 déc.)
    const published = await publishStaffCredentials(env, merchant, body);
    if (published instanceof Response) return published;
    Object.assign(result, published);
    if (holdCodes) await holdCodes();
    /* Au patron seul : qui a reçu un code déjà pris (ligne scellée morte). Un
       gérant reçoit la même réponse, collision ou non (staff-permissions-test 9f). */
    if (ownerTier) { const redo = await codesToRedo(env, merchant); if (redo.length) result.codesToRedo = redo; }
  }

  // ── Business type (only when sent) — upsert without disturbing features/plan ─
  if (typeof (body && body.type) === 'string' && body.type.trim()) {
    const type = body.type.trim().slice(0, 24);
    try {
      await env.DB.prepare(
        `INSERT INTO merchant_config (merchant, features, plan, type, updated_ts)
         VALUES (?, ?, NULL, ?, ?)
         ON CONFLICT(merchant) DO UPDATE SET type = excluded.type, updated_ts = excluded.updated_ts`
        // Sur une base pré-migration claimStore() a échoué : c'est CETTE requête
        // qui crée la fiche, et elle doit donc semer les mêmes valeurs par défaut.
      ).bind(merchant, wantSeed ? JSON.stringify(NEW_STORE_FEATURES) : '{}', type, Date.now()).run();
      result.type = type;
    } catch (_) { return json({ error: 'write-failed' }, 500); }
  }

  await announce();   // un métier ou une équipe changés : les caisses ouvertes relisent leur configuration
  return json(result);
}
