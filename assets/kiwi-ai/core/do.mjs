/* Kiwi AI · faire : un changement, un message, un fichier, un rappel, « où je trouve… ».
 *
 * Rien ne s'écrit ici. Chaque outil rend une fiche ; un seul geste du patron l'applique
 * (assets/kiwi-ai/apply.js), par les mêmes fonctions que les pages du tableau de bord. Un
 * numéro de téléphone va sur la fiche, jamais dans les faits que lit le modèle. */
import { add, monthName, periodName, dayName } from './period.mjs';
import { mad, r1, match, group, readPeriod, Ask, fold } from './sales.mjs';
import { goods, vatOf, r2, stock } from './items.mjs';
import { goal as goalFor } from './ahead.mjs';
import { wages } from './money.mjs';

const WAIT = 'prepared, nothing is changed yet: the owner taps Apply on the card';
const idOf = (s) => { let h = 5381; for (const c of s) h = ((h * 33) ^ c.codePointAt(0)) >>> 0; return 'p' + h.toString(36); };
const names = (a) => (Array.isArray(a.items) && a.items.length ? a.items : a.item != null ? [a.item] : []).map(String).slice(0, 12);

/* Changer un prix, retirer ou remettre un plat, une promo : les lignes à valider, et ce que ça fait. */
export async function change(shop, a = {}, lang = 'fr') {
  if (a.kind === 'expense') return expense(shop, a, lang);
  if (a.kind === 'goal') return goalSet(shop, a, lang);
  if (a.kind === 'reminder' || a.kind === 'note') return remember(shop, a, lang);
  const all = await goods(shop), asked = names(a); if (!asked.length) throw new Ask('which-item', { some_items: all.slice(0, 12).map((x) => x.name) });
  const picked = []; for (const n of asked) { const hit = match(n, all.map((x) => x.name)); if (!hit.length) throw new Ask('item-unknown', { asked: n, some_items: all.slice(0, 15).map((x) => x.name) }); for (const h of hit) if (!picked.some((x) => x.name === h)) picked.push(all.find((x) => x.name === h)); }
  if (picked.length > asked.length && a.new_price != null) throw new Ask('several-items-match', { which_one: picked.slice(0, 8).map((x) => ({ name: x.name, price: x.price })) });
  if (picked.length > asked.length && (a.kind === 'hide' || a.kind === 'show') && !a.all) throw new Ask('several-items-match', { which_one: picked.slice(0, 8).map((x) => x.name) });
  if (a.kind === 'hide' || a.kind === 'show') {
    const on = a.kind === 'show', rows = picked.map((x) => ({ id: x.id, name: x.name, from: x.on, to: on, src: x.from })), S = group(await shop.lines({ from: add(shop.today, -30), to: add(shop.today, -1) }));
    const facts = { proposal: rows.map((x) => { const s = S.find((y) => fold(y.k) === fold(x.name)); return { item: x.name, now: x.from ? 'on the menu' : 'already off the menu', after: on ? 'on the menu' : 'off the menu, its history is kept', ...(s ? { sold_last_30_days: r1(s.q), sales_last_30_days: mad(s.net) } : { sold_last_30_days: 0 }) }; }), status: WAIT };
    return { facts, card: { type: 'propose', kind: 'avail', id: idOf(JSON.stringify(rows)), on, rows, src: rows[0].src } };
  }
  const vat = await vatOf(shop), pc = a.kind === 'promo' ? -Math.abs(Number(a.percent) || 0) : a.percent, S = group(await shop.lines({ from: add(shop.today, -30), to: add(shop.today, -1) }));
  if (a.new_price == null && a.add == null && !pc) throw new Ask('which-price', { items: picked.slice(0, 6).map((x) => ({ name: x.name, price: x.price })) });
  const rows = picked.map((x) => { const to = r2(a.new_price != null ? Number(a.new_price) : a.add != null ? x.price + Number(a.add) : Math.round(x.price * (1 + pc / 100))), k = 1 + vat.at(x.cat, shop.today) / 100, s = S.find((y) => fold(y.k) === fold(x.name)), q = s ? s.q : 0; return { id: x.id, name: x.name, src: x.from, from: x.price, to, cost: x.cost, q, margin_before: x.cost == null ? null : r1((x.price / k - x.cost) / (x.price / k) * 100), margin_after: x.cost == null || !(to > 0) ? null : r1((to / k - x.cost) / (to / k) * 100), margin_left: x.cost == null ? null : r2(to / k - x.cost), effect: r2((to - x.price) / k * q) }; });
  if (rows.some((x) => !(x.to > 0) || x.to > 1e6)) throw new Ask('price-not-possible', { got: rows.map((x) => ({ name: x.name, new_price: x.to })) });
  const facts = { proposal: rows.map((x) => ({ item: x.name, price_now: x.from, new_price: x.to, change: r2(x.to - x.from), ...(x.margin_before == null ? { margin: 'unknown, no cost entered' } : { margin_pct_now: x.margin_before, margin_pct_after: x.margin_after, left_per_unit_after: x.margin_left }), sold_last_30_days: r1(x.q), effect_per_month_if_same_quantity: x.effect, ...(x.margin_left != null && x.margin_left <= 0 ? { warning: 'this price is below cost: money is lost on each sale' } : {}), ...(Math.abs(x.to / x.from - 1) > 0.5 ? { check: 'a very big change, ask the owner to confirm the figure' } : {}) })), status: WAIT };
  return { facts, card: { type: 'propose', kind: 'price', promo: a.kind === 'promo' ? Math.abs(pc) : undefined, id: idOf(JSON.stringify(rows.map((x) => [x.id, x.to]))), rows, src: rows[0].src } };
}

