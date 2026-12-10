/* ── QUI MARQUE UN FOLIO « RÉGLÉ » ───────────────────────────────────────────
 *
 * La garde de départ (functions/api/hotel/_stay-balance.js › stayBalance) compte
 * comme payée toute ligne de folio portant `paid: true` dans le document `rooms`.
 * Ce document s'écrit aussi depuis une caisse appairée : une caisse pouvait donc
 * marquer un séjour réglé sans un dirham encaissé et faire partir le client
 * sans l'accord du patron (revue CodeRabbit du 9 déc. 2026).
 *
 * Règle : seule la réception (la session du compte qui possède ce commerce,
 * tableau déverrouillé, palier réception ou plus) ou un opérateur Kiwi fait
 * passer une ligne de « à régler » à « réglé ». Venant d'ailleurs, une ligne qui
 * n'était pas réglée dans la copie serveur le redevient ; une ligne déjà réglée
 * le reste ; rien d'autre ne change. */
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

const folioKey = (f) => String((f && (f.stayId || f.room)) || '');
const lineKey = (l) => JSON.stringify([l && l.t, l && l.label, l && l.qty, l && l.amt, l && l.src]);

/* `current` : la copie serveur ; `next` : le document reçu, modifié sur place. */
export function keepFolioPaid(current, next) {
  const before = new Map();
  const curFolios = current && current.folios;
  for (const f of Array.isArray(curFolios) ? curFolios : Object.values(curFolios || {})) {
    const paid = new Map();
    for (const l of (f && Array.isArray(f.lines) ? f.lines : [])) if (l && l.paid === true) paid.set(lineKey(l), (paid.get(lineKey(l)) || 0) + 1);
    before.set(folioKey(f), paid);
  }
  const nextFolios = next && next.folios;
  for (const f of Array.isArray(nextFolios) ? nextFolios : Object.values(nextFolios || {})) {
    const paid = before.get(folioKey(f)) || new Map();
    for (const l of (f && Array.isArray(f.lines) ? f.lines : [])) {
      if (!l || l.paid !== true) continue;
      const k = lineKey(l), left = paid.get(k) || 0;
      if (left > 0) paid.set(k, left - 1); else l.paid = false;
    }
  }
  return next;
}
