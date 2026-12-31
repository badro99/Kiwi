/* Kiwi AI · les ventes : combien, quand, quoi, par qui, comparé à quoi, et pourquoi ça a bougé.
 *
 * Chaque recherche rend { facts, card } : `facts` est ce que le modèle lit (peu de mots, des
 * montants en dirhams déjà calculés), `card` ce que l'écran dessine. Le modèle n'additionne rien. */
import { period, opened, against, evenly, periodName, list, dow, span, add, DAYS, monthEnd, monthsIn } from './period.mjs';
import { alike, fold, folk, kin, match } from './match.mjs';
import { houses } from './house.mjs';
import { hoursName, hoursOf, later, within } from './clock.mjs';
import { SPLITS, splitSold } from './split.mjs';
import { pcs } from './count.mjs';
import { APPS, canon } from './channel.mjs';
import { crew } from './crew.mjs';
import { unsold } from './unsold.mjs';
import { Ask, group } from './base.mjs';
import { bySize, colorsOf, sameSize, sizeNames, sizesOf, soldInSizes } from './sizes.mjs';
export { Ask, fold, group, match };

export const mad = (cents) => Math.round(cents) / 100;
export const pct = (a, b) => (b ? Math.round((a - b) / b * 1000) / 10 : null);
export const r1 = (x) => Math.round(x * 10) / 10;
/* Plus de dix fois le chiffre d'avant n'est plus une évolution : la période d'avant était presque vide. Le pourcentage ne se dit pas. */
export const rise = (a, b) => { const v = pct(a, b); return v != null && v > 900 ? null : v; };
/* Un jeudi habituel : les quatre jeudis d'avant. La même règle à l'accueil et dans « pourquoi ? », sinon deux chiffres disent la même journée. */
export const sameDays = (day) => [1, 2, 3, 4].map((k) => add(day, -7 * k));

export function readPeriod(shop, text, dflt = 'this_month', o) {
  const p = period(text || dflt, shop.today, { begin: shop.begin, ...o });
  if (!p) throw new Ask('period-unknown', { got: String(text).slice(0, 40), examples: ['yesterday', 'last_month', '2026-11', 'last_3_saturdays', '2026-12-01..2026-12-15'] });
  return p;
}
const inDays = (p) => (p.days ? new Set(p.days) : null);
const sumT = (rows) => rows.reduce((t, r) => ({ n: t.n + r.n, pos: t.pos + r.pos, neg: t.neg + r.neg, nref: t.nref + r.nref, disc: t.disc + r.disc, tips: t.tips + r.tips }), { n: 0, pos: 0, neg: 0, nref: 0, disc: 0, tips: 0 });
export const net = (t) => t.pos - t.neg;

/* Le régime d'impôt dit s'il faut retirer la TVA d'un prix : ni l'auto-entrepreneur ni le forfait n'en facturent. */
export async function vatOf(shop) {
  const memo = await shop.memo(), tax = memo.tax || {}, v = await shop.vat(), none = ['ae', 'cpu', 'none'].includes(tax.regime) || tax.vat === false;
  /* Le ticket ne dit pas de taux, mais le patron l'a donné à l'entretien des impôts : c'est celui-là. */
  const said = tax.vat === true && v.rate == null && !v.periods.length && [10, 20].includes(tax.vatRate) ? tax.vatRate : null, base = v.rate != null ? v.rate : said;
  const at = (cat, day) => { if (none) return 0; const p = v.periods.filter((x) => fold(x.cat) === fold(cat) && x.from <= day).sort((a, b) => (a.from < b.from ? 1 : -1))[0]; return p ? p.rate : base || 0; };
  return { known: none || base != null || v.periods.length > 0, none, rate: none ? 0 : base, at, ht: (ttc, cat, day = shop.today) => ttc / (1 + at(cat, day) / 100) };
}

/* Une seule personne : celle qu'on a nommée. Plusieurs du même nom : on demande laquelle. Aucune : `none` dit quoi répondre. */
export function oneOf(said, names, slot, none) { const n = folk(said, names); if (!n.length) throw none(); if (n.length > 1) throw new Ask('several-items-match', { which_one: n.slice(0, 8), slot }); return n[0]; }
/* « La boucherie » ne choisit pas entre deux maisons : on demande laquelle. Aucune : null, et `noHouse` le dit, les plus proches d'abord. */
export function oneHouse(said, names) { const n = houses(said, names); if (n.length > 1) throw new Ask('which-supplier', { suppliers: n.slice(0, 8) }); return n[0] || null; }
export const noHouse = (said, names) => new Ask('supplier-unknown', { asked: String(said).slice(0, 60), suppliers: [...new Set([...kin(said, names), ...names])].slice(0, 8) });
export async function soldNames(shop) {
  const m = await shop.menu(), c = m ? null : await shop.catalog(), out = [];
  if (m) for (const n of [...m.items.map((i) => i.name), ...(m.old || [])]) out.push(n); if (c) for (const p of c.products || []) out.push(p.name);
  for (const l of await shop.lines({ from: add(shop.today, -120), to: shop.today })) out.push(l.k);
  return [...new Set(out)];
}

