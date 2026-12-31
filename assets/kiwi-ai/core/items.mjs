/* Kiwi AI · les articles : ce qu'ils coûtent, ce qu'ils rapportent, ce qu'on gagne à changer un prix,
 * ce qu'on retire de la carte, ce qui dort en rayon, ce qui manque et ce qu'il faut commander. */
import { portions } from './portions.mjs';
import { goods } from './base.mjs';
import { pcs } from './count.mjs';
import { add, list, dow, periodName, DAYS } from './period.mjs';
import { mad, r1, pct, match, group, tot, fold, Ask, readPeriod, vatOf } from './sales.mjs';
import { alike, isShelf } from './match.mjs';
import { inOrder, leftIn, realColor, sameHue, sameSize, sizeNames } from './sizes.mjs';

const r2 = (x) => Math.round(x * 100) / 100;
/* « smoothies » n'est pas à la carte : la réponse montre les rayons, pas quatre plats pris au hasard. */
export const shelvesOf = (all) => [...new Set(all.map((x) => x.cat).filter(Boolean))].slice(0, 12);
export const noItem = (name, all) => new Ask('item-unknown', { asked: String(name).slice(0, 60), near: alike(name, all.map((x) => x.name)), ...(all.length ? {} : { empty: true }), categories: shelvesOf(all), some_items: all.slice(0, 12).map((x) => x.name) });
export async function findItem(shop, name) {
  const all = await goods(shop), hit = match(name, all.map((x) => x.name));
  if (!hit.length) throw noItem(name, all);
  return { all, items: hit.map((n) => all.find((x) => x.name === n)) };
}

/* Ce que la carte laisse en moyenne, sur ce qui s'est vraiment vendu : la mesure à laquelle un prix se compare. */
const share = (rows) => { const k = rows.filter((x) => x.unit != null && x.q > 0); return k.length ? k.reduce((t, x) => t + x.unit * x.q, 0) / (k.reduce((t, x) => t + (x.unit + x.cost) * x.q, 0) || 1) * 100 : null; };
const matching = (cost, avg, rate) => cost / (1 - avg / 100) * (1 + rate / 100);
/* Jamais plus de 10 % d'un coup : le prix qui rejoint la moyenne en une fois ferait fuir les habitués. */
const ideaPrice = (price, cost, avg, rate) => roundPrice(Math.min(price * 1.1, matching(cost, avg, rate)));
async function soldRows(shop, vat, all) {
  const from = [add(shop.today, -90), (await shop.firstDay()) || ''].sort().pop(), days = list(from, add(shop.today, -1)).length || 1, L = new Map(group(await shop.lines({ from, to: add(shop.today, -1) })).map((x) => [fold(x.k), x]));
  const rows = all.map((x) => { const l = L.get(fold(x.name)), q = l ? l.q : 0, price = vat.ht(x.price, x.cat), cost = x.cost ?? (l && l.costed && l.q ? l.cost / 100 / l.q : null), rev = l ? vat.ht(l.net, x.cat) / 100 : 0, m = cost == null ? null : rev - (l ? cost * l.q : 0); return { ...x, q, loose: !!(l && l.loose), rev, ttc: l ? l.net / 100 : 0, cost, unit: cost == null ? null : price - cost, rate: cost == null ? null : (price - cost) / price * 100, total: m, month: m == null ? null : m / days * 30.4 }; });
  return { rows, days };
}
/* « ça me coûte 25, je le vends à combien ? » : rien à la carte, seulement un coût et ce qu'on veut garder. */
async function priceOfNew(shop, a, vat) {
  const cost = Number(a.cost), all = (await goods(shop)).filter((x) => x.on), rate = vat.at(a.category || '', shop.today), k = 1 + rate / 100; if (!(cost > 0)) throw new Ask('need-cost');
  const pctWanted = Number(a.target_margin_pct) > 0 && Number(a.target_margin_pct) < 95 ? Number(a.target_margin_pct) : null, gain = Number(a.target_margin) > 0 ? Number(a.target_margin) : null, /** @type {any} */ avg = gain == null && pctWanted == null ? share((await soldRows(shop, vat, all)).rows) : null;
  const asked = Number(a.price) > 0 ? Number(a.price) : null; if (gain == null && pctWanted == null && asked == null && !(avg > 0)) throw new Ask('need-gain', { cost });
  const exact = asked != null ? asked : gain != null ? (cost + gain) * k : matching(cost, pctWanted ?? avg, rate), price = asked ?? (gain != null || pctWanted != null ? reachPrice : roundPrice)(exact), margin = price / k - cost;
  return { facts: { new_item: true, cost, price, ...(rate ? { vat_included_pct: rate, price_without_vat: r2(price / k) } : {}), margin_per_unit: r2(margin), margin_pct: r1(margin / (price / k) * 100), ...(asked != null ? { price_given: true, ...(avg > 0 ? { menu_margin_pct: r1(avg) } : {}) } : gain != null ? { target_margin: gain } : pctWanted != null ? { target_margin_pct: pctWanted } : { menu_margin_pct: r1(avg) }) }, card: { type: 'item', fresh: true, name: '', price, cost, margin: r2(margin), rate: r1(margin / (price / k) * 100), vat: rate, sold: 0, sales: 0, rows: [] } };
}

