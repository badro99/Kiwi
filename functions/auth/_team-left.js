/* Qui n'a plus accès à la boutique, dans le document `team` (25 déc. 2026).
 *
 * Deux façons d'en partir :
 *   removed: [{ id, ts }]      retiré, à cet instant (la pierre tombale) ;
 *   accessEnds: { id: ts }     un dernier jour prévu : l'instant où cette journée
 *                              commerciale finit. Écrit par le serveur seul, à chaque
 *                              enregistrement de l'équipe (api/_team-former.js).
 * Passé cet instant la personne est comme retirée, même si personne n'a ouvert
 * de tableau de bord depuis pour la sortir de l'équipe. Toutes les portes lisent
 * donc ces fonctions, jamais `removed` seul. */

/** @returns {Map<string, number>} id → quand (0 : la trace ne le dit pas) */
export function teamLeftAt(teamDoc, now = Date.now()) {
  const at = new Map(), ends = teamDoc && teamDoc.accessEnds;
  if (ends && typeof ends === 'object') Object.keys(ends).forEach((id) => { if (Number(ends[id]) > 0 && Number(ends[id]) <= now) at.set(id, Number(ends[id])); });
  (teamDoc && Array.isArray(teamDoc.removed) ? teamDoc.removed : []).forEach((r) => at.set(String((r && r.id) || ''), Number(r && r.ts) || 0));
  at.delete('');
  return at;
}
export const teamRemovedIds = (teamDoc, now = Date.now()) => new Set(teamLeftAt(teamDoc, now).keys());
