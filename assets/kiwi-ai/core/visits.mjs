/* Kiwi AI · les clients sur une période : « mon meilleur client cette semaine », « combien a dépensé Karim en
 * novembre ? », « combien de clients ce mois-ci ? ». La fiche d'un client compte depuis toujours ; ici, seulement
 * les tickets de la période, retours déduits. Seuls les clients enregistrés ont un nom : les autres tickets se comptent à part. */
import { periodName } from './period.mjs';

const mad = (c) => Math.round(c) / 100;
/* `all` : les clients de la boutique ; `row` : la ligne d'une carte ; `who` : le nom demandé, déjà reconnu. */
export async function clientsIn(shop, p, { all, row, who, what, lang }) {
  const set = p.days ? new Set(p.days) : null, name = periodName(p, shop.today, lang), by = new Map(), ids = new Map(all.map((c) => [String(c.id), c])); let tickets = 0;
  for (const r of await shop.tickets({ from: p.from, to: p.to, by: 'client' })) { if (set && !set.has(r.day)) continue; tickets += r.n; const c = ids.get(String(r.k || '')); if (!c) continue; const x = by.get(c.id) || { c, visits: 0, cents: 0 }; x.visits += r.n; x.cents += r.pos - r.neg; by.set(c.id, x); }
  const came = [...by.values()].filter((x) => x.visits).sort((x, y) => y.cents - x.cents), mine = (x) => ({ ...row(x.c), visits: x.visits, spent: mad(x.cents) }), fact = (x) => { const { id, phone, consent, ...y } = mine(x); return y; };
  const facts = { period: name, in_progress: p.live || undefined }, card = { type: 'clients', title: name };
  if (who) { const x = by.get(who.id) || { c: who, visits: 0, cents: 0 }; return { facts: { ...facts, client: fact(x) }, card: { ...card, kind: 'one', rows: [mine(x)] } }; }
  if (what === 'count') return { facts: { ...facts, known_customers_who_came: came.length, tickets, tickets_with_a_name: came.reduce((t, x) => t + x.visits, 0) }, card: came.length ? { ...card, kind: 'best', hero: came.length, rows: came.slice(0, 5).map(mine) } : null };
  return { facts: { ...facts, known_customers_who_came: came.length, best: came.slice(0, 8).map(fact) }, card: came.length ? { ...card, kind: 'best', rows: came.slice(0, 10).map(mine) } : null };
}
