/* Table réglée, clients encore assis (God mode › tableStaysPaid, « Table réglée,
 * clients encore à table »).
 *
 * Browse, 5 déc. 2026 : des clients paient puis restent assis, et commandent
 * parfois une autre tournée. Le plan les montrait « Libre » dès le paiement, sur
 * la caisse comme sur les téléphones. Avec l'interrupteur, une table payée reste
 * « Réglée » (statut `khlass`, couverts gardés) jusqu'à ce qu'un serveur ou la
 * caisse la libère, ou qu'une nouvelle commande la rouvre. Filet de sécurité :
 * trente minutes après le paiement sans nouvelle commande, elle redevient libre
 * partout, même si aucune caisse n'est allumée pour la libérer.
 *
 * Éteint par défaut, allumé par défaut pour Browse seulement. Un réglage écrit
 * dans God mode (true ou false) l'emporte toujours sur ce défaut. Les mêmes
 * règles vivent côté caisse (assets/caisse-floor/bill-panel.js) et côté
 * téléphone serveur (assets/serveur-paid-stay.js) ; tools/paid-stay-test.mjs
 * vérifie qu'elles disent la même chose. */

export const PAID_STAY_MS = 30 * 60 * 1000;
export const PAID_STAY_ON_FOR = Object.freeze(['browse']);

export function paidStayOn(features, merchant) {
  const f = features && typeof features === 'object' ? features : {};
  if (f.tableStaysPaid === true) return true;
  if (f.tableStaysPaid === false) return false;
  return PAID_STAY_ON_FOR.includes(String(merchant || '').trim().toLowerCase());
}

export async function paidStayFor(env, merchant) {
  let features = {};
  try {
    const row = await env.DB.prepare('SELECT features FROM merchant_config WHERE merchant = ?').bind(merchant).first();
    features = JSON.parse((row && row.features) || '{}') || {};
  } catch (_) { features = {}; }
  return paidStayOn(features, merchant);
}

/* Lecture du plan partagé : une table « Réglée » depuis plus de trente minutes
 * se lit libre. Le document n'est pas réécrit ; l'horodatage avancé de trente
 * minutes fait que les téléphones et la caisse prennent ce nouvel état comme
 * plus récent que celui qu'ils ont déjà. */
export function expirePaidStates(states, now = Date.now()) {
  const src = states && typeof states === 'object' ? states : {};
  const out = {};
  Object.keys(src).forEach((key) => {
    const s = src[key];
    const ts = Number(s && s.ts) || 0;
    out[key] = s && s.status === 'khlass' && ts && now - ts > PAID_STAY_MS
      ? { ...s, status: 'khawya', covers: 0, ts: ts + PAID_STAY_MS, expired: true }
      : s;
  });
  return out;
}
