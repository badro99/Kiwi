/* Kiwi AI · les fiches d'impôt. Toujours la même forme : une équation qu'on comprend, la date, ce qu'on
 * peut encore gagner, et les lignes à recopier. Kiwi prépare, le patron dépose. */
import { h, icon } from './dom.mjs';
import { big, box, btn, few, row, cap } from './parts.mjs';
import { rank, ring } from './charts.mjs';
import { before, checks, dressed, filed, verdict } from './filing.mjs';
import { fileActs, simplActs } from './files.mjs';

/* L'équation : a − b = c, avec sa barre. */
export const equation = (parts, x) => h('div', { class: 'eq' }, parts.map(([op, name, v, cls], n) => h('div', { class: ['ep', cls] }, op || n ? h('i', null, op) : null, h('span', null, name), h('b', null, typeof v === 'number' ? x.u.e(v) : v))));
const cents = (v, x) => x.u.n(v, 2) + '\u00a0' + x.cur;
export { before };
export const caution = (x) => h('p', { class: 'fine' }, x.w('youFile'));
/* Une fiche au mois (la paie) porte son mois, pas ses jours. */
const files = (kind, c, x, formats) => fileActs({ kind, from: c.from || c.month + '-01', to: c.to || c.month + '-28' }, x, formats);

/* Une facture refusée : pourquoi, combien elle vaut, et de quoi la réparer sur place. */
export function bill(b, x) {
  /* Un ticket de caisse se répare aussi : la vraie facture arrivée, son numéro suffit. */
  const same = b.why.length === 1 && b.why[0] === 'twice', key = same || b.why.includes('receipt') ? 'no-ref' : ['no-ref', 'no-ice', 'no-supplier'].find((k) => b.why.includes(k)), el = h('div', { class: ['fix', !b.fix && 'lost'] });
  const base = row({ name: b.supplier || x.w('noSupplier'), sub: `${x.u.d(b.date)} · ${x.u.list(b.why.map((k) => x.u.name('refused', k)))}`, val: x.u.e(b.vat), side: x.w(b.fix ? 'toWin' : 'lost') });
  if (!(b.fix || same) || !key) return put1(el, base); if (same) put1(el, base, h('p', { class: 'fine' }, x.w('notSame')));
  const input = h('input', { type: 'text', inputmode: key === 'no-ice' ? 'numeric' : 'text', maxlength: key === 'no-ice' ? 15 : 40, placeholder: x.w(key === 'no-ice' ? 'iceHint' : key === 'no-ref' ? 'refHint' : 'supplierHint'), 'aria-label': x.w('complete'), dir: 'ltr' });
  const ok = btn(x.w('add'), { kind: 'solid', cls: 'sm', onclick: () => x.fixBill(b, key, input.value, el) });
  return put1(el, ...(same ? [] : [base]), h('div', { class: 'fixin' }, input, ok));
}
const put1 = (el, ...k) => { el.append(...k); return el; };

