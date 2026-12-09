/* ── LES DROITS DE L'ÉQUIPE, CÔTÉ SERVEUR ────────────────────────────────────
 *
 * Qui peut rembourser, annuler, corriger le stock, sortir des espèces, changer
 * un prix, voir le chiffre d'affaires ou les marges. La liste des droits et les
 * rôles par défaut vivent dans assets/permissions-catalog.js, lue aussi par le
 * tableau de bord et la caisse ; ce fichier décide.
 *
 * RIEN NE CHANGE AVANT L'ACTIVATION. Tant que le propriétaire n'a pas activé
 * les droits (staff_permission_settings.activated_ts, posé par l'action
 * `activate` de functions/api/permissions.js après un aperçu personne par
 * personne), chaque route garde sa règle d'avant (`legacy`, voir decide()).
 * Une base sans la migration 0034 est dans le même cas : table absente =
 * droits non activés, jamais un 503 (le minimum de production reste 0027).
 *
 * Une personne = une ligne `staff_permissions` (rôle + droits ajoutés + droits
 * retirés), clé `staff_key` : l'identifiant du membre dans le document `team`
 * (stable d'une publication à l'autre), sinon « name:<nom normalisé> ».
 *
 * LE PROPRIÉTAIRE, C'EST LE COMPTE. Le rôle qui a tout n'appartient qu'à la
 * session du compte au palier propriétaire (et aux opérateurs Kiwi). Un
 * intitulé de poste (« Propriétaire », « Direction ») ne donne ici que le rôle
 * Manager ; et seul le propriétaire peut poser un tel intitulé
 * (teamEditRefusal ci-dessous, functions/api/config.js pour les codes).
 *
 * Ce fichier ne lit JAMAIS un code : du document `team` il ne garde que id,
 * nom et rôle ; de staff_pins il ne sélectionne que nom, rôle et boutique. Les
 * trois vérificateurs de code restent dans functions/auth/_lib.js.
 * ───────────────────────────────────────────────────────────────────────── */
import Catalog from '../../assets/permissions-catalog.js';
import {
  json, readSession, readCookie, SESS_COOKIE, operatorActor, isOperator, teamRemovedIds,
  employeeRoleOpensDashboard, faceAccessTier,
} from '../auth/_lib.js';
import { sessionTier, sessionTierAtLeast } from '../auth/_session-tier.js';
import { isMissingTable } from './print/_relay.js';
import { readTillSellerProof } from './_seller.js';
import { consumeActProof } from './_act-proof.js';
import { OWNER_ACTOR_ID } from './_owner-approvals.js';
import { pinHashes } from '../auth/_staff-codes.js';

export { Catalog };

const SID_RE = /^[0-9a-f]{32}$/;
function parse(text, fallback) { try { const v = JSON.parse(text); return v == null ? fallback : v; } catch (_) { return fallback; } }

export function nameKey(value) {
  let s = String(value == null ? '' : value).trim().toLowerCase().replace(/\s+/g, ' ');
  try { s = s.normalize('NFD').replace(/[̀-ͯ]/g, ''); } catch (_) {}
  return s.slice(0, 80);
}
const memberName = (m) => String((m && (m.name || `${m.firstName || ''} ${m.lastName || ''}`)) || '').trim().slice(0, 80);
const memberRole = (m) => String((m && (m.function || m.role || m.department)) || '').trim().slice(0, 60);
const memberTitles = (m) => [m && m.function, m && m.role, m && m.title, m && m.department].map((v) => String(v || ''));

/* ── LES RÈGLES D'AVANT ──────────────────────────────────────────────────────
 * Ce que chaque route autorisait avant ce fichier, pour un intitulé donné.
 * L'aperçu d'activation compare à ceci, et « garder ses droits d'aujourd'hui »
 * l'écrit tel quel. Les sources :
 *   · approbations serveur (remboursement, stock) : employeeRoleOpensDashboard ;
 *   · annulation et réouverture : MANAGER_ROLES de functions/api/sale/cancel.js
 *     (copie tenue égale par tools/staff-permissions-test.mjs) ;
 *   · gestes que la caisse demandait au pavé responsable (remise, tiroir,
 *     espèces, prix, clôture, retrait envoyé) : la règle du pavé,
 *     assets/caisse-pairing/api.js › authorizeManager ;
 *   · tableau de bord : le palier que ce code ouvre (faceAccessTier) et
 *     MIN_TIER (functions/auth/_session-tier.js) : le gérant n'ouvrait ni les
 *     marges ni les fiches de paie, il voyait le document de paie. */
const CANCEL_MANAGER_ROLES = new Set(['manager', 'owner', 'proprietaire', 'proprietary', 'admin', 'administrateur',
  'direction', 'gerant', 'responsable', 'superviseur', 'manager-owner']);
export function cancelManagerRole(role) {
  const value = String(role || '').toLowerCase().normalize('NFD')
    .replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return CANCEL_MANAGER_ROLES.has(value) || /(?:^|-)manager$/.test(value);
}
const TILL_PAD_RE = /owner|propri|manager|g[eé]rant|responsable|admin/;
const OFFICE = Catalog.ALL.filter((id) => Catalog.BY_ID[id].at === 'office');
export function legacyPerms(role, member) {
  const r = String(role || '').toLowerCase();
  const out = new Set();
  /* La case « Peut modifier l'inventaire sur la caisse » (members[].tillInventory) :
     le propriétaire et les managers toujours, un autre membre s'il était coché
     (assets/till-inventory-access.js, règle du 29 octobre). */
  if ((member && member.tillInventory === true) || Catalog.ownerTitle(role) || Catalog.presetForRole(role) === 'manager') out.add('catalog.till');
  const dash = employeeRoleOpensDashboard(role);
  if (dash) { out.add('sales.refund'); out.add('stock.adjust'); }
  if (cancelManagerRole(role)) { out.add('sales.cancel'); out.add('sales.reopen'); }
  if (TILL_PAD_RE.test(r)) ['sales.discount', 'sales.drawer', 'money.cash', 'sales.price', 'money.close-day', 'sales.void-sent'].forEach((id) => out.add(id));
  const tier = dash ? faceAccessTier(role) : '';
  if (tier) for (const id of OFFICE) if (tier === 'owner' || (id !== 'reports.margins' && id !== 'team.payroll')) out.add(id);
  if (tier) out.add('sales.cancel');   // le tableau de bord annulait pour toute session déverrouillée
  return {
    perms: Catalog.ALL.filter((id) => out.has(id)),
    /* Ce qui était vrai en partie : la liste le dit, l'écran l'affiche. */
    partial: tier === 'manager' ? ['team.payroll'] : [],
  };
}

