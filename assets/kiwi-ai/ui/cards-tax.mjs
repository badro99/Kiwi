/* Kiwi AI · les fiches d'impôt. Toujours la même forme : une équation qu'on comprend, la date, ce qu'on
 * peut encore gagner, et les lignes à recopier. Kiwi prépare, le patron dépose. */
import { h, icon } from './dom.mjs';
import { big, box, btn, row, cap } from './parts.mjs';
import { rank, ring } from './charts.mjs';

/* L'équation : a − b = c, avec sa barre. */
export const equation = (parts, x) => h('div', { class: 'eq' }, parts.map(([op, name, v, cls]) => h('div', { class: ['ep', cls] }, op ? h('i', null, op) : null, h('span', null, name), h('b', null, typeof v === 'number' ? x.u.e(v) : v))));
const cents = (v, x) => x.u.n(v, 2) + '\u00a0' + x.cur;
export const before = (date, x, today) => { if (!date) return null; const n = Math.round((Date.parse(date) - Date.parse(today || x.today)) / 864e5); return h('span', { class: ['when', n <= 10 && 'soon'] }, icon('schedule'), x.w('payBefore', { d: x.u.d(date) }), n >= 0 && n < 100 ? ' · ' + x.w('inDays', { n: x.u.n(n) }) : ''); };
export const caution = (x) => h('p', { class: 'fine' }, x.w('youFile'));
const files = (kind, c, x, formats = ['pdf', 'xlsx']) => h('div', { class: 'acts' }, formats.map((f, i) => btn(f === 'pdf' ? 'PDF' : 'Excel', { kind: i ? 'soft' : 'solid', ic: 'download', onclick: (e) => x.download({ kind, from: c.from, to: c.to, title: c.title, month: c.month }, f, e.currentTarget) })));

/* Une facture refusée : pourquoi, combien elle vaut, et de quoi la réparer sur place. */
export function bill(b, x) {
  const key = ['no-ref', 'no-ice', 'no-supplier'].find((k) => b.why.includes(k)), el = h('div', { class: ['fix', !b.fix && 'lost'] });
  const base = row({ name: b.supplier || x.w('noSupplier'), sub: `${x.u.d(b.date)} · ${x.u.list(b.why.map((k) => x.u.name('refused', k)))}`, val: x.u.e(b.vat), side: x.w(b.fix ? 'toWin' : 'lost') });
  if (!b.fix || !key) return put1(el, base);
  const input = h('input', { type: 'text', inputmode: key === 'no-ice' ? 'numeric' : 'text', maxlength: key === 'no-ice' ? 15 : 40, placeholder: x.w(key === 'no-ice' ? 'iceHint' : key === 'no-ref' ? 'refHint' : 'supplierHint'), 'aria-label': x.w('complete'), dir: 'ltr' });
  const ok = btn(x.w('add'), { kind: 'solid', cls: 'sm', onclick: () => x.fixBill(b, key, input.value, el) });
  return put1(el, base, h('div', { class: 'fixin' }, input, ok));
}
const put1 = (el, ...k) => { el.append(...k); return el; };