/* Une fiche : prix, coût, marge, ventes ; et les « et si ». */
export async function item(shop, a, lang = 'fr') {
  const vat = await vatOf(shop), from = add(shop.today, -30), to = add(shop.today, -1);
  if (/^(all|tout|tous|everything|menu|carte)$/i.test(String(a.item || ''))) return a.ingredient ? whatIfIngredient(shop, a, vat, from, to) : whatIfAll(shop, a, vat, from, to);
  if (a.item === 'new') return priceOfNew(shop, a, vat);
  const { items, all } = await findItem(shop, a.item), /** @type {any} */ it = items[0], sold = (await shop.lines({ from, to })).filter((l) => l.k === it.name), t = tot(group(sold)), rate = vat.at(it.cat, shop.today), ht = (p) => p / (1 + rate / 100);
  const cost = a.cost > 0 ? Number(a.cost) : it.cost ?? (t.costed && t.q ? t.cost / 100 / t.q : null), /** @type {any} */ margin = cost == null ? null : ht(it.price) - cost;
  const /** @type {any} */ facts = { item: it.name, category: it.cat || undefined, price: it.price, ...(rate ? { vat_included_pct: rate, price_without_vat: r2(ht(it.price)) } : {}), cost: cost == null ? 'unknown, ask the owner for it' : r2(cost), ...(margin == null ? {} : { margin_per_unit: r2(margin), margin_pct: r1(margin / ht(it.price) * 100), ...(rate ? { gap_price_minus_cost_vat_not_removed: r2(it.price - cost) } : {}) }), last_30_days: { sold: pcs(t), sales: mad(t.net) } };
  if (items.length > 1) facts.also_matches = items.slice(1, 6).map((/** @type {any} */ x) => ({ name: x.name, price: x.price }));
  const card = { type: 'item', id: it.id, src: it.from, name: it.name, price: it.price, cost: cost == null ? null : r2(cost), margin: margin == null ? null : r2(margin), rate: facts.margin_pct ?? null, vat: rate, sold: pcs(t), sales: mad(t.net), rows: [] };
  if (it.sizes) { facts.stock = it.stock; facts.sizes = sizesOf(it); card.sizes = it.sizes; const last = (await shop.lastSold([it.name])).get(it.name) || null; facts.last_sold = last || 'never since Kiwi started'; if (it.stock && (!last || last < add(shop.today, -45)) && cost != null) Object.assign(facts, { sleeping: true, money_tied_up: r2(it.stock * cost), clearance_idea: { price: roundPrice(Math.max(it.price * 0.7, cost * (1 + rate / 100) * 1.1)), never_below: Math.ceil(cost * (1 + rate / 100)) } }); }
  /* ce qui le compose */
  const doc = (await shop.doc('costs')) || {}, rec = (doc.recipes || {})[it.id], stock = ((await shop.doc('stock')) || {}).items || [];
  const parts = rec && Array.isArray(rec.lines) ? rec.lines.map((l) => { const s = stock.find((x) => x.id === l.ing); return s && { name: s.name, quantity: r2(l.qty / (Number(rec.yield) || 1) * 1000) / 1000, unit: s.unit, unit_price: s.costPerUnit, cost: r2(l.qty / (Number(rec.yield) || 1) * s.costPerUnit) }; }).filter(Boolean) : [];
  if (parts.length) { facts.main_ingredients = parts; card.rows = parts.map((x) => ({ name: x.name, n: x.quantity, unit: x.unit, value: x.cost })); }
  const per30 = t.q, wi = {}; if (a.price != null && a.advice) a = Math.abs(a.price - it.price) < 0.005 ? { ...a, price: undefined } : { ...a, advice: undefined };   // « 390, c'est un bon prix ? », et c'est déjà le sien
  if (a.ingredient) {
    const p = parts.find((x) => x.name === match(a.ingredient, parts.map((y) => y.name))[0]);
    /* « si le café passe à 15 » : personne ne vend le kilo de grains à 15. C'est le prix de la tasse. */
    if (p && a.ingredient_price != null && far(a.ingredient_price, p.unit_price) && !far(a.ingredient_price, it.price)) a = { ...a, ingredient: undefined, ingredient_price: undefined, price: a.ingredient_price };
    else if (p && a.ingredient_price == null && (a.percent != null || a.add)) a = { ...a, ingredient_price: r2(a.add ? p.unit_price + a.add : p.unit_price * (1 + a.percent / 100)), percent: undefined, add: undefined };
  }
  if (a.ingredient_price != null) {
    const n = match(a.ingredient || (parts[0] || {}).name || '', parts.map((x) => x.name)), p = parts.find((x) => x.name === n[0]);
    if (!p) throw new Ask('ingredient-not-in-recipe', { recipe: parts.map((x) => x.name) });
    const c2 = cost + p.quantity * (a.ingredient_price - p.unit_price); Object.assign(wi, { ingredient: p.name, from: p.unit_price, to: a.ingredient_price, new_cost: r2(c2), new_margin_per_unit: r2(ht(it.price) - c2), new_margin_pct: r1((ht(it.price) - c2) / ht(it.price) * 100), effect_per_month: r2(-(c2 - cost) * per30), price_to_keep_same_margin: reachPrice((ht(it.price) - cost + c2) * (1 + rate / 100)) });
  }
  if (a.price != null && Number(a.price) !== it.price || a.percent != null || a.add) {
    const p2 = a.price != null ? Number(a.price) : a.add ? r2(it.price + a.add) : r2(it.price * (1 + a.percent / 100)), m2 = cost == null ? null : ht(p2) - cost;
    Object.assign(wi, { new_price: p2, change_per_unit: r2(p2 - it.price), ...(rate ? { change_per_unit_without_vat: r2(ht(p2) - ht(it.price)) } : {}), effect_per_month_if_same_quantity: r2((ht(p2) - ht(it.price)) * per30), ...(m2 == null ? {} : { new_margin_per_unit: r2(m2), new_margin_pct: r1(m2 / ht(p2) * 100), ...(p2 > it.price && m2 > 0 ? { can_lose_up_to_sales_pct: r1((1 - margin / m2) * 100) } : m2 > 0 && margin > 0 ? { must_sell_more_pct: r1((margin / m2 - 1) * 100) } : { warning: 'sold at a loss' }) }) });
  }
  if (a.target_margin_pct != null && cost != null) { const p = cost / (1 - a.target_margin_pct / 100); Object.assign(wi, { target_margin_pct: a.target_margin_pct, price_needed: r2(p * (1 + rate / 100)), rounded: reachPrice(p * (1 + rate / 100)), ...(rate ? { price_needed_without_vat: r2(p) } : {}) }); }
  if (Number(a.target_margin) > 0 && cost != null) { const p = (cost + Number(a.target_margin)) * (1 + rate / 100); Object.assign(wi, { target_margin: Number(a.target_margin), price_needed: r2(p), rounded: reachPrice(p) }); }
  if (Object.keys(wi).length) { facts.what_if = wi; card.whatIf = wi; }
  if (Number(a.earn) > 0 && margin > 0) { const k = Math.ceil(Number(a.earn) / margin); facts.to_earn = { amount: Number(a.earn), how_many: k, ...(per30 > 0 ? { sold_per_day_now: r1(per30 / 30), days_at_that_pace: Math.ceil(k / (per30 / 30)) } : {}) }; }
  if (a.advice && cost != null && !facts.sleeping) {
    const /** @type {any} */ avg = share((await soldRows(shop, vat, all.filter((x) => x.on))).rows), mine = margin / ht(it.price) * 100, /** @type {any} */ p2 = avg > 0 ? ideaPrice(it.price, cost, avg, rate) : null;
    if (avg > 0) facts.advice = { item_margin_pct: r1(mine), menu_margin_pct: r1(avg), ...(mine >= avg - 4 || p2 <= it.price ? { keep_price: true } : { price_idea: p2, price_to_match_the_rest: roundPrice(matching(cost, avg, rate)), margin_pct_then: r1((ht(p2) - cost) / ht(p2) * 100), gain_per_month_if_same_quantity: Math.round((ht(p2) - ht(it.price)) * per30) }) };
    if (facts.advice && facts.advice.price_idea) card.whatIf = { new_price: p2 };
  }
  return { facts, card };
}
/* Le premier prix rond qui tient la promesse : « pour gagner 100 » ne propose jamais un prix qui laisse 97. */
export const reachPrice = (p) => { const q = p - 1e-6; return p >= 200 ? Math.ceil((q + 1) / 10) * 10 - 1 : p >= 60 ? Math.ceil(q) : Math.ceil(q * 2) / 2; };
export const roundPrice = (p) => (p >= 200 ? Math.round(p / 10) * 10 - 1 + (Math.round(p / 10) * 10 - 1 < p - 6 ? 10 : 0) : p >= 60 ? Math.ceil(p) : Math.ceil(p * 2) / 2);
const sizesOf = (it) => { const o = {}; for (const v of it.sizes) { const k = [v.color, v.size].filter(Boolean).join(' ') || '-'; o[k] = v.stock; } return o; };
const far = (v, ref) => !(v > ref * 0.4 && v < ref * 2.5);
/* « et si le poulet augmente de 10 % ? » : tous les plats qui en contiennent, ce que ça fait par mois, et le prix qui garde la marge. */
export async function whatIfIngredient(shop, a, vat, from, to) {
  const R = ((await shop.doc('costs')) || {}).recipes || {}, stock = ((await shop.doc('stock')) || {}).items || [], hit = match(a.ingredient, stock.map((x) => x.name)); if (!hit.length) throw new Ask('ingredient-unknown', { asked: String(a.ingredient).slice(0, 60) });
  if (a.ingredient_price == null && !a.add && a.percent == null) throw new Ask('need-percent');
  const L = (r) => (r && Array.isArray(r.lines) ? r.lines : []), s = stock.find((x) => hit.includes(x.name) && Object.values(R).some((r) => L(r).some((l) => l.ing === x.id))) || stock.find((x) => x.name === hit[0]), p0 = Number(s.costPerUnit) || 0; if (!(p0 > 0)) throw new Ask('ingredient-no-price', { ingredient: s.name });
  if (a.ingredient_price != null && far(a.ingredient_price, p0)) { const all = await goods(shop), cup = match(s.name.split(' ')[0], all.map((x) => x.name)).map((n) => all.find((x) => x.name === n)).find((/** @type {any} */ x) => !far(a.ingredient_price, x.price)); if (cup) return item(shop, { item: cup.name, price: a.ingredient_price }); }
  const p1 = r2(a.ingredient_price != null ? a.ingredient_price : a.add ? p0 + a.add : p0 * (1 + a.percent / 100)), S = new Map(group(await shop.lines({ from, to })).map((y) => [fold(y.k), y])); if (!(p1 >= 0)) throw new Ask('price-not-possible', { got: p1 });
  const rows = (await goods(shop)).map((it) => {
    const r = R[it.id], uses = L(r).filter((l) => l.ing === s.id).reduce((t, l) => t + (Number(l.qty) || 0), 0) / (Number(r && r.yield) || 1); if (!uses) return null;
    const k = 1 + vat.at(it.cat, shop.today) / 100, more = uses * (p1 - p0), ht = it.price / k, c = it.cost, Q = S.get(fold(it.name)) || { q: 0 }, q = Q.q, pct = (x) => (c == null || !(ht > 0) ? null : r1((ht - x) / ht * 100));
    return { id: it.id, name: it.name, src: it.from, price: it.price, cost: c == null ? null : r2(c), new_cost: c == null ? null : r2(c + more), pct: pct(c), new_pct: pct(c + more), sold: pcs(Q), effect: r2(-more * q), keep: more > 0 ? reachPrice((ht + more) * k) : it.price };
  }).filter(Boolean).sort((/** @type {any} */ x, /** @type {any} */ y) => Math.abs(y.effect) - Math.abs(x.effect)); if (!rows.length) throw new Ask('ingredient-no-recipe', { ingredient: s.name });
  const effect = r2(rows.reduce((t, /** @type {any} */ x) => t + x.effect, 0));
  const facts = { ingredient: s.name, unit: s.unit, price_now: p0, new_price: p1, dishes_using_it: rows.length, effect_per_month_if_same_quantity: effect, dishes: rows.slice(0, 8).map((/** @type {any} */ x) => ({ item: x.name, cost_now: x.cost, cost_after: x.new_cost, margin_pct_now: x.pct, margin_pct_after: x.new_pct, price_now: x.price, ...(x.keep !== x.price ? { price_to_keep_same_margin: x.keep } : {}) })), note: 'effect counted on the last 30 days of sales' };
  return { facts, card: { type: 'shock', ingredient: s.name, unit: s.unit, from: p0, to: p1, effect, rows: rows.slice(0, 40) } };
}
/* « et si j'augmente les boissons de 5 % ? » : ce rayon seulement ; sans rayon nommé, toute la carte. */
async function whatIfAll(shop, a, vat, from, to) {
  if (a.percent == null && !a.add) throw new Ask('need-percent'); let shelf = null, only = null; if (a.category) { const G = await goods(shop), cats = shelvesOf(G); shelf = match(a.category, cats)[0]; if (!shelf) { only = match(a.category, G.map((x) => x.name), { strict: true }); if (!only.length) throw new Ask('category-unknown', { asked: String(a.category).slice(0, 60), categories: cats }); shelf = String(a.category).slice(0, 40); } }
  const L = group(await shop.lines({ from, to, by: only ? 'item' : 'cat' })).filter((x) => (only ? only.includes(x.k) : !shelf || fold(x.k) === fold(shelf))), cat = (x) => (only ? x.cat : x.k), sum = (f) => L.reduce((t, x) => t + f(x), 0), ttc = sum((x) => x.net); if (!ttc) throw new Ask('item-not-sold', { asked: shelf || 'menu' });
  const base = sum((x) => vat.ht(x.net, cat(x))), costedHt = sum((x) => vat.ht(x.costed, cat(x))), cost = sum((x) => x.cost), gain = a.add ? sum((x) => vat.ht(a.add * 100 * x.q, cat(x))) : base * a.percent / 100, m0 = costedHt - cost, m1 = m0 + (base ? gain * costedHt / base : 0);
  const /** @type {any} */ facts = { ...(shelf ? { category: shelf } : {}), all_prices: a.add ? `${a.add > 0 ? '+' : ''}${a.add} MAD` : a.percent + '%', last_30_days: { sales: mad(ttc), sales_without_vat: mad(base), margin: mad(m0) }, effect_per_month_if_same_quantity: mad(gain), ...(m0 > 0 && gain > 0 ? { can_lose_up_to_sales_pct: r1((1 - m0 / m1) * 100) } : m0 > 0 && m1 > 0 ? { must_sell_more_pct: r1((m0 / m1 - 1) * 100) } : m0 > 0 ? { warning: 'sold at a loss' } : {}), note: 'the effect is what the owner keeps, VAT removed, if customers buy the same quantities' };
  return { facts, card: { type: 'item', name: 'all', shelf, percent: a.add ? null : a.percent, add: a.add || null, lose: facts.can_lose_up_to_sales_pct ?? null, more: facts.must_sell_more_pct ?? null, whatIf: { percent: a.percent, effect_per_month_if_same_quantity: facts.effect_per_month_if_same_quantity }, sales: mad(ttc) } };
}