/* Les membres du document `team` : identité seulement. */
export async function teamMembers(env, merchant) {
  const row = await env.DB.prepare("SELECT data FROM store_docs WHERE merchant = ? AND feature = 'team'").bind(merchant).first();
  return membersOf(parse(row && row.data, {}) || {});
}
function membersOf(doc) {
  const removed = teamRemovedIds(doc || {});
  return (Array.isArray(doc && doc.members) ? doc.members : [])
    .filter((m) => m && typeof m === 'object' && m.id && !m.deleted && !removed.has(String(m.id)))
    .map((m) => ({ key: String(m.id).slice(0, 96), name: memberName(m), role: memberRole(m), tillInventory: m.tillInventory === true }))
    .filter((m) => m.name);
}

/* L'équipe d'une boutique, telle que l'écran des droits la montre : les
 * membres d'Équipe, plus les codes de caisse posés ailleurs (onboarding,
 * console) qui ne correspondent à aucun membre. Jamais de code. */
export async function rosterFor(env, merchant) {
  let members = [];
  try { members = await teamMembers(env, merchant); } catch (_) { members = []; }
  const seen = new Set(members.map((m) => nameKey(m.name)));
  let pins = [];
  try {
    pins = (await env.DB.prepare('SELECT name, role FROM staff_pins WHERE merchant = ? ORDER BY created_ts').bind(merchant).all()).results || [];
  } catch (_) { pins = []; }
  for (const p of pins) {
    const name = String(p.name || '').trim().slice(0, 80);
    const k = nameKey(name);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    members.push({ key: 'name:' + k, name, role: String(p.role || '').slice(0, 60) });
  }
  return members.map((m) => ({ ...m, defaultPreset: Catalog.presetForRole(m.role), ownerTitle: Catalog.ownerTitle(m.role) }));
}

/* Une identité prouvée par un code ({ id, name, role } de verifyStaffPin) →
 * la personne de l'équipe. Deux homonymes : celle dont le rôle correspond. */
export async function subjectFor(env, merchant, staff) {
  const name = String((staff && staff.name) || '').trim().slice(0, 80);
  const role = String((staff && staff.role) || '').trim().slice(0, 60);
  const members = await teamMembers(env, merchant);   // une base muette remonte : l'appelant refuse (fermé)
  /* Le rôle reste celui du CODE prouvé (staff_pins) : une fiche homonyme ne
     prête jamais son intitulé, et surtout pas « Propriétaire ». */
  const hit = matchMember(members, name, role);
  return hit ? { ...hit, role: role || hit.role, memberRole: hit.role } : { key: 'name:' + nameKey(name), name, role };
}
function matchMember(members, name, role) {
  const k = nameKey(name);
  const same = members.filter((m) => nameKey(m.name) === k);
  const hit = same.find((m) => Catalog.normRole(m.role) === Catalog.normRole(role)) || (same.length === 1 ? same[0] : null);
  return hit ? { key: hit.key, name: hit.name, role: hit.role || role } : null;
}

/* L'état d'une boutique. `configured` = droits ACTIVÉS par le propriétaire.
 * Table absente (0034 pas encore appliquée) : non activé, `missing` — la règle
 * d'avant tient. Toute autre panne : { unavailable } et la route refuse (503),
 * comme pour toute autre lecture de la base. */
export async function loadState(env, merchant) {
  const state = { rows: new Map(), presets: {}, freeDiscountPct: Catalog.DEFAULT_FREE_DISCOUNT_PCT, legacyImportedTs: 0,
    configured: false, activatedTs: 0, missing: false };
  try {
    const [rows, presets, settings] = await Promise.all([
      env.DB.prepare('SELECT staff_key, preset, grants, denies, name, updated_ts, updated_by, held_ts, held_by FROM staff_permissions WHERE merchant = ?').bind(merchant).all(),
      env.DB.prepare('SELECT preset, perms FROM staff_permission_presets WHERE merchant = ?').bind(merchant).all(),
      env.DB.prepare('SELECT free_discount_pct, legacy_imported_ts, activated_ts FROM staff_permission_settings WHERE merchant = ?').bind(merchant).first(),
    ]);
    for (const r of rows.results || []) {
      state.rows.set(String(r.staff_key), { preset: String(r.preset || ''), grants: Catalog.cleanList(parse(r.grants, [])),
        denies: Catalog.cleanList(parse(r.denies, [])), name: String(r.name || ''), updatedTs: Number(r.updated_ts) || 0, updatedBy: String(r.updated_by || ''),
        heldTs: Number(r.held_ts) || 0, heldBy: String(r.held_by || '') });
    }
    for (const p of presets.results || []) {
      if (Catalog.PRESET_IDS.includes(p.preset)) state.presets[p.preset] = Catalog.cleanList(parse(p.perms, []));
    }
    if (settings) {
      const pct = Number(settings.free_discount_pct);
      if (Number.isInteger(pct) && pct >= 0 && pct <= 100) state.freeDiscountPct = pct;
      state.legacyImportedTs = Number(settings.legacy_imported_ts) || 0;
      state.activatedTs = Number(settings.activated_ts) || 0;
    }
    state.configured = state.activatedTs > 0;
  } catch (e) {
    if (isMissingTable(e)) return { ...state, missing: true };
    return { unavailable: true };
  }
  return state;
}

