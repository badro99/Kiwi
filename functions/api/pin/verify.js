// POST /api/pin/verify — verify a candidate staff PIN server-side.
// Body JSON: { merchant, pin }  → this store's roster (till, owner, operator)
//            { pin }            → account-wide, session-derived (the dashboard lock)
//
// The second shape exists because the dashboard spans every établissement on the
// account while codes are filed per boutique. It used to be answered by shipping
// the codes to the browser (GET /api/config?accountPins=owners) and comparing them
// there; the comparison now happens here, so no four-digit code ever leaves D1.
// Both shapes are rate-limited and answer with an identity, never with a code.
import {
  verifyAccountPin, employeeRoleOpensDashboard,
  managerRefundProof, managerStockProof, tillActorProof, employeeRoleOpensTill,
  faceAccessTier, faceMarkState, json,
} from '../../auth/_lib.js';
import { recordSessionTier } from '../../auth/_session-tier.js';
import { readAccountSession, sessionLockState, unlockSession } from '../../auth/_dashboard-lock.js';
import { tillSellerProof } from '../_seller.js';
import { priceListProof } from '../_price-list-sale.js';
import { decide, Catalog } from '../_permissions.js';
import { tillActProof, ACT_KINDS } from '../_act-proof.js';
import { verifyStaffCredential, tillShiftProof, isShiftProof, shiftActAllowed, endShift } from '../../auth/_till-shift.js';
import { discountByDepartment } from '../../auth/_dashboard-door.js';