const CATS = [['rent', /loyer|rent|كراء|kra/], ['energy', /electri|eau|lydec|redal|onee|amendis|gaz|butane|energ|كهرباء|ضو|dow|ma o do/], ['telecom', /internet|telephone|wifi|iam|orange|inwi/], ['staff', /salaire|paie|avance|employe|salary|wage|خلص|خدام/], ['repairs', /repar|plomb|electricien|maintenance|repair|clim|froid/], ['packaging', /emballage|sac|barquette|gobelet|packag/], ['transport', /transport|taxi|livraison|carburant|essence|gasoil|fuel/], ['marketing', /pub|flyer|instagram|facebook|marketing|imprim/], ['equipment', /materiel|four|frigo|machine|equip/], ['cleaning', /menage|nettoy|javel|clean/], ['meat', /viande|volaille|poulet|boucher|meat|chicken/], ['produce', /legume|fruit|marche|souk|vegetable|produce|خضر/], ['drinks', /boisson|jus|eau min|soda|drink/], ['grocery', /epicerie|farine|huile|sucre|grocery/]];
export const guessCategory = (t) => (CATS.find(([, re]) => re.test(fold(t))) || ['other'])[0];
async function expense(shop, a, lang) {
  const amount = Number(a.amount); if (!(amount > 0) || amount > 1e7) throw new Ask('which-amount'); const day = a.date ? readPeriod(shop, a.date).from : shop.today; if (day > shop.today) throw new Ask('date-in-the-future', { date: day });
  const known = [...new Set([...(await shop.suppliers()).map((s) => s.name), ...(await shop.spent(add(shop.today, -200), shop.today)).map((e) => e.supplier)].filter(Boolean))], hit = a.supplier ? match(a.supplier, known) : [], supplier = hit[0] && (fold(hit[0]).includes(fold(a.supplier)) || fold(a.supplier).includes(fold(hit[0])) || hit.length === 1) ? hit[0] : String(a.supplier || '').slice(0, 60);
  const past = supplier ? (await shop.spent(add(shop.today, -200), shop.today)).filter((e) => e.supplier === supplier) : [], cat = CATS.some(([c]) => c === a.category) ? a.category : past.length ? past[past.length - 1].category || past[past.length - 1].cat : guessCategory(`${a.category || ''} ${a.note || ''} ${supplier}`), method = ['cash', 'card', 'transfer', 'cheque'].includes(a.method) ? a.method : 'cash', vatCents = a.vat > 0 && a.vat < amount ? Math.round(a.vat * 100) : 0;
  const twin = past.find((e) => e.date === day && Math.round(e.cents ?? e.amountCents) === Math.round(amount * 100)), row = { date: day, amountCents: Math.round(amount * 100), supplier, category: cat, method, note: String(a.note || '').slice(0, 120), vatCents };
  return { facts: { proposal: { expense: mad(row.amountCents), to: supplier || 'nobody named', date: day, category: cat, paid_by: method, vat: vatCents ? mad(vatCents) : 'not given' }, ...(twin ? { warning: 'the same amount to the same supplier that day is already entered: ask whether it is a second bill' } : {}), status: WAIT }, card: { type: 'propose', kind: 'expense', id: idOf(JSON.stringify(row)), row, twin: !!twin, day: dayName(day, lang) } };
}
async function goalSet(shop, a, lang) { const g = await goalFor(shop, a, lang); return { facts: { ...g.facts, status: WAIT }, card: { ...g.card, propose: true, id: idOf('goal' + g.card.month + g.card.goal) } }; }
async function remember(shop, a, lang) {
  const text = String(a.text || '').trim().slice(0, 200); if (!text) throw new Ask('what-to-remember'); const day = a.kind === 'reminder' ? (a.date ? futureDay(shop, a.date) : add(shop.today, 1)) : null, row = { text, day };
  return { facts: { proposal: a.kind === 'reminder' ? { reminder: text, date: day, day: dayName(day, lang), where: 'it shows at the top of Kiwi AI that day; it does not ring' } : { note: text, use: 'Kiwi AI keeps it in mind for this shop' }, status: WAIT }, card: { type: 'propose', kind: a.kind, id: idOf(JSON.stringify(row)), row, day: day ? dayName(day, lang) : null } };
}
export function futureDay(shop, text) { const t = String(text); if (/^\d{4}-\d{2}-\d{2}$/.test(t)) { if (t < shop.today) throw new Ask('date-in-the-past', { date: t }); return t; } const p = readPeriod(shop, t); return p.from >= shop.today ? p.from : p.to >= shop.today ? p.to : add(shop.today, 1); }