export const TAX = {
  vat(c, x) {
    const credit = c.credit > 0, max = Math.max(c.out, c.in) || 1;
    return box(x.w('vatOf', { a: c.title }), { x, cls: 'tax', side: c.live ? h('span', { class: 'live' }, x.w('soFar')) : null }, big(credit ? c.credit : c.due, x), h('div', { class: 'under' }, credit ? h('span', null, x.w('creditNext')) : before(c.date, x)),
      h('div', { class: 'eqbar', 'aria-hidden': 'true' }, h('b', { class: 'e1', style: { width: Math.min(c.out, c.in) / max * 100 + '%' } }), h('b', { class: 'e2', style: { width: Math.max(0, c.out - c.in) / max * 100 + '%' } })),
      equation([['', x.w('vatSales'), cents(c.out, x)], ['\u2212', x.w('vatBills'), cents(c.in, x)], ['=', x.w(credit ? 'credit' : 'toPay'), credit ? c.credit : c.due, 'res']], x), !credit && Math.abs(c.out - c.in - c.due) >= 0.01 && Math.abs(c.out - c.in - c.due) < 1 ? h('p', { class: 'fine' }, x.w('roundedUp')) : null,
      c.refused.length ? h('div', { class: 'part' }, h('h4', null, c.fixable > 0 ? x.w('billsWin', { m: x.u.e(c.fixable) }) : x.w('billsLost')), c.refused.slice(0, 6).map((b) => bill(b, x))) : null,
      c.late ? h('div', { class: 'note warn' }, icon('warning'), h('span', null, x.w('lateIs', { m: x.u.e(c.late.extra || c.late.total || 0) }))) : null,
      h('details', null, h('summary', null, x.w('portalLines'), icon('expand_more')), h('div', { class: 'portal' }, c.lines.map((l) => { const v = l.taxCents != null ? l.taxCents : l.baseCents; return h('button', { type: 'button', class: 'pl', onclick: (e) => x.copy(String(v / 100).replace('.', ','), e.currentTarget) }, h('code', null, l.code), h('span', null, x.u.name('tva', l.code)), h('b', null, x.u.n(v / 100, 2)), icon('content_copy')); }))), files('vat', c, x), caution(x));
  },
  ae(c, x) { return box(cap(c.title), { x, cls: 'tax', side: c.live ? h('span', { class: 'live' }, x.w('soFar')) : null }, big(c.due, x), h('div', { class: 'under' }, before(c.date, x)), equation([['', x.w('declared'), c.turnover], ['', x.w('taxAt', { p: x.u.p(c.rate) }), c.tax], ['+', x.w('healthDuty'), c.duty], ['=', x.w('toPay'), c.due, 'res']], x), gauge(c.year, c.cap, x), h('div', { class: 'note' }, icon('info'), h('span', null, x.w('aeWhere'))), files('auto_entrepreneur', c, x, ['pdf']), caution(x)); },
  ceiling(c, x) { return box(x.w('ceilingTitle', { a: x.u.name('regime', c.regime) }), { x, cls: 'tax' }, h('div', { class: 'big' }, x.u.n(c.pct, 1), h('span', { class: 'unit' }, '%')), gauge(c.year, c.cap, x, c.pace), h('div', { class: 'under' }, h('span', null, x.w('roomLeft', { m: x.u.e(c.left) })))); },
  cnss(c, x) { return box(x.w('cnssOf', { a: c.title }), { x, cls: 'tax', table: c.rows.map((r) => [r.name, x.u.e(r.gross), x.u.e(r.net), x.u.e(r.cnss)]) }, big(c.hero, x), h('div', { class: 'under' }, before(c.date, x)), equation([['', x.w('yourShare'), c.employer], ['+', x.w('teamShare'), c.employee], ['=', x.w('toPay'), c.hero, 'res']], x), c.ir > 0 ? row({ ic: 'receipt_long', name: x.u.name('due', 'ir-salaires'), sub: x.w('payBefore', { d: x.u.d(c.irDate) }), val: x.u.e(c.ir) }) : null, h('div', { class: 'rows' }, c.rows.map((r) => row({ name: r.name, sub: x.w('grossNet', { a: x.u.m(Math.round(r.gross)), b: x.u.m(Math.round(r.net)) }), val: x.u.e(r.cnss) }))), files('payroll', c, x), caution(x)); },
  dates(c, x) { return c.rows.length ? box(x.w('datesTitle'), { x, cls: 'tax' }, timeline(c.rows, x)) : null; },
  regimes(c, x) {
    const L = c.rows.filter((r) => r.open || r.id === c.current).sort((a, b) => a.now - b.now), shut = c.rows.filter((r) => !L.includes(r)), top = Math.max(...L.map((r) => r.now), 1);
    return box(x.w('regimesTitle'), { x, cls: 'tax', table: c.rows.map((r) => [x.u.name('regime', r.id), x.u.e(r.now), x.u.e(r.next)]) }, rank(L.map((r) => ({ name: x.u.name('regime', r.id), sub: r.id === c.current ? x.w('currentOne') : r.id === 'is' ? x.w('beforePaying') : null, v: r.now, val: x.u.e(r.now), side: x.w('perYear'), cls: r.id === c.best ? 'best' : null })), { max: top }), shut.length ? h('div', { class: 'note' }, icon('block'), h('span', null, x.w('tooBig', { a: x.u.list(shut.map((r) => x.u.name('regime', r.id))) }))) : null, h('p', { class: 'fine' }, x.w('seeAccountant')));
  },
  minimum(c, x) { return box(x.u.name('due', 'cm'), { x, cls: 'tax' }, big(c.hero, x), h('div', { class: 'under' }, before(c.date, x)), caution(x)); },
  bill(c, x) { return box(x.w('oneBill'), { x, cls: 'tax' }, equation([['', x.w('total'), c.ttc], ['\u2212', x.w('vatAt', { p: x.u.p(c.rate) }), c.vat], ['=', x.w('noVat'), c.ht, 'res']], x), h('div', { class: 'note' }, icon(c.ok ? 'check_circle' : 'block'), h('span', null, x.w(c.ok ? 'canRecover' : 'cannotRecover')))); },
  flat(c, x) { return box(x.u.name('regime', 'cpu'), { x, cls: 'tax' }, big(c.hero, x), h('div', { class: 'under' }, h('span', null, x.w('perYear'))), equation([['', x.w('tax'), c.tax], ['+', x.w('healthDuty'), c.duty], ['=', x.w('total'), c.hero, 'res']], x), row({ name: x.w('rules2027'), val: x.u.e(c.next) }), gauge(null, c.cap, x)); },
  law(c, x) { return c.gain && c.gain.length ? box(x.w('law2027'), { x, cls: 'tax' }, c.tax ? row({ name: x.w('yourTax'), sub: x.w('sameFigures'), val: h('span', { class: 'chg' }, h('s', null, x.u.n(Math.round(c.tax.with_2026_rules))), ' ', x.u.m(Math.round(c.tax.same_figures_with_2027_rules))) }) : null, c.gain.map((g) => row({ ic: 'trending_up', name: g.name, sub: x.w('moreNet'), val: '+' + x.u.m(Math.round(g.more_net_per_month)) }))) : null; },
};
/* Le plafond : où on en est, où on finira. */
function gauge(year, cap_, x, pace) { if (!cap_ || year == null) return null; return h('div', { class: 'gauge' }, h('div', { class: 'gb' }, pace ? h('i', { style: { width: Math.min(100, pace / cap_ * 100) + '%' } }) : null, h('b', { class: year / cap_ > 0.85 ? 'hot' : null, style: { width: Math.min(100, year / cap_ * 100) + '%' } })), h('div', { class: 'gl' }, h('span', null, x.w('thisYear', { m: x.u.m(Math.round(year)) })), h('span', null, x.w('capIs', { m: x.u.e(cap_) })))); }
export function timeline(rows, x, onpick) {
  return h('div', { class: 'time' }, rows.map((r) => { const [, m, d] = r.until.split('-'), soon = Math.round((Date.parse(r.until) - Date.parse(x.today)) / 864e5) <= 10; return h(onpick ? 'button' : 'div', { type: onpick ? 'button' : null, class: ['tl', soon && 'soon'], onclick: onpick ? () => onpick(r) : null }, h('span', { class: 'td' }, h('b', null, +d), h('small', null, x.mon(`${r.until.slice(0, 4)}-${m}`))), h('span', { class: 'rn' }, h('b', null, x.u.name('due', r.kind)), h('small', null, cap(r.period || ''), r.so_far ? ' · ' + x.w('soFar') : '', r.to_confirm ? ' · ' + x.w('toConfirm') : '')), h('span', { class: 'rv' }, h('b', null, r.amount ? x.u.m(Math.round(r.amount)) : ''))); }));
}
export { ring };
