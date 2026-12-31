/* Kiwi · what does not sell, and what to do about it, under the living sky (partner's film, 29 Dec 2026:
 * « bestsellers and not so bestsellers, with recommendations: make packs, lower the price, remove it »).
 *
 * A dish that can be ordered and that nobody ordered for thirty days, whatever the period on screen. Each says why
 * that may be, from what the shop knows (it used to sell, it costs far more than its neighbours, it has no photo),
 * then three things to try. Every amount is worked out from the shop's own prices, purchase costs and VAT; with no
 * cost, no gain is claimed. A pack and a promotion open the shop's own forms, already filled in: nothing is
 * created until they are saved. Taking a dish off the menu is undone in one press.
 * Two places show it: a line under « Les plus vendus » on the home page, and the page of every product. */
(function () {
  'use strict';
  const root = document.documentElement; if (!root.hasAttribute('data-sky') || root.classList.contains('kiwi-native')) return;
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)], calm = matchMedia('(prefers-reduced-motion: reduce)'), Store = () => window.KiwiMenuStore, Cost = () => window.KiwiCost, Forms = () => window.KiwiMenuPromosPanel;
  const W = {
    fr: { p: 'Rien depuis 30 jours, sur {t} plats à la carte.', hn: (k) => (k === 1 ? '1 plat ne se vend pas' : `${num(k)} plats ne se vendent pas`), hs: 'Rien depuis 30 jours. Voici quoi en faire', all: 'Voir les {k}',
      was: 'Vendu {k} fois le mois d’avant, plus rien depuis.', dear: 'À {p}, il dépasse de loin la moyenne de « {c} » : {m}.', pic: 'Il n’a pas de photo sur votre menu en ligne.', lead: 'Dans « {c} », on vous demande surtout {b} : {k} en 30 jours.', none: 'Personne ne l’a commandé depuis 30 jours.',
      best: 'Conseillé', packT: 'Le servir avec {b}', packP: 'Un client qui prend {b} vous laisse {g} de plus s’il choisit le combo. Un par jour : {m} par mois.', packN: 'Le client économise {v}. Ajoutez le prix d’achat pour voir ce que le combo vous laisse.', packA: 'Créer le combo', packD: 'Combo créé', packS: 'Il est proposé dans « {n} ».',
      lessT: 'Le proposer à −20 %', lessP: 'Il vous reste encore {v} par vente, TVA et ingrédients payés.', lessQ: 'Il vous reste encore {v} par vente, ingrédients payés.', lessN: 'Ajoutez son prix d’achat pour voir ce qu’il vous reste.', lessA: 'Créer la promotion', lessD: 'Promotion créée', lessS: 'Il est dans « {n} ».',
      outT: 'Le retirer de la carte', outP: 'Rien à perdre : il n’a rien vendu. Vous le remettez d’un seul geste.', outC: 'Le combo « {n} » s’arrête avec lui.', outA: 'Retirer', outD: 'Retiré de la carte', outS: 'Vos clients et vos serveurs ne le voient plus.', back: 'Remettre', inst: 'au lieu de {v}', foot: 'Ce sont des idées à essayer. Vous décidez.', main: 'Plat', extra: 'Accompagnement', off: '{n} à −20 %' },
    en: { p: 'Nothing for 30 days, out of {t} dishes on the menu.', hn: (k) => (k === 1 ? '1 dish is not selling' : `${num(k)} dishes are not selling`), hs: 'Nothing for 30 days. Here is what to try', all: 'See all {k}',
      was: 'Sold {k} times the month before, nothing since.', dear: 'At {p}, it is far above the average of “{c}”: {m}.', pic: 'It has no photo on your online menu.', lead: 'In “{c}”, people mostly ask for {b}: {k} in 30 days.', none: 'Nobody has ordered it for 30 days.',
      best: 'Our pick', packT: 'Serve it with {b}', packP: 'A customer having {b} leaves you {g} more with the combo. One a day: {m} a month.', packN: 'The customer saves {v}. Add the purchase price to see what the combo leaves you.', packA: 'Create the combo', packD: 'Combo created', packS: 'It is offered in “{n}”.',
      lessT: 'Offer it at −20%', lessP: 'You still keep {v} per sale, VAT and ingredients paid.', lessQ: 'You still keep {v} per sale, ingredients paid.', lessN: 'Add its purchase price to see what you keep.', lessA: 'Create the promotion', lessD: 'Promotion created', lessS: 'It is in “{n}”.',
      outT: 'Take it off the menu', outP: 'Nothing to lose: it sold nothing. You put it back in one press.', outC: 'The combo “{n}” stops with it.', outA: 'Take it off', outD: 'Off the menu', outS: 'Your customers and waiters no longer see it.', back: 'Put it back', inst: 'instead of {v}', foot: 'These are ideas to try. You decide.', main: 'Main', extra: 'Side', off: '{n} at −20%' },
    ar: { p: 'لا شيء منذ 30 يومًا، من أصل {t} في القائمة.', hn: (k) => (k === 1 ? 'طبق واحد لا يُباع' : k === 2 ? 'طبقان لا يُباعان' : k < 11 ? `${num(k)} أطباق لا تُباع` : `${num(k)} طبقًا لا يُباع`), hs: 'لا شيء منذ 30 يومًا. ما العمل؟', all: 'عرض الكل ({k})',
      was: 'بيع {k} مرة في الشهر السابق، ولا شيء منذ ذلك.', dear: 'ثمنه {p}، وهو أعلى بكثير من متوسط « {c} »: {m}.', pic: 'ليست له صورة في قائمتك على الإنترنت.', lead: 'في « {c} »، يطلب الزبائن خصوصًا {b}: {k} خلال 30 يومًا.', none: 'لم يطلبه أحد منذ 30 يومًا.',
      best: 'ننصح به', packT: 'قدّمه مع {b}', packP: 'الزبون الذي يطلب {b} يترك لك {g} أكثر إذا اختار الكومبو. واحد في اليوم: {m} في الشهر.', packN: 'يوفّر الزبون {v}. أضف ثمن الشراء لترى ما يتركه لك الكومبو.', packA: 'إنشاء الكومبو', packD: 'تم إنشاء الكومبو', packS: 'متوفر ضمن « {n} ».',
      lessT: 'اقترحه بتخفيض 20%', lessP: 'يبقى لك {v} في كل بيعة، بعد الضريبة والمكونات.', lessQ: 'يبقى لك {v} في كل بيعة، بعد المكونات.', lessN: 'أضف ثمن شرائه لترى ما يبقى لك.', lessA: 'إنشاء التخفيض', lessD: 'تم إنشاء التخفيض', lessS: 'موجود ضمن « {n} ».',
      outT: 'إزالته من القائمة', outP: 'لا خسارة: لم يبع شيئًا. وتعيده بضغطة واحدة.', outC: 'يتوقف معه الكومبو « {n} ».', outA: 'إزالة', outD: 'أُزيل من القائمة', outS: 'لم يعد زبائنك ونُدُلك يرونه.', back: 'إعادته', inst: 'بدل {v}', foot: 'هذه أفكار للتجربة، والقرار لك.', main: 'الطبق', extra: 'المرافق', off: '{n} بتخفيض 20%' }
  }, lang = () => (W[root.lang] ? root.lang : 'fr'), w = (k, o = {}) => W[lang()][k].replace(/\{(\w+)\}/g, (_, x) => o[x]);
  const I = { pack: 'M480-118 120-398l66-50 294 228 294-228 66 50-360 280Zm0-202L120-600l360-280 360 280-360 280Zm0-280Zm0 178 230-178-230-178-230 178 230 178Z', less: 'M300-520q-58 0-99-41t-41-99q0-58 41-99t99-41q58 0 99 41t41 99q0 58-41 99t-99 41Zm0-80q25 0 42.5-17.5T360-660q0-25-17.5-42.5T300-720q-25 0-42.5 17.5T240-660q0 25 17.5 42.5T300-600Zm360 440q-58 0-99-41t-41-99q0-58 41-99t99-41q58 0 99 41t41 99q0 58-41 99t-99 41Zm42.5-97.5Q720-275 720-300t-17.5-42.5Q685-360 660-360t-42.5 17.5Q600-325 600-300t17.5 42.5Q635-240 660-240t42.5-17.5ZM216-160l-56-56 584-584 56 56-584 584Z', out: 'm480-240 160-160-56-56-64 64v-168h-80v168l-64-64-56 56 160 160ZM200-640v440h560v-440H200Zm0 520q-33 0-56.5-23.5T120-200v-499q0-14 4.5-27t13.5-24l50-61q11-14 27.5-21.5T250-840h460q18 0 34.5 7.5T772-811l50 61q9 11 13.5 24t4.5 27v499q0 33-23.5 56.5T760-120H200Zm16-600h528l-34-40H250l-34 40Zm264 300Z', go: 'M504-480 320-664l56-56 240 240-240 240-56-56 184-184Z' };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]), svg = (k) => `<svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="${I[k]}"/></svg>`, flat = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/œ/g, 'oe').trim();
  const num = (v) => new Intl.NumberFormat(lang() === 'en' ? 'en-GB' : 'fr-FR', { maximumFractionDigits: 0 }).format(v).replace(/\u202f/g, '\u00a0'), unit = () => (window.KiwiDateRange.home().hero || {}).unit || 'MAD', mad = (v) => '\u2068' + num(v) + '\u00a0' + unit() + '\u2069';
  const dish = () => (document.body.dataset.venueType || 'restaurant') === 'restaurant', may = () => /^(owner|manager)$/.test(window.__kiwiRole || 'owner'), venue = () => window.KiwiSkyBooks.venue();

  /* ── what is known ── */
  let ask = null, Q = null, busy = false; const gone = new Set();
  dispatchEvent(new CustomEvent('kiwi:unsold', { detail: { take(f) { ask = f; } } }));
  const key = () => venue() + '|' + lang() + '|' + (window.__kiwiRole || '');
  /* the report of thirty days, once in ten minutes at most; what the menu holds is read again at every change */
  function read(then) {
    if (!dish() || !ask || !Store()) return null; if (Q && Q.key === key() && Date.now() - Q.at < 6e5) return Q; if (busy) return Q && Q.key === key() ? Q : null; busy = true; const k = key();
    ask().then((d) => { Q = { key: k, at: Date.now(), d }; }, () => { Q = { key: k, at: Date.now(), d: null }; }).then(() => { busy = false; then(); }); return Q && Q.key === k ? Q : null;
  }
  const inside = (id) => (it) => it.combo && it.formula && it.formula.slots.some((s) => s.choices.some((c) => c.itemId === id));
  function model(then) {
    const q = read(then), d = q && q.d; if (!d || !d.old) return null; const M = Store().items(), at = new Map(M.filter((x) => !x.combo).map((x) => [flat(x.name), x])), sale = M.filter((x) => !x.combo && !x.formulaOnly && !x.archived && x.avail !== false), S = d.sold.map((x) => ({ ...x, it: at.get(x.id) })).filter((x) => x.it && x.it.price > 0 && x.k > 0 && !x.it.archived && x.it.avail !== false).sort((a, b) => b.k - a.k);
    const L = d.L.filter((x) => !x.k && !x.v).map((x) => { const it = at.get(x.id); return it && it.price > 0 && !it.formulaOnly && (gone.has(it.id) || (!it.archived && it.avail !== false)) ? { ...x, it } : null; }).filter(Boolean);
    return { L, S, t: sale.length + L.filter((x) => x.it.archived).length, combos: M.filter((x) => x.combo && !x.archived), promos: Store().promos ? Store().promos() : [] };
  }
  const costOf = (it) => { const c = Cost() && Cost().of({ id: it.id, name: it.name }); return c && c.mad > 0 ? c.mad : null; }, net = (p) => (Cost() ? Cost().netOf(p) : p);
  function why(x, M) {
    if (x.kw >= 1) return w('was', { k: num(x.kw) }); const N = M.S.filter((y) => y.c === x.c), m = N.reduce((n, y) => n + y.it.price, 0) / (N.length || 1);
    if (N.length > 1 && x.it.price > m * 1.3) return w('dear', { p: mad(x.it.price), c: x.c, m: mad(m) }); if (!x.it.photo) return w('pic'); if (N[0] && x.c) return w('lead', { c: x.c, b: N[0].n, k: num(N[0].k) }); return w('none');
  }
  /* What each idea would change. A dish goes with the best seller of another part of the menu, a small one with a dish worth
     more than itself; the pack takes an eighth off, but never more than a third of the dish it helps to sell, to the nearest
     five dirhams, and it is not offered when it would leave nothing. */
  function ideas(x, M) {
    const p = x.it.price, c = costOf(x.it), out = [], O = M.S.filter((y) => y.c !== x.c), mid = M.S.reduce((n, y) => n + y.it.price, 0) / (M.S.length || 1), b = (p < mid && O.find((y) => y.it.price > p)) || O[0] || M.S[0], C = M.combos.find(inside(x.it.id)), P = M.promos.find((r) => (r.items || []).includes(x.it.id));
    if (x.it.archived) return [{ k: 'out', t: w('outD'), p: w('outS'), a: w('back'), done: 1 }];
    if (C) out.push({ k: 'pack', t: w('packD'), p: w('packS', { n: C.name }), v: C.price, done: 1 });
    else if (b) { const sum = p + b.it.price, r = sum < 40 ? 1 : 5, v = Math.min(sum - 1, Math.round(Math.max(sum * .88, sum - p * .35) / r) * r), g = c == null ? null : net(v) - net(b.it.price) - c; if (v > b.it.price && (g == null || g >= 1)) out.push({ k: 'pack', t: w('packT', { b: b.n }), p: g == null ? w('packN', { v: mad(sum - v) }) : w('packP', { g: mad(g), b: b.n, m: mad(Math.round(g) * 30) }), v, was: sum, b, a: w('packA'), good: g != null }); }
    if (P) out.push({ k: 'less', t: w('lessD'), p: w('lessS', { n: P.name }), v: P.kind === 'percent' ? p * (1 - P.value / 100) : P.kind === 'fixed' ? P.value : p - P.value, was: p, done: 1 });
    else { const v = Math.round(p * .8), l = c == null ? null : net(v) - c; if (v < p && (l == null || l >= 1)) out.push({ k: 'less', t: w('lessT'), p: l == null ? w('lessN') : w(net(100) < 100 ? 'lessP' : 'lessQ', { v: mad(l) }), v, was: p, a: w('lessA'), good: l != null }); }
    out.push({ k: 'out', t: w('outT'), p: C ? w('outC', { n: C.name }) : w('outP'), a: w('outA') });
    const best = out.some((o) => o.done) ? null : out.find((o) => o.good) || out.find((o) => o.k === 'out'); if (best) best.best = 1; return out;
  }

  /* ── the page of every product: one card for each, the ideas right under the one that is pressed ── */
  let box = null, open = null, all = false, auto = false, sig = '', tl = []; const E = 'cubic-bezier(.22,1,.3,1)', move = (e, f, o) => { const a = e.animate(f, { duration: 560, easing: E, ...o }); tl.push(a); return a; }, few = () => (innerWidth <= 720 ? 3 : 6), top = (e) => e.getBoundingClientRect().top;
  const face = (it) => (it.photo ? `<img src="${esc(it.photo)}" alt="" decoding="async">` : `<u>${esc(it.name.slice(0, 1))}</u>`);
  const words = (x, M) => `${x.it.archived ? '' : `<p class="s">${esc(why(x, M))}</p>`}<div class="un-i">${ideas(x, M).map((o) => `<article class="${o.best ? 'k' : ''}${o.done ? ' ok' : ''}"><header>${svg(o.k)}${o.best ? `<em>${esc(w('best'))}</em>` : ''}</header><h4>${esc(o.t)}</h4><p>${esc(o.p)}</p><footer>${o.v ? `<b>${esc(num(o.v))}<i>${esc(unit())}</i>${o.was ? `<small>${esc(w('inst', { v: mad(o.was) }))}</small>` : ''}</b>` : ''}${o.a && may() ? `<button type="button" class="ns-l${o.best ? ' k' : ''}" data-un-do="${o.k}"><span>${esc(o.a)}</span></button>` : ''}</footer></article>`).join('')}</div>${x.it.archived ? '' : `<p class="un-f">${esc(w('foot'))}</p>`}`;
  const card = (x) => `<button type="button" class="un-c${x.it.archived ? ' off' : ''}" data-un="${esc(x.id)}" aria-expanded="${open === x.id}">${face(x.it)}<span><b>${esc(x.n)}</b><small>${esc(x.it.archived ? w('outD') : mad(x.it.price))}</small></span>${svg('go')}</button>`;
  /* the panel stands after the last card of the row that was pressed */
  function stand() { const g = $('.un-g', box), p = $('.un-p:not(.bye)', g), b = $$('.un-c', g).find((e) => e.dataset.un === open); if (!p || !b) return; p.remove(); const y = b.offsetTop, L = $$('.un-c', g).filter((e) => Math.abs(e.offsetTop - y) < 8); L[L.length - 1].after(p); }
  /* what the page says while the ideas stand: its great sentence is theirs, and the list below gets its own name */
  function draw(under) {
    if (under) below.t = under; if (!box) return null; const M = model(refresh); if (!M || !M.L.length) { box.hidden = true; sig = ''; return null; } if (auto) { auto = false; open = M.L[0].id; } if (open && !M.L.some((x) => x.id === open)) open = null;
    const L = all ? M.L : M.L.slice(0, few()), x = M.L.find((y) => y.id === open), h = `<div class="un-g">${L.map(card).join('')}${x ? `<div class="un-p"><div>${words(x, M)}</div></div>` : ''}</div>${L.length < M.L.length ? `<div class="ns-c"><button type="button" class="ns-l" data-un-all><span>${esc(w('all', { k: num(M.L.length) }))}</span></button></div>` : ''}<header class="ns-h"><div><h3>${esc(below.t[0])}</h3><p>${esc(below.t[1])}</p></div></header>`;
    box.hidden = false; if (h !== sig) { sig = h; box.innerHTML = h; stand(); } const n = M.L.filter((y) => !y.it.archived).length; return { say: n ? W[lang()].hn(n) + '.' : '', note: w('p', { t: num(M.t) }) };
  }
  const refresh = () => { if (page) page(); if (home) home.refresh(); };
  const below = () => { const p = $('.un-p:not(.bye)', box), b = $$('.un-c', box).find((e) => e.dataset.un === open), at = p || b, S = at ? $$('.un-c,.ns-c', box).filter((e) => at.compareDocumentPosition(e) & 4 && Math.abs(top(e) - top(b || at)) > 8) : []; for (let n = box.nextElementSibling; n; n = n.nextElementSibling) S.push(n); return S.filter((e) => top(e) < innerHeight + 900); };
  /* what follows slides by what appears; when one panel takes the place of another, the words change and the card does not blink */
  function turn(id) {
    const old = $('.un-p:not(.bye)', box), was = open, F = calm.matches ? [] : $$('.un-c,.ns-c,.ns-h', box).concat(below().filter((e) => !box.contains(e))), tag = (e) => e.dataset.un || (box.contains(e) ? e.className : e), y0 = new Map(F.map((e) => [tag(e), top(e)])), t0 = old && old.offsetTop, h0 = old ? old.offsetHeight : 0, bye = old && !calm.matches ? old.cloneNode(true) : null;
    tl.forEach((a) => a.cancel()); tl = []; open = id; draw(); const now = $('.un-p', box), b = $$('.un-c', box).find((e) => e.dataset.un === (id || was)), sc = box.closest('.sk-in'); if (b) b.focus({ preventScroll: true });
    if (now) { const low = top(now) + now.offsetHeight + (innerWidth <= 860 ? 120 : 28) - innerHeight, up = top(b) - 96, d = Math.max(0, Math.min(low, up)); if (d) sc.scrollBy({ top: d, behavior: calm.matches ? 'auto' : 'smooth' }); } if (calm.matches) return;
    const h1 = now ? now.offsetHeight : 0, same = old && now && Math.abs(now.offsetTop - t0) < 4, y1 = $$('.un-c,.ns-c,.ns-h', box).concat(F.filter((e) => !e.dataset.un && e.isConnected && !box.contains(e))).map((e) => [e, top(e)]); y1.forEach(([e, y]) => { const p = y0.get(tag(e)); if (p != null && Math.abs(p - y) > .5) move(e, [{ transform: `translateY(${p - y}px)` }, { transform: 'none' }]); });
    if (now) { move(now, [{ clipPath: `inset(0 0 ${same ? Math.max(0, h1 - h0) : h1}px 0 round 34px)` }, { clipPath: 'inset(0 0 0 0 round 34px)' }]); $$('.s,article,.un-f', now).forEach((e, i) => move(e, [{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { delay: (same ? 110 : 40) + i * 40, fill: 'backwards' })); }
    if (bye) { bye.classList.add('bye'); bye.inert = true; bye.style.top = t0 + 'px'; $('.un-g', box).append(bye); if (same) bye.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, fill: 'forwards' }).onfinish = () => bye.remove(); else { $('div', bye).animate([{ opacity: 1 }, { opacity: 0 }], { duration: 150, fill: 'forwards' }); move(bye, [{ clipPath: 'inset(0 0 0 0 round 34px)' }, { clipPath: `inset(0 0 ${h0 + 12}px 0 round 34px)` }]).onfinish = () => bye.remove(); } }
  }
  function act(k) {
    const M = model(refresh), x = M && M.L.find((y) => y.id === open); if (!x || !may()) return; const o = ideas(x, M).find((q) => q.k === k), it = x.it; if (!o) return;
    if (k === 'out') { gone.add(it.id); Store().updateItem(it.id, { archived: !it.archived }); turn(open); return; } if (!Forms() || o.done) return;
    if (k === 'less') return Forms().edit({ name: w('off', { n: it.name }), kind: 'percent', value: 20, items: [it.id] });
    const small = it.price < o.b.it.price, two = small ? [o.b.it, it] : [it, o.b.it]; Forms().sheet('combo', { name: two.map((y) => y.name).join(' + '), price: o.v, photo: two[0].photo, formula: { slots: two.map((y, i) => ({ id: 's' + (i + 1), label: w(i ? 'extra' : 'main'), min: 1, max: 1, choices: [{ itemId: y.id, extra: 0 }] })) } });
  }

  let page = null, home = null, heard = false;
  /* the page lends its place; it is told whether something stands there, so that it does not say the same thing twice */
  addEventListener('kiwi:products', (e) => {
    box = e.detail.box; page = e.detail.again; box.addEventListener('click', (v) => { const b = v.target.closest('button'); if (!b) return; if (b.dataset.unDo) act(b.dataset.unDo); else if (b.dataset.un) turn(open === b.dataset.un ? null : b.dataset.un); else if (b.hasAttribute('data-un-all')) { all = true; turn(open); } });
    e.detail.take({ draw, first() { all = false; auto = true; open = null; sig = ''; }, close() { if (!open) return false; turn(null); return true; }, stand }); listen();
  });
  const listen = () => { if (heard || !Store() || !Store().subscribe) return; heard = true; Store().subscribe(() => { if (Q) requestAnimationFrame(refresh); }); };
  /* the home page: one line, and only when it is true */
  addEventListener('kiwi:sheet', (e) => { home = e.detail; home.also({ still() { if (!root.classList.contains('sk-ready')) return null; const M = model(refresh), L = M ? M.L.filter((x) => !x.it.archived) : []; if (!L.length) return null; listen(); return { t: W[lang()].hn(L.length), s: w('hs'), pic: L.map((x) => x.it.photo).filter(Boolean).slice(0, 3) }; } }); window.KiwiSkyBooks.later().then(() => home.refresh()); });
})();
