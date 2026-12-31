/* Kiwi AI · faire : un changement, un message, un fichier, un rappel, « où je trouve… ».
 *
 * Rien ne s'écrit ici. Chaque outil rend une fiche ; un seul geste du patron l'applique
 * (assets/kiwi-ai/ui/apply.mjs), par les mêmes fonctions que les pages du tableau de bord. Un
 * numéro de téléphone va sur la fiche, jamais dans les faits que lit le modèle. */
import { add, monthName, periodName, dayName } from './period.mjs';
import { pcs } from './count.mjs';
import { mad, r1, match, group, noHouse, oneHouse, oneOf, readPeriod, Ask, fold } from './sales.mjs';
import { stranger } from './people.mjs';
import { isCategory } from '../../expenses/engine.js';
import { spentOn } from './spent-on.mjs';
import { breakEven } from './even.mjs';
import { goods, noItem, pantry, shelvesOf, vatOf, r2, reachPrice, stock, whatIfIngredient } from './items.mjs';
import { goal as goalFor } from './ahead.mjs';
import { wages } from './money.mjs';
import { countable, profileOf } from './tax-who.mjs';
import { periodAt, toFile } from './tax.mjs';
import { owing, payFor } from './owed.mjs';
import { houses } from './house.mjs';
import { crew } from './crew.mjs';

const WAIT = 'prepared, nothing is changed yet: the owner confirms with the button on the card';
export const idOf = (s) => { let h = 5381; for (const c of s) h = ((h * 33) ^ c.codePointAt(0)) >>> 0; return 'p' + h.toString(36); };
/* Les articles nommés, chacun avec son prix quand il en a un : « le café à 14 et le thé à 12 ». */
const named = (a) => (Array.isArray(a.items) && a.items.length ? a.items : a.item != null ? [a.item] : []).slice(0, 40).map((x) => (x && typeof x === 'object' ? { name: String(x.name || ''), price: Number(x.price) > 0 ? Number(x.price) : null } : { name: String(x), price: null })).filter((x) => x.name);
const names = (a) => named(a).map((x) => x.name);

