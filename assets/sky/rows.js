/* Kiwi · no word of a row is ever cut, under the living sky. Inert unless <html data-sky>.
 *
 * Tabs, periods, filters, the sections of the reports: a row that has the room is a row. One that is a little
 * too long stands closer. One that still does not fit becomes a single button that says what is chosen and opens
 * the whole list, every name entire. Nothing slides under an edge, nothing fades in the middle of a word.
 * The true buttons stay where they are and are the ones that are pressed.
 *
 *   event kw:drawn, sent by a page on what it has just drawn; also on a change of width, once the letters are there
 *   KiwiSkyRows.stand(button)   the one that is seen, for a pop-up that must grow from it; button._by for a press */
window.KiwiSkyRows = (function () {
  'use strict';
  const root = document.documentElement, P = window.KiwiSkyPop; if (!root.hasAttribute('data-sky') || !P) return null;
  const SEL = '.op-per,.op-chips,.rs-nav', FOLD = 'data-kw-fold', TIGHT = 'data-kw-tight', calm = matchMedia('(prefers-reduced-motion: reduce)'), said = new WeakMap();
  const DOWN = '<svg class="dw" viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="M480-344 240-584l56-56 184 184 184-184 56 56-240 240Z"/></svg>';
  const all = (r) => [...r.children].filter((b) => b.localName === 'button'), live = (r) => all(r).filter((b) => !b.hidden), chosen = (L) => L.find((b) => b.matches('.on,[aria-pressed=true],[aria-selected=true]')) || L[0];
  /* what a button says: its name apart from its figure, its picture */
  function read(b) { const n = b.querySelector(':scope>b,:scope>em'), s = b.querySelector('svg'), c = b.cloneNode(true); c.querySelectorAll('b,em,svg').forEach((x) => x.remove()); return { t: c.textContent.trim() || b.getAttribute('aria-label') || '', n: n ? n.textContent.trim() : '', ic: s ? s.outerHTML : '' }; }
  const face = (r) => { const q = r.nextElementSibling; return q && q.matches('.rw-b') ? q : null; };

  /* a row of filters may take two lines; the others are one line, inside the page */
  function over(r, L) {
    const p = r.parentElement, c = getComputedStyle(p), a = p.getBoundingClientRect(), R = L.map((b) => b.getBoundingClientRect()), l = a.left + parseFloat(c.paddingLeft), z = a.right - parseFloat(c.paddingRight), wide = r.matches('.op-chips') ? 8 : r.matches('.rs-nav') ? 18 : 1;
    if (R.some((q) => q.right > z + wide || q.left < l - wide)) return true; if (r.matches('.op-chips')) return new Set(R.map((q) => Math.round(q.top))).size > 2; const w = r.getBoundingClientRect(); return R.some((q) => q.right > w.right + 1 || q.left < w.left - 1);
  }
  /* drawn before it is shown: looked at when it appears */
  const born = window.ResizeObserver && new ResizeObserver((E) => E.forEach((e) => { if (e.contentRect.width) { born.unobserve(e.target); fit(e.target.closest('.sk-own') || e.target); } }));
  function one(r) {
    const L = live(r), p = r.parentElement, w = p && p.clientWidth; if (p && !w && born) born.observe(p); if (!w || L.length < 2) { const f = face(r); if (f && L.length < 2) f.remove(); return; } const on = chosen(L), sig = w + root.lang + innerWidth + L.map((b) => b.textContent).join('|') + r.className;
    if (said.get(r) !== sig) { const held = said.has(r) && r.hasAttribute(FOLD); r.removeAttribute(FOLD); r.removeAttribute(TIGHT); if (!L.some((b) => b.offsetWidth)) { if (held) r.setAttribute(FOLD, ''); else if (born) born.observe(r); return; } said.set(r, sig); if (over(r, L)) { r.setAttribute(TIGHT, ''); if (over(r, L)) { r.removeAttribute(TIGHT); r.setAttribute(FOLD, ''); } } if (window.KiwiLens && window.KiwiLens.rescan && !r.hasAttribute(FOLD)) window.KiwiLens.rescan(); }
    let f = face(r); if (!r.hasAttribute(FOLD)) { if (f) f.remove(); return; }
    if (!f) { f = document.createElement('button'); f.type = 'button'; f.className = 'rw-b' + (r.matches('.rs-nav') || p.matches('.lv-tabs') ? ' big' : ''); f.setAttribute('aria-haspopup', 'menu'); r.after(f); f.onclick = (e) => { e.stopPropagation(); const N = live(r); P.menu(f, N.map((b) => { const x = read(b); return { label: x.t, n: x.n, sky: x.ic, active: b === chosen(N), disabled: b.disabled, onClick: () => { b._by = f; b.click(); b._by = null; later(); } }; })); }; }
    const x = read(on), key = x.t + x.n; if (f.dataset.t === key) return; const first = f.dataset.t == null; f.dataset.t = key; f.innerHTML = `${x.ic}<span>${P.esc(x.t)}${x.n ? `<b>${P.esc(x.n)}</b>` : ''}</span>${DOWN}`; const own = r.getAttribute('aria-label'); f.setAttribute('aria-label', (own ? own + ', ' : '') + x.t);
    if (!first && !calm.matches) f.querySelector('span').animate([{ opacity: 0, transform: 'translateY(9px)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.16,1,.3,1)' });
  }
  /* the title and the buttons share a line; when they would touch, the buttons take the next one */
  function head(pg) {
    const t = pg.querySelector('.op-top'), h = pg.closest('.sk-in') && pg.closest('.sk-in').querySelector('h1'); if (!t || !h || !t.childElementCount) return; const sig = innerWidth + h.textContent + t.textContent + [...t.children].filter((c) => !c.hidden).length; if (said.get(t) === sig || !t.offsetWidth) return; said.set(t, sig);
    t.removeAttribute('data-kw-low'); if (getComputedStyle(t).position !== 'absolute') return; const a = h.getBoundingClientRect(), b = t.getBoundingClientRect(); if (a.left < b.left ? a.right + 26 > b.left : a.left - 26 < b.right) t.setAttribute('data-kw-low', '');
  }
  /* a table keeps all its columns in the page: they stand closer when the page is narrow */
  function table(t) { const w = t.clientWidth, sig = w + root.lang + t.childElementCount + t.style.cssText; if (!w || said.get(t) === sig) return; said.set(t, sig); t.removeAttribute(TIGHT); if (getComputedStyle(t).display !== 'grid') return; const cut = () => t.scrollWidth > w + 1 || [...t.querySelectorAll('.f>input')].some((q) => q.scrollWidth > q.clientWidth + 1); for (const k of t.matches('.wide') ? ['1', '2', '3'] : ['1', '2']) { if (!cut()) return; t.setAttribute(TIGHT, k); } /* words being written are whole too: the name takes a line of its own, the fields share the next one */ if (t.querySelector('.f>input[type=text]') && cut()) t.setAttribute(TIGHT, 'f'); }
  /* a stay of one night is narrow: its first letter stands for the name, never half of it */
  function names(t) { const w = t.clientWidth, B = [...t.querySelectorAll('.r button')], INI = 'data-kw-ini', sig = w + B.map((b) => b.textContent + b.style.cssText).join(); if (!w || said.get(t) === sig && B.some((b) => b.hasAttribute(INI)) === !!t._ini) return; said.set(t, sig); B.forEach((b) => b.removeAttribute(INI)); const cut = B.map((b) => [...b.children].map((c) => c.scrollWidth > c.clientWidth + 1)); t._ini = cut.some((c) => c[0]); B.forEach((b, i) => { if (cut[i][0]) b.setAttribute(INI, [...b.textContent.trim()][0] || ''); else if (cut[i][1]) b.setAttribute(INI, ''); }); }
  /* a hint that is too long says less, never half a word: "Rechercher commande, produit…" */
  const pen = document.createElement('canvas').getContext('2d'), whole = new WeakMap();
  function hint(e, room, get, set) {
    if (!room) return; const now = get(), was = whole.get(e), full = was && was.shown === now ? was.full : now; if (!full) return; const c = getComputedStyle(e); pen.font = `${c.fontWeight} ${c.fontSize} ${c.fontFamily}`; pen.letterSpacing = c.letterSpacing === 'normal' ? '0px' : c.letterSpacing;
    let t = full; while (pen.measureText(t).width > room - 1 && /[\s,،]/.test(t)) { const k = Math.max(t.lastIndexOf(','), t.lastIndexOf('،')), z = k > 0 ? k : t.lastIndexOf(' '); if (z < 1) break; t = t.slice(0, z).replace(/\s+(ou|or|et|and|un|une|a|an|le|la|les|the|par|by|أو|عن)$/i, '') + (k > 0 ? '…' : ''); }
    if (t !== now) set(t); whole.set(e, { full, shown: t });
  }
  /* from its whole width: `clientWidth` of a field has its padding in Chrome 158, and no longer in 159 */
  const field = (q) => { const c = getComputedStyle(q); hint(q, ['paddingLeft', 'paddingRight', 'borderLeftWidth', 'borderRightWidth'].reduce((n, k) => n - parseFloat(c[k]), q.offsetWidth), () => q.placeholder, (t) => { q.placeholder = t; }); };
  function pill() { const p = document.querySelector('.topbar .search-big .ph'); if (p && p.offsetWidth) { const b = p.parentElement, k = b.querySelector('.k'), c = getComputedStyle(b), s = b.querySelector('svg'), gap = parseFloat(c.columnGap) || 0; hint(p, b.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight) - (s ? s.getBoundingClientRect().width + gap : 0) - (k && k.offsetWidth ? k.offsetWidth + gap : 0), () => p.textContent, (t) => { p.textContent = t; }); } }
  const see = () => { const b = document.querySelector('.topbar .search-big'); if (b && window.ResizeObserver) new ResizeObserver(pill).observe(b); else pill(); }; if (document.readyState === 'loading') addEventListener('DOMContentLoaded', see, { once: true }); else see();

  function fit(box) { const b = box || document.querySelector('.sk-page'); if (!b) return; const own = b.closest('.sk-own') || b.querySelector('.sk-own.is'); if (own) head(own); b.querySelectorAll('.lv-t').forEach(table); b.querySelectorAll('.pg-time').forEach(names); b.querySelectorAll('input[placeholder]').forEach((q) => { if (q.clientWidth) field(q); }); (b.matches(SEL) ? [b] : [...b.querySelectorAll(SEL)]).forEach((r) => { if (!r.closest('.ghost,.pp')) one(r); }); }
  let t = 0; const later = () => { cancelAnimationFrame(t); t = requestAnimationFrame(() => { fit(); pill(); }); };
  document.addEventListener('kw:drawn', (e) => fit(e.target)); addEventListener('resize', later); addEventListener('kiwi:langchange', () => setTimeout(later, 60)); if (document.fonts && document.fonts.ready) document.fonts.ready.then(later);
  /* a list or a calendar that a hidden button opens grows from the one that is seen */
  const stand = (b) => { const r = b && b.closest && b.closest(`[${FOLD}]`); return r && face(r) || b; };
  return { fit, stand };
})();
