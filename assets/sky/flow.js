/* Kiwi · Rapports, where the money of the sales went, under the living sky (owner, 29 Dec 2026: « I wanna keep these,
 * but build them from scratch so they fit the new stuff »).
 *
 * The money comes in on one side in the sky's colour and flows to where it went. What leaves the shop loses its
 * colour on the way; what stays keeps it. Point at a branch and the big figure becomes that branch. Press it and the
 * others make way: it takes all the room and splits into what it is made of, with its rule and the page that explains it.
 *
 * Every word and every amount is read from the card the report already wrote (assets/pages-pro/reports-money.js, figures
 * of functions/api/_reports-money.js); this file only gives them a place. Each edge is a spring, so another period
 * reshapes the same drawing. Nothing is written inside the canvas: the words are the page's own.
 *
 * KiwiSkyFlow { read(card), put(hole, model), again(), back() } */
window.KiwiSkyFlow = (function () {
  'use strict';
  const root = document.documentElement, calm = matchMedia('(prefers-reduced-motion: reduce)'), $ = (s, r) => r.querySelector(s), $$ = (s, r) => [...r.querySelectorAll(s)], Hm = () => window.KiwiSkyHome, rtl = () => root.dir === 'rtl';
  const W = {
    fr: { sold: 'Soit {n} MAD sur 100 vendus.', came: 'Soit {n} MAD sur 100 entrés.', ofS: 'des ventes', ofC: 'de ce qui est entré', back: 'Retour' },
    en: { sold: 'That is {n} MAD out of every 100 sold.', came: 'That is {n} MAD out of every 100 that came in.', ofS: 'of sales', ofC: 'of what came in', back: 'Back' },
    ar: { sold: 'يعني {n} درهم من كل 100 مبيعات.', came: 'يعني {n} درهم من كل 100 دخلات.', ofS: 'من المبيعات', ofC: 'من اللي دخل', back: 'رجوع' }
  };
  const w = (k, o) => (W[root.lang] || W.fr)[k].replace(/\{(\w+)\}/g, (_, x) => o[x]), esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const icon = (d) => `<svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="${d}"/></svg>`, GO = 'M504-480 320-664l56-56 240 240-240 240-56-56 184-184Z', BACK = 'M560-240 320-480l240-240 56 56-184 184 184 184-56 56Z';

  /* ── the card as it was written ── */
  const T = (e) => (e ? e.textContent.replace(/[ \t\r\n]+/g, ' ').replace(/\u202f/g, '\u00a0').trim() : ''), acts = (e) => [...e.attributes].filter((a) => /^(data-|href|target|rel)/.test(a.name)).map((a) => `${a.name}="${esc(a.value)}"`).join(' '), pill = (e) => ({ t: T(e), a: acts(e), link: e.matches('a') });
  const sumOf = (e) => { const t = T(e), m = /^(.*\d)[\s\u00a0]*(\D*)$/.exec(t) || [0, t, '']; return { n: m[1], u: m[2].trim(), v: Hm().val(m[1]) }; }, small = (e) => { const c = e.cloneNode(true); $$('small', c).forEach((x) => x.remove()); return T(c); };
  function read(card) {
    const rows = $$('[data-mn-row]', card).map((r) => { const box = card.querySelector('#mn-k-' + r.dataset.mnK); return { k: r.dataset.mnK, t: small($('span', r)), s: T($('small', r)), ...sumOf($('b', r)), keep: r.classList.contains('keep'), kids: $$('li', box).map((x) => ({ t: T($('span', x)), s: T($('small', x)), ...sumOf($('b', x)) })), notes: $$(':scope > p', box).map(T), links: $$('.mn-links a', box).map(pill) }; }).sort((a, b) => a.keep - b.keep);
    return { h: T($('h3', card)), q: T($('.mn-q', card)), left: sumOf($('.mn-n', card)), bad: $('.mn-n', card).classList.contains('bad'), say: T($('.mn-head .mn-say', card)), own: $$('.mn-head button', card).map(pill), src: $$('.mn-s', card).map((x) => ({ t: T($('span', x)), ...sumOf($('b', x)), bad: x.classList.contains('bad') })), rows, todo: $$('.mn-todo', card).map((x) => ({ t: T($('span', x)), L: $$('a', x).map(pill) })), note: $$(':scope > .rp-note', card).map(T) };
  }

  /* ── where everything stands. open: the branch that is entered, or null ── */
  const heights = (L, P, least) => { const S = L.reduce((s, x) => s + x.v, 0) || 1; return L.map((x) => Math.max(least, x.v / S * P)); }, total = (L) => L.reduce((s, x) => s + x, 0);
  function layout(m, X, open) {
    const wide = X >= 680, P = wide ? 300 : 236, min = wide ? 74 : 76, one = m.src.length < 2, xs = wide ? Math.max(210, Math.min(350, X * .32)) : one ? 30 : 48, xp = one ? xs : wide ? xs * .74 : 26, xe = wide ? X * .6 : X * .3, fam = open && m.rows.find((r) => r.k === open), kids = (r) => (r.kids.length ? r.kids : [r]);
    const L = fam ? kids(fam) : m.rows, th = heights(L, P, wide ? 6 : 5), PP = total(th), rows = th.map((h) => Math.max(min, h + 14)), src = one || fam ? [] : heights(m.src, PP, 0), sh = src.map((h) => Math.max(h, wide ? 66 : 14)), tall = total(sh) + 6 * Math.max(0, sh.length - 1), need = Math.max(tall, fam ? layout(m, X, null).H : 0) - total(rows); if (need > 0) rows.forEach((h, i) => { rows[i] = h + need / rows.length; });
    const H = total(rows), top = (H - PP) / 2, at = {}, place = []; let a = top, y = 0;
    L.forEach((r, i) => { const b = y + (rows[i] - th[i]) / 2; place.push({ y, h: rows[i] }); if (fam) at[open + '/' + i] = { a, h: th[i], b, g: th[i], al: 1, split: 1, mix: fam.keep ? 1 : 0 }; else { const K = kids(r), kh = K.length > 1 ? heights(K, th[i], 0) : [th[i]], f = th[i] / total(kh); let o = 0; K.forEach((_, j) => { const q = kh[j] * f; at[r.k + '/' + j] = { a: a + o, h: q, b: b + o, g: q, al: 1, split: 0, mix: r.keep ? 1 : 0 }; o += q; }); } a += th[i]; y += rows[i]; });
    /* the branches that make way go flat against the edge they were nearest to */
    if (fam) { const z = m.rows.indexOf(fam); m.rows.forEach((r, i) => { if (r !== fam) kids(r).forEach((_, j) => { const up = i < z; at[r.k + '/' + j] = { a: up ? top : top + PP, h: 0, b: up ? -30 : H + 30, g: 0, al: 0, split: 0, mix: r.keep ? 1 : 0 }; }); }); }
    let sy = (H - tall) / 2, ty = top; const S = src.map((h, i) => { const q = { y: sy, h: sh[i], a: ty, g: h, bad: m.src[i].bad }; sy += sh[i] + 6; ty += h; return q; });
    return { wide, one: one || !!fam, xs, xp, xe, H, top, P: PP, at, place, S, L };
  }

  /* ── the drawing ── */
  const F = { a: [150, 22], h: [150, 22], b: [135, 19], g: [135, 19], al: [170, 26], split: [210, 29], mix: [170, 26] }, N = Object.keys(F);
  let el = null, C, g, m = null, G = null, X = 0, R = 1, K = new Map(), bar = { y: 0, h: 0, vy: 0, vh: 0 }, open = null, lit = null, run = false, then = 0, t0 = 0, light = null, fresh = true, seen = false, sig = '', hue = {}, wait = 0, far = 0;
  let frame = 0, visible, resize, theme, owner, active = false;
  const rgb = (v) => { const c = rgb.c || (rgb.c = document.createElement('canvas').getContext('2d')); c.fillStyle = '#000'; c.fillStyle = v.trim(); const x = c.fillStyle; return [1, 3, 5].map((i) => parseInt(x.slice(i, i + 2), 16)); }, mixed = (a, b, t) => a.map((x, i) => Math.round(x + (b[i] - x) * t)), ink = (c, a = 1) => `rgba(${c.join()},${Math.max(0, Math.min(1, a))})`;
  function look() { if (!el || !el.isConnected) return; const s = getComputedStyle(el), v = (k) => rgb(s.getPropertyValue(k)); hue = { ac: v('--ac'), sh: v('--sh'), fg: v('--sh-fg'), no: v('--sh-neg') }; hue.out = mixed(hue.sh, hue.fg, .15); hue.far = total(v('--aci')) < 380 ? [255, 255, 255] : [0, 0, 0]; wake(); }
  const wake = () => { if (active && !run) { run = true; then = 0; frame = requestAnimationFrame(tick); } };
  /* a, h: where it leaves the body of money and how thick; b, g: where it arrives; al, mix: how present it is, how much of the sky's colour is left at its end */
  function aim(now) {
    const old = new Set(K.keys()); Object.entries(G.at).forEach(([k, q]) => { old.delete(k); let s = K.get(k); if (!s) { s = { v: {} }; N.forEach((f) => { s[f] = f === 'h' || f === 'g' || f === 'al' ? 0 : q[f]; s.v[f] = 0; }); s.a = q.a + q.h / 2; s.b = q.b + q.g / 2; K.set(k, s); } s.gone = false; s.q = { ...q }; const f = k.split('/')[0], i = k.slice(f.length + 1), on = lit == null || (open ? lit === i : lit === f); if (!on) s.q.al *= .16; else if (lit != null) s.q.mix = Math.max(q.mix, .5); });
    old.forEach((k) => { const s = K.get(k); s.gone = true; s.q = { ...s.q, h: 0, g: 0, al: 0 }; }); bar.qy = G.top; bar.qh = G.P; if (now || calm.matches) { K.forEach((s, k) => { if (s.gone) K.delete(k); else N.forEach((f) => { s[f] = s.q[f]; s.v[f] = 0; }); }); bar.y = bar.qy; bar.h = bar.qh; bar.vy = bar.vh = 0; } wake();
  }
  const step = (o, v, f, q, [k, c], dt) => { v[f] += (k * (q - o[f]) - c * v[f]) * dt; o[f] += v[f] * dt; };
  function tick(now) {
    if (!G || !hue.ac || !el.isConnected) { run = false; return; } const dt = then ? Math.min(48, now - then) : 16; then = now; let busy = false; const s3 = dt / 3000;
    K.forEach((s, key) => { for (let r = 0; r < 3; r++) N.forEach((f) => step(s, s.v, f, s.q[f], F[f], s3)); let still = true; N.forEach((f) => { const e = f === 'al' || f === 'mix' || f === 'split' ? .004 : .05; if (Math.abs(s.q[f] - s[f]) > e || Math.abs(s.v[f]) > e * 12) still = false; }); if (still) { N.forEach((f) => { s[f] = s.q[f]; s.v[f] = 0; }); if (s.gone) K.delete(key); } else busy = true; });
    for (let r = 0; r < 3; r++) { bar.vy += (150 * (bar.qy - bar.y) - 22 * bar.vy) * s3; bar.y += bar.vy * s3; bar.vh += (150 * (bar.qh - bar.h) - 22 * bar.vh) * s3; bar.h += bar.vh * s3; } if (Math.abs(bar.qy - bar.y) + Math.abs(bar.qh - bar.h) > .1 || Math.abs(bar.vy) + Math.abs(bar.vh) > 1) busy = true; else { bar.y = bar.qy; bar.h = bar.qh; }
    let front = 1; if (t0) { front = Math.min(1, (now - t0) / 1500); if (front < 1) busy = true; else t0 = 0; } if (light) { light.p = (now - light.t) / 950; if (light.p >= 1) light = null; else busy = true; }
    paint(1 - Math.pow(1 - front, 3)); if (busy) frame = requestAnimationFrame(tick); else run = false;
  }
  /* one flow: straight from x0 to xa, then it bends to where it goes. rl: its corners on the left, rt and rb on the right */
  function flow(x0, xa, xb, y0, h0, y1, h1, rl, rt, rb) {
    const c = (xa + xb) / 2; rl = Math.min(rl, h0 / 2); rt = Math.min(rt, h1 / 2); rb = Math.min(rb, h1 / 2); g.beginPath(); g.moveTo(x0 + rl, y0); g.lineTo(xa, y0); g.bezierCurveTo(c, y0, c, y1, xb - rt, y1); g.arcTo(xb, y1, xb, y1 + rt, rt); g.lineTo(xb, y1 + h1 - rb); g.arcTo(xb, y1 + h1, xb - rb, y1 + h1, rb); g.bezierCurveTo(c, y1 + h1, c, y0 + h0, xa, y0 + h0); g.lineTo(x0 + rl, y0 + h0); g.arcTo(x0, y0 + h0, x0, y0 + h0 - rl, rl); g.lineTo(x0, y0 + rl); g.arcTo(x0, y0, x0 + rl, y0, rl); g.closePath();
  }
  function paint(front) {
    g.setTransform(R, 0, 0, R, 0, 0); g.clearRect(0, 0, X, far + 80); g.translate(0, 40); if (rtl()) { g.translate(X, 0); g.scale(-1, 1); }
    const { xs, xp, xe } = G, r = G.wide ? 30 : 12, trunk = m.bad && !open ? mixed(hue.out, hue.fg, .06) : hue.ac, end = G.wide ? 20 : 10, body = !G.S.length, x0 = body ? 0 : xs, g0 = body ? xs * .6 : xs, g1 = xs + (xe - xs) * .94;
    /* what came in: one body, or one piece for each source, that join */
    if (G.S.length) G.S.forEach((s, i) => { const own = s.bad ? mixed(hue.no, hue.sh, .12) : mixed(hue.ac, hue.far, i * .16), q = g.createLinearGradient(xp * .62, 0, xs, 0); q.addColorStop(0, ink(own)); q.addColorStop(1, ink(trunk)); g.fillStyle = q; flow(0, xp, xs + 1, s.y, s.h, s.a + bar.y - G.top, s.g + .6, G.wide ? 24 : 7, 0, 0); g.fill(); });
    /* one body: every branch is a single shape from the first edge to the last, so nothing shows where it leaves. What lies under them only fills the instants when they move apart. */
    g.save(); if (body) { const c = Math.min(r, bar.h / 2), q = g.createLinearGradient(0, 0, xs, 0); q.addColorStop(0, ink(trunk)); q.addColorStop(.6, ink(trunk)); q.addColorStop(1, ink(trunk, 0)); g.fillStyle = q; g.beginPath(); g.roundRect(0, bar.y, xs, bar.h, [c, 0, 0, c]); g.fill(); g.beginPath(); g.roundRect(0, bar.y - 1, xs + 1, bar.h + 2, [c, 0, 0, c]); g.rect(xs * .5, -40, X, far + 80); g.clip(); }
    /* where it went: whole while it is only one branch among others, in pieces once it is entered */
    const fam = new Map(); K.forEach((s, k) => { const f = k.split('/')[0]; if (!fam.has(f)) fam.set(f, []); fam.get(f).push(s); }); const ends = [...fam.keys()].pop();
    fam.forEach((L, f) => {
      const cut = L.some((s) => s.split > .02), a = L[0], z = L[L.length - 1], list = cut ? L : [{ ...a, h: z.a + z.h - a.a, g: z.b + z.g - a.b }];
      list.forEach((s, i) => {
        if (s.al < .01 || s.h < .2 && s.g < .2) return; const to = mixed(hue.sh, mixed(hue.out, hue.ac, s.mix), Math.max(0, Math.min(1, s.al))), q = g.createLinearGradient(g0, 0, g1, 0); for (let j = 0; j <= 8; j++) { const t = j / 8; q.addColorStop(t, ink(mixed(trunk, to, t * t * (3 - 2 * t)))); } g.fillStyle = q;
        const e = cut ? Math.max(0, s.split) : 1, first = i === 0, last = i === list.length - 1; flow(x0, xs, xe, s.a, Math.max(0, s.h) + (body && !(f === ends && last) ? .7 : 0), s.b, Math.max(0, s.g), 0, first ? end : end * e, last ? end : end * e); g.fill();
        if (light && light.k === f && !open) { const b = (xe - x0) * .32, p = x0 - b + (xe - x0 + 2 * b) * light.p, o = g.createLinearGradient(p - b, 0, p + b, 0), al = .34 * Math.sin(Math.PI * Math.min(1, light.p)); o.addColorStop(0, ink(hue.sh, 0)); o.addColorStop(.25, ink(hue.sh, al * .32)); o.addColorStop(.5, ink(hue.sh, al)); o.addColorStop(.75, ink(hue.sh, al * .32)); o.addColorStop(1, ink(hue.sh, 0)); g.fillStyle = o; g.fill(); }
      });
    });
    g.restore();
    /* poured in from the side it comes from */
    if (front < 1) { const b = xe * .34, x = front * (xe + b), q = g.createLinearGradient(x - b, 0, x, 0); q.addColorStop(0, '#000'); q.addColorStop(1, 'rgba(0,0,0,0)'); g.globalCompositeOperation = 'destination-in'; g.fillStyle = q; g.fillRect(0, -40, X, far + 80); g.globalCompositeOperation = 'source-over'; }
  }

  /* ── the words ── */
  const single = () => m.src.filter((s) => !s.bad).length < 2, share = (x) => x.s.replace(/[\s\u00a0]*%/, ''), btn = (p) => (p.link ? `<a class="ns-l" ${p.a}><span>${esc(p.t)}</span></a>` : `<button type="button" class="ns-l" ${p.a}><span>${esc(p.t)}</span></button>`), amount = (x) => `<b><bdi>${esc(x.n)}</bdi><i>${esc(x.u)}</i></b>`;
  function head(o = {}) {
    const f = open && m.rows.find((r) => r.k === open), x = lit != null ? (open ? G.L[+lit] : m.rows.find((r) => r.k === lit)) : f, only = single(), say = $('.fl-s', el), n = $('.fl-n b', el), wide = G.wide;
    $('.fl-q', el).textContent = x ? x.t : m.q; n.classList.toggle('dn', !x && m.bad); Hm().roll(n, x ? x.n : m.left.n, o); $('.fl-n i', el).textContent = x ? x.u : m.left.u;
    if (!x) say.innerHTML = esc(m.say).replace(/([\d\u00a0]+[\d]|\d)(?=[^\d]*$)/, '<b>$1</b>'); else say.textContent = x.s && !(x === f && wide) ? w(only ? 'sold' : 'came', { n: share(x) }) : ''; $('.sk-back', el).hidden = !open;
  }
  function rows() {
    const box = $('.fl-rows', el), have = new Map($$('[data-r]', box).filter((e) => !e.gone).map((e) => [e.dataset.r, e])), q = calm.matches || !seen; box.style.setProperty('--x', G.xe + (G.wide ? 22 : 14) + 'px');
    const batch = document.createDocumentFragment(), order = [], moves = [];
    G.L.forEach((x, i) => {
      const id = open ? open + '/' + i : x.k, p = G.place[i]; let e = have.get(id); have.delete(id); const make = !e; if (make) { e = document.createElement(open ? 'div' : 'button'); if (!open) { e.type = 'button'; e.setAttribute('aria-expanded', 'false'); } e.className = 'fl-r'; e.dataset.r = id; e.dataset.k = open ? i : x.k; e.innerHTML = `<span><b></b><small></small></span>${amount(x)}${open ? '' : icon(GO)}`; batch.append(e); }
      $('span>b', e).textContent = x.t; $('small', e).textContent = x.s; const n = $('bdi', e); if (n._t !== x.n) n.textContent = n._t = x.n; $('b i', e).textContent = x.u; if (!open) e.setAttribute('aria-label', [x.t, `${x.n} ${x.u}`, x.s].filter(Boolean).join(', ')); e.style.height = p.h + 'px'; e.classList.toggle('keep', !!x.keep);
      order.push(e); const dy = make ? 0 : e._y - p.y; e._y = p.y; e.style.transform = `translateY(${p.y}px)`;
      if (!q && (make || dy)) moves.push({ e, dy, make, i });
    });
    /* The model already knows both positions. Keep focus when the reading order changes. */
    const focus = document.activeElement; box.prepend(batch);
    let next = box.firstElementChild;
    for (const e of order) { if (e !== next) box.insertBefore(e, next); next = e.nextElementSibling; }
    if (focus !== document.activeElement && box.contains(focus)) focus.focus({ preventScroll: true });
    moves.forEach(({ e, dy, make, i }) => e.animate(make ? [{ opacity: 0, translate: (rtl() ? 18 : -18) + 'px 0' }, { opacity: 1, translate: '0 0' }] : [{ translate: '0 ' + dy + 'px' }, { translate: '0 0' }], { duration: make ? 620 : 700, delay: make ? (t0 ? 520 : 150) + i * 55 : 0, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'backwards' }));
    have.forEach((e) => { e.gone = true; e.inert = true; if (q) e.remove(); else e.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 150, fill: 'both' }).onfinish = () => e.remove(); });
    /* what came in, written on it, or above it where it is too narrow to be written on */
    const src = $('.fl-src', el), f = open && m.rows.find((r) => r.k === open), key = [open, G.wide, m.src.map((s) => s.t + s.n).join(), f && f.s].join('|'); if (src.dataset.k !== key) { src.dataset.k = key; src.innerHTML = f ? (G.wide && f.s ? `<div class="big" style="--y:${G.H / 2}px"><b>${esc(f.s)}</b><span>${w(single() ? 'ofS' : 'ofC')}</span></div>` : '') : m.src.map((s, i) => { const p = G.S[i]; return `<div class="${s.bad ? 'bad' : ''}" style="--y:${p ? p.y + p.h / 2 : G.H / 2}px;--i:${i}"><span>${esc(s.t)}</span>${amount(s)}</div>`; }).join(''); if (!q) $$('div', src).forEach((e) => e.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 480, delay: t0 ? 160 : 180, fill: 'backwards' })); }
    src.style.setProperty('--w', (m.src.length < 2 || open ? G.xs : G.xp) + 'px'); src.hidden = !!open && !G.wide; el.style.setProperty('--s', open ? 0 : m.src.length);
    const more = $('.fl-more', el), t = f ? f.notes.map((x) => `<p>${esc(x)}</p>`).join('') + (f.links.length ? `<div>${f.links.map(btn).join('')}</div>` : '') : ''; if (more.dataset.k !== t) { more.dataset.k = t; more.innerHTML = t; if (t && !q) more.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420, delay: 140, easing: 'ease-out', fill: 'backwards' }); }
  }
  function size() { const b = $('.fl-st', el).getBoundingClientRect(), x = Math.round(b.width); if (!x) return false; const d = Math.min(2, devicePixelRatio || 1), tall = Math.ceil(Math.max(...[null, ...m.rows.map((r) => r.k)].map((k) => layout(m, x, k).H))); if (x !== X || d !== R || tall !== far) { X = x; R = d; far = tall; C.width = Math.round(X * R); C.height = Math.round((far + 80) * R); C.style.height = far + 80 + 'px'; } return true; }
  function put2(o = {}) { if (!size()) return false; G = layout(m, X, open); const st = $('.fl-st', el); st.style.height = G.H + 'px'; el.classList.toggle('wide', G.wide); if (!hue.ac) look(); aim(o.now); rows(); head(o.head); mark(); return true; }
  const mark = () => { el.classList.toggle('lit', lit != null); $$('.fl-r', el).forEach((e) => { const is = lit != null && e.dataset.k === String(lit); e.classList.toggle('is', is); }); };
  function point(k) { if (!active || k === lit || !G) return; lit = k; if (k != null && !open && !calm.matches) light = { k, t: performance.now(), p: 0 }; aim(); mark(); head({ plain: true, hold: true }); }
  /* The drawing has its new height at once. All that stands under it slides there: the page is laid out a single time. */
  function slide(change) {
    const L = [], top = el.closest('.rs-body') || el; if (!calm.matches) for (let e = $('.fl-st', el); e && e !== top; e = e.parentElement) for (let n = e.nextElementSibling; n; n = n.nextElementSibling) L.push([n, n.getBoundingClientRect().top]);
    const y0 = $('.fl-st', el).getBoundingClientRect().top; change(); const s = $('.fl-st', el).getBoundingClientRect().top - y0;
    L.map(([n, y]) => [n, y + s - n.getBoundingClientRect().top]).forEach(([n, d]) => { if (Math.abs(d) > 1) n.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 640, easing: 'cubic-bezier(.16,1,.3,1)' }); });
  }
  function enter(k) { const was = open; if (k === was) return; open = k; lit = null; light = null; slide(put2);
    const x = k ? m.rows.find((r) => r.k === k) : m.left;
    $('.fl-status', el).textContent = [k ? x.t : m.q, x.n + ' ' + x.u, k ? x.s : m.say].filter(Boolean).join(', ');
    const b = $('.sk-back', el), r = was && $(`.fl-rows>[data-r="${was}"]`, el); if (document.activeElement && (el.contains(document.activeElement) || document.activeElement === document.body)) (k ? b : r || b).focus({ preventScroll: true }); }

  /* ── the hand ── */
  function under(e) {
    const b = $('.fl-st', el).getBoundingClientRect(), x = rtl() ? b.right - e.clientX : e.clientX - b.left, y = e.clientY - b.top; if (x < G.xs || x > G.xe) return null; let a = 0, z = 1; const px = (x - G.xs) / (G.xe - G.xs); for (let i = 0; i < 18; i++) { const t = (a + z) / 2, v = 1.5 * t * (1 - t) + t * t * t; if (v < px) a = t; else z = t; } const t = (a + z) / 2, s = t * t * (3 - 2 * t); let hit = null;
    K.forEach((q, k) => { const y0 = q.a + (q.b - q.a) * s, y1 = q.a + q.h + (q.b + q.g - q.a - q.h) * s, r = Math.max(0, 7 - (y1 - y0) / 2); if (q.al > .05 && y >= y0 - r && y <= y1 + r) hit = open ? k.split('/')[1] : k.split('/')[0]; }); return hit;
  }
  function build() {
    el = document.createElement('div'); el.className = 'fl'; el.innerHTML = `<div class="fl-h"><button type="button" class="sk-back" hidden>${icon(BACK)}</button><div><span class="fl-q"></span><p class="fl-n"><b></b><i></i></p><p class="fl-s"></p></div><div class="fl-a"></div></div><span class="fl-status" role="status"></span><div class="fl-st"><canvas aria-hidden="true"></canvas><div class="fl-src"></div><div class="fl-rows"></div></div><div class="fl-more"></div><div class="fl-todo"></div>`; C = $('canvas', el); g = C.getContext('2d'); const st = $('.fl-st', el);
    st.addEventListener('pointermove', (e) => { if (e.pointerType !== 'mouse' || !G) return; const r = e.target.closest('.fl-r'); const k = r ? r.dataset.k : under(e); st.style.cursor = !r && k != null && !open ? 'pointer' : ''; point(k); }); st.addEventListener('pointerleave', () => point(null));
    st.addEventListener('click', (e) => { if (!G) return; const r = e.target.closest('.fl-rows>button'), k = r ? r.dataset.k : open ? null : under(e); if (k != null) enter(k); });
    st.addEventListener('focusin', (e) => { const r = e.target.closest('.fl-rows>button'); if (r && r.matches(':focus-visible')) point(r.dataset.k); }); st.addEventListener('focusout', () => point(null));
    $('.sk-back', el).addEventListener('click', () => enter(null));
    el.addEventListener('keydown', (e) => { const d = { ArrowDown: 1, ArrowUp: -1 }[e.key], L = $$('.fl-rows>button', el), i = L.indexOf(document.activeElement); if (d && i >= 0 && L[i + d]) { e.preventDefault(); L[i + d].focus(); } });
    visible = new IntersectionObserver((L) => { if (active && L[L.length - 1].isIntersecting && m && !seen) show(); }, { threshold: .22 });
    resize = new ResizeObserver(() => { if (!active || !m || !seen) return; clearTimeout(wait); wait = setTimeout(() => { if (Math.round(st.getBoundingClientRect().width) !== X) { $('.fl-src', el).dataset.k = ''; put2({ now: true, head: { plain: true } }); } }, 60); });
    theme = new MutationObserver(() => { if (active && seen) look(); });
    owner = new MutationObserver(() => { if (!el.isConnected || !el.closest('.sk-own.is')) stop(); });
    addEventListener('kw:trip', stop);
  }
  function watch() {
    active = true; const st = $('.fl-st', el), page = el.closest('.sk-own'), body = el.closest('.rs-body');
    visible.observe(st); resize.observe(st); theme.observe(root, { attributes: true, attributeFilter: ['data-lum', 'data-sc', 'data-theme', 'dir'] });
    if (page) owner.observe(page, { attributes: true, attributeFilter: ['class'] });
    if (body) owner.observe(body, { childList: true });
  }
  function stop() {
    if (!active) return; active = run = false; fresh = true; t0 = 0; light = null;
    clearTimeout(wait); cancelAnimationFrame(frame); visible.disconnect(); resize.disconnect(); theme.disconnect(); owner.disconnect();
    el.getAnimations?.({ subtree: true }).forEach(a => a.cancel());
  }
  function show() { seen = true; if (!calm.matches) t0 = performance.now(); K.clear(); $('.fl-rows', el).replaceChildren(); $('.fl-src', el).dataset.k = ''; el.classList.add('in'); look(); put2({ now: true, head: { force: !calm.matches } }); }

  return {
    read,
    /* a new visit of the page: it will pour in again */
    again() { fresh = true; open = null; lit = null; },
    put(hole, model) {
      if (!el) build(); hole.replaceWith(el); if (!active) watch(); const s = JSON.stringify(model) + root.lang; if (s === sig && !fresh) { wake(); return el; } sig = s; m = model; if (open && !m.rows.some((r) => r.k === open)) open = null; lit = null;
      $('.sk-back', el).setAttribute('aria-label', w('back')); $('.fl-a', el).innerHTML = m.own.map(btn).join(''); $('.fl-todo', el).innerHTML = m.todo.map((x) => `<p><span>${esc(x.t)}</span>${x.L.map(btn).join('')}</p>`).join('') + m.note.map((x) => `<p><span>${esc(x)}</span></p>`).join('');
      if (fresh) { $('.fl-status', el).textContent = ''; fresh = false; seen = false; el.classList.remove('in'); if (size()) { G = layout(m, X, open); $('.fl-st', el).style.height = G.H + 'px'; el.classList.toggle('wide', G.wide); head({ plain: true }); g.clearRect(0, 0, C.width, C.height); } } else if (seen) put2(); else if (size()) { G = layout(m, X, open); $('.fl-st', el).style.height = G.H + 'px'; head({ plain: true }); } return el;
    },
    /* Escape: out of the branch that is on screen, and only then out of the page */
    back() { if (!open || !el.isConnected) return false; const b = el.getBoundingClientRect(); if (b.bottom < 90 || b.top > innerHeight - 90) return false; enter(null); return true; },
    get state() { return m && { open, lit, seen, x: X, at: G && G.at, still: !run, rows: m.rows.length }; }, enter, point
  };
})();
