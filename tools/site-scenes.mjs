/* Les figures « objet réel » des pages métier, et les piliers stock et hors
 * ligne de l'accueil. Même principe que tools/site-objects.mjs : la photo d'un
 * objet du métier et, devant, l'écran Kiwi.
 *
 * Ce que montre la photo est ce que compte Kiwi : trois bouteilles sur l'étagère
 * et 3 au stock, trois caftans et un cintre vide pour la taille épuisée, deux
 * tajines et une harira pour le bon de la table 9. Les mots viennent de
 * content/site/figures.mjs. Styles : assets/site/objects.css. */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { esc, icon } from './site-chrome.mjs';
import { hashed } from './commerce-page.mjs';
import { barcode, carnetScene } from './site-objects.mjs';
import { num } from './site-figures.mjs';
import WORDS from '../content/site/figures.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/* Le QR du chevalet est un vrai QR (assets/qrcode.js) : il ouvre la carte de
 * démonstration du Café Atlas, celle que montre le téléphone à côté. */
const QR_TARGET = 'https://kiwi-os.com/OrderPro.html?s=demo';
let qrSvg = '';
function qr() {
  if (qrSvg) return qrSvg;
  const box = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'assets/qrcode.js'), 'utf8'), box);
  const m = box.window.KiwiQR.matrix(QR_TARGET, 'M');
  let d = '';
  for (let y = 0; y < m.size; y += 1) for (let x = 0; x < m.size; x += 1) if (m.get(x, y)) d += `M${x} ${y}h1v1h-1z`;
  qrSvg = `<svg class="ob-qr" viewBox="0 0 ${m.size} ${m.size}" shape-rendering="crispEdges" focusable="false"><path d="${d}"/></svg>`;
  return qrSvg;
}

const SIZE = {
  etagere: [1200, 534], imprimante: [560, 1167], caftans: [1240, 802], jean: [780, 647], scan: [900, 789], yaourts: [900, 615],
  vase: [640, 1123], cadeau: [1100, 711], depot: [1240, 802], housses: [1280, 788], passe: [1200, 542], chevalet: [1000, 676], kefta: [640, 640],
};
const photo = (name, alt) => `<img src="${hashed(`/assets/site/art/${name}.webp`)}" width="${SIZE[name][0]}" height="${SIZE[name][1]}" alt="${esc(alt)}" loading="lazy" decoding="async">`;
const pic = (name, alt, on = '') => `<div class="ob-pic">${photo(name, alt)}${on}</div>`;
const flip = (was, now) => `<b class="ob-flip"><s>${was}</s><span class="ob-new">${now}</span></b>`;
const li = (label, value, cls = '') => `<li${cls ? ` class="${cls}"` : ''}><span>${label}</span>${value}</li>`;
const chip = (cls, ic, label) => `<span class="ob-chip ${cls}">${ic ? icon(ic) : ''}<span>${esc(label)}</span></span>`;

