/* Kiwi AI · les dessins : une seule teinte par série, des traits fins, le nombre exact sous le doigt.
 * Le temps va toujours de gauche à droite, même en arabe. */
import { h } from './dom.mjs';

/* Le nombre exact, au survol comme au doigt. */
function hover(box, n, text) {
  const tip = h('div', { class: 'tip', role: 'status' }); let cur = -1;
  const show = (e) => { const r = box.getBoundingClientRect(), i = Math.max(0, Math.min(n - 1, Math.floor((e.clientX - r.left) / r.width * n))); if (i === cur) return; cur = i; const t = text(i); if (!t) return hide(); tip.replaceChildren(h('b', null, t[1]), h('span', null, t[0])); tip.style.insetInlineStart = ''; tip.classList.add('on'); const x = (i + 0.5) / n * r.width, w = tip.offsetWidth / 2; tip.style.left = Math.max(w, Math.min(r.width - w, x)) + 'px'; [...box.querySelectorAll('[data-i]')].forEach((el) => el.classList.toggle('hot', +el.dataset.i === i)); };
  const hide = () => { cur = -1; tip.classList.remove('on'); box.querySelectorAll('.hot').forEach((el) => el.classList.remove('hot')); };
  box.addEventListener('pointermove', show); box.addEventListener('pointerdown', show); box.addEventListener('pointerleave', hide); box.append(tip); return box;
}
/* items : [{ l, v, u?, next?, on? }] ; u = la valeur habituelle, dessinée derrière. */
/* mean : la moyenne, un trait en travers des barres. */
export function bars(items, { fmt, usual, every, cls, tip, mean } = {}) {
  const max = Math.max(1, ...items.map((x) => Math.max(x.v || 0, x.u || 0))), step = every || Math.ceil(items.length / 8);
  const plot = h('div', { class: 'plot', style: { '--n': items.length } }, items.map((x, i) => h('div', { class: ['col', x.next && 'next', x.on && 'on', x.v == null && 'off'], 'data-i': i }, x.u != null ? h('i', { style: { height: Math.max(x.u ? 1.5 : 0, x.u / max * 100) + '%' } }) : null, h('b', { style: { height: Math.max(x.v ? 1.5 : 0, (x.v || 0) / max * 100) + '%', '--d': Math.min(i * 18, 420) + 'ms' } }))), mean > 0 && mean < max ? h('s', { class: 'mean', 'aria-hidden': 'true', style: { bottom: mean / max * 100 + '%' } }) : null);
  return h('div', { class: ['bars', cls] }, hover(plot, items.length, (i) => { const x = items[i]; return tip ? tip(x) : [x.t || x.l, fmt(x.v || 0) + (x.u && usual ? ' · ' + usual + ' ' + fmt(x.u) : '')]; }), h('div', { class: 'axis' }, items.map((x, i) => h('span', null, i % step === 0 ? x.l : ''))));
}
/* items : [{ l, v }] ; une courbe et son dernier point. Le premier et le dernier jour sont toujours nommés, dans le cadre. */
/* zero : la ligne du zéro, quand la courbe passe dessous. */
export function line(items, { fmt, step = false, every, floor, zero } = {}) {
  const V = items.map((x) => x.v), hi = Math.max(...V), lo0 = Math.min(...V), pad = (hi - lo0 || hi || 1) * 0.25, lo = floor != null ? floor : lo0 - pad, top = hi + pad, X = (i) => (items.length < 2 ? 50 : i / (items.length - 1) * 100), Y = (v) => 100 - (v - lo) / (top - lo || 1) * 100, k = every || Math.ceil(items.length / 6);
  const d = items.map((x, i) => (i ? (step ? `H${X(i)}V${Y(x.v)}` : `L${X(i)} ${Y(x.v)}`) : `M${X(0)} ${Y(x.v)}`)).join(''), last = items.length - 1, base = zero ? Math.max(0, Math.min(100, Y(0))) : 100, cross = zero && lo < 0 && top > 0;
  const box = h('div', { class: 'plot curve' }, h('svg', { viewBox: '0 0 100 100', preserveAspectRatio: 'none' }, h('path', { class: 'area', d: d + `L${X(last)} ${base}L0 ${base}Z` }), cross ? h('path', { class: 'zero', d: `M0 ${Y(0)}H100`, 'vector-effect': 'non-scaling-stroke' }) : null, h('path', { class: 'stroke', d, 'vector-effect': 'non-scaling-stroke' })), h('u', { class: 'dot', style: { left: X(last) + '%', top: Y(V[last]) + '%' } }), cross ? h('small', { class: 'z0', style: { top: Y(0) + '%' } }, '0') : null);
  return h('div', { class: 'bars line' }, hover(box, items.length, (i) => [items[i].t || items[i].l, fmt(items[i].v)]), h('div', { class: 'axis' }, items.map((x, i) => (i === last || i % k === 0 && last - i > k * 0.8 ? h('span', { class: i === 0 ? 'a' : i === last && 'z', style: { left: X(i) + '%' } }, x.l) : null))));
}
/* Des lignes classées : le nom, une barre, le montant. */
export function rank(rows, { max, neg } = {}) {
  const top = max || Math.max(1, ...rows.map((r) => Math.abs(r.v || 0)));
  return h('div', { class: ['rank', neg && 'neg'] }, rows.map((r) => h('div', { class: ['rrow', r.cls] }, h('div', { class: 'rtop' }, h('span', { class: 'rname' }, r.name, r.sub ? h('small', null, r.sub) : null), h('span', { class: 'rval' }, r.val, r.side ? h('small', { class: r.sideCls }, r.side) : null)), h('div', { class: 'rbar' }, h('b', { style: { width: Math.max(r.v ? 1.5 : 0, Math.abs(r.v || 0) / top * 100) + '%' } }), r.mark != null ? h('u', { style: { 'inset-inline-start': r.mark / top * 100 + '%' } }) : null))));
}
/* Un anneau : ce qui est fait, ce qui reste. */
export function ring(part, ...inside) {
  const R = 26, C = 2 * Math.PI * R, p = Math.max(0, Math.min(1, part));
  return h('div', { class: 'ring' }, h('svg', { viewBox: '0 0 60 60' }, h('circle', { cx: 30, cy: 30, r: R }), h('circle', { class: 'on', cx: 30, cy: 30, r: R, 'stroke-dasharray': `${p * C} ${C}`, transform: 'rotate(-90 30 30)' })), h('div', null, ...inside));
}
