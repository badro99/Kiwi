/* Kiwi · the drawing of every other page under the living sky. What to draw comes from live.js.
 *
 * One way of setting each thing (a figure, a line, a table, a choice), so that a merchant who
 * has read one page can read them all. What is already on screen is kept and only corrected:
 * a bar grows from where it was, a figure rolls, a field being typed in is never replaced. */
(function () {
  'use strict';
  const root = document.documentElement; if (!root.hasAttribute('data-sky') || root.classList.contains('kiwi-native')) return;
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)], calm = matchMedia('(prefers-reduced-motion: reduce)'), g = () => window.gsap, Hm = () => window.KiwiSkyHome;
  const W = {
    fr: { more: 'Autres actions', next: 'Afficher la suite ({n})', prev: 'Précédent', after: 'Suivant', wait: 'Un instant…', day: 'Choisir un jour', nil: 'Pas encore' },
    en: { more: 'More actions', next: 'Show the rest ({n})', prev: 'Previous', after: 'Next', wait: 'One moment…', day: 'Choose a day', nil: 'Not yet' },
    ar: { more: 'إجراءات أخرى', next: 'عرض الباقي ({n})', prev: 'السابق', after: 'التالي', wait: 'لحظة…', day: 'اختر يوماً', nil: 'ليس بعد' }
  }, w = (k, n) => (W[root.lang] || W.fr)[k].replace('{n}', n);
  const I = { more: 'M240-400q-33 0-56.5-23.5T160-480q0-33 23.5-56.5T240-560q33 0 56.5 23.5T320-480q0 33-23.5 56.5T240-400Zm240 0q-33 0-56.5-23.5T400-480q0-33 23.5-56.5T480-560q33 0 56.5 23.5T560-480q0 33-23.5 56.5T480-400Zm240 0q-33 0-56.5-23.5T640-480q0-33 23.5-56.5T720-560q33 0 56.5 23.5T800-480q0 33-23.5 56.5T720-400Z', down: 'M480-344 240-584l56-56 184 184 184-184 56 56-240 240Z', find: 'M784-120 532-372q-30 24-69 38t-83 14q-109 0-184.5-75.5T120-580q0-109 75.5-184.5T380-840q109 0 184.5 75.5T640-580q0 44-14 83t-38 69l252 252-56 56ZM380-400q75 0 127.5-52.5T560-580q0-75-52.5-127.5T380-760q-75 0-127.5 52.5T200-580q0 75 52.5 127.5T380-400Z', go: 'M504-480 320-664l56-56 240 240-240 240-56-56 184-184Z', prev: 'M560-240 320-480l240-240 56 56-184 184 184 184-56 56Z' };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]), ic = (k) => `<svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="${I[k]}"/></svg>`;
  const ar = (x) => /[\u0600-\u06ff]/.test(x), fig = (x) => `<bdi dir="${ar(x) ? 'auto' : 'ltr'}">${esc(comma(String(x).replace(/ · /g, ', ')))}</bdi>`;
  /* « 3 500,00 MAD » is 3 500 and its currency; cents that say something stay */
  /* « 13 recette(s) » is thirteen recipes: the number just before says which */
  /* a figure read back from words, in any of the three languages: « 15,852.50 », « 15 852,50 » and « 15.852 » are thousands, only one or two last digits are cents */
  const count = (t) => { const s = String(t).replace(/[^\d,.-]/g, '').replace(/^[.,]+|[.,]+$/g, ''), m = /[.,](\d{1,2})$/.exec(s); return parseFloat(s.slice(0, m ? m.index : s.length).replace(/[.,]/g, '') + (m ? '.' + m[1] : '')) || 0; };
  const number = (t) => (/\((s|es|x)\)/.test(t) ? t.replace(/\((s|es|x)\)/g, (m, s, at) => { const N = t.slice(0, at).match(/\d[\d\u00a0\u202f]*(?: \d{3})*(?:[.,]\d+)?/g); if (!N) return m; const n = count(N.pop()); return (root.lang === 'fr' ? n >= 2 : n !== 1) ? s : ''; }) : t);
  const plain = (q) => { const t = number(window.KiwiSkyWords ? window.KiwiSkyWords.first(window.KiwiSkyWords(String(q))) : String(q)); return (root.lang === 'ar' ? String(t).replace(/\b(MAD|DH)\b/g, 'درهم').replace(/(\d)\.(?=\d{3}(?!\d))/g, '$1\u00a0') /* one way to write a thousand, on every page */ : String(t)).replace(/^(\u200e?)-(?=\d)/, '$1−').replace(/([\d\u00a0 ])([.,]00)(?!\d)/g, '$1').replace(/(\d[.,]\d)(?=[\s\u00a0]*(?:MAD|DH|درهم)(?!\p{L}))/gu, (m) => m + '0').replace(/(\d) (?=(\d{3}|MAD|DH|درهم|%)(?![\d\p{L}]))/gu, '$1\u00a0').replace(/« /g, '«\u00a0').replace(/ (?=[»:;?!](?:\s|$))/g, '\u00a0').replace(/(\p{L})'(?=\p{L})/gu, '$1’'); }, money = (t) => { const m = /^(.*\d)\s*(MAD|DH|درهم)(.*)$/.exec(plain(t)); return m ? `${fig(m[1])}<em>${esc(m[2] + m[3])}</em>` : fig(plain(t)); };
  /* several short things on one line: a comma between two, none after a full stop; in Arabic each keeps its own way of being read */
  const cm = () => (root.lang === 'ar' ? '، ' : ', '), iso = (h) => (root.dir === 'rtl' && h ? `<bdi>${h}</bdi>` : h), /* words that are not Arabic keep their own comma, and are read their own way */ line1 = (L) => { const own = !L.some(ar), h = L.map(own ? (x) => x : iso).join(own ? ', ' : cm()).replace(/([\p{L}\d%)»]*)([.!?…](?:<\/\w+>)*)[,،] /gu, (m, a, b) => (/^(janv|févr|avr|juil|sept|oct|nov|déc|lun|mar|mer|jeu|ven|sam|dim)$/i.test(a) ? m : a + b + ' ')); return own ? iso(h) : h; }, say = (t) => { const own = root.lang === 'ar' && ar(String(t)), p = esc(plain(t)), h = (own && /[A-Za-z]/.test(p) && / · |, /.test(p) ? /* names in Latin letters among Arabic words: each is read its own way, and the line stays Arabic */ p.split(/ · |, /).map((x) => (/[A-Za-z]/.test(x) && !ar(x) ? `<bdi dir="ltr">${x}</bdi>` : x)).join('، ') : p.replace(own ? / · |, /g : / · /g, own ? '، ' : ', ')).replace(/ → /g, ' › '); return root.dir === 'rtl' && h && !ar(h) ? `<bdi dir="ltr">${h}</bdi>` : h; }, /* an Arabic sentence keeps the Arabic comma, wherever it was written */ comma = (t) => { const q = window.KiwiSkyWords && typeof t === 'string' ? window.KiwiSkyWords(t) : t; return root.lang === 'ar' && ar(String(q)) ? String(q).replace(/, /g, '، ') : q; }, tip = (t) => (t ? ` data-tip="${esc(comma(t))}"` : '');

  /* ── each thing, once ── */
  const SP = '&nbsp;<i class="sp">·</i> ', A = (a, c = '') => (a.way && (a = { ...a, ic: ic(a.way) }, c += ' way'), a.sw !== undefined ? sw(a) : `<button type="button" class="ns-l${a.k ? ' k' : ''}${a.ic ? '' : ' w'}${a.bad ? ' dn' : ''}${a.only ? ' o' : ''}${c}" data-i="${a.i}"${a.off ? ' disabled' : ''}${a.tg || a.on ? ` aria-pressed="${!!a.on}"` : ''}${a.only ? ` aria-label="${esc(a.t)}" title="${esc(a.t)}"` : ''}>${a.ic || ''}${a.only && a.ic ? '' : `<span>${say(a.t)}</span>`}${a.n ? `<small>${fig(plain(a.n))}</small>` : ''}</button>`);
  /* a line shows two things to do; the others are under one button */
  const AL = (L) => { if (L.some((a) => a.tg)) return L.map((a) => A(a)).join(''); const t = L.filter((a) => !a.only && a.sw === undefined); if (t.length < 3) return L.map((a) => A(a)).join(''); const keep = L.filter((a) => a.only || a.sw !== undefined || a === t[0]), rest = t.slice(1); return keep.map((a) => A(a)).join('') + `<button type="button" class="ns-l o" data-list="${esc(JSON.stringify(rest.map((a) => [a.t, a.i, a.off ? 1 : 0])))}" aria-haspopup="menu" aria-label="${w('more')}">${ic('more')}</button>`; };
  const sw = (a) => `<button type="button" role="switch" class="lv-sw" aria-checked="${!!(a.sw || a.on)}" aria-label="${esc(a.t || a.l || '')}" data-i="${a.i}"${a.off ? ' disabled' : ''}><i></i></button>`, Bd = (b) => `<span class="lv-b ${b.c || ''}">${say(b.t)}</span>`;
  const input = (f) => (f.type === 'area' ? `<textarea class="lv-in" rows="3" dir="auto" data-i="${f.i}" placeholder="${esc(f.ph)}"${f.mx ? ` maxlength="${f.mx}"` : ''}${f.off ? ' disabled' : ''} aria-label="${esc(f.l || f.ph)}">${esc(f.v)}</textarea>` : `<input class="lv-in" type="${/^(number|tel|email|url|password|time|date|month|color)$/.test(f.type) ? f.type : 'text'}" inputmode="${esc(f.mode)}" value="${esc(f.v)}" data-i="${f.i}" placeholder="${esc(f.ph)}"${f.mx ? ` maxlength="${f.mx}"` : ''}${f.off ? ' disabled' : ''} aria-label="${esc(f.l || f.ph)}">`);
  const pickr = (f) => `<button type="button" class="lv-pick" data-select data-i="${f.i}" aria-haspopup="menu"${f.off ? ' disabled' : ''}${f.l ? ` aria-label="${esc(f.l + ', ' + f.v)}"` : ''}><span>${esc(plain(f.v))}</span>${ic('down')}</button>`;
  /* a date, « 1er janvier » */ const first1 = (t) => (window.KiwiSkyWords ? window.KiwiSkyWords.first(t) : t);
  const when = (f) => { const d = f.v ? new Date(f.v + 'T12:00:00') : null; return `<button type="button" class="lv-pick" data-when data-i="${f.i}" aria-haspopup="dialog"${f.off ? ' disabled' : ''} aria-label="${esc([f.l, d ? '' : f.ph].filter(Boolean).join(', '))}"><span>${d && !isNaN(d) ? esc(first1(d.toLocaleDateString(root.lang === 'ar' ? 'ar-MA-u-nu-latn' : root.lang === 'en' ? 'en-GB' : 'fr-FR', { weekday: 'short', day: 'numeric', month: 'short', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' }))) : esc(w('day'))}</span>${ic('down')}</button>`; };
  const F = (f) => (f.k === 'input' && f.type === 'date' ? when(f) : f.k === 'select' ? pickr(f) : f.k === 'check' ? sw({ ...f, t: f.l }) : f.k === 'file' ? '' : f.k === 'track' ? D.track(f, { lens: true }) : input(f));
  /* picked or not: the tick takes the place of the picture */
  const CK = (x) => (x.ck === undefined ? 'role="button"' : `role="checkbox" aria-checked="${x.ck}"`), TICK = '<span class="lv-ck"><i><svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="M382-240 154-468l57-57 171 171 367-367 57 57-424 424Z"/></svg></i></span>';
  const lead = (x, face) => { if (x.ck !== undefined) return TICK; if (x.no) { const m = /^(\D*?)\s*(\d+)$/.exec(x.no); return `<span class="lv-no${!m && x.no.length > 3 ? ' l' : ''}">${m && m[1] ? `<small>${esc(m[1])}</small>` : ''}${fig(m ? m[2] : x.no)}</span>`; } const u = x.img || (face && photo(x.t || x.v)); return u ? `<img class="lv-p" src="${esc(u)}" alt="" loading="lazy" decoding="async">` : x.av ? `<span class="lv-av" style="--t:${hue(x.t || x.v || x.av)}">${esc(x.av)}</span>` : x.ic ? `<span class="lv-ic">${x.ic}</span>` : ''; };
  const hue = (s) => { let n = 0; for (const c of s) n = (n * 31 + c.charCodeAt(0)) % 997; return (n % 5) * 14 + 16; }, photo = (n) => { const P = window.KiwiSkyPages.rapport; return n && P && P.photo ? P.photo(n) : ''; };
  const h3 = (b, extra = '', c = '') => { const t = b.t || b.h && b.h.t, s = b.a || b.h && b.h.s, Q = b.acts || b.h && b.h.acts || [], a = Q.length ? `<nav>${Q.map((x) => A(x)).join('')}</nav>` : ''; return t || s || a || extra ? `<header class="ns-h${c}"><div>${t ? `<h3>${say(t)}${(b.b || b.h && b.h.b || []).map(Bd).join('')}</h3>` : ''}${s ? `<p>${say(s)}</p>` : ''}</div>${extra}${a}</header>` : ''; };

  const D = {
    track: (b, o = {}) => { /* one name, already chosen, is not a choice */ if (b.L.length === 1 && b.L[0].on) return ''; const long = !b.tabs && !o.lens && (b.L.length > 5 || b.L.some((x) => x.n)); return long ? `<div class="op-chips lv-chips" role="group" data-key="tr${esc(b.L[0].t)}">${b.L.map((x) => `<button type="button" data-i="${x.i}" aria-pressed="${x.on}">${x.ic || esc(plain(x.t))}${x.n ? `<b>${fig(x.n)}</b>` : ''}</button>`).join('')}</div>` : `<div class="sk-mode op-per lv-tr" data-lens-demo role="group" data-key="tr${esc(b.L[0].t)}">${b.L.map((x) => `<button type="button" data-lens-item class="${x.on ? 'on' : ''}" ${x.at || `data-i="${x.i}"`} aria-pressed="${x.on}"${x.ic ? ` aria-label="${esc(x.t)}"` : ''}>${x.ic || esc(plain(x.t))}${x.n ? `<b>${fig(x.n)}</b>` : ''}${x.b ? `<em>${esc(x.b)}</em>` : ''}</button>`).join('')}</div>`; },
    step: (b) => `<div class="lv-step"><button type="button" data-i="${b.a}"${b.ao ? ' disabled' : ''} aria-label="${w('prev')}">${ic('prev')}</button><b>${say(b.t)}</b><button type="button" data-i="${b.z}"${b.zo ? ' disabled' : ''} aria-label="${w('after')}">${ic('go')}</button></div>`,
    find: (b) => `<label class="op-find lv-find${String(b.ph || '').length > 30 ? ' long' : ''}">${ic('find')}<input type="text" enterkeyhint="search" autocomplete="off" spellcheck="false" value="${esc(b.v)}" data-i="${b.i}" placeholder="${esc(b.ph)}" aria-label="${esc(b.ph)}"></label>`,
    select: pickr, input: (b) => F(b), check: (b) => sw(b), file: () => '',
    field: (b) => `<label class="lv-f${b.f.k === 'check' ? ' c' : ''}"><span>${say(b.l)}${b.s ? `<small>${say(b.s)}</small>` : ''}</span>${b.f.u || b.f.acts ? `<span class="lv-fu">${F(b.f)}${b.f.u ? `<em>${esc(b.f.u)}</em>` : ''}${(b.f.acts || []).map((a) => A(a)).join('')}</span>` : F(b.f)}</label>`,
    form: (b) => `<div class="lv-form">${b.L.map((x) => (x.k === 'field' && x.f.type !== 'area' ? D.field(x) : `<div class="w">${block(x)}</div>`)).join('')}</div>`, line,
    /* where the list is, and the way to the rest of it */
    pager: (b) => `<div class="lv-step lv-pager"><button type="button" data-i="${b.a}"${b.ao ? ' disabled' : ''} aria-label="${w('prev')}">${ic('prev')}</button><b>${say(b.t)}</b><button type="button" data-i="${b.z}"${b.zo ? ' disabled' : ''} aria-label="${w('after')}">${ic('go')}</button></div>`,
    tiles: (b) => { const pic = b.L.some((x) => x.img); return `<div class="lv-tiles">${b.L.map((x) => (pic && x.n.length && !x.f.length && x.p == null ? goods(x) : tile(x))).join('')}</div>${next(b)}`; },
    tools: (b) => `<div class="lv-tools">${b.L.map((x) => D[x.k](x)).join('')}</div>`,
    acts: (b) => `<div class="lv-acts">${b.L.map((x) => A(x)).join('')}</div>`, act: (b) => A(b), chips: (b) => `<div class="lv-acts lv-wrap">${b.L.map((x) => A(x)).join('')}</div>`, tags: (b) => `<div class="lv-acts">${b.L.map(Bd).join('')}</div>`,
    notice: (b) => `<div class="lv-note ${b.c}">${b.ic || ''}<div>${b.t ? `<b>${say(b.t)}</b>` : ''}${b.s ? `<p>${say(b.s)}</p>` : ''}</div>${b.acts.map((x) => A(x)).join('')}</div>`,
    /* nothing for a second, then what one is waiting for */ way: (b) => `<div class="lv-nil${b.s ? '' : ' way'}"><h3>${say(b.t)}</h3>${b.s ? `<p>${say(b.s)}</p>` : ''}</div>`,
    /* two sentences in one title: the first is the title */ empty: (b) => { const q = b.t && !b.s && /^(.{4,64}?)[.]\s+(\S[\s\S]*)$/.exec(b.t), t = (q ? q[1] : b.t || b.s).replace(/^([^.]*)\.$/, '$1'), s = q ? q[2] : b.t && b.s; return `<div class="lv-nil"><h3>${say(t)}</h3>${s ? `<p>${say(s.charAt(0).toUpperCase() + s.slice(1))}</p>` : ''}${b.acts.length ? `<div class="lv-acts">${b.acts.map((x) => A(x, ' b')).join('')}</div>` : ''}</div>`; },
    figs: (b) => `<div class="rp-figs lv-figs${b.L.length > 4 ? ' g' : ''}${b.L.some((x) => plain(x.v || '').length > 9) ? ' xl' : ''}">${b.L.map(figure).join('')}</div>`,
    note: (b) => (b.big ? `<p class="lv-say">${say(b.t)}</p>` : `<p class="rs-note ${b.c === 'bad' ? 'dn' : ''}">${say(b.t)}</p>`), none: () => '', says: (b) => `<ul class="rs-says">${b.L.map((t) => `<li>${say(t)}</li>`).join('')}</ul>`, steps: (b) => `<div class="rs-steps">${b.L.map((x) => `<div><span>${say(x.l)}</span><b>${money(x.v)}</b></div>`).join('')}</div>`,
    more: (b) => `<details class="rs-d"${b.open ? ' open' : ''}><summary class="ns-l">${b.ic || ''}<span>${say(b.t)}</span></summary><div>${b.L.map(block).join('')}</div></details>`,
    pair: (b) => `<div class="lv-pair n${b.L.length}">${b.L.map((l) => `<div>${l.map(block).join('')}</div>`).join('')}</div>`,
    card: (b) => `${b.tools.length === 1 && b.tools[0].k === 'find' && (b.t || b.acts.length) ? h3(b, D.find(b.tools[0])) : h3(b)}${b.tools.length && !(b.tools.length === 1 && b.tools[0].k === 'find' && (b.t || b.acts.length)) ? `<div class="lv-tools">${b.tools.map((x) => D[x.k](x)).join('')}</div>` : ''}${b.L.map(block).join('')}`,
    rows: (b) => `<div class="lv-rows${b.bars ? ' bars' : ''}">${b.L.map((x) => line(x)).join('')}</div>${next(b)}`,
    table, svg: (b) => (b.html ? `<div class="rs-raw">${b.html}</div>` : ''), img: (b) => `<img class="lv-img" src="${esc(b.src)}" alt="${esc(b.alt)}" loading="lazy">`
  };
  /* one drawing that fails is told to the console and leaves its place empty; it never keeps the whole page from opening */
  const safe = (f, or) => { try { return f(); } catch (e) { setTimeout(() => { throw e; }); return or; } };
  /* a search alone in its row stands where it stood beside the letters: they go away while one types, it does not cross the page */
  const block = (b) => safe(() => (b.h && b.k !== 'card' ? h3({ h: b.h }, '', ' in') : '') + (b.k === 'find' ? D.tools({ L: [b] }) : D[b.k] ? D[b.k](b) : ''), '');
  /* a figure that does not exist yet says so, a dot says nothing */
  /* « … » is an amount on its way: nothing is said for a second, then the dots. « Pas encore » is for one that does not exist */
  const nil0 = (v, q) => { const way = /^\s*…\s*$/.test(v), t = way ? '…' : w('nil'); return `<b class="nil${way ? ' way' : ''}">${q ? `<span>${t}</span>` : t}</b>`; };
  const figure = (x) => { const nil = /^[·.…\-–—\s]*$/.test(x.v || ''), s = `<span>${say(x.l)}</span><p>${nil ? /* the line keeps the height of a figure: the words under it stay level with their neighbours */ nil0(x.v, true) : `<b data-roll="${esc(plain(x.v))}"></b><i>${say(x.u || '')}</i>`}</p><small class="${x.c === 'bad' ? 'dn' : x.c === 'good' ? 'up' : ''}">${say(x.d) || '&nbsp;'}</small>`; const lg = plain(x.v).length > 7 ? ' class="lg"' : ''; return x.i ? `<button type="button"${lg} data-i="${x.i}"${x.on === undefined ? '' : ` aria-pressed="${x.on}"`}>${s}</button>` : `<div${lg}>${s}</div>`; };
  function line(x) {
    const P = `${lead(x, true)}<span class="lv-w${x.t.length > 64 ? ' long' : ''}"><b>${say(x.t)}</b>${x.s.length || x.b.length ? `<small>${line1(x.s.map((s) => (typeof s === 'string' ? say(s) : `<u class="${s.c === 'bad' ? 'dn' : s.c}">${say(s.t)}</u>`)))}</small>` : ''}</span>${x.b.length ? `<span class="lv-bs">${x.b.map(Bd).join('')}</span>` : ''}${x.p != null ? `<i class="lv-bar ${x.pc || ''}"><i style="--p:${Math.max(0, Math.min(1, x.p))}"></i></i>` : ''}${x.n.length ? `<span class="lv-n"><b>${money(x.n[0])}</b>${x.n.slice(1).map((n) => `<small>${money(n)}</small>`).join('')}</span>` : ''}`;
    const tail = x.f.length || x.acts.length ? `<span class="lv-do" data-stop>${x.f.map(F).join('')}${AL(x.acts)}</span>` : '';
    return `<div class="lv-row${!x.acts.length && x.f.length === 1 && x.f[0].k === 'check' || !x.f.length && x.acts.length === 1 && x.acts[0].sw !== undefined ? ' one' : ''}${x.dim ? ' dim' : ''}${x.on ? ' is' : ''}" data-key="${esc(x.t)}"${x.i ? ` data-i="${x.i}" ${CK(x)} tabindex="0"` : ''}${x.o !== undefined ? ` aria-expanded="${!!x.o}"` : ''}>${P}${tail}${x.o !== undefined ? `<span class="lv-tw">${ic('down')}</span>` : ''}</div>${x.o ? `<div class="lv-open" data-key="o:${esc(x.t)}">${x.o.map(block).join('')}</div>` : ''}`;
  }
  const next = (b) => (b.more ? `<button type="button" class="ns-l lv-next" data-more><span>${w('next', String(b.more).replace(/\B(?=(\d{3})+$)/g, '\u00a0'))}</span></button>` : '');
  /* one thing among a few of its kind */
  /* a product as a card: its price and its picture above, then its name, what it is, its colours, and how many are left */
  function goods(x) {
    const txt = x.s.map((q) => (typeof q === 'string' ? q : q.t)), plus = txt.find((q) => /^\+\d+$/.test(q)), what = txt.filter((q) => q !== plus && !VOID.test(q)).map((q) => say(q.replace(/(\d) (?=\p{L})/gu, '$1\u00a0')));
    return `<div class="lv-tile pic${x.dim ? ' dim' : ''}" data-key="${esc(x.t)}"${x.i ? ` data-i="${x.i}" ${CK(x)} tabindex="0"` : ''}><header><strong>${money(x.n[0])}</strong>${x.img ? `<img src="${esc(x.img)}" alt="" loading="lazy" decoding="async">` : ''}</header>${x.ck !== undefined ? TICK : ''}<h4>${say(x.t)}</h4>${what.length ? `<p>${line1(what)}</p>` : ''}${x.n.slice(1).map((n) => `<p>${say(n)}</p>`).join('')}${x.b.map((b) => (b.c ? Bd(b) : `<p>${say(b.t)}</p>`)).join('')}${x.dots ? `<span class="lv-dots">${x.dots.map((q) => `<i style="--c:${esc(q)}"></i>`).join('')}${plus ? `<small>${esc(plus)}</small>` : ''}</span>` : ''}${x.acts.length ? `<footer data-stop>${x.acts.map((a) => A(a)).join('')}</footer>` : ''}</div>`;
  }
  function tile(x) {
    const u = x.img || photo(x.t), top = x.b.length || x.n.length || u || x.ic; return `<div class="lv-tile${x.dim ? ' dim' : ''}" data-key="${esc(x.t)}"${x.i ? ` data-i="${x.i}" ${CK(x)} tabindex="0"` : ''}>${x.ck !== undefined ? TICK : ''}${top ? `<header>${x.n.length ? `<strong>${money(x.n[0])}</strong>` : u ? `<img src="${esc(u)}" alt="" loading="lazy">` : x.ic ? `<span class="lv-ic">${x.ic}</span>` : ''}${x.b.map(Bd).join('')}</header>` : ''}<h4>${say(x.t)}</h4>${x.s.map((s) => `<p>${say(typeof s === 'string' ? s : s.t)}</p>`).join('')}${x.n.slice(1).map((n) => `<p>${say(n)}</p>`).join('')}${x.p != null ? `<i class="lv-bar"><i style="--p:${Math.min(1, x.p)}"></i></i>` : ''}${x.f.length || x.acts.length ? `<footer data-stop>${x.f.map(F).join('')}${x.acts.map((a) => A(a)).join('')}</footer>` : ''}</div>`;
  }
  /* more columns than an eye can hold: the last words go under the name, the figures and the states keep their place */
  function fold(b, keep, nums, C, body) {
    const O = []; for (const i of [...keep].reverse()) { if (keep.length - O.length <= 5) break; const h = b.hs[i] || {}; if (!i || nums.has(i) || h.i || body.some((r) => { const c = C(r, i); return c.b.length || c.f.length || c.n.length || c.p != null || c.dots || /^\d/.test(c.v); })) continue; O.unshift(i); } return O;
  }
  /* « 01 ven. » is « ven. 1 »: a day of the week is said before its number */
  const DAY = /^0?(\d{1,2})\s+((?:lun|mar|mer|jeu|ven|sam|dim)\.|Mon|Tue|Wed|Thu|Fri|Sat|Sun|ال\p{L}+)$/u;
  const VOID = /^([·–—-]|0|)$/, dead = (c, n) => (n > 5 ? VOID : /^([·–—-]|)$/).test(c.v);
  function table(b) {
    b.hs.forEach((h) => { if (DAY.test(h.t)) h.t = h.t.replace(DAY, '$2\u00a0$1'); });
    const n = Math.max(...b.rows.map((r) => r.cells.length), b.hs.length, 1), body = b.rows.filter((r) => r.m !== 'group'), C = (r, i) => r.cells[i] || { v: '', s: [], b: [], n: [], f: [] }; let keep = [...Array(n).keys()].filter((i) => !i || body.some((r) => { const c = C(r, i); return !c.gone && (!dead(c, n) || c.b.length || c.f.length || c.n.length || c.dots || c.p != null); }));
    const nums = new Set(keep.filter((i) => i && ((b.hs[i] || {}).n && !body.some((r) => C(r, i).f.length) || body.some((r) => C(r, i).v) && body.filter((r) => C(r, i).v).every((r) => /^[−–+=-]?\s*[\d]/.test(C(r, i).v) && C(r, i).v.length < 18 && !/^(\+|0\d)[\d\s]{6,}$/.test(C(r, i).v))))), acts = body.some((r) => r.acts.length), under = fold(b, keep, nums, C, body); keep = keep.filter((i) => !under.includes(i)); const hs = b.hs.length ? `<div class="lv-th">${keep.map((i) => { const h = b.hs[i] || { t: '' }; return h.i ? `<button type="button" class="${nums.has(i) ? 'e' : ''}" data-i="${h.i}">${say(h.t)}</button>` : `<span class="${nums.has(i) ? 'e' : ''}">${say(h.t)}</span>`; }).join('')}${acts ? '<span></span>' : ''}</div>` : '';
    const cell = (r, i) => { const c = C(r, i), t = c.v ? (nums.has(i) || /MAD|DH|درهم/.test(c.v) ? money(c.v) : ar(c.v) || !/\d/.test(c.v) ? say(c.v) : fig(plain(c.v))) : ''; if (!i) return `<span class="n">${lead({ ...c, t: c.v }, true)}<span class="lv-w"><b>${say(c.v)}${c.b.map(Bd).join('')}</b>${c.s.length || r.more || under.length ? `<small>${line1([...c.s, ...under.map((k) => C(r, k).v), r.more].filter((q) => q && !VOID.test(q)).map(say))}</small>` : ''}</span></span>`;
      return `<span class="${nums.has(i) ? 'e' : ''}${c.b.length ? ' pl' : ''}${c.f.length ? ' f' : ''}${c.f.some((x) => x.k === 'track') ? ' ft' : ''}${c.k ? ' k' : ''}${c.z || VOID.test(c.v) && !c.b.length && !c.f.length ? ' z' : ''}${c.c === 'bad' ? ' dn' : c.c === 'good' ? ' up' : ''}" data-l="${esc((b.hs[i] || {}).t || c.l || '')}">${c.av ? lead(c) : ''}${t ? `<span>${t}</span>` : ''}${c.n.map((x) => `<span>${money(x)}</span>`).join('')}${c.dots ? `<span class="lv-dots">${c.dots.map((q) => `<i style="--c:${esc(q)}"></i>`).join('')}</span>` : ''}${c.b.map(Bd).join('')}${c.f.map(F).join('')}${c.p != null ? `<i class="lv-bar"><i style="--p:${Math.min(1, c.p)}"></i></i>` : ''}${c.s.length ? `<small>${c.s.map(say).join('<br>')}</small>` : ''}</span>`; };
    /* dates and numbers that open a line stay narrow: the name beside them has the room */
    const slim = keep.length > 2 && body.length && body.every((r) => C(r, 0).v.length < 9 && /\d/.test(C(r, 0).v)) && !nums.has(keep[1]);
    return `<div class="lv-t${b.cls ? ' ' + b.cls : ''}${slim ? ' slim' : ''}${keep.length > 7 ? ' wide' : ''}${keep.length < 3 ? ' two' : ''}${keep.length < 2 ? ' one' : ''}" style="--n:${keep.length - 1 || 1};--a:${acts ? 'max-content' : ''}">${hs}${b.rows.map((r, y) => (r.m === 'group' ? `<h4>${say(r.cells[0].v)}</h4>` : `<div class="lv-tr0 ${r.m}${r.dim ? ' dim' : ''}" data-key="${esc(r.cells[0] ? r.cells[0].v + (r.cells[0].s[0] || '') : y)}"${r.i ? ` data-i="${r.i}" ${CK(r)} tabindex="0"` : ''}>${keep.map((i) => cell(r, i)).join('')}${acts ? `<span class="lv-do" data-stop>${AL(r.acts)}</span>` : ''}</div>`)).join('')}</div>${next(b)}`;
  }

  /* the title has the first word: what does not fit beside it goes under one button */
  const many = (M) => { const T0 = M.shown || M.title, room = .94 - T0.length / 46, need = M.acts.reduce((n, a) => n + (a.only ? 4 : a.t.length + 7), 0) / 105; /* what the page itself keeps under « … » is what goes there first */ const own = M.acts.filter((a) => !a.fold).length; return M.acts.length > 1 && (need > room || M.acts.length > 3) ? (T0.length > 21 || M.acts.length < 3 || own === 1 ? 1 : 2) : 0; };
  /* ── a page: its line of facts, its tools, its great figure, what it holds ── */
  /* what a control of the page already says (the month between two arrows) is not said again under the title */
  function parts(M, P, api) {
    const O = compose(M, P, api), rest = O.map((o) => (o && o[0] !== 'facts' ? o[3] : '')).join(''), shop = ($('.sidebar .loc-switch .name') || {}).textContent, F0 = M.L.some((b) => b.quiet) ? [] : M.facts.length > 1 ? M.facts.slice(1) : M.facts.filter((f) => !shop || f !== shop.trim()); O.find((o) => o && o[0] === 'facts')[3] = F0.map(say).filter((f) => f && !rest.includes(`>${f.replace(/<\/?bdi[^>]*>/g, '')}<`)).map(iso).join(SP); return O;
  }
  function compose(M, P, api) {
    const O = []; const cut = many(M), top = cut ? M.acts.slice(-cut) : M.acts, rest = cut ? M.acts.slice(0, -cut) : [];
    O.push(['top', 'div', 'op-top lv-top', `${rest.length === 1 ? A({ ...rest[0], ic: rest[0].ic || ic('more'), only: true, k: false }) : rest.length ? `<button type="button" class="ns-l o" data-rest aria-haspopup="menu" aria-label="${w('more')}">${ic('more')}</button>` : ''}${top.map((a, i) => A({ ...a, k: a.k && !top.slice(i + 1).some((z) => z.k) || top.length === 1 && !a.only && !a.calm })).join('')}`]);
    const said = ['facts', 'p', 'lv-facts', '']; O.push(said);
    if (M.two) O.push(['two', 'div', 'op-bar lv-tabs lv-two', `<div class="sk-mode op-per" data-lens-demo role="group">${M.two.map((x) => `<button type="button" data-lens-item class="${x.on ? 'on' : ''}" data-half="${esc(x.nav)}" aria-pressed="${x.on}">${esc(plain(x.t))}</button>`).join('')}</div>`]);
    const bar = M.bar.filter((b) => D[b.k]), tabs = bar.filter((b) => b.tabs), tools = bar.filter((b) => !b.tabs); if (tabs.length && P.bar !== 'own') O.push(['tabs', 'div', 'op-bar lv-tabs', tabs.map((b) => D.track(b)).join('')]); if (tools.length && !P.bar) O.push(['bar', 'div', 'lv-tools lv-main', tools.map((b) => D[b.k](b)).join('')]);
    M.L.forEach((b) => { if (b.k === 'card' && b.t && b.t === M.title) { b.t = ''; b.a = ''; } });
    /* « Commandes en cours, 4 », then its list: the great figure has just said what stands under it */
    const lead0 = M.hero && M.hero.L[0], next0 = M.L[0]; if (lead0 && next0 && next0.k === 'card' && next0.t && next0.t === lead0.l && !next0.a && !next0.acts.length) next0.t = '';
    if (P.compose && !M.way) { const r = safe(() => P.compose(M, { ...api, D, A, F, h3, block, line, money, fig, say, esc, figure, Bd, lead, photo, hero, plain, ic, table, sec }), null); if (r) { O.push(...r.filter(Boolean)); return O; } }
    if (M.hero) O.push(hero(M.hero)); M.L.forEach((b) => O.push(sec(b))); return O;
  }
  const sec = (b, c = '') => [b.id || b.k, 'section', `rs-sec b-${b.k}${c}`, block(b)];
  const size = (v) => { const n = v.replace(/[\s\u00a0.,]/g, '').length + (v.match(/[\s\u00a0.,]/g) || []).length * .35; return n > 9 ? ' s3' : n > 7.4 ? ' s2' : n > 5.6 ? ' s1' : ''; };
  /* the first figure is the page's own; the others stand beside it, or below when something is drawn there */
  function hero(f, side = '', o = {}) {
    const x = f.L[0], R = f.L.slice(1), v = plain(x.v), big = `<p class="rp-date">${say(o.date || x.l)}</p><p class="rp-big${size(v)}">${/^[·.…\-–—\s]*$/.test(v) ? nil0(v) : `<b data-roll="${esc(v)}"></b><i>${say(x.u || '')}</i>`}</p><p class="rp-vs ${x.c === 'bad' ? 'dn' : ''}">${say(x.d) || '&nbsp;'}</p>`, rest = R.length ? `<div class="rp-figs lv-figs${R.length === 4 ? ' q4' : ''}">${R.map(figure).join('')}</div>` : '';
    return ['hero', 'div', `lv-hero${side ? ' with' : ''}`, `<div class="rp-hero"><${x.i ? `button type="button" data-i="${x.i}"` : 'div'} class="lv-one">${big}</${x.i ? 'button' : 'div'}>${side ? `<div class="lv-side">${side}</div>` : rest ? `<div class="lv-side f">${rest}</div>` : ''}</div>${side ? rest : ''}`];
  }

  /* ── on screen: what is there is corrected, never thrown away ── */
  const KEEP = '.kw-lens,.rw-b';
  function attrs(a, b) {
    for (const x of [...a.attributes]) if (!b.hasAttribute(x.name) && x.name !== 'style' && !(x.name === 'class') && !/^data-(kw|lens-|kb)/.test(x.name)) a.removeAttribute(x.name);
    for (const x of b.attributes) { if (x.name === 'style') { for (const p of b.style) if (a.style.getPropertyValue(p) !== b.style.getPropertyValue(p)) a.style.setProperty(p, b.style.getPropertyValue(p)); continue; } if (a.getAttribute(x.name) !== x.value) a.setAttribute(x.name, x.value); }
    if (a.matches('input,textarea') && a !== document.activeElement) { const v = a.localName === 'textarea' ? b.textContent : b.getAttribute('value') || ''; if (a.value !== v) a.value = v; }
  }
  const keyOf = (n) => (n.nodeType === 1 ? n.dataset.key || '' : '');
  function morph(a, b) {
    if (a.nodeType === 3) { if (a.data !== b.data) a.data = b.data; return; } if (a.nodeType !== 1) return; const was = a.dataset.roll; attrs(a, b); if (b.dataset.roll != null) { if (was !== b.dataset.roll) Hm().roll(a, b.dataset.roll, {}); return; } if (a.localName === 'svg') { if (a.innerHTML !== b.innerHTML) a.innerHTML = b.innerHTML; return; } if (a.localName === 'textarea' || a.hasAttribute('data-alive')) return;
    const old = [...a.childNodes].filter((n) => !(n.nodeType === 1 && n.matches(KEEP))), byKey = new Map(); old.forEach((n) => { const k = keyOf(n); if (k && !byKey.has(k)) byKey.set(k, n); }); const used = new Set(); let i = 0, spot = null;
    /* what holds a field is looked for further on too: the hand may be in it, whatever went away before it */
    const plan = [...b.childNodes].map((n) => { const k = keyOf(n), same = (c) => c && c.nodeType === n.nodeType && c.nodeName === n.nodeName && (c.nodeType !== 1 || kin(c, n)); let m = k ? byKey.get(k) : null; if (m && used.has(m)) m = null;
      if (!m && !k) { while (i < old.length && (used.has(old[i]) || keyOf(old[i]))) i++; if (same(old[i])) m = old[i++]; else if (n.nodeType === 1 && (n.matches('input,textarea') || $('input,textarea', n))) m = old.find((c, j) => j > i && !used.has(c) && !keyOf(c) && same(c)) || null; }
      if (m && !(m.nodeType === n.nodeType && m.nodeName === n.nodeName)) m = null; if (m) used.add(m); return [m, n]; });
    /* what is gone leaves first: nothing that stays is ever moved, for a field that moves drops the hand */
    old.forEach((n) => { if (used.has(n)) return; if (n.nodeType === 1) putOff(n); else n.remove(); });
    for (const [had, n] of plan) { const m = had || n; if (had) morph(m, n); else if (m.nodeType === 1) rolls(m);
      const next = spot ? spot.nextSibling : a.firstChild; let q = next; while (q && q.nodeType === 1 && q.matches(KEEP)) q = q.nextSibling; if (q !== m && next !== m) a.insertBefore(m, q); spot = m; }
  }
  const first = (e) => (typeof e.className === 'string' ? e.className.split(' ')[0] : ''), kin = (a, b) => first(a) === first(b);
  const rolls = (e) => { [...(e.matches('[data-roll]') ? [e] : []), ...$$('[data-roll]', e)].forEach((b) => { b.textContent = b._t = b.dataset.roll; b.setAttribute('aria-label', b.dataset.roll); }); };

  let first0 = false; const busy = () => root.dataset.sky === 'trip' && !!(window.KiwiSkyLive.model);
  /* a block that goes takes its movement with it: one that goes on after it is gone has the whole page styled again */
  const putOff = (e) => { if (g()) g().killTweensOf([e, ...$$('*', e)].filter((x) => x._gsap)); e.remove(); };
  function draw(cur, M, P, api) {
    const box = $('.lv', cur.host); if (!box) return; const O = parts(M, P, api), sig = O.map((x) => x[0] + x[2] + x[3]); if (box._nav === M.nav && box._sig && box._lang === root.lang && sig.join('\n') === box._sig) return; box._sig = sig.join('\n'); box._lang = root.lang; box._nav = M.nav; const have = new Map([...box.children].map((e) => [e.dataset.b, e])), born = [];
    const hand = held(box), want = new Set(O.map((x) => x[0])); have.forEach((e, k) => { if (!want.has(k)) { putOff(e); have.delete(k); } });
    let prev = null; O.forEach(([k, tag, cls, html]) => { let e = have.get(k); if (e && e.localName !== tag) { putOff(e); e = null; } if (!e) { e = document.createElement(tag); e.dataset.b = k; e.className = cls; e.innerHTML = html; e._h = html; rolls(e); born.push(e); } else { have.delete(k); if (e.className !== cls) e.className = cls; if (e._h !== html) { const t = document.createElement(tag); t.innerHTML = html; for (const n of ['_h']) e[n] = html; morphIn(e, t); } } const at = prev ? prev.nextSibling : box.firstChild; if (at !== e) box.insertBefore(e, at); prev = e; });
    have.forEach(putOff); hand(); ease(box); if (P.after) P.after(box, M, api); box.dispatchEvent(new Event('kw:drawn', { bubbles: true }));
    if (cur.on && !cur.go && born.length && g() && !calm.matches && !first0) { /* what is under the screen is simply there when it is reached: a long page never keeps anyone waiting for its end */ const B = born.slice(0, 9); g().fromTo(B, { opacity: 0, y: 30 }, { opacity: 1, y: 0, duration: .75, stagger: .05, ease: 'expo.out', clearProps: 'transform,opacity' }); B.forEach(grow); }
  }
  /* someone is typing: whatever is redrawn around the field, the hand and the letters stay in it */
  function held(box) {
    const a = document.activeElement; if (!a || !box.contains(a) || !a.matches('input,textarea')) return () => {}; const v = a.value, from = a.selectionStart, to = a.selectionEnd, name = (x) => [x.localName, x.type, x.placeholder, x.getAttribute('aria-label')].join('|'), n = name(a);
    /* fewer lines are found: the page does not get shorter under the hand (nor when it goes to press one of them) */
    const tall = Math.max(box.offsetHeight, parseFloat(box.style.minHeight) || 0); box.style.minHeight = tall + 'px';
    return () => { if (document.activeElement === a) return; const f = a.isConnected ? a : $$('input,textarea', box).find((x) => name(x) === n); if (!f) return; if (f.value !== v) f.value = v; f.focus({ preventScroll: true }); try { f.setSelectionRange(from, to); } catch (_) { /* a number has no place in it */ } };
  }
  /* … and takes its own height back once nothing is looked for, or once it is as tall again */
  function ease(box) {
    if (!box.style.minHeight) return; const a = document.activeElement, z = box.lastElementChild; if (a && box.contains(a) && a.matches('input,textarea') && a.value) return;
    if (!z || !$$('.lv-find input', box).some((x) => x.value) || z.getBoundingClientRect().bottom - box.getBoundingClientRect().top >= parseFloat(box.style.minHeight) - 2) box.style.minHeight = '';
  }
  /* the block itself keeps its name and its class: only what it holds is corrected */
  function morphIn(e, t) { t.dataset.b = e.dataset.b; t.className = e.className; morph(e, t); }
  function grow(e) { if (calm.matches || !g()) return; /* a phone does not show every bar */ const seen = (x) => x.offsetHeight || x.offsetWidth, u = $$('[data-up]', e).slice(0, 120).filter(seen), q = $$('.lv-bar>i,[data-grow]', e).slice(0, 40).filter(seen); if (u.length) g().fromTo(u, { scaleY: 0 }, { scaleY: 1, duration: 1, stagger: { amount: .34 }, ease: 'elastic.out(1,.74)', clearProps: 'transform' }); if (q.length) g().fromTo(q, { scaleX: 0 }, { scaleX: 1, duration: .95, stagger: .02, ease: 'expo.out', clearProps: 'transform' }); }
  function enter(cur, P, from) {
    const box = $('.lv', cur.host); if (!g() || calm.matches || !box) return;
    /* the other half of the same page: its tabs came with it, and settle in their place from where they were */
    if (from) { const w = $('.lv-two', box); if (w && w._y != null) { const y = w._y - (w.getBoundingClientRect().top - (g().getProperty(w, 'y') || 0)); w._y = null; g().fromTo(w, { y }, { y: 0, duration: .6, ease: 'expo.out', clearProps: 'transform' }); } }
    const near = [...box.children].filter((e) => !(from && e.matches('.lv-two'))).slice(0, 9); g().fromTo(near.flatMap((e) => (e.matches('.lv-hero') ? [...$$('.lv-one>*,.lv-side,.lv-hero>.lv-figs', e)] : [e])), { y: 30, opacity: 0 }, { y: 0, opacity: 1, duration: .85, delay: from ? .1 : 0, stagger: .045, ease: 'expo.out', clearProps: 'transform,opacity' });
    $$('.lv-one [data-roll]', box).forEach((b) => Hm().roll(b, b.dataset.roll, { force: true })); setTimeout(() => { if (cur.on) near.forEach(grow); if (cur.on && P.enter) P.enter(box); }, 160);
  }
  function mount(h) {
    h.innerHTML = '<div class="lv"></div>'; h.addEventListener('click', (e) => { const z = e.target.closest('[data-list]'); if (z) { window.Kiwi.menu(z, JSON.parse(z.dataset.list).filter((a) => !a[2]).map((a) => { const o = window.KiwiSkyLive.orig(a[1]); return { label: a[0], onClick: () => window.KiwiSkyLive.press(o, z) }; })); return; } const b = e.target.closest('[data-rest]'); if (!b) return; const M = window.KiwiSkyLive.model; if (M) window.Kiwi.menu(b, M.acts.slice(0, -many(M)).map((a) => { const o = window.KiwiSkyLive.orig(a.i); return { label: comma(String(a.t).replace(/ · /g, ', ')), sky: a.pic || a.ic, danger: a.bad, onClick: () => window.KiwiSkyLive.press(o, b) }; })); });
    /* what is under the hand is said in the title's own line */
    h.addEventListener('pointerover', (e) => { const c = e.target.closest('[data-tip]'), s = c && c.closest('[data-says]') || c && c.closest('section,.lv-side'), p = s && ($('.lv-tip', s) || $('.ns-h p', s)); if (mount.p && mount.p !== p) { mount.p.textContent = mount.p._t; mount.p = null; } if (!p) return; if (mount.p !== p) { p._t = p.textContent; mount.p = p; } p.textContent = comma(c.dataset.tip); });
  }
  /* A line opens or closes: what follows slides by exactly what appears, the two edges move as one. Each place is read
     once before and once after; in between only transforms and a clip move, so a list of a thousand lines costs the same. */
  function unfold(row, change) {
    const box = row.closest('.lv'), inn = () => $(':scope>.in', row), was = inn(), F = []; if (calm.matches || !box) { change(); return; }
    for (let e = row; e && e !== box; e = e.parentElement) for (let n = e.nextElementSibling; n; n = n.nextElementSibling) F.push(n);
    const far = innerHeight + 120, top = (e) => e.getBoundingClientRect().top, y0 = F.map(top), h0 = was ? was.offsetHeight : 0, ghost = was && was.cloneNode(true), at = was && was.offsetTop; change(); const now = inn(), y1 = F.map((e) => (e.isConnected ? top(e) : null)), o = { duration: Math.min(620, 380 + (now ? now.offsetHeight : h0) * .35), easing: 'cubic-bezier(.16,1,.3,1)' };
    F.forEach((e, i) => { if (y1[i] == null || y0[i] === y1[i] || Math.min(y0[i], y1[i]) > far) return; e.animate([{ transform: `translateY(${y0[i] - y1[i]}px)` }, { transform: 'none' }], o); });
    if (now && !was) now.animate([{ clipPath: 'inset(0 -20px 100% -20px)', opacity: .2 }, { clipPath: 'inset(0 -20px 0 -20px)', opacity: 1 }], o);
    if (was && !now) { Object.assign(ghost.style, { position: 'absolute', insetInline: 0, top: at + 'px' }); ghost.inert = true; ghost.dataset.key = ''; row.append(ghost); ghost.animate([{ clipPath: 'inset(0 -20px 0 -20px)', opacity: 1 }, { clipPath: 'inset(0 -20px 100% -20px)', opacity: 0 }], o).finished.then(() => ghost.remove(), () => ghost.remove()); }
  }
  /* lines that change places glide to the new one; those that were not there come in */
  function glide(host, sel, change) {
    const T0 = new Map($$(sel, host).map((r) => [r.dataset.key, r.getBoundingClientRect().top])); change(); if (calm.matches) return;
    $$(sel, host).forEach((r) => { const t = T0.get(r.dataset.key), dy = t == null ? 0 : t - r.getBoundingClientRect().top; if (t == null) r.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: 'ease-out' }); else if (Math.abs(dy) > 1) r.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 560, easing: 'cubic-bezier(.22,1,.3,1)' }); });
  }
  /* what a line has just opened is brought into sight, and the line that was pressed never leaves it */
  function within(r) { const sc = r.closest('.sk-in'), low = r.getBoundingClientRect().bottom + (innerWidth <= 860 ? 120 : 28) - innerHeight, up = r.getBoundingClientRect().top - sc.getBoundingClientRect().top - 90; if (low > 0) sc.scrollBy({ top: Math.min(low, Math.max(0, up)), behavior: calm.matches ? 'auto' : 'smooth' }); }
  /* a moment read on the clock of the shop, wherever this screen is: an owner abroad reads the hour of the till */
  const wall = (t = Date.now()) => { const H = window.KiwiHours; return new Date(H && H.wall ? +H.wall(+t) : +t); };
  window.KiwiSkyDrawing = { wall, unfold, glide, within, first: first1, esc, ic, nil: () => w('nil'), morph, get CM() { return cm(); }, say, comma, plain, count, money, SP, AL, mount, draw, enter, busy, kinds: (o) => Object.assign(D, o), D };
})();
