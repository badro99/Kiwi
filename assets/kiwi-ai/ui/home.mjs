/* Kiwi AI · l'accueil. En trois secondes : comment va la journée, ce qui demande un geste, ce qu'il faut payer. */
import { h, icon, mark, glow } from './dom.mjs';
import { cap } from './parts.mjs';
import { ring } from './charts.mjs';
import { DAYS } from '../core/period.mjs';
import { starters } from '../core/next.mjs';

const IC = { order: { ic: 'local_shipping' }, sizes: { ic: 'checkroom' }, sleeping: { ic: 'inventory_2' }, bills: { ic: 'receipt_long' }, tax: { ic: 'account_balance' }, ceiling: { ic: 'monitoring' }, supplier: { ic: 'trending_up' }, voids: { ic: 'receipt' }, lost: { ic: 'group' }, debts: { ic: 'account_balance_wallet' }, menu: { ic: 'menu_book' }, yesterday: { ic: 'bar_chart' }, goal: { ic: 'flag' }, reminder: { ic: 'notifications' }, month: { ic: 'calendar_month' }, tomorrow: { ic: 'today' }, owed: { ic: 'local_shipping' }, cheque: { ic: 'account_balance' } };
/* Un signal : ce qui se passe, pourquoi ça compte, et le geste. */
export function signalRow(r, x, first) {
  const s = x.signalText(r); if (!s) return null;
  return h('button', { type: 'button', class: ['sig', r.level, first && 'first'], onclick: (e) => (r.ask ? x.run(r.ask.tool, r.ask.args, s.title) : x.done(r, e.currentTarget)) }, h('span', { class: 'ri' }, icon((IC[r.id] || { ic: 'info' }).ic)), h('span', { class: 'st' }, h('b', null, s.title), h('small', null, s.text), h('em', null, s.button, icon('arrow_forward'))));
}
/* Les heures de la journée : en clair, d'habitude ; en vif, aujourd'hui. */
function dayBars(c, x) {
  const top = Math.max(1, ...c.hours.map((p) => Math.max(p.v || 0, p.u || 0))), n = c.hours.length, every = n > 12 ? 2 : 1;
  const tip = h('div', { class: 'tip' }), plot = h('div', { class: 'hb', dir: 'ltr' }, c.hours.map((p, i) => h('div', { class: ['hc', p.v == null && 'later', p.h === c.now && 'now'], style: { '--d': i * 26 + 'ms' } }, h('i', { style: { height: Math.max(p.u ? 2 : 0, p.u / top * 100) + '%' } }), p.v != null ? h('b', { style: { height: Math.max(p.v ? 2 : 0, p.v / top * 100) + '%' } }) : null)), tip);
  const show = (e) => { const r = plot.getBoundingClientRect(), i = Math.max(0, Math.min(n - 1, Math.floor((e.clientX - r.left) / r.width * n))), p = c.hours[i]; tip.replaceChildren(h('b', null, p.v == null ? '\u2248 ' + x.u.m(p.u) : x.u.m(p.v)), h('span', null, `${p.h} h${p.v != null ? ` · ${x.w('usual')} ${x.u.m(p.u)}` : ''}`)); tip.classList.add('on'); const w = tip.offsetWidth / 2, X = (i + 0.5) / n * r.width; tip.style.left = Math.max(w, Math.min(r.width - w, X)) + 'px'; };
  plot.addEventListener('pointermove', show); plot.addEventListener('pointerdown', show); plot.addEventListener('pointerleave', () => tip.classList.remove('on'));
  return h('div', { class: 'day' }, plot, h('div', { class: 'ha', dir: 'ltr' }, c.hours.map((p, i) => h('span', { class: p.h === c.now ? 'now' : null }, i % every === 0 || p.h === c.now ? p.h : ''))), h('div', { class: 'hk' }, h('span', { class: 'k1' }, x.w('todayKey')), h('span', { class: 'k2' }, x.w('usual'))));
}
export const hail = (x, hour) => x.w(hour >= 5 && hour < 18 ? 'hello' : 'evening') + (x.who ? ` ${x.who}` : '');
export function hero(c, x) {
  const d = DAYS[x.lang === 'dj' ? 'ar' : x.lang === 'az' ? 'fr' : x.lang][c.weekday], hi = hail(x, c.now), up = c.change > 0;
  if (c.empty) return h('section', { class: 'hero empty' }, glow(), mark('xl'), h('h1', null, x.who ? x.w('emptyHi', { n: x.who }) : x.w('emptyTitle')), h('p', null, x.w('emptyText')));
  const change = c.change == null ? null : Math.abs(c.change) < 2 ? h('p', { class: 'hd' }, x.w('sameDay', { d })) : h('p', { class: ['hd', up ? 'hup' : 'hdn'] }, h('span', null, icon(up ? 'arrow_upward' : 'arrow_downward'), x.w(up ? 'moreThan' : 'lessThan', { p: x.u.p(Math.abs(c.change)) })), ' ' + x.w('usualDay', { d }));
  return h('section', { class: 'hero' }, glow(), h('div', { class: 'hl' }, h('h1', null, hi), h('div', { class: 'hn' }, h('small', null, x.w('salesToday')), c.tickets ? h('strong', null, x.u.n(c.total), h('span', null, x.cur)) : h('strong', { class: 'none' }, x.w('firstSale'))), c.tickets ? change : c.expected ? h('p', { class: 'hd' }, x.w('expectedToday', { d, m: x.u.m(c.expected.total) })) : null,
    c.tickets ? h('div', { class: 'hs' }, h('div', null, h('b', null, x.u.n(c.tickets)), h('small', null, x.w('ticketsS', { n: c.tickets }))), h('div', null, h('b', null, x.u.n(Math.round(c.avg))), h('small', null, x.w('perTicketS'))), c.expected ? h('div', null, h('b', null, '\u2248 ' + x.u.n(Math.round(c.expected.total / 10) * 10)), h('small', null, x.w('tonight'))) : null) : null), c.hours.length > 1 ? dayBars(c, x) : null);
}
/* La prochaine échéance, en grand ; les suivantes, en ligne. */
export function dueCard(c, x) {
  if (!c.due) return null;
  if (!c.regime) return h('section', { class: 'card due ask0' }, h('span', { class: 'ri' }, icon('account_balance')), h('div', null, h('h3', null, x.w('setTax')), h('p', null, x.w('setTaxText'))), h('button', { type: 'button', class: 'btn solid', onclick: () => x.go('tax') }, x.w('start')));
  if (!c.due.length) return null;
  const a = [...c.due].sort((p, q) => (p.until < q.until ? -1 : p.until > q.until ? 1 : (q.amount || 0) - (p.amount || 0))), r = a[0], n = Math.max(0, Math.round((Date.parse(r.until) - Date.parse(c.today)) / 864e5));
  return h('section', { class: 'card due' }, h('header', null, h('h3', null, x.w('nextTax')), h('button', { type: 'button', class: 'link', onclick: () => x.go('tax') }, x.w('allDates'), icon('chevron_right'))),
    h('button', { type: 'button', class: 'dmain', onclick: () => x.go('tax', r) }, ring(1 - Math.min(n, 30) / 30, h('b', null, n || '!'), h('small', null, n ? x.w('daysLeftBig', { n }) : x.w('dueToday'))), h('span', { class: 'st' }, h('small', null, `${x.u.name('due', r.kind)} · ${r.period || ''}`), h('strong', null, r.amount ? x.u.m(Math.round(r.amount)) : ''), h('em', null, x.w('payBefore', { d: x.u.d(r.until) })))),
    a.length > 1 ? h('div', { class: 'dnext' }, a.slice(1, 3).map((q) => h('button', { type: 'button', onclick: () => x.go('tax', q) }, h('span', null, x.u.name('due', q.kind)), h('b', null, q.amount ? x.u.m(Math.round(q.amount)) : ''), h('small', null, x.u.d(q.until))))) : null);
}
function tiles(c, x) {
  const L = c.tiles.map((t) => { const pct = t.change_pct, name = x.w({ yesterday: 'yesterdayT', month: 'monthT', tomorrow: 'tomorrowT', goal: 'goalT' }[t.id]), v = t.id === 'goal' ? x.u.p(t.pct) : (t.id === 'tomorrow' ? '\u2248 ' : '') + x.u.n(Math.round(t.total)); return h('button', { type: 'button', onclick: () => t.ask && x.run(t.ask.tool, t.ask.args, name) }, h('small', null, name), h('b', null, v), pct != null ? h('span', { class: ['delta', Math.abs(pct) < 1 ? 'flat' : pct > 0 ? 'up' : 'down'] }, Math.abs(pct) < 1 ? null : icon(pct > 0 ? 'arrow_upward' : 'arrow_downward'), x.u.p(Math.abs(pct))) : t.id === 'goal' || t.hi > 0 ? h('span', { class: 'delta flat' }, t.id === 'goal' ? x.u.m(t.goal) : `${x.u.n(t.lo)} \u2013 ${x.u.n(t.hi)}`) : null); });
  return L.length ? h('div', { class: 'tiles' }, L.slice(0, 3)) : null;
}
/* Le premier jour : quatre gestes, le premier en avant. Un geste fait se coche et descend. */
const BEGIN = [
  { id: 'goods', ic: 'sell', page: 'menu', go: (x) => x.openPage('menu'), t: (x) => x.w('bgGoods'), d: (x, c) => x.w(c.kitchen ? 'bgMenu' : 'bgList'), b: (x) => x.w('bgOpen') },
  { id: 'tax', ic: 'account_balance', go: (x) => x.go('tax'), t: (x) => x.w('setTax'), d: (x) => x.w('setTaxText'), b: (x) => x.w('start') },
  { id: 'bill', ic: 'photo_camera', go: (x) => x.pick(), t: (x) => x.w('bgBill'), d: (x) => x.w('bgBillText'), b: (x) => x.w('bgSnap') },
  { id: 'team', ic: 'group', page: 'team', go: (x) => x.openPage('team'), t: (x) => x.w('bgTeam'), d: (x) => x.w('bgTeamText'), b: (x) => x.w('bgOpen') },
];
function begin(c, x) {
  const ok = c.begin || {}, L = BEGIN.filter((k) => !k.page || (x.host && x.host.page)), left = L.filter((k) => !ok[k.id]), done = L.filter((k) => ok[k.id]); if (!left.length) return null;
  return h('section', { class: 'look' }, h('h2', null, x.w('begin'), h('span', null, `${x.u.n(done.length)}/${x.u.n(L.length)}`)), h('div', { class: 'card list' },
    left.map((k, i) => h('button', { type: 'button', class: ['sig', !i && 'first'], onclick: () => k.go(x) }, h('span', { class: 'ri' }, icon(k.ic)), h('span', { class: 'st' }, h('b', null, k.t(x)), h('small', null, k.d(x, c)), h('em', null, k.b(x), icon('arrow_forward'))))),
    done.map((k) => h('div', { class: 'sig did' }, h('span', { class: 'ri' }, icon('check')), h('span', { class: 'st' }, h('b', null, k.t(x)), h('small', null, x.w('bgDone')))))));
}
export function homeView(c, x) {
  const L = (c.rows || []).filter((r) => r.id !== 'yesterday' || r.level !== 'good');
  /* Deux colonnes et peu de choses à regarder : les questions prennent la place vide, à gauche. Sinon, et sur un téléphone, elles ferment la page. */
  const asks = h('section', { class: 'asks' }, h('h2', null, x.w('askTitle')), h('div', null, starters(c, x.lang).map((s) => h('button', { type: 'button', onclick: () => x.run(s.name, s.args, s.label) }, icon(s.icon), h('span', null, s.label))))), left = !c.empty && L.length < 4 && matchMedia('(min-width: 720px)').matches;
  return h('div', { class: 'home' }, c.empty ? null : h('h1', { class: 'title' }, hail(x, c.now)), hero(c, x), h('div', { class: 'cols' },
    h('div', { class: 'colA' }, c.empty ? begin(c, x) : h('section', { class: 'look' }, h('h2', null, x.w('toLook'), L.length ? h('span', null, L.length) : null), L.length ? h('div', { class: 'card list' }, L.map((r, i) => signalRow(r, x, i === 0 && r.level === 'act'))) : h('div', { class: 'card calm' }, icon('check_circle'), x.w('allGood'))), left ? asks : null),
    h('div', { class: 'colB' }, c.empty && !c.regime ? null : dueCard(c, x), c.empty ? null : tiles(c, x), left ? null : asks)));
}
export { cap };
