/* Les figures dessinées du site, dans la langue des figures de l'ancienne
 * landing : de vrais objets vus de près (une salle et ses chaises, des
 * tickets sur leur rail, un portant de caftans, une façade de riad), tracés
 * en SVG au filet clair, posés sur un sol quadrillé, chacun soulevé par une
 * ombre, et une seule chose allumée en menthe : ce que la fonction change.
 * Les vraies captures restent dans le héros.
 *
 * Chaque figure est un viewBox fixe : elle garde ses proportions à toutes
 * les tailles (la scène de assets/site/site.css, « Figures dessinées », lui
 * donne sa place). En arabe, le dessin passe en miroir (le sens de lecture
 * suit la page) mais le texte reste à l'endroit : les formes vivent dans un
 * calque retourné, les mots dans un calque placé par X(). Le mouvement suit
 * l'horloge de 9 s de la marque et l'image au repos est la dernière : le
 * mouvement réduit s'y arrête. Les mots viennent de content/site/figures.mjs. */
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, esc } from './site-chrome.mjs';
import WORDS from '../content/site/figures.mjs';

const ARABIC = /[؀-ۿ]/;
export const MINT = '#7DF2B0';
export const INK = '#04110B';
export const wa = (o) => `rgba(242,245,243,${o})`;
export const ma = (o) => `rgba(125,242,176,${o})`;

/* Les niveaux de trait de l'ancienne landing : allumé, posé, éteint. */
const TIER = {
  hi: { fill: wa(0.075), stroke: wa(0.6) },
  mid: { fill: wa(0.035), stroke: wa(0.4) },
  lo: { fill: wa(0.012), stroke: wa(0.19) },
  acc: { fill: ma(0.1), stroke: ma(0.62) },
  panel: { fill: wa(0.03), stroke: wa(0.13) },
  ghost: { fill: 'none', stroke: wa(0.24), dash: '3 3' },
};

