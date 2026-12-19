/* Kiwi · ÉQUIPE : un champ absent n'est pas un champ vidé (api/store.js, document `team`). */
/* Une fiche à qui il MANQUE un champ n'a pas vidé ce champ. L'équipe lue sous le
 * verrou (ou par une caisse) n'a que l'identité (stripTeamCodes) ; un navigateur
 * qui complétait ensuite les seuls codes la renvoyait comme entière, et salaire,
 * taux, téléphone, e-mail et contrat disparaissaient de la base (Amira Café,
 * 19 déc. 2026, et neuf autres boutiques depuis le 6 déc.). Vider un champ écrit
 * '' ou 0 (team/access-rules.js › buildMember) : une clé absente garde donc la
 * valeur du serveur. Les codes ont leur propre règle, juste après.
 * `jobLabels` (noms EN/AR d'un poste maison) part avec le poste.
 * Le registre de fusion (fieldEdits) suit : un champ rendu n'y reste pas effacé. */
export function keepMemberFields(previous, incoming) {
  const prior = new Map((Array.isArray(previous?.members) ? previous.members : [])
    .filter((m) => m && m.id != null).map((m) => [String(m.id), m]));
  const back = new Set();
  for (const m of Array.isArray(incoming?.members) ? incoming.members : []) {
    const was = m && typeof m === 'object' ? prior.get(String(m.id)) : null;
    if (!was) continue;
    for (const field of Object.keys(was)) {
      if (Object.hasOwn(m, field) || ['pinCode', 'password', 'hasCode', 'codeUnreadable'].includes(field)) continue;
      if (field === 'jobLabels' && was.function !== m.function) continue;
      m[field] = was[field];
      back.add(JSON.stringify(['members', { id: m.id }, field]));
    }
  }
  const rows = incoming?.fieldEdits?.fields;
  if (!back.size || !Array.isArray(rows)) return;
  for (const row of rows) {
    if (!Array.isArray(row) || !row[4] || !back.has(String(row[0]).replace(/[“”]/g, '"'))) continue;
    const at = (Number(row[1]) || 0) + 1;
    row[3] = [...(Array.isArray(row[3]) ? row[3] : []), row[2]].slice(-4);
    row[1] = at; row[2] = `${at}:kept`; row[4] = false;
  }
}
