/* Ce que chaque poste reçoit d'une ligne de commande. Deux réglages du patron,
 * une seule règle (Browse, 20 déc. 2026) :
 *
 * · un choix d'option qui est un article de la carte (un Coca choisi avec des
 *   pancakes) part au poste de CET article. Il porte son poste sur sa vignette
 *   (`visuals[].station`) quand il diffère de celui du plat ;
 * · une section envoyée à plusieurs postes (les desserts au comptoir ET en
 *   cuisine). La ligne garde son poste principal (`station`) et porte les
 *   autres dans `also`, chacun avec ses drapeaux « je prends » et « prêt ».
 *
 * La vente reste UNE ligne : un prix, une annulation, un partage. Rien ne se
 * coupe en base ni sur la note.
 *
 * openSides : ce que les postes lisent. La ligne, suivie d'une ligne à 0 MAD par
 * choix servi ailleurs et par poste en plus (`copy`). closeSides : le chemin
 * inverse, les drapeaux reposés à leur place, pour écrire la commande. */
const SIDE_FLAGS = ['stationAccepted', 'stationReady', 'recalledAt'];
const flagsOf = (from) => Object.fromEntries(SIDE_FLAGS.filter((k) => from[k] != null).map((k) => [k, from[k]]));
const bare = (from) => Object.fromEntries(Object.entries(from).filter(([k]) => !SIDE_FLAGS.includes(k)));
const alsoOf = (x) => (x && Array.isArray(x.also) ? x.also : []).filter((a) => a && a.station);
const isSide = (v) => !!(v && v.station && v.name);

/* Les postes en plus du principal, sans doublon, prêts à voyager sur la ligne. */
export const alsoStations = (station, also) => [...new Set((Array.isArray(also) ? also : []).map((a) => String((a && a.station) || (typeof a === 'string' ? a : ''))))]
  .filter((id) => id && id !== String(station || '')).map((id) => ({ station: id }));

/* Tous les postes d'un article ou d'une ligne, le principal d'abord. */
export const stationsOf = (x) => [String(x.station || ''), ...alsoOf(x).map((a) => a.station)];

/* Où part un choix lié, vu les postes du plat et ceux de l'article : rien si le
 * plat y va déjà ; `stay` quand un poste commun le prépare avec le plat. */
export function sideStations(dish, item) {
  const to = item.filter((id) => id && !dish.includes(id));
  if (!to.length) return {};
  const also = alsoStations(to[0], to);
  return { station: to[0], ...(also.length ? { also } : {}), ...(item.some((id) => dish.includes(id)) ? { stay: true } : {}) };
}

/** @param {any} line */
const copies = ({ also, ...base }, from, key, uid, twin) => alsoOf(from).map((a, k) => ({ ...bare(base), side: key + 'c' + k, copy: true, twin,
  unitPrice: 0, station: a.station, ...(uid ? { uid: uid + 'c' + k } : {}), ...flagsOf(a) }));

export function openSides(lines) {
  const out = [];
  let held = [], formula = '';   // un menu composé reste d'un bloc : ses lignes en plus le suivent
  const flush = () => { out.push(...held); held = []; formula = ''; };
  (Array.isArray(lines) ? lines : []).forEach((line, at) => {
    if (held.length && !(line && formula && line.formulaUid === formula)) flush();
    const visuals = line && Array.isArray(line.visuals) ? line.visuals : [];
    const opened = !!line && !!(line.sidesOf || line.side);   // déjà ouverte : rien à refaire
    const sided = !opened && visuals.some(isSide), copied = !opened && alsoOf(line).length > 0;
    if (!sided && !copied) { out.push(line); return; }
    const twin = String(line.uid || '#' + at), dish = { ...line };
    if (sided) {
      dish.visuals = visuals.filter((v) => !isSide(v) || v.stay);
      if (!dish.visuals.length) dish.options = '';
    }
    if (copied) held.push(...copies(dish, line, '', line.uid && line.uid + '~', twin));
    out.push({ ...dish, ...(copied ? { twin } : {}), sidesOf: { sided, visuals, options: line.options } });
    visuals.forEach((v, i) => {
      if (!isSide(v)) return;
      const side = { side: i + 1, name: v.name, qty: line.qty, unitPrice: 0, station: v.station,
        note: 'avec ' + line.name, options: '', visuals: [] };
      if (v.itemId) side.id = v.itemId;
      if (line.uid) side.uid = line.uid + '~s' + i;
      if (line.course != null) side.course = line.course;   // jamais le service (crs) : une boisson part tout de suite
      const more = copies(side, v, String(i + 1), side.uid, twin + '~s' + i);
      held.push({ ...side, ...(more.length ? { twin: twin + '~s' + i } : {}), ...flagsOf(v) }, ...more);
    });
    formula = line.formulaUid || '';
    if (!formula) flush();
  });
  flush();
  return out;
}

