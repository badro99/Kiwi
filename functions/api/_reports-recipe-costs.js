// Le coût d'un plat d'après la recette, pour les lignes de vente qui n'ont pas
// de coût figé (functions/api/_reports-costs.js).
//
// Amira Café, 19 déc. 2026 : les 22 coûts écrits dans les recettes à 21 h, et
// les Rapports disaient encore « coût inconnu » sur les 423 plats vendus avant,
// alors qu'Analyse du menu, pour les mêmes ventes, prend la recette
// d'aujourd'hui. La caisse ne fige le coût que des ventes faites APRÈS la
// saisie : les deux écrans doivent combler les autres de la même façon.
//
// Même règle que le tableau de bord (assets/cost.js › of), dans cet ordre :
//   1 · la recette (document `costs`) : le coût total écrit, sinon la somme des
//       ingrédients d'une fiche complète ; une fiche complète qui ne se chiffre
//       plus décide quand même, coût inconnu ;
//   2 · le prix d'achat du catalogue ;
//   3 · le coût simple du plat (`costs.items`).
// Par identifiant quand la ligne en porte un ; par nom (la carte, puis les
// fiches) seulement quand elle n'en a pas.
// tools/reports-recipe-cost-test.mjs compare les deux, ligne par ligne.

import { sqlName } from './_reports-costs.js';

/** @typedef {{ s: number, t: 'i' | 'n', i?: string, n?: string, k: number | null, z?: number | null }} CostRow */

const num = (v) => { if (v == null || (typeof v === 'string' && !v.trim())) return null; const n = +v; return Number.isFinite(n) && n >= 0 ? n : null; };
const r2 = (n) => Math.round(n * 100 + Number.EPSILON * Math.abs(n * 100)) / 100;
const priced = (n) => (n != null && n > 0 ? r2(n) : null);
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});

/* La somme des ingrédients, sous-recettes comprises ; null dès qu'un prix
   manque ou qu'une recette se contient elle-même (cost.js › recipeCostIn). */
function recipeCost(rec, recipes, ing, path, memo) {
  if (!rec || !Array.isArray(rec.lines) || !rec.lines.length) return null;
  let sum = 0;
  for (const ln of rec.lines) {
    if (!ln) return null;
    if (ln.sub) {
      const id = String(ln.sub), sub = recipes[id];
      if (!sub || sub.status !== 'complete' || path.has(id)) return null;
      let c;
      if (memo.has(id)) c = memo.get(id);
      else {
        path.add(id);
        c = recipeCost(sub, recipes, ing, path, memo);
        path.delete(id);
        memo.set(id, c);
      }
      if (c == null) return null;
      sum += c * (+ln.qty || 0);
      continue;
    }
    const g = ing.get(String(ln.ing));
    const unit = g ? num(g.useCost) : null;
    if (unit == null) return null;
    sum += unit * (+ln.qty || 0);
  }
  const y = +rec.yield || 1;
  return y > 0 ? sum / y : null;
}

/** Les entrées du catalogue (costRows) complétées par les recettes d'un site.
 * @param {number} site @param {CostRow[]} shop @param {any} doc le document `costs` @param {any[]} menu les articles de la carte
 * @returns {CostRow[]} une entrée au plus par identifiant et par nom ; `z`, le coût d'une
 *   ligne SANS identifiant, seulement quand il diffère de `k` */
export function withRecipes(site, shop, doc, menu) {
  const recipes = obj(obj(doc).recipes), items = obj(obj(doc).items), list = obj(doc).ingredients;
  const ing = new Map();
  (Array.isArray(list) ? list : []).forEach((x) => { if (x && x.id) ing.set(String(x.id), x); });
  /* Le coût que la recette impose : absent si elle ne dit rien, null si elle
     est complète mais ne se chiffre plus. */
  const fixed = new Map();
  for (const id of Object.keys(recipes)) {
    const rec = recipes[id];
    if (!rec || typeof rec !== 'object') continue;
    const total = num(rec.total);
    if (total != null && total > 0) fixed.set(id, priced(total));
    else if (rec.status === 'complete') fixed.set(id, priced(recipeCost(rec, recipes, ing, new Set([id]), new Map())));
  }
  const flat = new Map();
  for (const id of Object.keys(items)) { const c = priced(num(obj(items[id]).cost)); if (c != null) flat.set(id, c); }
  if (!fixed.size && !flat.size) return shop;

  const byId = new Map(), byName = new Map();
  for (const r of shop) (r.t === 'i' ? byId.set(r.i, r) : byName.set(r.n, r));
  for (const [id, k] of flat) if (byId.get(id)?.k == null) byId.set(id, { s: site, t: 'i', i: id, k });
  for (const [id, k] of fixed) byId.set(id, { s: site, t: 'i', i: id, k });

  /* Le nom d'un plat : la carte d'abord, puis les fiches (jamais une préparation). */
  const alias = new Map();
  for (const it of Array.isArray(menu) ? menu : []) { const n = sqlName(it && it.name); if (n && it.id && !alias.has(n)) alias.set(n, String(it.id)); }
  const onMenu = new Set(alias.keys());
  for (const id of Object.keys(recipes)) {
    const rec = recipes[id];
    if (/^(prep|opt):/.test(id) || !rec || rec.kind === 'prep') continue;
    const n = sqlName(rec.name);
    if (n && !alias.has(n)) alias.set(n, id);
  }
  for (const [n, id] of alias) {
    const k = byName.get(n)?.k ?? (onMenu.has(n) ? flat.get(id) : null) ?? null;
    const z = fixed.has(id) ? fixed.get(id) : k;
    if (k != null || z != null || fixed.has(id)) byName.set(n, z === k ? { s: site, t: 'n', n, k } : { s: site, t: 'n', n, k, z });
  }
  return [...byId.values(), ...byName.values()];
}

/* Le document des coûts et la carte d'un établissement. Absents ou illisibles : rien. */
export async function recipeBook(env, merchant) {
  const row = await env.DB.prepare("SELECT data FROM store_docs WHERE merchant = ? AND feature = 'costs'").bind(merchant).first();
  if (!row || !row.data) return null;
  const doc = JSON.parse(row.data);
  if (!doc || (!Object.keys(obj(doc.recipes)).length && !Object.keys(obj(doc.items)).length)) return null;
  let menu = [];
  try {
    const m = await env.DB.prepare('SELECT data FROM menus WHERE merchant = ?').bind(merchant).first();
    menu = (m && m.data && JSON.parse(m.data).items) || [];
  } catch (_) { /* sans carte, les fiches se retrouvent par leur nom */ }
  return { doc, menu };
}
