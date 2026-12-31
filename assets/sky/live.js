/* Kiwi · every other page of the dashboard, under the living sky.
 *
 * Today's page opens for real, out of sight (live.css), with its figures, its rights and its
 * buttons. This file reads what is written there, block by block, and hands it to the drawing
 * (live-draw.js), which sets it in new type. A press, a letter typed or a choice made on the
 * drawing is passed to the real control. When the real page changes, only what changed is
 * redrawn. Nothing is worked out here, so no figure can differ from the shop's own.
 *
 * A page with something of its own to show adds a reader and a drawing (page-*.js):
 *   KiwiSkyLive.kind('.its-block', (e, api) => ({ k: 'name', … }), (b, api) => html)
 *   KiwiSkyLive.page('nav', { compose(model, api), after(host, model) })            */
(function () {
  'use strict';
  const root = document.documentElement; if (!root.hasAttribute('data-sky') || root.classList.contains('kiwi-native')) return;
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  /* the shells today's pages are written in, and the names that are no page of their own */
  const SHELL = '.dash-genpage,.dash-equipe,.dash-menu,.dash-stock,.dash-finance', NOT = new Set(['accueil', 'tables', 'assistant', 'orders', 'terminals', 'terminaux', 'transactions-day', 'transactions', 'rapport', 'reports', 'products', 'kds']);
  const SR = '.kpg-sr,.sr-only,.visually-hidden,style,script,template,.kw-lens,.kiwi-select', KINDS = [], PAGES = {}, H = () => window.Kiwi.handlers;

  /* ── words, icons ── */
  const shown = (e) => e.checkVisibility();
  function raw(e) { let t = ''; for (const n of e.childNodes) { if (n.nodeType === 3) t += n.data; else if (n.nodeType === 1 && !n.matches(SR) && n.localName !== 'svg' && !n.hidden) t += n.localName === 'br' ? ' ' : /^(bdi|b|em|strong|i|wbr|u|a)$/.test(n.localName) ? raw(n) : ' ' + raw(n) + ' '; } return t; }
  const T = (e) => (e ? raw(e).replace(/[\u200e\u200f\u2066-\u2069]/g, '').replace(/[ \t\r\n]+/g, ' ').replace(/\u202f/g, '\u00a0').replace(/ ([,.)])/g, '$1').trim().replace(/^· | ·$|\s*✓$/g, '').replace(/([.!?]) · /g, '$1 ').replace(/ :(?=\s)/g, root.lang === 'fr' ? '$&' : ':').replace(/Orderpro/g, 'OrderPro') : ''), one = (s, r) => (r ? T($(s, r)) : '');
  const own = (e) => [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.data).join(' ').replace(/[\u200e\u200f\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim();
  function icon(e) { const s = e && (e.localName === 'svg' ? e : $('svg', e)); if (!s || s.childElementCount > 6) return ''; return `<svg viewBox="${s.getAttribute('viewBox') || '0 0 24 24'}" ${/^(currentColor|#|rgb)/.test(s.getAttribute('stroke') || '') ? 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"' : 'fill="currentColor"'} aria-hidden="true">${s.innerHTML.replace(/\s(class|style|width|height)="[^"]*"/g, '')}</svg>`; }
  const tone = (e) => ['good', 'warn', 'bad'].find((c) => e.classList.contains(c)) || (/(^|\s)(is-)?(danger|late|neg|down|error)(\s|$)/.test(e.className) ? 'bad' : ''), pct = (e, p = 'width') => { const s = e && (e.style[p] || e.style.getPropertyValue('--w') || e.style.getPropertyValue('--h') || e.style.getPropertyValue('--p')); return s ? parseFloat(s) / 100 : null; };

  /* ── the reading ── */
  let refs = null, key = '';
  /* every control that is read keeps its address: « block.number » */
  const at = (e) => { refs.push(e); return key + '.' + (refs.length - 1); };
  const can = (e) => e.matches('button,a[href],[data-action],[role=button],summary') || e.classList.contains('kpg-row');
  const badge = (e) => ({ t: T(e), c: tone(e) }), BADGE = '.kpg-badge,[class*="-kind"],[class*="-pill"]:not(button)';
  /* some of today's icons are drawn by a mask: the same mask, in the colour of the words */
  const masked = (e) => { const s = $('[class*="material-icon"]', e), m = s && getComputedStyle(s), u = m && (m.webkitMaskImage || m.maskImage); return u && u !== 'none' ? `<i class="lv-mi" style="--m:${u.replace(/"/g, "'")}"></i>` : ''; };
  function act(e) { const own = T(e), way = /^[←→‹›]$/.test(own) && (/prev/.test(e.dataset.action || '') || !/next/.test(e.dataset.action || '') && /[←‹]/.test(own) ? 'prev' : 'go'), t = (way ? '' : own) || e.getAttribute('aria-label') || e.title || own, again = /(^|-)refresh$/.test(e.dataset.action || ''); /* reading again is never what a page is for: its button stays quiet, and says only that */ return { t: again ? t.split(' · ')[0] : t, calm: again || undefined, way: way || undefined, ic: icon(e) || masked(e), only: !!way || !own && !!(icon(e) || masked(e)), k: e.matches('.atlas,.primary,.kb-primary') || undefined, off: e.disabled || e.getAttribute('aria-disabled') === 'true' || undefined, bad: e.matches('.danger,.bad,.is-danger') || undefined, tg: e.hasAttribute('aria-pressed') || undefined, on: e.getAttribute('aria-pressed') === 'true' || e.classList.contains('on') || undefined, sw: e.matches('[role=switch],.rmw-avail') ? e.getAttribute('aria-checked') === 'true' || e.classList.contains('on') || (e.getAttribute('aria-pressed') === 'true') : undefined, i: at(e) }; }
  function field(e) {
    if (e.localName === 'select') return { k: 'select', v: e.selectedOptions[0] ? e.selectedOptions[0].textContent.trim() : '', l: e.getAttribute('aria-label') || '', off: e.disabled || undefined, i: at(e) };
    if (/^(checkbox|radio)$/.test(e.type)) return { k: 'check', on: e.checked, radio: e.type === 'radio' || undefined, off: e.disabled || undefined, i: at(e) };
    if (e.type === 'file') return { k: 'file', i: at(e) };
    /* a field in a table is named by its line and its column */ const c = e.closest('td[data-l]'), c0 = c && c.parentElement.cells[0]; return { k: 'input', type: e.localName === 'textarea' ? 'area' : e.type, v: e.value, ph: e.placeholder, l: e.getAttribute('aria-label') || (c ? [c0 !== c && T(c0), c.dataset.l].filter(Boolean).join(', ') : ''), mode: e.inputMode || (e.type === 'number' ? 'decimal' : ''), mx: e.maxLength > 0 ? e.maxLength : undefined, off: e.disabled || e.readOnly || undefined, i: at(e) };
  }
  const FIELD = 'input:not([type=hidden]),textarea,select', TRACK = '[data-kpg-lens],[data-kw-lens],.kpg-tabs,[role=tablist],[role=radiogroup]';
  /* the enhanced select hides the native one: it is there as long as its line is */
  const there = (e) => shown(e) || e.matches('.kiwi-select-native') && shown(e.parentElement) || e.type === 'checkbox' && !!e.closest('label') && shown(e.closest('label')) || e.childElementCount > 0 && getComputedStyle(e).display === 'contents' && [...e.children].some(there);
  const fields = (r) => $$(FIELD, r).filter(there);
  const strip = (t, c) => (c && t.endsWith(c) ? t.slice(0, -c.length) : t).trim();
  function track(e) {
    const L = $$('[data-kpg-item],[role=tab],[role=radio],button', e).filter((x) => shown(x) && !x.parentElement.closest('[data-kpg-item]')); if (L.length < 2) return null;
    return { k: 'track', tabs: e.matches('.kpg-tabs') || undefined, L: L.map((x) => { const n = $('small,em,.count,.c,.n', x), c = n ? T(n) : '', b = $('.kpg-badge', x), all = T(x); return { t: strip(strip(all, b ? T(b) : ''), c) || x.getAttribute('aria-label') || '', n: b ? '' : c, b: b ? T(b) : '', ic: T(x) ? '' : icon(x), on: x.classList.contains('on') || x.classList.contains('active') || x.getAttribute('aria-selected') === 'true' || x.getAttribute('aria-pressed') === 'true' || x.getAttribute('aria-checked') === 'true', i: at(x) }; }) };
  }
  const figs = (e) => ({ k: 'figs', L: $$('.kx-kpi', e).filter(shown).map((q) => { const v = $('.v', q), u = v && $('.u', v), c = $('.d', q), U = T(u); let V = T(v); if (U && V.endsWith(U)) V = V.slice(0, -U.length).trim(); V = V.replace(/^(\d+ س \d+) د$/, '$1').replace(/(\d) ·$/, '$1'); const m = !U && /^(-?[\d\s\u00a0.,]+)\s*(MAD|DH|درهم|%|h|min|j|d|س|د|ي)$/.exec(V); const cur = m ? m[2] : U; return { l: one('.l', q), v: (m ? m[1].trim() : V).replace(/[.,]\d$/, (z) => (/^(MAD|DH|درهم)$/.test(cur) ? z + '0' : z)), u: cur, d: T(c), c: q.classList.contains('warn') ? 'bad' : c ? tone(c) || (/\bup\b/.test(c.className) ? 'good' : /\bdown\b/.test(c.className) ? 'bad' : '') : '', i: can(q) ? at(q) : undefined, on: q.hasAttribute('aria-pressed') ? q.getAttribute('aria-pressed') === 'true' : undefined }; }) });
  const notice = (e) => ({ k: 'notice', c: e.classList.contains('warn') || e.dataset.cvAlert === 'bad' ? 'bad' : '', ic: icon($(':scope > svg', e)), t: one('b', e), s: $$('p', e).map(T).join(' ') || (!$('b', e) ? T(e) : ''), acts: $$('button,a[href]', e).filter(shown).map(act) });
  const empty = (e) => ({ k: 'empty', ic: icon($('.ico', e) || e), t: one('h3,h2,h4,b,strong', e), s: $$('p', e).map(T).join(' '), chips: $$('.kpg-badge', e).map(T), acts: $$('button,a[href]', e).filter(shown).map(act) });
  const MONEY = /^[−–+-]?\s*[\d\s\u00a0.,]+\s*(MAD|DH|درهم)(\s*\/\s*\S+)?$/, NUM = /^[−–+-]?\s*[\d\s\u00a0.,]+\s*(MAD|DH|درهم|%|h|j|kg|g|L|l|min|pts?)?$/;
  const QTY = /^[−–+-]?\s*\d[\d\s\u00a0.,]*\s*[\p{L}²³]{1,11}$/u;
  const does = (e) => (e && e.dataset.action ? e.dataset.action + '|' + (e.dataset.arg || e.dataset.id || Object.values(e.dataset).join('|')) : ''), twice = (i, L) => { const d = i && does(refs[+i.split('.')[1]]); return d ? L.filter((a) => does(refs[+a.i.split('.')[1]]) !== d) : L; };
  /* one line of a list, whatever it is made of: who, what about them, how much, in which state, and what can be done */
  function row(e) {
    const o = { t: '', s: [], n: [], b: [], acts: [], f: [] }, me = e.childElementCount ? own(e) : ''; /* a line one picks among others */ if (e.matches('[role=checkbox]')) o.ck = e.getAttribute('aria-checked') === 'true'; if (/\d/.test(me) && MONEY.test(T(e)) && !$('button,a[href],' + BADGE + ',' + FIELD, e)) { o.n.push(T(e)); return o; } /* a sentence that sets some of its words in bold is one sentence */ const n0 = [...e.childNodes].find((n) => n.nodeType === 1 || n.nodeType === 3 && n.data.trim()); if (n0 && n0.nodeType === 3 && /\p{L}/u.test(me) && [...e.children].every((c) => /^(b|strong|em|i|bdi|br|u)$/.test(c.localName) && !c.className && !c.childElementCount)) { o.t = T(e); if (can(e)) o.i = at(e); return o; } if (/[\p{L}\d]/u.test(me) && $('[class*="-sub"],small', e)) o.t = me; const self = can(e) || getComputedStyle(e).cursor === 'pointer'; if (self) o.i = at(e); if (e.matches('.on,.is-active,.selected,[aria-pressed=true]')) o.on = true; if (e.matches('[class*="-off"],.is-off,[class*="archived"],.is-void')) o.dim = true;
    (function w(x) { for (const c of x.children) {
      if (c.matches(SR) || !there(c)) continue;
      if (c.matches('img')) { o.img = c.getAttribute('src'); continue; }
      if (c.matches('[class*="arrow"],[class*="chev"]') && !T(c)) continue;
      if (c.localName === 'svg') { if (!o.ic) o.ic = icon(c); continue; }
      if (c.matches(FIELD)) { o.f.push(field(c)); continue; }
      if (c.matches(TRACK)) { const t = track(c); if (t) o.f.push(t); continue; }
      if (c.style.backgroundColor && !T(c) && !c.childElementCount) { (o.dots = o.dots || []).push(c.style.backgroundColor); continue; }
      if (c.matches(BADGE)) { if (/[\p{L}\d]/u.test(T(c))) o.b.push(badge(c)); continue; }
      if (c !== e && c.matches('button,a[href],summary')) { const t = T(c); if (!self && !o.i && !o.t && t && !c.matches('.kb,.kb-icon') && !$(':scope > svg', c)) { o.i = at(c); if (c.childElementCount) w(c); else o.t = t; continue; } if (!t && !icon(c) && !c.matches('[role=switch],.rmw-avail') && !c.childElementCount) { o.i = o.i || at(c); continue; } o.acts.push(act(c)); continue; }
      const bar = c.style.width || c.style.getPropertyValue('--w'); if (bar && !T(c)) { o.p = pct(c); o.pc = tone(c) || tone(c.parentElement); continue; }
      const t = T(c); if (!t && !c.childElementCount) continue;
      if (/(^|\s|-)(av|avatar|ini|initials|icon)(\s|$)/.test(c.getAttribute('class') || '') && t && t.length < 4) { o.av = t; continue; }
      const mine = own(c), sub = $('[class*="-sub"]', c), leaf = !sub && ( !c.childElementCount || [...c.children].every((q) => /^(bdi|br|wbr|b|em|strong|i|a)$/.test(q.localName) && !q.matches(BADGE) && !q.className) || mine && !$('button,' + BADGE + ',small,svg,' + FIELD, c));
      if (!leaf) { if (mine) put(c, mine); w(c); continue; } put(c, t);
    } })(e); if (o.held) { const l = document.documentElement.lang, n = o.n.pop(); o.n.push(l === 'ar' ? 'المخزون: ' + n : n + (l === 'en' ? ' in stock' : ' en stock')); } o.acts = twice(o.i, o.acts); if (!o.t && !e.childElementCount) o.t = T(e); if (!o.t && o.s.length) o.t = o.s.shift(); if (!o.t && own(e)) o.t = own(e); const m = !o.no && /^(\d{1,2}) · (.+)$/.exec(o.t); if (m) { o.no = m[1]; o.t = m[2]; } return o;
    function put(c, t) { if (!/[\p{L}\d]/u.test(t)) return; const held = c.parentElement.matches('.mkd-s') && c.parentElement !== e; /* without a head above it, a stock says what it is */ if (held && c.matches('b')) { o.n.push(t); o.held = true; return; } if ((/^(MAD|DH|درهم)(\s*\/\s*\S+)?$/.test(t) || c.parentElement.matches('.mkd-s')) && (o.n.length || o.t)) { if (o.n.length) o.n[o.n.length - 1] += ' ' + t; else o.t += ' ' + t; return; } if (MONEY.test(t) || o.t && (NUM.test(t) || QTY.test(t)) && c.localName === 'strong' || o.t && (NUM.test(t) || c.matches('b') && QTY.test(t)) && /(amt|amount|price|val|total|side|num|qty|pct|\bv\b|\bp\b|\bk\b)/.test(c.className + ' ' + c.parentElement.className)) { o.n.push(t); return; } if (!o.t && (c.matches('b,strong,h3,h4,.n,.t,[class*="name"],[class*="title"],[class$="-t"]') || !/small|time/.test(c.localName) && !$('b,strong,h3,h4,.n,[class*="name"],[class*="title"],[class$="-t"]', e))) { o.t = t; return; } if (!o.t && !o.no && c.matches('.tm,[class$="-room"]') && /\d/.test(t) && t.length < 9) { o.no = t; return; } o.s.push({ t, c: tone(c) }.c ? { t, c: tone(c) } : t); }
  }
  function table(e) {
    const hs = $$('thead th', e).map((h) => ({ t: T(h) || one(SR, h), i: h.dataset.action || $('button', h) ? at($('button', h) || h) : undefined, n: h.matches('.n,.k,.r') || undefined })), rows = [], all = $$('tbody tr,tfoot tr', e).filter(shown);
    all.slice(0, lim + 1).forEach((r) => {
      const tds = [...r.children].filter((c) => shown(c) || c.hasAttribute('colspan')); if (tds.length === 1 && hs.length > 2) { const q = $$('button,a[href]', r).filter(shown); if (q.length && rows.length) { rows[rows.length - 1].acts.push(...q.map(act)); const s = $$('small,p', r).map(T).filter(Boolean); if (s.length) rows[rows.length - 1].more = s.join(' '); } else if (T(r)) rows.push({ m: 'group', cells: [{ v: T(r) }], acts: [] }); return; }
      const o = { cells: [], acts: [], m: r.matches('.tot,.total,.is-total') || r.parentElement.localName === 'tfoot' ? 'total' : r.matches('.sub,.rec') ? 'sub' : '', dim: r.matches('[class*="-off"],.is-off,[class*="archived"]') || undefined }; const open = $$('button', r).find((b) => !T(b) && !icon(b) && !b.matches('[role=switch]') && !b.childElementCount);
      if (open) o.i = at(open); else if (r.matches('.kpg-row,[data-action],[role=button]') || getComputedStyle(r).cursor === 'pointer') o.i = at(r);
      /* a phone hides the cells that are empty: the others keep their own column */ (r.childElementCount === hs.length ? [...r.children] : tds).forEach((c, x) => { if (!tds.includes(c)) { o.cells.push({ v: '', s: [], b: [], n: [], f: [], gone: true }); return; } const q = row(c), last = q.acts.filter((a) => a.i !== o.i); /* the name that opens it: the whole line does */ if (!x && q.i != null && o.i == null) o.i = q.i; delete q.i; const cell = { v: q.t, s: q.s.map((z) => (typeof z === 'string' ? z : z.t)), b: q.b, n: q.n, p: q.p, av: q.av, no: q.no, img: q.img, f: q.f, dots: q.dots, k: c.matches('.k') || undefined, c: tone(c), l: c.dataset.l, z: c.matches('.z') || undefined }; if (x && last.length && !q.t && !q.n.length) { o.acts.push(...last); if (!q.f.length) { cell.gone = true; } } else if (last.length) o.acts.push(...last); if (!cell.v && cell.n.length) cell.v = cell.n.shift(); /* an amount and, under it, what is said of it (« marge 45 % »): the amount is what its column is for; under a field one writes in, the same */ const sum = x && c.childElementCount ? own(c) : ''; if (sum && MONEY.test(sum) && cell.v && cell.v !== sum && !cell.n.length) { cell.s.unshift(cell.v); cell.v = sum; } else if (x && cell.v && cell.f.length && c.firstElementChild.matches(FIELD)) { cell.s.unshift(cell.v); cell.v = ''; } o.cells.push(cell); for (let k = +c.getAttribute('colspan') || 1; k > 1; k--) o.cells.push({ v: '', s: [], b: [], n: [], f: [], gone: true }); });
      const z = o.cells[0]; if (o.i && z && z.s && z.s.length && /^(Ouvrir|Open|Voir|View|افتح|فتح|عرض)(\s|$)/.test(z.s[z.s.length - 1])) z.s.pop();
      o.acts = twice(o.i, o.acts); rows.push(o);
    }); /* a long list writes its first lines only and says how many wait behind them (data-rest) */ return { k: 'table', hs, rows: rows.slice(0, lim), more: Math.max(0, all.length - lim) + (+e.dataset.rest || 0) };
  }
  const HEAD = '.kpg-card-head,.genpage-head,header', ROW = '.kpg-row,.st-line,li,.hx-arr,.hx-q,.rx-fraud,[class$="-row"],[class*="-row "],[class$="-line"],[class*="-line "],[class$="-item"],[class*="-item "]';
  function card(e) {
    const h = $(':scope > ' + HEAD.split(',').join(',:scope > '), e), o = { k: 'card', t: '', a: '', acts: [], b: [], tools: [], L: [] };
    if (h) { o.t = one('h2,h3,h4', h); const k = [...h.children].filter((c) => !c.matches('h2,h3,h4') && shown(c)); o.a = k.filter((c) => !c.matches('[class*="legend"]') && !$('button,a,' + BADGE + ',' + TRACK, c) && !c.matches('button,a,' + BADGE + ',' + TRACK)).map(T).filter(Boolean).join(', '); o.acts = $$('button,a[href]', h).filter((b) => shown(b) && !b.closest(TRACK)).map(act); o.b = $$('.kpg-badge', h).filter((b) => !b.closest('button')).map(badge); $$(TRACK, h).forEach((x) => { const t = track(x); if (t) o.tools.push(t); }); }
    const K = [...e.children].filter((c) => c !== h && !c.matches(SR) && there(c)), S = sheet(e, K), L = S || blocks([...e.children].filter((c) => c !== h)); while (L.length && /^(track|find|select|step|input|field|tools)$/.test(L[0].k) && !(L[0].k === 'field' && L.length > 3 && !L.some((q) => /^(rows|table|empty)$/.test(q.k)))) { const x = L.shift(); if (x.h && !o.t) { o.t = x.h.t; o.a = x.h.s; if (x.h.acts) o.acts.push(...x.h.acts); } if (x.k === 'tools') o.tools.push(...x.L); else o.tools.push(x); } o.tools = sorted(o.tools); o.L = L; if (e.dataset.nav || can(e)) o.i = at(e); /* a title with nothing under it is not a section */ return o.L.length || o.tools.length || o.acts.length || o.b.length || o.a || o.i ? o : null;
  }
  /* tools always stand in the same order: what is looked at, when, sorted how, then the search */
  const RANK = { track: 0, step: 1, input: 2, field: 3, select: 4, check: 5, act: 6, acts: 6, find: 9 }, sorted = (L) => L.map((b, i) => [b, i]).sort((a, b) => (a[0].first ? -1 : RANK[a[0].k] ?? 7) - (b[0].first ? -1 : RANK[b[0].k] ?? 7) || a[1] - b[1]).map((x) => x[0]);
  const isTool = (b) => /^(track|find|select|step|input|check|act|back)$/.test(b.k) || b.k === 'field' && b.f.k === 'select';
  /* a stretch of page → the blocks it is made of */
  function blocks(list) {
    const out = []; let head = null; const add = (x) => { if (!x) return; if (head && x.k !== 'card') { x.h = head; } head = null; out.push(x); };
    const same = (k, x) => { const l = out[out.length - 1]; if (l && l.k === k && !head) l.L.push(x); else add({ k, L: [x] }); };
    (function walk(L) { for (const x of L) {
      if (x.matches(SR) || x.localName === 'svg' && x.childElementCount < 7 || x.localName === 'input' && x.type === 'hidden') continue; const Ks = KINDS.filter((q) => x.matches(q.s)); if (!there(x) && !Ks.some((q) => q.hid)) continue; let r; for (const q of Ks) { r = q.read(x, api); if (r !== undefined) break; }
      if (Ks.length) { if (r) { (Array.isArray(r) ? r : [r]).forEach((q) => { const l = out[out.length - 1]; if (q.k === 'rows' && l && l.k === 'rows' && !head && !q.h && !l.bars === !q.bars) l.L.push(...q.L); else add(q); }); continue; } if (r === null) continue; }
      if (x.matches('.genpage-head') || x.matches('[class*="legend"]') && !/\d/.test(T(x))) continue;
      if (x.matches('.kpg-card-head')) { const q = $$('button,a[href]', x).filter((b) => shown(b) && !b.closest(TRACK)); head = { t: one('h2,h3,h4', x), s: [...x.children].filter((c) => !c.matches('h2,h3,h4,button,a') && !$('button', c)).map(T).filter(Boolean).join(', '), acts: q.map(act) }; continue; }
      if (x.matches('.kx-kpi-strip')) { add(figs(x)); continue; }
      if (x.matches('.kpg-notice')) { add(notice(x)); continue; }
      if (x.matches('.kx-empty,[class$="-empty"]')) { add(empty(x)); continue; }
      if (x.matches('table')) { add(table(x)); continue; }
      if (x.matches('.kpg-step')) { const b = $$('button', x); add({ k: 'step', t: T($('b,strong,span', x)), a: at(b[0]), z: at(b[b.length - 1]), ao: b[0].disabled || undefined, zo: b[b.length - 1].disabled || undefined }); continue; }
      if (x.matches('.kpg-search,.kfb') || x.matches('input[type=search]') || x.matches('label') && $('input[type=search]', x)) { const q = x.matches('input') ? x : $('input', x); if (q) { const f = field(q); f.k = 'find'; f.ph = f.ph || T(x); add(f); } continue; }
      if (x.matches(TRACK)) { const t = track(x); if (t) { add(t); continue; } }
      if (x.matches('details')) { const s = $('summary', x); add({ k: 'more', t: T(s), ic: icon(s), open: x.open, i: at(s), L: blocks([...x.children].filter((c) => c !== s)) }); continue; }
      if (x.matches('.kpg-card')) { add(card(x)); continue; }
      if (x.matches('.kpg-toolbar,[data-zone=toolbar],[class*="toolbar"],[class$="-bar"]') && $(FIELD + ',button', x)) { const b = blocks([...x.children]); if (b.length && b.every((q) => isTool(q) || /^(acts|field|more)$/.test(q.k))) { add({ k: 'tools', L: b }); continue; } b.forEach(add); continue; }
      if (x.matches('form,[class$="-form"],[class*="-form "],.pce-new') && fields(x).length > 1 && !$('table', x)) { add({ k: 'form', L: blocks([...x.children]) }); continue; }
      if (x.matches('.kpg-chips')) { const b = $$('button,a[href]', x).filter(shown); if (b.length) add({ k: 'chips', L: b.map(act).map((a, i) => { const c = $('.c,small', b[i]); if (c) { a.n = T(c); a.t = a.t.slice(0, a.t.length - a.n.length).trim(); } return a; }) }); else if ($('.kpg-badge', x)) add({ k: 'tags', L: $$('.kpg-badge', x).map(badge) }); continue; }
      if (x.matches(FIELD)) { add(x.matches('select') ? { ...field(x) } : field(x)); continue; }
      if (x.matches('label,[class*="field"]') && fields(x).length === 1) { const f = fields(x)[0], n = field(f), z = f.nextElementSibling; if (z && f.localName === 'input' && z.localName !== 'label' && T(z) && T(z).length < 9 && !z.matches('button')) n.u = T(z); const lab = x.localName === 'label' ? x : $('label', x) || x; let t = own(lab) || $$('span,b,.l', lab).filter((q) => !q.contains(f) && !q.closest('.kiwi-select') && shown(q)).map(T).filter(Boolean)[0] || ''; /* a menu whose word is put away on this screen says for itself what it holds */ if (!t && n.k === 'select') { add(n); continue; } add({ k: 'field', l: t, f: n, s: $$('small,p,.hint', x).filter(shown).map(T).filter((z) => z !== t).join(' ') }); continue; }
      if ($(':scope>label', x) && fields(x).length === 1 && !$('button', x)) { const f = field(fields(x)[0]); add({ k: 'field', l: one('label', x), f, s: $$('small,p', x).filter(shown).map(T).join(' ') }); continue; }
      if (x.matches('button,a[href]')) { if (x.childElementCount > 1 && T(x).length > 34 || x.matches('.kpg-row')) same('rows', row(x)); else same('acts', act(x)); continue; }
      if (x.matches('h2,h3,h4')) { head = { t: T(x), s: '' }; continue; }
      if (x.matches('ul,ol') && ![...x.children].some((c) => can(c) || $('button,' + BADGE + ',b,strong', c))) { add({ k: 'says', L: [...x.children].filter(shown).map(T).filter(Boolean) }); continue; }
      if (x.matches('dl')) { add({ k: 'steps', L: $$('dt', x).map((q) => ({ l: T(q), v: T(q.nextElementSibling) })) }); continue; }
      if (x.matches(ROW) && !$('.kpg-card,table,.kx-kpi-strip', x)) { if (T(x) || $(FIELD, x)) same('rows', row(x)); continue; }
      if (x.localName === 'svg' || x.localName === 'canvas') { add({ k: 'svg', html: x.localName === 'svg' ? x.outerHTML : '' }); continue; }
      if (x.localName === 'img') { add({ k: 'img', src: x.getAttribute('src'), alt: x.alt }); continue; }
      if (x.children.length > 1 && [...x.children].every((c) => /^\s*[■━●▬▪]/.test(c.textContent))) continue;
      const kids = [...x.children].filter((c) => !c.matches(SR) && there(c)), S = sheet(x, kids) || alike(x, kids); if (S) { S.forEach(add); continue; } const cards = kids.filter((c) => c.matches('.kpg-card') || $(':scope > .kpg-card', c));
      if (cards.length > 1 && getComputedStyle(x).display === 'grid' && getComputedStyle(x).gridTemplateColumns.split(' ').length > 1) { add({ k: 'pair', L: kids.map((c) => blocks([c])).filter((b) => b.length) }); continue; }
      if (own(x) || !kids.length || x.matches('p,small') || kids.every((c) => /^(b|strong|em|i|small|bdi|br|a|u)$/.test(c.localName) && !c.matches('button,.kb,' + BADGE))) { const t = T(x), big = x.matches('b,strong') || kids.length === 1 && kids[0].matches('b,strong') && !own(x); if (t) { if (big && t.length < (x.nextElementSibling && x.nextElementSibling.localName === 'p' ? 72 : 44) && !/[.:;!?…]$/.test(t) && !/\d/.test(t)) { head = { t, s: '' }; continue; } if (head && !head.s && x.matches('p,small,span')) head.s = t; else add({ k: 'note', t, c: tone(x), big: big || undefined }); } continue; }
      walk(kids);
    } })(list); if (head) out.push({ k: 'none', h: head }); return knit(out);
  }
  /* a list whose first line names the columns, made without a table */
  const HD = '[class$="-lhead"],[class$="-dl-head"],[class$="-thead"],[class*="-lhead "],[role=row]:first-child';
  function sheet(x, kids) {
    const h = kids[0]; if (!h || !h.matches(HD) || $('h2,h3', h) || h.childElementCount < 3) return null; const R = kids.slice(1), H = [...h.children]; if (!R.length) return [];
    if (R.some((r) => r.childElementCount !== H.length || $(':scope>button', r))) return [{ k: 'rows', L: R.slice(0, lim).map(row), more: Math.max(0, R.length - lim) }];
    const hs = H.map((q) => ({ t: T(q), n: q.matches('.r,.k,.n') || undefined })), lead = !hs[0].t ? 1 : 0; return [{ k: 'table', hs: hs.slice(lead), more: Math.max(0, R.length - lim), rows: R.slice(0, lim).map((r) => { const o = { cells: [], acts: [], m: '', dim: r.matches('.is-off') || undefined, ck: r.matches('[role=checkbox]') ? r.getAttribute('aria-checked') === 'true' : undefined }; if (can(r) || getComputedStyle(r).cursor === 'pointer') o.i = at(r); let im = null; [...r.children].forEach((c, n) => { const q = row(c); if (n < lead) { im = q; return; } const cell = { v: q.t, s: q.s.map((z) => (typeof z === 'string' ? z : z.t)), b: q.b, n: q.n, p: q.p, av: q.av, img: q.img, f: q.f, dots: q.dots }; if (!cell.v && cell.n.length) cell.v = cell.n.shift(); if (n === lead && im) { cell.img = im.img || cell.img; cell.av = im.av || cell.av; } if (n === lead) cell.ck = o.ck; o.acts.push(...q.acts); o.cells.push(cell); }); return o; }) }];
  }
  /* things of one kind, one after the other: side by side they are tiles, one under the other they are lines */
  const cls = (e) => (e.getAttribute('class') || '').split(' ')[0];
  function alike(x, kids) {
    if (!kids.length || kids.length < 2 && !/(cards|grid|list)$/.test(cls(x)) || x.matches('.kpg-toolbar') || kids.some((c) => c.localName !== kids[0].localName || cls(c) !== cls(kids[0]) || KINDS.some((q) => c.matches(q.s)) || !$('b,strong,h3,h4,.kx-sku-head', c) || $('.kpg-card-head,table,.kx-kpi-strip,h2,textarea,input:not([type=checkbox]),' + TRACK, c) || T(c).length > 420)) return null;
    const g = getComputedStyle(x), many = g.display === 'grid' && g.gridTemplateColumns.split(' ').length > 1, L = kids.slice(0, lim).map(row);
    /* figures with a name and nothing to press are figures, like everywhere else */
    if (many && L.length > 2 && L.every((o) => o.n.length === 1 && !o.i && !o.acts.length && !o.f.length && !o.img && !o.b.length)) return [{ k: 'figs', L: L.map((o) => { const m = /^(.*\d)\s*(MAD|DH|درهم|%|h|min|j|d|kg|س|د|ي|كغ)$/.exec(o.n[0]); return { l: o.t, v: m ? m[1] : o.n[0], u: m ? m[2] : '', d: o.s.map((s) => (typeof s === 'string' ? s : s.t)).join('. '), c: '' }; }) }];
    return [{ k: many ? 'tiles' : 'rows', L, more: Math.max(0, kids.length - lim) }];
  }
  /* a sentence, the field it is about, its unit and its button are one thing */
  function knit(L) {
    if (L.filter((b) => b.k === 'field').length === 1) { const i = L.findIndex((b) => b.k === 'field'), b = L[i], n = L[i + 1]; if (b.f.k === 'input' && b.f.type !== 'area' && !b.f.acts && n && n.k === 'acts' && !n.h && n.L.length < 3) { b.f.acts = n.L; L.splice(i + 1, 1); } }
    for (let i = 0; i < L.length; i++) { const b = L[i], n = L[i + 1]; if (b.k !== 'input' || b.type === 'area') continue; if (n && n.k === 'note' && !n.h && n.t.length < 26) { b.u = n.t; L.splice(i + 1, 1); } const z = L[i + 1]; if (z && z.k === 'acts' && !z.h && z.L.length === 1) { b.acts = z.L; L.splice(i + 1, 1); } const p = L[i - 1]; if (p && p.k === 'note' && (b.u || b.acts)) { L.splice(i - 1, 2, { k: 'field', l: p.t.length < 46 ? p.t : b.l, s: p.t.length < 46 ? '' : p.t, f: { ...b, h: undefined }, h: p.h }); i--; } }
    return L;
  }
  const api = { $, $$, T, one, own, icon, at, act, badge, row, table, card, track, figs, field, fields, blocks, tone, pct, shown, can, get lim() { return lim; } };

  /* ── one page open ── */
  let cur = null, lim = 60, obs = null, due = 0, hold = false; const R = new Map();
  const shell = () => { const c = $('#kw-main > .container'); return c && $$(':scope > :is(' + SHELL + ')', c).find((e) => getComputedStyle(e).display !== 'none' && e.childElementCount) || null; };
  function read() {
    const e = shell(); if (!e) return null; /* its icons are filled in a moment after it is written: read before that, a round button would be a word for a few frames and push its row */ if (window.KiwiIcon && $('i[data-icon],[data-lucide]', e)) window.KiwiIcon.render(e); R.clear(); const part = (k, f) => { key = k; refs = []; R.set(k, refs); return f(); }, h = $('.genpage-head', e), M = { nav: cur.nav, el: e, title: brief(one('h1', h || e)), facts: h ? $$('p .seg', h).map(T) : [], acts: [], bar: [], hero: null, L: [] };
    /* a hotel whose rooms were just added says « 5 chambres, 0 chambres »: the first one is the one that was counted again */ if (M.facts.length > 1 && M.nav === 'chambres' && /^\d/.test(M.facts[0])) M.facts = M.facts.slice(0, 1);
    if (h && !M.facts.length) { const p = $('p', h); if (p) M.facts = T(p).split(' · ').filter(Boolean); }
    if (h) M.acts = part('a', () => $$('.kpg-actions :is(button,a[href])', h).filter((b) => b.dataset.action !== 'page-more' && !b.hidden).map((b) => ({ ...act(b), fold: b.closest('.kpg-more-items') ? 1 : 0 }))).sort((x, y) => y.fold - x.fold);
    const kids = [...e.children].flatMap((c) => (c.matches('.genpage-head') ? [] : c.matches('.genpage-body,.genpage-foot') ? [...c.children] : [c]));
    /* the page is cut where it is cut: each stretch has its own numbers, so what did not move is not redrawn */
    const flat = part('p', () => blocks(kids)); let n = 0; flat.forEach((b) => { const x = n++; b.id = b.k + (b.t ? ':' + b.t : '') + '#' + flat.slice(0, x).filter((q) => q.k === b.k && q.t === b.t).length; });
    /* what a page keeps for itself in its body may stand beside the title */
    { const i = flat.findIndex((b) => b.k === 'top'); if (i >= 0) M.acts.push(...flat.splice(i, 1)[0].L); }
    while (flat.length && (isTool(flat[0]) || flat[0].k === 'tools')) { const b = flat.shift(); M.bar.push(...(b.k === 'tools' ? b.L : [b])); }
    const f = flat.findIndex((b) => b.k === 'figs'), c = flat.findIndex((b) => b.k === 'card' || b.k === 'pair'); if (f >= 0 && (c < 0 || f < c)) M.hero = flat.splice(f, 1)[0];
    /* tools that stand between the figures and the content belong to the bar too */
    for (let i = 0; i < flat.length && !/^(card|pair|table|rows)$/.test(flat[i].k); i++) if (isTool(flat[i]) || flat[i].k === 'tools' || flat[i].k === 'acts' && M.bar.length && !flat[i].h) { const b = flat.splice(i--, 1)[0]; M.bar.push(...(b.k === 'tools' ? b.L : [b])); }
    M.bar = sorted(M.bar); M.L = flat; return M;
  }
  const orig = (i) => { const [k, n] = i.split('.'); return (R.get(k) || [])[+n]; };
  /* the real control answers where its drawing stands: a menu opens in the right place */
  const LINE = 'tr,li,article,[class*="row"],[class*="card"],[class*="item"],[class*="line"],[data-id],[data-arg]', data = (e) => (e ? JSON.stringify(Object.entries(e.dataset).filter(([k]) => !/^(kw|kpgLens|lens|kb)/.test(k)).sort()) : ''), called = (e) => (e ? T(e.matches('tr') ? e.children[0] : $('b,strong,h3,h4', e)) : '');
  /* what is around a button is its line, never the whole page: `body` and Menu's own page have classes that speak of cards */
  const lineOf = (o) => { const l = o.parentElement && o.parentElement.closest(LINE); return l && !l.matches('body,html,' + SHELL) ? l : null; }, lineId = (o) => { const l = lineOf(o); return l ? data(l) + '|' + called(l) : ''; };
  const self = (o) => [o.localName, data(o), o.getAttribute('aria-label') || T(o)].join('|'), seat = (o) => (o.parentElement ? [...o.parentElement.children].indexOf(o) : -1) + o.className;
  /* today's page was written again just before the press: the same button is looked for in the new one. In a list it must be the same line; two that cannot be told apart are left alone, unless they stand in no line and do the same thing */
  function alive(o) {
    if (!o || o.isConnected) return o || null; const me = self(o), ln = lineId(o), at0 = seat(o); refresh(true);
    const L = [...new Set([...R.values()].flat())].filter((x) => x.isConnected && x.localName === o.localName && self(x) === me), only = (S) => { if (S.length > 1) S = S.filter((x) => seat(x) === at0); /* two arrows without a name: the one that stands in the same place */ return S.length === 1 ? S[0] : null; }; if (ln) return only(L.filter((x) => lineId(x) === ln));
    const free = L.filter((x) => !lineOf(x)); return only(free) || (T(o) || o.getAttribute('aria-label')) && free[0] || (L.length === 1 && !lineOf(L[0]).matches('tr,li,[data-id],[data-arg]') ? L[0] : null);
  }
  let by = null;
  function press(i, m) { const o = alive(typeof i === 'string' ? orig(i) : i); if (!o) return; by = m || null; if (m) o.getBoundingClientRect = () => (m.isConnected ? m : host()).getBoundingClientRect(); hold = false; o.click(); soon(30); }
  const host = () => cur && cur.host;
  /* today's page may write its field again and take the hand for itself: it stays where one types */
  function type(m, ev) { const o = alive(orig(m.dataset.i)); if (!o) return; const mine = document.activeElement === m, at = mine ? m.selectionStart : null; if (o.value !== m.value) o.value = m.value; o.dispatchEvent(new Event(ev, { bubbles: true })); if (mine && m.isConnected && document.activeElement !== m) { m.focus({ preventScroll: true }); try { m.setSelectionRange(at, at); } catch (_) { /* a number has no place in it */ } } }
  function choose(m) { const s = alive(orig(m.dataset.i)); if (!s) return; window.Kiwi.menu(m, [...s.options].map((x) => ({ label: x.textContent.trim(), active: x.selected, onClick: () => { const o = alive(s); if (!o) return; o.value = x.value; o.dispatchEvent(new Event('input', { bubbles: true })); o.dispatchEvent(new Event('change', { bubbles: true })); soon(30); } }))); }
  const soon = (t = 60) => { clearTimeout(due); due = setTimeout(() => { due = 0; refresh(); }, t); };
  /* the page one leaves may still be there while the next one is fetched: it is not drawn under the new name */
  /* a long shipped name is said short: « Stock & approvisionnement » is « Stock » (words.js) */ const brief = (t) => (window.KiwiSkyWords ? window.KiwiSkyWords(t) : t);
  const named = (e) => one('h1', $('.genpage-head', e) || e), late = () => { const o = cur.old; if (!o) return false; if (shell() === o.e && named(o.e) === o.t && performance.now() < o.end) return true; cur.old = null; return false; };
  /* many of today's pages stand in the same frame, so nothing but their name says that a button led to another one: the trip goes there too */
  const left = () => { const n = window.Kiwi.activePage, T = window.KiwiSkyTrip; if (!cur.key || n === cur.key || n === cur.nav || n === 'accueil' || !shell() || !T || T.page !== cur.nav || !(window.KiwiSkyPages[n] || add(n))) return false; const c = cur; setTimeout(() => { /* a page of the person has no entry in the menu: it comes from the button that led to it */ if (cur === c) T.open(n, null, entry(n) || (by && by.isConnected ? by : $('#sk-h1'))); }, 0); return true; };
  /* what each page is made of: on a device that has never read it, the page says it is on its way, not that it is empty */
  const NEED = { stock: 'stock', menu: 'menu', 'clients-directory': 'clients', reservations: 'reservations', equipe: 'team' };
  function still(M) {
    const B = window.KiwiSkyBooks, P = PAGES[cur.nav], what = NEED[cur.nav]; if (!what || !B || !((M.L.some((b) => b.k === 'empty' || b.L && b.L.some((x) => x && x.k === 'empty')) || P && P.bare && P.bare(M)) && B.way(what))) return;
    M.hero = null; M.facts = []; M.way = true; M.L = [{ k: 'way', id: 'way', ...B.way.say(what) }];
  }
  document.addEventListener('kiwi:arrived', (e) => { if (cur && (NEED[cur.nav] === e.detail.what || e.detail.what === 'sales')) soon(); });
  function refresh(now) { if (!cur) return; if (late()) { soon(40); return; } signs(); if (left()) return; if (!now && window.KiwiSkyDrawing.busy()) { soon(120); return; } const M = read(); if (!M) return; if (!cur.base) cur.base = M.title; if (!cur.key) cur.key = window.Kiwi.activePage; const two = mates(cur.nav); M.two = two && M.title === cur.base ? two.map((n) => ({ nav: n, t: name(n), on: n === cur.nav })) : null; cur.M = M; const P = PAGES[cur.nav]; /* an entry of the menu that opens a part of another page is called by its own name */ M.shown = M.two || P && P.named && M.title === cur.base && P.named(M) ? title(cur.nav) : M.title; if (P && P.tune) P.tune(M); still(M); window.KiwiSkyDrawing.draw(cur, M, PAGES[cur.nav] || {}, api); if (cur.go) { const f = cur.go; cur.go = null; f(); } if (cur.on && M.title) cur.say(M.title === cur.base && mates(cur.nav) ? title(cur.nav) : M.shown); }
  /* today's pages send the window back to its top each time they write themselves, some of them once more when their
     answer comes: the home is still what one sees then, its line would slip away from under the finger and the press fall beside it */
  const stay = () => { if (cur && cur.y != null && root.dataset.sky !== 'page' && scrollY !== cur.y) window.scroll({ top: cur.y, behavior: 'instant' }); };
  /* not all of them do it while they write: a scroll nobody made is undone before it is painted. A wheel, or a finger that slides, is somebody */
  addEventListener('scroll', stay, { passive: true }); for (const k of ['wheel', 'touchmove', 'keydown']) addEventListener(k, () => { if (cur) cur.y = null; }, { capture: true, passive: true });
  function watch() { if (obs) obs.disconnect(); obs = new MutationObserver((L) => { stay(); if (L.some((m) => !(m.type === 'attributes' && m.target.matches('.kw-lens,[class*="toast"]')))) soon(); }); obs.observe($('#kw-main > .container'), { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'hidden', 'disabled', 'aria-pressed', 'aria-selected', 'aria-checked', 'open'] }); }

  /* what opens it: the same function the menu calls today */
  const opener = (nav) => { const h = H(), f = h['nav-' + nav] || h[nav], p = window.KiwiPressingDashboard; return f ? f.shipped || f : /^pressing-/.test(nav) && p && p.isActive() ? () => p.showPage(nav) : null; };
  const isOpen = (nav) => !!shell() && (window.Kiwi.activePage === nav || !!cur && cur.nav === nav && !!cur.key);
  /* Menu opens without saying it is the open page: it would still be the one before, and going back there would read Menu under its name */
  function signs() { const w = cur.was, e = w && shell(); if (!e || e === w.e) return; cur.was = null; if (window.Kiwi.activePage === w.n && w.n !== cur.nav) window.Kiwi.setActivePage(cur.nav); }
  function start(nav) {
    const h = $(`.sk-own[data-own="${nav}"]`); if (cur && cur.nav === nav) { cur.host = h; return; } stop(); cur = { nav, host: h, on: false, y: scrollY, say() {} }; lim = 60; watch();
    if (!isOpen(nav)) { const f = opener(nav), o = shell(); if (o) { cur.old = { e: o, t: named(o), end: performance.now() + 1200 }; cur.was = { e: o, n: window.Kiwi.activePage }; } try { if (f) f($(`.sidebar nav :is([data-nav="${nav}"],[data-action="${nav}"])`), nav); } finally { stay(); } } if (shell() && window.Kiwi.activePage === 'accueil') window.Kiwi.setActivePage(nav); signs(); if (shell() && !cur.old) cur.key = window.Kiwi.activePage; refresh(true);
  }
  function stop() { clearTimeout(due); due = 0; if (obs) obs.disconnect(); obs = null; if (cur && PAGES[cur.nav] && PAGES[cur.nav].leave) PAGES[cur.nav].leave(); if (cur) cur.on = false; cur = null; R.clear(); }
  /* the shop's own page is put away with its class: home is home again */
  function shut() { stop(); if ([...document.body.classList].some((c) => c.startsWith('page-'))) { window.Kiwi.pageShell(); window.Kiwi.setActivePage('accueil'); } }

  function mount(h) {
    window.KiwiSkyDrawing.mount(h);
    h.addEventListener('click', (e) => { const b = e.target.closest('[data-i],[data-more],[data-go],[data-half]'); if (!b || b.matches('input,textarea') || !h.contains(b)) return; if (b.dataset.more != null) { lim += 120; const R = $('table[data-rest]'), next = R && $$('tbody tr', R).length < lim && $('[data-cd-more]', R.parentElement); if (next) next.click(); refresh(true); return; } if (b.dataset.half) { const n = b.dataset.half; if (n !== cur.nav && !(add(n) && window.KiwiSkyTrip.open(n, b.dataset.ask))) H()['nav-' + n](b); return; } if (b.dataset.go) { const f = H()[b.dataset.go]; if (f) f(b); return; } if (b.hasAttribute('data-select')) { choose(b); return; } if (b.hasAttribute('data-when')) { const o = alive(orig(b.dataset.i)); if (o) window.KiwiSkyForm.when({ el: o, label: b.getAttribute('aria-label') || '', date: 'date' }, b); return; } const own = e.target.closest('[data-stop]'); /* a card's own buttons, and the room between them, are not the card */ if (own && b.contains(own)) return; press(b.dataset.i, b); });
    h.addEventListener('input', (e) => { if (e.target.dataset.i) type(e.target, 'input'); }); h.addEventListener('change', (e) => { if (e.target.dataset.i) type(e.target, 'change'); });
    h.addEventListener('keydown', (e) => { const m = e.target; if (m.matches('input[data-i]') && e.key === 'Enter') { const o = orig(m.dataset.i); if (o) { o.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); if (o.form) o.form.requestSubmit(); } } else if ((e.key === 'Enter' || e.key === ' ') && m.matches('[data-i][role=button]')) { e.preventDefault(); press(m.dataset.i, m); } });
    h.addEventListener('focusout', (e) => { const o = e.target.dataset && e.target.dataset.i && e.target.matches('input,textarea') && orig(e.target.dataset.i); if (o) o.dispatchEvent(new FocusEvent('blur')); });
  }
  const entry = (nav) => $(`.sidebar nav :is([data-nav="${nav}"],[data-action="${nav}"])`), label = (nav) => { const a = entry(nav), s = a && $$('span', a).find((q) => q.textContent.trim() && !q.matches('.count,.tag,.k,.badge,.sk-name')); return s ? T(s) : ''; }, name = (nav) => brief(label(nav));
  /* two of today's pages that are one for the merchant: one entry in the menu, one title, a tab for each.
     A shop, or a person, that has no right to one of them keeps the other under its own name. */
  const JOIN = { cheques: 'expenses', rapport: 'reports' }, FIRST = { reports: 'rapport' }, NAMES = { reports: { fr: 'Rapports', en: 'Reports', ar: 'التقارير' }, expenses: { fr: 'Dépenses et chèques', en: 'Expenses and cheques', ar: 'المصاريف والشيكات' } };
  const mates = (nav) => { const m = JOIN[nav] || nav; if (!NAMES[m]) return null; const L = [m, ...Object.keys(JOIN).filter((k) => JOIN[k] === m)].filter((k) => { const a = entry(k); return a && !a.hidden; }); return L.length > 1 && L.includes(nav) ? L : null; }, first = (nav) => (FIRST[nav] && mates(nav) ? FIRST[nav] : nav), main = (nav) => (mates(nav) ? JOIN[nav] || nav : nav), title = (nav) => (mates(nav) ? NAMES[main(nav)][root.lang] || NAMES[main(nav)].fr : name(nav));
  /* the menu says the short name, or the name of two pages in one; the shipped word stays under it, for whoever reads it */
  function menu() { $$('.sidebar nav a').forEach((a) => { const k = a.dataset.nav || a.dataset.action; if (!k || a.closest('.sk-nt')) return; const half = !!JOIN[k] && !!mates(k), l = label(k), t = NAMES[k] && mates(k) ? title(k) : brief(l) !== l ? brief(l) : ''; let s = $('.sk-name', a); if (!s && t) { s = document.createElement('span'); s.className = 'sk-name'; a.append(s); } if (s && s.textContent !== t) s.textContent = t; /* the word it stands for, whoever wrote it: the trades’ own entries have no language key */ const o = $$('span', a).find((q) => q !== s && T(q) && !q.matches('.count,.tag,.k,.badge')); if (o && !o.classList.contains('sk-was')) o.classList.add('sk-was'); if (a.classList.contains('sk-two') !== !!t) a.classList.toggle('sk-two', !!t); if (a.classList.contains('sk-half') !== half) a.classList.toggle('sk-half', half); }); }
  menu(); addEventListener('kiwi:langchange', () => setTimeout(menu, 0)); { const n = $('.sidebar nav'); if (n) new MutationObserver(menu).observe(n, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] }); }
  /* a page is known as soon as something can open it */
  const SAID = {};
  function add(nav, said) {
    if (said) SAID[nav] = said;
    /* the floor plan's entry is a caterer's order book: a trade that keeps its own page there has it drawn */ if (!nav || NOT.has(nav) && !(window.KiwiTradeWorkspaces && window.KiwiTradeWorkspaces.config(nav)) || !opener(nav)) return false; const P = window.KiwiSkyPages; if (P[nav]) return true;
    P[nav] = { live: true, title: () => (mates(nav) ? title(nav) : (cur && cur.nav === nav && cur.M && (cur.M.shown || cur.M.title)) || name(nav) || (SAID[nav] && SAID[nav]()) || nav), mount, prepare() { if (!cur || cur.nav !== nav) start(nav); },
      enter(arg, say, from) { start(nav); /* what was added to it since it was read is read before it is seen, not a second later */ if (due && cur.M) { clearTimeout(due); due = 0; refresh(true); } cur.on = true; cur.say = say || cur.say; const go = () => { window.KiwiSkyDrawing.enter(cur, PAGES[nav] || {}, from); if (arg && PAGES[nav] && PAGES[nav].ask) PAGES[nav].ask(arg); }; /* it comes in when there is something to bring in */ if (!cur.M) { cur.go = go; refresh(true); } else go(); },
      ask() {}, leave() { if (cur && cur.nav === nav) stop(); }, /* its name in the menu, pressed again while one is somewhere inside it: back to its beginning */ top() { if (!cur || cur.nav !== nav || !cur.M || !cur.base || cur.M.title === cur.base) return false; if (this.back()) return true; const f = opener(nav); if (!f) return false; f(entry(nav), nav); soon(30); return true; }, back() { const p = PAGES[nav], b = cur && cur.M && (p && p.back ? p.back(cur.M, api) : [...cur.M.acts, ...cur.M.bar].filter((a) => a.i && a.t).find((a) => /back|retour|رجوع/i.test((orig(a.i) || { dataset: {} }).dataset.action || a.t))); if (b) { press(b.i || b); return true; } return false; }, get state() { return cur && cur.M; } }; return true;
  }
  window.KiwiSkyLive = { add, shut, main, mates, first, shell: SHELL, press, orig, holds(nav) { if (!cur) return false; if (!cur.key && shell()) cur.key = nav; return cur.nav === nav || cur.key === nav; }, opened: () => (shell() ? window.Kiwi.activePage : ''), refresh: () => soon(0), now: () => refresh(true), kind: (s, r, d, hid) => { KINDS.unshift({ s, read: r, hid }); if (d) window.KiwiSkyDrawing.kinds(d); }, page: (nav, o) => { const was = PAGES[nav] || {}; PAGES[nav] = { ...was, ...o }; /* what drew it until now, for a page that keeps a part of it */ return was; }, get model() { return cur && cur.M; }, api };
  /* another language: most of today's pages say themselves again; one that still says the same is opened again */
  const said = (M) => JSON.stringify([M.title, M.acts.map((a) => a.t), M.L.map((b) => b.t || b.h && b.h.t)]);
  /* the shop is known at last: the page that stood for it was shut underneath, it opens again under the one on screen */
  addEventListener('kiwi:venuechange', (e) => { const nav = cur && cur.nav; if (nav && e.detail && e.detail.stay) setTimeout(() => { const f = cur && cur.nav === nav && !shell() && opener(nav); if (f) { f(null, nav); cur.base = ''; refresh(true); } }, 0); });
  addEventListener('kiwi:langchange', () => { if (!cur) return; const nav = cur.nav, was = cur.M ? said(cur.M) : '', top = cur.M && cur.M.title === cur.base; if (top) cur.base = ''; setTimeout(() => { if (!cur || cur.nav !== nav) return; refresh(true); const f = opener(nav); if (!top || !cur.on || !cur.M || said(cur.M) !== was || !f) return; f(null, nav); cur.base = ''; refresh(true); }, 200); });
})();
