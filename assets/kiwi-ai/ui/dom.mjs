/* Kiwi AI · fabriquer l'écran. h('div', { class, onclick }, …) ; rien ne passe par innerHTML : un nom
 * de client ou une note de facture ne peut pas devenir du code. */
import { ICONS } from 'kiwi:icons';

const NS = 'http://www.w3.org/2000/svg', SVG = new Set(['svg', 'path', 'g', 'rect', 'circle', 'line', 'polyline', 'polygon', 'defs', 'linearGradient', 'radialGradient', 'stop', 'clipPath', 'pattern']);
export function h(tag, props, ...kids) {
  const svg = SVG.has(tag), el = svg ? document.createElementNS(NS, tag) : document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.setAttribute('class', Array.isArray(v) ? v.filter(Boolean).join(' ') : v);
    else if (k === 'style' && typeof v === 'object') { for (const [p, x] of Object.entries(v)) if (x != null) el.style.setProperty(p, String(x)); }
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value' || k === 'checked' || k === 'disabled') el[k] = v;
    else el.setAttribute(k, v === true ? '' : k === 'placeholder' ? tie(String(v)) : String(v));
  }
  return put(el, kids);
}
/* En arabe, le signe d'un écart passait derrière son nombre (« 21,4%+ ») et la flèche allait du nouveau prix vers l'ancien. */
let rtl = false; export const mirror = (on) => { rtl = !!on; };
/* « Lina Saidi من 28 دجنبر : 25 ساعة » se lit de droite à gauche : le navigateur (dir=auto) suivait le premier mot, un nom en lettres latines. Les mots comptent, pas les noms : un nom porte une majuscule. */
export const reads = (t) => { const s = String(t || ''); return (s.match(/[\u0621-\u064a]+/g) || []).length > (s.match(/(?<!\p{L})\p{Ll}[\p{L}’']+/gu) || []).filter((w) => !/[\u0621-\u064a]/.test(w)).length ? 'rtl' : 'ltr'; };
const SIGNED = /(^|[\s(«:،])([+\u2212]\d(?:[\d\u00a0\u202f.,]*\d)?%?)/g, sided = (s) => (rtl ? s.replace(/\u2192/g, '\u2190') : s).replace(SIGNED, '$1\u2066$2\u2069');
/* Un signe de ponctuation ne commence jamais une ligne, et « 5 000 » reste d'un bloc : en arabe, l'espace ordinaire le retournait en « 000 5 ». */
const groups = (s) => s.replace(/(^|\D)(\d{1,3}(?: \d{3})+)(?!\d)/g, (m, a, n) => a + n.replace(/ /g, '\u202f'));
export const tie = (s) => { const t = groups(s).replace(/ (?=[?!:;»])/g, '\u00a0').replace(/« /g, '«\u00a0'); return rtl || /[\u0621-\u064a]/.test(t) ? sided(t) : t; };
export function put(el, kids) { for (const k of kids.flat(Infinity)) if (k != null && k !== false && k !== '') el.append(k.nodeType ? k : tie(String(k))); return el; }
export const fill = (el, ...kids) => { el.replaceChildren(); return put(el, kids); };
/* Un seul jeu d'icônes : Material Symbols, tel quel. Les flèches se retournent en arabe. */
const FLIP = new Set(['arrow_forward', 'arrow_back', 'chevron_right', 'chevron_left', 'north_east', 'send', 'reply', 'trending_up', 'trending_down', 'list', 'sort']);
export const icon = (name, cls) => { if (!ICONS[name]) console.error('icône absente du fichier : ' + name); return h('svg', { class: ['ic', FLIP.has(name) && 'flip', cls], viewBox: '0 -960 960 960', 'aria-hidden': 'true' }, h('path', { d: ICONS[name] || '' })); };
/* **gras**, sauts de ligne et listes (« - », « 1. ») ; le reste est du texte nu. */
const bold = (line) => line.split(/\*\*(.+?)\*\*/g).map((s, j) => (j % 2 ? h('b', null, s) : s));
export function rich(text) {
  const out = []; for (const para of String(text || '').split(/\n{2,}/)) {
    let lines = [], list = null; const flush = () => { if (lines.length) out.push(h('p', null, lines.flatMap((l, i) => [i ? h('br') : null, ...bold(l)]))); lines = []; };
    for (const l of para.split('\n')) { const m = /^\s*(?:([-•*])|(\d{1,2})[.)])\s+(.+)$/.exec(l); if (!m) { if (l.trim()) { list = null; lines.push(l); } continue; } flush(); const kind = m[2] ? 'ol' : 'ul'; if (!list || list.tagName.toLowerCase() !== kind) { const last = out[out.length - 1]; list = last && !lines.length && last.tagName.toLowerCase() === kind ? last : h(kind); if (list !== last) out.push(list); } list.append(h('li', null, bold(m[3]))); }
    flush();
  }
  return out;
}
let ids = 0;
/* Le K : deux feuilles. Il s'illumine pendant que Kiwi AI travaille. */
/* La lueur d'un grand verre. Immobile : son va-et-vient de 22 secondes ne se voyait pas, et faisait dessiner le téléphone sans arrêt. */
export const glow = () => h('div', { class: 'glow' });
export function mark(cls) {
  const id = 'k' + ++ids, A = 'M935.32,688.15c7.49,10.9,1.04,23.35-5.46,31.05l-18.53,21.95-32.55,33.68-11.99,12.06-25.55,24.66-72.05,70.94c-36.74,36.17-86.58,56.73-139.14,58.85l-159.05-.12-117.34-1.35c-26.98-.31-49.32-16.3-67.68-34.09l-37.86-36.7-41.1-41.08-11.8-12.48-64.54-65.74-12.13-14.02c-14.8-17.1-23.36-39.67-25.36-62.46l-1.95-22.13-2.21-32.47-.1-543.27c15.03,9.71,23.85,20.45,34.68,31.06l29.32,28.72,30.18,28.17,38.22,35.99,35.86,34.37,14.11,14.09,35.47,36.73c25.93,29.94,44,64.11,51.17,103.79l-.48,394.96c-.02,15.61-4.1,29.66.16,44.71l.3,59.29,3.94,5.99c1.09,1.66,6.66.3,8.42-.62l61.71-63.11,112.24-111.95c19.39-19.34,45.03-30.72,70.76-37.56l18.27-4.86,274.4-.07c9.66,0,22.46,5.41,27.67,12.99Z', B = 'M736.88,1266.87l-47.59-2.35-23.23-4.44c-37.93-7.25-67.6-29.39-94.33-56.27l-144.88-145.68c-7.58-7.62-14.23-18.07-16.71-27.03-3.73-13.47,3.05-24.5,15.69-26.92l18.49-3.53,213.01.15c51.57,8.68,96.13,29.19,130.36,67.51l13.01,11,65.63,65.13,119.03,119.89-153.08,2.04-95.41.5Z';
  return h('svg', { class: ['mark', cls], viewBox: '90 60 900 1230', 'aria-hidden': 'true' },
    h('defs', null, h('clipPath', { id }, h('path', { d: A }), h('path', { d: B })), h('linearGradient', { id: id + 'g', x1: 0, y1: 0, x2: 1, y2: 0 }, h('stop', { offset: 0, 'stop-color': '#fff', 'stop-opacity': 0 }), h('stop', { offset: 0.5, 'stop-color': '#fff', 'stop-opacity': 0.95 }), h('stop', { offset: 1, 'stop-color': '#fff', 'stop-opacity': 0 }))),
    h('path', { class: 'mk1', d: A }), h('path', { class: 'mk2', d: B }), h('g', { 'clip-path': `url(#${id})` }, h('rect', { class: 'mkl', x: -900, y: 0, width: 700, height: 1350, fill: `url(#${id}g)` })));
}
