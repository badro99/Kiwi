/* Kiwi · the bars that stand behind the white sheet of the home page.
 *
 * Every bar is a full-height plate that slides up from under the sheet: only
 * `transform` and `opacity` ever move, so the graphics card does the work and a
 * busy page cannot make them stutter.
 *
 * draw({ a, b, labels, names, future, now }) : a = sales, b = the period before
 * (null when there is none), future[i] = hours that have not happened yet. */
window.KiwiSkyBars = function (host, ruler, onHot) {
  'use strict';
  const el = (c, p) => { const e = document.createElement('i'); e.className = c; p.append(e); return e; };
  let D = null, N = 0, cols = [], hot = -1, box = null, calm = matchMedia('(prefers-reduced-motion: reduce)');
  function build(n) {
    N = n; host.textContent = ''; ruler.textContent = ''; host.style.setProperty('--n', n);
    cols = Array.from({ length: n }, () => { const c = el('sb-c', host); return { c, b: el('sb-b', c), a: el('sb-a', c), vb: 0, va: 0, r: ruler.appendChild(document.createElement('span')) }; });
    cols.forEach((k) => [k.a, k.b].forEach((e) => { e._y = 102; e.style.transform = T(102); }));
  }
  /* GSAP's elastic curves, handed to the browser as a list of points: the movement
   * then runs on the graphics card and goes on gliding while the page calculates. */
  const curve = (n) => { const f = window.gsap.parseEase(n), k = 44; return 'linear(' + Array.from({ length: k + 1 }, (_, i) => f(i / k).toFixed(4)).join(',') + ')'; };
  let SOFT = null, FULL = null; const T = (y) => `translateY(${y.toFixed(2)}%)`;
  function move(e, y, ms, delay, ease, from) {
    const live = e.getAnimations().length, y0 = from != null ? from : live ? new DOMMatrix(getComputedStyle(e).transform).m42 / (e.offsetHeight || 1) * 100 : e._y; e.getAnimations().forEach((a) => a.cancel()); e._y = y; e.style.transform = T(y); if (!ms || calm.matches || y0 === y) return;
    e.animate([{ transform: T(y0) }, { transform: T(y) }], { duration: ms, delay, easing: ease, fill: 'backwards' });
  }
  function draw(d, o = {}) {
    if (!SOFT) { SOFT = curve('elastic.out(1,.86)'); FULL = curve('elastic.out(1,.82)'); if (!CSS.supports('transition-timing-function', SOFT)) SOFT = FULL = 'cubic-bezier(.22,1.2,.36,1)'; }
    const fresh = d.a.length !== N; if (fresh) build(d.a.length); D = d;
    const top = Math.max(1, ...d.a, ...(d.b || [0])) * 1.03, w = host.clientWidth / N, every = w < 17 ? 6 : w < 26 ? 4 : w < 46 ? 2 : 1;
    cols.forEach((k, i) => {
      const t = i % every ? '' : d.labels[i]; if (k.r.textContent !== t) k.r.textContent = t; k.r.classList.toggle('now', i === d.now);
      [['a', d.a[i] / top], ['b', d.b ? d.b[i] / top : 0]].forEach(([n, v]) => {
        if (!o.replay && !fresh && Math.abs(v - k['v' + n]) < .0004) return; k['v' + n] = v; const y = v > 0 ? (1 - v) * 100 : 102;
        if (o.instant) move(k[n], y, 0); else if (o.replay || fresh) move(k[n], y, n === 'a' ? 1150 : 950, ((o.delay || 0) + i * .022 + (n === 'a' ? .1 : 0)) * 1000, FULL, 102);
        else move(k[n], y, 750, o.wave ? Math.abs(i - o.wave) * 18 : 0, SOFT);
      });
    });
  }
  /* The pointer lights one bar; the big figure follows it. The box is read once per visit. */
  function over(e) {
    if (!D) return; if (!box) box = host.getBoundingClientRect(); const rtl = document.documentElement.dir === 'rtl', x = rtl ? box.right - e.clientX : e.clientX - box.left, i = Math.max(0, Math.min(N - 1, Math.floor(x / box.width * N)));
    if (i === hot) return; if (hot >= 0) mark(hot, false); hot = i; host.classList.add('hot'); mark(i, true); onHot(i);
  }
  const mark = (i, on) => { const k = cols[i]; if (k) { k.c.classList.toggle('on', on); k.r.classList.toggle('on', on); } };
  function out() { if (hot < 0) return; mark(hot, false); hot = -1; box = null; host.classList.remove('hot'); onHot(-1); }
  host.addEventListener('pointermove', over); host.addEventListener('pointerdown', over); host.addEventListener('pointerleave', out); addEventListener('scroll', () => { box = null; }, { passive: true });
  return {
    draw, get hot() { return hot; },
    /* the top of one bar, on the screen */
    tip(i) { const k = cols[i]; if (!k) return null; const r = k.c.getBoundingClientRect(); return [r.left + r.width / 2, r.bottom - k.va * r.height]; },
    drop() { cols.forEach((k, i) => [k.a, k.b].forEach((e) => move(e, 102, 340, i * 3, 'cubic-bezier(.5,0,.9,.4)'))); },
    rise() { if (D) draw(D, { replay: true }); },
    resize() { if (D) { box = null; draw(D, { instant: true }); } }
  };
};
