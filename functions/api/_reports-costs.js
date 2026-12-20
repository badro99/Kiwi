// Le prix d'achat du catalogue, pour les lignes de vente qui n'ont pas de coût
// figé (functions/api/reports.js).
//
// La caisse fige le coût d'une ligne (`k`) au moment de la vente. Une ligne
// qui n'en porte pas (« Ventes antérieures » importées par /api/past-sales,
// une vente d'avant la saisie des coûts, une caisse qui envoie 0) restait
// « coût inconnu » dans les Rapports, alors que le tableau de bord, pour la
// même ligne, prend le prix d'achat du produit (assets/cost.js › of, étage 2 :
// par identifiant, puis par nom). Athletica Wear, 15 déc. 2026 : les 18
// produits ont leur prix d'achat, ses 155 ventes sont des ventes antérieures,
// et la Marge réelle disait « le coût n'est connu que sur 0 % des ventes ».
//
// Même règle que le tableau de bord : un coût figé supérieur à zéro reste
// souverain ; sinon le produit du catalogue, d'abord par identifiant, puis par
// nom (premier produit de ce nom, archivés compris). Les recettes et coûts
// simples de la carte (restaurants, document `costs`) passent avant le prix
// d'achat : _reports-recipe-costs.js.
//
// Rend la table liée à la requête (un seul paramètre JSON, voir
// _reports-sql.js › baseCte) : [{ s: site, t: 'i', i: id, k: coût } |
// { s: site, t: 'n', n: nom, k: coût, z?: coût d'une ligne sans identifiant }],
// sans doublon par site.

import { loadParts } from './_catalog-parts.js';
import { recipeBook, withRecipes } from './_reports-recipe-costs.js';

/* Le nom tel que SQLite le compare : lower(trim(x)) ne retire que les espaces
   et ne passe en minuscules que l'ASCII. Normaliser ici exactement pareil
   garantit que la jointure retrouve le nom, accents compris. */
export const sqlName = (s) => String(s == null ? '' : s).replace(/^ +| +$/g, '').replace(/[A-Z]/g, (c) => c.toLowerCase());

/* Les produits d'un catalogue → les entrées de la table, site par site. Tous
   les produits y entrent, chiffrés ou non (`k` null), comme dans l'index du
   navigateur : un produit retrouvé par son identifiant décide seul, même sans
   prix d'achat, et un nom appartient au PREMIER produit qui le porte. */
export function costRows(site, products) {
  const out = [], ids = new Set(), names = new Set();
  for (const p of Array.isArray(products) ? products : []) {
    if (!p || typeof p !== 'object') continue;
    const c = Number(p.cost), k = Number.isFinite(c) && c > 0 ? c : null;
    const id = p.id == null ? '' : String(p.id);
    if (id && !ids.has(id)) { ids.add(id); out.push({ s: site, t: 'i', i: id, k }); }
    const n = sqlName(p.name);
    if (n && !names.has(n)) { names.add(n); out.push({ s: site, t: 'n', n, k }); }
  }
  return out;
}

/* Le catalogue et les recettes de chaque établissement de la portée. Absents ou illisibles : rien.
   onCatalog(commerce, document) : le résumé y prend la valeur du stock, au lieu
   de relire et redécouper le même catalogue (2,5 Mo pour 3 000 articles). */
export async function catalogCosts(env, sites, onCatalog) {
  const rows = [];
  for (let i = 0; i < sites.length; i++) {
    const m = sites[i].merchant;
    let site = [];
    try {
      const row = await loadParts(env.DB, m, await env.DB.prepare('SELECT data FROM catalogs WHERE merchant = ?').bind(m).first());
      const doc = row && row.data ? JSON.parse(row.data) : null;
      if (onCatalog) onCatalog(m, doc);
      if (doc) site = costRows(i, doc.products);
    } catch (_) { /* pas de catalogue : les recettes, ou le coût figé seul */ }
    try {
      const book = await recipeBook(env, m);
      if (book) site = withRecipes(i, site, book.doc, book.menu);
    } catch (_) { /* pas de recettes lisibles : le catalogue seul */ }
    for (const r of site) rows.push(r);
  }
  /* Aucun coût nulle part : la table resterait sans effet, on ne la lie pas. */
  return rows.some((r) => r.k != null || r.z != null) ? rows : [];
}

/* Le prix d'achat à FIGER sur une vente antérieure, au moment de l'import :
   nom normalisé → { i, k } (le premier produit de ce nom, comme of() du
   tableau de bord). Les ventes de caisse figent déjà `k` ; une vente importée
   le fige ici, pour que la marge d'hier ne bouge pas quand le prix d'achat
   change demain. Un produit sans prix d'achat ne fige rien. */
/* Pour figer, les espaces doublés ne comptent pas (« Sculpt Top  Slate Grey » au
   catalogue d'Athletica, « Sculpt Top Slate Grey » sur ses ventes) : le coût est
   écrit sur la ligne, aucune jointure SQL n'a à retrouver ce nom ensuite. */
const freezeKey = (s) => sqlName(s).replace(/ {2,}/g, ' ');
export async function costByName(env, merchant) {
  const out = new Map();
  try {
    const row = await loadParts(env.DB, merchant, await env.DB.prepare('SELECT data FROM catalogs WHERE merchant = ?').bind(merchant).first());
    if (!row || !row.data) return out;
    for (const p of JSON.parse(row.data).products || []) {
      if (!p || typeof p !== 'object') continue;
      const n = freezeKey(p.name);
      if (!n || out.has(n)) continue;
      const c = Number(p.cost);
      out.set(n, { i: p.id == null ? '' : String(p.id), k: Number.isFinite(c) && c > 0 ? Math.round(c * 100) / 100 : null });
    }
  } catch (_) { }
  return out;
}
/* Une ligne compacte {n,q,t,c?} → la même, avec l'identifiant et le coût figé quand le produit est connu. */
export function frozenLine(o, costs) {
  const hit = costs && costs.get(freezeKey(o.n));
  if (!hit) return o;
  if (hit.i) o.i = hit.i;
  if (hit.k != null) o.k = hit.k;
  return o;
}
