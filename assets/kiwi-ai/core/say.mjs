/* Kiwi AI · des faits à la phrase, sans modèle. La même réponse sert le mode privé, le quota épuisé,
 * les boutons, et les questions courantes, dans la langue de la question. */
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
import { nameOf } from './names.mjs';
import { monthName, dow, span, DAYS } from './period.mjs';

const MAKERS = { fr, en, ar, dj, az }, NB = '\u202f', made = {};
const CUR = { fr: 'MAD', en: 'MAD', ar: 'درهم', dj: 'درهم', az: 'dh' };
/* 1 188 MAD · 99,72 MAD · −4 643 MAD. Les centimes ne comptent que sous cent ; e() les garde pour les impôts. */
const UNIT = Object.fromEntries(Object.entries({
  pièce: [['piece', 'pieces'], ['قطعة', 'قطعة'], ['حبة', 'حبة'], ['7ebba', '7ebba']], botte: [['bunch', 'bunches'], ['حزمة', 'حزمة'], ['ربطة', 'ربطة'], ['rebta', 'rebta']], boîte: [['box', 'boxes'], ['علبة', 'علبة'], ['باكية', 'باكية'], ['bakiya', 'bakiya']],
  bouteille: [['bottle', 'bottles'], ['قنينة', 'قنينة'], ['قرعة', 'قرعة'], ['9er3a', '9er3a']], sachet: [['bag', 'bags'], ['كيس', 'كيس'], ['ميكة', 'ميكة'], ['sachet', 'sachets']],
}).map(([k, [en, ar, dj, az]]) => [k, { en, ar, dj, az }]));
export function writer(lang = 'fr') {
  const en = lang === 'en', dec = en ? '.' : ',', sep = en ? ',' : NB, tight = lang === 'fr' || lang === 'az' ? '\u00a0' : '';
  const n = (v, digits) => { const x = Number(v) || 0, k = digits != null ? digits : Math.abs(x) >= 100 || Number.isInteger(x) ? 0 : 2, [i, f] = Math.abs(x).toFixed(k).split('.'), z = f && digits == null && /^0+$/.test(f) ? '' : f; return (x < 0 && Number(Math.abs(x).toFixed(k)) ? '\u2212' : '') + i.replace(/\B(?=(\d{3})+$)/g, sep) + (z ? dec + (digits == null && z.length === 2 && z[1] === '0' && k === 2 && Math.abs(x) < 20 ? z[0] : z) : ''); };
  const e = (v) => n(v, Math.abs(Number(v) || 0) >= 1000 || Number.isInteger(Math.round((Number(v) || 0) * 100) / 100) ? 0 : 2) + '\u00a0' + CUR[lang];
  /* 7,20 MAD, jamais 7,2 : un prix se lit avec ses deux chiffres, ou sans centimes. */
  const cash = (v) => { const x = Number(v) || 0; return n(x, Math.abs(x) >= 100 || Number.isInteger(Math.round(x * 100) / 100) ? 0 : 2); };
  const m = (v, sign) => (sign && Number(v) > 0 ? '+' : '') + cash(v) + '\u00a0' + CUR[lang], p = (v) => n(Math.round((Number(v) || 0) * 10) / 10, Math.abs(Number(v)) >= 1000 || Number.isInteger(Math.round((Number(v) || 0) * 10) / 10) ? 0 : 1) + tight + '%';
  /* Ce qui va s'écrire ou s'envoyer garde ses centimes : on n'approuve pas « 1 201 MAD » pour en payer 1 200,50. */
  const nx = (v) => { const r = Math.round((Number(v) || 0) * 100) / 100; return n(r, Number.isInteger(r) ? 0 : 2); }, mx = (v) => nx(v) + '\u00a0' + CUR[lang];
  const L = lang === 'dj' ? 'ar' : lang === 'az' ? 'fr' : lang;
  const d = (iso) => { const [y, mo, da] = String(iso || '').split('-').map(Number); if (!da) return String(iso || ''); const name = monthName(`${y}-${String(mo).padStart(2, '0')}`, L).replace(/\s*\d{4}\s*$/, ''); return en ? `${da} ${name}` : `${da === 1 && L === 'fr' ? '1er' : da} ${name}`; };
  const AND = { fr: ' et ', en: ' and ', ar: ' و', dj: ' و', az: ' w ' }[lang], OR = { fr: ' ou ', en: ' or ', ar: ' أو ', dj: ' ولا ', az: ' wla ' }[lang];
  const list = (a, or) => { const l = (a || []).filter(Boolean); return l.length < 2 ? l[0] || '' : l.slice(0, -1).join(lang === 'ar' || lang === 'dj' ? '، ' : ', ') + (or ? OR : AND) + l[l.length - 1]; };
  /* « 12.5 kg » écrit comme les autres nombres ; le jour de la semaine d'une date. */
  /* l'unité du stock, notée en français, dans la langue de la réponse : « 140 pieces », « 28 حزمة ». */
  const qty = (t) => { const [v, ...r] = String(t == null ? '' : t).split(' '); return Number.isFinite(Number(v)) ? [n(Number(v), Number.isInteger(Number(v)) ? 0 : 1), ...r.map((w) => (UNIT[w.toLowerCase()] && lang !== 'fr' ? UNIT[w.toLowerCase()][lang][Number(v) === 1 ? 0 : 1] : lang === 'fr' && Number(v) > 1 && /^[a-zà-ÿ]{4,}$/.test(w) && !/[sxz]$/.test(w) ? w + 's' : w))].join(' ') : String(t); }, gap = (a, b) => span(a, b) - 1, wd = (iso) => DAYS[L][dow(iso)], sunday = (iso) => dow(iso) === 0;
  /* Une date avec son année ; une liste coupée qui finit par « 7 autres ». */
  const dy = (iso) => `${d(iso)} ${String(iso || '').slice(0, 4)}`, some = (a, k, rest, more = 0) => list(a.length + more > k + 1 ? [...a.slice(0, k), rest(a.length + more - Math.min(k, a.length))] : a);
  /* « +5 % », « −2 MAD » : un écart, son signe et son unité dans la langue. */
  const chg = (t) => { const v = parseFloat(t) || 0, x = /%/.test(t) ? p(Math.abs(v)) : m(Math.abs(v)); return (v < 0 ? '\u2212' : '+') + x; };
  return { lang, chg, qty, wd, gap, sunday, dy, some, m, mx, nx, e, n, p, d, list, cap: (s) => String(s || '').replace(/^(\**)(\p{L})/u, (_, a, b) => a + b.toUpperCase()), month: (x) => monthName(x, L), name: (g, k) => nameOf(g, k, lang), chan: (k) => { const t = nameOf('chan', k, lang); return (lang === 'fr' || lang === 'en') && COMMON.test(k) ? t.toLowerCase() : t; } };
}
/* Un canal est un nom commun, sauf « Glovo ». */
const COMMON = /^(?:dine-in|dine_in|surplace|takeaway|emporter|delivery|online|storefront|walkin|counter|terrace|historique)$/;
/* En lettres arabes, la virgule est « ، » ; celle d'un nombre (1,5) reste. */
export const comma = (t, lang) => (lang === 'ar' || lang === 'dj' ? t.replace(/,(?=\s|$)/g, '،') : t);
export const of = (lang) => { const l = MAKERS[lang] ? lang : 'fr'; if (made[l]) return made[l]; const u = writer(l), A = MAKERS[l](u), B = SHOP[l](u), O = OWED[l](u), now = LIVE[l](u), tidy = A.by.tidy || String, neat = (o) => Object.fromEntries(Object.entries(o).map(([k, fn]) => [k, (...x) => tidy(fn(...x) || '')]));
  /* Les lignes de la liste du matin se lisent aussi en une phrase : celle des dettes les rejoint. */
  Object.assign(A.signal, O.signal); if (A.rows) Object.assign(A.rows, O.row);
  const change = (f, a) => { const x = [].concat(f.proposal || [])[0] || {}; return x.pay || x.bill_to_pay_later != null ? tidy(O.change(x, f)) : A.say.change(f, a) + tidy(alreadyWords(f, u, l)) + tidy(M.wait(f)); };
  const E = EVERYDAY[l](u, A.by), late = punctualWords(u, l, A.by.when), extra = extraWords(u, l, A.by.when), C = costWords(u, l, A.by.when), M = moreWords(u, l, A.by.when), CAN = (E.taxes = { ...E.taxes, can: C.can }, E.profit = { ...E.profit, share: M.share, losing: losingWords(u, l, A.by.when) }, E.shop_info = { ...E.shop_info, first: M.first }, E.customers = { ...E.customers, loyal: M.back }), taxes = (f, a) => (f.declarations ? tidy(M.aeYear(f)) : f.vat_on_one_thing ? tidy(C.oneVat(f)) : f.on_this_turnover ? tidy(C.onSales(f)) : f.if_paid_on || f.if_one_month_late ? tidy(E.taxes.forgot(f)) : '') || A.say.taxes(f, a), team = (f, a) => (f.late_after_minutes ? tidy(late(f, a)) : f.overtime_rule ? tidy(extra(f)) : A.say.team(f, a)), profit = (f, a) => (f.what_if ? tidy(C.moved(f)) : f.result_before_income_tax < 0 ? tidy(E.profit.losing(f)) : A.say.profit(f, a)), first = Object.fromEntries([...new Set([...Object.keys(O.first), ...Object.keys(E)])].map((k) => [k, { ...O.first[k], ...Object.fromEntries(Object.entries(E[k] || {}).map(([w, fn]) => [w, (...x) => { const r = fn(...x); return r && r.before ? { before: tidy(r.before) } : tidy(r || ''); }])) }]));
  return (made[l] = { u, ...A, first, say: { ...A.say, ...B.say, ...neat(O.say), ...neat(MEMORY[l](u)), change, taxes, team, profit, sales: (f, a) => (tidy(M.channel(f)) || (f.nothing_sold ? tidy(unsoldWords(f, u, l, A.by.when(f.period.name))) : A.say.sales(f, a))) + tidy(M.after(f)), owed: (f, a) => tidy(O.say.owed(f, a)) + tidy(M.till(f)), stock: (f, a) => tidy(M.stock(f, a)) || A.say.stock(f, a), message: (f, a) => (f.supplier_not_known ? tidy(M.noHouse(f)) : A.say.message(f, a)) + tidy(M.order(f)), salary: (f, a) => (f.raise ? tidy(now.raise(f)) : A.say.salary(f, a)), item: (f, a) => (f.what_if && f.what_if.new_price != null && !f.what_if.warning && f.last_30_days && f.last_30_days.sold === 0 ? tidy(now.idle(f)) : A.say.item(f, a)), shop_info: (f, a) => tidy(now.shop_info(f)) || (f.came && !f.on_shift ? tidy(M.came(f)) : B.say.shop_info(f, a)), customers: (f, a) => (f.ranked_by === 'visits' ? tidy(nearerWords(l).customers.often(f)) : tidy(nearerWords(l).customers.over(f))) || tidy(M.customers(f)) || B.say.customers(f) || A.say.customers(f, a) }, ask: { ...A.ask, ...B.ask, ...neat(O.ask), ...neat(M.ask), ...neat(now.ask), 'person-unknown': (i) => ((i.team || []).length ? A.ask['person-unknown'](i) : ({ ...A.ask, ...M.ask })['no-team-yet'](i)) } }); };
/* La phrase d'un outil. r = { facts } ou { ask, info }. */
export function say(tool, r, lang = 'fr') { const S = of(lang); if (r.ask) return S.ask[r.ask] ? S.ask[r.ask](r.info || {}) : ''; const fn = S.say[tool]; try { return fn ? comma((String(fn(r.facts || {}, r.args || {}) || '') + aside(r.facts || {}, MAKERS[lang] ? lang : 'fr')).replace(/ +/g, ' ').trim(), lang) : ''; } catch (_) { return ''; } }
/* Une ligne de la liste du matin : { title, text, button }. */
const NEAR = { dj: 'ar', az: 'fr' };
export function sayRow(row, lang = 'fr') { const S = of(NEAR[lang] || lang), fn = S.signal[row.id]; if (!fn) return null; try { const [title, text, button] = fn(row); return { title, text, button }; } catch (_) { return null; } }
/* Une cause, pour la fiche : { ic, name, sub, val }. */
export function sayCause(k, lang = 'fr') { const S = of(NEAR[lang] || lang); return (S.cause[k.kind] || (() => ({ name: '' })))(k); }