/* La carte passée en revue : retirer, revoir le prix, pousser. Sur 90 jours. */
export async function menuReview(shop, a = {}) {
  if (!(await shop.firstDay())) throw new Ask('no-sales-yet');
  const vat = await vatOf(shop), { rows, days } = await soldRows(shop, vat, (await goods(shop)).filter((x) => x.on));
  const byCat = new Map(); for (const x of rows) { const c = byCat.get(x.cat) || []; c.push(x); byCat.set(x.cat, c); }
  const sumQ = rows.reduce((t, x) => t + x.q, 0) || 1, avgQ = sumQ / (rows.length || 1), known = rows.filter((x) => x.rate != null), /** @type {any} */ avgRate = share(rows);
  const line = (x) => ({ name: x.name, price: x.price, sold: pcs(x), sold_per_week: r1(x.q / days * 7), sales: r2(x.ttc), ...(x.rate == null ? {} : { margin_pct: r1(x.rate), margin_per_unit: r2(x.unit), margin_per_month: Math.round(x.month) }) });
  /* à retirer : très peu demandé, et pas une poule aux œufs d'or ; au plus un article sur six, et jamais plus de douze : une liste qu'on lit */
  const weak = rows.filter((x) => x.q < avgQ * 0.35 && (x.rate == null || x.month < (rows.reduce((t, y) => t + (y.month || 0), 0) / rows.length) * 0.45)).sort((p, q) => (p.month ?? p.ttc / days * 30) - (q.month ?? q.ttc / days * 30));
  const remove = weak.slice(0, Math.min(12, Math.max(3, Math.ceil(rows.length / 6)))).map(line), gone = new Set(remove.map((x) => x.name));
  const push = known.filter((x) => !gone.has(x.name) && x.rate > avgRate && x.unit > 0 && x.q < avgQ).sort((p, q) => q.unit - p.unit).slice(0, 4).map(line);
  const pace = new Map(group(await shop.lines({ from: add(shop.today, -30), to: add(shop.today, -1) })).map((x) => [fold(x.k), x.q]));   // le gain d'un prix se compte sur 30 jours, comme sur la fiche de l'article
  const thin = known.filter((x) => !gone.has(x.name) && x.q >= avgQ * 0.8 && x.rate < avgRate - 4).sort((p, q) => q.q * (avgRate - q.rate) - p.q * (avgRate - p.rate)).slice(0, 4).map((x) => { const rate = vat.at(x.cat, shop.today), p2 = ideaPrice(x.price, x.cost, avgRate, rate), m2 = p2 / (1 + rate / 100) - x.cost; return { ...line(x), price_idea: p2, ...(x.unit > 0 && m2 > x.unit ? { can_lose_up_to_sales_pct: r1((1 - x.unit / m2) * 100) } : {}), gain_per_month_if_same_quantity: Math.round((p2 - x.price) / (1 + rate / 100) * (pace.get(fold(x.name)) || 0)) }; }).filter((x) => x.price_idea > x.price);
  const stars = known.filter((x) => x.q >= avgQ && x.rate >= avgRate - 4).sort((p, q) => q.total - p.total).slice(0, 4).map(line);
  const lost = remove.reduce((t, x) => t + (x.margin_per_month || 0), 0);
  const facts = { days_reviewed: days, items: rows.length, average_margin_pct: avgRate == null ? null : r1(avgRate), remove, remove_all_cost_per_month: lost, remove_note: 'margin lost per month at most, most customers will order something else', reprice: thin, push_more: push, stars, unknown_cost: rows.filter((x) => x.cost == null).slice(0, 8).map((x) => x.name) };
  /* La fiche s'ouvre sur ce qu'on a demandé. « et ça me rapporte combien ? » après toute la carte : sur les prix, comme la phrase (say/review.mjs). */
  const card = { type: 'menu', remove, reprice: thin, push, stars, lost, days }, own = { remove, reprice: thin, push }[a.what] || [], open = own.length ? a.what : null, best = open || (thin.length ? 'reprice' : push.length ? 'push' : null);
  return { facts, card: { ...card, ...(open ? { open } : {}) }, ...(best && best !== open ? { cards: { gain: { ...card, open: best } } } : {}) };
}

