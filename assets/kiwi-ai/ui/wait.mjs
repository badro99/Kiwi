/* Kiwi AI · l'attente et l'arrivée. La page a sa vraie forme dès l'ouverture : le bonjour et les titres se lisent, ce qui manque est
 * une place vide, à la bonne taille. Les chiffres viennent s'y poser ; le vert, les colonnes et les cartes ne bougent plus.
 * Une place vide ne porte jamais un faux chiffre, même invisible. */
import { h, glow } from './dom.mjs';

const ph = (w) => h('i', { class: 'ph', style: { width: w + 'em' } }), many = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)), NB = '\u00a0';
const DAY = [18, 30, 46, 40, 58, 88, 72, 38, 30, 34, 50, 78, 64, 36];
const row = (a, b) => h('div', { class: 'sig yet' }, h('span', { class: 'ri' }), h('span', { class: 'st' }, h('b', null, ph(a)), h('small', null, ph(b))));
const due = () => h('div', { class: 'card due yet' }, h('header', null, h('h3', null, ph(8))), h('div', { class: 'dmain' }, h('span', { class: 'ring' }), h('span', { class: 'st' }, h('small', null, ph(9)), h('strong', null, ph(4.6)), h('em', null, ph(8)))));
const top = (cls, title, label, stats, right) => h('section', { class: ['hero', cls] }, glow(), h('div', { class: 'hl' }, h('h1', { class: 'said' }, title), h('div', { class: 'hn yet' }, h('small', { class: label && 'said' }, label || ph(9)), h('strong', null, ph(2.5))), h('p', { class: 'hd yet' }, ph(15), ' ', cls ? ph(9) : null), stats), right);

export function waitHome(x, hi) {
  return h('div', { class: 'home wait', 'aria-busy': 'true' }, h('h1', { class: 'title' }, hi), top('', hi, x.w('salesToday'), h('div', { class: 'hs yet' }, [[1.4, 3.2], [1.4, 4], [2.6, 5.4]].map(([a, b]) => h('div', null, h('b', null, ph(a)), h('small', null, ph(b))))),
    h('div', { class: 'day yet' }, h('div', { class: 'hb', dir: 'ltr' }, DAY.map((v) => h('div', { class: 'hc' }, h('i', { style: { height: v + '%' } })))), h('div', { class: 'ha' }, h('span', null, NB)), h('div', { class: 'hk mute' }, h('span', null, NB)))),
  h('div', { class: 'cols' }, h('div', { class: 'colA' }, h('section', { class: 'look' }, h('h2', { class: 'said' }, x.w('toLook')), h('div', { class: 'card list' }, row(12, 17), row(15, 9), row(11, 16), row(14, 12)))), h('div', { class: 'colB' }, due(), h('div', { class: 'tiles yet' }, many(3, () => h('div', { class: 'tile' }, h('small', null, ph(3)), h('b', null, ph(3)), h('span', { class: 'delta' }, ph(3))))))));
}
export function waitTax(x) {
  return [h('h1', { class: 'title' }, x.w('taxes')), top('tx', x.w('taxes'), null, null, h('div', { class: 'day db yet' }, [64, 34, 88].map((v) => h('div', { class: 'dc' }, h('b', null, NB), h('i', { style: { height: v + '%' } }), h('small', null, NB))))),
    h('div', { class: 'cols' }, h('div', { class: 'colA' }, due()), h('div', { class: 'colB' }, h('section', { class: 'card tax' }, h('header', null, h('h3', { class: 'said' }, x.w('datesTitle'))), h('div', { class: 'list0' }, row(6, 9), row(12, 9), row(5, 13), row(8, 10)))))];
}
export const waitMemory = () => h('section', { class: 'card memo' }, h('div', { class: 'list0' }, row(9, 16), row(7, 12), row(11, 14)));
export const waitTalk = () => [h('div', { class: 'hero ivh' }, glow(), h('div', { class: 'ivt' }), h('div', { class: 'ivq yet' }, h('h1', null, ph(9)), h('p', null, ph(17)))), h('div', { class: 'ivb' }, h('div', { class: 'opts' }, [[9, 15], [7, 18], [10, 13]].map(([a, b]) => h('div', { class: 'opt yet' }, h('span', { class: 'ri' }), h('span', { class: 'rn' }, h('b', null, ph(a)), h('small', null, ph(b)))))))];

/* Verser la page neuve dans celle qui est là : le vert et les deux colonnes restent les mêmes, leur contenu change. « came » : la
 * première fois, il arrive, et les places vides s'effacent dessous au lieu de disparaître ; ensuite il est simplement à jour. */
const timers = new WeakMap();
const fade = (box, nodes) => { const w = h('div', { class: 'leaving', 'aria-hidden': 'true' }, nodes); box.append(w); setTimeout(() => w.remove(), 260); };
export function pour(el, page, first) {
  const a = el.querySelector('.hero'), b = page.querySelector('.hero'), kept = a.querySelector('.glow'), fresh = b.querySelector('.glow'); if (fresh) fresh.remove();
  a.className = b.className; const old = [...a.childNodes].filter((n) => n !== kept); old.forEach((n) => n.remove()); a.append(...b.childNodes); if (first) fade(a, old);
  for (const s of ['.title', '.colA', '.colB']) { const from = page.querySelector(s), to = el.querySelector(s); if (!to) continue; const was = [...to.childNodes]; to.replaceChildren(...(from ? from.childNodes : [])); if (first && s !== '.title') fade(to, was); }
  el.classList.remove('wait'); el.removeAttribute('aria-busy'); el.classList.toggle('came', !!first); clearTimeout(timers.get(el)); if (first) timers.set(el, setTimeout(() => el.classList.remove('came'), 1600));
  return el;
}