/* Sous vingt dirhams, au demi-dirham ; au-dessus, au dirham : un prix qui se rend en monnaie. */
const coin = (p) => (p < 20 ? Math.round(p * 2) / 2 : Math.round(p));
const EVERY = /^(?:all|every ?thing|tout(?:e?s?)?|menu|carte|toute la carte|الكل|كلشي)$/i, MOST = 400, READ = 8;
/* Les articles visés : ceux qu'on nomme, un rayon entier, ou toute la carte. Un nom inconnu n'est jamais « tout ». */
/* fold : sans accents, en minuscules. */
const ASLEEP = /(?:ne|n)? ?se vend(?:ent)? (?:pas|plus|mal)|invendus?|(?:qui )?dor(?:t|ment)|(?:ne )?(?:part|partent|sort|sortent|bouge|bougent|marche|marchent) (?:pas|plus|mal)|stock mort|(?:not|n t|doesn t|don t|isn t|aren t) (?:sell|selling|move|moving)|unsold|dead stock|slow mov|ma ?kay?t?ba3|ma ?kayt7err?ek|راكد|ما ?كي?ت?باع|ما ?كيتحرك|لا يباع|لا تباع/;
/* Ces articles-là disent où l'argent dort : la porte (functions/api/agent/_door.js) la réserve au patron, comme la fiche « Ce qui dort ». */
export const aimsAsleep = (a) => { const L = names(a || {}); return L.length === 1 && !a.category && ASLEEP.test(fold(L[0])) && /^(?:promo|price|hide)$/.test(a.kind); };
function aimed(all, a) {
  const asked = names(a), some = (n) => all.slice(0, n).map((x) => x.name);
  if (!all.length) throw noItem(asked[0] || a.category || '', all);   // rien en vente encore : ni « tout », ni un rayon
  if (a.category && !asked.length) {
    /* « Boissons, Desserts » : deux rayons, sauf si un rayon porte ce nom-là en entier. */
    const cats = shelvesOf(all), full = cats.find((x) => fold(x) === fold(a.category)), want = full ? [full] : String(a.category).split(',').map((x) => x.trim()).filter(Boolean), hit = want.map((w) => match(w, cats)[0] || null);
    /* « tous les jus » : pas un rayon, mais plusieurs articles qui portent ce mot. */
    const like = want.map((w, i) => (hit[i] ? [] : match(w, all.map((x) => x.name), { strict: true }))), lost = want.findIndex((_, i) => !hit[i] && !like[i].length); if (lost >= 0) throw new Ask('category-unknown', { asked: want[lost].slice(0, 60), categories: cats });
    const picked = all.filter((x) => hit.includes(x.cat) || like.some((l) => l.includes(x.name))); return hit.every(Boolean) ? { whole: [...new Set(hit)].join(', '), picked } : { picked };
  }
  if (!asked.length) throw new Ask('which-item', { some_items: some(12) }); if (asked.length === 1 && EVERY.test(asked[0])) return { whole: true, picked: all };
  const own = new Map(named(a).filter((x) => x.price != null).map((x) => [x.name, x.price])), picked = [], to = new Map(); for (const n of asked) { const hit = match(n, all.map((x) => x.name)); if (!hit.length) throw noItem(n, all); if (own.has(n)) { if (hit.length > 1) throw new Ask('several-items-match', { which_one: hit.slice(0, 8).map((h) => all.find((x) => x.name === h)).map((x) => ({ name: x.name, price: x.price })) }); to.set(hit[0], own.get(n)); } for (const h of hit) if (!picked.some((x) => x.name === h)) picked.push(all.find((x) => x.name === h)); }
  return { picked, to, loose: picked.length > asked.length };
}
/* Changer un prix, retirer ou remettre un plat, une promo : les lignes à valider, et ce que ça fait. */
export async function change(shop, a = {}, lang = 'fr') {
  /* « J'ai payé 5 000 à Distrib Boissons » : un compte ouvert à ce nom se règle ; sinon c'est une dépense comme une autre. */
  if (a.kind === 'pay' || (a.kind === 'expense' && a.supplier && !a.new_bill)) { const /** @type {any} */ p = await payFor(shop, { ...a, due: a.method === 'cheque' && a.due ? futureDay(shop, a.due) : null }, lang); if (p) { p.card.id = idOf(JSON.stringify(p.card.row)); return p; } }
  if (a.kind === 'expense' || a.kind === 'pay' || a.kind === 'owe') return expense(shop, a, lang);
  if (a.kind === 'goal') return goalSet(shop, a, lang);
  if (a.kind === 'reminder' || a.kind === 'note') return remember(shop, a, lang);
  let why = null; if (a.ingredient && a.kind === 'price') { const k = await keepMargin(shop, a); a = { kind: 'price', items: k.items }; why = k.why; }
  /* « −30 % sur ce qui ne se vend pas » : les articles qui dorment, ceux de la fiche « Ce qui dort ». */
  if (aimsAsleep(a)) { const L = (/** @type {any} */ ((await stock(shop, { what: 'dead' }, lang)).facts) || {}).sleeping || []; if (!L.length) throw new Ask('nothing-asleep'); a = { ...a, items: L.map((x) => x.item) }; }
  const T = aimed(await goods(shop, a.kind === 'show'), a), whole = { ...(typeof T.whole === 'string' ? { category: T.whole } : {}), ...(why ? { because: why } : {}) };
  if (T.loose && a.new_price != null) throw new Ask('several-items-match', { which_one: T.picked.slice(0, 8).map((x) => ({ name: x.name, price: x.price })) });
  if (T.picked.length > MOST) throw new Ask('too-many-items', { items: T.picked.length, categories: shelvesOf(T.picked) });
  /* « à partir de demain » : la caisse change au doigt, pas à une date. La réponse le dit, et propose un rappel. */
  const r = await (a.kind === 'hide' || a.kind === 'show' ? onOff(shop, a, T, whole) : prices(shop, a, T, whole)), day = /^\d{4}-\d\d-\d\d$|^tomorrow$|^(?:this|next)_weekend$|^next_(?:week|month)$/.test(a.date || '') ? futureDay(shop, a.date) : null, ends = /^(?:price|promo)$/.test(a.kind) && /^\d{4}-\d\d-\d\d$|^tomorrow$|^this_weekend$/.test(a.due || '') ? futureDay(shop, a.due) : null;
  return day && day > shop.today ? { ...r, facts: { ...r.facts, asked_for: periodName({ from: day, to: day }, shop.today, lang), asked_for_day: day, ...(a.kind === 'price' || a.kind === 'promo' ? { price_change: true } : {}), starts: 'at the tap, Kiwi cannot schedule it; offer a reminder for that day' } } : ends && ends > shop.today ? { ...r, facts: { ...r.facts, ends_asked: periodName({ from: ends, to: ends }, shop.today, lang), ends_asked_day: ends, ends: 'Kiwi does not put the old price back by itself; offer a reminder for that day' } } : r;
}
/* Le poulet a augmenté : les prix de vente qui gardent la même marge, plat par plat. */
async function keepMargin(shop, a) {
  const vat = await vatOf(shop), r = await whatIfIngredient(shop, a, vat, add(shop.today, -30), add(shop.today, -1)), c = r.card; if (c.type !== 'shock') throw new Ask('need-percent');
  const only = names(a), all = c.rows.filter((x) => !only.length || match(only[0], c.rows.map((y) => y.name)).includes(x.name)), move = all.filter((x) => x.keep > x.price); if (!move.length) throw new Ask('no-price-moves', { already: true, items: all.slice(0, 4).map((x) => ({ name: x.name, price: x.price })) });
  return { items: move.map((x) => ({ name: x.name, price: x.keep })), why: { ingredient: c.ingredient, from: c.from, to: c.to } };
}
const month = async (shop) => { const S = group(await shop.lines({ from: add(shop.today, -30), to: add(shop.today, -1) })), by = new Map(S.map((y) => [fold(y.k), y])); return (name) => by.get(fold(name)); };
async function onOff(shop, a, T, whole) {
  if (T.loose && !a.all) throw new Ask('several-items-match', { which_one: T.picked.slice(0, 8).map((x) => x.name) });
  const on = a.kind === 'show', rows = T.picked.filter((x) => x.on !== on).map((x) => ({ id: x.id, name: x.name, from: x.on, to: on, src: x.from })); if (!rows.length) throw new Ask('already-so', { on, items: T.picked.slice(0, 4).map((x) => x.name) }); const sold = await month(shop);
  const facts = { ...whole, proposal: rows.slice(0, READ).map((x) => { const s = sold(x.name); return { item: x.name, now: x.from ? 'on the menu' : 'off the menu', after: on ? 'on the menu' : 'off the menu, its history is kept', ...(s ? { sold_last_30_days: pcs(s), sales_last_30_days: mad(s.net) } : { sold_last_30_days: 0 }) }; }), ...(rows.length > READ ? { and_more: rows.length - READ } : {}), status: WAIT };
  return { facts, card: { type: 'propose', kind: 'avail', id: idOf(JSON.stringify(rows)), on, rows, src: rows[0].src, ...whole } };
}
async function prices(shop, a, T, whole) {
  const vat = await vatOf(shop), pc = a.kind === 'promo' ? -Math.abs(Number(a.percent) || 0) : a.percent, picked = T.whole ? T.picked.filter((x) => x.price > 0) : T.picked, sold = await month(shop);
  const own = (x) => (T.to && T.to.get(x.name)) ?? null; const aim = Number(a.target_margin_pct) > 0 && Number(a.target_margin_pct) < 95 ? Number(a.target_margin_pct) / 100 : null; if (aim != null) { const blind = picked.filter((x) => x.cost == null); if (blind.length === picked.length) throw new Ask('cost-unknown', { items: blind.slice(0, 4).map((x) => x.name) }); }
  if (a.new_price == null && !a.add && !pc && aim == null && !picked.some((x) => own(x) != null)) throw new Ask(a.kind === 'promo' ? 'which-percent' : 'which-price', { items: picked.slice(0, 6).map((x) => ({ name: x.name, price: x.price })) });
  const every = picked.filter((x) => aim == null || x.cost != null).map((x) => {
    const to = r2(own(x) != null ? own(x) : aim != null ? reachPrice(x.cost / (1 - aim) * (1 + vat.at(x.cat, shop.today) / 100)) : a.new_price != null ? Number(a.new_price) : a.add ? x.price + Number(a.add) : coin(x.price * (1 + pc / 100))), k = 1 + vat.at(x.cat, shop.today) / 100, s = sold(x.name), q = s ? s.q : 0, was = x.price / k, will = to / k;
    return { id: x.id, name: x.name, src: x.from, from: x.price, to, cost: x.cost, q, margin_before: x.cost == null || !(was > 0) ? null : r1((was - x.cost) / was * 100), margin_after: x.cost == null || !(to > 0) ? null : r1((will - x.cost) / will * 100), margin_left: x.cost == null ? null : r2(will - x.cost), effect: r2((to - x.price) / k * q) };
  });
  if (every.some((x) => !(x.to > 0) || x.to > 1e6)) throw new Ask('price-not-possible', { got: every.filter((x) => !(x.to > 0) || x.to > 1e6).slice(0, 4).map((x) => ({ name: x.name, new_price: x.to })) });
  const rows = every.filter((x) => Math.abs(x.to - x.from) > 0.004), same = every.length - rows.length; if (!rows.length) throw new Ask('no-price-moves', { already: a.new_price != null || !!(T.to && T.to.size), items: every.slice(0, 4).map((x) => ({ name: x.name, price: x.from })) });
  const line = (x) => ({ item: x.name, price_now: x.from, new_price: x.to, change: r2(x.to - x.from), ...(x.margin_before == null ? { margin: 'unknown, no cost entered' } : { margin_pct_now: x.margin_before, margin_pct_after: x.margin_after, left_per_unit_after: x.margin_left }), sold_last_30_days: Math.abs(x.q) < 10 ? r1(x.q) : Math.round(x.q), effect_per_month_if_same_quantity: x.effect, ...(x.margin_left != null && x.margin_left <= 0 ? { warning: 'this price is below cost: money is lost on each sale' } : {}), ...(Math.abs(x.to / x.from - 1) > 0.5 ? { check: 'a very big change, ask the owner to confirm the figure' } : {}) });
  const even = breakEven(rows), loss = rows.filter((x) => x.margin_left != null && x.margin_left <= 0), facts = { ...whole, ...(a.kind === 'promo' ? { promo_percent_off: Math.abs(pc) || (rows.length === 1 && rows[0].to < rows[0].from ? r1((1 - rows[0].to / rows[0].from) * 100) : 0) } : {}), proposal: rows.slice(0, READ).map(line), ...(rows.length > READ ? { and_more: rows.length - READ } : {}), ...(rows.length > 1 ? { total_effect_per_month_if_same_quantity: r2(rows.reduce((t, x) => t + x.effect, 0)) } : {}), ...(even ? { [even.up ? 'can_lose_up_to_sales_pct' : 'must_sell_more_pct']: even.pct } : {}), ...(same ? { unchanged_once_rounded: same } : {}), ...(same && T.to && T.to.size ? { already_at_that_price: every.filter((x) => !rows.includes(x)).slice(0, 4).map((x) => ({ item: x.name, price: x.from })) } : {}), ...(loss.length ? { sold_at_a_loss: loss.slice(0, READ).map((x) => x.name) } : {}), ...(rows.length > 1 && rows.some((x) => Math.abs(x.to / x.from - 1) > 0.5) ? { very_big_change: true } : {}), status: WAIT };
  return { facts, card: { type: 'propose', kind: 'price', promo: a.kind === 'promo' ? facts.promo_percent_off : undefined, id: idOf(JSON.stringify(rows.map((x) => [x.id, x.to]))), rows, src: rows[0].src, ...(same ? { same } : {}), ...whole } };
}

