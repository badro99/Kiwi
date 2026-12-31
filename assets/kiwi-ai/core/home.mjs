/* Kiwi AI · l'accueil en une seule lecture : la journée heure par heure contre une journée pareille,
 * où elle devrait finir, ce qui mérite un geste, et la prochaine échéance. */
import { add, dow } from './period.mjs';
import { mad, net, rise, roll, sameDays } from './sales.mjs';
import { signals } from './brief.mjs';
import { forecast } from './ahead.mjs';
import { dates, profileOf } from './tax.mjs';

const soft = async (fn) => { try { return await fn(); } catch (_) { return null; } };
/* Avant la première vente : ce qui rend Kiwi utile dès le premier jour, ce qui est déjà fait, et les dates d'impôts si le statut est connu. */
const FOOD = /restau|caf|snack|fast|traiteur|boulang|p[aâ]tiss|glac|pizz|burger|tacos|sushi|food|brasserie|salon de th/i;
/* Une liste de prestations ou d'articles n'est pas une carte : on ne demande pas à un spa quel plat retirer. */
const SHOP = /boutique|maison|spa|hammam|beaut|esth[eé]t|coiff|barb|ongl|salon|pressing|laverie|sport|gym|fitness|pharma|librair|papeter|fleur|bijou|optic/i, cooks = (type) => FOOD.test(type || '') || !SHOP.test(type || '');
async function before(shop, T, lang) {
  const [m, c, crew, spent, D, P] = await Promise.all([soft(() => shop.menu()), soft(() => shop.catalog()), soft(() => shop.team()), soft(() => shop.spent(add(T, -365), T)), soft(() => dates(shop, { days: 75 }, lang)), soft(() => profileOf(shop))]), size = (o, k) => ((o && o[k]) || []).length, regime = P && P.regime ? P.regime : null;
  return { type: 'home', empty: true, today: T, kitchen: size(m, 'items') > 0 || (!size(c, 'products') && FOOD.test(shop.type || '')), shelves: size(c, 'products') > 0, regime, due: regime && D && D.card ? D.card.rows.slice(0, 5) : [], begin: { goods: size(m, 'items') + size(c, 'products') > 0, tax: !!regime, bill: (spent || []).length > 0, team: size(crew, 'members') > 1 } };
}
export async function home(shop, lang = 'fr') {
  const T = shop.today, first = await shop.firstDay(), memo = await shop.memo();
  if (!first) return { facts: { nothing: true }, card: await before(shop, T, lang) };
  const like = sameDays(T).filter((d) => d >= first), all = await shop.tickets({ from: like[like.length - 1] || T, to: T });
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
    card: { type: 'home', today: T, weekday: dow(T), name: memo.name || '', total: mad(t.c), tickets: t.n, avg: t.n ? mad(t.c / t.n) : 0, usual: open ? Math.round(mad(same)) : null, change: open && same > 0 && t.c ? rise(t.c, same) : null, hours, now: now % 24,
      expected: F ? { total: F.facts.total, lo: F.facts.range[0], hi: F.facts.range[1] } : null, tiles: ['yesterday', 'month', 'tomorrow', 'goal'].map(pick).filter(Boolean),
      rows: L.filter((x) => !['month', 'tomorrow', 'tax'].includes(x.id) && x.level !== 'good').slice(0, 7), due, regime: P && P.regime ? P.regime : null, kitchen: cooks(shop.type) && !!(await shop.menu()), shelves: !!(await shop.catalog()) },
  };
}
