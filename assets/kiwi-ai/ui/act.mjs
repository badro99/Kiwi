/* Kiwi AI · le bouton qui enregistre, et ce qu'il devient : en cours, fait, annulé, refusé. Partagé par toutes les fiches qui
 * proposent quelque chose (apply.mjs, expense.mjs). Rien ne se dit « fait » avant la réponse du serveur. */
import { h, icon, mark } from './dom.mjs';
import { btn } from './parts.mjs';

const OOPS = { offline: 'offline', right: 'noRight', nohost: 'noHost', busy: 'busySave', full: 'booksFull', settled: 'settledS', cashed: 'cashedS', paid: 'paidS' };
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
    const why = () => { const m = st.moved || [], one = m.length === 1 && m[0]; return one && typeof one.now === 'number' ? w('stalePrice', { m: x.u.mx(one.now) }) : w('staleMany'); };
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
/* La réponse de /api/agent/save, dans les mots du bouton. */
export const said = (r) => ({ s: r.ok ? 'done' : r.error === 'offline' ? 'offline' : r.status === 403 ? 'right' : ['full', 'busy', 'settled', 'cashed', 'paid'].includes(r.error) ? r.error : 'failed' }), sent = async (x, body) => said(await x.save(body));
