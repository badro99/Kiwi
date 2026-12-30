/* Kiwi · what stands in a room, seen from above (assets/sky/room.js puts it in place).
 *
 * Everything is drawn in centimetres, from the merchant's own plan: its size, its turn, its colour. A piece of furniture
 * is one small picture whose units are its real ones, so a bench twice as long has twice as many cushions and nothing is
 * ever stretched. A chair slides under its table, and is taken when a guest sits on it. Nothing here knows who the
 * guests are: it is told how many. */
(function () {
  'use strict';
  const C = () => window.KiwiFloorCore, esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]), f1 = (n) => +n.toFixed(1), hex = (c, d) => (/^#[0-9a-f]{3,8}$/i.test(c || '') ? c : d);
  const box = (x, y, w, h, r, c) => `<rect x="${f1(x)}" y="${f1(y)}" width="${f1(Math.max(0, w))}" height="${f1(Math.max(0, h))}" rx="${f1(Math.min(r, w / 2, h / 2))}" class="${c}"/>`, dot = (x, y, r, c) => `<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(r)}" class="${c}"/>`, many = (n, f) => Array.from({ length: Math.max(1, n) }, (_, i) => f(i)).join('');

  /* ── the furniture ── */
  const leaf = (w, a, at, rx, ry, c) => `<ellipse cx="${f1(w / 2)}" cy="${f1(w / 2 - at)}" rx="${f1(rx)}" ry="${f1(ry)}" transform="rotate(${f1(a)} ${f1(w / 2)} ${f1(w / 2)})" class="${c}"/>`;
  const KIND = {
    comptoir: (w, h) => box(0, 0, w, h, 18, 'c0') + box(5, 5, w - 10, h - 10, 14, 'c1'),
    /* a kitchen: its range along the back wall, a basin, and the floor of the cooks */
    cuisine(w, h) {
      const d = Math.min(46, h * .32), n = Math.min(4, Math.floor((w * .6) / 38)); return box(0, 0, w, h, 26, 'z0') + box(10, 10, w - 20, d, 15, 'z1') + (n > 0 && d > 26 ? many(n, (i) => dot(34 + i * 36, 10 + d / 2, 12, 'z2') + dot(34 + i * 36, 10 + d / 2, 5, 'z1')) : '') + (w > 140 ? box(w - 62, 10 + d * .22, 42, d * .56, 9, 'z2') : '');
    },
    passe: (w, h) => box(0, 0, w, h, 6, 'c1'),
    caisse: (w, h) => box(0, 0, w, h, 13, 'c0') + box(w * .17, h * .2, w * .66, h * .5, 6, 'lit'),
    vitrine: (w, h) => box(0, 0, w, h, 13, 'c1') + (h > 24 ? many(Math.floor((w - 16) / (h * .78)), (i) => dot(8 + h * .39 + i * h * .78 + ((w - 16) % (h * .78)) / 2, h / 2, h * .2, i % 3 === 1 ? 'cake b' : 'cake')) : ''),
    mur: (w, h) => box(0, 0, w, h, 4, 'c0'),
    /* a door ajar: its leaf, and the light that comes in; on the upper wall it opens downwards, into the room */
    porte(w, h, e) { const r = w - 6, y = h / 2, X = 3 + r * .84, Y = y - r * .54, d = `<path d="M3 ${y} L${f1(X)} ${f1(Y)} A${r} ${r} 0 0 1 ${3 + r} ${y} Z" class="arc"/>` + box(0, y - 3.5, w, 7, 3.5, 'sill') + `<rect x="0" y="${y - 3}" width="${r + 3}" height="6" rx="3" transform="rotate(-32.7 3 ${y})" class="c0"/>`; return !(+e.rot % 360) && e.y < r * .5 ? `<g transform="matrix(1 0 0 -1 0 ${h})">${d}</g>` : d; },
    fenetre: (w, h) => box(0, 0, w, h, 6, 'c1') + (w > h ? box(4, h * .3, w - 8, h * .4, 3, 'shine') : box(w * .3, 4, w * .4, h - 8, 3, 'shine')),
    colonne: (w, h) => box(0, 0, w, h, 9, 'c0') + box(4, 4, w - 8, h - 8, 6, 'c1'),
    escalier(w, h) { const n = Math.max(3, Math.min(12, Math.round(h / 15))), s = h / n; return box(0, 0, w, h, 14, 'c1') + many(n - 1, (i) => `<rect x="0" y="${f1(s * (i + 1))}" width="${w}" height="${f1(h - s * (i + 1))}" class="step"/>`); },
    wc: (w, h) => box(0, 0, w, h, 22, 'z0'),
    banquette(w, h) { const n = Math.max(1, Math.round(w / 84)), p = 5, b = Math.min(12, h * .2), cw = (w - p * (n + 1)) / n; return box(0, 0, w, h, 18, 'c0') + many(n, (i) => box(p + i * (cw + p), b, cw, h - b - p, 12, 'c1')); },
    claustra(w, h) { const n = Math.max(2, Math.round(w / 15)), s = w / n; return many(n, (i) => box(i * s + s * .2, 0, s * .6, h, 4, 'c0')); },
    plante: (w) => dot(w / 2, w / 2, w * .3, 'pot') + many(8, (i) => leaf(w, i * 45, w * .29, w * .13, w * .23, 'c0')) + many(6, (i) => leaf(w, i * 60 + 22, w * .18, w * .11, w * .18, 'c1')) + many(4, (i) => leaf(w, i * 90 + 8, w * .08, w * .08, w * .12, 'c2')),
    tapis: (w, h) => box(0, 0, w, h, 16, 'rug') + box(12, 12, w - 24, h - 24, 9, 'rug b'),
    garde(w, h) { const n = Math.max(2, Math.round(w / 62)), s = (w - h) / (n - 1); return box(0, h * .25, w, h * .5, 4, 'c1') + many(n, (i) => dot(h / 2 + i * s, h / 2, h * .5, 'c0')); },
    texte: () => '',
  };
  const NAMED = new Set(['cuisine', 'wc', 'texte', 'comptoir', 'caisse']);
  function thing(e, word) {
    const g = C().geom(e), d = KIND[e.type]; if (!d) return ''; const round = e.type === 'plante' ? Math.min(g.w, g.h) : 0, w = round || g.w, h = round || g.h, said = e.label != null ? String(e.label) : NAMED.has(e.type) && e.type !== 'texte' ? word(e.type) : '', name = said && said === said.toUpperCase() && said.length > 3 ? said[0] + said.slice(1).toLowerCase() : said, tall = h > w * 1.5;
    return `<div class="rm-e e-${e.type}" data-e="${esc(e.id)}" style="--x:${f1(e.x)};--y:${f1(e.y)};--w:${f1(g.w)};--h:${f1(g.h)};--r:${+e.rot || 0}deg;--c:${hex(C().color(e), '#8A6A45')}"><svg viewBox="0 0 ${f1(w)} ${f1(h)}" aria-hidden="true">${d(w, h, e)}</svg>${name && g.w * (tall ? 1.6 : 1) > name.length * 8 ? `<em${tall ? ' class="up"' : ''}>${esc(name)}</em>` : ''}</div>`;
  }

  /* ── a table: where its chairs are, and in which order guests take them (facing one another first) ── */
  function chairs(g) {
    const n = Math.min(24, Math.max(0, g.seats)), L = []; if (!n) return L; if (g.shape === 'round') { for (let i = 0; i < n; i++) { const a = (i / n) * 2 * Math.PI - Math.PI / 2; L.push([(g.w / 2 + 3) * Math.cos(a), (g.h / 2 + 3) * Math.sin(a), (a * 180) / Math.PI + 90]); } }
    else { const s = C().seatSlots(g.w, g.h, n), put = (k, len, at) => { for (let i = 0; i < s[k]; i++) L.push(at(((i + .5) / s[k] - .5) * len)); }; put('top', g.w, (p) => [p, -g.h / 2 - 3, 0]); put('right', g.h, (p) => [g.w / 2 + 3, p, 90]); put('bottom', g.w, (p) => [-p, g.h / 2 + 3, 180]); put('left', g.h, (p) => [-g.w / 2 - 3, -p, 270]); }
    const m = L.length, half = Math.ceil(m / 2), rank = []; for (let i = 0; i < half; i++) { rank.push(i); if (i + half < m) rank.push(i + half); } return rank.map((i) => L[i]);
  }
  /* one place at the counter is a stool: it is its own chair */
  const stool = (t, g) => t.type === 'bar' && g.seats <= 1;
  function table(t, tag = 'button') {
    const g = C().geom(t), s = stool(t, g), own = t.color ? `;--own:${hex(t.color, '#EFE7D6')}` : '';
    return `<${tag} class="rm-t${g.shape === 'round' || s ? ' round' : ''}${s ? ' stool' : ''}" data-t="${esc(t.id)}"${tag === 'button' ? ' type="button"' : ''} style="--x:${f1(t.x)};--y:${f1(t.y)};--w:${f1(g.w)};--h:${f1(g.h)};--r:${+t.rot || 0}deg${own}"><span class="body">${s ? '' : chairs(g).map(([x, y, a]) => `<i style="--cx:${f1(x)};--cy:${f1(y)};--a:${f1(a)}deg"></i>`).join('')}<span class="top"></span></span><span class="say"><b></b><small></small></span></${tag}>`;
  }
  /* the room itself: the floor its owner chose, softened by the paper of the sheet */
  function shell(zone, plane) { const r = C().room(zone); return `<div class="rm-floor f-${/^[a-z]+$/.test(r.finish) ? r.finish : 'plain'}" style="--f:${hex(r.floor, '#FBF7EE')}"></div>`; }
  window.KiwiSkyRoomDrawing = { hex, thing, table, chairs, stool, shell, esc, /* one table by itself, seen large */ alone: (t) => table({ ...t, x: 0, y: 0 }, 'div') };
})();
