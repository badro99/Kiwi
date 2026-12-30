/* Kiwi AI · le socle des ventes et des articles : ce que sales, items, portions et unsold lisent tous.
 * Ce fichier n'importe aucun d'eux : c'est ce qui évite qu'ils s'importent en rond. */

/* Une question à rendre à la place d'une réponse. */
export class Ask extends Error { constructor(code, info = {}) { super(code); this.code = code; this.info = info; } }
/* La carte ou le catalogue, dans une seule forme. `off` : avec ce qui est archivé au catalogue, pour le remettre en vente. */
export async function goods(shop, off = false) {
  const m = await shop.menu(), c = await shop.catalog(), uc = await shop.unitCosts(), costOf = (id, name) => uc.id[id] ?? uc.name[String(name).trim().toLowerCase()] ?? null, out = [];
  if (m) { const cats = Object.fromEntries((m.cats || []).map((x) => [x.id, x.name])); for (const i of m.items) out.push({ id: i.id, name: i.name, cat: cats[i.catId] || '', price: Number(i.price) || 0, cost: costOf(i.id, i.name), on: i.avail !== false, from: 'menu' }); }
  if (c) {
    const cats = Object.fromEntries((c.categories || []).map((x) => [x.id, x.name])), vs = {};
    for (const v of c.variants || []) if (!v.archived && !v.deleted) (vs[v.productId] = vs[v.productId] || []).push({ size: v.size || '', color: v.colorLabel || '', stock: Number(v.stock) || 0, ...(v.under ? { under: v.under } : {}) });
    for (const p of c.products || []) if ((off || !p.archived) && !p.deleted) out.push({ id: p.id, name: p.name, cat: cats[p.categoryId] || '', price: Number(p.priceMAD) || 0, cost: costOf(p.id, p.name) ?? (Number(p.cost) > 0 ? Number(p.cost) : null), on: !p.archived, from: 'catalog', reorder: Number(p.reorderLevel) || 0, par: Number(p.parLevel) || 0, sizes: vs[p.id] || [], stock: (vs[p.id] || []).reduce((t, v) => t + Math.max(0, v.stock), 0), created: p.createdAt || 0 });
  }
  return out;
}
/* Des lignes de vente, un article par ligne. */
export function group(rows) { const m = new Map(); for (const l of rows) { const x = m.get(l.k) || { k: l.k, cat: l.cat, id: l.id, q: 0, net: 0, cost: 0, costed: 0, tickets: 0 }; x.q += l.q; if (l.loose) x.loose = 1; x.net += l.net; x.cost += l.cost || 0; x.costed += l.costed || 0; x.tickets += l.tickets || 0; m.set(l.k, x); } return [...m.values()]; }