/* Les droits effectifs d'une personne dans un état déjà lu.
 *   · personne retenue (held) : ajoutée ou retitrée par une autre session que
 *     celle du propriétaire, AUCUN droit tant qu'il ne l'a pas revue. Jugé
 *     AVANT l'intitulé : une retenue ne se contourne pas par un titre ;
 *   · intitulé de propriétaire (« Propriétaire », « Direction »…) porté par le
 *     CODE prouvé lui-même (subject.role = rôle de staff_pins, jamais celui
 *     d'une fiche trouvée par le nom) : ce code ouvre le compte comme le
 *     propriétaire (faceAccessTier), donc TOUS les droits ; seul le
 *     propriétaire pose ces intitulés (teamEditRefusal, /api/config) ;
 *   · sinon : son rôle, plus ses ajouts, moins ses retraits. */
export function permsIn(state, subject) {
  const row = state.rows.get(subject.key);
  if (row && row.heldTs) return { preset: Catalog.PRESET_IDS.includes(row.preset) ? row.preset : Catalog.presetForRole(subject.role), perms: /** @type {string[]} */ ([]), grants: [], denies: [], held: true };
  if (Catalog.ownerTitle(subject.role)) return { preset: Catalog.ACCOUNT_OWNER, perms: Catalog.ALL.slice(), grants: [], denies: [], ownerAccess: true };
  const preset = (row && Catalog.PRESET_IDS.includes(row.preset)) ? row.preset : Catalog.presetForRole(subject.role);
  return { preset, perms: Catalog.effective(preset, row && row.grants, row && row.denies, state.presets),
    grants: (row && row.grants) || [], denies: (row && row.denies) || [] };
}

/* { ok, perms, subject } | { unavailable } pour une identité prouvée. */
/** @typedef {{ unavailable: true, ok?: undefined, subject?: undefined, state?: undefined, preset?: undefined, perms?: undefined, grants?: undefined, denies?: undefined, held?: undefined, ownerAccess?: undefined }
 *   | { ok: true, unavailable?: undefined, subject: any, state: any, preset: any, perms: string[], grants: any[], denies: any[], held?: boolean, ownerAccess?: boolean }} PermissionsFor */
/** @returns {Promise<PermissionsFor>} */
export async function permissionsFor(env, merchant, staff) {
  if (!env || !env.DB || !merchant || !staff) return { unavailable: true };
  let state, subject;
  try { [state, subject] = await Promise.all([loadState(env, merchant), subjectFor(env, merchant, staff)]); } catch (_) { return { unavailable: true }; }
  if (state.unavailable) return { unavailable: true };
  return { ok: true, subject, state, ...permsIn(state, subject) };
}

/* LA décision d'une route. Tant que la boutique n'a pas activé ses droits, la
 * règle d'avant (`legacy`, un booléen que la route calcule comme elle l'a
 * toujours fait) tranche : déployer ce fichier ne change rien pour personne.
 *   { ok, unavailable?, subject?, configured } */
export async function decide(env, merchant, staff, perm, legacy) {
  const got = await permissionsFor(env, merchant, staff);
  if (got.unavailable) return { ok: false, unavailable: true };
  if (!got.state.configured) return { ok: !!legacy, subject: got.subject, configured: false, perms: got.perms };
  return { ok: got.perms.includes(perm), subject: got.subject, configured: true, perms: got.perms };
}

/* La réponse qu'une route renvoie quand le droit manque : le libellé dans les
 * trois langues, et la voie de l'accord d'un responsable quand elle existe. */
export function permissionDenied(perm, extra) {
  const p = Catalog.BY_ID[perm] || {};
  return json({ error: 'permission-denied', permission: perm,
    label: { fr: p.fr || perm, en: p.en || perm, ar: p.ar || perm },
    ...(Catalog.TILL_APPROVED.includes(perm) ? { approval: 'manager-code' } : {}), ...(extra || {}) }, 403);
}
export function permissionUnavailable() { return json({ error: 'permissions-unavailable' }, 503); }

/* ── LA SESSION DU TABLEAU DE BORD ───────────────────────────────────────────
 * La session du compte est celle du patron ; un gérant qui déverrouille avec
 * SON code inscrit son palier et son staff_pins.id (session_tiers). On
 * retrouve alors la personne, dans une boutique de CE compte seulement.
 *   null                  → pas de session : l'appelant juge avec ses preuves ;
 *   { owner: true }       → le compte au palier propriétaire ;
 *   { tier, staff|null }  → un gérant ou une réception ;
 *   { unavailable: true } → base muette. */
