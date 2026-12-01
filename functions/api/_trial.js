/* L'essai gratuit de 15 jours qui démarre seul à l'inscription.
 *
 * Avant : un nouvel établissement naissait « en attente » (status 'pending') et
 * restait bloqué jusqu'à ce qu'un opérateur tape à la main des dates d'essai
 * dans God Mode. Maintenant (propriétaire, 1er déc. 2026) :
 *   · la fiche qui naît d'une inscription reçoit subscription_kind 'trial',
 *     trial_start (aujourd'hui, heure du Maroc), trial_end (+14 jours, le
 *     quinzième jour compris) et trial_days 15. Son status reste 'pending' :
 *     c'est la marque d'un essai automatique, que l'opérateur lève en activant ;
 *   · pendant l'essai, tout marche comme sur un magasin actif ;
 *   · l'essai fini, le tableau de bord passe en lecture seule (le panneau
 *     d'activation, assets/entitlements-v2.js) mais la caisse continue de
 *     vendre et de clôturer : le serveur ne refuse rien à une fiche d'essai,
 *     même échue (« close never blocks », jamais de caisse bloquée) ;
 *   · une fiche 'pending' sans essai (créée avant ce changement) garde
 *     exactement l'ancien comportement.
 * Un essai posé à la main sur un magasin ACTIF garde son compte à rebours à
 * l'écran mais ne verrouille jamais rien : seul l'opérateur décide de ce compte.
 * tools/trial-lifecycle-test.mjs */
import { businessDate, addBusinessDays } from './_business-day.js';

export const TRIAL_DAYS = 15;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/* Le jour civil au Maroc (coupure à minuit, loi horaire de _zone-law.js). */
export function moroccoDay(now = Date.now()) {
  return businessDate(now, 0);
}

/* La fenêtre d'un essai qui commence maintenant : le quinzième jour compris. */
export function trialWindow(now = Date.now()) {
  const start = moroccoDay(now);
  return { start, end: addBusinessDays(start, TRIAL_DAYS - 1), days: TRIAL_DAYS };
}

/* L'essai d'une fiche merchant_config, ou null si elle n'en a pas.
 *   daysLeft : jours restants, aujourd'hui compris (1 = dernier jour, 0 = fini) ;
 *   expired  : la date de fin est passée ;
 *   auto     : essai de l'inscription (status 'pending'), le seul qui verrouille. */
export function trialOf(row, today) {
  if (!row || String(row.subscription_kind || '') !== 'trial') return null;
  const end = String(row.trial_end || '');
  if (!DAY.test(end) || !DAY.test(String(today || ''))) return null;
  const left = Math.round((Date.parse(end + 'T00:00:00Z') - Date.parse(today + 'T00:00:00Z')) / 86400000) + 1;
  return {
    end,
    daysLeft: Math.max(0, left),
    expired: left <= 0,
    auto: String(row.status || '') === 'pending',
  };
}

/* Les colonnes de l'essai d'une fiche, sans jamais lever : une base sans ces
 * colonnes (ou une erreur de lecture) répond null, comme une fiche sans essai. */
export async function readTrial(env, merchant) {
  try {
    const row = await env.DB.prepare(
      'SELECT status, subscription_kind, trial_end FROM merchant_config WHERE merchant = ?'
    ).bind(String(merchant || '')).first();
    return row || null;
  } catch (_) { return null; }
}

/* Une fiche 'pending' qui porte un essai n'est pas « en attente » pour le
 * serveur : elle vend, écrit et clôture, essai couru ou échu. */
export async function pendingIsTrial(env, merchant) {
  const row = await readTrial(env, merchant);
  return !!(row && String(row.subscription_kind || '') === 'trial' && DAY.test(String(row.trial_end || '')));
}

/* Pose l'essai sur une fiche qui vient de naître. N'écrase jamais un contrat :
 * la condition SQL exige une fiche 'pending' sans genre ni fin d'essai. */
export async function startTrial(env, merchant, accountId, now = Date.now()) {
  const w = trialWindow(now);
  try {
    const r = await env.DB.prepare(
      `UPDATE merchant_config
          SET subscription_kind = 'trial', trial_start = ?, trial_end = ?, trial_days = ?, updated_ts = ?
        WHERE merchant = ? AND account_id = ? AND status = 'pending'
          AND subscription_kind IS NULL AND trial_end IS NULL`
    ).bind(w.start, w.end, w.days, now, merchant, accountId).run();
    return Number(r && r.meta && r.meta.changes || 0) > 0 ? w : null;
  } catch (_) { return null; }
}
