/* Kiwi · the code screen under the living sky, and the way in.
 *
 * It verifies nothing and keeps nothing. The four cells, the field, the messages
 * and the decision stay those of dashboard.html; this file only draws them: the
 * shop's name, what to do, four dots, and the keypad everyone knows from a phone,
 * which types into the shipped field.
 *
 * One story: a key lets a drop go, the drop fills the NEXT dot (never one that
 * tells which digit), the four become one, it falls, and spreads into the page.
 *
 * KiwiSkyDoor is a promise: kept when the door has opened and the page may enter. */
(function () {
  'use strict';
  const root = document.documentElement, lock = document.querySelector('[data-kiwi-lock]'), $ = (s, r = lock) => r.querySelector(s), $$ = (s, r = lock) => [...r.querySelectorAll(s)], calm = matchMedia('(prefers-reduced-motion: reduce)');
  if (!root.hasAttribute('data-sky')) return; if (root.classList.contains('kiwi-native')) { if (lock) lock.classList.add('kp-on'); return; } window.KiwiSky.ground();
  let open; window.KiwiSkyDoor = new Promise((r) => { open = r; }); if (!lock) { open(); return; }
  const W = {
    fr: { hi: ['Bonjour', 'Bonjour', 'Bonsoir'], ask: 'Entrez votre code à 4 chiffres', wait: 'Vérification…', erase: 'Effacer', pad: 'Clavier du code' },
    en: { hi: ['Good morning', 'Good afternoon', 'Good evening'], ask: 'Enter your 4-digit code', wait: 'Checking…', erase: 'Erase', pad: 'Code keypad' },
    ar: { hi: ['صباح الخير', 'مساء الخير', 'مساء الخير'], ask: 'أدخل رمزك المكوّن من 4 أرقام', wait: 'جارٍ التحقق…', erase: 'مسح', pad: 'لوحة الرمز' }
  }, T = W[root.lang] || W.fr, d = new Date(), h = d.getHours(), field = $('[data-kiwi-pin-input]'), inner = $('.kiwi-lock-inner'), help = $('.kiwi-lock-help'), title = $('.kiwi-lock-title'), row = $('[data-kiwi-pin]'), cells = $$('.kiwi-pin-cell'), G = () => window.gsap, el = (t, c) => { const e = document.createElement(t); e.className = c; return e; }, mid = (e) => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
  window.KiwiSky.show(h * 60 + d.getMinutes(), { sun: .68, line: .56, left: 0 });

  const hello = el('p', 'sk-hello'); hello.textContent = T.hi[h >= 5 && h < 12 ? 0 : h >= 12 && h < 18 ? 1 : 2]; title.before(hello);
  const line = el('p', 'kp-say'), dots = el('div', 'kp-dots'), pad = el('div', 'sk-pad'); line.setAttribute('role', 'status'); dots.setAttribute('aria-hidden', 'true'); dots.innerHTML = '<i><b></b></i>'.repeat(4); pad.dir = 'ltr'; pad.setAttribute('role', 'group'); pad.setAttribute('aria-label', T.pad);
  ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'x'].forEach((k) => { if (!k) { pad.append(el('span', 'sk-gap')); return; } const b = el('button', ''); b.type = 'button'; b.dataset.k = k; if (k === 'x') { b.setAttribute('aria-label', T.erase); b.innerHTML = '<svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="m456-320 104-104 104 104 56-56-104-104 104-104-56-56-104 104-104-104-56 56 104 104-104 104 56 56Zm-96 160q-19 0-36-8.5T296-192L80-480l216-288q11-15 28-23.5t36-8.5h440q33 0 56.5 23.5T880-720v480q0 33-23.5 56.5T800-160H360ZM180-480l180 240h440v-480H360L180-480Zm400 0Z"/></svg>'; } else b.innerHTML = `<span>${k}</span>`; pad.append(b); });
  inner.append(line, dots, pad); const slots = $$('b', dots);
  /* our keys are on screen: the phone's own keyboard would only cover them */
  field.setAttribute('inputmode', 'none');
  const fit = () => title.style.setProperty('--n', Math.max(5, title.textContent.trim().length)); fit(); new MutationObserver(fit).observe(title, { childList: true, characterData: true, subtree: true });
  /* « Entrer dans la démo → »: a button needs no arrow to be one */
  const skip = $('.kiwi-lock-skip'), bare = () => { const t = skip.textContent, u = t.replace(/\s*[→←]\s*$/, ''); if (u !== t) skip.textContent = u; }; if (skip) { bare(); new MutationObserver(bare).observe(skip, { childList: true, characterData: true, subtree: true }); }

  /* ── what it says: what to do, that it is looking, or why not ── */
  let said = '', asking = 0;
  function say() {
    const bad = help.classList.contains('is-error'), k = bad ? '!' + help.textContent : asking > 1 ? T.wait : T.ask; if (k === said) return; const first = !said; said = k; line.classList.toggle('bad', bad); line.textContent = ''; const s = el('span', ''); if (bad) s.append(...[...help.cloneNode(true).childNodes]); else s.textContent = k; line.append(s);
    if (!first && !calm.matches && line.animate) s.animate([{ transform: 'translateY(9px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 380, easing: 'cubic-bezier(.16,1,.3,1)' });
  }
  /* the shops of the account (lock-till.js): words apart by a comma, as everywhere else */
  new MutationObserver(() => $$('.klt-txt small,.klt-paper small').forEach((e) => { if (e.textContent.includes(' · ')) e.textContent = e.textContent.replaceAll(' · ', root.lang === 'ar' ? '، ' : ', '); })).observe(inner, { childList: true });
  say(); new MutationObserver(say).observe(help, { attributes: true, childList: true, characterData: true, subtree: true });

  lock.classList.add('kp-on'); /* all of it is there: it may show itself, once (door.css) */

  /* ── keys ── */
  let from = null, held = 0;
  const type = (k) => { const v = field.value, u = k === 'x' ? v.slice(0, -1) : k === '' ? '' : (v + k).slice(0, 4); if (u === v) return; field.value = u; field.dispatchEvent(new Event('input', { bubbles: true })); };
  const lit = (b) => { b.classList.add('on'); setTimeout(() => b.classList.remove('on'), 90); if (!calm.matches && G()) G().fromTo(b, { scale: .88 }, { scale: 1, duration: .6, ease: 'elastic.out(1.1,.45)', clearProps: 'transform', overwrite: true }); };
  pad.addEventListener('pointerdown', (e) => { const b = e.target.closest('button'); if (!b || e.button) return; e.preventDefault(); const k = b.dataset.k, c = mid(b); lit(b); if (k === 'x') held = setTimeout(() => type(''), 480); else { from = c; if (!calm.matches) window.KiwiSky.ripple(c[0], c[1], .5); } type(k); from = null; });
  for (const n of ['pointerup', 'pointercancel', 'pointerleave']) pad.addEventListener(n, () => clearTimeout(held));
  pad.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b && e.detail === 0) type(b.dataset.k); });

  /* ── drops ── */
  let n = 0, gone = false, no = false; const air = new Set(), full = (i, on) => slots[i].classList.toggle('on', on);
  function fly(i, at) {
    const g = G(); if (calm.matches || !g) { full(i, true); return; } const to = mid(slots[i].parentNode), s = el('i', 'kp-drop'), a = at || [to[0], to[1] + 64]; document.body.append(s); let land; const p = new Promise((r) => { land = r; }); air.add(p);
    g.set(s, { x: a[0], y: a[1], scale: at ? 2.4 : .5, opacity: 0 }); g.to(s, { opacity: 1, duration: .05 }); g.to(s, { x: to[0], duration: .24, ease: 'power1.out' }); g.to(s, { scale: 1, duration: .24, ease: 'power2.out' });
    g.to(s, { y: to[1], duration: .24, ease: 'power2.inOut', onComplete() { s.remove(); air.delete(p); land(); if (n <= i && !gone && !no) return; full(i, true); g.fromTo(slots[i], { scale: 1.55 }, { scale: 1, duration: .55, ease: 'elastic.out(1.2,.42)', clearProps: 'transform', overwrite: true }); } });
  }
  function fall(i, late) { const g = G(), b = slots[i]; if (calm.matches || !g || !b.classList.contains('on')) { full(i, false); return; } g.to(b, { y: 26, scale: .3, opacity: 0, duration: .2, delay: late || 0, ease: 'power2.in', overwrite: true, onComplete() { full(i, false); g.set(b, { clearProps: 'all' }); if (n > i) full(i, true); } }); }
  const settled = () => Promise.all([...air]);
  function wrong() { no = true; const was = air.size; settled().then(() => { const g = G(); if (calm.matches || !g) { slots.forEach((_, i) => full(i, i < n)); no = false; return; } slots.forEach((_, i) => full(i, true)); g.fromTo(dots, { x: 0 }, { keyframes: { x: [0, -16, 13, -9, 6, -3, 0] }, duration: .5, delay: was ? .05 : 0, ease: 'power1.inOut', clearProps: 'transform', onComplete() { no = false; for (let i = 3; i >= n; i--) fall(i, (3 - i) * .045); } }); }); }
  const quiet = () => { clearTimeout(asking); asking = 0; dots.classList.remove('ask'); say(); };
  new MutationObserver(() => {
    const f = cells.filter((c) => c.classList.contains('is-filled')).length; pad.classList.toggle('some', f > 0);
    if (f > n) for (let i = n; i < f; i++) fly(i, from); else if (f < n && !row.classList.contains('is-wrong')) for (let i = n - 1; i >= f; i--) fall(i, (n - 1 - i) * .03); const had = n; n = f;
    if (row.classList.contains('is-wrong')) { if (had && !f) { quiet(); wrong(); } } else if (f < 4) quiet(); else if (cells[0].classList.contains('is-success')) { quiet(); leave(); } else if (!asking) { asking = 1; const t = setTimeout(() => { if (asking) dots.classList.add('ask'); asking = setTimeout(() => { say(); }, 700); }, 320); asking = t; }
  }).observe(row, { attributes: true, subtree: true, attributeFilter: ['class'] });
  new MutationObserver(() => { if (lock.classList.contains('is-unlocking') || lock.style.display === 'none') leave(); }).observe(lock, { attributes: true, attributeFilter: ['class', 'style'] });
  new MutationObserver(() => { if (!lock.isConnected) leave(); }).observe(document.body, { childList: true });

  /* ── the way in. The shipped screen may be removed at any moment: a picture of it plays this ── */
  const shown = () => document.querySelector('.app.kw-app-hidden') ? new Promise((r) => { const t = setInterval(() => { if (!document.querySelector('.app.kw-app-hidden')) { clearInterval(t); r(); } }, 30); }) : Promise.resolve();
  function leave() {
    if (gone) return; gone = true; if (calm.matches || !G() || !inner.isConnected || lock.style.display === 'none') { shown().then(open); return; } if (air.size) settled().then(go); else go();
  }
  function go() {
    if (!inner.isConnected) { shown().then(open); return; }
    const g = G(), out = el('div', 'kiwi-lock kp-on sk-out'), c = inner.cloneNode(true), at = title.getBoundingClientRect(), D = mid(dots), rtl = root.dir === 'rtl', wide = innerWidth > 860, px = (v) => Math.max(0, v).toFixed(1) + 'px'; out.setAttribute('aria-hidden', 'true'); c.style.gridTemplateRows = getComputedStyle(inner).gridTemplateRows; c.querySelectorAll('[id]').forEach((e) => e.removeAttribute('id')); c.querySelectorAll('input').forEach((e) => e.remove()); out.append(c); document.body.append(out); lock.style.visibility = 'hidden'; root.dataset.door = 'shut'; void out.offsetWidth;
    const q = (k) => [...out.querySelectorAll(k)], N = q('.kiwi-lock-title')[0], word = N.textContent.trim(), side = wide ? parseFloat(getComputedStyle(root).getPropertyValue('--sk-side')) : 0, rule = document.querySelector('.dash-standard>.sk-rule'), r0 = rule && rule.getBoundingClientRect(), top = r0 && r0.width ? Math.round(r0.top) : 73 + Math.max(wide ? 470 : 560, innerHeight - 72 - (wide ? 176 : 118)), S = el('div', 'kp-page'), drop = el('i', 'kp-drop'), t = g.timeline();
    S.style.cssText = `visibility:hidden;top:${top}px;${rtl ? 'right' : 'left'}:${side}px;${rtl ? 'left' : 'right'}:0`; out.append(S, drop);
    /* the keys let go, from the middle outwards */
    const L = q('.sk-pad button'), M = mid(L[4]); L.forEach((b) => { const p = mid(b); t.to(b, { opacity: 0, scale: .7, duration: .22, ease: 'power2.in' }, Math.hypot(p[0] - M[0], p[1] - M[1]) * .0005); }); t.to(q('.sk-hello,.kp-say,.kiwi-lock-skip,.kiwi-lock-switch,.kiwi-lock-brand'), { opacity: 0, y: -10, duration: .22, ease: 'power2.in' }, 0);
    /* four become one, and it falls */
    q('.kp-dots>i').forEach((e) => { e.style.background = 'none'; t.to(e, { x: D[0] - mid(e)[0], duration: .22, ease: 'power3.in' }, 0); }); t.to(q('.kp-dots b'), { scale: 1, duration: .14 }, 0); g.set(drop, { x: D[0], y: D[1], scale: 0 });
    t.set(q('.kp-dots'), { opacity: 0 }, .22).set(drop, { scale: 1.2 }, .22).to(drop, { scale: 2, duration: .16, ease: 'back.out(3)' }, .22).to(drop, { y: top + 18, duration: .24, ease: 'power2.in' }, .3).to(drop, { scaleY: 2.35, scaleX: 1.75, duration: .15, ease: 'power1.in' }, .38);
    /* on a bright sky the drop is ink and the page white: it turns on the way down */
    if (root.dataset.theme !== 'dark') t.to(drop, { backgroundColor: getComputedStyle(S).backgroundColor, duration: .16, ease: 'none' }, .36);
    /* where it lands, the page opens: wide first, then deep */
    const w = innerWidth - side, high = innerHeight - top, x = D[0] - (rtl ? 0 : side), o = { l: x - 17, r: w - x - 17, b: high - 36, c: 18 }, big = wide ? 40 : 30, paint = () => { S.style.clipPath = `inset(0px ${px(o.r)} ${px(o.b)} ${px(o.l)} round ${big}px ${big}px ${px(o.c)} ${px(o.c)})`; }; paint();
    t.call(() => { S.style.visibility = ''; window.KiwiSky.ripple(D[0], top, 1.5); }, null, .54).to(drop, { opacity: 0, duration: .06 }, .55).to(o, { l: 0, r: 0, duration: .5, ease: 'expo.out', onUpdate: paint }, .54).to(o, { b: 0, c: 0, duration: .34, ease: 'sine.inOut', onUpdate: paint }, .56);
    /* the name goes and sits where the menu keeps it; where there is no menu, it rises out of the figure's way. Drawn at full size, it only ever shrinks */
    const K = wide && document.querySelector('.sidebar [data-loc-name]'), k = K && K.getBoundingClientRect(), here = k && k.width && K.textContent.trim().startsWith(word); g.set(N, { transformOrigin: rtl ? '100% 0' : '0 0' });
    if (here) { const z = parseFloat(getComputedStyle(K).fontSize) / parseFloat(getComputedStyle(N).fontSize), y = k.top + k.height / 2 - at.height * z / 2; t.to(N, { x: rtl ? k.right - at.right : k.left - at.left, duration: .84, ease: 'power3.inOut' }, 0).to(N, { y: y - at.top, scale: z, duration: .84, ease: 'power4.inOut' }, 0).to(N, { opacity: 0, duration: .22 }, 1.5); }
    else t.to(N, { y: -at.height * .5, scale: .8, transformOrigin: '50% 0', opacity: 0, duration: .42, ease: 'power3.in' }, .2);
    Promise.all([shown(), new Promise((r) => setTimeout(r, 880))]).then(() => { open(); const t0 = performance.now(); let calmed = 0; const lift = () => { if (performance.now() - t0 < 1500 && (!root.classList.contains('sk-ready') || calmed++ < 2)) { requestAnimationFrame(lift); return; } root.dataset.door = here ? 'name' : ''; g.to(S, { opacity: 0, duration: .25, delay: .1 }); setTimeout(() => { delete root.dataset.door; }, 620); setTimeout(() => out.remove(), 1100); }; lift(); });
  }
})();