async function totals(shop, p, filter, by, at) {
  const set = inDays(p), rows = (await shop.tickets({ from: p.from, to: p.to, filter, by })).filter((r) => (!set || set.has(r.day)) && (!at || at(r.hour)));
  return { rows, sum: sumT(rows) };
}
/* Les paiements lus heure par heure, remis ensemble moyen par moyen, le plus gros d'abord. */
const byKey = (rows) => { const m = new Map(); for (const r of rows) { const x = m.get(r.k) || { k: r.k, cents: 0, n: 0, back: 0 }; x.cents += r.cents; x.n += r.n; x.back += r.back || 0; m.set(r.k, x); } return [...m.values()].sort((x, y) => y.cents - x.cents); };
async function known(shop, p) {
  const first = await shop.firstDay();
  if (!first) throw new Ask('no-sales-yet');
  if (p.to < first) throw new Ask('before-first-sale', { first_sale: first });
  if (p.future) throw new Ask('future-period', { hint: 'use the forecast tool' });
  return first;
}

/* « combien je vends par jour ? » : la moyenne des journées finies. Celle d'aujourd'hui la tirerait vers le bas tous les matins. */
const PER = { day: 'last_30_days', week: 'last_8_weeks', month: 'last_6_months' };
const finished = (shop, p) => { if (p.to < shop.today || p.from >= shop.today) return p; if (p.days) { const days = p.days.filter((d) => d < shop.today); return days.length ? { ...p, days, to: days[days.length - 1], live: false } : p; } return { ...p, from: /^last_\d+_days?$/.test(p.key) ? add(p.from, -1) : p.from, to: add(shop.today, -1), live: false }; };
function rhythm(per, open, p, first, lang) {
  if (!open.size) return null; const from = p.from < first ? first : p.from, all = list(from, p.to).length, k = per === 'week' && all >= 7 ? all / 7 : per === 'month' && all >= 28 ? monthsIn(from, p.to) : 0, w = p.days && p.days.length > 1 && new Set(p.days.map(dow)).size === 1 ? DAYS[lang][dow(p.days[0])] : null;
  return { by: k || open.size, per: k ? per : 'day', over: k ? r1(k) : open.size, ...(w ? { weekday: w } : {}) };   // une boutique d'une semaine n'a pas encore de moyenne par mois
}

