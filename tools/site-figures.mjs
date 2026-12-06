/* Les figures dessinées du site : chaque fonctionnalité se montre par un
 * schéma au trait (panneaux en filet, barres grises à la place du texte
 * courant, une seule couleur d'accent), comme les figures de l'ancienne
 * landing, plutôt que par une capture recadrée. Les vraies captures restent
 * dans le héros. Tout est en em sur une scène 16:10 : la figure garde ses
 * proportions de la carte bento au téléphone (assets/site/site.css,
 * « Figures dessinées »). Le mouvement suit l'horloge de 9 s de la marque et
 * s'arrête sur une image juste en mouvement réduit. Les mots viennent de
 * content/site/figures.mjs. */
import { esc, icon } from './site-chrome.mjs';
import WORDS from '../content/site/figures.mjs';

const ARABIC = /[؀-ۿ]/;

/* Un nombre écrit comme la caisse l'écrit dans chaque langue. */
function num(n, locale, dec = 0) {
  const [int, frac] = Number(n).toFixed(dec).split('.');
  const group = { fr: ' ', en: ',', ar: '.' }[locale];
  const out = int.replace(/\B(?=(\d{3})+(?!\d))/g, group);
  return frac ? out + (locale === 'en' ? '.' : ',') + frac : out;
}

