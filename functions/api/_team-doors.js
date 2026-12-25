// Qui quitte l'équipe emporte son code et ferme ses tableaux de bord.
//
// Un code vit dans staff_pins, écrit par la liste que publie un tableau de bord
// (_staff-publication.js). Entre l'instant où quelqu'un n'est plus de l'équipe et
// la prochaine liste, sa ligne ouvrirait encore ; et un appareil resté sur
// l'ancienne équipe la republierait. Les deux écritures qui peuvent le savoir
// s'en chargent donc, chacune dans son propre lot :
//   · l'équipe s'enregistre (store.js) : closeLeavers efface la ligne de qui la quitte ;
//   · une liste de codes arrive : dropLeavers en ôte qui n'est plus de l'équipe.
// Seule la trace d'un départ compte (_team-left.js), jamais une simple absence : un
// appareil en retard a pu oublier quelqu'un. Les lignes propriétaire ne bougent
// jamais ici : elles se retirent dans Équipe › Droits.
import { endedStaff, staffRowsOf } from '../auth/_staff-codes.js';
import { lockOrphans } from '../auth/_dashboard-lock.js';
import { teamRemovedIds } from '../auth/_team-left.js';

/* Les instructions à ajouter au lot, gardées par l'écriture du document (`guard`). [] : personne ne part. */
export async function closeLeavers(env, merchant, before, after, guard, now) {
  const people = (doc) => (doc && Array.isArray(doc.members) ? doc.members : []).filter((m) => m && typeof m === 'object' && m.id && !m.deleted);
  const gone = teamRemovedIds(after, now), left = people(before).filter((m) => gone.has(String(m.id)));
  if (!left.length) return [];
  const rows = await staffRowsOf(env, merchant, left, people(after));
  return [
    env.DB.prepare(`DELETE FROM staff_pins WHERE merchant = ? AND id IN (SELECT value FROM json_each(?)) AND ${guard.sql}`)
      .bind(merchant, JSON.stringify(rows), ...guard.binds),
    lockOrphans(env, merchant, now, guard),
  ];
}

/* Ôte de la liste publiée (sur place) qui n'est plus de l'équipe, et rend les lignes de qui vient d'en partir : leurs
 * tableaux de bord sont à verrouiller (_dashboard-lock.js › lockStaff). null : base muette. */
export async function dropLeavers(env, merchant, list) {
  try {
    const row = await env.DB.prepare("SELECT data FROM store_docs WHERE merchant = ? AND feature = 'team'").bind(merchant).first();
    let doc = null;
    try { doc = row && JSON.parse(row.data); } catch (_) { /* illisible : rien à retrancher */ }
    const gone = teamRemovedIds(doc);
    list.splice(0, list.length, ...list.filter((p) => !gone.has(p.memberId)));
    return [...await endedStaff(env, merchant)];
  } catch (_) { return null; }
}
