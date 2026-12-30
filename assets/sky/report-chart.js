/* Kiwi · Rapports, the sales of the period hour by hour, day by day, under the living sky (owner, 29 Dec 2026:
 * « I wanna keep these, but build them from scratch so they fit the new stuff »).
 *
 * The same living graph as the home page (assets/sky/graph.js, graph-draw.js), standing on the white sheet: the day
 * in the sky's colour, the day before at the same hour in grey behind it, the tickets as one fine line. Above it a
 * line of figures: at rest the best hour, under the hand the hour that is pointed at, their sum when several are
 * held. The legend is made of the switches themselves. A day opens into its own hours, and closes again.
 *
 * It works nothing out but sums and shares of what the report already holds (KiwiSkyPages.reports hands it over).
 * One drawing for the page: it is carried from one report to the next, so the bars become the new ones. */
window.KiwiSkyReportChart = (function () {
  'use strict';
  const root = document.documentElement, $ = (s, r) => r.querySelector(s), Hm = () => window.KiwiSkyHome, V = () => window.KiwiReportViews;
  const W = {
    fr: { peak: 'Heure de pointe, {t}', bestd: 'Meilleur jour, {t}', bestw: 'Meilleure semaine, {t}', bestm: 'Meilleur mois, {t}', h: '{a} h à {b} h', n: 'Tickets', per: 'Par ticket', part: 'Part de la période', prevH: 'Le jour d’avant', prev: 'La période d’avant', prevD: 'Avant, {t}', day: 'Journée', now: 'Période', to: '{a} au {b}', nh: '{n} heures', nd: '{n} jours', nw: '{n} semaines', nm: '{n} mois', back: 'Retour', chart: 'Ventes nettes, {t}', soon: 'À venir', show: 'Afficher ou masquer' },
    en: { peak: 'Peak hour, {t}', bestd: 'Best day, {t}', bestw: 'Best week, {t}', bestm: 'Best month, {t}', h: '{a}:00 to {b}:00', n: 'Tickets', per: 'Per ticket', part: 'Share of the period', prevH: 'The day before', prev: 'The period before', prevD: 'Before, {t}', day: 'Day', now: 'Period', to: '{a} to {b}', nh: '{n} hours', nd: '{n} days', nw: '{n} weeks', nm: '{n} months', back: 'Back', chart: 'Net sales, {t}', soon: 'To come', show: 'Show or hide' },
    ar: { peak: 'ساعة الذروة، {t}', bestd: 'أفضل يوم، {t}', bestw: 'أفضل أسبوع، {t}', bestm: 'أفضل شهر، {t}', h: '{a}:00 إلى {b}:00', n: 'التذاكر', per: 'لكل تذكرة', part: 'الحصة من الفترة', prevH: 'اليوم السابق', prev: 'الفترة السابقة', prevD: 'قبلها، {t}', day: 'اليوم', now: 'الفترة', to: '{a} إلى {b}', nh: '{n} ساعات', nd: '{n} أيام', nw: '{n} أسابيع', nm: '{n} أشهر', back: 'رجوع', chart: 'المبيعات الصافية، {t}', soon: 'لم تأت بعد', show: 'إظهار أو إخفاء' }
  };
  const lang = () => (W[root.lang] ? root.lang : 'fr'), w = (k, o) => W[lang()][k].replace(/\{(\w+)\}/g, (_, x) => o[x]), sum = (L, i, j) => L.slice(i, j + 1).reduce((n, v) => n + (v || 0), 0), num = (v, d) => Hm().num(v, d), cap = (t) => t[0].toUpperCase() + t.slice(1);
  const back = (k, n) => new Date(Date.parse(k + 'T12:00:00Z') - n * 864e5).toISOString().slice(0, 10), day = (k, o) => V().dayTxt(k, o), month = (k, o) => new Date(k + 'T12:00:00Z').toLocaleDateString(lang() === 'en' ? 'en-GB' : lang() === 'ar' ? 'ar-MA-u-nu-latn' : 'fr-FR', { ...o, timeZone: 'UTC' }), full = (k) => day(k, { weekday: 'long', day: 'numeric', month: 'long' }), short = (k) => day(k, { weekday: 'short', day: 'numeric', month: 'short' }), twixt = (a, b) => w('to', { a: day(a, a.slice(0, 7) === b.slice(0, 7) ? { day: 'numeric' } : { day: 'numeric', month: 'short' }), b: day(b, { day: 'numeric', month: 'short' }) });
  let el = null, G = null, S = null, M = null, plate = null, fresh = true, seen = false, id = '', due = 0; const trail = [], on = { b: true, c: true };

  /* ── the period as the graph reads it: hours, then days, weeks or months so that each bar can be read ── */
  function series(d) {
    if (d.hourly) {
      const H = d.hourly, any = (x) => x.net || x.prevNet || x.tickets, a = Math.max(0, H.findIndex(any)), z = H.length - 1 - Math.max(0, [...H].reverse().findIndex(any)), L = H.slice(a, z + 1); if (!H.some(any)) return null;
      const now = d.hoursSoFar ? d.hoursSoFar - 1 - a : -1, C = L.map((x) => x.tickets || 0); return { by: 'h', live: now >= 0 && now < L.length ? now : -1, a: L.map((x) => Math.max(0, x.net) / 100), raw: L.map((x) => x.net / 100), b: L.some((x) => x.prevNet) ? L.map((x) => Math.max(0, x.prevNet || 0) / 100) : null, c: C.some(Boolean) ? C : null, hours: L.map((x) => x.hour), labels: L.map((x) => x.hour + (lang() === 'fr' ? 'h' : '')) };
    }
    const n = d.series.length, by = n <= 31 ? 'd' : n <= 100 ? 'w' : 'm', m = new Map(); if (!d.series.some((x) => x.net || x.prevNet)) return null;
    d.series.forEach((x, i) => { const k = by === 'd' ? i : by === 'w' ? Math.floor(i / 7) : x.day.slice(0, 7), q = m.get(k) || { v: 0, w: 0, a: x.day, z: x.day, p: x.prevDay }; q.v += x.net; q.w += x.prevNet || 0; q.z = x.day; m.set(k, q); }); const L = [...m.values()];
    return { by, live: -1, a: L.map((x) => Math.max(0, x.v) / 100), raw: L.map((x) => x.v / 100), b: L.some((x) => x.w) ? L.map((x) => Math.max(0, x.w) / 100) : null, c: null, days: L.map((x) => [x.a, x.z]), before: L.map((x) => x.p), all: L.reduce((s, x) => s + x.v, 0) / 100, labels: L.map((x) => (by === 'm' ? month(x.a, { month: 'short' }) : by === 'w' ? day(x.a, { day: 'numeric', month: 'numeric' }) : n > 10 ? String(+x.a.slice(8)) : day(x.a, { weekday: 'short', day: 'numeric' }))) };
  }

  /* ── the line of figures ── */
  const hours = (i, j) => w('h', { a: S.hours[i], b: (S.hours[j] + 1) % 24 }).replace(/ /g, '\u00a0'), named = (i, j) => (S.by === 'h' ? hours(i, j) : S.by === 'm' && i === j ? month(S.days[i][0], { month: 'long', year: 'numeric' }) : i === j && S.by === 'd' ? full(S.days[i][0]) : twixt(S.days[i][0], S.days[j][1]));
  function read(r) {
    if (!S) return; const best = S.a.indexOf(Math.max(...S.a)), i = r ? r.i : best, j = r ? r.j : best, late = S.live >= 0 && i > S.live, v = sum(S.raw, i, j), p = S.b ? sum(S.b, i, j) : null, still = { plain: !!r || el._hand }, dash = '–', u = Hm().unit();
    const name = named(i, j), cells = [[r ? name : w(S.by === 'h' ? 'peak' : 'best' + S.by, { t: name }), late ? dash : num(Math.round(v)), late ? '' : u, late ? w('soon') : '']];
    if (S.by === 'h') { const t = S.c ? sum(S.c, i, j) : 0; if (S.c) cells.push([w('n'), late ? dash : num(t), '', ''], [w('per'), t && !late ? num(Math.round(v / t)) : dash, t && !late ? u : '', '']); } else cells.push([w('part'), S.all > 0 ? num(Math.max(0, v) / S.all * 100, v / S.all < .1 ? 1 : 0) : dash, S.all > 0 ? '%' : '', '']);
    if (S.b) { const pct = p > 0 && !late ? (v / p - 1) * 100 : null; cells.push([S.by === 'h' ? w('prevH') : S.by === 'd' && i === j && S.before[i] ? w('prevD', { t: short(S.before[i]) }) : w('prev'), p > 0 ? num(Math.round(p)) : dash, p > 0 ? u : '', pct == null ? '' : `${pct < 0 ? '−' : '+'}${num(Math.abs(pct), Math.abs(pct) < 10 ? 1 : 0)} %`, pct == null ? '' : pct < 0 ? 'dn' : 'up']); }
    el._hand = !!r; const box = $('.rg-now', el); while (box.children.length > cells.length) box.lastChild.remove(); while (box.children.length < cells.length) { const c = document.createElement('div'); c.innerHTML = '<span></span><p><b></b><i></i><em></em></p>'; box.append(c); }
    cells.forEach(([l, f, unit, note, way], k) => { const c = box.children[k], n = $('b', c), e = $('em', c); $('span', c).textContent = cap(l); Hm().roll(n, f, still); $('i', c).textContent = unit; e.textContent = note; e.className = way || ''; }); el.dataset.n = cells.length;
  }
  const word = ({ i, j }) => (i !== j ? w('n' + S.by, { n: j - i + 1 }) : S.by === 'h' ? (lang() === 'fr' ? S.hours[i] + ' h' : S.hours[i] + ':00') : S.by === 'd' ? short(S.days[i][0]) : named(i, j));

  /* ── into a day, and back out ── */
  const can = (i) => !!(S && S.days && S.a[i] > 0), act = () => window.Kiwi.handlers;
  function pick(a, z) { const t = (M.d.period || {}).today; if (a === z && a === t) act()['rp-range'](null, 'aujourdhui'); else if (a === z && t && a === back(t, 1)) act()['rp-range'](null, 'hier'); else window.KiwiDateRange.commitCustomRange(new Date(a + 'T12:00:00'), new Date(z + 'T12:00:00')); }
  function inside(i) { const x = { per: M.preset, days: [S.days[0][0], S.days[S.days.length - 1][1]], i }; x.h = G.into(i); trail.push(x); plate = { i, t: x.h, at: performance.now() }; const [a, z] = S.days[i]; setTimeout(() => pick(a, z), 60); }
  function outside() { const x = trail.pop(); if (!x) return; G.shut(x.h); plate = { i: x.i, t: x.h, join: true, at: performance.now() }; setTimeout(() => { if (x.per === 'personnalise') pick(...x.days); else act()['rp-range'](null, x.per); }, 60); }

  function build() {
    el = document.createElement('div'); el.className = 'rg'; el.innerHTML = '<div class="rg-top"><button type="button" class="sk-back" hidden><svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="M560-240 320-480l240-240 56 56-184 184 184 184-56 56Z"/></svg></button><div class="rg-now" aria-live="polite"></div></div><div class="sk-plot rg-plot" role="slider"></div><div class="rg-rule" aria-hidden="true"></div><div class="rg-key"></div>';
    G = window.KiwiSkyGraph($('.rg-plot', el), $('.rg-rule', el), { read, open: inside, can, word });
    el.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; if (b.matches('.sk-back')) outside(); else if (b.dataset.g) { on[b.dataset.g] = !on[b.dataset.g]; b.setAttribute('aria-pressed', on[b.dataset.g]); paint(); } });
    /* it rises when it is seen, not before; and it follows the width of the page */
    new IntersectionObserver((L) => { if (L[L.length - 1].isIntersecting && S && !seen) { seen = true; paint({ rise: true, delay: 60 }); } }, { threshold: .3 }).observe($('.rg-plot', el));
    let wide = 0; new ResizeObserver((L) => { const x = Math.round(L[0].contentRect.width); if (!x || x === wide) return; const was = wide; wide = x; if (was && seen) { clearTimeout(due); due = setTimeout(() => G.resize(), 90); } }).observe($('.rg-plot', el));
  }
  const keys = () => { const h = S.by === 'h', L = [['', w(h ? 'day' : 'now')]]; if (S.b) L.push(['b', w(h ? 'prevH' : 'prev')]); if (S.c) L.push(['c', w('n')]); $('.rg-key', el).innerHTML = L.map(([k, t]) => (k ? `<button type="button" class="rg-k" data-g="${k}" aria-pressed="${on[k]}" title="${w('show')}"><i class="${k}"></i>${t}</button>` : `<span class="rg-k"><i></i>${t}</span>`)).join(''); };
  function paint(o = {}) { if (!S || !seen) return; G.draw({ a: S.a, b: on.b ? S.b : null, c: on.c ? S.c : null, keys: S.days ? S.days.map((d) => S.by + d[0]) : S.hours.map((x) => 'h' + x), mode: 'd', now: S.live, labels: S.labels, cap: 58, flat: true, tip: (i) => num(Math.round(S.raw[i])) + ' ' + Hm().unit() }, o); }

  return {
    /* a new visit of the page: it will rise again */
    again() { fresh = true; trail.length = 0; plate = null; },
    /* the place kept in the report becomes the drawing, and the drawing the new period */
    put(hole, m) {
      const s = series(m.d); if (!s) { hole.remove(); trail.length = 0; plate = null; return null; } if (!el) build(); hole.replaceWith(el); M = m; const p = m.d.period || {}, k = [m.report, m.site, p.fromDay, p.toDay, lang()].join(), moved = id !== k; if (moved && !plate) trail.length = 0; id = k; S = s; el.dataset.by = s.by;
      const b = $('.sk-back', el); b.hidden = !trail.length; b.setAttribute('aria-label', w('back')); $('.rg-plot', el).setAttribute('aria-label', w('chart', { t: V().rangeTxt ? V().rangeTxt(p) : '' })); keys(); if (fresh) { fresh = false; seen = false; } if (moved || G.hot < 0 && !G.sel) read(null);
      if (plate && !moved) return el; const go = plate, wait = go ? Math.max(0, go.at + 360 - performance.now()) : 0; plate = null; if (wait) setTimeout(() => paint({ plate: go }), wait); else paint(go ? { plate: go } : { turn: moved }); return el;
    },
    get graph() { return G; }, get data() { return S; }, get trail() { return trail.length; }
  };
})();
