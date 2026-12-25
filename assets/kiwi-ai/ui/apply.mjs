/* Kiwi AI · appliquer. Rien ne change avant le bouton ; après, Kiwi relit le serveur avant de dire que
 * c'est fait, et un doigt suffit pour revenir en arrière.
 *
 * Un prix s'écrit par les fonctions du tableau de bord (x.host, assets/kiwi-ai/host.js) : elles seules savent
 * publier la carte et le catalogue. Le reste passe par /api/agent/save. Une fiche garde son état (c.state) :
 * rouvrir la conversation demain montre « c'est fait », pas un second bouton. */
import { h, icon, mark } from './dom.mjs';
import { big, box, btn, evenNote, gain, row } from './parts.mjs';
import { breakEven } from '../core/even.mjs';
import { CATEGORIES, METHODS } from '../../expenses/engine.js';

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

const OOPS = { offline: 'offline', right: 'noRight', nohost: 'noHost', busy: 'busySave', full: 'booksFull' };
/* Le bouton et ce qu'il devient. o : { label, ic, kind, run(on) → { s, … }, undo(state, on) → { s }, done, undoLabel, again }.
 * done : un mot, ou une fonction de l'état. plain : annulé, on retrouve le bouton. quiet : « applique », tapé, ne le presse pas.
 * c : la fiche qui garde l'état ; onstate : la fiche se redessine autour (un curseur qu'on range, par exemple). */
