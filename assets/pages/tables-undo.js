/* « Annuler », « Rétablir » et les versions du plan, quand deux écrans le modifient en même temps.
   Une table supprimée porte déjà sa pierre tombale chez les autres, et la pierre l'emporte toujours : remise sous
   le même identifiant, elle revenait une seconde puis disparaissait pour de bon (28 déc. 2026). Elle revient donc
   sous un nouveau, que même une caisse d'une version plus ancienne accepte. */
window.__kiwiPagesTables.undo = (() => {
  const ROWS = ['tables', 'elements', 'staff'];
  const ids = (d) => new Set(ROWS.flatMap((k) => ((d && d[k]) || []).map((x) => x && x.id)));
  /* Ce qu'un autre écran vient d'ajouter ou de supprimer : « Annuler » n'y touche pas. */
  function note(theirs, before, after) {
    const had = ids(before), known = (before && before.gone) || {}, out = theirs || {};
    ids(after).forEach((id) => { if (!had.has(id)) out[id] = 1; });
    Object.keys((after && after.gone) || {}).forEach((id) => { if (!known[id]) out[id] = 1; });
    return out;
  }
  function revive(state, next) {
    const gone = state.gone || {}, moved = {}, tag = '-r' + (Math.random().toString(36).slice(2, 8) + '000000').slice(0, 6);
    ROWS.forEach((k) => (next[k] || []).forEach((x) => { if (x && gone[x.id]) x.id = moved[x.id] = String(x.id).replace(/-r[0-9a-z]{6}$/, '') + tag; }));
    (next.tables || []).forEach((t) => {
      const mine = Array.isArray(t.servers) ? t.servers : [t.server].filter(Boolean);
      if (!mine.some((id) => moved[id])) return;
      t.servers = mine.map((id) => moved[id] || id); t.server = t.servers[0] || null;
    });
    return next;
  }
  /* Une étape d'annulation, sans défaire ce que l'autre écran a fait entre-temps. */
  function apply(state, d, theirs, bury) {
    const gone = state.gone || {}, was = ids(d);
    ROWS.forEach((k) => { if (d[k]) d[k] = d[k].filter((x) => !(theirs[x.id] && gone[x.id])).concat((state[k] || []).filter((x) => theirs[x.id] && !was.has(x.id))); });
    revive(state, d);
    const kept = ids(d);
    if (bury) bury(state, ROWS.flatMap((k) => (d[k] ? state[k] || [] : []).filter((x) => x.from !== 'team' && !kept.has(x.id)).map((x) => x.id)));
    return d;
  }
  return { note, revive, apply };
})();
