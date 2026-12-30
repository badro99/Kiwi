/* Kiwi · an order to the suppliers, under the living sky. Inert unless <html data-sky>.
 *
 * What is missing is already there, supplier by supplier, with the quantity that brings each article back to the level its
 * owner wants: one takes away, adds, corrects, and Kiwi writes one order per supplier. Quantities, packs, prices and the
 * writing itself are those of assets/stock/orders.js (KiwiStockOperatingDay.buy and .order): an order made here is the
 * same as one made at the till, with the same WhatsApp, PDF and reception.
 *
 *   document event 'kiwi:order' { from?, ids?, day?, done(n) }   opens it; ids: only these articles; day: when it is wanted
 *   document event 'kiwi:goods' { take(f) }                f = { face(item), wake() } : the pictures of the articles */
(() => {
  'use strict';
  const root = document.documentElement, S = window.KiwiSkyDrawing; if (!root.hasAttribute('data-sky') || !S) return; const $ = (s, r) => r.querySelector(s), $$ = (s, r) => [...r.querySelectorAll(s)], esc = S.esc;
  const W = {
    fr: { h: 'Votre commande', s: '{n} fournisseurs, environ {m}', s1: '1 fournisseur, environ {m}', sn: '{n} fournisseurs', sn1: '1 fournisseur', s0: 'Ajoutez ce qu’il vous faut', left: 'Il reste {q}', none: 'Épuisé', less: 'Moins', more: 'Plus', add: 'Ajouter un article', nil: 'Aucun article à ce nom', no: 'Sans fournisseur', who: 'Nom du fournisseur', need: 'Dites à qui vous commandez ces articles', when: 'Livraison souhaitée', any: 'Sans date', today: 'Aujourd’hui', tomorrow: 'Demain', go: 'Créer {n} commandes', go1: 'Créer la commande', ok: '{n} commandes prêtes', ok1: 'Commande prête', okS: 'Envoyez-les d’ici, sur WhatsApp ou en PDF', okS1: 'Envoyez-la d’ici, sur WhatsApp ou en PDF', bad: 'La commande n’a pas pu être créée. Réessayez.', pack: '{u}, soit {q}' },
    en: { h: 'Your order', s: '{n} suppliers, about {m}', s1: '1 supplier, about {m}', sn: '{n} suppliers', sn1: '1 supplier', s0: 'Add what you need', left: '{q} left', none: 'Out of stock', less: 'Less', more: 'More', add: 'Add an item', nil: 'No item with this name', no: 'No supplier', who: 'Supplier’s name', need: 'Say who you order these items from', when: 'Delivery wanted', any: 'No date', today: 'Today', tomorrow: 'Tomorrow', go: 'Create {n} orders', go1: 'Create the order', ok: '{n} orders ready', ok1: 'Order ready', okS: 'Send them from here, on WhatsApp or as a PDF', okS1: 'Send it from here, on WhatsApp or as a PDF', bad: 'The order could not be created. Try again.', pack: '{u}, that is {q}' },
    ar: { h: 'طلبيتك', s: '{n} مورّدين، حوالي {m}', s1: 'مورّد واحد، حوالي {m}', sn: '{n} مورّدين', sn1: 'مورّد واحد', s0: 'أضف ما تحتاجه', left: 'المتبقي {q}', none: 'نفد', less: 'أقل', more: 'أكثر', add: 'أضف مادة', nil: 'لا مادة بهذا الاسم', no: 'بدون مورّد', who: 'اسم المورّد', need: 'حدّد ممّن تطلب هذه المواد', when: 'التسليم المطلوب', any: 'بدون تاريخ', today: 'اليوم', tomorrow: 'غداً', go: 'إنشاء {n} طلبيات', go1: 'إنشاء الطلبية', ok: '{n} طلبيات جاهزة', ok1: 'الطلبية جاهزة', okS: 'أرسلها من هنا، عبر واتساب أو PDF', okS1: 'أرسلها من هنا، عبر واتساب أو PDF', bad: 'تعذّر إنشاء الطلبية. أعد المحاولة.', pack: '{u}، أي {q}' }
  }, lang = () => (W[root.lang] ? root.lang : 'fr'), w = (k, v) => W[lang()][k].replace(/\{(\w+)\}/g, (_, x) => (v && v[x] != null ? v[x] : ''));
  const LOC = { fr: 'fr-FR', en: 'en-GB', ar: 'ar-MA-u-nu-latn' }, num = (v, d = 0) => S.plain((+v || 0).toLocaleString(LOC[lang()], { maximumFractionDigits: d })), mad = (v) => `${num(v, v < 10 ? 2 : 0)}\u00a0${lang() === 'ar' ? 'درهم' : 'MAD'}`, at = (t) => `\u2068${t}\u2069`, nm = (t) => (window.KiwiSkyWords ? window.KiwiSkyWords(t) : t), dot = (s) => String(s).replace(/\s·\s/g, /[\u0600-\u06ff]/.test(s) ? S.CM : ', '), flat = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const Day = () => window.KiwiStockOperatingDay, qty = (q, u) => S.plain(window.KiwiRestaurantStock.text(Math.round(q * 10) / 10, u)).replace(/ /g, '\u00a0');

  /* ── the pictures: the kit that knows them is asked for once ── */
  let pics = null, asked = false; document.addEventListener('kiwi-stock-pics', (e) => { pics = e.detail; });
  const wake = () => { if (asked || pics) return; asked = true; const s = document.createElement('script'); s.src = 'assets/stock-pics.js?v=4'; s.onerror = () => { asked = false; s.remove(); }; document.head.appendChild(s); };
  const keyOf = (it) => (pics && pics.photoKey(it)) || '', face = (it) => { const k = keyOf(it), u = k ? pics.src(k) : ''; return u ? `<img src="${esc(u)}" alt="" loading="lazy" decoding="async">` : `<u>${pics ? esc([...nm(it.name)][0] || '') : ''}</u>`; };
  /* « Marché de gros · Inezgane » on an article is « Marché de gros Inezgane » among the suppliers: one name, the one that has a number */
  const bare = (t) => flat(t).replace(/[^\p{L}\p{N}]/gu, ''), sellers = () => { const L = Day().suppliers() || [], by = new Map(); L.forEach((s) => [String(s.id), bare(s.name), bare(s.name + (s.location || ''))].forEach((k) => { if (k && !by.has(k)) by.set(k, s.name); })); return (it, was) => by.get(String(it.supplierId || '')) || by.get(bare(it.supplier || '')) || by.get(bare(was || '')) || was || ''; };
  document.addEventListener('kiwi:goods', (e) => e.detail.take({ face, wake, sellers }));

  /* ── the window ── */
  const MINUS = '<svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="M200-440v-80h560v80H200Z"/></svg>', PLUS = '<svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="M440-440H200v-80h240v-240h80v240h240v80H520v240h-80v-240Z"/></svg>';
  const small = (t, after) => (after ? t.charAt(0).toLowerCase() + t.slice(1) : t), typed = (v) => { const n = parseFloat(String(v).replace(/[\s\u00a0\u202f]/g, '').replace(',', '.')); return n > 0 ? Math.round(n * 1000) / 1000 : 0; }, shown = (q) => String(q).replace('.', lang() === 'en' ? '.' : ',');
  let day = '', cart = null, all = null, rank = new Map(); /* a supplier keeps its place while the quantities change */
  const named = (d) => S.plain(d.toLocaleDateString(LOC[lang()], { weekday: 'short', day: 'numeric' })).replace(/[،,]/g, '').replace(/ /g, '\u00a0');
  const days = () => { const L = week(); if (day && !L.some((x) => x.d === day)) L.push({ d: day, t: named(new Date(day + 'T12:00:00')) }); return L; }, week = () => [null, ...(Day().calendarDates(Date.now(), 7) || [])].map((d, i) => ({ d: d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : '', t: !i ? w('any') : i === 1 ? w('today') : i === 2 ? w('tomorrow') : named(d) }));
  const groups = () => { const G = new Map(); cart.forEach((q, id) => { const a = all.get(id), k = a.supplier || ''; if (!G.has(k)) G.set(k, []); G.get(k).push({ a, q }); }); return [...G].map(([k, V]) => ({ k, V, v: V.reduce((s, x) => s + x.q * x.a.price, 0) })).sort((x, y) => (rank.get(x.k) ?? 99) - (rank.get(y.k) ?? 99)); };
  const line = ({ a, q }) => `<div class="od-i" data-key="${esc(a.id)}">${face(a.it)}<div class="n"><b>${esc(nm(a.name))}</b><small${a.left <= 0 ? ' class="dn"' : ''}>${esc(a.left <= 0 ? w('none') : w('left', { q: at(qty(a.left, a.unit)) }))}</small></div><div class="st"><button type="button" data-od="less" data-id="${esc(a.id)}" aria-label="${w('less')}">${MINUS}</button><label><input type="text" inputmode="decimal" autocomplete="off" data-od-q="${esc(a.id)}" value="${esc(shown(q))}" aria-label="${esc(nm(a.name))}"><span>${esc(a.factor === 1 ? qty(2, a.unit).replace(/^2\u00a0/, '') : a.pu)}</span></label><button type="button" data-od="more" data-id="${esc(a.id)}" aria-label="${w('more')}">${PLUS}</button></div><strong>${a.price > 0 ? S.money(mad(q * a.price)) : ''}</strong></div>`;
  const total = (G) => { const v = G.reduce((s, g) => s + g.v, 0), n = G.length; return !n ? w('s0') : v > 0 ? w(n > 1 ? 's' : 's1', { n, m: at(mad(v)) }) : w(n > 1 ? 'sn' : 'sn1', { n }); };
  const list = (G) => G.map((g) => `<section data-key="g${esc(g.k)}"><header>${g.k ? `<h3>${esc(dot(nm(g.k)))}</h3>` : `<input type="text" data-od-who placeholder="${w('who')}" aria-label="${w('who')}" autocomplete="organization" maxlength="120">`}${g.v > 0 && g.V.length > 1 ? `<b>${S.money(mad(g.v))}</b>` : ''}</header>${g.V.map(line).join('')}</section>`).join('');

  function open({ from: b, ids, day: on, done }) {
    const from = b && b.isConnected ? b : $('.sk-page h1', document) || document.body, D = Day(), R = window.KiwiRestaurantStock; if (!D || !D.buy || !R || !window.KiwiSkyPop) return false; all = new Map(); const who = sellers(); R.items().forEach((it) => { const a = D.buy(it); if (a) all.set(a.id, { ...a, it, supplier: who(it, a.supplier) }); }); if (!all.size) return false; wake(); day = /^\d{4}-\d\d-\d\d$/.test(on || '') ? on : '';
    /* an article already on its way is not asked for twice */
    const want = ids ? ids.map(String) : [...all.values()].filter((a) => a.level !== 'ok' && a.want > 0).map((a) => a.id), X = want.map((id) => all.get(id)).filter(Boolean); cart = new Map(X.map((a) => [a.id, a.want || 1]));
    rank = new Map(); groups().sort((x, y) => (!x.k) - (!y.k) || y.v - x.v).forEach((g, i) => rank.set(g.k, i)); const G0 = groups(), pop = window.KiwiSkyPop.open({ from, w: 760, cls: 'od', label: w('h'), tall: true, html: `<header class="od-h"><h2 data-r>${w('h')}</h2><p class="od-s" data-r>${esc(total(G0))}</p></header><div class="od-l" data-r>${list(G0)}</div><div class="od-f" data-r><label class="lv-find op-find">${S.ic('find')}<input type="search" data-od-find placeholder="${w('add')}" aria-label="${w('add')}" autocomplete="off"></label><div class="od-m"></div></div><div class="od-d" data-r><h4>${w('when')}</h4><div role="group" aria-label="${w('when')}">${days().map((d) => `<button type="button" data-od="day" data-day="${d.d}" aria-pressed="${d.d === day}">${esc(d.t)}</button>`).join('')}</div></div><p class="od-e" role="alert"></p><footer data-r><button type="button" class="ns-l k b" data-od="go" data-activation="write"><span></span></button></footer>`, closed() { cart = all = null; } });
    if (!pop) return true; const el = pop.el, box = $('.od-l', el), say = $('.od-s', el), go = $('[data-od=go]', el), err = $('.od-e', el);
    /* corrected in place: what one is touching never moves under the hand */
    function paint(grow) { const G = groups(), t = document.createElement('div'); t.className = box.className; t.innerHTML = list(G); S.morph(box, t); say.textContent = total(G); err.textContent = ''; go.disabled = !G.length; $('span', go).textContent = w(G.length > 1 ? 'go' : 'go1', { n: G.length }); if (grow) pop.grow(); }
    const put = (id, q) => { const had = cart.has(id); if (q > 0) cart.set(id, q); else cart.delete(id); paint(had !== cart.has(id)); };
    const find = () => { const q = flat($('[data-od-find]', el).value.trim()), m = $('.od-m', el), L = q ? [...all.values()].filter((a) => !cart.has(a.id) && (flat(nm(a.name)).includes(q) || flat(a.name).includes(q) || flat(a.supplier || '').includes(q))).slice(0, 5) : []; m.innerHTML = q && !L.length ? `<p>${w('nil')}</p>` : L.map((a) => `<button type="button" data-od="add" data-id="${esc(a.id)}">${face(a.it)}<span><b>${esc(nm(a.name))}</b><small>${esc([dot(nm(a.supplier || '')), small(a.left <= 0 ? w('none') : w('left', { q: at(qty(a.left, a.unit)) }), a.supplier)].filter(Boolean).join(S.CM))}</small></span>${PLUS}</button>`).join(''); pop.grow(); };
    paint(); if (!pics) document.addEventListener('kiwi-stock-pics', () => { if (cart && el.isConnected) paint(); }, { once: true });
    el.addEventListener('input', (e) => { const i = e.target; if (i.matches('[data-od-find]')) return find(); if (i.dataset.odQ && typed(i.value)) { cart.set(i.dataset.odQ, typed(i.value)); const v = i.value; paint(); if (document.activeElement === i) i.value = v; } else if (i.matches('[data-od-who]')) err.textContent = ''; });
    el.addEventListener('change', (e) => { const i = e.target; if (i.dataset.odQ && !typed(i.value)) put(i.dataset.odQ, 0); });
    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-od]'); if (!b) return; const k = b.dataset.od, id = b.dataset.id;
      if (k === 'less' || k === 'more') { const q = cart.get(id) || 0; put(id, k === 'more' ? Math.floor(q + 1) : Math.max(0, Math.ceil(q - 1))); }
      else if (k === 'add') { cart.set(id, all.get(id).want || 1); const i = $('[data-od-find]', el); i.value = ''; $('.od-m', el).innerHTML = ''; paint(true); i.focus({ preventScroll: true }); }
      else if (k === 'day') { day = b.dataset.day; $$('[data-od=day]', el).forEach((x) => x.setAttribute('aria-pressed', x === b)); }
      else if (k === 'go') {
        const G = groups(), who = $('[data-od-who]', el), lost = G.some((g) => !g.k) && !(who && who.value.trim()); if (lost) { err.textContent = w('need'); if (who) who.focus(); pop.grow(); return; }
        let n = 0; G.forEach((g) => { try { if (D.order(g.k || who.value.trim(), day, g.V.map((x) => ({ id: x.a.id, qty: x.q, photo: keyOf(x.a.it) })))) { n += 1; g.V.forEach((x) => cart.delete(x.a.id)); } } catch (_) { /* said just below: what could not be written stays in the window */ } });
        if (n < G.length) { paint(true); err.textContent = w('bad'); return; }
        pop.close(() => { window.Kiwi.toast(w(n > 1 ? 'ok' : 'ok1', { n }), { type: 'success', desc: w(n > 1 ? 'okS' : 'okS1') }); if (done) done(n); });
      }
    });
    return true;
  }
  document.addEventListener('kiwi:order', (e) => { if (root.hasAttribute('data-sky')) e.detail.taken = open(e.detail); });
})();