/** @returns {Promise<null | { unavailable?: boolean, owner?: boolean, tier?: any, staff?: any, aid?: any, code?: { id: string, name: string } }>} */
export async function sessionPerson(request, env) {
  if (!env || !env.AUTH_SECRET || !env.DB) return null;
  let sess = null;
  try { sess = await readSession(readCookie(request, SESS_COOKIE), env.AUTH_SECRET); } catch (_) { sess = null; }
  if (!sess || !sess.aid || !SID_RE.test(String(sess.sid || ''))) return null;
  /* Le palier se lit comme partout (sessionTier, même repli) ; la personne
     n'est cherchée que pour une session sous le palier du patron. */
  const st = await sessionTier(request, env);
  if (st.unavailable) return { unavailable: true };
  if (!st.tier) return null;
  const tier = st.tier;
  /* Verrouillée (functions/auth/_dashboard-lock.js) : personne n'a tapé de code
     depuis le dernier chargement, donc la personne d'avant ne parle plus. Le
     comptoir est jugé au rôle de comptoir (sessionMay : 'service'). */
  if (tier === 'locked') return { tier, staff: null, aid: sess.aid };
  let row;
  try {
    row = await env.DB.prepare('SELECT staff_id FROM session_tiers WHERE sid = ? AND account_id = ?').bind(sess.sid, String(sess.aid)).first();
  } catch (_) { row = null; if (tier !== 'owner') return { unavailable: true }; }
  if (tier === 'owner') {
    /* Le palier du patron, ouvert par le compte lui-même ou par un code à
       intitulé de propriétaire : le journal dit lequel (permissionEditor). */
    let code = null;
    if (row && row.staff_id) {
      try {
        const pin = await env.DB.prepare(
          `SELECT p.id, p.name FROM staff_pins p JOIN merchant_config c ON c.merchant = p.merchant WHERE p.id = ? AND c.account_id = ? LIMIT 1`
        ).bind(String(row.staff_id), String(sess.aid)).first();
        if (pin) code = { id: String(pin.id).slice(0, 96), name: String(pin.name || '').slice(0, 60) };
      } catch (_) { code = null; }
    }
    return { owner: true, aid: sess.aid, ...(code ? { code } : {}) };
  }
  let staff = null;
  if (row && row.staff_id) {
    try {
      const pin = await env.DB.prepare(
        `SELECT p.merchant, p.name, p.role FROM staff_pins p JOIN merchant_config c ON c.merchant = p.merchant
          WHERE p.id = ? AND c.account_id = ? LIMIT 1`
      ).bind(String(row.staff_id), String(sess.aid)).first();
      if (pin) staff = { name: String(pin.name || ''), role: String(pin.role || ''), merchant: String(pin.merchant || '') };
    } catch (_) { staff = null; }
  }
  return { tier, staff, aid: sess.aid };
}

/* Le droit d'une session sur une boutique. La décision est TOUJOURS prise sur
 * la boutique de la personne qui a déverrouillé (staff_pins.merchant, lu en
 * base) ; jamais sur un merchant venu de la requête. Une requête qui vise une
 * autre boutique que la sienne est refusée (`mismatch`) : sinon il suffirait de
 * nommer une boutique sans configuration pour retomber sur la règle d'avant.
 * Un palier sans personne retrouvée (Face ID, code republié) garde ses règles
 * de palier, jugées par l'appelant, avec le rôle par défaut de ce palier. */
export async function sessionMay(request, env, merchant, perm, legacy = true) {
  const who = await sessionPerson(request, env);
  if (!who || who.owner) return { ok: true, owner: !!(who && who.owner) };
  if (who.unavailable) return { ok: false, unavailable: true };
  if (!who.staff) {
    /* Verrouillée et sans commerce nommé : rien à juger au rôle du comptoir,
     * donc non (la caisse nomme toujours son commerce). */
    if (!merchant && who.tier === 'locked') return { ok: false, tier: who.tier };
    if (!merchant) return { ok: !!legacy, tier: who.tier };
    const role = who.tier === 'manager' ? 'manager' : 'service';
    return { ...(await decide(env, merchant, { name: '', role }, perm, legacy)), tier: who.tier };
  }
  const store = who.staff.merchant;
  if (!store || (merchant && merchant !== store)) return { ok: false, mismatch: true, configured: true, staff: who.staff, tier: who.tier };
  const got = await decide(env, store, who.staff, perm, legacy);
  return { ...got, staff: who.staff, tier: who.tier };
}

/* Une décision qui ne se prend QUE du tableau de bord : annuler une vente ou
 * corriger son paiement depuis l'historique, sortir du stock sans la preuve d'un
 * responsable. Deux sessions n'en décident jamais à la règle d'avant (droits non
 * configurés) : un tableau de bord VERROUILLÉ (ce n'est plus que le comptoir,
 * qui passe par le code d'un responsable comme une caisse appairée) et le palier
 * RÉCEPTION (la vue réduite de l'hôtel). Un droit que le patron a donné
 * explicitement (droits configurés) reste la loi. Banc :
 * tools/money-stock-access-test.mjs. */
export async function dashboardMay(request, env, merchant, perm) {
  const may = await sessionMay(request, env, merchant, perm, true);
  if (may.ok && (may.tier === 'locked' || (may.tier === 'reception' && !may.configured))) return { ...may, ok: false, counterOnly: true };
  return may;
}

/* Le garde d'une route du tableau de bord, posé DANS la route, contre le
 * merchant qu'elle utilise vraiment (corps compris). null = continuer. */
export async function sessionGuard(request, env, merchant, perm, legacy = true) {
  const may = await sessionMay(request, env, merchant, perm, legacy);
  if (may.unavailable) return permissionUnavailable();
  return may.ok ? null : permissionDenied(perm);
}

/* ── LES ROUTES ──────────────────────────────────────────────────────────────
 * Ce qu'une route du tableau de bord coûte, pour une session déverrouillée par
 * un code qui n'est pas celui du patron. Lu par tierBlock
 * (functions/auth/_session-tier.js) AVANT le palier minimal : un droit que le
 * propriétaire a donné ouvre la route, un droit retiré la ferme. Seul le compte
 * du propriétaire donne des droits (permissionEditor), et aucun intitulé de
 * poste n'en apporte : marges et paie ne s'ouvrent à un gérant que si le
 * propriétaire l'a décidé. */
const ROUTE_PERMS = [
  ['/api/sales-summary', 'GET', 'reports.revenue'],
  ['/api/loyalty-stats', 'GET', 'reports.revenue'],
  ['/api/notifications', '*', 'reports.revenue'],
  ['/api/search', 'GET', 'reports.revenue'],
  ['/api/foodcost', '*', 'reports.margins'],
  ['/api/commissions', '*', 'team.payroll'],
  ['/api/pay-statements', '*', 'team.payroll'],
  ['/api/catalog', 'POST', 'catalog.edit'],
  ['/api/inventory/counts', 'POST', 'stock.count'],
  ['/api/stock-transfers', 'POST', 'stock.receive'],
  ['/api/clients', 'POST', 'customers.edit'],
  ['/api/clients', 'DELETE', 'customers.delete'],
];
export function routePermission(path, method) {
  const m = String(method || 'GET').toUpperCase();
  const hit = ROUTE_PERMS.find(([p, verb]) => p === path && (verb === '*' || verb === m));
  return hit ? hit[2] : '';
}
export { ROUTE_PERMS };

