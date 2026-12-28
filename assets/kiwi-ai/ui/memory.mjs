/* Kiwi AI · ce que Kiwi retient, et de quoi l'effacer : la même liste dans la conversation et sur sa page.
 * Une ligne effacée quitte le serveur tout de suite ; « Remettre » la rend telle qu'elle était. */
import { h, icon } from './dom.mjs';
import { box, btn, row } from './parts.mjs';
import { waitMemory } from './wait.mjs';

const WHY = { offline: 'offline', 403: 'noRight' }, when = (at, x) => x.u.d(new Date(at).toISOString().slice(0, 10));
/* o : { ic, text, sub, off, back } ; off et back : ce qu'on envoie pour effacer et pour remettre. */
function line(x, o, gone) {
  const el = h('div', { class: 'row mem', role: 'group' }); let busy = false;
  const send = async (body, then) => {
    if (busy) return; busy = true; el.classList.add('wait'); const s = await x.save(body); busy = false; el.classList.remove('wait'); if (s.ok) return then();
    let p = el.querySelector('.hint'); if (!p) { p = h('small', { class: 'hint', role: 'alert' }); el.querySelector('.rn').append(p); } p.textContent = x.w(WHY[s.error] || WHY[s.status] || 'saveFailed');
  };
  const here = () => el.replaceChildren(h('span', { class: 'ri' }, icon(o.ic)), h('span', { class: 'rn' }, h('b', { dir: 'auto' }, o.text), o.sub ? h('small', null, o.sub) : null), h('button', { type: 'button', class: 'ib bin', 'aria-label': x.w('memOff', { a: o.text }), title: x.w('memOff', { a: o.text }), onclick: () => send(o.off, () => { left(); gone(true); el.querySelector('.undo').focus({ preventScroll: true }); }) }, icon('delete')));
  const left = () => el.replaceChildren(h('span', { class: 'rn' }, h('b', { class: 'soft', role: 'status' }, x.w('memGone'))), h('button', { type: 'button', class: 'undo', onclick: () => send(o.back, () => { here(); gone(false); el.querySelector('.bin').focus({ preventScroll: true }); }) }, x.w('redo')));
  here(); return el;
}
const LINES = {
  notes: (n, x) => ({ ic: 'sticky_note_2', text: n.text, sub: n.at ? x.w('memOn', { d: when(n.at, x) }) : null, off: { op: 'note', id: n.id, off: true }, back: { op: 'note', id: n.id, text: n.text, at: n.at || undefined } }),
  reminders: (r, x) => ({ ic: r.done ? 'check_circle' : 'schedule', text: r.text, sub: r.done ? x.w('memPast', { d: x.u.d(r.day) }) : x.u.cap(r.name || x.u.d(r.day)), off: { op: 'reminder', id: r.id, off: true }, back: { op: 'reminder', id: r.id, text: r.text, day: r.day, done: r.done === true } }),
  goals: (g, x) => ({ ic: 'target', text: x.u.m(g.amount), sub: x.u.cap(x.u.month(g.month)), off: { op: 'goal', month: g.month, amount: null }, back: { op: 'goal', month: g.month, amount: g.amount } }),
  people: (p, x) => ({ ic: 'person', text: p.name || x.w('memLeft'), sub: [p.cnss && x.w('memCnss', { n: p.cnss }), p.family > 0 && x.w('memFamily', { n: x.u.n(p.family) })].filter(Boolean).join(' · '), off: { op: 'person', id: p.id, cnss: null, family: 0 }, back: { op: 'person', id: p.id, ...(p.cnss ? { cnss: p.cnss } : {}), family: p.family || 0 } }),
};
/* Une ligne partie quitte aussi la fiche, que la conversation garde. */
const group = (c, k, title, x, more) => { const L = c[k] || []; if (!L.length && !more) return null; return h('div', { class: 'part mems' }, h('h4', null, title), h('div', { class: 'rows' }, L.map((v) => line(x, LINES[k](v, x), (off) => { c[k] = off ? c[k].filter((y) => y !== v) : [...c[k], v]; x.keep(); }))), more || null); };
const groups = (c, x, add) => [
  group(c, 'notes', x.w('memNotes'), x, c.notes.length ? h('p', { class: 'fine' }, x.w('memAi')) : add ? h('p', { class: 'fine' }, x.w('memNone')) : null), add || null, group(c, 'reminders', x.w('memRemind'), x), group(c, 'goals', x.w('memGoals'), x),
  c.tax ? h('div', { class: 'part mems' }, h('h4', null, x.w('memTax')), h('div', { class: 'rows' }, row({ ic: 'account_balance', name: x.w('memAnswers'), sub: c.tax.regime ? x.u.name('regime', c.tax.regime === 'reel' ? (c.tax.company ? 'is' : 'rnr') : c.tax.regime) : null, onclick: () => x.go('tax', { ask: 'recap' }), end: icon('chevron_right', 'flip') }))) : null,
  group(c, 'people', x.w('memPay'), x),
];
const empty = (c) => !c.notes.length && !c.reminders.length && !c.goals.length && !c.tax && !c.people.length;
export const memoryCard = (c, x) => box(x.w('memT'), { x, cls: 'memo' }, ...(empty(c) ? [h('p', { class: 'fine' }, x.w('memNone'))] : groups(c, x)));

