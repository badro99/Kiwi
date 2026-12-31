/* Kiwi · « En ce moment », at the head of Commandes: what a restaurant has on the fire, what is ready, what waits for the till.
 *
 * It reads the queue the kitchen screen reads (GET /api/order/queue?role=kitchen, which does not count as a till being
 * on), and writes nothing: accepting, sending and serving stay at the till and in the kitchen.
 *
 * board() is pure: the server's answer in, what may be said out. A kitchen that prints its tickets and never says
 * « ready » leaves every order open until it is paid: there, an order is « in progress », never « being prepared », and
 * never late. The age of an order is counted on the server's clock.
 *
 * Read every 15 seconds while the page is on screen, once a minute from the home page (« Ce qui vous attend », due.js,
 * asks through « kiwi:kitchen »), never when nobody is looking. tools/sky-kitchen-test.mjs */
(function () {
  'use strict';
  const root = document.documentElement; if (!root.hasAttribute('data-sky') || root.classList.contains('kiwi-native')) return;
  const MIN = 6e4, SLOW = 20, WAIT = 4, W = {
    fr: { t: 'En ce moment', ask1: '1 commande à accepter à la caisse', ask: '{n} commandes à accepter à la caisse', cook1: '1 commande en préparation', cook: '{n} commandes en préparation', done1: '1 commande prête', done: '{n} commandes prêtes', open1: '1 commande en cours', open: '{n} commandes en cours', askN: '{n} à accepter à la caisse', cookN: '{n} en préparation', done1N: '1 prête', doneN: '{n} prêtes', openN: '{n} en cours',
      late: 'La plus longue attend depuis {m}.', stale: 'Lu à {h}. La lecture suivante n’a pas abouti, ces commandes ont pu changer.', no: 'n°\u00a0{n}', table: 'Table {t}', away: 'À emporter', home: 'Livraison', now: 'à l’instant', min: '{n} min', hour: '{h} h {m}', sAsk: 'À accepter', sDone: 'Prête', more: 'Voir les {n} autres', less: 'Réduire' },
    en: { t: 'Right now', ask1: '1 order to accept at the till', ask: '{n} orders to accept at the till', cook1: '1 order being prepared', cook: '{n} orders being prepared', done1: '1 order ready', done: '{n} orders ready', open1: '1 order in progress', open: '{n} orders in progress', askN: '{n} to accept at the till', cookN: '{n} being prepared', done1N: '1 ready', doneN: '{n} ready', openN: '{n} in progress',
      late: 'The longest has been waiting for {m}.', stale: 'Read at {h}. The next reading did not come through, these orders may have changed.', no: 'no.\u00a0{n}', table: 'Table {t}', away: 'Takeaway', home: 'Delivery', now: 'just now', min: '{n} min', hour: '{h} h {m}', sAsk: 'To accept', sDone: 'Ready', more: 'See the {n} others', less: 'Show less' },
    ar: { t: 'الآن', ask1: 'طلب واحد ينتظر القبول في الصندوق', ask: 'طلبات تنتظر القبول في الصندوق: {n}', cook1: 'طلب واحد قيد التحضير', cook: 'طلبات قيد التحضير: {n}', done1: 'طلب واحد جاهز', done: 'طلبات جاهزة: {n}', open1: 'طلب واحد جارٍ', open: 'طلبات جارية: {n}', askN: 'تنتظر القبول: {n}', cookN: 'قيد التحضير: {n}', done1N: 'جاهز: 1', doneN: 'جاهزة: {n}', openN: 'جارية: {n}',
      late: 'أطولها انتظارًا منذ {m}.', stale: 'قُرئ على {h}. لم تنجح القراءة التالية، وقد تكون هذه الطلبات تغيّرت.', no: 'رقم\u00a0{n}', table: 'الطاولة {t}', away: 'للأخذ', home: 'توصيل', now: 'الآن', min: '{n} د', hour: '{h} س {m}', sAsk: 'للقبول', sDone: 'جاهز', more: 'عرض {n} أخرى', less: 'عرض أقل' }
  };
  const lang = () => (W[root.lang] ? root.lang : 'fr'), w = (k, o) => W[lang()][k].replace(/\{(\w+)\}/g, (_, x) => o[x]), stuck = (t) => t.replace(/(\d) (?=\p{L})/gu, '$1\u00a0');
  const calm = matchMedia('(prefers-reduced-motion: reduce)'), $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];

  /* ── the server's answer in, what may be said out ── */
  function board(body, now) {
    const A = body && Array.isArray(body.orders) ? body.orders : [], at = now || +(body && body.now) || Date.now();
    /* somebody says « ready » here: only then is an order that is not ready still being prepared */
    const says = A.some((o) => o.status === 'ready' || +o.kitchen_done_ts > 0 || (o.lines || []).some((l) => l && l.stationReady === true)), L = [];
    for (const o of A) {
      const age = Math.max(0, Math.floor((at - (+o.created_ts || at)) / MIN)), k = o.status === 'pending' ? 'ask' : o.status === 'ready' ? 'done' : o.status === 'accepted' ? (says ? 'cook' : 'open') : ''; if (!k) continue;
      /* « ready » for twenty minutes is a dish that was served and that nobody ticked; three hours on the fire, a ticket forgotten */
      if (k === 'done' && at - (+o.updated_ts || at) > SLOW * MIN || k === 'cook' && age > 180) continue;
      const lines = (o.lines || []).map((l) => ({ n: +(l && (l.qty != null ? l.qty : l.q != null ? l.q : 1)) || 0, t: String((l && (l.name || l.n)) || ''), s: String((l && l.note) || '') })).filter((l) => l.t && l.n > 0); if (!lines.length) continue;
      L.push({ id: String(o.id), k, age, at: +o.created_ts || at, late: k === 'cook' && age >= SLOW || k === 'ask' && age >= WAIT, mode: o.mode === 'table' && o.table ? 'table' : o.mode === 'delivery' || /glovo|yassir|delivery/i.test(o.channel || '') ? 'home' : 'away', table: String(o.table || ''), by: String(o.channel || ''), number: String(o.number || ''), lines });
    }
    /* as they came in, the oldest first: a ticket keeps its place until it leaves, nobody overtakes */
    return L.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
  }
  const span = (m) => (m < 1 ? w('now') : stuck(m < 60 ? w('min', { n: m }) : w('hour', { h: Math.floor(m / 60), m: String(m % 60).padStart(2, '0') })));
  function sentence(L) {
    const of = (k) => L.filter((x) => x.k === k).length, P = ['cook', 'open', 'done', 'ask'].map((k) => [k, of(k)]).filter((x) => x[1]).map(([k, n], i) => (i ? w(k === 'done' && n === 1 ? 'done1N' : k + 'N', { n }) : w(n === 1 ? k + '1' : k, { n }))), slow = Math.max(0, ...L.filter((x) => x.late).map((x) => x.age));
    return stuck(P.join(lang() === 'ar' ? '، ' : ', ')) + (slow ? '. ' + w('late', { m: span(slow) }) : '');
  }
  const BY = { glovo: 'Glovo', yassir: 'Yassir' }, place = (x) => (x.mode === 'table' ? w('table', { t: x.table }).replace(' ', '\u00a0') : BY[x.by.toLowerCase()] || w(x.mode));

  /* ── read ── */
  let had = null, asked = 0, whose = '', failed = 0, shut = '', busy = false;
  const B = () => window.KiwiSkyBooks, food = () => (document.body.dataset.venueType || 'restaurant') === 'restaurant', shop = () => { const s = B().shop(); if (s !== whose) { whose = s; had = null; asked = 0; failed = 0; } return s; };
  const slug = () => { try { return window.KiwiStore.slugFor() || ''; } catch (_) { return ''; } };
  async function read() {
    const mine = shop(); if (busy || !food() || shut === mine) return; asked = Date.now();
    if (!B().real()) { let f = null; dispatchEvent(new CustomEvent('kiwi:sample', { detail: { page: 'kitchen', take: (x) => { f = x; } } })); keep(f ? f() : null); return; }
    const m = slug(); if (!m) return; busy = true; const stop = new AbortController(), t = setTimeout(() => stop.abort(), 12e3);
    try {
      const r = await fetch('/api/order/queue?role=kitchen&merchant=' + encodeURIComponent(m), { credentials: 'same-origin', cache: 'no-store', signal: stop.signal }); if (mine !== shop()) return;
      /* not for this person: it is not asked again */
      if (r.status === 401 || r.status === 403) { shut = mine; keep(null); return; } const j = r.ok ? await r.json() : null; if (mine !== shop()) return; if (j && j.ok) keep(j); else lost();
    } catch (_) { if (mine === shop()) lost(); } finally { clearTimeout(t); busy = false; }
  }
  const said = () => JSON.stringify((had ? had.L : []).filter((x) => x.late).map((x) => [x.id, x.age])); let told = '[]';
  function keep(j) { failed = 0; had = j ? { at: Date.now(), L: board(j) } : null; const s = said(); if (s !== told) { told = s; dispatchEvent(new Event('kiwi:due')); } paint(); }
  function lost() { failed++; paint(); }
  /* what was read five minutes ago is not « now » */
  const fresh = () => had && Date.now() - had.at < 5 * MIN;

  /* ── drawn ── */
  let sec = null, all = false, sig = '';
  const LIM = () => (innerWidth <= 860 ? 4 : 6), esc = (t) => window.KiwiSkyDrawing.esc(t);
  const card = (x) => `<li data-key="${esc(x.id)}" class="${x.k}${x.late ? ' slow' : ''}"><header><b>${esc(place(x))}${x.mode !== 'table' && x.number ? `<small>${esc(/^\d+$/.test(x.number) ? w('no', { n: x.number }) : x.number)}</small>` : ''}</b><time>${esc(span(x.age))}</time></header><ul>${x.lines.map((l) => `<li><span class="q">${l.n}</span><span class="n">${esc(l.t)}${l.s ? `<small>${esc(l.s)}</small>` : ''}</span></li>`).join('')}</ul>${x.k === 'ask' || x.k === 'done' ? `<p>${esc(w(x.k === 'ask' ? 'sAsk' : 'sDone'))}</p>` : ''}</li>`;
  function html() {
    const L = fresh() ? had.L : []; if (!L.length) return ''; const lim = LIM(), cut = !all && L.length > lim + 2, V = cut ? L.slice(0, lim) : L;
    return `<div class="ns-h"><div><h3>${esc(w('t'))}</h3><p>${esc(failed ? w('stale', { h: window.KiwiSkyDrawing.wall(had.at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) }) : sentence(L))}</p></div></div><ul class="nw">${V.map(card).join('')}</ul>${cut || all && L.length > lim + 2 ? `<div class="ns-c"><button type="button" class="ns-l" data-now aria-expanded="${!cut}"><span>${esc(cut ? stuck(w('more', { n: L.length - lim })) : w('less'))}</span></button></div>` : ''}`;
  }
  const box = (n) => n.getBoundingClientRect();
  /* a card that changes place glides there, one that arrives rises, one that leaves goes where it stood; what follows slides by as much */
  function paint(now) {
    sec = $('.sk-own[data-own="transactions"]:not(.ghost) .op-now'); if (!sec || !window.KiwiSkyDrawing) return; const h = html(), s = root.lang + h; if (sec.__s === s) return; sec.__s = s; const sc = sec.closest('.sk-in'), still = now || calm.matches || !sc || !sec.closest('.is') || document.hidden, y0 = box(sec), C0 = new Map($$('.nw>li', sec).map((n) => [n.dataset.key, [n, box(n)]])), after = []; for (let n = sec.nextElementSibling; n; n = n.nextElementSibling) after.push(n); const T0 = after.map((n) => box(n).top);
    sec.innerHTML = h; const y1 = box(sec), d = y1.height - y0.height;
    /* it is above what is being read: the reading does not move */
    if (sc && Math.abs(d) > 1 && y0.bottom < box(sc).top + 4 && sc.scrollTop > 0) { sc.scrollTop += d; sc.dispatchEvent(new Event('scroll')); return; } if (sc && Math.abs(d) > 1) sc.dispatchEvent(new Event('scroll')); if (still) return;
    const o = { duration: 560, easing: 'cubic-bezier(.16,1,.3,1)' }, wrap = box(sec);
    $$('.nw:not(.gone)>li', sec).forEach((n) => { const was = C0.get(n.dataset.key), b = box(n); if (was) { const dx = was[1].left - b.left, dy = was[1].top - b.top; if (Math.abs(dx) + Math.abs(dy) > 1) n.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: 'none' }], o); } else n.animate([{ opacity: 0, transform: 'scale(.94)' }, { opacity: 1, transform: 'none' }], { ...o, delay: C0.size ? 140 : 0, fill: 'backwards' }); });
    const stay = new Set($$('.nw:not(.gone)>li', sec).map((n) => n.dataset.key)); C0.forEach(([n, b], k) => { if (stay.has(k)) return; const g = document.createElement('ul'); g.className = 'nw gone'; g.inert = true; g.append(n.cloneNode(true)); g.style.cssText = `left:${b.left - wrap.left}px;top:${b.top - wrap.top}px;width:${b.width}px;height:${b.height}px`; sec.append(g); g.animate([{ opacity: 1 }, { opacity: 0, transform: 'scale(.96)' }], { duration: 220, easing: 'ease-out', fill: 'forwards' }).finished.then(() => g.remove(), () => g.remove()); });
    after.forEach((n, i) => { const dy = T0[i] - box(n).top; if (Math.abs(dy) > 1) n.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], o); });
  }

  /* ── when ── */
  const page = () => !!$('.sk-own.is[data-own="transactions"]:not(.ghost) .op-now:not(.no)'), beat = () => { if (document.hidden || !document.body || !B() || root.hasAttribute('data-kiwi-later')) return; const k = page() ? 15e3 : root.dataset.sky === 'home' ? MIN : 0; if (!k) return; shop(); if (Date.now() - asked >= k * (failed > 3 ? 4 : 1)) read(); };
  setInterval(beat, 3e3); document.addEventListener('visibilitychange', beat); ['kiwi:langchange', 'kiwi:venuechange'].forEach((n) => addEventListener(n, (e) => { shop(); if (!(e.detail && e.detail.same)) all = false; paint(true); }));
  /* the page has just been drawn: what is known is there with it, and the rest is asked for */
  addEventListener('kw:drawn', (e) => { if (!e.target.closest || !e.target.closest('[data-own="transactions"]') || !B()) return; shop(); /* once its list is laid out too */ Promise.resolve().then(() => { if (page()) { paint(!sec || !sec.__s); if (Date.now() - asked > 15e3) read(); } }); });
  document.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('.op-now [data-now]'); if (!b) return; all = !all; paint(); const n = $('.op-now [data-now]'); if (n) n.focus({ preventScroll: true }); });
  addEventListener('kiwi:kitchen', (e) => { if (B() && shop() && fresh() && !failed) e.detail.take(had.L.filter((x) => x.late).map((x) => ({ k: x.k, age: x.age, where: place(x), n: x.lines.reduce((n, l) => n + l.n, 0) }))); });
  window.KiwiSkyKitchen = Object.freeze({ board, sentence });
})();