export function figure(name, locale, alt, cls = '') {
  const w = WORDS[locale];
  // Une suite latine dans une page arabe reste isolée, sans quoi elle saute de côté.
  const t = (s) => (locale === 'ar' && !ARABIC.test(String(s)) ? `<bdi dir="ltr">${esc(s)}</bdi>` : esc(s));
  const mad = (n, dec = 0) => `<bdi dir="ltr" class="fx-mad">${num(n, locale, dec)}<small>MAD</small></bdi>`;
  // Un numéro de pièce ('0381') reste tel quel ; un nombre s'écrit à la façon de la langue.
  const n = (v, dec = 0) => `<bdi dir="ltr">${typeof v === 'string' ? esc(v) : num(v, locale, dec)}</bdi>`;
  const bar = (wd, extra = '') => `<span class="fx-bar w${wd}${extra ? ' ' + extra : ''}"></span>`;
  const head = (label, right = '') => `<span class="fx-head"><span>${t(label)}</span>${right ? `<span>${right}</span>` : ''}</span>`;
  const chip = (label, extra = '') => `<span class="fx-chip${extra ? ' ' + extra : ''}">${t(label)}</span>`;
  const node = (ic, label = '', extra = '') => `<span class="fx-node${extra ? ' ' + extra : ''}"><span class="fx-disc">${icon(ic)}</span>${label ? `<span class="fx-cap">${t(label)}</span>` : ''}</span>`;
  const wire = (extra = '') => `<span class="fx-wire${extra ? ' ' + extra : ''}"><span class="fx-pulse"></span></span>`;
  const swap = (a, b) => `<span class="fx-swap"><span class="fx-a">${a}</span><span class="fx-b">${b}</span></span>`;
  const barcode = (extra = '') => `<span class="fx-code${extra ? ' ' + extra : ''}"></span>`;

  const FIG = {
    /* Le carnet : quatre comptes, un règlement passe, un rappel se prépare. */
    carnet: () => {
      const c = w.carnet;
      const amounts = [208, 134, 58, 27];
      const rows = c.clients.map(([ini, who], i) => `<span class="fx-line${i === 1 ? ' fx-hot' : ''}">
          <span class="fx-ava">${t(ini)}</span>
          <span class="fx-who"><b>${t(who)}</b>${i === 1 ? `<small>${t(c.since)}</small>` : bar([5, 4, 6, 3][i])}</span>
          ${i === 0 ? swap(mad(208), mad(158)) : mad(amounts[i])}
        </span>`).join('');
      return `<span class="fx-panel fx-ledger">${head(c.title, n(4))}${rows}</span>
        <span class="fx-side">
          <span class="fx-note fx-pop">${icon('payments')}<span>${t(c.pay)}</span>${mad(-50)}</span>
          <span class="fx-note fx-pop fx-late">${icon('chat')}<span>${t(c.remind)}</span></span>
        </span>`;
    },

    /* Le stock : une vente part, la ligne descend sous son seuil. */
    stock: () => {
      const s = w.stock;
      const rows = [[3, 12, 'w2', 4], [12, 12, 'w6'], [6, 4, 'w5']].map(([left, min, fill, before], i) => `<span class="fx-line fx-level${i === 0 ? ' fx-hot' : ''}">
          <span class="fx-who"><b>${t(s.items[i])}</b><small>${t(s.threshold)} ${n(min)}</small></span>
          <span class="fx-track"><span class="fx-fill ${fill}${i === 0 ? ' fx-drain' : ''}"></span><span class="fx-tick"></span></span>
          <span class="fx-count">${i === 0 ? swap(n(before), n(left)) : n(left)}</span>
          ${i === 0 ? chip(s.low, 'fx-pop') : i === 2 ? chip(s.dlc, 'fx-chip--line') : ''}
        </span>`).join('');
      return `<span class="fx-flow fx-flow--down">${node('receipt_long', s.sale)}${wire('fx-wire--v')}</span>
        <span class="fx-panel fx-ledger">${head(s.title)}${rows}</span>`;
    },

    /* Le ticket, imprimé dans la langue choisie à gauche (site.js le change). */
    langs: () => ['ar', 'fr', 'en'].map((lang) => {
      const l = WORDS[lang].langs;
      const m = `<bdi dir="ltr" class="fx-mad">${num(1850, lang)}<small>MAD</small></bdi>`;
      return `<span class="fx-paper fx-ticket${lang === 'ar' ? ' is-on' : ''}" data-lang="${lang}" lang="${lang}" dir="${lang === 'ar' ? 'rtl' : 'ltr'}">
          <span class="fx-logo">kiwi</span>${bar(5, 'fx-bar--center')}
          <span class="fx-rule"></span>
          <span class="fx-row"><b dir="ltr">${esc(l.item)}</b>${m}</span>
          <span class="fx-row fx-soft"><span>${esc(l.variant)}</span></span>
          <span class="fx-rule"></span>
          <span class="fx-row fx-big"><span>${esc(l.due)}</span>${m}</span>
          <span class="fx-rule"></span>
          <span class="fx-thanks">${esc(l.thanks)}</span>
          ${barcode()}
        </span>`;
    }).join(''),

    /* La salle : huit tables, la table 4 passe à l'addition. */
    salle: () => {
      const s = w.salle;
      const states = ['', 'busy', '', 'pay', 'busy', '', 'busy', ''];
      const tiles = states.map((st, i) => `<span class="fx-tile${st ? ' is-' + st : ''}${i === 3 ? ' fx-hot' : ''}"><span class="fx-glyph"></span><small>${t(s.t)}${n(i + 1)}</small></span>`).join('');
      const total = s.items.reduce((a, [, p]) => a + p, 0);
      return `<span class="fx-panel fx-floor">${head(s.room, t(s.tables))}<span class="fx-tiles">${tiles}</span>
          <span class="fx-legend"><span>${t(s.free)}</span><span class="is-busy">${t(s.busy)}</span><span class="is-pay">${t(s.paying)}</span></span></span>
        <span class="fx-panel fx-bill">${head(s.table)}
          ${s.items.map(([dish, p]) => `<span class="fx-row"><span>${t(dish)}</span>${n(p)}</span>`).join('')}
          ${chip(s.kitchen)}
          <span class="fx-row fx-big"><span>${t(s.total)}</span>${mad(total)}</span>
          <span class="fx-btn">${t(s.bill)}</span></span>`;
    },

    /* L'écran cuisine : un bon arrive, un autre est en retard, un plat annulé. */
    cuisine: () => {
      const c = w.cuisine;
      const card = (table, time, lines, extra, flag) => `<span class="fx-panel fx-kds${extra}">
          <span class="fx-head"><span>${t(c.table)} ${n(table)}</span><span>${n(time)}</span></span>
          ${flag}${lines}</span>`;
      const line = (s, x = '') => `<span class="fx-row${x}"><span>${t(s)}</span></span>`;
      return `<span class="fx-top">${head(c.screen, t(c.station))}</span>
        <span class="fx-cols">
          ${card(9, '00:42', line(c.items[0]) + line(c.items[1]) + bar(6) + bar(4), ' fx-pop fx-hot', chip(c.fresh))}
          ${card(4, '14:05', line(c.items[2]) + bar(5) + bar(7), ' fx-dim', chip(c.late, 'fx-chip--line'))}
          ${card(2, '06:18', line(c.items[3], ' fx-struck') + bar(6) + bar(3), '', chip(c.cancelled, 'fx-chip--line fx-pop fx-late'))}
        </span>`;
    },

    /* OrderPro : le QR de la table, la carte sur le téléphone, la caisse, la cuisine. */
    qr: () => {
      const q = w.qr;
      // Un motif fixe de 7 × 7 modules, les trois repères aux coins.
      const bits = '1110111101010111101011011100101010111011101110101';
      const qrGrid = [...bits].map((b) => `<span${b === '1' ? ' class="on"' : ''}></span>`).join('');
      const dishes = q.dishes.map(([d, p], i) => `<span class="fx-row"><span>${t(d)}</span><span>${n(p)}</span><span class="fx-plus${i === 1 ? ' on' : ''}">${icon('add')}</span></span>`).join('');
      return `<span class="fx-flow">
          <span class="fx-qr"><span class="fx-qr-grid">${qrGrid}</span><span class="fx-cap">${t(q.scan)}</span></span>
          ${wire()}
          <span class="fx-phone"><span class="fx-head"><span>${t(q.table)}</span></span>${dishes}<span class="fx-btn">${t(q.order)} · ${n(2)}</span></span>
          ${wire('fx-late')}
          <span class="fx-stack">${node('point_of_sale', q.till)}${chip(q.accept, 'fx-pop')}</span>
          ${wire('fx-later')}
          ${node('soup_kitchen', q.kitchen)}
        </span>`;
    },

    /* La fiche modèle : un stock par taille et par couleur, le noir M se vend. */
    tailles: () => {
      const s = w.tailles;
      const sizes = [['S', 2], ['M', 3], ['L', 1], ['XL', 0]].map(([sz, q]) => `<span class="fx-size${sz === 'M' ? ' fx-hot' : ''}${q ? '' : ' is-out'}"><b>${sz}</b><small>${q ? `${sz === 'M' ? swap(n(3), n(2)) : n(q)} ${t(s.stock)}` : t(s.out)}</small></span>`).join('');
      const colours = s.colours.map((c, i) => `<span class="fx-swatch sw${i}${i === 0 ? ' on' : ''}"><span></span><small>${t(c)}</small></span>`).join('');
      return `<span class="fx-panel fx-model">
          <span class="fx-row fx-title"><span class="fx-thumb">${icon('checkroom')}</span><span class="fx-who"><b>${t(s.name)}</b><small>${t(s.code)}</small></span>${mad(1850)}</span>
          <span class="fx-label">${t(s.size)}</span><span class="fx-sizes">${sizes}</span>
          <span class="fx-label">${t(s.colour)}</span><span class="fx-swatches">${colours}</span>
        </span>
        ${chip(s.sold, 'fx-pop fx-float')}`;
    },

    /* Les échanges : chaque cas a son bouton, le ticket garde la trace. */
    echange: () => {
      const e = w.echange;
      const modes = e.modes.map((m, i) => `<span class="fx-mode${i === 1 ? ' on' : ''}${i === 2 ? ' fx-hot' : ''}">${t(m)}</span>`).join('');
      return `<span class="fx-modes">${modes}</span>
        <span class="fx-paper fx-receipt">${head(e.title)}
          <span class="fx-row"><span>${t(e.item)}</span>${n(450)}</span>
          <span class="fx-row fx-swapline">${icon('swap_horiz')}<span>${t(e.next)}</span>${n(450)}</span>
          <span class="fx-row fx-soft"><span>${t(e.gesture)} · ${t(e.by)}</span>${n(-50)}</span>
          <span class="fx-rule"></span>
          ${bar(6)}${bar(4)}
          ${barcode()}
        </span>
        <span class="fx-card fx-pop">${icon('redeem')}<span>${t(e.credit)}</span>${mad(350)}</span>`;
    },

    /* La réception : une étiquette par pièce, puis le stock et la marge. */
    etiquettes: () => {
      const e = w.etiquettes;
      const tag = (i) => `<span class="fx-tag${i === 1 ? ' fx-pop' : ''}"><span class="fx-hole"></span>${barcode()}${bar(7)}<b>${n(450)}</b></span>`;
      return `<span class="fx-flow">
          <span class="fx-stack">${node('local_shipping', e.title)}</span>
          ${wire()}
          <span class="fx-tags">${tag(0)}${tag(1)}${tag(2)}</span>
        </span>
        <span class="fx-panel fx-ledger fx-margin">${head(e.stock)}
          <span class="fx-line fx-level fx-hot"><span class="fx-who"><b>${t(e.item)}</b></span><span class="fx-track"><span class="fx-fill w2"></span><span class="fx-tick"></span></span><span class="fx-count">${n(2)}</span>${chip(e.low)}</span>
          <span class="fx-sums"><span><small>${t(e.buy)}</small>${n(210)}</span><span><small>${t(e.sell)}</small>${n(450)}</span><span class="on"><small>${t(e.margin)}</small>${mad(240)}</span></span>
        </span>`;
    },

    /* La caisse de l'épicerie : la douchette lit, le panier monte, le tiroir s'ouvre. */
    scan: () => {
      const s = w.scan;
      const total = s.items.reduce((a, [, p]) => a + p, 0);
      return `<span class="fx-scanner">${barcode('fx-code--big')}<span class="fx-beam"></span>${icon('barcode_scanner')}</span>
        <span class="fx-panel fx-basket">${head(s.title)}
          ${s.items.map(([d, p], i) => `<span class="fx-row${i === 2 ? ' fx-pop' : ''}"><span>${t(d)}</span>${n(p, 2)}</span>`).join('')}
          <span class="fx-rule"></span>
          <span class="fx-row fx-big"><span>${t(s.total)}</span>${swap(mad(total - 6, 2), mad(total, 2))}</span>
          <span class="fx-row"><span class="fx-btn">${t(s.cash)}</span>${chip(s.drawer, 'fx-pop fx-late')}</span>
        </span>`;
    },

    /* Le prix négocié : la remise au prix convenu, le ticket le dit. */
    prix: () => {
      const p = w.prix;
      return `<span class="fx-pricetag"><span class="fx-hole"></span><small>${t(p.shelf)}</small><b>${mad(1200)}</b>${bar(6)}${barcode()}</span>
        <span class="fx-panel fx-deal">
          <span class="fx-row fx-title"><span class="fx-thumb">${icon('local_florist')}</span><b>${t(p.item)}</b></span>
          <span class="fx-seg">${p.modes.map((m, i) => `<span${i === 2 ? ' class="on"' : ''}>${t(m)}</span>`).join('')}</span>
          <span class="fx-row"><span>${t(p.shelf)}</span><s>${n(1200)}</s></span>
          <span class="fx-row fx-soft"><span>${t(p.discount)}</span>${swap(n(0), n(-150))}</span>
          <span class="fx-row fx-big"><span>${t(p.total)}</span>${swap(mad(1200), mad(1050))}</span>
        </span>`;
    },

    /* La fiche client : chaque achat, la facture ICE, la carte de fidélité. */
    client: () => {
      const c = w.client;
      const rows = c.rows.map(([d, what, amt], i) => `<span class="fx-line${i === 0 ? ' fx-pop' : ''}"><span class="fx-date">${t(d)}</span><span class="fx-who"><b>${t(what)}</b>${bar([5, 4, 6][i])}</span>${mad(amt)}</span>`).join('');
      return `<span class="fx-panel fx-ledger">
          <span class="fx-row fx-title"><span class="fx-ava">${icon('apartment')}</span><span class="fx-who"><b>${t(c.name)}</b><small>${t(c.city)}</small></span>${chip(c.invoice, 'fx-chip--line')}</span>
          ${rows}
        </span>
        <span class="fx-card fx-loyal">${icon('star')}<span>${t(c.loyalty)}</span><span class="fx-stamps"><span class="on"></span><span class="on"></span><span class="on"></span><span class="on"></span><span class="fx-pop"></span><span></span></span></span>`;
    },

    /* L'échange de cadeau sans ticket : la pièce revient, l'autre part, le propriétaire le voit. */
    cadeau: () => {
      const c = w.cadeau;
      return `<span class="fx-flow">
          <span class="fx-stack">${node('redeem', c.back)}${chip(c.noTicket, 'fx-chip--line')}</span>
          ${wire()}
          <span class="fx-panel fx-ledger fx-mini">${head(c.stock)}
            <span class="fx-line"><span class="fx-who"><b>${t(c.back.split(' ')[0])}</b></span><span class="fx-delta on"><bdi dir="ltr">+1</bdi></span></span>
            <span class="fx-line fx-pop fx-late"><span class="fx-who"><b>${t(c.out)}</b></span><span class="fx-delta"><bdi dir="ltr">−1</bdi></span></span>
          </span>
          ${wire('fx-late')}
          <span class="fx-stack">${node('smartphone', c.owner)}${chip(c.seen, 'fx-pop fx-later')}</span>
        </span>`;
    },

    /* Les calendriers des plateformes, chambre par chambre. */
    canaux: () => {
      const c = w.canaux;
      // [chambre, début, durée, canal]
      const stays = [[0, 0, 3, 0], [0, 4, 3, 3], [1, 1, 4, 1], [2, 0, 2, 2], [2, 3, 3, 0], [3, 2, 5, 3]];
      const grid = c.rooms.map((room, r) => `<span class="fx-cal-row"><small>${n(room)}</small><span class="fx-cal-days">${stays.filter((s) => s[0] === r).map(([, from, len, ch]) => `<span class="fx-stay ch${ch} f${from} l${len}${r === 1 ? ' fx-pop' : ''}"></span>`).join('')}</span></span>`).join('');
      return `<span class="fx-panel fx-cal">${head(c.title, t(c.today))}
          <span class="fx-cal-row fx-cal-head"><small></small><span class="fx-cal-days">${c.days.map((d, i) => `<span${i === 2 ? ' class="on"' : ''}>${t(d)}</span>`).join('')}</span></span>
          ${grid}
          <span class="fx-legend">${c.channels.map((ch, i) => `<span class="ch${i}">${t(ch)}</span>`).join('')}</span>
        </span>
        <span class="fx-sync">${node('sync_alt', c.sync, 'fx-spin')}</span>`;
    },

    /* Le plan des chambres, étage par étage, avec un changement de chambre. */
    chambres: () => {
      const c = w.chambres;
      const floor = (label, base, states) => `<span class="fx-floorline"><small>${t(label)}</small><span class="fx-rooms">${states.map((st, i) => `<span class="fx-room is-${st}${base + i + 1 === 104 ? ' fx-from' : ''}${base + i + 1 === 203 ? ' fx-hot' : ''}"><b>${n(base + i + 1)}</b>${base + i + 1 === 203 ? `<small>${t(c.balance)} ${n(320)}</small>` : bar([4, 3, 5, 2, 4][i])}</span>`).join('')}</span></span>`;
      return `<span class="fx-panel fx-hotel">
          ${floor(c.floors[1], 200, ['busy', 'free', 'busy', 'out', 'clean'])}
          ${floor(c.floors[0], 100, ['busy', 'busy', 'free', 'busy', 'clean'])}
          <span class="fx-legend"><span class="is-busy">${t(c.states[0])}</span><span>${t(c.states[1])}</span><span class="is-out">${t(c.states[2])}</span><span class="is-clean">${t(c.states[3])}</span></span>
        </span>
        <span class="fx-chip fx-pop fx-float">${t(c.move)} · <bdi dir="ltr">104 → 203</bdi></span>`;
    },

    /* La note du séjour, puis une facture pour l'agence et une pour le client. */
    note: () => {
      const o = w.note;
      const total = o.rows.reduce((a, [, p]) => a + p, 0);
      return `<span class="fx-paper fx-receipt fx-folio">${head(o.title)}
          ${o.rows.map(([l, p]) => `<span class="fx-row"><span>${t(l)}</span>${n(p)}</span>`).join('')}
          <span class="fx-rule"></span>
          <span class="fx-row fx-big"><span>${t(o.total)}</span>${mad(total)}</span>
          ${barcode()}
        </span>
        <span class="fx-split">${wire()}${wire('fx-late')}</span>
        <span class="fx-invoices">
          <span class="fx-paper fx-inv fx-pop"><b>${t(o.agency)}</b><small>${t(o.invoice)} ${n('0142')}</small>${bar(7)}${bar(5)}${mad(1950)}</span>
          <span class="fx-paper fx-inv fx-pop fx-late"><b>${t(o.guest)}</b><small>${t(o.invoice)} ${n('0143')}</small>${bar(6)}${bar(4)}${mad(300)}</span>
        </span>`;
    },

    /* Le dépôt : chaque pièce a son étiquette, rattachée au ticket. */
    depot: () => {
      const d = w.depot;
      const total = d.rows.reduce((a, [, p]) => a + p, 0);
      return `<span class="fx-paper fx-receipt">${head(d.title)}
          ${d.rows.map(([l, p]) => `<span class="fx-row"><span>${t(l)}</span>${n(p)}</span>`).join('')}
          <span class="fx-rule"></span>
          <span class="fx-row fx-big"><span></span>${mad(total)}</span>
          ${chip(d.back)}
          ${barcode()}
        </span>
        <span class="fx-split">${wire()}${wire('fx-late')}${wire('fx-later')}</span>
        <span class="fx-tags fx-tags--col">${[1, 2, 3].map((i) => `<span class="fx-tag fx-tag--row${i === 3 ? ' fx-pop' : ''}"><span class="fx-hole"></span>${barcode()}<b>${n('0381-' + i)}</b></span>`).join('')}</span>`;
    },

    /* La file de travail : à faire, prête, historique ; une commande passe. */
    file: () => {
      const f = w.file;
      const card = (no, pcs, extra, flag = '') => `<span class="fx-panel fx-job${extra}"><span class="fx-head"><span>${t(f.order)} ${n(no)}</span><span>${n(pcs)} ${t(f.pieces)}</span></span>${bar(6)}${flag}</span>`;
      return `<span class="fx-cols fx-board">
          <span class="fx-col"><span class="fx-label">${t(f.cols[0])} · ${n(3)}</span>${card('0377', 4, ' fx-hot', chip(f.late, 'fx-chip--line'))}${card('0381', 5, '')}${card('0384', 2, ' fx-leave')}</span>
          <span class="fx-col"><span class="fx-label">${t(f.cols[1])} · ${n(2)}</span>${card('0384', 2, ' fx-pop', chip(f.told, 'fx-late'))}${card('0370', 6, ' fx-dim')}</span>
          <span class="fx-col fx-dim"><span class="fx-label">${t(f.cols[2])}</span>${card('0362', 3, '')}${card('0359', 2, '')}</span>
        </span>`;
    },

    /* Le retrait : la caméra lit le ticket, les pièces se cochent, le solde reste dû. */
    retrait: () => {
      const r = w.retrait;
      return `<span class="fx-cam"><span class="fx-paper fx-mini-ticket">${bar(6)}${bar(4)}${barcode()}</span><span class="fx-beam"></span><span class="fx-cap">${t(r.scan)}</span></span>
        ${wire()}
        <span class="fx-panel fx-pick">${head(r.title)}
          ${r.pieces.map((p, i) => `<span class="fx-row fx-check c${i}"><span class="fx-box">${icon('check')}</span><span>${t(p)}</span></span>`).join('')}
          <span class="fx-rule"></span>
          <span class="fx-row fx-soft"><span>${t(r.paid)}</span>${n(100)}</span>
          <span class="fx-row fx-big"><span>${t(r.due)}</span>${mad(85)}</span>
          <span class="fx-btn fx-btn--off">${t(r.give)}</span>
        </span>`;
    },
  };

  if (!FIG[name]) throw new Error(`figure inconnue : ${name}`);
  return `<figure class="fx fx--${name}${cls ? ' ' + cls : ''}" role="img" aria-label="${esc(alt)}"><span class="fx-stage" aria-hidden="true">${FIG[name]()}</span></figure>`;
}