/* Un message WhatsApp prêt : la commande au fournisseur, le rappel d'une ardoise, « revenez nous voir ». */
const HELLO = { fr: 'Bonjour', en: 'Hello', ar: 'السلام عليكم', dj: 'السلام عليكم' };
const first = (n) => String(n || '').trim().split(/\s+/)[0];
const TXT = {
  order: { fr: (s, l, d) => `Bonjour, c’est ${s}. Pour ${d}, il nous faut :\n${l}\nPouvez-vous me confirmer la livraison et le prix ? Merci.`, en: (s, l, d) => `Hello, this is ${s}. For ${d} we need:\n${l}\nCan you confirm the delivery and the price? Thank you.`, ar: (s, l, d) => `السلام عليكم، معكم ${s}. نحتاج ${d}:\n${l}\nالمرجو تأكيد التوصيل والثمن. شكراً.`, dj: (s, l, d) => `السلام عليكم، معاك ${s}. محتاجين ${d}:\n${l}\nعافاك أكد ليا التوصيل و الثمن. شكرا.` },
  debt: { fr: (s, n, m) => `Bonjour ${n}, c’est ${s}. Petit rappel : il reste ${m} MAD sur votre compte chez nous. Passez quand cela vous arrange. Merci et à bientôt.`, en: (s, n, m) => `Hello ${n}, this is ${s}. A small reminder: ${m} MAD is still open on your account with us. Drop by whenever it suits you. Thank you, see you soon.`, ar: (s, n, m) => `السلام عليكم ${n}، معكم ${s}. تذكير بسيط: بقي ${m} درهم في حسابكم عندنا. مرحباً بكم متى تيسر لكم. شكراً.`, dj: (s, n, m) => `السلام عليكم ${n}، معاك ${s}. غير تذكير صغير: باقي ${m} درهم فالحساب ديالك عندنا. مرحبا بك وقت ما كان مناسب ليك. شكرا.` },
  back: { fr: (s, n) => `Bonjour ${n}, c’est ${s}. Cela fait un moment qu’on ne vous a pas vu, et vous nous manquez. Passez nous dire bonjour cette semaine, cela nous fera plaisir.`, en: (s, n) => `Hello ${n}, this is ${s}. It has been a while and we miss you. Come and say hello this week, it will make our day.`, ar: (s, n) => `السلام عليكم ${n}، معكم ${s}. مرّ وقت طويل على آخر زيارة واشتقنا إليكم. مرحباً بكم هذا الأسبوع، يسعدنا أن نراكم.`, dj: (s, n) => `السلام عليكم ${n}، معاك ${s}. هادي شحال ما شفناك، توحشناك. دوز سلم علينا هاد السيمانة، غادي نفرحو بيك.` },
};
export async function message(shop, a = {}, lang = 'fr') {
  const L = TXT.order[a.language] ? a.language : lang, own = String(a.text || '').trim().slice(0, 700);
  if (a.kind === 'supplier_order') {
    const sup = await shop.suppliers(), O = await stock(shop, { what: 'order' }, lang).catch(() => null), groups = O && O.card.type === 'order' ? O.card.groups : [], who = a.to ? match(a.to, [...new Set([...groups.map((g) => g.supplier), ...sup.map((s) => s.name)])])[0] : (groups[0] || {}).supplier;
    if (!who) throw new Ask('which-supplier', { suppliers: sup.slice(0, 12).map((s) => s.name) }); const g = groups.find((x) => x.supplier === who), lines = (Array.isArray(a.lines) && a.lines.length ? a.lines.slice(0, 20).map((x) => ({ name: String(x.name || x.item || '').slice(0, 60), order: Number(x.quantity ?? x.qty) || 1, unit: String(x.unit || '').slice(0, 12) })) : (g ? g.rows : [])).filter((x) => x.name); if (!lines.length) throw new Ask('nothing-to-order-from-them', { supplier: who, others: groups.map((x) => x.supplier) });
    const s = sup.find((x) => x.name === who) || {}, d = dayName(add(shop.today, 1), L === 'dj' ? 'ar' : L), text = own || TXT.order[L](shop.name, lines.map((x) => `- ${x.name} : ${x.order} ${x.unit || ''}`.trim()).join('\n'), d);
    return { facts: { to: who, message: text, lines: lines.map((x) => ({ item: x.name, quantity: x.order, unit: x.unit })), phone_known: !!s.phone, status: 'ready on the card; the owner taps to open WhatsApp and sends it' }, card: { type: 'message', kind: 'order', list: [{ name: who, phone: s.phone || '', text }] } };
  }
  const all = await shop.clients();
  if (a.kind === 'debt') {
    const D = await shop.debtors(); if (!D.length) throw new Ask('nobody-owes'); const n = a.to ? match(a.to, D.map((x) => x.name))[0] : null; if (a.to && !n) throw new Ask('client-unknown', { who_owes: D.slice(0, 8).map((x) => x.name) });
    /* Le numéro vient de la fiche de cette dette. À défaut, d'un client du même nom, s'il est seul à le porter, et la fiche demande de vérifier. */
    const phoneOf = (x) => { if (x.phone) return { phone: x.phone }; const own_ = x.source === 'client' && all.find((y) => y.id === x.key); if (own_) return { phone: own_.phone || '' }; const same = fold(x.name) ? all.filter((y) => fold(y.name) === fold(x.name)) : []; return same.length === 1 && same[0].phone ? { phone: same[0].phone, check: true } : { phone: '' }; };
    const list = D.filter((x) => !n || x.name === n).slice(0, 12).map((x) => ({ name: x.name, owes: mad(x.owedCents), ...phoneOf(x), text: own && n ? own : TXT.debt[L](shop.name, first(x.name), String(mad(x.owedCents))) }));
    return { facts: { to: list.map((x) => ({ name: x.name, owes: x.owes, phone_known: !!x.phone })), message: list[0].text, status: 'ready on the card; the owner taps to open WhatsApp and sends it' }, card: { type: 'message', kind: 'debt', list } };
  }
  if (a.kind === 'win_back' || a.kind === 'client') {
    let L2 = all; if (a.to) { const n = match(a.to, all.map((c) => c.name)); if (!n.length) throw new Ask('client-unknown', { asked: a.to }); L2 = all.filter((c) => n.includes(c.name)).slice(0, 3); }
    else { const { clients } = await import('./people.mjs'), lost = await clients(shop, { what: 'lost' }, lang); L2 = lost.card.rows.map((r) => all.find((c) => c.id === r.id)).filter(Boolean); }
    const ok = L2.filter((c) => c.phone && c.consent !== 0), list = ok.slice(0, 20).map((c) => ({ id: c.id, name: c.name, phone: c.phone, text: own ? own.replace(/\{(?:prenom|prénom|name|first_name)\}/gi, first(c.name)) : TXT.back[L](shop.name, first(c.name)) }));
    if (!L2.length) throw new Ask('nobody-to-write-to'); if (!list.length) throw new Ask('no-phone-or-no-consent', { people: L2.length });
    return { facts: { to: list.map((x) => x.name), people: list.length, left_out_no_phone_or_no_consent: L2.length - ok.length, message: list[0].text, status: 'ready on the card, one tap per person opens WhatsApp; the owner sends' }, card: { type: 'message', kind: 'back', list } };
  }
  if (!own) throw new Ask('which-message'); return { facts: { message: own, status: 'ready to copy or send by WhatsApp' }, card: { type: 'message', kind: 'free', list: [{ name: String(a.to || ''), phone: '', text: own }] } };
}

