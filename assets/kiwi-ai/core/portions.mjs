/* Kiwi AI · « il me reste combien de kefta ? » : un plat n'est pas dans le stock, ses ingrédients si.
 * Ce qui reste, divisé par la recette : le nombre de portions, et l'ingrédient qui manquera le premier. */
import { match, fold } from './match.mjs';
import { Ask } from './sales.mjs';

/* `rows` : le garde-manger (items.mjs › pantry). Rend null quand le nom n'est pas celui d'un plat. */
export async function portions(shop, said, rows, menu, until) {
  const hit = match(said, menu.map((m) => m.name)); if (!hit.length) return null;
  const names = [...new Set(hit)].slice(0, 6), R = ((await shop.doc('costs')) || {}).recipes || {}, all = names.map((name) => {
    const m = menu.find((x) => x.name === name), r = R[m.id], y = Number(r && r.yield) || 1, L = (r && Array.isArray(r.lines) ? r.lines : []).map((l) => ({ row: rows.find((x) => x.id === l.ing), per: Number(l.qty) / y })).filter((l) => l.row && l.per > 0);
    if (!L.length) return { name, none: true }; const n = L.map((l) => ({ ...l, n: Math.floor(l.row.have / l.per + 1e-9) })).sort((a, b) => a.n - b.n); return { name, can: n[0].n, first: n[0].row, rows: n.map((l) => l.row) };
  });
  const known = all.filter((x) => !x.none); if (!known.length) throw new Ask('dish-no-recipe', { item: names.length > 1 ? String(said).slice(0, 60) : names[0] });
  if (known.length > 1) return { facts: { dishes: known.map((x) => ({ item: x.name, can_make: x.can, limited_by: x.first.name })), made_to_order: true, note: 'dishes that share an ingredient cannot all be made in these numbers' }, card: null };
  const x = known[0], sold = await shop.lines({ from: shop.today, to: shop.today }), today = sold.filter((l) => fold(l.k) === fold(x.name)).reduce((t, l) => t + l.q, 0);
  return { facts: { item: x.name, made_to_order: true, can_make: x.can, limited_by: x.first.name, in_stock: x.first.have, unit: x.first.unit, sold_today: today || undefined }, card: { type: 'stock', rows: [x.first], single: true, until } };
}
