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
// nom (premier produit de ce nom, archivés compris). Les fiches techniques et
// coûts forfaitaires de la carte (restaurants, document `costs`) ne sont pas
// lus ici : leurs caisses figent le coût de chaque ligne.
//
// Rend la table liée à la requête (un seul paramètre JSON, voir
// _reports-sql.js › baseCte) : [{ s: site, t: 'i', i: id, k: coût } |
// { s: site, t: 'n', n: nom, k: coût }], sans doublon par site.

import { loadParts } from './_catalog-parts.js';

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

/* Le catalogue de chaque boutique de la portée. Absent ou illisible : rien. */
export async function catalogCosts(env, sites) {
  const rows = [];
  for (let i = 0; i < sites.length; i++) {
    try {
      const m = sites[i].merchant;
      const row = await loadParts(env.DB, m, await env.DB.prepare('SELECT data FROM catalogs WHERE merchant = ?').bind(m).first());
      if (!row || !row.data) continue;
      rows.push(...costRows(i, JSON.parse(row.data).products));
    } catch (_) { /* pas de catalogue : les lignes gardent leur coût figé seul */ }
  }
  /* Aucun prix d'achat nulle part : la table resterait sans effet, on ne la lie pas. */
  return rows.some((r) => r.k != null) ? rows : [];
}
