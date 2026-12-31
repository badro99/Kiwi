/* Stock · « Nouvelle commande » d'un restaurant, et ce que l'on doit à la réception.
 *
 * 24 déc. 2026. Le bouton ouvrait une grille à remplir à la main (référence, désignation, unité…)
 * sans rapport avec les articles du commerce : la réception créait une ligne « TOM » à côté de
 * « Tomate », et la commande ne revenait jamais dans l'onglet. Ici on touche + sur ses propres
 * articles ; la commande rejoint celles de la caisse (document `procurement`), donc les mêmes
 * boutons : WhatsApp, PDF, reçue, le reste, annuler.
 *
 * À la réception, le patron dit s'il paiera plus tard. Si oui, la somme entre dans « Ce que je
 * dois » par sa propre session (/api/suppliers/entry) : le document, lui, n'écrit jamais dans le
 * grand livre (functions/api/_suppliers.js). */
window.KiwiStockInternal.install('orders', (S) => {
  'use strict';
  const { closeTopModal, currentStockFor, esc, fmtDateShort, fmtMad, fmtUnit, getInv, getSup, isRetailStock, lang, rerenderTabBody, stMerchantSlug, stShowReal, stockBusinessDateDate, t, topBackdrop, wireDismiss } = S;

  const COPY = {
    fr: {
      title: 'Nouvelle commande', sub: 'Touchez + sur ce qu’il vous faut. Vous l’envoyez ensuite sur WhatsApp ou en PDF.',
      sup: 'Fournisseur', supPh: 'Nom du fournisseur', tel: 'Son numéro WhatsApp', telPh: '06 12 34 56 78', when: 'Livraison souhaitée', optional: 'facultatif', find: 'Chercher un article',
      left: (q) => 'Reste ' + q, target: (q) => 'niveau visé ' + q, low: 'Bas', out: 'Épuisé', fill: 'Proposer les quantités',
      price: (u) => 'Prix pour 1 ' + u, less: 'Moins', more: 'Plus', none: 'Aucun article ne correspond.', missing: 'Il manque un article ? Ajoutez-le d’abord avec « Nouvel article ».',
      empty: 'Ajoutez d’abord vos articles dans « Articles & stock ».', total: 'Total', count: (n) => n > 1 ? n + ' articles' : n + ' article', save: 'Créer la commande',
      saved: (n) => 'Commande ' + n + ' créée', savedD: 'Il reste à l’envoyer : WhatsApp ou PDF, juste ici.', savedNoTel: 'Il reste à l’envoyer : le PDF est juste ici.', needSup: 'Indiquez le fournisseur.', needItem: 'Choisissez au moins un article.',
      failed: 'La commande n’a pas pu être créée. Réessayez.', pay: 'Paiement', later: 'Je paierai plus tard', paid: 'Déjà payé',
      owes: (m, s) => m + ' ajoutés à ce que vous devez à ' + s, oweFail: (s) => 'La somme n’a pas pu être ajoutée à ce que vous devez à ' + s, retry: 'Réessayer', receipt: (n) => 'Réception ' + n,
      dayT: 'Livraisons attendues', dayNone: 'Rien n’est attendu ce jour-là.', dayNew: 'Commander pour ce jour', get: 'Marquer reçue', send: 'L’envoyer', late: (d) => 'En retard, attendue le ' + d, unsent: 'pas encore envoyée',
    },
    en: {
      title: 'New order', sub: 'Tap + on what you need. You then send it on WhatsApp or as a PDF.',
      sup: 'Supplier', supPh: 'Supplier name', tel: 'Their WhatsApp number', telPh: '06 12 34 56 78', when: 'Delivery wanted', optional: 'optional', find: 'Find an item',
      left: (q) => q + ' left', target: (q) => 'target ' + q, low: 'Low', out: 'Out', fill: 'Suggest quantities',
      price: (u) => 'Price for 1 ' + u, less: 'Less', more: 'More', none: 'No item matches.', missing: 'Item missing? Add it first with “New item”.',
      empty: 'Add your items first, in “Items & stock”.', total: 'Total', count: (n) => n > 1 ? n + ' items' : n + ' item', save: 'Create the order',
      saved: (n) => 'Order ' + n + ' created', savedD: 'Now send it: WhatsApp or PDF, right here.', savedNoTel: 'Now send it: the PDF is right here.', needSup: 'Enter the supplier.', needItem: 'Choose at least one item.',
      failed: 'The order could not be created. Try again.', pay: 'Payment', later: 'I will pay later', paid: 'Already paid',
      owes: (m, s) => m + ' added to what you owe ' + s, oweFail: (s) => 'The amount could not be added to what you owe ' + s, retry: 'Try again', receipt: (n) => 'Receipt ' + n,
      dayT: 'Expected deliveries', dayNone: 'Nothing is expected that day.', dayNew: 'Order for this day', get: 'Mark as received', send: 'Send it', late: (d) => 'Late, expected on ' + d, unsent: 'not sent yet',
    },
    ar: {
      title: 'طلبية جديدة', sub: 'اضغط + على ما تحتاجه، ثم أرسل الطلبية عبر واتساب أو ملف PDF.',
      sup: 'المورّد', supPh: 'اسم المورّد', tel: 'رقم واتساب المورّد', telPh: '06 12 34 56 78', when: 'تاريخ التسليم المطلوب', optional: 'اختياري', find: 'ابحث عن مادة',
      left: (q) => 'المتبقي ' + q, target: (q) => 'المستوى المطلوب ' + q, low: 'منخفض', out: 'نفد', fill: 'اقتراح الكميات',
      price: (u) => 'ثمن 1 ' + u, less: 'أقل', more: 'أكثر', none: 'لا توجد مادة بهذا الاسم.', missing: 'تنقص مادة؟ أضفها أولًا من « مادة جديدة ».',
      empty: 'أضف موادك أولًا في « المواد والمخزون ».', total: 'المجموع', count: (n) => (n === 1 ? 'مادة واحدة' : n === 2 ? 'مادتان' : n < 11 ? n + ' مواد' : n + ' مادة'), save: 'إنشاء الطلبية',
      saved: (n) => 'أُنشئت الطلبية ' + n, savedD: 'بقي إرسالها: واتساب أو PDF، من هنا.', savedNoTel: 'بقي إرسالها: ملف PDF من هنا.', needSup: 'اكتب اسم المورّد.', needItem: 'اختر مادة واحدة على الأقل.',
      failed: 'تعذّر إنشاء الطلبية. أعد المحاولة.', pay: 'الأداء', later: 'سأدفع لاحقًا', paid: 'مدفوعة',
      owes: (m, s) => 'أُضيف ' + m + ' إلى ما عليك لـ ' + s, oweFail: (s) => 'تعذّرت إضافة المبلغ إلى ما عليك لـ ' + s, retry: 'إعادة المحاولة', receipt: (n) => 'استلام ' + n,
      dayT: 'التسليمات المنتظرة', dayNone: 'لا شيء منتظر في هذا اليوم.', dayNew: 'اطلب لهذا اليوم', get: 'تم الاستلام', send: 'أرسلها', late: (d) => 'متأخرة، كانت منتظرة يوم ' + d, unsent: 'لم تُرسل بعد',
    },
  };
  const L = () => COPY[lang()] || COPY.fr;
  const P = () => window.KiwiProcurement;
  const fold = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/œ/g, 'oe').trim();
  const num = (v) => { const n = parseFloat(String(v == null ? '' : v).replace(/[\s  ]/g, '').replace(',', '.')); return Number.isFinite(n) && n > 0 ? Math.round(n * 1000) / 1000 : 0; };
  const shown = (n) => String(Math.round((+n || 0) * 1000) / 1000).replace('.', lang() === 'en' ? '.' : ',');

  /* « Bas » veut dire sous le minimum, comme les alertes du stock et le point du matin.
     L'unité dans laquelle on commande vient de la fiche du fournisseur (« 1 caisse = 6 L ») ; le stock, lui, se compte en unités. */
  function article(it) {
    const cards = (Array.isArray(it.suppliers) ? it.suppliers : []).filter(Boolean).slice().sort((a, b) => (+a.rank || 99) - (+b.rank || 99));
    const usual = String(it.supplier || '').split(' · ')[0], card = cards.find((c) => usual && fold(c.supplierName) === fold(usual)) || cards[0] || null;
    const unit = it.unit || 'unité', pu = (card && card.purchaseUnit) || unit, factor = card && +card.factor > 0 ? +card.factor : 1;
    const left = currentStockFor(it), par = +it.parLevel || 0, min = +it.reorderLevel || 0, cost = +it.costPerUnit || 0;
    return {
      id: String(it.id), name: it.name, unit, pu, factor, pack: factor !== 1 ? `${pu} (${fmtUnit(factor, unit)})` : pu, left, par,
      level: left <= 0 ? 'out' : min > 0 && left < min ? 'low' : 'ok', want: Math.max(0, Math.ceil(Math.round((Math.max(par, min) - Math.max(0, left)) / factor * 1000) / 1000)),
      price: Math.round(cost * factor * 100) / 100, supplier: (card && card.supplierName) || usual, photoKey: it.photoKey || '', photo: '',
    };
  }

  /* La fiche qui porte ce nom, et le numéro que Kiwi lui connaît déjà. */
  function known(name) {
    const row = (P().doc().suppliers || []).find((s) => s && fold(s.name) === fold(name)) || null, card = getSup().find((s) => fold(s.name) === fold(name)) || null;
    return { row, card, phone: (card && card.contact) || (row && row.phone) || '' };
  }
  function supplierId(name, phone) {
    const k = known(name);
    if (k.row) { if (phone && !k.phone) P().updateSupplier(k.row.id, { phone }); return k.row.id; }
    const row = P().addSupplier({ id: (k.card && k.card.id) || undefined, name, phone: k.phone || phone });
    return row ? row.id : '';
  }
  function write(name, phone, expectedDate, lines, note) {
    const id = supplierId(name, phone); let row = null;
    if (!id) return null;
    P().store.update((d) => {
      const now = Date.now(); d.seq = (+d.seq || 0) + 1;
      row = { id: 'po-' + now.toString(36) + '-' + String(d.seq).padStart(3, '0'), number: 'BC-' + String(d.seq).padStart(5, '0'), status: 'draft', currency: 'MAD', origin: 'dashboard', by: '',
        supplierId: id, expectedDate, note: String(note || '').slice(0, 300), lines, createdAt: now, updatedAt: now };
      if (!Array.isArray(d.orders)) d.orders = [];
      d.orders.unshift(row); return d;
    });
    return row;
  }

  /* La commande rapide d'une alerte (un article, un fournisseur) rejoint le même onglet que les autres. */
  const quick = (it, supplier, qty, note) => write(supplier.name, supplier.contact || '', '', [{ itemId: String(it.id), name: it.name, qty, unit: it.unit, packText: it.unit, factor: 1, stockUnit: it.unit, unitCost: +it.costPerUnit || 0, photo: '', receivedQty: 0 }], note);

  const lineOf = (a, q, price, agreed) => ({ itemId: a.id, name: a.name, qty: q, unit: a.pu, packText: a.pack, factor: a.factor, stockUnit: a.unit, unitCost: price, ...(agreed ? { priceAgreed: true } : {}), photo: a.photo, receivedQty: 0 });
  /* Une commande préparée ailleurs que dans cette fenêtre (assets/sky/order.js) : les mêmes lignes, la même fiche fournisseur. */
  function make(name, date, picks) {
    const shelf = new Map(getInv().map((it) => [String(it.id), it]));
    const lines = picks.filter((p) => shelf.has(String(p.id)) && num(p.qty) > 0).map((p) => { const a = article(shelf.get(String(p.id))); a.photo = p.photo || ''; return lineOf(a, num(p.qty), a.price); });
    return name && lines.length ? write(name, '', date || '', lines) : null;
  }

  function open(date) {
    const T = L(), all = getInv().map(article), cart = new Map(), prices = new Map();
    if (!all.length) { window.Kiwi.toast(T.empty, { type: 'info' }); return; }
    /* Le ciel a sa propre fenêtre de commande (assets/sky/order.js), avec le même jour déjà choisi. */
    const sky = { day: typeof date === 'string' ? date : '', done: rerenderTabBody }; document.dispatchEvent(new CustomEvent('kiwi:order', { detail: sky })); if (sky.taken) return;
    const rank = { out: 0, low: 1, ok: 2 };
    all.sort((a, b) => rank[a.level] - rank[b.level] || a.name.localeCompare(b.name, 'fr'));
    const names = Array.from(new Set(getSup().map((s) => s.name).concat(all.map((a) => a.supplier)).filter(Boolean)));
    /* Ce qu'il faut pour remonter au niveau visé : les articles du fournisseur choisi, sinon ceux qui sont bas. */
    const needs = (name) => {
      const under = all.filter((a) => a.want > 0), his = name ? under.filter((a) => fold(a.supplier) === fold(name)) : [], low = under.filter((a) => a.level !== 'ok');
      return his.length ? his : low.length ? low : under;
    };
    const priceOf = (a) => (prices.has(a.id) ? prices.get(a.id) : a.price);
    const badge = (a) => (a.level === 'ok' ? '' : ` <span class="st-or-lv ${a.level}">${esc(a.level === 'out' ? T.out : T.low)}</span>`);
    const facts = (a) => [T.left(fmtUnit(Math.max(0, a.left), a.unit)), a.par > 0 ? T.target(fmtUnit(a.par, a.unit)) : '', a.factor !== 1 ? a.pack : ''].filter(Boolean).join(' · ');
    const row = (a) => `<div class="st-or" data-or-row="${esc(a.id)}" data-or-find="${esc(fold(a.name))}">
        <span class="st-or-pic" data-or-pic>${window.KiwiCatalogUI.ic('inventory_2')}</span>
        <div class="st-or-t"><b>${esc(a.name)}${badge(a)}</b><small>${esc(facts(a))}</small></div>
        <div class="st-lf-qty"><button type="button" class="st-lf-step" data-or-step="-1" aria-label="${esc(T.less)} · ${esc(a.name)}">−</button>
          <input class="st-mb-input" type="text" inputmode="decimal" value="0" data-or-qty aria-label="${esc(a.name)} · ${esc(a.pu)}"><button type="button" class="st-lf-step" data-or-step="1" aria-label="${esc(T.more)} · ${esc(a.name)}">+</button></div>
        <label class="st-or-p" data-or-cost hidden><span>${esc(T.price(a.pu))}</span><input class="st-mb-input" type="text" inputmode="decimal" value="${a.price > 0 ? esc(shown(a.price)) : ''}" placeholder="0" data-or-price><b data-or-sum></b></label>
      </div>`;
    const m = window.Kiwi.modal({
      title: T.title, desc: esc(T.sub), width: 680,
      body: `<div class="st-mb-row st-or-top">
          <label class="st-mb-field st-lf-f"><span class="st-mb-label">${esc(T.sup)}</span><input class="st-mb-input" list="st-or-sups" maxlength="120" placeholder="${esc(T.supPh)}" autocomplete="off" data-or-sup><datalist id="st-or-sups">${names.map((n) => `<option value="${esc(n)}"></option>`).join('')}</datalist></label>
          <label class="st-mb-field st-lf-f"><span class="st-mb-label">${esc(T.when)} <i>· ${esc(T.optional)}</i></span><input class="st-mb-input" type="date" value="${esc(typeof date === 'string' ? date : '')}" data-or-date></label>
        </div>
        <label class="st-mb-field st-lf-f st-or-tel" data-or-tel hidden><span class="st-mb-label">${esc(T.tel)} <i>· ${esc(T.optional)}</i></span><input class="st-mb-input" type="tel" inputmode="tel" dir="ltr" maxlength="24" placeholder="${esc(T.telPh)}" autocomplete="off" data-or-phone></label>
        <div class="st-or-bar"><input class="st-mb-input st-lf-find" type="search" placeholder="${esc(T.find)}" aria-label="${esc(T.find)}" data-or-search>${needs('').length ? `<button type="button" class="st-btn" data-or-fill>${esc(T.fill)}</button>` : ''}</div>
        <div class="st-lf-list st-or-list">${all.map(row).join('')}<p class="st-lf-none" data-or-none hidden>${esc(T.none)}</p></div>
        <p class="st-hint st-or-miss">${esc(T.missing)}</p>`,
      foot: `<div class="st-or-foot"><span>${esc(T.total)} · <span data-or-count>${esc(T.count(0))}</span></span><b data-or-total>${esc(fmtMad(0))}</b></div>
        <button data-activation=write type="button" class="st-btn primary" data-or-save>${esc(T.save)}</button>`,
    });
    const el = (m && m.el) || topBackdrop(); if (!el) return;
    wireDismiss(el); el.classList.add('st-or-win');   /* longue liste : le total et le bouton restent sous les yeux */
    const byId = new Map(all.map((a) => [a.id, a])), rowOf = (id) => Array.from(el.querySelectorAll('[data-or-row]')).find((r) => r.dataset.orRow === id);
    function paint(id, typing) {
      const r = rowOf(id), a = byId.get(id), q = cart.get(id) || 0, input = r.querySelector('[data-or-qty]'), cost = r.querySelector('[data-or-cost]');
      if (!typing) input.value = shown(q);
      r.classList.toggle('is-on', q > 0); cost.hidden = !(q > 0);
      r.querySelector('[data-or-sum]').textContent = fmtMad(q * priceOf(a));
      let sum = 0, n = 0; cart.forEach((v, k) => { if (v > 0) { n += 1; sum += v * priceOf(byId.get(k)); } });
      el.querySelector('[data-or-total]').textContent = fmtMad(sum); el.querySelector('[data-or-count]').textContent = T.count(n);
    }
    const supplier = el.querySelector('[data-or-sup]'), tel = el.querySelector('[data-or-tel]');
    /* Sans numéro, la commande ne part pas sur WhatsApp : on le demande ici, pas dans un autre onglet. */
    const askTel = () => { const n = supplier.value.trim(); tel.hidden = !n || !!known(n).phone; };
    S.stockPics().then((K) => all.forEach((a) => {
      const key = K.photoKey({ name: a.name, photoKey: a.photoKey }), box = key && rowOf(a.id).querySelector('[data-or-pic]');
      if (box) { a.photo = key; box.innerHTML = `<img src="${esc(K.src(key))}" alt="" width="40" height="40" loading="lazy">`; }
    })).catch(() => {});
    /* Le fournisseur habituel des articles choisis se propose tout seul, tant que rien n'est écrit. */
    const guess = () => { if (supplier.dataset.typed) return; const c = {}; cart.forEach((q, id) => { const n = q > 0 && byId.get(id).supplier; if (n) c[n] = (c[n] || 0) + 1; }); supplier.value = Object.keys(c).sort((a, b) => c[b] - c[a])[0] || ''; askTel(); };
    const put = (id, q, typing) => { if (q > 0) cart.set(id, q); else cart.delete(id); paint(id, typing); guess(); };
    el.addEventListener('click', (e) => {
      const step = e.target.closest('[data-or-step]');
      if (step) { const id = step.closest('[data-or-row]').dataset.orRow; put(id, Math.max(0, Math.round(((cart.get(id) || 0) + Number(step.dataset.orStep)) * 1000) / 1000)); return; }
      if (e.target.closest('[data-or-fill]')) { needs(supplier.value.trim()).forEach((a) => { if (!cart.get(a.id)) put(a.id, a.want); }); return; }
      if (!e.target.closest('[data-or-save]')) return;
      const name = supplier.value.trim(), lines = [];
      cart.forEach((q, id) => { const a = byId.get(id); lines.push(lineOf(a, q, priceOf(a), prices.get(id) > 0)); });
      if (!lines.length) { window.Kiwi.toast(T.needItem, { type: 'warning' }); return; }
      if (!name) { window.Kiwi.toast(T.needSup, { type: 'warning' }); supplier.focus(); return; }
      let order = null; try { order = write(name, tel.hidden ? '' : el.querySelector('[data-or-phone]').value.trim(), el.querySelector('[data-or-date]').value || '', lines); } catch (_) {}
      if (!order) { window.Kiwi.toast(T.failed, { type: 'warning' }); return; }
      closeTopModal(); rerenderTabBody();
      window.Kiwi.toast(T.saved(order.number), { type: 'success', desc: known(name).phone ? T.savedD : T.savedNoTel });
    });
    el.addEventListener('input', (e) => {
      if (e.target === supplier) { supplier.dataset.typed = supplier.value.trim() ? '1' : ''; askTel(); return; }
      if (e.target.closest('[data-or-search]')) {
        const q = fold(e.target.value); let n = 0;
        el.querySelectorAll('[data-or-row]').forEach((r) => { const on = !q || r.dataset.orFind.includes(q); r.hidden = !on; n += on ? 1 : 0; });
        el.querySelector('[data-or-none]').hidden = n > 0; return;
      }
      const r = e.target.closest('[data-or-row]'); if (!r) return;
      if (e.target.matches('[data-or-price]')) { prices.set(r.dataset.orRow, num(e.target.value)); paint(r.dataset.orRow, true); } else put(r.dataset.orRow, num(e.target.value), true);
    });
    el.addEventListener('focusin', (e) => { if (e.target.matches('[data-or-qty],[data-or-price]')) setTimeout(() => e.target.select(), 0); });
  }

  /* ── Livraisons attendues ── les commandes qui portent une date. La bande « Livraisons à venir » de la
     vue d'ensemble répondait « Aucune livraison » à tout vrai commerce, quoi qu'il fasse (24 déc. 2026). */
  const isoToday = () => stockBusinessDateDate().toISOString().slice(0, 10);
  function deliveries() {
    const d = (P() && P().doc()) || {}, names = new Map((d.suppliers || []).map((s) => [String(s.id), s.name || ''])), today = isoToday();
    const rest = (l) => Math.max(0, (+l.qty || 0) - (+l.receivedQty || 0)) * (+l.unitCost || 0);
    return (d.orders || []).filter((o) => o && ['draft', 'sent', 'partial'].includes(o.status) && /^\d{4}-\d\d-\d\d$/.test(o.expectedDate || ''))
      .map((o) => ({ id: o.id, number: o.number || '', date: o.expectedDate, late: o.expectedDate < today, draft: o.status === 'draft', name: names.get(String(o.supplierId)) || o.number || '', cost: (o.lines || []).reduce((sum, l) => sum + rest(l), 0) }))
      .sort((a, b) => a.date.localeCompare(b.date));
  }
  const onDay = (iso) => deliveries().filter((o) => o.date === iso || (o.late && iso === isoToday()));
  const note = (o) => (o.late ? L().late(fmtDateShort(o.date)) : o.draft ? L().unsent : '');
  function next() {
    const o = deliveries().find((x) => !x.late), today = stockBusinessDateDate();
    if (!o) return { when: t('noDeliveryPlanned'), supplier: t('noDeliveryHint'), cost: null };
    const at = new Date(o.date + 'T12:00:00'), days = Math.round((at - today) / 86400000);
    const names = [t('daySun'), t('dayMon'), t('dayTue'), t('dayWed'), t('dayThu'), t('dayFri'), t('daySat')];
    return { when: days < 1 ? t('today') : days === 1 ? t('ramTomorrow') : days < 7 ? names[at.getDay()] : fmtDateShort(o.date), supplier: o.name + (o.draft ? ` (${L().unsent})` : ''), cost: o.cost };
  }
  function day(iso) {
    const T = L(), rows = onDay(iso);
    const when = new Intl.DateTimeFormat({ en: 'en-GB', ar: 'ar-MA' }[lang()] || 'fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(iso + 'T12:00:00'));
    const line = (o) => `<div class="st-or-day"><div><b>${esc(o.name)}</b><small>${esc([o.number, note(o)].filter(Boolean).join(' · '))}</small></div><b>${esc(fmtMad(o.cost))}</b>
        <button data-activation=write type="button" class="st-btn primary" data-or-act="${o.draft ? 'send' : 'get'}" data-order-id="${esc(o.id)}">${esc(o.draft ? T.send : T.get)}</button></div>`;
    const m = window.Kiwi.modal({ title: T.dayT, desc: esc(when), width: 560,
      body: rows.length ? rows.map(line).join('') : `<p class="st-hint" style="margin:0;">${esc(T.dayNone)}</p>`,
      foot: `<button type="button" class="st-btn" data-dismiss-modal>${esc(t('mItClose'))}</button><button type="button" class="st-btn${rows.length ? '' : ' primary'}" data-or-act="new">${esc(T.dayNew)}</button>` });
    const el = (m && m.el) || topBackdrop(); if (!el) return;
    wireDismiss(el);
    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-or-act]'); if (!b) return;
      const H = window.Kiwi.handlers, what = b.dataset.orAct; closeTopModal();
      if (what === 'new') open(iso); else if (what === 'get') H['stock-po-receive']({ dataset: { orderId: b.dataset.orderId } }); else H['nav-stock'](null, 'orders');
    });
  }

  /* ── À la réception : payé, ou à payer ── */
  const owner = () => document.body.classList.contains('role-owner');   // le palier du code tapé, posé par dashboard.html
  function payChoice(order) {
    if (!order || !order.supplierId || !stShowReal() || !owner()) return '';
    const T = L(), chip = (v, label, on) => `<label class="st-lf-chip"><input type="radio" name="st-or-pay" value="${v}"${on ? ' checked' : ''}><span>${esc(label)}</span></label>`;
    return `<div class="st-mb-field st-lf-f st-or-pay"><span class="st-mb-label">${esc(T.pay)}</span><div class="st-lf-chips">${chip('later', T.later, true)}${chip('paid', T.paid, false)}</div></div>`;
  }
  const payLater = (scope) => { const v = scope && scope.querySelector('[name="st-or-pay"]:checked'); return !!v && v.value === 'later'; };
  async function post(path, body) {
    const r = await fetch(path, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({ merchant: stMerchantSlug() }, body)) });
    const j = await r.json().catch(() => null);
    if (!r.ok || !j || j.error) { const e = new Error((j && j.error) || 'http-' + r.status); e.code = e.message; throw e; }
    return j;
  }
  /* La même clé pour la même réception : réessayer n'ajoute jamais la somme deux fois. */
  async function owe(receipt, supplier) {
    const T = L(), name = (supplier && supplier.name) || '', cents = Math.round((receipt.lines || []).reduce((sum, l) => sum + (+l.qty || 0) * (+l.unitCost || 0), 0) * 100);
    if (!(cents > 0) || !receipt.supplierId) return false;
    const entry = { supplierId: receipt.supplierId, type: 'bill', amountCents: cents, method: 'other', note: T.receipt(receipt.number), idemKey: 'rcv-' + receipt.id };
    try {
      try { await post('/api/suppliers/entry', entry); }
      catch (e) {
        if (e.code !== 'supplier-not-found') throw e;   /* fiche créée à l'instant, pas encore au grand livre */
        await post('/api/suppliers', { action: 'create', id: receipt.supplierId, supplier: { name, phone: (supplier && supplier.phone) || '' } });
        await post('/api/suppliers/entry', entry);
      }
      window.Kiwi.toast(T.owes(fmtMad(cents / 100), name), { type: 'success' });
      return true;
    } catch (_) {
      window.Kiwi.toast(T.oweFail(name), { type: 'warning', duration: 9000, action: { label: T.retry, onClick: () => owe(receipt, supplier) } });
      return false;
    }
  }

  return { open, quick, article, make, onDay, note, next, day, payChoice, payLater, owe, forRestaurant: () => stShowReal() && !isRetailStock() };
});
