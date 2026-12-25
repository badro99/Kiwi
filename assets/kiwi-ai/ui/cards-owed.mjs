/* Kiwi AI · l'argent à payer : ce qu'on doit aux fournisseurs, les chèques, « assez pour tout payer ? », et le paiement qu'on
 * valide. Les calculs sont ceux du serveur (core/tight.mjs, core/settle.mjs), refaits ici pendant qu'on touche à la fiche. */
import { h, icon } from './dom.mjs';
import { line } from './charts.mjs';
import { big, box, btn, exact, initials, retell, row } from './parts.mjs';
import { act, said, sent } from './act.mjs';
import { tight } from '../core/tight.mjs';
import { settle } from '../core/settle.mjs';

const cents = (t) => { const v = Number(String(t).replace(/[\s\u202f\u00a0]/g, '').replace(',', '.')); return Number.isFinite(v) && v >= 0 ? Math.round(v * 100) : NaN; }, c2 = (v) => Math.round(v * 100);
const face = (n) => h('span', { class: 'ini' }, initials(n)), late = (t) => h('span', { class: 'down' }, t), dots = (...a) => a.filter(Boolean).flatMap((k, i) => (i ? [' · ', k] : [k])), plain = (v, x) => (v ? (v % 100 ? (v / 100).toFixed(2) : String(v / 100)).replace('.', x.lang === 'en' ? '.' : ',') : '');
/* « 12 autres » : une longue liste s'ouvre d'un doigt. */
const few = (L, x, n = 6) => { const el = h('div', { class: 'rows' }, L.slice(0, n)); if (L.length > n) { const b = h('button', { type: 'button', class: 'rest', onclick: () => { b.remove(); L.slice(n).forEach((k) => el.append(k)); } }, x.w('moreRows', { n: L.length - n }), icon('expand_more')); el.append(b); } return el; };

/* ── ce qu'on doit ── */
function owed(c, x) {
  const chip = c.late ? h('span', { class: 'delta down' }, icon('schedule'), x.w('lateM', { m: x.u.m(c.late) })) : null;
  if (!c.one) return box(c.until ? x.w('oweByT', { d: x.u.d(c.until) }) : x.w('oweT'), { x }, big(c.total, x), h('div', { class: 'under' }, chip, h('span', null, x.w('oweTo', { n: c.rows.length }))),
    few(c.rows.map((r) => row({ ic: face(r.name), name: r.name, sub: r.late ? late(r.late < r.owes ? x.w('lateM', { m: x.u.m(r.late) }) : x.w('lateD', { n: r.late_days })) : r.due ? x.w('payBefore', { d: x.u.d(r.due) }) : x.w('since', { d: x.u.d(r.since) }), val: x.u.m(r.owes), end: icon('chevron_right', 'flip'), onclick: () => x.run('owed', { supplier: r.name }, r.name) })), x));
  const kind = (r) => (r.ref ? `${x.w('k_bill')} ${r.ref}` : x.w(['purchase', 'bill', 'opening', 'cheque-rejected'].includes(r.kind) ? 'k_' + r.kind : 'k_other'));
  return box(c.one, { x }, big(c.total, x), chip ? h('div', { class: 'under' }, chip) : null, few(c.rows.map((r) => row({ name: kind(r), sub: dots(x.u.d(r.date), r.late ? late(x.w('lateD', { n: r.late })) : r.due ? x.w('payBefore', { d: x.u.d(r.due) }) : r.days ? x.w('agoD', { n: r.days }) : x.w('dueToday')), val: x.u.m(r.left), side: r.left < r.total ? x.w('ofTotal', { m: x.u.m(r.total) }) : null })), x, 5),
    x.owner() ? btn(x.w('iPaid'), { kind: 'solid', ic: 'check', onclick: () => x.run('change', { kind: 'pay', supplier: c.one }, x.w('iPaidWho', { a: c.one })) }) : null);
}

