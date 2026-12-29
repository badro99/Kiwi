/* Kiwi · the code screen under the living sky, and the way in.
 *
 * It verifies nothing and keeps nothing. The four cells, the field, the messages
 * and the decision stay those of dashboard.html; this file only draws them: the
 * shop's name where its sales will be, one bar per digit typed (always the NEXT
 * bar, never one that tells which digit), and a keypad that types into the
 * shipped field.
 *
 * KiwiSkyDoor is a promise: kept when the door has opened and the page may enter. */
(function () {
  'use strict';
  const root = document.documentElement, lock = document.querySelector('[data-kiwi-lock]'), $ = (s, r = lock) => r.querySelector(s), $$ = (s, r = lock) => [...r.querySelectorAll(s)], calm = matchMedia('(prefers-reduced-motion: reduce)');
  if (!root.hasAttribute('data-sky') || root.classList.contains('kiwi-native')) return; window.KiwiSky.ground();
  let open; window.KiwiSkyDoor = new Promise((r) => { open = r; }); if (!lock) { open(); return; }
  const HI = { fr: ['Bonjour', 'Bonsoir'], en: ['Good morning', 'Good evening', 'Good afternoon'], ar: ['صباح الخير', 'مساء الخير', 'مساء الخير'] }, ERASE = { fr: 'Effacer', en: 'Erase', ar: 'مسح' }, l = HI[root.lang] ? root.lang : 'fr', d = new Date(), h = d.getHours(), field = $('[data-kiwi-pin-input]'), inner = $('.kiwi-lock-inner');
  window.KiwiSky.show(h * 60 + d.getMinutes(), { sun: .68, line: .56, left: 0 });

  const hello = document.createElement('p'); hello.className = 'sk-hello'; hello.textContent = h >= 5 && h < 12 ? HI[l][0] : h >= 12 && h < 18 ? HI[l][2] || HI[l][0] : HI[l][1]; $('.kiwi-lock-title').before(hello);
  const sheet = document.createElement('div'); sheet.className = 'sk-ls'; const pad = document.createElement('div'); pad.className = 'sk-pad'; pad.dir = 'ltr';
  ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'x'].forEach((k) => { if (!k) { const s = document.createElement('span'); s.className = 'sk-gap'; pad.append(s); return; } const b = document.createElement('button'); b.type = 'button'; b.dataset.k = k; if (k === 'x') { b.setAttribute('aria-label', ERASE[l]); b.innerHTML = '<svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="m456-320 104-104 104 104 56-56-104-104 104-104-56-56-104 104-104-104-56 56 104 104-104 104 56 56Zm-96 160q-19 0-36-8.5T296-192L80-480l216-288q11-15 28-23.5t36-8.5h440q33 0 56.5 23.5T880-720v480q0 33-23.5 56.5T800-160H360ZM180-480l180 240h440v-480H360L180-480Zm400 0Z"/></svg>'; } else b.textContent = k; pad.append(b); });
  sheet.append(pad); inner.append(sheet);
  /* our keys are on screen: the phone's own keyboard would only cover them */
  field.setAttribute('inputmode', 'none');
  const fit = () => { const t = $('.kiwi-lock-title'); if (t) t.style.setProperty('--n', Math.max(5, t.textContent.trim().length)); }; fit(); new MutationObserver(fit).observe($('.kiwi-lock-title'), { childList: true, characterData: true, subtree: true });

  const G = () => window.gsap;
  pad.addEventListener('pointerdown', (e) => {
    const b = e.target.closest('button'); if (!b) return; e.preventDefault(); const k = b.dataset.k, v = field.value; field.value = k === 'x' ? v.slice(0, -1) : (v + k).slice(0, 4); field.dispatchEvent(new Event('input', { bubbles: true })); if (calm.matches || !G()) return;
    G().fromTo(b.firstElementChild || b, { scale: .72 }, { scale: 1, duration: .65, ease: 'elastic.out(1.15,.42)', clearProps: 'transform', overwrite: true });
  });
  pad.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b && e.detail === 0) { const k = b.dataset.k, v = field.value; field.value = k === 'x' ? v.slice(0, -1) : (v + k).slice(0, 4); field.dispatchEvent(new Event('input', { bubbles: true })); } });

  /* each new digit sends a soft wave from the foot of its bar */
  let n = 0; const cells = $$('.kiwi-pin-cell'), row = $('[data-kiwi-pin]'); let gone = false;
  new MutationObserver(() => {
    const f = cells.filter((c) => c.classList.contains('is-filled')).length; if (f > n) { const r = cells[f - 1].getBoundingClientRect(); window.KiwiSky.ripple(r.left + r.width / 2, r.bottom - 20, .55 + f * .12); } n = f; if (cells[0].classList.contains('is-success')) leave();
  }).observe(row, { attributes: true, subtree: true, attributeFilter: ['class'] });
  new MutationObserver(() => { if (lock.classList.contains('is-unlocking') || lock.style.display === 'none') leave(); }).observe(lock, { attributes: true, attributeFilter: ['class', 'style'] });
  new MutationObserver(() => { if (!lock.isConnected) leave(); }).observe(document.body, { childList: true });

  /* the shipped screen may be removed at any moment: a picture of it plays the way out */
  function leave() {
    if (gone) return; gone = true; const shown = () => document.querySelector('.app.kw-app-hidden') ? new Promise((r) => { const t = setInterval(() => { if (!document.querySelector('.app.kw-app-hidden')) { clearInterval(t); r(); } }, 30); }) : Promise.resolve(); if (calm.matches || !G() || !inner.isConnected || lock.style.display === 'none') { shown().then(open); return; }
    const g = G(), out = document.createElement('div'); out.className = 'kiwi-lock sk-out'; out.setAttribute('aria-hidden', 'true'); const c = inner.cloneNode(true); c.querySelectorAll('[id]').forEach((e) => e.removeAttribute('id')); c.querySelectorAll('input').forEach((e) => e.remove()); out.append(c); document.body.append(out); lock.style.visibility = 'hidden';
    const q = (s) => [...out.querySelectorAll(s)], t = q('.kiwi-lock-title')[0], word = t.textContent; t.textContent = ''; [...word].forEach((x) => { const s = document.createElement('span'); s.textContent = x; s.style.cssText = 'display:inline-block;white-space:pre'; t.append(s); }); if (/[\u0600-\u06ff]/.test(word)) t.textContent = word;
    void out.offsetWidth; out.classList.add('go'); const S = q('.sk-ls')[0], a = S.getBoundingClientRect(), css = getComputedStyle(root), wide = innerWidth > 860, bar = 73, y = Math.max(0, bar + Math.max(wide ? 470 : 560, innerHeight - 72 - (wide ? 176 : 118)) - a.top), side = wide ? parseFloat(css.getPropertyValue('--sk-side')) - a.left : 0, rtl = root.dir === 'rtl'; window.KiwiSky.ripple(innerWidth * .5, innerHeight * .62, 1.5);
    g.to(q('.sk-pad>*'), { yPercent: 60, opacity: 0, duration: .34, stagger: .014, delay: .12, ease: 'power2.in' }); g.to(q('.sk-hello,.kiwi-lock-help,.kiwi-lock-sub,.kiwi-lock-skip,.kiwi-lock-switch,.kiwi-lock-brand'), { y: -18, opacity: 0, duration: .32, stagger: .02, delay: .1, ease: 'power2.in' });
    const r = wide ? '40px' : '30px', way = g.fromTo(S, { y: 0, clipPath: `inset(0px 0px 0px 0px round ${r} ${r} 0px 0px)` }, { y, clipPath: rtl ? `inset(0px ${side}px 0px 0px round ${r} ${r} 0px 0px)` : `inset(0px 0px 0px ${side}px round ${r} ${r} 0px 0px)`, duration: .72, delay: .3, ease: 'expo.inOut' });
    /* the name makes room for the menu too: it stops exactly where the figure will stand */
    if (wide) { const box = t.getBoundingClientRect(), k = Math.min(1, (innerWidth - side - 88) / box.width); g.to(t, { x: (rtl ? -1 : 1) * (side + 6), scale: k, transformOrigin: rtl ? '100% 50%' : '0% 50%', duration: .72, delay: .3, ease: 'expo.inOut' }); }
    Promise.all([shown(), way.then ? way.then() : new Promise((k) => setTimeout(k, 1000))]).then(() => {
      const L = t.children.length ? [...t.children] : [t]; g.to(L, { yPercent: -70, opacity: 0, duration: .36, stagger: .02, ease: 'power2.in' }); open(); setTimeout(() => { S.style.visibility = 'hidden'; }, 60); setTimeout(() => out.remove(), 900);
    });
  }
})();
