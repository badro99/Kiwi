/* Real front-desk board. A failed or incomplete read leaves the last board intact. */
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
  async function refresh(opts) {
    if (opts.demo) return;
    try {
      const slug = window.KiwiCloudDoc?.currentSlug?.();
      const clock = window.KiwiDayReport;
      if (!slug || !clock?.businessDay) return;
      const day = clock.businessDay(Date.now(), slug);
      const response = await fetch('/api/hotel/stays?merchant=' + encodeURIComponent(slug) + '&from=' + day + '&to=' + day, { credentials: 'same-origin', cache: 'no-store' });
      if (!response.ok) return;
      const data = await response.json();
      if (!Array.isArray(data.stays) || data.capped || clock.businessDay(Date.now(), slug) !== day || window.KiwiCloudDoc?.currentSlug?.() !== slug) return;
      const rows = map(data.stays, day, opts.rooms);
      opts.arrivals.splice(0, opts.arrivals.length, ...rows.arrivals);
      opts.departures.splice(0, opts.departures.length, ...rows.departures);
      opts.onChange();
    } catch (_) { /* offline: keep the board */ }
  }
  document.addEventListener('kiwi-hotel-board-refresh', (event) => refresh(event.detail));
})();
