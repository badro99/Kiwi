/* Kiwi AI · la liste des outils : ce que l'assistant sait chercher, calculer et préparer.
 *
 * Une seule table pour le modèle (schemas()), pour les boutons et le mode privé (runTool), et
 * pour la boutique de démonstration. Chaque outil rend { facts, card } : les faits pour le
 * modèle, la fiche pour l'écran. Un outil qui ne peut pas répondre rend { ask } : ce qui manque. */
import { sales, whyChanged, Ask } from './sales.mjs';
import { CHANNELS } from './channel.mjs';
import { item, menuReview, stock } from './items.mjs';
import { profit, expenses, supplierPrices, marginTrend, MOVABLE, SHARED } from './money.mjs';
import { cashAhead, cheques } from './cash.mjs';
import { owed } from './owed.mjs';
import { team, voids, pay, clients } from './people.mjs';
import { punctual } from './punctual.mjs';
import { extraHours } from './extra-hours.mjs';
import { shopInfo, INFO } from './shop.mjs';
import { forecast, goal } from './ahead.mjs';
import * as T from './tax.mjs';
import { profile } from './tax-profile.mjs';
import { vatKind, vatOnSales } from './vat-part.mjs';
import { notesFor, TOPICS } from './law-notes.mjs';
import { change, message, file, calc, FILES } from './do.mjs';
import { HOW, howTo } from './how.mjs';
import { brief } from './brief.mjs';
import { memory } from './memory.mjs';

const S = (d) => ({ t: 'string', d }), N = (d) => ({ t: 'number', d }), B = (d) => ({ t: 'boolean', d }), E = (...e) => ({ t: 'string', e }), P = S('see PERIODS');
const list = (d, of = { type: 'string' }) => ({ t: 'array', d, of });

