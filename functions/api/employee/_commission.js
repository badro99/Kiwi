/* App employé › « Mes ventes » : les ventes et la commission du mois du vendeur
 * connecté (GET /api/employee?view=commission).
 *
 * Les chiffres sont ceux d'Équipe › Commissions côté propriétaire
 * (functions/api/commissions.js › periodReport) : même assiette, mêmes
 * remboursements, même taux de la fiche Équipe ce mois-là. Le vendeur n'en reçoit que sa
 * propre ligne. Le sondage de l'app (toutes les quelques secondes) ne dit que si
 * la carte existe (`cardFor`, sans requête) ; le calcul se fait à la demande.
 * Commerce sans l'option « Commissions vendeurs », ou vendeur sans taux : rien.
 * tools/employee-commission-test.mjs */
import { periodReport } from '../commissions.js';
import { memberRate } from '../_commissions.js';
import { businessDate, merchantZone, merchantCutoff } from '../_business-day.js';

function optionOn(cfg) {
  try { return JSON.parse((cfg && cfg.features) || '{}').sellerCommissions === true; } catch (_) { return false; }
}

/* Ce que le sondage annonce : { rate } du mois en cours (« 2026-12 »), ou null. */
export function cardFor(cfg, member, month) {
  if (!optionOn(cfg) || !member) return null;
  const rate = memberRate(member, month);
  return rate == null ? null : { rate };
}

export async function myCommission(request, env, merchant, member, cfg, now = Date.now()) {
  if (!optionOn(cfg)) return { ok: true, commissions: false };
  if (!member) return { ok: true, commissions: true, rated: false };
  const [zone, cutoff] = await Promise.all([merchantZone(env, merchant), merchantCutoff(env, merchant)]);
  const to = businessDate(now, cutoff, zone), from = to.slice(0, 8) + '01', rate = memberRate(member, to.slice(0, 7));
  if (rate == null) return { ok: true, commissions: true, rated: false };
  const out = await periodReport(request, env, merchant, from, to);
  if (out.error || !out.report) return { ok: false, error: out.error || 'db' };
  const row = out.report.sellers.find((s) => s.memberId && s.memberId === String(member.id || '')) || {};
  return { ok: true, commissions: true, rated: true, from, to, rate,
    tickets: Number(row.tickets) || 0, netCents: Number(row.netCents) || 0, commissionCents: Math.max(0, Number(row.commissionCents) || 0) };
}