const SCENES = {
  /* Accueil : la bouteille vendue laisse son rond sur l'étagère. */
  rayon({ w, n }) {
    const s = w.stock;
    return pic('etagere', s.title, '<span class="ob-minus">−1</span>')
      + `<div class="ob-card"><p class="ob-cap">${esc(s.items[1])}</p><p class="ob-big">${flip(n(4), n(3))}</p>
        ${chip('ob-alert', 'notifications', s.low)}
        <ul>${li(esc(s.items[0]), `<bdi>${n(12)}</bdi>`)}${li(esc(s.items[2]), `<bdi>${n(6)}</bdi>`)}</ul></div>`;
  },

  /* Accueil : le ticket sort quand même ; au retour du réseau, tout est envoyé. */
  horsligne({ w, n, mad }) {
    const o = w.offline;
    const [tea, soup] = [w.salle.items[1], w.qr.dishes[0]];
    return pic('imprimante', o.ticket, `<div class="ob-tag"><b>${esc(w.fidelite.store)}</b><span>${esc(o.ticket)} 0414</span>
          <ul>${li(esc(tea[0]), `<bdi>${n(tea[1])}</bdi>`)}${li(esc(soup[0]), `<bdi>${n(soup[1])}</bdi>`)}</ul>
          <p class="ob-tot"><span>${esc(w.salle.total)}</span><b>${mad(tea[1] + soup[1])}</b></p>${barcode()}</div>`)
      + `<div class="ob-card"><p class="ob-state ob-state--off">${icon('wifi_off')}<b>${esc(o.off)}</b></p>
        <ul>${['0412', '0413', '0414'].map((t) => li(`${esc(o.ticket)} ${t}`, icon('check'), 'ob-sent')).join('')}</ul>
        <p class="ob-state ob-state--on">${icon('cloud_done')}<b>${esc(o.on)}</b></p></div>`;
  },

  tailles({ w, n, mad }) {
    const t = w.tailles;
    const ring = ['S', 'M', 'L', 'XL'].map((z, i) => `<span class="ob-ring ob-ring--${i}">${z}</span>`).join('');
    const dots = ['noir', 'beige', 'bordeaux'].map((c, i) => `<span class="ob-dot ob-dot--${c}"></span>${i === 2 ? `<small>${esc(t.colours[2])}</small>` : ''}`).join('');
    return pic('caftans', t.name, ring)
      + `<div class="ob-card"><b class="ob-name">${esc(t.name)}</b><p class="ob-price">${mad(1850)}</p><p class="ob-dots">${dots}</p>
        <ul>${li('S', `<bdi>${n(2)}</bdi>`)}${li('M', flip(n(3), n(2)), 'ob-hit')}${li('L', `<bdi>${n(1)}</bdi>`)}${li('XL', `<small>${esc(t.out)}</small>`, 'ob-off')}</ul></div>`;
  },

  etiquettes({ w, n, mad }) {
    const e = w.etiquettes;
    const [name, size] = e.item.split(' · ');
    return pic('jean', e.item, `<div class="ob-tag"><b>${esc(name)}</b><span class="ob-size">${esc(size)}</span>${barcode()}<b class="ob-tagsum">${mad(450)}</b></div>`)
      + `<div class="ob-card"><b class="ob-name">${esc(e.item)}</b>
        <ul>${li(esc(e.buy), `<bdi>${n(210)}</bdi>`)}${li(esc(e.sell), `<bdi>${n(450)}</bdi>`)}${li(esc(e.margin), `<bdi>${n(240)}</bdi>`, 'ob-pay')}</ul>
        <p class="ob-foot"><span>${esc(e.stock)} <b>${n(2)}</b></span>${chip('ob-alert', 'notifications', e.low)}</p></div>`;
  },

  scan({ w, locale, mad }) {
    const s = w.scan;
    const [milk, coffee, water] = s.items;
    const p = (v) => `<bdi>${num(v, locale, 2)}</bdi>`;
    return pic('scan', milk[0], `<div class="ob-tag">${barcode()}</div>`)
      + `<div class="ob-card"><p class="ob-cap">${esc(s.title)}</p>
        <ul>${li(esc(coffee[0]), p(coffee[1]))}${li(esc(water[0]), p(water[1]))}${li(esc(milk[0]), p(milk[1]), 'ob-hit ob-in-row')}</ul>
        <p class="ob-tot"><span>${esc(s.total)}</span><b>${mad(39, 2)}</b></p>
        ${chip('ob-done', 'payments', s.drawer)}</div>`;
  },

  carnet({ locale }) { return carnetScene(locale, true); },

  reassort({ w, n }) {
    const s = w.stock;
    const lids = [0, 1, 2, 3, 4, 5].map((i) => `<span class="ob-lid ob-lid--${i}">12.06</span>`).join('');
    return pic('yaourts', s.items[2], lids)
      + `<div class="ob-card"><p class="ob-cap">${esc(s.title)}</p>
        <ul>${li(`<b>${esc(s.items[2])}</b>${chip('ob-alert', 'schedule', s.dlc)}`, `<bdi>${n(6)}</bdi>`, 'ob-hit')}
        ${li(`<b>${esc(s.items[1])}</b><small>${esc(s.low)}, ${esc(s.threshold)} ${n(4)}</small>`, flip(n(4), n(3)))}
        ${li(`<b>${esc(s.items[0])}</b>`, `<bdi>${n(12)}</bdi>`)}</ul></div>`;
  },

  prix({ w, n, mad }) {
    const p = w.prix;
    return pic('vase', p.item, `<div class="ob-tag"><b class="ob-tagsum">${mad(1200)}</b></div>`)
      + `<div class="ob-card"><b class="ob-name">${esc(p.item)}</b>
        <p class="ob-seg">${p.modes.map((m, i) => `<span${i === 2 ? ' class="on"' : ''}>${esc(m)}</span>`).join('')}</p>
        <ul>${li(esc(p.shelf), `<bdi>${n(1200)}</bdi>`)}${li(esc(p.discount), `<bdi>${n(-150)}</bdi>`, 'ob-pay')}</ul>
        <p class="ob-cap">${esc(p.total)}</p><p class="ob-sum"><span class="ob-new">${n(1050)}</span><small>MAD</small></p></div>`;
  },

  cadeau({ w }) {
    const c = w.cadeau;
    return pic('cadeau', c.back, '<span class="ob-minus ob-plus">+1</span><span class="ob-minus ob-less">−1</span>')
      + `<div class="ob-card"><ul>${li(`<b>${esc(c.back)}</b><small>${esc(c.noTicket)}</small>`, '<bdi dir="ltr">+1</bdi>', 'ob-pay')}${li(`<b>${esc(c.out)}</b>`, '<bdi dir="ltr">−1</bdi>')}</ul></div>`
      + `<div class="ob-order ob-seen"><p class="ob-app"><img src="${hashed('/assets/site/commerce/kiwi-app.png')}" width="64" height="64" alt="Kiwi" loading="lazy" decoding="async"><span>${esc(c.owner)}</span></p><b>${esc(c.seen)}${icon('done_all')}</b></div>`;
  },

  /* Trois chemises, un costume, un caftan : cinq pièces, cinq étiquettes ; on voit la 1, la 4 et la 5. */
  depot({ w, n, mad }) {
    const d = w.depot;
    const tags = ['0381-1', '0381-4', '0381-5'].map((t, i) => `<span class="ob-pin ob-pin--${i}"><bdi dir="ltr">${t}</bdi></span>`).join('');
    return pic('depot', d.title, tags)
      + `<div class="ob-paper"><b class="ob-name">${esc(d.title)}</b>
        <ul>${d.rows.map(([label, v]) => li(esc(label), `<bdi>${n(v)}</bdi>`)).join('')}</ul>
        <p class="ob-tot"><span>${esc(w.salle.total)}</span><b>${mad(185)}</b></p>${barcode()}<p class="ob-back">${esc(d.back)}</p></div>`;
  },

  file({ w, n, locale }) {
    const f = w.file;
    const pieces = (q) => (q === 2 && f.pair ? f.pair : `${n(q)} ${q === 1 ? f.piece : f.pieces}`);
    const row = (id, q, state, cls = '') => li(`<b><bdi dir="ltr">${id}</bdi></b><small>${esc(pieces(q))}</small>`, state, cls);
    void locale;
    return pic('housses', f.pickup, ['0377', '0381', '0370', '0384'].map((t, i) => `<span class="ob-tick ob-tick--${i}">${t}</span>`).join(''))
      + `<div class="ob-card"><ul>${row('0377', 4, chip('ob-late', 'schedule', f.late))}${row('0381', 5, `<small>${esc(f.cols[0])}</small>`)}${row('0370', 6, `<small>${esc(f.cols[1])}</small>`)}${row('0384', 2, chip('ob-done', 'done_all', f.told), 'ob-told')}</ul></div>`;
  },

  cuisine({ w, n }) {
    const c = w.cuisine;
    const bon = (cls, table, time, state, lines) => `<div class="ob-bon ${cls}"><p class="ob-bonhead"><b>${esc(c.table)} ${n(table)}</b><bdi dir="ltr">${time}</bdi></p>${state}<ul>${lines}</ul></div>`;
    return bon('ob-bon--late', 4, '14:05', `<span class="ob-flag">${esc(c.late)}</span>`, `<li>${esc(c.items[2])}</li>`)
      + bon('ob-bon--void', 2, '06:18', `<span class="ob-flag">${esc(c.cancelled)}</span>`, `<li><s>${esc(c.items[3])}</s></li>`)
      + bon('ob-bon--new', 9, '00:42', `<span class="ob-flag">${esc(c.fresh)}</span>`, `<li>${esc(c.items[0])}</li><li>${esc(c.items[1])}</li>`)
      + pic('passe', c.items[0]);
  },

  qr({ w, n, mad }) {
    const q = w.qr;
    return pic('chevalet', q.scan, `<div class="ob-tag">${qr()}<b>${esc(q.table)}</b></div>`)
      + `<div class="ob-phone"><div class="ob-screen"><div class="ob-bar"><b>${esc(w.fidelite.store)}</b><span class="ob-bag">${esc(q.table)}</span></div>
        ${photo('kefta', q.dishes[1][0])}
        <div class="ob-sheet"><p class="ob-line"><b>${esc(q.dishes[1][0])}</b><b>${mad(q.dishes[1][1])}</b></p>
        <ul>${li(esc(q.dishes[0][0]), `<bdi>${n(q.dishes[0][1])}</bdi>`)}${li(esc(q.dishes[2][0]), `<bdi>${n(q.dishes[2][1])}</bdi>`)}</ul><span class="ob-buy">${esc(q.order)}</span></div></div></div>`
      + `<div class="ob-card"><p class="ob-state ob-state--on">${icon('check_circle')}<b>${esc(q.till)}</b><span class="ob-end">${esc(q.accept)}</span></p><p class="ob-state">${icon('skillet')}<span>${esc(q.kitchen)}</span></p></div>`;
  },
};

