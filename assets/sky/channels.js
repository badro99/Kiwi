/* Kiwi · the sales channels under the living sky, from the same books and the
 * same split as the rings « Ventes par canal » (design-vexel-layout.js).
 *
 * read()          : { known, demo, total, list: [{ id, label, amount }] } for the period on screen
 * slice(id, edges): the money of one channel between each pair of moments
 *
 * Nothing is estimated in a real shop: a sale without a channel stays out of every
 * chip. The sample shop has a channel on each of its tickets: its chips add those up.
 * rows(from, to)   : the sample shop's tickets between two moments. */
window.KiwiHomeChannels = (function () {
  'use strict';
  const tryIt = (f, d) => { try { const v = f(); return v == null ? d : v; } catch (_) { return d; } };
  const V = () => window.KiwiVenue || {}, venue = () => tryIt(() => V().getVenue(), '');
  const real = () => tryIt(() => window.KiwiEnv.isReal(), false) || tryIt(() => V().isCustom(), false);
  function trade() {
    const T = window.KiwiTrades, d = tryIt(() => V().getCurrentVenueData(), null); let raw = d && (d.subtype || d.type) || ''; const sure = tryIt(() => V().getVenueType(), ''), base = raw && T && T.base ? T.base(raw) : raw;
    if (sure && (!raw || base !== sure)) raw = sure; return raw || tryIt(() => localStorage.getItem('kiwiBizType'), '') || 'autre';
  }
  const sales = () => tryIt(() => window.KiwiSales.list(venue()), []), refunds = () => tryIt(() => window.KiwiRefunds.list(venue()), []);
  function channels() {
    const T = window.KiwiTrades, C = window.KiwiChannelSales, t = trade(), list = T && T.channels ? T.channels(t) : []; if (!C || !C.rings || !real()) return list; const L = T.CHANNELS || {}, l = document.documentElement.lang;
    return C.rings(list.map((c) => c.id), sales(), document.documentElement.getAttribute('data-kiwi-country') || '', T, t).map((id) => list.find((c) => c.id === id) || { id, label: (L[id] && (L[id][l] || L[id].fr)) || C.appName(id) });
  }
  function rows(a, z) { const R = window.KiwiDayReport, C = window.KiwiDemoClock, end = Math.min(z, Date.now() + 1), out = []; if (!R || !C || !(end > a)) return out; for (let d = R.businessDay(a), n = 0; n < 400 && R.dayBounds(d).from < end; d = R.shiftDay(d, 1), n++) out.push(...C.getDaySales(d).filter((r) => r.ts >= a && r.ts < end)); return out; }
  let memo = null;
  function split(list) {
    const ids = list.map((c) => c.id), rows = sales(), back = refunds(), [from, end] = window.KiwiDateRange.bounds(), to = end === Infinity ? Date.now() + 1 : end, key = [ids, from, end === Infinity ? Math.floor(Date.now() / 1000) : end, trade()].join('|');
    if (memo && memo.rows === rows && memo.back === back && memo.key === key) return memo.out; const H = window.KiwiSalesHistory, out = H && H.channels ? H.channels(rows, back, ids, from, to, window.KiwiTrades, trade()) : window.KiwiChannelSales.breakdown(rows, ids, from, to, window.KiwiTrades, trade(), back);
    memo = { rows, back, key, out }; return out;
  }
  function read() {
    const list = channels(); let amounts = {}, demo = false;
    if (real()) { const s = split(list); if (s.partial) return { known: false, demo, total: 0, list: [] }; amounts = s.amounts || {}; }
    else { demo = true; const [from, end] = window.KiwiDateRange.bounds(); rows(from, end).forEach((r) => { amounts[r.channel] = (amounts[r.channel] || 0) + r.amount; }); }
    const out = list.map((c) => ({ id: c.id, label: c.label, amount: amounts[c.id] || 0 })); return { known: Object.keys(amounts).length > 0, demo, total: out.reduce((n, c) => n + c.amount, 0), list: out };
  }
  function slice(id, edges) {
    if (!real()) { const L = rows(edges[0], edges[edges.length - 1]).filter((r) => r.channel === id); return edges.slice(1).map((end, i) => L.reduce((n, r) => n + (r.ts >= edges[i] && r.ts < end ? r.amount : 0), 0)); }
    const ids = channels().map((c) => c.id), a = edges[0], z = edges[edges.length - 1], rows = sales().filter((r) => +r.ts >= a && +r.ts < z), back = refunds();
    return edges.slice(1).map((end, i) => { const o = window.KiwiChannelSales.breakdown(rows, ids, edges[i], end, window.KiwiTrades, trade(), back); return (o && o.amounts && o.amounts[id]) || 0; });
  }
  return Object.freeze({ rows, read, slice, demo: () => !real() });
})();
