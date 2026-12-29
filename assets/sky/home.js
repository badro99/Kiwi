/* Kiwi · the top of the home page under the living sky (owner, 29 Dec 2026).
 *
 * It computes no figure. The amount, the comparison and the hours come from what
 * the shipped renderers just published (KiwiDateRange.home(), event
 * kiwi:home-model); the channels from the same split as the rings
 * (KiwiHomeChannels). The date buttons, « Comparer », the report button and the
 * running-total chart are the shipped controls, moved here, never copied.
 *
 * On only while <html data-sky> is there (dashboard.html, first script). */
(function () {
  'use strict';
  const root = document.documentElement, $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)], calm = matchMedia('(prefers-reduced-motion: reduce)');
  if (!root.hasAttribute('data-sky') || root.classList.contains('kiwi-native')) return;
  const W = {
    fr: { day: 'Ventes du jour', yest: 'Ventes d’hier', more: 'de plus', less: 'de moins', same: 'Autant', vsDay: 'qu’hier à cette heure', vsYest: 'que la veille', vsN: 'que les {n} jours d’avant', vsAny: 'que la période d’avant', h: 'Par heure', d: 'Par jour', m: 'Par mois', w: 'Par semaine', c: 'Cumul', ch: 'Canaux de vente', old: 'avant', yesterday: 'hier', to: 'à', chart: 'Ventes, {t}' },
    en: { day: 'Today’s sales', yest: 'Yesterday’s sales', more: 'more', less: 'less', same: 'Same', vsDay: 'than yesterday at this time', vsYest: 'than the day before', vsN: 'than the {n} days before', vsAny: 'than the period before', h: 'By hour', d: 'By day', m: 'By month', w: 'By week', c: 'Running total', ch: 'Sales channels', old: 'before', yesterday: 'yesterday', to: 'to', chart: 'Sales, {t}' },
    ar: { day: 'مبيعات اليوم', yest: 'مبيعات أمس', more: 'أكثر', less: 'أقل', same: 'نفس المبلغ', vsDay: 'من أمس في نفس الوقت', vsYest: 'من اليوم السابق', vsN: 'من الأيام الـ{n} السابقة', vsAny: 'من الفترة السابقة', h: 'حسب الساعة', d: 'حسب اليوم', m: 'حسب الشهر', w: 'حسب الأسبوع', c: 'المجموع', ch: 'قنوات البيع', old: 'قبلها', yesterday: 'أمس', to: 'إلى', chart: 'المبيعات، {t}' }
  };
  const lang = () => W[root.lang] ? root.lang : 'fr', w = (k) => W[lang()][k];
  const num = (v, d) => { const r = Math.round(v * 100) / 100, dec = d != null ? d : Number.isInteger(r) ? 0 : 2; return (window.KiwiNumber ? window.KiwiNumber.number(r, dec) : r.toLocaleString('fr-FR', { minimumFractionDigits: dec, maximumFractionDigits: dec })).replace(/\u202f/g, '\u00a0'); };
  const unit = () => { const h = model().hero; return (h && h.unit) || 'MAD'; }, model = () => (window.KiwiDateRange && window.KiwiDateRange.home()) || {};
  let top, bars, only = null, mode = 'h', S = null, ready = false, lastSale = null, chKey = '';

  /* ── the big figure: digits roll one by one, the final text is always the exact figure ── */
  function roll(e, txt, o = {}) {
    if (e._t === txt && !o.force) return; if (e.isConnected === false) return; const old = o.force ? null : e._t; e._t = txt; e.setAttribute('aria-label', txt); e.parentElement.style.setProperty('--k', Math.max(4, txt.length));
    if (calm.matches || o.plain || !ready && !o.force) { e.textContent = txt; return; }
    const a = [...(old || '')], b = [...txt], off = b.length - a.length, f = document.createDocumentFragment(), inn = [], out = [];
    b.forEach((c, i) => { const s = document.createElement('span'); s.className = 'sd'; const p = a[i - off]; if (old != null && p === c) s.textContent = c; else { const n = document.createElement('span'); n.textContent = c; s.append(n); inn.push(n); if (p) { const q = document.createElement('span'); q.className = 'so'; q.textContent = p; s.append(q); out.push(q); } } f.append(s); });
    e.replaceChildren(f); /* on the graphics card, like the bars: a page that calculates cannot hold a digit back */
    const up = 'cubic-bezier(.16,1,.3,1)', big = o.force; inn.forEach((n, i) => n.animate([{ transform: `translateY(${big ? 105 : 46}%)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: big ? 1050 : 550, delay: (o.delay || 0) * 1000 + (big ? i * 55 : (inn.length - 1 - i) * 22), easing: up, fill: 'backwards' }));
    out.forEach((q, i) => { q.animate([{ transform: 'none', opacity: 1 }, { transform: 'translateY(-46%)', opacity: 0 }], { duration: 300, delay: (out.length - 1 - i) * 12, easing: 'cubic-bezier(.5,0,.9,.4)', fill: 'both' }).onfinish = () => q.remove(); });
  }

  /* ── the series behind the bars, read from what the home just drew ── */
  const steps = (a, own) => own ? a.map((v, i) => v == null ? null : v - (i ? a[i - 1] || 0 : 0)) : a.slice(1).map((v, i) => v == null ? null : v - (a[i] || 0));
  function series() {
    const m = model(), c = m.chart; if (!c || !c.rev) return null; let a, b = null, labels, names, now = -1, by = 'd', edges = null;
    if (c.hourly) {
      by = 'h'; a = steps(c.rev, c.own); b = c.prev ? steps(c.prev, c.own) : null; const L = c.labels.slice(0, a.length).map((x) => x.replace('h', '')), nx = (i) => c.labels[i + 1] ? c.labels[i + 1].replace('h', '') : String((+L[i] + 1) % 24).padStart(2, '0'); labels = L.map((x) => x + (lang() === 'fr' ? ' h' : ':00')); names = L.map((x, i) => `${x} h ${w('to')} ${nx(i)} h`);
      if (c.range === 'aujourdhui' || a.some((v) => v == null)) { now = c.own ? a.reduce((k, v, i) => v != null ? i : k, 0) : Math.max(0, c.tip - 1); if (!c.own && c.tip < 0) now = a.reduce((k, v, i) => v != null ? i : k, 0); }
      const future = a.map((v) => v == null); a = a.map((v) => Math.max(0, v || 0)); if (b) b = b.map((v) => Math.max(0, v || 0));
      /* quiet hours at both ends are left out, at least twelve hours stay */
      let i0 = 0, i1 = a.length - 1; const quiet = (i) => !(a[i] > 0) && !(b && b[i] > 0) && i !== now; while (i1 - i0 > 11 && quiet(i0)) i0++; while (i1 - i0 > 11 && quiet(i1)) i1--; const cut = (x) => x && x.slice(i0, i1 + 1);
      if (window.KiwiDateRange.bounds) { const f = window.KiwiDateRange.bounds(c.range)[0]; edges = Array.from({ length: i1 - i0 + 2 }, (_, i) => f + (i0 + i) * 36e5); }
      return { by, a: cut(a), b: cut(b), labels: cut(labels), names: cut(names), future: cut(future), now: now < 0 ? -1 : now - i0, edges, value: c.value, prev: c.prevValue, range: c.range, own: c.own, key: c.range + i0 + '-' + i1 };
    }
    a = c.rev.map((v) => +v || 0); b = c.prev ? c.prev.map((v) => +v || 0) : null; names = c.labels.slice(); labels = c.labels.map((x) => String(x).split(' ').slice(0, 1).join('')); const keys = c.dayKeys, loc = { fr: 'fr-FR', en: 'en-GB', ar: 'ar-MA' }[lang()];
    if (keys) { const f = (k, o) => new Intl.DateTimeFormat(loc, { ...o, timeZone: 'UTC' }).format(new Date(k + 'T12:00:00Z')); names = keys.map((k) => f(k, { weekday: 'long', day: 'numeric', month: 'long' })); labels = keys.map((k) => a.length <= 10 ? f(k, { weekday: 'short' }) : f(k, { day: 'numeric' })); if (a.length > 62) { const mo = a.length > 130, G = []; keys.forEach((k, i) => { const id = mo ? k.slice(0, 7) : Math.floor(i / 7), g = G[G.length - 1]; if (!g || g.id !== id) G.push({ id, k, a: a[i], b: b ? b[i] : 0 }); else { g.a += a[i]; if (b) g.b += b[i]; } }); by = mo ? 'm' : 'w'; a = G.map((g) => g.a); b = b ? G.map((g) => g.b) : null; labels = G.map((g) => f(g.k, mo ? { month: 'short' } : { day: 'numeric', month: 'short' })); names = G.map((g) => f(g.k, mo ? { month: 'long', year: 'numeric' } : { day: 'numeric', month: 'long' })); } }
    if (keys && by === 'd' && window.KiwiDateRange.bounds) { const f = window.KiwiDateRange.bounds(c.range)[0]; edges = Array.from({ length: a.length + 1 }, (_, i) => f + i * 864e5); }
    return { by, a, b, labels, names, future: a.map(() => false), now: -1, edges, value: c.value, prev: c.prevValue, range: c.range, own: c.own, key: c.range + a.length };
  }
  /* one channel: same books, same split as the ring of that channel */
  function share(s) {
    const C = window.KiwiHomeChannels.read(), k = C.list.find((x) => x.id === only); if (!k) { only = null; return s; } const r = { ...s, value: k.amount, prev: null, title: k.label };
    if (!s.edges) { const q = C.total ? k.amount / C.total : 0; r.a = s.a.map((v) => v * q); r.b = s.b && C.demo ? s.b.map((v) => v * q) : null; r.prev = C.demo && s.prev ? s.prev * q : null; }
    else { r.a = window.KiwiHomeChannels.slice(only, s.edges); const back = s.by === 'h' ? 864e5 : s.a.length * 864e5, p = window.KiwiHomeChannels.slice(only, s.edges.map((t) => t - back)); r.b = p.some((v) => v > 0) ? p : null; if (r.b) { const end = Math.min(Date.now(), s.edges[s.edges.length - 1]); r.prev = window.KiwiHomeChannels.slice(only, [s.edges[0] - back, end - back])[0]; } }
    return r;
  }

  /* ── words around the figure ── */
  const title = () => S.title || (S.range === 'aujourdhui' ? w('day') : S.range === 'hier' ? w('yest') : (($('[data-dr-label]') || {}).textContent || w('day')).replace(new RegExp('\\s' + new Date().getFullYear() + '$'), ''));
  function versus() {
    const p = $('.sk-pill', top), v = $('.sk-vs', top); if (!(S.prev > 0)) { p.hidden = true; v.textContent = ''; return; } const pct = (S.value / S.prev - 1) * 100, diff = Math.round(S.value - S.prev), n = S.b ? S.b.length : 0; p.hidden = false; p.classList.toggle('dn', pct < 0);
    p.textContent = Math.abs(pct) < .05 ? w('same') : `${num(Math.abs(pct), 1)} % ${pct < 0 ? w('less') : w('more')}`;
    const x = document.createElement('i'), y = document.createElement('b'); y.textContent = `${diff < 0 ? '−' : '+'}${num(Math.abs(diff))} ${unit()}`; v.replaceChildren(x, y);
    x.textContent = `${S.range === 'aujourdhui' ? w('vsDay') : S.range === 'hier' ? w('vsYest') : S.by === 'h' ? w(S.future.some(Boolean) ? 'vsDay' : 'vsYest') : S.by === 'd' && n > 1 ? w('vsN').replace('{n}', num(n)) : w('vsAny')}`; y.hidden = x.scrollWidth > x.clientWidth + 1; /* room for one of the two: the words stay */
  }
  function head(i = -1) {
    const n = $('.sk-num', top), t = $('.sk-t', top);
    if (i < 0) { t.textContent = title(); roll(n, num(S.value), { plain: n._h }); n._h = false; versus(); }
    else { const fut = S.future[i], v = fut && S.b ? S.b[i] : S.a[i]; n._h = true; t.textContent = S.names[i]; roll(n, num(v), { plain: true }); $('.sk-pill', top).hidden = true; $('.sk-vs', top).textContent = S.b ? `${S.range === 'aujourdhui' ? w('yesterday') : w('old')} ${num(S.b[i])} ${unit()}` : ''; }
    $('.sk-u', top).textContent = unit();
  }
  function chips() {
    const C = window.KiwiHomeChannels && window.KiwiHomeChannels.read(), h = $('.sk-ch', top); if (!C || !C.known) { h.hidden = true; return; } h.hidden = false; const L = C.list.filter((c) => c.amount > 0 || C.list.length < 5), key = lang() + L.map((c) => c.id + c.label).join();
    if (key !== chKey) { chKey = key; h.setAttribute('aria-label', w('ch')); h.replaceChildren(...L.map((c) => { const b = document.createElement('button'); b.type = 'button'; b.dataset.sk = c.id; b.setAttribute('aria-pressed', c.id === only); const s = document.createElement('span'); s.textContent = c.label; b.append(s, document.createElement('b')); return b; })); }
    L.forEach((c) => { const b = $(`[data-sk="${c.id}"] b`, h), t = num(c.amount, 0); if (b && b.textContent !== t) b.textContent = t; });
  }
  function modes() { const h = $('.sk-mode', top); $('[data-m=h]', h).textContent = w(S ? S.by : 'h'); $('[data-m=c]', h).textContent = w('c'); const q = $('[data-rev-compare-btn]', top); if (q) q.classList.toggle('on', q.getAttribute('aria-pressed') === 'true'); }
  const comparing = () => { const q = $('[data-rev-compare-btn]', top); return !q || q.getAttribute('aria-pressed') === 'true'; };

  /* ── one pass, at most once per picture ── */
  let due = 0, opt = {}; const paint = (o = {}) => { Object.assign(opt, o); if (!due) due = requestAnimationFrame(() => { due = 0; const x = opt; opt = {}; run(x); }); };
  function run(o) {
    const s = series(); if (!s || !top) return; const was = S && S.key; S = only ? share(s) : s; chips(); modes(); if (bars.hot < 0) head();
    bars.draw({ a: S.a, b: comparing() ? S.b : null, labels: S.labels, now: S.now }, { ...o, replay: o.replay || was != null && was !== S.key }); $('.sk-plot', top).setAttribute('aria-label', w('chart').replace('{t}', title()) + ' : ' + num(S.value) + ' ' + unit()); hello(); place();
  }
  /* top bar: the greeting and the date, then the day's figure once the sheet has covered the big one */
  /* the shop card of the menu speaks like the rest: no capitals, one line */
  function card() { const n = $('.sidebar .loc-switch .badge span'), m = $('.sidebar .loc-switch .meta'), t = n && n.textContent.trim(); if (t && /\p{Lu}{2}/u.test(t) && t === t.toUpperCase()) n.textContent = t[0] + t.slice(1).toLowerCase(); if (m && !m.children.length && m.textContent.includes(' · ')) m.textContent = m.textContent.split(' · ')[0]; }
  function hello() { card(); const h = $('.sk-hi'), g = $('.greet-text'); if (!h) return; const t = g ? g.textContent.replace(/[,،\s]+$/, '') : '', d = new Intl.DateTimeFormat({ fr: 'fr-FR', en: 'en-GB', ar: 'ar-MA' }[lang()], { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date()), v = S ? num(S.value) + ' ' + unit() : ''; [h.children[0], h.children[1], h.children[2]].forEach((e, i) => { const x = [t, d[0].toUpperCase() + d.slice(1), v][i]; if (e.textContent !== x) e.textContent = x; }); }
  function place() {
    if (!S || !window.KiwiSky.mounted || !root.classList.contains('sk-ready')) return; const c = $('.sk-ch', top).getBoundingClientRect(), p = $('.sk-plot', top).getBoundingClientRect(), t = S.now >= 0 && bars.tip(S.now), x = t ? t[0] : p.left + p.width * .82, d = new Date(), side = $('.sidebar').getBoundingClientRect(), wide = innerWidth > 900, y = c.height ? c.top + c.height / 2 : p.top;
    if (scrollY < 40 && root.dataset.sky === 'home') place.line = y / innerHeight; window.KiwiSky.show(place.at != null ? place.at : d.getHours() * 60 + d.getMinutes(), { sun: root.dir === 'rtl' ? x / innerWidth : x / innerWidth, line: place.line || .45, left: wide && root.dir !== 'rtl' ? side.right / innerWidth : 0 });
  }

  /* ── a real sale: the first line of the live feed is new ── */
  function sale() { const f = model().feed, r = f && f.rows && f.rows[0], k = r && r.time + r.amount + r.who; if (k && lastSale && k !== lastSale && ready && S && S.now >= 0 && scrollY < 300 && root.dataset.sky === 'home') { const t = bars.tip(S.now); if (t) window.KiwiSky.ripple(t[0], t[1], 1.3); } lastSale = k || lastSale; }

  function build() {
    const std = $('#kw-main .dash-standard'), ctl = $('.dr-control'), rep = $('.vexel-report-btn'), svg = $('[data-rev-svg]'), cmp = $('[data-rev-compare-btn]'); if (!std || !ctl || !svg || !window.KiwiDateRange || !window.gsap || !window.KiwiSky || !window.KiwiHomeChannels) return false;
    window.KiwiSky.ground();
    top = document.createElement('section'); top.className = 'sk-top';
    top.innerHTML = '<div class="sk-r sk-r1 dash-date-range"><h2 class="sk-t"></h2><p class="sk-w"><em class="sk-pill" hidden></em><span class="sk-vs"></span></p><span class="sk-sp"></span></div><p class="sk-big"><span class="sk-num"></span><i class="sk-u"></i></p><div class="sk-r sk-r2"><div class="sk-ch" role="group" hidden></div><span class="sk-sp"></span><div class="sk-mode" data-lens-demo role="group"><button type="button" data-lens-item data-m="h" class="on" aria-pressed="true"></button><button type="button" data-lens-item data-m="c" aria-pressed="false"></button></div></div><div class="sk-plot" role="img"><div class="sk-bars"></div></div>';
    $('.sk-r1', top).append(ctl); if (rep) $('.sk-r1', top).append(rep); if (cmp) $('.sk-mode', top).before(cmp); $('.sk-plot', top).append(svg);
    const rule = document.createElement('div'); rule.className = 'sk-rule'; rule.setAttribute('aria-hidden', 'true'); std.prepend(top, rule); bars = window.KiwiSkyBars($('.sk-bars', top), rule, (i) => { if (S) head(i); });
    const hi = document.createElement('p'), bc = $('.topbar .breadcrumb'); hi.className = 'sk-hi'; hi.innerHTML = '<b></b><span></span><b class="sk-mini"></b>'; if (bc) bc.before(hi);
    /* the comparison is part of this page: on, unless the owner ever chose otherwise */
    try { if (localStorage.getItem('kiwiRevCompare') == null) window.KiwiDateRange.setShowComparison(true); } catch (_) {}
    calendar(ctl);
    top.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return; const r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
      if (b.dataset.sk) { only = only === b.dataset.sk ? null : b.dataset.sk; $$('[data-sk]', top).forEach((q) => q.setAttribute('aria-pressed', q.dataset.sk === only)); window.KiwiSky.ripple(x, y, .9); const p = $('.sk-bars', top).getBoundingClientRect(); paint({ wave: Math.max(1, Math.round((x - p.left) / p.width * (S ? S.a.length : 1))) }); }
      if (b.dataset.m && b.dataset.m !== mode) { mode = b.dataset.m; $$('[data-m]', top).forEach((q) => { q.classList.toggle('on', q === b); q.setAttribute('aria-pressed', q === b); }); if (mode === 'c' && only) { only = null; $$('[data-sk]', top).forEach((q) => q.setAttribute('aria-pressed', 'false')); } swap(); }
      if (b === cmp) setTimeout(() => paint(), 0);
    });
    /* moving along the running total: the big figure follows the shipped read-out */
    svg.addEventListener('pointermove', () => { if (mode === 'c') requestAnimationFrame(() => { const v = $('[data-rev-hero-val]'), t = $('.rev-tip text', svg); if (v && svg.classList.contains('is-hover')) { const n = $('.sk-num', top); n._h = true; roll(n, v.textContent.replace(/[^\d.,\s\u00a0\u202f-]/g, '').trim().replace(/\u202f/g, '\u00a0'), { plain: true }); if (t) $('.sk-t', top).textContent = t.textContent; } }); });
    svg.addEventListener('pointerleave', () => { if (S) head(); });
    addEventListener('kiwi:home-model', () => { sale(); paint(); }); addEventListener('kiwi:langchange', () => { chKey = ''; paint(); }); document.addEventListener('kiwi:history-ready', () => paint());
    new MutationObserver(() => { place(); }).observe(root, { attributes: true, attributeFilter: ['data-theme'] }); let rs = 0; addEventListener('resize', () => { clearTimeout(rs); rs = setTimeout(() => { bars.resize(); place(); }, 120); }); setInterval(place, 60000);
    return true;
  }
  function swap() {
    const b = $('.sk-bars', top), v = $('[data-rev-svg]', top), g = window.gsap, c = mode === 'c'; top.dataset.mode = mode; if (calm.matches) return;
    if (c) { bars.drop(); g.fromTo(v, { clipPath: 'inset(0% 100% 0% 0%)', opacity: 1 }, { clipPath: 'inset(0% 0% 0% 0%)', duration: .9, delay: .12, ease: 'power2.inOut', clearProps: 'clipPath' }); } else { g.to(v, { opacity: 0, duration: .2 }); bars.rise(); } b.style.pointerEvents = c ? 'none' : '';
  }

  /* ── the opening: waits until the page has finished its heavy work, then plays in one go ── */
  function quiet(done) { let last = performance.now(), good = 0; const t0 = last, f = (t) => { good = t - last < 24 ? good + 1 : 0; last = t; if (good >= 3 || t - t0 > 1200) done(); else requestAnimationFrame(f); }; requestAnimationFrame(f); }
  function intro() {
    ready = true; root.classList.add('sk-ready'); const g = window.gsap, n = $('.sk-num', top); if (calm.matches || !S) { paint(); return; } roll(n, n._t || num(S.value), { force: true, delay: .1 }); bars.draw({ a: S.a, b: comparing() ? S.b : null, labels: S.labels, now: S.now }, { replay: true, delay: .22 });
    g.fromTo($$('.sk-r1>*,.sk-u,.sk-ch>button,.sk-r2>:not(.sk-ch)', top).filter((e) => e.offsetWidth), { y: 14, opacity: 0 }, { y: 0, opacity: 1, duration: .7, stagger: .028, delay: .16, ease: 'expo.out', clearProps: 'transform,opacity' });
    if (innerWidth > 860) g.fromTo('.sidebar', { x: root.dir === 'rtl' ? 60 : -60, opacity: 0 }, { x: 0, opacity: 1, duration: .8, ease: 'expo.out', clearProps: 'transform,opacity' }); g.fromTo('.topbar-inner', { y: -28, opacity: 0 }, { y: 0, opacity: 1, duration: .7, delay: .08, ease: 'expo.out', clearProps: 'transform,opacity' });
    g.fromTo($$('.ns-figs>*'), { y: 34, opacity: 0 }, { y: 0, opacity: 1, duration: .9, stagger: .05, delay: .4, ease: 'expo.out', clearProps: 'transform,opacity' });
  }
  /* the calendar opens from its button, above the sheet: inside the sky it would slide under it */
  function calendar(c) {
    const watch = new MutationObserver((m) => m.forEach((x) => x.addedNodes.forEach((p) => {
      if (!p.classList || !p.classList.contains('dr-popover') || p.classList.contains('sk-cal')) return; if (p.classList.contains('dr-sheet')) { p.classList.add('sk-cal'); return; } const b = (calendar.by || $('.dr-pill-custom', c)).getBoundingClientRect(), rtl = root.dir === 'rtl', g = window.gsap; p.classList.add('sk-cal'); document.body.append(p); const w = p.offsetWidth, h = p.offsetHeight, left = rtl ? b.right - w > 12 : b.left + w < innerWidth - 12, x0 = Math.max(12, Math.min(innerWidth - w - 12, left ? (rtl ? b.right - w : b.left) : rtl ? b.left : b.right - w)), y0 = Math.max(12, Math.min(innerHeight - h - 12, b.bottom + 10));
      p.style.left = x0 + 'px'; p.style.top = y0 + 'px'; calendar.by = null; window.KiwiSky.ripple(b.left + b.width / 2, b.top + b.height / 2, .7); if (calm.matches) return; const ox = b.left + b.width / 2 - x0;
      g.fromTo(p, { scale: .86, opacity: 0, transformOrigin: `${ox}px -14px` }, { scale: 1, opacity: 1, duration: .62, ease: 'elastic.out(1,.8)', clearProps: 'transform' }); g.fromTo($$('.drp-head,.drp-preset,.drp-month,.drp-foot', p), { y: 16, opacity: 0 }, { y: 0, opacity: 1, duration: .5, stagger: .025, delay: .06, ease: 'expo.out', clearProps: 'transform,opacity' });
    }))); watch.observe(c, { childList: true }); if (!calendar.on) { calendar.on = true; watch.observe(document.body, { childList: true }); }
  }
  function start() {
    let tries = 0; const go = () => { if (build()) { root.classList.add('sk-on'); run({ instant: true }); window.KiwiSkyHome.up = true; dispatchEvent(new Event('kiwi:sky-up')); window.KiwiSkyDoor ? window.KiwiSkyDoor.then(() => quiet(intro)) : quiet(intro); } else if (tries++ < 200) setTimeout(go, 50); }; go();
  }
  window.KiwiSkyHome = {
    /* an amount as it is written, back to a number: in English the comma parts the thousands */
    val: (t) => { const s = String(t).replace(/[^\d,.-]/g, ''); return parseFloat(root.lang === 'en' ? s.replace(/,/g, '') : s.replace(',', '.')) || 0; },
    up: false, roll, num, unit, calendar: (b, own) => { calendar.by = b; const c = own ? own() : $('.sk-top .dr-control'); if (own) calendar(c); $('.dr-pill-custom', c).click(); }, get bars() { return bars; }, get data() { return S; }, paint, place, setHour: (m) => { place.at = m; place(); }, again: () => { if (S) { const n = $('.sk-num', top); roll(n, num(S.value), { force: true }); bars.rise(); } } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else start();
})();