/* Le merchant visé par la requête, pour une route du tableau de bord. */
export function askedMerchant(request) {
  try { return String(new URL(request.url).searchParams.get('merchant') || '').slice(0, 64); } catch (_) { return ''; }
}

/* ── LES DOCUMENTS ───────────────────────────────────────────────────────────
 * Un document de boutique (functions/api/store.js) s'écrit en entier ; ce qui
 * a changé dit le droit qu'il faut. Ne vaut que pour une session de tableau de
 * bord déverrouillée par le code d'une personne : le compte du propriétaire et
 * une caisse appairée (qui n'a pas de personne) gardent leurs règles. */
const DOC_KEY_PERMS = {
  procurement: { orders: 'purchases.create', invoices: 'purchases.pay', suppliers: 'suppliers.edit', receipts: 'stock.receive', returns: 'stock.receive' },
  suppliers: { list: 'suppliers.edit' },
};
const same = (a, b) => JSON.stringify(a === undefined ? null : a) === JSON.stringify(b === undefined ? null : b);
export async function docWriteGuard(request, env, merchant, feature, before, after, settingsDoc) {
  const needed = new Set();
  const keys = DOC_KEY_PERMS[feature];
  if (keys) for (const [k, perm] of Object.entries(keys)) if (!same(before && before[k], after && after[k])) needed.add(perm);
  if (settingsDoc && !same(before, after)) needed.add('settings.edit');
  if (feature === 'team') {
    const refused = await teamEditRefusal(request, env, merchant, before, after);
    if (refused) return refused;
  }
  let plan = null;
  for (const perm of needed) {
    const denied = await sessionGuard(request, env, merchant, perm);
    if (denied) return denied;
  }
  if (feature === 'team') {
    /* Fermé en cas de doute : sans plan, ou sans retenue écrite, pas d'écriture. */
    try { plan = await teamPlan(request, env, merchant, before, after); } catch (_) { return permissionUnavailable(); }
    if (plan === UNAVAILABLE) return permissionUnavailable();
    if (plan && plan.holds.length && !(await runAll(env, plan.holds))) return permissionUnavailable();
    if (plan && plan.journal.length) pendingWrites.set(request, plan.journal);
  }
  return null;
}

/* Le document `team` porte les intitulés de poste et les codes. Une session
 * qui n'est pas celle du propriétaire ne peut ni poser un intitulé de
 * propriétaire (sur qui que ce soit, à la création comme au changement), ni
 * toucher à SA propre fiche : sinon un gérant se renommerait « Propriétaire »,
 * ou se rendrait lui-même ce que le patron lui a retiré. Vaut avant comme après
 * l'activation des droits : c'est une borne, pas un droit. */
export async function teamEditRefusal(request, env, merchant, before, after) {
  const who = await sessionPerson(request, env);
  if (!who || who.owner) return null;
  try { if (await isOperator(request, env)) return null; } catch (_) {}
  if (who.unavailable) return permissionUnavailable();
  const old = new Map((Array.isArray(before && before.members) ? before.members : [])
    .filter((m) => m && m.id).map((m) => [String(m.id), m]));
  for (const m of (Array.isArray(after && after.members) ? after.members : [])) {
    if (!m || typeof m !== 'object' || m.deleted) continue;
    const prev = old.get(String(m.id || ''));
    const titled = memberTitles(m).filter((t) => Catalog.reservedTitle(t));
    if (titled.some((t) => !prev || !memberTitles(prev).includes(t))) {
      return json({ error: 'owner-title-reserved', member: memberName(m),
        message: 'Seul le propriétaire peut donner un intitulé de propriétaire.' }, 403);
    }
  }
  if (who.staff) {
    const self = matchMember(membersOf(before || {}), who.staff.name, who.staff.role);
    if (self) {
      const mine = old.get(self.key);
      const next = (Array.isArray(after && after.members) ? after.members : []).find((m) => m && String(m.id || '') === self.key);
      if (!same(mine, next)) {
        return json({ error: 'own-record-locked', member: self.name,
          message: 'Votre propre fiche se modifie depuis le compte du propriétaire.' }, 403);
      }
    }
  }
  return null;
}

/* ── QUI ÉCRIT LES DROITS ────────────────────────────────────────────────────
 * Changer des droits, c'est en donner : seul le compte du propriétaire (palier
 * propriétaire) ou un opérateur Kiwi nommé le peut, quel que soit team.manage. */
export async function permissionEditor(request, env) {
  try {
    if (await isOperator(request, env)) {
      const op = await operatorActor(request, env);
      return { ok: true, id: 'operator:' + String(op.id || '').slice(0, 80), label: String(op.label || '').slice(0, 80) };
    }
  } catch (_) { /* fall through */ }
  const who = await sessionPerson(request, env);
  if (who && who.unavailable) return { ok: false, unavailable: true };
  /* Le journal garde QUI (un identifiant typé et un nom), jamais une phrase :
     l'écran la compose dans la langue de celui qui lit (actorView). */
  if (who && who.owner && who.code) return { ok: true, id: 'code:' + who.code.id, label: String(who.code.name || '').slice(0, 80) };
  if (who && who.owner) return { ok: true, id: 'account:' + String(who.aid).slice(0, 80), label: '' };
  return { ok: false };
}

/* Qui écrit, pour le journal, quel que soit son palier. */
async function sessionActor(request, env) {
  try {
    if (await isOperator(request, env)) { const op = await operatorActor(request, env); return { owner: true, id: 'operator:' + String(op.id || '').slice(0, 80), label: String(op.label || '').slice(0, 80) }; }
  } catch (_) {}
  const editor = await permissionEditor(request, env);
  if (editor.ok) return { owner: true, id: editor.id, label: editor.label };
  const who = await sessionPerson(request, env);
  if (who && who.staff) return { owner: false, id: 'session:' + nameKey(who.staff.name), label: String(who.staff.name || '').slice(0, 80) };
  return { owner: false, id: 'session:' + String((who && who.tier) || ''), label: '' };
}