export const TOOLS = {
  sales: { d: 'What was sold: total, or the average per open day, week or month (per), tickets, average ticket, refunds, discounts, tips, always compared with a period before. Split with by; by: ticket = the biggest tickets, size = clothing sizes, color = clothing colours. Filter by item, category, size, seller, channel or hours of the day.', p: { period: P, compare: S('previous, last_year or a period'), by: E('day', 'week', 'month', 'hour', 'weekday', 'item', 'category', 'seller', 'method', 'channel', 'ticket', 'size', 'color'), item: S(), category: S(), size: S('M, 38'), hours: S('part of the day: 18- after 6 pm, -12 morning, 12-15 lunch'), seller: S(), per: E('day', 'week', 'month'), channel: E(...CHANNELS), order: E('best', 'worst', 'quantity', 'least', 'margin', 'low_margin', 'none'), limit: N(), except: S('with by item or category: what to leave out of the list') }, run: sales },
  why_changed: { d: 'Explains why sales went up or down in a period: hours, items, sellers, cancellations, calendar, with the money behind each cause.', p: { period: P, against: S('period to compare with') }, run: whyChanged },
  item: { d: 'One product: price, cost, margin, units sold, stock, recipe. And what-ifs: another price, a percent change, an ingredient price, the price for a target margin (percent, or MAD kept per sale). advice = what price it should sell at. item "new" + cost = the price for something not on the menu yet. item "all" with percent or add (+2 dirhams) = every price, or one category. item "all" + ingredient + percent, add or ingredient_price = a supplier price goes up: every dish that uses it, and the price that keeps the margin.', p: { item: S(), category: S(), price: N(), percent: N(), add: N(), ingredient: S(), ingredient_price: N(), target_margin_pct: N(), target_margin: N(), cost: N('what one costs the owner'), earn: N('how many to sell to make this much'), advice: B('what price should it be?') }, need: ['item'], run: item },
  menu_review: { d: 'Which items to push, keep, reprice or remove, with sales and margin.', p: { what: E('all', 'remove', 'reprice', 'push') }, run: menuReview },
  stock: { d: 'Stock: what to order and from whom (order), what is left of one thing or of a whole category (item), missing sizes and low items, what sleeps (dead), its value.', p: { what: E('order', 'low', 'dead', 'value'), item: S(), size: S('M, 38: what is left in this size'), color: S('noir: only this colour'), until: S('order to last until this day'), under: N('everything with fewer than this left') }, run: stock },
  profit: { d: 'What the owner really keeps: sales without VAT minus goods, staff, rent and other costs. Also the biggest cost and the sales needed per day to break even. cost + new_cost (its new monthly amount), add_cost (+ or - per month) or cost_percent: what changes if this cost moves. cost alone: what this cost is as a part of sales.', p: { period: P, cost: E(...MOVABLE, ...SHARED), new_cost: N(), add_cost: N(), cost_percent: N() }, run: profit },
  margin_trend: { d: 'Gross margin month by month and what made it move.', p: { months: N() }, run: marginTrend },
  expenses: { d: 'Bills and purchases entered, by category and supplier, for one supplier, or for one thing.', p: { period: P, supplier: S(), about: S('what it paid for, in the owner words: loyer, plombier, marchandises'), category: S(), except: S('what to leave out: loyer, marchandises'), over: N('only bills above this amount'), under: N('only bills below this amount'), compare: E('previous', 'last_year'), by: E('supplier') }, run: expenses },
  supplier_prices: { d: 'Which supplier raised prices, since when, the monthly cost, a cheaper supplier. With item: what the owner pays for one ingredient now, to whom; with a period too, the quantity bought.', p: { supplier: S(), item: S(), period: P }, run: supplierPrices },
  owed: { d: 'What the shop OWES its suppliers (not what customers owe): per supplier, what is late or due soon, or one supplier bill by bill. until = what falls due by then.', p: { supplier: S(), until: P, can_pay: B('can it be paid now? adds the cash in the till') }, run: async (shop, a, lang) => { const /** @type {any} */ r = await owed(shop, a); if (a.can_pay && r.facts.you_owe > 0) { const /** @type {any} */ t = await shopInfo(shop, { what: 'drawer' }, lang).then((x) => x.facts, () => null); if (t && t.open) r.facts.cash_in_the_till_now = t.should_hold; } return r; } },
  cheques: { d: 'Cheques and bills of exchange on their way: given to suppliers and not debited yet, received from customers and not cashed yet, returned unpaid.', p: { what: E('given', 'received'), until: P, name: S('one supplier or customer') }, run: cheques },
  cash_ahead: { d: 'Will there be enough money: salaries, rent, taxes, supplier debts and cheques to pay until a day, against expected sales, day by day.', p: { until: S('default end of this month'), cash_now: N('money available now, if the owner said it') }, run: cashAhead },
  team: { d: 'Hours worked, hours above the legal 44 a week, sales per person, pay and total cost of the team. what late: who arrived late or did not come, the schedule against the first clock-in. what overtime: hours beyond 44 a week and what to add to the pay for them.', p: { what: E('late', 'overtime'), period: P, person: S() }, run: (shop, a, lang) => (a.what === 'late' ? punctual : a.what === 'overtime' ? extraHours : team)(shop, a, lang) },
  cancellations: { d: 'Cancelled tickets by person, amounts, share paid in cash.', p: { period: P, hours: S('18- after 6 pm, -12 morning, 12-15 lunch'), why: B('the owner also asks for the reasons') }, run: voids },
  salary: { d: 'Net to gross, gross to net, full cost to the employer. hire true = can the shop afford this new person.', p: { net: N(), gross: N(), person: S(), dependents: N(), hire: B(), people: N('with hire: how many people at that pay'), raise: N('with person: how much more net a month'), job: S('with hire, when no salary was said: same job in the team, else the minimum wage') }, run: pay },
  customers: { d: 'Customers: best, lost (regulars who stopped coming), new, debts (who owes money), count (how many, and how many came back), today (who came today), buys (what one customer usually buys, with name), last_buys (what that customer bought last time), or one by name. With a period: best, count or one customer in that period only.', p: { what: E('best', 'lost', 'new', 'debts', 'count', 'today', 'buys', 'last_buys'), name: S(), period: P, days: N('with lost: not seen for this many days'), over: N('with debts: only who owes more than this'), under: N('with debts: only who owes less than this'), order: E('visits') }, run: clients },
  forecast: { d: 'Expected sales for a future day, week or month, and likely best sellers.', p: { period: P }, run: forecast },
  goal: { d: 'A realistic sales goal for a month, per day and weekday, or progress on the current one.', p: { month: S('2027-01'), amount: N(), per: E('day', 'week', 'month') }, run: goal },
  taxes: { d: 'The shop’s own Moroccan taxes, computed. vat: return of a month or quarter, bills refused, paid_on (a day, or today) for the cost of paying vat, auto_entrepreneur or cnss late. auto_entrepreneur: the quarter. ceiling: turnover limit. cnss: payroll charges. dates: next deadlines with amounts. income: income tax (or company tax) on the profit of a year, what is already paid, what is left. year: every status compared (SARL included). flat: CPU. minimum: minimum contribution. bill: VAT inside one bill. about (with vat): the VAT back on one kind of bill, such as electricity. turnover (with vat or auto_entrepreneur): the tax inside sales of that amount. law_2027: what changes. profile: the status and answers given, and what does not match.', p: { what: E('vat', 'auto_entrepreneur', 'ceiling', 'cnss', 'dates', 'income', 'year', 'flat', 'minimum', 'bill', 'law_2027', 'profile'), period: P, paid_on: S('YYYY-MM-DD'), with_vat: N('bill amount'), without_vat: N(), rate: N(), method: E('cash', 'card', 'transfer', 'cheque'), kind: E('fuel', 'car', 'gift', 'reception'), turnover: N(), about: S('electricity, rent') }, need: ['what'], run: async (shop, a, lang) => T.dated(shop, await ({ vat: a.about ? vatKind : a.turnover > 0 ? vatOnSales : T.vatReturn, auto_entrepreneur: T.aeReturn, ceiling: T.ceiling, cnss: T.payroll, dates: T.dates, income: T.income, year: T.yearTax, flat: T.flat, minimum: T.minimum, bill: T.oneBill, law_2027: T.law2027, profile }[a.what] || T.dates)(shop, T.asked(shop, a.what === 'cnss' ? { period: a.period, paid_on: a.paid_on } : a), lang)) },
  tax_rule: { d: 'The rule in plain words with its official text. Use it for any tax or labour law question before answering.', p: { topics: { t: 'array', d: 'one to three', of: { type: 'string', enum: TOPICS } } }, need: ['topics'], run: (shop, a, lang) => { const L = notesFor((a.topics || []).slice(0, 3), lang); if (!L.length) throw new Ask('topic-unknown', { topics: TOPICS }); return { facts: { rules: L }, card: { type: 'rules', ids: L.map((x) => x.id) } }; } },
  today_list: { d: 'What deserves attention today, most important first, with amounts. Use for "what’s new", "what should I do", "help me earn more".', p: {}, run: brief },
  change: { d: 'PREPARES a change; the owner applies it with one tap. price: items + new_price, add (+5), percent or target_margin_pct; or category for a whole section; or ingredient + percent, add or ingredient_price = the prices that keep the margin after a supplier raises. promo: percent off. hide/show: take off or back on the menu. expense: amount, supplier, date, method, text = what it was for. pay: supplier, amount = settles what is owed to a supplier (no amount = everything); by cheque, due = the date written on it. owe: a bill not paid yet, with due = pay before. goal: month, amount. reminder: text, date. note: text to remember.', p: { kind: E('price', 'promo', 'hide', 'show', 'expense', 'pay', 'owe', 'goal', 'reminder', 'note'), items: list('names'), new_price: N(), add: N(), percent: N(), target_margin_pct: N(), ingredient: S(), ingredient_price: N(), amount: N(), vat: N(), supplier: S(), category: S(), method: E('cash', 'card', 'transfer', 'cheque'), date: S('today, tomorrow or YYYY-MM-DD'), due: S('YYYY-MM-DD'), new_bill: B('true = a new purchase, not a debt being paid'), month: S('2027-01'), per: E('day', 'week', 'month'), text: S() }, need: ['kind'], run: change },
  message: { d: 'PREPARES a WhatsApp message the owner sends: supplier_order (quantities filled in; items = only these products), debt reminder, win_back (lost regulars), client, free.', p: { kind: E('supplier_order', 'debt', 'win_back', 'client', 'free'), to: S('name'), items: list('what to order: names, or { name, quantity, unit }'), text: S('only to replace the ready text; {name} = first name'), language: E('fr', 'en', 'ar', 'dj') }, need: ['kind'], run: message },
  file: { d: 'A file to download or send to the accountant.', p: { kind: E(...Object.keys(FILES)), period: P, format: E('pdf', 'xlsx'), person: S() }, need: ['kind'], run: file },
  shop_info: { d: 'The shop itself: staff list, on_shift (who is working now and when each one clocked in; with day: who came that day, or who is scheduled), menu with prices, opening hours, plan, drawer (cash that should be in the till now; with day: was the till right that day, who opened and closed it, what was missing; day last = the last closed day), tables (tables occupied right now), bookings (tables booked: how many and for how many people; no day = all those to come).', p: { what: E(...INFO), person: S('for on_shift: this person only'), day: S('for hours: a day, or week for the whole week; for on_shift: another day; for bookings: a day or a period; for drawer: a finished day, or last'), part: E('evening', 'midday'), state: E('cancelled') }, need: ['what'], run: shopInfo },
  how_to: { d: 'Where something is in Kiwi, with a button that opens the page.', p: { topic: E(...Object.keys(HOW)) }, need: ['topic'], run: howTo, own: true },
  memory: { d: 'What the owner asked Kiwi to keep: notes, reminders, goals. Also "forget that …": about = what to forget, day = of a reminder; the owner erases it on the card.', p: { kind: E('note', 'reminder', 'goal'), about: S(), day: P }, run: memory },
  calc: { d: 'Exact arithmetic. Use it for any sum, difference, percentage or conversion that no tool returned.', p: { expression: S('72/1.1'), label: S() }, need: ['expression'], run: calc },
};

