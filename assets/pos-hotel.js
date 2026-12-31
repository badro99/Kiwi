/* ═══════════════════════════════════════════════════════════════════════════
 * Kiwi · HÔTEL / RIAD MODE — Riad Yasmina front-desk terminal (PIN 0004)
 * ---------------------------------------------------------------------------
 * Registered on window.KiwiPosDispatch (assets/pos-dispatch.js). The
 * dispatcher owns the PIN choreography and the root <div id="pos-hotel">;
 * this module builds the whole app inside it on mount().
 *
 * A front-desk terminal, not a shop till. The headline differentiator is the
 * FOLIO — one running bill per stay where everything lands: nuitées posted
 * automatically, extras (minibar, hammam, dîner riad, transfert, lessive)
 * added from a visual quick-grid, and the taxe de séjour (TPT 27 MAD / nuit /
 * adulte) computed as its own line, always. Check-in scans the passport and
 * pre-fills the fiche de police; check-out settles the folio (carte via
 * lecteur partenaire, espèces, ou déjà payé en ligne), prints the facture and
 * flips the room to ménage. V1 = operational layer only — card payments just
 * send the amount to the partner reader.
 * ═══════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  /* ───────────────────────── helpers ───────────────────────── */
  const $  = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  /* centimes visibles quand il y en a (« 14,50 MAD », jamais « 15 ») */

  /* Montants proposés au-dessus du dû, façon caisse principale : un tap RÈGLE
   * « Espèces reçues » (il n'ajoute plus au dû déjà inscrit, qui faisait rendre
   * 100 MAD de trop à qui tapait « +100 » pour un billet de 100). */
  function cashSuggestions(due) {
    const out = [];
    [20, 50, 100, 200].forEach((step) => {
      let v = Math.ceil(due / step) * step;
      if (v <= due) v += step;
      if (out.indexOf(v) < 0) out.push(v);
    });
    return out.sort((a, b) => a - b).slice(0, 3);
  }
  const fmtMAD = (n) => { const v = Math.round((+n || 0) * 100) / 100; return new Intl.NumberFormat('fr-FR', { useGrouping: true, minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 }).format(v) + ' MAD'; };
  const icons   = () => { if (window.lucide) try { window.lucide.createIcons(); } catch (e) {} };
  const DAYS    = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
  const MONTHS  = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  const pad2    = (n) => String(n).padStart(2, '0');

  /* Real / paired-store identity. On a real store (hosted OR paired to a venue)
   * the demo name/address/phone ("Riad Yasmina", "7 Rue de la Kasbah…") must
   * NEVER print or render. Local demo (unpaired localhost) keeps the demo. */
  function pvPaired() { try { return window.KiwiPlatform?.pairedVenue?.() || JSON.parse(localStorage.getItem('kiwiPairedVenue') || 'null'); } catch (_) { return null; } }
  function pvReal()   { try { return !!(window.KiwiEnv && window.KiwiEnv.isReal && window.KiwiEnv.isReal()) || !!window.KiwiPlatform?.isPaired?.() || !!pvPaired(); } catch (_) { return !!pvPaired(); } }
  function pvName(demo) { const p = pvPaired(); return (p && p.name) || (pvReal() ? '' : demo); }
  function pvCity(demo) { const p = pvPaired(); return (p && p.location) || (pvReal() ? '' : demo); }
  const fmtDay  = (d) => `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
  const nowHM   = () => { const d = new Date(); return `${pad2(d.getHours())}h${pad2(d.getMinutes())}`; };
  const fmtDT   = (d) => `${fmtDay(d)} · ${pad2(d.getHours())}h${pad2(d.getMinutes())}`;
  const DAY_MS  = 24 * 3600 * 1000;

  function dataText(value) { return '<span data-nolang>' + esc(value) + '</span>'; }

  function toast(msg, ms) {
    const stack = $('#toast-stack');
    if (!stack) return;
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    stack.appendChild(el);
    setTimeout(() => el.classList.add('fade'), ms || 2300);
    setTimeout(() => el.remove(), (ms || 2300) + 280);
  }

  /* Deterministic pseudo-barcode (same recipe as the pressing). */
  function barcode(seed, h) {
    h = h || 26;
    let bars = '', x = 0, s = 7;
    const len = Math.max(seed.length * 4, 26);
    for (let i = 0; i < len; i++) {
      s = (s * 31 + seed.charCodeAt(i % seed.length) + i * 11) % 97;
      const w = 1 + (s % 3);
      bars += `<rect x="${x}" y="0" width="${w}" height="${h}"></rect>`;
      x += w + 1 + ((s >> 3) % 2);
    }
    return `<svg viewBox="0 0 ${x} ${h}" preserveAspectRatio="none" style="height:${h}px" fill="currentColor" aria-hidden="true">${bars}</svg>`;
  }

  /* ───────────────────────── line-art (riad voice) ─────────────────────────
     Forest strokes, mint-tint fills, 64×64 grid — same voice as the pressing
     garments. These ARE the charge menu and the folio line markers. */
  const art = (inner) => `<svg class="ht-art" viewBox="0 0 64 64" aria-hidden="true">${inner}</svg>`;
  const ART = {
    /* lit — nuitées */
    nuitee: art(`<path class="fill" d="M10 34h44a4 4 0 0 1 4 4v10H6V38a4 4 0 0 1 4-4z"/><path d="M10 34h44a4 4 0 0 1 4 4v10H6V38a4 4 0 0 1 4-4z"/><path d="M10 34V20a4 4 0 0 1 4-4h36a4 4 0 0 1 4 4v14"/><path class="fill" d="M14 28h16a4 4 0 0 1 4 4v2H12v-4a2 2 0 0 1 2-2z"/><path d="M14 28h16a4 4 0 0 1 4 4v2"/><path class="thin" d="M6 44h52"/><path d="M8 48v6M56 48v6"/>`),
    /* porte de riad — arche fer à cheval */
    porte: art(`<path class="fill" d="M18 54V28c0-10 6-16 14-16s14 6 14 16v26z"/><path d="M18 54V28c0-10 6-16 14-16s14 6 14 16v26"/><path class="thin" d="M23 54V29c0-7 4-12 9-12s9 5 9 12v25"/><path d="M12 54h40"/><circle class="thin" cx="36.5" cy="38" r="1.2"/><path class="thin" d="M32 17v37"/>`),
    /* minibar — petit frigo + bouteille */
    minibar: art(`<rect class="fill" x="14" y="12" width="26" height="40" rx="4"/><rect x="14" y="12" width="26" height="40" rx="4"/><path d="M14 26h26"/><path class="thin" d="M19 18v4M19 32v7"/><path class="fill" d="M47 30v-6c0-2 1-3 2.5-3s2.5 1 2.5 3v6c2 1.5 3 3.5 3 6v13a3 3 0 0 1-3 3h-5a3 3 0 0 1-3-3V36c0-2.5 1-4.5 3-6z"/><path d="M47 30v-6c0-2 1-3 2.5-3s2.5 1 2.5 3v6c2 1.5 3 3.5 3 6v13a3 3 0 0 1-3 3h-5a3 3 0 0 1-3-3V36c0-2.5 1-4.5 3-6z"/><path class="thin" d="M44 40h11"/>`),
    /* hammam — seau + vapeur */
    hammam: art(`<path class="thin" d="M20 8c-2 3 2 5 0 8M30 6c-2 3 2 5 0 8M40 8c-2 3 2 5 0 8"/><path class="fill" d="M14 26h32l-3 24a4 4 0 0 1-4 3.5H21a4 4 0 0 1-4-3.5z"/><path d="M14 26h32l-3 24a4 4 0 0 1-4 3.5H21a4 4 0 0 1-4-3.5z"/><path d="M12 26h36"/><path class="thin" d="M20 33c6 3 14 3 20 0"/><path d="M46 30c5 0 8 2 8 5s-2 5-6 5"/>`),
    /* dîner riad — tajine */
    diner: art(`<path class="thin" d="M28 6c-1.5 2.5 1.5 4 0 6.5M36 6c-1.5 2.5 1.5 4 0 6.5"/><path class="fill" d="M32 16c-10 0-17 8-18 22h36c-1-14-8-22-18-22z"/><path d="M32 16c-10 0-17 8-18 22h36c-1-14-8-22-18-22z"/><circle cx="32" cy="14" r="2.4"/><path class="fill" d="M10 38h44c2 0 3 1.4 3 3 0 3-3 6-8 6H15c-5 0-8-3-8-6 0-1.6 1-3 3-3z"/><path d="M10 38h44c2 0 3 1.4 3 3 0 3-3 6-8 6H15c-5 0-8-3-8-6 0-1.6 1-3 3-3z"/><path class="thin" d="M24 26c2-3 5-5 8-5"/>`),
    /* transfert aéroport — voiture */
    transfert: art(`<path class="fill" d="M10 38c0-2 1-4 3-4l4-9a5 5 0 0 1 4.6-3h21a5 5 0 0 1 4.6 3l4 9c2 0 3 2 3 4v7a2 2 0 0 1-2 2h-3a6 6 0 0 0-12 0H27a6 6 0 0 0-12 0h-3a2 2 0 0 1-2-2z"/><path d="M10 38c0-2 1-4 3-4l4-9a5 5 0 0 1 4.6-3h21a5 5 0 0 1 4.6 3l4 9c2 0 3 2 3 4v7a2 2 0 0 1-2 2h-3M27 47H15M39 47h-2"/><circle cx="21" cy="47" r="5"/><circle cx="43" cy="47" r="5"/><path d="M17 34h30M32 25v9"/><path class="thin" d="M50 10l6-4M52 14l8-1"/>`),
    /* lessive — panière + chemise pliée */
    lessive: art(`<path class="fill" d="M12 30h40l-4 22a4 4 0 0 1-4 3H20a4 4 0 0 1-4-3z"/><path d="M12 30h40l-4 22a4 4 0 0 1-4 3H20a4 4 0 0 1-4-3z"/><path class="thin" d="M19 36l2 14M32 36v14M45 36l-2 14"/><path class="fill" d="M20 22h24v8H20z"/><path d="M20 22h24v8H20z"/><path class="thin" d="M20 26h24M28 22v4M36 22v4"/>`),
    /* thé à la menthe — théière + verre */
    the: art(`<path class="fill" d="M18 30c0-5 5-9 12-9s12 4 12 9c0 3-1 6-2 8l2 8c0 3-5 6-12 6s-12-3-12-6l2-8c-1-2-2-5-2-8z"/><path d="M18 30c0-5 5-9 12-9s12 4 12 9c0 3-1 6-2 8l2 8c0 3-5 6-12 6s-12-3-12-6l2-8c-1-2-2-5-2-8z"/><path d="M30 21v-4c0-2 1.5-3 3-2"/><circle class="thin" cx="30" cy="14" r="1.4"/><path d="M18 32c-5-1-8 1-8 4 0 2.5 2.5 4 6 4"/><path d="M42 30c5 0 7 3 6 7l-3 7"/><path class="fill" d="M52 42h7l-1.5 12h-4z"/><path d="M52 42h7l-1.5 12h-4z"/><path class="thin" d="M22 38c5 2.5 11 2.5 16 0"/>`),
    /* taxe de séjour — document timbré */
    taxe: art(`<path class="fill" d="M16 8h24l8 8v40H16z"/><path d="M16 8h24l8 8v40H16z"/><path d="M40 8v8h8"/><path class="thin" d="M22 22h14M22 28h20M22 34h20"/><circle cx="38" cy="45" r="6.5"/><path class="thin" d="M35.5 45l2 2 3.5-4"/>`),
    /* passeport — fiche de police */
    passeport: art(`<rect class="fill" x="16" y="8" width="32" height="48" rx="5"/><rect x="16" y="8" width="32" height="48" rx="5"/><circle cx="32" cy="26" r="7"/><circle class="thin" cx="32" cy="26" r="3"/><path class="thin" d="M23 41h18M23 46h18M26 51h12"/>`),
    /* ménage — pulvérisateur d'étincelles, repris du vocabulaire sparkles */
    menage: art(`<path class="fill" d="M24 26h14l3 7v19a3 3 0 0 1-3 3H24a3 3 0 0 1-3-3V33z"/><path d="M24 26h14l3 7v19a3 3 0 0 1-3 3H24a3 3 0 0 1-3-3V33z"/><path d="M27 26v-7h6v7"/><path d="M33 19h8c2 0 3 1 3 3"/><path class="thin" d="M48 14l3-3M52 22h4M48 28l3 3"/><path class="thin" d="M26 38c3 2 7 2 10 0"/>`),
  };

  /* ───────────────────────── constants (canon: assets/hotel.js) ───────────────────────── */
  /* Taxe de séjour, MAD par personne taxée et par nuit : 27 en démo ; un vrai hôtel, son taux (/api/hotel/tourist-tax, lu par pos-hotel/stays-board.js), par catégorie de chambre s'il en a, 0 tant qu'il n'en a pas. */
  const TPT = 27, tpt = (st) => { const t = BOARD_READ.tax; if (DEMO_HOTEL) return TPT; const v = t && t.byType ? t.byType[ROOMS[st.room]?.type] : null; return t ? (Number.isFinite(v) ? v : (+t.defaultCents || 0)) / 100 : 0; }, taxed = (st) => Math.max(0, +st.adults || 0);
  const DEMO_HOTEL = !pvReal();
  const TYPES = {};
  const SRC = {
    booking: { label: 'Booking.com', cls: 'booking' },
    airbnb:  { label: 'Airbnb',      cls: 'airbnb' },
    direct:  { label: 'Direct',      cls: 'direct' },
    walkin:  { label: 'Walk-in',     cls: 'direct' }, expedia: { label: 'Expedia', cls: 'direct' }, other: { label: 'Autre canal', cls: 'direct' },
  };
  const srcOf = (src) => SRC[src] || SRC.other;   // un canal inconnu arrêtait le check-in et vidait le plan des chambres (28 déc. 2026)
  /* Une chambre où dort un client arrivé par le tableau de bord n'est pas libre, même si sa note n'est pas sur cette caisse (BOARD_READ.held, pos-hotel/stays-board.js). */
  const heldIn = (r) => (r && r.status === 'libre' && !STAYS[r.n] && BOARD_READ.held && BOARD_READ.held[r.n]) || null, stOf = (r) => (heldIn(r) ? 'occ' : r.status);
  const ONLINE_SRC = { booking: 'Booking.com', airbnb: 'Airbnb' };
  const HOUSEKEEPERS = pvReal() ? ['l’équipe', 'l’équipe'] : ['Naima Bouziane', 'Fatiha Zerouali'];

  /* extras — the visual quick-grid posted onto the folio */
  const CHARGES = [
    { id: 'minibar',   label: 'Minibar',            sub: 'eau · soda · snacks',      unit: 45,  per: 'la consommation' },
    { id: 'hammam',    label: DEMO_HOTEL ? 'Hammam 30 min' : 'Hammam', sub: 'gommage savon noir', unit: 280, per: 'par personne' },
    { id: 'diner',     label: 'Dîner riad',         sub: 'menu du soir',             unit: 290, per: 'par personne' },
    { id: 'transfert', label: 'Transfert aéroport', sub: 'Ibn Battouta · trajet',    unit: 220, per: 'par trajet' },
    { id: 'lessive',   label: 'Lessive',            sub: 'sachet rendu 24 h',        unit: 120, per: 'le sachet' },
    { id: 'the',       label: 'Thé & pâtisseries',  sub: 'plateau au salon',         unit: 60,  per: 'le plateau' },
  ];
  const CHARGE = Object.fromEntries(CHARGES.map((c) => [c.id, c]));

  /* Prix des extras. La grille ci-dessus (Minibar 45, Hammam 280, Dîner 290,
     Transfert 220 MAD…) est la carte de la DÉMO. Elle partait telle quelle sur
     le folio d'un vrai client ET dans le journal des ventes du dashboard
     (KiwiPosSale.record) : le réceptionniste touchait « Hammam » et 280 MAD
     étaient postés sur la chambre, quel que soit le tarif de la maison. En
     session réelle l'hôtelier saisit donc le prix au moment de poster, et la
     caisse retient le dernier prix saisi par extra (EXTRA_PRICES) pour
     le proposer la fois suivante. Un séjour enregistré avant ce correctif n'a
     pas de prix sur sa charge : il garde le prix de la grille, qui est bien
     celui qui a été posté à l'époque. */
  const EXTRA_PRICES = {};
  const chargeUnit = (cid) => (DEMO_HOTEL ? CHARGE[cid].unit : (Number.isFinite(EXTRA_PRICES[cid]) && EXTRA_PRICES[cid] > 0 ? EXTRA_PRICES[cid] : null));

  /* ───────────────────────── rooms (8 — riad scale) ─────────────────────────
     status: occ | depart | libre | menage | hs */
  const FLOORS = [];
  const typeOf = (n) => (n <= 3 ? 'patio' : n <= 6 ? 'confort' : 'suite');
  const ROOMS = {};
  if (DEMO_HOTEL) {
    Object.assign(TYPES, {
      patio: { name: 'Chambre Patio', rate: 750 },
      confort: { name: 'Confort Médina', rate: 950 },
      suite: { name: 'Suite Yasmina', rate: 1400 },
    });
    FLOORS.push(
      { lbl: 'Rez-de-chaussée · patio', rooms: [1, 2, 3] },
      { lbl: '1er étage', rooms: [4, 5, 6] },
      { lbl: '2e étage · terrasse', rooms: [7, 8] },
    );
    for (let n = 1; n <= 8; n++) ROOMS[n] = { n, type: typeOf(n), status: 'libre', note: '' };
  }
  const roomName = (n) => (ROOMS[n] && (ROOMS[n].name || TYPES[ROOMS[n].type]?.name)) || 'Chambre ' + n;
  const roomRate = (n) => Math.max(0, +(ROOMS[n] && (ROOMS[n].rate ?? TYPES[ROOMS[n].type]?.rate)) || 0);
  let ROOM_DOC = { v: 4, rooms: [], roomTypes: [], floors: [], folios: [], updatedAt: 0 };
  let roomCloud = null;

  /* ───────────────────────── stays / folios (seed, mid-shift) ───────────────────────── */
  const STAYS = {};                     /* room n → open stay */
  let factureSeq = 1208;
  let policeSeq = 4131;

  function mkStay(room, cfg) {
    const inAt = new Date(Date.now() - (cfg.day - 1) * DAY_MS);
    const outAt = new Date(inAt.getTime() + cfg.nights * DAY_MS);
    STAYS[room] = {
      room,
      guest: cfg.guest, src: cfg.src,
      pax: cfg.pax, adults: cfg.adults != null ? cfg.adults : cfg.pax,
      nights: cfg.nights, day: cfg.day,
      nightlyRate: roomRate(room),
      inAt, outAt,
      caution: cfg.caution || 'carte',
      cautionAmount: Math.max(0, +cfg.cautionAmount || 0),
      prefs: cfg.prefs || '',
      charges: (cfg.charges || []).map((c, i) => ({ uid: `${room}-${i}`, cid: c[0], qty: c[1], at: c[2], note: c[3] || '' })),
      payments: (cfg.payments || []).map((p) => ({ method: p[0], amount: p[1], label: p[2] })),
    };
    return STAYS[room];
  }
  let chargeUid = 100;

  function setRoom(n, status, note) {
    if (!ROOMS[n]) return;
    ROOMS[n].status = status; ROOMS[n].note = note || '';
    if (!DEMO_HOTEL) {
      const row = (ROOM_DOC.rooms || []).find((r) => r && !r.deletedAt && +r.n === +n);
      if (row) {
        row.status = status === 'menage' ? 'sale' : status;
        row.hk = status === 'menage' ? 'dirty' : status === 'libre' ? 'clean' : row.hk;
        row.meta = note || row.meta || '';
        row.updatedAt = Date.now();
        ROOM_DOC.updatedAt = row.updatedAt;
        roomCloud?.push?.();
      }
    }
  }

  /* En maison (j-courant) — 5 chambres sur 8 ≈ 60 % · demo seed only, a real riad starts empty */
  if (!pvReal()) {
  setRoom(1, 'occ');
  mkStay(1, { guest: 'Hind & Omar Bennani', src: 'booking', pax: 2, nights: 3, day: 2,
    charges: [['minibar', 2, 'hier 21h10'], ['diner', 2, 'hier 20h30']], payments: [] });

  setRoom(2, 'depart', 'Départ 12h00, en retard · Lucía Marín arrive 18h30');
  mkStay(2, { guest: 'Karim Bennis', src: 'booking', pax: 1, nights: 2, day: 3,
    charges: [['minibar', 1, 'hier 22h05'], ['the', 1, 'ce matin 09h20']], payments: [] });

  setRoom(3, 'libre', 'Réservée ce soir, Marta & Diego Gómez · 16h00');

  setRoom(4, 'occ');
  mkStay(4, { guest: 'Ahmed & Leila El Fassi', src: 'direct', pax: 2, nights: 4, day: 3,
    prefs: 'Allergie arachide, cuisine prévenue',
    charges: [['hammam', 2, 'hier 17h30'], ['diner', 2, 'j2 20h45'], ['diner', 2, 'hier 20h40'], ['lessive', 1, 'hier 10h15']],
    payments: [['carte', 2000, 'Acompte à la réservation']] });

  setRoom(5, 'menage', 'Ménage en cours, Famille Rossi arrive 15h30');

  setRoom(6, 'occ');
  mkStay(6, { guest: 'Awa Diallo', src: 'airbnb', pax: 1, nights: 4, day: 3,
    charges: [['transfert', 1, 'j1 14h50'], ['minibar', 1, 'j2 23h10']],
    payments: [['online', 3800, 'Prépayé en ligne · Airbnb, nuitées']] });

  setRoom(7, 'occ');
  mkStay(7, { guest: 'Sophie Marceau', src: 'direct', pax: 1, nights: 4, day: 2,
    prefs: 'Étage terrasse, petit-déjeuner 8h30',
    charges: [['hammam', 1, 'hier 18h00'], ['diner', 1, 'hier 20h45']],
    payments: [['carte', 2800, 'Acompte à la réservation']] });

  setRoom(8, 'hs', 'Fuite SDB, plombier vendredi');
  }

  /* ───────────────────────── arrivées / départs du jour ───────────────────────── */
  /* demo guest book — a real riad starts with zero arrivals/departures */
  const BOARD_READ = { at: 0, failing: false };   // dernière lecture des séjours (pos-hotel/stays-board.js)
  const ARRIVALS = pvReal() ? [] : [
    { id: 'a1', t: '15h30', guest: 'Famille Rossi', room: 5, src: 'booking', nights: 4, pax: 4, adults: 2,
      note: 'Lit bébé demandé, 2 adultes, 2 enfants', done: false },
    { id: 'a2', t: '16h00', guest: 'Marta & Diego Gómez', room: 3, src: 'direct', nights: 3, pax: 2, adults: 2,
      note: 'Client fidèle ×2 · thé sans sucre', repeat: true, acompte: 1180, done: false },
    { id: 'a3', t: '18h30', guest: 'Lucía Marín', room: 2, src: 'booking', nights: 2, pax: 1, adults: 1,
      note: 'Étage calme demandé', done: false },
  ];
  const DEPARTURES = pvReal() ? [] : [
    { id: 'd1', t: '10h30', guest: 'Claire Dubois', room: 5, total: 3120, done: true, doneAt: '10h26' },
    { id: 'd2', t: '12h00', guest: 'Karim Bennis',  room: 2, done: false, late: true },
  ];

  /* The dashboard owns the room catalogue. A paired front desk adopts that
   * exact document; it never invents rooms, room names, floors or prices. */
  function applyRoomDocument(raw) {
    if (DEMO_HOTEL) return;
    const doc = raw && typeof raw === 'object' ? raw : {};
    ROOM_DOC = { ...doc, rooms: Array.isArray(doc.rooms) ? doc.rooms.slice() : [], roomTypes: Array.isArray(doc.roomTypes) ? doc.roomTypes.slice() : [], floors: Array.isArray(doc.floors) ? doc.floors.slice() : [] };
    Object.keys(TYPES).forEach((k) => delete TYPES[k]);
    Object.keys(ROOMS).forEach((k) => delete ROOMS[k]);
    FLOORS.splice(0, FLOORS.length);
    ROOM_DOC.roomTypes.filter((t) => t && !t.deletedAt).forEach((t) => {
      TYPES[t.id] = { name: String(t.name || 'Chambre'), rate: t.rate == null ? null : Math.max(0, +t.rate || 0) };
    });
    const floorMap = new Map();
    ROOM_DOC.floors.filter((f) => f && !f.deletedAt).sort((a, b) => (+a.order || 0) - (+b.order || 0)).forEach((f) => {
      const group = { id: String(f.id || ''), lbl: String(f.name || 'Vos chambres'), rooms: [] };
      floorMap.set(group.id, group); FLOORS.push(group);
    });
    ROOM_DOC.rooms.filter((r) => r && !r.deletedAt).sort((a, b) => (+a.n || 0) - (+b.n || 0)).forEach((r) => {
      const n = parseInt(r.n, 10);
      if (!Number.isFinite(n) || n < 1 || n > 9999 || ROOMS[n]) return;
      const type = TYPES[r.typeId] || { name: r.typeName || 'Chambre', rate: r.rate };
      const status = r.status === 'sale' ? 'menage' : ['occ', 'depart', 'hs', 'libre'].includes(r.status) ? r.status : 'libre';
      ROOMS[n] = { id: String(r.id || ('room:' + n)), n, type: r.typeId || '', name: type.name, rate: r.rate == null ? (type.rate == null ? doc.baseRate : type.rate) : r.rate, status, note: r.meta || '' };
      let group = floorMap.get(String(r.floorId || ''));
      if (!group) {
        const name = String(r.floor || 'Vos chambres');
        group = FLOORS.find((f) => f.lbl === name);
        if (!group) { group = { id: String(r.floorId || 'legacy:' + name), lbl: name, rooms: [] }; FLOORS.push(group); }
      }
      group.rooms.push(n);
    });
    const populated = FLOORS.filter((f) => f.rooms.length);
    FLOORS.splice(0, FLOORS.length, ...populated);
    if (root) refreshOps();
  }
  function mergeRoomDocuments(mine, theirs) {
    const mergeRows = (a, b, fallback) => {
      const rows = {};
      [...(Array.isArray(b) ? b : []), ...(Array.isArray(a) ? a : [])].forEach((x) => {
        if (!x) return;
        const id = String(x.id || fallback(x));
        const old = rows[id];
        const stamp = Math.max(+x.updatedAt || 0, +x.deletedAt || 0);
        const prior = old ? Math.max(+old.updatedAt || 0, +old.deletedAt || 0) : -1;
        if (!old || stamp >= prior) rows[id] = { ...x, id };
      });
      return Object.values(rows);
    };
    const a = mine || {}, b = theirs || {};
    return {
      ...b, ...a, v: 4,
      rooms: mergeRows(a.rooms, b.rooms, (r) => 'room:' + r.n),
      roomTypes: mergeRows(a.roomTypes, b.roomTypes, (t) => 'type:' + (t.name || 'chambre')),
      floors: mergeRows(a.floors, b.floors, (f) => 'floor:' + (f.name || 'section')),
      updatedAt: Math.max(+a.updatedAt || 0, +b.updatedAt || 0),
    };
  }
  function bindRoomDocument() {
    if (DEMO_HOTEL || roomCloud || !window.KiwiCloudDoc?.attach) return roomCloud;
    roomCloud = window.KiwiCloudDoc.attach({
      feature: 'rooms', slug: () => window.KiwiCloudDoc.currentSlug(),
      localKey: () => 'kiwi:hotel-pos-rooms:v1:' + (window.KiwiCloudDoc.currentSlug() || 'unpaired'),
      read: () => ROOM_DOC, write: applyRoomDocument, merge: mergeRoomDocuments,
      isEmpty: (d) => !d || !Array.isArray(d.rooms) || !d.rooms.some((r) => r && !r.deletedAt),
      onPulled: () => { if (root) { refreshOps(); document.dispatchEvent(new CustomEvent('kiwi-hotel-board-refresh', { detail: { demo: DEMO_HOTEL, arrivals: ARRIVALS, departures: DEPARTURES, rooms: ROOMS, meta: BOARD_READ, onChange: () => { if (root) refreshOps(); } } })); } },
    });
    roomCloud.bind();
    return roomCloud;
  }

  /* ───────────────────────── folio math ───────────────────────── */
  function chargeAmt(c) { return (Number.isFinite(c.unit) ? c.unit : CHARGE[c.cid].unit) * c.qty; }
  // Old saved stays have no rate snapshot; keep their existing catalogue fallback.
  function stayRate(st) {
    return Number.isFinite(st.nightlyRate) && st.nightlyRate >= 0 ? st.nightlyRate : roomRate(st.room);
  }
  const POSTED_CHARGE_LOCK = 'Charge déjà enregistrée : modification indisponible sans annulation liée à la vente.';
  function stayTotals(st) {
    const nuitees = Math.round(stayRate(st) * 100) * st.nights;
    const taxe = Math.round(tpt(st) * 100) * taxed(st) * st.nights;
    const extras = st.charges.reduce((s, c) => s + Math.round(chargeAmt(c) * 100), 0);
    const total = nuitees + taxe + extras;
    const paid = st.payments.reduce((s, p) => s + Math.round(p.amount * 100), 0);
    return { nuitees: nuitees / 100, taxe: taxe / 100, extras: extras / 100,
      total: total / 100, paid: paid / 100, due: Math.max(0, total - paid) / 100 };
  }
  const arrivalForRoom = (n) => ARRIVALS.find((a) => a.room === n && !a.done);

  /* ───────────────────────── state ───────────────────────── */
  const state = {
    view: 'reception',
    folioRoom: null,           /* null → liste des folios; n → détail */
    offline: false, queued: 0,
  };
  let root = null;
  const ROOM_CHARGE_QUEUE = 'kiwi:hotelRoomChargeOutbox:v1';
  let roomChargeFlushing = false;

  function roomChargeRows() {
    try {
      const rows = JSON.parse(localStorage.getItem(ROOM_CHARGE_QUEUE) || '[]');
      return Array.isArray(rows) ? rows.filter((row) => row && row.saleId) : [];
    } catch (_) { return []; }
  }
  /* Never trimmed: a queued room charge is unacknowledged money (its POS sale may already exist).
     When the browser store is full the write fails and the caller says so. */
  function writeRoomChargeRows(rows) {
    try { localStorage.setItem(ROOM_CHARGE_QUEUE, JSON.stringify(rows)); return true; }
    catch (_) { return false; }
  }
  function roomChargeContext() {
    try { return window.KiwiCaisseContext?.current?.() || {}; }
    catch (_) { return {}; }
  }
  const ROOM_CHARGE_DEADLINE = 20000;
  /* One request and its body, bounded. request-deadline.mjs when it loads, the same
     bound locally when it does not (offline shell, older WebKit). */
  const roomChargeRequest = async (row) => {
    const options = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(row) };
    let net = null;
    try { net = await import('/assets/request-deadline.mjs'); } catch (_) { /* local bound below */ }
    if (net && net.deadlineFetch) {
      const response = await net.deadlineFetch('/api/hotel/room-charges', options, ROOM_CHARGE_DEADLINE);
      let body = {};
      try { body = await response.json(); } catch (error) { if (error && error.code === 'request-timeout') throw error; }
      return { ok: response.ok, status: response.status, body };
    }
    let timer;
    const limit = new Promise((_, reject) => { timer = setTimeout(() => reject(Error('request-timeout')), ROOM_CHARGE_DEADLINE); });
    try {
      return await Promise.race([(async () => {
        const response = await fetch('/api/hotel/room-charges', options);
        return { ok: response.ok, status: response.status, body: response.ok ? {} : await response.json().catch(() => ({})) };
      })(), limit]);
    } finally { clearTimeout(timer); }
  };
  /* Settles one row against the queue as it is NOW: a charge queued while the
     flush was awaiting is never overwritten, and nothing but an acknowledged
     sale leaves the queue. */
  const settleRoomCharge = (saleId, outcome) => {
    const latest = roomChargeRows();
    const kept = [];
    for (const row of latest) {
      if (row.saleId !== saleId) kept.push(row);
      else if (outcome.blocked) kept.push({ ...row, blocked: outcome.blocked });
      else if (!outcome.acknowledged) kept.push(row);
    }
    writeRoomChargeRows(kept);
    return kept;
  };
  async function flushRoomCharges() {
    if (roomChargeFlushing || state.offline || navigator.onLine === false) return;
    const rows = roomChargeRows();
    if (!rows.length) { state.queued = 0; renderNet(); return; }
    roomChargeFlushing = true;
    try {
      for (const row of rows) {
        let outcome = {};
        try {
          const response = await roomChargeRequest(row);
          if (response.ok) outcome = { acknowledged: true };
          else if (response.status === 404 && response.body.error === 'sale-not-found') outcome = {};
          else if (response.status >= 500) outcome = {};
          else outcome = { blocked: String(response.body.error || 'refused').slice(0, 80) };
        } catch (_) { outcome = {}; }
        settleRoomCharge(row.saleId, outcome);
      }
    } finally {
      roomChargeFlushing = false;
    }
    const pending = roomChargeRows();
    state.queued = pending.length;
    renderNet();
    if (pending.length && navigator.onLine !== false) setTimeout(flushRoomCharges, 3500);
  }
  function enqueueRoomCharge(payload) {
    const rows = roomChargeRows();
    if (!rows.some((row) => row.saleId === payload.saleId)) rows.push(payload);
    if (!writeRoomChargeRows(rows)) return false;
    state.queued = rows.length;
    renderNet();
    setTimeout(flushRoomCharges, 900);
    return true;
  }
  window.addEventListener?.('online', () => setTimeout(flushRoomCharges, 250));

  const hotelOps = window.KiwiVerticalState?.open?.('hotel', {
    schema: 2,
    snapshot: () => ({ catalogSource: DEMO_HOTEL ? 'demo' : 'rooms-doc-v4', rooms: DEMO_HOTEL ? ROOMS : {}, stays: STAYS, arrivals: ARRIVALS, departures: DEPARTURES, factureSeq, policeSeq, chargeUid, extraPrices: EXTRA_PRICES }),
    restore: (d) => {
      if (DEMO_HOTEL) {
        Object.keys(ROOMS).forEach(k => delete ROOMS[k]); Object.assign(ROOMS, d.rooms || {});
      }
      if (!DEMO_HOTEL && d.extraPrices && typeof d.extraPrices === 'object') {
        Object.keys(d.extraPrices).forEach((k) => { const v = +d.extraPrices[k]; if (CHARGE[k] && v > 0) EXTRA_PRICES[k] = v; });
      }
      Object.keys(STAYS).forEach(k => delete STAYS[k]);
      Object.entries(d.stays || {}).forEach(([k, st]) => { st.inAt = new Date(st.inAt); st.outAt = new Date(st.outAt); STAYS[k] = st; });
      ARRIVALS.splice(0, ARRIVALS.length, ...(d.arrivals || [])); DEPARTURES.splice(0, DEPARTURES.length, ...(d.departures || []));
      factureSeq = Math.max(factureSeq, +d.factureSeq || 0); policeSeq = Math.max(policeSeq, +d.policeSeq || 0); chargeUid = Math.max(chargeUid, +d.chargeUid || 0);
    },
  });

  function queueIfOffline(label) {
    hotelOps?.save?.(label || 'operation');
    if (pvReal()) {
      syncNet();
      if (!state.offline) return false;
      toast(`${label}, enregistré sur cette tablette`);
      return true;
    }
    if (!state.offline) return false;
    state.queued++;
    renderNet();
    toast(`${label}, enregistré hors-ligne (${state.queued} en attente)`);
    return true;
  }
  /* Journal partagé — serveur (tableau de bord) + reprise après rechargement.
     La maison d'hôtes encaissait dans le folio du séjour, et le folio meurt
     avec le check-out : la recette n'existait nulle part une fois la chambre
     passée en ménage. Démo : no-op. */
  function staySaleLines(st, received) {
    const rows = [
      { itemId: `chambre-${ROOMS[st.room]?.type || 'inconnue'}`, variantId: String(st.room), name: roomName(st.room), category: 'nuitees', qty: st.nights, unit: 'nuit', kind: 'service', base: stayRate(st) * st.nights },
      { itemId: 'taxe-sejour', name: 'Taxe de séjour', category: 'taxes', qty: taxed(st) * st.nights, unit: 'nuit-personne', kind: 'tax', base: tpt(st) * taxed(st) * st.nights },
      ...st.charges.map((c) => ({ itemId: c.cid, variantId: c.uid, name: CHARGE[c.cid].label, category: 'extras', qty: c.qty, unit: CHARGE[c.cid].per, kind: 'service', base: chargeAmt(c) })),
    ].filter((r) => r.base > 0);
    const gross = rows.reduce((s, r) => s + r.base, 0);
    let allocated = 0;
    return rows.map((r, i) => {
      const total = i === rows.length - 1 ? Math.max(0, received - allocated) : Math.round((received * r.base / Math.max(1, gross)) * 100) / 100;
      allocated += total;
      const { base, ...line } = r;
      return { ...line, total };
    });
  }
  function postDay(total, method, label, ref, lines) {
    try {
      if (typeof window.KiwiPosSale?.record !== 'function') return null;
      const entry = window.KiwiPosSale.record('hotel', { total, method, label, ref, lines });
      /* pos-sale.js returns { ts, total, m, method, ref, ... } or null,
       * not KiwiLive.postSale's { ok, queued } result. Reject failure objects
       * and malformed returns without requiring an `ok` field on real entries.
       * Even a valid entry proves neither persistence nor a server ACK: the
       * recorder currently swallows local-write and mirror failures. */
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)
          || (entry.ok !== undefined && entry.ok !== true)
          || typeof entry.then === 'function'
          || !Number.isFinite(entry.ts) || entry.ts <= 0
          || !Number.isFinite(entry.total) || (entry.method === 'complimentary' ? entry.total !== 0
            : (entry.total <= 0 || entry.total !== Math.round(total * 100) / 100))
          || typeof entry.m !== 'string' || !entry.m.trim()
          || typeof entry.method !== 'string' || !entry.method.trim()
          || typeof entry.ref !== 'string' || !entry.ref.trim()) return null;
      return entry;
    } catch (_) {}
    return null;
  }
  /* Le numéro de facture repart AU-DELÀ de la dernière émise aujourd'hui :
     sans ça un rechargement le remet à F-1208 et deux séjours différents
     repartent avec la même facture. Démo : journal vide, aucun effet. */
  try { if (window.KiwiPosSale) factureSeq = window.KiwiPosSale.nextSeq('hotel', factureSeq); } catch (_) {}

  /* ═══════════════════════ MOUNT (shell) ═══════════════════════ */
  function mount(rootEl) {
    hotelOps?.hydrate?.();
    root = rootEl;
    bindRoomDocument();
    root.classList.add('ht-app');
    root.innerHTML = `
      <aside class="ht-rail">
        <div class="ht-brand"><img class="kiwi-pos-logo" src="assets/kiwi-newlogo-inverse.svg" alt="Kiwi"></div>
        <div class="ht-venue">
          <div class="ht-venue-name">${esc(pvName('Riad Yasmina') || 'Hôtel')}</div>
          <div class="ht-venue-sub">${pvReal() ? (esc(pvCity('')) || '') : 'Tanger · Kasbah'}<br>Le même Kiwi, <b>un seul compte</b>.</div>
        </div>
        <nav class="ht-nav" id="ht-nav">
          <button class="ht-nav-it on" data-ht-view="reception"><i data-icon="dashboard"></i><span>Réception</span><b class="ht-nav-badge" id="ht-badge-rec"></b></button>
          <button class="ht-nav-it" data-ht-view="chambres"><i data-icon="apartment"></i><span>Chambres</span><b class="ht-nav-badge" id="ht-badge-rooms"></b></button>
          <button class="ht-nav-it" data-ht-view="folios"><i data-icon="assignment"></i><span>Folios</span><b class="ht-nav-badge" id="ht-badge-folios"></b></button>
          <button class="ht-nav-it" data-ht-view="clients"><i data-icon="volunteer_activism"></i><span>Hospitality+</span></button>
        </nav>
        <div class="ht-rail-foot">
          <button class="ht-net" id="ht-net" title="${pvReal() ? 'État du réseau' : 'Simuler une coupure réseau'}">
            <i class="ht-net-dot"></i><span class="ht-net-label">En ligne</span>
          </button>
          <button class="ht-lock" id="ht-lock"><i data-icon="lock"></i><span>Verrouiller</span></button>
        </div>
      </aside>
      <main class="ht-main">
        <div class="ht-offline-note" id="ht-offline-note" hidden>
          Hors-ligne, la réception continue, tout est enregistré sur la tablette et synchronisé au retour du réseau.
          <b id="ht-queue-count"></b>
        </div>
        <section class="ht-view is-on" data-ht-panel="reception"></section>
        <section class="ht-view" data-ht-panel="chambres"></section>
        <section class="ht-view" data-ht-panel="folios"></section>
      </main>
      <div class="modal-veil" id="ht-room-veil"><div class="modal ht-roomsheet ht-rel" id="ht-roomm"></div></div>
      <div class="modal-veil" id="ht-checkin-veil"><div class="modal ht-checkin ht-rel" id="ht-checkinm"></div></div>
      <div class="modal-veil" id="ht-charge-veil"><div class="modal ht-chsheet ht-rel" id="ht-chargem"></div></div>
      <div class="modal-veil" id="ht-checkout-veil"><div class="modal ht-checkout ht-rel" id="ht-checkoutm"></div></div>
      <div class="modal-veil" id="ht-facture-veil"><div class="modal ht-facturem ht-rel" id="ht-facturem"></div></div>`;

    $('#ht-nav', root).addEventListener('click', (e) => {
      const b = e.target.closest('[data-ht-view]');
      if (b) switchView(b.dataset.htView);
    });
    $('#ht-lock', root).addEventListener('click', () => window.KiwiPosDispatch.lock());
    $('#ht-net', root).addEventListener('click', toggleOffline);
    $$('.modal-veil', root).forEach((v) => {
      v.addEventListener('click', (e) => { if (e.target === v) closeVeil(v); });
    });

    state.queued = roomChargeRows().length;
    bindNet();
    renderAll();
    document.dispatchEvent(new CustomEvent('kiwi-hotel-board-refresh', { detail: { demo: DEMO_HOTEL, arrivals: ARRIVALS, departures: DEPARTURES, rooms: ROOMS, meta: BOARD_READ, onChange: () => { if (root) refreshOps(); } } }));
    flushRoomCharges();
  }

  function onShow() { roomCloud?.pull?.(false); state.queued = roomChargeRows().length; syncNet(); renderAll(); document.dispatchEvent(new CustomEvent('kiwi-hotel-board-refresh', { detail: { demo: DEMO_HOTEL, arrivals: ARRIVALS, departures: DEPARTURES, rooms: ROOMS, meta: BOARD_READ, onChange: () => { if (root) refreshOps(); } } })); flushRoomCharges(); }

  function openVeil(id) { const v = $(id, root); v.classList.add('is-open'); return v; }
  function closeVeil(v) { (typeof v === 'string' ? $(v, root) : v).classList.remove('is-open'); }

  /* ═══════════════════════ NAV ═══════════════════════ */
  function switchView(view) {
    state.view = view;
    $$('.ht-nav-it', root).forEach((b) => b.classList.toggle('on', b.dataset.htView === view));
    $$('.ht-view', root).forEach((p) => p.classList.toggle('is-on', p.dataset.htPanel === view));
    if (view === 'reception') renderReception();
    if (view === 'chambres') renderRooms();
    if (view === 'folios') renderFolios();
    icons();
  }

  function renderBadges() {
    const todo = ARRIVALS.filter((a) => !a.done).length + DEPARTURES.filter((d) => !d.done).length;
    const menage = Object.values(ROOMS).filter((r) => r.status === 'menage').length;
    const folios = Object.keys(STAYS).length;
    const set = (id, v) => { const el = $(id, root); el.textContent = v || ''; el.style.display = v ? '' : 'none'; };
    set('#ht-badge-rec', todo);
    set('#ht-badge-rooms', menage);
    set('#ht-badge-folios', folios);
  }

  function renderAll() {
    renderBadges();
    renderNet();
    switchView(state.view);
    icons();
  }

  /* re-render the active view + badges (after any state change) */
  function refreshOps() {
    renderBadges();
    if (state.view === 'reception') renderReception();
    if (state.view === 'chambres') renderRooms();
    if (state.view === 'folios') renderFolios();
    icons();
  }

  /* ═══════════════════════ RÉCEPTION ═══════════════════════ */
  function srcPill(src) { return `<span class="ht-src ${srcOf(src).cls}">${srcOf(src).label}</span>`; }

  function arrivalRow(a, i) {
    const r = ROOMS[a.room];
    const blocked = !r || stOf(r) !== 'libre';
    return `<div class="ht-arr ${a.done ? 'is-done' : ''}" style="--i:${i}">
      <div class="ht-arr-time"><b>${a.t}</b><span>${a.done ? 'arrivé' : 'ETA'}</span></div>
      <div class="ht-arr-mid">
        <div class="ht-arr-name">${dataText(a.guest)}
          ${a.repeat ? '<span class="ht-pill mint"><i data-icon="favorite"></i>fidèle</span>' : ''}
        </div>
        <div class="ht-arr-meta">
          <span class="ht-pill dark">Ch. ${esc(a.room || '')}</span>
          <span class="ht-pill">${a.room ? esc(roomName(a.room)) : ''}</span>
          ${DEMO_HOTEL ? srcPill(a.src) : ''}
          ${DEMO_HOTEL ? `<span class="ht-pill"><i data-icon="calendar_month"></i>${a.nights} nuit${a.nights > 1 ? 's' : ''}</span>` : ''}
          ${DEMO_HOTEL ? `<span class="ht-pill"><i data-icon="groups"></i>${a.pax}</span>` : ''}
          ${a.acompte ? `<span class="ht-pill ok">acompte ${fmtMAD(a.acompte)}</span>` : ''}
        </div>
        ${a.note ? `<div class="ht-arr-note"><i data-icon="sticky_note_2"></i>${dataText(a.note)}</div>` : ''}
        ${!a.done && blocked && r ? `<div class="ht-arr-note"><i data-icon="schedule"></i>${esc(blockReason(a.room))}</div>` : ''}
      </div>
      <div class="ht-arr-right">
        ${a.done
          ? `<span class="ht-done-chip"><i data-icon="check_circle"></i>En maison · ${a.doneAt || ''}</span>`
          : (DEMO_HOTEL || ROOMS[a.room]) ? `<button class="ht-cta ${blocked ? 'line' : ''}" data-ht-checkin="${esc(a.id)}"><i data-icon="how_to_reg"></i>Check-in</button>` : ''}
      </div>
    </div>`;
  }

  function departureRow(d, i) {
    const st = STAYS[d.room];
    const due = st ? stayTotals(st).due : (DEMO_HOTEL ? 0 : null);
    return `<div class="ht-arr ${d.done ? 'is-done' : ''}" style="--i:${i}">
      <div class="ht-arr-time"><b>${d.t}</b><span>${d.done ? 'parti' : 'départ'}</span></div>
      <div class="ht-arr-mid">
        <div class="ht-arr-name">${esc(d.guest)}
          ${!d.done && d.late ? '<span class="ht-pill due">en retard</span>' : ''}
        </div>
        <div class="ht-arr-meta">
          <span class="ht-pill dark">Ch. ${esc(d.room || '')}</span>
          ${d.done
            ? (DEMO_HOTEL ? `<span class="ht-pill ok">folio réglé · ${fmtMAD(d.total)}</span>` : '')
            : (due > 0
              ? `<span class="ht-pill due">solde ${fmtMAD(due)}</span>`
              : due === 0 ? '<span class="ht-pill ok">folio soldé</span>' : '')}
        </div>
        ${!d.done && arrivalForRoom(d.room) ? `<div class="ht-arr-note"><i data-icon="schedule"></i>${esc(arrivalForRoom(d.room).guest)} arrive ${arrivalForRoom(d.room).t} sur cette chambre</div>` : ''}
      </div>
      <div class="ht-arr-right">
        ${d.done
          ? `<span class="ht-done-chip"><i data-icon="check_circle"></i>Parti · ${d.doneAt || ''}</span>`
          : (DEMO_HOTEL || st) ? `<button class="ht-cta ${due > 0 ? 'due' : ''}" data-ht-checkout="${d.room}"><i data-icon="payments"></i>Check-out${due > 0 ? ` · ${fmtMAD(due)}` : ''}</button>
             <button class="ht-cta line" data-ht-folio="${d.room}"><i data-icon="assignment"></i>Folio</button>` : ''}
      </div>
    </div>`;
  }

  function blockReason(n) {
    const r = ROOMS[n];
    if (r.status === 'depart') {
      const st = STAYS[n];
      return `Ch. ${n} encore occupée, départ de ${st ? st.guest : 'l’occupant'} à encaisser`;
    }
    if (r.status === 'menage') return `Ch. ${n} en remise, ménage en cours`;
    if (stOf(r) === 'occ') return `Ch. ${n} occupée`;
    if (r.status === 'hs') return `Ch. ${n} hors service`;
    return '';
  }

  function renderReception() {
    const panel = $('[data-ht-panel="reception"]', root);
    const inHouse = Object.values(ROOMS).filter((r) => stOf(r) === 'occ' || r.status === 'depart').length;
    const arrLeft = ARRIVALS.filter((a) => !a.done).length;
    const depLeft = DEPARTURES.filter((d) => !d.done).length;
    panel.innerHTML = `
      <header class="ht-head">
        <div><h1>Réception</h1><div class="ht-head-sub">${fmtDT(new Date())} · le folio suit le client, pas la caisse${BOARD_READ.fresh ? BOARD_READ.fresh(BOARD_READ, Date.now()) : ''}</div></div>
        <div class="ht-day-stats">
          <span class="ht-day-stat"><b>${inHouse}/${Object.keys(ROOMS).length}</b>en maison</span>
          <span class="ht-day-stat"><b>${arrLeft}</b>arrivée${arrLeft > 1 ? 's' : ''} à venir</span>
          <span class="ht-day-stat ${depLeft ? 'warn' : ''}"><b>${depLeft}</b>départ${depLeft > 1 ? 's' : ''} à encaisser</span>
        </div>
      </header>
      <div class="ht-recep">
        <div class="ht-col">
          <div class="ht-col-head">Arrivées du jour <span class="ct">${ARRIVALS.length}</span></div>
          ${ARRIVALS.map(arrivalRow).join('') || '<div class="ht-empty" style="display:flex; flex-direction:column; align-items:center; padding:36px 16px;"><div style="width:40px; height:40px; border-radius:12px; background:rgba(11,110,79,0.10); color:var(--atlas); display:grid; place-items:center; margin-bottom:10px;"><svg width="20" height="20" viewBox="0 -960 960 960" fill="currentColor"><path d="M200-80q-33 0-56.5-23.5T120-160v-451q-18-11-29-28.5T80-680v-120q0-33 23.5-56.5T160-880h640q33 0 56.5 23.5T880-800v120q0 23-11 40.5T840-611v451q0 33-23.5 56.5T760-80H200Zm0-520v440h560v-440H200Zm-40-80h640v-120H160v120Zm200 280h240v-80H360v80Zm120 20Z"/></svg></div><div style="font-weight:600; color:var(--ink);">Aucune arrivée aujourd’hui.</div></div>'}
        </div>
        <div class="ht-col">
          <div class="ht-col-head">Départs du jour <span class="ct">${DEPARTURES.length}</span></div>
          ${DEPARTURES.map(departureRow).join('') || '<div class="ht-empty" style="display:flex; flex-direction:column; align-items:center; padding:36px 16px;"><div style="width:40px; height:40px; border-radius:12px; background:rgba(11,110,79,0.10); color:var(--atlas); display:grid; place-items:center; margin-bottom:10px;"><svg width="20" height="20" viewBox="0 -960 960 960" fill="currentColor"><path d="M200-80q-33 0-56.5-23.5T120-160v-451q-18-11-29-28.5T80-680v-120q0-33 23.5-56.5T160-880h640q33 0 56.5 23.5T880-800v120q0 23-11 40.5T840-611v451q0 33-23.5 56.5T760-80H200Zm0-520v440h560v-440H200Zm-40-80h640v-120H160v120Zm200 280h240v-80H360v80Zm120 20Z"/></svg></div><div style="font-weight:600; color:var(--ink);">Aucun départ aujourd’hui.</div></div>'}
        </div>
      </div>`;
    panel.onclick = (e) => {
      const ci = e.target.closest('[data-ht-checkin]');
      if (ci) { openCheckin(ci.dataset.htCheckin); return; }
      const co = e.target.closest('[data-ht-checkout]');
      if (co) { openCheckout(+co.dataset.htCheckout); return; }
      const fo = e.target.closest('[data-ht-folio]');
      if (fo) openFolioDetail(+fo.dataset.htFolio);
    };
    icons();
  }

  /* ═══════════════════════ CHAMBRES ═══════════════════════ */
  const ST_META = {
    occ:    { label: 'Occupée',      pill: 'ok',   dot: 'var(--emerald)' },
    depart: { label: 'Départ',       pill: 'due',  dot: 'var(--danger-mute)' },
    libre:  { label: 'Libre',        pill: '',     dot: 'var(--line)' },
    menage: { label: 'Ménage',       pill: 'warn', dot: '#D99A2B' },
    hs:     { label: 'Hors service', pill: '',     dot: 'var(--ink-4)' },
  };

  function roomCard(n, i) {
    const r = ROOMS[n];
    const st = STAYS[n], held = heldIn(r), s = stOf(r);
    const arr = arrivalForRoom(n);
    const t = st ? stayTotals(st) : null;
    let guest = '', meta = '';
    if (st) {
      guest = st.guest;
      meta = `${srcOf(st.src).label} · ${st.nights} nuit${st.nights > 1 ? 's' : ''} · j${st.day}`;
    } else if (held) { guest = held.guest; meta = 'Séjour ouvert à la réception';
    } else if (r.status === 'menage') {
      guest = `Ménage, ${HOUSEKEEPERS[n % HOUSEKEEPERS.length]}`;
      meta = r.note;
    } else if (r.status === 'hs') {
      guest = 'Hors service';
      meta = r.note;
    } else {
      guest = arr ? `Réservée, ${arr.guest}` : 'Libre ce soir';
      meta = arr ? `Arrivée ${arr.t} · ${srcOf(arr.src).label}` : 'Propre · prête à vendre';
    }
    return `<button class="ht-room st-${s}" data-ht-room="${n}" style="--i:${i}">
      <div class="ht-room-top">
        <span class="ht-room-num">Ch. ${n} <small>${esc(roomName(n))}</small></span>
        <span class="ht-pill ${ST_META[s].pill}">${ST_META[s].label}</span>
      </div>
      <div class="ht-room-guest">${esc(guest)}</div>
      <div class="ht-room-meta">${esc(meta)}</div>
      <div class="ht-room-foot">
        <span class="ht-room-rate">${fmtMAD(roomRate(n))} / nuit</span>
        ${t ? `<span class="ht-room-amt ${t.due > 0 ? 'due' : ''}">${t.due > 0 ? `solde ${fmtMAD(t.due)}` : 'folio soldé'}</span>` : ''}
      </div>
    </button>`;
  }

  function renderRooms() {
    const panel = $('[data-ht-panel="chambres"]', root);
    const counts = {};
    Object.values(ROOMS).forEach((r) => { const s = stOf(r); counts[s] = (counts[s] || 0) + 1; });
    let i = 0;
    panel.innerHTML = `
      <header class="ht-head">
        <div><h1>Plan des chambres</h1><div class="ht-head-sub">Touchez une chambre, occupée ouvre son folio</div></div>
      </header>
      <div class="ht-legend">
        ${Object.entries(ST_META).map(([s, m]) => `<span class="ht-leg"><i style="background:${m.dot}"></i>${m.label} <b>${counts[s] || 0}</b></span>`).join('')}
      </div>
      <div class="ht-board">
        ${FLOORS.length ? FLOORS.map((f) => `
          <div class="ht-floor-lbl">${esc(f.lbl)}</div>
          <div class="ht-rooms">${f.rooms.map((n) => roomCard(n, i++)).join('')}</div>`).join('') : `<div class="ht-room-empty">
            <i data-icon="cloud_download"></i><b>Aucune chambre synchronisée</b>
            <span>Ajoutez vos chambres dans le tableau de bord, puis touchez Rafraîchir. Kiwi n’affiche aucune donnée fictive.</span>
          </div>`}
      </div>`;
    panel.onclick = (e) => {
      const b = e.target.closest('[data-ht-room]');
      if (!b) return;
      const n = +b.dataset.htRoom;
      const r = ROOMS[n];
      if (r.status === 'occ') { openFolioDetail(n); return; }
      if (r.status === 'depart') { openFolioDetail(n); return; }
      openRoomSheet(n);
    };
    icons();
  }

  /* ---------- room sheet (libre / ménage / hs) ---------- */
  function openRoomSheet(n) {
    const r = ROOMS[n];
    const arr = arrivalForRoom(n);
    const el = $('#ht-roomm', root);
    let info = '', actions = '';
    if (heldIn(r)) info = `<div class="ht-rs-info mint"><b>Occupée</b>, ${dataText(heldIn(r).guest)}.<br>Séjour ouvert à la réception : la note et le départ s’y font.</div>`;
    else if (r.status === 'menage') {
      info = `<div class="ht-rs-info warn"><b>Ménage en cours</b>, ${esc(HOUSEKEEPERS[n % HOUSEKEEPERS.length])}.${arr ? `<br>${dataText(arr.guest)} attendu·e à ${arr.t}.` : ''}</div>`;
      actions = `
        <button class="ht-btn primary" data-ht-rs="clean"><i data-icon="auto_awesome"></i>Ménage terminé, chambre propre</button>
        <button class="ht-btn ghost" data-ht-rs="hs">Signaler hors service</button>`;
    } else if (r.status === 'hs') {
      info = `<div class="ht-rs-info warn"><b>Hors service.</b> ${esc(r.note || 'Maintenance en cours.')}</div>`;
      actions = `<button class="ht-btn primary" data-ht-rs="enable"><i data-icon="check"></i>Remettre en service</button>`;
    } else { /* libre */
      info = arr
        ? `<div class="ht-rs-info mint"><b>Réservée ce soir</b>, ${dataText(arr.guest)} · arrivée ${arr.t} · ${srcOf(arr.src).label} · ${arr.nights} nuit${arr.nights > 1 ? 's' : ''}.</div>`
        : `<div class="ht-rs-info">Libre ce soir, propre, prête à vendre. ${fmtMAD(roomRate(n))} / nuit.</div>`;
      actions = `
        ${arr ? `<button class="ht-btn primary" data-ht-rs="checkin"><i data-icon="how_to_reg"></i>Check-in maintenant, ${esc(arr.guest.split(' ')[0])}</button>` : ''}
        <button class="ht-btn secondary" data-ht-rs="menage"><i data-icon="auto_awesome"></i>Passer en ménage</button>
        <button class="ht-btn ghost" data-ht-rs="hs">Hors service</button>`;
    }
    el.innerHTML = `
      <button class="ht-modal-x" data-ht-close aria-label="Fermer"><i data-icon="close"></i></button>
      <div class="ht-rs-head">
        <span class="ht-rs-art">${ART.porte}</span>
        <span class="ht-rs-title"><h3>Ch. ${n} · ${esc(roomName(n))}</h3><span class="sub">${fmtMAD(roomRate(n))} / nuit · ${ST_META[stOf(r)].label.toLowerCase()}</span></span>
      </div>
      ${info}
      <div class="ht-rs-actions">${actions}</div>`;
    openVeil('#ht-room-veil');
    icons();
    $$('[data-ht-close]', el).forEach((b) => { b.onclick = () => closeVeil('#ht-room-veil'); });
    $$('[data-ht-rs]', el).forEach((b) => {
      b.onclick = () => {
        const act = b.dataset.htRs;
        closeVeil('#ht-room-veil');
        if (act === 'clean') {
          setRoom(n, 'libre', arr ? `Réservée, ${arr.guest} · ${arr.t}` : 'Libre ce soir');
          queueIfOffline(`Ménage Ch. ${n}`);
          toast(arr ? `Ch. ${n} propre, prête pour ${arr.guest} (${arr.t})` : `Ch. ${n} propre, prête à vendre`);
        } else if (act === 'menage') {
          setRoom(n, 'menage', 'Remise demandée par la réception');
          queueIfOffline(`Ménage Ch. ${n}`);
          /* « prévenue » : aucune notification ne part vers le personnel d'étage, seul le
             statut de la chambre change. La démo joue la scène avec ses deux femmes de
             chambre ; une maison réelle n'a que le statut, et le toast ne dit que ça. */
          toast(DEMO_HOTEL ? `Ch. ${n} passée en ménage, ${HOUSEKEEPERS[n % HOUSEKEEPERS.length]} prévenue` : `Ch. ${n} passée en ménage`);
        } else if (act === 'hs') {
          setRoom(n, 'hs', 'Signalée par la réception');
          queueIfOffline(`Hors service Ch. ${n}`);
          toast(`Ch. ${n} hors service, retirée de la vente`);
        } else if (act === 'enable') {
          setRoom(n, 'libre', 'Libre ce soir');
          queueIfOffline(`Remise en service Ch. ${n}`);
          toast(`Ch. ${n} remise en service, prête à vendre`);
        } else if (act === 'checkin' && arr) {
          openCheckin(arr.id);
          return;
        }
        refreshOps();
      };
    });
  }

  /* ═══════════════════════ CHECK-IN (scan passeport → caution → thé) ═══════════════════════ */
  function initialsOf(name) {
    return name.split(/\s+/).filter((w) => /^[A-ZÀ-Ý]/.test(w)).map((w) => w[0]).slice(0, 2).join('').toUpperCase() || name.slice(0, 2).toUpperCase();
  }

  function openCheckin(arrId) {
    const a = ARRIVALS.find((x) => x.id === arrId);
    if (!a || a.done) return;
    const r = ROOMS[a.room];
    if (!r) { toast(KiwiPosSale.offer.tr('Chambre inconnue sur cette caisse : check-in depuis la réception')); return; } if (stOf(r) !== 'libre') {
      if (r.status === 'depart') toast(`${blockReason(a.room)}, passez par Départs`);
      else if (r.status === 'menage') toast(`${blockReason(a.room)}, marquez le ménage terminé (Chambres)`);
      else toast(blockReason(a.room));
      return;
    }

    const el = $('#ht-checkinm', root);
    const guestClient = (() => {
      try {
        const want = String(a.guest || '').trim().toLocaleLowerCase('fr');
        return window.KiwiClients?.list?.().find((c) => String(c.name || '').trim().toLocaleLowerCase('fr') === want) || null;
      } catch (_) { return null; }
    })();
    const gh = guestClient?.hospitality || {};
    const ci = {
      scanned: false, police: null, caution: 'carte', cautionAmount: 0,
      profile: {
        phone: guestClient?.phone || '', email: guestClient?.email || '',
        documentType: gh.documentType || 'Passeport', documentNumber: gh.documentNumber || '',
        nationality: gh.nationality || '', preferredLanguage: gh.preferredLanguage || '',
        roomPreferences: gh.roomPreferences || '', foodPreferences: gh.foodPreferences || '',
        allergies: gh.allergies || '', accessibilityNeeds: gh.accessibilityNeeds || '',
      },
    };

    const readGuestProfile = () => {
      const val = (id) => String($(id, el)?.value || '').trim();
      ci.profile = {
        phone: val('#ht-ci-phone'), email: val('#ht-ci-email'),
        documentType: val('#ht-ci-doc-type'), documentNumber: val('#ht-ci-doc-number'),
        nationality: val('#ht-ci-nationality'), preferredLanguage: val('#ht-ci-language'),
        roomPreferences: val('#ht-ci-room-prefs'), foodPreferences: val('#ht-ci-food-prefs'),
        allergies: val('#ht-ci-allergies'), accessibilityNeeds: val('#ht-ci-access'),
      };
    };

    const guestCard = () => `
      <div class="ht-ci-guest">
        <span class="ava">${esc(initialsOf(a.guest))}</span>
        <span class="mid">
          <span class="nm">${dataText(a.guest)} ${a.repeat ? '<span class="ht-pill mint"><i data-icon="favorite"></i>fidèle ×2</span>' : ''}</span>
          <span class="sb">Ch. ${a.room} · ${a.room ? esc(roomName(a.room)) : ''} · ${a.nights} nuit${a.nights > 1 ? 's' : ''} · ${a.pax} pers. · ${srcOf(a.src).label}${a.acompte ? ` · acompte ${fmtMAD(a.acompte)} réglé` : ''}</span>
        </span>
      </div>`;

    const steps = (cur) => `
      <div class="ht-ci-steps">
        <span class="ht-ci-step ${cur === 1 ? 'on' : 'done'}">1 · Fiche de police</span><i></i>
        <span class="ht-ci-step ${cur === 2 ? 'on' : ''}">2 · Caution &amp; accueil</span>
      </div>`;

    const step1 = () => {
      el.innerHTML = `
        <button class="ht-modal-x" data-ht-close aria-label="Fermer"><i data-icon="close"></i></button>
        <h3 class="modal-title">Check-in, Ch. ${a.room}</h3>
        <p class="modal-subtle">Arrivée ${a.t} · ${srcOf(a.src).label} · la fiche de police est obligatoire, le scan la pré-remplit.</p>
        ${steps(1)}
        ${guestCard()}
        ${a.note ? `<div class="ht-arr-note" style="margin:-4px 0 10px;"><i data-icon="sticky_note_2"></i>${dataText(a.note)}</div>` : ''}
        <div class="ht-ci-f">
          <div class="ht-ci-lbl">Hospitality+ <span class="opt">· informations utiles pendant et après le séjour</span></div>
          <div class="ht-ci-profile-grid">
            <label><span>Téléphone</span><input class="ht-in" id="ht-ci-phone" inputmode="tel" value="${esc(ci.profile.phone)}" placeholder="06… / +33…"></label>
            <label><span>Email</span><input class="ht-in" id="ht-ci-email" type="email" value="${esc(ci.profile.email)}" placeholder="nom@email.com"></label>
            <label><span>Type de pièce</span><select class="ht-in" id="ht-ci-doc-type">${['Passeport','CIN','Carte de séjour','Autre'].map((v) => `<option value="${v}" ${ci.profile.documentType === v ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
            <label><span>Numéro passeport / ID</span><input class="ht-in" id="ht-ci-doc-number" value="${esc(ci.profile.documentNumber)}" placeholder="N° du document"></label>
            <label><span>Nationalité</span><input class="ht-in" id="ht-ci-nationality" value="${esc(ci.profile.nationality)}" placeholder="Nationalité"></label>
            <label><span>Langue préférée</span><input class="ht-in" id="ht-ci-language" value="${esc(ci.profile.preferredLanguage)}" placeholder="Français, العربية…"></label>
            <label class="wide"><span>Préférences de chambre</span><input class="ht-in" id="ht-ci-room-prefs" value="${esc(ci.profile.roomPreferences)}" placeholder="Étage calme, lit king, loin de l’ascenseur…"></label>
            <label class="wide"><span>Préférences de repas</span><input class="ht-in" id="ht-ci-food-prefs" value="${esc(ci.profile.foodPreferences)}" placeholder="Végétarien, petit-déjeuner salé, thé sans sucre…"></label>
            <label><span>Allergies</span><input class="ht-in" id="ht-ci-allergies" value="${esc(ci.profile.allergies)}" placeholder="Aucune connue…"></label>
            <label><span>Besoins particuliers</span><input class="ht-in" id="ht-ci-access" value="${esc(ci.profile.accessibilityNeeds)}" placeholder="Mobilité, lit bébé…"></label>
          </div>
        </div>
        <div class="ht-ci-f">
          <div class="ht-ci-lbl">Pièce d'identité <span class="opt">· passeport ou CIN</span></div>
          <div class="ht-scan-stage" id="ht-scan-stage">
            ${ART.passeport.replace('class="ht-art"', 'class="ht-art doc"')}
            <span class="ht-scan-corner tl"></span><span class="ht-scan-corner tr"></span>
            <span class="ht-scan-corner bl"></span><span class="ht-scan-corner br"></span>
            <div class="ht-scan-hint" id="ht-scan-hint">Joignez une photo lisible de la pièce</div>
          </div>
          <div id="ht-scan-result">
            <label class="ht-scan-cta" for="ht-id-file"><i data-icon="photo_camera"></i>Prendre ou choisir une photo</label>
            <input id="ht-id-file" type="file" accept="image/*" capture="environment" hidden />
          </div>
        </div>
        <div class="ht-ci-foot">
          <button class="ht-btn secondary" data-ht-close>Plus tard</button>
          <button class="ht-btn primary" id="ht-ci-next" disabled><i data-icon="verified_user"></i>Continuer, caution</button>
        </div>`;
      icons();
      $$('[data-ht-close]', el).forEach((b) => { b.onclick = () => closeVeil('#ht-checkin-veil'); });
      const refreshNext = () => { $('#ht-ci-next', el).disabled = !ci.scanned; };
      $('#ht-id-file', el).onchange = (e) => {
        const file = e.target.files && e.target.files[0]; if (!file) return;
        ci.scanned = true; ci.police = `FP-${new Date().getFullYear()}-${policeSeq++}`;
        $('#ht-scan-hint', el).textContent = 'Photo sélectionnée · vérifiez la pièce';
        $('#ht-scan-result', el).innerHTML = `<div class="ht-scan-ok"><i data-icon="check_circle"></i>Pièce vue par la réception · fiche ${ci.police}<span>Kiwi ne conserve pas la photo et n’effectue aucun envoi DGSN.</span></div>`;
        hotelOps?.save?.('identity-document-checked'); icons(); refreshNext();
      };
      $('#ht-ci-next', el).onclick = () => { if (ci.scanned) { readGuestProfile(); step2(); } };
      refreshNext();
    };

    const step2 = () => {
      el.innerHTML = `
        <button class="ht-modal-x" data-ht-close aria-label="Fermer"><i data-icon="close"></i></button>
        <h3 class="modal-title">Caution &amp; accueil</h3>
        <p class="modal-subtle">${dataText(a.guest)} · Ch. ${a.room} · fiche ${ci.police}</p>
        ${steps(2)}
        ${guestCard()}
        <div class="ht-ci-f">
          <div class="ht-ci-lbl">Caution <span class="opt">· libérée au check-out</span></div>
          <div class="ht-seg" data-lens-demo id="ht-caution-seg">
            <button class="ht-seg-it ${ci.caution === 'carte' ? 'on' : ''}" data-lens-item data-ht-caution="carte">Empreinte carte<small>via lecteur connecté</small></button>
            <button class="ht-seg-it ${ci.caution === 'especes' ? 'on' : ''}" data-lens-item data-ht-caution="especes">Espèces<small>à enregistrer au coffre</small></button>
            <button class="ht-seg-it ${ci.caution === 'sans' ? 'on' : ''}" data-lens-item data-ht-caution="sans">Sans<small>client fidèle</small></button>
          </div>
          <label class="ht-ci-lbl" style="margin-top:12px;">Montant de caution (MAD)</label>
          <input class="ht-in" id="ht-caution-amount" type="number" min="0" step="1" placeholder="À définir" value="${ci.cautionAmount || ''}" />
        </div>
        ${DEMO_HOTEL ? `<div class="ht-welcome"><i data-icon="auto_awesome"></i><span><b>Accueil de l’hôtel</b>, thé à la menthe offert au salon, plateau envoyé à l'arrivée.${a.note && a.note.includes('thé') ? ' Sans sucre pour ce client.' : ''}</span></div>` : ''}
        <div class="ht-ci-foot">
          <button class="ht-btn secondary" id="ht-ci-back">Retour</button>
          <button class="ht-btn primary" id="ht-ci-done"><i data-icon="check"></i>Terminer le check-in</button>
        </div>`;
      icons();
      if (window.KiwiLens) try { window.KiwiLens.rescan(); } catch (e) {}
      $$('[data-ht-close]', el).forEach((b) => { b.onclick = () => closeVeil('#ht-checkin-veil'); });
      $('#ht-caution-seg', el).onclick = (e) => {
        const b = e.target.closest('[data-ht-caution]');
        if (!b) return;
        ci.caution = b.dataset.htCaution;
        $$('[data-ht-caution]', el).forEach((x) => x.classList.toggle('on', x === b));
      };
      $('#ht-ci-back', el).onclick = step1;
      $('#ht-ci-done', el).onclick = () => {
        ci.cautionAmount = Math.max(0, +($('#ht-caution-amount', el)?.value || 0));
        if (ci.caution !== 'sans' && !(ci.cautionAmount > 0)) { toast('Indiquez le montant de la caution'); return; }
        if (ci.caution === 'carte') stepCautionReader();
        else finishCheckin();
      };
    };

    /* empreinte carte — lecteur partenaire, montant non débité */
    const stepCautionReader = () => {
      el.innerHTML = `
        <button class="ht-modal-x" data-ht-close aria-label="Fermer"><i data-icon="close"></i></button>
        <h3 class="modal-title">Empreinte carte · ${fmtMAD(ci.cautionAmount)}</h3>
        <p class="modal-subtle">Caution, pré-autorisation, rien n'est débité</p>
        <div class="reader-stage">
          <div class="reader-disc is-pulsing" id="ht-caution-disc"><i data-icon="credit_card"></i></div>
          <div class="reader-status" id="ht-caution-status">Montant envoyé au lecteur<span class="ellipsis"></span></div>
          <div class="reader-method">Lecteur CMI partenaire · paiement sur votre terminal</div>
        </div>`;
      icons();
      $$('[data-ht-close]', el).forEach((b) => { b.onclick = () => closeVeil('#ht-checkin-veil'); });
      setTimeout(() => {
        const disc = $('#ht-caution-disc', el);
        if (!disc || !el.closest('.modal-veil').classList.contains('is-open')) return;
        const hw = window.KiwiHardware;
        if (!hw?.authorizeCard) { disc.classList.remove('is-pulsing'); $('#ht-caution-status', el).textContent = 'Pré-autorisation non confirmée · lecteur indisponible'; return; }
        hw.authorizeCard(ci.cautionAmount, disc, $('#ht-caution-status', el), { capture: false, purpose: 'deposit' }).then((result) => {
          icons(); if (!result?.approved) { toast('Empreinte carte non confirmée'); return; }
          hotelOps?.save?.('card-deposit-authorized'); setTimeout(finishCheckin, 700);
        });
      }, 300);
    };

    const finishCheckin = () => {
      closeVeil('#ht-checkin-veil');
      a.done = true;
      a.doneAt = nowHM();
      setRoom(a.room, 'occ');
      const st = mkStay(a.room, {
        guest: a.guest, src: a.src, pax: a.pax, adults: a.adults, nights: a.nights, day: 1,
        caution: ci.caution,
        cautionAmount: ci.cautionAmount,
        prefs: a.note || '',
        charges: [], payments: a.acompte ? [['carte', a.acompte, 'Acompte à la réservation']] : [],
      });
      st.police = ci.police; st.stayId = DEMO_HOTEL ? '' : String(a.id || ''); // le départ à la caisse clôt ce séjour au serveur
      try {
        if (window.KiwiClients?.upsert) {
          const client = window.KiwiClients.upsert({
            id: guestClient?.id || '', name: a.guest, phone: ci.profile.phone, email: ci.profile.email,
            hospitality: {
              documentType: ci.profile.documentType, documentNumber: ci.profile.documentNumber,
              nationality: ci.profile.nationality, preferredLanguage: ci.profile.preferredLanguage,
              roomPreferences: ci.profile.roomPreferences, foodPreferences: ci.profile.foodPreferences,
              allergies: ci.profile.allergies, accessibilityNeeds: ci.profile.accessibilityNeeds,
            },
            consent: guestClient?.consent || false, consentEmail: guestClient?.consentEmail || false,
            source: 'hotel-checkin',
          });
          st.clientId = client?.id || '';
          st.stayCounted = 'checkout'; // Hospitality+ : le séjour (une visite, ce qui a été réglé) est compté au départ, une seule fois
        }
      } catch (_) {}
      /* L'acompte de réservation entre dans les livres ici : le check-out ne
         journalise que le SOLDE, donc sans cette ligne cet argent n'arrivait
         jamais au tableau de bord. La caution, elle, n'est pas une recette :
         elle est rendue au départ, on ne la journalise pas. */
      const dep = a.acompte > 0 && postDay(a.acompte, 'carte', `Acompte réservation · Ch. ${a.room} · ${a.guest}`, `Ch-${a.room}-${Date.now().toString(36).slice(-5)}`, [
        { itemId: `chambre-${ROOMS[a.room]?.type || 'inconnue'}`, variantId: String(a.room), name: roomName(a.room), category: 'nuitees', qty: a.nights, unit: 'nuit', kind: 'service', total: a.acompte },
      ]);
      queueIfOffline(`Check-in Ch. ${a.room}`);
      toast(`Check-in Ch. ${a.room}, ${a.guest} · bienvenue`);
      if (ci.caution === 'especes') toast(`Caution ${fmtMAD(ci.cautionAmount)} espèces enregistrée au coffre`);
      if (!DEMO_HOTEL && a.id) document.dispatchEvent(new CustomEvent('kiwi-hotel-checked-in', { detail: { id: a.id, paid: dep?.saleId || '', done: (ok, why) => { if (!ok) setTimeout(() => toast(KiwiPosSale.offer.tr(why === 'offline' ? 'Hors ligne, le check-in partira au retour du réseau' : 'Check-in non enregistré au serveur'), 6000), 700); } } })); // pos-hotel/stays-board.js : statut seul
      if (DEMO_HOTEL) { st.serviceRequests = st.serviceRequests || []; st.serviceRequests.push({ id:`welcome-${st.room}-${Date.now()}`, label:'Thé à la menthe de bienvenue', status:'pending', createdAt:new Date() });
      hotelOps?.save?.('welcome-service-request');
      setTimeout(() => toast(KiwiPosSale.offer.tr('Tâche accueil créée · thé de bienvenue à servir')), 700); }
      refreshOps();
    };

    step1();
    openVeil('#ht-checkin-veil');
  }

  /* ═══════════════════════ FOLIOS ═══════════════════════ */
  function renderFolios() {
    if (state.folioRoom != null && !STAYS[state.folioRoom]) state.folioRoom = null;
    if (state.folioRoom != null) { renderFolioDetail(); return; }
    const panel = $('[data-ht-panel="folios"]', root);
    const list = Object.values(STAYS).sort((x, y) => x.room - y.room);
    panel.innerHTML = `
      <header class="ht-head">
        <div><h1>Folios ouverts</h1><div class="ht-head-sub">Une note par séjour, nuitées, extras et taxe de séjour sur la même ligne de vie</div></div>
        <div class="ht-day-stats"><span class="ht-day-stat"><b>${list.length}</b>séjour${list.length > 1 ? 's' : ''} en maison</span></div>
      </header>
      <div class="ht-folist">
        ${list.map((st, i) => {
          const t = stayTotals(st);
          const departing = ROOMS[st.room]?.status === 'depart';
          return `<button class="ht-focard" data-ht-fo="${st.room}" style="--i:${i}">
            <div class="ht-focard-top">
              <span class="ht-focard-room">Ch. ${st.room} <span style="color:var(--ink-4);font-weight:500;">· ${esc(roomName(st.room))}</span></span>
              ${departing ? '<span class="ht-pill due">départ aujourd’hui</span>' : `<span class="ht-pill">j${st.day}/${st.nights}</span>`}
            </div>
            <div>
              <div class="ht-focard-guest" data-nolang>${dataText(st.guest)}</div>
              <div class="ht-focard-sub">${srcOf(st.src).label} · ${st.pax} pers. · ${fmtDay(st.inAt)} → ${fmtDay(st.outAt)}</div>
            </div>
            <div class="ht-focard-foot">
              <span class="ht-focard-total">${fmtMAD(t.total)} <small>dont taxe ${fmtMAD(t.taxe)}</small></span>
              ${t.due > 0 ? `<span class="ht-pill due">solde ${fmtMAD(t.due)}</span>` : '<span class="ht-pill ok">soldé</span>'}
            </div>
          </button>`;
        }).join('') || `<div class="ht-empty ht-folio-empty">
          <span class="ht-folio-empty-icon"><i data-icon="assignment"></i></span>
          <b>Aucun folio ouvert</b>
          <p>Un folio s’ouvre automatiquement au check-in et regroupe la chambre, les extras et la taxe de séjour jusqu’au départ.</p>
          <div class="ht-folio-empty-actions">
            <button class="ht-btn primary" data-ht-empty-view="reception"><i data-icon="dashboard"></i>Aller à la réception</button>
            <button class="ht-btn secondary" data-ht-empty-view="chambres"><i data-icon="apartment"></i>Voir les chambres</button>
          </div>
        </div>`}
      </div>`;
    panel.onclick = (e) => {
      const jump = e.target.closest('[data-ht-empty-view]');
      if (jump) { switchView(jump.dataset.htEmptyView); return; }
      const b = e.target.closest('[data-ht-fo]');
      if (b) openFolioDetail(+b.dataset.htFo);
    };
    icons();
  }

  function openFolioDetail(n) {
    if (!STAYS[n]) { toast(`Ch. ${n}, aucun folio ouvert`); return; }
    state.folioRoom = n;
    switchView('folios');
  }

  function folioLine(opts) {
    return `<div class="ht-fline ${opts.cls || ''}">
      <span class="ht-fline-art">${opts.art}</span>
      <span class="ht-fline-mid">
        <span class="ht-fline-name">${opts.name}</span>
        <span class="ht-fline-sub">${opts.sub}</span>
      </span>
      <span class="ht-fline-right">
        <span class="ht-fline-amt">${fmtMAD(opts.amt)}</span>
        ${opts.right || ''}
      </span>
    </div>`;
  }

  function renderFolioDetail() {
    const panel = $('[data-ht-panel="folios"]', root);
    const st = STAYS[state.folioRoom];
    const n = st.room;
    const t = stayTotals(st);
    const departing = ROOMS[n]?.status === 'depart';
    let i = 0;
    panel.innerHTML = `
      <div class="ht-folio-view">
        <div class="ht-fo-left">
          <header class="ht-head" style="align-items:flex-start;flex-direction:column;gap:4px;">
            <button class="ht-fo-back" id="ht-fo-back"><i data-icon="close"></i>Tous les folios</button>
            <div style="display:flex;align-items:flex-end;justify-content:space-between;gap:14px;width:100%;">
              <div><h1>Folio · Ch. ${n}</h1><div class="ht-head-sub">${dataText(st.guest)} · ${esc(roomName(n))} · touchez un extra pour le poster sur la note</div></div>
            </div>
          </header>
          <div class="ht-charges-scroll">
            <div class="ht-charges-hint">Extras, postés sur la chambre</div>
            <div class="ht-charges">
              ${CHARGES.map((c) => `
                <button class="ht-charge" data-ht-charge="${c.id}" style="--i:${i++}">
                  <span class="ht-charge-art">${ART[c.id] || ''}</span>
                  <span class="ht-charge-name">${esc(c.label)}</span>
                  <span class="ht-charge-price">${chargeUnit(c.id) != null ? fmtMAD(chargeUnit(c.id)) : 'prix à saisir'} · ${esc(c.per)}</span>
                </button>`).join('')}
            </div>
            <div class="ht-foot-note">${DEMO_HOTEL ? 'Restaurant et hammam postent ici automatiquement quand leurs caisses Kiwi sont liées, un seul compte.' : 'Un extra posté ici s’ajoute au folio du séjour et au journal des ventes de la journée.'}</div>
          </div>
        </div>
        <aside class="ht-folio-panel">
          <div class="ht-fp-head">
            <div class="ht-fp-row1"><span class="ht-fp-title" data-nolang>${dataText(st.guest)}</span><span class="ht-fp-room">Ch. ${n}</span></div>
            <div class="ht-fp-sub">
              ${srcPill(st.src)}
              <span class="ht-pill"><i data-icon="calendar_month"></i>${fmtDay(st.inAt)} → ${fmtDay(st.outAt)}</span>
              <span class="ht-pill"><i data-icon="groups"></i>${st.pax} pers.</span>
              ${departing ? '<span class="ht-pill due">départ aujourd’hui</span>' : `<span class="ht-pill ok">j${st.day}/${st.nights}</span>`}
            </div>
            ${st.prefs ? `<div class="ht-fp-sub"><i data-icon="sticky_note_2" style="width:11px;height:11px;color:var(--ht-warn);"></i>${esc(st.prefs)}</div>` : ''}
          </div>
          <div class="ht-fp-lines" id="ht-fp-lines">
            ${folioLine({
              cls: 'is-auto', art: ART.nuitee,
              name: `Nuitées · ${esc(roomName(n))} × ${st.nights}`,
              sub: `${fmtMAD(stayRate(st)).replace(' MAD', '')} MAD/nuit · séjour complet`,
              amt: t.nuitees, right: '<span class="ht-auto-pill">auto</span>',
            })}
            ${st.charges.map((c) => {
              const def = CHARGE[c.cid];
              return `<div class="ht-fline">
                <span class="ht-fline-art">${ART[c.cid] || ''}</span>
                <span class="ht-fline-mid">
                  <span class="ht-fline-name">${esc(def.label)}${c.note ? ` · ${dataText(c.note)}` : ''}</span>
                  <span class="ht-fline-sub">${esc(c.at)} · ${fmtMAD(Number.isFinite(c.unit) ? c.unit : def.unit)}</span>
                  ${c.saleId ? `<span class="ht-fline-sub">${esc(POSTED_CHARGE_LOCK)}</span>` : ''}
                </span>
                <span class="ht-fline-right">
                  <span class="ht-fline-amt">${fmtMAD(chargeAmt(c))}</span>
                  <span class="ht-fline-qty">
                    <button data-ht-cminus="${c.uid}" aria-label="Retirer" ${c.saleId ? `disabled title="${esc(POSTED_CHARGE_LOCK)}"` : ''}>−</button><b>${c.qty}</b><button data-ht-cplus="${c.uid}" aria-label="Ajouter" ${c.saleId ? `disabled title="${esc(POSTED_CHARGE_LOCK)}"` : ''}>+</button>
                  </span>
                </span>
              </div>`;
            }).join('')}
            ${folioLine({
              cls: 'is-taxe', art: ART.taxe,
              name: 'Taxe de séjour (TPT)',
              sub: `${tpt(st)} MAD × ${taxed(st)} personne${taxed(st) > 1 ? 's' : ''} taxée${taxed(st) > 1 ? 's' : ''} × ${st.nights} nuit${st.nights > 1 ? 's' : ''}`,
              amt: t.taxe, right: '<span class="ht-auto-pill">auto</span>',
            })}
          </div>
          <div class="ht-fp-foot">
            <div class="ht-fp-tot"><span>Extras</span><span class="v">${fmtMAD(t.extras)}</span></div>
            ${t.paid > 0 ? `<div class="ht-fp-tot"><span>Déjà réglé${st.payments.length === 1 ? ` · ${esc(st.payments[0].label)}` : ''}</span><span class="v" style="color:var(--forest);">−${fmtMAD(t.paid)}</span></div>` : ''}
            <div class="ht-fp-total">
              <span class="lbl">${t.due > 0 ? 'Solde à régler' : 'Total, soldé'}</span>
              <span class="val ${t.due > 0 ? 'due' : 'ok'}">${fmtMAD(t.due > 0 ? t.due : t.total)}</span>
            </div>
            <div class="ht-fp-actions">
              <button class="ht-btn secondary" id="ht-fp-facture"><i data-icon="print"></i>Facture</button>
              <button class="ht-btn primary" id="ht-fp-checkout"><i data-icon="payments"></i>Check-out${t.due > 0 ? ` · ${fmtMAD(t.due)}` : ''}</button>
            </div>
          </div>
        </aside>
      </div>`;
    icons();

    $('#ht-fo-back', panel).onclick = () => { state.folioRoom = null; renderFolios(); icons(); };
    $$('[data-ht-charge]', panel).forEach((b) => { b.onclick = () => openChargeSheet(n, b.dataset.htCharge); });
    $('#ht-fp-lines', panel).onclick = (e) => {
      const minus = e.target.closest('[data-ht-cminus]');
      const plus = e.target.closest('[data-ht-cplus]');
      if (!minus && !plus) return;
      const uid = (minus || plus).dataset.htCminus || (minus || plus).dataset.htCplus;
      const idx = st.charges.findIndex((c) => c.uid === uid);
      if (idx < 0) return;
      const c = st.charges[idx];
      if (c.saleId) { toast(POSTED_CHARGE_LOCK, 5000); return; }
      if (plus) { c.qty++; }
      else {
        c.qty--;
        if (c.qty <= 0) {
          st.charges.splice(idx, 1);
          toast(`${CHARGE[c.cid].label} retiré du folio Ch. ${n}`);
        }
      }
      queueIfOffline('Folio modifié');
      renderFolioDetail(); renderBadges(); icons();
    };
    $('#ht-fp-facture', panel).onclick = () => openFacture(st, { provisional: ROOMS[n]?.status !== 'depart' || stayTotals(st).due > 0 });
    $('#ht-fp-checkout', panel).onclick = () => openCheckout(n);
  }

  /* ---------- charge sheet (qty + note → poster) ---------- */
  function openChargeSheet(roomN, cid) {
    const st = STAYS[roomN];
    if (!st) return;
    const def = CHARGE[cid];
    const sheet = { qty: 1, note: '', stage: 'ask', busy: false, unit: chargeUnit(cid) || 0 };
    const sheetTotal = () => Math.round((sheet.unit > 0 ? sheet.unit : 0) * sheet.qty * 100) / 100;
    const el = $('#ht-chargem', root);
    const veil = openVeil('#ht-charge-veil');
    veil.classList.add('ht-identity-veil');
    const close = () => { veil.classList.remove('ht-identity-veil'); closeVeil(veil); };
    const render = () => {
      if (sheet.stage === 'ask') {
        el.innerHTML = `<button class="ht-modal-x" data-ht-close aria-label="Fermer"><i data-icon="close"></i></button>
          <div class="ht-verify-mark"><i data-icon="verified_user"></i></div>
          <div class="ht-verify-kicker">Vérification · chambre ${roomN}</div>
          <h3 class="ht-verify-title">Demandez au client de dire son nom.</h3>
          <p class="ht-verify-copy">Ne proposez aucun nom et ne montrez pas la fiche. La réponse vient d’abord.</p>
          <div class="ht-ci-foot"><button class="ht-btn secondary" data-ht-close>Annuler</button><button class="ht-btn primary" id="ht-ch-reveal">Le client a répondu · révéler</button></div>`;
      } else if (sheet.stage === 'reveal') {
        el.innerHTML = `<button class="ht-modal-x" data-ht-close aria-label="Fermer"><i data-icon="close"></i></button>
          <div class="ht-verify-kicker">Nom attendu · chambre ${roomN}</div>
          <div class="ht-verify-name" data-nolang>${dataText(st.guest)}</div>
          <p class="ht-verify-copy">Comparez exactement avec la réponse donnée, sans lire le nom à voix haute.</p>
          <div class="ht-ci-foot"><button class="ht-btn secondary" id="ht-ch-mismatch">Le nom ne correspond pas</button><button class="ht-btn primary" id="ht-ch-match"><i data-icon="check"></i>Le nom correspond</button></div>`;
      } else {
        el.innerHTML = `<button class="ht-modal-x" data-ht-close aria-label="Fermer"><i data-icon="close"></i></button>
          <div class="ht-ch-head"><span class="ht-ch-art">${ART[cid] || ''}</span><span class="ht-ch-title"><h3>${esc(def.label)}</h3><span class="sub">Ch. ${roomN} · identité vérifiée · ${esc(def.per)}</span></span><span class="ht-ch-price"><span class="val" id="ht-ch-total">${fmtMAD(sheetTotal())}</span><span class="per">${sheet.unit > 0 ? sheet.unit : '?'} MAD × <span id="ht-ch-qn">${sheet.qty}</span></span></span></div>
          ${DEMO_HOTEL ? '' : `<div class="ht-ci-f"><div class="ht-ci-lbl">Prix unitaire <span class="opt">· en MAD, ${esc(def.per)}</span></div><input class="ht-note-free" id="ht-ch-unit" inputmode="decimal" autocomplete="off" value="${sheet.unit > 0 ? sheet.unit : ''}" placeholder="saisir le tarif de la maison" /></div>`}
          <div class="ht-ci-f"><div class="ht-ci-lbl">Quantité</div><div class="ht-stepper"><button id="ht-ch-minus" aria-label="Moins">−</button><b id="ht-ch-qty">${sheet.qty}</b><button id="ht-ch-plus" aria-label="Plus">+</button></div></div>
          <div class="ht-ci-f"><div class="ht-ci-lbl">Note <span class="opt">· optionnel, visible sur la facture</span></div><input class="ht-note-free" id="ht-ch-note" value="${esc(sheet.note)}" placeholder="ex. « sans sucre », « chambre à 19h »…" /></div>
          <div class="ht-ci-foot"><button class="ht-btn secondary" data-ht-close>Annuler</button><button class="ht-btn primary" id="ht-ch-add" ${sheet.busy || !(sheet.unit > 0) ? 'disabled' : ''}><i data-icon="add"></i>${sheet.busy ? 'Enregistrement…' : 'Poster sur le folio · ' + fmtMAD(sheetTotal())}</button></div>`;
      }
      icons();
      $$('[data-ht-close]', el).forEach((b) => { b.onclick = close; });
      const reveal = $('#ht-ch-reveal', el); if (reveal) reveal.onclick = () => { sheet.stage = 'reveal'; render(); };
      const mismatch = $('#ht-ch-mismatch', el); if (mismatch) mismatch.onclick = () => { toast('Charge annulée · identité non confirmée'); close(); };
      const match = $('#ht-ch-match', el); if (match) match.onclick = () => { sheet.stage = 'charge'; render(); };
      const minus = $('#ht-ch-minus', el); if (minus) minus.onclick = () => { if (sheet.qty > 1) { sheet.qty--; render(); } };
      const plus = $('#ht-ch-plus', el); if (plus) plus.onclick = () => { sheet.qty++; render(); };
      const note = $('#ht-ch-note', el); if (note) note.oninput = (e) => { sheet.note = e.target.value; };
      /* le prix se tape sans reconstruire la feuille, pour que le champ garde le focus */
      const unitIn = $('#ht-ch-unit', el);
      if (unitIn) unitIn.oninput = (e) => {
        const v = Number(String(e.target.value).replace(',', '.').replace(/\s/g, ''));
        sheet.unit = Number.isFinite(v) && v > 0 && v <= 100000 ? Math.round(v * 100) / 100 : 0;
        const t = $('#ht-ch-total', el); if (t) t.textContent = fmtMAD(sheetTotal());
        const per = $('.ht-ch-price .per', el); if (per && per.firstChild) per.firstChild.textContent = `${sheet.unit > 0 ? sheet.unit : '?'} MAD × `;
        const addBtn = $('#ht-ch-add', el);
        if (addBtn) { addBtn.disabled = !(sheet.unit > 0); if (addBtn.lastChild) addBtn.lastChild.textContent = 'Poster sur le folio · ' + fmtMAD(sheetTotal()); }
      };
      const add = $('#ht-ch-add', el); if (add) add.onclick = async () => {
        if (sheet.busy) return;
        sheet.note = String($('#ht-ch-note', el)?.value || sheet.note).trim();
        if (!(sheet.unit > 0)) { toast('Saisissez le prix unitaire avant de poster', 3200); return; }
        const total = sheetTotal();
        let saleId = '';
        if (pvReal()) {
          const ctx = roomChargeContext();
          if (!ctx.merchant || !ctx.terminalId || !ctx.cashierId || !ctx.shiftId) {
            toast('Ouvrez le service et appairez cette caisse avant de poster sur une chambre', 4200);
            return;
          }
          sheet.busy = true; render();
          let entry = null;
          try {
            entry = window.KiwiPosSale?.record?.('hotel', {
              total, method: 'room', label: def.label,
              ref: window.KiwiReceipt?.nextRef?.() || '',
              lines: [{ itemId: cid, name: def.label, category: 'extras', qty: sheet.qty, unit: def.per, kind: 'service', total }],
            });
          } catch (_) {}
          saleId = String(entry && entry.saleId || '');
          const roomId = String(ROOMS[roomN]?.id || ('room:' + roomN));
          if (!saleId || !enqueueRoomCharge({ merchant: ctx.merchant, terminalId: ctx.terminalId, saleId, roomId, shiftId: ctx.shiftId, cashierId: ctx.cashierId })) {
            sheet.busy = false; render();
            toast('Impossible de sécuriser la charge · espace local indisponible', 4200);
            return;
          }
        }
        st.charges.push({ uid: `c${chargeUid++}`, cid, qty: sheet.qty, unit: sheet.unit, at: new Date().toLocaleString('fr-FR'), note: sheet.note, saleId });
        if (!DEMO_HOTEL) EXTRA_PRICES[cid] = sheet.unit;
        close();
        queueIfOffline(`Charge ${def.label}`);
        toast(`${def.label} × ${sheet.qty}, posté sur le folio Ch. ${roomN} (+${fmtMAD(total)})`);
        refreshOps();
        if (state.view === 'folios' && state.folioRoom === roomN) { renderFolioDetail(); icons(); }
      };
    };
    render();
  }

  /* ═══════════════════════ CHECK-OUT ═══════════════════════ */
  function openCheckout(n) {
    const st = STAYS[n];
    if (!st) { toast(`Ch. ${n}, aucun séjour à clôturer`); return; }
    const el = $('#ht-checkoutm', root);
    const t = stayTotals(st);
    const online = ONLINE_SRC[st.src];

    const recapRows = () => `
      <div class="ht-co-recap">
        <div class="ht-co-row"><span class="nm">Nuitées · ${esc(roomName(n))} × ${st.nights}</span><span class="v">${fmtMAD(t.nuitees)}</span></div>
        ${st.charges.map((c) => `<div class="ht-co-row"><span class="nm">${esc(CHARGE[c.cid].label)} × ${c.qty}${c.note ? `<small>${dataText(c.note)}</small>` : ''}</span><span class="v">${fmtMAD(chargeAmt(c))}</span></div>`).join('')}
        <div class="ht-co-row taxe"><span class="nm">Taxe de séjour (TPT) · ${taxed(st)} pers. × ${st.nights} nuit${st.nights > 1 ? 's' : ''}</span><span class="v">${fmtMAD(t.taxe)}</span></div>
        <div class="ht-co-row tot"><span class="nm">Total séjour</span><span class="v">${fmtMAD(t.total)}</span></div>
        ${st.payments.map((p) => `<div class="ht-co-row paid"><span class="nm">${esc(p.label)}</span><span class="v">−${fmtMAD(p.amount)}</span></div>`).join('')}
      </div>`;

    const step1 = () => {
      el.innerHTML = `
        <button class="ht-modal-x" data-ht-close aria-label="Fermer"><i data-icon="close"></i></button>
        <h3 class="modal-title">Check-out, Ch. ${n}</h3>
        <p class="modal-subtle">${dataText(st.guest)} · ${fmtDay(st.inAt)} → ${fmtDay(st.outAt)} · ${st.nights} nuit${st.nights > 1 ? 's' : ''}</p>
        ${recapRows()}
        ${t.due > 0 ? `
          <div class="modal-amount size-md">${fmtMAD(t.due)}</div>
          <div class="ht-pay-opts">
            <button class="ht-pay-opt" data-ht-pm="carte">
              <span class="ic"><i data-icon="credit_card"></i></span>
              <span class="l"><b>Carte</b><span>Montant envoyé au lecteur partenaire, paiement sur votre terminal</span></span>
              <span class="amt">${fmtMAD(t.due)}</span>
            </button>
            <button class="ht-pay-opt" data-ht-pm="especes">
              <span class="ic"><i data-icon="payments"></i></span>
              <span class="l"><b>Espèces</b><span>Rendu calculé</span></span>
              <span class="amt">${fmtMAD(t.due)}</span>
            </button>
            ${window.KiwiPosSale?.offer?.available() ? `<button class="ht-pay-opt" data-ht-pm="offert"><span class="ic"><i data-icon="redeem"></i></span><span class="l"><b>${KiwiPosSale.offer.tr('Offert')}</b><span>${KiwiPosSale.offer.sub()}</span></span><span class="amt">0 MAD</span></button>` : ''}
            ${online ? `
            <button class="ht-pay-opt" data-ht-pm="online">
              <span class="ic"><i data-icon="done_all"></i></span>
              <span class="l"><b>Déjà payé en ligne</b><span>Solde collecté par ${online}, versement OTA</span></span>
            </button>` : ''}
          </div>` : `
          <div class="ht-pay-opts">
            <button class="ht-pay-opt" data-ht-pm="zero">
              <span class="ic"><i data-icon="check"></i></span>
              <span class="l"><b>Folio soldé, confirmer le départ</b><span>Facture imprimée, chambre en ménage</span></span>
            </button>
          </div>`}
        <div class="ht-foot-note">${st.caution === 'carte' ? `Empreinte carte ${fmtMAD(st.cautionAmount)} à libérer sur le lecteur au départ.` : st.caution === 'especes' ? `Caution espèces ${fmtMAD(st.cautionAmount)} à rendre au départ.` : 'Sans caution sur ce séjour.'}</div>`;
      icons();
      $$('[data-ht-close]', el).forEach((b) => { b.onclick = () => closeVeil('#ht-checkout-veil'); });
      $$('[data-ht-pm]', el).forEach((b) => {
        b.onclick = () => {
          const m = b.dataset.htPm;
          if (m === 'carte') stepCard();
          else if (m === 'especes') stepCash();
          else if (m === 'online') done('online', t.due, 0);
          else if (m === 'offert') KiwiPosSale.offer.ask({ amount: t.due, focus: b }).then((ok) => ok && done('offert', t.due, 0));
          else done(null, 0, 0);
        };
      });
    };

    const stepCash = () => {
      let received = t.due;
      el.innerHTML = `
        <button class="ht-modal-x" data-ht-close aria-label="Fermer"><i data-icon="close"></i></button>
        <h3 class="modal-title">Espèces · ${fmtMAD(t.due)}</h3>
        <p class="modal-subtle">Ch. ${n} · ${dataText(st.guest)}</p>
        <div class="cash-grid">
          <div class="cash-input-row">
            <label class="cash-input-label" for="ht-cash-in">Espèces reçues</label>
            <input class="cash-input mono" id="ht-cash-in" type="number" inputmode="numeric" min="0" step="1" value="${t.due}" />
          </div>
          <div class="cash-presets" aria-label="Montant reçu">
            <button class="cash-preset" data-set="${t.due}">Exact</button>
            ${cashSuggestions(t.due).map((v) => `<button class="cash-preset" data-set="${v}">${new Intl.NumberFormat('fr-FR').format(v)}</button>`).join('')}
          </div>
          <div class="cash-rendu"><span class="lbl">Rendu</span><span class="val mono" id="ht-cash-rendu">0 MAD</span></div>
          <button class="cash-confirm" id="ht-cash-ok">Confirmer</button>
        </div>
        <div class="ht-ci-foot" style="margin-top:12px;">
          <button class="ht-btn ghost" id="ht-cash-back" style="flex:1;">Retour</button>
        </div>`;
      icons();
      const refresh = () => {
        $('#ht-cash-rendu', el).textContent = fmtMAD(Math.max(0, received - t.due));
        $('#ht-cash-ok', el).disabled = received < t.due;
      };
      $$('[data-ht-close]', el).forEach((b) => { b.onclick = () => closeVeil('#ht-checkout-veil'); });
      $('#ht-cash-in', el).oninput = (e) => { received = +e.target.value || 0; refresh(); };
      $$('[data-set]', el).forEach((b) => {
        b.onclick = () => { received = +b.dataset.set; $('#ht-cash-in', el).value = received; refresh(); };
      });
      $('#ht-cash-back', el).onclick = step1;
      refresh();
      $('#ht-cash-ok', el).onclick = () => done('especes', t.due, Math.max(0, received - t.due));
    };

    const stepCard = () => {
      el.innerHTML = `
        <button class="ht-modal-x" data-ht-close aria-label="Fermer"><i data-icon="close"></i></button>
        <h3 class="modal-title">Carte · ${fmtMAD(t.due)}</h3>
        <p class="modal-subtle">Ch. ${n} · lecteur partenaire, Kiwi affiche, le lecteur encaisse</p>
        <div class="reader-stage">
          <div class="reader-disc is-pulsing" id="ht-reader-disc"><i data-icon="credit_card"></i></div>
          <div class="reader-status" id="ht-reader-status">Montant envoyé au lecteur<span class="ellipsis"></span></div>
          <div class="reader-method">Lecteur CMI partenaire · paiement sur votre terminal</div>
        </div>`;
      icons();
      $$('[data-ht-close]', el).forEach((b) => { b.onclick = () => closeVeil('#ht-checkout-veil'); });
      setTimeout(() => {
        const disc = $('#ht-reader-disc', el);
        if (!disc || !el.closest('.modal-veil').classList.contains('is-open')) return;
        const status = $('#ht-reader-status', el);
        const hw = window.KiwiHardware;
        if (!hw || !hw.authorizeCard) { disc.classList.remove('is-pulsing'); status.textContent = 'Paiement non confirmé · lecteur indisponible'; return; }
        hw.authorizeCard(t.due, disc, status).then((result) => {
          icons();
          if (result && result.approved) setTimeout(() => done('carte', t.due, 0), 900);
        });
      }, 1900);
    };

    const done = (method, amount, rendu, paidSale = null) => {
      if (STAYS[n] !== st) return; // Ignore a repeated completion callback.
      /* record() returns a browser journal entry, not a durable server ACK.
       * Do not mutate the folio if even that recording step fails. */
      if (amount > 0) {
        const entry = (paidSale = postDay(amount, method, `Solde séjour · Ch. ${n} · ${st.guest}`, `F-${factureSeq}`, staySaleLines(st, amount)));
        if (pvReal() && !entry) {
          toast('Paiement non enregistré. Séjour conservé ouvert. Vérifiez tout paiement déjà reçu avant de réessayer.', 6500);
          return;
        }
      }
      if (method === 'carte') st.payments.push({ method, amount, label: 'Solde au départ · carte' });
      if (method === 'especes') st.payments.push({ method, amount, label: 'Solde au départ · espèces' });
      if (method === 'online') st.payments.push({ method, amount, label: `Réglé en ligne · ${online}` });
      if (method === 'offert') st.payments.push({ method, amount, label: KiwiPosSale.offer.tr('Offert') });
      /* Le folio déjà soldé passe par done(null, 0, 0) : rien n'est pris au
         comptoir ce jour-là, ce n'est donc pas une recette du jour — l'argent
         a été journalisé au moment où il est réellement rentré. */
      closeVeil('#ht-checkout-veil');

      /* clôture du séjour */
      const closed = st; try { if (closed.clientId && closed.stayCounted === 'checkout' && window.KiwiClients?.recordPurchase) window.KiwiClients.recordPurchase(closed.clientId, { amount: closed.payments.filter((p) => p.method !== 'offert').reduce((s, p) => s + Math.round((+p.amount || 0) * 100), 0) / 100, saleRef: `stay:${n}:${+closed.inAt || 0}`, method: method || '', createdAt: Date.now() }); } catch (_) {} // fiche Hospitality+ : visites et dépense réelles du client
      delete STAYS[n]; if (!DEMO_HOTEL && closed.stayId) document.dispatchEvent(new CustomEvent('kiwi-hotel-checked-out', { detail: { id: closed.stayId, paid: paidSale?.saleId || '', done: (ok, why) => { if (ok) setTimeout(() => toast(KiwiPosSale.offer.tr('Séjour soldé · la facture numérotée se fait à la réception'), 5200), 700); else setTimeout(() => toast(KiwiPosSale.offer.tr(why === 'offline' ? 'Hors ligne, le départ partira au retour du réseau' : why === 'stay-unpaid' ? 'Départ encaissé ici, mais le folio de la réception garde un solde : à confirmer à la réception' : why === 'stay-overstay' ? 'Départ après la date prévue : à confirmer à la réception (nuits en plus ou date corrigée)' : 'Départ non enregistré au serveur, à confirmer à la réception'), 7000), 1900); } } })); // pos-hotel/stays-board.js
      const arr = arrivalForRoom(n);
      setRoom(n, 'menage', arr ? `Ménage en cours, ${arr.guest} arrive ${arr.t}` : 'Remise après départ');
      const dep = DEPARTURES.find((d) => d.room === n && !d.done);
      if (dep) { dep.done = true; dep.doneAt = nowHM(); dep.total = stayTotals(closed).total; }
      if (state.folioRoom === n) state.folioRoom = null;

      queueIfOffline(`Check-out Ch. ${n}`);
      if (method === 'especes') toast(`Encaissé, ${fmtMAD(amount)} en espèces${rendu ? ` · rendu ${fmtMAD(rendu)}` : ''}`);
      else if (method === 'carte') toast(`Encaissé, ${fmtMAD(amount)} en carte`);
      else if (method === 'online') toast(`Solde marqué réglé via ${online}, versement OTA`);
      else if (method === 'offert') toast(KiwiPosSale.offer.tr('Ticket offert'));
      else toast('Départ confirmé, folio déjà soldé');
      if (closed.caution === 'carte') setTimeout(() => toast(`Libérez l’empreinte ${fmtMAD(closed.cautionAmount)} sur le lecteur puis conservez son justificatif`), 650);
      else if (closed.caution === 'especes') setTimeout(() => toast(`Caution espèces ${fmtMAD(closed.cautionAmount)} marquée rendue`), 650);
      setTimeout(() => toast(`Ch. ${n} → ménage${arr ? `, ${arr.guest} arrive ${arr.t}` : ''}`), 1250);

      refreshOps();
      openFacture(closed, { provisional: false });
    };

    step1();
    openVeil('#ht-checkout-veil');
  }

  /* ═══════════════════════ FACTURE (print preview) ═══════════════════════ */
  function factureHTML(st, provisional) {
    const t = stayTotals(st);
    const num = provisional ? `PRO-${st.room}-${pad2(new Date().getDate())}` : `F-${factureSeq}`;
    return `<div class="ht-facture">
      <div class="c b lg">${esc((pvName('Riad Yasmina') || 'Hôtel').toUpperCase())}</div>
      <div class="c mut">${pvReal() ? (pvCity('') ? esc(pvCity('')) + ' · ' : '') + 'propulsé par Kiwi' : '7, Rue de la Kasbah, Tanger<br>05 39 94 XX XX · propulsé par Kiwi'}</div>
      <hr>
      <div class="row"><span>${provisional ? 'Note provisoire' : 'Facture'}</span><span class="b">${num}</span></div>
      <div class="row"><span>Chambre</span><span>Ch. ${st.room} · ${esc(roomName(st.room))}</span></div>
      <div class="row"><span>Client</span><span>${dataText(st.guest)}</span></div>
      <div class="row"><span>Canal</span><span>${srcOf(st.src).label}</span></div>
      <div class="row"><span>Arrivée</span><span>${fmtDay(st.inAt)}</span></div>
      <div class="row"><span>Départ</span><span>${fmtDay(st.outAt)} · ${st.nights} nuit${st.nights > 1 ? 's' : ''} · ${st.pax} pers.</span></div>
      ${st.police ? `<div class="row"><span>Fiche police</span><span>${st.police}</span></div>` : ''}
      <hr>
      <div class="row"><span class="nm">Nuitées · ${esc(roomName(st.room))} ×${st.nights}</span><span>${t.nuitees}</span></div>
      ${st.charges.map((c) => `<div class="row"><span class="nm">${c.at ? `${esc(c.at)} · ` : ''}${esc(CHARGE[c.cid].label)} ×${c.qty}${c.note ? ` (${dataText(c.note)})` : ''}</span><span>${chargeAmt(c)}</span></div>`).join('')}
      <div class="row b"><span class="nm">Taxe de séjour (TPT) · ${taxed(st)} pers. ×${st.nights} nuit${st.nights > 1 ? 's' : ''}</span><span>${t.taxe}</span></div>
      <hr>
      <div class="row tot"><span>TOTAL</span><span>${t.total} MAD</span></div>
      ${st.payments.map((p) => `<div class="row"><span class="nm">${esc(p.label)}</span><span>−${p.amount}</span></div>`).join('')}
      ${t.due > 0
        ? `<div class="row due"><span>SOLDE À RÉGLER</span><span>${t.due} MAD</span></div>`
        : '<div class="row b"><span>SOLDE</span><span>0 MAD, réglé</span></div>'}
      <hr>
      <div class="c">${barcode(`RY-${st.room}-${num}`, 26)}</div>
      <div class="c mut">${num} · Ch. ${st.room} · merci, b'slama, l'lah ikhellik</div>
    </div>`;
  }

  function openFacture(st, ctx) {
    const provisional = !!(ctx && ctx.provisional);
    const el = $('#ht-facturem', root);
    el.innerHTML = `
      <button class="ht-modal-x" data-ht-close aria-label="Fermer"><i data-icon="close"></i></button>
      <h3 class="modal-title">${provisional ? 'Note provisoire' : 'Facture'}, Ch. ${st.room}</h3>
      <p class="modal-subtle">${provisional ? 'Le séjour est encore ouvert, la note suit le folio en direct.' : 'Séjour clôturé, la chambre est passée en ménage.'}</p>
      ${factureHTML(st, provisional)}
      <div class="ht-facture-foot">
        <button class="ht-btn secondary" id="ht-fact-print"><i data-icon="print"></i>Imprimer (80 mm)</button>
        <button class="ht-btn primary" data-ht-close><i data-icon="check"></i>Fermer</button>
      </div>`;
    if (!provisional) factureSeq++;
    openVeil('#ht-facture-veil');
    icons();
    $$('[data-ht-close]', el).forEach((b) => { b.onclick = () => closeVeil('#ht-facture-veil'); });
    $('#ht-fact-print', el).onclick = () => {
      const P = window.KiwiOperationalPrint;
      if (!P) { toast('Impression indisponible'); return; }
      const lines = Array.from(el.querySelectorAll('.ht-facture .row')).map((row) => ({
        label:(row.children[0] && row.children[0].textContent || '').trim(),
        value:(row.children[1] && row.children[1].textContent || '').trim(),
      }));
      P.printText({ title:provisional ? `Note provisoire · chambre ${st.room}` : `Facture · chambre ${st.room}`, paper:'80', lines })
        .then((r) => toast(r && r.ok ? 'Impression système ouverte' : 'Impression impossible'));
    };
  }

  /* ═══════════════════════ RÉSEAU ═══════════════════════════════════════════
     Démo : coupure SIMULÉE par le bouton. Session réelle : l'indicateur suit
     navigator.onLine, et la file affichée est la vraie file des charges
     chambre (roomChargeRows). Le bouton n'inverse plus un drapeau, et plus
     aucun toast ne déclare « synchronisée » une action dont on n'a rien
     vérifié : l'ancien drapeau suffisait d'ailleurs à bloquer flushRoomCharges,
     donc à retenir de vraies charges chambre sur une tablette en ligne. */
  function syncNet() {
    if (!pvReal()) return;
    state.offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    state.queued = roomChargeRows().length;
    if (root) renderNet();
  }
  let netBound = false;
  function bindNet() {
    if (netBound || !pvReal()) return;
    netBound = true;
    window.addEventListener('online', syncNet);
    window.addEventListener('offline', syncNet);
    syncNet();
  }
  function toggleOffline() {
    if (pvReal()) {
      syncNet();
      toast(state.offline ? 'Wi-Fi indisponible, les opérations restent sur cette tablette'
        : state.queued ? `${state.queued} ${state.queued > 1 ? 'charges chambre' : 'charge chambre'} en cours d’envoi`
          : 'Tablette en ligne, aucune charge chambre en attente d’envoi');
      return;
    }
    state.offline = !state.offline;
    if (!state.offline && state.queued) {
      toast(`Réseau simulé rétabli, file de démonstration vidée (${state.queued})`);
      state.queued = 0;
    } else if (state.offline) {
      toast('Mode hors-ligne simulé, la réception continue');
    } else {
      toast('Réseau simulé rétabli');
    }
    renderNet();
  }
  function renderNet() {
    const net = $('#ht-net', root);
    if (!net) return;
    const real = pvReal();
    net.classList.toggle('is-off', state.offline);
    $('.ht-net-label', net).textContent = state.offline ? 'Hors-ligne' : (real && state.queued) ? 'Envoi en cours' : 'En ligne';
    net.title = real ? 'État du réseau' : 'Simuler une coupure réseau';
    let q = $('.ht-net-queue', net);
    if ((real || state.offline) && state.queued) {
      if (!q) { q = document.createElement('b'); q.className = 'ht-net-queue'; net.appendChild(q); }
      q.textContent = state.queued;
    } else if (q) q.remove();
    const note = $('#ht-offline-note', root);
    note.hidden = !state.offline;
    $('#ht-queue-count', root).textContent = state.queued ? `${state.queued} en attente` : '';
  }

  /* ═══════════════════════ register ═══════════════════════ */
  window.KiwiHotelPosCatalog = Object.freeze({
    current: () => ({ rooms: Object.values(ROOMS).map((r) => ({ ...r })), floors: FLOORS.map((f) => ({ ...f, rooms: f.rooms.slice() })) }),
    apply: (doc) => applyRoomDocument(doc),
  });
  window.KiwiPosDispatch.register({
    id: 'hotel',
    greet: {
      line1: pvReal() ? 'Bonjour,' : 'Bonjour Hamza,',
      em: 'bienvenue.',
      sub: pvReal() ? esc(pvName('') || 'Votre hôtel') : 'Riad Yasmina <em>·</em> 3 arrivées cet après-midi, un départ à encaisser',
    },
    mount,
    onShow,
  });
})();