export function memoryView(x) {
  const el = h('div', { class: 'memory' }); let n = 0, drawn = 0, told = '', next = null; const ask = () => x.call([{ name: 'memory', args: {} }]), recent = (t) => Date.now() - t < 9e4 && t > x.since();
  const top = () => h('header', { class: 'mt' }, h('h1', null, x.w('memT')), h('p', null, x.w('memSub')));
  /* Les conversations ne vivent que sur cet appareil : les effacer demande deux doigts, rien ne les rendrait. */
  function talks() {
    const box_ = h('div', { class: 'part mems' }); let sure = false;
    const draw = () => { const k = x.talks.count(); box_.replaceChildren(h('h4', null, x.w('memTalks')), h('div', { class: 'rows' }, h('div', { class: 'row mem' }, h('span', { class: 'ri' }, icon('chat_bubble')), h('span', { class: 'rn' }, h('b', null, sure ? x.w('memSure') : k ? x.w('memHere', { n: x.u.n(k) }) : x.w('memNoTalk'))), ...(k ? sure ? [h('button', { type: 'button', class: 'undo', onclick: () => { sure = false; draw(); } }, x.w('no')), h('button', { type: 'button', class: 'undo warn', onclick: () => { sure = false; x.talks.clear(); draw(); } }, x.w('yes'))] : [h('button', { type: 'button', class: 'undo', onclick: () => { sure = true; draw(); } }, x.w('memAll'))] : [])))); };
    draw(); return box_;
  }
  async function load() {
    if (drawn && recent(drawn)) return; const mine = ++n, had = next && recent(next.at) ? next : null; next = null; if (had && had.v) return draw(had.v); if (!el.childElementCount) el.replaceChildren(top(), waitMemory()); el.classList.add('wait'); const got = await (had ? had.p : ask()); await x.lifted(); if (mine === n) draw(got);
  }
  function draw([r]) {
    el.classList.remove('wait'); const c = r && r.card;
    if (!c || c.type !== 'memory') { drawn = 0; told = ''; el.replaceChildren(top(), h('div', { class: 'card calm' }, icon(r && r.ask === 'owner-only' ? 'lock' : 'cloud_off'), h('span', null, x.w(r && r.ask === 'offline' ? 'offline' : r && r.ask === 'owner-only' ? 'ownerOnly' : 'failed')), btn(x.w('retry'), { cls: 'sm', onclick: load }))); return; }
    drawn = Date.now(); const now = JSON.stringify([c, x.talks.count()]); if (now === told) return; told = now; el.replaceChildren(top(), h('section', { class: 'card memo' }, h('div', { class: 'cbody' }, ...groups(c, x, btn(x.w('memAdd'), { ic: 'add', cls: 'sm', onclick: () => x.write(x.w('memSay')) })), talks())));
  }
  return { el, load, ahead: () => { if (drawn || next) return; const a = next = { at: Date.now(), p: ask(), v: null }; a.p.then((v) => { a.v = v; }, () => { if (next === a) next = null; }); } };
}
