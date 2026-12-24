/* Kiwi AI · l'accueil en une seule lecture : la journée heure par heure contre une journée pareille,
 * où elle devrait finir, ce qui mérite un geste, et la prochaine échéance. */
import { add, dow } from './period.mjs';
import { mad, net, pct, roll } from './sales.mjs';
import { signals } from './brief.mjs';
import { forecast } from './ahead.mjs';
import { dates, profileOf } from './tax.mjs';

const soft = async (fn) => { try { return await fn(); } catch (_) { return null; } };
export async function home(shop, lang = 'fr') {
  const T = shop.today, first = await shop.firstDay(), memo = await shop.memo();
  if (!first) return { facts: { nothing: true }, card: { type: 'home', empty: true, today: T } };
  const like = [1, 2, 3, 4].map((k) => add(T, -7 * k)).filter((d) => d >= first), all = await shop.tickets({ from: like[like.length - 1] || T, to: T });
  const at = (h) => (h < shop.cutoff ? h + 24 : h), now = at(shop.hour % 24), mine = all.filter((r) => r.day === T), past = all.filter((r) => like.includes(r.day)), open = new Set(past.map((r) => r.day)).size;
  const A = roll(mine, (r) => at(r.hour)), B = roll(past, (r) => at(r.hour)), keys = [...A.keys(), ...B.keys()], hours = [];
  if (keys.length) for (let h = Math.min(...keys); h <= Math.max(...keys); h++) hours.push({ h: h % 24, v: h > now ? null : A.has(h) ? mad(net(A.get(h))) : 0, u: open && B.has(h) ? Math.round(mad(net(B.get(h)) / open)) : 0 });
  const sum = (rows) => rows.reduce((t, r) => ({ n: t.n + r.n, c: t.c + r.pos - r.neg }), { n: 0, c: 0 });
  /* à la même heure : les heures pleines déjà passées, plus la part écoulée de celle-ci */
  const t = sum(mine), same = past.reduce((s, r) => s + (r.pos - r.neg) * (at(r.hour) < now ? 1 : at(r.hour) === now ? (shop.minute || 0) / 60 : 0), 0) / (open || 1);
  const [F, rows, D, P] = await Promise.all([soft(() => forecast(shop, { period: 'today' }, lang)), soft(() => signals(shop, lang)), soft(() => dates(shop, { days: 75 }, lang)), soft(() => profileOf(shop))]);
  const L = rows || [], due = ((D && D.card && D.card.rows) || []).filter((x) => x.amount || !x.so_far).slice(0, 5), pick = (id) => { const x = L.find((r) => r.id === id); return x || null; };
  return {
    facts: { today: T },
    card: { type: 'home', today: T, weekday: dow(T), name: memo.name || '', total: mad(t.c), tickets: t.n, avg: t.n ? mad(t.c / t.n) : 0, usual: open ? Math.round(mad(same)) : null, change: open && same > 0 && t.c ? pct(t.c, same) : null, hours, now: now % 24,
      expected: F ? { total: F.facts.total, lo: F.facts.range[0], hi: F.facts.range[1] } : null, tiles: ['yesterday', 'month', 'tomorrow', 'goal'].map(pick).filter(Boolean),
      rows: L.filter((x) => !['month', 'tomorrow', 'tax'].includes(x.id) && x.level !== 'good').slice(0, 7), due, regime: P && P.regime ? P.regime : null, kitchen: !!(await shop.menu()), shelves: !!(await shop.catalog()) },
  };
}
