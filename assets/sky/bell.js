/* Kiwi · the notifications, under the living sky. Inert unless <html data-sky>.
 *
 * The bell opens on itself (pop.js): its number leaves it and becomes the title. In a real shop the
 * lines are those of assets/notifications-feed.js, with everything that joins them (closing gaps,
 * the hotel's desk, operations held back, the sound, the phone, what is new): that list is written
 * out of sight inside this panel, read line by line, drawn again here, and every press goes to it.
 * In the sample shop the same function writes the lines, from the sample shop's own state: the till
 * that is off (the window of the tills lists the same one), the articles that are low on « Stock ». Nothing else is said. */
(function () {
  'use strict';
  const root = document.documentElement, P = window.KiwiSkyPop; if (!root.hasAttribute('data-sky') || !P) return;
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)], esc = P.esc, calm = matchMedia('(prefers-reduced-motion: reduce)'), g = () => window.gsap, F = () => window.KiwiNotifFeed;
  const BELL = '.topbar button.icon-btn[aria-label^="Notifications"],button[data-mobile-notifications],button.icon-btn[aria-label^="الإشعارات"]';
  const W = {
    fr: { t: 'Notifications', a: 'à traiter', i: 'nouvelle', is: 'nouvelles', all: 'Tout est en ordre', day: 'Dernières 24 heures', last: 'Dernier signe', now: 'Maintenant', out: 'épuisé', more: 'et\u00a0{n}\u00a0autres', more1: 'et 1 autre', exp: 'Attendu', got: 'Compté', reg: 'Dans Kiwi', term: 'Terrasse', sep: ', ', of: 'sur' },
    en: { t: 'Notifications', a: 'to look at', i: 'new', is: 'new', all: 'All is well', day: 'Last 24 hours', last: 'Last sign', now: 'Now', out: 'out', more: 'and\u00a0{n}\u00a0others', more1: 'and 1 other', exp: 'Expected', got: 'Counted', reg: 'In Kiwi', term: 'Terrace', sep: ', ', of: 'of' },
    ar: { t: 'الإشعارات', a: 'للمعالجة', i: 'جديد', is: 'جديدة', all: 'كل شيء على ما يرام', day: 'آخر 24 ساعة', last: 'آخر إشارة', now: 'الآن', out: 'نفد', more: 'و{n} أخرى', more1: 'وواحد آخر', exp: 'المتوقع', got: 'المعدود', reg: 'في Kiwi', term: 'التراس', sep: '، ', of: 'من' }
  }, w = (k) => (W[root.lang] || W.fr)[k];
  const real = () => { try { return window.KiwiEnv.isReal() || window.KiwiVenue.isCustom(); } catch (_) { return false; } }, num = (v, d) => window.KiwiNumber.number(v, d).replace(/\u202f/g, '\u00a0'), wall = (t) => window.KiwiSkyDrawing.wall(t), hm = (t) => wall(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

  /* ── the sample shop: what is true there ── */
  const once = (k, v) => { try { return +sessionStorage.getItem(k) || (sessionStorage.setItem(k, v), v); } catch (_) { return v; } };
  const quiet = () => { const now = Date.now(), d = wall(now), off = d - now, V = window.KiwiVenue; d.setHours(9, 18, 0, 0); if (d - off > now - 6e5) d.setDate(d.getDate() - 1); return { label: 'KiwiPad pro' + (V.getVenueType() === 'restaurant' ? w('sep') + w('term') : ''), at: d - off }; };
  addEventListener('kiwi:sample-till', (e) => { if (!real() && e.detail && e.detail.take) e.detail.take(quiet()); });
  function sample() {
    const now = Date.now(), L = [], H = window.Kiwi.handlers, shop = $('.sidebar nav');
    if (shop && H['nav-terminaux']) L.push({ id: 'till', kind: 'till-offline', severity: 'action', n: 1, ...quiet(), nav: { action: 'nav-terminaux' } });
    let S = []; try { if (H['nav-stock'] && $('.sidebar nav :is([data-nav="stock"],[data-action="nav-stock"])')) document.dispatchEvent(new CustomEvent('kiwi:levels', { detail: { take: (L) => { S = L.filter((r) => r.status === 'out' || r.status === 'low' && !r.hushed); } } })); } catch (_) { /* a shop without a stock says nothing about it */ }
    if (S.length) { const q = (r) => r.currentStock / r.parLevel; S.sort((a, b) => (a.status === 'out' ? 0 : 1) - (b.status === 'out' ? 0 : 1) || q(a) - q(b)); L.push({ id: 'stock', kind: 'stock-low', severity: 'action', n: S.length, at: once('kiwiSkyLow', now), nav: { action: 'nav-stock' }, items: S.slice(0, 4).map((r) => ({ name: r.name, status: r.status, left: num(r.currentStock, r.currentStock % 1 ? 1 : 0), have: r.currentStock, want: r.parLevel, unit: r.unit })) }); }
    return L.sort((a, b) => b.at - a.at);
  }
  const seen = () => { try { return +sessionStorage.getItem('kiwiSkySeen') || 0; } catch (_) { return 0; } };
  let S = null, dot = null; function count() { if (real()) return; const b = $(BELL); if (!b) return; dot = $('.badge', b) || dot; if (!dot) return; const c = S ? 0 : sample().filter((i) => i.at > seen()).length; if (!c) { dot.remove(); return; } dot.textContent = c; if (dot.parentElement !== b) { b.append(dot); if (!calm.matches && g()) g().fromTo(dot, { scale: 0 }, { scale: 1, duration: .7, ease: 'elastic.out(1.1,.5)', clearProps: 'transform' }); } }

  /* ── one line, read ── */
  const T = (e) => (e ? e.textContent.replace(/\s+/g, ' ').trim() : '');
  function read(src, D) {
    const raw = new Map((D || (F() && F()._state().last || {}).items || []).map((i) => [String(i.id || i.kind), i])); let act = true;
    const M = { L: [], sw: [], note: null, busy: !!$('[aria-busy=true]', src) }; $$('.kp-sect,.notif[data-notif-kind],.notif.unread,.notif,[data-notif-state],[data-chime-row],[data-notif-phone],[role=status]', src).forEach((e) => {
      if (e.closest('[aria-busy=true]')) return; if (e.matches('.kp-sect')) { act = !M.L.length && !e.previousElementSibling; return; }
      if (e.matches('[data-notif-state]')) { const d = $$(':scope>div', e), r = $('[data-notif-retry]', e); M.note = { t: T(d[0]), d: T(d[1]), r: r && { t: T(r), o: r } }; return; }
      if (e.matches('[data-chime-row]')) { const b = $('[data-chime-toggle]', e), l = $('[data-chime-listen]', e); if (b) M.sw.push({ id: 'chime', t: b.getAttribute('aria-label'), s: T($('[data-chime-sub]', e)), on: b.getAttribute('aria-checked') === 'true', o: b, x: l && { t: T(l), o: l } }); return; }
      if (e.matches('[data-notif-phone]')) { M.sw.push({ id: 'phone', t: T($('div>div', e)), s: T($('.n-desc', e)), on: !!$('.kset-toggle.on', e), o: e }); return; }
      if (!e.matches('.notif')) { if (T(e)) M.stale = T(e); return; }
      const id = e.dataset.notifId || e.dataset.notifKind || T($('.n-title', e)) + T($('.n-time', e)), t = $('.n-title', e), c = t && t.cloneNode(true); if (c) $$('span[style*="position"]', c).forEach((q) => q.remove());
      M.L.push({ id, kind: e.dataset.notifKind || '', act, unread: e.classList.contains('unread'), ic: ($('.n-ico svg', e) || {}).outerHTML || (window.KiwiSkyForm ? window.KiwiSkyForm.mi('warning') : ''), many: e.id === 'kiwi-quarantine-alert' && +(/\d+/.exec(T(t)) || [1])[0] || 1, t: T(c), d: T($('.n-desc', e)), w: T($('.n-time', e)), raw: raw.get(id), go: $$('button', e).map((b) => ({ t: T(b), k: !b.classList.contains('ghost'), off: b.disabled, o: b })) });
    }); return M;
  }

  /* ── what a line can show ── */
  /* a quantity is written as the stock page writes it: « 134 bottes », « 134 bunches » */ const much = (n, u) => { const R = window.KiwiRestaurantStock; return R && R.text ? R.text(n, u) : num(n, n % 1 ? 1 : 0) + ' ' + u; };
  const bars = (L) => `<div class="bl-b">${L.map((x) => `<div><span>${esc(x.t)}</span><b class="${x.bad ? 'no' : ''}">${esc(x.v)}</b><i><u style="width:${Math.max(x.p > 0 ? 2.5 : 0, Math.min(100, x.p * 100)).toFixed(1)}%" class="${x.on ? 'on' : ''}"></u></i></div>`).join('')}</div>`;
  function fig(l) {
    const r = l.raw; if (!r) return '';
    if (l.kind === 'till-offline' && r.at && r.n < 2) { const now = Date.now(), a = wall(r.at), off = a - r.at; a.setHours(5, 0, 0, 0); const p = Math.max(6, Math.min(88, (r.at - (a - off)) / (now - (a - off)) * 100)); return `<div class="bl-t" style="--p:${p.toFixed(1)}%"><i></i><span><b>${hm(r.at)}</b>${esc(w('last'))}</span><span><b>${hm(now)}</b>${esc(w('now'))}</span></div>`; }
    if (l.kind === 'stock-low' && r.items && r.items.length) {
      let K = []; try { K = window.KiwiStockBriefing.items(); } catch (_) { /* levels unknown: names and what is left only */ }
      const L = r.items.map((x) => { const k = x.want ? x : (() => { const q = K.find((i) => i.name === x.name); return q ? { have: q.balance, want: q.threshold } : {}; })(), out = x.status === 'out'; return { t: /* the sample's articles are called in the language read (words.js) */ window.KiwiSkyWords ? window.KiwiSkyWords(x.name) : x.name, v: out ? w('out') : x.left + (x.want ? ' ' + w('of') + ' ' + much(x.want, x.unit) : ''), bad: out, p: k.want ? k.have / k.want : 0 }; }), more = r.n - r.items.length;
      return bars(L) + (more > 0 ? `<small>${esc(more === 1 ? w('more1') : w('more').replace('{n}', more))}</small>` : '');
    }
    const c = (v) => num(v / 100, v % 100 ? 2 : 0) + ' MAD';
    if (l.kind === 'close-gap' && r.counted != null && r.expected) { const m = Math.max(r.expected, r.counted); return bars([{ t: w('exp'), v: c(r.expected), p: r.expected / m }, { t: w('got'), v: c(r.counted), p: r.counted / m, on: true }]); }
    if (l.kind === 'z-gap' && r.server && r.reported && r.cents) { const m = Math.max(r.server, r.reported); return bars([{ t: w('got'), v: c(r.reported), p: r.reported / m }, { t: w('reg'), v: c(r.server), p: r.server / m, on: true }]); }
    return '';
  }
  function card(l) { const f = fig(l); return `<header><i class="bl-i">${l.ic}</i><h3>${esc(l.t)}</h3>${l.w ? `<time>${esc(l.w)}</time>` : ''}</header>${l.d && !(f && l.kind === 'stock-low') ? `<p>${esc(l.d)}</p>` : ''}${f}${l.go.length ? `<div class="bl-a">${l.go.map((b, i) => `<button type="button" data-b="${i}" class="ns-l${b.k || l.go.length === 1 ? ' k' : ''}"${b.off ? ' disabled' : ''}>${esc(b.t)}</button>`).join('')}</div>` : ''}`; }

  /* ── the panel ── */
  function draw(first) {
    if (!S) return; const M = S.M = read(S.src, S.D), el = S.el, h = $('h2', el), list = $('.bl-l', el), A = M.L.filter((l) => l.act), n = (A.length ? A : M.L).reduce((s, l) => s + l.many, 0);
    const head = M.busy ? esc(w('t')) : n ? `<b class="bl-n">${n}</b> <span>${esc(A.length ? w('a') : n === 1 ? w('i') : w('is'))}</span>` : esc(M.note && M.note.r ? M.note.t : M.note ? M.note.t || w('all') : w('all')); if (h.innerHTML !== head) h.innerHTML = head;
    const want = M.L.map((l) => ({ id: l.id, cls: 'bl-c' + (l.unread ? ' new' : ''), html: card(l), l })); const cut = M.L.findIndex((l) => !l.act); if (A.length && cut > 0) want.splice(cut, 0, { id: '-day', cls: 'bl-h', html: esc(w('day')) });
    if (M.busy) want.push(...[0, 1].map((i) => ({ id: '-w' + i, cls: 'bl-c wait', html: '' }))); else if (M.note && (M.note.d && !M.L.length || M.note.r)) want.push({ id: '-n', cls: 'bl-e', html: `<p>${esc(M.note.d)}</p>${M.note.r ? `<button type="button" class="ns-l k" data-retry>${esc(M.note.r.t)}</button>` : ''}` }); if (M.stale) want.unshift({ id: '-s', cls: 'bl-e', html: `<p>${esc(M.stale)}</p>` });
    M.sw.forEach((s) => want.push({ id: '-' + s.id, cls: 'bl-s', html: `<span><b>${esc(s.t)}</b><small>${esc(s.s)}</small></span>${s.x ? `<button type="button" class="ns-l" data-listen="${s.id}">${esc(s.x.t)}</button>` : ''}<button type="button" class="pp-sw" role="switch" aria-checked="${s.on}" aria-label="${esc(s.t)}" data-sw="${s.id}"><i></i></button>` }));
    const had = new Map([...list.children].filter((c) => !c.inert).map((c) => [c.dataset.id, c])), keep = new Set(want.map((x) => x.id)), born = [];
    had.forEach((c, id) => { if (keep.has(id)) return; if (first || calm.matches || id.startsWith('-w')) { c.remove(); return; } c.inert = true; g().timeline({ onComplete: () => { c.remove(); if (S) S.api.grow(); } }).to(c, { x: root.dir === 'rtl' ? -90 : 90, opacity: 0, duration: .26, ease: 'power2.in' }).to(c, { height: 0, paddingTop: 0, paddingBottom: 0, marginTop: -10, duration: .34, ease: 'power3.inOut' }, .16); });
    let at = null; want.forEach((x) => { let c = had.get(x.id); if (!c) { c = document.createElement(x.l ? 'article' : 'div'); c.dataset.id = x.id; if (x.l) c.setAttribute('role', 'listitem'); if (first) c.dataset.r = ''; else born.push(c); } if (c.className !== x.cls) c.className = x.cls; if (c._h !== x.html) { const sw = c._h && $('.pp-sw', c); if (sw && x.cls === 'bl-s') { const s = M.sw.find((q) => '-' + q.id === x.id); sw.setAttribute('aria-checked', s.on); $('small', c).textContent = s.s; } else c.innerHTML = x.html; c._h = x.html; } const next = at ? at.nextElementSibling : list.firstElementChild; if (next !== c) list.insertBefore(c, next); at = c; });
    if (!first) { if (born.length && !calm.matches) g().fromTo(born, { y: 22, opacity: 0 }, { y: 0, opacity: 1, duration: .6, stagger: .05, ease: 'expo.out', clearProps: 'transform,opacity' }); S.api.grow(); }
  }
  /* what the shipped list needs around it to believe it is open */
  function panel(from, e, o) {
    /* what a notice was saying is in here now */ $$('.kiwi-toasts .kiwi-toast .tx').forEach((b) => b.click());
    const src = document.createElement('div'); src.className = 'kiwi-drawer-backdrop bl-src'; src.hidden = true; src.innerHTML = `<div class="kiwi-drawer"><div class="kiwi-drawer-body">${o && o.body || ''}</div></div>`; const badge = $('.badge:not([hidden])', from), was = badge && badge.checkVisibility() && +T(badge) > 0 ? badge.getBoundingClientRect() : null, D = o ? null : sample();
    if (D) { $('.kiwi-drawer-body', src).innerHTML = (D.length ? F().listHtml({ items: D, seenAt: seen(), now: Date.now() }) : '') + '<div data-chime-slot></div>'; document.dispatchEvent(new CustomEvent('kiwi:chime-mount', { detail: { el: $('[data-chime-slot]', src) } })); }
    let mo; const api = P.open({ from, at: e, w: 468, cls: 'bl', label: w('t'), html: '<h2 data-r aria-live="polite"></h2><div class="bl-l" role="list"></div>',
      after(el, a) { S = { el, src, D, api: a }; el.append(src); draw(true); el.addEventListener('click', press); mo = new MutationObserver(() => { clearTimeout(S && S.t); if (S) S.t = setTimeout(() => draw(), 20); }); mo.observe(src, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['aria-checked', 'class', 'disabled'] }); },
      enter(tl, el) { const n = $('.bl-n', el); if (!was || !n) return; const r = n.getBoundingClientRect(), k = was.height / r.height * .8; $('h2', el).removeAttribute('data-r'); g().killTweensOf($('h2', el)); g().set($('h2', el), { clearProps: 'all' }); tl.fromTo(n, { x: was.left + was.width / 2 - r.left - r.width / 2, y: was.top + was.height / 2 - r.top - r.height / 2, scale: k }, { x: 0, y: 0, scale: 1, duration: .66, ease: 'power3.inOut', clearProps: 'transform' }, .02).fromTo($('h2 span', el), { x: root.dir === 'rtl' ? 22 : -22, opacity: 0 }, { x: 0, opacity: 1, duration: .6, ease: 'expo.out', clearProps: 'transform,opacity' }, .5); },
      closed() { mo.disconnect(); if (src.__gone) src.__gone(); S = null; count(); } });
    if (!api) return null; if (badge && D) badge.remove(); if (D) { try { sessionStorage.setItem('kiwiSkySeen', Date.now()); } catch (_) { /* this page only */ } } return { close: () => api.close(), el: src };
  }
  function press(e) {
    const b = e.target.closest('button'), c = e.target.closest('.bl-c'), M = S && S.M; if (!M || e.target.closest('.bl-src,.pp-x')) return; if (b && b.dataset.sw) { M.sw.find((s) => s.id === b.dataset.sw).o.click(); return; } if (b && b.dataset.listen) { M.sw.find((s) => s.id === b.dataset.listen).x.o.click(); return; } if (b && b.hasAttribute('data-retry')) { M.note.r.o.click(); return; }
    if (!c) return; const l = M.L.find((x) => x.id === c.dataset.id), a = b ? l.go[+b.dataset.b] : l.go.length === 1 ? l.go[0] : null; if (!a || a.off) return; if (!S.D) { a.o.click(); return; } const go = a.o.dataset.notifGo, arg = a.o.dataset.notifArg; S.api.close(); setTimeout(() => window.Kiwi.handlers[go](null, arg), 60);
  }

  P.door(BELL + ',[data-action="notifications"]', (b, e) => { const bell = b.matches(BELL) ? b : $(BELL) || b; if (P.up && S) { S.api.close(); return; } if (!real()) { if (F()) panel(bell, e); return; } S = null; via = { bell, e }; window.Kiwi.handlers.notifications(bell); via = null; });
  /* the shipped list opens a drawer: it is handed this panel instead, wherever the call comes from */
  let via = null; const was = window.Kiwi.drawer; window.Kiwi.drawer = (o) => (root.hasAttribute('data-sky') && o && /data-notif-feed/.test(o.body || '') ? panel(via && via.bell || $(BELL), via && via.e, o) : was(o));
  const start = () => { [0, 900, 2600, 6000].forEach((t) => setTimeout(count, t)); setInterval(() => { if (!document.hidden) count(); }, 60000); }; if (window.KiwiSkyHome && window.KiwiSkyHome.up) start(); else addEventListener('kiwi:sky-up', start, { once: true }); addEventListener('kiwi:langchange', count); if (window.KiwiVenue && window.KiwiVenue.subscribe) window.KiwiVenue.subscribe(() => setTimeout(count, 60));
})();