/* Le même contenu, au format « function calling ». */
const field = (f) => ({ type: f.t, ...(f.e ? { enum: f.e } : {}), ...(f.d ? { description: f.d } : {}), ...(f.t === 'array' ? { items: f.of } : {}) });
let made = null;
export const schemas = () => (made = made || Object.entries(TOOLS).map(([name, t]) => ({ type: 'function', function: { name, description: t.d, parameters: { type: 'object', properties: Object.fromEntries(Object.entries(t.p).map(([k, f]) => [k, field(f)])), ...(t.need ? { required: t.need } : {}) } } })));

/* Un nom inventé (« toString », « __proto__ ») n'est pas un outil. */
const tool = (name) => (Object.prototype.hasOwnProperty.call(TOOLS, name) ? TOOLS[name] : null);
/* Ne garde que ce que l'outil connaît, dans la bonne forme : le modèle comme le navigateur peuvent se tromper. */
/* Une ligne de commande { name, quantity, unit } : des mots courts et des nombres, rien d'emboîté. */
const flat = (x) => Object.fromEntries(Object.entries(x).filter(([, v]) => typeof v === 'string' || typeof v === 'number').slice(0, 5).map(([k, v]) => [k.slice(0, 20), typeof v === 'string' ? v.slice(0, 60) : v]));
export function cleanArgs(name, raw) {
  const t = tool(name), out = {}; let a = raw; if (typeof a === 'string') { try { a = JSON.parse(a || '{}'); } catch (_) { a = {}; } } if (!t || !a || typeof a !== 'object') return out;
  for (const [k, f] of Object.entries(t.p)) {
    let v = a[k]; if (v == null || v === '') continue;
    if (f.t === 'number') { v = typeof v === 'number' ? v : Number(String(v).replace(/[\s\u202f\u00a0]/g, '').replace(',', '.').replace(/[^\d.-]/g, '')); if (Number.isFinite(v)) out[k] = v; }
    else if (f.t === 'boolean') out[k] = v === true || v === 'true';
    else if (f.t === 'array') { const l = (Array.isArray(v) ? v : String(v).split(',')).map((x) => (x && typeof x === 'object' ? flat(x) : String(x ?? '').trim().slice(0, 80))).filter(Boolean).slice(0, 40); if (l.length) out[k] = f.of.enum ? l.filter((x) => f.of.enum.includes(x)) : l; }
    else { v = String(v).trim().slice(0, k === 'text' ? 700 : 120); if (!f.e || f.e.includes(v)) out[k] = v; }
  }
  return out;
}

/* Lance un outil. Une question en retour (Ask) n'est pas une panne ; une panne se dit sans détail. */
export async function runTool(shop, name, raw, lang = 'fr') {
  const t = tool(name); if (!t) return { ask: 'unknown-tool', info: { tools: Object.keys(TOOLS) } };
  const a = cleanArgs(name, raw), l = t.own ? lang : lang === 'dj' ? 'ar' : lang === 'az' ? 'fr' : lang; for (const k of t.need || []) if (a[k] == null) return { ask: 'missing-argument', info: { argument: k, choices: t.p[k].e } };
  if ((a.period === 'all' || a.until === 'all') && !shop.begin && shop.firstDay) shop.begin = await shop.firstDay();
  try { const r = await t.run(shop, a, l); return { ...r, args: a }; } catch (e) { if (e instanceof Ask || e.code) return { ask: e.code || 'error', info: e.info || undefined, args: a }; throw e; }
}
