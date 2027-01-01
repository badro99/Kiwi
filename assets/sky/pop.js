/* Kiwi · what opens from a button, under the living sky. Inert unless <html data-sky>.
 *
 * One surface for everything that opens over a page: it grows out of the button that was pressed, from
 * its exact shape, and goes back into it. The cross stands where the button stood, so the same place
 * opens and closes. Drawn once, then only uncovered (clip-path): nothing is laid out again on the way.
 *
 *   KiwiSkyPop.open({ from, w, cls, label, html, after(el, api), closed(), x })  → api { el, close(then), grow() }
 *   KiwiSkyPop.door(selector, (button, event) => …)   : what a press opens, before anything of today's hears it
 *   KiwiSkyPop.menu(button, [{ label, icon, active, danger, onClick }])          : the short list, same movement
 *
 * THE RULE (owner, 29 Dec 2026: « if something is not built specifically for kiwi 2.0 don't put it or make it
 * take to 404 »): in the local demo, a window of today's that nothing here has drawn is never shown. It is put
 * away before the first picture and its name opens the 404 (trip.js › missing). In a real shop it still opens. */
window.KiwiSkyPop = (function () {
  'use strict';
  const root = document.documentElement; if (!root.hasAttribute('data-sky') || root.classList.contains('kiwi-native')) return null;
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)], g = () => window.gsap, calm = matchMedia('(prefers-reduced-motion: reduce)'), trial = root.classList.contains('kiwi-local-demo');
  const W = { fr: { x: 'Fermer' }, en: { x: 'Close' }, ar: { x: 'إغلاق' } }, w = (k) => (W[root.lang] || W.fr)[k];
  const X = '<svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="m256-200-56-56 224-224-224-224 56-56 224 224 224-224 56 56-224 224 224 224-56 56-224-224-224 224Z"/></svg>';
  /* a weight on a spring, no bounce: it leaves the button at rest, so the eye sees it leave */
  const SP = (t) => (t >= 1 ? 1 : (1 - (1 + 9.2 * t) * Math.exp(-9.2 * t)) / .99897);
  let up = null; const doors = [], home = new WeakMap(); /* home: the button a surface came from */

  /* a passing notice stands above the foot of an open window, never on its buttons; it goes up with the window that opens, and down with the one that leaves */
  const lift = (c) => { const f = up && $('.fm-foot', up.el), b = up && up.box, hit = b && (document.dir === 'rtl' || root.dir === 'rtl' ? b.l < 414 : b.l + b.w > innerWidth - 414), y = f && !f.hidden && innerWidth > 820 && hit ? innerHeight - b.t - f.offsetTop - 14 : 0; c.style.translate = y > 0 ? `0 ${-y}px` : ''; }, lifts = () => $$('body>.kiwi-toasts').forEach(lift);
  /* a list of choices comes out of its whole field, label included, not of the word one pressed in it */
  const seat = (p) => (p.o.at && p.o.at.isConnected ? p.o.at : p.from);
  /* where it stands: its corner on the button, as large as the window allows */
  function place(p) {
    /* the button may have left with the window it stood in: this one stays where it is */ const r = p.r && !(p.from.isConnected && p.from.checkVisibility()) ? p.r : seat(p).getBoundingClientRect(), vw = innerWidth, vh = innerHeight, m = vw < 640 ? 8 : 14, W0 = Math.min(p.o.w || 440, vw - m * 2), end = r.left + r.width / 2 > vw / 2, mid = p.o.mid, over = !mid && p.o.over, low = !mid && !over && r.top > vh * .6, e = p.el;
    const pad = over ? 0 : r.height > 60 ? 0 : 14, left = Math.round(mid ? (vw - W0) / 2 : over ? Math.min(vw - m - W0, Math.max(m, r.left + (r.width - W0) / 2)) : end ? Math.max(m, Math.min(vw - m, r.right + pad) - W0) : Math.min(vw - m - W0, Math.max(m, r.left - pad)));
    e.style.width = W0 + 'px'; e.style.left = left + 'px'; e.style.maxHeight = ''; let top = Math.round(Math.max(m, r.top - pad)), max = vh - top - m; if (low) max = Math.min(vh - m * 2, r.bottom + pad - m); max = Math.min(max, p.o.h || 1e4); e.style.maxHeight = max + 'px';
    let h = p.o.fix ? max : Math.min(max, e.offsetHeight); if (p.o.fix) e.style.height = h + 'px'; /* a tall one takes the height it needs, wherever its button is: with no room below it moves up, with too little above it comes down over it */ if (p.o.tall && !over) { e.style.maxHeight = vh - m * 2 + 'px'; h = Math.min(vh - m * 2, e.offsetHeight); top = Math.round(Math.max(m, Math.min(low ? r.bottom + pad - h : top, vh - m - h))); } else if (low) top = Math.round(Math.max(m, Math.min(vh - m, r.bottom + pad) - h)); if (mid) top = Math.round(Math.max(m, (vh - h) * .42)); e.style.top = top + 'px'; Object.assign(p.sh.style, { left: left + 'px', top: top + 'px', width: W0 + 'px', height: h + 'px' });
    p.box = { l: left, t: top, w: W0, h }; p.r = r; const x = $('.pp-x', e); if (x && !p.o.x && !p.o.tall && Math.abs(r.width - r.height) < 6 && !low) { /* the button becomes the cross; too far from the corner, the cross goes there from it */ x.style.insetInlineEnd = x.style.left = x.style.top = ''; const bx = r.left + r.width / 2 - left - 22, by = r.top + r.height / 2 - top - 22, dx = bx - x.offsetLeft; p.dx = Math.abs(dx) > 26 ? dx : 0; if (!p.dx) { x.style.insetInlineEnd = 'auto'; x.style.left = bx + 'px'; x.style.top = by + 'px'; } }
    if (up === p) lifts();
  }
  const shut = (p) => { const r = p.from.isConnected && p.from.checkVisibility() ? seat(p).getBoundingClientRect() : p.r, b = p.box; return { t: Math.max(0, r.top - b.t), r: Math.max(0, b.l + b.w - r.right), b: Math.max(0, b.t + b.h - r.bottom), l: Math.max(0, r.left - b.l), k: Math.min(r.height / 2, 40) }; };
  const cut = (p) => { const c = p.c; p.el.style.clipPath = `inset(${c.t}px ${c.r}px ${c.b}px ${c.l}px round ${c.k}px)`; };

  /* a list longer than its place: what goes on past an edge fades there, no word is sliced */
  const edges = (el, b) => { const e = () => { const h = b.scrollHeight - b.clientHeight, t = b.scrollTop, n = (v) => Math.max(0, Math.min(34, v)) + 'px'; b.classList.toggle('ed', h > 1); if (h > 1) { b.style.setProperty('--et', el.classList.contains('big') ? '0px' : n(t)); b.style.setProperty('--eb', n(h - t)); } }; e(); b.addEventListener('scroll', e, { passive: true }); /* what it holds changes with what is typed */ if (window.ResizeObserver) { const o = new ResizeObserver(e); [...b.children].forEach((c) => o.observe(c)); } };
  function open(o) {
    const from = window.KiwiSkyRows ? window.KiwiSkyRows.stand(o.from) : o.from; /* pressed again, a button closes what it opened; a page's title is no button: one window simply follows the other */ if (up && up.from === from && !from.matches('h1,.topbar,body')) { up.api.close(); return null; } const under = o.nest && up; if (up && !under) up.api.close();
    const el = document.createElement('div'), sh = document.createElement('i'), veil = document.createElement('div'); veil.className = 'pp-veil' + (o.clear ? ' clear' : ''); sh.className = 'pp-sh'; el.className = 'pp ' + (o.cls || ''); el.setAttribute('role', o.role || 'dialog'); if (!o.role) el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', o.label || ''); el.tabIndex = -1;
    el.innerHTML = `<div class="pp-in">${o.html}</div>` + (o.x === false ? '' : `<button type="button" class="pp-x" aria-label="${w('x')}">${X}</button>`); document.body.append(veil, sh, el); if (under) [veil, sh, el].forEach((q, i) => { q.style.zIndex = 9003 + i; });
    const p = { o, el, sh, veil, from, under, c: null, tl: null }; up = p; home.set(el, from); from.setAttribute('aria-expanded', 'true');
    const api = p.api = { el, body: $('.pp-in', el), close: (then, fast) => close(p, then, fast), grow: (w) => regrow(p, w), melt: (then) => close(p, then, false, true), edges: (b) => edges(el, b), get up() { return up === p; } }; if (o.after) o.after(el, api); place(p); if (/(^|\s)(mn|bl|sh|me)(\s|$)/.test(o.cls || '')) edges(el, api.body); const x = $('.pp-x', el); if (x) x.onclick = () => api.close();
    /* two quick presses on the button that opens it are one: the second neither closes the window nor presses what has just come under the hand */
    const born = performance.now(), twice = (e) => e.timeStamp - born < 350; el.addEventListener('click', (e) => { if (e.detail > 1 && e.timeStamp - born < 600) { e.preventDefault(); e.stopPropagation(); } }, true);
    veil.addEventListener('pointerdown', (e) => { e.preventDefault(); if (!twice(e)) api.close(); }); veil.addEventListener('wheel', (e) => e.preventDefault(), { passive: false }); veil.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
    p.key = (e) => { if (up !== p) return; if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); if (!(o.back && o.back())) api.close(); } else if (e.key === 'Tab') { const F = $$('button,a[href],input,select,textarea,[tabindex="0"]', el).filter((q) => !q.disabled && q.checkVisibility()); if (!F.length) return; const a = document.activeElement, i = F.indexOf(a); if (e.shiftKey ? i <= 0 : i === F.length - 1) { e.preventDefault(); F[e.shiftKey ? F.length - 1 : 0].focus(); } } }; addEventListener('keydown', p.key, true);
    p.size = () => { clearTimeout(p.sz); p.sz = setTimeout(() => { if (!p.gone && innerWidth !== p.vw) api.close(null, true); }, 140); }; p.vw = innerWidth; addEventListener('resize', p.size);
    if (window.KiwiSky && !calm.matches && !o.quiet) { const r = p.r; window.KiwiSky.ripple(o.at ? o.at.clientX || r.left + r.width / 2 : r.left + r.width / 2, o.at ? o.at.clientY || r.top + r.height / 2 : r.top + r.height / 2, o.wave || .9); }
    (o.focus ? $(o.focus, el) || el : el).focus({ preventScroll: true });
    if (calm.matches || !g()) { el.style.opacity = sh.style.opacity = veil.style.opacity = 1; if (o.shown) o.shown(); return api; }
    /* the two far sides do not leave together: it pours out of the button rather than being unfolded */
    const G = g(), z = p.c = shut(p), far = z.l > z.r ? 'l' : 'r', near = far === 'l' ? 'r' : 'l', deep = z.b > z.t ? 'b' : 't', high = deep === 'b' ? 't' : 'b', R = innerWidth < 640 ? 32 : 36; cut(p); el.style.opacity = 1; el.style.transformOrigin = `${p.r.left + p.r.width / 2 - p.box.l}px ${p.r.top + p.r.height / 2 - p.box.t}px`;
    const parts = $$('[data-r]', el), tl = p.tl = G.timeline({ onUpdate: () => cut(p), onComplete: () => { el.style.clipPath = ''; p.tl = null; if (o.shown) o.shown(); } }), d = o.small ? .8 : 1;
    tl.to(z, { [far]: 0, duration: .62 * d, ease: SP }, 0).to(z, { [deep]: 0, duration: .78 * d, ease: SP }, .04 * d).to(z, { [near]: 0, [high]: 0, duration: .46 * d, ease: SP }, 0).to(z, { k: R, duration: .5 * d, ease: SP }, 0)
      .to(veil, { opacity: 1, duration: .4, ease: 'none' }, 0).fromTo(sh, { opacity: 0 }, { opacity: 1, duration: .5, ease: 'power1.inOut' }, .32).fromTo(el, { scale: .97 }, { scale: 1, duration: .8 * d, ease: 'elastic.out(1,.62)', clearProps: 'transform' }, 0);
    if (x) { tl.fromTo(x, { opacity: 0, rotate: -90, scale: .5 }, { opacity: 1, rotate: 0, scale: 1, duration: .5, ease: 'back.out(1.6)', clearProps: p.dx ? 'opacity' : 'transform,opacity' }, .06); if (p.dx) tl.fromTo(x, { x: p.dx }, { x: 0, duration: .7, ease: 'expo.out', clearProps: 'transform' }, .06); }
    if (parts.length) G.fromTo(parts, { y: 26, opacity: 0 }, { y: 0, opacity: 1, duration: .72, delay: .16, stagger: Math.min(.05, .34 / parts.length), ease: 'expo.out', clearProps: 'transform,opacity' });
    if (o.enter) o.enter(tl, el); return api;
  }
  /* its contents changed height: the lower edge follows */
  /* it follows what it holds, in height and, from one window to the next, in width: larger, it opens from where it stood; narrower, what is left of it folds away behind */
  function regrow(p, w) {
    if (up !== p || p.o.fix) return; const a = p.box, wide = w && p.o.w !== w; if (wide) p.o.w = w; p.el.style.height = ''; place(p); const b = p.box; if (Math.abs(b.h - a.h) < 2 && b.w === a.w || calm.matches || !g() || p.tl) return;
    const c = p.c = { t: Math.max(0, a.t - b.t), r: Math.max(0, b.l + b.w - a.l - a.w), b: Math.max(0, b.t + b.h - a.t - a.h), l: Math.max(0, a.l - b.l), k: 36 };
    if (b.w < a.w) { const q = p.el.cloneNode(false), z = { t: 0, r: 0, b: 0, l: 0 }; q.removeAttribute('id'); q.setAttribute('aria-hidden', 'true'); q.inert = true; Object.assign(q.style, { left: a.l + 'px', top: a.t + 'px', width: a.w + 'px', height: a.h + 'px', maxHeight: 'none', pointerEvents: 'none' }); p.el.before(q); g().to(z, { t: Math.max(0, b.t - a.t), r: Math.max(0, a.l + a.w - b.l - b.w), b: Math.max(0, a.t + a.h - b.t - b.h), l: Math.max(0, b.l - a.l), duration: .46, ease: 'expo.out', onUpdate() { q.style.clipPath = `inset(${z.t}px ${z.r}px ${z.b}px ${z.l}px round 36px)`; }, onComplete: () => q.remove() }); }
    if (c.t + c.r + c.b + c.l > 0) { cut(p); g().to(c, { t: 0, r: 0, b: 0, l: 0, duration: .5, ease: 'expo.out', onUpdate: () => cut(p), onComplete: () => { p.el.style.clipPath = ''; } }); }
  }
  /* melt: what was chosen opens a page. The surface does not go back to its button, it stays white where it is and the page grows from it (trip.js) */
  function close(p, then, fast, melt) {
    if (p.gone) return; if (up !== p && up && up.under === p) up.api.close(null, true); p.gone = true; if (up === p) { up = p.under && !p.under.gone ? p.under : null; lifts(); } if (p.o.leave) p.o.leave(); removeEventListener('keydown', p.key, true); removeEventListener('resize', p.size); const { el, sh, veil, from, o } = p, G = g(); from.setAttribute('aria-expanded', 'false'); el.inert = true; veil.style.pointerEvents = 'none';
    const end = () => { el.remove(); sh.remove(); veil.remove(); if (o.closed) o.closed(); }; if ((!up || p.under) && el.contains(document.activeElement)) { const f = from.matches('button,a,input,[tabindex]') ? from : null; /* opened by hand: the button takes its place back without a sign; from the keyboard, it shows where it is */ if (f) f.focus({ preventScroll: true, focusVisible: !(o.at && o.at.detail > 0) }); } if (then) then();
    if (fast || calm.matches || !G) return end(); if (p.tl) p.tl.kill(); G.killTweensOf([el, sh, veil, ...$$('[data-r]', el)]); const z = p.c = p.tl && p.c ? p.c : { t: 0, r: 0, b: 0, l: 0, k: 36 }, to = shut(p), D = .4;
    if (melt) { G.timeline({ onUpdate: () => cut(p), onComplete: end }).to([$('.pp-in', el), $('.pp-x', el)].filter(Boolean), { opacity: 0, duration: .2, ease: 'power1.out' }, 0).to([sh, veil], { opacity: 0, duration: .3, ease: 'none' }, 0).to(el, { opacity: 0, duration: .16, ease: 'none' }, .2); return; }
    G.timeline({ onUpdate: () => cut(p), onComplete: end }).to($('.pp-in', el), { opacity: 0, duration: .16, ease: 'power1.in' }, 0).to($('.pp-x', el) || {}, { opacity: 0, rotate: 60, duration: .2 }, .06).to([sh, veil], { opacity: 0, duration: .22, ease: 'none' }, 0).to(z, { ...to, duration: D, ease: 'power3.inOut' }, 0).to(el, { opacity: 0, duration: .1, ease: 'none' }, D - .08)
      .add(() => { if (from.isConnected) G.fromTo(from, { scale: .9 }, { scale: 1, duration: .7, ease: 'elastic.out(1.1,.45)', clearProps: 'scale,transform' }); }, D - .06);
  }

  /* ── presses ── */
  const door = (sel, f) => { doors.push([sel, f]); };
  addEventListener('click', (e) => { if (!root.hasAttribute('data-sky') || !e.target.closest || e.metaKey || e.ctrlKey) return; for (const [s, f] of doors) { const b = e.target.closest(s); if (b && !b.closest('.pp') && f(b, e) !== false) { e.preventDefault(); e.stopImmediatePropagation(); return; } } }, true);

  /* ── the short list ── */
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  const TICK = '<svg class="tk" viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="M382-240 154-468l57-57 171 171 367-367 57 57-424 424Z"/></svg>';
  function menu(b, items, closed) {
    const L = items.filter((i) => !i.sep && !i.head), a = open({ from: b, nest: !!(up && up.el.contains(b)), w: Math.max(230, Math.min(360, b.getBoundingClientRect().width + 28)), cls: 'mn', role: 'menu', x: false, small: true, quiet: true, clear: true, closed, html: L.map((it, i) => `<button type="button" role="menuitem" data-n="${i}" class="${it.active ? 'on' : ''}${it.danger ? ' no' : ''}"${it.disabled ? ' disabled' : ''}>${it.sky || ''}<span>${esc(it.label)}</span>${it.n ? `<em>${esc(it.n)}</em>` : ''}${it.active ? TICK : ''}</button>`).join('') }); if (!a) return () => {};
    const F = $$('button', a.el), go = (n) => F[(n + F.length) % F.length].focus(), i0 = Math.max(0, L.findIndex((i) => i.active)); F[i0].focus({ preventScroll: true }); F[i0].scrollIntoView({ block: 'nearest' });
    a.el.addEventListener('click', (e) => { const q = e.target.closest('[data-n]'); if (q) { const f = L[+q.dataset.n].onClick; a.close(() => { if (f) f(); }); } }); a.el.addEventListener('keydown', (e) => { const i = F.indexOf(document.activeElement); if (e.key === 'ArrowDown') go(i + 1); else if (e.key === 'ArrowUp') go(i - 1); else if (e.key === 'Home') go(0); else if (e.key === 'End') go(F.length - 1); else return; e.preventDefault(); }); return a.close;
  }

  /* ── the rule ── */
  const OLD = '.kiwi-backdrop,.kiwi-drawer-backdrop,.kb-overlay-backdrop,.kiwi-menu,.venue-dropdown,.profile-dropdown,[role=dialog],[role=alertdialog]', MINE = '.pp,.pp-veil,.pp-sh,.dr-popover,.sk-page,.lock,[data-sk-ok],kiwi-ai,.kiwi-toast,.kiwi-fullpage,.inv-overlay,.inv-toast';
  const isOld = (n) => n.nodeType === 1 && n.parentElement === document.body && !n.matches(MINE) && (n.matches(OLD) || n.childElementCount < 6 && !!n.querySelector(':scope>[role=dialog],:scope>[role=alertdialog]') && !n.matches('.app,script,style'));
  let pressed = null, keyed = false; addEventListener('keydown', (e) => { if (e.metaKey || e.ctrlKey || e.key.length > 1 || e.key === ' ' || e.target.closest && e.target.closest('input,textarea,select,[contenteditable]')) return; pressed = null; keyed = true; }, true); addEventListener('pointerdown', () => { keyed = false; }, { capture: true, passive: true }); const press = (e) => { const b = e.target.closest && e.target.closest('button,a,[role=button],[data-action]'); /* a press passed on to what is hidden is not where the eye is */ if (b && (e.isTrusted || b.getBoundingClientRect().width > 2 && b.checkVisibility({ visibilityProperty: true, opacityProperty: true }))) pressed = b; };
  addEventListener('kw:trip', () => { if (up) up.api.close(); });
  const origin = (b) => { for (let i = 0; b && i < 4; i++) { const q = b.closest('.pp'); if (!q || up && up.el === q) break; b = home.get(q); } return b; }; /* click too: that is how a key presses */ for (const k of ['pointerdown', 'click']) addEventListener(k, press, { capture: true, passive: true });
  const named = (n) => { const h = n.querySelector('h1,h2,h3,.kiwi-menu-head'), t = h && h.textContent.trim() || n.getAttribute('aria-label') || (n.querySelector('[aria-label]') || { getAttribute() {} }).getAttribute('aria-label') || pressed && (pressed.textContent.trim() || pressed.getAttribute('aria-label')) || ''; return t.replace(/\s+/g, ' ').slice(0, 44); };
  function refuse(n, from) { /* in the demo: the page that says it is coming. In a real shop: today's window, as it is */
    if (!trial) return; n.style.setProperty('display', 'none', 'important'); const t = named(n); setTimeout(() => { const c = n.__kiwiClose || (() => { const b = n.querySelector('.kiwi-modal-close,.kiwi-drawer-close,[data-dismiss]'); if (b) b.click(); else n.remove(); }); try { c(); } catch (_) { n.remove(); } setTimeout(() => n.remove(), 320); if (window.KiwiSkyTrip) window.KiwiSkyTrip.missing(t, from); }, 0);
  }
  /* a list of choices a page of today's opens by itself (interactive.js keeps its own): the same choices, drawn here. Its lines still do what they did; left without a choice, it is told to go away */
  function borrow(n, from) {
    n.style.setProperty('display', 'none', 'important'); const L = $$('.kiwi-menu-item', n).map((x) => ({ label: (x.querySelector('span') || x).textContent.trim(), active: x.classList.contains('active'), danger: x.classList.contains('danger'), onClick: () => x.click() })), off = () => { /* out of the page first: nobody else hears this Escape */ n.remove(); n.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); };
    if (!L.length || !from || !from.isConnected) { off(); refuse(n, from); return; } /* a whole line was pressed: the list grows from the value it changes */ menu(from.querySelector('[data-at]') || from, L, off);
  }
  function rule() {
    /* a passing notice never stands on the button one is about to press: it goes above the foot of the window that is up */
    const notices = (c) => { const said = () => { if (window.KiwiSkyWords && root.hasAttribute('data-sky')) window.KiwiSkyWords.house(c); lift(c); }; said(); new MutationObserver((L) => { if (L.some((m) => m.addedNodes.length)) said(); }).observe(c, { childList: true }); }; $$('body>.kiwi-toasts').forEach(notices);
    new MutationObserver((L) => { if (!root.hasAttribute('data-sky')) return; for (const m of L) for (const n of m.addedNodes) if (n.nodeType === 1 && n.matches('.kiwi-toasts')) notices(n); else if (isOld(n)) { const F = window.KiwiSkyForm, from = origin(pressed); if (n.matches('.kiwi-menu')) borrow(n, from); else if (!F || !F.take(n, from)) refuse(n, from); } }).observe(document.body, { childList: true });
  }
  if (document.body) rule(); else addEventListener('DOMContentLoaded', rule, { once: true });
  /* a list of choices asked for by any page is drawn here */
  function lend() { const K = window.Kiwi; if (!K || !K.menu) return void setTimeout(lend, 200); const was = K.menu; K.menu = (b, items) => (root.hasAttribute('data-sky') ? menu(window.KiwiSkyForm && window.KiwiSkyForm.twin(b) || b, items) : was(b, items)); }
  lend();
  return { open, door, menu, refuse, esc, get up() { return !!up; }, get keyed() { return keyed; }, close: () => { if (up) up.api.close(); }, /* what it holds came in late, and taller */ grow: () => { if (up) up.api.grow(); } };
})();