/* Un auteur du journal tel que l'écran le reçoit : { kind, name }. kind ∈
   account (le compte), code (un code « Propriétaire »), operator, session
   (un tableau de bord déverrouillé par un code d'équipe), staff (une personne
   de l'équipe, faits sans le droit). Aucune phrase : la langue est au client. */
const ACTOR_KINDS = ['account', 'code', 'operator', 'session', 'staff'];
export function actorView(id, label) {
  const kind = String(id || '').split(':')[0];
  return { kind: ACTOR_KINDS.includes(kind) ? kind : 'session', name: String(label || '').slice(0, 80) };
}
/* held_by : « raison|genre:nom » (added | retitled | code), pour que l'écran dise
   « code changé par Sara Alaoui » dans la langue de celui qui lit. */
const HOLD_REASONS = ['added', 'retitled', 'code'];
const heldByOf = (actor, reason) => ((HOLD_REASONS.includes(reason) ? reason : 'added') + '|' + String(actor.id || '').split(':')[0] + ':' + String(actor.label || '')).slice(0, 80);
export function heldByView(text) {
  let raw = String(text || ''), reason = 'added';
  const bar = raw.indexOf('|');
  if (bar > 0 && HOLD_REASONS.includes(raw.slice(0, bar))) { reason = raw.slice(0, bar); raw = raw.slice(bar + 1); }
  const at = raw.indexOf(':');
  return { ...(at < 0 ? { kind: 'session', name: raw } : actorView(raw.slice(0, at), raw.slice(at + 1))), reason };
}

/* ── LES IDENTITÉS NOUVELLES ─────────────────────────────────────────────────
 * Une fois les droits activés, une personne qu'une autre session que celle du
 * propriétaire AJOUTE (fiche d'Équipe, ou code publié par /api/config) ou
 * RETITRE n'a aucun droit tant que le propriétaire ne l'a pas revue
 * (staff_permissions.held_ts, levé par n'importe quel enregistrement de ses
 * droits). Sans cela, un gérant privé de « Rembourser » se publierait un second
 * code « Sara Deux · Gérant ». Chaque changement d'Équipe va aussi au journal,
 * à côté des changements de droits. */
