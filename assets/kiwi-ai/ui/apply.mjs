/* Kiwi AI · appliquer. Rien ne change avant le bouton ; après, Kiwi relit le serveur avant de dire que
 * c'est fait, et un doigt suffit pour revenir en arrière.
 *
 * Un prix s'écrit par les fonctions du tableau de bord (x.host, assets/kiwi-ai/host.js) : elles seules savent
 * publier la carte et le catalogue. Le reste passe par /api/agent/save. Une fiche garde son état (c.state) :
 * rouvrir la conversation demain montre « c'est fait », pas un second bouton. */
import { h, icon } from './dom.mjs';
import { box, evenNote, exact, gain, row } from './parts.mjs';
import { breakEven } from '../core/even.mjs';
import { act, said, sent } from './act.mjs';
import { expense } from './expense.mjs';
import { pay } from './cards-owed.mjs';

const WAITS = [700, 1100, 1800, 3000, 5000, 9000], LATER = [20000, 45000];
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms)), same = (a, b) => (typeof a === 'boolean' || typeof b === 'boolean' ? a === b : Math.abs(a - b) < 0.005);
const back = (rows) => rows.map((r) => ({ ...r, from: r.to, to: r.from }));

/* Ce que la caisse a maintenant pour ces articles. */
async function read(x, kind, rows) { const [n] = await x.call([{ name: 'now', args: { ids: rows.map((r) => r.id) } }]); return n.card ? new Map(n.card.rows.map((r) => [r.id, kind === 'avail' ? r.on : r.price])) : { ask: n.ask }; }
/* Des prix, ou des articles retirés : relire, écrire ce qui n'a pas bougé entre-temps, relire encore. */
export async function change(x, kind, rows, on = () => {}) {
  const at = await read(x, kind, rows); if (at.ask) return { s: at.ask === 'offline' ? 'offline' : at.ask === 'owner-only' ? 'right' : 'failed' };
  const todo = rows.filter((r) => at.has(r.id) && same(at.get(r.id), r.from)), there = rows.filter((r) => at.has(r.id) && !todo.includes(r) && same(at.get(r.id), r.to)), moved = rows.filter((r) => !todo.includes(r) && !there.includes(r)).map((r) => ({ id: r.id, name: r.name, now: at.has(r.id) ? at.get(r.id) : null }));
  const keep = (L) => L.map((r) => ({ id: r.id, name: r.name, src: r.src, from: r.from, to: r.to })), out = { rows: keep([...todo, ...there]), moved }; if (!out.rows.length) return { s: 'stale', moved }; if (!todo.length) return { s: 'done', ...out };
  if (!x.host || !x.host.save) return { s: 'nohost' };
  try { await x.host.save(kind, keep(todo)); } catch (e) { return { s: ['right', 'offline', 'nohost'].includes(e && e.code) ? e.code : 'failed' }; }
  on('wait'); const ok = async () => { const z = await read(x, kind, todo); return !z.ask && todo.every((r) => same(z.get(r.id), r.to)); };
  const k = x.pace || 1; for (const ms of WAITS) { await sleep(ms * k); if (await ok()) return { s: 'done', ...out }; }
  return { s: 'late', ...out, later: (async () => { for (const ms of LATER) { await sleep(ms * k); if (await ok()) return true; } return false; })() };
}


/* Une liste de changements : chaque ligne s'enlève d'un doigt. */
const FEW = 5;
function picks(c, x, rows, sub, val, onpick) {
  const off = new Set(c.off || []), list = h('div', { class: 'rows picks' }), one = rows.length === 1, still = () => !c.state || c.state.s === 'undone'; let all = rows.length <= FEW + 2;
  const draw = () => list.replaceChildren(...(all ? rows : rows.slice(0, FEW)).map((r) => {
    const out = off.has(r.id), el = row({ ic: one ? null : h('i', { class: 'tick' }, icon('check')), name: r.name, sub: sub(r), val: val(r), cls: out ? 'off' : null, onclick: one ? null : () => { if (!still()) return; if (out) off.delete(r.id); else off.add(r.id); c.off = [...off]; draw(); onpick(); } });
    if (!one) { el.setAttribute('role', 'checkbox'); el.setAttribute('aria-checked', String(!out)); if (!still()) el.disabled = true; } return el;
  }), ...(all ? [] : [h('button', { type: 'button', class: 'rest', onclick: () => { all = true; draw(); } }, x.w('moreRows', { n: rows.length - FEW }), icon('expand_more'))]));
  draw(); return { list, draw, chosen: () => rows.filter((r) => !off.has(r.id)) };
}
export const chg = (r, x) => h('span', { class: 'chg' }, h('s', null, x.u.nx(r.from)), ' ', x.u.mx(r.to));
export const undoOf = (kind, x) => (st, on) => change(x, kind, back(st.rows || []), on);
/* Plusieurs prix d'un coup. Avec `head`, le total du mois suit ce qui est coché. */
export function priceList(c, x, { rows, sub, note, undoLabel, again, head }) {
  const total = h('div', { class: 'tally' }), even = h('div', { class: 'tally' }), P = picks(c, x, rows, sub, (r) => chg(r, x), () => { A.redraw(); sum(); });
  function sum() { const L = P.chosen(), v = L.reduce((t, r) => t + (r.effect || 0), 0); const e = head && breakEven(L); total.replaceChildren(...(!head || !L.length ? [] : L.some((r) => r.q > 0) ? [gain(v, x), h('div', { class: 'under' }, x.w('perMonthSame'))] : [h('div', { class: 'big' }, x.u.n(L.length), h('span', { class: 'unit' }, x.w('itemsU', { n: L.length }))), h('div', { class: 'under' }, x.w('noneSold'))])); even.replaceChildren(...(e ? [evenNote(e.up, e.pct, x)] : [])); A.hidden = !L.length; }
  const A = act(c, x, { label: () => x.w('putPrices', { n: P.chosen().length }), run: (on) => change(x, 'price', P.chosen(), on), undo: undoOf('price', x), done: 'onTill', undoLabel, again, onstate: () => P.draw() }); sum();
  return [head ? total : null, P.list, head ? even : null, note || null, A];
}

