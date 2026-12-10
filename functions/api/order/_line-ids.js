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
export function uniqueLineIds(raw) {
  if (!Array.isArray(raw)) return raw;
  const seenUid = new Set(), seenLineId = new Set(), alias = new Map();
  const fresh = (seen, base) => {
    let k = 2, next = base;
    while (seen.has(next)) next = (String(base).slice(0, 52) + '~d' + k++);
    return next;
  };
  return raw.map((l) => {
    if (!l || typeof l !== 'object') return l;
    let line = l;
    if (line.formulaUid != null && alias.has(String(line.formulaUid))) line = { ...line, formulaUid: alias.get(String(line.formulaUid)) };
    if (line.uid != null && String(line.uid) !== '') {
      const uid = String(line.uid);
      if (seenUid.has(uid)) {
        const next = fresh(seenUid, uid);
        alias.set(uid, next);
        line = { ...line, uid: next };
      } else alias.delete(uid);
      seenUid.add(String(line.uid));
    } else if (line.lineId != null && String(line.lineId) !== '') {
      const id = String(line.lineId);
      if (seenLineId.has(id)) line = { ...line, lineId: fresh(seenLineId, id) };
      seenLineId.add(String(line.lineId));
    }
    return line;
  });
}
