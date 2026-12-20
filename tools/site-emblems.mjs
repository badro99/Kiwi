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
import { kit, wa, ma, MINT, INK, PAPER, ATLAS, robe, trimRobe, vase, tw } from './site-figures.mjs';
import WORDS from '../content/site/figures.mjs';

const ARABIC = /[\u0600-\u06FF]/;

/* Le vocabulaire commun : halo, pastille, puce, barre, légende, fil. Le dégradé
 * -eg est en coordonnées de la figure : sur un trait plat, une boîte de hauteur
 * nulle n'en dessine aucun. */
function vocab(k) {
  const { id } = k;
  const shadow = (shape) => k.raw(shape.replace('/>', ` fill="#0A0F0D" filter="url(#${id}-l)"/>`));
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
      k.raw(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#${id}-e${on ? 'on' : 'off'})" stroke="${on ? ma(.88) : k.paint('rim')}" stroke-width="${on ? 1.4 : 1.2}"/>`);
      k.circ(cx,cy,r-.8,{fill:k.paint('pearl')});
      if(r>=20) k.circ(cx,cy,r-4,{stroke:on?ma(.35):wa(.2),dash:'1 3'});
      const a = r - 1.2;
      k.raw(`<path d="M${(cx - a * 0.6).toFixed(1)} ${(cy - a * 0.8).toFixed(1)} A${a} ${a} 0 0 1 ${(cx + a * 0.6).toFixed(1)} ${(cy - a * 0.8).toFixed(1)}" fill="none" stroke="${on ? ma(0.55) : wa(0.22)}" stroke-linecap="round"/>`);
      if (icon) k.ico(icon, cx, cy, size ?? Math.round(r * 0.92), on ? MINT : wa(.86));
    },
    /* Une puce : un objet plein, éclairé par le haut. */
    chip(x, y, w, h, { r = 10, on = false, flat = false, dash, fill, stroke } = {}) {
      if (!flat && !dash) shadow(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}"/>`);
      k.raw(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${dash ? 'none' : fill ?? `url(#${id}-e${on ? 'on' : 'off'})`}" stroke="${stroke ?? (on ? ma(.79) : dash ? wa(.28) : k.paint('rim'))}" stroke-width="${on ? 1.3 : 1.1}"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`);
      if (!dash && !flat && h>20) k.rect(x+1,y+1,w-2,h-2,{r:r-1,fill:k.paint('f'),op:.76});
      if (!dash && w > 2 * r + 6) k.raw(`<path d="M${x + r} ${y + 0.8}H${x + w - r}" stroke="${on ? ma(0.6) : wa(0.2)}" stroke-linecap="round"/>`);
    },
    /* Une barre à la place d'un mot. */
    bar(x, y, w, { h = 5, fill = wa(0.15), cls } = {}) { k.raw(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${h / 2}" fill="${fill}"${cls ? ` class="${cls}"` : ''}/>`); },
    /* Une légende en petites capitales espacées. */
    cap(x, y, s, o = {}) { const size = (o.size ?? 10.5) + (ARABIC.test(String(s)) ? 2 : 0); k.t(x, y, s, { caps: true, op: 0.76, weight: 500, ...o, size }); },
    /* Un mot : l'arabe un cran plus grand, sa graphie le demande. */
    t(x, y, s, o = {}) { k.t(x, y, s, { ...o, size: (o.size ?? 11) + (ARABIC.test(String(s)) ? 1.5 : 0) }); },
    /* Un fil : éteint il est pointillé, allumé il est menthe et son impulsion le parcourt. */
    link(d, { on = false, solid = on, flow = on, cls = '' } = {}) {
      k.raw(`<path d="${d}" fill="none" stroke="${on ? ma(0.42) : wa(solid ? 0.26 : 0.2)}" stroke-width="1.2"${solid ? '' : ' stroke-dasharray="2 4"'} stroke-linecap="round"/>`);
      if (flow) k.path(d,{stroke:ma(.1),sw:5,cap:'round'});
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
        free: { s: 'rgba(247,245,240,0.30)', fill: 'rgba(247,245,240,0.02)', chair: 'rgba(247,245,240,0.20)', text: wa(0.5) },
        order: { s: '#F7F5F0', fill: 'rgba(247,245,240,0.08)', chair: 'rgba(247,245,240,0.50)', text: '#F7F5F0' },
        on: { s: '#7DF2B0', fill: 'rgba(125,242,176,0.14)', chair: 'rgba(125,242,176,0.70)', text: '#7DF2B0' },
        bill: { s: '#0B6E4F', fill: 'rgba(11,110,79,0.12)', chair: 'rgba(11,110,79,0.60)', text: '#0B6E4F' },
        paid: { s: 'rgba(247,245,240,0.40)', fill: 'rgba(247,245,240,0.02)', chair: 'rgba(247,245,240,0.20)', text: wa(0.4), dash: '1.5 3.5' },
      };
      k.raw(`<defs><radialGradient id="${id}-fm" cx=".5" cy=".46" r=".56"><stop offset=".45" stop-color="#F7F5F0"/><stop offset="1" stop-color="#F7F5F0" stop-opacity="0"/></radialGradient><mask id="${id}-fk"><rect width="480" height="260" fill="url(#${id}-fm)"/></mask>
<radialGradient id="${id}-cm"><stop offset="0" stop-color="#7DF2B0" stop-opacity=".2"/><stop offset="1" stop-color="#7DF2B0" stop-opacity="0"/></radialGradient>
<radialGradient id="${id}-cr"><stop offset="0" stop-color="#0B6E4F" stop-opacity=".2"/><stop offset="1" stop-color="#0B6E4F" stop-opacity="0"/></radialGradient>
<linearGradient id="${id}-tb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#053B2C"/><stop offset="1" stop-color="#0A0F0D"/></linearGradient></defs>`);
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
      k.rect(x, 216, total, 30, { r: 15, fill: 'rgba(247,245,240,0.025)', stroke: 'rgba(247,245,240,0.10)' });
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
      [30, 450].forEach((x) => k.circ(x, 34, 4, { fill: '#0A0F0D', stroke: wa(0.3) }));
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
          k.raw(`<path d="${d}" transform="${tr}" fill="#0A0F0D" filter="url(#${k.id}-l)"/>`);
          k.raw(`<path d="${d}" transform="${tr}" fill="url(#${k.id}-e${on ? 'on' : 'off'})" stroke="${on ? ma(0.85) : wa(0.14)}" stroke-width="${on ? 1.7 : 1.4}" stroke-linejoin="round"/>`);
          k.raw(`<path d="${d}" transform="${tr}" fill="url(#${k.id}-ev)"/>`);
          trimRobe(k,tr,on);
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
      k.raw(`<path d="${brick}" fill="#0A0F0D" filter="url(#${k.id}-l)"/><path d="${brick}" fill="url(#${k.id}-eoff)" stroke="${wa(0.15)}" stroke-width="1.2" stroke-linejoin="round"/><path d="${brick}" fill="url(#${k.id}-ev)"/><path d="${brick}" fill="url(#${k.id}-et)"/>`);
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
      k.raw(`<path d="${v}" fill="#0A0F0D" filter="url(#${k.id}-l)"/><path d="${v}" fill="url(#${k.id}-eoff)" stroke="${wa(0.17)}" stroke-width="1.3" stroke-linejoin="round"/><path d="${v}" fill="url(#${k.id}-ev)"/>`);
      k.raw(`<path d="M${155 + o} 37 Q${176 + o} 29 ${197 + o} 37 Q${199 + o} 40 ${196 + o} 41 Q${176 + o} 35 ${156 + o} 41 Q${153 + o} 40 ${155 + o} 37 Z" fill="#053B2C" stroke="${wa(0.36)}" stroke-linejoin="round"/>`);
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
      k.raw(`<path d="${tag}" fill="#0A0F0D" filter="url(#${k.id}-l)"/><path d="${tag}" fill="url(#${k.id}-eon)" stroke="${ma(0.82)}" stroke-width="1.4" stroke-linejoin="round"/>`);
      k.raw(`<path d="M${300 + o} 86.8 H${436 + o}" stroke="${ma(0.55)}" stroke-linecap="round"/>`);
      k.circ(284 + o, 128, 5.5, { fill: '#0A0F0D', stroke: ma(0.6) });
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
          k.raw(`<path d="${arch(cx - 20, top, bottom)}" fill="${on ? `url(#${k.id}-eon)` : '#0A0F0D'}" stroke="${on ? ma(0.85) : wa(0.18)}" stroke-width="${on ? 1.5 : 1.1}"/>`);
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
      [24, 456].forEach((x) => k.circ(x, 46, 6, { fill: '#0A0F0D', stroke: wa(0.3) }));
      const bag = (cx, on) => {
        const st = on ? ma(0.85) : wa(0.38);
        k.path(`M${cx} 64 v-6 a6 6 0 1 1 6 -6`, { stroke: st, sw: 1.4, cap: 'round' });
        const d = `M${cx - 7} 66 L${cx - 24} 74 Q${cx - 30} 77 ${cx - 30} 85 L${cx - 30} 186 Q${cx - 30} 194 ${cx - 22} 194 H${cx + 22} Q${cx + 30} 194 ${cx + 30} 186 L${cx + 30} 85 Q${cx + 30} 77 ${cx + 24} 74 L${cx + 7} 66 Z`;
        k.raw(`<path d="${d}" fill="#0A0F0D" filter="url(#${k.id}-l)"/><path d="${d}" fill="url(#${k.id}-e${on ? 'on' : 'off'})" stroke="${on ? ma(0.85) : wa(0.15)}" stroke-width="${on ? 1.6 : 1.3}" stroke-linejoin="round"/><path d="${d}" fill="url(#${k.id}-ev)"/>`);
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
    // Bound ledger. The selected row extends past the binding, into the
    // two routes that can change the customer's balance.
    carnet() {
      const c = w.carnet, k = kit(locale,480,306), e = vocab(k);
      e.wash(246,151,240,166);
      k.body(32,38,243,235,18,'mid');
      k.rect(33,40,238,226,{r:15,fill:wa(.27)});
      k.body(24,28,246,236,16,'panel');
      k.line(43,30,43,261,{stroke:ma(.23)});
      for (const y of [55,86,117,185,216,247]) {
        k.circ(34,y,4,{fill:INK,stroke:wa(.25)});
        k.rect(14,y-2.6,22,5.2,{r:2.6,fill:k.paint('metal'),stroke:wa(.35),sw:.65});
      }
      e.cap(60,58,c.title,{size:11.5,op:.88});
      k.line(59,73,253,73,{stroke:wa(.22)});
      k.path('M228 28h20v36l-10-7-10 7Z',{fill:k.paint('lit'),stroke:ma(.65)});
      k.path('M232 30v26m12-26v26',{stroke:ma(.5),dash:'1 2'});
      const selected = 145;
      for (const [i,y,wd] of [[0,96,66],[1,selected,0],[2,198,84],[3,235,53]]) {
        const on = i === 1;
        if (on) {
          e.halo(178,y,130,.56);
          e.chip(47,y-27,240,54,{r:13,on:true});
        }
        k.disc(72,y,13,on?'acc':'mid');
        k.t(72,y,c.clients[i][0],{size:11,weight:600,anchor:'middle',mid:true,fill:on?PAPER:wa(.81)});
        if (!on) {
          e.bar(96,y-5,wd,{h:4,fill:wa(.25)});
          e.bar(96,y+4,wd*.64,{h:3});
          e.bar(218,y-2,28);
          continue;
        }
        e.t(94,y-2,c.clients[i][1],{size:15,weight:500,op:1});
        e.t(94,y+14,c.since,{size:11,op:.76});
        k.g('k-a',()=>k.t(274,y+6,k.mad(134),{raw:true,size:19,mono:true,anchor:'end',op:1}));
        k.g('k-b',()=>{
          k.t(274,y-6,k.n(134),{size:12,mono:true,anchor:'end',op:.68});
          k.strike(251,y-10,24,{stroke:wa(.83)});
          k.t(274,y+15,k.mad(84),{raw:true,size:20,mono:true,anchor:'end',fill:MINT,weight:600});
        });
      }
      e.link('M287 145C319 145 296 86 323 86',{on:true});
      e.link('M287 145C319 145 296 215 323 215',{on:true,cls:'d2'});
      k.star(287,145,2);
      for (const [y,ic,txt] of [[86,'payments',c.pay],[215,'chat',c.wa]]) {
        e.chip(320,y-34,154,68,{r:16});
        e.node(344,y,16,ic,{on:y===86,size:18,ring:false});
        e.cap(369,y-6,txt,{size:10.5,op:.86});
        if (y === 86) k.t(369,105,k.mad(-50),{raw:true,size:18,mono:true,fill:MINT});
      }
      e.t(369,234,`${c.rest} ${k.n(84)}`,{size:14,op:.9});
      return k.svg();
    },

    // Glass gauges with a separate meniscus and foot. Equal units share
    // the same height. A single sale takes the first gauge below its mark.
    stock() {
      const s=w.stock, k=kit(locale,480,306), e=vocab(k);
      e.wash(240,172,226,145);
      k.raw(`<defs><linearGradient id="${k.id}-tube"><stop stop-color="${ma(.3)}"/><stop offset=".09" stop-color="${wa(.05)}"/><stop offset=".22" stop-color="${wa(.19)}"/><stop offset=".31" stop-color="${wa(.045)}"/><stop offset=".77" stop-color="${wa(.015)}"/><stop offset="1" stop-color="${ma(.23)}"/></linearGradient></defs>`);
      e.node(50,166,28,'point_of_sale',{size:26});
      e.cap(50,217,s.sale,{size:12,anchor:'middle',op:.86});
      e.link('M78 166C110 166 100 202 138 202',{on:true});
      const ellipse=(x,y,r,fill,stroke)=>k.raw(`<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${r*.25}" fill="${fill}" stroke="${stroke}"/>`);
      for (const [i,x,n] of [[0,162,3],[1,295,12],[2,417,6]]) {
        const on=i===0, color=on?MINT:PAPER;
        if(on) k.glow(x,211,91);
        ellipse(x,233,43,INK,on?ma(.63):wa(.3));
        ellipse(x,229,43,k.paint('b'),k.paint('rim'));
        ellipse(x,228,33,INK,on?ma(.62):wa(.22));
        k.path(`M${x-29} 70a29 7 0 0 1 58 0v156a29 7 0 0 1-58 0Z`,{fill:k.paint('tube'),stroke:on?ma(.51):wa(.38)});
        const level=(quantity)=>{
          const y=226-quantity*10;
          k.path(`M${x-26} ${y}v${226-y}a26 6 0 0 0 52 0V${y}Z`,{fill:on?k.paint('lit'):wa(.14),stroke:on?ma(.69):wa(.24)});
          ellipse(x,y,26,on?MINT:wa(.36),on?PAPER:wa(.55));
        };
        if(on) {
          k.g('k-a',()=>level(5));
          k.g('k-b',()=>level(n));
          k.line(x-38,186,x+39,186,{stroke:ma(.88),dash:'2 3'});
          k.star(x+29,186,1.8);
          e.t(x+38,180,`${s.threshold} ${k.n(4)}`,{size:12,fill:MINT});
        } else level(n);
        ellipse(x,70,29,wa(.06),k.paint('rim'));
        k.line(x-21,78,x-21,218,{stroke:wa(.31),sw:1.6});
        k.line(x+20,87,x+20,219,{stroke:wa(.54),sw:4,dash:'1 9'});
        k.t(x,264,k.n(n),{size:21,mono:true,weight:500,anchor:'middle',fill:color});
        e.t(x,287,s.items[i],{size:13,anchor:'middle',op:.86});
      }
      k.g('k-in',()=>k.pill(162,16,s.low,{kind:'acc',anchor:'middle',size:13,h:29,caps:false,pad:15}));
      return k.svg();
    },

    offline() {
      const o=w.offline, k=kit(locale,480,306), e=vocab(k);
      e.wash(274,136,208,156);
      k.path('M110 236C261 311 409 217 439 127S311 62 231 78',{stroke:ma(.26),dash:'1 5',cap:'round'});
      k.paper(81,66,138,196,'lo');
      k.paper(63,50,138,196,'mid');
      k.paper(45,34,138,196,'hi');
      e.t(62,65,`${o.ticket} 0414`,{size:14,weight:500,op:.98});
      k.line(61,78,167,78,{stroke:ma(.42)});
      for(const [i,w] of [65,40,53].entries()){
        e.bar(62,91+13*i,w,{h:4,fill:wa(.32)});
        e.bar(147,91+13*i,19,{h:4,fill:wa(.48)});
      }
      k.line(53,138,175,138,{stroke:wa(.48),dash:'3 3'});
      for(const x of [45,183]) k.circ(x,138,4,{fill:INK});
      k.t(166,169,k.mad(86),{raw:true,size:23,mono:true,weight:500,anchor:'end',op:1});
      k.code(62,184,104,21,.78);
      k.g('k-a',()=>{
        e.node(179,41,17);
        k.t(179,41,k.n(3),{size:15,mono:true,anchor:'middle',mid:true,op:.94});
      });
      k.g('k-b',()=>e.node(179,41,17,'check',{on:true,size:19}));
      const arc='M219 154C253 86 285 86 325 133';
      e.link(arc,{solid:true});
      k.g('k-b',()=>{
        e.link(arc,{on:true,cls:'d3'});
        k.star(268,104,2);
      });
      k.circ(219,154,4,{fill:MINT,stroke:PAPER});
      k.circ(378,137,75,{stroke:ma(.23),dash:'1 5',sw:2});
      k.circ(378,137,65,{stroke:ma(.21)});
      e.node(378,137,50);
      k.g('k-a',()=>{
        k.ico('cloud_off',378,137,46,wa(.74));
        e.cap(378,246,o.off,{anchor:'middle',size:13,op:.88});
      });
      k.g('k-b',()=>{
        e.node(378,137,50,'cloud_done',{on:true,size:48});
        k.star(413,101,2.4);
        e.cap(378,246,o.on,{anchor:'middle',size:13,fill:MINT});
      });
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
          const icon = ['soup_kitchen','water_drop','shopping_bag','checkroom','redeem','sell'][3*r+c];
          k.ico(icon, x + 17, y + 17, 17, r+c ? wa(.62) : MINT);
          if (!r && !c) k.star(x+50,y+11,2);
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
      k.rect(318, 86, 120, 6, { r: 3, fill: '#0A0F0D', stroke: wa(0.1) });
      k.g('k-in', () => {
        k.paper(324, 92, 108, 162, 'hi');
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
      const swatch = [PAPER, ATLAS, INK];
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
    /* Kiwi Commerce. La vitrine : le téléphone du client commande, la commande
     * arrive dans Kiwi, passe à la caisse puis part en livraison.
     * Au téléphone (classes q13 à q16, site.css), les mots grossissent pour
     * rester lisibles une fois la figure réduite ; mn s'efface, ph apparaît. */
    vitrine() {
      const m = w.commerce;
      const k = kit(locale, 480, 300);
      const e = vocab(k);
      e.wash(118, 170, 150, 140);
      e.wash(344, 150, 150, 140, 0.55);
      // Le téléphone : la pièce, son prix, ses tailles, le bouton.
      e.halo(118, 254, 116, 0.85);
      e.chip(50, 16, 136, 266, { r: 24 });
      k.rect(62, 30, 112, 122, { r: 14, fill: wa(0.04), stroke: wa(0.1) });
      const d = robe(0, 0, 116);
      k.raw(`<path d="${d}" transform="translate(118 46) scale(.74)" fill="url(#${k.id}-eoff)" stroke="${wa(0.32)}" stroke-width="1.8" stroke-linejoin="round"/><path d="${d}" transform="translate(118 46) scale(.74)" fill="url(#${k.id}-ev)"/>`);
      k.path('M104 49Q118 78 132 49M118 61V131M102 129Q118 132 134 129',{stroke:ma(.63),sw:1.4});
      k.line(116,71,116,122,{stroke:wa(.53),dash:'1 3'});
      e.bar(66, 164, 62, { fill: wa(0.3), cls: 'mn' });
      k.t(66, 190, k.mad(450), { raw: true, size: 16, mono: true, op: 0.9, weight: 500, cls: 'q16' });
      ['S', 'M', 'L'].forEach((sz, i) => {
        const x = 66 + i * 36;
        k.rect(x, 204, 30, 24, { r: 8, fill: i === 1 ? wa(0.1) : 'none', stroke: wa(i === 1 ? 0.5 : 0.16) });
        e.t(x + 15, 216.5, sz, { size: 12, anchor: 'middle', mid: true, op: i === 1 ? 0.9 : 0.5, cls: 'q13' });
      });
      e.chip(62, 240, 112, 32, { r: 12, on: true });
      e.t(118, 256.5, m.order, { size: 13.5, anchor: 'middle', mid: true, fill: MINT, weight: 500, cls: 'q15' });
      // Le bouton envoie la commande dans Kiwi.
      e.link('M186 256 C 222 256 204 118 238 118', { on: true });
      k.g('k-in', () => {
        e.chip(238, 36, 214, 108, { r: 14 });
        k.circ(256, 57, 3, { fill: wa(0.5) });
        e.cap(266, 60.5, m.newOrder, { size: 10.5, cls: 'q13' });
        e.t(256, 92, 'W-4K2QX', { size: 14, mono: true, op: 0.85, weight: 500, cls: 'q16' });
        k.t(436, 92, k.mad(450), { raw: true, size: 15, mono: true, anchor: 'end', op: 0.9, cls: 'q16' });
        e.t(256, 122, m.cod, { size: 12.5, op: 0.6, cls: 'q14' });
      });
      // Puis la caisse, puis la livraison : le fil part du milieu de la commande.
      e.link('M345 144 L345 156 Q345 164 337 164 L304 164 Q296 164 296 172 L296 182', { on: true, cls: 'd1' });
      e.link('M320 206 L380 206', { on: true, cls: 'd2' });
      k.g('qn', () => e.node(296, 206, 24, 'point_of_sale'));
      k.g('qn', () => e.node(404, 206, 24, 'local_shipping'));
      e.cap(296, 252, m.till, { anchor: 'middle', size: 11.5, cls: 'q13' });
      e.cap(404, 252, m.ship, { anchor: 'middle', size: 11.5, cls: 'q13' });
      e.t(296, 271, m.held, { anchor: 'middle', size: 11, op: 0.35, cls: 'mn' });
      e.t(404, 271, 'Ozon Express', { anchor: 'middle', size: 11, op: 0.35, cls: 'mn' });
      return k.svg();
    },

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
        k.disc(54,y+19,8,on?'acc':'mid');
        if(on) k.star(54,y+19,1.5);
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
        const tr = `translate(${x+39} ${y+14}) scale(.255)`;
        k.path(robe(0,0,116), { tr, fill:k.paint(on ? 'lit':'b'), stroke:on ? MINT:wa(.57), sw:3 });
        k.path('M-16 3Q0 39 16 3M0 21V111', { tr, stroke:wa(.7), sw:3 });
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
      e.bar(374,24,28,{h:3,fill:wa(.56)});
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

/* Each trial has a physical part and the result of the action. Its state
 * follows the matching UI label, even when scrolling back up the page. */
export function trial(i, locale) {
  const k = kit(locale,320,228);
  k.glow(160,139,112,.77);
  k.raw(`<ellipse cx="160" cy="181" rx="131" ry="31" fill="${k.paint('f')}" stroke="${ma(.3)}"/><ellipse cx="160" cy="181" rx="114" ry="23" fill="none" stroke="${ma(.52)}" stroke-dasharray="1 4"/>`);
  const signal = (x,y,ic) => {
    k.g('trial-result',()=>{
      k.glow(x,y,47);
      k.disc(x,y,23,'acc');
      k.circ(x,y,29,{stroke:ma(.37),dash:'1 4'});
      k.ico(ic,x,y,23,MINT);
    });
  };
  const slip = (x,y,w,h,tier) => {
    k.paper(x,y,w,h,tier);
    k.rect(x+10,y+12,w*.42,4,{fill:ma(.88),r:2});
    for (let j=0;j<3;j++) k.line(x+10,y+29+j*9,x+w-10-j%2*13,y+29+j*9,{stroke:wa(.53),sw:2,cap:'round'});
    k.code(x+11,y+h-26,w-22,13,.83);
  };
  if(i===0) {
    k.wire('M107 74Q143 5 208 74');
    k.body(66,63,82,129,15,'panel');
    k.rect(72,69,70,117,{r:10,fill:INK,stroke:wa(.22)});
    k.line(96,76,118,76,{stroke:wa(.41),sw:3,cap:'round'});
    slip(81,87,52,87,'mid');
    signal(219,86,'cloud_done');
    k.path('M185 116q34 34 68 0m-58 12q24 26 48 0m-37 12q13 13 26 0',{stroke:ma(.65),sw:1.6,cap:'round'});
  } else if (i===1) {
    k.body(79,48,162,94,20,'panel');
    k.rect(90,91,140,11,{r:5,stroke:wa(.42),fill:INK});
    k.line(101,65,136,65,{stroke:wa(.53),dash:'1 3',sw:6});
    k.star(219,66);
    k.g('trial-result',()=>slip(109,96,102,100,'hi'));
    signal(232,150,'print');
  } else if (i===2) {
    k.wire('M159 31V52M159 31Q92 20 65 96M159 31Q226 20 253 96');
    slip(119,51,80,119,'hi');
    k.g('trial-result',()=>{
      slip(41,95,51,87,'acc');
      slip(228,95,51,87,'acc');
    });
    signal(159,157,'call_split');
  } else if (i===3) {
    k.body(46,45,228,12,6,'hi');
    for (let j=0;j<3;j++) {
      const x=59+71*j;
      const y=j===1?73:63;
      slip(x,y,59,j===1?111:89,j===1?'acc':'lo');
      k.body(x+21,44,17,y-38,5,'panel',{flat:true});
    }
    signal(159,118,'cancel');
  } else {
    k.body(95,40,130,80,10,'panel');
    k.rect(104,49,112,62,{r:6,fill:k.paint('q')});
    k.path('M109 93l25-16 17 10 24-23 13 9 22-12',{stroke:MINT,sw:2,join:'round',cap:'round'});
    k.shape('M68 153L94 119H226L252 153Z','mid');
    k.body(67,151,186,35,7,'panel');
    k.line(135,167,185,167,{stroke:wa(.42),sw:4,cap:'round'});
    k.line(99,135,194,135,{stroke:wa(.31),dash:'10 3',sw:9});
    signal(228,119,'notifications_active');
  }
  return `<span class="trial-art" aria-hidden="true">${k.svg()}</span>`;
}

/* Small engraved objects carried by the six photographs. */
export function seal(id) {
  const plates = {
    restaurant:'M12 46h56l-6 7H18ZM17 41q5-6 13-9l7-12h6l7 12q8 3 13 9ZM36 15h8M32 36h16',
    boutique:'M32 14l-11 5-7 26 8 3 6-14-6 30q18 5 36 0l-6-30 6 14 8-3-7-26-11-5q-8 9-16 0ZM32 15l8 13 8-13M40 28v34M30 59h20',
    epicerie:'M24 28h27v35H24ZM51 28l7-6v35l-7 6M24 28l6-11h24l4 5M30 17v-6h24v6M51 28l3-11M24 54q13-7 27 0M38 33q-12 15 0 15t0-15',
    maison:'M32 14q8-2 16 0l-2 11q0 4 7 9 13 14-4 30H31q-17-16-4-30 7-5 7-9ZM24 41q16 4 32 0M24 48q16 4 32 0M34 21h12',
    hotel:'M18 64V15h44v49ZM27 64V38q0-9 13-15 13 6 13 15v26M40 37v26M32 45h2m12 0h2M14 11h52',
    pressing:'M34 22a6 6 0 1 1 6 6v5L14 49q-4 4 2 4h48q6 0 2-4L40 33M30 46h20M25 59h30'
  };
  return `<svg class="trade-seal" viewBox="0 0 80 80" fill="none" aria-hidden="true"><circle cx="40" cy="40" r="37" stroke="${ma(.42)}" stroke-dasharray="1 3"/><path d="${plates[id]}" stroke="${PAPER}" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
}

/* One more etched glass sheet in each successive plan. */
export function planMark(index) {
  const faces = Array.from({length:index+1},(_,j)=>{
    const y=30+(index-j)*9;
    return `<path d="M5 ${y}l34-16q3-1 6 0l34 16q3 2 0 4L45 ${y+20}q-3 1-6 0L5 ${y+4}q-3-2 0-4Z" fill="${j===index?ma(.16):INK}" stroke="${j===index?MINT:wa(.47)}"/>`;
  }).join('');
  return `<svg class="plan-mark" viewBox="0 0 84 80" aria-hidden="true">${faces}<path d="M18 32l24-11 24 11-24 11Z" fill="none" stroke="${ma(.58)}" stroke-dasharray="1 3"/></svg>`;
}

/* A stepped roof line and two flights over the directory's sample café. */
export function skyline() {
  return `<svg class="skyline" aria-hidden="true" viewBox="0 0 420 106" fill="none">
    <defs>
      <linearGradient id="bay" x2="0" y2="1"><stop stop-color="${ATLAS}"/><stop offset="1" stop-color="${INK}"/></linearGradient>
      <pattern id="windows" width="12" height="13" patternUnits="userSpaceOnUse"><path d="M3 9V5q2-4 4 0v4Z" fill="${ma(.45)}"/></pattern>
    </defs>
    <circle cx="276" cy="65" r="43" fill="${ma(.12)}" stroke="${ma(.54)}"/>
    <path d="M-8 87Q126-41 278 70M123 79Q255-39 437 74" stroke="${ma(.55)}"/>
    <path d="M0 81H42V63H64V70H111V56H156V70H172V53H201V60H242V46H252V61H270V73H337V61H361V51H391V71H420V105H0Z" fill="url(#bay)" stroke="${ma(.54)}"/>
    <defs><path id="medina" d="M0 90H30V76H82V48H88V27H94V18H98V27H104V48H110V80H137V69H163V84H186V75H215V68H232V87H282V65Q294 40 306 65V84H323V72H351V85H399V80H420V106H0Z"/></defs>
    <use href="#medina" fill="${INK}" stroke="${ma(.83)}"/>
    <use href="#medina" fill="url(#windows)" opacity=".72"/>
    <path d="M88 34h16M86 46h20M82 55h28M282 68h24M304 78h36V93H0" stroke="${ma(.34)}" stroke-dasharray="2 3"/>
    <g fill="${PAPER}"><circle cx="96" cy="16" r="1.7"/><circle cx="177" cy="22" r="2"/><circle cx="332" cy="27" r="1.8"/></g>
  </svg>`;
}
