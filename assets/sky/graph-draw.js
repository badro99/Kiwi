/* Kiwi · the graph of the home page, the part that draws (owner, 29 Dec 2026: « build a whole new graph
 * experience, it needs to be perfect »).
 *
 * One shape, never two: a bar is the same object in every state. Per day it stands on the ground; in
 * « Cumul » it lifts off and lands on top of the days before it; when a day is opened it widens until it
 * fills the graph, then breaks into its hours. When the period changes nobody arrives and nobody leaves
 * (owner, 30 Dec 2026: « the lines reorder themselves and become the new ones »): the bar of a day that is
 * still shown walks to its new place, the others slip behind the bars that stay and melt into them; the
 * other way round they come out from behind. They bend as they walk, and under the hand, like reeds.
 * Every side of every bar is a spring, so any movement can be interrupted by the next one.
 *
 * On a page's white sheet (Rapports) the same bars stand on the ground itself (D.flat), no wider than D.cap, with
 * a fine line of their own over them (D.c: the tickets of each hour).
 *
 * The same file runs in a worker, on its own thread, where a page that calculates cannot make it
 * stutter, and in the page itself where a browser has no OffscreenCanvas (assets/sky/graph.js). */
(function (self) {
  'use strict';
  const FOOT = 44;   /* the bars go on under the white sheet */
  /* where everything stands at rest. D: { a, b, c, mode, goal, now, cap, flat }, in the units of the figures */
  function layout(D, W, H, rtl) {
    const n = D.a.length, pitch = W / n, sum = D.mode === 'c', slot = Math.max(1.5, Math.min(D.cap || 92, pitch * (n > 45 ? .8 : n > 20 ? .74 : .82))), off = D.b ? Math.min(slot * .24, 13) : 0, last = D.now >= 0 ? D.now : n - 1;
    const series = (L) => { let s = 0; return L.map((v) => { const c = Math.round(v * 100); return sum ? (s += c) : c; }); };
    const A = series(D.a), B = D.b ? series(D.b) : null;
    /* Include every turn, even when the peak precedes a refund. */
    if (sum && B) for (let i = last + 1; i < n; i++) A[i] = A[last] + B[i] - B[last];
    const pad = sum ? 1.05 : 1.03, values = B ? A.concat(B) : A, low = Math.min(0, ...values) * pad, high = Math.max(0, sum && D.goal ? Math.round(D.goal * 100) : 0, ...values) * pad;
    const top = high / 100, y = (v) => (v - low) / (high - low || 1) * H, zero = y(0), most = Math.max(1, ...(D.c || []));
    const cols = D.a.map((v, i) => {
      const x = (i + .5) * pitch - slot / 2, late = i > last, lo = sum && i ? A[i - 1] : 0, c = { x: x + off, w: slot - off, t: y(A[i]), b: y(lo), z: zero, al: late ? 0 : 1, base: sum && !late ? 1 : 0, gx: x, gw: slot - off, gt: B ? y(B[i]) : zero, ga: B ? 1 : 0, late };
      if (late) c.gx = x + off / 2; if (rtl) { c.x = W - c.x - c.w; c.gx = W - c.gx - c.gw; } c.mid = c.m = rtl ? W - (i + .5) * pitch : (i + .5) * pitch; c.c = D.c && !late ? D.c[i] / most * H * .8 : 0; c.ca = D.c && !late ? 1 : 0; return c;
    });
    return { cols, top, zero, sum, goal: sum && D.goal ? y(Math.round(D.goal * 100)) : 0, pitch, hit: sum && D.goal ? A.findIndex((v, i) => i <= last && v >= Math.round(D.goal * 100)) : -1 };
  }

  /* k, c of each spring: the heights have a little life, the sides and the shades have none */
  const F = { t: [185, 20], b: [185, 23], z: [185, 23], gt: [170, 24], x: [230, 30], w: [230, 30], gx: [230, 30], gw: [230, 30], al: [420, 41], ga: [260, 32], base: [220, 30], m: [230, 30], c: [170, 23], ca: [150, 26], s: [190, 12], l: [240, 31] }, NAMES = Object.keys(F), SHADE = new Set(['al', 'ga', 'ca', 'base', 'l']);
  /* on the way to another period: longer strides, the bars before the period behind them */
  const FAR = { ...F, t: [150, 16], x: [112, 17], w: [112, 18], gt: [120, 17], gx: [88, 15.5], gw: [88, 16] };
  function make(canvas, frame, done) {
    const g = canvas.getContext('2d'); let W = 1, H = 1, R = 1, D = null, L = null, K = [], X = [], ink = '11,12,18', ground = ink, rtl = false, calm = false, run = false, away = false, then = 0, hot = -1, sel = null, later = [], line = { y: 0, a: 0, vy: 0, va: 0, ty: 0, ta: 0 };
    const spring = (from) => { const s = { q: {}, v: {}, wait: 0 }; NAMES.forEach((f) => { s[f] = s.q[f] = from[f] || 0; s.v[f] = (from.v || 0)[f] || 0; }); return s; }, still = (k) => { NAMES.forEach((f) => { k[f] = k.q[f]; k.v[f] = 0; }); k.wait = 0; k.far = false; }, mid = (k) => k.x + k.w / 2, near = (list, x) => list.reduce((a, k) => (!a || Math.abs(mid(k) - x) < Math.abs(mid(a) - x) ? k : a), null), wake = () => { if (!run) { run = true; then = 0; frame(tick); } };
    function aim() {
      if (!L) return; if (away) { wake(); return; } /* on its way into another period: whatever happens around it, it goes there */ const lit = (i) => (sel ? i >= sel[0] && i <= sel[1] : hot < 0 || (L.sum ? i <= hot : i === hot));
      L.cols.forEach((c, i) => { const k = K[i]; if (!k) return; NAMES.forEach((f) => { k.q[f] = c[f] || 0; }); const on = lit(i), one = !sel && i === hot; if (!on) { k.q.al = c.al * .24; k.q.ga = c.ga * .3; k.q.base = c.base * .4; } else if (L.sum && hot >= 0 && !sel && !one) k.q.al = c.al * .62; if (c.late && one && L.sum && c.t) k.q.al = .6;
        if (one && !L.sum) { const m = Math.min(L.pitch * .12, 7); k.q.x -= m / 2; k.q.w += m; } });
      /* an hour still to come has no height: the bar that goes there sinks into the ground, it does not turn grey on the way */
      if (!L.sum) L.cols.forEach((c, i) => { if (c.late && K[i] && K[i].far) K[i].q.al = 1; });
      /* the ones that leave go where they are not seen: inside a bar that stays */
      X.forEach((k) => { const h = K[k.to]; NAMES.forEach((f) => { k.q[f] = h.q[f]; }); [['x', 'w'], ['gx', 'gw']].forEach(([x, w]) => { const slim = Math.min(k[w], h.q[w] * .64); k.q[x] += (h.q[w] - slim) / 2; k.q[w] = slim; }); k.q.t *= .92; k.q.gt *= .92; k.q.base = k.q.ca = 0; });
      line.ty = L.goal; line.ta = L.goal ? (hot >= 0 || sel ? .5 : 1) : 0; if (calm) { X = []; K.forEach(still); line.y = line.ty; line.a = line.ta; }
      wake();
    }
    /* o.rise: from the ground. o.plate: from the one bar that fills the graph. Otherwise the bars there are become the new ones. */
    function set(d, o = {}) {
      const old = K, was = L; D = d; L = layout(D, W, H, rtl); const n = L.cols.length, keys = d.keys || [], same = old.length === n && old.every((k, i) => k.key === keys[i]);
      if (!old.length || o.rise) { X = []; K = L.cols.map((c, i) => { const k = spring({ ...c, t: c.z, b: c.z, gt: c.z, base: 0, c: 0, ca: 0 }); k.wait = (o.delay || 0) + i * Math.min(24, 620 / n); return k; }); }
      else if (o.plate) { const p = o.plate; X = []; K = L.cols.map((c, i) => { const k = spring(p.join ? { ...c, c: 0, ca: 0, t: i === p.i ? p.t : 0, b: 0, gt: 0, base: 0, al: i === p.i ? 1 : 0, x: i === p.i ? 0 : c.x, w: i === p.i ? W : c.w } : { ...c, c: 0, ca: 0, x: (rtl ? n - 1 - i : i) * L.pitch - .4, w: L.pitch + .8, t: p.t, b: 0, gt: 0, ga: 0, base: 0, al: 1 }); k.wait = p.join ? (i === p.i ? 0 : 90 + Math.abs(i - p.i) * Math.min(22, 500 / n)) : 40 + Math.abs(i - (n - 1) / 2) * Math.min(20, 300 / n); return k; }); }
      else if (!same) walk(keys, was.pitch);
      else if (o.turn && was.sum === L.sum) K.forEach((k, i) => { k.wait = i * Math.min(9, 150 / n); });
      else if (o.wave != null) K.forEach((k, i) => { k.wait = Math.abs(i - o.wave) * Math.min(18, 420 / n); }); else if (was && was.sum !== L.sum) K.forEach((k, i) => { k.wait = (L.sum ? i : n - 1 - i) * Math.min(17, 460 / n); });
      K.forEach((k, i) => { k.key = keys[i]; }); away = false; if (hot >= n) hot = -1; if (sel && sel[1] >= n) sel = null; aim();
    }
    /* another period. The same day, or the same hour, is the same bar. The others pair up in their order; one that
       is missing comes out from behind the nearest, one that is too many slips behind the nearest. */
    function walk(keys, gap) {
      const N = L.cols, n = N.length, pool = K, take = N.map(() => null), at = new Map(pool.filter((k) => k.key != null).map((k) => [k.key, k])), used = new Set(), line0 = pool.map((k) => [k.m, k.c, k.ca]).sort((a, b) => a[0] - b[0]);
      const give = (j, k, z) => { take[j] = k; k.o = z; used.add(k); }; N.forEach((_, j) => { const k = at.get(keys[j]); if (k && !used.has(k)) give(j, k, 2); });
      const free = pool.filter((k) => !used.has(k)), need = N.map((_, j) => j).filter((j) => !take[j]), c = Math.min(free.length, need.length); for (let q = 0; q < c; q++) give(need[Math.floor((q + .5) * need.length / c)], free[Math.floor((q + .5) * free.length / c)], 2);
      /* it stands behind the other one before it is seen, already as slim as it will be, on the side it will leave from */
      const born = (p, c2, x) => { const u = Math.max(0, Math.min(1, (x - mid(p)) / gap + .5)), k = spring(p); [['x', 'w'], ['gx', 'gw']].forEach(([a, w]) => { const slim = Math.min(p[w], c2[w]); k[a] = p[a] + (p[w] - slim) * u; k[w] = slim; }); k.t = k.b + (k.t - k.b) * .97; k.gt *= .97; k.wait = 0; return k; };
      const all = pool.concat(X); N.forEach((c2, j) => { if (take[j]) return; const x = mid(c2), k = near(X.filter((q) => !used.has(q)), x) || born(near(all, x), c2, x); give(j, k, 1); });
      X = all.filter((k) => !used.has(k)); X.forEach((k) => { const x = mid(k); k.o = 0; k.to = N.reduce((b, c2, j) => (Math.abs(mid(c2) - x) < Math.abs(mid(N[b]) - x) ? j : b), 0); }); K = take;
      /* the first of each group in the direction it walks sets off first, so nobody treads on the one in front */
      const go = K.map((k, j) => [k, mid(N[j]) - mid(k)]).concat(X.map((k) => [k, mid(N[k.to]) - mid(k)])); [1, -1].forEach((s) => { const G = go.filter((x) => x[1] * s > 2).map((x) => x[0]); if (!G.length) return; const a = Math.min(...G.map(mid)), z = Math.max(...G.map(mid)); G.forEach((k) => { k.wait = z > a ? (s > 0 ? z - mid(k) : mid(k) - a) / (z - a) * 90 : 0; }); });
      go.forEach(([k, d]) => { k.far = true; if (Math.abs(k.t - k.b) < 1) k.al = 1; if (Math.abs(d) <= 2) k.wait = 0; else { /* off at once, not after a first thought */ k.v.x += d * 3.4; k.v.gx += d * 2.6; } });
      K.forEach((k, j) => { const c2 = N[j]; if (c2.w < k.w) { k.v.w += (c2.w - k.w) * 5; k.v.gw += (c2.gw - k.gw) * 4; } });
      /* the line of the tickets is one line: it stays where it was and takes its new shape from there */
      const read = (x) => { let i = 0; while (i < line0.length - 2 && line0[i + 1][0] < x) i++; const p = line0[i], q = line0[Math.min(i + 1, line0.length - 1)], u = q[0] > p[0] ? Math.max(0, Math.min(1, (x - p[0]) / (q[0] - p[0]))) : 0; return [p[1] + (q[1] - p[1]) * u, p[2] + (q[2] - p[2]) * u]; };
      K.forEach((k, j) => { k.m = N[j].m; [k.c, k.ca] = read(k.m); k.v.m = k.v.c = k.v.ca = 0; });
    }
    const fade = () => { K.forEach((k) => { k.far = false; }); X.forEach((k) => { k.q.al = k.q.ga = 0; k.wait = 0; }); };
    /* the bar that is opened takes all the room, the others leave to each side */
    function open(i) { if (!L) return; away = true; fade(); hot = -1; sel = null; K.forEach((k, j) => { k.wait = 0; if (j === i) { k.q.x = 0; k.q.w = W; k.q.al = 1; k.q.b = 0; k.q.base = 0; } else { k.q.al = 0; k.q.base = 0; k.q.x += (j < i !== rtl ? -1 : 1) * W * .22; } k.q.ga = k.q.ca = 0; }); line.ta = 0; wake(); }
    /* the hours close up into one bar, before it goes back to its place among the days */
    function join(t) { if (!L) return; away = true; fade(); hot = -1; sel = null; const n = K.length; K.forEach((k, j) => { k.wait = 0; k.q.x = (rtl ? n - 1 - j : j) * L.pitch - .4; k.q.w = L.pitch + .8; k.q.t = t; k.q.b = 0; k.q.al = 1; k.q.ga = k.q.ca = 0; k.q.base = 0; }); line.ta = 0; wake(); }
    function kick(i, power) { if (calm) return; K.forEach((k, j) => { const d = Math.abs(i - j), v = power * Math.exp(-d * .42); if (v > 6) later.push([d * 26, k, v]); }); wake(); }
    const inside = (k, h, x, w, t) => k[x] >= h[x] - .2 && k[x] + k[w] <= h[x] + h[w] + .2 && k[t] <= h[t] + .2, under = (k, h) => inside(k, h, 'x', 'w', 't') && (k.ga < .02 || inside(k, h, 'gx', 'gw', 'gt')) && Math.abs(k.s - h.s) < 1.5;
    const go = (o, f, v, [k, c], q, dt) => { v[f] += (k * (q - o[f]) - c * v[f]) * dt; o[f] += v[f] * dt; };
    function tick(now) {
      let dt = then ? Math.min(48, now - then) : 16; then = now; let busy = false; later = later.filter((x) => { x[0] -= dt; if (x[0] > 0) return true; x[1].v.t += x[2]; return false; }); if (later.length) busy = true;
      const step = (k) => {
        if (k.wait > 0) { k.wait -= dt; busy = true; return true; } const h = dt / 3000, S = k.far ? FAR : F, most = L.sum ? 0 : Math.min(15, k.w * .42);
        for (let q = 0; q < 3; q++) { /* the top stays behind while the foot walks, then swings past it */ k.q.s = Math.max(-most, Math.min(most, -k.v.x * .012)); /* and a bar in a hurry is a little lower */ k.q.l = k.far ? Math.min(.15, Math.abs(k.v.x) / 9000) : 0; NAMES.forEach((f) => go(k, f, k.v, S[f], k.q[f], h)); }
        if (NAMES.some((f) => { const e = SHADE.has(f) ? .004 : .05; return Math.abs(k.q[f] - k[f]) > e || Math.abs(k.v[f]) > e * 12; })) { busy = true; return true; } still(k); return false;
      };
      K.forEach(step); /* once it cannot be seen any more, it is not there any more */ X = X.filter((k) => step(k) && !(k.wait <= 0 && under(k, K[k.to]))); if (X.length) busy = true;
      [['y', 'vy', 'ty', .05], ['a', 'va', 'ta', .004]].forEach(([p, v, q, e]) => { line[v] += (170 * (line[q] - line[p]) - 26 * line[v]) * dt / 1000; line[p] += line[v] * dt / 1000; if (Math.abs(line[q] - line[p]) > e || Math.abs(line[v]) > e * 12) busy = true; else { line[p] = line[q]; line[v] = 0; } });
      paint(); if (busy) frame(tick); else { run = false; if (done) done(); }
    }
    /* s: how far the free end leans. more: one more in the same drawing, so that two that overlap are not darker */
    function shape(x, w, y0, y1, r, z, s = 0, more = false) {
      const h = y1 - y0; if (h <= 0 || w < .3) return false; const m = Math.min(w / 2, h / 2); r = Math.min(r, m); z = Math.min(z, m); if (!more) g.beginPath(); s = Math.max(-h * .3, Math.min(h * .3, s));
      if (!g.roundRect) { g.rect(x, y0, w, h); return true; } if (Math.abs(s) < .12) { g.roundRect(x, y0, w, h, [r, r, z, z]); return true; }
      const q = Math.PI / 2, a = y1 - h * .4, b = y0 + r + (h - r) * .42, X0 = x + s, X1 = X0 + w; g.moveTo(x, y1 - z); g.bezierCurveTo(x, a, X0, b, X0, y0 + r); g.arc(X0 + r, y0 + r, r, 2 * q, 3 * q); g.lineTo(X1 - r, y0); g.arc(X1 - r, y0 + r, r, 3 * q, 4 * q); g.bezierCurveTo(X1, b, x + w, a, x + w, y1 - z);
      if (z > 0) { g.arc(x + w - z, y1 - z, z, 0, q); g.lineTo(x + z, y1); g.arc(x + z, y1 - z, z, q, 2 * q); } g.closePath(); return true;
    }
    function paint() {
      g.setTransform(R, 0, 0, R, 0, 0); g.clearRect(0, 0, W, H + FOOT + PAD); g.translate(0, PAD); const solid = `rgb(${ink})`, pill = (w) => Math.min(15, w / 2), flat = !!(D && D.flat), end = flat ? H : H + FOOT, base = flat ? 5 : 0; g.fillStyle = solid;
      if (line.a > .01) { g.globalAlpha = .6 * line.a; const y = H - line.y, n = Math.floor(W / 9); g.beginPath(); for (let i = 0; i <= n; i++) { const x = i * W / n; g.moveTo(x + 1.4, y); g.arc(x, y, 1.4, 0, 6.3); } g.fill(); }
      /* The free end is rounded, whichever way the bar runs. Only ground-level bars continue under the sheet. */
      const bar = (x, w, t, b, z, s, more) => {
        if (t === b) return false;
        const foot = b === z && !z ? end : H - b, r = b === z ? base : 4;
        return t > b ? shape(x, w, H - t, foot, pill(w), r, s, more) : shape(x, w, foot, H - t, r, pill(w));
      };
      /* a bar in a hurry stands clear of the ones it passes */
      const P = X.length || K.some((k) => k.far) ? X.concat(K.slice().sort((a, c) => a.o - c.o)) : K, low = (k) => 1 - Math.max(0, k.l), G = new Map(); P.forEach((k) => { if (k.ga > .01) { const a = Math.round(Math.min(1, k.ga) * 50); if (!G.has(a)) G.set(a, []); G.get(a).push(k); } });
      g.fillStyle = `rgb(${ground})`; G.forEach((list, a) => { let some = false; g.beginPath(); list.forEach((k) => { if (bar(k.gx, k.gw, k.z + (k.gt - k.z) * low(k), k.z, k.z, k.s * .8, true)) some = true; }); if (some) { g.globalAlpha = (flat ? .13 : .17) * a / 50; g.fill(); } }); g.fillStyle = solid;
      P.forEach((k) => {
        const { x, w, b, z } = k, t = b + (k.t - b) * low(k), al = Math.max(0, Math.min(1, k.al)), e = k.far && k.o !== 1 ? (k.o ? 2.6 : 1.7) * Math.max(0, Math.min(1, k.l / .05)) : 0; if (al < .01) return;
        /* Shade only the balance between the step and zero. A refund may cross zero. */
        const near = (t - z) * (b - z) > 0 ? (Math.abs(t - z) < Math.abs(b - z) ? t : b) : z;
        const under = k.base > .01 && Math.abs(near - z) > 3, far = near === t ? b : t;
        if (bar(x - e, w + e * 2, (under ? far : t) + e, under ? z : b, z, k.s)) { g.globalCompositeOperation = 'destination-out'; g.globalAlpha = Math.min(1, al * 3); g.fill(); g.globalCompositeOperation = 'source-over'; }
        if (under) { const edge = near + (near > z ? -3 : 3), q = g.createLinearGradient(0, H - edge, 0, H - z); q.addColorStop(0, `rgba(${ink},.46)`); q.addColorStop(1, `rgba(${ink},.1)`); g.fillStyle = q; g.globalAlpha = Math.min(1, k.base) * (al < 1 ? .35 + al * .65 : 1); if (shape(x, w, H - Math.max(edge, z), !z ? end : H - Math.min(edge, z), 4, 0)) g.fill(); g.fillStyle = solid; }
        g.globalAlpha = al;
        if (bar(x, w, t, b, z, k.s)) g.fill();
        else if (under && t === b) { /* A quiet hour holds its balance. */
          const y = H - t; if (shape(x, w, t > z ? y : y - 2, t > z ? y + 2 : y, 1, 1)) g.fill();
        }
      }); thread(); g.globalAlpha = 1;
    }
    /* the tickets: one fine line that never goes past a point, on its own scale, with the sheet showing on both sides of it */
    function thread() {
      const p = K.map((k, i) => ({ x: k.m, y: H - k.c, a: k.ca, i })).filter((q) => q.a > .02).sort((a, b) => a.x - b.x), n = p.length; if (!n) return; const al = Math.min(1, p.reduce((s, q) => s + q.a, 0) / n), round = (q, r) => { g.beginPath(); g.arc(q.x, q.y, r, 0, 6.3); g.fill(); }, cut = (f) => { g.globalCompositeOperation = 'destination-out'; g.globalAlpha = al; f(); g.globalCompositeOperation = 'source-over'; };
      const d = p.slice(1).map((q, i) => (q.y - p[i].y) / (q.x - p[i].x)), s = p.map((_, i) => (i === 0 ? d[0] || 0 : i === n - 1 ? d[n - 2] || 0 : d[i - 1] * d[i] <= 0 ? 0 : 2 / (1 / d[i - 1] + 1 / d[i])));
      const go = () => { g.beginPath(); g.moveTo(p[0].x, p[0].y); for (let i = 1; i < n; i++) { const h = (p[i].x - p[i - 1].x) / 3; g.bezierCurveTo(p[i - 1].x + h, p[i - 1].y + s[i - 1] * h, p[i].x - h, p[i].y - s[i] * h, p[i].x, p[i].y); } g.stroke(); };
      g.lineCap = g.lineJoin = 'round'; cut(() => { g.lineWidth = 7; go(); }); g.strokeStyle = g.fillStyle = `rgb(${ground})`; g.globalAlpha = al; g.lineWidth = 2.2; go();
      const on = p.find((q) => q.i === hot && !sel), last = rtl ? p[0] : p[n - 1], dot = on || last, r = on ? 5.5 : 4; cut(() => round(dot, r + 3)); g.globalAlpha = al; round(dot, r);
    }
    return {
      size(w, h, r) { const same = K.length && w === W && h === H, moving = run && !calm, sx = w / W, sy = h / H; W = w; H = h; R = r; canvas.width = Math.round(w * r); canvas.height = Math.round((h + FOOT + PAD) * r); if (D && !same) { L = layout(D, W, H, rtl); if (moving) { /* the frame changes while they walk: they go on, at the new scale */ K.concat(X).forEach((k) => { [['x', 'w', 'gx', 'gw', 'm'], ['t', 'b', 'z', 'gt', 'c']].forEach((F2, i) => F2.forEach((f) => { k[f] *= i ? sy : sx; k.v[f] *= i ? sy : sx; })); }); aim(); } else { X = []; aim(); K.forEach(still); } } if (K.length) paint(); },
      look(o) { if (o.ink) ink = o.ink; if (o.ground) ground = o.ground; if (o.rtl != null && o.rtl !== rtl) { rtl = o.rtl; if (D) { L = layout(D, W, H, rtl); X = []; K = L.cols.map((c, i) => { const k = spring(c); k.key = (D.keys || [])[i]; return k; }); } } if (o.calm != null) calm = o.calm; aim(); },
      set, open, join, kick, hot(i, pluck, way) { if (away) return; hot = i; if (i >= 0 && pluck && K[i] && !calm) { K[i].v.t += pluck; if (way) K.forEach((k, j) => { const d = Math.abs(j - i); if (d < 5) k.v.s += way * Math.min(150, k.w * 6) * Math.exp(-d * .62); }); } aim(); }, sel(s) { if (away) return; sel = s; aim(); }, state: () => ({ run, more: X.length, cols: K.map((k) => ({ key: k.key, x: k.x, w: k.w, t: k.t, b: k.b, al: k.al, gt: k.gt })) })
    };
  }
  const PAD = 34; const api = { layout, make, PAD, FOOT };
  if (typeof self.document === 'undefined') {
    const next = self.requestAnimationFrame ? self.requestAnimationFrame.bind(self) : (f) => setTimeout(() => f(performance.now()), 16); let G = null;
    self.onmessage = (e) => { const [k, ...x] = e.data; if (k === 'canvas') { G = make(x[0], next, () => self.postMessage(['still'])); return; } if (k === 'state') { self.postMessage(['state', G.state()]); return; } if (G) G[k](...x); };
  } else self.KiwiSkyDraw = api;
})(self);
