/* ── UNE VENTE ET LA VISITE QU'ELLE SOLDE ────────────────────────────────────
 * Deux règles de functions/api/sale.js, sorties ici parce que ce fichier est à
 * sa taille plafond (tools/file-size-ratchet-test.mjs). Revue CodeRabbit du
 * 9 déc. 2026. */

/* Une visite nommée (`session`) ferme une table comme un numéro de table : sans
 * numéro, le téléphone d'un employé passait à côté des contrôles du service
 * (pause, « Encaissement par les serveurs ») et soldait quand même la visite. */
export function namesServiceVisit(b, employeeTable) {
  return !!(employeeTable || String((b && b.session) || '').trim());
}

/* Une vente rejouée ne solde que SA visite : nommer une autre table ouverte avec
 * l'identifiant d'une vente déjà payée la fermait sans encaissement. La réponse
 * reste celle d'un rejeu ; seule la visite est oubliée. */
export function replayVisit(existing, serviceSession) {
  if (!serviceSession || !serviceSession.id) return serviceSession;
  return String((existing && existing.session_id) || '') === String(serviceSession.id) ? serviceSession : null;
}
