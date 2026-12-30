/* Kiwi · the graph of the home page, the part that listens. What it draws is in assets/sky/graph-draw.js.
 *
 * Point at a bar: the big figure becomes that hour or that day. Drag across several: it becomes their
 * sum. Press one: the graph goes inside it. On a phone a finger slides from bar to bar, two fingers hold
 * a range between them, and the small word under the bar opens it. Arrow keys, Shift and Enter do the same.
 *
 * KiwiSkyGraph(plot, rule, { read({ i, j } | null), open(i), can(i), word({ i, j }) }) */
window.KiwiSkyGraph = function (plot, rule, on) {
  'use strict';
  const D0 = window.KiwiSkyDraw, root = document.documentElement, calm = matchMedia('(prefers-reduced-motion: reduce)'), rtl = () => root.dir === 'rtl', $ = (c, p, t = 'span') => { const e = document.createElement(t); e.className = c; p.append(e); return e; };
  const OPEN = 'M504-480 320-664l56-56 240 240-240 240-56-56 184-184Z', CLEAR = 'm256-200-56-56 224-224-224-224 56-56 224 224 224-224 56 56-224 224 224 224-56 56-224-224-224 224Z', icon = (d) => `<svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="${d}"/></svg>`;
  let D = null, L = null, W = 0, H = 0, hot = -1, sel = null, box = null, held = null, stuck = false, asked = [], still = true;
  const c = $('gr-c', plot, 'canvas'), names = $('gr-n', rule, 'div'), pill = $('gr-pill', rule, 'button'), peak = $('gr-peak', plot), goal = $('gr-goal', plot); pill.type = 'button'; pill.hidden = peak.hidden = goal.hidden = true; plot.tabIndex = 0;

  /* ── the thread that draws, or the page itself where there is none ── */
  let tell; (function start() {
    const here = () => { const G = D0.make(c, (f) => requestAnimationFrame(f), () => { still = true; }); tell = (k, ...x) => { still = false; if (k === 'state') asked.splice(0).forEach((f) => f(G.state())); else G[k](...x); }; };
    try { if (!c.transferControlToOffscreen || !window.Worker) return here(); const me = document.querySelector('script[src*="sky/graph-draw.js"]'); if (!me) return here(); const w = new Worker(me.src), o = c.transferControlToOffscreen(); w.postMessage(['canvas', o], [o]); w.onmessage = (e) => { if (e.data[0] === 'state') asked.splice(0).forEach((f) => f(e.data[1])); else still = true; }; tell = (...x) => { still = false; w.postMessage(x); }; } catch (_) { here(); }
  })();
  const ink = () => { const m = /(\d+)[, ]+(\d+)[, ]+(\d+)/.exec(getComputedStyle(plot).color); return m ? m.slice(1, 4).join() : '11,12,18'; };
  /* on a page's sheet the bar takes the sky's colour, what is behind it and the line over it the ink of the words (--gh) */
  const ground = () => { const v = getComputedStyle(plot).getPropertyValue('--gh').trim(), m = v && (/^#(..)(..)(..)$/.exec(v.length === 4 ? v.replace(/^#(.)(.)(.)$/, '#$1$1$2$2$3$3') : v)); return m ? m.slice(1, 4).map((x) => parseInt(x, 16)).join() : ink(); };
  function look() { tell('look', { ink: ink(), ground: ground(), rtl: rtl(), calm: calm.matches }); }
  function size() { const r = plot.getBoundingClientRect(); if (!r.width) return false; const w = Math.round(r.width), h = Math.round(r.height), d = Math.min(2, devicePixelRatio || 1); if (w === W && h === H && size.d === d) return true; W = w; H = h; size.d = d; box = null; tell('size', W, H, d); return true; }

  /* ── drawing ── */
  function draw(d, o = {}) {
    if (!size()) return; const was = D; D = d; L = D0.layout(d, W, H, rtl()); if (!was) look(); const turn = !!was && String(was.keys) !== String(d.keys), other = was && (turn || was.a.length !== d.a.length || was.mode !== d.mode); if (turn && !calm.matches) [peak, goal].forEach(leave); if (other) { hot = -1; sel = null; stuck = false; tell('hot', -1); tell('sel', null); }
    tell('set', { a: d.a, b: d.b, c: d.c, keys: d.keys, mode: d.mode, goal: d.goal, now: d.now, cap: d.cap, flat: d.flat }, o); words(!turn || o.rise || o.plate); hint(); under();
  }
  /* what was written leaves on its own, what is written next comes in once the bars are there */
  const leave = (e) => { if (e.hidden) return; const c = e.cloneNode(true); e.hidden = true; e.after(c); c.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 130, fill: 'forwards' }).onfinish = () => c.remove(); };
  /* the spring the bars walk with (graph-draw.js, FAR.x), written as a curve for the words that walk with them */
  const WALK = (() => { let x = 0, v = 3.4; const P = [0]; for (let i = 1; i <= 720; i++) { v += (112 * (1 - x) - 17 * v) / 1000; x += v / 1000; if (i % 30 === 0) P.push(+x.toFixed(3)); } P[P.length - 1] = 1; const s = `linear(${P.join()})`; return window.CSS && CSS.supports('transition-timing-function', s) ? s : 'cubic-bezier(.22,1.04,.36,1)'; })();
  let said = [], gone = null;
  /* the word of a day goes along with its bar; the others give up their place */
  function carry(old, was) {
    if (gone) gone.remove(); gone = old; old.classList.add('gone'); names.after(old); const at = new Map(was.map((x, i) => [x.k, { ...x, i }])), pairs = said.map((x, j) => [at.get(x.k), x, j]).filter((q) => q[0]), wait = new Map(); [1, -1].forEach((s) => { const L = pairs.filter(([a, b]) => (b.x - a.x) * s > 2), X = L.map((q) => q[0].x), lo = Math.min(...X), hi = Math.max(...X); L.forEach(([a, , j]) => wait.set(j, hi > lo ? (s > 0 ? hi - a.x : a.x - lo) / (hi - lo) * 90 : 0)); });
    const go = (e, F, o) => e.animate(F, { fill: 'both', ...o }), kept = new Set(); pairs.forEach(([a, b, j]) => { kept.add(j); const d = b.x - a.x, delay = wait.get(j) || 0, from = old.children[a.i], to = names.children[j], same = a.t && a.t === b.t, o = { duration: 720, delay, easing: WALK };
      if (a.t && Math.abs(d) > 1 && !same) go(from, [{ transform: 'none' }, { transform: `translateX(${d}px)` }], o); if (b.t && Math.abs(d) > 1) go(to, [{ transform: `translateX(${-d}px)` }, { transform: 'none' }], o);
      if (a.t) go(from, [{ opacity: 1 }, { opacity: 0 }], { duration: same ? 1 : 180, delay: same ? 0 : delay }); if (b.t && !same) go(to, [{ opacity: 0 }, { opacity: 1 }], { duration: 240, delay: delay + (a.t ? 120 : 200) }); at.delete(b.k); });
    at.forEach((a) => { if (a.t) go(old.children[a.i], [{ opacity: 1 }, { opacity: 0 }], { duration: 140 }); }); said.forEach((b, j) => { if (b.t && !kept.has(j)) go(names.children[j], [{ opacity: 0 }, { opacity: 1 }], { duration: 260, delay: 220 }); }); setTimeout(() => { old.remove(); if (gone === old) gone = null; }, 420);
  }
  function words(still) {
    const n = D.a.length, w = W / n, every = w < 13 ? 7 : w < 19 ? 5 : w < 27 ? 3 : w < 46 ? 2 : 1, key = D.labels.join() + every; if (names.dataset.k !== key) { names.dataset.k = key; const was = said, old = !still && !calm.matches && was.length && names.cloneNode(true); said = D.labels.map((t, i) => ({ k: (D.keys || [])[i], t: i % every ? '' : t, x: (i + .5) * w * (rtl() ? -1 : 1) })); names.replaceChildren(...D.labels.map((t, i) => { const s = document.createElement('span'); s.textContent = i % every ? '' : t; return s; })); if (old) carry(old, was); } [...names.children].forEach((s, i) => s.classList.toggle('now', i === D.now));
  }
  /* at rest the graph says two things by itself: its best bar, and in « Cumul » the goal */
  function hint() {
    const quiet = hot < 0 && !sel, best = D.a.indexOf(Math.max(...D.a)), p = !L.sum && quiet && D.a[best] > 0 && D.a.length > 3; put(peak, p, D.tip && p ? D.tip(best) : '', p ? L.cols[best].x + L.cols[best].w / 2 : 0, p ? H - Math.max(L.cols[best].t, L.cols[best].gt, L.cols[best].c + (L.cols[best].c ? 6 : 0)) - 9 : 0);
    const q = L.goal > 0; put(goal, q, D.goalText || '', rtl() ? W : 0, H - L.goal - 9, true);
  }
  function put(e, show, t, x, y, edge) { if (!show) { e.hidden = true; return; } if (e.textContent !== t) e.textContent = t; const fresh = e.hidden; e.hidden = false; const w = e.offsetWidth, to = `translate(${Math.round(edge ? (rtl() ? W - w : 0) : Math.max(0, Math.min(W - w, x - w / 2)))}px,${Math.round(y - e.offsetHeight)}px)`; if (fresh && !calm.matches) e.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 380, delay: 430, fill: 'backwards' }); e.style.transform = to; }
  /* the word under the bar slides from one to the next */
  function under() {
    const r = sel ? { i: sel[0], j: sel[1] } : hot >= 0 ? { i: hot, j: hot } : null; names.classList.toggle('quiet', !!r); if (!r) { pill.hidden = true; return; } const more = !sel && on.can(r.i), t = on.word(r); if (pill.dataset.t !== t + more + !!sel) { pill.dataset.t = t + more + !!sel; const s = document.createElement('span'); s.textContent = t; pill.replaceChildren(s); if (sel || more) pill.insertAdjacentHTML('beforeend', icon(sel ? CLEAR : OPEN)); pill.setAttribute('aria-label', t); }
    const fresh = pill.hidden; pill.hidden = false; const a = L.cols[r.i], z = L.cols[r.j], left = plot.getBoundingClientRect().left - rule.getBoundingClientRect().left, w = pill.offsetWidth, x = left + Math.max(0, Math.min(W - w, (a.mid + z.mid) / 2 - w / 2)); if (fresh || calm.matches || !window.gsap) { if (window.gsap) window.gsap.killTweensOf(pill); pill.style.transform = `translateX(${x}px)`; } else window.gsap.to(pill, { x, duration: .42, ease: 'expo.out', overwrite: true });
  }
  function say() { on.read(sel ? { i: sel[0], j: sel[1], many: true } : hot >= 0 ? { i: hot, j: hot } : null); const r = sel ? { i: sel[0], j: sel[1] } : hot >= 0 ? { i: hot, j: hot } : null; plot.setAttribute('aria-valuetext', r ? on.word(r) : ''); hint(); under(); }
  function light(i, pluck) { if (i === hot) return; /* the hand that goes by bends them its way */ const way = i >= 0 && hot >= 0 ? Math.sign(i - hot) * (rtl() ? -1 : 1) : 0; hot = i; tell('hot', i, i >= 0 && pluck ? 70 : 0, way); if (!sel) say(); }
  function range(a, z) { const s = a == null ? null : [Math.min(a, z), Math.max(a, z)]; if (String(s) === String(sel)) return; sel = s; tell('sel', s); say(); }
  const clear = () => { const had = sel || hot >= 0; stuck = false; held = null; if (sel) range(null); light(-1); return !!had; };

  /* ── the hand ── */
  const at = (e) => { if (!box) box = plot.getBoundingClientRect(); const x = rtl() ? box.right - e.clientX : e.clientX - box.left; return Math.max(0, Math.min(D.a.length - 1, Math.floor(x / box.width * D.a.length))); }, fingers = new Map();
  plot.addEventListener('pointerdown', (e) => {
    if (!D || e.button) return; box = null; const i = at(e); fingers.set(e.pointerId, i); if (fingers.size === 2) { const [a, z] = [...fingers.values()]; held = null; stuck = true; range(a, z); return; } held = { i, x: e.clientX, y: e.clientY, t: performance.now(), drag: false, again: stuck && !sel && hot === i }; if (sel) range(null); light(i, true); if (e.pointerType === 'mouse') try { plot.setPointerCapture(e.pointerId); } catch (_) {}
  });
  plot.addEventListener('pointermove', (e) => {
    if (!D) return; const i = at(e); if (fingers.has(e.pointerId)) fingers.set(e.pointerId, i); if (fingers.size === 2) { range(...fingers.values()); return; } if (e.pointerType !== 'mouse') { if (held) { if (Math.abs(e.clientX - held.x) > 8) held.drag = true; light(i, true); } return; }
    if (held && e.buttons) { if (!held.drag && Math.abs(e.clientX - held.x) > 6 && i !== held.i) held.drag = true; if (held.drag) { range(held.i, i); return; } } if (!sel) light(i, true);
  });
  const up = (e) => {
    if (!D) return; const two = fingers.size === 2; fingers.delete(e.pointerId); if (two) return; const h = held; held = null; if (!h || e.type === 'pointercancel') { if (e.pointerType !== 'mouse' && !stuck) light(-1); return; }
    if (h.drag) { if (e.pointerType !== 'mouse') light(-1); else { stuck = !!sel; light(-1); say(); } return; } if (e.pointerType === 'mouse') { open(h.i); return; } if (h.again) { open(h.i); return; } stuck = true;
  };
  plot.addEventListener('pointerup', up); plot.addEventListener('pointercancel', up); plot.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && !held && !sel) light(-1); });
  function open(i) { if (!on.can(i)) { tell('kick', i, 170); return; } tell('kick', i, 60); on.open(i); }
  pill.addEventListener('click', () => { if (sel) clear(); else if (hot >= 0) open(hot); });
  document.addEventListener('pointerdown', (e) => { if ((sel || stuck) && !plot.contains(e.target) && !pill.contains(e.target)) clear(); }, true); addEventListener('scroll', () => { box = null; }, { passive: true });
  plot.addEventListener('keydown', (e) => {
    if (!D) return; const d = { ArrowLeft: rtl() ? 1 : -1, ArrowRight: rtl() ? -1 : 1 }[e.key]; if (d) { e.preventDefault(); const n = D.a.length - 1, go = (v) => Math.max(0, Math.min(n, v)); stuck = true; if (e.shiftKey) { const a = sel ? sel[0] : Math.max(0, hot), z = go((sel ? sel[1] : a) + d); range(a, Math.max(a, z)); } else { const i = go(hot < 0 ? (D.now >= 0 ? D.now : n) : hot + d); if (sel) range(null); light(i, true); } } else if ((e.key === 'Enter' || e.key === ' ') && hot >= 0 && !sel) { e.preventDefault(); open(hot); } else if (e.key === 'Escape' && clear()) e.stopPropagation();
  }); plot.addEventListener('blur', () => { if (!sel && stuck) clear(); });
  new MutationObserver(look).observe(root, { attributes: true, attributeFilter: ['data-lum', 'data-sc', 'data-theme', 'dir'] }); calm.addEventListener('change', look);

  return {
    draw, clear, get hot() { return hot; }, get sel() { return sel; }, get layout() { return L; }, get still() { return still; }, state: () => new Promise((f) => { asked.push(f); tell('state'); }),
    /* the graph goes into bar i, or the hours close up into one bar as tall as bar i will be */
    into(i) { pill.hidden = peak.hidden = goal.hidden = true; names.classList.add('quiet'); hot = -1; sel = null; stuck = false; tell('open', i); return L.cols[i].t; }, shut(t) { pill.hidden = peak.hidden = goal.hidden = true; names.classList.add('quiet'); hot = -1; sel = null; stuck = false; tell('join', t); },
    tip(i) { const k = L && L.cols[i]; if (!k) return null; const r = plot.getBoundingClientRect(); return [r.left + k.mid, r.bottom - k.t]; }, rise() { if (D) { names.classList.remove('quiet'); draw(D, { rise: true }); } }, resize() { if (D) { W = 0; draw(D); } }
  };
};
