/* Ceux qui ont quitté l'équipe (25 déc. 2026).
 *
 * « Supprimer » effaçait la personne et, avec elle, sa paie de tous les mois
 * déjà travaillés. Elle quitte maintenant `members` (avec la trace habituelle
 * dans `removed`) pour la liste `former` du même document `team` : ce qu'il
 * faut pour payer et nommer ses mois passés, jamais un code, un téléphone, une
 * adresse ou une CIN. Lu par le tableau de bord et par le serveur
 * (functions/api/_team-former.js).
 *
 * « Ajouté par erreur » efface tout : la trace porte `erased` et `former` ne
 * garde rien. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.KiwiTeamFormer = api;
})((/** @type {any} */ (globalThis)).window || null, function () {
  const DAY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, CAP = 200;
  const isDay = (v) => typeof v === 'string' && DAY.test(v);
  const KEPT = ['firstName', 'lastName', 'function', 'department', 'jobLabels', 'contract', 'startDate', 'endDate', 'venueSlug', 'avatarTone'];

  /* Ce qu'on garde de quelqu'un. `at` : quand ce départ a été décidé (le plus récent l'emporte entre deux appareils). */
  function record(m, lastDay, at) {
    const out = { id: String(m.id) };
    KEPT.forEach((k) => { if (m[k] != null && m[k] !== '') out[k] = m[k]; });
    ['baseSalary', 'hourlyRate', 'contractHours'].forEach((k) => { out[k] = +m[k] || 0; });
    if (Array.isArray(m.payHistory) && m.payHistory.length) out.payHistory = m.payHistory;
    if ((+m.commissionRate || 0) > 0) out.commissionRate = +m.commissionRate;
    return { ...out, lastDay, at };
  }

  const erasedIds = (removed) => new Set((Array.isArray(removed) ? removed : []).filter((r) => r && r.erased).map((r) => String(r.id)));

  /* Deux copies de la liste : par personne, la décision la plus récente ; jamais quelqu'un d'effacé, jamais un champ
     que `record` ne garde pas. */
  function merge(a, b, removed) {
    const erased = erasedIds(removed), best = new Map();
    const newer = (x, y) => x.at - y.at || (JSON.stringify(x) > JSON.stringify(y) ? 1 : -1);
    [a, b].forEach((list) => (Array.isArray(list) ? list : []).forEach((r) => {
      if (!r || typeof r !== 'object' || !r.id || !isDay(r.lastDay) || erased.has(String(r.id))) return;
      const one = record(r, r.lastDay, +r.at || 0), cur = best.get(one.id);
      if (!cur || newer(one, cur) > 0) best.set(one.id, one);
    }));
    return [...best.values()].sort((x, y) => y.at - x.at || (x.id < y.id ? -1 : 1)).slice(0, CAP);
  }

  /* Son dernier jour est passé. Le tableau de bord le cache sans rien écrire (member-state.js › getMembers) ; le serveur
     seul le range parmi ceux qui sont partis (`sweep`), au prochain enregistrement : un appareil resté fermé peut tenir
     une date changée depuis. */
  const isOver = (m, today) => !!m && isDay(m.lastDay) && m.lastDay < today;

  /* Ceux-là quittent l'équipe à la fin de CE jour (`endOf(jour)`, en ms). null quand personne ne part. */
  function sweep(members, today, endOf) {
    const gone = (Array.isArray(members) ? members : []).filter((m) => isOver(m, today));
    if (!gone.length) return null;
    return {
      members: members.filter((m) => !isOver(m, today)),
      former: gone.map((m) => record(m, m.lastDay, endOf(m.lastDay))),
      removed: gone.map((m) => ({ id: String(m.id), ts: endOf(m.lastDay) })),
    };
  }

  /* L'équipe d'un document, puis ceux qui l'ont quittée : pour nommer et compter les mois passés. Jamais pour ouvrir
     une porte ni proposer quelqu'un. */
  function everyone(doc) {
    const members = (doc && Array.isArray(doc.members) ? doc.members : []).filter((m) => m && m.id);
    const here = new Set(members.map((m) => String(m.id)));
    return [...members, ...(doc && Array.isArray(doc.former) ? doc.former : []).filter((m) => m && m.id && m.lastDay && !here.has(String(m.id)))];
  }

  return Object.freeze({ isDay, isOver, record, merge, sweep, erasedIds, everyone });
});
