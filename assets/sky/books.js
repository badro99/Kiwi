/* Kiwi · the shop's reports, for a page that needs one figure of them (the home page's kitchen time, what does not sell).
 * ask(report, period)  : a promise of what /api/reports answers, kept for a minute; null when this person may not read it
 * peek(report, period) : the same, if it is already here
 * tickets(from, to)    : the sales of the shop on screen between two moments, as the till wrote them
 * before(period, n)    : what the shop had made n days before today (or yesterday), by the same minute; null while its past is still arriving
 * way(what)            : '' when the shop's own copy of it is here, 'read' while it is on its way, 'off' when it cannot come. A device
 *                        that has never seen the shop knows nothing of it yet: that is not an empty shop. « kiwi:arrived » says when it came
 * way.say(what)        : the words for it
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
  const W = {
    fr: { stock: 'Lecture de votre stock…', menu: 'Lecture de votre menu…', clients: 'Lecture de votre carnet…', floorplan: 'Lecture de votre plan…', reservations: 'Lecture de vos réservations…', sales: 'Lecture de vos ventes…', team: 'Lecture de votre équipe…', off: 'Pas de connexion', late: 'La réponse tarde à venir', s: 'Rien n’a encore été lu sur cet appareil. Tout s’affichera dès que la connexion le permet.' },
    en: { stock: 'Reading your stock…', menu: 'Reading your menu…', clients: 'Reading your customers…', floorplan: 'Reading your floor plan…', reservations: 'Reading your bookings…', sales: 'Reading your sales…', team: 'Reading your team…', off: 'No connection', late: 'The answer is slow to come', s: 'Nothing has been read on this device yet. Everything will show as soon as the connection allows it.' },
    ar: { stock: 'جارٍ قراءة مخزونك…', menu: 'جارٍ قراءة قائمتك…', clients: 'جارٍ قراءة دفتر زبنائك…', floorplan: 'جارٍ قراءة مخطط قاعتك…', reservations: 'جارٍ قراءة حجوزاتك…', sales: 'جارٍ قراءة مبيعاتك…', team: 'جارٍ قراءة فريقك…', off: 'لا يوجد اتصال', late: 'الجواب يتأخر', s: 'لم يُقرأ شيء بعد على هذا الجهاز. سيظهر كل شيء حالما يسمح الاتصال بذلك.' },
  };
  /* asked once; again a little later when no answer came */
  const asked = new Map(), once = (k, ask) => { if (!asked.has(k)) { asked.set(k, false); ask(() => asked.set(k, true), () => setTimeout(() => asked.delete(k), 2500)); } return asked.get(k); };
  /* true: read; false: not yet; null: nothing is asked of the server here */
  const HAS = {
    sales: () => { const L = window.KiwiLive, s = L && L.status(); return !s || !s.on ? null : !!s.backfillComplete; },
    /* the menu's own reading says nothing of itself: when it looks empty, the server is asked whether it is */
    menu: (k) => window.KiwiMenuStore && window.KiwiMenuStore.items().length > 0 || once(k, (yes, no) => fetch('/api/menu?mine=1&merchant=' + encodeURIComponent(slug()), { credentials: 'same-origin', headers: { Accept: 'application/json' } }).then((r) => (r.ok ? r.json() : null)).then((j) => { if (!j || j.error || j.unreachable) no(); else if (!((j.menu || {}).items || []).length) yes(); }).catch(no)),
    clients: (k) => { const C = window.KiwiClients; return C && C.syncable() ? C.count() > 0 || once(k, (yes, no) => C.pull((_, e) => (e ? no() : yes()))) : null; },
  }, doc = (f) => { const C = window.KiwiCloudDoc, L = C && C.status ? C.status().filter((x) => x.feature === f && x.enabled) : []; return L.length ? L.some((x) => x.read) : null; };
  const known = new Set(), since = new Map(); let look = 0;
  /* it is there: said to everybody, whoever noticed it first. The one who asks a moment before the others used to keep it to itself, and the home of a new shop read its sales for ever */
  const tell = (what) => setTimeout(() => document.dispatchEvent(new CustomEvent('kiwi:arrived', { bubbles: true, detail: { what } })), 0);
  function way(what) {
    if (!real()) return ''; const k = slug() + '|' + what; if (known.has(k)) return ''; const s = since.get(k) || { what, t: performance.now() }; let has = null; try { has = venue() === 'own' /* a stand-in: the shop has not said its name yet */ ? false : HAS[what] ? HAS[what](k) : doc(what); } catch (_) {}
    /* its copy is asked for a moment after the page: until then it is not known to be missing */ if (has == null && !HAS[what]) { if (performance.now() - s.t < 3e3) has = false; else known.add(k); }
    if (has !== false) { if (has) known.add(k); if (since.delete(k)) tell(what); return ''; }
    since.set(k, s); s.is = navigator.onLine === false || performance.now() - s.t > 12e3 ? 'off' : 'read';
    if (!look) look = setInterval(() => { [...since].forEach(([k1, x]) => { const is = x.is, moved = !k1.startsWith(slug() + '|'); /* the shop itself is known a moment later: whoever waits asks again, of that one */ if (moved) { since.delete(k1); tell(x.what); } else if (way(x.what) !== is && since.has(k1)) tell(x.what); }); if (!since.size) look = clearInterval(look) || 0; }, 250);
    return s.is;
  }
  way.say = (what) => { const w = W[root.lang] || W.fr; return way(what) === 'off' ? { t: navigator.onLine === false ? w.off : w.late, s: w.s } : { t: w[what], s: '' }; };
  window.KiwiSkyBooks = { before, way, ask, peek, tickets, real, venue, later, /* whose figures these are: whoever keeps a count keeps this beside it */ shop: () => `${venue()}|${slug()}` };
})();
