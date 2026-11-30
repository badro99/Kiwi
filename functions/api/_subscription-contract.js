/* Le contrat d'abonnement d'un commerce, tel que la console God Mode l'a posé
 * dans merchant_config (subscription_kind, billing_cycle, subscription_start,
 * subscription_end, trial_start, trial_end, mrr).
 *
 * « Mon Kiwi » disait à tout le monde « Facturé mensuellement · sans
 * engagement », un compte annuel ou à l'essai compris, et ne donnait ni le
 * prix convenu ni la date de la prochaine échéance (Fable, 30 nov. 2026).
 * GET /api/config renvoie maintenant ce contrat au propriétaire seulement
 * (sa session, un autre de ses commerces, l'opérateur) ; une caisse appairée
 * n'en a pas besoin. Requête à part et silencieuse : une base sans ces
 * colonnes rend null et le reste de la configuration part quand même.
 *
 * Ce n'est pas un historique de factures : Kiwi n'en tient pas dans D1.
 * `periods` est l'échéancier que le contrat implique, rien de plus. */
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const day = (v) => (DAY.test(String(v || '')) ? String(v) : '');

/* YYYY-MM-DD + n mois, le jour ramené à la fin d'un mois plus court (31 janv. + 1 = 28 ou 29 févr.). */
export function addMonths(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(d, last));
  return first.toISOString().slice(0, 10);
}

/* La prochaine échéance : la fin d'essai pour un essai ; la fin de contrat
   posée si elle est à venir ; sinon le prochain anniversaire du début selon le
   cycle. Rien quand le contrat ne permet pas de le savoir. */
export function nextRenewal(c, today) {
  if (!c) return '';
  if (c.kind === 'trial') return c.trialEnd && c.trialEnd >= today ? c.trialEnd : '';
  if (c.end && c.end >= today) return c.end;
  if (!c.start || !c.cycleSet) return '';
  const step = c.cycle === 'annual' ? 12 : 1;
  for (let i = 1; i <= 1200; i++) {
    const at = addMonths(c.start, step * i);
    if (at > today) return at;
  }
  return '';
}

/* Les périodes déjà ouvertes du contrat, la plus récente d'abord (12 au plus).
   `to` est le premier jour de la période suivante. */
export function periods(c, today, max = 12) {
  if (!c || c.kind === 'trial' || !c.start || !c.cycleSet || c.start > today) return [];
  const step = c.cycle === 'annual' ? 12 : 1;
  const out = [];
  for (let i = 0; i < 1200; i++) {
    const from = addMonths(c.start, step * i);
    if (from > today || (c.end && from >= c.end)) break;
    out.push({ from, to: addMonths(c.start, step * (i + 1)) });
  }
  return out.reverse().slice(0, max);
}

/* Le contrat lisible par l'écran du propriétaire, ou null. `monthly` est le
   montant convenu par mois (la colonne mrr, qui l'emporte sur le tarif public
   du palier : une remise consentie s'y lit) ; null quand rien n'est posé. */
export function shapeContract(row, today) {
  if (!row) return null;
  const c = {
    kind: row.subscription_kind === 'trial' ? 'trial' : 'paid',
    cycle: row.billing_cycle === 'annual' ? 'annual' : 'monthly',
    cycleSet: row.billing_cycle === 'annual' || row.billing_cycle === 'monthly',
    start: day(row.subscription_start),
    end: day(row.subscription_end),
    trialStart: day(row.trial_start),
    trialEnd: day(row.trial_end),
    monthly: Number.isFinite(Number(row.mrr)) && Number(row.mrr) > 0 ? Math.round(Number(row.mrr)) : null,
  };
  c.renews = nextRenewal(c, today);
  c.periods = periods(c, today);
  return c;
}

export async function subscriptionContract(env, merchant, today) {
  try {
    const row = await env.DB.prepare(
      'SELECT subscription_kind, billing_cycle, subscription_start, subscription_end, trial_start, trial_end, mrr FROM merchant_config WHERE merchant = ?'
    ).bind(merchant).first();
    return shapeContract(row, today || new Date().toISOString().slice(0, 10));
  } catch (_) { return null; }
}
