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
const MINT = '#7DF2B0';
const INK = '#04110B';
const wa = (o) => `rgba(242,245,243,${o})`;
const ma = (o) => `rgba(125,242,176,${o})`;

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
function num(n, locale, dec = 0) {
  const [int, frac] = Math.abs(Number(n)).toFixed(dec).split('.');
  const group = { fr: ' ', en: ',', ar: '.' }[locale];
  const out = int.replace(/\B(?=(\d{3})+(?!\d))/g, group);
  return (Number(n) < 0 ? '−' : '') + (frac ? out + (locale === 'en' ? '.' : ',') + frac : out);
}

/* La largeur d'un mot, à peu près : de quoi tailler une pastille autour. */
function tw(s, size, { caps = false, mono = false } = {}) {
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
function kit(locale, W, H) {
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
      if (t.fill !== 'none') S.push(`<rect${at({ x, y, width: w, height: h, rx: r, fill: `url(#${id}-b)`, filter: o.flat ? undefined : `url(#${id}-l)` })}/>`);
      S.push(`<rect${at({ x, y, width: w, height: h, rx: r, fill: o.fill ?? t.fill, stroke: o.stroke ?? t.stroke, 'stroke-width': o.sw ?? 1.25, 'stroke-dasharray': t.dash })}/>`);
      if (tier !== 'ghost' && tier !== 'lo' && w > 2 * r + 8) S.push(`<path d="M${x + r} ${y + 1.2}H${x + w - r}" stroke="${tier === 'acc' ? ma(0.5) : wa(tier === 'panel' ? 0.14 : 0.3)}" stroke-width="1" stroke-linecap="round" opacity=".8"/>`);
    },
    disc(cx, cy, r, tier = 'mid', o = {}) {
      const t = TIER[tier];
      S.push(`<circle${at({ cx, cy, r, fill: `url(#${id}-b)`, filter: `url(#${id}-l)` })}/>`);
      S.push(`<circle${at({ cx, cy, r, fill: o.fill ?? t.fill, stroke: o.stroke ?? t.stroke, 'stroke-width': o.sw ?? 1.25, 'stroke-dasharray': t.dash })}/>`);
    },
    shape(d, tier = 'mid', o = {}) {
      const t = TIER[tier];
      S.push(`<path${at({ d, fill: `url(#${id}-b)`, filter: o.flat ? undefined : `url(#${id}-l)` })}/>`);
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
      S.push(`<path d="${d}" fill="url(#${id}-p)" filter="url(#${id}-l)"/>`);
      S.push(`<path${at({ d, fill: t.fill === 'none' ? 'none' : tier === 'acc' ? ma(0.05) : 'none', stroke: t.stroke, 'stroke-width': 1.1, 'stroke-linejoin': 'round' })}/>`);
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
      S.push(`<path d="${d}" fill="none" stroke="${wa(0.2)}" stroke-width="1" stroke-dasharray="2 4"/>`);
      S.push(`<path d="${d}" pathLength="100" class="k-flow${cls ? ' ' + cls : ''}" fill="none" stroke="${MINT}" stroke-width="1.8" stroke-linecap="round"/>`);
    },
    /* Un mot : placé par X(), ancré au début de la lecture, à l'endroit. */
    t(x, y, s, o = {}) {
      const { size = 11, op = 0.62, anchor = 'start', weight, mono, caps, raw, mid } = o;
      let str = raw ? s : String(s);
      const ar = !raw && ARABIC.test(str);
      if (caps && !ar) str = str.toLocaleUpperCase(locale === 'en' ? 'en' : 'fr');
      let a = anchor;
      if (rtl && !ar && anchor !== 'middle') a = anchor === 'start' ? 'end' : 'start';
      const cls = [mono && !ar ? 'm' : '', ar ? 'ar' : '', o.cls || ''].filter(Boolean).join(' ');
      T.push(`<text${at({ x: X(x), y, 'text-anchor': a, 'font-size': size, 'font-weight': weight, fill: o.fill ?? wa(op), 'letter-spacing': caps && !ar ? '.14em' : undefined, direction: ar ? 'rtl' : rtl ? 'ltr' : undefined, 'dominant-baseline': mid ? 'central' : undefined, class: cls || undefined, transform: o.tr })}>${raw ? s : esc(str)}</text>`);
    },
    /* Un montant : le nombre en chasse fixe, « MAD » plus petit derrière. */
    mad(n, dec = 0) { return `${esc(num(n, locale, dec))}<tspan font-size=".62em" fill-opacity=".55" dx=".35em" class="u">MAD</tspan>`; },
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
<filter id="${id}-l" x="-40%" y="-40%" width="180%" height="190%"><feDropShadow dx="0" dy="6" stdDeviation="7" flood-color="#000" flood-opacity=".85"/></filter>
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
const robe = (cx, top, bottom) => `M${cx - 22} ${top} L${cx - 30} ${top + 8} L${cx - 41} ${top + 52} Q${cx - 43} ${top + 61} ${cx - 35} ${top + 62} L${cx - 30} ${top + 60} L${cx - 24} ${top + 34} L${cx - 35} ${bottom} Q${cx} ${bottom + 7} ${cx + 35} ${bottom} L${cx + 24} ${top + 34} L${cx + 30} ${top + 60} L${cx + 35} ${top + 62} Q${cx + 43} ${top + 61} ${cx + 41} ${top + 52} L${cx + 30} ${top + 8} L${cx + 22} ${top} Q${cx} ${top + 10} ${cx - 22} ${top} Z`;
const hanger = (k, cx, railY, shoulderY, stroke = wa(0.5)) => {
  k.path(`M${cx} ${shoulderY - 12} v-5 a6.5 6.5 0 1 1 6.5 -6.5`, { stroke, sw: 1.4, cap: 'round' });
  k.path(`M${cx - 30} ${shoulderY} L${cx} ${shoulderY - 12} L${cx + 30} ${shoulderY}`, { stroke, sw: 1.5, cap: 'round', join: 'round' });
  return railY;
};
const vase = (cx, top, s = 1) => {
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
      k.rect(26, 34, 9, 132, { r: 4.5, fill: wa(0.05), stroke: wa(0.14) });
      const chair = (x, y, rot, op) => k.rect(-9, -3, 18, 6, { r: 3, fill: op, tr: `translate(${x} ${y}) rotate(${rot})` });
      const C = { hi: wa(0.44), mid: wa(0.3), lo: wa(0.12) };
      const table = (x, y, wd, ht, tier, label, seats) => {
        seats.forEach(([cx, cy, r]) => chair(cx, cy, r, C[tier]));
        k.body(x, y, wd, ht, 8, tier);
        k.t(x + wd / 2, y + ht / 2 + 0.5, label, { size: 10, mono: true, anchor: 'middle', mid: true, fill: { hi: wa(0.62), mid: wa(0.42), lo: wa(0.22) }[tier] });
      };
      table(46, 36, 48, 36, 'mid', '01', [[104, 54, 90]]);
      table(46, 100, 48, 36, 'hi', '02', [[104, 118, 90]]);
      table(46, 164, 48, 36, 'lo', '03', [[104, 182, 90]]);
      table(152, 176, 62, 40, 'mid', '05', [[170, 168, 0], [196, 168, 0], [170, 224, 0], [196, 224, 0]]);
      table(252, 40, 56, 40, 'hi', '06', [[242, 60, 90], [318, 60, 90]]);
      table(252, 108, 56, 40, 'lo', '07', [[242, 128, 90], [318, 128, 90]]);
      table(252, 176, 56, 40, 'mid', '08', [[242, 196, 90], [318, 196, 90]]);
      k.pill(70, 84, s.wait, { anchor: 'middle', h: 15, size: 8.5, caps: false, kind: 'line' });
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
      k.circ(359, 52, 3, { fill: MINT });
      k.t(368, 55.5, s.table, { size: 8.5, mono: true, caps: true, op: 0.6 });
      s.items.forEach(([dish, p], i) => {
        k.t(358, 82 + i * 22, dish, { size: 10.5, op: 0.82 });
        k.t(456, 82 + i * 22, k.n(p), { size: 10.5, mono: true, anchor: 'end', op: 0.7 });
      });
      k.pill(358, 116, s.kitchen, { kind: 'acc', size: 7.5, h: 15 });
      k.line(358, 146, 456, 146, { stroke: wa(0.18), dash: '3 3' });
      k.t(358, 162, s.total, { size: 9.5, op: 0.5 });
      k.t(456, 178, k.mad(103), { raw: true, size: 17, mono: true, anchor: 'end', op: 0.95, weight: 500 });
      k.g('k-in', () => {
        k.rect(358, 190, 98, 24, { r: 12, fill: MINT });
        k.t(407, 202.5, s.bill, { size: 10.5, anchor: 'middle', mid: true, fill: INK, weight: 600 });
      });
      return k.svg();
    },

    /* L'écran cuisine : trois bons sur leur rail, un arrive, un traîne, un est annulé. */
    cuisine() {
      const c = w.cuisine;
      const k = kit(locale, 480, 260);
      k.circ(20, 19, 3, { fill: MINT });
      k.t(28, 22.5, c.screen, { size: 8.5, mono: true, caps: true, op: 0.55 });
      k.t(458, 22.5, c.station, { size: 8.5, mono: true, caps: true, op: 0.38, anchor: 'end' });
      k.rect(14, 34, 452, 10, { r: 5, fill: wa(0.05), stroke: wa(0.17) });
      k.line(20, 36.5, 460, 36.5, { stroke: wa(0.1) });
      const slip = (x, ht, tier, fn, cls) => k.g(cls, () => {
        if (tier === 'acc') k.glow(x + 64, 120, 120, 0.9);
        k.paper(x, 46, 128, ht, tier);
        k.rect(x + 54, 30, 20, 20, { r: 4, fill: '#0b0e0d', stroke: wa(tier === 'lo' ? 0.2 : 0.4) });
        fn();
      });
      slip(28, 186, 'acc', () => {
        k.t(40, 68, `${c.table} 9`, { size: 8.5, mono: true, caps: true, fill: MINT });
        k.t(144, 68, '00:42', { size: 8.5, mono: true, anchor: 'end', op: 0.6 });
        k.pill(40, 78, c.fresh, { kind: 'fill', size: 7.5, h: 15 });
        k.t(40, 120, c.items[0], { size: 11, op: 0.92 });
        k.t(40, 140, c.items[1], { size: 11, op: 0.92 });
        k.rect(40, 156, 74, 4, { r: 2, fill: wa(0.12) });
        k.rect(40, 167, 50, 4, { r: 2, fill: wa(0.12) });
        k.rect(40, 178, 62, 4, { r: 2, fill: wa(0.08) });
      }, 'k-drop');
      slip(176, 162, 'mid', () => {
        k.t(188, 68, `${c.table} 4`, { size: 8.5, mono: true, caps: true, op: 0.6 });
        k.t(292, 68, '14:05', { size: 8.5, mono: true, anchor: 'end', op: 0.45 });
        k.pill(188, 78, c.late, { kind: 'line', size: 7.5, h: 15 });
        k.t(188, 120, c.items[2], { size: 11, op: 0.78 });
        k.rect(188, 136, 80, 4, { r: 2, fill: wa(0.1) });
        k.rect(188, 147, 56, 4, { r: 2, fill: wa(0.1) });
        k.rect(188, 158, 68, 4, { r: 2, fill: wa(0.07) });
      }, '');
      slip(324, 142, 'lo', () => {
        k.t(336, 68, `${c.table} 2`, { size: 8.5, mono: true, caps: true, op: 0.36 });
        k.t(440, 68, '06:18', { size: 8.5, mono: true, anchor: 'end', op: 0.3 });
        k.t(336, 100, c.items[3], { size: 11, op: 0.4 });
        k.strike(336, 96.5, tw(c.items[3], 11), { stroke: wa(0.5) });
        k.rect(336, 114, 76, 4, { r: 2, fill: wa(0.06) });
        k.rect(336, 125, 50, 4, { r: 2, fill: wa(0.06) });
      }, '');
      // Le tampon « Annulé », posé de travers sur le dernier bon.
      k.g('k-in d2', () => {
        const sw = tw(c.cancelled, 10, { caps: true }) + 18;
        k.rect(388 - sw / 2, 142, sw, 24, { r: 4, stroke: wa(0.62), sw: 1.4, tr: `rotate(-8 388 154)` });
        k.t(388, 154.5, c.cancelled, { size: 10, caps: true, anchor: 'middle', mid: true, op: 0.78, weight: 600, tr: `rotate(${k.rtl ? 8 : -8} ${k.X(388)} 154)` });
      });
      return k.svg();
    },

    /* OrderPro : le chevalet de la table, la carte au téléphone, la caisse, la cuisine. */
    qr() {
      const q = w.qr;
      const k = kit(locale, 480, 260);
      // Le chevalet et son QR.
      k.path('M30 212 Q82 222 134 212', { stroke: 'rgba(0,0,0,.6)', sw: 8, cap: 'round' });
      k.shape('M36 208 L50 66 Q50 62 54 62 L110 62 Q114 62 114 66 L128 208 Z', 'mid');
      k.rect(56, 92, 52, 52, { r: 3, fill: wa(0.9) });
      const bits = '1110111101010111101011011100101010111011101110101';
      const cell = 52 / 7;
      let d = '';
      [...bits].forEach((b, i) => { if (b === '1') d += `M${(56 + (i % 7) * cell).toFixed(2)} ${(92 + Math.floor(i / 7) * cell).toFixed(2)}h${(cell - 0.6).toFixed(2)}v${(cell - 0.6).toFixed(2)}h${(-(cell - 0.6)).toFixed(2)}Z`; });
      k.path(d, { fill: '#0b0f0d' });
      k.rect(66, 160, 32, 3, { r: 1.5, fill: wa(0.16) });
      k.rect(70, 170, 24, 3, { r: 1.5, fill: wa(0.1) });
      k.t(82, 236, q.scan, { size: 8.5, mono: true, caps: true, anchor: 'middle', op: 0.5 });
      k.wire('M118 132 L150 132');
      // Le téléphone du client.
      k.body(150, 18, 138, 224, 22, 'hi');
      k.rect(157, 25, 124, 210, { r: 16, fill: '#060807', stroke: wa(0.06) });
      k.rect(205, 31, 28, 6, { r: 3, fill: wa(0.14) });
      k.circ(171, 57, 3, { fill: MINT });
      k.t(179, 60.5, q.table, { size: 8.5, mono: true, caps: true, op: 0.6 });
      q.dishes.forEach(([dish, p], i) => {
        const y = 92 + i * 30;
        k.t(168, y, dish, { size: 10.5, op: 0.85 });
        k.t(252, y, k.n(p), { size: 10, mono: true, anchor: 'end', op: 0.55 });
        if (i === 1) { k.circ(267, y - 3.5, 8, { fill: MINT }); k.ico('add', 267, y - 3.5, 13, INK); } else { k.circ(267, y - 3.5, 8, { stroke: wa(0.3) }); k.ico('add', 267, y - 3.5, 12, wa(0.6)); }
        if (i < 2) k.line(166, y + 13, 274, y + 13, { stroke: wa(0.06) });
      });
      k.rect(168, 198, 102, 26, { r: 13, fill: MINT });
      k.t(219, 211.5, `${q.order} · ${k.n(2)}`, { size: 10.5, anchor: 'middle', mid: true, fill: INK, weight: 600 });
      // La caisse accepte, la cuisine reçoit.
      k.wire('M288 124 L320 124', 'd1');
      k.glow(346, 124, 70);
      k.disc(346, 124, 26, 'acc');
      k.ico('point_of_sale', 346, 124, 22, MINT);
      k.t(346, 168, q.till, { size: 8.5, mono: true, caps: true, anchor: 'middle', op: 0.6 });
      k.g('k-in d1', () => k.pill(346, 178, q.accept, { kind: 'acc', size: 7.5, h: 15, anchor: 'middle' }));
      k.wire('M372 124 L408 124', 'd2');
      k.disc(434, 124, 26, 'mid');
      k.ico('soup_kitchen', 434, 124, 22, wa(0.78));
      k.t(434, 168, q.kitchen, { size: 8.5, mono: true, caps: true, anchor: 'middle', op: 0.5 });
      return k.svg();
    },

    /* La fiche modèle : quatre caftans sur le portant, le M noir se vend. */
    tailles() {
      const s = w.tailles;
      const k = kit(locale, 480, 264);
      k.t(24, 34, s.name, { size: 15, op: 0.94, weight: 500 });
      k.t(24, 51, s.code, { size: 8.5, mono: true, op: 0.36 });
      k.t(456, 38, k.mad(1850), { raw: true, size: 16, mono: true, anchor: 'end', op: 0.92, weight: 500 });
      // Le portant.
      k.line(30, 64, 30, 82, { stroke: wa(0.22), sw: 1.4 });
      k.line(378, 64, 378, 82, { stroke: wa(0.22), sw: 1.4 });
      k.rect(22, 80, 364, 6, { r: 3, fill: wa(0.08), stroke: wa(0.22) });
      const sizes = [['S', 2], ['M', 3], ['L', 1], ['XL', 0]];
      sizes.forEach(([sz, n], i) => {
        const cx = 70 + i * 90;
        const on = sz === 'M';
        if (on) k.glow(cx, 150, 92);
        if (n) {
          k.shape(robe(cx, 104, 218), on ? 'acc' : i === 2 ? 'lo' : 'mid');
          k.line(cx, 113, cx, 220, { stroke: on ? ma(0.35) : wa(0.12), dash: '1 3' });
          for (let y = 120; y < 210; y += 11) k.circ(cx, y, 1.3, { fill: on ? ma(0.7) : wa(0.3) });
        }
        hanger(k, cx, 83, 104, on ? ma(0.8) : n ? wa(0.5) : wa(0.24));
        k.t(cx, 240, sz, { size: 13, mono: true, anchor: 'middle', fill: on ? MINT : n ? wa(0.85) : wa(0.3), weight: 500 });
        if (on) {
          k.g('k-a', () => k.t(cx, 255, `${k.n(3)} ${s.stock}`, { size: 8.5, anchor: 'middle', op: 0.6 }));
          k.g('k-b', () => k.t(cx, 255, `${k.n(2)} ${s.stock}`, { size: 8.5, anchor: 'middle', fill: MINT }));
        } else {
          k.t(cx, 255, n ? `${k.n(n)} ${s.stock}` : s.out, { size: 8.5, anchor: 'middle', op: n ? 0.45 : 0.28 });
        }
      });
      k.g('k-in d1', () => k.pill(160, 188, s.sold, { kind: 'fill', size: 7.5, h: 16, anchor: 'middle' }));
      // Les couleurs du modèle.
      k.t(430, 104, s.colour, { size: 8, mono: true, caps: true, anchor: 'middle', op: 0.4 });
      ['#131615', '#D9CDB8', '#5C1F2B'].forEach((hex, i) => {
        const cy = 128 + i * 40;
        if (i === 0) k.circ(430, cy, 15, { stroke: MINT, sw: 1.3 });
        k.circ(430, cy, 11, { fill: hex, stroke: wa(i === 0 ? 0.4 : 0.15) });
        k.t(430, cy + 25, s.colours[i], { size: 8.5, anchor: 'middle', op: i === 0 ? 0.8 : 0.45 });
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

    /* La réception : le carton s'ouvre, une étiquette par pièce, la marge suit. */
    etiquettes() {
      const e = w.etiquettes;
      const k = kit(locale, 480, 260);
      // Le carton ouvert.
      k.shape('M36 98 L24 80 L72 84 L76 98 Z', 'lo');
      k.shape('M116 98 L128 80 L80 84 L76 98 Z', 'lo');
      k.body(34, 98, 84, 64, 4, 'mid');
      k.rect(70, 98, 12, 26, { fill: wa(0.07) });
      k.rect(46, 132, 34, 20, { r: 2, fill: wa(0.08), stroke: wa(0.16) });
      k.code(50, 137, 24, 10, 0.4);
      k.t(76, 184, e.title, { size: 8.5, mono: true, caps: true, anchor: 'middle', op: 0.55 });
      k.wire('M128 120 L170 120');
      // Trois étiquettes, en éventail.
      [-10, 0, 10].forEach((rot, i) => {
        const cx = 216 + i * 54;
        const on = i === 1;
        k.g(`k-in${i ? ' d' + i : ''}`, () => {
          const r = k.rtl ? -rot : rot;
          k.raw(`<g transform="rotate(${rot} ${cx} 70)">`);
          if (on) k.glow(cx, 110, 70);
          k.body(cx - 23, 62, 46, 74, 7, on ? 'acc' : 'mid');
          k.circ(cx, 72, 3, { fill: '#050706', stroke: on ? ma(0.6) : wa(0.4) });
          k.code(cx - 15, 84, 30, 18, on ? 0.7 : 0.45);
          k.raw('</g>');
          k.t(cx, 124, k.n(450), { size: 11, mono: true, anchor: 'middle', fill: on ? MINT : wa(0.8), weight: 500, tr: `rotate(${r} ${k.X(cx)} 70)` });
        });
      });
      // Le stock et la marge du modèle.
      k.body(150, 164, 306, 78, 12, 'panel');
      k.t(166, 188, e.item, { size: 11.5, op: 0.92, weight: 500 });
      k.rect(286, 183, 70, 4, { r: 2, fill: wa(0.1) });
      k.rect(286, 183, 14, 4, { r: 2, fill: MINT });
      k.line(314, 179, 314, 191, { stroke: wa(0.5) });
      k.t(366, 188, k.n(2), { size: 11.5, mono: true, op: 0.9 });
      k.pill(442, 177, e.low, { kind: 'acc', size: 7.5, h: 15, anchor: 'end' });
      k.line(166, 200, 442, 200, { stroke: wa(0.07) });
      [[e.buy, k.n(210), 166], [e.sell, k.n(450), 256]].forEach(([l, v, x]) => {
        k.t(x, 216, l, { size: 8.5, op: 0.42 });
        k.t(x, 232, v, { size: 12, mono: true, op: 0.78 });
      });
      k.t(346, 216, e.margin, { size: 8.5, op: 0.42 });
      k.t(346, 232, k.mad(240), { raw: true, size: 12, mono: true, fill: MINT, weight: 500 });
      return k.svg();
    },

    /* L'épicerie : la douchette lit le lait, le ticket monte, le tiroir s'ouvre. */
    scan() {
      const s = w.scan;
      const k = kit(locale, 480, 260);
      const total = s.items.reduce((a, [, p]) => a + p, 0);
      // La brique de lait.
      k.path('M44 224 Q90 232 136 224', { stroke: 'rgba(0,0,0,.6)', sw: 8, cap: 'round' });
      k.shape('M114 92 L128 82 L128 210 L114 220 Z', 'lo');
      k.shape('M102 64 L114 92 L128 82 L116 56 Z', 'lo');
      k.shape('M50 92 L64 64 L102 64 L114 92 L114 220 L50 220 Z', 'mid');
      k.rect(62, 54, 42, 10, { r: 2, fill: wa(0.06), stroke: wa(0.3) });
      k.rect(60, 104, 44, 4, { r: 2, fill: wa(0.12) });
      k.rect(60, 114, 30, 4, { r: 2, fill: wa(0.08) });
      // L'étiquette et son code, sous le faisceau.
      k.rect(58, 156, 48, 34, { r: 2, fill: '#EDEAE3' });
      k.code(63, 160, 38, 22, 1, '#0b0f0d');
      k.path('M150 148 L106 158 L106 188 Z', { fill: `url(#${k.id}-z)` });
      k.g('k-beam', () => {
        k.glow(82, 172, 26, 0.9);
        k.line(54, 172, 110, 172, { stroke: MINT, sw: 1.6, cap: 'round' });
      });
      // La douchette.
      k.raw('<g transform="rotate(-14 182 160)">');
      k.shape('M186 160 L200 208 Q202 218 192 218 L182 218 Q174 218 173 210 L170 160 Z', 'mid');
      k.body(146, 136, 66, 28, 9, 'hi');
      k.rect(146, 141, 5, 18, { r: 2, fill: MINT });
      k.path('M186 168 Q178 176 184 186', { stroke: wa(0.35), sw: 1.4, cap: 'round' });
      k.raw('</g>');
      // Le ticket de caisse.
      k.paper(250, 18, 206, 222, 'mid');
      k.circ(265, 40, 3, { fill: MINT });
      k.t(274, 43.5, s.title, { size: 8.5, mono: true, caps: true, op: 0.6 });
      s.items.forEach(([d, p], i) => {
        const y = 74 + i * 24;
        const draw = () => {
          k.t(264, y, d, { size: 11, op: 0.84 });
          k.t(442, y, k.n(p, 2), { size: 11, mono: true, anchor: 'end', op: 0.74 });
        };
        if (i === 2) k.g('k-in', () => { k.circ(257, y - 4, 2.5, { fill: MINT }); draw(); }); else draw();
      });
      k.line(264, 140, 442, 140, { stroke: wa(0.18), dash: '3 3' });
      k.t(264, 166, s.total, { size: 11, op: 0.52 });
      k.g('k-a', () => k.t(442, 168, k.mad(total - 6, 2), { raw: true, size: 17, mono: true, anchor: 'end', op: 0.95, weight: 500 }));
      k.g('k-b', () => k.t(442, 168, k.mad(total, 2), { raw: true, size: 17, mono: true, anchor: 'end', op: 0.95, weight: 500 }));
      k.pill(264, 188, s.cash, { kind: 'fill', size: 8.5, h: 20, caps: false, pad: 12 });
      k.g('k-in d2', () => k.pill(442, 190, s.drawer, { kind: 'acc', size: 7.5, h: 16, anchor: 'end' }));
      return k.svg();
    },

    /* Le prix négocié : le vase, son étiquette barrée, le prix convenu. */
    prix() {
      const p = w.prix;
      const k = kit(locale, 480, 260);
      k.path('M44 226 Q100 236 156 226', { stroke: 'rgba(0,0,0,.6)', sw: 9, cap: 'round' });
      k.shape(vase(100, 52), 'hi');
      k.path('M84 52 Q100 49 116 52', { stroke: wa(0.5) });
      // Le décor de la panse : deux filets et un zigzag.
      k.path('M46 128 Q100 140 154 128', { stroke: wa(0.28) });
      k.path('M45 158 Q100 170 155 158', { stroke: wa(0.28) });
      let z = 'M50 134';
      for (let i = 0; i < 10; i++) z += ` L${55 + i * 10} ${i % 2 ? 136 : 156}`;
      k.path(z, { stroke: wa(0.22), join: 'round' });
      // L'étiquette pend au col.
      k.path('M114 82 Q150 70 178 98', { stroke: wa(0.35), sw: 1 });
      k.raw('<g transform="rotate(10 178 98)">');
      k.body(160, 92, 72, 58, 8, 'mid');
      k.circ(172, 104, 3, { fill: '#050706', stroke: wa(0.4) });
      k.code(170, 132, 52, 10, 0.4);
      k.raw('</g>');
      k.t(170, 126, k.n(1200), { size: 14, mono: true, op: 0.7, weight: 500, tr: `rotate(${k.rtl ? -10 : 10} ${k.X(178)} 98)` });
      k.raw(`<g transform="rotate(10 178 98)"><line x1="168" y1="121" x2="218" y2="121" stroke="${MINT}" stroke-width="1.6" class="k-strike"/></g>`);
      // La vente au prix convenu.
      k.body(256, 26, 202, 208, 14, 'panel');
      k.disc(278, 54, 14, 'lo');
      k.ico('local_florist', 278, 54, 15, wa(0.8));
      k.t(300, 58, p.item, { size: 12.5, op: 0.94, weight: 500 });
      k.rect(272, 80, 170, 26, { r: 13, fill: wa(0.035), stroke: wa(0.12) });
      const segs = [[272, 34], [306, 44], [350, 92]];
      segs.forEach(([x, wd], i) => {
        if (i === 2) k.rect(x + 1, 82, wd - 2, 22, { r: 11, fill: ma(0.14), stroke: ma(0.62) });
        k.t(x + wd / 2, 93.5, p.modes[i], { size: 9.5, anchor: 'middle', mid: true, fill: i === 2 ? MINT : wa(0.5), weight: i === 2 ? 600 : undefined });
      });
      k.t(272, 136, p.shelf, { size: 10.5, op: 0.55 });
      k.t(442, 136, k.n(1200), { size: 10.5, mono: true, anchor: 'end', op: 0.42 });
      k.strike(442 - tw(k.n(1200), 10.5, { mono: true }), 132.5, tw(k.n(1200), 10.5, { mono: true }));
      k.t(272, 160, p.discount, { size: 10.5, op: 0.55 });
      k.g('k-a', () => k.t(442, 160, k.n(0), { size: 10.5, mono: true, anchor: 'end', op: 0.7 }));
      k.g('k-b', () => k.t(442, 160, k.n(-150), { size: 10.5, mono: true, anchor: 'end', fill: MINT }));
      k.line(272, 176, 442, 176, { stroke: wa(0.18), dash: '3 3' });
      k.t(272, 206, p.total, { size: 11.5, op: 0.6 });
      k.g('k-a', () => k.t(442, 208, k.mad(1200), { raw: true, size: 20, mono: true, anchor: 'end', op: 0.95, weight: 500 }));
      k.g('k-b', () => k.t(442, 208, k.mad(1050), { raw: true, size: 20, mono: true, anchor: 'end', op: 0.97, weight: 500 }));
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

    /* L'échange de cadeau sans ticket : le vase revient, le plateau part, le patron le voit. */
    cadeau() {
      const c = w.cadeau;
      const k = kit(locale, 480, 260);
      k.path('M32 184 Q72 192 112 184', { stroke: 'rgba(0,0,0,.6)', sw: 7, cap: 'round' });
      k.shape(vase(72, 72, 0.62), 'mid');
      k.path('M58 108 Q72 114 86 108', { stroke: wa(0.25) });
      k.g('k-in', () => k.pill(104, 60, '+1', { kind: 'fill', size: 10, h: 18, caps: false, pad: 7 }));
      k.t(72, 210, c.back, { size: 11, anchor: 'middle', op: 0.86 });
      k.pill(72, 220, c.noTicket, { kind: 'line', size: 7.5, h: 15, anchor: 'middle' });
      // Les deux sens de l'échange.
      k.path('M128 112 L176 112', { stroke: MINT, sw: 1.4, cap: 'round' });
      k.path('M170 106 L177 112 L170 118', { stroke: MINT, sw: 1.4, cap: 'round', join: 'round' });
      k.path('M176 134 L128 134', { stroke: wa(0.4), sw: 1.4, cap: 'round' });
      k.path('M134 128 L127 134 L134 140', { stroke: wa(0.4), sw: 1.4, cap: 'round', join: 'round' });
      // Le plateau en laiton, vu d'en haut.
      k.path('M196 160 Q250 170 304 160', { stroke: 'rgba(0,0,0,.6)', sw: 9, cap: 'round' });
      k.raw(`<ellipse cx="250" cy="124" rx="54" ry="26" fill="url(#${k.id}-b)" filter="url(#${k.id}-l)"/><ellipse cx="250" cy="124" rx="54" ry="26" fill="${wa(0.05)}" stroke="${wa(0.55)}" stroke-width="1.25"/><ellipse cx="250" cy="124" rx="44" ry="20" fill="none" stroke="${wa(0.2)}"/>`);
      let star = '';
      for (let i = 0; i < 16; i++) {
        const a = (i * Math.PI) / 8;
        const r = i % 2 ? 0.45 : 1;
        star += `${i ? 'L' : 'M'}${(250 + Math.cos(a) * 30 * r).toFixed(1)} ${(124 + Math.sin(a) * 13 * r).toFixed(1)} `;
      }
      k.path(star + 'Z', { stroke: wa(0.3), join: 'round' });
      k.g('k-in d1', () => k.pill(296, 86, '−1', { kind: 'line', size: 10, h: 18, caps: false, pad: 7 }));
      k.t(250, 186, c.out, { size: 11, anchor: 'middle', op: 0.86 });
      k.wire('M306 124 L350 124', 'd1');
      // Le téléphone du propriétaire.
      k.body(350, 22, 106, 214, 20, 'hi');
      k.rect(357, 29, 92, 200, { r: 14, fill: '#060807', stroke: wa(0.06) });
      k.rect(389, 35, 28, 6, { r: 3, fill: wa(0.14) });
      k.t(366, 62, c.owner, { size: 8, mono: true, caps: true, op: 0.5 });
      k.g('k-in d2', () => {
        k.glow(403, 102, 60);
        k.body(362, 74, 82, 56, 11, 'acc');
        k.ico('done_all', 377, 90, 14, MINT);
        k.t(372, 113, c.seen, { size: 10, op: 0.92, weight: 500 });
        k.rect(372, 120, 46, 3, { r: 1.5, fill: ma(0.35) });
      });
      [146, 166, 186].forEach((y, i) => { k.rect(366, y, [60, 44, 52][i], 4, { r: 2, fill: wa(0.08) }); k.rect(366, y + 9, [36, 52, 28][i], 3, { r: 1.5, fill: wa(0.05) }); });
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
      k.line(16, 214, 464, 214, { stroke: wa(0.22), sw: 1.2 });
      k.rect(76, 54, 364, 160, { fill: `url(#${k.id}-b)`, stroke: wa(0.3), sw: 1.25 });
      k.rect(76, 54, 364, 160, { fill: `url(#${k.id}-q)` });
      k.rect(70, 46, 376, 9, { r: 2, fill: wa(0.07), stroke: wa(0.28) });
      for (let x = 82; x < 440; x += 14) k.rect(x, 40, 7, 6, { fill: wa(0.06), stroke: wa(0.2), sw: 0.8 });
      k.line(76, 134, 440, 134, { stroke: wa(0.22) });
      const states = { 2: ['busy', 'free', 'busy', 'out', 'clean'], 1: ['busy', 'busy', 'free', 'busy', 'clean'] };
      const ICON = { busy: 'bed', out: 'door_open', clean: 'cleaning_services' };
      [2, 1].forEach((floor) => {
        const top = floor === 2 ? 54 : 134;
        k.t(66, top + 44, c.floors[floor - 1], { size: 8, mono: true, caps: true, op: 0.42, anchor: 'end' });
        states[floor].forEach((st, i) => {
          const no = floor * 100 + i + 1;
          const x = 84 + i * 72;
          const hot = no === 203;
          const from = no === 104;
          const arch = `M${x + 14} ${top + 70} V${top + 34} A22 22 0 0 1 ${x + 58} ${top + 34} V${top + 70} Z`;
          if (hot) k.glow(x + 36, top + 44, 70);
          const tier = hot ? 'acc' : from || st === 'out' ? 'ghost' : st === 'free' ? 'lo' : 'mid';
          k.shape(arch, tier, { flat: true, fill: hot ? ma(0.16) : st === 'busy' ? wa(0.07) : undefined });
          k.line(x + 14, top + 70, x + 58, top + 70, { stroke: wa(0.3), sw: 1.4 });
          if (ICON[st] && !from) k.ico(ICON[st], x + 36, top + 38, 14, hot ? MINT : wa(st === 'busy' ? 0.55 : 0.4));
          k.t(x + 36, top + 62, String(no), { size: 9.5, mono: true, anchor: 'middle', fill: hot ? MINT : wa(from ? 0.35 : 0.6), weight: hot ? 600 : undefined });
        });
      });
      // Le solde de la 203, puis le déménagement depuis la 104.
      k.g('k-in d1', () => k.pill(264, 22, `${c.balance} ${k.n(320)}`, { kind: 'acc', size: 8, h: 15, anchor: 'middle', caps: false }));
      k.path('M336 186 C 372 140, 330 118, 284 104', { stroke: MINT, sw: 1.5, cap: 'round', dash: '4 4', front: true });
      k.path('M292 100 L283 104 L290 111', { stroke: MINT, sw: 1.5, cap: 'round', join: 'round', front: true });
      k.g('k-in d2', () => k.pill(258, 226, `${c.move} · 104 → 203`, { kind: 'line', size: 8.5, h: 18, anchor: 'middle', caps: false }));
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

    /* Le dépôt : le ticket, puis chaque pièce sur son cintre avec son étiquette. */
    depot() {
      const d = w.depot;
      const k = kit(locale, 480, 260);
      const total = d.rows.reduce((a, [, p]) => a + p, 0);
      k.paper(20, 18, 190, 222, 'mid');
      k.circ(35, 40, 3, { fill: MINT });
      k.t(44, 43.5, d.title, { size: 8.5, mono: true, caps: true, op: 0.6 });
      d.rows.forEach(([l, p], i) => {
        k.t(34, 74 + i * 24, l, { size: 11, op: 0.84 });
        k.t(196, 74 + i * 24, k.n(p), { size: 11, mono: true, anchor: 'end', op: 0.72 });
      });
      k.line(34, 140, 196, 140, { stroke: wa(0.18), dash: '3 3' });
      k.t(196, 166, k.mad(total), { raw: true, size: 16, mono: true, anchor: 'end', op: 0.95, weight: 500 });
      k.pill(34, 178, d.back, { kind: 'acc', size: 8.5, h: 18, caps: false });
      k.code(34, 206, 162, 18, 0.45);
      // Le portant : une chemise, un costume, un caftan.
      k.line(236, 26, 236, 40, { stroke: wa(0.22), sw: 1.4 });
      k.line(460, 26, 460, 40, { stroke: wa(0.22), sw: 1.4 });
      k.rect(230, 38, 236, 5, { r: 2.5, fill: wa(0.08), stroke: wa(0.22) });
      const shirt = (cx) => `M${cx - 24} 66 L${cx - 40} 80 L${cx - 33} 92 L${cx - 24} 86 L${cx - 24} 146 L${cx + 24} 146 L${cx + 24} 86 L${cx + 33} 92 L${cx + 40} 80 L${cx + 24} 66 L${cx + 8} 64 L${cx} 76 L${cx - 8} 64 Z`;
      const jacket = (cx) => `M${cx - 26} 66 L${cx - 38} 78 L${cx - 40} 140 L${cx - 30} 140 L${cx - 28} 96 L${cx - 28} 158 L${cx + 28} 158 L${cx + 28} 96 L${cx + 30} 140 L${cx + 40} 140 L${cx + 38} 78 L${cx + 26} 66 L${cx + 8} 64 L${cx} 104 L${cx - 8} 64 Z`;
      const items = [[268, shirt, 146], [344, jacket, 158], [424, (cx) => robe(cx, 66, 196), 196]];
      items.forEach(([cx, fn, hem], i) => {
        const on = i === 2;
        if (on) k.glow(cx, 140, 80, 0.8);
        hanger(k, cx, 41, 66, on ? ma(0.8) : wa(0.5));
        k.shape(fn(cx), on ? 'acc' : 'mid');
        if (i === 0) for (let y = 86; y < 146; y += 14) k.circ(cx, y, 1.3, { fill: wa(0.35) });
        if (i === 1) { k.path(`M${cx - 8} 64 L${cx - 14} 92 L${cx} 104 M${cx + 8} 64 L${cx + 14} 92 L${cx} 104`, { stroke: wa(0.3) }); k.circ(cx, 124, 1.6, { fill: wa(0.4) }); k.circ(cx, 138, 1.6, { fill: wa(0.4) }); }
        if (i === 2) for (let y = 80; y < 188; y += 12) k.circ(cx, y, 1.3, { fill: ma(0.7) });
        k.g(`k-in${i ? ' d' + i : ''}`, () => {
          const ty = hem + 12;
          k.line(cx + 14, hem - 4, cx + 14, ty + 4, { stroke: on ? ma(0.6) : wa(0.35) });
          k.body(cx - 8, ty, 44, 20, 4, on ? 'acc' : 'mid');
          k.circ(cx - 1, ty + 10, 2, { fill: '#050706', stroke: on ? ma(0.6) : wa(0.4) });
          k.t(cx + 18, ty + 10.5, `0381-${i + 1}`, { size: 8, mono: true, anchor: 'middle', mid: true, fill: on ? MINT : wa(0.72) });
        });
      });
      return k.svg();
    },

    /* La file de travail : à faire, prête, historique ; la 0384 passe à « prête ». */
    file() {
      const f = w.file;
      const k = kit(locale, 480, 260);
      const lanes = [16, 170, 324];
      const head = (x, s, op = 0.55) => k.t(x + 12, 28, s, { size: 8.5, mono: true, caps: true, op });
      lanes.forEach((x) => k.rect(x, 40, 140, 206, { r: 14, fill: wa(0.015), stroke: wa(0.07) }));
      // Les comptes suivent le ticket 0384 qui passe de « à faire » à « prête ».
      k.g('k-a', () => { head(16, `${f.cols[0]} · ${k.n(3)}`); head(170, `${f.cols[1]} · ${k.n(1)}`); });
      k.g('k-b', () => { head(16, `${f.cols[0]} · ${k.n(2)}`); head(170, `${f.cols[1]} · ${k.n(2)}`); });
      head(324, f.cols[2], 0.3);
      const card = (x, y, no, pcs, tier, flag, cls = '') => k.g(cls, () => {
        if (tier === 'acc') k.glow(x + 62, y + 26, 70);
        k.body(x + 8, y, 124, 52, 10, tier);
        k.t(x + 20, y + 20, `${f.order} ${no}`, { size: 10, mono: true, fill: tier === 'acc' ? MINT : wa(tier === 'lo' ? 0.4 : 0.85), weight: 500 });
        k.t(x + 120, y + 20, `${k.n(pcs)} ${f.pieces}`, { size: 8.5, anchor: 'end', op: tier === 'lo' ? 0.28 : 0.45 });
        if (flag) flag(); else { k.rect(x + 20, y + 32, 64, 3, { r: 1.5, fill: wa(0.1) }); k.rect(x + 20, y + 40, 40, 3, { r: 1.5, fill: wa(0.07) }); }
      });
      card(16, 52, '0377', 4, 'hi', () => k.pill(36, 82, f.late, { kind: 'line', size: 7, h: 14 }));
      card(16, 114, '0381', 5, 'mid');
      card(16, 176, '0384', 2, 'mid', null, 'k-leave');
      card(170, 52, '0384', 2, 'acc', () => k.pill(190, 82, f.told, { kind: 'fill', size: 7, h: 14 }), 'k-slide');
      card(170, 114, '0370', 6, 'lo');
      card(324, 52, '0362', 3, 'lo');
      card(324, 114, '0359', 2, 'lo');
      card(324, 176, '0355', 1, 'lo');
      k.body(178, 176, 124, 52, 10, 'ghost');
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

    /* Le carnet : le cahier du comptoir s'efface derrière les comptes, un règlement passe. */
    carnet() {
      const c = w.carnet;
      const k = kit(locale, 520, 240);
      // L'ancien cahier, pâle, derrière.
      k.raw('<g transform="rotate(-8 90 160)" opacity=".7">');
      k.rect(6, 98, 150, 132, { r: 6, fill: '#080a09', stroke: wa(0.09) });
      for (let y = 118; y < 226; y += 12) k.line(26, y, 146, y, { stroke: wa(0.05) });
      for (let y = 108; y < 226; y += 14) k.circ(12, y, 3, { stroke: wa(0.12) });
      k.raw('</g>');
      k.body(40, 14, 292, 214, 14, 'panel');
      k.circ(57, 36, 3, { fill: MINT });
      k.t(66, 39.5, c.title, { size: 8.5, mono: true, caps: true, op: 0.6 });
      k.t(316, 39.5, k.n(4), { size: 9, mono: true, anchor: 'end', op: 0.4 });
      const amounts = [158, 134, 58, 27];
      c.clients.forEach(([ini, who], i) => {
        const y = 52 + i * 42;
        const hot = i === 1;
        if (hot) k.rect(50, y, 272, 36, { r: 10, fill: ma(0.06), stroke: ma(0.45) });
        k.circ(72, y + 18, 12, { fill: hot ? ma(0.12) : wa(0.04), stroke: hot ? ma(0.55) : wa(0.22) });
        k.t(72, y + 18.5, ini, { size: 8.5, mono: true, anchor: 'middle', mid: true, fill: hot ? MINT : wa(0.65) });
        k.t(92, y + 16, who, { size: 11.5, op: 0.9 });
        if (hot) k.t(92, y + 29, c.since, { size: 8.5, op: 0.45 });
        else k.rect(92, y + 23, [52, 0, 64, 36][i], 3, { r: 1.5, fill: wa(0.1) });
        if (i === 0) {
          k.g('k-a', () => k.t(312, y + 22, k.mad(208), { raw: true, size: 12, mono: true, anchor: 'end', op: 0.85 }));
          k.g('k-b', () => k.t(312, y + 22, k.mad(158), { raw: true, size: 12, mono: true, anchor: 'end', fill: MINT }));
        } else k.t(312, y + 22, k.mad(amounts[i]), { raw: true, size: 12, mono: true, anchor: 'end', op: hot ? 0.92 : 0.72 });
      });
      // Le règlement du Café Rif, puis le rappel pour Mme Rkia.
      k.wire('M332 70 L356 70');
      k.g('k-in', () => {
        k.body(356, 46, 152, 48, 12, 'hi');
        k.ico('payments', 376, 70, 16, wa(0.8));
        k.t(394, 66, c.pay, { size: 10, op: 0.82 });
        k.t(394, 82, k.mad(-50), { raw: true, size: 10, mono: true, fill: MINT });
      });
      k.wire('M332 112 L356 130', 'd1');
      k.g('k-in d1', () => {
        k.glow(432, 132, 80, 0.8);
        k.shape('M368 110 H496 Q508 110 508 122 V142 Q508 154 496 154 H384 L368 166 L372 154 Q356 152 356 140 V122 Q356 110 368 110 Z', 'acc');
        k.ico('chat', 374, 132, 15, MINT);
        k.t(390, 136, c.remind, { size: 9.5, op: 0.94, weight: 500 });
      });
      return k.svg();
    },

    /* Le stock : l'étagère du comptoir, une vente sort une bouteille, le seuil s'allume. */
    stock() {
      const s = w.stock;
      const k = kit(locale, 480, 260);
      // La vente, au-dessus des bouteilles.
      k.disc(88, 30, 16, 'acc');
      k.ico('receipt_long', 88, 30, 16, MINT);
      k.t(112, 33.5, s.sale, { size: 8.5, mono: true, caps: true, op: 0.6 });
      k.wire('M88 46 L88 72');
      // L'étagère.
      [160, 320].forEach((x) => k.line(x, 70, x, 148, { stroke: wa(0.05) }));
      k.glow(88, 120, 80, 0.7);
      const bottle = (cx) => `M${cx - 2.5} 84 h5 v8 q6 6 6 14 q-3 8 0 16 q3 8 0 18 v7 q0 3 -3 3 h-11 q-3 0 -3 -3 v-7 q-3 -10 0 -18 q3 -8 0 -16 q0 -8 6 -14 Z`;
      [52, 76, 100, 124].forEach((cx, i) => {
        const draw = () => { k.shape(bottle(cx), 'mid'); k.rect(cx - 3.5, 80, 7, 5, { r: 1.5, fill: wa(0.3) }); k.rect(cx - 8, 125, 16, 9, { r: 1, fill: wa(0.12) }); };
        if (i === 3) k.g('k-out', draw); else draw();
      });
      const carton = (cx) => `M${cx - 9} 150 V106 L${cx - 5} 97 H${cx + 5} L${cx + 9} 106 V150 Z`;
      [194, 218, 242, 266, 290].forEach((cx) => { k.shape(carton(cx), 'mid'); k.rect(cx - 5, 92, 10, 5, { r: 1, fill: wa(0.12) }); k.rect(cx - 6, 122, 12, 10, { r: 1, fill: wa(0.07) }); });
      const pot = (cx, base) => `M${cx - 10} ${base - 22} H${cx + 10} L${cx + 8} ${base} H${cx - 8} Z`;
      [[350, 150], [376, 150], [402, 150], [428, 150], [363, 126], [389, 126]].forEach(([cx, base]) => { k.shape(pot(cx, base), 'mid'); k.rect(cx - 11, base - 25, 22, 3, { r: 1.5, fill: wa(0.3) }); });
      k.rect(16, 150, 448, 8, { r: 3, fill: wa(0.07), stroke: wa(0.24) });
      [40, 440].forEach((x) => k.path(`M${x} 158 v14 l-10 -14`, { stroke: wa(0.18), join: 'round' }));
      // Sous chaque rayon : le nom, le seuil, la jauge.
      const rows = [[36, 3, 4, 12], [180, 12, null, 12], [336, 6, null, 4]];
      rows.forEach(([x, left, before, min], i) => {
        k.t(x, 186, s.items[i], { size: 11, op: 0.9, weight: 500 });
        k.t(x, 200, `${s.threshold} ${k.n(min)}`, { size: 8.5, op: 0.4 });
        k.rect(x, 210, 92, 4, { r: 2, fill: wa(0.1) });
        k.rect(x, 210, (left / 24) * 92, 4, { r: 2, fill: i === 0 ? MINT : wa(0.5), cls: i === 0 ? 'k-drain' : undefined });
        k.line(x + (min / 24) * 92, 206, x + (min / 24) * 92, 218, { stroke: wa(0.55) });
        if (before) {
          k.g('k-a', () => k.t(x + 116, 215, k.n(before), { size: 12, mono: true, anchor: 'end', op: 0.8 }));
          k.g('k-b', () => k.t(x + 116, 215, k.n(left), { size: 12, mono: true, anchor: 'end', fill: MINT, weight: 500 }));
        } else k.t(x + 116, 215, k.n(left), { size: 12, mono: true, anchor: 'end', op: 0.8 });
      });
      k.g('k-in d1', () => k.pill(36, 228, s.low, { kind: 'fill', size: 7.5, h: 16 }));
      k.pill(336, 228, s.dlc, { kind: 'line', size: 7.5, h: 16 });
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
