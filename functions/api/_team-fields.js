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
  if (back.size) for (const row of edits(incoming)) if (row[4] && back.has(fieldOf(row))) sign(row);
}

/* ── Le registre de fusion ──
 * assets/field-merge.js date chaque champ : [champ, date, version, versions remplacées, effacé]. Deux copies d'un champ se
 * départagent par cette date. Une valeur que le SERVEUR écrit à la place de celle reçue en prend donc une nouvelle : sinon
 * un tableau de bord qui tient l'ancienne, du même âge, la garde et la renvoie. */
export const edits = (doc) => (Array.isArray(doc?.fieldEdits?.fields) ? doc.fieldEdits.fields.filter(Array.isArray) : []);
export const fieldOf = (row) => String(row[0]).replace(/[“”]/g, '"');
export function sign(row, now = 0) {
  const at = Math.max(now, (Number(row[1]) || 0) + 1);
  row[3] = [...(Array.isArray(row[3]) ? row[3] : []), row[2]].filter(Boolean).slice(-4);
  row[1] = at; row[2] = `${at}:kept`; row[4] = false;
}
/* Le même pour un champ que l'app ne connaît peut-être pas : plus récent que tout ce que le serveur en a déjà dit. */
export function signField(doc, previous, path, now) {
  const list = doc?.fieldEdits?.fields, key = JSON.stringify(path), mine = (row) => fieldOf(row) === key;
  if (!Array.isArray(list)) return;
  let row = edits(doc).find(mine);
  if (!row) {
    const next = list.findIndex((r) => Array.isArray(r) && fieldOf(r) > key);   // le registre est rangé par champ
    list.splice(next < 0 ? list.length : next, 0, row = [key, 0, '', [], false]);
  }
  const said = edits(previous).find(mine);
  sign(row, Math.max(now, said ? (Number(said[1]) || 0) + 1 : 0));
}
