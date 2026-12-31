/* Ce que gardent les plateformes et la carte, et ce que coûtent les sacs et les boîtes : la règle de la page Marges, la même
 * (assets/charges-engine.js › commissionOf, packagingOf). Un pourcentage et un forfait par commande ; un prix par commande, ou par
 * article quand il sort du commerce. Des ventes groupées par canal suffisent : chaque part est proportionnelle. En centimes. */
import { covers } from './channel.mjs';

const cents = (mad) => Math.round((Number(mad) || 0) * 100), some = (o) => Object.values(o || {}).some((v) => v > 0), NONE = { list: [], by: [], total: 0, packaging: 0 };

/* Les emballages comptés au stock (assets/cost.js › packaging) : combien il en part, au prix d'achat de chacun. */
function fromStock(kits, orders, items) {
  const C = kits.channels || {}, cost = (L, n) => (Array.isArray(L) ? L : []).reduce((t, x) => t + (Number(((kits.art || {})[x.a] || {}).c) || 0) * (Number(x.q) || 0) * n(x), 0);
  return cents(orders.reduce((t, o) => t + (o.units > 0 ? cost(C[String(o.channel).toLowerCase()] || (kits.all && C.magasin) || C['*'], (x) => o.orders * (kits.smart && x.per ? Math.max(1, Math.ceil(o.units / o.orders / x.per)) : 1)) : 0), 0)
    + items.reduce((t, x) => t + cost((kits.byItem || {})[x.itemId], () => x.qty), 0));
}

/** by : qui les prend, un canal ou un moyen de paiement.
 * @returns {Promise<{ list: { cat: string, cents: number }[], by: { k: string, cents: number }[], total: number, packaging: number }>} */
export async function feesOf(shop, from, to, only) {
  const E = shop.engine && shop.engine(); if (!E) return NONE;
  const doc = E.normalize(await shop.doc('charges')), kits = ((await shop.doc('costs')) || {}).packaging, on = !!(kits && kits.on), c = doc.commissions, p = doc.packaging, channels = some(c.channels) || some(c.fees) || some(p.channels) || some(p.items) || on; if (!channels && !some(c.methods)) return NONE;
  const time = !!only, kept = (L) => (only ? L.filter((r) => only.includes(r.day)) : L), sum = (L, v) => { const m = new Map(); for (const r of kept(L)) m.set(r.k || '', (m.get(r.k || '') || 0) + (v(r) || 0)); return m; }, way = (method, v) => [{ method, amountCents: v }];
  const T = channels ? await shop.tickets({ from, to, by: 'channel' }) : [], n = sum(T, (r) => r.n), units = on ? sum(await shop.lines({ from, to, time, by: 'channel' }), (r) => r.q) : new Map(), all = [...sum(T, (r) => r.pos)].map(([channel, v]) => ({ channel, orders: n.get(channel) || 0, units: units.get(channel) || 0, amount: v / 100, parts: way('-', v) })).filter((o) => o.orders > 0);
  const paid = some(c.methods) ? [...sum(await shop.methods({ from, to, time }), (r) => r.cents)].map(([method, v]) => ({ channel: '', orders: 0, amount: v / 100, parts: way(method, v) })) : [], leaves = on && kits.all ? all.filter((o) => String(o.channel).toLowerCase() !== 'historique') : all.filter((o) => E.leavesShop(o.channel));
  /* Les articles qui sortent, une fois chacun : « delivery » couvre déjà Glovo et les autres. */
  const items = [], asked = []; if (some(p.items) || on) for (const o of [...leaves].sort((a, b) => covers(b.channel).names.length - covers(a.channel).names.length)) {
    if (asked.some((x) => x.names.includes(o.channel) || (x.more && String(o.channel).startsWith('pf')))) continue; asked.push(covers(o.channel));
    items.push(...kept(await shop.lines({ from, to, time, filter: { channel: o.channel || 'counter' } })).map((l) => ({ itemId: String(l.id || ''), qty: Math.max(0, Number(l.q) || 0) })));
  }
  const packaging = on ? fromStock(kits, leaves, items) : cents(all.reduce((t, o) => t + E.packagingOf(doc, o, []).order, 0) + (items.length ? E.packagingOf(doc, { channel: 'takeaway', orders: 0 }, items).items : 0));
  /* « Autre », à la caisse, est un virement (sales.mjs). */
  const who = new Map(Object.entries(E.commissionsFor(doc, all).byKey).map(([k, v]) => [k.slice(3), cents(v)])); for (const o of paid) { const k = o.parts[0].method === 'wallet' ? 'transfer' : o.parts[0].method; who.set(k, (who.get(k) || 0) + cents(E.commissionsFor(doc, [o]).total)); }
  const by = [...who].map(([k, v]) => ({ k, cents: v })).filter((x) => x.cents > 0).sort((x, y) => y.cents - x.cents), list = [{ cat: 'commissions', cents: by.reduce((t, x) => t + x.cents, 0) }, { cat: 'packaging', cents: packaging }].filter((x) => x.cents > 0);
  return { list, by, total: list.reduce((t, x) => t + x.cents, 0), packaging };
}
