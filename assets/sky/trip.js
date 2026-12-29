/* Kiwi · one single trip: how the dashboard goes from one page to the next.
 *
 * The white sheet of the home page IS the next page: it rises over the sky while
 * the word that was pressed flies up and becomes the title. Going back is the
 * same road the other way. A new press never waits: the running movement jumps
 * to its end and the next one starts from there.
 *
 * PREVIEW (owner, 29 Dec 2026: « make only the dashboard, with all the buttons
 * clickable [...] but they lead to 404 »): every destination opens the 404 page
 * below. It only listens in the local demo (html.kiwi-local-demo) with ?sky=1:
 * a real shop can never be sent to a 404 by a link. */
(function () {
  'use strict';
  const root = document.documentElement, $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)], calm = matchMedia('(prefers-reduced-motion: reduce)');
  if (!root.hasAttribute('data-sky') || !root.classList.contains('kiwi-local-demo') || root.classList.contains('kiwi-native')) return;
  const W = {
    fr: { t: 'Cette page n’est pas encore construite.', s: 'Vous êtes au bon endroit. C’est ici qu’elle ouvrira.', b: 'Retour à l’accueil', order: 'Commande' },
    en: { t: 'This page is not built yet.', s: 'You are in the right place. This is where it will open.', b: 'Back to the home page', order: 'Order' },
    ar: { t: 'هذه الصفحة لم تُبنَ بعد.', s: 'أنت في المكان الصحيح. هنا ستفتح.', b: 'العودة إلى الرئيسية', order: 'طلب' }
  }, w = (k) => (W[root.lang] || W.fr)[k];
  /* what works on the home page itself and never leaves it */
  /* signing out always signs out */
  const STAY = '.merchant-logout,a[href^="/auth/"],[data-sk],[data-m],[data-action="date-range"],[data-action="open-date-picker"],[data-action="rev-compare"],[data-action="toggle-theme"],[data-dash-more-toggle],[data-oppo-dismiss],.kw-hamburger,[data-kw-tab="menu"],.dr-pop *,.dr-popover *,[data-date-picker] *,[data-hai-input]';
  let page, sheet, door, h1, tl = null, here = null, home0 = 0, fly;
  const g = () => window.gsap;

  function build() {
    page = document.createElement('section'); page.className = 'sk-page'; page.setAttribute('aria-labelledby', 'sk-h1'); page.inert = true;
    page.innerHTML = '<div class="sk-sheet"><i class="sk-door"></i></div><div class="sk-in"><h1 id="sk-h1" tabindex="-1"></h1><div class="sk-404" aria-hidden="true"><i>4</i><i>0</i><i>4</i></div><div class="sk-say"><p><b></b><span></span></p><button type="button" class="sk-home"></button></div></div>';
    $('#kw-main').append(page); sheet = $('.sk-sheet', page); door = $('.sk-door', page); h1 = $('h1', page); fly = document.createElement('div'); fly.className = 'sk-fly'; fly.setAttribute('aria-hidden', 'true'); document.body.append(fly);
    $('.sk-home', page).addEventListener('click', () => history.state && history.state.sky ? history.back() : back());
    /* the giant 404 leans away from the pointer, digit by digit */
    if (!calm.matches && matchMedia('(hover:hover)').matches) { const d = $$('.sk-404 i', page), to = d.map((e) => g().quickTo(e, 'yPercent', { duration: .9, ease: 'elastic.out(1,.5)' })); page.addEventListener('pointermove', (e) => { if (tl && tl.isActive()) return; const x = e.clientX / innerWidth; to.forEach((f, i) => f((.5 - Math.abs(x - (.3 + i * .2))) * -9)); }); }
  }
  const words = (e) => { const L = e.dataset.action === 'open-order' ? w('order') : (e.querySelector('.l [data-i18n], .n, .oppo-t') || {}).textContent || ([...e.querySelectorAll('span,b')].filter((s) => s.offsetWidth && !s.matches('.count,.tag,.k,.badge,[aria-hidden]') && s.textContent.trim()).map((s) => s.textContent)[0]) || e.getAttribute('aria-label') || e.textContent; return L.replace(/\s*[→›]\s*$/, '').replace(/\s+/g, ' ').replace(/\s\d+$/, '').trim().slice(0, 44) || '404'; };
  /* the element that carries those words, to fly from its exact place */
  function source(e, t) { const c = [e, ...e.querySelectorAll('*')].filter((x) => x.childElementCount === 0 && x.offsetWidth && x.textContent.trim().startsWith(t.slice(0, 8))); return c[c.length - 1] || e; }
  function menu(a) { const n = $('.sidebar nav'); if (!n) return; $$('a.active', n).forEach((x) => { x.classList.remove('active'); x.removeAttribute('aria-current'); }); if (a) { a.classList.add('active'); a.setAttribute('aria-current', 'page'); } glide(); }
  function glide(first) { const p = $('.sk-nav'), a = $('.sidebar nav a.active'); if (!p) return; if (!a) { g().to(p, { opacity: 0, duration: .2 }); return; } const y = a.offsetTop, h = a.offsetHeight; if (first || calm.matches) { g().set(p, { y, height: h, opacity: 1 }); return; } const y0 = +g().getProperty(p, 'y'); g().killTweensOf(p); g().timeline().to(p, { y: Math.min(y, y0), height: h + Math.abs(y - y0) * .55, duration: .13, ease: 'power2.out', opacity: 1 }).to(p, { y, height: h, duration: .62, ease: 'elastic.out(1,.72)' }); }

  function go(e, ev) {
    if (tl) { tl.progress(1); tl = null; } if (here) { return turn(e, ev); }
    const t = words(e), src = source(e, t), r = src.getBoundingClientRect(), box = e.getBoundingClientRect(), cs = getComputedStyle(src), nav = e.closest('.sidebar nav a'), solid = !nav && /rgb/.test(getComputedStyle(e).backgroundColor) && !/, 0\)|rgba\(.*0\.\d+\)/.test(getComputedStyle(e).backgroundColor) && box.height < 80;
    if (nav) menu(nav); else menu(null); text(t); here = t; page.inert = false; const top = Math.max(0, homeTop()), pr = page.getBoundingClientRect(), from = Math.min(pr.height, Math.max(0, top - pr.top)); home0 = scrollY;
    const hr = h1.getBoundingClientRect(), x = ev && ev.clientX || box.left + box.width / 2, y = ev && ev.clientY || box.top + box.height / 2; window.KiwiSky.ripple(x, y, 1.2); history.pushState({ sky: t }, '');
    const G = g(), front = $('.sk-top'), k = parseFloat(cs.fontSize) / parseFloat(getComputedStyle(h1).fontSize);
    root.dataset.sky = 'trip'; if (calm.matches) return end();
    flyFrom(src, r, cs, hr, k);
    tl = G.timeline({ onComplete: end });
    tl.to([front, $('.sk-rule')], { opacity: 0, y: -46, duration: .34, ease: 'power2.in' }, 0);
    if (solid) { door.style.backgroundColor = getComputedStyle(e).backgroundColor; const i = `inset(${box.top - pr.top}px ${pr.right - box.right}px ${pr.bottom - box.bottom}px ${box.left - pr.left}px round ${Math.min(40, box.height / 2)}px)`; G.set(sheet, { y: 0, opacity: 1 }); tl.fromTo(sheet, { clipPath: i }, { clipPath: 'inset(0px 0px 0px 0px round 40px)', duration: .72, ease: 'expo.inOut' }, .02).fromTo(door, { opacity: 1 }, { opacity: 0, duration: .42, ease: 'power1.inOut' }, .26); }
    else { G.set(door, { opacity: 0 }); G.set(sheet, { y: from, clipPath: 'none', opacity: 0 }); tl.to(sheet, { opacity: 1, duration: .16, ease: 'none' }, 0).to(sheet, { y: 0, duration: .78, ease: 'expo.inOut' }, .04); }
    arrive(tl, .42); tl.add(() => { root.dataset.sky = 'page'; }, .8);
  }
  function flyFrom(src, r, cs, hr, k) {
    const G = g(), f = getComputedStyle(h1), rtl = root.dir === 'rtl'; fly.textContent = h1.textContent; Object.assign(fly.style, { font: f.font, letterSpacing: f.letterSpacing, left: hr.left + 'px', top: hr.top + 'px', width: hr.width + 'px', color: f.color, textAlign: rtl ? 'right' : 'left' }); h1.style.visibility = 'hidden';
    G.killTweensOf(fly); const dx = rtl ? r.right - hr.right : r.left - hr.left; G.set(fly, { display: 'block', opacity: 1, transformOrigin: rtl ? '100% 0' : '0 0' });
    G.fromTo(fly, { x: dx, y: r.top - hr.top + (r.height - hr.height * k) / 2, scale: k, color: cs.color }, { x: 0, y: 0, scale: 1, duration: .84, ease: 'expo.inOut' }); G.to(fly, { color: f.color, duration: .35, delay: .34 });
  }
  const arrive = (t, at) => t.fromTo($$('.sk-404 i', page), { yPercent: 112 }, { yPercent: 0, duration: 1.05, stagger: .07, ease: 'elastic.out(1,.78)' }, at).fromTo($$('.sk-say > *', page), { y: 26, opacity: 0 }, { y: 0, opacity: 1, duration: .6, stagger: .07, ease: 'expo.out' }, at + .22);
  function end() { h1.style.visibility = ''; g().set(fly, { display: 'none' }); g().set(sheet, { clipPath: 'none', y: 0, opacity: 1 }); g().set(door, { opacity: 0 }); root.dataset.sky = 'page'; g().set([$('.sk-top'), $('.sk-rule')], { opacity: 0, y: -46 }); h1.focus({ preventScroll: true }); }
  function text(t) { h1.textContent = t; $('.sk-say b', page).textContent = w('t'); $('.sk-say span', page).textContent = w('s'); $('.sk-home', page).textContent = w('b'); }
  /* from one page to another: the sheet stays, only what is written on it changes */
  function turn(e, ev) {
    const t = words(e); if (t === here) { shake(); return; } const src = source(e, t), r = src.getBoundingClientRect(), cs = getComputedStyle(src), nav = e.closest('.sidebar nav a'); if (nav && nav.dataset.nav === 'accueil') return back();
    menu(nav || null); here = t; history.replaceState({ sky: t }, ''); const b = e.getBoundingClientRect(); window.KiwiSky.ripple(ev && ev.clientX || b.left, ev && ev.clientY || b.top, 1); const k = parseFloat(cs.fontSize) / parseFloat(getComputedStyle(h1).fontSize), G = g(); if (calm.matches) { text(t); return; }
    const old = fly.cloneNode(false), q = h1.getBoundingClientRect(), f = getComputedStyle(h1); old.textContent = h1.textContent; Object.assign(old.style, { display: 'block', font: f.font, letterSpacing: f.letterSpacing, left: q.left + 'px', top: q.top + 'px', width: q.width + 'px', color: f.color }); document.body.append(old); G.to(old, { y: -40, opacity: 0, duration: .3, ease: 'power2.in', onComplete: () => old.remove() });
    tl = G.timeline({ onComplete: () => { h1.style.visibility = ''; G.set(fly, { display: 'none' }); h1.focus({ preventScroll: true }); } }); tl.to($$('.sk-404 i', page), { yPercent: 112, duration: .26, stagger: .03, ease: 'power2.in' }, 0).to($$('.sk-say > *', page), { y: -16, opacity: 0, duration: .2 }, 0).add(() => { $('.sk-say b', page).textContent = w('t'); }, .3); text(t); flyFrom(src, r, cs, h1.getBoundingClientRect(), k); arrive(tl, .44);
  }
  const shake = () => g().fromTo(h1, { x: -7 }, { x: 0, duration: .6, ease: 'elastic.out(1.4,.3)' });
  function back() {
    if (!here) return; if (tl) { tl.progress(1); tl = null; } const G = g(); here = null; menu($('.sidebar nav a[data-nav="accueil"]')); const front = [$('.sk-top'), $('.sk-rule')]; root.dataset.sky = 'trip'; scrollTo(0, home0);
    const done = () => { page.inert = true; root.dataset.sky = 'home'; G.set(front, { clearProps: 'all' }); G.set(sheet, { y: 0, opacity: 1 }); window.KiwiSkyHome.place(); }; if (calm.matches) return done();
    const pr = page.getBoundingClientRect(), to = Math.min(pr.height, Math.max(0, homeTop() - pr.top)); window.KiwiSky.ripple(innerWidth * .6, innerHeight * .5, .8);
    tl = G.timeline({ onComplete: done }); tl.to($$('.sk-404 i', page), { yPercent: 112, duration: .32, stagger: { each: .03, from: 'end' }, ease: 'power2.in' }, 0).to([h1, ...$$('.sk-say > *', page)], { y: 22, opacity: 0, duration: .24, ease: 'power2.in', stagger: .02 }, 0)
      .to(sheet, { y: to, duration: .74, ease: 'expo.inOut' }, .1).fromTo(front, { opacity: 0, y: -46 }, { opacity: 1, y: 0, duration: .62, ease: 'expo.out' }, .46).add(() => window.KiwiSkyHome.again(), .5).to(sheet, { opacity: 0, duration: .3, ease: 'none' }, .66).set([h1, ...$$('.sk-say > *', page)], { clearProps: 'transform,opacity' });
  }
  const homeTop = () => { const r = $('.sk-rule').getBoundingClientRect(); return r.top; };

  function wire() {
    build(); const n = $('.sidebar nav'); if (n) { const p = document.createElement('i'); p.className = 'sk-nav'; p.setAttribute('aria-hidden', 'true'); n.prepend(p); glide(true); new MutationObserver(() => { if (!here && !$('.sidebar nav a.active')) menu($('.sidebar nav a[data-nav="accueil"]')); else if (!tl || !tl.isActive()) glide(true); }).observe(n, { childList: true, subtree: true }); }
    window.addEventListener('click', (e) => {
      const b = e.target.closest && e.target.closest('.app button,.app a,.app [role="button"],.app [data-action],.kw-tabbar button'); if (!b || b.closest('.sk-page') || b.matches(STAY) || b.disabled || e.metaKey || e.ctrlKey) return; e.preventDefault(); e.stopImmediatePropagation();
      if (b.matches('[data-nav="accueil"],[data-kw-tab="accueil"],.kw-topbar-brand,.brand,.brand *')) { if (here) { history.state && history.state.sky ? history.back() : back(); } else { scrollTo({ top: 0, behavior: calm.matches ? 'auto' : 'smooth' }); window.KiwiSkyHome.again(); } return; } go(b, e);
    }, true);
    window.addEventListener('submit', (e) => { const f = e.target.closest('.hai-input'); if (f) { e.preventDefault(); e.stopImmediatePropagation(); go($('.hai-send', f), null); } }, true);
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && here) history.state && history.state.sky ? history.back() : back(); if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('[role="button"]') && !e.target.matches('button,a')) { e.preventDefault(); e.stopImmediatePropagation(); e.target.click(); } }, true);
    addEventListener('popstate', (e) => { if (here && !(e.state && e.state.sky)) back(); });
    /* every press answers under the finger, at once */
    document.addEventListener('pointerdown', (e) => { const b = e.target.closest && e.target.closest('.app button:not([data-lens-item]),.app .kpi-m,.app .feed-row,.app .oppo-card'); if (!b || calm.matches || b.disabled) return; const big = b.offsetWidth > 260; g().to(b, { scale: big ? .985 : .94, duration: .12, ease: 'power2.out' }); const up = () => { g().to(b, { scale: 1, duration: .7, ease: 'elastic.out(1.1,.42)', clearProps: 'scale,transform' }); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); }; addEventListener('pointerup', up); addEventListener('pointercancel', up); });
    /* once the sheet has covered the sky, the top bar joins it */
    let solid = null; const bar = () => { const s = scrollY > innerHeight * .05 && homeTop() < 96; if (s !== solid) { solid = s; root.toggleAttribute('data-sk-solid', s); } window.KiwiSky.run(here ? true : homeTop() > -40 || innerWidth > 900); }; addEventListener('scroll', () => { if (!bar.q) { bar.q = true; requestAnimationFrame(() => { bar.q = false; bar(); }); } }, { passive: true }); bar();
  }
  if (window.KiwiSkyHome && window.KiwiSkyHome.up) wire(); else addEventListener('kiwi:sky-up', wire, { once: true });
})();