export async function onRequestPost(context) {
  const { request, env } = context;
  if (!env || !env.DB) return json({ error: 'not-configured' }, 503);

  let body;
  try { body = await request.json(); } catch (_) { return json({ error: 'bad-json' }, 400); }

  const merchant = String(body && body.merchant || '').trim();
  const pin = String(body && body.pin || '').trim();

  if (!pin) return json({ error: 'missing-fields' }, 400);
  /* Une preuve de poste ne vaut que pour un geste (functions/auth/_till-shift.js) :
     sans acte, elle rouvrirait la caisse au nom du responsable. */
  if (isShiftProof(pin) && !(body && body.action)) return json({ error: 'shift-needs-action' }, 400);
  if (isShiftProof(pin) && !shiftActAllowed(body.action.kind, Catalog.ACTION_PERM, ACT_KINDS)) return json({ error: 'shift-unknown-act' }, 400);

  // No merchant named ⇒ ask the signed-in account's whole estate. Not a widening:
  // verifyAccountPin derives the store list from the session's own registry and
  // refuses outright without a session.
  const verified = merchant
    ? await verifyStaffCredential(request, env, merchant, pin, { requireTill: true, actKind: String((body && body.action && body.action.kind) || '') })
    : await verifyAccountPin(request, env, pin);

  if (!verified.ok) {
    if (verified.response) return verified.response;
    /* `configured: false` : le compte n'a encore AUCUN code, la porte du dashboard
       peut le laisser rejoindre son installation. Jamais rapporté dans l'autre
       sens, ni pour la forme « boutique » (le comptoir n'en a que faire). Un
       compte sans code n'a pas de verrou serveur : s'il en restait un (codes
       retirés depuis), il tombe ici, sinon la session resterait enfermée. */
    const reopened = !merchant && verified.configured === false ? await unlockSession(request, env) : false;
    return json({ error: verified.error, ...(verified.configured === false ? { configured: false } : {}), ...(reopened ? { unlocked: true } : {}) }, verified.status);
  }

  const action = body && body.action;
  /* La caisse se verrouille ou change de personne : la preuve meurt ici. */
  if (isShiftProof(pin) && action.kind === 'end-shift') {
    try { await endShift(request, env, merchant); } catch (_) { return json({ error: 'shift-unavailable' }, 503); }
    return json({ ok: true, ended: true });
  }
  /* Un code vient d'ouvrir la caisse : le jeton de l'appareil tourne avant la réponse. */
  let shiftExtra = {};
  if (merchant && !action && !isShiftProof(pin)) {
    try {
      const discountOnly = !employeeRoleOpensDashboard(verified.staff.role) && await discountByDepartment(env, merchant, verified.staff);
      const shiftProof = await tillShiftProof(request, env, merchant, verified.staff, Date.now(), { discountOnly });
      if (shiftProof) shiftExtra = { shiftProof };
    }
    catch (_) { return json({ error: 'shift-unavailable' }, 503); }
  }

  let approval = '';
  /* Qui peut valider : la règle d'avant (un rôle du tableau de bord) tant que
     la boutique n'a pas configuré ses droits, puis le droit de la personne
     (functions/api/_permissions.js › decide). Un caissier à qui le patron a
     donné « Rembourser » valide donc avec son propre code ; un gérant à qui il
     l'a retiré ne le peut plus. */
  const kindPerm = merchant && action && Catalog.ACTION_PERM[String(action.kind || '')];
  /* Règle d'avant : un rôle du tableau de bord, et pour la seule remise un
     caissier du département Management (_dashboard-door.js › discountByDepartment). */
  const legacy = employeeRoleOpensDashboard(verified.staff.role)
    || (kindPerm === 'sales.discount' && await discountByDepartment(env, merchant, verified.staff));
  const ruling = kindPerm ? await decide(env, merchant, verified.staff, kindPerm, legacy) : null;
  if (ruling && ruling.unavailable) return json({ error: 'permissions-unavailable' }, 503);
  if (merchant && action && action.kind === 'refund' && ruling && ruling.ok) {
    approval = await managerRefundProof(env.AUTH_SECRET, {
      merchant, staffId: verified.staff.id, staffName: verified.staff.name, staffRole: verified.staff.role,
      refundId: action.refundId, originalSaleId: action.originalSaleId, amountCents: action.amountCents,
      refundMethod: action.refundMethod, windowOverride: action.windowOverride === true,
    });
  }

  /* Un mouvement de stock discrétionnaire déclaré au comptoir : la capacité est
   * liée aux identifiants exacts des mouvements, donc elle n'autorise pas une
   * autre sortie que celle qu'on vient de montrer au responsable. */
  if (!approval && merchant && action && action.kind === 'inventory' && ruling && ruling.ok) {
    approval = await managerStockProof(env.AUTH_SECRET, {
      merchant, staffId: verified.staff.id, staffName: verified.staff.name,
      staffRole: verified.staff.role, movementIds: action.movementIds,
    });
  }

  /* Un changement de tarif au comptoir (le prix de gros pour ce client) : la
   * preuve est liée à ce magasin et à CE tarif ; /api/sale la relit sur la vente. */
  if (!approval && merchant && action && action.kind === 'price-list'
      && employeeRoleOpensDashboard(verified.staff.role)) {
    approval = await priceListProof(env.AUTH_SECRET, merchant, verified.staff, String(action.listId || ''));
  }

  /* The dashboard lock (no merchant): a code just proven at owner or manager tier
   * earns the Face ID mark for THAT tier, so the native app can enrol Face ID on
   * this proof and nothing else. /api/pin/face only confirms it. No code in it. */
  let faceMark = '';
  let unlocked = false;
  if (!merchant) {
    const tier = faceAccessTier(verified.staff.role);
    /* Ce code vient d'ouvrir le tableau de bord de CET appareil : son palier est
       celui que les routes du patron liront (functions/auth/_session-tier.js). Un
       rôle sans palier patron ou gérant tombe au plus bas, jamais à l'ancien. */
    const recorded = await recordSessionTier(request, env, tier || 'reception', verified.staff.id);
    /* Et il rouvre le verrou serveur (functions/auth/_dashboard-lock.js), mais
       seulement si son palier est inscrit : sans ligne, la session se lirait
       « patron ». Inscription ratée sur une session verrouillée : 503, la porte
       reste fermée et le code se retape. */
    if (recorded) unlocked = await unlockSession(request, env);
    else if ((await sessionLockState(env, await readAccountSession(request, env))).locked) return json({ error: 'tier-unavailable' }, 503);
    if (tier) {
      try { const st = await faceMarkState(request, env, tier); if (st.status === 'ok') faceMark = st.mark || ''; } catch (_) {}
    }
  }

  return json({
    ok: true,
    staff: verified.staff,
    ...(faceMark ? { faceMark } : {}),
    ...(unlocked ? { unlocked: true } : {}),
    ...(merchant && employeeRoleOpensTill(verified.staff.role) ? { actorProof: await tillActorProof(env.AUTH_SECRET, merchant, verified.staff) } : {}),
    /* Commissions vendeurs : la preuve que CETTE personne tient la caisse ; /api/sale en tire le vendeur.
       Seulement quand le code OUVRE la caisse (sans acte) : un accord donné au
       pavé pour un geste ne fait pas de son auteur la personne en poste. */
    ...(merchant && !action && employeeRoleOpensTill(verified.staff.role) ? { sellerProof: await tillSellerProof(env.AUTH_SECRET, merchant, verified.staff) } : {}),
    /* Un gérant ou un propriétaire qui OUVRE la caisse avec son code : la preuve
       de poste, que la caisse présentera à la place de son code tant qu'il tient
       la caisse (functions/auth/_till-shift.js). Jamais refaite depuis une preuve. */
    ...shiftExtra,
    ...(approval ? { approval } : {}),
    /* Espèces, tiroir, clôture, remise : la preuve de CE geste (acte, montant,
       sens), valable pour un seul fait (functions/api/_act-proof.js). */
    ...(merchant && action && ruling && ruling.ok && ACT_KINDS.has(String(action.kind || ''))
      ? { actProof: await tillActProof(env.AUTH_SECRET, merchant, verified.staff, action) } : {}),
    /* La caisse sait si CE code couvre l'acte demandé (aucun code dedans). */
    /* Le verdict pour le SEUL droit demandé (action.kind) : jamais la liste
       entière, pour qu'un accord ne serve pas à un autre acte. */
    ...(ruling ? { permission: { id: kindPerm, granted: !!ruling.ok, configured: !!ruling.configured } } : {}),
    ...(verified.merchant ? { merchant: verified.merchant } : {}),
  });
}