const BY = { day: 1, week: 1, month: 1, hour: 1, weekday: 1, item: 1, category: 1, seller: 1, method: 1, channel: 1, ticket: 1, size: 1, color: 1 };
/* « Combien ? » sous toutes ses formes. */
export async function sales(shop, a, lang = 'fr') {
  /* « Glovo, ça représente combien ? » : sa part, donc à côté des autres. « Karim, par vendeur » : Karim. */
  let part = null; if (a.by === 'channel' && a.channel && !a.item && !a.category) { part = a.channel; a = { ...a, channel: undefined }; } if (a.by === 'seller' && a.seller) a = { ...a, by: undefined };
  const per = PER[a.per] ? a.per : null, p0 = readPeriod(shop, a.period || PER[per]), p1 = per ? finished(shop, p0) : p0, first = await known(shop, p1), p = opened(p1, first), facts = { period: { from: p.from, to: p.to, name: periodName(p, shop.today, lang), in_progress: p.live || undefined } };
  const filter = {}; let item = null, cat = null, who = null;
  /* « hier soir », « entre 12 h et 15 h » : les mêmes comptes, sur ces heures-là seulement, des deux côtés de la comparaison. */
  const H = hoursOf(a.hours), at = H && within(H, shop.cutoff), when = (rows) => (at ? rows.filter((r) => at(r.hour)) : rows);
  if (H) { if (p.from === shop.today && later(H, shop.cutoff, shop.hour)) throw new Ask('hours-ahead', { hours: a.hours, now: shop.hm(shop.now) }); facts.period.hours = H; if (at && !at(shop.hour % 24)) facts.period.in_progress = undefined; }
  if (a.item) { const all = await soldNames(shop), m = match(a.item, all); if (!m.length) throw new Ask('item-not-sold', { asked: String(a.item).slice(0, 60), near: alike(a.item, all) }); item = m; }
  if (a.category) { const cats = [...new Set((await shop.lines({ from: add(shop.today, -120), to: shop.today })).map((l) => l.cat))], m = match(a.category, cats, { strict: true }), like = m.length || item ? [] : match(a.category, await soldNames(shop), { strict: true }); if (!m.length && !like.length) throw new Ask('category-unknown', { asked: String(a.category).slice(0, 60), categories: cats }); if (m.length) cat = m[0]; else item = like; }
  if (a.seller) { const t = await shop.team(), L = crew(t, a.seller), one = oneOf(a.seller, L.map((y) => y.name), 'seller', () => new Ask('person-unknown', { asked: String(a.seller).slice(0, 60), slot: 'seller', team: t.members.map((y) => y.first) })); who = L.find((x) => x.name === one); filter.seller = who.id; }
  if (a.order === 'none') return unsold(shop, p, { cat, facts, when });
  /* Une boutique n'a pas de salle : « en boutique », c'est le comptoir. */
  const retail = a.channel || a.by === 'channel' ? !(await shop.menu()) && !!(await shop.catalog()) : false, side = (k) => { const x = canon(k); return retail && (x === 'counter' || x === 'dine-in') ? 'walkin' : x; };
  if (retail && a.channel === 'dine_in') a = { ...a, channel: 'counter' }; if (a.channel) filter.channel = a.channel; const by_ = a.channel === 'counter' && retail ? 'walkin' : a.channel;
  const cmp = a.compare === 'last_year' || a.compare === 'previous' || !a.compare ? against(p, shop.today, a.compare || 'previous') : evenly(p, readPeriod(shop, a.compare), shop.today);
  /* On ne compare qu'à une période entière : la boutique ouverte en novembre ferait « 585 % de plus » que « l'année d'avant ». */
  const whole = cmp.from >= first, none = { none: 'nothing to compare: no sales in Kiwi before ' + first, first_sale: first };
  if (BY[a.by]) facts.split = a.by;
  /* Ce qu'une vente laisse : le prix sans la TVA, moins ce que la marchandise a coûté. Le même calcul que la fiche d'un article. */
  const /** @type {any} */ V = item || cat || a.size || a.by === 'item' || a.by === 'category' ? await vatOf(shop) : null, left = (x, c) => V.ht(x.costed, c, p.to) - x.cost;
  const card = { type: 'sales', title: H ? `${facts.period.name}, ${hoursName(H, lang)}` : facts.period.name, from: p.from, to: p.to, live: p.live };

  /* « quelle taille part le plus ? », « combien de M ce mois-ci ? » */
  let size = null; if (a.size || a.by === 'size') { const all = sizesOf(await shop.catalog()); if (!all.length) throw new Ask('no-sizes'); if (a.size && !(size = all.find((s) => sameSize(s, a.size)))) throw new Ask('size-unknown', { asked: String(a.size).slice(0, 12), sizes: all }); }
  if (a.by === 'color' && !colorsOf(await shop.catalog()).length) throw new Ask('no-colors');
  const read = (q) => (size || a.by === 'size' || a.by === 'color' ? soldInSizes(shop, { from: q.from, to: q.to, time: !!(q.days || at), filter, of: a.by === 'color' ? 'color' : undefined }) : shop.lines({ from: q.from, to: q.to, by: 'item', time: !!(q.days || at), filter }));
  if (a.by === 'size' || a.by === 'color') {
    const get = async (q) => when(await read(q)).filter((l) => (!item || item.includes(l.k)) && (!cat || l.cat === cat) && (!q.days || q.days.includes(l.day))), L = bySize(await get(p)), n = L.reduce((s, x) => s + x.q, 0), W = new Map((whole && !p.live ? bySize(await get(cmp)) : []).map((x) => [x.k.toUpperCase(), x]));
    if (a.order === 'worst') { /* celles dont rien n'est parti comptent aussi, tant que l'article existe encore */
      const C0 = await shop.catalog(), own = item ? new Set((C0.products || []).filter((q) => item.includes(q.name)).map((q) => q.id)) : null, V0 = (C0.variants || []).filter((v) => !own || own.has(v.productId)), all = cat ? [] : a.by === 'color' ? colorsOf({ variants: V0 }) : sizesOf({ variants: V0 }), sold = new Set(L.map((x) => x.k.toUpperCase()));
      facts.sorted_by = 'smallest sales'; const none = all.filter((k) => !sold.has(k.toUpperCase())); if (none.length) facts.nothing_sold_in = none.slice(0, 12); L.reverse();
    }
    facts.rows = L.slice(0, 15).map((x) => ({ name: x.k, sold: pcs(x), amount: mad(x.net), share_pct: r1(x.q / (n || 1) * 100), ...(W.has(x.k.toUpperCase()) ? { change_pct: rise(x.q, W.get(x.k.toUpperCase()).q) } : {}) }));
    Object.assign(facts, { ...(item || cat ? { what: item ? item.join(', ') : cat } : {}), pieces: r1(n) }); return { facts, card: Object.assign(card, { hero: mad(L.reduce((s, x) => s + x.net, 0)), sub: { sold: r1(n) }, name: facts.what, rowKind: 'sales', rows: facts.rows.map((x) => ({ name: x.name, value: x.amount, n: x.sold, change: x.change_pct })) }) };
  }
  if (size && item && item.length === 1) { const x = ((await shop.catalog()).products || []).find((q) => q.name === item[0]), own = x ? sizeNames({ sizes: ((await shop.catalog()).variants || []).filter((v) => v.productId === x.id) }) : []; if (own.length && !own.some((s) => sameSize(s, size))) throw new Ask('size-unknown', { item: item[0], asked: size, sizes: own }); }
  if (size) facts.size = size;
  /* « le pire dessert » : le classement à l'intérieur du rayon, pas le total du rayon. */
  const among = size || a.by !== 'item' || !(cat || item && item.length > 1) ? null : cat || String(a.item || a.category).slice(0, 40), inside = (l) => (cat ? l.cat === cat : (item || []).includes(l.k));
  if (!among && (item || cat) || size) {
    const get = async (q) => when((await read(q)).filter((l) => (item ? item.includes(l.k) : !cat || l.cat === cat) && (!size || sameSize(l.size, size)) && (!q.days || q.days.includes(l.day))));
    const cur = group(await get(p)), was = whole ? group(await get(cmp)) : [], t = tot(cur), w = tot(was), against_ = periodName(cmp, shop.today, lang);
    Object.assign(facts, { ...(who ? { seller: who.name } : {}), ...(by_ ? { channel: by_ } : {}), what: item ? (item.length > 1 ? String(a.item || a.category).slice(0, 40).toLowerCase() : item[0]) : cat || '', sold: pcs(t), amount: mad(t.net), before: whole ? { period: against_, sold: pcs(w), amount: mad(w.net), change_pct: rise(t.net, w.net) } : none });
    if (t.costed) { const keep = cur.reduce((s, x) => s + (x.costed ? left(x, x.cat) : 0), 0); Object.assign(facts, { cost: mad(t.cost), margin: mad(keep), margin_is: V.none || !V.rate ? 'what is left once the goods are paid' : 'what is left once VAT and the goods are paid' }); }
    const beat = per && t.q ? rhythm(per, new Set((await totals(shop, p, {}, undefined, at)).rows.filter((r) => r.n).map((r) => r.day)), p, first, lang) : null; if (beat) { const { by, ...x } = beat; facts.average = { ...x, sold: r1(t.q / by), amount: mad(t.net / by) }; }
    const cut = SPLITS.has(a.by) && !size && t.q ? await splitSold(shop, p, { by: a.by, what: item ? { items: item } : { cat }, filter, at, lang }) : null; if (cut) { const { average, ...x } = cut; Object.assign(facts, x, average ? { rows_are: 'average per open day' } : {}); } else if (a.by) facts.split = undefined;
    if (cur.length > 1) facts.items = cur.sort((x, y) => y.net - x.net).slice(0, 8).map((x) => ({ name: x.k, sold: pcs(x), amount: mad(x.net) }));
    Object.assign(card, { hero: mad(t.net), ...(facts.average ? { average: facts.average } : {}), sub: { sold: pcs(t) }, change: whole ? rise(t.net, w.net) : null, against: against_, name: facts.what, rows: (facts.items || []).map((x) => ({ name: x.name, value: x.amount, n: x.sold })) });
    if (!p.days && span(p.from, p.to) > 1) { const d = new Map(); for (const l of when((await (size ? soldInSizes(shop, { from: p.from, to: p.to, time: true, filter }) : shop.lines({ from: p.from, to: p.to, time: true, filter }))).filter((l) => (item ? item.includes(l.k) : !cat || l.cat === cat) && (!size || sameSize(l.size, size))))) d.set(l.day, (d.get(l.day) || 0) + l.net); card.series = list(p.from, p.to).map((x) => ({ d: x, v: mad(d.get(x) || 0) })); }
    if (cut) { if (a.by === 'seller' || a.by === 'channel') Object.assign(card, { rowKind: 'share', rows: cut.rows.map((x) => ({ ...(a.by === 'channel' ? { key: 'chan.' + x.name } : {}), name: x.name, value: x.amount, share: x.share_pct, n: x.sold })) }); else Object.assign(card, { rows: [], seriesBy: a.by, series: cut.rows.map((x) => ({ ...(a.by === 'day' || a.by === 'week' ? { d: x.name } : { l: x.name }), v: x.amount })) }); }
    return { facts, card };
  }

  const cur = await totals(shop, p, filter, a.by === 'seller' || a.by === 'channel' ? a.by : undefined, at), t = cur.sum, T = net(t);
  Object.assign(facts, { total: mad(T), tickets: t.n, average_ticket: t.n ? mad(T / t.n) : 0 });
  if (who) facts.seller = who.name; if (by_) facts.channel = by_;
  /* « en livraison » : Glovo, Yassir et la maison, chacun sa part. « Sur Glovo » sans une vente : la livraison en entier, on ne sait pas mieux. */
  if (a.channel === 'delivery' && t.n && !a.by) { const L = shares((await totals(shop, p, filter, 'channel', at)).rows, side); if (L.length > 1) facts.by_app = L; }
  if (APPS.includes(a.channel) && !t.n) { const d = (await totals(shop, p, { ...filter, channel: 'delivery' }, undefined, at)).sum; facts.no_sale_with_this_name = true; if (d.n) facts.all_delivery = { amount: mad(net(d)), tickets: d.n }; }
  const beat = per && t.n ? rhythm(per, new Set(cur.rows.filter((r) => r.n).map((r) => r.day)), p, first, lang) : null; if (beat) { const { by, ...x } = beat; facts.average = card.average = { ...x, amount: mad(T / by), tickets: r1(t.n / by) }; }
  if (t.neg) facts.refunds = { count: t.nref, amount: mad(t.neg) };
  if (t.disc) facts.discounts = mad(t.disc);
  if (t.tips) facts.tips = mad(t.tips);
  /* Une journée en cours se compare à la même heure, sinon elle « baisse » tous les matins. */
  /* Le 31, le mois d'avant est déjà fini : il compte en entier, pas « jusqu'à la même heure » de son dernier jour, qui lui en ôterait un. */
  const ended = p.live && !p.days && !cmp.days && span(cmp.from, cmp.to) < span(p.from, p.to), cut = p.live && !ended ? { before: shop.start(cmp.to) + shop.now - shop.start(shop.today) } : {}, set = inDays(cmp), wasRows = whole ? when((await shop.tickets({ from: cmp.from, to: cmp.to, filter: { ...filter, ...cut } })).filter((r) => !set || set.has(r.day))) : [];
  const w = sumT(wasRows);
  if (w.n) facts.before = { period: periodName(cmp, shop.today, lang), ...(facts.period.in_progress && !ended ? { counted_until_same_hour: true } : H ? { same_hours: true } : {}), total: mad(net(w)), tickets: w.n, average_ticket: mad(net(w) / w.n), change: mad(T - net(w)), change_pct: rise(T, net(w)) };
  else if (!whole) facts.before = none;
  Object.assign(card, { hero: mad(T), sub: { tickets: t.n, avg: facts.average_ticket }, change: w.n ? rise(T, net(w)) : null, was: w.n ? mad(net(w)) : null, against: periodName(cmp, shop.today, lang) });

  if (a.by === 'ticket') {
    const top = t.n ? await shop.topTickets({ from: p.from, to: p.to, filter, days: p.days, hours: H ? a.hours : undefined }) : []; facts.biggest_tickets = top.map((r) => ({ amount: mad(r.cents), date: r.day, time: shop.hm(r.ts), ...(r.nm ? { seller: r.nm } : {}) }));
    if (top.length) Object.assign(card, { hero: mad(top[0].cents), change: null, was: null, rowKind: 'ticket', rows: facts.biggest_tickets.map((x) => ({ day: x.date, time: x.time, name: x.seller || '', value: x.amount })) }); return { facts, card };
  }
  const days = p.days || list(p.from, p.to), byDay = roll(cur.rows, (r) => r.day);
  let by = BY[a.by] ? a.by : per === 'week' ? 'week' : p.days || (days.length > 1 && days.length <= 62) ? 'day' : days.length > 62 ? 'month' : 'hour';
  if (by === 'item' || by === 'category') {
    const L = group(when((await shop.lines({ from: p.from, to: p.to, by: by === 'item' ? 'item' : 'cat', time: !!(p.days || at), filter })).filter((l) => (!p.days || p.days.includes(l.day)) && (!among || inside(l))))).filter((x) => x.net > 0), all = among ? L.reduce((s, x) => s + x.net, 0) : T;
    const W = new Map(group(whole && !p.days ? when(await shop.lines({ from: cmp.from, to: cmp.to, by: by === 'item' ? 'item' : 'cat', time: !!at, filter })) : []).map((x) => [x.k, x])), k = a.order === 'worst' ? 1 : a.order === 'least' ? 'l' : a.order === 'quantity' ? 'q' : a.order === 'margin' ? 'm' : a.order === 'low_margin' ? 'r' : 'net';
    /* « les meilleurs desserts, sans le cheesecake » : la liste, moins lui. */
    if (a.except) { const cats = by === 'item' ? [...new Set(L.map((x) => x.cat).filter(Boolean))] : [], off = String(a.except).split(',').flatMap((w) => { const g = cats.filter((x) => fold(x) === fold(w)); return g.length ? g : match(w, L.map((x) => x.k || '')); }); if (off.length) { const kept = L.filter((x) => !off.includes(x.k) && !(cats.includes(x.cat) && off.includes(x.cat))); L.splice(0, L.length, ...kept); facts.without = [...new Set(off)]; } }
    for (const x of L) x.m = x.costed ? left(x, by === 'item' ? x.cat : x.k) : 0; facts.items_sold = pcs(tot(L)); if (W.size && !p.live && !a.except && facts.before && facts.before.period) facts.before.items_sold = pcs(tot([...W.values()].filter((x) => x.net > 0)));
    /* La marge la plus faible, en part du prix sans TVA ; un article vendu deux fois, ou sans coût connu, ne dit rien. */
    if (k === 'r') { for (const x of L) x.r = x.m + x.cost > 0 ? r1(x.m / (x.m + x.cost) * 100) : null; const K = L.filter((x) => x.costed > 0 && x.r != null), many = K.filter((x) => x.q >= 5); L.splice(0, L.length, ...(many.length ? many : K)); }
    const sorted = L.sort((x, y) => (k === 1 ? x.net - y.net : k === 'l' ? x.q - y.q || x.net - y.net : k === 'r' ? x.r - y.r : y[k] - x[k])), n = Math.min(15, a.limit || 8);
    facts.rows = sorted.slice(0, n).map((x) => ({ name: x.k || '?', sold: pcs(x), amount: mad(x.net), share_pct: r1(x.net / (all || 1) * 100), ...(x.costed ? { margin: mad(x.m) } : {}), ...(k === 'r' ? { margin_pct: x.r } : {}), ...(W.has(x.k) && !p.live ? { change_pct: rise(x.net, W.get(x.k).net) } : {}) }));
    if (k === 'r') facts.margin_rate_is = V.none || !V.rate ? 'share of the price' : 'share of the price without VAT';
    facts.sorted_by = k === 'q' ? 'quantity' : k === 'l' ? 'smallest quantity' : k === 'm' ? 'margin' : k === 'r' ? 'smallest margin rate' : k === 1 ? 'smallest sales' : 'sales';
    card.rows = facts.rows.map((x) => ({ name: x.name, value: k === 'm' || k === 'r' ? x.margin : x.amount, n: x.sold, change: x.change_pct })); card.rowKind = k === 'm' || k === 'r' ? 'margin' : 'sales';
    if (among) { for (const f of ['tickets', 'average_ticket', 'before', 'refunds', 'discounts', 'tips', 'average', 'by_app']) delete facts[f]; Object.assign(facts, { among, total: mad(all) }, L.length ? {} : { what: among, sold: 0 }); Object.assign(card, { hero: mad(all), name: among, sub: { sold: facts.items_sold }, change: null, was: null, against: undefined, average: undefined }); }
  } else if (by === 'method') {
    const M = at ? byKey(when(await shop.methods({ from: p.from, to: p.to, time: true, filter }))) : await shop.methods({ from: p.from, to: p.to, filter }), all = M.reduce((s, x) => s + x.cents, 0) || 1, W = new Map();
    /* « Autre », à la caisse, est un virement : son propre Z l'écrit ainsi, et les pages aussi. Le code dit « wallet ». */
    for (const x of M) { const k = x.k === 'wallet' ? 'transfer' : x.k || '?', o = W.get(k); if (o) { o.cents += x.cents; o.n += x.n; } else W.set(k, { k, cents: x.cents, n: x.n }); }
    facts.rows = [...W.values()].filter((x) => x.cents).sort((x, y) => y.cents - x.cents).map((x) => ({ name: x.k, amount: mad(x.cents), share_pct: r1(x.cents / all * 100), payments: x.n })); card.rows = facts.rows.map((x) => ({ key: 'pay.' + x.name, name: x.name, value: x.amount, share: x.share_pct })); card.rowKind = 'share'; if (t.neg) card.given = mad(t.neg);
  } else if (by === 'seller' || by === 'channel') {
    facts.rows = shares(cur.rows, by === 'channel' ? side : (k) => k, by === 'seller').slice(0, 12); if (by === 'channel') { const apart = facts.rows.reduce((s, x) => s + x.amount, 0) - mad(T); if (apart > 0.5) facts.refunds_with_no_channel = Math.round(apart * 100) / 100; if (part) facts.asked = part; }
    card.rows = facts.rows.map((x) => ({ ...(by === 'channel' ? { key: 'chan.' + x.name } : {}), name: x.name, value: x.amount, share: x.share_pct, n: x.tickets })); card.rowKind = 'share';
  } else {
    const open = days.filter((d) => byDay.has(d)), keyOf = { day: (r) => r.day, week: (r) => add(r.day, -((dow(r.day) + 6) % 7)), month: (r) => r.day.slice(0, 7), hour: (r) => r.hour, weekday: (r) => dow(r.day) }[by];
    const whole1 = open.filter((d) => d !== shop.today), full = whole1.length ? whole1 : open, now = { day: shop.today, month: shop.today.slice(0, 7), week: add(shop.today, -((dow(shop.today) + 6) % 7)), hour: p.from === shop.today ? shop.hour % 24 : null }[by];
    const m = roll(by === 'weekday' && full !== open ? cur.rows.filter((r) => r.day !== shop.today) : cur.rows, keyOf), nOf = by === 'weekday' ? (k) => full.filter((d) => dow(d) === k).length : by === 'hour' ? () => open.length || 1 : () => 1;
    const label = (k) => (by === 'weekday' ? DAYS[lang][k] : by === 'hour' ? k + 'h' : k), order = by === 'hour' ? (k) => (k - shop.cutoff + 24) % 24 : by === 'weekday' ? (k) => (k + 6) % 7 : (k) => k;
    let out = [...m].map(([k, x]) => ({ k, name: label(k), amount: mad(net(x)), tickets: x.n, ...(by === 'weekday' ? { average_per_day: mad(net(x) / (nOf(k) || 1)) } : {}) })).filter((x) => by !== 'weekday' || x.tickets).sort((x, y) => (order(x.k) < order(y.k) ? -1 : 1));   // un dimanche fermé où l'on n'a fait que rembourser n'est pas un jour de vente
    const rank = [...out].sort((/** @type {any} */ x, /** @type {any} */ y) => (by === 'weekday' ? y.average_per_day - x.average_per_day : y.amount - x.amount));
    if (rank.length > 1) { facts.best = { ...strip(rank[0]) }; const low = rank.filter((x) => x.k !== now && !(by === 'day' && !x.tickets)); if (low.length > 1) facts.weakest = { ...strip(low[low.length - 1]) }; if (by === 'day') { for (const x of [facts.best, facts.weakest]) if (x && /^\d{4}-/.test(x.name) && x.name.slice(0, 4) !== shop.today.slice(0, 4)) x.year = x.name.slice(0, 4); facts.best.weekday = DAYS[lang][dow(rank[0].k)]; if (full.length > 2) facts.average_per_open_day = mad(full.reduce((s, d) => s + net(byDay.get(d)), 0) / full.length); } }
    if (by === 'weekday') {
      const weekend = cur.rows.filter((x) => [0, 6].includes(dow(x.day)));
      facts.weekend_sales = mad(net(sumT(weekend)));
      facts.weekday_sales = mad(T - net(sumT(weekend)));
    }
    if (by === 'hour') facts.open_days = open.length;
    if (out.length <= 14 || by === 'hour' || by === 'month') facts[by === 'day' ? 'days' : by + 's'] = out.map((x) => ({ ...strip(x), ...(by === 'day' ? { weekday: DAYS[lang][dow(x.k)] } : {}) }));
    card.series = (by === 'day' ? days.map((d) => ({ d, v: byDay.has(d) ? mad(net(byDay.get(d))) : 0 })) : out.map((x) => ({ l: x.name, v: by === 'weekday' ? x.average_per_day : x.amount }))); card.seriesBy = by;
  }
  return { facts, card };
}
const strip = ({ k, ...x }) => x;
/* Chacun sa part, du plus gros au plus petit : la part se compte sur ce que ces lignes font ensemble. */
function shares(rows, key, people) {
  const m = new Map(); for (const r of rows) { const k = key(r.k), x = m.get(k) || { nm: r.nm, n: 0, pos: 0, neg: 0, nref: 0, disc: 0, tips: 0 }; for (const f of ['n', 'pos', 'neg', 'nref', 'disc', 'tips']) x[f] += r[f]; x.nm = x.nm || r.nm; m.set(k, x); }
  const L = [...m].filter(([, x]) => x.n), all = L.reduce((s, [, x]) => s + net(x), 0) || 1; return L.map(([k, x]) => ({ name: people ? x.nm || k || '?' : k, amount: mad(net(x)), tickets: x.n, average_ticket: mad(net(x) / x.n), share_pct: r1(net(x) / all * 100) })).sort((x, y) => y.amount - x.amount);
}
export function roll(rows, key) { const m = new Map(); for (const r of rows) { const k = key(r), x = m.get(k) || { n: 0, pos: 0, neg: 0, nref: 0, disc: 0, tips: 0 }; for (const f of ['n', 'pos', 'neg', 'nref', 'disc', 'tips']) x[f] += r[f]; m.set(k, x); } return m; }
export const tot = (g) => g.reduce((t, x) => ({ q: t.q + x.q, net: t.net + x.net, cost: t.cost + x.cost, costed: t.costed + x.costed, loose: t.loose || x.loose || 0 }), { q: 0, net: 0, cost: 0, costed: 0, loose: 0 });

