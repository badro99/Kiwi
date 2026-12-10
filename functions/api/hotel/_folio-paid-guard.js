/* ── QUI MARQUE UN FOLIO « RÉGLÉ » ───────────────────────────────────────────
 *
 * La garde de départ (functions/api/hotel/_stay-balance.js › stayBalance) compte
 * comme payée toute ligne de folio portant `paid: true` dans le document `rooms`.
 * Ce document s'écrit aussi depuis une caisse appairée : une caisse pouvait donc
 * marquer un séjour réglé sans un dirham encaissé et faire partir le client
 * sans l'accord du patron (revue CodeRabbit du 9 déc. 2026).
 *
 * Règle : les folios appartiennent à la réception (la session du compte qui
 * possède ce commerce, tableau déverrouillé, palier réception ou plus) et aux
 * opérateurs Kiwi. La caisse de l'hôtel ne fait que relire et renvoyer le
 * document (elle poste ses extras par /api/hotel/room-charges) : venant d'elle,
 * les folios redeviennent la copie serveur, telle quelle. Garder seulement le
 * drapeau « réglé » ne suffisait pas (revue du 10 déc.) : retirer une ligne
 * due, en baisser le montant, ajouter une ligne négative ou retirer le folio
 * entier (la garde de départ se tait alors) faisaient partir le client aussi. */
import { ownerMerchant } from '../_private.js';
import { sessionTierAtLeast } from '../../auth/_session-tier.js';
import { isOperator } from '../../auth/_lib.js';

export async function foliosFromDesk(request, env, merchant) {
  try { if (await isOperator(request, env)) return true; } catch (_) { /* pas opérateur */ }
  try {
    if ((await ownerMerchant(request, env, merchant)) !== merchant) return false;
    return await sessionTierAtLeast(request, env, 'reception');
  } catch (_) { return false; }
}

/* `current` : la copie serveur (null s'il n'y en a pas) ; `next` : le document
 * reçu, modifié sur place. */
export function keepServerFolios(current, next) {
  if (!next || typeof next !== 'object') return next;
  if (current && current.folios !== undefined) next.folios = JSON.parse(JSON.stringify(current.folios));
  else if (next.folios !== undefined) next.folios = Array.isArray(next.folios) ? [] : {};
  return next;
}
