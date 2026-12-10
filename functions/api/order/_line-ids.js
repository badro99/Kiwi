/* Une commande, un identifiant par ligne.
 *
 * La caisse range une ligne arrivée d'OrderPro sous « commande:uid »
 * (assets/caisse-kitchen/orderpro-ingest.js) et le serveur retrouve une ligne
 * par son uid pour l'annuler, la diviser ou la payer. Le uid vient du
 * téléphone du client : deux plats différents envoyés sous le même uid
 * fusionnaient en une ligne à la caisse, et l'autre n'était jamais encaissé
 * (CodeRabbit #167, 10 déc. 2026). Ici, la deuxième occurrence d'un uid (ou
 * d'un lineId sans uid) reçoit un suffixe, et les composants de formule qui la
 * suivent la retrouvent sous son nouveau nom. La première occurrence ne change
 * pas : une commande honnête ressort identique. */
/* Bornes : au-delà de `limit` lignes, la commande est refusée par l'appelant
   (too-many-lines) ; on ne dépense rien dessus. Le uid est comparé tel qu'il
   sera rangé (60 caractères), et chaque base garde son propre compteur, pour
   qu'un uid répété des centaines de fois ne coûte qu'un passage. */
export const UID_MAX = 60;
export function uniqueLineIds(raw, limit = 200) {
  if (!Array.isArray(raw) || raw.length > limit) return raw;
  const seenUid = new Set(), seenLineId = new Set(), alias = new Map(), nextK = new Map();
  const fresh = (seen, base) => {
    const stem = base.slice(0, UID_MAX - 8);
    let k = nextK.get(base) || 2, next;
    do { next = stem + '~d' + k++; } while (seen.has(next));
    nextK.set(base, k);
    return next;
  };
  return raw.map((l) => {
    if (!l || typeof l !== 'object') return l;
    let line = l;
    if (line.formulaUid != null) {
      const f = String(line.formulaUid).slice(0, UID_MAX);
      if (alias.has(f)) line = { ...line, formulaUid: alias.get(f) };
    }
    if (line.uid != null && String(line.uid) !== '') {
      const uid = String(line.uid).slice(0, UID_MAX);
      if (seenUid.has(uid)) {
        const next = fresh(seenUid, uid);
        alias.set(uid, next);
        line = { ...line, uid: next };
      } else alias.delete(uid);
      seenUid.add(String(line.uid).slice(0, UID_MAX));
    } else if (line.lineId != null && String(line.lineId) !== '') {
      const id = String(line.lineId).slice(0, UID_MAX);
      if (seenLineId.has(id)) line = { ...line, lineId: fresh(seenLineId, id) };
      seenLineId.add(String(line.lineId).slice(0, UID_MAX));
    }
    return line;
  });
}
