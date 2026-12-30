/* Kiwi AI · les pièces communes des fiches et des écrans : le grand chiffre, la fiche, la ligne, le bouton, les onglets. */
import { h, icon } from './dom.mjs';

/* Un prix ou un paiement à approuver : au centime près. */
export const exact = (v, x, cls) => h('div', { class: ['big', cls] }, x.u.nx(v), h('span', { class: 'unit' }, x.cur));
export const big = (v, x, cls) => h('div', { class: ['big', cls] }, x.u.n(v), h('span', { class: 'unit' }, x.cur));
/* Ce que ça change dans la poche : toujours avec son signe. */
export const gain = (v, x) => h('div', { class: ['big', v < 0 && 'neg'] }, h('span', { dir: 'ltr' }, (v < 0 ? '−' : '+') + x.u.n(Math.abs(v))), h('span', { class: 'unit' }, x.cur));
export const evenNote = (up, pct, x) => h('div', { class: 'note' }, icon('group'), h('span', null, x.w(up ? 'loseUpTo' : 'sellMore', { p: x.u.p(pct) })));
export function delta(pct, x, { bad = false, text, than } = {}) {
  if (pct == null) return null; const flat = Math.abs(pct) < 1, up = pct > 0; if (than) text = x.w(flat ? 'vsSame' : up ? 'vsUp' : 'vsDown', { a: than });
  return h('span', { class: ['delta', flat ? 'flat' : up !== bad ? 'up' : 'down'] }, flat ? null : icon(up ? 'arrow_upward' : 'arrow_downward'), flat ? x.w('same') : x.u.p(Math.abs(pct)), text ? h('em', null, text) : null);
}
/* Une fiche peut toujours se lire en tableau : le bouton en haut à droite. */
export function box(title, { table, side, cls, x } = {}, ...kids) {
  const el = h('section', { class: ['card', cls] }), body = h('div', { class: 'cbody' }, ...kids);
  if (title || side || table) el.append(h('header', null, title ? h('h3', null, title) : h('span'), side || null, table && table.length > 1 ? h('button', { class: 'tbtn', type: 'button', 'aria-label': x.w('asTable'), title: x.w('asTable'), onclick: () => el.classList.toggle('tab') }, icon('list')) : null));
  el.append(body); if (table && table.length > 1) el.append(h('table', { class: 'tbl' }, h('tbody', null, table.map((r) => h('tr', null, r.map((c, i) => h(i ? 'td' : 'th', i ? null : { scope: 'row' }, c)))))));
  return el;
}
/* La fiche a été corrigée à la main : la phrase au-dessus se redit (talk.mjs). sig : ce que la phrase raconte ; rien ne part tant qu'il n'a pas bougé. */
export const retell = (el, c, sig, text) => { if (c.told === undefined) c.told = sig; else if (c.told !== sig) { c.told = sig; el.dispatchEvent(new CustomEvent('retold', { detail: text })); } };
/* Un montant et son bouton : l'un sous l'autre sur un téléphone, pour que le nom garde sa place (style.css, .re). */
const tail = (v, end) => (v && end && end.tagName === 'BUTTON' ? [h('span', { class: 're' }, v, end)] : [v, end || null]);
export const row = ({ ic, name, sub, val, side, cls, end, onclick }) => h(onclick ? 'button' : 'div', { class: ['row', cls], type: onclick ? 'button' : null, onclick }, ic ? h('span', { class: 'ri' }, typeof ic === 'string' ? icon(ic) : ic) : null, h('span', { class: 'rn' }, h('b', null, name), sub ? h('small', null, sub) : null), ...tail(val != null || side ? h('span', { class: 'rv' }, val != null ? h('b', null, val) : null, side ? h('small', null, side) : null) : null, end));
/* « 12 autres » : une longue liste s'ouvre d'un doigt. */
export const few = (L, x, n = 6) => { const el = h('div', { class: 'rows' }, L.slice(0, n)); if (L.length > n) { const b = h('button', { type: 'button', class: 'rest', onclick: () => { b.remove(); L.slice(n).forEach((k) => el.append(k)); } }, x.w('moreRows', { n: L.length - n }), icon('expand_more')); el.append(b); } return el; };
export const btn = (label, { ic, kind = 'soft', onclick, cls } = {}) => h('button', { type: 'button', class: ['btn', kind, cls], onclick }, ic ? icon(ic) : null, label);
/* La lentille liquide : elle couvre l'ancien choix et le nouveau, puis se pose sur le nouveau. Sa taille change d'un coup, le mouvement
 * n'est fait que de transformations : la carte graphique s'en charge, même quand la page est occupée. a et b : [début, longueur]. */
export function glide(lens, a, b, down) {
  const T = down ? 'translateY' : 'translateX', S = down ? 'scaleY' : 'scaleX', at = (p, n) => `${T}(${p}px) ${S}(${n / b[1]})`; lens.style[down ? 'height' : 'width'] = b[1] + 'px'; lens.style.transform = at(b[0], b[1]);
  if (!a || a[0] === b[0] || matchMedia('(prefers-reduced-motion: reduce)').matches) return; const L = Math.min(a[0], b[0]), R = Math.max(a[0] + a[1], b[0] + b[1]);
  lens.animate([{ transform: at(a[0], a[1]), easing: 'cubic-bezier(.3, 0, .4, 1)' }, { transform: at(L, R - L), offset: .34, easing: 'cubic-bezier(.34, 1.3, .5, 1)' }, { transform: at(b[0], b[1]) }], { duration: 330 });
}
/* Des onglets : la lentille glisse d'un choix à l'autre. */
export function tabs(names, onpick, start = 0) {
  const lens = h('i', { class: 'lens' }), el = h('div', { class: 'seg', role: 'tablist' }, lens), B = names.map((n, i) => h('button', { type: 'button', role: 'tab', onclick: () => pick(i) }, n)); el.append(...B); let cur = -1;
  const spot = (b) => b && b.offsetWidth ? [b.offsetLeft, b.offsetWidth] : null, place = (from) => { const b = spot(B[cur]); if (b) { glide(lens, spot(B[from]), b); bring(b, from); } };
  /* Sur un petit téléphone la rangée dépasse : l'onglet choisi vient en entier, avec un bout du voisin. */
  const bring = ([at, w], from) => { const l = el.scrollLeft, to = at - 16 < l ? at - 16 : at + w + 16 > l + el.clientWidth ? at + w + 16 - el.clientWidth : l; if (to !== l && el.scrollWidth > el.clientWidth) el.scrollTo({ left: to, behavior: from < 0 || matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' }); };
  function pick(i, quiet) { if (i === cur) return; const from = cur; cur = i; B.forEach((b, j) => b.setAttribute('aria-selected', j === i ? 'true' : 'false')); place(from); if (!quiet) onpick(i); }
  /* Les lettres arabes arrivent après la première mesure : chaque bouton est suivi, pas seulement la rangée. */
  pick(start, true); if (typeof ResizeObserver !== 'undefined') { const ro = new ResizeObserver(() => place(-1)); ro.observe(el); B.forEach((b) => ro.observe(b)); } el.pick = pick; return el;
}
export const cap = (s) => { const t = String(s || ''); return t.charAt(0).toUpperCase() + t.slice(1); };
export const initials = (n) => String(n || '?').split(/\s+/).slice(0, 2).map((s) => s[0]).join('').toUpperCase();
