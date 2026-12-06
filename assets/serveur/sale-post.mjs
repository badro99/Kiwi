/* Une réponse perdue n'est pas un refus (rework serveur, 6 déc. 2026).
 *
 * POST /api/sale pour une addition entière ou une part de partage. La vente a
 * quitté le téléphone et la réponse n'est jamais revenue (un 5xx du bord, la
 * connexion coupée en pleine requête) : elle est peut-être dans les livres,
 * et pourtant le téléphone disait « paiement non enregistré, réessayez ». Un
 * serveur qui le croit repasse la carte du client au terminal.
 *
 * Le téléphone rejoue donc lui-même la même vente, une fois, après une courte
 * pause : l'identifiant de paiement est stable et le serveur n'écrit jamais
 * deux fois le même (functions/api/sale.js). Déjà écrite, la relance répond
 * « ok » et la table se ferme comme d'habitude. Seul un second silence
 * remonte `unconfirmed` (« non confirmé, ne repassez pas la carte »).
 *
 * Jamais rejoué : un refus explicite (4xx, `refused`), une requête annulée,
 * un délai dépassé (15 s déjà attendues : la relance reste au serveur, qui
 * rejoue le même identifiant), un téléphone qui se sait hors ligne. Un échec
 * avant tout envoi (ce module injoignable) reste un échec hors ligne côté
 * appelant : rien n'est parti.
 *
 * Module à part, chargé à la demande : écrit quand assets/serveur/service.js
 * n'acceptait aucune nouvelle fonction (avant l'étape 3 du rework serveur).
 * Appelé depuis payments.js (markTablePaid, markSplitPartPaid). */

export async function postSale(body, { signal, timeoutMs = 15000, offline = () => false, pause = 1200 } = {}) {
  const { deadlineFetch } = await import('../request-deadline.mjs?v=1');
  const send = async () => {
    const response = await deadlineFetch('/api/sale', {
      method: 'POST', credentials: 'same-origin', cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      ...(signal ? { signal } : {}), body,
    }, timeoutMs);
    const out = await response.json().catch(() => null);
    if (!response.ok || !out || !out.ok) {
      throw Object.assign(new Error((out && out.error) || ('http-' + response.status)), {
        refused: response.status < 500, status: response.status, reopened: !!(out && out.reopened),
      });
    }
    return out;
  };
  const unsure = (err) => Object.assign(err && typeof err === 'object' ? err : new Error('pay-unconfirmed'), { unconfirmed: true });
  try { return await send(); }
  catch (first) {
    if (first && first.refused) throw first;
    if ((first && first.code === 'request-timeout') || (signal && signal.aborted) || offline()) throw unsure(first);
    if (pause > 0) await new Promise((resolve) => setTimeout(resolve, pause));
    try { return await send(); }
    catch (second) { throw second && second.refused ? second : unsure(second); }
  }
}