/* La place d'une ligne ajoutée : la vignette `n`, le poste en plus `c0`, ou celui d'une vignette `2c0`. */
function homeOf(dish, key) {
  const [, i, k] = /^(\d*)(?:c(\d+))?$/.exec(String(key)) || [];
  const n = Number(i || 0), from = n ? dish.visuals && dish.visuals[n - 1] : dish;
  if (!from || (!n && k == null)) return null;
  return k == null ? { list: dish.visuals, at: n - 1, uid: '~s' + (n - 1) }
    : { list: from.also, at: +k, uid: '~' + (n ? 's' + (n - 1) : '') + 'c' + k };
}

export function closeSides(lines) {
  const out = [];
  const owners = [];
  for (const line of Array.isArray(lines) ? lines : []) {
    if (line && line.side) {
      for (const owner of owners) {
        const home = owner.done.has(String(line.side)) ? null : homeOf(owner.line, line.side);
        if (!home || !home.list || !home.list[home.at] || !home.list[home.at].station || (line.uid && line.uid !== owner.line.uid + home.uid)) continue;
        owner.done.add(String(line.side));
        home.list[home.at] = { ...bare(home.list[home.at]), ...flagsOf(line) };
        break;
      }
      continue;
    }
    if (!line || !line.sidesOf) { out.push(line); continue; }
    const { sidesOf, twin, ...dish } = line;
    if (sidesOf.sided) {
      dish.visuals = sidesOf.visuals.map((v) => (v && Array.isArray(v.also) ? { ...v, also: alsoOf(v) } : v));
      if (sidesOf.options === undefined) delete dish.options; else dish.options = sidesOf.options;
    }
    if (Array.isArray(dish.also)) dish.also = alsoOf(dish);
    out.push(dish);
    owners.push({ line: dish, done: new Set() });
  }
  return out;
}

/* Ce qu'un écran affiche : chaque plat une seule fois. « Toutes » montre la
 * ligne ; un poste en plus montre la sienne à la place de la ligne. */
export function stationLines(lines, station, stationOf = (l) => l.station) {
  if (!station || station === 'all') return lines.filter((l) => !(l && l.copy));
  const mine = (l) => !!(l && l.copy && stationOf(l) === station);
  const here = new Set(lines.filter(mine).map((l) => l.twin));
  return lines.filter((l) => (l && l.copy ? mine(l) : !(l && l.twin && here.has(l.twin))));
}

/* Un autre poste a-t-il déjà pris sa part d'un plat que le sien n'a pas touché ?
 * Alors la ligne est en préparation, pour « + » et « − » comme ailleurs. */
const taken = (x) => x.stationAccepted === true;
export const sideStarted = (line) => !!line && (alsoOf(line).some(taken)
  || (Array.isArray(line.visuals) ? line.visuals : []).some((v) => isSide(v) && (taken(v) || alsoOf(v).some(taken))));
/* Le « + » d'un plat déjà pris repart à faire partout. */
export const freshSides = (line) => ({
  ...(Array.isArray(line.visuals) ? { visuals: line.visuals.map((v) => (isSide(v) ? { ...bare(v), ...(v.also ? { also: alsoOf(v).map(bare) } : {}) } : v)) } : {}),
  ...(Array.isArray(line.also) ? { also: alsoOf(line).map(bare) } : {}),
});