/* ── les chèques ── */
function cheques(c, x) {
  const list = (key, L, v) => (L.length ? h('div', { class: 'part' }, h('h4', { class: 'split' }, h('span', { class: key === 'chqBad' ? 'down' : null }, x.w(key)), h('b', null, x.u.m(v))), few(L.map((r) => row({ name: r.name, sub: dots(r.date_passed && !r.bad && !r.at_the_bank ? late(`${x.u.d(r.date)}, ${x.w('chqLate')}`) : x.u.d(r.date), r.number ? x.w('chqNo', { n: r.number }) : '', r.at_the_bank ? x.w('chqAtBank') : '', r.bad && r.given ? x.w('chqYours') : ''), val: x.u.m(r.amount) })), x, 4)) : null);
  return box(c.of || x.w('chqT'), { x }, list('chqBad', c.bad, c.sums.bad), list('chqGiven', c.given, c.sums.given), list('chqGot', c.got, c.sums.got), x.host && x.host.page ? btn(x.w('openChq'), { ic: 'arrow_forward', onclick: () => x.openPage('nav-cheques') }) : null);
}

/* ── assez pour tout payer ? ── Une ligne déjà payée s'enlève, le champ dit ce qu'on a : tout se recompte sous le doigt. */
const FEW = 5;
function cash(c, x) {
  const off = new Set(c.off || []), head = h('div', { class: 'tally' }), plot = h('div'), sum = h('div', { class: 'sum' }), list = h('div', { class: 'rows picks' }), name = (r) => (r.who ? r.what : x.owed(r)), day = (d) => (d <= x.today ? x.w('dueToday') : x.u.d(d)); let all = c.rows.length <= FEW + 2;
  const field = h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', dir: 'ltr', value: c.have != null ? plain(c2(c.have), x) : '', placeholder: '0', oninput: () => { const v = cents(field.value); c.have = field.value.trim() && v >= 0 ? v / 100 : null; draw(); }, onchange: () => x.keep(), onkeydown: (e) => { if (e.key === 'Enter') field.blur(); } });
  const lines = () => list.replaceChildren(...c.rows.slice(0, all ? undefined : FEW).map((r, i) => { const out = off.has(i), el = row({ ic: h('i', { class: 'tick' }, icon('check')), name: name(r), sub: r.late ? late(x.w('lateD', { n: r.late })) : r.no_date ? x.w('noDate') : dots(r.who === 'cheque' ? x.w('byChq') : '', day(r.date), r.about ? x.w('aboutS') : ''), val: x.u.m(r.amount), cls: out ? 'off' : null, onclick: () => { if (out) off.delete(i); else off.add(i); c.off = [...off]; lines(); draw(); x.keep(); } }); el.setAttribute('role', 'checkbox'); el.setAttribute('aria-checked', String(!out)); return el; }),
    ...(all ? [] : [h('button', { type: 'button', class: 'rest', onclick: () => { all = true; lines(); } }, x.w('moreRows', { n: c.rows.length - FEW }), icon('expand_more'))]));
  function draw() {
    const rows = c.rows.filter((_, i) => !off.has(i)), B = tight(c.flow, rows, c.have || 0), total = rows.reduce((t, r) => t + c2(r.amount), 0) / 100, know = c.have != null, gap = B.low < 0 ? Math.ceil(-B.low / 100) * 100 : 0;
    const [v, text, cls] = know ? (B.low < 0 ? [-B.low, x.w('shortOn', { d: x.u.d(B.day) }), 'neg'] : [B.end, x.w('leftOn', { d: x.u.d(c.until) })]) : gap ? [gap, x.w('needToday')] : [B.end, x.w('onTop')];
    head.replaceChildren(big(Math.round(v), x, cls), h('div', { class: 'under' }, h('span', null, text)), ...(know && B.low >= 0 && B.low < B.end - 1 && B.day !== c.until ? [h('div', { class: 'note' }, icon('info'), h('span', null, x.w('tightOn', { d: x.u.d(B.day), m: x.u.m(Math.round(B.low)) })))] : []));
    plot.replaceChildren(...(know && B.line.length > 2 ? [line(B.line.map((p) => ({ v: p.v, l: String(+p.d.slice(8)), t: x.u.d(p.d) })), { fmt: (z) => x.u.m(Math.round(z)), zero: true })] : []));
    const S = [c.inn != null ? [x.w('sumSales'), c.inn - c.buy, 1] : null, c.back ? [x.w('sumChq'), c.back, 1] : null, [x.w('toPay'), total, -1]].filter(Boolean); sum.replaceChildren(...S.map(([n, z, s]) => h('div', null, h('i', null, s > 0 ? '+' : '\u2212'), h('span', null, n), h('b', null, x.u.m(Math.round(z))))));
  }
  lines(); draw();
  return box(x.w('cashUntil', { d: x.u.d(c.until) }), { x }, head, h('label', { class: 'fld have' }, h('span', null, x.w('haveAsk')), h('span', { class: 'unitin' }, field, h('i', null, x.cur))), plot, sum, c.inn == null ? h('p', { class: 'fine' }, x.w('noSalesYet')) : null, c.rows.length ? h('div', { class: 'part' }, h('h4', null, x.w('payList')), h('p', { class: 'fine' }, x.w('offHint')), list) : null);
}