/* Le prix et l'état de ces articles, tels que la caisse les voit maintenant : relus juste avant d'appliquer, puis juste après. */
export async function now(shop, ids) {
  const want = new Set((Array.isArray(ids) ? ids : []).slice(0, MOST).map((x) => String(x).slice(0, 80))), all = await goods(shop, true);
  return { facts: {}, card: { type: 'now', rows: all.filter((x) => want.has(String(x.id))).map((x) => ({ id: x.id, src: x.from, price: x.price, on: x.on })) } };
}

async function expense(shop, a, lang) {
  const amount = Number(a.amount); if (!(amount > 0) || amount > 1e7) throw new Ask('which-amount', { to: String(a.supplier || a.text || '').replace(/\s+/g, ' ').trim().slice(0, 60) || undefined }); const later = a.kind === 'owe', day = a.date ? readPeriod(shop, a.date).from : shop.today; if (day > shop.today) throw new Ask('date-in-the-future', { date: day }); const what = String(a.text || a.note || '').replace(/\s+/g, ' ').trim().slice(0, 120);
  const known = [...new Set([...(await shop.suppliers()).map((s) => s.name), ...(await shop.spent(add(shop.today, -200), shop.today)).map((e) => e.supplier)].filter(Boolean))], bought = await shop.spent(add(shop.today, -200), shop.today), times = (n) => bought.filter((e) => e.supplier === n).length, supplier = (a.supplier ? houses(a.supplier, known) : []).sort((x, y) => times(y) - times(x))[0] || String(a.supplier || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  const past = supplier ? bought.filter((e) => e.supplier === supplier) : [], cat = a.category && isCategory(a.category) ? a.category : past.length ? past[past.length - 1].category || past[past.length - 1].cat : spentOn(`${a.category || ''} ${what} ${supplier}`, { staff: ((await shop.team()).members || []).map((m) => m.first) }),
    /* Au-delà de 5 000 MAD, payer en espèces fait perdre la TVA : Kiwi demande au lieu de supposer. */
    said = later ? 'later' : ['cash', 'card', 'transfer', 'cheque'].includes(a.method) ? a.method : null, method = said || (amount >= 5000 ? '' : 'cash'), cents = Math.round(amount * 100), vatCents = a.vat > 0 && a.vat < amount ? Math.round(a.vat * 100) : 0, due = later && a.due ? futureDay(shop, a.due) : null;
  /* La même somme, au même nom : déjà payée ce jour-là, ou déjà notée comme due. */
  const twin = later ? (await owing(shop)).some((s) => s.name === supplier && s.debts.some((d) => d.total === cents)) : past.some((e) => e.date === day && Math.round(e.cents ?? e.amountCents) === cents), row = { date: day, amountCents: cents, supplier, category: cat, method, note: what.charAt(0).toUpperCase() + what.slice(1), vatCents, ...(due ? { due } : {}) };
  return { facts: { proposal: { [later ? 'bill_to_pay_later' : 'expense']: mad(cents), to: supplier || 'nobody named', ...(what ? { for: what } : {}), date: day, category: cat, ...(a.category && a.category === cat && cat !== 'other' ? { under: cat } : {}), ...(later ? { pay_before: due || 'no date given' } : { paid_by: said || 'not said' }), vat: vatCents ? mad(vatCents) : 'not given' }, ...(twin ? { warning: later ? 'the same amount is already owed to this supplier: ask whether it is a second bill' : 'the same amount to the same supplier that day is already entered: ask whether it is a second bill' } : {}), status: WAIT }, card: { type: 'propose', kind: 'expense', id: idOf(JSON.stringify(row)), row, twin: !!twin, day: dayName(day, lang), ...(said ? {} : { guess: true }) } };
}
async function goalSet(shop, a, lang) { const g = await goalFor(shop, a, lang); return { facts: { ...g.facts, status: WAIT }, card: { ...g.card, propose: true, id: idOf('goal' + g.card.month + g.card.goal) } }; }
async function remember(shop, a, lang) {
  const text = String(a.text || '').trim().slice(0, 200); if (!text) throw new Ask('what-to-remember'); const day = a.kind === 'reminder' ? (a.date ? futureDay(shop, a.date) : add(shop.today, 1)) : null, row = { text, day };
  return { facts: { proposal: a.kind === 'reminder' ? { reminder: text, date: day, day: dayName(day, lang), where: 'it shows at the top of Kiwi AI that day; it does not ring' } : { note: text, use: 'Kiwi AI keeps it in mind for this shop' }, status: WAIT }, card: { type: 'propose', kind: a.kind, id: idOf(JSON.stringify(row)), row, day: day ? dayName(day, lang) : null } };
}
export function futureDay(shop, text) { const t = String(text); if (/^\d{4}-\d{2}-\d{2}$/.test(t)) { const next = `${Number(t.slice(0, 4)) + 1}${t.slice(4)}`, far = add(shop.today, -60) > t && next >= shop.today; if (t < shop.today && !far) throw new Ask('date-in-the-past', { date: t }); return far ? next : t; } const p = readPeriod(shop, t); return p.from >= shop.today ? p.from : p.to >= shop.today ? p.to : add(shop.today, 1); }

/* Un message WhatsApp prêt : la commande au fournisseur, le rappel d'une ardoise, « revenez nous voir ». */
const HELLO = { fr: 'Bonjour', en: 'Hello', ar: 'السلام عليكم', dj: 'السلام عليكم' };
const first = (n) => String(n || '').trim().split(/\s+/)[0], REST = 14;
const TXT = {
  order: { fr: (s, l, d) => `Bonjour, c’est ${s}. Pour ${d}, il nous faut :\n${l}\nPouvez-vous me confirmer la livraison et le prix ? Merci.`, en: (s, l, d) => `Hello, this is ${s}. For ${d} we need:\n${l}\nCan you confirm the delivery and the price? Thank you.`, ar: (s, l, d) => `السلام عليكم، معكم ${s}. نحتاج ${d}:\n${l}\nالمرجو تأكيد التوصيل والثمن. شكراً.`, dj: (s, l, d) => `السلام عليكم، معاك ${s}. محتاجين ${d}:\n${l}\nعافاك أكد ليا التوصيل و الثمن. شكرا.` },
  debt: { fr: (s, n, m) => `Bonjour ${n}, c’est ${s}. Petit rappel : il reste ${m} MAD sur votre compte chez nous. Passez quand cela vous arrange. Merci et à bientôt.`, en: (s, n, m) => `Hello ${n}, this is ${s}. A small reminder: ${m} MAD is still open on your account with us. Drop by whenever it suits you. Thank you, see you soon.`, ar: (s, n, m) => `السلام عليكم ${n}، معكم ${s}. تذكير بسيط: بقي ${m} درهم في حسابكم عندنا. مرحباً بكم متى تيسر لكم. شكراً.`, dj: (s, n, m) => `السلام عليكم ${n}، معاك ${s}. غير تذكير صغير: باقي ${m} درهم فالحساب ديالك عندنا. مرحبا بك وقت ما كان مناسب ليك. شكرا.` },
  back: { fr: (s, n) => `Bonjour ${n}, c’est ${s}. Cela fait un moment qu’on ne vous a pas vu, et vous nous manquez. Passez nous dire bonjour cette semaine, cela nous fera plaisir.`, en: (s, n) => `Hello ${n}, this is ${s}. It has been a while and we miss you. Come and say hello this week, it will make our day.`, ar: (s, n) => `السلام عليكم ${n}، معكم ${s}. مرّ وقت طويل على آخر زيارة واشتقنا إليكم. مرحباً بكم هذا الأسبوع، يسعدنا أن نراكم.`, dj: (s, n) => `السلام عليكم ${n}، معاك ${s}. هادي شحال ما شفناك، توحشناك. دوز سلم علينا هاد السيمانة، غادي نفرحو بيك.` },
};
/* « commande du lait et du sucre » : ces produits-là, chez celui qui les livre, dans la quantité qui manque, sinon celle de la dernière livraison. */
async function wanted(shop, a) {
  const said = (Array.isArray(a.items) ? a.items : []).slice(0, 20).map((x) => (x && typeof x === 'object' ? { name: String(x.name || x.item || ''), order: Number(x.quantity ?? x.qty) || 0, unit: String(x.unit || '').slice(0, 12) } : { name: String(x), order: 0, unit: '' })).filter((x) => x.name.trim()); if (!said.length) return null;
  const ing = ((await shop.doc('stock')) || {}).items || [], rows = ing.length ? await pantry(shop, ing) : [], last = new Map(); if (rows.length) for (const o of await shop.purchases(add(shop.today, -365), shop.today)) last.set(o.item_id, o);
  return said.flatMap((x) => { const hit = match(x.name, rows.map((r) => r.name)); return hit.length ? hit.map((n) => { const r = rows.find((y) => y.name === n), o = last.get(r.id), old = !x.order && !r.order && o && o.qty > 0; return { name: r.name, order: x.order || r.order || (old ? r1(o.qty) : 0), unit: x.unit || r.unit || '', supplier: r.supplier || null, old: !!old }; }) : [{ ...x, name: x.name.slice(0, 60), supplier: null }]; });
}
/* Une maison par message : celle qu'on nomme, sinon celle qui livre le plus de ces produits. */
async function orderOf(shop, a, L, own) {
  const want = await wanted(shop, a); if (!want) return null; const sup = await shop.suppliers(), all = [...new Set([...want.map((x) => x.supplier), ...sup.map((s) => s.name)].filter(Boolean))], n = (k) => want.filter((x) => x.supplier === k).length, who = a.to ? oneHouse(a.to, all) : want.map((x) => x.supplier).filter(Boolean).sort((x, y) => n(y) - n(x))[0];
  if (a.to && !who) throw noHouse(a.to, all);
  const lines = want.filter((x) => a.to || !x.supplier || x.supplier === who), others = want.filter((x) => !lines.includes(x)), s = sup.find((x) => x.name === who) || {}, text = own || TXT.order[L](shop.name, lines.map((x) => `- ${x.name}${x.order ? ` : ${x.order} ${x.unit || ''}` : ''}`.trim()).join('\n'), dayName(add(shop.today, 1), L === 'dj' ? 'ar' : L));
  return { facts: { ...(who ? { to: who } : { supplier_not_known: 'no delivery of these products was ever entered, the owner picks the contact in WhatsApp' }), message: text, lines: lines.map((x) => ({ item: x.name, quantity: x.order || undefined, unit: x.unit || undefined })), ...(lines.some((x) => x.old) ? { quantities_from_last_delivery: true } : {}), ...(lines.some((x) => !x.order) ? { no_quantity: lines.filter((x) => !x.order).map((x) => x.name) } : {}), ...(others.length ? { other_suppliers: others.map((x) => ({ item: x.name, supplier: x.supplier })) } : {}), phone_known: !!s.phone, status: 'ready on the card; the owner taps to open WhatsApp and sends it' }, card: { type: 'message', kind: who ? 'order' : 'free', list: [{ name: who || '', phone: s.phone || '', text }] } };
}
export async function message(shop, a = {}, lang = 'fr') {
  const L = TXT.order[a.language] ? a.language : lang, own = String(a.text || '').trim().slice(0, 700);
  if (a.kind === 'supplier_order') {
    const mine = await orderOf(shop, a, L, own); if (mine) return mine;
    const sup = await shop.suppliers(), /** @type {any} */ O = await stock(shop, { what: 'order' }, lang).catch(() => null), groups = O && O.card.type === 'order' ? O.card.groups : [], all_ = [...new Set([...groups.map((g) => g.supplier), ...sup.map((s) => s.name)].filter((x) => x && x !== '?'))], who = a.to ? oneHouse(a.to, all_) : (groups[0] || {}).supplier; if (a.to && !who) throw noHouse(a.to, all_);
    if (!who) throw new Ask('which-supplier', { suppliers: sup.slice(0, 12).map((s) => s.name) }); const g = groups.find((x) => x.supplier === who), lines = (g ? g.rows : []).filter((x) => x.name); if (!lines.length) throw new Ask('nothing-to-order-from-them', { supplier: who, others: groups.map((x) => x.supplier) });
    const s = sup.find((x) => x.name === who) || {}, d = dayName(add(shop.today, 1), L === 'dj' ? 'ar' : L), text = own || TXT.order[L](shop.name, lines.map((x) => `- ${x.name} : ${x.order} ${x.unit || ''}`.trim()).join('\n'), d);
    return { facts: { to: who, message: text, lines: lines.map((x) => ({ item: x.name, quantity: x.order, unit: x.unit })), phone_known: !!s.phone, status: 'ready on the card; the owner taps to open WhatsApp and sends it' }, card: { type: 'message', kind: 'order', list: [{ name: who, phone: s.phone || '', text }] } };
  }
  const all = await shop.clients();
  if (a.kind === 'debt') {
    const D = await shop.debtors(); if (!D.length) throw new Ask('nobody-owes'); const n = a.to ? oneOf(a.to, D.map((x) => x.name), 'to', () => new Ask('client-unknown', { asked: String(a.to).slice(0, 60), who_owes: D.slice(0, 8).map((x) => x.name) })) : null;
    /* Le numéro vient de la fiche de cette dette. À défaut, d'un client du même nom, s'il est seul à le porter, et la fiche demande de vérifier. */
    const phoneOf = (x) => { if (x.phone) return { phone: x.phone }; const own_ = x.source === 'client' && all.find((y) => y.id === x.key); if (own_) return { phone: own_.phone || '' }; const same = fold(x.name) ? all.filter((y) => fold(y.name) === fold(x.name)) : []; return same.length === 1 && same[0].phone ? { phone: same[0].phone, check: true } : { phone: '' }; };
    const list = D.filter((x) => !n || x.name === n).slice(0, 12).map((x) => ({ name: x.name, owes: mad(x.owedCents), ...phoneOf(x), text: own && n ? own : TXT.debt[L](shop.name, /* une facture va souvent à une société : son nom entier, pas « Atelier » */ x.source === 'invoice' ? x.name : first(x.name), String(mad(x.owedCents))) }));
    return { facts: { to: list.map((x) => ({ name: x.name, owes: x.owes, phone_known: !!x.phone })), message: list[0].text, status: 'ready on the card; the owner taps to open WhatsApp and sends it' }, card: { type: 'message', kind: 'debt', list } };
  }
  if (a.kind === 'win_back' || a.kind === 'client') {
    let L2 = all; if (a.to) { const n = oneOf(a.to, all.map((c) => c.name), 'to', () => stranger(a.to, all.map((c) => c.name))); L2 = all.filter((c) => c.name === n).slice(0, 3); }
    else { const { clients } = await import('./people.mjs'), /** @type {any} */ lost = await clients(shop, { what: 'lost' }, lang); L2 = lost.card.rows.map((r) => all.find((c) => c.id === r.id)).filter(Boolean); }
    /* Quelqu'un à qui on vient d'écrire, d'ici ou de la caisse, n'est pas relancé : deux semaines de silence. Nommé par le patron, il l'est, et on le dit. */
    const wrote = await shop.written(), since = shop.now - REST * 864e5, last = (c) => wrote.get(c.id) || { ts: 0 }, said = (d) => dayName(d, L === 'dj' ? 'ar' : L), tired = a.to ? [] : L2.filter((c) => last(c).ts > since), fresh = L2.filter((c) => !tired.includes(c));
    if (L2.length && !fresh.length) throw new Ask('already-written', { people: tired.length, last: said(tired.map((c) => last(c).day).sort().pop()) });
    const ok = fresh.filter((c) => c.phone && c.consent !== 0), list = ok.slice(0, 20).map((c) => ({ id: c.id, name: c.name, phone: c.phone, text: own ? own.replace(/\{(?:prenom|prénom|name|first_name)\}/gi, first(c.name)) : TXT.back[L](shop.name, first(c.name)) }));
    if (!L2.length) throw new Ask('nobody-to-write-to'); if (!list.length) throw new Ask('no-phone-or-no-consent', { people: fresh.length });
    return { facts: { to: list.map((x) => x.name), people: list.length, left_out_no_phone_or_no_consent: fresh.length - ok.length, ...(tired.length ? { left_out_written_recently: tired.length } : {}), ...(a.to && list.length === 1 && last(ok[0]).ts > since ? { already_written_on: said(last(ok[0]).day) } : {}), message: list[0].text, status: 'ready on the card, one tap per person opens WhatsApp; the owner sends' }, card: { type: 'message', kind: 'back', list } };
  }
  if (!own) throw new Ask('which-message'); return { facts: { message: own, status: 'ready to copy or send by WhatsApp' }, card: { type: 'message', kind: 'free', list: [{ name: String(a.to || ''), phone: '', text: own }] } };
}

/* Un fichier pour le patron ou son comptable. Le navigateur le fabrique avec les mêmes chiffres. */
export const FILES = { sales: ['xlsx'], expenses: ['xlsx'], vat: ['pdf', 'xlsx'], auto_entrepreneur: ['pdf'], payslip: ['pdf'], payroll: ['pdf', 'xlsx'], accountant: ['zip'], stock: ['xlsx'], clients: ['xlsx'] };
export async function file(shop, a = {}, lang = 'fr') {
  const kind = FILES[a.kind] ? a.kind : 'sales'; let p = readPeriod(shop, a.period, kind === 'payslip' && +shop.today.slice(8) > 15 ? 'this_month' : 'last_month'), format = FILES[kind].includes(a.format) ? a.format : FILES[kind][0], facts = {}, more = {};
  /* Rien encore à y mettre : le dire, au lieu de préparer un fichier vide. */
  if (['sales', 'accountant', 'vat', 'auto_entrepreneur'].includes(kind) && !(await shop.firstDay()) && !(kind === 'accountant' && (await shop.spent(add(shop.today, -400), shop.today)).length)) throw new Ask('no-sales-yet');
  if (kind === 'vat' || kind === 'auto_entrepreneur') { const P = await profileOf(shop); if (P.done && (kind === 'vat' ? !P.takesVat : P.regime !== 'ae')) throw new Ask(kind === 'vat' ? 'no-vat-here' : 'no-ae-here'); if (kind === 'vat') { const q = P.vat === 'quarter', last = periodAt((p.to < shop.today ? p.to : shop.today).slice(0, 7), q), due = toFile(shop, {}, q), one = last.from > p.from && due.from >= p.from && due.to <= last.to ? due : last; /* « le fichier TVA du trimestre » : celle qu'il faut déposer maintenant */ p = { ...p, from: one.from, to: one.to }; } await countable(shop, P, p.to); }
  /* Les bulletins : une personne quand elle est nommée, toute l'équipe sinon. Le numéro CNSS et la famille se complètent sur la fiche. */
  if (kind === 'payslip') {
    const T = await shop.team(), L = crew(T, a.person), n = a.person ? oneOf(a.person, L.map((m) => m.name), 'person', () => new Ask('person-unknown', { asked: a.person, team: T.members.map((m) => m.first) })) : null;
    const W = (await wages(shop, p.to.slice(0, 7))).rows, known = (await shop.memo()).people || {}, one = (r) => ({ id: r.id, name: r.name, net: mad(r.netCents), gross: mad(r.grossCents), cnss: (known[r.id] || {}).cnss || '', family: r.dependents });
    if (n) { const who = L.find((m) => m.name === n), r = W.find((x) => x.id === who.id); if (!r) throw new Ask('no-salary-entered', { person: who.name }); more.person = one(r); Object.assign(facts, { person: r.name, net_to_pay: mad(r.netCents), gross: mad(r.grossCents) }); }
    else { if (!W.length) throw new Ask('no-salaries-entered'); more.people = W.map(one); Object.assign(facts, { people: W.length, net_to_pay_in_all: mad(W.reduce((t, r) => t + r.netCents, 0)) }); }
  }
  if (kind === 'accountant') { const n = (await shop.spent(p.from, p.to)).filter((x) => x.receiptKey).length; more.photos = n; if (n) facts.bill_photos_inside = n; if ((await profileOf(shop)).takesVat) facts.vat_inside = true; }
  return { facts: { file: kind, format, period: periodName(p, shop.today, lang), ...facts, status: 'the button on the card makes the file and lets the owner send it; Kiwi sends nothing by itself' }, card: { type: 'file', kind, format, formats: FILES[kind], from: p.from, to: p.to, title: periodName(p, shop.today, lang), ...more } };
}

/* Un calcul demandé par le modèle : il ne compte jamais lui-même. Nombres, + - * / ( ) et %. */
export function calc(_shop, a = {}) {
  const src = String(a.expression || '').replace(/[\s\u202f\u00a0]/g, '').replace(/,/g, '.').replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-'); if (!src || src.length > 200 || !/^[\d.+\-*/()%]+$/.test(src)) throw new Ask('bad-expression', { allowed: 'numbers and + - * / ( ) %' });
  let i = 0; const peek = () => src[i], num = () => { const m = /^\d*\.?\d+/.exec(src.slice(i)); if (!m) throw new Ask('bad-expression'); i += m[0].length; let v = Number(m[0]); while (peek() === '%') { i++; v /= 100; } return v; };
  const atom = () => { if (peek() === '-') { i++; return -atom(); } if (peek() === '+') { i++; return atom(); } if (peek() === '(') { i++; const v = sum(); if (peek() !== ')') throw new Ask('bad-expression'); i++; let w = v; while (peek() === '%') { i++; w /= 100; } return w; } return num(); };
  const prod = () => { let v = atom(); while (peek() === '*' || peek() === '/') { const o = src[i++], w = atom(); if (o === '/' && w === 0) throw new Ask('division-by-zero'); v = o === '*' ? v * w : v / w; } return v; };
  const sum = () => { let v = prod(); while (peek() === '+' || peek() === '-') { const o = src[i++], w = prod(); v = o === '+' ? v + w : v - w; } return v; };
  const v = sum(); if (i < src.length || !Number.isFinite(v)) throw new Ask('bad-expression'); return { facts: { [String(a.label || 'result').slice(0, 40)]: Math.round(v * 100) / 100 }, card: null };
}

export { monthName };
