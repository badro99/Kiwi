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
    window.gsap.set(cols.flatMap((k) => [k.a, k.b]), { yPercent: 102 });
  }
  function draw(d, o = {}) {
    const fresh = d.a.length !== N; if (fresh) build(d.a.length); D = d;
    const top = Math.max(1, ...d.a, ...(d.b || [0])) * 1.03, w = host.clientWidth / N, every = w < 17 ? 6 : w < 26 ? 4 : w < 46 ? 2 : 1, g = window.gsap;
    cols.forEach((k, i) => {
      const t = i % every ? '' : d.labels[i]; if (k.r.textContent !== t) k.r.textContent = t; k.r.classList.toggle('now', i === d.now);
      const va = d.a[i] / top, vb = d.b ? d.b[i] / top : 0;
      [['a', va], ['b', vb]].forEach(([n, v]) => {
        if (!o.replay && !fresh && Math.abs(v - k['v' + n]) < .0004) return; k['v' + n] = v; const y = v > 0 ? (1 - v) * 100 : 102;
        if (calm.matches || o.instant) return g.set(k[n], { yPercent: y, overwrite: true });
        if (o.replay || fresh) g.fromTo(k[n], { yPercent: 102 }, { yPercent: y, duration: n === 'a' ? 1.15 : .95, delay: (o.delay || 0) + i * .022 + (n === 'a' ? .1 : 0), ease: 'elastic.out(1,.82)', overwrite: true });
        else g.to(k[n], { yPercent: y, duration: .75, delay: o.wave ? Math.abs(i - o.wave) * .018 : 0, ease: 'elastic.out(1,.86)', overwrite: true });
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
    drop(done) { const g = window.gsap; if (calm.matches) return done && done(); g.to(cols.flatMap((k) => [k.b, k.a]), { yPercent: 102, duration: .34, ease: 'power2.in', stagger: .003, overwrite: true, onComplete: done }); },
    rise() { if (D) draw(D, { replay: true }); },
    resize() { if (D) { box = null; draw(D, { instant: true }); } }
  };
};
