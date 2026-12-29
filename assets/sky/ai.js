/* Kiwi · Kiwi AI under the living sky. Inert unless <html data-sky>.
 *
 * The assistant is the product's own (assets/kiwi-ai/): its answers, its cards and its doors are untouched.
 * This file gives it the clothes of the sky and the same journey as every other page: what is on the sky
 * leaves, the sky stays, and the button that was pressed becomes the question bar.
 *
 * dress()  : assets/sky/ai.css, read from the page's own <link id="sk-ai-css"> (never applied to the page
 *            itself, media="not all") and laid over the assistant's sheet inside its shadow root.
 * mood()   : where the question bar stands and whether the white sheet is up, read from what the assistant
 *            shows; whatever has moved glides from where it was. Only transforms and opacity ever move.
 * In the sample shop, where the real door stays shut (assets/kiwi-ai/host.js › can), start() opens the same
 * assistant and lends it the sample tickets (assets/sky/ai-shop.js). A real shop never passes here. */
window.KiwiSkyAI = (function () {
  'use strict';
  const root = document.documentElement, $ = (s, r = document) => r.querySelector(s), calm = matchMedia('(prefers-reduced-motion: reduce)'); if (!root.hasAttribute('data-sky')) return null;
  const trial = root.classList.contains('kiwi-local-demo'), DOOR = '[data-action="open-assistant"],[data-action="nav-assistant"],.sidebar nav [data-nav="assistant"],.ai-btn,.kwm-ai,[data-kw-tab="ai"]';
  let sheet = null, door = null, at = null, live = null, tints = [];

  function dress(el) {
    const link = document.getElementById('sk-ai-css'); if (!link || !link.sheet || !('adoptedStyleSheets' in el.root)) return false;
    if (!sheet) { sheet = new CSSStyleSheet(); sheet.replaceSync([...link.sheet.cssRules].map((r) => r.cssText).join('\n')); } if (!el.root.adoptedStyleSheets.includes(sheet)) el.root.adoptedStyleSheets = [...el.root.adoptedStyleSheets, sheet]; return true;
  }
  const metas = () => [...document.querySelectorAll('meta[name="theme-color"]')], GLIDE = 'cubic-bezier(.32,.72,0,1)', EXPO = 'cubic-bezier(.16,1,.3,1)', wide = () => innerWidth >= 720;
  const seat = (f) => { let b = null; try { b = f && f(); } catch (_) { /* the button is gone */ } return b && b.width > 8 && b.x + b.width > 0 && b.y + b.height > 0 && b.x < innerWidth && b.y < innerHeight ? b : null; };

  /* ── where everything stands ── */
  const known = new WeakMap(), page = (el) => el.view.querySelector(':scope > :not(.passing)');
  function mood(el, quick) {
    const k = el.k, m = known.get(k); if (!k || !m) return; const C = k.classList, v = k.dataset.view, P = page(el), blank = v === 'talk' && !!k.querySelector('.thread > .blank'), day = (v === 'home' || v === 'tax') && P, cols = day && P.querySelector('.hero ~ .cols'), iv = v === 'tax' && !cols && !!k.querySelector('.iv'), big = wide();
    const y = el.stage.scrollTop, lead = big && (blank || v === 'home' && !!cols), up = lead && y <= 12, sheet = !blank && !iv && !cols, set = (c, on) => { if (C.contains(c) !== !!on) C.toggle(c, !!on); }, bar = el.form, moved = up !== m.up || sheet !== m.sheet || v !== m.v || big !== m.big;
    if (moved) {
      const b = m.v && bar.getBoundingClientRect(), edge = m.edge, was = m.sheet, from = m.v; bar.getAnimations().forEach((a) => { if (!('transitionProperty' in a)) a.cancel(); });
      set('sk-blank', blank); set('sk-iv', iv); set('sk-lead', lead); set('sk-up', up); set('sk-sheet', sheet); Object.assign(m, { up, sheet, v, big }); if (lead) seatBar(el, blank);
      if (b && !quick && !calm.matches) {
        const c = bar.getBoundingClientRect(); if (Math.abs(b.y - c.y) > 2 || Math.abs(b.x - c.x) > 2) bar.animate([{ translate: `${b.x - c.x}px ${b.y - c.y}px` }, { translate: '0 0' }], { duration: 640, easing: GLIDE });
        if (sheet !== was) { const top = k.getBoundingClientRect().height * (sheet ? 1 : 0), now = cols ? cols.getBoundingClientRect().top : innerHeight, s = sheet ? [edge || top, 0] : [0, now]; k.animate([{ translate: `0 ${s[0]}px` }, { translate: `0 ${s[1]}px` }], { duration: 620, easing: GLIDE, pseudoElement: '::before' }); }
        if (v !== from) words(el, was && !sheet, sheet !== was ? 170 : 40);
      } else if (b && v !== from) el.stage.scrollTop = 0;
    } else if (lead && y <= 12) seatBar(el, blank);
    const top = cols ? cols.getBoundingClientRect().top : sheet ? 0 : innerHeight; if (cols) m.edge = top; else if (!sheet) m.edge = 0; set('sk-solid', !sheet && top < (innerWidth < 1100 ? 54 : 46)); set('sk-veil', !up && !iv && !blank && (sheet || top < innerHeight - 170));
  }
  /* what goes up towards the top bar dissolves before it reaches it: nothing is ever read through the logo or the tabs */
  function thin(el) {
    const m = known.get(el.k), P = page(el), v = el.k.dataset.view, L = (v === 'home' || v === 'tax') && P ? [...P.querySelectorAll(':scope > .title, .hero > .hl > *, .hero > .day')] : [], y = el.stage.scrollTop; if (y < 1 && !m.thin) return; m.thin = y >= 1; const bar = innerWidth < 720 ? 60 : innerWidth < 1100 ? 74 : 40;
    L.map((n) => { const b = n.getBoundingClientRect(), day = n.classList.contains('day'); return [n, y < 1 ? 1 : Math.max(0, Math.min(1, day ? (b.top - bar + 64) / 84 : (b.top - bar * .62) / 46))]; }).forEach(([n, o]) => { const t = o > .995 ? '' : o.toFixed(3); if (n.style.opacity !== t) n.style.opacity = t; });
  }
  /* under the greeting, whatever its length */
  function seatBar(el, blank) { const t = el.view.querySelector(blank ? '.blank h2' : '.view > :not(.passing) > .title:not(:empty)') || el.view.querySelector('.hero.empty p'); if (!t) return; const y = Math.round(t.getBoundingClientRect().bottom - el.k.getBoundingClientRect().top + el.stage.scrollTop + 30) + 'px'; if (known.get(el.k).y !== y) { known.get(el.k).y = y; el.k.style.setProperty('--sk-y', y); } }
  /* the words of the page that has just come: one after another, from below */
  function words(el, down, wait) {
    const P = page(el); if (!P || calm.matches) return; const L = ['.title', '.hero.empty h1', '.hl', '.day', '.mt', '.memo', '.blank h2', '.blank .asks button', '.ivt', '.ivq', '.ivn', '.iv .opt', '.me', '.it'].flatMap((s) => [...P.querySelectorAll(s)]).slice(0, 16);
    L.forEach((n, i) => n.animate([{ opacity: 0, transform: 'translateY(26px)' }, { opacity: 1, transform: 'none' }], { duration: 560, delay: wait + i * 34, easing: EXPO, fill: 'backwards' }));
    const c = P.querySelector('.hero ~ .cols'); if (c && !down) c.animate([{ transform: 'translateY(38vh)' }, { transform: 'none' }], { duration: 760, easing: EXPO, fill: 'backwards' }); if (c) [...c.children].forEach((n, i) => n.animate([{ opacity: 0, transform: 'translateY(22px)' }, { opacity: 1, transform: 'none' }], { duration: 560, delay: wait + 110 + i * 60, easing: EXPO, fill: 'backwards' }));
  }
  function tend(el) {
    if (known.has(el.k)) return; known.set(el.k, { up: null, sheet: null, v: '', big: null, edge: 0 }); let q = 0; const soon = () => { if (!q) q = requestAnimationFrame(() => { q = 0; if (el.k) { mood(el); thin(el); } }); };
    new MutationObserver(() => mood(el)).observe(el.k, { attributes: true, attributeFilter: ['class', 'data-view'] }); new MutationObserver(() => { hop(el); if (el.k.dataset.view !== 'talk' || known.get(el.k).up || el.k.classList.contains('sk-blank')) mood(el); }).observe(el.view, { childList: true, subtree: true });
    el.stage.addEventListener('scroll', soon, { passive: true }); new ResizeObserver(() => mood(el, true)).observe(el.k);
  }

  /* ── coming and going ── */
  /* the page's giant number and the assistant's are the same number: it makes the way, it is never written twice */
  const digits = (n) => n.textContent.replace(/\D/g, '');
  function hop(el) {
    const m = known.get(el.k), h = m && m.hop; if (!h) return; const s = el.view.querySelector(':scope > :not(.passing) .hn strong:not(.none)'); if (!s || !digits(s)) return; m.hop = null; if (performance.now() > h.till || digits(s) !== h.said) return;
    const c = s.getBoundingClientRect(), rtl = el.k.dir === 'rtl', k = h.size / parseFloat(getComputedStyle(s).fontSize), u = s.querySelector('span'), o = rtl ? '100% 50%' : '0 50%'; root.toggleAttribute('data-sk-hop', true);
    s.animate([{ transformOrigin: o, opacity: 1, transform: `translate(${rtl ? h.at.right - c.right : h.at.left - c.left}px, ${h.at.y + h.at.height / 2 - c.y - c.height / 2}px) scale(${k})` }, { transformOrigin: o, opacity: 1, transform: 'none' }], { duration: 720, easing: GLIDE }); if (u) u.animate([{ opacity: 0 }, { opacity: 0, offset: .55 }, { opacity: 1 }], { duration: 720 });
    /* the lines around it wait until it has landed: nothing is ever written under it */
    const H = s.closest('.hl'); if (H) [...s.parentElement.children, ...H.children].filter((n) => !n.contains(s)).forEach((n, i) => n.animate([{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: 460, delay: 330 + i * 50, easing: EXPO, fill: 'backwards' }));
  }
  function arrive(el) {
    const S = window.KiwiSky, b = seat(el.skFrom), p = at || (b ? { x: b.x + b.width / 2, y: b.y + b.height / 2 } : { x: innerWidth * .8, y: 40 }), k = el.k; if (S) { S.run(true); if (!calm.matches) S.ripple(p.x, p.y, 1.3); } root.toggleAttribute('data-sk-ai', true); k.classList.remove('enter');
    /* the phone's own bar wears the sky, not the assistant's green */
    requestAnimationFrame(() => { if (!root.classList.contains('kiwi-ai-open')) return; const c = getComputedStyle(root).getPropertyValue('--sk-bg').trim(); tints = metas().map((m) => m.content); if (c) metas().forEach((m) => { m.content = c; }); });
    const big = root.dataset.sky === 'home' && $('.sk-top .sk-num'), g = big && big.getBoundingClientRect(); if (calm.matches) return; if (g && g.top > 50 && g.bottom < innerHeight) { known.get(k).hop = { at: g, size: parseFloat(getComputedStyle(big).fontSize), said: digits(big), till: performance.now() + 140 }; hop(el); }
    const bar = el.form, r = bar.getBoundingClientRect(), rtl = k.dir === 'rtl';
    /* the button that was pressed becomes the question bar */
    if (b) bar.animate([{ translate: `${b.x - r.x}px ${b.y - r.y}px`, clipPath: `inset(0px ${Math.max(0, r.width - b.width)}px ${Math.max(0, r.height - b.height)}px 0px round 38px)` }, { translate: '0px 0px', clipPath: 'inset(-70px -70px -90px -70px round 99px)' }], { duration: 720, easing: GLIDE });
    else bar.animate([{ opacity: 0, translate: '0 40px' }, { opacity: 1, translate: '0 0' }], { duration: 620, easing: EXPO });
    const side = el.rail; if (innerWidth >= 1100) [...side.children].forEach((n, i) => n.animate([{ opacity: 0, transform: `translateX(${rtl ? 26 : -26}px)` }, { opacity: 1, transform: 'none' }], { duration: 560, delay: 60 + i * 40, easing: EXPO, fill: 'backwards' }));
    k.querySelectorAll('.top > *').forEach((n) => n.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, delay: 160, fill: 'backwards' })); if (known.get(k).sheet) k.animate([{ translate: '0 100%' }, { translate: '0 0' }], { duration: 720, easing: GLIDE, pseudoElement: '::before' }); words(el, false, 150);
  }
  /* back to its button: the bar alone makes the way, the page is already there */
  function leave(el) {
    const S = window.KiwiSky, b = seat(el.skFrom), r = el.form.getBoundingClientRect(), look = getComputedStyle(el.form); root.removeAttribute('data-sk-ai'); root.removeAttribute('data-sk-hop'); at = null;
    if (calm.matches) return; if (S) S.ripple(b ? b.x + b.width / 2 : innerWidth * .6, b ? b.y + b.height / 2 : innerHeight * .45, .8);
    if (b && r.width) { const g = document.createElement('i'); g.setAttribute('aria-hidden', 'true'); g.style.cssText = `position:fixed;z-index:10001;left:${r.x}px;top:${r.y}px;width:${r.width}px;height:${r.height}px;border-radius:38px;background:${look.backgroundColor};pointer-events:none`; document.body.append(g); g.animate([{ translate: '0px 0px', clipPath: 'inset(0px 0px 0px 0px round 38px)', opacity: 1 }, { opacity: 1, offset: .62 }, { translate: `${b.x - r.x}px ${b.y - r.y}px`, clipPath: `inset(0px ${Math.max(0, r.width - b.width)}px ${Math.max(0, r.height - b.height)}px 0px round 38px)`, opacity: 0 }], { duration: 460, easing: GLIDE }).finished.then(() => g.remove(), () => g.remove()); }
    if (root.dataset.sky === 'home' && scrollY < 40 && window.KiwiSkyHome) window.KiwiSkyHome.again(); setTimeout(() => window.dispatchEvent(new Event('scroll')), 620); /* trip.js decides again whether the sky must keep moving */
  }
  /* the element declares itself at its first opening: it is dressed before it draws, so nothing is ever seen in green */
  const reg = customElements, was = reg.define;
  function wear(C) {
    const o = C.prototype.open, c = C.prototype.close;
    C.prototype.open = function (x = {}) { const first = !this.isConnected || !root.classList.contains('kiwi-ai-open'), ok = root.hasAttribute('data-sky') && dress(this); if (ok && x.from) { this.skFrom = x.from; x = { ...x, from: () => null }; } const r = o.call(this, x); if (ok) { tend(this); mood(this, true); if (first) arrive(this); } return r; };
    C.prototype.close = function () { const on = !this.going && root.hasAttribute('data-sk-ai'); if (on) leave(this); return c.call(this); };
  }
  if (reg.get('kiwi-ai')) wear(reg.get('kiwi-ai')); else reg.define = function (name, C, o) { if (name === 'kiwi-ai') { delete reg.define; if (reg.define !== was) reg.define = was; wear(C); } return was.call(reg, name, C, o); };
  document.addEventListener('pointerdown', (e) => { at = { x: e.clientX, y: e.clientY }; }, { capture: true, passive: true });

  /* ── the sample shop ── */
  let kit = null; const load = () => kit || (kit = new Promise((ok, no) => { const s = document.createElement('script'); s.src = new URL('assets/kiwi-ai/kiwi-ai.js', document.baseURI).href; s.onload = () => ok(window.KiwiAI); s.onerror = () => { kit = null; s.remove(); no(new Error('kiwi-ai')); }; document.head.append(s); }));
  const rect = () => { const d = door && door.isConnected ? door : $('.topbar .ai-btn'), r = d && d.getBoundingClientRect(); return r && r.width ? { x: r.x, y: r.y, width: r.width, height: r.height, icon: (() => { const i = $('.ai-btn-ico', d); return i && i.getBoundingClientRect(); })() } : null; };
  /* « voir la page » : the assistant leaves, then the menu takes its usual road */
  const PAGES = { team: ['equipe'], menu: ['menu', 'products', 'inventory', 'services', 'stock'], charges: ['expenses', 'depenses'] };
  const visit = (name) => { const k = String(name).replace(/^nav-/, ''), a = (PAGES[k] || [k]).map((x) => $(`.sidebar nav :is([data-nav="${x}"],[data-action="${x}"])`)).find((x) => x && x.style.display !== 'none'), H = window.Kiwi.handlers; setTimeout(() => { if (a) a.click(); else if (H['nav-' + k] || H[name]) (H['nav-' + k] || H[name])(); }, 260); };
  async function start(ask, from) {
    const S = window.KiwiSkyAIShop; if (!S) return; door = from || door; let K; try { K = await load(); } catch (_) { return; } const V = window.KiwiVenue.getCurrentVenueData() || {}, own = 'kiwi-sky-sample';
    /* no AI answers for a shop that does not exist: its own private mode says so, on its own switch */
    try { localStorage.setItem('kiwiAiCloud:' + own, 'off'); } catch (_) { /* memory only */ }
    const fresh = !root.classList.contains('kiwi-ai-open'), who = ($('.sk-hi b') || { textContent: '' }).textContent.trim().split(/\s+/).slice(1).join(' ')
    live = K.open({ merchant: String(V.id || 'demo'), account: own, person: '', lang: (root.lang || 'fr').slice(0, 2), dark: root.dataset.theme === 'dark', who, from: rect, call: S.call, fetch: S.fetch, host: { save: () => { throw Object.assign(new Error('nohost'), { code: 'nohost' }); }, page: visit }, onclose: shut, ...(ask ? { ask } : {}) });
    if (fresh) { root.style.overflow = 'hidden'; history.pushState({ ...(history.state || {}), skai: 1 }, ''); }
  }
  function shut() { root.style.overflow = ''; metas().forEach((m, i) => { if (tints[i]) m.content = tints[i]; }); const s = history.state; live = null; if (s && s.skai) history.back(); }
  if (trial) {
    /* the year behind this shop is added up while nobody is waiting, a day at a time */
    const calmly = (f) => (window.requestIdleCallback ? requestIdleCallback(f, { timeout: 4000 }) : setTimeout(() => f({ timeRemaining: () => 6 }), 60)); setTimeout(() => { if (window.KiwiSkyAIShop) window.KiwiSkyAIShop.warm(calmly); }, 2600);
    addEventListener('popstate', (e) => { if (live && !(e.state && e.state.skai)) { if (live.back()) history.pushState({ ...(history.state || {}), skai: 1 }, ''); else live.close(); } });
    const early = (e) => { if (e.target.closest && e.target.closest(DOOR + ',.ns-form')) load().catch(() => {}); }; document.addEventListener('pointerdown', early, { capture: true, passive: true }); document.addEventListener('focusin', early, true); document.addEventListener('pointerover', (e) => { if (e.target.closest && e.target.closest(DOOR)) { load().catch(() => {}); if (window.KiwiSkyAIShop) window.KiwiSkyAIShop.ahead(calmly); } }, { passive: true });
    addEventListener('click', (e) => {
      const t = e.target.closest ? e.target : null, d = t && t.closest(DOOR), c = t && t.closest('.ns-form button[data-go]'); if (!d && !c || e.metaKey || e.ctrlKey) return; e.preventDefault(); e.stopImmediatePropagation();
      if (d) return void start('', d); const f = c.closest('.ns-form'), i = $('input', f), q = c.dataset.go === 'send' ? i.value.trim() : c.dataset.word; i.value = ''; start(q, c.dataset.go === 'send' ? $('label', f) : c);
    }, true);
    addEventListener('submit', (e) => { const f = e.target.closest && e.target.closest('.ns-form'); if (!f) return; e.preventDefault(); e.stopImmediatePropagation(); const i = $('input', f), q = i.value.trim(); i.value = ''; i.blur(); start(q, $('label', f)); }, true);
  }
  return Object.freeze({ start, trial });
})();