/* Le stock. Boutique : tailles vides, faible, ce qui dort, valeur. Cuisine : ce qui reste, combien de jours, quoi commander. */
export async function stock(shop, a = {}, lang = 'fr') {
  if (a.color && !(a.item || a.category || a.size)) a = { ...a, color: undefined }; const cat = await shop.catalog(), ing = ((await shop.doc('stock')) || {}).items || [];
  if (a.under > 0 && (ing.length || cat)) return below(shop, a, ing);
  if (ing.length && !((a.what === 'dead' || a.size) && cat)) return kitchen(shop, a, ing, lang);
  if (cat) { /* les couleurs de l'article demandé, pas celles de toute la boutique */
    const own = a.color ? await goods(shop) : [], said = a.item || a.category, who = said ? named(said, own) : own.map((x) => x.name), hues = [...new Set(own.filter((x) => who.includes(x.name)).flatMap((x) => x.sizes.map((v) => v.color)).filter(realColor))], hue = hues.length ? sameHue(a.color, hues) : null;
    if (hues.length && !hue) throw new Ask('no-such-color', { asked: String(a.color).slice(0, 20), colors: hues.slice(0, 10), ...(who.length === 1 ? { item: who[0] } : {}) }); const r = await shelves(shop, hue ? { ...a, hue } : a, lang); if (a.color) r.facts = { ...r.facts, ...(hue ? { color: hue } : { color_not_kept: a.color }) }; return r; }
  throw new Ask('no-stock-yet', { hint: 'the owner has not entered any stock in Kiwi' });
}
/* « ce qui est sous 3 en stock » : un article entier, ou seulement la taille qui manque. */
async function below(shop, a, ing) {
  const limit = a.under, few = (v) => v < limit, by = (x, y) => x.left - y.left;
  if (ing.length) { const rows = (await pantry(shop, ing)).filter((x) => few(x.have)), items = rows.map((x) => ({ item: x.name, left: x.have, unit: x.unit })).sort(by); return { facts: { fewer_than: { limit, count: items.length, items: items.slice(0, 20) } }, card: rows.length ? { type: 'stock', rows: rows.sort((x, y) => x.have - y.have).slice(0, 8) } : null }; }
  const rows = (await goods(shop)).filter((x) => x.sizes).map((x) => ({ x, sizes: x.sizes.filter((v) => few(v.stock) && x.sizes.length > 1) })).filter(({ x, sizes }) => few(x.stock) || sizes.length), items = rows.map(({ x, sizes }) => (few(x.stock) ? { item: x.name, left: x.stock } : { item: x.name, left: Math.min(...sizes.map((v) => v.stock)), sizes: sizes.slice(0, 6).map((v) => ({ size: [new Set(x.sizes.map((s) => s.color)).size > 1 ? v.color : '', v.size].filter(Boolean).join(' '), left: v.stock })) })).sort(by);
  return { facts: { fewer_than: { limit, count: items.length, items: items.slice(0, 20) } }, card: rows.length ? { type: 'shelf', rows: rows.map((r) => r.x).slice(0, 8).map(shelf) } : null };
}
/* Chaque ingrédient : ce qui reste, ce qu'il s'en consomme d'après les recettes, ce qu'il faudra d'ici à la fin de `horizon`, qui le livre et à quel prix. */
export async function pantry(shop, ing, horizon = list(shop.today, add(shop.today, 3))) {
  const doc = (await shop.doc('costs')) || {}, sold = await shop.lines({ from: add(shop.today, -28), to: add(shop.today, -1), time: true }), menu = await goods(shop), byName = new Map(menu.map((m) => [fold(m.name), m.id])), open = new Set(sold.map((l) => l.day)), use = new Map();
  /* consommation par jour de semaine, d'après les recettes et ce qui s'est vendu */
  for (const l of sold) { const r = (doc.recipes || {})[byName.get(fold(l.k))]; if (!r || !Array.isArray(r.lines)) continue; for (const x of r.lines) { const u = use.get(x.ing) || Array(7).fill(0); u[dow(l.day)] += l.q * x.qty / (Number(r.yield) || 1); use.set(x.ing, u); } }
  const nd = Array(7).fill(0); for (const d of open) nd[dow(d)]++;
  const need = (id, days) => { const u = use.get(id); return u ? days.reduce((t, d, i) => t + (nd[dow(d)] ? u[dow(d)] / nd[dow(d)] : 0) * (i === 0 ? 0.6 : 1), 0) : null; };
  const orders = await shop.purchases(add(shop.today, -120), shop.today), sup = new Map(); for (const o of orders) sup.set(o.item_id, { supplier: o.supplier, price: o.unit_cents / 100, day: o.day });
  return ing.map((i) => { const have = Number(i.currentStock) || 0, per = (use.get(i.id) || []).reduce((t, x) => t + x, 0) / (open.size || 1), n = need(i.id, horizon), low = have < (Number(i.reorderLevel) || 0), short = n != null && have < n; const s = sup.get(i.id) || {}; return { id: i.id, name: i.name, have, unit: i.unit, minimum: Number(i.reorderLevel) || 0, per_day: per ? r1(per) : undefined, days_left: per ? r1(have / per) : undefined, need: n == null ? undefined : r1(n), order: low || short ? Math.max(1, Math.ceil(Math.max((Number(i.parLevel) || 0) - have, (n || 0) * 1.15 - have))) : 0, supplier: s.supplier, unit_price: s.price ?? i.costPerUnit, low, short }; });
}
const MONTH = 30;
async function kitchen(shop, a, ing, lang) {
  const horizon = a.until ? list(shop.today, readPeriod(shop, a.until).to) : list(shop.today, add(shop.today, 3)), rows = await pantry(shop, ing, horizon);
  if (a.item) {
    const n = match(a.item, rows.map((x) => x.name));
    /* Un nom exact sur la carte prime sur une ressemblance dans le garde-manger. */
    if (!n.length || !n.some((x) => fold(x) === fold(a.item))) {
      const all = await goods(shop);
      if (!n.length || all.some((x) => fold(x.name) === fold(a.item))) {
        const p = await portions(shop, a.item, rows, all, horizon[horizon.length - 1]); if (p) return p;
        throw new Ask('ingredient-unknown', { asked: a.item, near: alike(a.item, [...all.map((x) => x.name), ...rows.map((x) => x.name)]), in_stock: rows.map((x) => x.name) });
      }
    }
    /* « du poulet » : le blanc et les cuisses, chacun son compte ; des kilos et des pièces ne s'additionnent pas. */
    if (n.length > 1) { const L = rows.filter((y) => n.includes(y.name)); return { facts: { asked: String(a.item).slice(0, 60), ingredients: L.slice(0, 8).map((y) => ({ name: y.name, in_stock: y.have, unit: y.unit, days_left: y.days_left, ...(y.order ? { order: y.order } : {}) })) }, card: { type: 'stock', rows: L.slice(0, 8), until: horizon[horizon.length - 1] } }; }
    const x = rows.find((y) => y.name === n[0]), facts = { ingredient: x.name, in_stock: x.have, unit: x.unit, minimum: x.minimum, used_per_day: x.per_day, days_left: x.days_left, needed_until: { date: horizon[horizon.length - 1], quantity: x.need }, enough: x.need == null ? 'unknown, no recipe uses it' : x.have >= x.need, order_suggestion: x.order || undefined, supplier: x.supplier, unit_price: x.unit_price };
    return { facts, card: { type: 'stock', rows: [x], single: true, until: horizon[horizon.length - 1] } };
  }
  const list_ = rows.filter((x) => x.order).sort((x, y) => (x.days_left ?? 99) - (y.days_left ?? 99)), by = new Map(); for (const x of list_) { const k = x.supplier || '?'; by.set(k, [...(by.get(k) || []), x]); }
  const facts = { to_order: [...by].map(([supplier, l]) => ({ supplier, items: l.map((x) => ({ name: x.name, in_stock: x.have + ' ' + x.unit, days_left: x.days_left, order: x.order + ' ' + x.unit, estimated_cost: Math.round(x.order * x.unit_price) })) })), total_estimated_cost: Math.round(list_.reduce((t, x) => t + x.order * x.unit_price, 0)), covers_until: horizon[horizon.length - 1], enough_of: rows.filter((x) => !x.order).map((x) => x.name), stock_value: Math.round(rows.reduce((t, x) => t + x.have * (x.unit_price || 0), 0)) };
  /* « qu'est-ce qui dort ? » recevait la liste à commander. Plus d'un mois d'avance dort ; ce qu'aucune recette n'emploie, on ne sait pas. */
  if (a.what === 'dead') {
    const held = rows.filter((x) => x.have > 0), worth = (x) => Math.round(x.have * (x.unit_price || 0)), known = held.filter((x) => x.per_day > 0), beyond = (x) => Math.max(0, x.have * (1 - MONTH / x.days_left)) * (x.unit_price || 0), L = known.filter((x) => x.days_left > MONTH).sort((x, y) => beyond(y) - beyond(x));
    if (!known.length) return { facts: { sleeping_unknown: 'no recipe says how much of each product is used', most_money_in: [...held].sort((x, y) => worth(y) - worth(x)).slice(0, 3).map((x) => ({ name: x.name, worth: worth(x) })) }, card: null };
    return { facts: { long_in_stock: L.slice(0, 10).map((x) => ({ name: x.name, in_stock: x.have + ' ' + x.unit, days_left: x.days_left, worth: worth(x) })), worth_beyond_a_month: Math.round(L.reduce((t, x) => t + beyond(x), 0)), in_no_recipe: held.length - known.length }, card: L.length ? { type: 'dead', pantry: true, total: Math.round(L.reduce((t, x) => t + beyond(x), 0)), rows: L.slice(0, 8).map((x) => ({ item: x.name, have: x.have, unit: x.unit, days_left: x.days_left, money_tied_up: worth(x) })) } : null };
  }
  if (a.what === 'value') return { facts: { stock_value: facts.stock_value, products: rows.length }, card: { type: 'value', used: rows.some((x) => x.per_day > 0), cost: facts.stock_value, retail: null, pieces: null, rows: [...rows].sort((x, y) => y.have * (y.unit_price || 0) - x.have * (x.unit_price || 0)).slice(0, 5).map((x) => ({ name: x.name, n: x.have, unit: x.unit, value: Math.round(x.have * (x.unit_price || 0)) })) } };
  return { facts, card: { type: 'order', groups: [...by].map(([supplier, l]) => ({ supplier, rows: l })), total: facts.total_estimated_cost, until: facts.covers_until } };
}
async function shelves(shop, a, lang) {
  const all = (await goods(shop)).map((x) => { if (!a.hue) return x; const sizes = x.sizes.filter((v) => v.color === a.hue); return { ...x, sizes, stock: sizes.reduce((t, v) => t + Math.max(0, v.stock), 0) }; }).filter((x) => !a.hue || x.sizes.length), from = add(shop.today, -60), L = new Map(group(await shop.lines({ from, to: shop.today })).map((x) => [fold(x.k), x])), vat = await vatOf(shop);
  const rows = all.map((x) => { const l = L.get(fold(x.name)), q = l ? l.q : 0; return { ...x, q60: q, loose: !!(l && l.loose), week: r1(q / 60 * 7), empty: x.sizes.filter((v) => v.stock <= 0 && x.sizes.length > 1).map((v) => [v.color && new Set(x.sizes.map((s) => s.color)).size > 1 ? v.color : '', v.size].filter(Boolean).join(' ')), weeks: q ? x.stock / (q / 60 * 7) : null }; });
  if (a.size) return inSize(a, rows, all, inOrder(new Set(all.flatMap(sizeNames))));
  if (a.item || a.category) { const said = a.item || a.category, n = named(said, rows); if (!n.length) throw noItem(said, all); if (n.length > 1) return together(said, rows.filter((y) => n.includes(y.name))); const /** @type {any} */ x = rows.find((y) => y.name === n[0]); const facts = { item: x.name, stock: x.stock, stock_value_at_selling_price: Math.round(x.price * x.stock), ...(x.cost == null ? {} : { stock_value_at_cost: Math.round(x.cost * x.stock) }), sizes: sizesOf(x), sold_last_60_days: pcs({ q: x.q60, loose: x.loose }), sold_per_week: x.week, weeks_left: x.weeks == null ? null : r1(x.weeks), empty_sizes: x.empty }; return { facts, card: { type: 'shelf', rows: [x].map(shelf), single: true } }; }
  const /** @type {any} */ dead = rows.filter((x) => x.stock > 0 && !x.q60 && (!x.created || x.created < shop.now - 60 * 864e5)), cost = (x) => (x.cost ?? 0) * x.stock;
  /* Seuls les huit qui immobilisent le plus se montrent : ce sont les seuls dont la dernière vente se cherche, et l'accueil (quick) ne la montre pas. */
  const asleep = dead.sort((x, y) => cost(y) - cost(x)).slice(0, 8), last = a.quick || !asleep.length ? new Map() : await shop.lastSold(asleep.map((x) => x.name));
  const missing = rows.filter((x) => x.empty.length && x.q60 > 0).sort((x, y) => y.q60 - x.q60), low = rows.filter((/** @type {any} */ x) => x.q60 > 0 && !x.empty.length && (x.stock <= x.reorder || (x.weeks != null && x.weeks < 2))).sort((x, y) => (x.weeks ?? 99) - (y.weeks ?? 99));
  const order = [...missing, ...low].slice(0, 8).map((x) => ({ item: x.name, stock: x.stock, empty_sizes: x.empty.length ? x.empty : undefined, sold_per_week: x.week, order: Math.max(1, Math.ceil(Math.max(x.week * 5 - x.stock, x.empty.length * 2, x.par ? x.par - x.stock : 0))) }));
  const facts = { stock_value_at_cost: Math.round(rows.reduce((t, x) => t + cost(x), 0)), stock_value_at_selling_price: Math.round(rows.reduce((t, x) => t + x.price * x.stock, 0)), pieces: rows.reduce((t, x) => t + x.stock, 0), missing_sizes: missing.slice(0, 8).map((x) => ({ item: x.name, empty_sizes: x.empty, sold_last_60_days: pcs({ q: x.q60, loose: x.loose }), sold_per_week: x.week, sales_missed_per_month_estimate: Math.round(x.q60 / 60 * 30 * x.price * x.empty.length / Math.max(1, x.sizes.length)) })), running_low: low.slice(0, 8).map((x) => ({ item: x.name, stock: x.stock, sold_per_week: x.week, weeks_left: x.weeks == null ? null : r1(x.weeks) })), sleeping: asleep.map((x) => ({ item: x.name, pieces: x.stock, money_tied_up: Math.round(cost(x)), last_sold: last.get(x.name) || 'never', price: x.price, cost: x.cost, clearance_price_idea: x.cost ? roundPrice(Math.max(x.price * 0.7, x.cost * 1.1)) : undefined })), sleeping_money_total: Math.round(dead.reduce((t, x) => t + cost(x), 0)), suggested_order: order, best_sellers_60_days: rows.filter((x) => x.q60).sort((x, y) => y.q60 - x.q60).slice(0, 5).map((x) => ({ item: x.name, sold: pcs({ q: x.q60, loose: x.loose }) })) };
  const card = a.what === 'dead' ? { type: 'dead', rows: facts.sleeping, total: facts.sleeping_money_total } : a.what === 'value' ? { type: 'value', cost: facts.stock_value_at_cost, retail: facts.stock_value_at_selling_price, pieces: facts.pieces } : { type: 'shelf', rows: [...missing, ...low].slice(0, 8).map(shelf), dead: facts.sleeping_money_total, order };
  if (a.what === 'dead') return { facts: { sleeping: facts.sleeping, sleeping_money_total: facts.sleeping_money_total, meaning: 'not sold for 60 days or more' }, card };
  if (a.what === 'value') return { facts: { stock_value_at_cost: facts.stock_value_at_cost, stock_value_at_selling_price: facts.stock_value_at_selling_price, pieces: facts.pieces, sleeping_money_total: facts.sleeping_money_total }, card };
  return { facts, card };
}
/* « robes » : tout le rayon de ce nom, et ce qui porte ce mot ailleurs ; « abaya nour » : elle seule. */
const named = (said, rows) => { const n = match(said, rows.map((x) => x.name)); return [...new Set([...rows.filter((x) => x.cat && isShelf(said, x.cat)).map((x) => x.name), ...n])]; };
function together(said, L) {
  const sum = (k) => L.reduce((t, x) => t + k(x), 0), rows = [...L].sort((p, q) => q.stock - p.stock);
  return { facts: { asked: String(said).slice(0, 60), items: L.length, pieces: sum((x) => x.stock), left: rows.slice(0, 12).map((x) => ({ item: x.name, in_stock: x.stock, ...(x.empty.length ? { empty_sizes: x.empty } : {}) })), stock_value_at_selling_price: Math.round(sum((x) => x.price * x.stock)), ...(L.every((x) => x.cost != null) ? { stock_value_at_cost: Math.round(sum((x) => x.cost * x.stock)) } : {}), sold_per_week: r1(sum((x) => x.week)) }, card: { type: 'shelf', rows: rows.slice(0, 8).map(shelf), pieces: sum((x) => x.stock), retail: Math.round(sum((x) => x.price * x.stock)) } };
}
/* « il reste combien d'abaya nour en M ? », « qu'est-ce qui me reste en 38 ? » : cette taille-là, et ce qui existe autour. */
function inSize(a, rows, all, sold) {
  const size = sold.find((s) => sameSize(s, a.size)); if (!size) throw new Ask('size-unknown', { asked: String(a.size).slice(0, 12), sizes: sold });
  const have = rows.map((x) => ({ x, n: leftIn(x, size) })).filter((r) => r.n != null);
  if (a.item || a.category) {
    const said = a.item || a.category, n = named(said, rows); if (!n.length) throw noItem(said, all);
    const hit = have.filter((r) => n.includes(r.x.name)); if (!hit.length) throw new Ask('size-unknown', { item: n.length > 1 ? String(said).slice(0, 40) : n[0], asked: size, sizes: sold.filter((z) => rows.some((y) => n.includes(y.name) && sizeNames(y).includes(z))) });
    if (hit.length === 1) { const { x, n: left } = hit[0]; return { facts: { item: x.name, size, left_in_this_size: left, stock: x.stock, sizes: Object.fromEntries(sizeNames(x).map((s) => [s, leftIn(x, s)])), sold_per_week: x.week }, card: { type: 'shelf', rows: [shelf(x)], single: true, size } }; }
    have.splice(0, have.length, ...hit);
  }
  const some = have.filter((r) => r.n > 0).sort((p, q) => q.n - p.n), none = have.filter((r) => r.n <= 0).sort((p, q) => q.x.q60 - p.x.q60);
  return { facts: { size, pieces: some.reduce((t, r) => t + r.n, 0), items_left: some.slice(0, 12).map((r) => ({ item: r.x.name, in_stock: r.n })), empty_in_this_size: none.slice(0, 12).map((r) => r.x.name) }, card: { type: 'shelf', rows: [...none, ...some].slice(0, 8).map((r) => shelf(r.x)), size } };
}
const shelf = (x) => ({ name: x.name, stock: x.stock, sizes: x.sizes, empty: x.empty, week: x.week, weeks: x.weeks == null ? null : r1(x.weeks) });
export { goods, r2, periodName, DAYS, pct, vatOf };
