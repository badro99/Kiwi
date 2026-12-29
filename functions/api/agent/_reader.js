/* Kiwi AI · la lecture par le modèle.
 *
 * Les règles (assets/kiwi-ai/core/intent.mjs) reconnaissent les questions courantes sans IA. Devant une tournure nouvelle elles
 * trouvent souvent le bon sujet et perdent un détail (« avant midi », « les petits déjeuners »). Ici un petit modèle lit la phrase
 * et la range : UNE recherche, ses réglages, l'angle. Il ne répond jamais : la recherche compte, et le code écrit la phrase avec
 * ses vrais chiffres. Une dizaine de neurones, là où une conversation entière en coûte cent cinquante.
 *
 *   ask(shop, W, question, avant)  → les messages à envoyer
 *   tidy(texte)                    → { calls: [{ name, args }], focus, about, days } · { think: true } · { other: true } · null (illisible)
 *   reading({ … })                 → la même chose, les noms partis en codes et revenus ; le coût réglé
 *
 * La consigne est la même pour toutes les boutiques, et la question vient en dernier : ce qui se répète reste en mémoire. */
import { cleanArgs, TOOLS } from '../../../assets/kiwi-ai/core/tools.mjs';
import { TOPICS } from '../../../assets/kiwi-ai/core/law-notes.mjs';
import { HOW } from '../../../assets/kiwi-ai/core/how.mjs';
import { WEEK } from '../../../assets/kiwi-ai/core/read/both.mjs';
import { norm } from '../../../assets/kiwi-ai/core/read/norm.mjs';
import { COSTED, SUBJECTS, verdict } from '../../../assets/kiwi-ai/core/read/verdict.mjs';
import { makeMask } from './_mask.js';
import { read } from './_brain.js';

/* Les angles que chaque recherche sait dire (core/lead/*.mjs). Un angle inconnu est oublié. */
export const ANGLES = {
  sales: 'tickets average units hour calm weekday two_days open_day compare refunds discounts tips cash card season ramadan share', item: 'price margin cost advice how_many clearance',
  profit: 'break_even target afford loan expand share margin per_day draw runway worth fixed why', expenses: 'per_month per_day biggest bills', supplier_prices: 'paid bought', cash_ahead: 'bills', team: 'payroll most_hours cut',
  cancellations: 'theft', customers: 'points phone visit buys loyal advice', forecast: 'profit tickets staff', taxes: 'when recover forgot next_year', shop_info: 'first late pause', today_list: 'advice', goal: 'per_day progress', stock: 'order', owed: 'late',
};

/* Le modèle lit les noms des sujets : ceux-ci disent leur sens, et redeviennent les nôtres au retour. */
const NAMED = { receipt: 'invoice_or_ticket_for_a_customer', invoice_for_vat: 'supplier_bill_to_get_vat_back', cash_salary: 'wages_paid_in_cash' }, OURS = new Map(Object.entries(NAMED).map(([k, v]) => [v, k]));

