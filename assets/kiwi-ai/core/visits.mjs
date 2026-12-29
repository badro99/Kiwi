/* Kiwi AI · les clients sur une période : « mon meilleur client cette semaine », « combien a dépensé Karim en
 * novembre ? », « combien de clients ce mois-ci ? ». La fiche d'un client compte depuis toujours ; ici, seulement
 * les tickets de la période, retours déduits. Seuls les clients enregistrés ont un nom : les autres tickets se comptent à part. */
import { periodName } from './period.mjs';
import { group } from './sales.mjs';

const mad = (c) => Math.round(c) / 100;
/* `all` : les clients de la boutique ; `row` : la ligne d'une carte ; `who` : le nom demandé, déjà reconnu. */
export async function clientsIn(shop, p, /** @type {any} */ { all, row, who, what, order, lang }) {
  const set = p.days ? new Set(p.days) : null, name = periodName(p, shop.today, lang), by = new Map(), ids = new Map(all.map((c) => [String(c.id), c])); let tickets = 0;
  for (const r of await shop.tickets({ from: p.from, to: p.to, by: 'client' })) { if (set && !set.has(r.day)) continue; tickets += r.n; const c = ids.get(String(r.k || '')); if (!c) continue; const x = by.get(c.id) || { c, visits: 0, cents: 0 }; x.visits += r.n; x.cents += r.pos - r.neg; by.set(c.id, x); }
  const came = [...by.values()].filter((x) => x.visits).sort((x, y) => (order === 'visits' ? y.visits - x.visits : 0) || y.cents - x.cents), mine = (x) => ({ ...row(x.c), visits: x.visits, spent: mad(x.cents) }), fact = (x) => { const { id, phone, consent, ...y } = mine(x); return y; };
  const facts = { period: name, in_progress: p.live || undefined }, card = { type: 'clients', title: name };
  if (who) { const x = by.get(who.id) || { c: who, visits: 0, cents: 0 }; return { facts: { ...facts, client: fact(x) }, card: { ...card, kind: 'one', rows: [mine(x)] } }; }
  if (what === 'count') return { facts: { ...facts, known_customers_who_came: came.length, came_back: came.filter((x) => x.visits > 1 || shop.businessDay(x.c.first) < p.from).length, tickets, tickets_with_a_name: came.reduce((t, x) => t + x.visits, 0) }, card: came.length ? { ...card, kind: 'best', hero: came.length, rows: came.slice(0, 5).map(mine) } : null };
  return { facts: { ...facts, known_customers_who_came: came.length, ...(order === 'visits' ? { ranked_by: 'visits' } : {}), best: came.slice(0, 8).map(fact) }, card: came.length ? { ...card, kind: 'best', rows: came.slice(0, 10).map(mine) } : null };
}
/* « qu'est-ce que Karim prend d'habitude ? » : ses articles, celui qui revient le plus souvent d'abord. Seuls les tickets à son nom comptent. */
export async function buys(shop, c, p, { row, lang }) {
  const L = group(await shop.lines({ from: p ? p.from : shop.businessDay(c.first), to: p ? p.to : shop.today, filter: { client: c.id } })).filter((x) => x.q > 0).sort((x, y) => y.tickets - x.tickets || y.q - x.q || y.net - x.net), one = row(c), name = p ? periodName(p, shop.today, lang) : undefined;
  return { facts: { client: { name: c.name, visits: one.visits, spent: one.spent, last_visit_days_ago: one.last_visit_days_ago }, ...(p ? { period: name, in_progress: p.live || undefined } : {}), buys: L.slice(0, 8).map((x) => ({ item: x.k, times: x.tickets, units: Math.round(x.q * 10) / 10, amount: mad(x.net) })), different_items: L.length },
    card: L.length ? { type: 'sales', title: p ? `${c.name} · ${name}` : c.name, hero: mad(L.reduce((t, x) => t + x.net, 0)), rows: L.slice(0, 6).map((x) => ({ name: x.k, value: mad(x.net), n: Math.round(x.q * 10) / 10 })), rowKind: 'sales' } : null };
}
/* « qu'est-ce que Hanane a pris la dernière fois ? » : les articles de ce jour-là, à son nom. */
export async function lastBuys(shop, c, { row }) {
  const day = shop.businessDay(c.last), L = group(await shop.lines({ from: day, to: day, filter: { client: c.id } })).filter((x) => x.q > 0).sort((x, y) => y.net - x.net), one = row(c), units = (x) => Math.round(x.q * 10) / 10;
  return { facts: { client: { name: c.name, visits: one.visits, spent: one.spent, last_visit_days_ago: one.last_visit_days_ago }, last_visit: day, last_bought: L.slice(0, 8).map((x) => ({ item: x.k, units: units(x), amount: mad(x.net) })), last_amount: mad(L.reduce((t, x) => t + x.net, 0)) },
    card: L.length ? { type: 'sales', title: c.name, hero: mad(L.reduce((t, x) => t + x.net, 0)), rows: L.slice(0, 6).map((x) => ({ name: x.k, value: mad(x.net), n: units(x) })), rowKind: 'sales' } : null };
}
