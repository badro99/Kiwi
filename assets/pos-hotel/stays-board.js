/* Real front-desk board. A failed or incomplete read leaves the last board intact.
   opts.meta (pos-hotel.js BOARD_READ) says how old it is: `at` = last good read,
   `failing` = the latest read failed. A failure repaints once per streak, so the
   head can say « Tableau ancien » without a repaint on every poll. */
(function () {
  'use strict';
  function map(stays, day, rooms) {
    const arrivals = [], departures = [];
    stays.forEach((s) => {
      if (!s || ['cancelled', 'no_show'].includes(s.status)) return;
      const room = Object.values(rooms).find((r) => r.id === s.resourceId);
      const h = s.hotel || {};
      const time = (ts) => ts ? new Date(ts).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }).replace(':', 'h') : '';
      const row = { id: s.id, room: room ? room.n : '', guest: s.customer?.name || '' };
      if (h.checkIn === day) arrivals.push({ ...row, t: time(s.startAt), done: ['checked_in', 'completed'].includes(s.status) });
      if (h.checkOut === day) departures.push({ ...row, t: time(s.endAt), done: s.status === 'completed' });
    });
    return { arrivals, departures };
  }
  /* The head label: « À jour à 14h32 », or « Tableau ancien » past 10 min or after
     a failed read. Handed to pos-hotel.js on opts.meta (never set on the demo). */
  function fresh(meta, now) {
    const at = meta.at, old = !at || meta.failing || now - at > 600000;
    const hm = at ? new Date(at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }).replace(':', 'h') : '';
    return ` · <span class="ht-board-fresh${old ? ' is-stale' : ''}">${!at ? 'Séjours pas encore lus' : (old ? 'Tableau ancien, lu à ' : 'À jour à ') + hm}</span>`;
  }
  async function refresh(opts) {
    if (opts.demo) return;
    if (opts.meta) opts.meta.fresh = fresh;
    const meta = opts.meta;
    const failed = () => { if (meta && !meta.failing) { meta.failing = true; opts.onChange(); } };
    try {
      const slug = window.KiwiCloudDoc?.currentSlug?.();
      const clock = window.KiwiDayReport;
      if (!slug || !clock?.businessDay) return;
      const day = clock.businessDay(Date.now(), slug);
      const response = await fetch('/api/hotel/stays?merchant=' + encodeURIComponent(slug) + '&from=' + day + '&to=' + day, { credentials: 'same-origin', cache: 'no-store' });
      if (!response.ok) return failed();
      const data = await response.json();
      if (!Array.isArray(data.stays) || data.capped) return failed();
      if (clock.businessDay(Date.now(), slug) !== day || window.KiwiCloudDoc?.currentSlug?.() !== slug) return;
      const rows = map(data.stays, day, opts.rooms);
      opts.arrivals.splice(0, opts.arrivals.length, ...rows.arrivals);
      opts.departures.splice(0, opts.departures.length, ...rows.departures);
      if (meta) { meta.at = Date.now(); meta.failing = false; }
      opts.onChange();
    } catch (_) { failed(); /* offline: keep the board */ }
  }
  document.addEventListener('kiwi-hotel-board-refresh', (event) => refresh(event.detail));
})();
