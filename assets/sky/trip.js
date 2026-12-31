/* Kiwi · one single trip: how the dashboard goes from one page to the next.
 *
 * The white sheet of the home page IS the next page: it rises over the sky while
 * the word that was pressed flies up and becomes the title. Going back is the
 * same road the other way. A new press never waits: the running movement jumps
 * to its end and the next one starts from there.
 *
 * A page that is built (window.KiwiSkyPages, assets/sky/orders.js) draws itself on the sheet.
 *
 * PREVIEW (owner, 29 Dec 2026: « make only the dashboard, with all the buttons
 * clickable [...] but they lead to 404 »): every other destination opens the 404 page
 * below, in the local demo only (html.kiwi-local-demo). In a real shop there is no 404:
 * a page not drawn yet is today's shipped page, and the sky steps aside while it is open. */
(function () {
  'use strict';
  const root = document.documentElement, $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)], calm = matchMedia('(prefers-reduced-motion: reduce)');
  if (!root.hasAttribute('data-sky') || root.classList.contains('kiwi-native')) return; const trial = root.classList.contains('kiwi-local-demo');
  /* Two rules of the shipped skin hang every descendant on the inline style of what holds it, so one movement of a page
     restyles all of it: 25 ms a frame in a room of 240 tables, nothing without them. No drawing of the sky wears them. */
  for (const s of document.styleSheets) if (/dashboard-shell-ultra|design-vexel-home/.test(s.href || '')) for (let R = s.cssRules, i = R.length; i--;) if (/\[style[^\]]*\]\s+[^\s,]/.test(R[i].selectorText || '')) s.deleteRule(i);
  const W = {
    fr: { t: 'Cette page n’est pas encore construite.', s: 'Vous êtes au bon endroit. C’est ici qu’elle ouvrira.', b: 'Retour à l’accueil', r: 'Revenir à {n}', order: 'Commande' },
    en: { t: 'This page is not built yet.', s: 'You are in the right place. This is where it will open.', b: 'Back to the home page', r: 'Back to {n}', order: 'Order' },
    ar: { t: 'هذه الصفحة لم تُبنَ بعد.', s: 'أنت في المكان الصحيح. هنا ستفتح.', b: 'العودة إلى الرئيسية', r: 'العودة إلى {n}', order: 'طلب' }
  }, w = (k) => (W[root.lang] || W.fr)[k];
  /* what works on the home page itself and never leaves it */
  /* signing out always signs out */
  const STAY = '.view-link-btn,[data-pwa-dismiss],[data-pwa-install],.merchant-logout,a[href^="/auth/"],[data-sk],[data-m],.sk-back,.gr-pill,[data-action="date-range"],[data-action="open-date-picker"],[data-action="rev-compare"],[data-action="toggle-theme"],[data-win],.dash-standard :is([data-action="loyalty"],[data-action="customize-kpi"],[data-action="export"],[data-action="merchant-health-open"]),[data-ns-x],[data-oppo-dismiss],[data-ns-more],[data-fig],[data-fig-edit],[data-fig-form] *,.kw-hamburger,[data-kw-tab="menu"],[data-kw-tab="vente"],.dr-pop *,.dr-popover *,[data-date-picker] *,[data-hai-input]';
  /* the menu too: on a phone it lives outside the page's frame */
  const PRESS = [':is(.app,.sidebar) :is(button,a,[role="button"],[data-action])', '.kw-tabbar button'].join();
  let bar = () => {}, down = '', asked = null, born = Infinity; document.addEventListener('kiwi:dashboard-owners-ready', () => { born = performance.now(); }, { once: true });
  let page, sheet, door, h1, tl = null, here = null, home0 = 0, fly, cur = '', called = '', prev = null;
  /* which built page a press leads to, and what it asks to see there */
  const P = () => window.KiwiSkyPages || {}, Lv = () => window.KiwiSkyLive, TO = { 'feed-view-all': 'transactions', 'open-order': 'transactions', commandes: 'transactions', 'nav-rapport': 'rapport', 'nav-transactions': 'transactions', invoicing: 'invoicing' };
  const pageOf = (e) => { const c = e.dataset.action || '', has = (k) => !window.KiwiSkyRole.no(k) && (P()[k] && !P()[k].live || Lv().add(k)), n = (e.dataset.to || '').split(',').find((k) => k && has(k)) || e.dataset.nav && Lv().first(e.dataset.nav) || TO[c] || TO[e.dataset.kwTab] || (/^nav-/.test(c) ? c.slice(4) : e.closest('.sidebar nav a') && c) || (e.closest('[data-ns=live]') ? 'transactions' : ''); return n && has(n) ? n : ''; }, argOf = (e) => (e.dataset.at ? { id: e.dataset.sale, at: e.dataset.at } : e.dataset.day ? { day: e.dataset.day } : e.dataset.ask || null);
  function own(id) { let h = $(`.sk-own[data-own="${id}"]`, page); if (id && !h) { h = document.createElement('div'); h.className = 'sk-own'; h.dataset.own = id; $('.sk-in', page).append(h); P()[id].mount(h); } $$('.sk-own:not(.ghost)', page).forEach((x) => x.classList.toggle('is', x === h)); if (id) page.dataset.p = id; else delete page.dataset.p; if (h) h.style.visibility = 'hidden'; return h; }
  /* a page drawn from its own figures does not need today's page any more: once everything is still, that one is closed for good */
  const tidy = (id) => setTimeout(() => { if (cur !== id) return; if (tl && tl.isActive()) return tidy(id); if (Lv().opened()) Lv().shut(); }, 900);
  const enter = (id, arg) => { const h = $(`.sk-own[data-own="${id}"]`, page); if (cur !== id || !h) return; h.style.visibility = ''; P()[id].enter(arg, retitle); if (!P()[id].live) tidy(id); h.dispatchEvent(new Event('kw:drawn', { bubbles: true })); }, quit = () => { if (cur) P()[cur].leave(); cur = ''; };
  const g = () => window.gsap;
  /* the pieces of the 404, while it is the page on screen. Moving what is hidden is not free: to measure it, the engine carries it to the root of
     the document and back, and the whole page is styled again both times (ten times over in the first instant of every turn, 31 December 2026) */
  const lost = (s) => (page.dataset.p ? [] : $$(s, page));
  /* what is left is at rest before it is hidden: its bars and its sections would go on arriving out of sight, at the same price */
  const still = (h) => {
    if (!h) return;
    for (const t of g().globalTimeline.getChildren(true, true, false)) {
      if (!t.targets().some((e) => e && e.nodeType === 1 && e !== h && h.contains(e))) continue;
      if (t.repeat() < 0) t.kill(); else t.totalProgress(1);
    }
  };
  /* a page whose own title changes (a customer's card, a tab) says it in the same place */
  /* a long title is set smaller, not cut */
  const put = (t) => { h1.textContent = t; /* a name in our letters is read our way on a page read from the right */ if (root.dir === 'rtl' && t && !/[\u0600-\u06ff]/.test(t)) { const b = document.createElement('bdi'); b.textContent = t; h1.replaceChildren(b); } h1.style.setProperty('--n', Math.max(String(t || '').length, 9)); };
  function retitle(t) { if (!t || t === here) return; here = t; if (calm.matches || tl && tl.isActive()) { put(t); return; } g().to(h1, { opacity: 0, y: -14, duration: .16, ease: 'power2.in', onComplete: () => { put(here); g().fromTo(h1, { opacity: 0, y: 18 }, { opacity: 1, y: 0, duration: .6, ease: 'expo.out', clearProps: 'transform,opacity' }); } }); }
  /* a page read from the shop's own is opened, out of sight, before the first movement */
  const ready = (id) => { if (!id || !P()[id].live) return; const was = cur; if (!$(`.sk-own[data-own="${id}"]`, page)) { own(id); own(was); if (was) $('.sk-own.is[data-own]', page).style.visibility = ''; } P()[id].prepare(); };

  function build() {
    page = document.createElement('section'); page.className = 'sk-page'; page.setAttribute('aria-labelledby', 'sk-h1'); page.inert = true;
    page.innerHTML = '<div class="sk-sheet"><i class="sk-door"></i></div><div class="sk-in"><h1 id="sk-h1" tabindex="-1"></h1><div class="sk-404" aria-hidden="true"><i>4</i><i>0</i><i>4</i></div><div class="sk-say"><p><b></b><span></span></p><button type="button" class="sk-home"></button></div></div>';
    $('#kw-main').append(page); sheet = $('.sk-sheet', page); door = $('.sk-door', page); h1 = $('h1', page); fly = document.createElement('div'); fly.className = 'sk-fly'; fly.setAttribute('aria-hidden', 'true'); document.body.append(fly);
    $('.sk-home', page).addEventListener('click', () => history.state && history.state.sky ? history.back() : back());
    /* the giant 404 leans away from the pointer, digit by digit */
    if (!calm.matches && matchMedia('(hover:hover)').matches) { const d = $$('.sk-404 i', page), to = d.map((e) => g().quickTo(e, 'yPercent', { duration: .9, ease: 'elastic.out(1,.5)' })); page.addEventListener('pointermove', (e) => { if (tl && tl.isActive()) return; const x = e.clientX / innerWidth; to.forEach((f, i) => f((.5 - Math.abs(x - (.3 + i * .2))) * -9)); }); }
  }
  const words = (e) => { if (called) return called; const L = e.dataset.word ? e.dataset.word : e.dataset.action === 'open-order' ? w('order') : (e.querySelector('.l [data-i18n], .n, .oppo-t') || {}).textContent || ([...e.querySelectorAll('span,b')].filter((s) => s.offsetWidth && !s.matches('.count,.tag,.k,.badge,[aria-hidden]') && s.textContent.trim()).map((s) => s.textContent)[0]) || e.getAttribute('aria-label') || e.textContent; return L.replace(/\s*[→›]\s*$/, '').replace(/\s+/g, ' ').replace(/ · .*$/, '').replace(/\s\d+$/, '').trim().slice(0, 44) || '404'; };
  /* the element that carries those words, to fly from its exact place */
  function source(e, t) { const c = [e, ...e.querySelectorAll('*')].filter((x) => x.childElementCount === 0 && x.offsetWidth && x.textContent.trim().startsWith(t.slice(0, 8))); return c[c.length - 1] || e; }
  let want = '';
  function menu(a) { /* what was open on the page that is left goes with it */ want = a ? a.dataset.nav || a.dataset.action : ''; dispatchEvent(new CustomEvent('kw:trip', { detail: want })); const n = $('.sidebar nav'); if (!n) return; $$('a.active,a[aria-current]', n).forEach((x) => { x.classList.remove('active'); x.removeAttribute('aria-current'); }); if (a) { a.classList.add('active'); a.setAttribute('aria-current', 'page'); } glide(); }
  /* the entry that is lit: the page's own, or none at all (a page of the account has no entry) */
  const lit = (nav, id) => id && link(id) || (nav && nav.dataset.nav !== 'accueil' ? nav : null);
  /* the pill travels with its own copy of the names, in its own colour: a name is never black on black, nor white on the sky, wherever the pill is */
  let slide = null;
  function glide(first) {
    const p = $('.sk-nav'), n = p && p.parentNode, a = n && $('a.active', n); if (!p || first && slide && slide.a === a) return; const from = slide ? { ...slide.c } : { y: +g().getProperty(p, 'y'), h: p.offsetHeight, on: +g().getProperty(p, 'opacity') > .5 }; if (slide) slide.end();
    const y = a ? a.offsetTop : from.y, h = a ? a.offsetHeight : from.h, rest = () => g().set(p, { y, height: h, opacity: a ? 1 : 0 }), H = n.offsetHeight; rest(); if (first || calm.matches || !h || !from.on && !a || from.on && a && from.y === y) return;
    const c = { y: from.on ? from.y : y, h: from.on ? from.h : h, on: !!a }, t = document.createElement('i'), lo = Math.min(c.y, y) - 24, hi = Math.max(c.y + c.h, y + h) + 24; t.className = 'sk-nt'; t.setAttribute('aria-hidden', 'true');
    t.append(...$$('a', n).filter((b) => b.offsetHeight && b.offsetTop < hi && b.offsetTop + b.offsetHeight > lo).map((b) => { const k = b.cloneNode(true); [...k.attributes].forEach((x) => { if (x.name !== 'class') k.removeAttribute(x.name); }); k.classList.remove('active'); k.style.cssText = `top:${b.offsetTop}px;height:${b.offsetHeight}px;font-weight:${b === a ? 600 : 500}`; return k; }));
    const cut = () => { t.style.clipPath = `inset(${c.y}px 0 ${H - c.y - c.h}px 0 round 13px)`; }; cut(); n.append(t); n.classList.add('sk-gl'); g().set(p, { opacity: 0 }); slide = { a, c, end() { slide.run.kill(); t.remove(); n.classList.remove('sk-gl'); slide = null; rest(); } }; const end = () => slide && slide.end();
    slide.run = !a || !from.on ? g().fromTo(t, { opacity: a ? 0 : 1 }, { opacity: a ? 1 : 0, duration: .18, ease: 'none', onComplete: end }) : g().timeline({ onUpdate: cut, onComplete: end }).to(c, { y: Math.min(y, c.y), h: h + Math.abs(y - c.y) * .55, duration: .13, ease: 'power2.out' }).to(c, { y, h, duration: .62, ease: 'elastic.out(1,.72)' });
  }

  function go(e, ev, ask, as) {
    if (tl) { tl.progress(1); tl = null; } if (here) { return turn(e, ev, ask, as); }
    const id = as || pageOf(e); ready(id); const arg = ask || argOf(e), t = id ? P()[id].title() : words(e), src = source(e, t), r = src.getBoundingClientRect(), flies = r.right > 0 && r.left < innerWidth && (!id || src.textContent.trim().startsWith(t.slice(0, 8))), pop = e.closest('.pp'), box = (pop || e).getBoundingClientRect(), cs = getComputedStyle(src), nav = e.closest('.sidebar nav a'), solid = !nav && !pop && /rgb/.test(getComputedStyle(e).backgroundColor) && !/, 0\)|rgba\(.*0\.\d+\)/.test(getComputedStyle(e).backgroundColor) && box.height < 80;
    menu(lit(nav, id)); text(t); here = t; cur = id; own(id); $('.sk-in', page).scrollTop = 0; page.inert = false; bar(); const top = Math.max(0, homeTop()), pr = page.getBoundingClientRect(), from = Math.min(pr.height, Math.max(0, top - pr.top)); home0 = scrollY;
    const hr = h1.getBoundingClientRect(), x = ev && ev.clientX || box.left + box.width / 2, y = ev && ev.clientY || box.top + box.height / 2; window.KiwiSky.ripple(x, y, 1.2); step(t);
    const G = g(), front = $('.sk-top'), k = parseFloat(cs.fontSize) / parseFloat(getComputedStyle(h1).fontSize);
    root.dataset.sky = 'trip'; if (calm.matches) { end(); if (id) enter(id, arg); return; }
    if (flies) flyFrom(src, r, cs, hr, k); else G.fromTo(h1, { y: 60, opacity: 0 }, { y: 0, opacity: 1, duration: .8, delay: .3, ease: 'expo.out', clearProps: 'transform,opacity' });
    tl = G.timeline({ onComplete: end });
    tl.to([front, $('.sk-rule')], { opacity: 0, y: -46, duration: .34, ease: 'power2.in' }, 0);
    if (solid) { door.style.backgroundColor = getComputedStyle(e).backgroundColor; const i = `inset(${box.top - pr.top}px ${pr.right - box.right}px ${pr.bottom - box.bottom}px ${box.left - pr.left}px round ${Math.min(40, box.height / 2)}px)`; G.set(sheet, { y: 0, opacity: 1 }); tl.fromTo(sheet, { clipPath: i }, { clipPath: 'inset(0px 0px 0px 0px round 40px)', duration: .72, ease: 'expo.inOut' }, .02).fromTo(door, { opacity: 1 }, { opacity: 0, duration: .42, ease: 'power1.inOut' }, .26); }
    /* chosen in a panel: the panel becomes the page */
    else if (pop) { G.set(door, { opacity: 0 }); G.set(sheet, { y: 0, opacity: 1 }); tl.fromTo(sheet, { clipPath: `inset(${Math.max(0, box.top - pr.top)}px ${pr.right - box.right}px ${pr.bottom - box.bottom}px ${box.left - pr.left}px round 36px)` }, { clipPath: 'inset(0px 0px 0px 0px round 40px)', duration: .74, ease: 'expo.inOut' }, 0); }
    else { G.set(door, { opacity: 0 }); G.set(sheet, { y: from, clipPath: 'none', opacity: 0 }); tl.to(sheet, { opacity: 1, duration: .16, ease: 'none' }, 0).to(sheet, { y: 0, duration: .78, ease: 'expo.inOut' }, .04); }
    if (id) tl.add(() => enter(id, arg), .46).to({}, { duration: .4 }, .46); else arrive(tl, .42); tl.add(() => { root.dataset.sky = 'page'; }, .8);
  }
  function flyFrom(src, r, cs, hr, k, d = .84) {
    const G = g(), f = getComputedStyle(h1), rtl = root.dir === 'rtl'; if (src.closest('.pp')) { fly.style.zIndex = 9100; src.style.visibility = 'hidden'; } else fly.style.zIndex = ''; fly.textContent = h1.textContent; Object.assign(fly.style, { font: f.font, letterSpacing: f.letterSpacing, left: hr.left + 'px', top: hr.top + 'px', width: hr.width + 'px', color: f.color, textAlign: rtl ? 'right' : 'left' }); h1.style.visibility = 'hidden';
    G.killTweensOf(fly); const dx = rtl ? r.right - hr.right : r.left - hr.left; const over = !src.closest('.pp'); G.set(fly, { display: 'block', opacity: over ? 0 : 1, transformOrigin: rtl ? '100% 0' : '0 0' }); /* it is seen once it has left the name it comes from, never written over it */ if (over) G.to(fly, { opacity: 1, duration: .16, delay: .2, ease: 'none' });
    G.fromTo(fly, { x: dx, y: r.top - hr.top + (r.height - hr.height * k) / 2, scale: k, color: cs.color }, { x: 0, y: 0, scale: 1, duration: d, ease: 'expo.inOut' }); G.to(fly, src.closest('.pp') ? { color: f.color, duration: .22, delay: .04 } : { color: f.color, duration: .35, delay: .34 });
  }
  const arrive = (t, at) => t.fromTo($$('.sk-404 i', page), { yPercent: 112 }, { yPercent: 0, duration: 1.05, stagger: .07, ease: 'elastic.out(1,.78)' }, at).fromTo($$('.sk-say > *', page), { y: 26, opacity: 0 }, { y: 0, opacity: 1, duration: .6, stagger: .07, ease: 'expo.out' }, at + .22);
  /* a page that has arrived is read from its title, unless someone is already at work in it: a hand can be faster than the way in */
  function named() { const a = document.activeElement; if (!a || !a.closest('.sk-own.is[data-own],.pp')) h1.focus({ preventScroll: true }); }
  function end() { h1.style.visibility = ''; g().set(fly, { display: 'none' }); g().set(sheet, { clipPath: 'none', y: 0, opacity: 1 }); g().set(door, { opacity: 0 }); root.dataset.sky = 'page'; g().set([$('.sk-top'), $('.sk-rule')], { opacity: 0, y: -46 }); named(); }
  function text(t) { put(t); $('.sk-say b', page).textContent = w('t'); $('.sk-say span', page).textContent = w('s'); $('.sk-home', page).textContent = prev ? w('r').replace('{n}', prev.t) : w('b'); }
  /* from one page to another: the sheet stays, only what is written on it changes */
  /* what was written stays an instant and lifts away while the next is set */
  /* a page that moves becomes the frame its own tools are placed in: they are told how far it is, and stay where they were */
  const pin = (own, n) => { n.style.setProperty('--up', own.offsetTop + 'px'); n.style.setProperty('--si', own.getBoundingClientRect().left - $('.sk-in', page).getBoundingClientRect().left + 'px'); };
  function ghost(gone, half) { const c = gone.cloneNode(true); pin(gone, c); $$('canvas', gone).forEach((q, i) => { const z = $$('canvas', c)[i]; z.width = q.width; z.height = q.height; z.getContext('2d').drawImage(q, 0, 0); }); $$('[id]', c).forEach((x) => x.removeAttribute('id')); c.inert = true; c.setAttribute('aria-hidden', 'true'); delete c.dataset.own; const b = $('.sk-in', page).getBoundingClientRect(), q = gone.getBoundingClientRect(); Object.assign(c.style, { position: 'absolute', top: q.top - b.top + 'px', left: q.left - b.left + 'px', right: b.right - q.right + 'px', margin: 0 }); c.classList.add('is', 'ghost'); $('.sk-sheet', page).append(c); /* taken out of the page, the margins of its first line count again: it is set back to the pixel */ const at = [...gone.children].findIndex((x) => x.offsetHeight && getComputedStyle(x).position !== 'absolute'), d = at < 0 ? 0 : gone.children[at].getBoundingClientRect().top - c.children[at].getBoundingClientRect().top; if (d) { c.style.top = parseFloat(c.style.top) + d + 'px'; c.style.setProperty('--up', gone.offsetTop + d + 'px'); } if (half) c.classList.add('half'); g().to(c, half ? { opacity: 0, duration: .13, ease: 'none', onComplete: () => c.remove() } : { opacity: 0, y: -26, duration: .28, ease: 'power2.in', onComplete: () => c.remove() }); }
  /* two halves of one page: the title stays where it is, and the tabs are the same tabs. They go from one half to
     the other, and what was pressed is lit at once, even when what it leads to is still being fetched */
  function swap(id, arg) {
    const was = cur, gone = $(`.sk-own[data-own="${was}"]`, page), two = gone && $('.lv-two,.rs-head', gone), y = two && two.getBoundingClientRect().top; quit(); cur = id; if (gone && !calm.matches) { ghost(gone, true); still(gone); } const h = own(id), box = $('.lv', h); h.style.visibility = ''; $('.sk-in', page).scrollTop = 0;
    if (two && !box) two._y = y; if (two && box) { two.parentElement._sig = ''; box.replaceChildren(two); box._sig = ''; $$('button', two).forEach((b) => { b.classList.toggle('on', b.dataset.half === id); b.setAttribute('aria-pressed', b.dataset.half === id); }); two._y = y; if (!calm.matches) g().set(two, { y: y - two.getBoundingClientRect().top }); }
    P()[id].enter(arg, retitle, was);
  }
  function turn(e, ev, ask, as) {
    const id = as || pageOf(e); ready(id); const arg = ask || argOf(e), t = id ? P()[id].title() : words(e); if (t === here) { const o = id && id === cur && P()[id]; if (id && id !== cur) swap(id, arg); else if (!(o && o.top && o.top())) shake(); return; } const src = source(e, t), r = src.getBoundingClientRect(), cs = getComputedStyle(src), nav = e.closest('.sidebar nav a'); if (!as && !called && nav && nav.dataset.nav === 'accueil') return back();
    menu(lit(nav, id)); const was = cur, gone = was && $(`.sk-own[data-own="${was}"]`, page), top0 = $('.sk-in', page).scrollTop; quit(); here = t; cur = id; history.replaceState({ sky: t }, ''); const b = e.getBoundingClientRect(); window.KiwiSky.ripple(ev && ev.clientX || b.left, ev && ev.clientY || b.top, 1); const k = parseFloat(cs.fontSize) / parseFloat(getComputedStyle(h1).fontSize), G = g(); if (calm.matches) { text(t); own(id); if (id) enter(id, arg); return; }
    if (gone) { ghost(gone); still(gone); }
    own(id); $('.sk-in', page).scrollTop = 0;
    const old = fly.cloneNode(false), q = h1.getBoundingClientRect(), f = getComputedStyle(h1); old.textContent = h1.textContent; Object.assign(old.style, { display: 'block', font: f.font, letterSpacing: f.letterSpacing, left: q.left + 'px', top: q.top + 'px', width: q.width + 'px', color: f.color }); document.body.append(old); G.to(old, { y: -40, opacity: 0, duration: .3, ease: 'power2.in', onComplete: () => old.remove() });
    tl = G.timeline({ onComplete: () => { h1.style.visibility = ''; G.set(fly, { display: 'none' }); named(); } }); if (!id) tl.to(lost('.sk-404 i'), { yPercent: 112, duration: .26, stagger: .03, ease: 'power2.in' }, 0).to(lost('.sk-say > *'), { y: -16, opacity: 0, duration: .2 }, 0); tl.add(() => { $('.sk-say b', page).textContent = w('t'); }, .3); text(t); flyFrom(src, r, cs, h1.getBoundingClientRect(), k, .68); if (id) tl.add(() => enter(id, arg), .33).to({}, { duration: .5 }, .33); else arrive(tl, .44);
  }
  /* a new step in the browser's history. The shipped page has already written its address on the entry we are leaving, and that entry is home: it is given back its own, or « Accueil » would open again the page just left */
  function step(t) { const { sky, ...rest } = history.state || {}, url = location.href; history.replaceState(rest, '', location.pathname + location.search); history.pushState({ sky: t }, '', url); }
  const shake = () => g().fromTo(h1, { x: -7 }, { x: 0, duration: .6, ease: 'elastic.out(1.4,.3)' });
  function back() {
    if (!here) return; prev = null; if (tl) { tl.progress(1); tl = null; } const G = g(), left = cur && $('.sk-own.is[data-own]', page); here = null; quit(); Lv().shut(); menu($('.sidebar nav a[data-nav="accueil"]')); const front = [$('.sk-top'), $('.sk-rule')]; root.dataset.sky = 'trip'; scrollTo(0, home0); if (left) { pin(left, left); left.style.position = 'relative'; }
    const done = () => { still(left); own(''); if (left) { G.set(left, { clearProps: 'transform,opacity' }); ['--up', '--si', 'position'].forEach((x) => left.style.removeProperty(x)); } page.inert = true; root.dataset.sky = 'home'; G.set(front, { clearProps: 'all' }); G.set(sheet, { y: 0, opacity: 1 }); window.KiwiSkyHome.place(); bar(); }; if (calm.matches) return done();
    const pr = page.getBoundingClientRect(), to = Math.min(pr.height, Math.max(0, homeTop() - pr.top)); window.KiwiSky.ripple(innerWidth * .6, innerHeight * .5, .8);
    const says = lost('.sk-say > *'), nums = lost('.sk-404 i'); tl = G.timeline({ onComplete: done }); if (nums.length) tl.to(nums, { yPercent: 112, duration: .32, stagger: { each: .03, from: 'end' }, ease: 'power2.in' }, 0); tl.to([h1, left, ...says].filter(Boolean), { y: 22, opacity: 0, duration: .24, ease: 'power2.in', stagger: .02 }, 0)
      .to(sheet, { y: to, duration: .74, ease: 'expo.inOut' }, .1).fromTo(front, { opacity: 0, y: -46 }, { opacity: 1, y: 0, duration: .62, ease: 'expo.out' }, .46).add(() => window.KiwiSkyHome.again(), .42).to(sheet, { opacity: 0, duration: .3, ease: 'none' }, .66).set([h1, ...says], { clearProps: 'transform,opacity' });
  }
  /* the search, the bell and the assistant open pages too, by name: they take the same road */
  const link = (x) => { const id = Lv().main(x); return $(`.sidebar nav a:is([data-nav="${id}"],[data-action="${id}"])`); };
  /* the last thing pressed, when a page is opened by a dialog, a menu or a word of the search */
  let pressed = null; const from = (id) => link(id) || pressed && pressed.isConnected && pressed.checkVisibility() && !pressed.closest(Lv().shell) && pressed || link('accueil');
  function open(id, ask, el) { if (window.KiwiSkyRole.no(id)) return false; const a = el || link(id) || /* a page that has no entry in the menu opens from what was pressed */ (P()[id] && P()[id].free ? from(id) : null); /* a page nobody has opened yet is made on the way */ if (!P()[id] && a && Lv()) Lv().add(id); if (!P()[id] || !a) return false; if (cur === id) { if (P()[id].ask) P()[id].ask(ask || {}); return true; } land(); go(a, null, ask, id); return true; }
  /* a window that nothing here has drawn (pop.js): its name, the 404, and the way back to the page it was asked from */
  function missing(t, el) {
    const e = el && el.isConnected && el.checkVisibility() ? el : link('accueil'); called = String(t || '').trim() || words(e); if (tl) { tl.progress(1); tl = null; }
    try { if (here && cur) { prev = { id: cur, t: here, y: $('.sk-in', page).scrollTop }; history.pushState({ sky: called }, ''); turn(e, null); } else if (here) turn(e, null); else go(e, null); } finally { called = ''; }
  }
  function ret() { const p = prev; prev = null; if (!p || !open(p.id)) return back(); const o = $('.sk-in', page); if (p.y) setTimeout(() => o.scrollTo({ top: p.y }), 700); }
  window.KiwiSkyTrip = Object.freeze({ missing, open, get here() { return here; }, get page() { return cur; } });
  /* a page that loads on first use watches its own name (assets/pages-pro.js): what is written goes through to it */
  function claim(name, id, asks) { const H = window.Kiwi.handlers, own = Object.getOwnPropertyDescriptor(H, name) || {}; let was = H[name]; const old = () => (own.get ? own.get.call(H) : was), mine = (el, x) => { if (P()[id].quiet || !open(id, asks && asks(x))) { const f = old(); if (f) f(el, x); } }; mine.shipped = (...a) => { const f = old(); return f && f(...a); }; Object.defineProperty(H, name, { configurable: true, enumerable: true, get: () => mine, set: (f) => { was = f; if (own.set) own.set.call(H, f); } }); }
  /* one of today's pages is open and a drawn one is asked for: the sky comes back first */
  function land() { if (root.hasAttribute('data-sky')) return; window.Kiwi.pageShell(); window.Kiwi.setActivePage('accueil'); rejoin(); }
  /* a real shop: while one of today's pages is open, the sky is not there at all */
  const away = () => [...document.body.classList].some((c) => c.startsWith('page-'));
  function part() { if (tl) { tl.progress(1); tl = null; } if (here) { here = null; quit(); own(''); page.inert = true; g().set([$('.sk-top'), $('.sk-rule')], { clearProps: 'all' }); } root.removeAttribute('data-sky'); root.removeAttribute('data-sk-solid'); window.KiwiSky.run(false); }
  function rejoin() { root.dataset.sky = 'home'; window.KiwiSky.run(true); window.KiwiSkyHome.place(); window.KiwiSkyHome.again(); }
  /* the page just left stands behind for an instant: a class that changes on the body for another reason does not open it again */
  const opens = (c) => (c || '').split(/\s+/).filter((x) => x.startsWith('page-')).join(' ');
  new MutationObserver((L) => { const a = away(), n0 = window.Kiwi.activePage; if (a && (Lv().holds(n0) || root.hasAttribute('data-sky') && L.every((m) => opens(m.oldValue) === opens(document.body.className)))) return; if (a && n0 !== 'accueil' && (P()[n0] ? P()[n0].live : Lv().add(n0))) { if (!root.hasAttribute('data-sky')) rejoin(); go(from(n0), null, null, n0); return; } if (trial) { const n = a && link(window.Kiwi.activePage); if (a) window.Kiwi.pageShell(); if (n) go(n, null); return; } if (a && root.hasAttribute('data-sky')) part(); else if (!a && !root.hasAttribute('data-sky')) rejoin(); }).observe(document.body, { attributes: true, attributeFilter: ['class'], attributeOldValue: true });
  const homeTop = () => { const r = $('.sk-rule').getBoundingClientRect(); return r.top; };

  function wire() {
    build(); const day = (d) => /^\d{4}-\d\d-\d\d$/.test(d || '') && new Date(d + 'T12:00:00');
    if (P().reports) claim('nav-reports', 'reports');
    if (P().invoicing) claim('invoicing', 'invoicing'); claim('nav-rapport', 'rapport', (d) => (day(d) ? { day: d } : null)); ['nav-transactions', 'nav-transactions-day'].forEach((n) => claim(n, 'transactions', (d) => { const x = day(d); if (x) window.KiwiDateRange.commitCustomRange(x, x); return null; })); const n = $('.sidebar nav'); if (n) { const p = document.createElement('i'); p.className = 'sk-nav'; p.setAttribute('aria-hidden', 'true'); n.prepend(p); const at = $('a.active', n); if (at) at.setAttribute('aria-current', 'page'); glide(true); new MutationObserver(() => { if (!root.hasAttribute('data-sky') || !here && !trial && away()) return; if (!here && !$('.sidebar nav a.active')) menu($('.sidebar nav a[data-nav="accueil"]')); else { const q = $('a.active', n), a = here && link(want); /* the shipped menu marks its own page a moment later: ours stays */ if (a && q !== a) menu(a); /* a page of the person has no entry: a drawer that closes over it lights « Accueil » */ else if (q && here && !want && !link(here)) q.classList.remove('active'); else if (!tl || !tl.isActive()) glide(true); } }).observe(n, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] }); }
    window.addEventListener('click', (e) => {
      const b = e.target.closest && e.target.closest(PRESS); if (!b || b.closest('.sk-page,' + Lv().shell) || b.matches(STAY) || b.disabled || e.metaKey || e.ctrlKey || window.KiwiSkyRole.stop(b, e)) return; const home = b.matches('[data-nav="accueil"],[data-kw-tab="accueil"],.kw-topbar-brand,.brand,.brand *'); asked = b; /* a trade's own pages get their openers a moment after the rest: a quick hand waits for them, it is not told they do not exist */ if (!home && b.closest('.sidebar nav') && !pageOf(b) && performance.now() < born + 900) { e.preventDefault(); e.stopImmediatePropagation(); setTimeout(() => { const n = b.isConnected ? b : link(b.dataset.nav || b.dataset.action); if (asked === b && n) n.click(); }, 70); return; } const lost = !root.hasAttribute('data-sky'); if (lost && pageOf(b)) land(); else if (lost || !trial && !pageOf(b) && !(home && (here || !away()))) return; e.preventDefault(); e.stopImmediatePropagation();
      if (home) { if (here) { history.state && history.state.sky ? history.back() : back(); } else { scrollTo({ top: 0, behavior: calm.matches ? 'auto' : 'smooth' }); window.KiwiSkyHome.again(); } return; } go(b, e);
    }, true);
    /* the finger is down: the page it leads to can already gather its orders. A page read from the shop's own takes the one place there is
       for that: it waits for the press when the page on screen is read there too */
    const free = () => !here || !!cur && !!P()[cur] && !P()[cur].live;
    window.addEventListener('pointerdown', (e) => { const b = e.target.closest && e.target.closest(PRESS), id = b && !b.closest('.sk-page,' + Lv().shell) && pageOf(b); pressed = e.target.closest && e.target.closest('button,a,[role=button]') || pressed; if (id && P()[id].live) { if (id !== cur && free() && root.hasAttribute('data-sky')) { ready(id); down = id; } return; } if (id && !$(`.sk-own[data-own="${id}"]`, page)) { own(id); own(cur); if (cur) $('.sk-own.is[data-own]', page).style.visibility = ''; } if (id && id !== cur && P()[id].prepare) P()[id].prepare(); }, { capture: true, passive: true });
    /* the finger went elsewhere: the page that was made ready is put away */
    window.addEventListener('pointerup', () => { if (!down) return; const id = down; down = ''; setTimeout(() => { if (cur !== id && free() && Lv().holds(id)) Lv().shut(); }, 90); }, true); addEventListener('pointercancel', () => { const id = down; down = ''; if (cur !== id && free()) Lv().shut(); });
    window.addEventListener('submit', (e) => { const f = trial && e.target.closest('.ns-form'); if (f) { e.preventDefault(); e.stopImmediatePropagation(); go($('[type=submit]', f), null); } }, true);
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && here && $$('.pp,.dr-popover,.kiwi-backdrop,.kiwi-drawer-backdrop,.kiwi-menu').some((x) => x.checkVisibility())) return; if (e.key === 'Escape' && here && cur && P()[cur].back()) { e.stopPropagation(); return; } if (e.key === 'Escape' && here) history.state && history.state.sky ? history.back() : back(); if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('[role="button"]') && !e.target.matches('button,a')) { e.preventDefault(); e.stopImmediatePropagation(); e.target.click(); } }, true);
    addEventListener('popstate', (e) => { if (prev && here && e.state && e.state.sky) return ret(); if (here && !(e.state && e.state.sky)) back(); });
    /* every press answers under the finger, at once */
    document.addEventListener('pointerdown', (e) => { const b = e.target.closest && e.target.closest(':is(.app,.sidebar) button:not([data-lens-item]),[data-ns] .ns-row'); if (!b || calm.matches || b.disabled) return; const big = b.offsetWidth > 260; g().to(b, { scale: big ? .985 : .94, duration: .12, ease: 'power2.out' }); const up = () => { g().to(b, { scale: 1, duration: .7, ease: 'elastic.out(1.1,.42)', clearProps: 'scale,transform' }); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); }; addEventListener('pointerup', up); addEventListener('pointercancel', up); });
    /* once the sheet has covered the sky, the top bar joins it */
    let solid = null; bar = () => { if (!root.hasAttribute('data-sky')) return; const s = !here && scrollY > innerHeight * .05 && homeTop() < 96; if (s !== solid) { solid = s; root.toggleAttribute('data-sk-solid', s); } window.KiwiSky.run(here ? true : homeTop() > -40 || innerWidth > 900); }; addEventListener('scroll', () => { if (!bar.q) { bar.q = true; requestAnimationFrame(() => { bar.q = false; bar(); }); } }, { passive: true }); bar();
  }
  /* another shop: the way is always its own home page, as in venues.js (a café's menu never opens in a spa) */
  /* the shop on screen is also announced again and again: its trade confirmed by the server, its name corrected, a day that begins. One stays where one is, and what is open stays open. So does the shop whose name was not known yet (« own », an empty stand-in) */
  let whose = ''; const shop = () => (window.KiwiSkyBooks ? window.KiwiSkyBooks.shop() : ''), other = (a, b) => { const [v, s] = a.split('|'), [v1, s1] = b.split('|'); return !!a && v !== 'own' && (v !== v1 || !!s && !!s1 && s !== s1); };
  if (window.KiwiVenue && window.KiwiVenue.subscribe) { const know = () => { whose = whose || shop(); }; if (window.KiwiSkyHome && window.KiwiSkyHome.up) know(); else addEventListener('kiwi:sky-up', know, { once: true }); window.KiwiVenue.subscribe(() => { const now = shop(), was = whose || now, stay = !other(was, now), same = stay && !/^own\|/.test(was); whose = now; if (!stay && here && root.hasAttribute('data-sky')) back(); /* and whoever keeps something of a shop learns that it is another one */ window.dispatchEvent(new CustomEvent('kiwi:venuechange', { detail: { same, stay } })); }); }
  if (window.KiwiSkyHome && window.KiwiSkyHome.up) wire(); else addEventListener('kiwi:sky-up', wire, { once: true });
})();
