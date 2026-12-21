/* Les packs (Browse, 21 déc. 2026). « Brunch it » à +50 DH sur La Béné,
 * Dolce Vita, El Croissant : le client coche le pack, puis choisit une
 * boisson chaude, une boisson froide et un yaourt, chacun un vrai article de
 * la carte. Sans le pack, ces trois questions n'existent pas.
 *
 * Ce n'est ni une option (qui change le plat) ni une formule (un menu vendu
 * seul) : c'est un menu qu'on ajoute à un plat. Il se range pourtant dans la
 * bibliothèque des options (`menu.opts`), pour que tout ce qui lit déjà les
 * options le lise sans rien changer : le prix une fois par plat
 * (`group.price`), le poste du choix qui est un article (la boisson part au
 * bar), son stock et son coût (`opt:<id du choix>`), ses traductions.
 *
 * · le pack : `{ pack: true, price, steps: [ids], choices: [un seul choix] }`.
 *   Son unique choix est la case « je prends le pack » ;
 * · une étape : un groupe ordinaire `{ packOf: <id du pack>, choices }`, un
 *   seul choix, obligatoire. Aucun plat ne la porte directement ;
 * · un plat porte ses packs dans `item.packs`, pas dans `item.opts` : une
 *   caisse d'avant les packs ne les voit donc pas du tout, au lieu de vendre
 *   « Brunch it » sans demander les boissons.
 *
 * Une règle, quatre lecteurs : la caisse, l'app serveur, OrderPro et le
 * serveur qui vérifie la commande (order/_guest-pricing.js). */
const key = (v) => String(v == null ? '' : v);
const list = (v) => (Array.isArray(v) ? v : []);

export const PACK_STEPS_MAX = 6;
export const isPack = (group) => !!(group && group.pack === true);
export const isPackStep = (group) => !!(group && group.pack !== true && group.packOf);

/* Les étapes d'un pack, dans son ordre. Une étape supprimée ou qui appartient
 * à un autre pack ne compte pas. */
export function packStepsOf(pack, library) {
  if (!isPack(pack)) return [];
  const lib = list(library);
  const seen = new Set();
  const out = [];
  list(pack.steps).slice(0, PACK_STEPS_MAX).forEach((id) => {
    const step = lib.find((g) => g && key(g.id) === key(id));
    if (!isPackStep(step) || key(step.packOf) !== key(pack.id) || seen.has(key(step.id))) return;
    seen.add(key(step.id));
    out.push(step);
  });
  return out;
}

/* Un pack ne se propose que s'il peut se finir : un choix pour le prendre, et
 * au moins un choix disponible à chacune de ses étapes. Une étape vidée par un
 * article épuisé retire le pack, au lieu d'ouvrir une question sans réponse. */
export function packReady(pack, library, usable) {
  if (!isPack(pack) || !list(pack.choices).some((c) => c && c.id)) return false;
  const ok = typeof usable === 'function' ? usable : (c) => !!c;
  const steps = packStepsOf(pack, library);
  /* Toutes ses étapes : une étape absente (vidée, puis écartée par l'écran) ne
   * doit pas laisser passer un pack à deux questions au lieu de trois. */
  const declared = new Set(list(pack.steps).slice(0, PACK_STEPS_MAX).map(key).filter(Boolean)).size;
  return steps.length > 0 && steps.length === declared && steps.every((s) => list(s.choices).some((c) => c && c.id && ok(c)));
}

/* Les questions d'un plat, dans l'ordre : ses options, puis ses packs, et
 * juste après un pack pris, les étapes de ce pack. `taken(pack)` dit si la
 * case du pack est cochée. Une étape n'est jamais demandée hors de son pack. */
export function dishGroups(item, library, taken, usable) {
  const lib = list(library);
  const find = (id) => lib.find((g) => g && key(g.id) === key(id));
  const out = [];
  const seen = new Set();
  const add = (g) => {
    if (!g || seen.has(key(g.id))) return false;
    seen.add(key(g.id));
    out.push(g);
    return true;
  };
  list(item && item.opts).forEach((id) => {
    const g = find(id);
    if (g && !isPack(g) && !isPackStep(g)) add(g);
  });
  list(item && item.packs).forEach((id) => {
    const pack = find(id);
    if (!packReady(pack, lib, usable) || !add(pack)) return;
    if (typeof taken === 'function' && taken(pack)) packStepsOf(pack, lib).forEach(add);
  });
  return out;
}

/* Ce qu'un pack écrit sur le bon et sur le reçu : son nom seul (« Brunch it »),
 * pas « Brunch it : Brunch it ». Les étapes gardent « Groupe : Choix ». */
export const packLabel = (group, choice) => (isPack(group) ? key(group.name) : key(group && group.name) + ': ' + key(choice && choice.name));