function holdStmt(env, merchant, subject, actor, ts, reason) {
  /* Une personne nouvelle part de son rôle, sans surcharge ; une personne qui
     a déjà ses droits les GARDE en réserve : la retenue ne les efface pas, la
     revue du propriétaire (« Revoir », ou un enregistrement) les rend tels quels. */
  const preset = Catalog.presetForRole(subject.role);
  return env.DB.prepare(
    `INSERT INTO staff_permissions (merchant, staff_key, preset, grants, denies, name, updated_ts, updated_by, held_ts, held_by)
     VALUES (?, ?, ?, '[]', '[]', ?, ?, ?, ?, ?)
     ON CONFLICT(merchant, staff_key) DO UPDATE SET held_ts = excluded.held_ts, held_by = excluded.held_by`
  ).bind(merchant, String(subject.key).slice(0, 120), preset, String(subject.name || '').slice(0, 80),
    ts, actor.id.slice(0, 120), ts, heldByOf(actor, reason));
}
function journalStmt(env, merchant, actor, subject, label, change, ts) {
  return env.DB.prepare(
    `INSERT INTO staff_permission_audit (merchant, ts, actor, actor_label, subject, subject_label, change) VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).bind(merchant, ts, actor.id.slice(0, 120), actor.label.slice(0, 80), String(subject).slice(0, 120), String(label || '').slice(0, 80), JSON.stringify(change).slice(0, 8000));
}
/* Le plan d'un document Équipe qui change : journal pour tous, retenue pour
   les fiches ajoutées ou retitrées hors de la session du propriétaire. */
const UNAVAILABLE = Symbol('unavailable');
async function runAll(env, stmts) {
  try { if (typeof env.DB.batch === 'function') await env.DB.batch(stmts); else for (const st of stmts) await st.run(); return true; } catch (_) { return false; }
}
async function teamPlan(request, env, merchant, before, after) {
  const state = await loadState(env, merchant);
  if (state.unavailable) return UNAVAILABLE;
  if (state.missing) return null;
  const old = new Map(membersOf(before || {}).map((m) => [m.key, m]));
  const next = membersOf(after || {});
  const added = next.filter((m) => !old.has(m.key));
  const retitled = next.filter((m) => old.has(m.key) && Catalog.normRole(old.get(m.key).role) !== Catalog.normRole(m.role));
  const removed = [...old.values()].filter((m) => !next.some((n) => n.key === m.key));
  if (!added.length && !retitled.length && !removed.length) return null;
  const actor = await sessionActor(request, env);
  const ts = Date.now();
  const hold = state.configured && !actor.owner;
  const stmts = [], holds = [];
  for (const m of added) {
    if (hold && !Catalog.reservedTitle(m.role)) holds.push(holdStmt(env, merchant, m, actor, ts, 'added'));
    stmts.push(journalStmt(env, merchant, actor, 'staff:' + m.key, m.name, { kind: 'team-added', role: m.role, held: hold }, ts));
  }
  for (const m of retitled) {
    if (hold && !Catalog.reservedTitle(m.role)) holds.push(holdStmt(env, merchant, m, actor, ts, 'retitled'));
    stmts.push(journalStmt(env, merchant, actor, 'staff:' + m.key, m.name, { kind: 'team-retitled', from: old.get(m.key).role, role: m.role, held: hold }, ts));
  }
  for (const m of removed) stmts.push(journalStmt(env, merchant, actor, 'staff:' + m.key, m.name, { kind: 'team-removed', role: m.role }, ts));
  return { holds, journal: stmts };
}
const pendingWrites = new WeakMap();
/* Appelé par /api/store APRÈS une écriture réussie : le JOURNAL ne dit que ce
   qui a vraiment été écrit. Les retenues, elles, sont posées AVANT l'écriture
   (docWriteGuard) : une écriture ratée laisse au pire une retenue de trop. */
export async function afterDocWrite(request, env) {
  const stmts = pendingWrites.get(request);
  pendingWrites.delete(request);
  if (!stmts || !stmts.length || !env || !env.DB) return;
  try { if (typeof env.DB.batch === 'function') await env.DB.batch(stmts); else for (const st of stmts) await st.run(); } catch (_) {}
}
/* /api/config, avant de publier des codes. Après l'activation, hors de la
   session du propriétaire :
   · un code au nom d'une personne à intitulé de propriétaire (fiche Équipe ou
     code déjà en base) est refusé (409) : un homonyme ne se glisse pas dans
     ses pas ;
   · un code qui fait naître une identité (nom inconnu des codes, ou même nom
     sous un autre intitulé) est retenu AVANT la publication ; si la retenue
     ne s'écrit pas, rien n'est publié (503).
   Rend null, une Response de refus, ou la suite (journal) à appeler APRÈS. */
export async function codeHolds(request, env, merchant, body, ownerTitled) {
  if (!env || !env.DB || !merchant || !Array.isArray(body && body.pins)) return null;
  /* Sous le palier du patron, une ligne à intitulé RÉSERVÉ au propriétaire
     (Catalog.reservedTitle) : son CODE n'est jamais lu ni comparé, pour que la
     réponse ne dise rien de lui (sinon un gérant devinerait le code du patron
     en dix mille essais, hors des vérificateurs limités de functions/auth/_lib.js).
     · le nom d'une ligne réservée déjà en base : la ligne est ignorée telle
       quelle, quel que soit le code envoyé (la page Équipe republie ses
       collègues) ; la ligne en base ne bouge pas ;
     · un autre nom : refusé (403), rien n'est écrit.
     La décision ne dépend que du nom et de l'intitulé, jamais du code. */
  const titled = [...(Array.isArray(ownerTitled) ? ownerTitled : []), ...body.pins.filter((p) => p && Catalog.reservedTitle(p.role))];
  if (titled.length && !(await sessionTierAtLeast(request, env, 'owner'))) {
    let rows;
    try { rows = (await env.DB.prepare('SELECT name, role FROM staff_pins WHERE merchant = ?').bind(merchant).all()).results || []; }
    catch (_) { return permissionUnavailable(); }
    const reservedNames = new Set(rows.filter((r) => Catalog.reservedTitle(r.role)).map((r) => nameKey(r.name)));
    const stranger = titled.find((p) => !reservedNames.has(nameKey(p.name)));
    if (stranger) return json({ error: 'owner-title', name: String(stranger.name || '').slice(0, 60) }, 403);
    body.pins = body.pins.filter((p) => !(p && Catalog.reservedTitle(p.role)));
  }
  const state = await loadState(env, merchant);
  if (state.unavailable) return permissionUnavailable();
  if (state.missing || !state.configured) return null;
  const actor = await sessionActor(request, env);
  if (actor.owner) return null;
  let before = [], members = [];
  try {
    before = (await env.DB.prepare('SELECT name, role FROM staff_pins WHERE merchant = ?').bind(merchant).all()).results || [];
    members = await teamMembers(env, merchant);
  } catch (_) { return permissionUnavailable(); }
  const ownerNames = new Set([...before, ...members].filter((r) => Catalog.reservedTitle(r.role)).map((r) => nameKey(r.name)).filter(Boolean));
  const homonym = body.pins.find((p) => p && typeof p === 'object' && !Catalog.reservedTitle(p.role) && ownerNames.has(nameKey(p.name)));
  if (homonym) return json({ error: 'owner-name', name: String(homonym.name || '').slice(0, 60) }, 409);
  const had = new Map(before.map((r) => [nameKey(r.name), Catalog.normRole(r.role)]));
  const candidates = body.pins.filter((p) => p && typeof p === 'object' && String(p.name || '').trim() && !Catalog.reservedTitle(p.role)).slice(0, 60);
  const fresh = [], changed = new Set();
  for (const p of candidates) {
    const role = Catalog.normRole(String(p.role || '').trim().slice(0, 24) || 'staff');
    if (had.get(nameKey(p.name)) !== role) { fresh.push(p); continue; }
    /* Même nom, même intitulé : le CODE a-t-il changé ? La comparaison reste
       dans SQL (empreintes de staff_pins, comme la publication) : aucun code ne
       remonte, seuls des identifiants. Un code changé par un autre que le
       patron : retenue jusqu'à sa revue, et « code changé » au journal. */
    const code = String(p.code || p.pin || '').trim();
    let marks;
    try { marks = [...await pinHashes(env, merchant, code), code]; } catch (_) { continue; }   // code invalide : la publication l'écarte
    let same = false;
    try {
      const rows = (await env.DB.prepare('SELECT name FROM staff_pins WHERE merchant = ? AND pin IN (' + marks.map(() => '?').join(',') + ')')
        .bind(merchant, ...marks).all()).results || [];
      same = rows.some((r) => nameKey(r.name) === nameKey(p.name));
    } catch (_) { same = false; }   // illisible : traité comme changé (fermé)
    if (!same) { fresh.push(p); changed.add(p); }
  }
  if (!fresh.length) return null;
  const ts = Date.now(), holds = [], journal = [];
  for (const p of fresh) {
    const role = String(p.role || '').trim().slice(0, 24) || 'staff';
    let subject;
    try { subject = await subjectFor(env, merchant, { name: String(p.name).trim().slice(0, 60), role }); } catch (_) { return permissionUnavailable(); }
    const from = had.get(nameKey(p.name));
    holds.push(holdStmt(env, merchant, { ...subject, role }, actor, ts, changed.has(p) ? 'code' : from ? 'retitled' : 'added'));
    journal.push(journalStmt(env, merchant, actor, 'staff:' + subject.key, subject.name,
      changed.has(p) ? { kind: 'code-changed', role, held: true }
        : { kind: from ? 'code-retitled' : 'code-added', role, ...(from ? { from } : {}), held: true }, ts));
  }
  if (!(await runAll(env, holds))) return permissionUnavailable();
  return async () => { await runAll(env, journal); };
}

/* ── LES FAITS DÉJÀ ACCOMPLIS ────────────────────────────────────────────────
 * Une remise encaissée, des espèces sorties du tiroir, une journée clôturée :
 * l'argent a déjà bougé. Refuser l'écriture ne le ferait pas revenir, cela
 * retirerait seulement la trace des livres (même règle que la vente,
 * functions/api/_sale-truth.js). La caisse demande donc le code d'un
 * responsable AVANT ; ici, ce qui arrive sans le droit est inscrit au journal
 * des droits du propriétaire (« fait sans le droit »).
 *
 * L'AUTEUR EST PROUVÉ, JAMAIS DÉCLARÉ. Le seul auteur reconnu est celui d'une
 * preuve signée par /api/pin/verify pour ce commerce : la preuve du GESTE
 * qu'un code vient de couvrir (actProof : acte, montant, sens, un seul fait,
 * functions/api/_act-proof.js), ou celle de la personne en poste (sellerProof,
 * valable le temps d'un service). Toutes deux sont jugées à l'heure où le
 * serveur reçoit le fait, jamais à l'heure que la caisse déclare. Un
 * identifiant envoyé par la caisse n'est qu'un dire, gardé dans le détail :
 * sans preuve valable, le fait est inscrit « auteur non prouvé ».
 * Une seule ligne par fait : `ref` est l'identifiant de la vente ou du
 * mouvement, rejouer ne double rien. */
export async function provenActor(env, merchant, proofs, fact) {
  /* L'heure qui juge est celle de la RÉCEPTION, jamais celle que la caisse
     déclare : une preuve vue il y a une heure ne couvre pas un fait antidaté. */
  const received = Date.now();
  const p = proofs && typeof proofs === 'object' ? proofs : {};
  if (typeof p.actProof === 'string' && p.actProof) {
    const act = await consumeActProof(env, merchant, p.actProof, fact, received);
    if (act) return { id: act.id.slice(0, 96), name: act.name, role: act.role, via: 'act' };
  }
  if (env && env.AUTH_SECRET && typeof p.sellerProof === 'string' && p.sellerProof && p.sellerProof.length <= 2048) {
    try {
      const seller = await readTillSellerProof(p.sellerProof, env.AUTH_SECRET, merchant, received);
      if (seller && seller.id) return { id: seller.id, name: seller.name, role: '', via: 'seller' };
    } catch (_) {}
  }
  return null;
}

export async function flagUnauthorized(env, merchant, proven, perm, ref, detail) {
  try {
    if (!env || !env.DB || !merchant || !ref) return false;
    /* Un accord du patron depuis son téléphone (functions/api/_owner-approvals.js) :
       la preuve du geste est signée en son nom, rien à inscrire. */
    if (proven && proven.via === 'act' && proven.id === OWNER_ACTOR_ID) return false;
    const state = await loadState(env, merchant);
    if (state.unavailable || !state.configured) return false;
    let subject = null;
    if (proven && proven.id) {
      const pin = await env.DB.prepare('SELECT name, role FROM staff_pins WHERE id = ? AND merchant = ? LIMIT 1')
        .bind(String(proven.id).slice(0, 96), merchant).first();
      if (pin) {
        const who = { name: String(pin.name || proven.name || ''), role: String(pin.role || '') };
        const subj = await subjectFor(env, merchant, who);
        /* Seule la preuve du GESTE couvre. La preuve de la personne en poste
           (sellerProof) nomme l'auteur, mais ne vaut pas accord : sans code
           pour CE geste, le fait est inscrit, « sans code » s'il avait le droit. */
        const has = permsIn(state, subj).perms.includes(perm);
        if (has && proven.via === 'act') return false;
        if (has) detail = { ...(detail || {}), noCode: true };
        subject = subj;
      }
    }
    const key = subject ? 'staff:' + subject.key : 'staff:unproven';
    const label = subject ? subject.name : 'Auteur non prouvé';
    const change = JSON.stringify({ kind: 'unauthorized', permission: perm, ref: String(ref).slice(0, 96),
      ...(subject ? {} : { unproven: true }), ...(detail || {}) }).slice(0, 4000);
    await env.DB.prepare(
      `INSERT INTO staff_permission_audit (merchant, ts, actor, actor_label, subject, subject_label, change)
       SELECT ?, ?, ?, ?, ?, ?, ? WHERE NOT EXISTS (
         SELECT 1 FROM staff_permission_audit WHERE merchant = ? AND subject = ? AND change = ?)`
    ).bind(merchant, Date.now(), key, label, key, label, change, merchant, key, change).run();
    return true;
  } catch (_) { return false; }
}

/* La remise d'une vente, jugée contre le seuil libre de la boutique. */
export async function flagDiscountPermission(env, merchant, saleId, proven, grossCents, discountCents, claimedActor) {
  const gross = Number(grossCents) || 0, off = Number(discountCents) || 0;
  if (!(gross > 0 && off > 0)) return false;
  const state = await loadState(env, merchant);
  if (state.unavailable || !state.configured) return false;
  const pct = Math.round((off / gross) * 1000) / 10;
  if (pct <= state.freeDiscountPct) return false;
  return flagUnauthorized(env, merchant, proven, 'sales.discount', saleId,
    { percent: pct, limit: state.freeDiscountPct, discountCents: off, ...(claimedActor ? { claimed: String(claimedActor).slice(0, 96) } : {}) });
}
