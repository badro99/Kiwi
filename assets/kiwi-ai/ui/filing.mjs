/* Kiwi AI · avant de déposer, puis « c'est déposé ».
 *
 * La liste dit d'abord ce qui cloche, avec de quoi y répondre sur place ; ce qui va bien tient sur une ligne.
 * Le bouton ne dépose rien : Kiwi note que c'est fait (op « filed », functions/api/agent/save.js), ne le
 * rappelle plus, et reporte le crédit de TVA. Un doigt suffit pour revenir en arrière. */
import { h, icon } from './dom.mjs';
import { act } from './act.mjs';

/* Une question de l'entretien, posée depuis la fiche ; la réponse donnée, on revient à la même échéance. */
const ask = (at, c, x) => [x.w('answerIt'), () => x.go('tax', { ask: at, id: c.id })];
const CHECK = {
  rate: (k, c, x) => [x.w('k_rate'), ...ask('vatRate', c, x)],
  finished: (k, c, x) => [x.w(k.ok ? 'k_finished' : 'k_running', { d: x.u.d(k.day) })],
  since: (k, c, x) => [x.w('k_since', { d: x.u.dy(k.day) })],
  days: (k, c, x) => [k.ok ? x.w('k_days', { n: x.u.n(k.sold) }) : x.w('k_quiet', { n: x.u.n(k.n), d: x.u.list(k.days.map((d) => x.u.d(d))) + (k.n > k.days.length ? '…' : '') }).replace('….', '…')],
  bills: (k, c, x) => (k.ok ? (k.n ? [x.w('k_bills', { n: x.u.n(k.n) })] : null) : [x.w('k_billsOut', { n: x.u.n((c.refused || []).filter((b) => b.fix).length || k.refused) })]),
  ice: (k, c, x) => [x.w('k_ice', { a: x.u.list(k.names) })],
  credit: (k, c, x) => (k.ok ? [k.amount > 0 ? x.w('k_credit', { m: x.u.e(k.amount) }) : x.w('k_noCredit')] : [x.w('k_creditAsk'), ...ask('vatCredit', c, x)]),
  moved: (k, c, x) => { const say = (v, credit) => (credit ? x.w('ofCredit', { m: x.u.e(v) }) : x.u.e(v)); return [x.w('k_moved', { a: say(k.was, k.wasCredit), b: say(k.now, k.credit) })]; },
  costs: (k, c, x) => [x.w('k_costs', { a: x.u.list(k.gaps.map((g) => x.w('g_' + g))) }), ...(x.host && x.host.page ? [x.w('fillIt'), () => x.openPage(k.gaps[0] === 'goods' ? 'menu' : k.gaps[0] === 'salaries' ? 'team' : 'charges')] : [])],
  family: (k, c, x) => [x.w('k_family', { m: x.u.m(k.each) }), ...ask('dependents', c, x)],
  cash: (k, c, x) => [x.w('k_cash', { m: x.u.m(Math.round(k.amount)) })],
  cap: (k, c, x) => [x.w(k.ok ? 'k_cap' : 'k_capOver', { m: x.u.m(k.cap) })],
  nohours: (k, c, x) => [x.w('k_nohours', { a: x.u.list(k.names) }), ...(x.host && x.host.page ? [x.w('openTeam'), () => x.openPage('team')] : [])],
  nopay: (k, c, x) => (k.ok ? [x.w('k_pay')] : [x.w('k_nopay', { a: x.u.list(k.names) }), ...(x.host && x.host.page ? [x.w('openTeam'), () => x.openPage('team')] : [])]),
};
/* « avant le 30 novembre · 6 jours ». */
export const before = (date, x, today) => { if (!date) return null; const n = Math.round((Date.parse(date) - Date.parse(today || x.today)) / 864e5); return h('span', { class: ['when', n <= 10 && 'soon'] }, icon('schedule'), x.w('payBefore', { d: n > 100 ? x.u.dy(date) : x.u.d(date) }), n === 0 ? ' · ' + x.w('dueToday') : n > 0 && n < 100 ? ' · ' + x.w('inDays', { n: x.u.n(n) }) : ''); };
/* Déposée, une fiche ne presse plus : la date limite et la liste d'avant le dépôt s'effacent, sauf ce qui a bougé depuis (filing.css). */
const done = (c) => (c.state ? c.state.s === 'done' : !!c.filed);
export const dressed = (c) => 'tax' + (done(c) ? ' isfiled' : '');
/* La période court encore : il n'y a rien à déposer aujourd'hui. */
export const running = (c) => !!c.live || (c.checks || []).some((k) => k.id === 'finished' && !k.ok);
const read = (c, x) => (c.checks || []).map((k) => ({ id: k.id, ok: k.ok, say: CHECK[k.id] && CHECK[k.id](k, c, x) })).filter((k) => k.say);
/* « Prêt à déposer », combien de points restent, ou « Déposée ». */
export function verdict(c, x) {
  if (running(c)) return h('span', { class: 'live' }, x.w('soFar')); if (done(c)) return h('span', { class: 'ver' }, icon('check_circle'), x.w('done'));
  const L = read(c, x), n = L.filter((k) => !k.ok).length; return L.length ? h('span', { class: n ? 'ver see' : 'ver' }, icon(n ? 'info' : 'check'), n ? x.w('toSee', { n: x.u.n(n) }) : x.w('ready')) : null;
}
export function checks(c, x) {
  const L = read(c, x), bad = L.filter((k) => !k.ok), fine = L.filter((k) => k.ok); if (!L.length) return null;
  return h('div', { class: ['part cks', bad.some((k) => k.id === 'moved') && 'moved'] }, h('h4', null, x.w('checkTitle')), bad.map(({ id, say: [text, label, go] }) => h('div', { class: ['ck', id === 'finished' && 'soft', id === 'moved' && 'moved'] }, icon(id === 'finished' ? 'schedule' : 'info'), h('span', null, text), go ? h('button', { type: 'button', class: 'undo', onclick: go }, label) : null)), fine.length ? h('div', { class: 'ck ok' }, icon('check'), h('span', null, fine.map((k) => k.say[0]).join(' · '))) : null);
}
/* o : { id, amount, credit, label, filed, bills }. `bills` : la marque des factures comptées, pour que la suivante ne les reprenne pas (core/vat-bills.mjs). L'état d'une fiche à deux boutons (CNSS, impôt retenu) se garde à part. */
export function filed(c, x, o) {
  if (!o.id || running(c)) return null; const slot = o.slot ? (c[o.slot] = c[o.slot] || {}) : c; if (!slot.state && o.filed) slot.state = { s: 'done', at: o.filed.at };
  const send = async (off) => { const s = await x.save({ op: 'filed', id: o.id, ...(off ? { off: true } : { amount: o.amount || 0, credit: o.credit || 0, ...(o.bills != null ? { bills: o.bills } : {}) }) }); return s.ok ? { s: 'done', at: Date.now() } : { s: s.error === 'offline' ? 'offline' : s.status === 403 ? 'right' : s.error === 'full' ? 'full' : 'failed' }; };
  /* L'état change sous le doigt : l'en-tête suit. */
  const dress = () => { const card = el.closest('.card'); if (!card || o.slot) return; card.classList.toggle('isfiled', done(c)); const old = card.querySelector('header .ver'), now = verdict(c, x); if (old && now) old.replaceWith(now); else if (old) old.remove(); else if (now) card.querySelector('header h3').after(now); };
  const el = act(slot, x, { quiet: true, plain: true, label: x.w(o.label || 'filedBtn'), kind: 'soft', done: (st) => `${x.w('filedOn', { d: x.u.d(new Date(st.at || Date.now()).toISOString().slice(0, 10)) })}\n${x.w('filedHere')}`, run: () => send(false), undo: () => send(true), onstate: () => { dress(); if (x.refiled) x.refiled(o.id); } }); return el;
}