/* Un fichier pour le patron ou son comptable. Le navigateur le fabrique avec les mêmes chiffres. */
export const FILES = { sales: ['xlsx'], expenses: ['xlsx'], vat: ['pdf', 'xlsx'], auto_entrepreneur: ['pdf'], payslip: ['pdf'], payroll: ['pdf', 'xlsx'], accountant: ['zip'], stock: ['xlsx'], clients: ['xlsx'] };
export async function file(shop, a = {}, lang = 'fr') {
  const kind = FILES[a.kind] ? a.kind : 'sales', p = readPeriod(shop, a.period, kind === 'payslip' ? 'this_month' : 'last_month'), format = FILES[kind].includes(a.format) ? a.format : FILES[kind][0]; let person = null, slip = null;
  if (kind === 'payslip') { const T = await shop.team(), n = a.person ? match(a.person, T.members.map((m) => m.name)) : []; if (!n.length) throw new Ask('which-person', { team: T.members.map((m) => m.first) }); person = T.members.find((m) => m.name === n[0]); slip = (await wages(shop, p.to.slice(0, 7))).rows.find((r) => r.id === person.id) || null; if (!slip) throw new Ask('no-salary-entered', { person: person.name }); }
  return { facts: { file: kind, format, period: periodName(p, shop.today, lang), ...(person ? { person: person.name, net_to_pay: mad(slip.netCents), gross: mad(slip.grossCents) } : {}), status: 'the button on the card makes the file and lets the owner send it; Kiwi sends nothing by itself' }, card: { type: 'file', kind, format, formats: FILES[kind], from: p.from, to: p.to, title: periodName(p, shop.today, lang), ...(person ? { person: { id: person.id, name: person.name } } : {}) } };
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

/* « Où je trouve… » : la page, le chemin, et un bouton qui l'ouvre. Chemins vérifiés à l'écran. */
const W = (page, fr, en, ar) => ({ page, fr, en, ar });
export const HOW = {
  price: W('nav-menu', 'Carte, touchez le plat, changez le prix, Enregistrer. La caisse le reçoit tout de suite.', 'Menu, tap the dish, change the price, Save. The till gets it right away.', 'القائمة، المس الطبق، غيّر الثمن، ثم احفظ. يصل إلى الصندوق فوراً.'),
  hide_item: W('nav-menu', 'Carte, touchez le plat, puis « Disponible ». Son historique reste.', 'Menu, tap the dish, then “Available”. Its history stays.', 'القائمة، المس الطبق، ثم « متوفر ». يبقى سجله محفوظاً.'),
  cancelled: W('nav-transactions', 'Transactions, filtre « Annulées » : qui, quand, combien et pourquoi.', 'Transactions, filter “Cancelled”: who, when, how much and why.', 'المعاملات، ثم « الملغاة »: من ومتى وكم ولماذا.'),
  employee: W('nav-equipe', 'Équipe, « Ajouter », puis son nom, son poste et son code personnel.', 'Team, “Add”, then their name, job and personal code.', 'الفريق، « إضافة »، ثم الاسم والمهمة والرمز الشخصي.'),
  expense: W('nav-expenses', 'Dépenses, « Ajouter », ou prenez la facture en photo ici même.', 'Expenses, “Add”, or photograph the bill right here.', 'المصاريف، « إضافة »، أو صوّر الفاتورة هنا مباشرة.'),
  stock: W('nav-stock', 'Stock : les quantités, les alertes, les commandes et l’inventaire.', 'Stock: quantities, alerts, orders and stock count.', 'المخزون: الكميات والتنبيهات والطلبات والجرد.'),
  reports: W('nav-reports', 'Rapports : ventes, marge, équipe et mois comptable.', 'Reports: sales, margin, team and accounting month.', 'التقارير: المبيعات والهامش والفريق والشهر المحاسبي.'),
  clients: W('nav-clients', 'Clients : la fiche, les visites, les points et les messages.', 'Customers: the record, visits, points and messages.', 'الزبناء: البطاقة والزيارات والنقاط والرسائل.'),
  charges: W('nav-marge', 'Marge, puis « Mes charges » : loyer, électricité, salaires.', 'Margin, then “My costs”: rent, electricity, salaries.', 'الهامش، ثم « مصاريفي »: الكراء والكهرباء والأجور.'),
};
export function howTo(_shop, a = {}, lang = 'fr') { const h = HOW[a.topic]; if (!h) throw new Ask('topic-unknown', { topics: Object.keys(HOW) }); return { facts: { page: h.page.slice(4), steps: h[lang] || h.fr, button: 'the card has a button that opens the page' }, card: { type: 'open', page: h.page, topic: a.topic, text: h[lang] || h.fr } }; }
export { monthName };