export const READ = `You read ONE message from the owner of a small shop in Morocco and turn it into a lookup in the shop's own books, or two to four when it asks several things. Messages are in French, English, Arabic or Moroccan Darija, written in Arabic letters or in Latin letters with digits ("ch7al bi3na lyoum" = how much did we sell today). You never answer the message.

Reply with one line of JSON, nothing else:
{"tool":"sales","args":{"period":"today"},"ask":"tickets"}
- args: only what the message says, every detail of it. Copy names as they are written. Never add a time, a name or an amount that is not in the message: when it says no time, give no period, not even today. "là", "now", "so far", "daba" is a time: today.
- A person or a product named in the message is always in args. With PREVIOUS, "he", "elle", "lui", "it", "en" is the one PREVIOUS names.
- ask: the angle, only when one listed for that tool fits.
- "Which X sells most" is by X with order best; "which sells least" is order worst.
- PREVIOUS, when given, is the lookup that answered the message before. A MESSAGE that only continues it ("and yesterday?", "et le soir ?", "w b la carte?", "والبارح؟") repeats that lookup with the change. With PREVIOUS_GENERAL, a short follow-up ("and on TikTok?") is general too. Any other MESSAGE ignores it.
- "I paid, I bought, I received a bill of" with an amount, "remind me", "note that", "put, raise, lower, hide" ask for a change, not for a lookup.
- Several things asked in one message, or one thing about two names or two families: {"lookups":[{"tool":…,"args":…,"for":"…"},{…}]}, one for each, four at most, "for" being the words of the message it answers. A time said once goes in each lookup it applies to. One question stays ONE lookup: a figure with its comparison, a ranking, a greeting or a comment around it are not a second question.
- {"tool":"think","missing":"…"} when the message wants reasoning, more than four lookups, a text to write, or holds a detail that no field of the tool can hold (a condition, an exception); missing: the words of the message no lookup can hold. Losing a detail in silence is the worst mistake.
- DRAFT, when given, is what a simple word-matching program understood. It is often right, and it often covers only half of the MESSAGE or loses one detail. Read every word of the MESSAGE first, then compare. {"ok":true} only when the DRAFT holds everything that is asked: each question, each name, each condition, the right time. If not, give the full right reading as if there were no DRAFT, with the parts of it that are right.
- The owner wonders whether to do something, or what to do about a problem: decide, never the figure behind it. An order ("raise it to 20"), a law, how to do it in the app are not decisions; choosing between two named people is think; so is a decision together with another question.
- {"tool":"general"} for general shop advice, ideas or know-how that no tool, no decide subject and no how_to covers and that needs no figure of this shop.
- {"tool":"law"} when the true answer depends on a law, an authority or a contract and no tax_rule topic covers it: what a boss, a landlord, an inspector, the town or a customer may demand or refuse, hours, age, dismissal, papers, safety, signs, returns, cameras, music. Never general for these, even with no legal word in the MESSAGE.
- {"tool":"unclear"} when the message asks about THIS shop's own figures or records without saying which one.
- {"tool":"other"} when it has nothing to do with running this shop.

PERIOD is one of: today yesterday tomorrow this_week last_week next_week this_weekend last_weekend this_month last_month next_month rest_of_month this_quarter last_quarter this_year last_year last_monday last_tuesday last_wednesday last_thursday last_friday last_saturday last_sunday (that ONE past day: "how was saturday", "samedi on a fait combien") last_7_days last_30_days last_3_months last_12_months all (since the beginning), or 2026-11, 2026-q4, 2026-11-15, 2026-11-01..2026-11-15.

TOOLS
decide · advice on a decision. about, one of: ads (spend on ads, a boost, an influencer), delivery_app (join, keep or leave Glovo and the like: app, percent it takes), raise (pay staff more: amount, percent, who, all true for the whole team; do bonus), hire (job, amount), fire (let somebody go), hours (open or close earlier or later: do open, close or stay, hour 0 to 24), day (open or close one weekday: day), second_shop, loan, pay_myself (what the owner takes home), decor (paint, furniture, signs, renovation: amount), equipment (buy, replace or repair a machine: amount), promotion (percent off, or buy one get one free: free true), remove_dish (item), add_dish, supplier (change supplier, buy elsewhere: item, supplier), prices_up, prices_down (item, percent, amount: the new price), too_high (is this cost too much: cost, one of COSTS), save (where the money leaks, spend less), clients (bring more people), quiet_hours (fill empty hours: part morning lunch afternoon evening), health (how is the business doing, should I worry). do: start stop keep. A set menu, a free extra, or two decisions at once: think
sales · what was sold, takings, tickets. period, compare (PERIOD, or last_year when it says a year), by (day week month hour weekday item category seller method channel ticket size color), item (one product), category (a family of products: drinks, dresses), seller, size, hours ("-12" before noon, "12-15" lunch, "18-" evening), days (weekdays in general, "on fridays", "le samedi": ["friday"]), per (day week month: an average), channel (dine_in takeaway delivery online counter, or the app it names: glovo yassir kooul jumia; with by channel: its share of the sales), order (best worst quantity margin low_margin, none = the items with no sale at all), limit. ask: share (what this item, category, seller or time weighs in the sales, in %), tickets (how many customers or tickets), average (basket), units (how many pieces), hour (busiest hours), calm (quietest hours), weekday (best or worst day), two_days (one weekday against another), open_day (what closing one weekday costs), compare (more or less than before), refunds, discounts, tips, cash, card, season, ramadan
why_changed · why sales rose or fell. period, against (PERIOD)
item · one product: its price, its cost, what it earns the owner, or "what if I sell it at". item (or "all" with a category for a whole family), price, percent, add, ingredient, ingredient_price, target_margin_pct, earn. ask: price (raise or lower it?), margin (what the owner earns on it), cost, advice (which price to ask), how_many, clearance
menu_review · what to remove, reprice or push. what (all remove reprice push)
stock · what is left, what to order. what (order low dead value), item (a product, an ingredient or a whole family), size, color, until (PERIOD)
profit · what the owner keeps once everything is paid. period, cost (rent energy utilities telecom insurance accounting software cleaning marketing financing staff) with new_cost or add_cost. ask: break_even (sales needed to cover the costs), target (sales needed to earn an amount), afford (can I buy this), loan, expand (a second shop), share (one cost as a part of sales: give cost), margin (only when it says margin), per_day, draw (pay myself), runway, worth, fixed, why. amount: for target, afford and loan
expenses · bills entered, money spent. period, compare (previous last_year), supplier, about (what it paid for, in the owner's word), except (left out: "rent, salaries"), over, under (bills above or below an amount). ask: per_month, per_day, biggest, bills (how many)
supplier_prices · what ingredients cost, who is cheapest, who raised prices. item, supplier, period. ask: paid (the price paid), bought (the quantity bought)
owed · what the shop owes its suppliers. supplier, until (PERIOD)
cheques · cheques given or received. what (given received), until, name
cash_ahead · will there be enough money. until (PERIOD), cash_now. ask: bills (the list of what must be paid)
team · hours, sales and cost of the staff. what (late overtime), period, person. ask: payroll (total wages), most_hours, cut (let somebody go)
salary · net and gross pay, cost of hiring. net, gross, person, raise (how much more this person would get a month), dependents, hire (true), people (how many to hire), job
cancellations · cancelled tickets. period, hours. ask: theft (is somebody stealing)
customers · what (best lost new debts count today last_buys: what this person bought last time), name, period. ask: points, phone, visit (last visit), buys (what this person buys), loyal (who came back, do they come back), advice (how to bring them back)
forecast · expected sales. period. ask: profit, tickets, staff (how many people to plan)
goal · a sales goal. month (2027-01), amount, per (day week month). ask: progress (where am I, how close)
taxes · THIS shop's own taxes, computed. what (vat auto_entrepreneur ceiling cnss dates income year flat minimum bill law_2027 profile), period, paid_on, with_vat, without_vat, turnover, about. ask: when (the deadline), recover (VAT to get back), forgot, next_year. What must be paid soon or before a day: dates. The tax on a whole year: income
tax_rule · what the law says in general. topics (one to three of: ${TOPICS.map((t) => NAMED[t] || t).join(' ')})
shop_info · what (hours menu staff on_shift drawer plan tables), day, person. hours: when the shop opens. staff: the list of employees. on_shift: who is working, who came, who is planned that day. drawer: cash in the till now. tables: tables occupied now. plan: the Kiwi subscription. ask: first (who came first, who opened), late (who is not here yet), pause
today_list · what needs attention today, ideas to earn more. ask: advice
change · prepares a change. kind (price promo hide show expense pay owe goal reminder note), items (list), category, new_price, add, percent, amount, supplier, method, date (today tomorrow 2026-12-31), due, text
message · prepares a WhatsApp message to somebody else. kind (supplier_order debt win_back client; debt: remind a customer of what they owe), to (a name), items (what to order; {"name","quantity","unit"} when a quantity is said), text
file · a PDF or Excel file. kind (sales expenses vat auto_entrepreneur payslip payroll accountant stock clients), period, format (pdf xlsx), person
how_to · how to do something in Kiwi. topic, always one of (${Object.keys(HOW).join(' ')})
memory · read again what Kiwi was asked to keep. kind (note reminder goal)

EXAMPLES
my cook wants 400 more, can we manage → {"tool":"decide","args":{"about":"raise","amount":400,"who":"cook"}}
glovo kayakhdo 30% wach nb9a m3ahom → {"tool":"decide","args":{"about":"delivery_app","app":"glovo","percent":30,"do":"keep"}}
le soir c'est mort, je ferme à 21h ? → {"tool":"decide","args":{"about":"hours","do":"close","hour":21}}
combien de jus d'orange hier matin → {"tool":"sales","args":{"period":"yesterday","item":"jus d'orange","hours":"-12"},"ask":"units"}
ch7al dkhel lbare7 f l3chiya → {"tool":"sales","args":{"period":"yesterday","hours":"14-20"}}
et si je passais le panini à 38 ? → {"tool":"item","args":{"item":"panini","price":38}}
شحال خاصني نبيع باش نربح 15000 → {"tool":"profit","args":{"amount":15000},"ask":"target"}
put 3 dh more on every juice → {"tool":"change","args":{"kind":"price","category":"juice","add":3}}
chnou li ma kaytba3ch → {"tool":"stock","args":{"what":"dead"}}
j'ai payé le plombier 600 → {"tool":"change","args":{"kind":"expense","amount":600,"text":"plombier"}}
fekkerni ghedda n3eyyet l mohami → {"tool":"change","args":{"kind":"reminder","text":"n3eyyet l mohami","date":"tomorrow"}}
on est à combien là → {"tool":"sales","args":{"period":"today"}}
pourquoi samedi c'était mou → {"tool":"why_changed","args":{"period":"last_saturday"}}
Hamza il vient encore ? → {"tool":"customers","args":{"name":"Hamza"},"ask":"visit"}
envoie le mois de mars au comptable → {"tool":"file","args":{"kind":"accountant","period":"2026-03"}}
quelle couleur marche le mieux → {"tool":"sales","args":{"by":"color","order":"best"}}
is sunday better than monday → {"tool":"sales","args":{"days":["sunday","monday"]},"ask":"two_days"}
هل بقي لنا ما يكفي من السكر حتى الأحد → {"tool":"stock","args":{"item":"السكر","until":"this_weekend"}}
quel serveur vend le plus de desserts le samedi → {"tool":"sales","args":{"by":"seller","category":"desserts","days":["saturday"],"order":"best"}}
je garde Youssef ou Salma ? → {"tool":"think"}
ch7al dkhel lyoum w chkoun kaysalni → {"lookups":[{"tool":"sales","args":{"period":"today"},"for":"ch7al dkhel lyoum"},{"tool":"customers","args":{"what":"debts"},"for":"chkoun kaysalni"}]}
les cafés et les thés du mois dernier → {"lookups":[{"tool":"sales","args":{"period":"last_month","item":"café"},"for":"les cafés du mois dernier"},{"tool":"sales","args":{"period":"last_month","item":"thé"},"for":"les thés du mois dernier"}]}
how was yesterday, better than the day before? → {"tool":"sales","args":{"period":"yesterday","compare":"previous"},"ask":"compare"}
top 5 plats hier, seulement ceux payés par carte → {"tool":"think","missing":"seulement ceux payés par carte"}
écris une affiche pour le menu du midi → {"tool":"think"}
how do I get more followers on Instagram → {"tool":"general"}
كيفاش نكتب وصف زوين فالانستغرام → {"tool":"general"}
ما أفضل طريقة للرد على تقييم سيء → {"tool":"general"}
kifach n9ad google maps dyal lma7al → {"tool":"general"}
my 16 year old cousin wants to work until 11pm → {"tool":"law"}
مول المحل بغا يزيد فالكرا واش من حقو → {"tool":"law"}
how do I sell more → {"tool":"decide","args":{"about":"clients"}}
should I spend more on ads → {"tool":"decide","args":{"about":"ads"}}
comment faire un remboursement → {"tool":"how_to","args":{"topic":"refund"}}
TVA sur le café → {"tool":"tax_rule","args":{"topics":["vat_rates"]}}`.replace('COSTS', COSTED);

