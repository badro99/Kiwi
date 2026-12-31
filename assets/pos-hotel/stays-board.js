/* Real front-desk board. A failed or incomplete read leaves the last board intact.
   opts.meta (pos-hotel.js BOARD_READ) says how old it is: `at` = last good read,
   `failing` = the latest read failed. A failure repaints once per streak, so the
   head can say « Tableau ancien » without a repaint on every poll. */
(function () {
  'use strict';
  /* Rating 22 (i18n#B1, hotel#B1) : les heures du tableau sont celles du fuseau du magasin
     (KiwiDayReport.timezone), pas celui de la tablette, et les mots de la tête passent
     par la langue de la caisse. */
  const tr = (s) => { try { return (window.KiwiCaisseLang && window.KiwiCaisseLang.tr) ? window.KiwiCaisseLang.tr(s) : s; } catch (_) { return s; } };
  function hm(ts, slug) {
    if (!ts) return '';
    const clock = window.KiwiDayReport;
    try {
      if (clock && clock.civilParts && clock.timezone) { const p = clock.civilParts(+new Date(ts), clock.timezone(slug)); return p.hour + 'h' + p.minute; }
    } catch (_) {}
    return new Date(ts).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Casablanca' }).replace(':', 'h');
  }
  /* Aucun appel du tableau n'attend plus de 15 s : un réseau qui pend ne bloque plus le
     départ encaissé ni la lecture suivante (hotel#B1). Échéance dépassée = hors ligne. */
  const DEADLINE = 15000;
  function call(url, init) {
    init = init || {};
    if (typeof AbortController === 'undefined') return fetch(url, init);
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), DEADLINE);
    return fetch(url, Object.assign({}, init, { signal: ctl.signal })).finally(() => clearTimeout(timer));
  }
  /* hotel#B0 : une file que la tablette n'arrive pas à écrire (stockage plein, navigation
     privée) n'est plus perdue en silence. Elle reste en mémoire pour cette session, et
     la tête du tableau dit combien de liens attendent sans être gardés sur la tablette. */
  const MEM = Object.create(null);
  let unsaved = 0;
  const readQ = (key) => {
    if (MEM[key]) return MEM[key].slice();
    try { const v = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(v) ? v : []; } catch (_) { return []; }
  };
  const writeQ = (key, rows) => {
    try {
      rows.length ? localStorage.setItem(key, JSON.stringify(rows)) : localStorage.removeItem(key);
      delete MEM[key];
    } catch (_) {
      if (rows.length) MEM[key] = rows.slice(); else delete MEM[key];
    }
    unsaved = Object.keys(MEM).reduce((n, k) => n + MEM[k].length, 0);
    try { document.dispatchEvent(new CustomEvent('kiwi-hotel-queue-unsaved', { detail: { count: unsaved } })); } catch (_) {}
    return !MEM[key];
  };
  /* Les canaux que la réception enregistre (functions/api/hotel/stays.js) ; un autre se dit « Autre canal ». */
  const CHANNELS = ['direct', 'booking', 'airbnb', 'expedia', 'walkin'];
  /* Les chambres où quelqu'un dort, d'où que vienne son arrivée : la réception les lit au séjour, la caisse aussi. */
  function held(stays, rooms) {
    const out = {};
    stays.forEach((s) => { const room = s && s.status === 'checked_in' && Object.values(rooms).find((r) => r.id === s.resourceId); if (room) out[room.n] = { id: s.id, guest: s.customer?.name || '' }; });
    return out;
  }
  function map(stays, day, rooms, slug) {
    const arrivals = [], departures = [];
    stays.forEach((s) => {
      if (!s || ['cancelled', 'no_show'].includes(s.status)) return;
      const room = Object.values(rooms).find((r) => r.id === s.resourceId);
      const h = s.hotel || {};
      const time = (ts) => hm(ts, slug);
      const row = { id: s.id, room: room ? room.n : '', guest: s.customer?.name || '', src: CHANNELS.includes(h.channel) ? h.channel : 'other' };
      /* Le check-in à la caisse construit le séjour avec ces nombres : sans eux, nuits et taxe valaient NaN. adults = les personnes taxées (le groupe moins les exonérés). */
      const pax = Math.max(1, +s.partySize || 1), nights = h.dayUse ? 0 : Math.max(1, +h.nights || Math.round((Date.parse(h.checkOut) - Date.parse(h.checkIn)) / 864e5) || 1);
      if (h.checkIn === day) arrivals.push({ ...row, t: time(s.startAt), pax, adults: Math.max(0, pax - (+h.taxExempt || 0)), nights, done: ['checked_in', 'completed'].includes(s.status) });
      if (h.checkOut === day) departures.push({ ...row, t: time(s.endAt), done: s.status === 'completed' });
    });
    return { arrivals, departures };
  }
  /* The head label: « À jour à 14h32 », or « Tableau ancien » past 10 min or after
     a failed read. Handed to pos-hotel.js on opts.meta (never set on the demo). */
  function fresh(meta, now) {
    const at = meta.at, old = !at || meta.failing || now - at > 600000;
    const t = at ? hm(at, meta.slug || window.KiwiCloudDoc?.currentSlug?.()) : '';
    const head = !at ? tr('Séjours pas encore lus') : tr((old ? 'Tableau ancien, lu à ' : 'À jour à ') + t);
    const warn = unsaved ? ` · <span class="ht-board-fresh is-stale">${tr(unsaved + ' en attente, non gardés sur la tablette')}</span>` : '';
    return ` · <span class="ht-board-fresh${old ? ' is-stale' : ''}">${head}</span>${warn}`;
  }
  /* Un check-in fait à la caisse part au serveur (statut seul, comme hotel/arrivals.js) :
     sans lui, l'arrivée revenait « à faire » au poll suivant et le tableau de bord ne
     voyait jamais le client. Hors ligne, il attend ici, par magasin, la prochaine lecture. */
  const qKey = (slug) => 'kiwiHotelArrived:' + slug;
  const queued = (slug) => readQ(qKey(slug));
  const keep = (slug, ids) => writeQ(qKey(slug), ids);
  async function arrive(slug, id, status = 'checked_in') {
    try {
      const r = await call('/api/hotel/stays', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'status', merchant: slug, id, status }) });
      if (r.ok) return { ok: true };
      const j = await r.json().catch(() => ({}));
      return { ok: false, why: j.error || ('http-' + r.status) };
    } catch (_) { return { ok: false, why: 'offline' }; }
  }
  /* Le départ encaissé à la caisse (séjour ouvert par un check-in de cette caisse) clôt le séjour au serveur,
     sous la même porte que la réception (_checkout-gate.js) : un solde du folio de la réception ou un départ
     en retard n'est jamais forcé d'ici, la caisse le dit. Hors ligne, il attend comme l'arrivée. */
  const leftKey = (slug) => 'kiwiHotelLeft:' + slug;
  const queuedLeft = (slug) => readQ(leftKey(slug));
  const keepLeft = (slug, ids) => writeQ(leftKey(slug), ids);
  /* Ce que la caisse a encaissé pour un séjour (acompte au check-in, solde au départ) part au grand livre du
     serveur (/api/hotel/stay-payments) : le folio du tableau de bord le montre, et un séjour soldé ici part d'ici
     sans code. Une vente pas encore arrivée au serveur (404) ou un réseau absent attend ici, par magasin ; un refus
     net est abandonné. La facture numérotée du séjour reste à la réception. */
  const paidKey = (slug) => 'kiwiHotelPaid:' + slug;
  const queuedPaid = (slug) => readQ(paidKey(slug)).filter((p) => p && p.saleId && p.stayId);
  const keepPaid = (slug, rows) => writeQ(paidKey(slug), rows);
  async function tie(slug, p) {
    try {
      const r = await call('/api/hotel/stay-payments', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ merchant: slug, stayId: p.stayId, saleId: p.saleId }) });
      if (r.ok) return 'ok';
      const j = await r.json().catch(() => ({}));
      return (r.status === 404 && j.error === 'sale-not-found') || r.status >= 500 ? 'wait' : 'refused';
    } catch (_) { return 'wait'; }
  }
  const nap = (ms) => new Promise((res) => setTimeout(res, ms));
  async function settle(slug, p, tries) {
    for (let i = 0; i < tries; i++) {
      if (i) await nap(1500);
      const r = await tie(slug, p);
      if (r !== 'wait') { keepPaid(slug, queuedPaid(slug).filter((x) => x.saleId !== p.saleId)); return r; }
    }
    const rows = queuedPaid(slug);
    if (!rows.some((x) => x.saleId === p.saleId)) keepPaid(slug, [...rows, { stayId: p.stayId, saleId: p.saleId }]);
    return 'wait';
  }
  async function flush(slug) {
    const ids = queued(slug), left = [];
    for (const id of ids) { const r = await arrive(slug, id); if (!r.ok && r.why === 'offline') left.push(id); }
    if (ids.length) keep(slug, left);
    const gone = queuedLeft(slug), still = [];
    for (const id of gone) { const r = await arrive(slug, id, 'completed'); if (!r.ok && r.why === 'offline') still.push(id); }
    if (gone.length) keepLeft(slug, still);
    for (const p of queuedPaid(slug)) await settle(slug, p, 1);
  }
  document.addEventListener('kiwi-hotel-checked-out', async (event) => {
    const d = event.detail || {}, slug = window.KiwiCloudDoc?.currentSlug?.();
    const done = typeof d.done === 'function' ? d.done : () => {};
    if (!slug || !d.id) return done(false, 'no-store');
    if (d.paid) await settle(slug, { stayId: d.id, saleId: String(d.paid) }, 4); // le solde d'abord : sans lui le départ serait « impayé »
    const r = await arrive(slug, d.id, 'completed');
    if (!r.ok && r.why === 'offline') keepLeft(slug, [...new Set([...queuedLeft(slug), d.id])]);
    if (r.ok && board && board.held) for (const n of Object.keys(board.held)) if (board.held[n].id === d.id) delete board.held[n];
    done(r.ok, r.why);
  });
  document.addEventListener('kiwi-hotel-checked-in', async (event) => {
    const d = event.detail || {}, slug = window.KiwiCloudDoc?.currentSlug?.();
    const done = typeof d.done === 'function' ? d.done : () => {};
    if (!slug || !d.id) return done(false, 'no-store');
    if (d.paid) settle(slug, { stayId: d.id, saleId: String(d.paid) }, 3);
    const r = await arrive(slug, d.id);
    if (!r.ok && r.why === 'offline') keep(slug, [...new Set([...queued(slug), d.id])]);
    done(r.ok, r.why);
  });
  /* Le taux de taxe de séjour de l'hôtel, relu toutes les 10 min et gardé par magasin pour le hors-ligne (pos-hotel.js lit meta.tax). */
  const taxKey = (slug) => 'kiwiHotelTaxRates:' + slug;
  async function rates(slug, meta) {
    if (!meta.tax) { try { const c = JSON.parse(localStorage.getItem(taxKey(slug)) || 'null'); if (c && typeof c === 'object') meta.tax = c; } catch (_) {} }
    if (meta.taxAt && Date.now() - meta.taxAt < 600000) return;
    try {
      const r = await call('/api/hotel/tourist-tax?merchant=' + encodeURIComponent(slug), { credentials: 'same-origin', cache: 'no-store' });
      const j = r.ok ? await r.json() : null;
      if (j && j.rates) { meta.tax = j.rates; meta.taxAt = Date.now(); try { localStorage.setItem(taxKey(slug), JSON.stringify(j.rates)); } catch (_) {} }
    } catch (_) { /* hors ligne : le dernier taux lu */ }
  }
  let board = null;
  async function refresh(opts) {
    if (opts.demo) return;
    if (opts.meta) opts.meta.fresh = fresh;
    const meta = board = opts.meta;
    const failed = () => { if (meta && !meta.failing) { meta.failing = true; opts.onChange(); } };
    try {
      const slug = window.KiwiCloudDoc?.currentSlug?.();
      const clock = window.KiwiDayReport;
      if (!slug || !clock?.businessDay) return;
      const day = clock.businessDay(Date.now(), slug);
      await flush(slug);
      if (meta) await rates(slug, meta);
      const read = (q) => call('/api/hotel/stays?merchant=' + encodeURIComponent(slug) + q, { credentials: 'same-origin', cache: 'no-store' });
      /* Un client resté après son jour de départ n'est plus dans la fenêtre du jour : la liste « en maison » le garde. */
      const [response, house] = await Promise.all([read('&from=' + day + '&to=' + day), read('&status=checked_in').then((r) => (r.ok ? r.json() : null)).catch(() => null)]);
      if (!response.ok) return failed();
      const data = await response.json();
      if (!Array.isArray(data.stays) || data.capped) return failed();
      if (clock.businessDay(Date.now(), slug) !== day || window.KiwiCloudDoc?.currentSlug?.() !== slug) return;
      const rows = map(data.stays, day, opts.rooms, slug);
      opts.arrivals.splice(0, opts.arrivals.length, ...rows.arrivals);
      opts.departures.splice(0, opts.departures.length, ...rows.departures);
      if (meta) { meta.at = Date.now(); meta.failing = false; meta.slug = slug; meta.held = held([...(Array.isArray(house?.stays) ? house.stays : []), ...data.stays], opts.rooms); }
      opts.onChange();
    } catch (_) { failed(); /* offline: keep the board */ }
  }
  document.addEventListener('kiwi-hotel-board-refresh', (event) => refresh(event.detail));
})();
