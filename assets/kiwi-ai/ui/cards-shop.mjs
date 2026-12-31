/* Kiwi AI · la fiche de la boutique : l'équipe, qui est là, la carte et ses prix, la semaine, la caisse. */
import { h } from './dom.mjs';
import { HOUR } from '../core/say/shop.mjs';
import { big, box, cap, few, row, initials } from './parts.mjs';
import { rank } from './charts.mjs';

const face = (name) => h('span', { class: 'ini' }, initials(name));
const KIND = {
  staff: (c, x) => box(x.w('teamT'), { x }, h('div', { class: 'big' }, x.u.n(c.hero), h('span', { class: 'unit' }, x.w('staffU', { n: c.hero }))), h('div', { class: 'rows' }, c.rows.slice(0, 14).map((r) => row({ ic: face(r.name), name: r.name, sub: r.sub })))),
  on_shift(c, x) {
    const t = HOUR[x.lang] || HOUR.fr, planned = c.rows.some((r) => r.from); if (!c.rows.length) return null;
    return box(x.w(planned ? (c.day ? 'plannedDay' : 'plannedT') : 'onShiftT', { d: c.day ? x.u.d(c.day) : '' }), { x }, h('div', { class: 'rows' }, c.rows.map((r) => row({ ic: face(r.name), name: r.name, sub: r.paused ? x.w('onBreak') : r.sub, val: r.from ? `${t(r.from)} \u2013 ${t(r.to)}` : x.w('sinceH', { h: t(r.since) }) }))));
  },
  tables(c, x) {
    const t = HOUR[x.lang] || HOUR.fr;
    return box(x.w('tablesT'), { x }, h('div', { class: 'big' }, x.u.n(c.hero), h('span', { class: 'unit' }, x.w('tablesU', { n: c.hero }))), few(c.tables.map((r) => row({ ic: h('span', { class: 'ini' }, /\d/.test(r.table) && r.table.length < 4 ? r.table : initials(r.table)), name: /^\d/.test(r.table) ? x.w('tableN', { n: r.table }) : r.table, sub: x.w('sinceH', { h: t(r.since) }), val: r.ordered ? x.u.m(r.ordered) : null })), x, 8));
  },
  /* Les réservations : l'heure d'abord, puis qui, combien, à quelle table. */
  bookings(c, x) {
    const t = HOUR[x.lang] || HOUR.fr, G = (k) => x.w('peopleU', { k: x.u.n(k), n: k });
    return box(x.w({ tonight: 'bookedTonight', today: 'bookedToday' }[c.when] || (c.day ? 'bookedOn' : c.when === 'past' ? 'bookedPast' : 'bookedT'), { d: c.day ? x.u.d(c.day) : '' }), { x }, h('div', { class: 'big' }, x.u.n(c.hero), h('span', { class: 'unit' }, x.w('bookedU', { n: c.hero }))), few(c.booked.map((r) => row({ ic: r.client ? face(r.client) : null, name: r.client || G(r.guests), sub: [r.day ? x.u.d(r.day) : '', r.client ? G(r.guests) : '', r.table, r.wait ? x.w('bookedWait') : ''].filter(Boolean).join(x.lang === 'ar' ? '، ' : ', '), val: t(r.at) })), x, 8));
  },
  menu: (c, x) => box(x.w(c.retail ? 'catalogueT' : 'menuTitle'), { x }, h('div', { class: 'big' }, x.u.n(c.hero), h('span', { class: 'unit' }, x.w('itemsU', { n: c.hero }))), h('div', { class: 'fold' }, c.cats.map((g, i) => h('details', { open: i === 0 || c.cats.length === 1 }, h('summary', null, h('b', null, g.name || x.w('allItems')), h('span', null, x.u.n(g.items.length))), h('div', { class: 'rows' }, g.items.map((r) => row({ name: r.name, sub: r.on ? null : x.w('offSale'), val: x.u.mx(r.price), cls: r.on ? null : 'dim' }))))))),
  hours(c, x) {
    const t = HOUR[x.lang] || HOUR.fr;
    return box(x.w('hoursT'), { x }, h('div', { class: 'week' }, c.week.map((d) => h('div', { class: d.weekday === c.day ? 'now' : null }, h('b', null, d.weekday), h('span', { class: d.periods.length ? null : 'off' }, d.periods.length ? d.periods.map((p) => `${t(p.from)} \u2013 ${t(p.to)}`).join('  \u00b7  ') : x.w('closedDay'))))));
  },
  drawer(c, x) {
    const t = HOUR[x.lang] || HOUR.fr;
    return box(x.w('drawerT'), { x }, c.hero != null ? big(c.hero, x) : null, h('div', { class: 'under' }, h('span', null, c.closed ? x.w('countedOn', { d: x.day(c.closed), h: t(c.at) }) : x.w('shouldHold'))), c.rows.length ? h('div', { class: 'rows' }, c.rows.map((r) => row({ name: x.w('d_' + r.key), val: x.u.m(r.value, r.key !== 'float'), cls: r.value < 0 ? 'less' : null }))) : null);
  },
};
export const SHOP = {
  shop: (c, x) => (KIND[c.kind] ? KIND[c.kind](c, x) : null),
  /* Les retards : combien de fois sur combien de jours, et les minutes en tout. */
  late(c, x) {
    const n = c.rows.reduce((t, r) => t + r.late, 0), min = (v) => (v < 60 ? x.w('minU', { n: x.u.n(v) }) : x.w('hmU', { h: Math.floor(v / 60), m: String(v % 60).padStart(2, '0') }));
    return box(cap(c.title), { x, table: c.rows.map((r) => [r.name, x.u.n(r.late), min(r.minutes)]) }, h('div', { class: 'big' }, x.u.n(n), h('span', { class: 'unit' }, x.w('lateU', { n }))),
      rank(c.rows.slice(0, 12).map((r) => ({ name: r.name, sub: r.absent ? x.w('noClock', { n: r.absent }) : r.job, v: r.late, val: x.w('lateOf', { a: x.u.n(r.late), b: x.u.n(r.planned) }), side: r.minutes ? min(r.minutes) : null, cls: r.late * 3 >= r.planned && r.late > 1 ? 'hot' : null }))));
  },
  /* Les heures au-delà de 44 par semaine : ce qu'il faut ajouter aux salaires. */
  extra(c, x) {
    const H = (v) => x.u.n(v, Number.isInteger(v) ? 0 : 1) + ' h';
    return box(cap(c.title), { x }, c.hero ? big(Math.round(c.hero), x) : null, h('div', { class: 'under' }, h('span', null, x.w(c.hero ? 'extraAdd' : 'extraNoPay'))),
      h('div', { class: 'rows' }, c.rows.slice(0, 12).map((r) => row({ ic: face(r.name), name: r.name, sub: [H(r.hours), r.night ? x.w('ofNight', { h: H(r.night) }) : null, r.rest ? x.w('ofRest', { h: H(r.rest) }) : null].filter(Boolean).join(' \u00b7 '), val: r.amount ? x.u.m(Math.round(r.amount)) : '\u2013' }))));
  },
};