const K = {
  price(c, x) {
    const again = () => x.redo(c), low = c.rows.filter((r) => r.margin_left != null && r.margin_left <= 0), many = c.rows.length > 1, title = c.because ? x.w('becauseOf', { a: c.because.ingredient }) : c.promo ? x.w('promoIs', { p: x.u.p(c.promo) }) : c.category || (many ? x.w('newPrices') : c.rows[0].name), undoLabel = c.promo ? 'oldPrices' : undefined;
    const extra = [low.length ? h('div', { class: 'note warn' }, icon('warning'), h('span', null, low.length === 1 && low[0].cost != null ? x.w('lossOne', { a: low[0].name, m: x.u.mx(low[0].cost) }) : x.w('lossMany', { a: x.u.some(low.map((r) => r.name), 3, (n) => x.w('andMore', { n })) }))) : null, c.promo ? h('p', { class: 'fine' }, x.w('promoNote')) : null, c.same ? h('p', { class: 'fine' }, x.w('sameNote', { n: c.same })) : null];
    if (many) return box(title, { x, cls: 'propose' }, ...priceList(c, x, { rows: c.rows, head: true, sub: (r) => { if (r.margin_after == null) return null; const a = Math.round(r.margin_before), b = Math.round(r.margin_after); return x.w(a === b ? 'marginAt' : 'marginTo', { a: x.u.p(a), b: x.u.p(b) }); }, note: extra, undoLabel, again }));
    const r = c.rows[0], e = breakEven(c.rows);
    return box(title, { x, cls: 'propose' }, c.promo || c.because ? h('b', { class: 'mid' }, r.name) : null, h('div', { class: 'simtop' }, exact(r.to, x), h('span', { class: 'was' }, x.u.mx(r.from))),
      h('div', { class: 'facts' }, r.margin_after != null ? h('div', null, h('b', null, x.u.p(r.margin_after)), h('small', null, x.w('margin'))) : null, r.effect != null ? h('div', null, h('b', { class: r.effect >= 0 ? 'up' : 'down' }, x.u.m(r.effect, true)), h('small', null, x.w('perMonthSame'))) : null, r.q != null ? h('div', null, h('b', null, x.u.n(r.q)), h('small', null, x.w('sold30'))) : null), e ? evenNote(e.up, e.pct, x) : null, extra,
      act(c, x, { label: x.w('applyPrice'), run: (on) => change(x, 'price', c.rows, on), undo: undoOf('price', x), done: 'onTill', undoLabel, again }));
  },
  avail(c, x) {
    const P = picks(c, x, c.rows, () => null, () => null, () => { A.redraw(); A.hidden = !P.chosen().length; }), n = () => P.chosen().length;
    const A = act(c, x, { ic: c.on ? 'visibility' : 'visibility_off', label: () => x.w(c.on ? 'putBack' : 'takeOff', { n: n() }), run: (on) => change(x, 'avail', P.chosen(), on), undo: undoOf('avail', x), done: c.on ? 'backOn' : 'offNow', again: () => x.redo(c), onstate: () => P.draw() });
    return box(c.category || x.w(c.on ? 'backT' : 'offT'), { x, cls: 'propose' }, P.list, c.on ? null : h('p', { class: 'fine' }, x.w('offNote')), A);
  },
  expense, pay,
  reminder: (c, x) => box(x.w('reminderT'), { x, cls: 'propose' }, h('p', { class: 'saying', dir: 'auto' }, c.row.text), h('div', { class: 'under tight' }, h('span', { class: 'delta flat' }, icon('schedule'), c.day || x.u.d(c.row.day))), keepIt(c, x, 'reminder', { text: c.row.text, day: c.row.day }, 'keepReminder')),
  note: (c, x) => box(x.w('noteT'), { x, cls: 'propose' }, h('p', { class: 'saying', dir: 'auto' }, c.row.text), h('p', { class: 'fine' }, x.w('memNoteUse')), keepIt(c, x, 'note', { text: c.row.text }, 'keepNote')),
};
/* Un rappel, une note, un objectif : une ligne dans la mémoire de Kiwi AI. */
const keepIt = (c, x, op, body, label) => act(c, x, { label: x.w(label), run: () => sent(x, { op, id: 'k_' + c.id, ...body }), undo: () => sent(x, { op, id: 'k_' + c.id, off: true }) });
export const keepGoal = (c, x) => act(c, x, { ic: 'flag', label: x.w('keepGoal'), done: 'goalKept', run: () => sent(x, { op: 'goal', month: c.month, amount: c.goal }), undo: () => sent(x, { op: 'goal', month: c.month, amount: c.kept ?? null }) });

export const proposal = (c, x) => (K[c.kind] ? K[c.kind](c, x) : null);