export function act(c, x, o) {
  const el = h('div', { class: 'act', role: 'status' }), w = (k, v) => x.w(k, v); let busy = false;
  const line = (cls, ic, text, ...more) => { const [a, b] = String(text).split('\n'); return h('div', { class: ['state', cls] }, ic, h('span', null, h('b', null, a), b ? h('small', null, b) : null), ...more); }, small = (label, go) => h('button', { type: 'button', class: 'undo', onclick: go }, label), fine = (t) => h('p', { class: 'fine' }, t);
  const set = (s) => { c.state = s; draw(); if (o.onstate) o.onstate(s); x.keep(); };
  async function go(fn, last) {
    if (busy) return; busy = true; const was = c.state; draw('busy'); let r; try { r = await fn((s) => draw(s)); } catch (_) { r = { s: 'failed' }; } busy = false; const { later, ...s } = r;
    if (last) { if (s.s === 'done' || s.s === 'late') set({ s: 'undone' }); else { c.state = { ...was, note: s.s }; draw(); } return; }
    set(s); if (later) later.then((ok) => { if (ok && c.state === s) set({ ...s, s: 'done' }); });
  }
  const press = () => go(o.run), undo = () => go((on) => o.undo(c.state, on), true);
  function draw(now) {
    const st = c.state || {}, s = now || st.s, main = () => btn(typeof o.label === 'function' ? o.label() : o.label, { kind: o.kind || 'solid', ic: o.ic || 'check', onclick: press }), oops = (text, ...more) => h('div', { class: 'oops' }, icon(s === 'offline' ? 'cloud_off' : 'info'), h('span', null, text), ...more);
    const why = () => { const m = st.moved || [], one = m.length === 1 && m[0]; return one && typeof one.now === 'number' ? w('stalePrice', { m: x.u.m(one.now) }) : w('staleMany'); };
    const kids = s === 'busy' || s === 'wait' ? [line('work', mark('work'), w(s === 'busy' ? 'saving' : 'waitTill'))]
      : s === 'done' ? [line('ok', icon('check_circle'), typeof o.done === 'function' ? o.done(st) : w(o.done || 'noted', { n: (st.rows || []).length || 1 }), o.undo ? small(w(o.undoLabel || 'undo'), undo) : null), st.moved && st.moved.length ? fine(w('skipped', { n: st.moved.length })) : null, st.note ? fine(w(st.note === 'stale' ? 'cannotUndo' : OOPS[st.note] || 'saveFailed')) : null]
        : s === 'late' ? [line('late', icon('schedule'), w('tillLate'))] : s === 'undone' && !o.plain ? [line('', icon('undo'), w('undone'), small(w('redo'), press))]
          : s === 'stale' ? [oops(why(), o.again ? btn(w('refresh'), { cls: 'sm', onclick: o.again }) : null)]
            : s === 'nohost' ? [oops(w('noHost'), x.host && x.host.page ? btn(w('openPage'), { cls: 'sm', onclick: () => x.openPage('menu') }) : null)] : s === 'right' ? [oops(w('noRight'))] : s && s !== 'undone' ? [oops(w(OOPS[s] || 'saveFailed')), main()] : [main()];
    el.replaceChildren(...kids.filter(Boolean));
  }
  /* Taper « applique » ou « annule » juste après la fiche vaut le bouton (ui/ask.mjs). */
  Object.assign(el, { press, undo, redraw: () => { if (!busy) draw(); }, can: () => (busy || el.hidden ? null : !c.state || c.state.s === 'undone' ? 'press' : c.state.s === 'done' && o.undo ? 'undo' : null) });
  draw(); if (!o.quiet) x.pending(el); return el;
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
export const chg = (r, x) => h('span', { class: 'chg' }, h('s', null, x.u.n(r.from)), ' ', x.u.m(r.to));
export const undoOf = (kind, x) => (st, on) => change(x, kind, back(st.rows || []), on);
/* Plusieurs prix d'un coup. Avec `head`, le total du mois suit ce qui est coché. */
export function priceList(c, x, { rows, sub, note, undoLabel, again, head }) {
  const total = h('div', { class: 'tally' }), even = h('div', { class: 'tally' }), P = picks(c, x, rows, sub, (r) => chg(r, x), () => { A.redraw(); sum(); });
  function sum() { const L = P.chosen(), v = L.reduce((t, r) => t + (r.effect || 0), 0); const e = head && breakEven(L); total.replaceChildren(...(head && L.length ? [gain(v, x), h('div', { class: 'under' }, x.w('perMonthSame'))] : [])); even.replaceChildren(...(e ? [evenNote(e.up, e.pct, x)] : [])); A.hidden = !L.length; }
  const A = act(c, x, { label: () => x.w('putPrices', { n: P.chosen().length }), run: (on) => change(x, 'price', P.chosen(), on), undo: undoOf('price', x), done: 'onTill', undoLabel, again, onstate: () => P.draw() }); sum();
  return [head ? total : null, P.list, head ? even : null, note || null, A];
}

const K = {
  price(c, x) {
    const again = () => x.redo(c), low = c.rows.filter((r) => r.margin_left != null && r.margin_left <= 0), many = c.rows.length > 1, title = c.because ? x.w('becauseOf', { a: c.because.ingredient }) : c.promo ? x.w('promoIs', { p: x.u.p(c.promo) }) : c.category || (many ? x.w('newPrices') : c.rows[0].name), undoLabel = c.promo ? 'oldPrices' : undefined;
    const extra = [low.length ? h('div', { class: 'note warn' }, icon('warning'), h('span', null, low.length === 1 && low[0].cost != null ? x.w('lossOne', { a: low[0].name, m: x.u.m(low[0].cost) }) : x.w('lossMany', { a: x.u.some(low.map((r) => r.name), 3, (n) => x.w('andMore', { n })) }))) : null, c.promo ? h('p', { class: 'fine' }, x.w('promoNote')) : null, c.same ? h('p', { class: 'fine' }, x.w('sameNote', { n: c.same })) : null];
    if (many) return box(title, { x, cls: 'propose' }, ...priceList(c, x, { rows: c.rows, head: true, sub: (r) => { if (r.margin_after == null) return null; const a = Math.round(r.margin_before), b = Math.round(r.margin_after); return x.w(a === b ? 'marginIs' : 'marginTo', { a: x.u.p(a), b: x.u.p(b) }); }, note: extra, undoLabel, again }));
    const r = c.rows[0], e = breakEven(c.rows);
    return box(title, { x, cls: 'propose' }, c.promo || c.because ? h('b', { class: 'mid' }, r.name) : null, h('div', { class: 'simtop' }, big(r.to, x), h('span', { class: 'was' }, x.u.m(r.from))),
      h('div', { class: 'facts' }, r.margin_after != null ? h('div', null, h('b', null, x.u.p(r.margin_after)), h('small', null, x.w('margin'))) : null, r.effect != null ? h('div', null, h('b', { class: r.effect >= 0 ? 'up' : 'down' }, x.u.m(r.effect, true)), h('small', null, x.w('perMonthSame'))) : null, r.q != null ? h('div', null, h('b', null, x.u.n(r.q)), h('small', null, x.w('sold30'))) : null), e ? evenNote(e.up, e.pct, x) : null, extra,
      act(c, x, { label: x.w('applyPrice'), run: (on) => change(x, 'price', c.rows, on), undo: undoOf('price', x), done: 'onTill', undoLabel, again }));
  },
  avail(c, x) {
    const P = picks(c, x, c.rows, () => null, () => null, () => { A.redraw(); A.hidden = !P.chosen().length; }), n = () => P.chosen().length;
    const A = act(c, x, { ic: c.on ? 'visibility' : 'visibility_off', label: () => x.w(c.on ? 'putBack' : 'takeOff', { n: n() }), run: (on) => change(x, 'avail', P.chosen(), on), undo: undoOf('avail', x), done: c.on ? 'backOn' : 'offNow', again: () => x.redo(c), onstate: () => P.draw() });
    return box(c.category || x.w(c.on ? 'backT' : 'offT'), { x, cls: 'propose' }, P.list, c.on ? null : h('p', { class: 'fine' }, x.w('offNote')), A);
  },
  expense: (c, x) => box(x.w('expenseT'), { x, cls: 'propose' }, ...spend(c, x)),
  reminder: (c, x) => box(x.w('reminderT'), { x, cls: 'propose' }, h('p', { class: 'saying', dir: 'auto' }, c.row.text), h('div', { class: 'under tight' }, h('span', { class: 'delta flat' }, icon('schedule'), c.day || x.u.d(c.row.day))), keepIt(c, x, 'reminder', { text: c.row.text, day: c.row.day }, 'keepReminder')),
  note: (c, x) => box(x.w('noteT'), { x, cls: 'propose' }, h('p', { class: 'saying', dir: 'auto' }, c.row.text), keepIt(c, x, 'note', { text: c.row.text }, 'keepNote')),
};
/* Un rappel, une note, un objectif : une ligne dans la mémoire de Kiwi AI. */
const said = (r) => ({ s: r.ok ? 'done' : r.error === 'offline' ? 'offline' : r.status === 403 ? 'right' : r.error === 'full' ? 'full' : r.error === 'busy' ? 'busy' : 'failed' }), sent = async (x, body) => said(await x.save(body));
const keepIt = (c, x, op, body, label) => act(c, x, { label: x.w(label), run: () => sent(x, { op, id: 'k_' + c.id, ...body }), undo: () => sent(x, { op, id: 'k_' + c.id, off: true }) });
export const keepGoal = (c, x) => act(c, x, { ic: 'flag', label: x.w('keepGoal'), done: 'goalKept', run: () => sent(x, { op: 'goal', month: c.month, amount: c.goal }), undo: () => sent(x, { op: 'goal', month: c.month, amount: c.kept ?? null }) });

/* Une dépense, tapée ou lue sur une photo : tout se corrige avant d'enregistrer. */
const cents = (t) => { const v = Number(String(t).replace(/[\s\u202f\u00a0]/g, '').replace(',', '.')); return Number.isFinite(v) && v >= 0 ? Math.round(v * 100) : NaN; };
function spend(c, x) {
  const r = c.row, plain = (v) => (v ? String(v / 100).replace('.', x.lang === 'en' ? '.' : ',') : ''), F = {}, hint = h('p', { class: 'fine hint', role: 'alert' }); let A = null;
  const field = (k, label, el, cls) => { F[k] = el; el.addEventListener('input', pull); return h('label', { class: ['fld', cls] }, h('span', null, label), open(el)); };
  const input = (v, a = {}) => h('input', { type: 'text', value: v, autocomplete: 'off', ...a }), pick = (v, L, name) => { const s = h('select', null, L.map((k) => h('option', { value: k }, name(k)))); s.value = v; return s; }, open = (el) => (el.tagName === 'SELECT' ? h('span', { class: 'sel' }, el, icon('expand_more')) : el);
  function pull() { r.amountCents = cents(F.amount.value); r.vatCents = F.vat.value.trim() ? cents(F.vat.value) : 0; r.supplier = F.supplier.value.trim(); r.date = F.date.value; r.category = F.category.value; r.method = F.method.value; r.note = F.note.value.trim(); check(); }
  const bad = () => (!(r.amountCents > 0) ? 'needAmount' : !r.date || r.date > x.today ? 'needDate' : !(r.vatCents >= 0) || r.vatCents >= r.amountCents ? 'needVat' : !r.method ? 'needMethod' : null);
  const check = () => { const b = bad(); hint.textContent = b ? x.w(b) : ''; hint.hidden = !b; if (A) A.hidden = !!b; }, lock = (on) => Object.values(F).forEach((e) => { e.disabled = on; });
  const form = h('div', { class: 'spend' }, field('amount', `${x.w('total')} (${x.cur})`, input(plain(r.amountCents), { inputmode: 'decimal', dir: 'ltr' }), 'lead'), field('supplier', x.w('supplierIs'), input(r.supplier || '', { dir: 'auto', maxlength: 80 })), field('date', x.w('dateIs'), h('input', { type: 'date', value: r.date, max: x.today })), field('category', x.w('kindIs'), pick(r.category, CATEGORIES, (k) => x.u.name('cat', k))), field('method', x.w('paidWith'), pick(r.method, r.method ? METHODS : ['', ...METHODS], (k) => (!k ? x.w('choose') : k === 'other' ? x.w('otherWay') : x.u.name('pay', k)))), field('vat', x.w('vatIn'), input(plain(r.vatCents), { inputmode: 'decimal', dir: 'ltr', placeholder: x.w('ifWritten') })), field('note', x.w('refOrNote'), input(r.note || '', { dir: 'auto', maxlength: 200 })));
  /* Le même identifiant à chaque appui : un doigt de trop n'enregistre pas la facture deux fois. */
  if (!c.key) c.key = 'kai_' + c.id + Math.random().toString(36).slice(2, 7);
  A = act(c, x, { label: x.w('saveExpense'), done: 'inBooks', run: async () => { pull(); const s = await x.save({ op: 'expense', id: c.key, row: { ...r, source: r.source === 'scan' ? 'scan' : 'manual' } }); if (s.ok && x.photo) x.photo(c); return said(s); }, undo: () => sent(x, { op: 'expense', id: c.key, off: true }), onstate: (s) => lock(!!s && s.s === 'done') });
  if (c.state && c.state.s === 'done') lock(true); check(); return [form, c.twin ? h('div', { class: 'note warn' }, icon('warning'), h('span', null, x.w('twin'))) : null, hint, A];
}
export const proposal = (c, x) => (K[c.kind] ? K[c.kind](c, x) : null);