/* Ce qui change d'une boutique à l'autre tient sur une ligne. */
export const ask = (shop, W, question, prev, /** @type {any} */ prevGeneral = null, /** @type {any} */ draft = null) => [{ role: 'system', content: READ }, { role: 'user', content: `Today is ${shop.today}, ${new Date(shop.today + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' })}. The shop is a ${W.shelves ? 'clothing boutique with sizes and colours' : 'café-restaurant'}.${prev ? `\nPREVIOUS: ${JSON.stringify({ tool: prev.name, args: prev.args }).slice(0, 300)}` : prevGeneral ? `\nPREVIOUS_GENERAL: ${String(prevGeneral).slice(0, 200)}` : ''}${draft ? `\nDRAFT: ${JSON.stringify(draft.calls).slice(0, 600)}${draft.odd.length ? ` · words it does not know: ${draft.odd.join(', ')}` : ''}${draft.lost ? ' · it knows it lost a detail' : ''}` : ''}\nMESSAGE: ${question}` }];

/* La réponse du modèle, remise en forme. Rien d'inventé ne passe : un outil, un réglage ou un angle inconnu disparaît. */
export function tidy(text) {
  const s = String(text || '').trim(), list = /^(?:```(?:json)?\s*)?\[/.test(s), a = s.indexOf(list ? '[' : '{'), b = s.lastIndexOf(list ? ']' : '}'); if (a < 0 || b <= a) return null; let j; try { j = JSON.parse(s.slice(a, b + 1)); } catch (_) { try { j = JSON.parse(s.slice(a, s.indexOf('}\n', a) + 1 || b + 1)); } catch (_) { return null; } }
  if (j && j.ok === true && !j.tool) return { ok: true }; const many = Array.isArray(j) ? j : j && Array.isArray(j.lookups) ? j.lookups : null; if (!many) return single(j);
  /* Deux ou trois recherches : chacune relue seule. Une seule illisible, ou une qui demande un avis, et la question entière est à réfléchir. */
  const L = many.slice(0, 5).map((x) => ({ r: single(x), part: x && typeof x.for === 'string' ? x.for.slice(0, 160) : '' })); if (!L.length) return null; if (L.length === 1) return L[0].r; if (L.length > 4 || L.some(({ r }) => !r || !r.calls || r.decided)) return { think: true };
  return { calls: L.map(({ r }) => r.calls[0]), focuses: L.map(({ r }) => r.focus), abouts: L.map(({ r }) => r.about ?? null), days: L.map(({ r }) => r.days || null), parts: L.map((x) => x.part), focus: null };
}
function single(j) {
  const name = String((j && j.tool) || ''); const d = j && j.args && typeof j.args === 'object' ? j.args : {}, on = (x) => SUBJECTS.split(' ').includes(String(x || ''));
  /* « think », avec le sujet d'une décision : le modèle l'a reconnue et s'est trompé de case */
  if (name === 'think' && on(d.about) || name === 'decide' || on(name)) return verdict(on(d.about) || name === 'decide' ? d : { ...d, about: name }) || { think: true }; if (name === 'think' && typeof j.missing === 'string' && j.missing.trim()) return { think: true, missing: j.missing.trim().slice(0, 120) }; if (name === 'think' || name === 'other' || name === 'general' || name === 'law' || name === 'unclear') return { [name]: true }; if (!Object.prototype.hasOwnProperty.call(TOOLS, name)) return null;
  const raw = j.args && typeof j.args === 'object' ? j.args : {}; if (name === 'tax_rule' && Array.isArray(raw.topics)) raw.topics = raw.topics.map((t) => OURS.get(t) || t); const args = cleanArgs(name, raw), focus = (ANGLES[name] || '').split(' ').includes(j.ask) ? j.ask : null, about = Number(raw.amount) > 0 && name === 'profit' ? Number(raw.amount) : undefined;
  const days = name === 'sales' && Array.isArray(raw.days) ? raw.days.map((d) => String(d).toLowerCase()).filter((d) => WEEK.includes(d)).slice(0, 2) : [];
  return { calls: [{ name, args }], focus, ...(about ? { about } : {}), ...(days.length ? { days } : {}) };
}

/* Ce que le moteur a compris (core/read/tandem.mjs › draft), remis dans les mots du modèle : ses outils, ses angles, aucun nom ; et des mots
 * inconnus, seulement ceux qui sont encore dans la phrase une fois les noms cachés. */
function sketch(draft, mask, asked) {
  const L = draft && Array.isArray(draft.calls) ? draft.calls.slice(0, 4).filter((c) => c && Object.prototype.hasOwnProperty.call(TOOLS, c.name)) : []; if (!L.length) return null; const said = ` ${norm(asked)} `;
  return { calls: L.map((c) => ({ tool: c.name, args: mask.args(cleanArgs(c.name, c.args || {}), TOOLS[c.name].p), ...((ANGLES[c.name] || '').split(' ').includes(c.focus) ? { ask: c.focus } : {}) })), odd: (Array.isArray(draft.odd) ? draft.odd : []).filter((w) => typeof w === 'string' && w.length > 1 && said.includes(` ${w} `)).slice(0, 6), lost: draft.lost === true };
}

/* Une lecture : la phrase part sans un nom de personne, et les noms reviennent ici. run(payload) rend le flux du modèle, settle(coût, envoi) le règle. */
export const READING = { max_tokens: 340, temperature: 0, stream: true, stream_options: { include_usage: true }, chat_template_kwargs: { thinking: false, enable_thinking: false } };
export async function reading(/** @type {any} */ { shop, W, people = {}, q, prev = null, prevGeneral = null, draft = null, run, settle = () => {} }) {
  const mask = makeMask(people), p = prev && Object.prototype.hasOwnProperty.call(TOOLS, prev.name) ? { name: prev.name, args: mask.args(cleanArgs(prev.name, prev.args), TOOLS[prev.name].p) } : null, pg = !p && prevGeneral ? mask.question(String(prevGeneral).slice(0, 200)) : null, asked = mask.question(q), d = sketch(draft, mask, asked), sent = { messages: ask(shop, W, asked, p, pg, d), ...READING };
  const r = await read(await run(sent)); await settle(r.usage, sent); const /** @type {any} */ R = tidy(r.text); if (R && R.ok) return d ? R : null; if (R && R.calls) R.calls = R.calls.map((c) => ({ name: c.name, args: mask.back(c.args) })); for (const k of ['parts', 'missing']) if (R && R[k]) R[k] = mask.back(R[k]); if (R && R.about && typeof R.about === 'object') R.about = mask.back(R.about); return R;
}

/* La lecture relue par elle-même : la phrase qu'elle a donnée répond-elle à la question ? Mesuré le 28 déc. 2026 sur 41 questions neuves :
 * quand les règles et l'IA disent pareil, la réponse est juste ; les erreurs sont là où l'IA était seule, et devant sa propre phrase elle
 * en reconnaît neuf sur onze. Cinq neurones de plus, seulement dans ce cas (both.mjs › doubtful).
 *   → { ok: true }, ou une autre lecture (la même forme que reading) ; illisible : ok, on ne défait pas une réponse sans raison. */
export const CHECK = (said) => `The shop's books answered: "${said}"\nIs that what the owner asked for? If yes, reply {"ok":true}. If it answers another question, reply with the right lookup, same format, or {"tool":"think"}.`;
export async function checking(/** @type {any} */ { shop, W, people = {}, q, prev = null, call, focus = null, said, run, settle = () => {} }) {
  const mask = makeMask(people), seal = (c) => (c && Object.prototype.hasOwnProperty.call(TOOLS, c.name) ? { name: c.name, args: mask.args(cleanArgs(c.name, c.args), TOOLS[c.name].p) } : null), p = seal(prev), k = seal(call); if (!k || !String(said || '').trim()) return { ok: true };
  const sent = { messages: [...ask(shop, W, mask.question(q), p), { role: 'assistant', content: JSON.stringify({ tool: k.name, args: k.args, ...(typeof focus === 'string' && focus ? { ask: focus.slice(0, 20) } : {}) }) }, { role: 'user', content: CHECK(mask.facts(String(said).replace(/\*\*/g, '').replace(/\s+/g, ' ').slice(0, 280))) }], ...READING };
  const r = await read(await run(sent)); await settle(r.usage, sent); if (/"ok"\s*:\s*true/.test(String(r.text))) return { ok: true };
  const /** @type {any} */ R = tidy(r.text); if (!R) return { ok: true }; if (R.calls) R.calls = R.calls.map((c) => ({ name: c.name, args: mask.back(c.args) })); return R;
}
