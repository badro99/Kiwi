/* Un choix d'option qui est un article de la carte (un Coca choisi avec des
 * pancakes) part au poste de CET article, pas à celui du plat.
 *
 * Browse, 20 déc. 2026 : « Boissons à volonté · 50 MAD » se prend sur
 * n'importe quel plat, les boissons sortent au bar, et la vente reste UNE
 * ligne : un prix, une annulation, un partage. La ligne ne se coupe donc
 * jamais en base ni sur la note. Le choix porte seulement son poste, sur sa
 * vignette (`visuals[].station`), quand il diffère de celui du plat.
 *
 * openSides : ce que les postes lisent. Le plat sans ses choix envoyés
 * ailleurs, suivi d'une ligne à 0 MAD par choix, à son poste, dans la quantité
 * du plat. closeSides : le chemin inverse, les drapeaux « je prends » et
 * « prêt » reposés sur les vignettes, pour écrire la commande. */
export const sideStation = (dishStation, itemStation) => {
  const to = String(itemStation || '');
  return to && to !== String(dishStation || '') ? to : '';
};
const isSide = (v) => !!(v && v.station && v.name);
const SIDE_FLAGS = ['stationAccepted', 'stationReady', 'recalledAt'];

export function openSides(lines) {
  const out = [];
  let held = [], formula = '';   // un menu composé reste d'un bloc : ses choix le suivent
  const flush = () => { out.push(...held); held = []; formula = ''; };
  for (const line of Array.isArray(lines) ? lines : []) {
    if (held.length && !(line && formula && line.formulaUid === formula)) flush();
    const visuals = line && Array.isArray(line.visuals) ? line.visuals : [];
    if (!visuals.some(isSide)) { out.push(line); continue; }
    const kept = visuals.filter((v) => !isSide(v));
    out.push({ ...line, visuals: kept, options: kept.length ? line.options : '', sidesOf: { visuals, options: line.options } });
    visuals.forEach((v, i) => {
      if (!isSide(v)) return;
      const side = { side: i + 1, name: v.name, qty: line.qty, unitPrice: 0, station: v.station,
        note: 'avec ' + line.name, options: '', visuals: [] };
      if (v.itemId) side.id = v.itemId;
      if (line.uid) side.uid = line.uid + '~s' + i;
      if (line.course != null) side.course = line.course;   // jamais le service (crs) : une boisson part tout de suite
      for (const k of SIDE_FLAGS) if (v[k] != null) side[k] = v[k];
      held.push(side);
    });
    formula = line.formulaUid || '';
    if (!formula) flush();
  }
  flush();
  return out;
}

export function closeSides(lines) {
  const out = [];
  const owners = [];
  for (const line of Array.isArray(lines) ? lines : []) {
    if (line && line.side) {
      const owner = owners.find((o) => !o.done.has(line.side) && o.wants.has(line.side) && (!line.uid || line.uid === o.line.uid + '~s' + (line.side - 1)));
      if (owner) {
        owner.done.add(line.side);
        const v = { ...owner.line.visuals[line.side - 1] };
        for (const k of SIDE_FLAGS) { if (line[k] != null) v[k] = line[k]; else delete v[k]; }
        owner.line.visuals[line.side - 1] = v;
      }
      continue;
    }
    if (!line || !line.sidesOf) { out.push(line); continue; }
    const { sidesOf, ...dish } = line;
    dish.visuals = sidesOf.visuals.slice();
    if (sidesOf.options === undefined) delete dish.options; else dish.options = sidesOf.options;
    out.push(dish);
    owners.push({ line: dish, done: new Set(), wants: new Set(sidesOf.visuals.map((v, i) => (isSide(v) ? i + 1 : 0)).filter(Boolean)) });
  }
  return out;
}

/* Le bar a-t-il déjà pris le Coca d'un plat que la cuisine n'a pas touché ?
 * Alors la ligne est en préparation, pour « + » et « − » comme ailleurs. */
export const sideStarted = (line) => !!(line && Array.isArray(line.visuals) && line.visuals.some((v) => isSide(v) && v.stationAccepted === true));
/* Le « + » d'un plat déjà pris repart à faire partout. */
export const freshSides = (visuals) => (Array.isArray(visuals) ? visuals : []).map((v) => {
  if (!isSide(v)) return v;
  const next = { ...v };
  for (const k of SIDE_FLAGS) delete next[k];
  return next;
});
