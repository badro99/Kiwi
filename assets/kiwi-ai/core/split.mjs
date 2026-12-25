/* Kiwi AI · une chose vendue, découpée : « qui vend le plus de desserts ? », « à quelle heure part le café ? »,
 * « les tajines jour par jour ». Les mêmes lignes de ticket que le total, retours déduits : les parts font la somme. */
import { DAYS, add, dow, list } from './period.mjs';
import { canon } from './channel.mjs';
import { pcs } from './count.mjs';

const mad = (c) => Math.round(c) / 100, r1 = (x) => Math.round(x * 10) / 10;
export const SPLITS = new Set(['seller', 'channel', 'hour', 'weekday', 'day', 'week', 'month']);

/* what : { items: [noms exacts] } ou { cat } ; at : l'heure retenue, ou rien. Rend { rows } dans l'ordre utile, et le meilleur et le plus faible. */
export async function splitSold(shop, p, { by, what, filter, at, lang }) {
  const days = p.days ? new Set(p.days) : null, ok = (r) => (!days || days.has(r.day)) && (!at || at(r.hour)), time = !!(days || at) || by !== 'seller' && by !== 'channel', m = new Map();
  const put = (k, r, name) => { const x = m.get(k) || { k, name, q: 0, net: 0 }; x.q += r.q; x.net += r.net; if (r.loose) x.loose = 1; x.name = x.name || name; m.set(k, x); };
  const asks = what.items ? what.items.slice(0, 12).map((item) => ({ item })) : [{ cat: what.cat }];
  if (by === 'seller' || by === 'channel') {
    for (const q of asks) for (const r of await shop.lines({ from: p.from, to: p.to, by, time, filter, ...q })) if (ok(r)) { const k = by === 'channel' ? canon(r.k) : r.k; put(k, r, by === 'seller' ? r.nm || k || '?' : k); }
    const all = [...m.values()].filter((x) => x.q > 0).sort((x, y) => y.q - x.q || y.net - x.net), n = all.reduce((s, x) => s + x.q, 0) || 1;
    return { rows: all.slice(0, 12).map((x) => ({ name: x.name, sold: pcs(x), amount: mad(x.net), share_pct: r1(x.q / n * 100) })) };
  }
  const key = { hour: (r) => r.hour, weekday: (r) => dow(r.day), day: (r) => r.day, week: (r) => add(r.day, -((dow(r.day) + 6) % 7)), month: (r) => r.day.slice(0, 7) }[by], label = (k) => (by === 'hour' ? k + 'h' : by === 'weekday' ? DAYS[lang][k] : k);
  for (const q of asks) for (const r of await shop.lines({ from: p.from, to: p.to, time: true, filter, ...q })) if (ok(r)) put(key(r), r, label(key(r)));
  /* Un jour ouvert où la chose ne s'est pas vendue compte pour zéro dans la moyenne du samedi. La journée en cours n'y entre pas. */
  const open = new Set((await shop.tickets({ from: p.from, to: p.to })).filter((r) => r.n && (!days || days.has(r.day))).map((r) => r.day)), full = [...open].filter((d) => d !== shop.today), n = (k) => (by === 'weekday' ? full.filter((d) => dow(d) === k).length : 1);
  if (by === 'weekday' && open.has(shop.today)) { m.clear(); for (const q of asks) for (const r of await shop.lines({ from: p.from, to: p.to, time: true, filter, ...q })) if (ok(r) && r.day !== shop.today) put(key(r), r, label(key(r))); }
  if (by === 'day') for (const d of days ? [...days] : list(p.from, p.to)) if (open.has(d) && !m.has(d)) put(d, { q: 0, net: 0 }, d);
  if (by === 'weekday') for (const d of full) if (!m.has(dow(d))) put(dow(d), { q: 0, net: 0 }, label(dow(d)));
  const order = by === 'hour' ? (x) => (x.k - shop.cutoff + 24) % 24 : by === 'weekday' ? (x) => (x.k + 6) % 7 : (x) => x.k;
  const rows = [...m.values()].sort((x, y) => (order(x) < order(y) ? -1 : 1)).map((x) => ({ name: x.name, sold: by === 'weekday' ? r1(x.q / (n(x.k) || 1)) : pcs(x), amount: mad(by === 'weekday' ? x.net / (n(x.k) || 1) : x.net), ...(by === 'day' ? { weekday: DAYS[lang][dow(x.k)] } : {}) }));
  const now = { day: shop.today, week: add(shop.today, -((dow(shop.today) + 6) % 7)), month: shop.today.slice(0, 7) }[by], rank = [...rows].sort((x, y) => y.sold - x.sold || y.amount - x.amount), low = rank.filter((x) => x.name !== now);
  return { rows: rows.slice(-31), average: by === 'weekday' || undefined, best: rank[0], weakest: low.length > 1 ? low[low.length - 1] : undefined };
}