/* Le nom d'une figure de page métier -> sa scène. Les autres restent dessinées. */
const TRADE_SCENES = { tailles: 'tailles', etiquettes: 'etiquettes', scan: 'scan', carnet: 'carnet', stock: 'reassort', prix: 'prix', cadeau: 'cadeau', depot: 'depot', file: 'file', cuisine: 'cuisine', qr: 'qr' };
export const hasScene = (name) => Object.hasOwn(TRADE_SCENES, name);

function draw(id, locale) {
  const n = (v) => num(v, locale);
  const mad = (v, dec = 0) => `<bdi dir="ltr">${num(v, locale, dec)}<small> MAD</small></bdi>`;
  return SCENES[id]({ w: WORDS[locale], locale, n, mad });
}

export function tradeScene(name, locale, alt) {
  const id = TRADE_SCENES[name];
  const cls = id === 'carnet' ? 'ob--carnet' : `ob--wide ob--${id}`;
  return `<div class="fx ob ${cls}" role="img" aria-label="${esc(alt)}"><div class="ob-in" aria-hidden="true">${draw(id, locale)}</div></div>`;
}

/* Les deux piliers de l'accueil ; leur texte est à côté, la scène est un décor. */
export function pillarScene(id, locale) {
  return `<div class="fx ob ob--${id}" aria-hidden="true"><div class="ob-in">${draw(id, locale)}</div></div>`;
}
