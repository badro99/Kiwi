/* Les emblèmes des cartes de l'accueil : la langue des figures de l'ancienne
 * landing (le matériel autour du logo, « jamais revendu », le chiffrement).
 * Peu de mots, des barres à la place du texte, des objets pleins éclairés par
 * le haut, des pastilles rondes à pictogramme, et une seule chose allumée en
 * menthe au milieu d'un halo vert profond : ce que la fonction change.
 *
 * Les figures détaillées (tools/site-figures.mjs) restent dans les pages
 * métier, où elles ont la place d'être lues. Ici une carte se lit d'un coup
 * d'œil, à 360 px de large comme à 700. Même nécessaire à dessin (kit), même
 * miroir en arabe, même horloge de 9 s ; au repos, l'image finale. */
import { esc } from './site-chrome.mjs';
import { kit, wa, ma, MINT, INK, robe, vase, tw } from './site-figures.mjs';
import WORDS from '../content/site/figures.mjs';

const ARABIC = /[\u0600-\u06FF]/;

/* Le vocabulaire commun : halo, pastille, puce, barre, légende, fil. Le dégradé
 * -eg est en coordonnées de la figure : sur un trait plat, une boîte de hauteur
 * nulle n'en dessine aucun. */
function vocab(k) {
  const { id } = k;
  k.raw(`<defs>
<radialGradient id="${id}-ew"><stop offset="0" stop-color="#0f4a32" stop-opacity=".6"/><stop offset=".5" stop-color="#0b3323" stop-opacity=".24"/><stop offset="1" stop-color="#0b3323" stop-opacity="0"/></radialGradient>
<linearGradient id="${id}-eon" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#17543c"/><stop offset="1" stop-color="#05180f"/></linearGradient>
<linearGradient id="${id}-eoff" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1b211e"/><stop offset="1" stop-color="#090c0b"/></linearGradient>
<linearGradient id="${id}-ein" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#050706"/><stop offset="1" stop-color="#0d110f"/></linearGradient>
<radialGradient id="${id}-eh"><stop offset="0" stop-color="${MINT}" stop-opacity=".3"/><stop offset=".45" stop-color="${MINT}" stop-opacity=".08"/><stop offset="1" stop-color="${MINT}" stop-opacity="0"/></radialGradient>
<radialGradient id="${id}-ev" cx=".34" cy=".42" r=".7"><stop offset="0" stop-color="#fff" stop-opacity=".12"/><stop offset=".55" stop-color="#fff" stop-opacity=".03"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
<filter id="${id}-eb" x="-50%" y="-20%" width="200%" height="140%"><feGaussianBlur stdDeviation="2.6"/></filter>
<linearGradient id="${id}-eg" gradientUnits="userSpaceOnUse" x1="172" y1="0" x2="254" y2="0"><stop offset="0" stop-color="#fff" stop-opacity=".18"/><stop offset="1" stop-color="${MINT}" stop-opacity=".85"/></linearGradient>
<linearGradient id="${id}-et" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".13"/><stop offset=".36" stop-color="#fff" stop-opacity=".02"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/></linearGradient>
<linearGradient id="${id}-er" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${MINT}" stop-opacity="0"/><stop offset=".5" stop-color="${MINT}" stop-opacity=".9"/><stop offset="1" stop-color="${MINT}" stop-opacity="0"/></linearGradient>
</defs>`);
  const shadow = (shape) => k.raw(shape.replace('/>', ` fill="#000" filter="url(#${id}-l)"/>`));
  const e = {
    /* Le fond vert profond, sous ce qui est allumé. */
    wash(cx, cy, rx, ry, op = 1) { k.raw(`<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="url(#${id}-ew)" opacity="${op}"/>`); },
    halo(cx, cy, r, op = 1) { k.raw(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#${id}-eh)" opacity="${op}" class="k-glow"/>`); },
    /* Une pastille ronde : éteinte, ou allumée avec son halo et son anneau. */
    node(cx, cy, r, icon, { on = false, size, ring = true, halo = true } = {}) {
      if (on) {
        if (halo) e.halo(cx, cy, r * 2.9);
        if (ring) k.raw(`<circle cx="${cx}" cy="${cy}" r="${r + 9}" fill="none" stroke="${ma(0.16)}"/>`);
      }
      shadow(`<circle cx="${cx}" cy="${cy}" r="${r}"/>`);
      k.raw(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#${id}-e${on ? 'on' : 'off'})" stroke="${on ? ma(0.85) : wa(0.13)}" stroke-width="${on ? 1.4 : 1.2}"/>`);
      const a = r - 1.2;
      k.raw(`<path d="M${(cx - a * 0.6).toFixed(1)} ${(cy - a * 0.8).toFixed(1)} A${a} ${a} 0 0 1 ${(cx + a * 0.6).toFixed(1)} ${(cy - a * 0.8).toFixed(1)}" fill="none" stroke="${on ? ma(0.55) : wa(0.22)}" stroke-linecap="round"/>`);
      if (icon) k.ico(icon, cx, cy, size ?? Math.round(r * 0.92), on ? MINT : wa(0.6));
    },
    /* Une puce : un objet plein, éclairé par le haut. */
    chip(x, y, w, h, { r = 10, on = false, flat = false, dash, fill, stroke } = {}) {
      if (!flat && !dash) shadow(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}"/>`);
      k.raw(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${dash ? 'none' : fill ?? `url(#${id}-e${on ? 'on' : 'off'})`}" stroke="${stroke ?? (on ? ma(0.8) : wa(dash ? 0.22 : 0.12))}" stroke-width="${on ? 1.3 : 1.1}"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`);
      if (!dash && w > 2 * r + 6) k.raw(`<path d="M${x + r} ${y + 0.8}H${x + w - r}" stroke="${on ? ma(0.6) : wa(0.2)}" stroke-linecap="round"/>`);
    },
    /* Une barre à la place d'un mot. */
    bar(x, y, w, { h = 5, fill = wa(0.15), cls } = {}) { k.raw(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${h / 2}" fill="${fill}"${cls ? ` class="${cls}"` : ''}/>`); },
    /* Une légende en petites capitales espacées. */
    cap(x, y, s, o = {}) { const size = (o.size ?? 10.5) + (ARABIC.test(String(s)) ? 2 : 0); k.t(x, y, s, { caps: true, op: 0.45, weight: 500, ...o, size }); },
    /* Un mot : l'arabe un cran plus grand, sa graphie le demande. */
    t(x, y, s, o = {}) { k.t(x, y, s, { ...o, size: (o.size ?? 11) + (ARABIC.test(String(s)) ? 1.5 : 0) }); },
    /* Un fil : éteint il est pointillé, allumé il est menthe et son impulsion le parcourt. */
    link(d, { on = false, solid = on, flow = on, cls = '' } = {}) {
      k.raw(`<path d="${d}" fill="none" stroke="${on ? ma(0.42) : wa(solid ? 0.26 : 0.2)}" stroke-width="1.2"${solid ? '' : ' stroke-dasharray="2 4"'} stroke-linecap="round"/>`);
      if (flow) k.raw(`<path d="${d}" pathLength="100" class="k-flow${cls ? ` ${cls}` : ''}" fill="none" stroke="${MINT}" stroke-width="2" stroke-linecap="round"/>`);
    },
  };
  return e;
}

export function emblem(name, locale, alt, cls = '') {
  const w = WORDS[locale];

  const EMB = {
    /* Restaurant : le plan de salle de la caisse, dessiné comme elle le
     * dessine (caisse-floor.js) et dans ses couleurs d'état (CAISSE_RING_NOIR,
     * caisse-app.js) : libre, à commander en ambre, en cours en menthe,
     * addition en rose, réglée en pointillé. Pas de salle encadrée : les
     * tables flottent sur le quadrillage qui s'efface, la légende de la caisse
     * dessous. */
    salle() {
      const s = w.salle;
      const k = kit(locale, 480, 260);
      const e = vocab(k);
      const { id } = k;
      const RING = {
        free: { s: 'rgba(255,255,255,0.30)', fill: 'rgba(255,255,255,0.02)', chair: 'rgba(255,255,255,0.20)', text: wa(0.5) },
        order: { s: '#E8C067', fill: 'rgba(232,192,103,0.08)', chair: 'rgba(232,192,103,0.50)', text: '#E8C067' },
        on: { s: '#00FFAE', fill: 'rgba(0,255,174,0.14)', chair: 'rgba(0,255,174,0.70)', text: '#00FFAE' },
        bill: { s: '#FF7DA9', fill: 'rgba(255,125,169,0.12)', chair: 'rgba(255,125,169,0.60)', text: '#FF7DA9' },
        paid: { s: 'rgba(255,255,255,0.40)', fill: 'rgba(255,255,255,0.02)', chair: 'rgba(255,255,255,0.20)', text: wa(0.4), dash: '1.5 3.5' },
      };
      k.raw(`<defs><radialGradient id="${id}-fm" cx=".5" cy=".46" r=".56"><stop offset=".45" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient><mask id="${id}-fk"><rect width="480" height="260" fill="url(#${id}-fm)"/></mask>
<radialGradient id="${id}-cm"><stop offset="0" stop-color="#00FFAE" stop-opacity=".2"/><stop offset="1" stop-color="#00FFAE" stop-opacity="0"/></radialGradient>
<radialGradient id="${id}-cr"><stop offset="0" stop-color="#FF7DA9" stop-opacity=".2"/><stop offset="1" stop-color="#FF7DA9" stop-opacity="0"/></radialGradient>
<linearGradient id="${id}-tb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#101312"/><stop offset="1" stop-color="#050605"/></linearGradient></defs>`);
      // Le sol de la caisse : quadrillage de 31, qui s'efface vers les bords.
      k.raw(`<g mask="url(#${id}-fk)"><rect x="0" y="0" width="480" height="206" fill="url(#${id}-q)"/><rect x="0" y="0" width="480" height="206" fill="url(#${id}-f)"/></g>`);
      const tick = (x, y, deg, fill) => k.raw(`<rect x="-9" y="-3" width="18" height="6" rx="3" fill="${fill}" transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${deg.toFixed(1)})"/>`);
      const table = (st, label, { cx, cy, w: tw0, h: th, round = false, seats = 4 }) => {
        const r = RING[st];
        const hot = st === 'on' || st === 'bill';
        if (hot) k.raw(`<circle cx="${cx}" cy="${cy}" r="${(Math.max(tw0, th ?? tw0) * 1.45).toFixed(0)}" fill="url(#${id}-${st === 'bill' ? 'cr' : 'cm'})" class="k-glow"/>`);
        if (round) {
          const rr = tw0 / 2 + 12;
          for (let i = 0; i < seats; i++) {
            const deg = -90 + (360 * i) / seats;
            const rad = (deg * Math.PI) / 180;
            tick(cx + rr * Math.cos(rad), cy + rr * Math.sin(rad), deg + 90, r.chair);
          }
        } else {
          const top = Math.ceil(seats / 2);
          const bot = seats - top;
          for (let j = 0; j < top; j++) tick(cx - tw0 / 2 + (tw0 * (j + 1)) / (top + 1), cy - th / 2 - 12, 0, r.chair);
          for (let j = 0; j < bot; j++) tick(cx - tw0 / 2 + (tw0 * (j + 1)) / (bot + 1), cy + th / 2 + 12, 0, r.chair);
        }
        const shape = round
          ? `<circle cx="${cx}" cy="${cy}" r="${tw0 / 2}"/>`
          : `<rect x="${cx - tw0 / 2}" y="${cy - th / 2}" width="${tw0}" height="${th}" rx="8"/>`;
        k.raw(shape.replace('/>', ` fill="url(#${id}-tb)" filter="url(#${id}-l)"/>`));
        k.raw(shape.replace('/>', ` fill="${r.fill}" stroke="${r.s}" stroke-width="1.25"${r.dash ? ` stroke-dasharray="${r.dash}"` : ''}/>`));
        if (hot) k.raw(shape.replace('/>', ` fill="none" stroke="${r.s}" stroke-width="1.25" class="k-ring"/>`));
        k.t(cx, cy + 0.5, label, { size: 11.5, anchor: 'middle', mid: true, fill: r.text, weight: 500 });
      };
      table('free', 'T7', { cx: 74, cy: 58, w: 50, round: true, seats: 2 });
      table('order', 'T8', { cx: 80, cy: 164, w: 70, h: 46, seats: 4 });
      table('on', 'T22', { cx: 210, cy: 104, w: 86, round: true, seats: 6 });
      table('bill', 'T9', { cx: 346, cy: 56, w: 84, h: 50, seats: 4 });
      table('paid', 'T12', { cx: 352, cy: 166, w: 70, h: 46, seats: 4 });
      table('free', 'T5', { cx: 438, cy: 112, w: 38, round: true, seats: 2 });
      // La légende de la caisse, dans sa capsule.
      const L = [['free', s.free], ['order', s.toOrder], ['on', s.ongoing], ['bill', s.paying], ['paid', s.paid]];
      const size = 10.5;
      const widths = L.map(([, t]) => 14 + 6 + tw(t, size + (ARABIC.test(t) ? 1.5 : 0)));
      const gap = 14;
      const total = widths.reduce((a, b) => a + b, 0) + gap * (L.length - 1) + 28;
      let x = 240 - total / 2;
      k.rect(x, 216, total, 30, { r: 15, fill: 'rgba(255,255,255,0.025)', stroke: 'rgba(255,255,255,0.10)' });
      x += 14;
      L.forEach(([st, t], i) => {
        const r = RING[st];
        k.raw(`<rect x="${x.toFixed(1)}" y="225.5" width="14" height="11" rx="3" fill="${r.fill}" stroke="${r.s}" stroke-width="1.1"${r.dash ? ' stroke-dasharray="1.5 2.5"' : ''}/>`);
        e.t(x + 20, 231.5, t, { size, op: 0.62, mid: true });
        x += widths[i] + gap;
      });
      return k.svg();
    },

    /* Boutique : le portant, une taille par cintre ; le M vient d'être vendu, le XL est épuisé. */
    tailles() {
      const t = w.tailles;
      const k = kit(locale, 480, 260);
      const e = vocab(k);
      e.wash(240, 130, 220, 130);
      k.line(30, 34, 450, 34, { stroke: wa(0.24), sw: 2, cap: 'round' });
      [30, 450].forEach((x) => k.circ(x, 34, 4, { fill: '#0b0e0d', stroke: wa(0.3) }));
      ['XS', 'S', 'M', 'L', 'XL'].forEach((sz, i) => {
        const cx = 72 + i * 84;
        const on = i === 2;
        const out = i === 4;
        if (on) e.halo(cx, 116, 124);
        const st = on ? ma(0.8) : wa(out ? 0.32 : 0.4);
        k.path(`M${cx} 52 v-6 a6 6 0 1 1 6 -6`, { stroke: st, sw: 1.4, cap: 'round' });
        k.path(`M${cx - 28} 63 L${cx} 52 L${cx + 28} 63`, { stroke: st, sw: 1.5, cap: 'round', join: 'round' });
        const d = robe(0, 0, 116);
        const tr = `translate(${cx} 58) scale(.86)`;
        if (out) k.raw(`<path d="${d}" transform="${tr}" fill="none" stroke="${wa(0.34)}" stroke-width="1.4" stroke-dasharray="3 4" stroke-linejoin="round"/>`);
        else {
          k.raw(`<path d="${d}" transform="${tr}" fill="#000" filter="url(#${k.id}-l)"/>`);
          k.raw(`<path d="${d}" transform="${tr}" fill="url(#${k.id}-e${on ? 'on' : 'off'})" stroke="${on ? ma(0.85) : wa(0.14)}" stroke-width="${on ? 1.7 : 1.4}" stroke-linejoin="round"/>`);
          k.raw(`<path d="${d}" transform="${tr}" fill="url(#${k.id}-ev)"/>`);
          k.raw(`<path d="M${cx} 68 V158" stroke="${on ? ma(0.35) : wa(0.07)}" stroke-dasharray="1 5" stroke-linecap="round"/>`);
        }
        k.g('mn', () => {
          e.chip(cx - 19, 176, 38, 28, { r: 14, on, dash: out ? '3 3' : undefined, flat: !on });
          e.t(cx, 190.5, sz, { size: 12.5, anchor: 'middle', mid: true, weight: 500, fill: on ? MINT : wa(out ? 0.34 : 0.62) });
        });
      });
      k.g('k-in', () => k.pill(240, 222, t.sold, { kind: 'acc', anchor: 'middle', size: 13, h: 30, caps: false, pad: 16 }));
      return k.svg();
    },

    /* Épicerie : la brique de lait passe à la caisse, sa ligne arrive au ticket. */
    scan() {
      const s = w.scan;
      const k = kit(locale, 480, 260);
      const e = vocab(k);
      e.wash(150, 140, 150, 120, 0.6);
      e.wash(354, 136, 160, 120);
      // La brique : haute, un toit en pignon, un bouchon.
      const brick = 'M72 84 L90 56 H138 L156 84 V226 Q156 232 150 232 H78 Q72 232 72 226 Z';
      k.raw(`<path d="${brick}" fill="#000" filter="url(#${k.id}-l)"/><path d="${brick}" fill="url(#${k.id}-eoff)" stroke="${wa(0.15)}" stroke-width="1.2" stroke-linejoin="round"/><path d="${brick}" fill="url(#${k.id}-ev)"/><path d="${brick}" fill="url(#${k.id}-et)"/>`);
      k.raw(`<path d="M72 84 H156 M90 56 L97 84 M138 56 L131 84" stroke="${wa(0.1)}" fill="none"/><path d="M92 56.8 H136 M74 84.8 H154" stroke="${wa(0.26)}" stroke-linecap="round"/>`);
      e.chip(112, 42, 20, 14, { r: 6 });
      k.raw(`<path d="M116 46 V52 M120 46 V52 M124 46 V52 M128 46 V52" stroke="${wa(0.14)}"/>`);
      k.ico('water_drop', 114, 114, 24, wa(0.38));
      e.chip(86, 148, 56, 52, { r: 6, flat: true, fill: wa(0.06) });
      k.code(92, 156, 44, 32, 0.62);
      // Le fil jusqu'à la ligne ajoutée.
      e.link('M156 174 C 208 174 216 143 272 143', { solid: true, flow: true });
      // Le ticket de caisse.
      e.chip(262, 34, 188, 194, { r: 16 });
      k.circ(284, 58, 3, { fill: wa(0.5) });
      e.cap(294, 61.5, s.title, { size: 10 });
      [[86, 80], [108, 60]].forEach(([y, wd]) => { e.bar(282, y, wd); e.bar(404, y, 26); });
      k.g('k-in', () => {
        e.chip(272, 124, 168, 38, { r: 11, on: true, flat: true, fill: ma(0.1) });
        e.t(286, 143.5, s.items[0][0], { size: 12, mid: true, op: 0.94, cls: 'mn' });
        k.g('ph', () => e.bar(286, 140.5, 70, { fill: wa(0.3) }));
        e.t(428, 143.5, k.n(7, 2), { size: 12, mono: true, anchor: 'end', mid: true, fill: MINT });
      });
      k.line(282, 180, 430, 180, { stroke: wa(0.14), dash: '3 4' });
      e.cap(282, 210, s.total, { size: 10, cls: 'mn' });
      k.t(430, 211, k.mad(39, 2), { raw: true, size: 22, mono: true, anchor: 'end', op: 0.95, weight: 500 });
      return k.svg();
    },

    /* Maison : le vase et son étiquette ; le prix convenu remplace le prix du rayon. */
    prix() {
      const k = kit(locale, 480, 260);
      const e = vocab(k);
      // Le groupe vase et étiquette, centré dans le cadre.
      const o = -38;
      e.wash(176 + o, 150, 150, 120, 0.6);
      e.wash(356 + o, 128, 170, 120);
      const v = vase(176 + o, 36, 1.12);
      k.raw(`<path d="${v}" fill="#000" filter="url(#${k.id}-l)"/><path d="${v}" fill="url(#${k.id}-eoff)" stroke="${wa(0.17)}" stroke-width="1.3" stroke-linejoin="round"/><path d="${v}" fill="url(#${k.id}-ev)"/>`);
      k.raw(`<path d="M${155 + o} 37 Q${176 + o} 29 ${197 + o} 37 Q${199 + o} 40 ${196 + o} 41 Q${176 + o} 35 ${156 + o} 41 Q${153 + o} 40 ${155 + o} 37 Z" fill="#1d2320" stroke="${wa(0.36)}" stroke-linejoin="round"/>`);
      // Un rang de chevrons peint sur la panse, et le reflet de la lumière.
      let zig = `M${126 + o} 108`;
      for (let i = 1; i <= 13; i++) zig += ` L${(126 + o + i * 7.7).toFixed(1)} ${i % 2 ? 98 : 108}`;
      k.path(zig, { stroke: wa(0.2), sw: 1.2, join: 'round' });
      k.path(`M${124 + o} 120 H${228 + o}`, { stroke: wa(0.09) });
      k.raw(`<path d="M${142 + o} 132 Q${128 + o} 172 ${156 + o} 206 Q${140 + o} 172 ${150 + o} 134 Z" fill="${wa(0.16)}" filter="url(#${k.id}-eb)"/>`);
      // Le fil, court, du col au trou de l'étiquette.
      k.path(`M${194 + o} 52 C ${232 + o} 50 ${250 + o} 92 ${276 + o} 126`, { stroke: wa(0.34), sw: 1.1 });
      // L'étiquette, allumée.
      e.halo(356 + o, 128, 150, 0.9);
      const tag = `M${262 + o} 128 L${288 + o} 86 H${440 + o} Q${452 + o} 86 ${452 + o} 98 V158 Q${452 + o} 170 ${440 + o} 170 H${288 + o} Z`;
      k.raw(`<path d="${tag}" fill="#000" filter="url(#${k.id}-l)"/><path d="${tag}" fill="url(#${k.id}-eon)" stroke="${ma(0.82)}" stroke-width="1.4" stroke-linejoin="round"/>`);
      k.raw(`<path d="M${300 + o} 86.8 H${436 + o}" stroke="${ma(0.55)}" stroke-linecap="round"/>`);
      k.circ(284 + o, 128, 5.5, { fill: '#04120c', stroke: ma(0.6) });
      e.t(306 + o, 117, k.n(1200), { size: 14, mono: true, op: 0.45 });
      k.strike(304 + o, 112, 48, { stroke: wa(0.5), cls: 'k-strike' });
      k.t(306 + o, 154, k.mad(1050), { raw: true, size: 28, mono: true, fill: MINT, weight: 500 });
      return k.svg();
    },

    /* Hôtel : la façade du riad, deux étages de portes ; la 203 est prête, sa clé allumée. */
    chambres() {
      const c = w.chambres;
      const k = kit(locale, 480, 260);
      const e = vocab(k);
      e.wash(240, 130, 240, 130, 0.8);
      e.chip(40, 36, 400, 12, { r: 3 });
      e.chip(48, 48, 384, 158, { r: 2, flat: true });
      k.line(48, 128, 432, 128, { stroke: wa(0.1) });
      k.rect(36, 206, 408, 8, { r: 2, fill: wa(0.05), stroke: wa(0.14) });
      // L'arc outrepassé des riads : un léger resserrement à la naissance (1,5 de chaque côté), puis l'arc s'arrondit.
      const arch = (x, top, bottom) => `M${x + 1.5} ${bottom} V${top + 27} A20 20 0 1 1 ${x + 38.5} ${top + 27} V${bottom} Z`;
      [[60, 120, 2], [138, 198, 1]].forEach(([top, bottom, floor], f) => {
        for (let i = 0; i < 5; i++) {
          const cx = 104 + i * 68;
          const on = f === 0 && i === 2;
          if (on) e.halo(cx, 92, 110);
          k.raw(`<path d="${arch(cx - 20, top, bottom)}" fill="${on ? `url(#${k.id}-eon)` : '#121715'}" stroke="${on ? ma(0.85) : wa(0.18)}" stroke-width="${on ? 1.5 : 1.1}"/>`);
          if (on) k.ico('key', cx, top + 26, 22, MINT);
          e.t(cx, bottom - 6, `${floor}0${i + 1}`, { size: 10.5, mono: true, anchor: 'middle', fill: on ? MINT : wa(0.5), cls: on ? undefined : 'mn' });
        }
      });
      k.circ(240, 90, 30, { stroke: MINT, sw: 1.3, cls: 'k-ring' });
      k.g('k-in', () => k.pill(240, 222, `203 · ${c.states[1]}`, { kind: 'acc', anchor: 'middle', size: 13, h: 30, caps: false, pad: 16 }));
      return k.svg();
    },

    /* Pressing : les housses avancent sur le rail ; la 0384 arrive au retrait, le client est prévenu. */
    file() {
      const f = w.file;
      const k = kit(locale, 480, 260);
      const e = vocab(k);
      e.wash(384, 132, 150, 130);
      k.line(24, 46, 456, 46, { stroke: wa(0.24), sw: 2, cap: 'round' });
      [24, 456].forEach((x) => k.circ(x, 46, 6, { fill: '#0b0e0d', stroke: wa(0.3) }));
      const bag = (cx, on) => {
        const st = on ? ma(0.85) : wa(0.38);
        k.path(`M${cx} 64 v-6 a6 6 0 1 1 6 -6`, { stroke: st, sw: 1.4, cap: 'round' });
        const d = `M${cx - 7} 66 L${cx - 24} 74 Q${cx - 30} 77 ${cx - 30} 85 L${cx - 30} 186 Q${cx - 30} 194 ${cx - 22} 194 H${cx + 22} Q${cx + 30} 194 ${cx + 30} 186 L${cx + 30} 85 Q${cx + 30} 77 ${cx + 24} 74 L${cx + 7} 66 Z`;
        k.raw(`<path d="${d}" fill="#000" filter="url(#${k.id}-l)"/><path d="${d}" fill="url(#${k.id}-e${on ? 'on' : 'off'})" stroke="${on ? ma(0.85) : wa(0.15)}" stroke-width="${on ? 1.6 : 1.3}" stroke-linejoin="round"/><path d="${d}" fill="url(#${k.id}-ev)"/>`);
        k.path(`M${cx - 7} 66 L${cx} 76 L${cx + 7} 66`, { stroke: st, sw: 1.2, join: 'round', cap: 'round' });
        k.path(`M${cx} 84 V184`, { stroke: on ? ma(0.3) : wa(0.07), dash: '1 5', cap: 'round' });
      };
      [[98, '0377'], [172, '0381'], [246, '0370']].forEach(([cx, num]) => {
        bag(cx, false);
        k.g('mn', () => {
          e.chip(cx - 27, 204, 54, 24, { r: 12, flat: true });
          e.t(cx, 216.5, num, { size: 11, mono: true, anchor: 'middle', mid: true, op: 0.55 });
        });
      });
      // Le rail allumé jusqu'au crochet du retrait.
      k.g('k-in', () => {
        k.raw(`<rect x="284" y="45" width="100" height="2" rx="1" fill="${MINT}" opacity=".7"/>`);
        [298, 322, 346].forEach((x) => k.path(`M${x} 40 l6 6 l-6 6`, { stroke: MINT, sw: 1.6, cap: 'round', join: 'round' }));
      });
      e.halo(390, 128, 130);
      k.g('k-slide', () => bag(390, true));
      k.g('k-in', () => k.pill(390, 202, `0384 · ${f.told}`, { kind: 'acc', anchor: 'middle', size: 12, h: 28, caps: false, pad: 14 }));
      return k.svg();
    },

    /* Le carnet de crédit : chaque client et ce qu'il doit ; Mme Rkia règle 50, il reste 84. */
    /* La carte de fidélité dans le Wallet du téléphone : l'achat à la caisse
     * tamponne la case suivante, la dixième déclenche la récompense. */
    fidelite() {
      const f = w.fidelite;
      const k = kit(locale, 480, 240);
      const e = vocab(k);
      e.wash(240, 130, 230, 120, 0.8);
      // L'achat, à gauche : la caisse envoie le tampon.
      e.node(58, 120, 24, 'point_of_sale');
      e.cap(58, 166, f.sale, { size: 10, anchor: 'middle' });
      e.link('M84 120 C 112 120 118 120 150 120', { on: true });
      // Le téléphone et sa carte.
      e.chip(152, 14, 150, 212, { r: 22 });
      k.rect(222, 22, 28, 5, { r: 2.5, fill: wa(0.12) });
      e.chip(164, 40, 126, 170, { r: 12, on: true });
      e.t(176, 62, f.store, { size: 11, op: 0.9, weight: 600 });
      e.cap(176, 78, f.title, { size: 8.5, op: 0.55 });
      const cols = 4;
      for (let i = 0; i < 10; i++) {
        const cx = 190 + (i % cols) * 25;
        const cy = 104 + Math.floor(i / cols) * 25;
        if (i < 7) { k.circ(cx, cy, 8.5, { fill: ma(0.85) }); k.ico('local_cafe', cx, cy, 10, INK); }
        else if (i === 7) {
          k.circ(cx, cy, 8.5, { stroke: ma(0.5), dash: '2 3' });
          k.g('k-drop d1', () => { k.circ(cx, cy, 8.5, { fill: MINT }); k.ico('local_cafe', cx, cy, 10, INK); });
          k.circ(cx, cy, 12, { stroke: MINT, sw: 1.2, cls: 'k-ring' });
        } else k.circ(cx, cy, 8.5, { stroke: wa(0.22), dash: '2 3' });
      }
      k.t(278, 196, '8 / 10', { size: 12, mono: true, anchor: 'end', fill: MINT, weight: 500 });
      e.t(176, 196, f.left, { size: 9.5, op: 0.5 });
      // La récompense, à droite : prête quand la carte est pleine.
      e.link('M302 120 C 330 120 336 120 366 120');
      e.node(394, 120, 26, 'redeem', { on: true });
      e.cap(394, 168, f.reward, { size: 10, anchor: 'middle', op: 0.6 });
      e.t(394, 186, f.gift, { size: 11, anchor: 'middle', op: 0.85 });
      return k.svg();
    },
    /* « À préparer demain » : trois sources nourrissent la liste, chaque ligne
     * arrive avec sa quantité et sa fourchette. */
    prep() {
      const p = w.prep;
      const k = kit(locale, 480, 240);
      const e = vocab(k);
      e.wash(300, 120, 220, 120, 0.8);
      const src = [[34, 'bar_chart', p.sales, true], [110, 'celebration', p.holiday, false], [186, 'calendar_month', p.payday, false]];
      src.forEach(([y, ic, label, on], i) => {
        e.node(42, y, 18, ic, { on, halo: on });
        e.cap(42, y + 31, label, { size: 8.5, anchor: 'middle', op: on ? 0.7 : 0.45 });
        e.link(`M60 ${y} C 120 ${y} 130 120 168 120`, { on: i === 0, flow: true, cls: i ? `d${i}` : '' });
      });
      e.chip(168, 18, 292, 204, { r: 16 });
      k.ico('checklist', 192, 44, 16, MINT);
      e.cap(208, 48, p.title, { size: 10, op: 0.6 });
      p.items.forEach(([name, qty, unit, range], i) => {
        const y = 92 + i * 46;
        const on = i === 0;
        k.g(`k-in d${i + 1}`, () => {
          if (on) e.chip(180, y - 22, 268, 40, { r: 11, flat: true, fill: ma(0.06), stroke: ma(0.32) });
          e.t(196, y - 2, name, { size: 12, op: on ? 0.95 : 0.7 });
          e.t(196, y + 12, range, { size: 9.5, op: 0.42 });
          k.t(436, y + 4, `${k.n(qty)}<tspan font-size=".62em" fill-opacity=".55" dx=".35em" class="u">${unit}</tspan>`, { raw: true, size: 16, mono: true, anchor: 'end', fill: on ? MINT : wa(0.75), weight: 500 });
        });
      });
      return k.svg();
    },
    carnet() {
      const c = w.carnet;
      const k = kit(locale, 480, 240);
      const e = vocab(k);
      e.wash(300, 120, 220, 120, 0.8);
      e.chip(20, 18, 270, 204, { r: 16 });
      k.circ(42, 43, 3, { fill: wa(0.5) });
      e.cap(52, 46.5, c.title, { size: 10 });
      [[0, 82, 72], [1, 118, 0], [2, 154, 90], [3, 190, 58]].forEach(([i, y, wd]) => {
        const on = i === 1;
        if (on) e.chip(30, y - 18, 250, 36, { r: 11, flat: true, fill: ma(0.06), stroke: ma(0.32) });
        e.node(52, y, 12, null);
        k.t(52, y + 0.5, c.clients[i][0], { size: 9, anchor: 'middle', mid: true, fill: on ? MINT : wa(0.5), weight: 600, cls: on ? undefined : 'mn' });
        if (on) {
          e.t(74, y - 3, c.clients[i][1], { size: 13, op: 0.94 });
          e.t(74, y + 12, c.since, { size: 9.5, op: 0.45, cls: 'mn' });
          k.g('k-a', () => k.t(268, y + 4.5, k.mad(134), { raw: true, size: 14, mono: true, anchor: 'end', op: 0.75 }));
          k.g('k-b', () => {
            k.t(214, y + 4.5, k.n(134), { size: 11, mono: true, anchor: 'end', op: 0.4 });
            k.strike(194, y + 0.5, 21, { stroke: wa(0.45) });
            k.t(268, y + 4.5, k.mad(84), { raw: true, size: 14, mono: true, anchor: 'end', fill: MINT, weight: 500 });
          });
        } else {
          e.bar(74, y - 6, wd);
          e.bar(74, y + 4, wd * 0.55, { h: 4, fill: wa(0.07) });
          e.bar(240, y - 2, 28);
        }
      });
      // Le règlement, allumé, et le rappel, en attente. La colonne de droite
      // commence à 400 : « RÈGLEMENT » en capitales espacées tient avant le bord.
      e.link('M280 118 C 310 118 312 82 336 82', { on: true });
      e.link('M280 118 C 310 118 312 158 336 158');
      e.node(362, 82, 26, 'payments', { on: true, halo: false });
      e.node(362, 158, 26, 'chat');
      e.cap(400, 77, c.pay, { size: 10, op: 0.65 });
      k.t(400, 96, `−50<tspan font-size=".7em" fill-opacity=".6" dx=".3em">MAD</tspan>`, { raw: true, size: 13, mono: true, fill: MINT });
      e.cap(400, 153, c.wa, { size: 10 });
      e.t(400, 171, `${c.rest} ${k.n(84)}`, { size: 10.5, op: 0.45, cls: 'mn' });
      return k.svg();
    },

    /* Le stock suit les ventes : la vente fait descendre le Coca jusqu'au seuil. */
    stock() {
      const s = w.stock;
      const k = kit(locale, 480, 240);
      const e = vocab(k);
      e.wash(220, 130, 220, 120);
      e.node(64, 134, 27, 'point_of_sale');
      e.cap(64, 184, s.sale, { anchor: 'middle', size: 10.5 });
      k.line(150, 190, 456, 190, { stroke: wa(0.22), sw: 1.4, cap: 'round' });
      const floor = 186;
      const H = 108;
      [[196, 0.18, 0.24, 3, true], [300, 0.7, 0.2, 12], [404, 0.48, 0.24, 6]].forEach(([cx, lvl, min, n, on], i) => {
        const x = cx - 17;
        if (on) e.halo(cx, 150, 110);
        e.chip(x, floor - H, 34, H, { r: 6, flat: !on, stroke: on ? ma(0.5) : undefined });
        const fill = (l, f) => { const h = H * l; k.raw(`<rect x="${x}" y="${(floor - h).toFixed(1)}" width="34" height="${h.toFixed(1)}" rx="${Math.min(6, h / 2).toFixed(1)}" fill="${f}"/>`); };
        if (on) {
          k.g('k-a', () => fill(0.34, wa(0.22)));
          k.g('k-b', () => fill(lvl, MINT));
          const ty = +(floor - H * min).toFixed(1);
          k.line(x - 8, ty, x + 46, ty, { stroke: ma(0.75), dash: '3 3' });
          e.t(x + 50, ty + 4.5, `${s.threshold} ${k.n(4)}`, { size: 12, fill: ma(0.85) });
        } else fill(lvl, wa(0.13));
        k.t(cx, 210, k.n(n), { size: 13, mono: true, anchor: 'middle', fill: on ? MINT : wa(0.6), weight: 500, cls: on ? 'pc' : 'mn' });
        e.t(cx, 228, s.items[i], { size: 10.5, anchor: 'middle', op: on ? 0.8 : 0.5, cls: on ? 'pn' : 'mn' });
      });
      e.link('M91 134 C 134 134 140 167 179 167', { on: true });
      k.g('k-in', () => k.pill(196, 44, s.low, { kind: 'acc', anchor: 'middle', size: 12, h: 26, caps: false, pad: 13 }));
      return k.svg();
    },

    /* Hors ligne : les tickets attendent dans l'appareil, puis partent au nuage. */
    offline() {
      const o = w.offline;
      const k = kit(locale, 400, 260);
      const e = vocab(k);
      e.wash(300, 130, 140, 130);
      // La pile de tickets gardés.
      e.chip(56, 70, 112, 150, { r: 12, flat: true, fill: '#0b0e0d' });
      e.chip(46, 60, 112, 150, { r: 12, flat: true, fill: '#0e1211' });
      e.chip(36, 50, 112, 150, { r: 12 });
      e.t(52, 76, `${o.ticket} 0414`, { size: 11, mono: true, op: 0.62 });
      e.bar(52, 90, 64);
      e.bar(52, 102, 46, { fill: wa(0.1) });
      e.bar(52, 114, 56, { fill: wa(0.1) });
      k.line(52, 136, 132, 136, { stroke: wa(0.14), dash: '3 4' });
      k.t(132, 170, k.mad(86), { raw: true, size: 18, mono: true, anchor: 'end', op: 0.94, weight: 500 });
      k.code(52, 180, 80, 14, 0.42);
      // Le chemin : en attente, puis parcouru.
      k.g('k-a', () => e.link('M172 132 L254 132'));
      k.g('k-b', () => { k.raw(`<path d="M172 132 L254 132" stroke="url(#${k.id}-eg)" stroke-width="2" stroke-linecap="round"/>`); k.raw(`<path d="M172 132 L254 132" pathLength="100" class="k-flow d3" fill="none" stroke="${MINT}" stroke-width="2" stroke-linecap="round"/>`); });
      k.path('M245 125 L254 132 L245 139', { stroke: ma(0.7), sw: 1.8, cap: 'round', join: 'round' });
      k.g('k-a', () => { e.node(144, 52, 13, null); k.t(144, 52.5, k.n(3), { size: 12, mono: true, anchor: 'middle', mid: true, op: 0.8 }); });
      k.g('k-b', () => { e.node(144, 52, 13, 'check', { size: 15 }); });
      // Le nuage : éteint, puis allumé ; l'état du réseau dessous.
      e.node(314, 132, 44, null);
      k.g('k-a', () => { k.ico('cloud_off', 314, 132, 32, wa(0.55)); e.cap(314, 206, o.off, { anchor: 'middle', size: 11 }); });
      k.g('k-b', () => { e.node(314, 132, 44, 'cloud_done', { on: true, size: 32 }); e.cap(314, 206, o.on, { anchor: 'middle', size: 11, fill: ma(0.8) }); });
      return k.svg();
    },
    /* Les cartes du hub « Fonctionnalités ». La caisse : on encaisse sur la
     * tablette, le ticket sort de l'imprimante, avec sa ligne en arabe. */
    caisse() {
      const h = w.hub;
      const k = kit(locale, 480, 280);
      const e = vocab(k);
      e.wash(140, 160, 160, 130, 0.7);
      e.wash(378, 150, 130, 140, 0.55);
      e.chip(24, 34, 236, 216, { r: 18 });
      for (let r = 0; r < 2; r++) {
        for (let c = 0; c < 3; c++) {
          const x = 40 + c * 70;
          const y = 52 + r * 56;
          e.chip(x, y, 62, 48, { r: 10, flat: true, fill: wa(0.04) });
          k.circ(x + 17, y + 17, 7, { fill: wa(0.09) });
          e.bar(x + 10, y + 33, 26 + ((r + c) % 2) * 14, { fill: wa(0.14) });
        }
      }
      k.line(40, 170, 244, 170, { stroke: wa(0.12), dash: '3 4' });
      e.bar(40, 182, 40, { fill: wa(0.12) });
      k.t(244, 190, k.n(295, 2), { size: 14, mono: true, anchor: 'end', op: 0.7, weight: 500 });
      // Le bouton, seule chose allumée.
      e.halo(142, 222, 116, 0.9);
      e.chip(40, 205, 204, 34, { r: 12, on: true });
      e.t(142, 222.5, `${h.pay} · ${k.n(295)}`, { size: 13, anchor: 'middle', mid: true, fill: MINT, weight: 500 });
      e.link('M244 222 C 284 222 268 72 300 72', { on: true });
      // L'imprimante et le ticket qui en sort.
      e.chip(300, 40, 156, 60, { r: 14 });
      e.bar(318, 56, 40, { fill: wa(0.12) });
      k.circ(436, 58, 3, { fill: wa(0.35) });
      k.rect(318, 86, 120, 6, { r: 3, fill: '#020302', stroke: wa(0.1) });
      k.g('k-in', () => {
        e.chip(324, 92, 108, 162, { r: 4, flat: true, fill: '#101513', stroke: wa(0.16) });
        e.t(378, 112, 'KIWI', { size: 11, mono: true, anchor: 'middle', op: 0.55, weight: 500 });
        [[126, 46], [140, 34]].forEach(([y, wd]) => { e.bar(338, y, wd, { h: 4 }); e.bar(400, y, 18, { h: 4 }); });
        k.line(338, 156, 418, 156, { stroke: wa(0.16), dash: '3 3' });
        e.t(378, 176, h.thanks, { size: 11, anchor: 'middle', op: 0.75 });
        k.t(418, 204, k.mad(295), { raw: true, size: 16, mono: true, anchor: 'end', op: 0.94, weight: 500 });
        k.code(340, 218, 76, 14, 0.4);
      });
      return k.svg();
    },

    /* Stock et catalogue : chaque modèle en tailles et couleurs ; l'inventaire
     * compte 2 là où le stock en attendait 4. */
    catalogue() {
      const h = w.hub;
      const k = kit(locale, 480, 280);
      const e = vocab(k);
      e.wash(240, 140, 230, 140, 0.7);
      const xs = [176, 248, 320, 392];
      const ys = [92, 144, 196];
      k.ico('checkroom', 76, 47, 26, wa(0.5));
      ['S', 'M', 'L', 'XL'].forEach((c, i) => e.t(xs[i], 51, c, { size: 13, anchor: 'middle', weight: 500, op: 0.55 }));
      k.line(40, 68, 440, 68, { stroke: wa(0.1) });
      const swatch = ['#d8d4c8', '#5b615d', '#0b0e0d'];
      const counts = [[3, 5, 4, 0], [2, null, 6, 1], [4, 3, 2, 2]];
      ys.forEach((y, r) => {
        k.circ(76, y, 13, { fill: swatch[r], stroke: wa(r === 2 ? 0.34 : 0.14) });
        counts[r].forEach((n, c) => {
          if (n === null) return;
          e.chip(xs[c] - 30, y - 21, 60, 42, { r: 10, flat: true, dash: n === 0 ? '3 3' : undefined, fill: wa(0.035) });
          e.t(xs[c], y + 0.5, k.n(n), { size: 15, mono: true, anchor: 'middle', mid: true, op: n === 0 ? 0.3 : 0.6 });
        });
      });
      // La case comptée : 4 attendus, 2 sur le portant ; la pastille dit l'écart.
      const fx = xs[1];
      const fy = ys[1];
      e.halo(fx, fy, 110);
      e.chip(fx - 30, fy - 21, 60, 42, { r: 10, on: true });
      k.g('k-a', () => e.t(fx, fy + 0.5, k.n(4), { size: 17, mono: true, anchor: 'middle', mid: true, op: 0.7 }));
      k.g('k-b', () => e.t(fx, fy + 1, k.n(2), { size: 20, mono: true, anchor: 'middle', mid: true, fill: MINT, weight: 500 }));
      k.g('k-in', () => k.pill(240, 234, h.count, { kind: 'acc', anchor: 'middle', size: 13, h: 30, caps: false, pad: 16 }));
      return k.svg();
    },

    /* OrderPro : le QR de la table, la commande sur le téléphone du client,
     * puis la caisse et la cuisine. */
    orderpro() {
      const h = w.hub;
      const k = kit(locale, 480, 280);
      const e = vocab(k);
      e.wash(206, 140, 150, 140);
      // Le chevalet de table et son QR.
      k.line(12, 216, 140, 216, { stroke: wa(0.18), sw: 1.5, cap: 'round' });
      e.chip(28, 84, 96, 132, { r: 10 });
      const qx = 44;
      const qy = 100;
      [[0, 0], [44, 0], [0, 44]].forEach(([dx, dy]) => {
        k.rect(qx + dx + 1, qy + dy + 1, 18, 18, { r: 3, stroke: wa(0.55), sw: 2 });
        k.rect(qx + dx + 6, qy + dy + 6, 8, 8, { r: 1.5, fill: wa(0.55) });
      });
      for (let i = 0; i < 8; i++) {
        for (let j = 0; j < 8; j++) {
          if ((i < 3 && j < 3) || (i > 4 && j < 3) || (i < 3 && j > 4)) continue;
          if ((i * 7 + j * 3 + i * j) % 3 !== 0) continue;
          k.rect(qx + i * 8 + 1, qy + j * 8 + 1, 6, 6, { r: 1, fill: wa(0.45) });
        }
      }
      e.t(76, 192, h.table, { size: 12, anchor: 'middle', op: 0.55 });
      e.link('M124 148 L160 148');
      // Le téléphone du client, allumé : il ajoute un plat.
      e.halo(206, 140, 150);
      e.chip(160, 26, 92, 230, { r: 20, on: true });
      e.bar(192, 38, 28, { fill: ma(0.3) });
      for (let i = 0; i < 4; i++) {
        const y = 60 + i * 44;
        const on = i === 1;
        if (on) e.chip(166, y - 4, 80, 40, { r: 10, flat: true, fill: ma(0.1), stroke: ma(0.5) });
        e.chip(172, y + 2, 24, 24, { r: 6, flat: true, fill: wa(0.07) });
        e.bar(202, y + 6, on ? 24 : 20, { fill: on ? wa(0.42) : wa(0.16) });
        e.bar(202, y + 17, 14, { h: 4, fill: wa(0.1) });
        if (on) { k.circ(234, y + 14, 8, { fill: MINT }); k.ico('add', 234, y + 14, 13, INK); }
        else { k.circ(234, y + 14, 8, { stroke: wa(0.3) }); k.ico('add', 234, y + 14, 12, wa(0.55)); }
      }
      e.bar(190, 244, 32, { h: 3, fill: wa(0.25) });
      // La commande passe par la caisse avant la cuisine.
      e.link('M252 140 L292 140', { on: true });
      e.link('M340 140 L396 140', { on: true, cls: 'd2' });
      e.node(316, 140, 24, 'point_of_sale');
      e.node(420, 140, 24, 'chef_hat');
      e.cap(316, 188, h.till, { anchor: 'middle', size: 11.5 });
      e.cap(420, 188, h.kitchen, { anchor: 'middle', size: 11.5 });
      return k.svg();
    },
    /* Kiwi Commerce, la grande scène du haut de page : le site et le
     * téléphone du client, le stock du magasin dont une case baisse, la
     * commande, puis la caisse et la livraison. « small » : la même histoire
     * empilée pour un téléphone. */
    ...Object.fromEntries([['scene', false], ['scenem', true]].map(([key, small]) => [key, () => {
      const m = w.commerce;
      const k = small ? kit(locale, 400, 500) : kit(locale, 1200, 424);
      const e = vocab(k);
      const d = robe(0, 0, 116);
      const dress = (cx, top, sc, op, lit) => k.raw(`<path d="${d}" transform="translate(${cx} ${top}) scale(${sc})" fill="url(#${k.id}-eoff)" stroke="${lit ? ma(0.7) : wa(op)}" stroke-width="${(1.5 / sc).toFixed(2)}" stroke-linejoin="round"/><path d="${d}" transform="translate(${cx} ${top}) scale(${sc})" fill="url(#${k.id}-ev)"/>`);

      if (!small) {
        // Le site, sur grand écran, derrière le téléphone.
        e.wash(250, 190, 300, 200);
        e.chip(24, 22, 420, 306, { r: 20 });
        [46, 60, 74].forEach((x) => k.circ(x, 44, 3.4, { fill: wa(0.2) }));
        k.rect(96, 34, 250, 20, { r: 10, fill: wa(0.05) });
        e.t(221, 48, m.address, { size: 11.5, anchor: 'middle', op: 0.55 });
        k.line(24, 66, 444, 66, { stroke: wa(0.08) });
        e.t(46, 102, m.yours, { size: 18, weight: 500, op: 0.9 });
        e.bar(232, 94, 40, { fill: wa(0.14) }); e.bar(284, 94, 30, { fill: wa(0.14) });
        [[46, 0.36], [152, 0.28], [258, 0.28]].forEach(([x, op]) => {
          k.rect(x, 122, 94, 128, { r: 13, fill: wa(0.035), stroke: wa(0.09) });
          dress(x + 47, 142, 0.74, op);
          e.bar(x + 2, 266, 60, { fill: wa(0.22) });
          e.bar(x + 2, 282, 36, { h: 4, fill: wa(0.11) });
        });
      }

      // Le téléphone du client.
      const P = small ? { x: 10, y: 10, w: 164, h: 318 } : { x: 326, y: 62, w: 182, h: 350 };
      const px = P.x + P.w / 2;
      const by = P.y + P.h - 56;
      e.halo(px, by + 20, 150, 0.9);
      e.chip(P.x, P.y, P.w, P.h, { r: 30, fill: '#0b0f0d', stroke: wa(0.24) });
      k.rect(px - 22, P.y + 12, 44, 5, { r: 2.5, fill: wa(0.16) });
      k.rect(P.x + 14, P.y + 28, P.w - 28, P.h - 196, { r: 18, fill: wa(0.045), stroke: wa(0.1) });
      dress(px, P.y + (small ? 39 : 45), small ? 0.86 : 1.04, 0.42);
      const ty = P.y + P.h - 144;
      e.t(P.x + 18, ty, m.piece, { size: 13.5, op: 0.75 });
      k.t(P.x + 18, ty + 24, k.mad(450), { raw: true, size: 18, mono: true, op: 0.95, weight: 500 });
      ['S', 'M', 'L'].forEach((sz, i) => {
        const x = P.x + 18 + i * 42;
        k.rect(x, ty + 38, 36, 28, { r: 9, fill: i === 1 ? wa(0.12) : 'none', stroke: wa(i === 1 ? 0.55 : 0.16) });
        e.t(x + 18, ty + 52.5, sz, { size: 13, anchor: 'middle', mid: true, op: i === 1 ? 0.95 : 0.5 });
      });
      e.chip(P.x + 14, by, P.w - 28, 40, { r: 15, on: true });
      k.raw(`<rect x="${P.x + 14}" y="${by}" width="${P.w - 28}" height="40" rx="15" fill="none" stroke="${MINT}" class="k-ring"/>`);
      e.t(px, by + 20.5, m.order, { size: 15.5, anchor: 'middle', mid: true, fill: MINT, weight: 500 });

      // Le stock du magasin : la case de la taille vendue baisse d'une pièce.
      const K = small ? { x: 200, y: 10, w: 190, h: 226, cols: ['S', 'M', 'L'], cw: 46, gap: 6, left: 20 } : { x: 600, y: 40, w: 314, h: 262, cols: ['S', 'M', 'L', 'XL'], cw: 54, gap: 8, left: 54 };
      const rows = [[6, 8, 5, 3], [4, 5, 7, 2], [3, 6, 4, 1]];
      const cx = (i) => K.x + K.left + i * (K.cw + K.gap);
      const ry = (r) => K.y + (small ? 78 : 84) + r * (small ? 48 : 56);
      const ch = small ? 40 : 46;
      const hx = cx(1);
      const hy = ry(1);
      e.wash(K.x + K.w / 2, K.y + K.h / 2, K.w * 0.8, K.h * 0.75);
      // Le fil part du bouton et passe derrière la carte du stock.
      const from = [P.x + P.w, by + 20];
      const to = small ? [K.x + 96, K.y + K.h] : [K.x, hy + ch / 2];
      if (small) e.link(`M${from[0]} ${from[1]} L${to[0] - 10} ${from[1]} Q${to[0]} ${from[1]} ${to[0]} ${from[1] - 10} L${to[0]} ${to[1]}`, { on: true });
      else e.link(`M${from[0]} ${from[1]} C ${from[0] + 70} ${from[1]} ${to[0] - 64} ${to[1]} ${to[0]} ${to[1]}`, { on: true });
      e.chip(K.x, K.y, K.w, K.h, { r: 20 });
      k.ico('inventory_2', K.x + 30, K.y + 30, 18, wa(0.5));
      e.t(K.x + 48, K.y + 35, small ? m.stockShort : m.stock, { size: small ? 14 : 15.5, weight: 500, op: 0.9 });
      K.cols.forEach((c, i) => e.t(cx(i) + K.cw / 2, K.y + (small ? 68 : 72), c, { size: 12.5, anchor: 'middle', op: i === 1 ? 0.85 : 0.4 }));
      rows.forEach((row, r) => {
        if (!small) k.circ(K.x + 30, ry(r) + ch / 2, 8, { fill: [wa(0.75), wa(0.34), 'none'][r], stroke: wa(0.34) });
        K.cols.forEach((c, i) => {
          const on = r === 1 && i === 1;
          if (on) e.halo(cx(i) + K.cw / 2, ry(r) + ch / 2, 92);
          e.chip(cx(i), ry(r), K.cw, ch, { r: 11, on, flat: !on, fill: on ? undefined : wa(0.035), stroke: on ? undefined : wa(0.09) });
          const o = { size: on ? 21 : 16, anchor: 'middle', mid: true, weight: on ? 600 : 400, fill: on ? MINT : undefined, op: on ? 1 : 0.55 };
          const at = [cx(i) + K.cw / 2, ry(r) + ch / 2 + 1];
          if (!on) e.t(at[0], at[1], String(row[i]), o);
          else { e.t(at[0], at[1], '5', { ...o, cls: 'k-a' }); e.t(at[0], at[1], '4', { ...o, cls: 'k-b' }); }
        });
      });
      k.raw(`<rect x="${hx}" y="${hy}" width="${K.cw}" height="${ch}" rx="11" fill="none" stroke="${MINT}" stroke-width="1.3" class="k-ring d1"/>`);

      // La commande, puis la caisse et la livraison.
      const O = small ? { x: 10, y: 356, w: 250, h: 112 } : { x: 962, y: 52, w: 226, h: 128 };
      if (small) { const x = hx + K.cw + 46; e.link(`M${x} ${K.y + K.h} L${x} 342 Q${x} 356 ${x - 14} 356 L${O.x + O.w - 24} 356`, { on: true, cls: 'd1' }); }
      else e.link(`M${K.x + K.w} ${hy + ch / 2} C ${K.x + K.w + 30} ${hy + ch / 2} ${O.x - 30} ${O.y + 64} ${O.x} ${O.y + 64}`, { on: true, cls: 'd1' });
      k.g('k-in d1', () => {
        e.chip(O.x, O.y, O.w, O.h, { r: 18, on: false, stroke: ma(0.34) });
        k.circ(O.x + 22, O.y + 28, 4, { fill: MINT });
        e.t(O.x + 35, O.y + 33, m.newOrder, { size: 14, weight: 500, op: 0.92 });
        k.t(O.x + 20, O.y + (small ? 68 : 76), k.mad(450), { raw: true, size: 22, mono: true, op: 1, weight: 500 });
        e.t(O.x + 20, O.y + (small ? 94 : 106), m.cod, { size: 13, op: 0.6 });
      });
      const N = small ? [[302, 412], [362, 412]] : [[1018, 262], [1132, 262]];
      const R = small ? 22 : 28;
      if (small) e.link(`M${O.x + O.w} 412 L${N[0][0] - R} 412`, { on: true, cls: 'd2' });
      else e.link(`M${O.x + 56} ${O.y + O.h} L${N[0][0]} ${N[0][1] - R}`, { on: true, cls: 'd2' });
      e.link(`M${N[0][0] + R} ${N[0][1]} L${N[1][0] - R} ${N[1][1]}`, { on: true, cls: 'd3' });
      e.node(...N[0], R, 'point_of_sale');
      e.node(...N[1], R, 'local_shipping');
      if (!small) {
        e.t(N[0][0], N[0][1] + 54, m.till, { anchor: 'middle', size: 13.5, op: 0.7 });
        e.t(N[1][0], N[1][1] + 54, m.ship, { anchor: 'middle', size: 13.5, op: 0.7 });
      }
      return k.svg();
    }])),

    /* Un seul catalogue : le stock de la caisse, la vitrine qui le lit ; la
     * pièce à zéro y est marquée épuisée. La ligne et la pièce allumées sont
     * les deux bouts du même fil. */
    sync() {
      const m = w.commerce;
      const k = kit(locale, 480, 300);
      const e = vocab(k);
      e.wash(250, 150, 230, 140);
      e.chip(24, 28, 176, 244, { r: 16 });
      k.ico('point_of_sale', 47, 54, 16, wa(0.45));
      e.cap(61, 58.5, m.till, { size: 10.5, cls: 'q13' });
      [3, 0, 5, 2].forEach((n, i) => {
        const y = 72 + i * 46;
        const on = i === 0;
        e.chip(36, y, 152, 38, { r: 9, flat: true, fill: on ? ma(0.06) : wa(0.035), stroke: on ? ma(0.42) : undefined });
        k.circ(54, y + 19, 7, { fill: on ? ma(0.3) : wa(0.1) });
        e.bar(68, y + 16.5, 56 - (i % 2) * 14, { fill: on ? wa(0.3) : wa(0.16) });
        e.t(176, y + 19.5, String(n), { size: 16, anchor: 'end', mid: true, weight: 500, fill: on ? MINT : undefined, op: on ? 1 : n ? 0.7 : 0.3, cls: 'q18' });
      });
      // La vitrine, dans sa fenêtre ; au téléphone son titre se raccourcit.
      e.chip(268, 28, 188, 244, { r: 16 });
      k.ico('storefront', 291, 54, 16, wa(0.45));
      e.cap(305, 58.5, m.shop, { size: 10.5, cls: 'mn' });
      e.cap(305, 58.5, m.store, { size: 13, cls: 'ph' });
      const tile = (x, y, state) => {
        const on = state === 'on';
        const out = state === 'out';
        if (on) e.halo(x + 39, y + 46, 96);
        e.chip(x, y, 78, 92, { r: 12, on, dash: out ? '3 3' : undefined, flat: !on });
        if (out) {
          k.rect(x + 8, y + 8, 62, 42, { r: 7, stroke: wa(0.16), dash: '3 3' });
          k.circ(x + 39, y + 29, 9, { stroke: wa(0.16), dash: '2 3' });
          e.t(x + 39, y + 70, m.soldout, { size: 11.5, anchor: 'middle', mid: true, op: 0.6, cls: 'q14' });
          return;
        }
        e.chip(x + 8, y + 8, 62, 42, { r: 7, flat: true, fill: wa(on ? 0.07 : 0.045) });
        k.circ(x + 39, y + 29, 9, { fill: wa(on ? 0.16 : 0.08) });
        e.bar(x + 8, y + 60, 44, { h: 4, fill: wa(on ? 0.34 : 0.14) });
        e.bar(x + 8, y + 74, 28, { h: 4, fill: on ? ma(0.6) : wa(0.1), cls: on ? undefined : 'mn' });
      };
      tile(280, 72, 'on');
      tile(280, 172, 'out');
      tile(366, 72);
      tile(366, 172);
      e.link('M188 91 C 236 91 232 101 280 101', { on: true });
      k.raw(`<path d="M188 137 C 236 137 232 201 280 201" fill="none" stroke="${wa(0.4)}" stroke-width="1.5" stroke-dasharray="2 4" stroke-linecap="round"/>`);
      return k.svg();
    },

    /* Une commande en ligne à confirmer : elle arrive de la boutique, et le
     * bouton allumé l'envoie en livraison. Le mot est celui du produit
     * (« Confirmer la livraison », assets/pos-boutique/web-orders.js).
     * Au téléphone, une carte à part, plus large et plus grosse : sans la
     * ligne du client ni les pastilles de côté. */
    /* Ce que voit le client : la boutique sur ordinateur, et devant elle la
     * commande sur téléphone (nom, téléphone, ville, paiement à la livraison). */
    boutique() {
      const m = w.commerce;
      const k = kit(locale, 480, 300);
      const e = vocab(k);
      const d = robe(0, 0, 116);
      const dress = (cx, top, sc, op) => k.raw(`<path d="${d}" transform="translate(${cx} ${top}) scale(${sc})" fill="url(#${k.id}-eoff)" stroke="${wa(op)}" stroke-width="${(1.4 / sc).toFixed(2)}" stroke-linejoin="round"/>`);
      e.wash(190, 150, 210, 140);
      // L'ordinateur : l'annonce, le nom, trois pièces. Au téléphone, il se tait.
      k.g('mn', () => {
      e.chip(18, 34, 318, 232, { r: 14 });
      [32, 42, 52].forEach((x) => k.circ(x, 48, 2.6, { fill: wa(0.18) }));
      k.line(18, 60, 336, 60, { stroke: wa(0.08) });
      k.rect(19, 60, 316, 20, { fill: wa(0.035) });
      e.t(150, 73.5, m.announce, { size: 9.5, anchor: 'middle', op: 0.6 });
      e.t(34, 103, m.yours, { size: 13, weight: 500, op: 0.85 });
      k.ico('search', 266, 99, 14, wa(0.45));
      k.ico('shopping_bag', 288, 99, 14, wa(0.45));
      [[34, 0.3, 450], [118, 0.22, 380], [202, 0.22, 520]].forEach(([x, op, price]) => {
        k.rect(x, 116, 76, 82, { r: 10, fill: wa(0.035), stroke: wa(0.09) });
        dress(x + 38, 124, 0.5, op);
        e.bar(x + 2, 210, 48, { fill: wa(0.2) });
        k.t(x + 2, 232, k.mad(price), { raw: true, size: 11, mono: true, op: 0.6 });
      });
      });
      // Le téléphone : l'étape de la commande, que rien d'autre ne montre sur
      // la page (nom, téléphone, ville, paiement à la livraison, total avec
      // les 19,00 de livraison du dessin de la commande).
      k.g('mn', () => {
      e.halo(386, 266, 92, 0.9);
      e.chip(318, 18, 140, 268, { r: 24 });
      k.rect(330, 32, 116, 10, { r: 5, fill: wa(0.05) });
      k.rect(330, 50, 32, 32, { r: 8, fill: wa(0.04), stroke: wa(0.1) });
      dress(346, 55, 0.2, 0.4);
      k.t(370, 63, k.mad(450), { raw: true, size: 12, mono: true, op: 0.85, weight: 500 });
      e.t(370, 77, m.size, { size: 10, op: 0.5 });
      [[90, 'person', m.name], [118, 'call', m.phone], [146, 'location_on', m.city]].forEach(([y, ico, label], i) => {
        k.rect(330, y, 116, 22, { r: 7, stroke: wa(i === 2 ? 0.24 : 0.14) });
        k.ico(ico, 341, y + 11, 11, wa(0.42));
        e.t(351, y + 11.5, label, { size: 10, mid: true, op: i === 2 ? 0.8 : 0.45 });
      });
      k.ico('expand_more', 436, 157, 12, wa(0.4));
      k.ico('payments', 336, 186, 12, wa(0.55));
      e.t(346, 186.5, m.cod, { size: 9.5, mid: true, op: 0.7 });
      k.line(330, 200, 446, 200, { stroke: wa(0.14), dash: '3 4' });
      e.t(332, 216, m.ship, { size: 10, op: 0.5 });
      k.t(444, 216, k.n(19, 2), { size: 10.5, mono: true, anchor: 'end', op: 0.6 });
      e.t(332, 234, m.total, { size: 10.5, op: 0.75, weight: 500 });
      k.t(444, 234, k.mad(469), { raw: true, size: 12, mono: true, anchor: 'end', op: 0.9, weight: 500 });
      e.chip(332, 246, 112, 28, { r: 10, on: true });
      e.t(388, 260.5, m.order, { size: 12.5, anchor: 'middle', mid: true, fill: MINT, weight: 500 });
      });
      // Au téléphone, l'étape de la commande seule, en grand, sur toute la largeur.
      k.g('ph', () => {
      e.halo(330, 248, 120, 0.95);
      e.chip(36, 22, 408, 256, { r: 20 });
      [[44, 'person', m.name], [88, 'call', m.phone], [132, 'location_on', m.city]].forEach(([y, ico, label], i) => {
        k.rect(56, y, 190, 34, { r: 10, stroke: wa(i === 2 ? 0.26 : 0.15) });
        k.ico(ico, 74, y + 17, 15, wa(0.45));
        e.t(90, y + 17.5, label, { size: 14, mid: true, op: i === 2 ? 0.85 : 0.5, cls: 'q14' });
      });
      k.ico('expand_more', 230, 149, 16, wa(0.4));
      k.ico('payments', 66, 200, 16, wa(0.6));
      e.t(84, 200.5, m.cod, { size: 13, mid: true, op: 0.75, cls: 'q13' });
      k.rect(266, 44, 40, 40, { r: 10, fill: wa(0.04), stroke: wa(0.1) });
      dress(286, 50, 0.24, 0.42);
      k.t(318, 60, k.mad(450), { raw: true, size: 15, mono: true, op: 0.85, weight: 500, cls: 'q15' });
      e.t(318, 79, m.size, { size: 13, op: 0.5, cls: 'q13' });
      e.t(268, 120, m.ship, { size: 13, op: 0.55, cls: 'q13' });
      k.t(424, 120, k.n(19, 2), { size: 14, mono: true, anchor: 'end', op: 0.65, cls: 'q14' });
      k.line(266, 136, 426, 136, { stroke: wa(0.14), dash: '3 4' });
      e.t(268, 160, m.total, { size: 14, op: 0.8, weight: 500, cls: 'q14' });
      k.t(424, 161, k.mad(469), { raw: true, size: 16, mono: true, anchor: 'end', op: 0.9, weight: 500, cls: 'q16' });
      e.chip(266, 182, 158, 42, { r: 13, on: true });
      e.t(345, 203.5, m.order, { size: 15, anchor: 'middle', mid: true, fill: MINT, weight: 500, cls: 'q15' });
      });
      return k.svg();
    },

    webcmd() {
      const m = w.commerce;
      const k = kit(locale, 480, 300);
      const e = vocab(k);
      e.wash(280, 236, 220, 90);
      k.g('mn', () => {
        // La boutique en ligne envoie la commande.
        e.link('M64 54 L96 54', { solid: true });
        e.node(42, 54, 22, 'storefront', { size: 20 });
        e.cap(42, 100, m.store, { anchor: 'middle', size: 10.5 });
        e.t(42, 119, m.web, { anchor: 'middle', size: 11, op: 0.35 });
        e.chip(96, 22, 288, 252, { r: 18 });
        e.cap(116, 50, m.newOrder, { size: 10.5 });
        e.t(364, 50, 'W-4K2QX', { size: 12.5, mono: true, anchor: 'end', op: 0.7 });
        k.ico('person', 126, 84, 18, wa(0.45));
        e.bar(142, 78, 88, { fill: wa(0.3) });
        e.bar(142, 90, 54, { h: 4, fill: wa(0.12) });
        e.node(348, 84, 14, 'call', { size: 15 });
        e.bar(116, 120, 96, { fill: wa(0.2) });
        e.t(220, 124, '× 2', { size: 11.5, mono: true, op: 0.5 });
        k.t(364, 125, k.n(900, 2), { size: 13, mono: true, anchor: 'end', op: 0.7 });
        e.t(116, 152, m.ship, { size: 12, op: 0.55 });
        k.t(364, 153, k.n(19, 2), { size: 13, mono: true, anchor: 'end', op: 0.7 });
        k.line(114, 170, 366, 170, { stroke: wa(0.14), dash: '3 4' });
        e.cap(116, 197, m.total, { size: 10.5 });
        k.t(364, 199, k.mad(919, 2), { raw: true, size: 15.5, mono: true, anchor: 'end', op: 0.8, weight: 500 });
        e.chip(114, 216, 80, 36, { r: 12, flat: true, fill: 'none', stroke: wa(0.22) });
        e.t(154, 234.5, m.decline, { size: 12, anchor: 'middle', mid: true, op: 0.6 });
        e.halo(292, 244, 104, 0.95);
        e.chip(202, 216, 164, 36, { r: 12, on: true });
        e.t(284, 234.5, m.confirm, { size: 12.5, anchor: 'middle', mid: true, fill: MINT, weight: 500 });
        // Confirmée, elle part en livraison.
        e.link('M366 234 C 392 234 394 222 416 222', { on: true, cls: 'd1' });
        e.node(438, 222, 22, 'local_shipping', { size: 20 });
        e.cap(438, 268, m.ship, { anchor: 'middle', size: 10.5 });
        e.t(438, 287, 'Ozon Express', { anchor: 'middle', size: 11, op: 0.35 });
      });
      k.g('ph', () => {
        e.chip(40, 28, 400, 244, { r: 18 });
        k.ico('storefront', 72, 57, 16, wa(0.5));
        e.cap(88, 62, m.newOrder, { size: 13 });
        e.t(416, 62, 'W-4K2QX', { size: 15, mono: true, anchor: 'end', op: 0.75 });
        e.bar(64, 95, 120, { h: 6, fill: wa(0.22) });
        e.t(196, 100, '× 2', { size: 14, mono: true, op: 0.55 });
        k.t(416, 102, k.n(900, 2), { size: 15, mono: true, anchor: 'end', op: 0.75 });
        e.t(64, 134, m.ship, { size: 14, op: 0.6 });
        k.t(416, 135, k.n(19, 2), { size: 15, mono: true, anchor: 'end', op: 0.75 });
        k.line(62, 154, 418, 154, { stroke: wa(0.16), dash: '3 4' });
        e.cap(64, 186, m.total, { size: 13 });
        k.t(416, 188, k.mad(919, 2), { raw: true, size: 18, mono: true, anchor: 'end', op: 0.85, weight: 500 });
        e.chip(62, 206, 112, 44, { r: 13, flat: true, fill: 'none', stroke: wa(0.24) });
        e.t(118, 228.5, m.decline, { size: 14, anchor: 'middle', mid: true, op: 0.65 });
        e.halo(301, 232, 120, 0.95);
        e.chip(184, 206, 234, 44, { r: 13, on: true });
        e.t(301, 228.5, m.confirm, { size: 14.5, anchor: 'middle', mid: true, fill: MINT, weight: 500 });
      });
      return k.svg();
    },

    /* Le suivi : confirmée, colis prêt, expédiée, livrée ; la page de suivi,
     * reliée à l'étape allumée, montre où en est le colis, sans téléphone ni
     * adresse. */
    suivi() {
      const m = w.commerce;
      const k = kit(locale, 480, 300);
      const e = vocab(k);
      e.wash(270, 130, 190, 130);
      const Y = 74;
      const xs = [72, 184, 296, 408];
      const icons = ['check', 'inventory_2', 'local_shipping', 'location_on'];
      k.line(96, Y, 160, Y, { stroke: wa(0.5), sw: 1.4 });
      k.line(208, Y, 272, Y, { stroke: wa(0.5), sw: 1.4 });
      e.link(`M320 ${Y} L384 ${Y}`);
      xs.forEach((x, i) => {
        const on = i === 2;
        if (i === 3) {
          k.circ(x, Y, 24, { stroke: wa(0.24), dash: '3 4' });
          k.ico(icons[i], x, Y, 22, wa(0.3));
        } else e.node(x, Y, 24, icons[i], { on, size: on ? 24 : 20 });
        if (on) k.circ(x, Y, 24, { stroke: MINT, sw: 1.3, cls: 'k-ring' });
        e.cap(x, Y + 50, m.steps[i], { anchor: 'middle', size: 11, fill: on ? ma(0.85) : undefined, op: i === 3 ? 0.3 : 0.45, cls: 'q13' });
      });
      // La page de suivi du client, reliée à l'étape où il en est.
      e.link(`M296 ${Y + 60} L296 ${Y + 66} Q296 ${Y + 74} 288 ${Y + 74} L248 ${Y + 74} Q240 ${Y + 74} 240 ${Y + 82} L240 ${Y + 88}`, { on: true, cls: 'd1' });
      k.g('k-in', () => {
        const top = Y + 88;
        e.chip(120, top, 240, 92, { r: 14 });
        e.cap(140, top + 25, m.track, { size: 10.5, cls: 'q13' });
        k.ico('lock', 340, top + 21, 14, wa(0.25), { cls: 'mn' });
        e.t(140, top + 56, 'W-4K2QX', { size: 14, mono: true, op: 0.85, weight: 500, cls: 'q16' });
        e.bar(140, top + 74, 200, { h: 4, fill: wa(0.07) });
        e.bar(140, top + 74, 150, { h: 4, fill: wa(0.45) });
      });
      return k.svg();
    },
  };

  if (!EMB[name]) throw new Error(`emblème inconnu : ${name}`);
  const rtl = locale === 'ar' ? ' is-rtl' : '';
  const label = alt == null ? ' aria-hidden="true"' : ` role="img" aria-label="${esc(alt)}"`;
  return `<figure class="fx fx--em fx--${name}${rtl}${cls ? ' ' + cls : ''}"${label}><span class="fx-stage" aria-hidden="true">${EMB[name]()}</span></figure>`;
}
