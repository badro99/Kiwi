/* Kiwi AI · ce dont rien n'est parti : « ma tba3ch mn septembre », « what didn't sell this month ».
 * Tout ce qui est encore à la carte (ou au catalogue) et n'a pas une seule vente sur la période. */
import { goods } from './items.mjs';
import { group } from './sales.mjs';
import { fold } from './match.mjs';
import { pcs } from './count.mjs';

export async function unsold(shop, p, { cat, facts, when = (x) => x }) {
  const L = group(when(await shop.lines({ from: p.from, to: p.to, by: 'item', time: !!p.days })).filter((l) => !p.days || p.days.includes(l.day))), sold = new Set(L.filter((x) => x.q > 0).map((x) => fold(x.k)));
  const all = (await goods(shop)).filter((x) => x.on && (!cat || fold(x.cat) === fold(cat))), names = [...new Map(all.map((x) => [fold(x.name), x])).values()], none = names.filter((x) => !sold.has(fold(x.name)));
  /* Rien ou presque n'est resté à zéro : les plus lents, ce que la question cherchait. */
  const slow = none.length < 3 ? L.filter((x) => x.q > 0 && names.some((y) => fold(y.name) === fold(x.k))).sort((x, y) => x.q - y.q || x.net - y.net).slice(0, 3).map((x) => ({ item: x.k, sold: pcs(x) })) : [];
  /* L'argent qui dort d'abord ; à la carte, le plat le plus cher. */
  const worth = (x) => (x.stock > 0 ? x.stock * (x.cost ?? x.price) : 0); none.sort((x, y) => worth(y) - worth(x) || y.price - x.price);
  Object.assign(facts, { split: undefined, ...(cat ? { among: cat } : {}), nothing_sold: { count: none.length, on_sale: names.length, any_sale: sold.size > 0, ...(slow.length ? { slowest: slow } : {}), items: none.slice(0, 8).map((x) => ({ item: x.name, price: x.price, ...(x.from === 'catalog' ? { pieces: x.stock } : {}) })) } });
  return { facts };
}