/* ── payer un fournisseur ── Le montant, ce qu'il règle, comment. Le chèque garde sa date : Kiwi le suit jusqu'au débit. */
const WAYS = ['cash', 'card', 'transfer', 'cheque'];
export function pay(c, x) {
  const r = c.row, debts = c.open.map((d) => ({ ...d, cents: c2(d.left) })), at = new Map(debts.map((d) => [d.id, d])), was = c2(c.owed), w = x.w, done = () => !!c.state && c.state.s === 'done'; let open = !(r.amountCents > 0), A = null, el = null;
  const paper = h('div', { class: 'paper' }), part = h('div', { class: 'part' }), notes = h('div', { class: 'tally' }), hint = h('p', { class: 'fine hint', role: 'alert' }), input = (v, a = {}) => h('input', { type: 'text', value: v, autocomplete: 'off', ...a }), fld = (label, el, cls, small) => h('label', { class: ['fld', cls] }, h('span', null, label), el, small || null), says = (d) => (d ? x.u.cap(x.u.wd(d)) + ' ' + x.u.d(d) : '');
  const amount = input(plain(r.amountCents, x), { inputmode: 'decimal', dir: 'ltr', oninput: () => { r.amountCents = cents(amount.value); draw(); } }), dayIn = h('small', { class: 'fine' }), date = h('input', { type: 'date', value: r.date, max: x.today, oninput: () => { r.date = date.value; draw(); } }), form = h('div', { class: 'spend few' }, fld(`${w('total')} (${x.cur})`, amount, 'lead'), fld(w('dateIs'), date, null, dayIn));
  const dueIn = h('small', { class: 'fine' }), due = h('input', { type: 'date', oninput: () => { r.cheque.date = due.value; draw(); } }), number = input('', { inputmode: 'numeric', dir: 'ltr', maxlength: 40, placeholder: w('ifAny'), oninput: () => { r.cheque.number = number.value.trim(); } }), paperCheque = h('div', { class: 'spend' }, fld(w('chqDate'), due, null, dueIn), fld(w('chqNumber'), number), h('p', { class: 'fine wide' }, w('chqFollow')));
  const ways = h('div', { class: 'ways', role: 'radiogroup', 'aria-label': w('howPay') }, h('span', null, w('howPay')), h('div', null, WAYS.map((k) => h('button', { type: 'button', role: 'radio', 'data-k': k, onclick: () => { r.method = k; if (k === 'cheque') r.cheque = r.cheque || { date: r.date || x.today, number: '' }; draw(); } }, x.u.name('pay', k)))));
  const fix = h('button', { type: 'button', class: 'quiet', onclick: () => { open = true; draw(); amount.focus(); } }, w('fixIt')), fresh = c.all || r.bill ? null : h('button', { type: 'button', class: 'quiet', onclick: () => x.run('change', { kind: 'expense', new_bill: true, amount: r.amountCents / 100, supplier: r.supplier, method: r.method || undefined, date: r.date }, w('newBuy')) }, w('newBuy'));
  const bad = () => (!(r.amountCents > 0) ? 'needAmount' : !r.date || r.date > x.today ? 'needDate' : !r.method ? 'needMethod' : r.method === 'cheque' && !r.cheque.date ? 'needDate' : null), left = () => Math.max(0, was - r.amountCents) / 100;
  function draw() {
    const end = done(), b = end ? null : bad(), { parts, rest } = settle(debts, r.amountCents > 0 ? r.amountCents : 0, r.bill), post = r.method === 'cheque' && r.cheque && r.cheque.date > r.date;
    paper.hidden = open && !end; form.hidden = !open || end; ways.hidden = end; ways.querySelectorAll('button').forEach((k) => { const on = k.dataset.k === r.method; k.setAttribute('aria-checked', String(on)); k.classList.toggle('on', on); }); paperCheque.hidden = r.method !== 'cheque' || end; if (r.cheque && due.value !== r.cheque.date) due.value = r.cheque.date; if (r.cheque && !number.value) number.value = r.cheque.number || '';
    paper.replaceChildren(exact(r.amountCents / 100, x), h('b', null, h('bdi', null, r.supplier)), h('p', null, [r.date ? x.u.d(r.date) : '', end ? x.u.name('pay', r.method) + (post ? ', ' + x.u.d(r.cheque.date) : '') : ''].filter(Boolean).join(' · ')));
    dayIn.textContent = says(r.date); dueIn.textContent = r.cheque ? says(r.cheque.date) : '';
    part.hidden = !parts.length; part.replaceChildren(h('h4', null, w('settles')), few(parts.map((p) => { const d = at.get(p.id); return row({ name: d.ref ? `${w('k_bill')} ${d.ref}` : w(['purchase', 'bill', 'opening', 'cheque-rejected'].includes(d.kind) ? 'k_' + d.kind : 'k_other'), sub: x.u.d(d.date), val: x.u.mx(p.cents / 100), side: p.cents < c2(d.total) ? w('ofTotal', { m: x.u.mx(d.total) }) : null }); }), x, 4));
    const vat = parts.reduce((t, p) => { const d = at.get(p.id); return t + (d.vat ? Math.round(c2(d.vat) * p.cents / d.cents) : 0); }, 0), say = (ic, t, cls) => h('div', { class: ['vline', cls] }, icon(ic), h('span', null, t)), cashy = r.method === 'cash' && r.amountCents > 500000 && c.real !== false;
    notes.replaceChildren(...(end || b === 'needAmount' ? [] : [vat && !cashy ? say('verified', w('vWin', { m: x.u.mx(vat / 100) }), 'win') : null, rest > 0 ? say('info', w('overPay', { m: x.u.mx(rest / 100) })) : h('p', { class: 'fine' }, left() ? w('leftOwed', { m: x.u.mx(left()) }) : w('clears')), cashy ? h('div', { class: 'note warn' }, icon('warning'), h('span', null, w('cashRule'))) : null].filter(Boolean)));
    hint.textContent = b ? w(b) : ''; hint.hidden = !b || b === 'needMethod'; fix.hidden = end || open; if (fresh) fresh.hidden = end; if (A) A.hidden = !!b;
    if (el && !end && b !== 'needAmount') retell(el, c, String(r.amountCents), w('payNow', { m: x.u.mx(r.amountCents / 100), a: r.supplier }) + ' ' + (left() ? w('leftOwed', { m: x.u.mx(left()) }) : rest > 0 ? w('overPay', { m: x.u.mx(rest / 100) }) : w('clears')));
  }
  if (!c.key) c.key = 'kpay_' + c.id + Math.random().toString(36).slice(2, 7);
  A = act(c, x, { label: w('savePay'), done: () => (left() ? w('payDoneLeft', { m: x.u.mx(left()), a: r.supplier }) : w('payDoneAll', { a: r.supplier })), run: async () => said(await x.save({ op: 'pay', id: c.key, supplierId: r.supplierId, amountCents: r.amountCents, date: r.date, method: r.method, ...(r.bill ? { bill: r.bill } : {}), ...(r.method === 'cheque' ? { cheque: r.cheque } : {}) })), undo: () => sent(x, { op: 'pay', id: c.key, off: true }), onstate: () => { open = false; draw(); } });
  el = box(w('payT'), { x, cls: 'propose' }, paper, form, part, ways, paperCheque, notes, hint, h('div', { class: 'do' }, A, h('div', { class: 'quiets' }, fix, fresh))); draw(); return el;
}
export const OWED = { owed, cheques, cash };
