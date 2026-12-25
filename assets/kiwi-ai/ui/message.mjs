/* Kiwi AI · un message prêt pour WhatsApp. Pour plusieurs personnes, un seul texte à relire : le prénom (et le montant dû)
 * change tout seul, et chaque appui ouvre la conversation suivante. Kiwi n'envoie rien : c'est le patron qui envoie. */
import { h, icon } from './dom.mjs';
import { box, btn, initials, row } from './parts.mjs';
import { waNumber } from '../core/phone.mjs';

/* La case prend la hauteur de son texte : « relisez » n'a de sens que si tout se voit. */
function grows(ta) {
  let w = 0; const fit = () => { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; }; ta.addEventListener('input', fit); ta.fit = fit;
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => { if (ta.offsetWidth !== w) { w = ta.offsetWidth; fit(); } }).observe(ta); return ta;
}
/* « Karim » et « 780 » deviennent deux places vides, remplies pour chacun. Un mot entier, et le premier seulement : « Ali » n'est pas dans « Alimentation ». */
const HOLES = ['\u0001', '\u0002'], first = (n) => String(n || '').trim().split(/\s+/)[0], own = (m) => [first(m.name), m.owes != null ? String(m.owes) : ''], esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const empty = (text, S) => S.reduce((t, s, i) => (s ? t.replace(new RegExp(`(?<![\\p{L}\\p{N}])${esc(s)}(?![\\p{L}\\p{N}])`, 'u'), HOLES[i]) : t), text), filled = (tpl, S) => S.reduce((t, s, i) => t.split(HOLES[i]).join(s), tpl);
const FEW = 5;

export function message(c, x) {
  const L = c.list, many = L.length > 1, sent = new Set(c.sent || []); let at = Math.min(c.at || 0, L.length - 1), all = L.length <= FEW + 1;
  const now = () => L[at], text = (m) => (c.tpl != null ? filled(c.tpl, own(m)) : m.text), who = h('b'), count = h('small'), label = h('span'), list = h('div', { class: 'rows' });
  const ta = grows(h('textarea', { rows: 1, dir: 'auto', 'aria-label': x.w('message'), oninput: () => { c.tpl = many ? empty(ta.value, own(now())) : ta.value; }, onchange: () => x.keep() }));
  const open = btn(label, { kind: 'solid', ic: 'send', onclick: () => {
    x.whatsapp(now().phone, ta.value); sent.add(at); c.sent = [...sent]; if (c.kind === 'back' && now().id) x.save({ op: 'wrote', id: now().id });
    if (many) { const next = L.findIndex((_, i) => i > at && !sent.has(i)), left = next < 0 ? L.findIndex((_, i) => !sent.has(i)) : next; pick(left < 0 ? at : left); } x.keep();
  } });
  const copy = h('button', { type: 'button', class: 'btn soft sq', 'aria-label': x.w('copy'), title: x.w('copy'), onclick: () => x.copy(ta.value, copy) }, icon('content_copy'));
  function pick(i) {
    at = i; c.at = i; if (i >= FEW) all = true; const m = now(); ta.value = text(m); if (ta.isConnected) ta.fit(); label.textContent = x.w(waNumber(m.phone) ? 'openWa' : 'openWaPick'); who.textContent = x.w('msgTo', { a: m.name }); count.textContent = x.w('msgOf', { i: i + 1, n: L.length });
    if (many) list.replaceChildren(...L.slice(0, all ? undefined : FEW).map((p, k) => { const el = row({ ic: sent.has(k) ? 'check' : h('span', { class: 'ini' }, initials(p.name)), name: p.name, sub: sent.has(k) ? x.w('waOpened') : p.owes != null ? x.u.mx(p.owes) : null, cls: [k === at && 'now', sent.has(k) && 'msent'].filter(Boolean).join(' ') || null, onclick: () => { pick(k); x.keep(); } }); if (k === at) el.setAttribute('aria-current', 'true'); return el; }), ...(all ? [] : [h('button', { type: 'button', class: 'rest', onclick: () => { all = true; pick(at); } }, x.w('moreRows', { n: L.length - FEW }), icon('expand_more'))]));
  }
  pick(at); const acts = h('div', { class: 'acts' }, open, copy);
  if (!many) return box(L[0].name || x.w('message'), { x, cls: 'wa', side: icon('chat') }, ta, acts);
  return box(x.w('msgMany', { n: L.length }), { x, cls: 'wa', side: icon('chat') }, h('div', { class: 'to' }, who, count), ta, h('p', { class: 'fine' }, x.w(L.some((m) => m.owes != null) ? 'msgBoth' : 'msgName')), acts, list);
}
