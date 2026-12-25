/* Kiwi AI · les mots de cette boutique : ses articles, son équipe, ses fournisseurs, ses clients connus.
 * Lus une fois à l'ouverture : la question se comprend ensuite dans le navigateur, sans partir ailleurs. */
import { soldNames } from './sales.mjs';
import { profileOf } from './tax.mjs';
import { sizesOf } from './sizes.mjs';
import { fold } from './match.mjs';

const uniq = (l) => [...new Set(l.map((x) => String(x || '').trim()).filter(Boolean))];
/* may : ce que cette personne a le droit de voir ; un nom qu'elle ne peut pas voir ne part pas. */
export async function words(shop, _args, _lang, may = {}) {
  const menu = await shop.menu(), cat = await shop.catalog(), soft = (p, d) => p.then((x) => x, () => d);
  const cats = menu ? (menu.cats || []).map((c) => c.name) : cat ? (cat.categories || []).map((c) => c.name) : [], stock = ((await soft(shop.doc('stock'), null)) || {}).items || [];
  const T = await soft(shop.team(), { members: [] }), firsts = new Set(T.members.map((x) => fold(x.first))), team = [...T.members, ...(T.left || []).filter((x) => !firsts.has(fold(x.first)))], vat = await soft(shop.vat(), { rate: null });
  const [items, suppliers, clients, debtors, P] = await Promise.all([soft(soldNames(shop), []), may.suppliers === false ? [] : soft(shop.suppliers(), []), may.clients === false ? [] : soft(shop.clients(), []), may.clients === false ? [] : soft(shop.debtors(), []), may.tax === false ? {} : soft(profileOf(shop), {})]);
  return { facts: null, card: {
    type: 'words', today: shop.today, hour: shop.hour, first: await shop.firstDay(), name: shop.name, city: shop.city || '', currency: shop.currency, kitchen: !!(menu && menu.items.length), shelves: !!(cat && (cat.products || []).length),
    items: uniq(items).slice(0, 1500), cats: uniq(cats).slice(0, 80), sizes: sizesOf(cat).slice(0, 60), ingredients: uniq(stock.map((x) => x.name)).slice(0, 600), team: uniq(team.map((x) => x.name)).slice(0, 120), suppliers: uniq(suppliers.map((x) => x.name)).slice(0, 300),
    /* Les quatre cents clients qui comptent le plus : assez pour les reconnaître, pas tout le carnet. */
    clients: uniq([...clients].sort((a, b) => b.cents - a.cents).slice(0, 400).map((x) => x.name)), debtors: uniq(debtors.slice(0, 60).map((x) => x.name)),
    regime: P.regime || null, takesVat: P.done || P.takesVat ? !!P.takesVat : null, taxDone: !!P.done, vat: vat.rate || null, quarterly: P.vat === 'quarter',
  } };
}
