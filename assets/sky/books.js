/* Kiwi · the shop's reports, for a page that needs one figure of them (the home page's kitchen time, what does not sell).
 * ask(report, period)  : a promise of what /api/reports answers, kept for a minute; null when this person may not read it
 * peek(report, period) : the same, if it is already here
 * tickets(from, to)    : the sales of the shop on screen between two moments, as the till wrote them
 * before(period, n)    : what the shop had made n days before today (or yesterday), by the same minute; null while its past is still arriving
 * The sample shop answers from its own tickets, through the very report page that shows them. Nothing is worked out here. */
(function () {
  'use strict';
  const root = document.documentElement; if (!root.hasAttribute('data-sky')) return;
  const PER = ['aujourdhui', 'hier', 'septJours', 'trenteJours', 'moisDernier', 'trimestre', 'annee'], KEEP = 90e3, kept = new Map(), dead = new Set(), Dr = () => window.KiwiDateRange, R = () => window.KiwiDayReport;
  const real = () => { try { return window.KiwiEnv.isReal(); } catch (_) { return false; } }, venue = () => { try { return window.KiwiVenue.getVenue(); } catch (_) { return ''; } }, slug = () => (window.KiwiCloudDoc && window.KiwiCloudDoc.currentSlug && window.KiwiCloudDoc.currentSlug()) || '';
  function span(range) { const r = range || Dr().getDateRange(); if (PER.includes(r)) return { preset: r }; const [a, z] = Dr().bounds(r); return { preset: 'personnalise', from: R().businessDay(a), to: R().businessDay(Math.min(z, Date.now()) - 1) }; }
  const name = (report, p) => [venue(), slug(), report, p.preset, p.from, p.to, root.lang].join('|');
  /* nothing is read while the page is arriving: once it stands, at a moment when nothing moves; and when the period has just
     changed (home.js says so), once the bars have reached their new places */
  let turned = -1e9; document.addEventListener('kiwi:sky-turn', () => { turned = performance.now(); });
  const later = () => (root.hasAttribute('data-kiwi-later') ? new Promise((r) => document.addEventListener('kiwi:dashboard-owners-ready', r, { once: true })) : Promise.resolve()).then(() => new Promise((r) => { const f = () => (root.classList.contains('sk-ready') ? (window.requestIdleCallback || setTimeout)(() => { const left = turned + 720 - performance.now(); if (left > 0) setTimeout(f, left); else r(); }, { timeout: 1200 }) : setTimeout(f, 120)); f(); }));
  /* the sample reports arrive with the first use of Rapports: they are asked for, unseen */
  let coming = null; const sample = () => coming || (coming = window.KiwiReportDemo ? Promise.resolve() : (async () => { const hush = (e) => { if (!e.detail.take) e.detail.take = () => {}; }; for (let i = 0; i < 60 && !(window.Kiwi && window.Kiwi.handlers['rp-refresh']); i++) await new Promise((r) => setTimeout(r, 150)); document.addEventListener('kiwi-reports-ask', hush); try { await window.Kiwi.handlers['rp-refresh'](); } catch (_) { coming = null; } finally { document.removeEventListener('kiwi-reports-ask', hush); } })());
  async function read(report, p) {
    if (!real()) { await sample(); return window.KiwiReportDemo ? window.KiwiReportDemo.build({ report, ...p, site: venue(), anchor: venue(), offset: 0, csv: true }, Date.now()) : null; }
    const at = slug(); if (!at || dead.has(at + report)) return null; const q = new URLSearchParams({ merchant: at, site: at, report, limit: '200' }); if (p.from) { q.set('from', p.from); q.set('to', p.to); } else q.set('preset', p.preset);
    const r = await fetch('/api/reports?' + q, { credentials: 'same-origin', headers: { Accept: 'application/json' } }); if (r.status === 403 || r.status === 404) dead.add(at + report); return r.ok ? r.json() : null;
  }
  function ask(report, range) {
    const p = span(range), k = name(report, p), had = kept.get(k); if (had && (had.wait || Date.now() - had.at < KEEP)) return had.wait || Promise.resolve(had.data);
    const wait = later().then(() => read(report, p)).catch(() => null).then((d) => { /* no answer is asked again soon, and never taken for an empty one */ kept.set(k, { at: d ? Date.now() : Date.now() - KEEP + 8e3, data: d || (had && had.data) || (dead.has(slug() + report) ? null : undefined) }); if (kept.size > 24) kept.delete(kept.keys().next().value); return kept.get(k) ? kept.get(k).data : d; }); kept.set(k, { ...had, wait }); return wait;
  }
  const peek = (report, range) => { const h = kept.get(name(report, span(range))); return h ? h.data : undefined; };
  function tickets(a, z) {
    if (!real() && !(window.KiwiVenue.isCustom && window.KiwiVenue.isCustom())) return window.KiwiHomeChannels.rows(a, z);
    let L = []; try { L = window.KiwiSales.list(venue()) || []; } catch (_) {} return L.filter((r) => r && +r.ts >= a && +r.ts < z && +r.amount > 0 && r.kind !== 'refund');
  }
  /* counted with what the big figure is counted with, so the two can be set side by side; looked at again every twenty seconds */
  const was = new Map();
  function before(range, n) {
    const D = R(), I = Dr() && Dr().__internal; if (!D || !I || range !== 'aujourdhui' && range !== 'hier') return null;
    const now = Date.now(), over = range === 'hier', day = over ? D.shiftDay(D.today(), -1) : D.today(), k = [venue(), slug(), day, n].join('|'), had = was.get(k); if (had && now - had.at < 2e4) return had.v;
    const own = real() || !!(window.KiwiVenue.isCustom && window.KiwiVenue.isCustom()), live = own && window.KiwiLive && window.KiwiLive.status && window.KiwiLive.status(); if (live && live.on && live.backfillComplete === false) return null;
    const a = D.dayBounds(day), b = D.dayBounds(D.shiftDay(day, -n)), end = over ? b.to : Math.min(b.to, b.from + now - a.from);
    const v = (own ? I.realMoneyList() : tickets(b.from, end)).reduce((s, r) => s + (+r.ts >= b.from && +r.ts < end ? Math.round((+r.amount || 0) * 100) : 0), 0) / 100;
    if (was.size > 12) was.clear(); was.set(k, { at: now, v }); return v;
  }
  window.KiwiSkyBooks = { before, ask, peek, tickets, real, venue, later, /* whose figures these are: whoever keeps a count keeps this beside it */ shop: () => `${venue()}|${slug()}` };
})();