export const TAX = {
  vat(c, x) {
    const credit = c.credit > 0, max = Math.max(c.out, c.in) || 1;
    return box(x.w('vatOf', { a: c.title }), { x, cls: dressed(c), side: verdict(c, x) }, big(credit ? c.credit : c.due, x), h('div', { class: 'under' }, credit ? h('span', null, x.w('creditNext')) : before(c.date, x)),
      h('div', { class: 'eqbar', 'aria-hidden': 'true' }, h('b', { class: 'e1', style: { width: Math.min(c.out, c.in) / max * 100 + '%' } }), h('b', { class: 'e2', style: { width: Math.max(0, c.out - c.in) / max * 100 + '%' } })),
      equation([['', x.w('vatSales'), cents(c.out, x)], ['\u2212', x.w('vatBills'), cents(c.in, x)], ['=', x.w(credit ? 'credit' : 'toPay'), credit ? c.credit : c.due, 'res']], x), !credit && Math.abs(c.out - c.in - c.due) >= 0.01 && Math.abs(c.out - c.in - c.due) < 1 ? h('p', { class: 'fine' }, x.w('roundedUp')) : null,
      c.older ? h('p', { class: 'fine' }, x.w('olderBills', { n: x.u.n(c.older.n), m: x.u.e(c.older.vat) })) : null,
      c.refused.length ? h('div', { class: 'part' }, h('h4', null, c.fixable > 0 ? x.w('billsWin', { m: x.u.e(c.fixable) }) : x.w('billsLost')), few(c.refused.map((b) => bill(b, x)), x)) : null,
      (c.past || []).length ? h('details', null, h('summary', null, x.w(c.pastVat > 0 ? 'pastBills' : 'pastLost', { n: x.u.n(c.pastVat > 0 ? c.past.filter((b) => b.fix).length : c.past.length), m: x.u.e(c.pastVat) }), icon('expand_more')), few(c.past.map((b) => bill(b, x)), x)) : null,
      c.late ? h('div', { class: 'note warn' }, icon('warning'), h('span', null, x.w('lateIs', { m: x.u.e(c.late.extra || c.late.total || 0) }))) : null,
      checks(c, x), h('details', null, h('summary', null, x.w('portalLines'), icon('expand_more')), h('div', { class: 'portal' }, c.lines.map((l) => { const v = l.taxCents != null ? l.taxCents : l.baseCents; return h('button', { type: 'button', class: 'pl', onclick: (e) => x.copy(String(v / 100).replace('.', ','), e.currentTarget) }, h('code', null, l.code), h('span', null, x.u.name('tva', l.code)), h('b', null, x.u.n(v / 100, 2)), icon('content_copy')); })), simplActs(c, x)), files('vat', c, x), filed(c, x, { id: c.id, amount: c.due, credit: c.credit, filed: c.filed, bills: c.counted }), caution(x));
  },
  vatspan(c, x) { const ae = c.kind === 'ae', over = ae ? 'aeOver' : 'vatOver'; return box(x.w(over, { a: c.title }), { x, cls: 'tax', side: c.open ? h('span', { class: 'live' }, x.w('soFar')) : null }, big(c.hero, x), few(c.rows.map((r) => row({ name: cap(r.title), sub: r.filed ? x.w('filedShort') : r.live ? x.w('notOver') : x.w(r.past ? 'wasDue' : 'dueBy', { d: x.u.d(r.date) }), val: r.credit ? x.w('creditOf', { a: x.u.m(r.credit) }) : x.u.m(r.amount), onclick: () => x.run('taxes', { what: ae ? 'auto_entrepreneur' : 'vat', period: r.period }, x.w(over, { a: r.title })) })), x, 12)); },
  ae(c, x) { return box(cap(c.title), { x, cls: dressed(c), side: verdict(c, x) }, big(c.due, x), h('div', { class: 'under' }, before(c.date, x)), equation([['', x.w('declared'), c.turnover], ['', x.w('taxAt', { p: x.u.p(c.rate) }), c.tax], ['+', x.w('healthDuty'), c.duty], ['=', x.w('toPay'), c.due, 'res']], x), gauge(c.year, c.cap, x, null, c.since), checks(c, x), h('div', { class: 'note' }, icon('info'), h('span', null, x.w('aeWhere'))), files('auto_entrepreneur', c, x, ['pdf']), filed(c, x, { id: c.id, amount: c.due, filed: c.filed }), caution(x)); },
  ceiling(c, x) { return box(x.w('ceilingTitle', { a: x.u.name('regime', c.regime) }), { x, cls: 'tax' }, h('div', { class: 'big' }, x.u.n(c.pct, 1), h('span', { class: 'unit' }, '%')), gauge(c.year, c.cap, x, c.pace, c.since), h('div', { class: 'under' }, h('span', null, x.w('roomLeft', { m: x.u.e(c.left) })))); },
  cnss(c, x) { return box(x.w('cnssOf', { a: c.title }), { x, cls: dressed(c), side: verdict(c, x), table: c.rows.map((r) => [r.name, x.u.e(r.gross), x.u.e(r.net), x.u.e(r.cnss)]) }, big(c.hero, x), h('div', { class: 'under' }, before(c.date, x)), equation([['', x.w('yourShare'), c.employer], ['+', x.w('teamShare'), c.employee], ['=', x.w('toPay'), c.hero, 'res']], x), c.ir > 0 ? row({ ic: 'receipt_long', name: x.u.name('due', 'ir-salaires'), sub: x.w('payBefore', { d: x.u.d(c.irDate) }), val: x.u.e(c.ir) }) : null, h('div', { class: 'rows' }, c.rows.map((r) => row({ name: r.name, sub: x.w('grossNet', { a: x.u.m(Math.round(r.gross)), b: x.u.m(Math.round(r.net)) }), val: x.u.e(r.cnss) }))), checks(c, x), files('payroll', c, x), filed(c, x, { id: c.id, amount: c.hero, filed: c.filed, label: c.ir > 0 ? 'filedCnss' : null }), c.ir > 0 ? filed(c, x, { id: c.irId, amount: c.ir, filed: c.irFiled, label: 'filedIr', slot: 'irDone' }) : null, caution(x)); },
  /* L'impôt sur le bénéfice : ce qu'il reste à payer, puis d'où il vient. */
  income(c, x) {
    const paid = c.paid, lost = c.profit < 0, less = (k, v) => row({ name: k, val: '\u2212' + x.u.e(v) });
    return box(x.w(c.company ? 'companyOf' : 'incomeOf', { y: c.of }), { x, cls: dressed(c), side: verdict(c, x) }, big(c.hero, x), h('div', { class: 'under' }, before(c.date, x), paid == null ? h('span', null, x.w('beforeInst')) : null),
      equation([['', x.w(lost ? 'yearLoss' : 'yearProfit'), Math.abs(c.profit)], ['', x.w(c.min ? 'minInstead' : 'taxOnProfit'), c.min || c.tax], ...(paid ? [['\u2212', x.w(c.company ? 'fourPaid' : 'janMin'), paid]] : []), ['=', x.w('leftToPay'), c.hero, 'res']], x),
      c.twin != null ? h('div', { class: 'note' }, icon('info'), h('span', null, x.w('twinScale', { m: x.u.e(c.twin) }))) : null, checks(c, x),
      h('div', { class: 'fold' }, h('details', null, h('summary', null, x.w('howProfit'), icon('expand_more')), row({ name: x.u.name('cat', 'sales'), val: x.u.e(c.sales) }), c.costs.map((k) => less(x.u.name('cat', k.k), k.v)), row({ name: x.w(lost ? 'yearLoss' : 'yearProfit'), val: x.u.e(c.profit) }), c.mine > 0 ? h('p', { class: 'fine' }, x.w('ownPay', { m: x.u.m(Math.round(c.mine)) })) : null),
        lost ? null : h('details', null, h('summary', null, x.w('howTax'), icon('expand_more')), c.free ? row({ name: x.w('freeUpTo', { m: x.u.m(c.free) }), val: x.u.e(0) }) : null, c.steps.map((s) => row({ name: x.w('stepOn', { p: x.u.p(s.pct), m: x.u.m(s.on) }), val: x.u.e(s.tax ?? c.tax) })), c.off ? less(x.w('familyOff'), c.off) : null)),
      files('accountant', c, x), filed(c, x, { id: c.id, amount: c.hero, filed: c.filed }), h('p', { class: 'fine' }, x.w('incomeFine'), ' ', x.w('youFile')));
  },
  /* Une échéance sans fiche à elle : ce que c'est, quand, où. */
  due(c, x) { const k = 'w_' + c.kind, say = x.w(k); return box(x.u.name('due', c.kind), { x, cls: dressed(c), side: verdict(c, x) }, c.amount ? big(c.amount, x) : null, h('div', { class: 'under' }, before(c.until, x)), say !== k ? h('div', { class: 'note' }, icon('info'), h('span', null, say)) : null, filed(c, x, { id: c.id, amount: c.amount || 0, filed: c.filed }), caution(x)); },
  dates(c, x) { return c.rows.length ? box(c.of ? x.w('dueIn', { a: c.of }) : x.w('datesTitle'), { x, cls: 'tax' }, c.sum ? big(c.sum, x) : null, c.sum && c.about ? h('div', { class: 'under' }, h('span', null, x.w('aboutNote'))) : null, timeline(c.rows, x)) : null; },
  /* « Quel est mon statut ? » : les réponses de l'entretien, et de quoi les changer. */
  profile(c, x) {
    const A = c.answers, books = ['rns', 'rnr', 'is'].includes(c.regime), line = (k, v) => row({ name: x.w('r_' + k), val: v });
    return box(x.w('myStatus'), { x, cls: 'tax' }, line('regime', c.regime ? x.u.name('regime', c.regime) : x.w('toSay')), books && A.vat != null ? line('vat', x.w(A.vat ? 'v_vatYes' : 'v_vatNo')) : null, A.staffDeclared != null ? line('staff', x.w(A.staffDeclared ? 'yes' : 'v_none')) : null, h('div', { class: 'acts' }, btn(x.w(c.regime ? 'changeAnswers' : 'startTalk'), { kind: 'solid', ic: 'tune', onclick: () => x.go('tax', { ask: 'recap' }) })));
  },
  regimes(c, x) {
    const L = c.rows.filter((r) => r.open || r.id === c.current).sort((a, b) => a.now - b.now), shut = c.rows.filter((r) => !L.includes(r)), top = Math.max(...L.map((r) => r.now), 1);
    return box(x.w('regimesTitle'), { x, cls: 'tax', side: c.of ? h('span', { class: 'fine' }, x.w('forYear', { y: c.of })) : null, table: c.rows.map((r) => [x.u.name('regime', r.id), x.u.e(r.now), x.u.e(r.next)]) }, rank(L.map((r) => ({ name: x.u.name('regime', r.id), sub: r.id === c.current ? x.w('currentOne') : r.id === 'is' ? x.w('beforePaying') : null, v: r.now, val: x.u.e(r.now), side: x.w('perYear'), cls: r.id === c.best ? 'best' : null })), { max: top }), shut.length ? h('div', { class: 'note' }, icon('block'), h('span', null, x.w('tooBig', { a: x.u.list(shut.map((r) => x.u.name('regime', r.id))) }))) : null, h('p', { class: 'fine' }, c.since ? x.w('guessNote', { d: x.u.dy(c.since) }) + ' ' : '', c.gaps && c.gaps.length ? x.w('k_costs', { a: x.u.list(c.gaps.map((g) => x.w('g_' + g))) }) + '. ' : '', x.w('seeAccountant')));
  },
  minimum(c, x) { return box(x.u.name('due', 'cm'), { x, cls: 'tax', side: c.live ? h('span', { class: 'live' }, x.w('soFar')) : h('span', { class: 'fine' }, x.w('forYear', { y: c.of })) }, big(c.hero, x), h('div', { class: 'under' }, before(c.date, x)), c.since ? h('p', { class: 'fine' }, x.w('guessNote', { d: x.u.dy(c.since) })) : null, filed(c, x, { id: c.id, amount: c.hero, filed: c.filed }), caution(x)); },
  bill(c, x) { return box(x.w('oneBill'), { x, cls: 'tax' }, equation([['', x.w('total'), c.ttc], ['\u2212', x.w('vatAt', { p: x.u.p(c.rate) }), c.vat], ['=', x.w('noVat'), c.ht, 'res']], x), h('div', { class: 'note' }, icon(c.ok ? 'check_circle' : 'block'), h('span', null, x.w(c.ok ? 'canRecover' : 'cannotRecover')))); },
  flat(c, x) { return box(x.u.name('regime', 'cpu'), { x, cls: 'tax' }, big(c.hero, x), h('div', { class: 'under' }, h('span', null, x.w('perYear'))), equation([['', x.w('tax'), c.tax], ['+', x.w('healthDuty'), c.duty], ['=', x.w('total'), c.hero, 'res']], x), c.next != null ? row({ name: x.w('rulesOf', { y: (c.of || 2026) + 1 }), val: x.u.e(c.next) }) : null, c.since ? h('p', { class: 'fine' }, x.w('guessNote', { d: x.u.dy(c.since) })) : null); },
  law(c, x) { return c.gain && c.gain.length ? box(x.w('law2027'), { x, cls: 'tax' }, c.tax ? row({ name: x.w('yourTax'), sub: x.w('sameFigures'), val: h('span', { class: 'chg' }, h('s', null, x.u.n(Math.round(c.tax.with_2026_rules))), ' ', x.u.m(Math.round(c.tax.same_figures_with_2027_rules))) }) : null, c.gain.map((g) => row({ ic: 'trending_up', name: g.name, sub: x.w('moreNet'), val: '+' + x.u.m(Math.round(g.more_net_per_month)) }))) : null; },
};
/* Le plafond : où on en est, où on finira. */
function gauge(year, cap_, x, pace, since) { if (!cap_ || year == null) return null; return h('div', { class: 'gauge' }, h('div', { class: 'gb' }, pace ? h('i', { style: { width: Math.min(100, pace / cap_ * 100) + '%' } }) : null, h('b', { class: year / cap_ > 0.85 ? 'hot' : null, style: { width: Math.min(100, year / cap_ * 100) + '%' } })), h('div', { class: 'gl' }, h('span', null, x.w('thisYear', { m: x.u.m(Math.round(year)) })), h('span', null, x.w('capIs', { m: x.u.e(cap_) }))), since ? h('p', { class: 'fine' }, x.w('sinceNote', { d: x.u.dy(since) })) : null); }
export function timeline(rows, x, onpick) {
  return h('div', { class: 'time' }, rows.map((r) => { const [, m, d] = r.until.split('-'), soon = Math.round((Date.parse(r.until) - Date.parse(x.today)) / 864e5) <= 10; return h(onpick ? 'button' : 'div', { type: onpick ? 'button' : null, class: ['tl', r.done ? 'did' : soon && 'soon'], onclick: onpick ? () => onpick(r) : null }, h('span', { class: 'td' }, h('b', null, +d), h('small', null, x.mon(`${r.until.slice(0, 4)}-${m}`))), h('span', { class: 'rn' }, h('b', null, x.u.name('due', r.kind)), h('small', null, cap(r.period || ''), r.done ? ' · ' + x.w('done') : r.so_far ? ' · ' + x.w('soFar') : r.estimate ? ' · ' + x.w('guess') : '', r.to_confirm ? ' · ' + x.w('toConfirm') : '')), h('span', { class: 'rv' }, r.done ? icon('check_circle') : h('b', null, r.amount ? x.u.m(Math.round(r.amount)) : ''))); }));
}
export { ring };
