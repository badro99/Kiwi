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
    fr: { day: 'Ventes du jour', yest: 'Ventes d’hier', more: 'de plus', less: 'de moins', same: 'Autant', vsDay: 'qu’hier à cette heure', vsYest: 'que la veille', vsN: 'que les {n} jours d’avant', vsAny: 'que la période d’avant', h: 'Par heure', d: 'Par jour', m: 'Par mois', w: 'Par semaine', c: 'Cumul', ch: 'Canaux de vente', old: 'avant', yesterday: 'hier', to: 'à', chart: 'Ventes, {t}', at: 'Au {d}', atH: 'À {h} h', span: 'Du {a} au {b}', spanH: 'De {a} h à {b} h', nD: '{n} jours', nH: '{n} heures', nW: '{n} semaines', nM: '{n} mois', than: 'que {d}', thanY: 'qu’hier', thanS: 'que du {a} au {b}', thanP: 'qu’au {d}', vsAtH: 'que la veille à cette heure', live: 'En cours', hitD: ', atteint le {d}', hitH: ', atteint à {h} h', pace: 'Au rythme d’hier', goal: 'Objectif {v}', back: 'Retour, {d}', wk: 'que {d} dernier à cette heure', wkY: 'que {d} dernier', wkS: 'Autant que {d} dernier à cette heure', wkYS: 'Autant que {d} dernier' },
    en: { day: 'Today’s sales', yest: 'Yesterday’s sales', more: 'more', less: 'less', same: 'Same', vsDay: 'than yesterday at this time', vsYest: 'than the day before', vsN: 'than the {n} days before', vsAny: 'than the period before', h: 'By hour', d: 'By day', m: 'By month', w: 'By week', c: 'Running total', ch: 'Sales channels', old: 'before', yesterday: 'yesterday', to: 'to', chart: 'Sales, {t}', at: 'Up to {d}', atH: 'Up to {h}:00', span: '{a} to {b}', spanH: '{a}:00 to {b}:00', nD: '{n} days', nH: '{n} hours', nW: '{n} weeks', nM: '{n} months', than: 'than {d}', thanY: 'than yesterday', thanS: 'than {a} to {b}', thanP: 'than by {d}', vsAtH: 'than the day before at this time', live: 'Under way', hitD: ', reached on {d}', hitH: ', reached at {h}:00', pace: 'At yesterday’s pace', goal: 'Goal {v}', back: 'Back, {d}', wk: 'than last {d} at this time', wkY: 'than last {d}', wkS: 'The same as last {d} at this time', wkYS: 'The same as last {d}' },
    ar: { day: 'مبيعات اليوم', yest: 'مبيعات أمس', more: 'أكثر', less: 'أقل', same: 'نفس المبلغ', vsDay: 'من أمس في نفس الوقت', vsYest: 'من اليوم السابق', vsN: 'من الأيام الـ{n} السابقة', vsAny: 'من الفترة السابقة', h: 'حسب الساعة', d: 'حسب اليوم', m: 'حسب الشهر', w: 'حسب الأسبوع', c: 'المجموع', ch: 'قنوات البيع', old: 'قبلها', yesterday: 'أمس', to: 'إلى', chart: 'المبيعات، {t}', at: 'حتى {d}', atH: 'حتى {h}:00', span: 'من {a} إلى {b}', spanH: 'من {a}:00 إلى {b}:00', nD: '{n} أيام', nH: '{n} ساعات', nW: '{n} أسابيع', nM: '{n} أشهر', than: 'من {d}', thanY: 'من أمس', thanS: 'من {a} إلى {b}', thanP: 'مما كان حتى {d}', vsAtH: 'من اليوم السابق في هذا الوقت', live: 'جارية الآن', hitD: '، تحقق في {d}', hitH: '، تحقق في {h}:00', pace: 'بوتيرة أمس', goal: 'الهدف {v}', back: 'رجوع، {d}', wk: 'من {d} الماضي في نفس الوقت', wkY: 'من {d} الماضي', wkS: 'نفس مبلغ {d} الماضي في نفس الوقت', wkYS: 'نفس مبلغ {d} الماضي' }
  };
  /* « 1er janvier », not « 1 janvier » */ const first = (t) => (lang() === 'fr' ? t.replace(/(^|[ \u00a0])1(?=[ \u00a0]|$)/, (_, x) => x + '1er') : t);
  const lang = () => W[root.lang] ? root.lang : 'fr', w = (k, o) => (o ? W[lang()][k].replace(/\{(\w+)\}/g, (_, x) => o[x]) : W[lang()][k]);
  const num = (v, d) => { const r = Math.round(v * 100) / 100, dec = d != null ? d : Number.isInteger(r) ? 0 : 2; return (window.KiwiNumber ? window.KiwiNumber.number(r, dec) : r.toLocaleString('fr-FR', { minimumFractionDigits: dec, maximumFractionDigits: dec })).replace(/\u202f/g, '\u00a0'); };
  const unit = () => { const h = model().hero; return (h && h.unit) || 'MAD'; }, model = () => (window.KiwiDateRange && window.KiwiDateRange.home()) || {};
  let top, bars, only = null, mode = 'h', S = null, ready = false, lastSale = null, chKey = '';

  /* ── the big figure: digits roll one by one, the final text is always the exact figure ── */
  /* cut into digits a number loses the spacing the font gives each pair (two sevens touch): it is given back */
  const pairs = {}; function kern(e, a, b) { const k = a + b; if (!/^\d\d$/.test(k)) return 0; if (pairs[k] == null) { const c = kern.c || (kern.c = document.createElement('canvas').getContext('2d')), s = getComputedStyle(e); c.font = `${s.fontWeight} 200px ${s.fontFamily}`; pairs[k] = Math.round((c.measureText(k).width - c.measureText(a).width - c.measureText(b).width) * 5) / 1000; } return pairs[k]; }
  function roll(e, txt, o = {}) {
    if (e._t === txt && !o.force) return; if (!o.hold) e._k = txt.length; if (e.isConnected === false) return; const old = o.force ? null : e._t, still = calm.matches || o.plain || !ready && !o.force, size = !still && old && getComputedStyle(e).fontSize, u = !still && old && e.matches('.sk-num') && e.nextElementSibling, x0 = u && u.getBoundingClientRect().left; e._t = txt; e.setAttribute('aria-label', txt); e.parentElement.style.setProperty('--k', Math.max(4, txt.length, e._k || 0)); /* read under the finger, the figure keeps its size */
    if (still) { e.textContent = txt; return; }
    /* the digits both figures begin with do not move. What follows leaves in one piece, from where it stood, then the new digits rise: they never collide */
    const a = [...(old || '')], b = [...txt], rtl = !!old && getComputedStyle(e.parentElement).direction === 'rtl', min = Math.min(a.length, b.length), f = document.createDocumentFragment(), inn = []; let k = 0; if (old) while (k < min && (rtl ? a[a.length - 1 - k] === b[b.length - 1 - k] : a[k] === b[k])) k++;
    b.forEach((c, i) => { const s = document.createElement('span'); s.className = 'sd'; const z = i ? kern(e, b[i - 1], c) : 0; if (z) s.style.marginLeft = z + 'em'; if (rtl ? i >= b.length - k : i < k) s.textContent = c; else { const n = document.createElement('span'); n.textContent = c; s.append(n); inn.push(n); } f.append(s); });
    const gone = (rtl ? a.slice(0, a.length - k) : a.slice(k)).join(''), at = rtl ? b.length - k - 1 : k, host = f.children[at]; let q = null;
    if (gone) { q = document.createElement('span'); q.className = 'so'; q.textContent = gone; const edge = host ? (!rtl && k ? kern(e, a[k - 1], a[k]) - kern(e, b[k - 1], b[k]) : 0) + 'em' : '100%'; q.style.cssText = `font-size:${size};top:auto;bottom:0;${rtl ? 'left:auto;right' : 'left'}:${edge}`; (host || (rtl ? f.firstChild : f.lastChild)).append(q); }
    e.style.whiteSpace = 'nowrap'; /* cut into digits it could break after any of them */ e.replaceChildren(f); /* on the graphics card, like the bars: a page that calculates cannot hold a digit back */
    const up = 'cubic-bezier(.16,1,.3,1)', big = o.force, way = old && window.KiwiSkyHome.val(txt) < window.KiwiSkyHome.val(old) ? -1 : 1; /* a figure that went down comes down */ inn.forEach((n, i) => n.animate([{ transform: `translateY(${big ? 105 : 46 * way}%)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: big ? 1050 : 550, delay: (o.delay || 0) * 1000 + (q ? 105 : 0) + (big ? i * 55 : (inn.length - 1 - i) * 22), easing: up, fill: 'backwards' }));
    if (q) q.animate([{ transform: 'none', opacity: 1 }, { transform: `translateY(${-40 * way}%)`, opacity: 0 }], { duration: 160, easing: 'cubic-bezier(.4,0,.8,.6)', fill: 'both' }).onfinish = () => q.remove();
    if (u) { const d = x0 - u.getBoundingClientRect().left; if (Math.abs(d) > parseFloat(size) * .7) /* further than a digit it would cross the new ones: it leaves from where it was and comes back in its place */ u.animate([{ translate: d + 'px 0', opacity: 1 }, { translate: d + 'px 0', opacity: 0, offset: .14 }, { translate: (d > 0 ? 16 : -16) + 'px 0', opacity: 0, offset: .3, easing: up }, { translate: '0 0', opacity: 1 }], { duration: 760 }); else if (Math.abs(d) > 1) u.animate([{ translate: d + 'px 0' }, { translate: '0 0' }], { duration: 620, easing: up }); }
  }

  /* ── the series behind the bars, read from what the home just drew ── */
  const cents = (v) => Math.round(v * 100), plus = (a, b) => (cents(a) + cents(b)) / 100;
  const steps = (a, own) => a.slice(own ? 0 : 1).map((v, i) => v == null ? null : (cents(v) - cents(a[own ? i - 1 : i] ?? 0)) / 100);
  /* Grouping changes the labels, never the first or last shop day. */
  function periods(days, n) {
    const D = window.KiwiDayReport; if (!D || !days || !days.length) return {};
    const last = days[days.length - 1][1], key = [days.map((d) => d[0]), last, n, D.dayBounds(days[0][0]).from, D.dayBounds(last).to].join('|');
    if (periods.key === key) return periods.value;
    const edges = (shift) => days.map(([k]) => D.dayBounds(back(k, shift)).from).concat(D.dayBounds(back(last, shift)).to);
    periods.key = key; return periods.value = { edges: edges(0), before: edges(n) };
  }
  function trim(s) {
    const { a, b, now } = s, quiet = (i) => !a[i] && !(b && b[i]) && i !== now;
    let i = 0, j = a.length - 1; while (j - i > 11 && quiet(i)) i++; while (j - i > 11 && quiet(j)) j--;
    for (const k of ['a', 'b', 'keys', 'labels', 'names', 'future', 'hours', 'edges', 'before']) if (s[k]) s[k] = s[k].slice(i, j + (['hours', 'edges', 'before'].includes(k) ? 2 : 1));
    s.now = now < 0 ? -1 : now - i; s.key += i + '-' + j; return s;
  }
  function series() {
    const m = model(), c = m.chart; if (!c || !c.rev) return null; let a, b = null, labels, names, now = -1, by = 'd';
    if (c.hourly) {
      by = 'h'; a = steps(c.rev, c.own); b = c.prev ? steps(c.prev, c.own) : null; const L = c.labels.slice(0, a.length).map((x) => x.replace('h', '')), nx = (i) => c.labels[i + 1] ? c.labels[i + 1].replace('h', '') : String((+L[i] + 1) % 24).padStart(2, '0'); labels = L.map((x) => x + (lang() === 'fr' ? ' h' : ':00')); names = L.map((x, i) => `${x} h ${w('to')} ${nx(i)} h`);
      if (c.range === 'aujourdhui' || a.some((v) => v == null)) { now = c.own ? a.reduce((k, v, i) => v != null ? i : k, 0) : Math.max(0, c.tip - 1); if (!c.own && c.tip < 0) now = a.reduce((k, v, i) => v != null ? i : k, 0); }
      const future = a.map((v) => v == null); a = a.map((v) => v ?? 0); if (b) b = b.length === a.length ? b.map((v) => v ?? 0) : null;
      const R = window.KiwiDateRange, D = window.KiwiDayReport, range = R.getDateRange(), f = R.bounds(range)[0], d = D && D.businessDay(f);
      const hours = (day) => { const { from, to } = D.dayBounds(day), step = c.own ? 36e5 : (to - from) / a.length;
        return Array.from({ length: a.length }, (_, i) => from + i * step).concat(to); };
      const edges = D && hours(d), prior = D && D.dayBounds(back(d, 1));
      const before = prior && (!c.own || Math.ceil((prior.to - prior.from) / 36e5) === a.length) ? hours(back(d, 1)) : null;
      return { by, a, b, keys: L.map((x) => 'h' + x), labels, names, hours: L.concat(nx(a.length - 1)), future, now, edges, before, prior, value: c.value, prev: c.prevValue, range, own: c.own, key: c.range };
    }
    a = c.rev.map((v) => +v || 0); b = c.prev ? c.prev.map((v) => +v || 0) : null; names = c.labels.slice(); labels = c.labels.map((x) => String(x).split(' ').slice(0, 1).join('')); const keys = c.dayKeys && c.dayKeys.length === a.length ? c.dayKeys : span(a.length); let days = keys ? keys.map((k) => [k, k]) : null; const loc = { fr: 'fr-FR', en: 'en-GB', ar: 'ar-MA' }[lang()];
    if (keys) {
      const fmt = (o) => { const f = new Intl.DateTimeFormat(loc, { ...o, timeZone: 'UTC' }); return (k) => f.format(new Date(k + 'T12:00:00Z')); };
      if (a.length > 62) {
        const mo = a.length > 130, G = [];
        keys.forEach((k, i) => { const id = mo ? k.slice(0, 7) : Math.floor(i / 7), g = G[G.length - 1];
          if (!g || g.id !== id) G.push({ id, k, end: k, a: cents(a[i]), b: b ? cents(b[i]) : 0 });
          else { g.end = k; g.a += cents(a[i]); if (b) g.b += cents(b[i]); } });
        by = mo ? 'm' : 'w'; a = G.map((g) => g.a / 100); b = b ? G.map((g) => g.b / 100) : null; days = G.map((g) => [g.k, g.end]);
        const label = fmt(mo ? { month: 'short' } : { day: 'numeric', month: 'short' }), name = fmt(mo ? { month: 'long', year: 'numeric' } : { day: 'numeric', month: 'long' });
        labels = G.map((g) => label(g.k)); names = G.map((g) => name(g.k));
      } else { names = keys.map(fmt({ weekday: 'long', day: 'numeric', month: 'long' })).map(first); labels = keys.map(fmt(a.length <= 10 ? { weekday: 'short' } : { day: 'numeric' })); }
    }
    return { by, a, b, keys: (days || a.map((_, i) => [i])).map((d) => by + d[0]), labels, names, days, future: a.map(() => false), now: -1, ...periods(days, keys && keys.length), value: c.value, prev: c.prevValue, range: window.KiwiDateRange.getDateRange(), own: c.own, key: c.range + a.length };
  }
  /* A ring share cannot tell us when any of its money was received. */
  function share(s, C) {
    const k = C.known && C.list.find((x) => x.id === only), H = window.KiwiHomeChannels;
    if (!k || !s.edges) { only = null; return s; }
    const a = H.slice(only, s.edges); if (!a) { only = null; return s; }
    const r = { ...s, a, b: null, value: add(a, 0, a.length - 1), prev: null, title: k.label };
    const now = Date.now(), i = s.edges.length - 2, live = now >= s.edges[i] && now < s.edges[i + 1];
    if (s.prev != null && s.before) { /* no period before for the shop, none for one of its channels */
      const edges = s.before.slice();
      if (live && s.by !== 'h') edges[i + 1] = Math.min(edges[i + 1], edges[i] + now - s.edges[i] + 1);
      const p = H.slice(only, edges);
      if (p && p.some(Boolean)) { r.b = p; r.prev = add(p, 0, p.length - 1); }
    }
    if (s.prev != null && s.prior && (!s.before || now < s.edges[i + 1])) {
      const end = Math.min(s.prior.to, s.prior.from + now - s.edges[0] + 1);
      if (end > s.prior.from) r.prev = H.slice(only, [s.prior.from, end])?.[0] ?? null;
    }
    return r;
  }

  /* ── words around the figure ── */
  const alone = () => { const D = window.KiwiDayReport; return D && S.by === 'h' && S.range === 'personnalise' ? D.businessDay(window.KiwiDateRange.bounds('personnalise')[0]) : ''; };
  const title = () => { if (S.title) return S.title; const k = alone(); if (k) { const t = day(k, { weekday: 'long', day: 'numeric', month: 'long' }); return t[0].toUpperCase() + t.slice(1); } return S.range === 'aujourdhui' ? w('day') : S.range === 'hier' ? w('yest') : (($('[data-dr-label]') || {}).textContent || w('day')).replace(new RegExp('\\s' + new Date().getFullYear() + '$'), ''); };
  function versus() {
    const p = $('.sk-pill', top), v = $('.sk-vs', top); if (!(S.prev > 0)) { p.hidden = true; v.textContent = ''; return; } const pct = (S.value / S.prev - 1) * 100, diff = (cents(S.value) - cents(S.prev)) / 100, n = S.b ? S.b.length : 0; p.hidden = false; p.classList.toggle('dn', pct < 0);
    p.textContent = Math.abs(pct) < .05 ? w('same') : `${num(Math.abs(pct), 1)} % ${pct < 0 ? w('less') : w('more')}`;
    const x = document.createElement('i'), y = document.createElement('b'); const z = `${diff < 0 ? '−' : '+'}${num(Math.abs(diff))}`; /* in Arabic the sign would go to the far end of its number */ y.textContent = `${lang() === 'ar' ? `\u2066${z}\u2069` : z} ${unit()}`; v.replaceChildren(x, y);
    x.textContent = `${S.range === 'aujourdhui' ? w('vsDay') : S.range === 'hier' ? w('vsYest') : S.by === 'h' ? w(S.future.some(Boolean) ? 'vsDay' : 'vsYest') : S.by === 'd' && n > 1 ? w('vsN').replace('{n}', num(n)) : w('vsAny')}`;
  }
  /* under the figure, the same weekday a week before: a Saturday is judged by a Saturday. The hand on a bar puts it away; said only
     when there is something to weigh (a week of past, sales today, and a gap that still means something) */
  function week(away) {
    const e = $('.sk-wk span', top), p = e.parentNode, R = S.range, B = window.KiwiSkyBooks, over = R === 'hier', D = window.KiwiDayReport; let t = '';
    if (!away && B && D && S.by === 'h' && !only && S.value > 0 && (over || R === 'aujourdhui')) { const was = B.before(R, 7), n = was > 0 ? Math.round((S.value / was - 1) * 100) : null, d = day(back(D.today(), over ? 1 : 0), { weekday: 'long' }), k = over ? 'wkY' : 'wk'; if (n != null && Math.abs(n) < 300) t = n ? `${num(Math.abs(n))}\u00a0% ${n < 0 ? w('less') : w('more')} ${w(k, { d })}` : w(k + 'S', { d }); }
    const key = R + lang(); if (t === e._t) return; clearTimeout(e._w); const same = e._k === key; e._t = t; p.setAttribute('aria-hidden', String(!t)); if (!t) { p.classList.remove('on'); return; } e._k = key;
    if (same || !e.textContent) { e.textContent = t; p.classList.add('on'); return; } p.classList.remove('on'); e._w = setTimeout(() => { e.textContent = t; p.classList.add('on'); }, 170);
  }
  /* the home names its days from their French labels: in another language they come from the period itself */
  function span(n) { const D = window.KiwiDayReport, R = window.KiwiDateRange, b = D && R.bounds && R.bounds(R.getDateRange()); if (!b || !b[0]) return null; const k = D.businessDay(b[0]), L = Array.from({ length: n }, (_, i) => back(k, -i)); return L[n - 1] === (b[1] === Infinity ? D.today() : D.businessDay(b[1] - 1)) ? L : null; }
  /* what the hand is on: one bar, several of them, or everything up to one */
  const loc = () => ({ fr: 'fr-FR', en: 'en-GB', ar: 'ar-MA-u-nu-latn' }[lang()]), day = (k, o) => { const s = new Intl.DateTimeFormat(loc(), { ...o, timeZone: 'UTC' }).format(new Date(k + 'T12:00:00Z')); return first(s); }, twixt = (a, b, m) => ({ a: day(a, a.slice(0, 7) === b.slice(0, 7) ? { day: 'numeric' } : { day: 'numeric', month: m }), b: day(b, { day: 'numeric', month: m }) }), back = (k, n) => new Date(Date.parse(k + 'T12:00:00Z') - n * 864e5).toISOString().slice(0, 10), add = (L, i, j) => L.slice(i, j + 1).reduce((n, v) => n + cents(v), 0) / 100;
  function reading({ i, j, many }) {
    const c = mode === 'c' && !many, late = S.future[j], H = S.hours, D = S.days, full = { day: 'numeric', month: 'long' }, x = { t: S.names[i], v: 0, was: null, vs: '' }, today = window.KiwiDayReport && window.KiwiDayReport.today(), run = S.by === 'h' ? j === S.now && S.range === 'aujourdhui' : !!D && D[j][1] === today, len = D ? Math.round((Date.parse(D[D.length - 1][1]) - Date.parse(D[0][0])) / 864e5) + 1 : 0;
    if (c) { x.v = add(S.a, 0, j); x.was = S.b ? add(S.b, 0, j) : null; if (late) { x.v = plus(add(S.a, 0, S.now), S.b ? add(S.b, S.now + 1, j) : 0); x.was = null; } x.t = S.by === 'h' ? w('atH', { h: H[j + 1] }) : D && S.by === 'd' ? w('at', { d: day(D[j][1], full) }) : S.names[j]; if (late) x.t = `${w('pace')}, ${x.t.toLowerCase()}`; x.vs = S.by === 'h' ? w(S.range === 'aujourdhui' ? 'vsDay' : 'vsAtH') : D ? w('thanP', { d: day(back(D[j][1], len), full) }) : w('vsAny'); if (run) { x.v = S.value; x.was = S.prev; } return x; }
    x.v = late && !many ? (S.b ? S.b[i] : 0) : add(S.a, i, j); x.was = S.b && !(late && !many) ? add(S.b, i, j) : null; if (late && !many) x.note = w('yesterday'); if (run && !many) { x.was = null; x.note = w('live'); }
    if (many && j > i || S.by === 'w' && D) x.t = S.by === 'h' ? w('spanH', { a: H[i], b: H[j + 1] }) : w('span', D ? twixt(D[i][0], D[j][1], 'long') : { a: S.names[i], b: S.names[j] });
    x.vs = S.by === 'h' ? w(S.range === 'aujourdhui' ? 'thanY' : 'vsYest') : S.by === 'd' && D && i === j ? w('than', { d: day(back(D[i][0], len), { weekday: 'long', day: 'numeric', month: 'short' }) }) : D ? w('thanS', twixt(back(D[i][0], len), back(D[j][1], len), 'short')) : w('vsAny'); if (many && i === 0 && j === S.a.length - 1) { x.v = S.value; x.was = S.prev; } return x;
  }
  function word({ i, j }) { if (i !== j) return w({ h: 'nH', d: 'nD', w: 'nW', m: 'nM' }[S.by], { n: j - i + 1 }); return S.by === 'd' && S.days ? day(S.days[i][0], { weekday: 'short', day: 'numeric', month: 'short' }) : S.by === 'w' && S.days ? Object.values(twixt(...S.days[i], 'short')).join(' – ') : S.by === 'h' ? (lang() === 'fr' ? S.names[i] : `${S.hours[i]}:00`) : S.names[i]; }
  /* its sales have never been read on this device: nothing is known of the day yet, and nought would be an answer */
  const hold = () => { const B = window.KiwiSkyBooks, is = S && !S.value && B && B.way('sales'); return is ? { is, ...B.way.say('sales') } : null; };
  function head(r = null) {
    const n = $('.sk-num', top), t = $('.sk-t', top), p = $('.sk-pill', top), v = $('.sk-vs', top); const rest = hold(); v.classList.toggle('way', !!rest && rest.is === 'read'); $('.sk-u', top).textContent = rest ? '' : unit(); if (rest) { t.textContent = title(); roll(n, '', { plain: true }); n._h = false; p.hidden = true; v.textContent = rest.t; week(true); return; } if (!r) { t.textContent = title(); roll(n, num(S.value), { plain: n._h }); n._h = false; versus(); week(); return; }
    week(true);
    const x = reading(r); n._h = true; t.textContent = x.t[0].toUpperCase() + x.t.slice(1); roll(n, num(x.v), { plain: true, hold: true }); const pct = x.was > 0 ? (x.v / x.was - 1) * 100 : null; p.hidden = pct == null; if (pct == null) { v.textContent = x.note || ''; return; }
    p.classList.toggle('dn', pct < 0); p.textContent = Math.abs(pct) < .05 ? w('same') : `${num(Math.abs(pct), Math.abs(pct) < 100 ? 1 : 0)} % ${pct < 0 ? w('less') : w('more')}`; const a = document.createElement('i'), b = document.createElement('b'); a.textContent = x.vs; b.textContent = `${num(x.was)} ${unit()}`; v.replaceChildren(a, b);
  }
  /* going inside a bar, and coming back out: the same graph all the way */
  const trail = []; let plate = null;
  const can = (i) => !!(S && S.days && S.a[i] !== 0 && ready), pick = (a, z) => { const D = window.KiwiDateRange, t = window.KiwiDayReport && window.KiwiDayReport.today(); if (a === z && a === t) D.setDateRange('aujourdhui'); else if (a === z && t && a === back(t, 1)) D.setDateRange('hier'); else D.commitCustomRange(new Date(a + 'T12:00:00'), new Date(z + 'T12:00:00')); };
  function inside(i) { const d = S.days[i], D = window.KiwiDateRange, from = { range: D.getDateRange(), days: [S.days[0][0], S.days[S.days.length - 1][1]], i, t: title() }; from.h = bars.into(i); trail.push(from); plate = { i, t: from.h, at: performance.now() }; const q = bars.tip(i); if (q) window.KiwiSky.ripple(q[0], q[1], .9); move = setTimeout(() => pick(...d), 60); return true; }
  function outside() { const b = trail.pop(); if (!b) return false; bars.shut(b.h); plate = { i: b.i, t: b.h, join: true, at: performance.now() }; move = setTimeout(() => { if (b.range === 'personnalise') pick(...b.days); else window.KiwiDateRange.setDateRange(b.range); }, 60); return true; }
  function way() { const b = $('.sk-back', top), t = trail[trail.length - 1]; b.hidden = !t; if (t) { b.title = t.t; b.setAttribute('aria-label', w('back', { d: t.t })); } }
  function chips(C) {
    const h = $('.sk-ch', top); if (!C || !C.known || !S.edges) { chKey = ''; h.hidden = true; return; } h.hidden = false; const L = C.list.filter((c) => c.amount !== 0 || C.list.length < 5 || c.id === only), key = lang() + L.map((c) => c.id + c.label).join();
    if (key !== chKey) { chKey = key; h.setAttribute('aria-label', w('ch')); h.replaceChildren(...L.map((c) => { const b = document.createElement('button'); b.type = 'button'; b.dataset.sk = c.id; b.setAttribute('aria-pressed', c.id === only); const s = document.createElement('span'); s.textContent = c.label; b.append(s, document.createElement('b')); return b; })); }
    L.forEach((c) => { const b = $(`[data-sk="${c.id}"] b`, h), t = num(c.amount); if (b && b.textContent !== t) b.textContent = t; });
  }
  function modes() { $$('.dr-control .dr-pill', top).forEach((b) => b.childNodes.forEach((n) => { if (!n.childElementCount && /\p{L}'\p{L}/u.test(n.textContent)) n.textContent = n.textContent.replace(/(\p{L})'(?=\p{L})/gu, '$1’'); })); const h = $('.sk-mode', top); $('[data-m=h]', h).textContent = w(S ? S.by : 'h'); $('[data-m=c]', h).textContent = w('c'); const q = $('[data-rev-compare-btn]', top); if (q) { q.classList.toggle('on', q.getAttribute('aria-pressed') === 'true'); /* nothing to compare with: the switch is not offered */ q.classList.toggle('nil', !!S && !S.b); } }
  const comparing = () => { const q = $('[data-rev-compare-btn]', top); return !q || q.getAttribute('aria-pressed') === 'true'; };

  /* ── one pass, at most once per picture ── */
  const active = () => root.dataset.sky === 'home' && !document.hidden;
  let due = 0, opt = {}, wait = 0, rs = 0, clock = 0, move = 0;
  const paint = (o = {}) => { if (!active()) return; Object.assign(opt, o); if (!due) due = requestAnimationFrame(() => { due = 0; const x = opt; opt = {}; run(x); }); };
  function run(o) {
    if (!active()) return; const s = series(); if (!s || !top) return; const was = S && S.key, id = [s.range, s.by, ...window.KiwiDateRange.bounds(window.KiwiDateRange.getDateRange())].join(), moved = was != null && run.id !== id; if (moved && plate) { const left = plate.at + 360 - performance.now(); if (left > 0) { clearTimeout(wait); wait = setTimeout(() => paint(o), left); return; } } if (moved && !plate) trail.length = 0; run.id = id; if (moved) document.dispatchEvent(new CustomEvent('kiwi:sky-turn'));
    const C = window.KiwiHomeChannels.read(4);
    if (C.busy) { paint(o); if (S && !moved) return; }
    S = only && !C.busy ? share(s, C) : s; if (S.by === 'h') trim(S); chips(C); modes(); way(); bars.draw(look(), { ...o, turn: moved, plate: moved ? plate : null });
    const h = bars.hot, sel = bars.sel;
    head(moved ? null : sel ? { i: sel[0], j: sel[1], many: true } : h >= 0 ? { i: h, j: h } : null); if (moved) plate = null; $('.sk-plot', top).setAttribute('aria-label', w('chart').replace('{t}', title()) + ' : ' + num(S.value) + ' ' + unit()); hello(); place();
  }
  /* the hour or the day the goal was reached, read on the same bars */
  function reached(v) { let s = 0; const i = S.a.findIndex((x) => (s += cents(x)) >= cents(v)); return i < 0 ? '' : S.by === 'h' ? w('hitH', { h: S.hours[i + 1] }) : S.by === 'd' && S.days ? w('hitD', { d: day(S.days[i][1], { day: 'numeric', month: 'long' }) }) : ''; }
  function look() { const g = model().goal, v = mode === 'c' && !only && g && !g.unset && g.goal > 0 ? g.goal : 0; return { a: S.a, b: comparing() ? S.b : null, keys: S.keys, labels: S.labels, now: S.now, mode, goal: v, goalText: v ? w('goal', { v: num(v) }) + reached(v) : '', tip: (i) => num(S.a[i]) }; }
  /* top bar: the greeting and the date, then the day's figure once the sheet has covered the big one */
  /* the shop card of the menu speaks like the rest: no capitals, one line */
  function card() { $$('.merchant .avatar').forEach((e) => e.classList.toggle('sk-who', e.textContent.trim() === '·')); /* nobody has said their name yet: the role stands alone, not under a dot */ $$('.sidebar .merchant .n').forEach((e) => e.parentElement.classList.toggle('sk-anon', /^[·\s]*$/.test(e.textContent))); const n = $('.sidebar .loc-switch .badge span'), m = $('.sidebar .loc-switch .meta'), t = n && n.textContent.trim(); if (t && /\p{Lu}{2}/u.test(t) && t === t.toUpperCase()) n.textContent = t[0] + t.slice(1).toLowerCase(); if (m && !m.children.length && m.textContent.includes(' · ')) m.textContent = m.textContent.split(' · ')[0]; }
  /* Kiwi's day turns at 5 in the morning: until then the calendar says the 31st and every « Aujourd’hui » of the pages the 30th. The night says both */
  function today(t = Date.now()) {
    const R = window.KiwiDayReport, H = window.KiwiHours, now = new Date(H && H.wall ? +H.wall(t) : t), say = (d, o) => new Intl.DateTimeFormat({ fr: 'fr-FR', en: 'en-GB', ar: 'ar-MA-u-nu-latn' }[lang()], o).format(d), dm = { day: 'numeric', month: 'long' };
    let k = ''; try { k = R && R.today ? R.today() : ''; } catch (_) { k = ''; } const a = /^\d{4}-\d\d-\d\d$/.test(k) ? new Date(k + 'T12:00') : now, gone = Math.round((new Date(now).setHours(12, 0, 0, 0) - a) / 864e5);
    if (gone !== 1) return say(now, { weekday: 'long', ...dm }); const from = say(a, a.getMonth() === now.getMonth() ? { day: 'numeric' } : dm), to = say(now, dm);
    return { fr: `Nuit du ${from.replace(/^1$/, '1er')} au ${to}`, en: `Night of ${from} to ${to}`, ar: `ليلة ${from} إلى ${to}` }[lang()];
  }
  function hello() { card(); const h = $('.sk-hi'), g = $('.greet-text'); if (!h) return; const said = g ? g.textContent.replace(/[,،\s]+$/, '') : '', K = window.__kiwiLock, t = (g && g.hasAttribute('data-i18n') && K && K.helloText ? K.helloText(said.split(' ').pop()) : said).replace(/[,،\s]+$/, ''), d = today(), v = S && !hold() ? num(S.value) + ' ' + unit() : ''; [h.children[0], h.children[1], h.children[2]].forEach((e, i) => { const x = [t, first(d[0].toUpperCase() + d.slice(1)), v][i]; if (e.textContent !== x) e.textContent = x; }); }
  function place() {
    if (!active() || !S || !window.KiwiSky.mounted || !root.classList.contains('sk-ready')) return; const c = $('.sk-ch', top).getBoundingClientRect(), p = $('.sk-plot', top).getBoundingClientRect(), t = S.now >= 0 && bars.tip(S.now), x = t ? t[0] : p.left + p.width * .82, d = new Date(), side = $('.sidebar').getBoundingClientRect(), wide = innerWidth > 900, y = c.height ? c.top + c.height / 2 : p.top;
    if (scrollY < 40 && root.dataset.sky === 'home') place.line = y / innerHeight; window.KiwiSky.show(place.at != null ? place.at : d.getHours() * 60 + d.getMinutes(), { sun: root.dir === 'rtl' ? x / innerWidth : x / innerWidth, line: place.line || .45, left: wide ? side.width / innerWidth : 0 });
  }

  /* ── a real sale: the first line of the live feed is new ── */
  function sale() { const f = model().feed, r = f && f.rows && f.rows[0], k = r && r.time + r.amount + r.who; if (k && lastSale && k !== lastSale && ready && S && S.now >= 0 && scrollY < 300 && root.dataset.sky === 'home') { const t = bars.tip(S.now); if (t) window.KiwiSky.ripple(t[0], t[1], 1.3); } lastSale = k || lastSale; }

  function build() {
    const std = $('#kw-main .dash-standard'), ctl = $('.dr-control'), rep = $('.vexel-report-btn'), cmp = $('[data-rev-compare-btn]'); if (!std || !ctl || !window.KiwiDateRange || !window.gsap || !window.KiwiSky || !window.KiwiHomeChannels) return false;
    window.KiwiSky.ground();
    top = document.createElement('section'); top.className = 'sk-top';
    top.innerHTML = '<div class="sk-r sk-r1 dash-date-range"><button type="button" class="sk-back" hidden><svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="M560-240 320-480l240-240 56 56-184 184 184 184-56 56Z"/></svg></button><h2 class="sk-t"></h2><p class="sk-w"><em class="sk-pill" hidden></em><span class="sk-vs"></span></p><span class="sk-sp"></span></div><p class="sk-big"><span class="sk-num"></span><i class="sk-u"></i></p><p class="sk-wk"><span></span></p><div class="sk-r sk-r2"><div class="sk-ch" role="group" hidden></div><span class="sk-sp"></span><div class="sk-mode" data-lens-demo role="group"><button type="button" data-lens-item data-m="h" class="on" aria-pressed="true"></button><button type="button" data-lens-item data-m="c" aria-pressed="false"></button></div></div><div class="sk-plot" role="slider"></div>';
    $('.sk-r1', top).append(ctl); if (rep) $('.sk-r1', top).append(rep); if (cmp) $('.sk-mode', top).before(cmp);
    const rule = document.createElement('div'); rule.className = 'sk-rule'; rule.setAttribute('aria-hidden', 'true'); std.prepend(top, rule); bars = window.KiwiSkyGraph($('.sk-plot', top), rule, { read: (r) => { if (S) head(r); }, open: inside, can, word });
    const hi = document.createElement('p'), bc = $('.topbar .breadcrumb'); hi.className = 'sk-hi'; hi.innerHTML = '<b></b><span></span><b class="sk-mini"></b>'; if (bc) bc.before(hi);
    /* the comparison is part of this page: on, unless the owner ever chose otherwise */
    try { if (localStorage.getItem('kiwiRevCompare') == null) window.KiwiDateRange.setShowComparison(true); } catch (_) {}
    calendar(ctl);
    top.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return; const r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
      if (b.dataset.sk) { only = only === b.dataset.sk ? null : b.dataset.sk; $$('[data-sk]', top).forEach((q) => q.setAttribute('aria-pressed', q.dataset.sk === only)); window.KiwiSky.ripple(x, y, .9); const p = $('.sk-plot', top).getBoundingClientRect(); paint({ wave: Math.max(1, Math.round((x - p.left) / p.width * (S ? S.a.length : 1))) }); }
      if (b.dataset.m && b.dataset.m !== mode) { mode = b.dataset.m; $$('[data-m]', top).forEach((q) => { q.classList.toggle('on', q === b); q.setAttribute('aria-pressed', q === b); }); top.dataset.mode = mode; paint(); }
      if (b.matches('.sk-back')) outside();
      if (b === cmp) setTimeout(() => paint(), 0);
    });
    addEventListener('keydown', (e) => { if (e.key === 'Escape' && trail.length && root.dataset.sky === 'home' && !$('.dr-popover,.kiwi-backdrop,.kiwi-drawer-backdrop,.kiwi-menu') && !bars.clear()) outside(); });
    addEventListener('kiwi:home-model', () => { if (active()) { sale(); paint(); } }); addEventListener('kiwi:langchange', () => { chKey = ''; paint(); }); ['kiwi:history-ready', 'kiwi:arrived'].forEach((n) => document.addEventListener(n, () => paint()));
    const page = () => {
      if (active()) { if (!clock) clock = setInterval(place, 60000); paint(); return; }
      clearInterval(clock); clearTimeout(wait); clearTimeout(move); clearTimeout(rs); if (due) cancelAnimationFrame(due);
      due = clock = 0; opt = {}; plate = null; lastSale = null;
    };
    new MutationObserver((m) => { if (m.some((x) => x.attributeName === 'data-sky')) page(); else place(); }).observe(root, { attributes: true, attributeFilter: ['data-theme', 'data-sky'] });
    document.addEventListener('visibilitychange', page); if (active()) clock = setInterval(place, 60000);
    addEventListener('resize', () => { if (!active()) return; clearTimeout(rs); rs = setTimeout(() => { if (active()) { bars.resize(); place(); } }, 120); });
    return true;
  }
  /* ── the opening: waits until the page has finished its heavy work, then plays in one go ── */
  function quiet(done) { let last = performance.now(), good = 0; const t0 = last, f = (t) => { good = t - last < 24 ? good + 1 : 0; last = t; if (!active() || good >= 3 || t - t0 > 1200) done(); else requestAnimationFrame(f); }; requestAnimationFrame(f); }
  function intro() {
    ready = true; root.classList.add('sk-ready'); const g = window.gsap, n = $('.sk-num', top); if (!active() || calm.matches || !S) { paint(); return; } if (!hold()) roll(n, n._t || num(S.value), { force: true, delay: .1 }); bars.draw(look(), { rise: true, delay: 220 });
    /* the unit moves by itself (roll): shared with gsap, a period chosen during the opening left it half way for good, on top of the figure */
    $('.sk-u', top).animate([{ transform: 'translateY(14px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 700, delay: 330, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'backwards' });
    g.fromTo($$('.sk-r1>*,.sk-ch>button,.sk-r2>:not(.sk-ch)', top).filter((e) => e.offsetWidth), { y: 14, opacity: 0 }, { y: 0, opacity: 1, duration: .7, stagger: .028, delay: .16, ease: 'expo.out', clearProps: 'transform,opacity' });
    if (innerWidth > 860) g.fromTo('.sidebar', { x: root.dir === 'rtl' ? 60 : -60, opacity: 0 }, { x: 0, opacity: 1, duration: .8, ease: 'expo.out', clearProps: 'transform,opacity' }); g.fromTo('.topbar-inner', { y: -28, opacity: 0 }, { y: 0, opacity: 1, duration: .7, delay: .08, ease: 'expo.out', clearProps: 'transform,opacity' });
    g.fromTo($$('.ns-figs>*,.ns-first [data-r]').filter((e) => e.offsetWidth), { y: 34, opacity: 0 }, { y: 0, opacity: 1, duration: .9, stagger: .05, delay: .4, ease: 'expo.out', clearProps: 'transform,opacity' });
  }
  /* on a phone it rises from the foot of the screen, and goes back down */
  function slide(p) {
    if (calm.matches) { p.addEventListener('kiwi:bye', () => p.remove(), { once: true }); return; } const go = (a, b, duration, easing) => p.animate([{ transform: `translateY(${a})` }, { transform: `translateY(${b})` }], { duration, easing, fill: 'both' });
    const up = go('100%', '0', 460, 'cubic-bezier(.22,1,.36,1)'); up.onfinish = () => up.cancel(); p.addEventListener('transitionend', (e) => e.stopPropagation(), true);
    p.addEventListener('kiwi:bye', () => { p.style.pointerEvents = 'none'; go('0', '100%', 250, 'cubic-bezier(.45,0,.75,.6)').onfinish = () => p.remove(); }, { once: true });
  }
  /* the calendar opens from its button, above the sheet: inside the sky it would slide under it */
  function calendar(c) {
    const watch = new MutationObserver((m) => m.forEach((x) => x.addedNodes.forEach((p) => {
      if (!p.classList || !p.classList.contains('dr-popover') || p.classList.contains('sk-cal')) return; if (p.classList.contains('dr-sheet')) { p.classList.add('sk-cal'); slide(p); return; } const b = (calendar.by || $('.dr-pill-custom', c)).getBoundingClientRect(), rtl = root.dir === 'rtl', g = window.gsap; p.classList.add('sk-cal'); document.body.append(p); const w = p.offsetWidth, h = p.offsetHeight, left = rtl ? b.right - w > 12 : b.left + w < innerWidth - 12, x0 = Math.max(12, Math.min(innerWidth - w - 12, left ? (rtl ? b.right - w : b.left) : rtl ? b.left : b.right - w)), y0 = Math.max(12, Math.min(innerHeight - h - 12, b.bottom + 10));
      p.style.left = x0 + 'px'; p.style.top = y0 + 'px'; calendar.by = null; window.KiwiSky.ripple(b.left + b.width / 2, b.top + b.height / 2, .7); const ox = b.left + b.width / 2 - x0;
      /* it goes back into its button at once; left to itself it stood there whole for a third of a second, over the bars already moving, and went out in one blink */
      p.addEventListener('kiwi:bye', () => { if (calm.matches) { p.remove(); return; } g.killTweensOf(p); p.style.pointerEvents = 'none'; p.style.transformOrigin = `${ox}px -14px`; p.addEventListener('transitionend', (e) => { if (e.target !== p) e.stopPropagation(); }, true);
        p.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.9)' }], { duration: 190, easing: 'cubic-bezier(.4,0,.7,1)', fill: 'forwards' }).onfinish = () => p.remove(); }, { once: true }); if (calm.matches) return;
      g.fromTo(p, { scale: .86, opacity: 0, transformOrigin: `${ox}px -14px` }, { scale: 1, opacity: 1, duration: .62, ease: 'elastic.out(1,.8)', clearProps: 'transform' }); g.fromTo($$('.drp-head,.drp-preset,.drp-month,.drp-foot', p), { y: 16, opacity: 0 }, { y: 0, opacity: 1, duration: .5, stagger: .025, delay: .06, ease: 'expo.out', clearProps: 'transform,opacity' });
    }))); watch.observe(c, { childList: true }); if (!calendar.on) { calendar.on = true; watch.observe(document.body, { childList: true }); }
  }
  function start() {
    let tries = 0; const go = () => { if (build()) { root.classList.add('sk-on'); run({ instant: true }); window.KiwiSkyHome.up = true; dispatchEvent(new Event('kiwi:sky-up')); window.KiwiSkyDoor ? window.KiwiSkyDoor.then(() => quiet(intro)) : quiet(intro); } else if (tries++ < 200) setTimeout(go, 50); }; go();
  }
  window.KiwiSkyHome = {today, 
    first,
    /* an amount as it is written, back to a number: in English the comma parts the thousands */
    val: (t) => { const s = String(t).replace(/[^\d,.-]/g, ''); return parseFloat(root.lang === 'en' ? s.replace(/,/g, '') : s.replace(',', '.')) || 0; },
    up: false, roll, num, unit, calendar: (b, own) => { calendar.by = window.KiwiSkyRows ? window.KiwiSkyRows.stand(b) : b; const c = own ? own() : $('.sk-top .dr-control'); if (own) calendar(c); $('.dr-pill-custom', c).click(); }, get bars() { return bars; }, get data() { return S; }, paint, place, setHour: (m) => { place.at = m; place(); }, again: () => { if (S && !hold()) { const n = $('.sk-num', top); roll(n, num(S.value), { force: true }); bars.rise(); } } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else start();
})();