/* Les pictogrammes Material, lus une fois dans assets/icons/material. */
const ICONS = new Map();
function iconPaths(name) {
  if (!ICONS.has(name)) {
    const svg = fs.readFileSync(path.join(ROOT, 'assets/icons/material', `${name}.svg`), 'utf8');
    ICONS.set(name, [...svg.matchAll(/\sd="([^"]+)"/g)].map((m) => m[1]));
  }
  return ICONS.get(name);
}

/* Un nombre écrit comme la caisse l'écrit dans chaque langue. */
export function num(n, locale, dec = 0) {
  const [int, frac] = Math.abs(Number(n)).toFixed(dec).split('.');
  const group = { fr: ' ', en: ',', ar: '.' }[locale];
  const out = int.replace(/\B(?=(\d{3})+(?!\d))/g, group);
  return (Number(n) < 0 ? '−' : '') + (frac ? out + (locale === 'en' ? '.' : ',') + frac : out);
}

/* La largeur d'un mot, à peu près : de quoi tailler une pastille autour. */
export function tw(s, size, { caps = false, mono = false } = {}) {
  const str = String(s);
  if (ARABIC.test(str)) return str.length * size * 0.5;
  let w = 0;
  for (const ch of str) {
    if (mono) w += 0.6;
    else if (/[ilI.,:;'·!|]/.test(ch)) w += 0.27;
    else if (/[mwMW]/.test(ch)) w += 0.82;
    else if (/[A-ZÀ-Ý0-9]/.test(ch)) w += 0.64;
    else if (ch === ' ') w += 0.27;
    else w += 0.53;
  }
  return w * size + (caps ? str.length * size * 0.14 : 0);
}

let SEQ = 0;

/* Le nécessaire à dessin d'une figure : coordonnées logiques (de gauche à
 * droite), trois calques. */
export function kit(locale, W, H) {
  const rtl = locale === 'ar';
  const id = `fx${(++SEQ).toString(36)}`;
  const S = [];
  const T = [];
  const F = [];
  const X = (x) => (rtl ? W - x : x);
  const at = (o) => Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== false).map(([k, v]) => ` ${k}="${v}"`).join('');

  const k = {
    rtl, id, W, H, X,
    /* Un groupe animé couvre les deux calques à la fois. */
    g(cls, fn, { front = false } = {}) {
      const layers = front ? [F, T] : [S, T];
      layers.forEach((l) => l.push(`<g class="${cls}">`));
      fn();
      layers.forEach((l) => l.push('</g>'));
    },
    raw(str, { front = false } = {}) { (front ? F : S).push(str); },
    rect(x, y, w, h, o = {}) {
      S.push(`<rect${at({ x, y, width: w, height: h, rx: o.r, fill: o.fill ?? 'none', stroke: o.stroke, 'stroke-width': o.stroke ? o.sw ?? 1 : undefined, 'stroke-dasharray': o.dash, opacity: o.op, class: o.cls, transform: o.tr })}/>`);
    },
    circ(cx, cy, r, o = {}) {
      S.push(`<circle${at({ cx, cy, r, fill: o.fill ?? 'none', stroke: o.stroke, 'stroke-width': o.stroke ? o.sw ?? 1 : undefined, 'stroke-dasharray': o.dash, opacity: o.op, class: o.cls })}/>`);
    },
    path(d, o = {}) {
      (o.front ? F : S).push(`<path${at({ d, fill: o.fill ?? 'none', stroke: o.stroke, 'stroke-width': o.stroke ? o.sw ?? 1 : undefined, 'stroke-dasharray': o.dash, 'stroke-linecap': o.cap, 'stroke-linejoin': o.join, opacity: o.op, class: o.cls, pathLength: o.len, transform: o.tr })}/>`);
    },
    line(x1, y1, x2, y2, o = {}) {
      S.push(`<line${at({ x1, y1, x2, y2, stroke: o.stroke ?? wa(0.14), 'stroke-width': o.sw ?? 1, 'stroke-dasharray': o.dash, 'stroke-linecap': o.cap, opacity: o.op, class: o.cls })}/>`);
    },
    /* Un objet posé : un corps sombre soulevé par son ombre, puis son filet. */
    body(x, y, w, h, r, tier = 'mid', o = {}) {
      const t = TIER[tier];
      if (t.fill !== 'none') {
        if (!o.flat) S.push(`<rect${at({ x, y, width: w, height: h, rx: r, fill: '#000', filter: `url(#${id}-l)` })}/>`);
        S.push(`<rect${at({ x, y, width: w, height: h, rx: r, fill: `url(#${id}-b)` })}/>`);
      }
      S.push(`<rect${at({ x, y, width: w, height: h, rx: r, fill: o.fill ?? t.fill, stroke: o.stroke ?? t.stroke, 'stroke-width': o.sw ?? 1.25, 'stroke-dasharray': t.dash })}/>`);
      if (tier !== 'ghost' && tier !== 'lo' && w > 2 * r + 8) S.push(`<path d="M${x + r} ${y + 1.2}H${x + w - r}" stroke="${tier === 'acc' ? ma(0.5) : wa(tier === 'panel' ? 0.14 : 0.3)}" stroke-width="1" stroke-linecap="round" opacity=".8"/>`);
    },
    disc(cx, cy, r, tier = 'mid', o = {}) {
      const t = TIER[tier];
      S.push(`<circle${at({ cx, cy, r, fill: '#000', filter: `url(#${id}-l)` })}/>`);
      S.push(`<circle${at({ cx, cy, r, fill: `url(#${id}-b)` })}/>`);
      S.push(`<circle${at({ cx, cy, r, fill: o.fill ?? t.fill, stroke: o.stroke ?? t.stroke, 'stroke-width': o.sw ?? 1.25, 'stroke-dasharray': t.dash })}/>`);
    },
    shape(d, tier = 'mid', o = {}) {
      const t = TIER[tier];
      if (!o.flat) S.push(`<path${at({ d, fill: '#000', filter: `url(#${id}-l)` })}/>`);
      S.push(`<path${at({ d, fill: `url(#${id}-b)` })}/>`);
      S.push(`<path${at({ d, fill: o.fill ?? t.fill, stroke: o.stroke ?? t.stroke, 'stroke-width': o.sw ?? 1.25, 'stroke-dasharray': t.dash, 'stroke-linejoin': 'round' })}/>`);
    },
    glow(cx, cy, r, op = 1) { S.push(`<circle${at({ cx, cy, r, fill: `url(#${id}-g)`, opacity: op })}/>`); },
    /* Le papier d'un ticket : coins hauts arrondis, bas en dents de scie. */
    paper(x, y, w, h, tier = 'mid', { fold = 0, teeth = true } = {}) {
      const t = TIER[tier];
      let d;
      if (teeth) {
        const n = Math.max(4, Math.round(w / 9));
        const step = w / n;
        let zig = '';
        for (let i = n - 1; i >= 0; i--) zig += ` L${(x + i * step + step / 2).toFixed(1)} ${y + h - 4} L${(x + i * step).toFixed(1)} ${y + h}`;
        d = `M${x} ${y + 4} Q${x} ${y} ${x + 4} ${y} L${x + w - 4} ${y} Q${x + w} ${y} ${x + w} ${y + 4} L${x + w} ${y + h}${zig} Z`;
      } else if (fold) {
        d = `M${x} ${y + 5} Q${x} ${y} ${x + 5} ${y} L${x + w - fold} ${y} L${x + w} ${y + fold} L${x + w} ${y + h - 5} Q${x + w} ${y + h} ${x + w - 5} ${y + h} L${x + 5} ${y + h} Q${x} ${y + h} ${x} ${y + h - 5} Z`;
      }
      if (tier !== 'ghost') {
        S.push(`<path d="${d}" fill="#000" filter="url(#${id}-l)"/>`);
        S.push(`<path d="${d}" fill="url(#${id}-p)"/>`);
      }
      S.push(`<path${at({ d, fill: t.fill === 'none' ? 'none' : tier === 'acc' ? ma(0.05) : 'none', stroke: t.stroke, 'stroke-width': 1.1, 'stroke-dasharray': t.dash, 'stroke-linejoin': 'round' })}/>`);
      if (fold) S.push(`<path d="M${x + w - fold} ${y} L${x + w - fold} ${y + fold - 3} Q${x + w - fold} ${y + fold} ${x + w - fold + 3} ${y + fold} L${x + w} ${y + fold}" fill="${wa(0.06)}" stroke="${t.stroke}" stroke-width="1.1" stroke-linejoin="round"/>`);
    },
    /* Un code-barres au trait, toujours le même motif. */
    code(x, y, w, h, op = 0.55, fill) {
      const pat = [2, 1, 1, 2, 3, 1, 1, 1, 2, 2, 1, 3, 1, 1, 2, 1, 3, 2, 1, 1, 1, 2, 1, 1, 3, 1, 2, 1, 1, 2, 2, 1, 1, 3, 1, 1];
      const total = pat.reduce((a, b) => a + b, 0);
      const u = w / total;
      let cx = x;
      let d = '';
      pat.forEach((p, i) => { if (i % 2 === 0) d += `M${cx.toFixed(2)} ${y}h${(p * u).toFixed(2)}v${h}h${(-p * u).toFixed(2)}Z`; cx += p * u; });
      S.push(`<path d="${d}" fill="${fill ?? wa(op)}"/>`);
    },
    /* Un fil pointillé, et l'impulsion qui le parcourt sur l'horloge. */
    wire(d, cls = '') {
      S.push(`<path d="${d}" fill="none" stroke="${wa(0.45)}" stroke-width="1.2" stroke-dasharray="3 4"/>`);
      S.push(`<path d="${d}" pathLength="100" class="k-flow${cls ? ' ' + cls : ''}" fill="none" stroke="${MINT}" stroke-width="1.8" stroke-linecap="round"/>`);
    },
    /* Un mot : placé par X(), ancré au début de la lecture, à l'endroit. */
    t(x, y, s, o = {}) {
      const { size = 11, op = 0.62, anchor = 'start', weight, mono, caps, raw, mid } = o;
      let str = raw ? s : String(s);
      const ar = o.ar ?? (!raw && ARABIC.test(str));
      if (caps && !ar) str = str.toLocaleUpperCase(locale === 'en' ? 'en' : 'fr');
      let a = anchor;
      if (rtl && !ar && anchor !== 'middle') a = anchor === 'start' ? 'end' : 'start';
      const cls = [mono && !ar ? 'm' : '', ar ? 'ar' : '', o.cls || ''].filter(Boolean).join(' ');
      T.push(`<text${at({ x: X(x), y, 'text-anchor': a, 'font-size': size, 'font-weight': weight, fill: o.fill ?? wa(op), 'letter-spacing': caps && !ar ? '.14em' : undefined, direction: ar ? 'rtl' : rtl ? 'ltr' : undefined, 'dominant-baseline': mid ? 'central' : undefined, class: cls || undefined, transform: o.tr })}>${raw ? s : esc(str)}</text>`);
    },
    /* Un montant : le nombre en chasse fixe, « MAD » plus petit derrière. */
    mad(n, dec = 0) { return `${esc(num(n, locale, dec))}<tspan font-size=".62em" fill-opacity=".55" dx=".35em" class="u">MAD</tspan>`; },
    /* L'ancienne valeur barrée puis la nouvelle, dans le sens de lecture de la page. */
    was(old, now, flip = false) { const o = `<tspan fill="${wa(0.5)}" text-decoration="line-through">${esc(old)}</tspan>`; return flip ? `${now}<tspan dx=".5em">${o}</tspan>` : `${o}<tspan dx=".5em">${now}</tspan>`; },
    n(v, dec = 0) { return typeof v === 'string' ? v : num(v, locale, dec); },
    ico(name, cx, cy, size, fill = wa(0.75), o = {}) {
      const s = size / 960;
      const d = iconPaths(name).map((p) => `<path d="${p}"/>`).join('');
      T.push(`<g${at({ class: o.cls })}><g transform="translate(${(X(cx) - size / 2).toFixed(2)} ${(cy - size / 2).toFixed(2)}) scale(${s.toFixed(5)}) translate(0 960)" fill="${fill}">${d}</g></g>`);
    },
    /* Une pastille taillée autour de son mot. */
    pill(x, y, label, o = {}) {
      const { h = 16, size = 8.5, kind = 'line', caps = true, anchor = 'start', pad = 8 } = o;
      const ar = ARABIC.test(String(label));
      const w = Math.round(tw(label, size, { caps: caps && !ar }) + pad * 2);
      const x0 = anchor === 'start' ? x : anchor === 'end' ? x - w : x - w / 2;
      const K = {
        fill: [MINT, 'none', INK],
        acc: [ma(0.12), ma(0.62), MINT],
        line: ['rgba(6,8,7,.92)', wa(0.24), wa(0.74)],
        dim: ['rgba(6,8,7,.92)', wa(0.12), wa(0.42)],
      }[kind];
      S.push(`<rect${at({ x: x0, y, width: w, height: h, rx: h / 2, fill: K[0], stroke: K[1] === 'none' ? undefined : K[1], 'stroke-width': K[1] === 'none' ? undefined : 1 })}/>`);
      k.t(x0 + w / 2, y + h / 2 + 0.5, label, { size, anchor: 'middle', fill: K[2], caps, mid: true, weight: kind === 'fill' ? 600 : 500 });
      return w;
    },
    /* Le texte barré : le trait vit dans le calque des formes. */
    strike(x, y, w, o = {}) { S.push(`<line${at({ x1: x, y1: y, x2: x + w, y2: y, stroke: o.stroke ?? wa(0.45), 'stroke-width': o.sw ?? 1, class: o.cls })}/>`); },
    svg() {
      const defs = `<defs>
<linearGradient id="${id}-b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#121715"/><stop offset="1" stop-color="#060807"/></linearGradient>
<linearGradient id="${id}-p" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#171c1a"/><stop offset="1" stop-color="#0c0f0e"/></linearGradient>
<filter id="${id}-l" x="-40%" y="-40%" width="180%" height="190%"><feGaussianBlur in="SourceAlpha" stdDeviation="7"/><feOffset dy="6"/><feComponentTransfer><feFuncA type="linear" slope=".85"/></feComponentTransfer></filter>
<radialGradient id="${id}-g"><stop offset="0" stop-color="${MINT}" stop-opacity=".3"/><stop offset=".55" stop-color="${MINT}" stop-opacity=".08"/><stop offset="1" stop-color="${MINT}" stop-opacity="0"/></radialGradient>
<radialGradient id="${id}-f" cx=".45" cy=".38" r=".8"><stop offset="0" stop-color="#fff" stop-opacity=".055"/><stop offset=".6" stop-color="#fff" stop-opacity=".015"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
<pattern id="${id}-q" width="22" height="22" patternUnits="userSpaceOnUse"><path d="M22 0V22H0" fill="none" stroke="#fff" stroke-opacity=".035"/></pattern>
<pattern id="${id}-h" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="5" stroke="#fff" stroke-opacity=".32" stroke-width="1.4"/></pattern>
<linearGradient id="${id}-z" x1="1" y1="0" x2="0" y2="0"><stop offset="0" stop-color="${MINT}" stop-opacity=".34"/><stop offset="1" stop-color="${MINT}" stop-opacity="0"/></linearGradient>
</defs>`;
      const flip = rtl ? ` transform="matrix(-1 0 0 1 ${W} 0)"` : '';
      return `<svg class="fx-svg" viewBox="0 0 ${W} ${H}" aria-hidden="true" focusable="false">${defs}<g${flip}>${S.join('')}</g><g class="fx-t">${T.join('')}</g><g${flip}>${F.join('')}</g></svg>`;
    },
  };
  return k;
}

/* Des silhouettes reprises d'une figure à l'autre. */
export const robe = (cx, top, bottom) => `M${cx - 22} ${top} L${cx - 30} ${top + 8} L${cx - 41} ${top + 52} Q${cx - 43} ${top + 61} ${cx - 35} ${top + 62} L${cx - 30} ${top + 60} L${cx - 24} ${top + 34} L${cx - 35} ${bottom} Q${cx} ${bottom + 7} ${cx + 35} ${bottom} L${cx + 24} ${top + 34} L${cx + 30} ${top + 60} L${cx + 35} ${top + 62} Q${cx + 43} ${top + 61} ${cx + 41} ${top + 52} L${cx + 30} ${top + 8} L${cx + 22} ${top} Q${cx} ${top + 10} ${cx - 22} ${top} Z`;
const hanger = (k, cx, railY, shoulderY, stroke = wa(0.5)) => {
  k.path(`M${cx} ${shoulderY - 12} v-5 a6.5 6.5 0 1 1 6.5 -6.5`, { stroke, sw: 1.4, cap: 'round' });
  k.path(`M${cx - 30} ${shoulderY} L${cx} ${shoulderY - 12} L${cx + 30} ${shoulderY}`, { stroke, sw: 1.5, cap: 'round', join: 'round' });
  return railY;
};
export const vase = (cx, top, s = 1) => {
  const X = (dx) => (cx + dx * s).toFixed(1);
  const Y = (dy) => (top + dy * s).toFixed(1);
  return `M${X(-18)} ${Y(0)} Q${X(0)} ${Y(-4)} ${X(18)} ${Y(0)} L${X(16)} ${Y(10)} Q${X(12)} ${Y(16)} ${X(14)} ${Y(30)} Q${X(56)} ${Y(50)} ${X(56)} ${Y(94)} Q${X(58)} ${Y(140)} ${X(26)} ${Y(160)} L${X(22)} ${Y(170)} L${X(-22)} ${Y(170)} L${X(-26)} ${Y(160)} Q${X(-58)} ${Y(140)} ${X(-56)} ${Y(94)} Q${X(-56)} ${Y(50)} ${X(-14)} ${Y(30)} Q${X(-12)} ${Y(16)} ${X(-16)} ${Y(10)} Z`;
};

export function figure(name, locale, alt, cls = '') {
  const w = WORDS[locale];

  const FIG = {
    /* La salle : huit tables vues du plafond, la table 4 demande l'addition. */
    salle() {
      const s = w.salle;
      const k = kit(locale, 480, 260);
      const room = [12, 16, 318, 228];
      k.rect(...room, { r: 18, fill: `url(#${k.id}-f)` });
      k.rect(...room, { r: 18, fill: `url(#${k.id}-q)` });
      k.rect(...room, { r: 18, stroke: wa(0.14), sw: 1.4 });
      const chair = (x, y, rot, op) => k.rect(-9, -3, 18, 6, { r: 3, fill: op, tr: `translate(${x} ${y}) rotate(${rot})` });
      const C = { hi: wa(0.44), mid: wa(0.3), lo: wa(0.12) };
      const table = (x, y, wd, ht, tier, label, seats) => {
        seats.forEach(([cx, cy, r]) => chair(cx, cy, r, C[tier]));
        k.body(x, y, wd, ht, 8, tier);
        k.t(x + wd / 2, y + ht / 2 + 0.5, label, { size: 10, mono: true, anchor: 'middle', mid: true, fill: { hi: wa(0.62), mid: wa(0.42), lo: wa(0.22) }[tier] });
      };
      table(46, 36, 48, 36, 'mid', '01', [[104, 54, 90]]);
      table(46, 100, 48, 36, 'hi', '02', [[104, 118, 90]]);
      table(46, 164, 48, 36, 'mid', '03', [[104, 182, 90]]);
      table(152, 176, 62, 40, 'mid', '05', [[170, 168, 0], [196, 168, 0], [170, 224, 0], [196, 224, 0]]);
      table(252, 40, 56, 40, 'hi', '06', [[242, 60, 90], [318, 60, 90]]);
      table(252, 108, 56, 40, 'mid', '07', [[242, 128, 90], [318, 128, 90]]);
      table(252, 176, 56, 40, 'mid', '08', [[242, 196, 90], [318, 196, 90]]);
      // La table 4, ronde, six couverts : elle demande l'addition.
      k.glow(182, 104, 96);
      for (let i = 0; i < 6; i++) {
        const a = (i * 60 * Math.PI) / 180;
        chair((182 + Math.sin(a) * 49).toFixed(2), (104 - Math.cos(a) * 49).toFixed(2), i * 60, ma(0.7));
      }
      k.disc(182, 104, 36, 'acc');
      k.circ(182, 104, 36, { stroke: MINT, sw: 1.4, cls: 'k-ring' });
      k.t(182, 104.5, '04', { size: 12, mono: true, anchor: 'middle', mid: true, fill: MINT, weight: 500 });
      // L'addition de la table 4, reliée à sa table.
      k.wire('M219 92 C 270 92 290 92 344 92');
      k.body(344, 32, 126, 196, 12, 'panel');
      k.circ(359, 52, 3, { fill: wa(0.55) });
      k.t(368, 55.5, s.table, { size: 9.5, mono: true, caps: true, op: 0.75 });
      s.items.forEach(([dish, p], i) => {
        k.t(358, 82 + i * 22, dish, { size: 10.5, op: 0.82 });
        k.t(456, 82 + i * 22, k.n(p), { size: 10.5, mono: true, anchor: 'end', op: 0.7 });
      });
      k.pill(358, 114, s.served, { kind: 'line', size: 9.5, h: 18, caps: false });
      k.line(358, 146, 456, 146, { stroke: wa(0.18), dash: '3 3' });
      k.t(358, 178, s.total, { size: 10, op: 0.55 });
      k.t(456, 178, k.mad(103), { raw: true, size: 17, mono: true, anchor: 'end', op: 0.95, weight: 500 });
      k.g('k-in', () => {
        k.rect(358, 190, 98, 24, { r: 12, fill: MINT });
        k.t(407, 202.5, s.bill, { size: 10.5, anchor: 'middle', mid: true, fill: INK, weight: 600 });
      });
      return k.svg();
    },

    /* Les échanges : un bouton par cas, le ticket garde la trace, l'avoir sort. */
    echange() {
      const e = w.echange;
      const k = kit(locale, 480, 260);
      e.modes.forEach((m, i) => {
        const y = 46 + i * 42;
        const tier = i === 1 ? 'acc' : i === 2 ? 'mid' : 'lo';
        k.body(24, y, 112, 30, 15, tier);
        k.t(80, y + 15.5, m, { size: 11, anchor: 'middle', mid: true, fill: i === 1 ? MINT : wa(i === 2 ? 0.8 : 0.45), weight: i === 1 ? 600 : undefined });
      });
      k.paper(160, 22, 172, 212, 'mid');
      k.circ(175, 42, 3, { fill: MINT });
      k.t(184, 45.5, e.title, { size: 8.5, mono: true, caps: true, op: 0.6 });
      k.t(174, 76, e.item, { size: 11, op: 0.42 });
      k.strike(174, 72.5, tw(e.item, 11));
      k.t(318, 76, k.n(450), { size: 11, mono: true, anchor: 'end', op: 0.42 });
      k.ico('swap_horiz', 181, 96, 15, MINT);
      k.t(194, 100, e.next, { size: 11, op: 0.92 });
      k.t(318, 100, k.n(450), { size: 11, mono: true, anchor: 'end', op: 0.88 });
      k.t(174, 124, e.gesture, { size: 11, op: 0.64 });
      k.t(318, 124, k.n(-50), { size: 11, mono: true, anchor: 'end', op: 0.75 });
      k.t(174, 139, e.by, { size: 8.5, op: 0.38 });
      k.line(174, 154, 318, 154, { stroke: wa(0.18), dash: '3 3' });
      k.rect(174, 168, 92, 4, { r: 2, fill: wa(0.1) });
      k.rect(174, 178, 60, 4, { r: 2, fill: wa(0.08) });
      k.code(174, 194, 144, 22, 0.5);
      k.wire('M332 112 L354 112', 'd1');
      k.g('k-in d1', () => {
        k.glow(410, 124, 92);
        k.body(354, 84, 112, 76, 12, 'acc');
        k.rect(368, 98, 20, 15, { r: 3, fill: ma(0.25), stroke: ma(0.6) });
        k.line(368, 105.5, 388, 105.5, { stroke: ma(0.6) });
        k.ico('redeem', 450, 106, 15, MINT);
        k.t(368, 133, e.credit, { size: 9, caps: true, mono: true, op: 0.7 });
        k.t(368, 151, k.mad(350), { raw: true, size: 16, mono: true, fill: MINT, weight: 500 });
      });
      return k.svg();
    },

    /* La fiche client : chaque achat sur sa ligne de temps, la carte de fidélité. */
    client() {
      const c = w.client;
      const k = kit(locale, 480, 260);
      k.glow(46, 44, 50, 0.8);
      k.disc(46, 44, 19, 'acc');
      k.ico('apartment', 46, 44, 18, MINT);
      k.t(76, 41, c.name, { size: 14, op: 0.94, weight: 500 });
      k.t(76, 58, c.city, { size: 9.5, op: 0.42 });
      k.pill(300, 31, c.invoice, { kind: 'line', size: 7.5, h: 15, anchor: 'end' });
      k.line(46, 84, 46, 236, { stroke: wa(0.14) });
      c.rows.forEach(([d, what, amt], i) => {
        const y = 102 + i * 48;
        if (i === 0) { k.glow(46, y + 6, 22); k.circ(46, y + 6, 5, { fill: MINT }); k.circ(46, y + 6, 5, { stroke: MINT, cls: 'k-ring' }); } else k.circ(46, y + 6, 4.5, { fill: '#070908', stroke: wa(0.35), sw: 1.2 });
        k.t(64, y + 1, d, { size: 8.5, mono: true, caps: true, op: 0.42 });
        k.t(64, y + 19, what, { size: 11.5, op: i === 0 ? 0.92 : 0.72 });
        k.t(300, y + 19, k.mad(amt), { raw: true, size: 11.5, mono: true, anchor: 'end', op: i === 0 ? 0.9 : 0.62 });
      });
      // La carte de fidélité.
      k.glow(394, 124, 110, 0.85);
      k.body(326, 70, 138, 104, 14, 'acc');
      k.ico('star', 346, 92, 14, MINT);
      k.t(360, 96, c.loyalty, { size: 8.5, mono: true, caps: true, op: 0.75 });
      for (let i = 0; i < 6; i++) {
        const cx = 360 + (i % 3) * 35;
        const cy = 126 + Math.floor(i / 3) * 30;
        if (i < 4) { k.circ(cx, cy, 10, { fill: wa(0.62) }); k.ico('check', cx, cy, 12, INK); } else if (i === 4) k.g('k-in d1', () => { k.circ(cx, cy, 10, { fill: MINT }); k.ico('check', cx, cy, 12, INK); }); else k.circ(cx, cy, 10, { stroke: wa(0.3), dash: '2 3' });
      }
      return k.svg();
    },

    /* Les calendriers des plateformes, chambre par chambre, synchronisés. */
    canaux() {
      const c = w.canaux;
      const k = kit(locale, 480, 260);
      k.body(14, 16, 364, 228, 14, 'panel');
      k.circ(31, 38, 3, { fill: MINT });
      k.t(40, 41.5, c.title, { size: 8.5, mono: true, caps: true, op: 0.6 });
      const x0 = 72;
      const cw = 42;
      c.days.forEach((d, i) => {
        const cx = x0 + i * cw + cw / 2;
        if (i === 2) k.circ(cx, 64, 10, { fill: ma(0.16), stroke: ma(0.5) });
        k.t(cx, 64.5, d, { size: 9, mono: true, anchor: 'middle', mid: true, fill: i === 2 ? MINT : wa(0.42) });
      });
      const today = x0 + 2.5 * cw;
      k.line(today, 78, today, 232, { stroke: ma(0.4) });
      const style = [
        { fill: wa(0.16), stroke: wa(0.4) },
        { fill: `url(#${k.id}-h)`, stroke: wa(0.4) },
        { fill: 'rgba(6,8,7,.9)', stroke: wa(0.5), dash: '3 3' },
        { fill: ma(0.18), stroke: ma(0.65) },
      ];
      const stays = [[0, 0, 3, 0], [0, 4, 3, 3], [1, 1, 4, 1], [2, 0, 2, 2], [2, 3, 3, 0], [3, 2, 5, 3]];
      c.rooms.forEach((room, r) => {
        const yc = 100 + r * 38;
        k.line(28, yc + 19, 364, yc + 19, { stroke: wa(0.05) });
        k.t(30, yc + 4, room, { size: 10, mono: true, op: 0.55 });
        stays.filter((st) => st[0] === r).forEach(([, from, len, ch]) => {
          const draw = () => k.rect(x0 + from * cw + 3, yc - 10, len * cw - 6, 20, { r: 6, ...style[ch] });
          if (r === 1) k.g('k-in', draw); else draw();
        });
      });
      // La synchro et la légende des canaux.
      k.glow(428, 58, 50, 0.9);
      k.disc(428, 58, 20, 'acc');
      k.ico('sync_alt', 428, 58, 18, MINT, { cls: 'k-spin' });
      k.t(428, 96, c.sync, { size: 8.5, anchor: 'middle', op: 0.55 });
      c.channels.forEach((ch, i) => {
        const y = 128 + i * 26;
        k.rect(392, y - 6, 16, 11, { r: 3, ...style[i] });
        k.t(414, y + 3.5, ch, { size: 9, op: i === 3 ? 0.85 : 0.6 });
      });
      return k.svg();
    },

    /* La façade du riad : deux étages, des fenêtres en arc, un changement de chambre. */
    chambres() {
      const c = w.chambres;
      const k = kit(locale, 480, 260);
      k.line(52, 214, 464, 214, { stroke: wa(0.22), sw: 1.2 });
      k.rect(76, 54, 364, 160, { fill: `url(#${k.id}-b)`, stroke: wa(0.3), sw: 1.25 });
      k.rect(76, 54, 364, 160, { fill: `url(#${k.id}-q)` });
      k.rect(70, 46, 376, 9, { r: 2, fill: wa(0.07), stroke: wa(0.28) });
      k.line(76, 134, 440, 134, { stroke: wa(0.22) });
      const states = { 2: ['busy', 'free', 'busy', 'out', 'clean'], 1: ['busy', 'busy', 'free', 'busy', 'clean'] };
      // Une icône par état ; le seul contour pointillé est la chambre que le client vient de quitter.
      const ICON = { busy: 'bed', free: 'key', out: 'door_open', clean: 'cleaning_services' };
      [2, 1].forEach((floor) => {
        const top = floor === 2 ? 54 : 134;
        k.t(62, top + 44, c.floors[floor - 1], { size: 10, mono: true, caps: true, op: 0.62, anchor: 'end' });
        states[floor].forEach((st, i) => {
          const no = floor * 100 + i + 1;
          const x = 84 + i * 72;
          const hot = no === 203;
          const from = no === 104;
          const arch = `M${x + 14} ${top + 70} V${top + 34} A22 22 0 0 1 ${x + 58} ${top + 34} V${top + 70} Z`;
          if (hot) k.glow(x + 36, top + 44, 70);
          const tier = hot ? 'acc' : from || st === 'free' ? 'lo' : 'mid';
          k.shape(arch, tier, { flat: true, fill: hot ? ma(0.16) : st === 'busy' ? wa(0.07) : undefined });
          k.line(x + 14, top + 70, x + 58, top + 70, { stroke: wa(0.3), sw: 1.4 });
          k.ico(from ? 'key' : ICON[st], x + 36, top + 40, 15, hot ? MINT : wa(st === 'busy' ? 0.6 : 0.45));
          k.t(x + 36, top + 62, String(no), { size: 9.5, mono: true, anchor: 'middle', fill: hot ? MINT : wa(0.6), weight: hot ? 600 : undefined });
        });
      });
      // La légende des états, au-dessus de la façade.
      let lx = 76;
      ['bed', 'key', 'door_open', 'cleaning_services'].forEach((ic, i) => {
        k.ico(ic, lx + 7, 22, 13, wa(0.6));
        k.t(lx + 18, 26, c.states[i], { size: 10, op: 0.62 });
        lx += 18 + tw(c.states[i], 10) + 22;
      });
      // Le déménagement depuis la 104 : la note suit le client.
      k.path('M336 186 C 372 140, 330 118, 284 104', { stroke: MINT, sw: 1.5, cap: 'round', dash: '4 4', front: true });
      k.path('M292 100 L283 104 L290 111', { stroke: MINT, sw: 1.5, cap: 'round', join: 'round', front: true });
      k.g('k-in d2', () => k.pill(258, 226, `${c.move} · 104 ${locale === 'ar' ? '←' : '→'} 203`, { kind: 'line', size: 10, h: 22, anchor: 'middle', caps: false }));
      return k.svg();
    },

    /* La note du séjour, partagée en deux factures : l'agence et le client. */
    note() {
      const o = w.note;
      const k = kit(locale, 480, 260);
      const total = o.rows.reduce((a, [, p]) => a + p, 0);
      k.paper(22, 18, 196, 222, 'mid', { teeth: false, fold: 18 });
      k.circ(37, 41, 3, { fill: MINT });
      k.t(46, 44.5, o.title, { size: 8, mono: true, caps: true, op: 0.6 });
      o.rows.forEach(([l, p], i) => {
        k.t(36, 78 + i * 24, l, { size: 10.5, op: 0.8 });
        k.t(204, 78 + i * 24, k.n(p), { size: 10.5, mono: true, anchor: 'end', op: 0.7 });
      });
      k.line(36, 146, 204, 146, { stroke: wa(0.18), dash: '3 3' });
      k.t(36, 174, o.total, { size: 11, op: 0.52 });
      k.t(204, 176, k.mad(total), { raw: true, size: 17, mono: true, anchor: 'end', op: 0.95, weight: 500 });
      k.code(36, 200, 168, 22, 0.42);
      k.wire('M218 128 C 254 128 252 74 290 74', 'd1');
      k.wire('M218 128 C 254 128 252 186 290 186', 'd2');
      [[o.agency, '0142', 1950, 30, 'd1'], [o.guest, '0143', 300, 142, 'd2']].forEach(([who, no, amt, y, d]) => {
        k.g(`k-in ${d}`, () => {
          k.glow(372, y + 44, 80, 0.6);
          k.paper(290, y, 166, 88, 'hi', { teeth: false, fold: 14 });
          k.t(304, y + 25, who, { size: 12, op: 0.94, weight: 500 });
          k.t(304, y + 41, `${o.invoice} ${no}`, { size: 8.5, mono: true, op: 0.45 });
          k.rect(304, y + 52, 70, 3, { r: 1.5, fill: wa(0.1) });
          k.rect(304, y + 60, 48, 3, { r: 1.5, fill: wa(0.07) });
          k.t(442, y + 76, k.mad(amt), { raw: true, size: 15, mono: true, anchor: 'end', fill: MINT, weight: 500 });
        });
      });
      return k.svg();
    },

    /* Le retrait : le téléphone lit le ticket, les pièces se cochent, le reste dû s'affiche. */
    retrait() {
      const r = w.retrait;
      const k = kit(locale, 480, 260);
      k.body(24, 16, 128, 228, 22, 'hi');
      k.rect(31, 23, 114, 214, { r: 16, fill: '#050706', stroke: wa(0.06) });
      k.rect(74, 29, 28, 6, { r: 3, fill: wa(0.14) });
      k.raw('<g transform="rotate(-6 88 124)">');
      k.paper(60, 72, 56, 100, 'mid');
      k.rect(68, 84, 32, 3, { r: 1.5, fill: wa(0.18) });
      k.rect(68, 93, 22, 3, { r: 1.5, fill: wa(0.12) });
      k.rect(68, 102, 28, 3, { r: 1.5, fill: wa(0.12) });
      k.code(66, 124, 44, 22, 0.6);
      k.raw('</g>');
      [[48, 62, 1, 1], [128, 62, -1, 1], [48, 184, 1, -1], [128, 184, -1, -1]].forEach(([x, y, sx, sy]) => k.path(`M${x} ${y + sy * 14} V${y} H${x + sx * 14}`, { stroke: MINT, sw: 2, cap: 'round', join: 'round' }));
      k.g('k-beam', () => { k.glow(88, 134, 30, 0.8); k.line(50, 134, 126, 134, { stroke: MINT, sw: 1.6, cap: 'round' }); });
      k.t(88, 214, r.scan, { size: 8.5, anchor: 'middle', op: 0.55 });
      k.wire('M152 124 L196 124');
      k.body(196, 20, 260, 222, 14, 'panel');
      k.circ(213, 42, 3, { fill: MINT });
      k.t(222, 45.5, r.title, { size: 8.5, mono: true, caps: true, op: 0.6 });
      r.pieces.forEach((p, i) => {
        const y = 78 + i * 28;
        k.rect(212, y - 12, 16, 16, { r: 4, stroke: wa(0.3) });
        k.g(`k-in${i ? ' d' + i : ''}`, () => { k.rect(212, y - 12, 16, 16, { r: 4, fill: MINT }); k.ico('check', 220, y - 4, 13, INK); });
        k.t(238, y, p, { size: 11.5, op: 0.88 });
      });
      k.line(212, 156, 440, 156, { stroke: wa(0.18), dash: '3 3' });
      k.t(212, 178, r.paid, { size: 10.5, op: 0.5 });
      k.t(440, 178, k.n(100), { size: 10.5, mono: true, anchor: 'end', op: 0.6 });
      k.t(212, 200, r.due, { size: 11.5, op: 0.72 });
      k.t(440, 202, k.mad(85), { raw: true, size: 17, mono: true, anchor: 'end', op: 0.97, weight: 500 });
      k.g('k-in d3', () => {
        k.rect(212, 212, 228, 22, { r: 11, fill: ma(0.12), stroke: ma(0.62) });
        k.t(326, 223.5, r.give, { size: 10.5, anchor: 'middle', mid: true, fill: MINT, weight: 600 });
      });
      return k.svg();
    },

    /* Le ticket, imprimé dans la langue choisie à gauche (site.js le change),
     * sous une imprimante thermique dessinée. */
    langs() {
      const printer = `<svg class="fx-printer" viewBox="0 0 320 70" aria-hidden="true" focusable="false"><defs><linearGradient id="pr-b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1a201d"/><stop offset="1" stop-color="#070908"/></linearGradient></defs><rect x="4" y="4" width="312" height="58" rx="16" fill="url(#pr-b)" stroke="${wa(0.4)}" stroke-width="1.25"/><rect x="18" y="14" width="200" height="4" rx="2" fill="${wa(0.08)}"/><circle cx="288" cy="22" r="4" fill="${MINT}"/><circle cx="288" cy="22" r="9" fill="${MINT}" opacity=".18"/><rect x="44" y="44" width="232" height="8" rx="4" fill="#020302" stroke="${wa(0.16)}"/></svg>`;
      return printer + ['ar', 'fr', 'en'].map((lang) => {
        const l = WORDS[lang].langs;
        const m = `<bdi dir="ltr" class="fx-mad">${num(1850, lang)}<small>MAD</small></bdi>`;
        return `<span class="fx-ticket${lang === 'ar' ? ' is-on' : ''}" data-lang="${lang}" lang="${lang}" dir="${lang === 'ar' ? 'rtl' : 'ltr'}">
          <span class="fx-logo">kiwi</span><span class="fx-bar"></span>
          <span class="fx-rule"></span>
          <span class="fx-row"><b dir="ltr">${esc(l.item)}</b>${m}</span>
          <span class="fx-row fx-soft"><span>${esc(l.variant)}</span></span>
          <span class="fx-rule"></span>
          <span class="fx-row fx-big"><span>${esc(l.due)}</span>${m}</span>
          <span class="fx-rule"></span>
          <span class="fx-thanks">${esc(l.thanks)}</span>
          <span class="fx-code"></span>
        </span>`;
      }).join('');
    },
  };

  if (!FIG[name]) throw new Error(`figure inconnue : ${name}`);
  const rtl = locale === 'ar' ? ' is-rtl' : '';
  return `<figure class="fx fx--${name}${rtl}${cls ? ' ' + cls : ''}" role="img" aria-label="${esc(alt)}"><span class="fx-stage" aria-hidden="true">${FIG[name]()}</span></figure>`;
}