/* « Pourquoi ? » : la journée (ou la période) contre ses pareilles, et ce qui explique l'écart. */
export async function whyChanged(shop, a, lang = 'fr') {
  const p = readPeriod(shop, a.period, 'yesterday'), first = await known(shop, p), one = p.from === p.to || !!p.days, days = p.days || list(p.from, p.to);
  const target = p.days ? p.days[p.days.length - 1] : p.from, T = one ? [target] : days;
  /* Une journée se compare aux quatre mêmes jours de la semaine d'avant ; une période, à celle d'avant. */
  const refP = a.against ? readPeriod(shop, a.against) : one ? null : against(p, shop.today);
  const ref = refP ? refP.days || list(refP.from, refP.to) : sameDays(target), okRef = ref.filter((d) => d >= first);
  if (!okRef.length) throw new Ask('nothing-to-compare', { first_sale: first });
  const lo = [...T, ...okRef].sort()[0], hi = [...T, ...okRef].sort().pop(), all = await shop.tickets({ from: lo, to: hi }), lines = await shop.lines({ from: lo, to: hi, time: true });
  const isT = new Set(T), openRef = okRef.filter((d) => all.some((r) => r.day === d)), isR = new Set(openRef), k = one ? 1 / (openRef.length || 1) : T.length / (okRef.length || 1), S = (rows) => sumT(rows);
  const t = S(all.filter((r) => isT.has(r.day))), w = S(all.filter((r) => isR.has(r.day))), now = net(t), was = net(w) * k, nT = t.n, nW = w.n * k, avgW = nW ? was / nW : 0;
  const facts = { period: one ? periodName({ from: target, to: target }, shop.today, lang) : periodName(p, shop.today, lang), compared_with: one && !refP ? `average of the ${openRef.length} previous ${DAYS.en[dow(target)]}s` : periodName(refP, shop.today, lang), total: mad(now), usual: mad(was), change: mad(now - was), change_pct: pct(now, was),
    tickets: { now: nT, usual: r1(nW), effect: mad((nT - nW) * avgW) }, average_ticket: { now: nT ? mad(now / nT) : 0, usual: mad(avgW), effect: mad(nT ? (now / nT - avgW) * nT : 0) } };
  const down = now < was, sign = down ? 1 : -1, causes = [];
  /* le moment de la journée */
  const PART = [['morning', 5, 12], ['lunch', 12, 15], ['afternoon', 15, 18], ['evening', 18, 29]], h = (r) => (r.hour < shop.cutoff ? r.hour + 24 : r.hour), part = (rows, x, y) => net(S(rows.filter((r) => h(r) >= x && h(r) < y)));
  facts.moments = PART.map(([key, x, y]) => { const n = part(all.filter((r) => isT.has(r.day)), x, y), u = part(all.filter((r) => isR.has(r.day)), x, y) * k; return { moment: key, now: mad(n), usual: mad(u), change: mad(n - u) }; }).filter((m) => m.now || m.usual);
  const worst = [...facts.moments].sort((x, y) => (x.change - y.change) * sign)[0];
  if (worst && worst.change * sign < 0) causes.push({ kind: 'moment', moment: worst.moment, now: worst.now, usual: worst.usual, effect: worst.change });
  /* les articles, et ceux qui s'arrêtent net alors qu'ils se vendent d'habitude */
  const gT = new Map(group(lines.filter((l) => isT.has(l.day))).map((x) => [x.k, x])), gR = group(lines.filter((l) => isR.has(l.day)));
  const moved = [...new Set([...gT.keys(), ...gR.map((x) => x.k)])].map((n) => { const x = gT.get(n), y = gR.find((v) => v.k === n); return { item: n, sold: x ? pcs(x) : 0, usual: r1(y ? y.q * k : 0), effect: mad((x ? x.net : 0) - (y ? y.net * k : 0)) }; }).sort((x, y) => (x.effect - y.effect) * sign);
  facts.items_moved = moved.slice(0, 5).filter((x) => x.effect * sign < 0);
  if (one) {
    for (const x of moved.slice(0, 6)) {
      if (x.usual < 6 || x.sold >= x.usual * 0.75) continue;
      const mine = lines.filter((l) => l.day === target && l.k === x.item).map(h), last = mine.length ? Math.max(...mine) : null, ref2 = lines.filter((l) => isR.has(l.day) && l.k === x.item), after = last == null ? ref2 : ref2.filter((l) => h(l) > last), missed = after.reduce((s, l) => s + l.q, 0) * k;
      const lastTicket = Math.max(...all.filter((r) => r.day === target).map(h));
      if (missed >= 3 && (last == null || lastTicket - last >= 2)) { causes.push({ kind: 'item_ran_out', item: x.item, last_sold_at: last == null ? null : (last % 24) + 'h', usually_sold_after_that: r1(missed), effect: mad(-after.reduce((s, l) => s + l.net, 0) * k) }); break; }
    }
    /* qui manquait */
    const team = await shop.team(), hrs = team.hours, on = (m, d) => Number((hrs[m.id] || {})[d] || 0) > 0;
    const off = team.members.filter((m) => (!m.until || m.until >= target) && !on(m, target) && openRef.filter((d) => on(m, d)).length >= Math.max(2, Math.ceil(openRef.length * 0.6)));
    if (off.length && team.members.some((m) => on(m, target))) causes.push({ kind: 'staff_missing', people: off.map((m) => m.name + (m.job ? ` (${m.job})` : '')), usually_present: true });
    const c = shop.calendar && shop.calendar.features(target); if (c && (c.holiday || c.ramadan)) causes.push({ kind: c.ramadan ? 'ramadan' : 'public_holiday' });
  }
  if (Math.abs(facts.average_ticket.effect) > Math.abs(facts.tickets.effect)) causes.push({ kind: down ? 'smaller_tickets' : 'bigger_tickets', now: facts.average_ticket.now, usual: facts.average_ticket.usual });
  else causes.push({ kind: down ? 'fewer_tickets' : 'more_tickets', now: nT, usual: r1(nW) });
  /* « 0 ticket au lieu de 0 » n'explique rien */
  if (nT === r1(nW) && /_tickets$/.test(causes[causes.length - 1].kind) && !/^(?:smaller|bigger)/.test(causes[causes.length - 1].kind)) causes.pop();
  facts.main_causes = causes; facts.direction = down ? 'down' : 'up';
  const card = { type: 'why', title: facts.period, hero: facts.total, was: facts.usual, change: facts.change_pct, against: facts.compared_with, versusDay: one ? dow(target) : null, moments: facts.moments, items: facts.items_moved, causes };
  if (p.days) { const m = roll(all.filter((r) => p.days.includes(r.day)), (r) => r.day), extra = p.days.filter((d) => !m.has(d)); const more = extra.length ? roll((await shop.tickets({ from: p.from, to: p.to })).filter((r) => p.days.includes(r.day)), (r) => r.day) : m; facts.days = p.days.map((d) => ({ date: d, name: periodName({ from: d, to: d }, shop.today, lang), amount: more.has(d) ? mad(net(more.get(d))) : 0, tickets: more.has(d) ? more.get(d).n : 0 })); card.series = facts.days.map((x) => ({ d: x.date, v: x.amount })); }
  return { facts, card };
}
export { monthEnd };
