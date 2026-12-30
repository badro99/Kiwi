/* Kiwi · the graph of the home page, the part that draws (owner, 29 Dec 2026: « build a whole new graph
 * experience, it needs to be perfect »).
 *
 * One shape, never two: a bar is the same object in every state. Per day it stands on the ground; in
 * « Cumul » it lifts off and lands on top of the days before it; when the period changes it splits or
 * joins into the new days; when a day is opened it widens until it fills the graph, then breaks into
 * its hours. Every side of every bar is a spring, so any movement can be interrupted by the next one.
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
  const F = { t: [185, 20], b: [185, 23], z: [185, 23], gt: [170, 24], x: [230, 30], w: [230, 30], gx: [230, 30], gw: [230, 30], al: [420, 41], ga: [260, 32], base: [220, 30], m: [230, 30], c: [170, 23], ca: [150, 26] }, NAMES = Object.keys(F);
  function make(canvas, frame, done) {
    const g = canvas.getContext('2d'); let W = 1, H = 1, R = 1, D = null, L = null, K = [], ink = '11,12,18', ground = ink, rtl = false, calm = false, run = false, away = false, then = 0, hot = -1, sel = null, later = [], line = { y: 0, a: 0, vy: 0, va: 0, ty: 0, ta: 0 };
    const spring = (from) => { const s = { q: {}, v: {}, wait: 0 }; NAMES.forEach((f) => { s[f] = from[f]; s.q[f] = from[f]; s.v[f] = 0; }); return s; }, wake = () => { if (!run) { run = true; then = 0; frame(tick); } };
    function aim() {
      if (!L) return; if (away) { wake(); return; } /* on its way into another period: whatever happens around it, it goes there */ const lit = (i) => (sel ? i >= sel[0] && i <= sel[1] : hot < 0 || (L.sum ? i <= hot : i === hot));
      L.cols.forEach((c, i) => { const k = K[i]; if (!k) return; NAMES.forEach((f) => { k.q[f] = c[f]; }); const on = lit(i), one = !sel && i === hot; if (!on) { k.q.al = c.al * .24; k.q.ga = c.ga * .3; k.q.base = c.base * .4; } else if (L.sum && hot >= 0 && !sel && !one) k.q.al = c.al * .62; if (c.late && one && L.sum && c.t) k.q.al = .6;
        if (one && !L.sum) { const m = Math.min(L.pitch * .12, 7); k.q.x -= m / 2; k.q.w += m; } });
      line.ty = L.goal; line.ta = L.goal ? (hot >= 0 || sel ? .5 : 1) : 0; if (calm) { K.forEach((k) => { NAMES.forEach((f) => { k[f] = k.q[f]; k.v[f] = 0; }); k.wait = 0; }); line.y = line.ty; line.a = line.ta; }
      wake();
    }
    /* o.rise: from the ground. o.plate: from the one bar that fills the graph. Otherwise the bars there are become the new ones. */
    function set(d, o = {}) {
      const old = K, was = L; D = d; L = layout(D, W, H, rtl); const n = L.cols.length;
      if (!old.length || o.rise) K = L.cols.map((c, i) => { const k = spring({ ...c, t: c.z, b: c.z, gt: c.z, base: 0, c: 0, ca: 0 }); k.wait = (o.delay || 0) + i * Math.min(24, 620 / n); return k; });
      else if (o.plate) { const p = o.plate; K = L.cols.map((c, i) => { const k = spring(p.join ? { ...c, c: 0, ca: 0, t: i === p.i ? p.t : 0, b: 0, gt: 0, base: 0, al: i === p.i ? 1 : 0, x: i === p.i ? 0 : c.x, w: i === p.i ? W : c.w } : { ...c, c: 0, ca: 0, x: (rtl ? n - 1 - i : i) * L.pitch - .4, w: L.pitch + .8, t: p.t, b: 0, gt: 0, ga: 0, base: 0, al: 1 }); k.wait = p.join ? (i === p.i ? 0 : 90 + Math.abs(i - p.i) * Math.min(22, 500 / n)) : 40 + Math.abs(i - (n - 1) / 2) * Math.min(20, 300 / n); return k; }); }
      else if (old.length !== n) { const m = old.length; K = L.cols.map((c, j) => { const u0 = j / n * m, u1 = (j + 1) / n * m, i0 = Math.min(m - 1, Math.floor(u0 + 1e-6)), i1 = Math.min(m - 1, Math.max(i0, Math.ceil(u1 - 1e-6) - 1)), p = old[i0], q = old[i1], one = n > m, f0 = one ? u0 - i0 : 0, f1 = one ? Math.min(1, u1 - i0) : 1, span = (x, w) => { if (!one) { const l = Math.min(p[x], q[x]); return [l, Math.max(p[x] + p[w], q[x] + q[w]) - l]; } const a = rtl ? 1 - f1 : f0, z = rtl ? 1 - f0 : f1; return [p[x] + p[w] * a, p[w] * (z - a)]; }, S = span('x', 'w'), G = span('gx', 'gw'), avg = (f) => (p[f] + q[f]) / 2; const k = spring({ x: S[0], w: S[1], gx: G[0], gw: G[1], t: avg('t'), b: avg('b'), z: avg('z'), gt: avg('gt'), al: avg('al'), ga: avg('ga'), base: avg('base'), m: S[0] + S[1] / 2, c: avg('c'), ca: avg('ca') }); k.wait = j * Math.min(9, 240 / n); return k; }); }
      else if (o.wave != null) K.forEach((k, i) => { k.wait = Math.abs(i - o.wave) * Math.min(18, 420 / n); }); else if (was && was.sum !== L.sum) K.forEach((k, i) => { k.wait = (L.sum ? i : n - 1 - i) * Math.min(17, 460 / n); });
      away = false; if (hot >= n) hot = -1; if (sel && sel[1] >= n) sel = null; aim();
    }
    /* the bar that is opened takes all the room, the others leave to each side */
    function open(i) { if (!L) return; away = true; hot = -1; sel = null; K.forEach((k, j) => { k.wait = 0; if (j === i) { k.q.x = 0; k.q.w = W; k.q.al = 1; k.q.b = 0; k.q.base = 0; } else { k.q.al = 0; k.q.base = 0; k.q.x += (j < i !== rtl ? -1 : 1) * W * .22; } k.q.ga = k.q.ca = 0; }); line.ta = 0; wake(); }
    /* the hours close up into one bar, before it goes back to its place among the days */
    function join(t) { if (!L) return; away = true; hot = -1; sel = null; const n = K.length; K.forEach((k, j) => { k.wait = 0; k.q.x = (rtl ? n - 1 - j : j) * L.pitch - .4; k.q.w = L.pitch + .8; k.q.t = t; k.q.b = 0; k.q.al = 1; k.q.ga = k.q.ca = 0; k.q.base = 0; }); line.ta = 0; wake(); }
    function kick(i, power) { if (calm) return; K.forEach((k, j) => { const d = Math.abs(i - j), v = power * Math.exp(-d * .42); if (v > 6) later.push([d * 26, k, v]); }); wake(); }
    const go = (o, f, v, [k, c], q, dt) => { v[f] += (k * (q - o[f]) - c * v[f]) * dt; o[f] += v[f] * dt; };
    function tick(now) {
      let dt = then ? Math.min(48, now - then) : 16; then = now; let busy = false; later = later.filter((x) => { x[0] -= dt; if (x[0] > 0) return true; x[1].v.t += x[2]; return false; }); if (later.length) busy = true;
      K.forEach((k) => { if (k.wait > 0) { k.wait -= dt; busy = true; return; } const s = dt / 3000; for (let r = 0; r < 3; r++) NAMES.forEach((f) => go(k, f, k.v, F[f], k.q[f], s)); let still = true; NAMES.forEach((f) => { const e = f === 'al' || f === 'ga' || f === 'ca' || f === 'base' ? .004 : .05; if (Math.abs(k.q[f] - k[f]) > e || Math.abs(k.v[f]) > e * 12) still = false; }); if (still) NAMES.forEach((f) => { k[f] = k.q[f]; k.v[f] = 0; }); else busy = true; });
      [['y', 'vy', 'ty', .05], ['a', 'va', 'ta', .004]].forEach(([p, v, q, e]) => { line[v] += (170 * (line[q] - line[p]) - 26 * line[v]) * dt / 1000; line[p] += line[v] * dt / 1000; if (Math.abs(line[q] - line[p]) > e || Math.abs(line[v]) > e * 12) busy = true; else { line[p] = line[q]; line[v] = 0; } });
      paint(); if (busy) frame(tick); else { run = false; if (done) done(); }
    }
    function shape(x, w, y0, y1, r, z) { const h = y1 - y0; if (h <= 0 || w < .3) return false; const m = Math.min(w / 2, h / 2); r = Math.min(r, m); z = Math.min(z, m); g.beginPath(); if (g.roundRect) g.roundRect(x, y0, w, h, [r, r, z, z]); else g.rect(x, y0, w, h); return true; }
    function paint() {
      g.setTransform(R, 0, 0, R, 0, 0); g.clearRect(0, 0, W, H + FOOT + PAD); g.translate(0, PAD); const solid = `rgb(${ink})`, pill = (w) => Math.min(15, w / 2), flat = !!(D && D.flat), end = flat ? H : H + FOOT, base = flat ? 5 : 0; g.fillStyle = solid;
      if (line.a > .01) { g.globalAlpha = .6 * line.a; const y = H - line.y, n = Math.floor(W / 9); g.beginPath(); for (let i = 0; i <= n; i++) { const x = i * W / n; g.moveTo(x + 1.4, y); g.arc(x, y, 1.4, 0, 6.3); } g.fill(); }
      /* The free end is rounded, whichever way the bar runs. Only ground-level bars continue under the sheet. */
      const bar = (x, w, t, b, z) => {
        if (t === b) return false;
        const foot = b === z && !z ? end : H - b, r = b === z ? base : 4;
        return t > b ? shape(x, w, H - t, foot, pill(w), r) : shape(x, w, foot, H - t, r, pill(w));
      };
      g.fillStyle = `rgb(${ground})`; K.forEach((k) => { if (k.ga > .01 && bar(k.gx, k.gw, k.gt, k.z, k.z)) { g.globalAlpha = (flat ? .13 : .17) * Math.min(1, k.ga); g.fill(); } }); g.fillStyle = solid;
      K.forEach((k) => {
        const { x, w, t, b, z } = k, al = Math.max(0, Math.min(1, k.al)); if (al < .01) return;
        /* Shade only the balance between the step and zero. A refund may cross zero. */
        const near = (t - z) * (b - z) > 0 ? (Math.abs(t - z) < Math.abs(b - z) ? t : b) : z;
        const under = k.base > .01 && Math.abs(near - z) > 3, far = near === t ? b : t;
        if (bar(x, w, under ? far : t, under ? z : b, z)) { g.globalCompositeOperation = 'destination-out'; g.globalAlpha = Math.min(1, al * 3); g.fill(); g.globalCompositeOperation = 'source-over'; }
        if (under) { const edge = near + (near > z ? -3 : 3), q = g.createLinearGradient(0, H - edge, 0, H - z); q.addColorStop(0, `rgba(${ink},.46)`); q.addColorStop(1, `rgba(${ink},.1)`); g.fillStyle = q; g.globalAlpha = Math.min(1, k.base) * (al < 1 ? .35 + al * .65 : 1); if (shape(x, w, H - Math.max(edge, z), !z ? end : H - Math.min(edge, z), 4, 0)) g.fill(); g.fillStyle = solid; }
        g.globalAlpha = al;
        if (bar(x, w, t, b, z)) g.fill();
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
      size(w, h, r) { const same = K.length && w === W && h === H; W = w; H = h; R = r; canvas.width = Math.round(w * r); canvas.height = Math.round((h + FOOT + PAD) * r); if (D && !same) { L = layout(D, W, H, rtl); aim(); K.forEach((k) => { k.wait = 0; NAMES.forEach((f) => { k[f] = k.q[f]; k.v[f] = 0; }); }); } if (K.length) paint(); },
      look(o) { if (o.ink) ink = o.ink; if (o.ground) ground = o.ground; if (o.rtl != null && o.rtl !== rtl) { rtl = o.rtl; if (D) { L = layout(D, W, H, rtl); K = L.cols.map(spring); } } if (o.calm != null) calm = o.calm; aim(); },
      set, open, join, kick, hot(i, pluck) { if (away) return; hot = i; if (i >= 0 && pluck && K[i] && !calm) K[i].v.t += pluck; aim(); }, sel(s) { if (away) return; sel = s; aim(); }, state: () => ({ run, cols: K.map((k) => ({ x: k.x, w: k.w, t: k.t, b: k.b, al: k.al, gt: k.gt })) })
    };
  }
  const PAD = 34; const api = { layout, make, PAD, FOOT };
  if (typeof self.document === 'undefined') {
    const next = self.requestAnimationFrame ? self.requestAnimationFrame.bind(self) : (f) => setTimeout(() => f(performance.now()), 16); let G = null;
    self.onmessage = (e) => { const [k, ...x] = e.data; if (k === 'canvas') { G = make(x[0], next, () => self.postMessage(['still'])); return; } if (k === 'state') { self.postMessage(['state', G.state()]); return; } if (G) G[k](...x); };
  } else self.KiwiSkyDraw = api;
})(self);
