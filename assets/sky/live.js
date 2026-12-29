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
  const SHELL = '.dash-genpage,.dash-equipe,.dash-menu,.dash-stock,.dash-finance', NOT = new Set(['accueil', 'tables', 'assistant', 'orders', 'terminals', 'transactions-day', 'transactions', 'rapport', 'reports', 'products', 'kds']);
  const SR = '.kpg-sr,.sr-only,.visually-hidden,style,script,template,.kw-lens,.kiwi-select', KINDS = [], PAGES = {}, H = () => window.Kiwi.handlers;

  /* ── words, icons ── */
  const shown = (e) => e.checkVisibility();
  function raw(e) { let t = ''; for (const n of e.childNodes) { if (n.nodeType === 3) t += n.data; else if (n.nodeType === 1 && !n.matches(SR) && n.localName !== 'svg' && !n.hidden) t += n.localName === 'br' ? ' ' : /^(bdi|b|em|strong|i|wbr|u|a)$/.test(n.localName) ? raw(n) : ' ' + raw(n) + ' '; } return t; }
  const T = (e) => (e ? raw(e).replace(/[ \t\r\n]+/g, ' ').replace(/\u202f/g, '\u00a0').replace(/ ([,.;)])/g, '$1').trim().replace(/^· | ·$/g, '').replace(/Orderpro/g, 'OrderPro') : ''), one = (s, r) => (r ? T($(s, r)) : '');
  const own = (e) => [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.data).join(' ').replace(/\s+/g, ' ').trim();
  function icon(e) { const s = e && (e.localName === 'svg' ? e : $('svg', e)); if (!s || s.childElementCount > 6) return ''; return `<svg viewBox="${s.getAttribute('viewBox') || '0 0 24 24'}" ${/^(currentColor|#|rgb)/.test(s.getAttribute('stroke') || '') ? 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"' : 'fill="currentColor"'} aria-hidden="true">${s.innerHTML.replace(/\s(class|style|width|height)="[^"]*"/g, '')}</svg>`; }
  const tone = (e) => ['good', 'warn', 'bad'].find((c) => e.classList.contains(c)) || (/(^|\s)(is-)?(danger|late|neg|down|error)(\s|$)/.test(e.className) ? 'bad' : ''), pct = (e, p = 'width') => { const s = e && (e.style[p] || e.style.getPropertyValue('--w') || e.style.getPropertyValue('--h') || e.style.getPropertyValue('--p')); return s ? parseFloat(s) / 100 : null; };

  /* ── the reading ── */
  let refs = null, key = '';
  /* every control that is read keeps its address: « block.number » */
  const at = (e) => { refs.push(e); return key + '.' + (refs.length - 1); };
  const can = (e) => e.matches('button,a[href],[data-action],[role=button],summary') || e.classList.contains('kpg-row');
  const badge = (e) => ({ t: T(e), c: tone(e) }), BADGE = '.kpg-badge,[class*="-kind"],[class*="-pill"]:not(button)';
  function act(e) { const t = T(e) || e.getAttribute('aria-label') || e.title || ''; return { t, ic: icon(e), only: !T(e), k: e.matches('.atlas,.primary,.kb-primary') || undefined, off: e.disabled || e.getAttribute('aria-disabled') === 'true' || undefined, bad: e.matches('.danger,.bad,.is-danger') || undefined, tg: e.hasAttribute('aria-pressed') || undefined, on: e.getAttribute('aria-pressed') === 'true' || e.classList.contains('on') || undefined, sw: e.matches('[role=switch],.rmw-avail') ? e.getAttribute('aria-checked') === 'true' || e.classList.contains('on') || (e.getAttribute('aria-pressed') === 'true') : undefined, i: at(e) }; }
  function field(e) {
    if (e.localName === 'select') return { k: 'select', v: e.selectedOptions[0] ? e.selectedOptions[0].textContent.trim() : '', l: e.getAttribute('aria-label') || '', off: e.disabled || undefined, i: at(e) };
    if (/^(checkbox|radio)$/.test(e.type)) return { k: 'check', on: e.checked, radio: e.type === 'radio' || undefined, off: e.disabled || undefined, i: at(e) };
    if (e.type === 'file') return { k: 'file', i: at(e) };
    return { k: 'input', type: e.localName === 'textarea' ? 'area' : e.type, v: e.value, ph: e.placeholder, l: e.getAttribute('aria-label') || '', mode: e.inputMode || (e.type === 'number' ? 'decimal' : ''), off: e.disabled || e.readOnly || undefined, i: at(e) };
  }
  const FIELD = 'input:not([type=hidden]),textarea,select', TRACK = '[data-kpg-lens],[data-kw-lens],.kpg-tabs,[role=tablist],[role=radiogroup]';
  /* the enhanced select hides the native one: it is there as long as its line is */
  const there = (e) => shown(e) || e.matches('.kiwi-select-native') && shown(e.parentElement);
  const fields = (r) => $$(FIELD, r).filter(there);
  const strip = (t, c) => (c && t.endsWith(c) ? t.slice(0, -c.length) : t).trim();
  function track(e) {
    const L = $$('[data-kpg-item],[role=tab],[role=radio],button', e).filter((x) => shown(x) && !x.parentElement.closest('[data-kpg-item]')); if (L.length < 2) return null;
    return { k: 'track', tabs: e.matches('.kpg-tabs') || undefined, L: L.map((x) => { const n = $('small,em,.count,.c,.n', x), c = n ? T(n) : '', b = $('.kpg-badge', x), all = T(x); return { t: strip(strip(all, b ? T(b) : ''), c) || x.getAttribute('aria-label') || '', n: b ? '' : c, b: b ? T(b) : '', ic: T(x) ? '' : icon(x), on: x.classList.contains('on') || x.classList.contains('active') || x.getAttribute('aria-selected') === 'true' || x.getAttribute('aria-pressed') === 'true' || x.getAttribute('aria-checked') === 'true', i: at(x) }; }) };
  }
  const figs = (e) => ({ k: 'figs', L: $$('.kx-kpi', e).filter(shown).map((q) => { const v = $('.v', q), u = v && $('.u', v), c = $('.d', q), U = T(u); let V = T(v); if (U && V.endsWith(U)) V = V.slice(0, -U.length).trim(); const m = !U && /^(-?[\d\s\u00a0.,]+)\s*(MAD|DH|درهم|%|h|min|j)$/.exec(V); return { l: one('.l', q), v: m ? m[1].trim() : V, u: m ? m[2] : U, d: T(c), c: q.classList.contains('warn') ? 'bad' : c ? tone(c) || (/\bup\b/.test(c.className) ? 'good' : /\bdown\b/.test(c.className) ? 'bad' : '') : '', i: can(q) ? at(q) : undefined }; }) });
  const notice = (e) => ({ k: 'notice', c: e.classList.contains('warn') || e.dataset.cvAlert === 'bad' ? 'bad' : '', ic: icon($(':scope > svg', e)), t: one('b', e), s: $$('p', e).map(T).join(' ') || (!$('b', e) ? T(e) : ''), acts: $$('button,a[href]', e).filter(shown).map(act) });
  const empty = (e) => ({ k: 'empty', ic: icon($('.ico', e) || e), t: one('h3,h2,h4,b,strong', e), s: $$('p', e).map(T).join(' '), chips: $$('.kpg-badge', e).map(T), acts: $$('button,a[href]', e).filter(shown).map(act) });
  const MONEY = /^[−–+-]?\s*[\d\s\u00a0.,]+\s*(MAD|DH|درهم)(\s*\/\s*\S+)?$/, NUM = /^[−–+-]?\s*[\d\s\u00a0.,]+\s*(MAD|DH|درهم|%|h|j|kg|g|L|l|min|pts?)?$/;
  const does = (e) => (e && e.dataset.action ? e.dataset.action + '|' + (e.dataset.arg || e.dataset.id || Object.values(e.dataset).join('|')) : ''), twice = (i, L) => { const d = i && does(refs[+i.split('.')[1]]); return d ? L.filter((a) => does(refs[+a.i.split('.')[1]]) !== d) : L; };
  /* one line of a list, whatever it is made of: who, what about them, how much, in which state, and what can be done */
  function row(e) {
    const o = { t: '', s: [], n: [], b: [], acts: [], f: [] }, me = e.childElementCount ? own(e) : ''; if (me && $('[class*="-sub"],small', e)) o.t = me; const self = can(e) || getComputedStyle(e).cursor === 'pointer'; if (self) o.i = at(e); if (e.matches('.on,.is-active,.selected,[aria-pressed=true]')) o.on = true; if (e.matches('[class*="-off"],.is-off,[class*="archived"],.is-void')) o.dim = true;
    (function w(x) { for (const c of x.children) {
      if (c.matches(SR) || !there(c)) continue;
      if (c.matches('img')) { o.img = c.getAttribute('src'); continue; }
      if (c.localName === 'svg') { if (!o.ic) o.ic = icon(c); continue; }
      if (c.matches(FIELD)) { o.f.push(field(c)); continue; }
      if (c.matches(BADGE)) { if (/[\p{L}\d]/u.test(T(c))) o.b.push(badge(c)); continue; }
      if (c !== e && c.matches('button,a[href],summary')) { const t = T(c); if (!self && !o.i && !o.t && t && !c.matches('.kb,.kb-icon') && (c.childElementCount > 1 || c.firstElementChild && c.firstElementChild.childElementCount)) { o.i = at(c); w(c); continue; } if (!t && !icon(c) && !c.matches('[role=switch],.rmw-avail') && !c.childElementCount) { o.i = o.i || at(c); continue; } o.acts.push(act(c)); continue; }
      const bar = c.style.width || c.style.getPropertyValue('--w'); if (bar && !T(c)) { o.p = pct(c); o.pc = tone(c) || tone(c.parentElement); continue; }
      const t = T(c); if (!t && !c.childElementCount) continue;
      if (/(^|\s|-)(av|avatar|ini|initials)(\s|$)/.test(c.className) && t.length < 4) { o.av = t; continue; }
      const mine = own(c), sub = $('[class*="-sub"]', c), leaf = !sub && ( !c.childElementCount || [...c.children].every((q) => /^(bdi|br|wbr|b|em|strong|i|a)$/.test(q.localName) && !q.matches(BADGE) && !q.className) || mine && !$('button,' + BADGE + ',small,svg,' + FIELD, c));
      if (!leaf) { if (mine) put(c, mine); w(c); continue; } put(c, t);
    } })(e); o.acts = twice(o.i, o.acts); if (!o.t && !e.childElementCount) o.t = T(e); if (!o.t && o.s.length) o.t = o.s.shift(); if (!o.t && own(e)) o.t = own(e); return o;
    function put(c, t) { if (/^(MAD|DH|درهم)$/.test(t) && (o.n.length || o.t)) { if (o.n.length) o.n[o.n.length - 1] += ' ' + t; else o.t += ' ' + t; return; } if (MONEY.test(t) || o.t && NUM.test(t) && /(amt|amount|price|val|total|side|num|qty|pct|\bv\b|\bp\b|\bk\b)/.test(c.className + ' ' + c.parentElement.className)) { o.n.push(t); return; } if (!o.t && (c.matches('b,strong,h3,h4,.n,.t,[class*="name"],[class*="title"],[class$="-t"]') || !/small|time/.test(c.localName) && !$('b,strong,h3,h4,.n,[class*="name"],[class*="title"],[class$="-t"]', e))) { o.t = t; return; } o.s.push({ t, c: tone(c) }.c ? { t, c: tone(c) } : t); }
  }
  function table(e) {
    const hs = $$('thead th', e).map((h) => ({ t: T(h) || one(SR, h), i: h.dataset.action || $('button', h) ? at($('button', h) || h) : undefined, n: h.matches('.n,.k,.r') || undefined })), rows = [], all = $$('tbody tr,tfoot tr', e).filter(shown);
    all.slice(0, lim + 1).forEach((r) => {
      const tds = [...r.children].filter((c) => shown(c)); if (tds.length === 1 && hs.length > 2) { const q = $$('button,a[href]', r).filter(shown); if (q.length && rows.length) { rows[rows.length - 1].acts.push(...q.map(act)); const s = $$('small,p', r).map(T).filter(Boolean); if (s.length) rows[rows.length - 1].more = s.join(' '); } else if (T(r)) rows.push({ m: 'group', cells: [{ v: T(r) }], acts: [] }); return; }
      const o = { cells: [], acts: [], m: r.matches('.tot,.total,.is-total') || r.parentElement.localName === 'tfoot' ? 'total' : r.matches('.sub,.rec') ? 'sub' : '', dim: r.matches('[class*="-off"],.is-off,[class*="archived"]') || undefined }; const open = $$('button', r).find((b) => !T(b) && !icon(b) && !b.matches('[role=switch]') && !b.childElementCount);
      if (open) o.i = at(open); else if (r.matches('.kpg-row,[data-action],[role=button]') || getComputedStyle(r).cursor === 'pointer') o.i = at(r);
      tds.forEach((c, x) => { const q = row(c), last = q.acts.filter((a) => a.i !== o.i); delete q.i; const cell = { v: q.t, s: q.s.map((z) => (typeof z === 'string' ? z : z.t)), b: q.b, n: q.n, p: q.p, av: q.av, img: q.img, f: q.f, k: c.matches('.k') || undefined, c: tone(c), l: c.dataset.l, z: c.matches('.z') || undefined }; if (x && last.length && !q.t && !q.n.length) { o.acts.push(...last); if (!q.f.length) { cell.gone = true; } } else if (last.length) o.acts.push(...last); if (!cell.v && cell.n.length) cell.v = cell.n.shift(); o.cells.push(cell); for (let k = +c.getAttribute('colspan') || 1; k > 1; k--) o.cells.push({ v: '', s: [], b: [], n: [], f: [], gone: true }); });
      o.acts = twice(o.i, o.acts); rows.push(o);
    }); return { k: 'table', hs, rows: rows.slice(0, lim), more: all.length > lim ? all.length - lim : 0 };
  }
  const HEAD = '.kpg-card-head,.genpage-head,header', ROW = '.kpg-row,.st-line,li,[class$="-row"],[class*="-row "],[class$="-line"],[class*="-line "],[class$="-item"],[class*="-item "]';
  function card(e) {
    const h = $(':scope > ' + HEAD.split(',').join(',:scope > '), e), o = { k: 'card', t: '', a: '', acts: [], b: [], tools: [], L: [] };
    if (h) { o.t = one('h2,h3,h4', h); const k = [...h.children].filter((c) => !c.matches('h2,h3,h4') && shown(c)); o.a = k.filter((c) => !$('button,a,' + BADGE + ',' + TRACK, c) && !c.matches('button,a,' + BADGE + ',' + TRACK)).map(T).filter(Boolean).join(', '); o.acts = $$('button,a[href]', h).filter((b) => shown(b) && !b.closest(TRACK)).map(act); o.b = $$('.kpg-badge', h).filter((b) => !b.closest('button')).map(badge); $$(TRACK, h).forEach((x) => { const t = track(x); if (t) o.tools.push(t); }); }
    const L = blocks([...e.children].filter((c) => c !== h)); while (L.length && /^(track|find|select|step|input|field|tools)$/.test(L[0].k) && !(L[0].k === 'field' && L.length > 3 && !L.some((q) => /^(rows|table|empty)$/.test(q.k)))) { const x = L.shift(); if (x.k === 'tools') o.tools.push(...x.L); else o.tools.push(x); } o.tools = sorted(o.tools); o.L = L; if (e.dataset.nav || can(e)) o.i = at(e); return o;
  }
  /* tools always stand in the same order: what is looked at, when, sorted how, then the search */
  const RANK = { track: 0, step: 1, input: 2, field: 3, select: 4, check: 5, act: 6, acts: 6, find: 9 }, sorted = (L) => L.map((b, i) => [b, i]).sort((a, b) => (RANK[a[0].k] ?? 7) - (RANK[b[0].k] ?? 7) || a[1] - b[1]).map((x) => x[0]);
  const isTool = (b) => /^(track|find|select|step|input|check|act)$/.test(b.k) || b.k === 'field' && b.f.k === 'select';
  /* a stretch of page → the blocks it is made of */
  function blocks(list) {
    const out = []; let head = null; const add = (x) => { if (!x) return; if (head && x.k !== 'card') { x.h = head; } head = null; out.push(x); };
    const same = (k, x) => { const l = out[out.length - 1]; if (l && l.k === k && !head) l.L.push(x); else add({ k, L: [x] }); };
    (function walk(L) { for (const x of L) {
      if (x.matches(SR) || x.localName === 'svg' && x.childElementCount < 7 || x.localName === 'input' && x.type === 'hidden') continue; const K = KINDS.find((q) => x.matches(q.s)); if (!there(x) && !(K && K.hid)) continue;
      if (K) { const r = K.read(x, api); if (r) { (Array.isArray(r) ? r : [r]).forEach(add); continue; } if (r === null) continue; }
      if (x.matches('.genpage-head')) continue;
      if (x.matches('.kx-kpi-strip')) { add(figs(x)); continue; }
      if (x.matches('.kpg-notice')) { add(notice(x)); continue; }
      if (x.matches('.kx-empty,[class$="-empty"]')) { add(empty(x)); continue; }
      if (x.matches('table')) { add(table(x)); continue; }
      if (x.matches('.kpg-step')) { const b = $$('button', x); add({ k: 'step', t: T($('b,strong,span', x)), a: at(b[0]), z: at(b[b.length - 1]), ao: b[0].disabled || undefined, zo: b[b.length - 1].disabled || undefined }); continue; }
      if (x.matches('.kpg-search,.kfb') || x.matches('input[type=search]')) { const q = x.matches('input') ? x : $('input', x); if (q) { const f = field(q); f.k = 'find'; f.ph = f.ph || T(x); add(f); } continue; }
      if (x.matches(TRACK)) { const t = track(x); if (t) { add(t); continue; } }
      if (x.matches('details')) { const s = $('summary', x); add({ k: 'more', t: T(s), ic: icon(s), open: x.open, i: at(s), L: blocks([...x.children].filter((c) => c !== s)) }); continue; }
      if (x.matches('.kpg-card')) { add(card(x)); continue; }
      if (x.matches('.kpg-toolbar,[data-zone=toolbar],[class*="toolbar"],[class$="-bar"]') && $(FIELD + ',button', x)) { const b = blocks([...x.children]); if (b.length && b.every((q) => isTool(q) || /^(acts|field|more)$/.test(q.k))) { add({ k: 'tools', L: b }); continue; } b.forEach(add); continue; }
      if (x.matches('.kpg-chips')) { const b = $$('button,a[href]', x).filter(shown); if (b.length) add({ k: 'chips', L: b.map(act).map((a, i) => { const c = $('.c,small', b[i]); if (c) { a.n = T(c); a.t = a.t.slice(0, a.t.length - a.n.length).trim(); } return a; }) }); else if ($('.kpg-badge', x)) add({ k: 'tags', L: $$('.kpg-badge', x).map(badge) }); continue; }
      if (x.matches(FIELD)) { add(x.matches('select') ? { ...field(x) } : field(x)); continue; }
      if (x.matches('label,[class*="field"]') && fields(x).length === 1) { const f = fields(x)[0], n = field(f), lab = x.localName === 'label' ? x : $('label', x) || x; let t = own(lab) || $$('span,b,.l', lab).filter((q) => !q.contains(f) && shown(q)).map(T).filter(Boolean)[0] || ''; add({ k: 'field', l: t, f: n, s: $$('small,p,.hint', x).filter(shown).map(T).filter((z) => z !== t).join(' ') }); continue; }
      if (x.matches('button,a[href]')) { if (x.childElementCount > 1 && T(x).length > 34 || x.matches('.kpg-row')) same('rows', row(x)); else same('acts', act(x)); continue; }
      if (x.matches('h2,h3,h4')) { head = { t: T(x), s: '' }; continue; }
      if (x.matches('ul,ol') && ![...x.children].some((c) => can(c) || $('button,' + BADGE + ',b,strong', c))) { add({ k: 'says', L: [...x.children].filter(shown).map(T).filter(Boolean) }); continue; }
      if (x.matches('dl')) { add({ k: 'steps', L: $$('dt', x).map((q) => ({ l: T(q), v: T(q.nextElementSibling) })) }); continue; }
      if (x.matches(ROW) && !$('.kpg-card,table,.kx-kpi-strip', x)) { if (T(x) || $(FIELD, x)) same('rows', row(x)); continue; }
      if (x.localName === 'svg' || x.localName === 'canvas') { add({ k: 'svg', html: x.localName === 'svg' ? x.outerHTML : '' }); continue; }
      if (x.localName === 'img') { add({ k: 'img', src: x.getAttribute('src'), alt: x.alt }); continue; }
      const kids = [...x.children].filter((c) => !c.matches(SR) && there(c)), cards = kids.filter((c) => c.matches('.kpg-card') || $(':scope > .kpg-card', c));
      if (cards.length > 1 && getComputedStyle(x).display === 'grid' && getComputedStyle(x).gridTemplateColumns.split(' ').length > 1) { add({ k: 'pair', L: kids.map((c) => blocks([c])).filter((b) => b.length) }); continue; }
      if (own(x) || !kids.length || x.matches('p,small') || kids.every((c) => /^(b|strong|em|i|small|bdi|br|a|u)$/.test(c.localName) && !c.matches('button,.kb,' + BADGE))) { const t = T(x); if (t) { if (head && !head.s && x.matches('p,small,span')) head.s = t; else add({ k: 'note', t, c: tone(x), big: x.matches('b,strong') || undefined }); } continue; }
      walk(kids);
    } })(list); if (head) out.push({ k: 'none', h: head }); return out;
  }
  const api = { $, $$, T, one, own, icon, at, act, badge, row, table, card, track, figs, field, fields, blocks, tone, pct, shown, can, get lim() { return lim; } };

  /* ── one page open ── */
  let cur = null, lim = 60, obs = null, due = 0, hold = false; const R = new Map();
  const shell = () => { const c = $('#kw-main > .container'); return c && $$(':scope > :is(' + SHELL + ')', c).find((e) => getComputedStyle(e).display !== 'none' && e.childElementCount) || null; };
  function read() {
    const e = shell(); if (!e) return null; R.clear(); const part = (k, f) => { key = k; refs = []; R.set(k, refs); return f(); }, h = $('.genpage-head', e), M = { nav: cur.nav, el: e, title: one('h1', h || e), facts: h ? $$('p .seg', h).map(T) : [], acts: [], bar: [], hero: null, L: [] };
    if (h && !M.facts.length) { const p = $('p', h); if (p) M.facts = T(p).split(' · ').filter(Boolean); }
    if (h) M.acts = part('a', () => $$('.kpg-actions :is(button,a[href])', h).filter((b) => b.dataset.action !== 'page-more' && !b.hidden).map(act));
    const kids = [...e.children].flatMap((c) => (c.matches('.genpage-head') ? [] : c.matches('.genpage-body,.genpage-foot') ? [...c.children] : [c]));
    /* the page is cut where it is cut: each stretch has its own numbers, so what did not move is not redrawn */
    const flat = part('p', () => blocks(kids)); let n = 0; flat.forEach((b) => { const x = n++; b.id = b.k + (b.t ? ':' + b.t : '') + '#' + flat.slice(0, x).filter((q) => q.k === b.k && q.t === b.t).length; });
    while (flat.length && (isTool(flat[0]) || flat[0].k === 'tools')) { const b = flat.shift(); M.bar.push(...(b.k === 'tools' ? b.L : [b])); }
    const f = flat.findIndex((b) => b.k === 'figs'), c = flat.findIndex((b) => b.k === 'card' || b.k === 'pair'); if (f >= 0 && (c < 0 || f < c)) M.hero = flat.splice(f, 1)[0];
    /* tools that stand between the figures and the content belong to the bar too */
    for (let i = 0; i < flat.length && !/^(card|pair|table|rows)$/.test(flat[i].k); i++) if (isTool(flat[i]) || flat[i].k === 'tools' || flat[i].k === 'acts' && M.bar.length && !flat[i].h) { const b = flat.splice(i--, 1)[0]; M.bar.push(...(b.k === 'tools' ? b.L : [b])); }
    M.bar = sorted(M.bar); M.L = flat; return M;
  }
  const orig = (i) => { const [k, n] = i.split('.'); return (R.get(k) || [])[+n]; };
  /* the real control answers where its drawing stands: a menu opens in the right place */
  function press(i, m) { let o = orig(i); if (!o) return; if (!o.isConnected) { refresh(true); o = orig(i); if (!o) return; } if (m) o.getBoundingClientRect = () => (m.isConnected ? m : host()).getBoundingClientRect(); hold = false; o.click(); soon(30); }
  const host = () => cur && cur.host;
  function type(m, ev) { const o = orig(m.dataset.i); if (!o) return; if (o.value !== m.value) o.value = m.value; o.dispatchEvent(new Event(ev, { bubbles: true })); }
  function choose(m) { const o = orig(m.dataset.i); if (!o) return; window.Kiwi.menu(m, [...o.options].map((x) => ({ label: x.textContent.trim(), active: x.selected, onClick: () => { o.value = x.value; o.dispatchEvent(new Event('input', { bubbles: true })); o.dispatchEvent(new Event('change', { bubbles: true })); soon(30); } }))); }
  const soon = (t = 60) => { clearTimeout(due); due = setTimeout(() => refresh(), t); };
  function refresh(now) { if (!cur) return; if (!now && window.KiwiSkyDrawing.busy()) { soon(120); return; } const M = read(); if (!M) return; if (!cur.base) cur.base = M.title; const two = mates(cur.nav); M.two = two && M.title === cur.base ? two.map((n) => ({ nav: n, t: name(n), on: n === cur.nav })) : null; M.shown = M.two ? title(cur.nav) : M.title; cur.M = M; window.KiwiSkyDrawing.draw(cur, M, PAGES[cur.nav] || {}, api); if (cur.on && M.title) cur.say(M.title === cur.base && mates(cur.nav) ? title(cur.nav) : M.title); }
  function watch() { if (obs) obs.disconnect(); obs = new MutationObserver((L) => { if (L.some((m) => !(m.type === 'attributes' && m.target.matches('.kw-lens,[class*="toast"]')))) soon(); }); obs.observe($('#kw-main > .container'), { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'hidden', 'disabled', 'aria-pressed', 'aria-selected', 'aria-checked', 'open'] }); }

  /* what opens it: the same function the menu calls today */
  const opener = (nav) => { const h = H(), f = h['nav-' + nav] || h[nav]; return f && (f.shipped || f); };
  const isOpen = (nav) => !!shell() && (window.Kiwi.activePage === nav || !!cur && cur.nav === nav && !!cur.key);
  function start(nav) {
    const h = $(`.sk-own[data-own="${nav}"]`); if (cur && cur.nav === nav) { cur.host = h; return; } stop(); cur = { nav, host: h, on: false, say() {} }; lim = 60; watch();
    if (!isOpen(nav)) { const f = opener(nav), y = window.scrollTo; window.scrollTo = () => {}; try { if (f) f($(`.sidebar nav :is([data-nav="${nav}"],[data-action="${nav}"])`), nav); } finally { window.scrollTo = y; } } if (shell()) cur.key = window.Kiwi.activePage; refresh(true);
  }
  function stop() { clearTimeout(due); if (obs) obs.disconnect(); obs = null; if (cur && PAGES[cur.nav] && PAGES[cur.nav].leave) PAGES[cur.nav].leave(); cur = null; R.clear(); }
  /* the shop's own page is put away with its class: home is home again */
  function shut() { stop(); if ([...document.body.classList].some((c) => c.startsWith('page-'))) { window.Kiwi.pageShell(); window.Kiwi.setActivePage('accueil'); } }

  function mount(h) {
    window.KiwiSkyDrawing.mount(h);
    h.addEventListener('click', (e) => { const b = e.target.closest('[data-i],[data-more],[data-go],[data-half]'); if (!b || b.matches('input,textarea') || !h.contains(b)) return; if (b.dataset.more != null) { lim += 120; refresh(true); return; } if (b.dataset.half) { if (b.dataset.half !== cur.nav) H()['nav-' + b.dataset.half](b); return; } if (b.dataset.go) { const f = H()[b.dataset.go]; if (f) f(b); return; } if (b.hasAttribute('data-select')) { choose(b); return; } if (b.closest('[data-stop]') && b.contains(e.target.closest('[data-stop]'))) return; press(b.dataset.i, b); });
    h.addEventListener('input', (e) => { if (e.target.dataset.i) type(e.target, 'input'); }); h.addEventListener('change', (e) => { if (e.target.dataset.i) type(e.target, 'change'); });
    h.addEventListener('keydown', (e) => { const m = e.target; if (m.matches('input[data-i]') && e.key === 'Enter') { const o = orig(m.dataset.i); if (o) { o.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); if (o.form) o.form.requestSubmit(); } } else if ((e.key === 'Enter' || e.key === ' ') && m.matches('[data-i][role=button]')) { e.preventDefault(); press(m.dataset.i, m); } });
    h.addEventListener('focusout', (e) => { const o = e.target.dataset && e.target.dataset.i && e.target.matches('input,textarea') && orig(e.target.dataset.i); if (o) o.dispatchEvent(new FocusEvent('blur')); });
  }
  const entry = (nav) => $(`.sidebar nav :is([data-nav="${nav}"],[data-action="${nav}"])`), name = (nav) => { const a = entry(nav), s = a && $$('span', a).find((q) => q.textContent.trim() && !q.matches('.count,.tag,.k,.badge,.sk-name')); return s ? T(s) : ''; };
  /* two of today's pages that are one for the merchant: one entry in the menu, one title, a tab for each.
     A shop, or a person, that has no right to one of them keeps the other under its own name. */
  const JOIN = { cheques: 'expenses' }, NAMES = { expenses: { fr: 'Dépenses et chèques', en: 'Expenses and cheques', ar: 'المصاريف والشيكات' } };
  const mates = (nav) => { const m = JOIN[nav] || nav; if (!NAMES[m]) return null; const L = [m, ...Object.keys(JOIN).filter((k) => JOIN[k] === m)].filter((k) => { const a = entry(k); return a && !a.hidden; }); return L.length > 1 && L.includes(nav) ? L : null; }, main = (nav) => (mates(nav) ? JOIN[nav] || nav : nav), title = (nav) => (mates(nav) ? NAMES[main(nav)][root.lang] || NAMES[main(nav)].fr : name(nav));
  function menu() { Object.keys(JOIN).forEach((k) => { const m = entry(JOIN[k]), a = entry(k); if (!m || !a) return; const on = !!mates(k), t = on ? title(k) : ''; let s = $('.sk-name', m); if (!s) { s = document.createElement('span'); s.className = 'sk-name'; m.append(s); } if (s.textContent !== t) s.textContent = t; if (m.classList.contains('sk-two') !== on) m.classList.toggle('sk-two', on); if (a.classList.contains('sk-half') !== on) a.classList.toggle('sk-half', on); }); }
  menu(); addEventListener('kiwi:langchange', () => setTimeout(menu, 0)); { const n = $('.sidebar nav'); if (n) new MutationObserver(menu).observe(n, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] }); }
  /* a page is known as soon as something can open it */
  function add(nav) {
    if (!nav || NOT.has(nav) || !opener(nav)) return false; const P = window.KiwiSkyPages; if (P[nav]) return true;
    P[nav] = { live: true, title: () => (mates(nav) ? title(nav) : (cur && cur.nav === nav && cur.M && cur.M.title) || name(nav) || nav), mount, prepare() { if (!cur || cur.nav !== nav) start(nav); },
      enter(arg, say, from) { start(nav); cur.on = true; cur.say = say || cur.say; if (!cur.M) refresh(true); window.KiwiSkyDrawing.enter(cur, PAGES[nav] || {}, from); if (arg && PAGES[nav] && PAGES[nav].ask) PAGES[nav].ask(arg); },
      ask() {}, leave() { if (cur && cur.nav === nav) stop(); }, back() { const p = PAGES[nav], b = cur && cur.M && (p && p.back ? p.back(cur.M, api) : cur.M.acts.find((a) => /back|retour|رجوع/i.test((orig(a.i) || { dataset: {} }).dataset.action || a.t))); if (b) { press(b.i || b); return true; } return false; }, get state() { return cur && cur.M; } }; return true;
  }
  window.KiwiSkyLive = { add, shut, main, mates, shell: SHELL, press, holds(nav) { if (!cur) return false; if (!cur.key && shell()) cur.key = nav; return cur.nav === nav || cur.key === nav; }, opened: () => (shell() ? window.Kiwi.activePage : ''), refresh: () => soon(0), kind: (s, r, d, hid) => { KINDS.unshift({ s, read: r, hid }); if (d) window.KiwiSkyDrawing.kinds(d); }, page: (nav, o) => { PAGES[nav] = { ...PAGES[nav], ...o }; }, get model() { return cur && cur.M; }, api };
  addEventListener('kiwi:langchange', () => soon(200));
})();
