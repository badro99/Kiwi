/* Kiwi AI · des faits à la phrase, sans modèle. La même réponse sert le mode privé, le quota épuisé,
 * les boutons, et les questions courantes, dans la langue de la question. */
import { writer } from './say/writer.mjs';
import { nearerWords } from './say/nearer.mjs';
import { aside } from './say/less.mjs';
import fr from './say/fr.mjs';
import en from './say/en.mjs';
import ar from './say/ar.mjs';
import { dj, az } from './say/darija.mjs';
import { LIVE } from './say/live.mjs';
import { SHOP } from './say/shop.mjs';
import { OWED } from './say/owed.mjs';
import { MEMORY } from './say/memory.mjs';
import { EVERYDAY } from './say/everyday.mjs';
import { punctualWords } from './say/punctual.mjs';
import { extraWords } from './say/extra.mjs';
import { costWords } from './say/costs.mjs';
import { moreWords } from './say/more.mjs';
import { losingWords } from './say/losing.mjs';
import { unsoldWords } from './say/unsold.mjs';
import { alreadyWords } from './say/already.mjs';
import { bookedWords } from './say/booked.mjs';
import { housesWords } from './say/houses.mjs';
import { shelfWords } from './say/shelf.mjs';

const MAKERS = { fr, en, ar, dj, az }, made = {};
export { writer };
/* En lettres arabes, la virgule est « ، » ; celle d'un nombre (1,5) reste. */
export const comma = (t, lang) => (lang === 'ar' || lang === 'dj' ? t.replace(/,(?=\s|$)/g, '،') : t);
export const of = (lang) => { const l = MAKERS[lang] ? lang : 'fr'; if (made[l]) return made[l]; const u = writer(l), A = MAKERS[l](u), B = SHOP[l](u), O = OWED[l](u), now = LIVE[l](u), kept = bookedWords(u, l), who = housesWords(u, l, A.by.when), shelf = shelfWords(u, l), tidy = A.by.tidy || String, neat = (o) => Object.fromEntries(Object.entries(o).map(([k, fn]) => [k, (...x) => tidy(fn(...x) || '')]));
  /* Les lignes de la liste du matin se lisent aussi en une phrase : celle des dettes les rejoint. */
  Object.assign(A.signal, O.signal); if (A.rows) Object.assign(A.rows, O.row);
  const change = (f, a) => { const x = [].concat(f.proposal || [])[0] || {}; return x.pay || x.bill_to_pay_later != null ? tidy(O.change(x, f)) : A.say.change(f, a) + tidy(alreadyWords(f, u, l)) + tidy(M.wait(f)); };
  const E = EVERYDAY[l](u, A.by), late = punctualWords(u, l, A.by.when), extra = extraWords(u, l, A.by.when), C = costWords(u, l, A.by.when), M = moreWords(u, l, A.by.when), CAN = (E.taxes = { ...E.taxes, can: C.can }, E.expenses = { ...E.expenses, houses: who.houses }, E.profit = { ...E.profit, share: M.share, fees: who.fees, losing: losingWords(u, l, A.by.when) }, E.shop_info = { ...E.shop_info, first: M.first, off: who.off, till_who: (f) => shelf.till(f, true) }, E.customers = { ...E.customers, loyal: M.back }), taxes = (f, a) => (f.declarations ? tidy(M.aeYear(f)) : f.vat_on_one_thing ? tidy(C.oneVat(f)) : f.on_this_turnover ? tidy(C.onSales(f)) : f.if_paid_on || f.if_one_month_late ? tidy(E.taxes.forgot(f)) : '') || A.say.taxes(f, a), team = (f, a) => (f.late_after_minutes ? tidy(late(f, a)) : f.overtime_rule ? tidy(extra(f)) : A.say.team(f, a)), profit = (f, a) => (f.what_if ? tidy(C.moved(f)) : f.result_before_income_tax < 0 ? tidy(E.profit.losing(f)) : A.say.profit(f, a)), first = Object.fromEntries([...new Set([...Object.keys(O.first), ...Object.keys(E)])].map((k) => [k, { ...O.first[k], ...Object.fromEntries(Object.entries(E[k] || {}).map(([w, fn]) => [w, (...x) => { const r = fn(...x); return r && r.before ? { before: tidy(r.before) } : tidy(r || ''); }])) }]));
  return (made[l] = { u, ...A, first, say: { ...A.say, ...B.say, ...neat(O.say), ...neat(MEMORY[l](u)), change, taxes, team, profit, sales: (f, a) => (tidy(M.channel(f)) || (f.nothing_sold ? tidy(unsoldWords(f, u, l, A.by.when(f.period.name))) : A.say.sales(f, a))) + tidy(M.after(f)), owed: (f, a) => tidy(O.say.owed(f, a)) + tidy(M.till(f)), stock: (f, a) => tidy(M.stock(f, a)) || tidy(shelf.asleep(f)) || A.say.stock(f, a) + tidy(shelf.low(f)), message: (f, a) => (f.supplier_not_known ? tidy(M.noHouse(f)) : A.say.message(f, a)) + tidy(M.order(f)), salary: (f, a) => (f.raise ? tidy(now.raise(f)) : A.say.salary(f, a)), item: (f, a) => (f.what_if && f.what_if.new_price != null && !f.what_if.warning && f.last_30_days && f.last_30_days.sold === 0 ? tidy(now.idle(f)) : A.say.item(f, a)), shop_info: (f, a) => tidy(kept.line(f, a)) || tidy(shelf.till(f)) || tidy(now.shop_info(f)) || (f.came && !f.on_shift ? tidy(M.came(f)) : B.say.shop_info(f, a)), customers: (f, a) => (f.ranked_by === 'visits' ? tidy(nearerWords(l).customers.often(f)) : tidy(nearerWords(l).customers.over(f))) || tidy(M.customers(f)) || B.say.customers(f) || A.say.customers(f, a) }, ask: { ...A.ask, ...B.ask, ...neat(O.ask), ...neat(M.ask), ...neat(now.ask), ...neat(kept.ask), 'person-unknown': (i) => ((i.team || []).length ? A.ask['person-unknown'](i) : ({ ...A.ask, ...M.ask })['no-team-yet'](i)) } }); };
/* La phrase d'un outil. r = { facts } ou { ask, info }. */
export function say(tool, r, lang = 'fr') { const S = of(lang); if (r.ask) return S.ask[r.ask] ? S.ask[r.ask](r.info || {}) : ''; const fn = S.say[tool]; try { return fn ? comma((String(fn(r.facts || {}, r.args || {}) || '') + aside(r.facts || {}, MAKERS[lang] ? lang : 'fr')).replace(/ +/g, ' ').trim(), lang) : ''; } catch (_) { return ''; } }
/* Une ligne de la liste du matin : { title, text, button }. */
const NEAR = { dj: 'ar', az: 'fr' };
export function sayRow(row, lang = 'fr') { const S = of(NEAR[lang] || lang), fn = S.signal[row.id]; if (!fn) return null; try { const [title, text, button] = fn(row); return { title, text, button }; } catch (_) { return null; } }
/* Une cause, pour la fiche : { ic, name, sub, val }. */
export function sayCause(k, lang = 'fr') { const S = of(NEAR[lang] || lang); return (S.cause[k.kind] || (() => ({ name: '' })))(k); }
