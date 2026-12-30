/* Stock alerts. Reads only the listed bridge dependencies and declared browser services. */
window.KiwiStockInternal.install('alerts', (S) => {
  'use strict';
  const { IGNORE_KEY, M86_COPY, TIER_LOW, actualLastDelivery, catLabel, closeTopModal, currentStockFor, currentVenueId, daysOfStock, esc, fmtDateShort, fmtMad, fmtUnit, getInv, isAlertIgnored, isRetailStock, kit, lang, stMarked86, stOverlayRaw, stShowReal, statusOf, t, topBackdrop, wireDismiss, servesDishes, ctUnit } = S;

  function stockConfiguredSupplierName(value) {
    const name = String(value || '').trim();
    if (!name) return '';
    if (/^(?:fournisseur principal|primary supplier|supplier|nosupplier|no supplier|none|null|n\/a|-)$/i.test(name)) return '';
    return name;
  }

  function stockSupplierEvidence(it) {
    const supplier = stockConfiguredSupplierName(it?.supplier);
    if (supplier) return { kind: 'supplier', name: supplier };
    try {
      const lots = it?.id && window.KiwiInventoryConsumption?.deriveLots?.(it.id);
      const lot = (lots || []).find(l => Number(l?.remainingQty) > 0 && Number(l?.rank) < 999);
      if (lot) return { kind: 'lot', name: stockConfiguredSupplierName(lot.supplierName) };
    } catch (_) {}
    return null;
  }

  function stockAlertState(it, stock) {
    const s = Number(stock);
    /* Un article de boutique porte lowAt, la règle de l'Inventaire (son seuil,
       5 à défaut, atteint compris) : les deux pages comptent pareil. */
    const retailAt = Number(it?.lowAt);
    const threshold = retailAt > 0 ? retailAt : Number(it?.reorderLevel);
    const hasThreshold = Number.isFinite(threshold) && threshold > 0;
    const status = !Number.isFinite(s) || s <= 0
      ? 'out'
      : (hasThreshold && (retailAt > 0 ? s <= threshold : s < threshold) ? 'low' : 'ok');
    return {
      status,
      threshold: hasThreshold ? threshold : null,
      supplierEvidence: status === 'low' ? stockSupplierEvidence(it) : null,
    };
  }

  function computeTier1LowAlerts(items) {
    if (!window.KiwiInventoryConsumption?.deriveLots) return [];
    const raw = stOverlayRaw();
    const subMap = new Map((raw.subcategories || []).map(s => [s.id, s]));
    const list = [];
    (items || []).forEach(it => {
      if (!it || !it.id) return;
      if (statusOf(it) === 'out' || statusOf(it) === 'low') return;
      const lots = window.KiwiInventoryConsumption.deriveLots(it.id) || [];
      if (!lots.length) return;
      const r1Lots = lots.filter(l => l.rank === 1 && l.remainingQty > 0);
      // Opening stock is rank 999 and is not a supplier tier. Without a real
      // rank-1 lot/card this path fabricated a "principal vs next lot"
      // alert for every newly-created item.
      const r1Qty = Math.round(r1Lots.reduce((sum, l) => sum + l.remainingQty, 0) * 1000) / 1000;
      const sub = subMap.get(it.id);
      const cards = sub && Array.isArray(sub.suppliers) ? sub.suppliers : [];
      const primaryCard = cards.find(c => c.rank === 1);
      const secondaryCard = cards.find(c => c.rank === 2);
      const secondaryLot = lots.find(l => l.rank > 1 && l.rank < 999 && l.remainingQty > 0);
      const primarySupplier = stockConfiguredSupplierName(primaryCard?.supplierName);
      const hasRankedSupplierLot = r1Lots.some(l => stockConfiguredSupplierName(l.supplierName));
      const secondarySupplier = stockConfiguredSupplierName(secondaryCard?.supplierName);
      if (!primarySupplier && !hasRankedSupplierLot) return;
      
      const threshold = (primaryCard && primaryCard.lowBuffer > 0)
        ? primaryCard.lowBuffer
        : Math.max(1, Math.round(((it.usageThisWeek || 0) / 7) * 3 * 10) / 10);
      
      if (r1Qty <= threshold && (secondaryLot || (secondarySupplier && secondaryCard.defaultPrice > (primaryCard ? primaryCard.defaultPrice : it.costPerUnit)))) {
        list.push(Object.assign({}, it, {
          alertKind: 'tierLow',
          r1Qty: r1Qty,
          t1Threshold: threshold,
          p1Cost: (primaryCard && primaryCard.defaultPrice != null) ? primaryCard.defaultPrice : it.costPerUnit,
          p2Cost: secondaryLot ? secondaryLot.unitCost : (secondaryCard ? secondaryCard.defaultPrice : null),
          p2SupName: secondaryLot ? (secondaryLot.supplierName || t('supSecond')) : (secondaryCard ? secondaryCard.supplierName : t('supSecond')),
        }));
      }
    });
    return list;
  }

  function overviewAlertRows(items) {
    const rows = items || [];
    const out = rows.filter(it => statusOf(it) === 'out');
    const low = rows.filter(it => statusOf(it) === 'low');
    const tierLow = computeTier1LowAlerts(rows);
    /* une boutique : l'article a du stock, une taille n'en a plus */
    const gone = rows.filter(it => (it.gone || []).length && !out.includes(it) && !low.includes(it));
    const alerts = [
      ...rows.filter(it => it.stockSyncFailed && !out.includes(it) && statusOf(it) !== 'low'),
      ...out,
      ...low.filter(it => !isAlertIgnored(it.name)).sort((a, b) => (daysOfStock(a) ?? Number.MAX_SAFE_INTEGER) - (daysOfStock(b) ?? Number.MAX_SAFE_INTEGER)),
      ...tierLow,
      ...gone.map(it => Object.assign({}, it, { alertKind: 'gone' })),
    ].slice(0, 12);
    return { out, low, tierLow, alerts, totalAlertCount: out.length + low.length + tierLow.length };
  }

  /* ── À RÉGLER (1er déc. 2026) ────────────────────────────────────────────
   * Deux choses restaient muettes chez un vrai restaurant. Une fiche technique
   * incomplète (prix manquant, unité qui ne se convertit pas) ne se chiffre pas
   * et ne sort rien du stock : la liste le dit, article par article, avec le
   * bouton qui corrige. Et un mouvement saisi à la caisse sans code
   * responsable (perte, réception, ajustement) est refusé par le serveur et
   * reste sur la tablette : la caisse le rapporte à son battement, le serveur
   * le rend au patron (/api/inventory/movements?view=refused), il le voit ici. */
  const setupAsked = () => { try { return !isRetailStock() && stShowReal(); } catch (_) { return false; } };
  function setupNotices() {
    try { return setupAsked() ? fichesNotice() + tillNotice() : ''; } catch (_) { return ''; }
  }
  /* Le détail, ligne par ligne, dans une seule carte sous les alertes. */
  function setupList() {
    try {
      const rows = setupAsked() ? fichesRows() + tillRows() : '';
      return rows && kit().card(t('todoT'), '', rows);
    } catch (_) { return ''; }
  }
  const SETUP_FIX = {
    fr: { rxT: (n) => (n > 1 ? `${n} fiches techniques incomplètes` : '1 fiche technique incomplète'),
      rxB: 'Ces fiches ne se chiffrent pas : le coût matière du plat reste inconnu. Corrigez ce qui manque ci-dessous.',
      price: 'prix manquant', unit: (a, b) => `unité incompatible : recette ${a}, stock ${b}`, qty: 'quantité manquante',
      unlinked: 'aucun article du stock', prep: 'préparation introuvable', 'prep-cost': 'préparation incomplète',
      fixItem: (n) => `Corriger ${n}`, openMenu: 'Ouvrir les fiches', more: (n) => `et ${n} autre(s)`, prepTag: 'Préparation',
      tillT: (n) => (n > 1 ? `${n} mouvements de caisse non pris en compte` : '1 mouvement de caisse non pris en compte'),
      tillB: 'Saisis à la caisse sans code responsable, le serveur les a refusés : le stock central ne les compte pas. Faites-les valider à la caisse par un code responsable.',
      reasons: { loss: 'Perte', expiry: 'Périmé', receipt: 'Réception', count: 'Comptage', gift: 'Offert', 'staff-meal': 'Repas équipe', manual: 'Ajustement', return: 'Retour', 'supplier-return': 'Retour fournisseur' },
      whys: { 'reason-forbidden': 'code responsable requis', 'id-conflict': 'déjà enregistré autrement' } },
    en: { rxT: (n) => (n > 1 ? `${n} incomplete recipe sheets` : '1 incomplete recipe sheet'),
      rxB: 'These sheets cannot be costed: the dish food cost stays unknown. Fix what is missing below.',
      price: 'missing price', unit: (a, b) => `incompatible unit: recipe ${a}, stock ${b}`, qty: 'missing quantity',
      unlinked: 'no stock item', prep: 'preparation not found', 'prep-cost': 'incomplete preparation',
      fixItem: (n) => `Fix ${n}`, openMenu: 'Open the sheets', more: (n) => `and ${n} more`, prepTag: 'Preparation',
      tillT: (n) => (n > 1 ? `${n} till movements not counted` : '1 till movement not counted'),
      tillB: 'Entered at the till without a manager code, the server refused them: central stock does not count them. Have them approved at the till with a manager code.',
      reasons: { loss: 'Loss', expiry: 'Expired', receipt: 'Receipt', count: 'Count', gift: 'Gift', 'staff-meal': 'Staff meal', manual: 'Adjustment', return: 'Return', 'supplier-return': 'Supplier return' },
      whys: { 'reason-forbidden': 'manager code required', 'id-conflict': 'already recorded differently' } },
    ar: { rxT: (n) => (n > 1 ? `${n} بطاقات تقنية غير مكتملة` : 'بطاقة تقنية واحدة غير مكتملة'),
      rxB: 'لا يمكن حساب تكلفة هذه البطاقات: تبقى تكلفة مواد الطبق مجهولة. أكمل ما ينقص أدناه.',
      price: 'السعر ناقص', unit: (a, b) => `وحدة غير متوافقة: الوصفة ${a}، المخزون ${b}`, qty: 'الكمية ناقصة',
      unlinked: 'لا يوجد صنف في المخزون', prep: 'التحضير غير موجود', 'prep-cost': 'تحضير غير مكتمل',
      fixItem: (n) => `تصحيح ${n}`, openMenu: 'فتح البطاقات', more: (n) => `و${n} أخرى`, prepTag: 'تحضير',
      tillT: (n) => (n > 1 ? `${n} حركات صندوق غير محتسبة` : 'حركة صندوق واحدة غير محتسبة'),
      tillB: 'أُدخلت في الصندوق دون رمز المسؤول فرفضها الخادم: المخزون المركزي لا يحتسبها. اطلب اعتمادها في الصندوق برمز المسؤول.',
      reasons: { loss: 'خسارة', expiry: 'منتهي الصلاحية', receipt: 'استلام', count: 'جرد', gift: 'هدية', 'staff-meal': 'وجبة الفريق', manual: 'تعديل', return: 'إرجاع', 'supplier-return': 'إرجاع للمورد' },
      whys: { 'reason-forbidden': 'رمز المسؤول مطلوب', 'id-conflict': 'مسجل بشكل مختلف' } },
  };
  const fixCopy = () => SETUP_FIX[lang()] || SETUP_FIX.fr;
  function issueText(x, L) {
    if (x.why === 'unit') return L.unit(x.recipeUnit || '·', x.stockUnit || '·');
    return L[x.why] || x.why;
  }
  const notice = (attr, icon, title, body, button) => `<div class="kpg-notice warn" data-zone="notice" ${attr}>${kit().ic(icon)}<div><b>${esc(title)}</b><p>${esc(body)}</p></div>${button || ''}</div>`;
  const moreRow = (n) => (n > 0 ? `<p class="st-foot">${esc(fixCopy().more(n))}</p>` : '');
  function incompleteFiches() {
    try { return window.KiwiRestaurantRecipes?.diagnose?.(currentVenueId()) || []; } catch (_) { return []; }
  }
  function fichesNotice() {
    const list = incompleteFiches();
    if (!list.length) return '';
    const L = fixCopy();
    return notice('data-stock-fiches-incomplete', 'warning', L.rxT(list.length), L.rxB, `<button class="kb sm" type="button" data-action="nav-menu">${esc(L.openMenu)}</button>`);
  }
  function fichesRows() {
    const list = incompleteFiches();
    const L = fixCopy();
    return list.slice(0, 6).map((f) => {
      const items = [...new Map(f.issues.filter((x) => x.stockId && (x.why === 'price' || x.why === 'unit')).map((x) => [x.stockId, x])).values()].slice(0, 2);
      return `<div class="st-line"><div><b>${esc(f.itemName || f.itemId)}${f.kind === 'prep' ? ` ${kit().badge('neutral', L.prepTag)}` : ''}</b>
          <small>${f.issues.map((x) => `${esc(x.name || x.stockName || '·')} : ${esc(issueText(x, L))}`).join(' · ')}</small></div>
          ${items.length ? `<div class="st-acts">${items.map((x) => `<button data-activation=write class="kb sm" type="button" data-action="stock-edit-item" data-item-id="${esc(x.stockId)}">${esc(L.fixItem(x.stockName || x.name))}</button>`).join('')}</div>` : ''}</div>`;
    }).join('') + moreRow(list.length - 6);
  }
  let tillRefused = { slug: '', at: 0, rows: [], busy: false };
  function refreshTillRefused() {
    if (typeof fetch !== 'function') return;
    let slug = '';
    try { slug = window.KiwiCloudDoc?.currentSlug?.() || ''; } catch (_) {}
    if (!slug || tillRefused.busy || (tillRefused.slug === slug && Date.now() - tillRefused.at < 60000)) return;
    tillRefused.busy = true;
    const before = tillRefused.slug === slug ? JSON.stringify(tillRefused.rows) : '[]';
    fetch('/api/inventory/movements?view=refused&merchant=' + encodeURIComponent(slug), { credentials: 'same-origin', cache: 'no-store' })
      .then((r) => (r && r.ok ? r.json() : null)).catch(() => null)
      .then((j) => {
        const rows = j && Array.isArray(j.refused) ? j.refused : [];
        tillRefused = { slug, at: Date.now(), rows, busy: false };
        /* stock.js repeint la page si elle est ouverte (kiwi-stock-refused). */
        if (JSON.stringify(rows) !== before) { try { document.dispatchEvent(new CustomEvent('kiwi-stock-refused')); } catch (_) {} }
      });
  }
  const refusedRows = () => tillRefused.rows.filter((r) => r && r.reason !== 'opening');
  function tillNotice() {
    refreshTillRefused();
    const n = refusedRows().length, L = fixCopy();
    return n ? notice('data-stock-till-refused', 'receipt_long', L.tillT(n), L.tillB) : '';
  }
  function tillRows() {
    const rows = refusedRows();
    const L = fixCopy();
    const names = new Map(getInv().map((it) => [String(it.id), it]));
    return rows.slice(0, 8).map((r) => {
      const it = names.get(String(r.itemId));
      const qty = Number(r.qty) || 0;
      return `<div class="st-line"><div><b>${esc((it && it.name) || r.itemId)}</b>
          <small>${esc([`${L.reasons[r.reason] || r.reason} ${(qty > 0 ? '+' : '') + fmtUnit(qty, (it && it.unit) || '')}`, r.label, L.whys[r.why] || r.why, r.ts ? fmtDateShort(new Date(+r.ts).toISOString()) : ''].filter(Boolean).join(' · '))}</small></div></div>`;
    }).join('') + moreRow(rows.length - 8);
  }

  function ignoredAlerts() {
    try {
      const raw = JSON.parse(localStorage.getItem(IGNORE_KEY()) || '{}');
      const now = Date.now(), live = {};
      Object.keys(raw).forEach((k) => { if (+raw[k] > now) live[k] = +raw[k]; });
      return live;
    } catch (_) { return {}; }
  }

  function ignoreAlert(name) {
    const live = ignoredAlerts();
    live[String(name || '')] = Date.now() + 24 * 3600000;
    try { localStorage.setItem(IGNORE_KEY(), JSON.stringify(live)); } catch (_) {}
  }

  function openMark86(ingredientName) {
    const L = M86_COPY[lang()] || M86_COPY.fr;
    const vid = currentVenueId();
    const inv = getInv().find((x) => x.name === ingredientName);
    const dishes = (window.KiwiMenuStore?.items?.(vid) || []).filter((d) => d && d.id && !d.archived && !d.formulaOnly && d.avail !== false);
    if (!dishes.length) { window.Kiwi.toast(L.none, { type: 'info', desc: L.noneDesc }); return; }
    const norm = (v) => String(v || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
    const target = norm(ingredientName);
    const uses = new Set();
    (window.KiwiRestaurantRecipes?.all?.(vid) || []).forEach((r) => {
      if ((r.ingredients || []).some((ing) => (inv && ing.stockId && String(ing.stockId) === String(inv.id)) || (target && norm(ing.name) === target))) uses.add(String(r.itemId));
    });
    const sorted = dishes.slice().sort((a, b) => (uses.has(String(b.id)) - uses.has(String(a.id))) || String(a.name).localeCompare(String(b.name)));
    const m = window.Kiwi.modal({
      title: L.title(ingredientName), width: 520,
      body: `<p style="margin:0 0 12px; font-size:13px; color:var(--n-500); line-height:1.5;">${esc(L.intro)}</p>
        <div style="display:grid; gap:6px; max-height:52vh; overflow:auto;">${sorted.map((d) => `
          <label style="display:flex; align-items:center; gap:10px; padding:9px 12px; border:1px solid var(--n-200); border-radius:10px; cursor:pointer;">
            <input type="checkbox" data-m86-dish="${esc(d.id)}" ${uses.has(String(d.id)) ? 'checked' : ''} />
            <span style="flex:1; font-size:13.5px;">${esc(d.name || d.id)}</span>
            ${uses.has(String(d.id)) ? `<span style="font-size:11px; color:var(--n-500);">${esc(L.fromRecipe)}</span>` : ''}
          </label>`).join('')}</div>`,
      foot: `<button class="st-btn" data-dismiss-modal>${esc(L.cancel)}</button><button class="st-btn primary" data-m86-apply>${esc(L.apply)}</button>`,
    });
    requestAnimationFrame(() => {
      const scope = m?.el || topBackdrop();
      wireDismiss(scope);
      scope?.querySelector('[data-m86-apply]')?.addEventListener('click', async (e) => {
        const ids = [...scope.querySelectorAll('[data-m86-dish]:checked')].map((x) => x.dataset.m86Dish);
        if (!ids.length) { window.Kiwi.toast(L.pick, { type: 'info' }); return; }
        let slug = '';
        try { slug = window.KiwiCloudDoc?.currentSlug?.() || ''; } catch (_) {}
        const real = !!(window.KiwiEnv?.isReal?.() || window.KiwiVenue?.isCustom?.());
        if (!slug || !real) { stMarked86.add(ingredientName); closeTopModal(); window.Kiwi.toast(L.done(ids.length), { type: 'info', desc: L.demo }); return; }
        e.currentTarget.disabled = true;
        const results = await Promise.all(ids.map((itemId) => fetch('/api/menu/availability', {
          method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ merchant: slug, itemId, available: false }),
        }).then((r) => r.json().then((j) => !!(r.ok && j && j.ok)), () => false).catch(() => false)));
        const ok = results.filter(Boolean).length, ko = results.length - ok;
        closeTopModal();
        if (ok) {
          stMarked86.add(ingredientName);
          try { document.dispatchEvent(new CustomEvent('kiwi-menu-availability', { detail: { itemIds: ids, available: false } })); } catch (_) {}
        }
        if (!ok) window.Kiwi.toast(L.fail, { type: 'warning', desc: L.failDesc });
        else if (ko) window.Kiwi.toast(L.partial(ok, ko), { type: 'warning', desc: L.failDesc });
        else window.Kiwi.toast(L.done(ok), { type: 'success', desc: L.doneDesc });
      });
    });
  }

  /* Une alerte est une ligne : article et statut, ce qu'il faut savoir, puis ses deux gestes. */
  const alertLine = (it, tone, label, facts, acts) => `<div class="st-line st-alert">
        <div><b>${esc(it.name)} ${kit().badge(tone, label)}</b><small>${[esc(catLabel(it.category)), ...facts].filter(Boolean).join(' · ')}</small></div>
        <div class="st-acts">${acts}</div></div>`;

  function renderAlertCard(it) {
    const act = (action, label, data, write) => `<button${write ? ' data-activation=write' : ''} class="kb sm" type="button" data-action="${action}" ${data}>${esc(label)}</button>`;
    const byId = `data-item-id="${esc(it.id)}"`, byName = `data-item-name="${esc(it.name)}"`;
    if (it.alertKind === 'tierLow') {
      const priceDiff = it.p2Cost != null ? (it.p2Cost - it.p1Cost) : null;
      const L = TIER_LOW[lang()] || TIER_LOW.fr;
      return alertLine(it, 'warn', L.status(fmtUnit(it.r1Qty, it.unit)), [
        `${esc(L.main)} : ${esc(fmtMad(it.p1Cost))}/${esc(ctUnit(it.unit))}`,
        it.p2Cost != null ? `${esc(L.next)} : ${esc(it.p2SupName)} (${esc(fmtMad(it.p2Cost))}/${esc(ctUnit(it.unit))}${priceDiff > 0 ? ` +${esc(fmtMad(priceDiff))}` : ''})` : '',
        `${esc(L.buffer)} : ${esc(fmtUnit(it.t1Threshold, it.unit))} (${esc(L.basis)})`, esc(L.trans),
      ], act('stock-reorder', L.order, byId, true));
    }
    const spent = (it.gone || []).length ? esc(t('goneIn', it.gone.slice(0, 4).join(', '), it.gone.length - 4)) : '';
    if (it.alertKind === 'gone') return alertLine(it, 'warn', t('goneN', it.gone.length), [spent], act('stock-reorder', t('btnReorder'), byId, true));
    const st = statusOf(it);
    const isOut = st === 'out';
    const days = isOut ? 0 : daysOfStock(it);
    const cur = currentStockFor(it);
    /* Une rupture se dit par ce qu'elle bloque, pas par un chiffre inventé :
     * l'ancien « manque à gagner » multipliait le coût d'achat par 3,2, une
     * marge supposée. On nomme les plats dont la fiche technique utilise
     * l'article, et la consommation réelle de la semaine quand elle existe. */
    const blocked = isOut ? dishesUsing(it) : null;
    const dailyUse = +it.usageThisWeek > 0 ? it.usageThisWeek / 7 : 0;
    const state = stockAlertState(it, cur);
    const supplierMeta = state.supplierEvidence
      ? `${esc(t('supplier'))}${lang() === 'fr' ? ' : ' : ': '}${esc(state.supplierEvidence.name || t('lotRecorded'))}`
      : '';
    const deliveryDate = actualLastDelivery(it);
    const deliveryMeta = deliveryDate ? `${esc(t('lastDeliv'))} : ${esc(fmtDateShort(deliveryDate))}` : '';
    const failure = it.stockSyncFailed ? ({ fr: 'Mouvement non synchronisé, stock non confirmé', en: 'Movement not synced, stock unconfirmed', ar: 'الحركة غير متزامنة، المخزون غير مؤكد' }[lang()] || 'Stock non confirmé') : '';
    const lowLabel = days == null ? t('statusLow') : `${t('statusLow')} · ${t('daysLeft', days)}`;
    return alertLine(it, isOut ? 'bad' : 'warn', isOut ? t('statusOut') : lowLabel, [
      esc(failure), isOut ? '' : spent,
      ...(isOut
        ? [blocked == null ? '' : blocked.length ? esc(t('impactBlocks', blocked.length, blocked.slice(0, 3).join(', ') + (blocked.length > 3 ? '…' : ''))) : esc(t('impactNone')), dailyUse ? esc(t('impactUsage', fmtUnit(dailyUse, it.unit))) : '']
        : [`${esc(t('level'))} : ${esc(fmtUnit(cur, it.unit))}`, `${esc(t('par'))} : ${esc(fmtUnit(it.parLevel, it.unit))}`]),
      deliveryMeta, supplierMeta,
    ], isOut
      ? (servesDishes() ? act('stock-mark-86', t('btnMark86'), byName) : '') + act('stock-urgent-order', t('btnUrgentOrder'), byId, true)
      : act('stock-ignore-24h', t('btnIgnore'), byName) + act('stock-reorder', t('btnReorder'), byId, true));
  }

  function dishesUsing(it) {
    try {
      const R = window.KiwiRestaurantRecipes;
      if (!R?.all || !R?.stockFor || !it?.id) return null;
      const recipes = R.all() || [];
      if (!recipes.length) return null; // pas de fiches techniques : rien à affirmer
      const names = [];
      recipes.forEach((r) => {
        if (r.kind === 'prep') return;  // une préparation n'est pas un plat ; ses plats sont trouvés à travers elle
        const uses = R.usesStock ? R.usesStock(r, it.id) : (r.ingredients || []).some((line) => { const s = R.stockFor(line); return s && String(s.id) === String(it.id); });
        if (uses) names.push(r.itemName);
      });
      return [...new Set(names.filter(Boolean))];
    } catch (_) { return null; }
  }

  return { stockConfiguredSupplierName, stockSupplierEvidence, stockAlertState, computeTier1LowAlerts, overviewAlertRows, setupNotices, setupList, ignoredAlerts, ignoreAlert, openMark86, renderAlertCard, dishesUsing };
});
