/* Stock · purchasing. Fonctions privées, installées au premier usage. */
window.KiwiStockInternal.install('purchasing', (S) => {
  'use strict';
  const { PICK_COPY, QO_COPY, STR, allCategories, catLabel, catalogLabel, catalogText, closeTopModal, currentStockFor, esc, fmtDateShort, fmtMad, fmtPct, fmtUnit, getInv, getSup, isRetailStock, itemHistory, kit, lang, render, renderAiCard, rerenderTabBody, retailProcurementDoc, stConfirmedOrders, stDeletedSups, stDemoNote, stOverlayRaw, stOverlayScope, stSaveOverlay, stShowReal, stSupOverrides, svg, t, topBackdrop, wireDismiss, ctUnit } = S;

  function computeRealSupplierPriceChanges() {
    if (!window.KiwiInventory || !window.KiwiInventory.history) return [];
    const raw = stOverlayRaw();
    const subList = Array.isArray(raw.subcategories) ? raw.subcategories : [];
    const changes = [];
    
    subList.forEach(sub => {
      const hist = (window.KiwiInventory.history(sub.id) || []).filter(m => m.reason === 'receipt' && m.unitCost != null);
      if (!hist.length) return;
      
      const bySup = new Map();
      hist.forEach(m => {
        const supName = (m.meta && m.meta.supplierName) || (m.meta && m.meta.supplierId) || t('priceSupplier');
        if (!bySup.has(supName)) bySup.set(supName, []);
        bySup.get(supName).push(m);
      });

      bySup.forEach((mList, supName) => {
        mList.sort((a, b) => (+b.occurredTs || 0) - (+a.occurredTs || 0));
        const latest = mList[0];
        const prev = mList[1] || null;
        if (!prev) return;
        const pLast = latest.unitCost;
        const pPrev = prev.unitCost;
        if (pLast != null && pPrev != null && pLast !== pPrev) {
          const delta = Math.round((pLast - pPrev) * 100) / 100;
          const pct = pPrev > 0 ? Math.round((delta / pPrev) * 1000) / 10 : null;
          
          const impactedRecipes = [];
          try {
            const recipes = window.KiwiRestaurantRecipes?.all?.(stOverlayScope()) || {};
            Object.entries(recipes).forEach(([rId, rec]) => {
              if (!rec || !Array.isArray(rec.ingredients)) return;
              const lines = rec.ingredients.filter(ing => ing.stockId ? String(ing.stockId) === String(sub.id) : ing.name === sub.name);
              if (lines.length) {
                const quantities = lines.map(line => window.KiwiRestaurantUnits?.convert ? window.KiwiRestaurantUnits.convert(+line.qty || 0, line.unit || sub.unit, sub.unit) : (line.unit || sub.unit) === sub.unit ? +line.qty || 0 : null);
                if (quantities.some(q => q == null)) return;
                const portionQty = quantities.reduce((sum, q) => sum + q, 0) / Math.max(1, +rec.portions || +rec.yield || 1);
                const dishCostDelta = Math.round(portionQty * Math.round(delta * 100)) / 100;
                impactedRecipes.push({
                  id: rec.itemId || rId,
                  name: rec.itemName || rec.name || rId,
                  dishCostDelta: dishCostDelta,
                });
              }
            });
          } catch (_) {}

          changes.push({
            subId: sub.id,
            subName: sub.name,
            unit: sub.unit,
            supplierName: supName,
            pLast: pLast,
            pPrev: pPrev,
            delta: delta,
            pct: pct,
            date: latest.occurredTs || Date.now(),
            impactedRecipes: impactedRecipes,
          });
        }
      });
    });

    return changes;
  }

  /* PRIX D'ACHAT SUR 30 JOURS (1er déc. 2026).
   * priceChangeLast30d valait 0 partout : la colonne « Prix 30 j » disait
   * « stable » à tout le monde. On le lit maintenant aux réceptions du
   * registre (coût unitaire en unité de stock) : pour chaque article et chaque
   * fournisseur, le dernier prix reçu dans les 30 jours contre le dernier
   * prix connu avant la fenêtre (à défaut, le premier de la fenêtre). Sans
   * deux prix, on ne sait pas : null, affiché « · », jamais « stable ». */
  const RISE = {
    fr: { t: (n) => (n > 1 ? `Prix en hausse · ${n} articles` : 'Prix en hausse · 1 article'), b: 'Dernier prix reçu comparé au précédent, sur 30 jours. Le coût des plats suit le prix de l’article.', dishes: 'Plats touchés', none: 'aucune fiche technique', per: 'par portion', more: (n) => `et ${n} autre(s)` },
    en: { t: (n) => (n > 1 ? `Rising prices · ${n} items` : 'Rising prices · 1 item'), b: 'Latest price received compared with the previous one, over 30 days. Dish cost follows the item price.', dishes: 'Dishes affected', none: 'no recipe sheet', per: 'per portion', more: (n) => `and ${n} more` },
    ar: { t: (n) => (n > 1 ? `أسعار في ارتفاع · ${n} أصناف` : 'أسعار في ارتفاع · صنف واحد'), b: 'آخر سعر مستلم مقارنة بالسابق خلال 30 يوما. تكلفة الأطباق تتبع سعر الصنف.', dishes: 'الأطباق المتأثرة', none: 'لا توجد بطاقة تقنية', per: 'للحصة', more: (n) => `و${n} أخرى` },
  };
  const riseCopy = () => RISE[lang()] || RISE.fr;
  const supKey = (v) => String(v || '').trim().toLowerCase();
  function priceTrend30d(now) {
    const out = { articles: [], bySupplier: new Map() };
    const L = window.KiwiInventory;
    if (!L || typeof L.between !== 'function') return out;
    now = +now || Date.now();
    const from = now - 30 * 86400000;
    let rows = [];
    try { rows = L.between(0, now + 1) || []; } catch (_) { return out; }
    const groups = new Map();
    rows.forEach((m) => {
      const cost = +m.unitCost;
      if (!m || m.reason !== 'receipt' || !(cost > 0) || !m.itemId) return;
      const sup = (m.meta && (m.meta.supplierName || m.meta.supplierId)) || '';
      const k = m.itemId + '\u0000' + supKey(sup);
      if (!groups.has(k)) groups.set(k, { itemId: String(m.itemId), supplierName: String(sup), list: [] });
      groups.get(k).list.push({ ts: +m.occurredTs || 0, cost });
    });
    const names = new Map(getInv().map((it) => [String(it.id), it]));
    const pcts = new Map();
    groups.forEach((g) => {
      g.list.sort((a, b) => a.ts - b.ts);
      const inside = g.list.filter((x) => x.ts >= from);
      if (!inside.length) return;
      const before = g.list.filter((x) => x.ts < from);
      const ref = before.length ? before[before.length - 1] : inside[0];
      const last = inside[inside.length - 1];
      if (ref === last || !(ref.cost > 0)) return;
      const pct = Math.round(((last.cost - ref.cost) / ref.cost) * 1000) / 10;
      const sk = supKey(g.supplierName);
      if (sk) { if (!pcts.has(sk)) pcts.set(sk, []); pcts.get(sk).push(pct); }
      if (last.cost > ref.cost) {
        const it = names.get(g.itemId);
        out.articles.push({ itemId: g.itemId, name: (it && it.name) || g.itemId, unit: (it && it.unit) || '', supplierName: g.supplierName, before: ref.cost, after: last.cost, pct, at: last.ts });
      }
    });
    pcts.forEach((list, k) => out.bySupplier.set(k, Math.round((list.reduce((a, b) => a + b, 0) / list.length) * 10) / 10));
    out.articles.sort((a, b) => b.pct - a.pct);
    return out;
  }
  function dishesHitBy(itemId, delta) {
    const R = window.KiwiRestaurantRecipes;
    if (!R || typeof R.all !== 'function' || typeof R.usagePerPortion !== 'function') return [];
    const vid = stOverlayScope();
    const hits = [];
    try {
      (R.all(vid) || []).forEach((rec) => {
        if (!rec || rec.kind === 'prep') return;
        const q = +(R.usagePerPortion(rec, vid) || {})[String(itemId)] || 0;
        if (q > 0) hits.push({ name: rec.itemName || rec.name || rec.itemId, delta: Math.round(q * delta * 100) / 100 });
      });
    } catch (_) { return []; }
    return hits.sort((a, b) => b.delta - a.delta);
  }
  function withPriceTrend(list) {
    if (!stShowReal() || isRetailStock()) return list;
    const trend = priceTrend30d();
    return list.map((x) => Object.assign({}, x, { priceChangeLast30d: trend.bySupplier.has(supKey(x.name)) ? trend.bySupplier.get(supKey(x.name)) : null }));
  }
  function renderPriceRises() {
    if (!stShowReal()) return '';
    const rises = priceTrend30d().articles;
    if (!rises.length) return '';
    const L = riseCopy();
    return kit().card(L.t(rises.length), '', `<p class="st-hint">${esc(L.b)}</p>` + rises.slice(0, 8).map((a) => {
      const dishes = dishesHitBy(a.itemId, a.after - a.before);
      const dishText = dishes.length
        ? dishes.slice(0, 4).map((d) => `${esc(d.name)} +${esc(fmtMad(d.delta))}`).join(' · ') + (dishes.length > 4 ? ` ${esc(L.more(dishes.length - 4))}` : '') + ` ${esc(L.per)}`
        : esc(L.none);
      return `<div class="st-line"><div><b>${esc(a.name)} ${kit().badge('warn', `+${fmtPct(a.pct, 1)}`.replace('++', '+'))}</b>
          <small>${esc([a.supplierName, `${fmtMad(a.before)} → ${fmtMad(a.after)}${a.unit ? ' / ' + ctUnit(a.unit) : ''}`].filter(Boolean).join(' · '))}</small>
          <small>${esc(L.dishes)} : ${dishText}</small></div></div>`;
    }).join('') + (rises.length > 8 ? `<p class="st-foot">${esc(L.more(rises.length - 8))}</p>` : ''), 'data-stock-price-rises');
  }

  function renderRealSupplierPriceChanges() {
    const changes = computeRealSupplierPriceChanges();
    return kit().card(t('priceEvolution'), '', !changes.length ? `<p class="st-calm">${kit().ic('check')}<span>${esc(t('priceStableBody'))}</span></p>` : changes.map(ch => {
      const isUp = ch.delta > 0;
      const recipesText = ch.impactedRecipes.length > 0
        ? ` · ${esc(t('priceImpact'))} ${ch.impactedRecipes.length} (${esc(ch.impactedRecipes[0].name)} ${isUp ? '+' : ''}${esc(fmtMad(ch.impactedRecipes[0].dishCostDelta))}/${esc(t('pricePortion'))})`
        : '';
      return `<div class="st-line"><div><b>${esc(ch.supplierName)} : ${esc(t('priceVariation'))} ${esc(ch.subName)} ${kit().badge(isUp ? 'warn' : 'good', ch.pct == null ? t('priceUnavailable') : (isUp ? '+' : '') + fmtPct(ch.pct, 1))}</b>
          <small>${esc(t('priceFrom'))} ${esc(fmtMad(ch.pPrev))} ${esc(t('priceTo'))} ${esc(fmtMad(ch.pLast))} / ${esc(ctUnit(ch.unit))}${recipesText}</small></div></div>`;
    }).join(''));
  }

  /* `bare` : l'onglet « Fiches et prix » du grand livre, sans le classement
     (il a son propre onglet). Sinon, module Fournisseurs coupé : le classement
     d'un commerce se monte ici même (assets/stock/suppliers.js). */
  function renderSuppliers(bare) {
    const sup = withPriceTrend(getSup());
    const totalSpend = sup.reduce((s, x) => s + x.monthlySpend, 0);
    const known = sup.filter((x) => x.priceChangeLast30d != null);
    const knownSpend = known.reduce((s, x) => s + (+x.monthlySpend || 0), 0);
    const weightedPrice = !known.length ? null : knownSpend > 0
      ? known.reduce((s, x) => s + (x.priceChangeLast30d * (+x.monthlySpend || 0)), 0) / knownSpend
      : known.reduce((s, x) => s + x.priceChangeLast30d, 0) / known.length;
    const K = kit();
    const zone = `<div data-zone="content">
        ${!sup.length ? K.empty('local_shipping', catalogText('noSuppliers', 'Aucun fournisseur enregistré.')) : `<section class="kpg-card"><table class="st-table kpg-rows">
          <thead><tr><th>${esc(t('colSupplier'))}</th><th>${esc(t('colSupCat'))}</th><th class="n">${esc(t('colSupSpend'))}</th><th>${esc(t('colSupPrice'))}</th><th>${esc(t('colSupDeliv'))}</th><th>${esc(t('colSupRate'))}</th><th class="n">${esc(t('colActions'))}</th></tr></thead>
          <tbody>${sup.map(renderSupRow).join('')}</tbody>
        </table></section>`}
        ${stShowReal() ? renderPriceRises() + renderRealSupplierPriceChanges() : K.card(t('aiT'), '', renderAiCard(t('aiPriceUpT'), t('aiPriceUpB'), t('aiPriceUpA')))}
        ${isRetailStock() && bare !== true ? '<div class="sr-board" data-sr-board></div>' : ''}
      </div>`;
    return K.figures([
      [t('supStatActive'), String(sup.length), ''],
      [t('supStatSpend'), K.amount(fmtMad(totalSpend)), ''],
      [t('supStatPriceTrend'), weightedPrice == null ? '·' : K.amount(fmtPct(weightedPrice, 1)), '', { warn: weightedPrice > 1 }],
    ]) + zone;
  }

  function supplierDate(at){const n=typeof at==='string'&&/^\d+$/.test(at)?+at:at;const d=new Date(n);return Number.isFinite(d.getTime())?fmtDateShort(d.toISOString()):catalogText('notRecorded','Non enregistrée');}

  function supplierHistory(s){
    const receipts=(window.KiwiProcurement?.doc?.()?.receipts||[]).filter(r=>String(r.supplierId)===String(s.id)).map(r=>({at:r.receivedAt||r.createdAt,reference:r.number||r.id,total:(r.lines||[]).reduce((n,l)=>n+(+l.qty||0)*(+l.unitCost||0),0)}));
    const stamp=at=>{const value=typeof at==='string'&&/^\d+$/.test(at)?+at:at;return new Date(value).getTime()||0;};
    if(receipts.length)return receipts.sort((a,b)=>stamp(b.at)-stamp(a.at));
    // A delivery can have multiple item movements. Count/group its receipt once.
    const groups=new Map();
    getInv().forEach(it=>itemHistory(it).filter(m=>m.reason==='receipt'&&(String(m.meta?.supplierId||'')===String(s.id)||(s.name&&m.meta?.supplierName===s.name))).forEach(m=>{
      const key=m.refId||m.meta?.receiptRef||m.id,at=m.occurredTs||m.createdTs;
      const row=groups.get(key)||{at,reference:m.meta?.externalRef||m.refId||it.name,total:0};
      row.total+=Math.max(0,+m.qty||0)*(+m.unitCost||0);groups.set(key,row);
    }));
    return [...groups.values()].sort((a,b)=>stamp(b.at)-stamp(a.at));
  }

  function renderSupRow(s) {
    const pcl = s.priceChangeLast30d;
    const rateVal = (s.rating != null && !isNaN(s.rating) && s.rating !== '') ? Number(s.rating) : null;
    const last = supplierHistory(s)[0];
    const deliv = [s.paymentTerms, last ? `${t('lastDeliv')} ${supplierDate(last.at)}` : ''].filter(Boolean).join(' · ');
    const act = (action, icon, label, attrs, write) => `<button${write ? ' data-activation=write' : ''} class="kb-icon sm" type="button" data-action="${action}" data-supplier-id="${esc(s.id)}"${attrs || ''} title="${esc(label)}" aria-label="${esc(label)} · ${esc(s.name)}">${kit().ic(icon)}</button>`;
    const who = ` data-name="${esc(s.name)}" data-phone="${esc(s.contact)}"`;
    return `<tr>
        <td><b>${esc(s.name)}</b><small>${esc(s.location)}</small><small dir="ltr">${esc(s.contact)}</small></td>
        <td class="s">${esc(catLabel(s.category))}</td>
        <td class="n k">${esc(fmtMad(s.monthlySpend))}</td>
        <td class="st-sup-price${pcl > 1 ? ' warn' : ''}" data-l="${esc(t('colSupPrice'))}">${esc(pcl == null ? '·' : pcl === 0 ? t('priceStable') : fmtPct(pcl, 1))}${pcl > 5 ? ` ${kit().badge('warn', t('priceUp'))}` : ''}</td>
        <td>${esc(s.deliverySchedule)}<small>${esc(deliv)}</small></td>
        <td class="${rateVal == null ? 'z' : ''}" data-l="${esc(t('colSupRate'))}">${rateVal == null ? '' : `<span title="${esc(t('colSupRate'))}">${esc(fmtUnit(rateVal, '/ 5'))}</span>`}</td>
        <td class="n st-acts">${act('stock-supplier-detail', 'visibility', t('btnDetail'), '', 1)}${act('stock-call-supplier', 'call', t('mSupCall'), who + (s.contact ? '' : ' disabled'))}${act('stock-wa-supplier', 'chat', t('mSupWa'), who)}${act('stock-new-po', 'add', t('mSupOrd'))}${act('stock-edit-supplier', 'edit', t('titleEdit'), '', 1)}${act('stock-delete-supplier', 'delete', t('titleDelete'), '', 1)}</td>
      </tr>`;
  }

  const poTotal = (row) => (row.lines || []).reduce((sum, line) => sum + (+line.qty || 0) * (+line.unitCost || 0), 0);
  const poPile = (title, hint, rows, nameOf) => kit().card(`${title} · ${rows.length}`, '', (hint ? `<p class="st-hint">${esc(hint)}</p>` : '') + rows.map((o) => poCard(o, nameOf(o.supplierId), poTotal(o))).join(''));
  /* La démo qui prête ses livraisons montre aussi les commandes que l'on y prépare, avec leurs vrais gestes. */
  function lentMade() {
    if (!lent()) return { n: 0, html: '' };
    const d = retailProcurementDoc(), names = new Map((d.suppliers || []).map((s) => [String(s.id), s.name])), nameOf = (id) => names.get(String(id)) || t('supplier');
    const rows = (d.orders || []).filter((o) => ['draft', 'sent', 'partial'].includes(o.status)), todo = rows.filter((o) => o.status === 'draft'), gone = rows.filter((o) => o.status !== 'draft');
    return { n: rows.length, html: (todo.length ? poPile(L().todo, L().todoHint, todo, nameOf) : '') + (gone.length ? poPile(L().gone, '', gone, nameOf) : '') };
  }
  function renderOrders() {
    if (stShowReal() || isRetailStock()) { /* un commerce de l'exemple n'achète pas la viande du café : ses commandes sont celles qu'on y passe */
      const d = retailProcurementDoc();
      const suppliers = new Map((d.suppliers || []).map((s) => [String(s.id), s]));
      const total = poTotal;
      const statusLabel = (status) => ({ draft: t('ordDraft'), sent: t('ordSent'), partial: t('stPartial'), received: t('stReceived'), cancelled: t('stCancelled') }[status] || status || '·');
      const active = (d.orders || []).filter((o) => !['received', 'cancelled'].includes(o.status));
      /* Une commande reçue vaut ce qui est arrivé, au prix du bon : 330 dus et « 300 » ici se contredisaient. */
      const arrived = new Map(); (d.receipts || []).forEach((r) => { if (r.orderId) arrived.set(r.orderId, (arrived.get(r.orderId) || 0) + total(r)); });
      const history = [
        ...(d.orders || []).filter((o) => ['received', 'cancelled'].includes(o.status)).map((o) => ({
          id: o.id, at: o.updatedAt || o.createdAt, supplierId: o.supplierId, total: arrived.get(o.id) || total(o), tone: o.status === 'cancelled' ? 'bad' : 'good', status: statusLabel(o.status), number: o.number,
        })),
        ...(d.receipts || []).filter((r) => !r.orderId).map((r) => ({
          id: r.id, at: r.receivedAt || r.createdAt, supplierId: r.supplierId, total: total(r), tone: 'good', status: t('stReceived'), number: r.number,
        })),
      ].sort((a, b) => (+b.at || 0) - (+a.at || 0));
      const nameOf = (id) => suppliers.get(String(id))?.name || t('supplier');
      if (!active.length && !history.length) return `<div data-zone="content">${kit().empty('receipt_long', ...t('ordEmpty').split(' · '))}</div>`;
      /* Deux tas : ce qui attend le patron, puis ce qui est parti et qu'on attend. */
      const byDate = (a, b) => (+b.createdAt || 0) - (+a.createdAt || 0);
      const todo = active.filter((o) => o.status === 'draft').sort(byDate), gone = active.filter((o) => o.status !== 'draft').sort(byDate);
      const pile = (title, hint, rows) => poPile(title, hint, rows, nameOf);
      return `<div data-zone="content">
        ${todo.length ? pile(L().todo, L().todoHint, todo) : ''}
        ${gone.length ? pile(L().gone, '', gone) : ''}
        ${!active.length ? kit().card(t('ordTitle'), '', `<p class="st-calm">${kit().ic('check')}<span>${esc(L().calm)}</span></p>`) : ''}
        ${history.length ? historyCard(history.map((h) => ({ date: fmtDateShort(new Date(h.at || Date.now()).toISOString()), sup: nameOf(h.supplierId), ref: h.number || h.id, total: h.total, status: h.status, tone: h.tone }))) : ''}
      </div>`;
    }
    const made = lentMade();
    return kit().figures([
      [t('ordStatActive'), String(4 + made.n), ''],
      [t('ordStatPending'), kit().amount(fmtMad(lent() ? lent().due() : 12458)), ''],
      [t('ordStatMonth'), lent() ? String(lent().month()) : '47', ''],
    ]) + `<div data-zone="content">
        ${made.html}
        ${kit().card(t('ordTitle'), '', renderActiveOrders())}
        ${renderSuggestedOrder()}
        ${renderHistoryTable()}
      </div>`;
  }

  /* Une vraie commande : qui l'a demandée et quand, ce qu'elle contient (en photos quand la caisse
     les a choisies), puis ce que le patron peut en faire selon où elle en est. */
  const poNum = (n) => String(Math.round((+n || 0) * 1000) / 1000).replace('.', lang() === 'en' ? '.' : ',');
  const poWhen = (at) => { const d = new Date(+at); return at && Number.isFinite(d.getTime()) ? `${fmtDateShort(d.toISOString())} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` : ''; };
  const poPhoto = (l, size) => (/^[a-z0-9_]+$/.test(String(l.photo || '')) ? `<img src="assets/stock-photos/${l.photo}.webp" alt="" width="${size}" height="${size}" loading="lazy" style="object-fit:contain;flex:none;">` : '');
  function poCard(o, supplierName, total) {
    const W = L(), po = poFor({ dataset: { orderId: o.id } }), phone = (po && po.supplier.phone) || '', draft = o.status === 'draft', till = o.origin === 'caisse';
    const b = (action, label, icon, tone) => `<button data-activation=write class="${tone === 'go' ? 'kb primary' : 'kb'} sm" type="button" data-action="${action}" data-order-id="${esc(o.id)}">${icon ? kit().ic(icon) : ''}<span>${esc(label)}</span></button>`;
    const badge = draft ? kit().badge('warn', W.toSend) : o.status === 'partial' ? kit().badge('warn', t('stPartial')) : kit().badge('good', t('ordSent'));
    const who = [o.number || o.id, `${till ? W.askedTill : W.created}${o.by ? ` ${W.by} ${o.by}` : ''}, ${poWhen(o.createdAt)}`, o.expectedDate ? `${W.wanted} ${fmtDateShort(o.expectedDate)}` : ''].filter(Boolean).join(' · ');
    const sent = !draft && o.sentAt ? `${W.sentOn} ${poWhen(o.sentAt)}${o.sentBy ? ` ${W.by} ${o.sentBy}` : ''}${W.via[o.sentVia] ? ` · ${W.via[o.sentVia]}` : ''}` : '';
    const lines = (o.lines || []).map((l) => `<span style="display:inline-flex;align-items:center;gap:8px;padding:4px 12px 4px 6px;border:1px solid var(--n-200);border-radius:12px;font-size:13.5px;">${poPhoto(l, 36)}<span>${esc(String(l.name || l.itemId).replace(/ · /g, ' '))} <b style="font-size:13.5px;">${esc(fmtUnit(l.qty, l.packText || l.unit || ''))}</b>${+l.receivedQty > 0 ? ` · ${esc(W.got)} ${esc(poNum(l.receivedQty))}` : ''}</span></span>`).join('');
    const acts = draft
      ? (phone ? b('stock-po-wa', W.wa, 'chat', 'go') : '') + b('stock-po-sent', W.markSent, 'check', phone ? '' : 'go') + b('stock-po-pdf', 'PDF', 'description') + b('stock-po-edit', W.edit, 'edit') + b('stock-po-cancel', W.cancel, 'close')
      : b('stock-po-receive', o.status === 'partial' ? W.receiveRest : W.receive, 'local_shipping', 'go') + (phone ? b('stock-po-wa', W.again, 'chat') : '') + b('stock-po-pdf', 'PDF', 'description') + (o.status === 'partial' ? b('stock-po-close', W.closeRest, 'check') : b('stock-po-cancel', W.cancel, 'close'));
    const noPhone = draft && !phone && supplierName !== t('supplier') ? `<small>${esc(W.noPhoneYet)}</small>` : '';
    return `<div class="st-line st-order" data-stock-po="${esc(o.id)}">
        <div style="flex:1 1 100%;"><b style="font-size:16px;">${esc(supplierName)} ${badge}</b><small>${esc(who)}</small>${sent ? `<small>${esc(sent)}</small>` : ''}${o.note ? `<small>${esc(W.note)} : ${esc(o.note)}</small>` : ''}${noPhone}</div>
        <div style="display:flex;flex-wrap:wrap;gap:8px;flex:1 1 100%;">${lines}</div>
        <div class="st-acts" style="flex:1 1 100%;justify-content:flex-start;">${acts}<b class="st-amount" style="margin-inline-start:auto;">${esc(fmtMad(total))}</b></div></div>`;
  }

  /* Une commande en cours : qui, quand, combien, où elle en est, puis ses gestes. */
  const orderLine = (o) => `<div class="st-line st-order">
        <div><b>${esc(o.sup)} ${kit().badge(o.tone, o.status)}${o.extra || ''}</b><small>${esc([o.id, o.when].filter(Boolean).join(' · '))}</small><small>${esc(o.items)}</small></div>
        <div class="st-acts"><b class="st-amount">${esc(fmtMad(o.total))}</b>${o.acts}</div></div>`;
  const historyCard = (rows) => kit().card(t('ordHistory'), '', `<table class="st-table kpg-rows">
        <thead><tr><th>${esc(t('colSupplier'))}</th><th>${esc(t('ordDate'))}</th><th>${esc(t('colStatus'))}</th><th class="n">${esc(t('mScanTotal'))}</th></tr></thead>
        <tbody>${rows.map((h) => `<tr><td><b>${esc(h.sup)}</b>${h.ref ? `<small>${esc(h.ref)}</small>` : ''}</td><td class="s">${esc(h.date)}</td><td>${kit().badge(h.tone, h.status)}</td><td class="n k">${esc(fmtMad(h.total))}</td></tr>`).join('')}</tbody></table>`);

  /* la démo du café : ses achats sont ceux de ses dépenses (assets/sky/sample-week.js) */
  const lent = () => { let l = null; if (!stShowReal() && typeof CustomEvent === 'function') document.dispatchEvent(new CustomEvent('kiwi:sample', { bubbles: true, detail: { page: 'stock', take: (x) => { l = x; } } })); return l; };
  function renderActiveOrders() {
    const orders = [
      {
        id: '2843', sup: 'Boucherie Errazi', when: `${t('ramFriday')} 09h`,
        items: 'Viande hachée 12 kg · Agneau épaule 14 kg · Merguez 4 kg',
        total: 3250, status: 'ok', statusLabel: t('stConfirmed'),
        acts: [['btnDetail', 'stock-ord-detail'], ['btnEditOrd', 'stock-ord-edit'], ['btnCancel', 'stock-ord-cancel']],
        urgent: false,
      },
      {
        id: '2844', sup: 'Marché de gros Inezgane', when: `${t('ramFriday')} 06h`,
        items: 'Tomates 20 kg · Oignons 15 kg · Coriandre 30 bottes · Menthe 40 bottes · Persil 25 bottes',
        total: 1840, status: stConfirmedOrders.has('2844') ? 'ok' : 'pending',
        statusLabel: stConfirmedOrders.has('2844') ? t('stConfirmed') : t('stPending'),
        acts: stConfirmedOrders.has('2844')
          ? [['btnDetail', 'stock-ord-detail'], ['btnEditOrd', 'stock-ord-edit']]
          : [['btnConfirm', 'stock-confirm-order'], ['btnEditOrd', 'stock-ord-edit']],
        urgent: false,
      },
      {
        id: '2845', sup: 'Métro Casablanca (récurrente)', when: `${t('ramNextThu')} 14h`,
        items: 'Liste type, 14 articles',
        total: 4620, status: 'rec', statusLabel: t('stRecurring'),
        acts: [['btnEditList', 'stock-ord-edit'], ['btnPause', 'stock-ord-pause']],
        urgent: false,
      },
      {
        id: '2846', sup: 'Marché Central · Port', when: t('ramTodayLate'),
        items: 'Poisson frais sole 6 kg · Crevettes 2 kg',
        total: 1188, status: 'urgent', statusLabel: t('stUrgent'),
        acts: [['btnTrack', 'stock-ord-track'], ['btnContactSup', 'stock-ord-contact']],
        urgent: true,
      },
    ];
    const tones = { ok: 'good', pending: 'warn', rec: 'neutral', urgent: 'bad' };
    return (lent() ? lent().orders(orders) : orders).map(o => orderLine({ ...o, id: t('ramOrder') + o.id, tone: tones[o.status], status: o.statusLabel,
      acts: o.acts.map(a => `<button data-activation=write class="kb sm" type="button" data-action="${a[1]}" data-order-id="${esc(o.id)}">${esc(t(a[0]))}</button>`).join('') })).join('');
  }

  function renderHistoryTable() {
    const hist = lent() ? lent().past().map((h) => ({ ...h, status: t('stReceived'), cls: 'ok' })) : [
      { date: '2026-05-13', sup: 'Boucherie Errazi', total: 3120, status: t('stReceived'), cls: 'ok' },
      { date: '2026-05-13', sup: 'Centrale Danone', total: 1180, status: t('stReceived'), cls: 'ok' },
      { date: '2026-05-12', sup: 'Marché de gros Inezgane', total: 1720, status: t('stReceived'), cls: 'ok' },
      { date: '2026-05-12', sup: 'NABC', total: 2160, status: t('stReceived'), cls: 'ok' },
      { date: '2026-05-10', sup: 'Métro Casablanca', total: 4480, status: t('stReceived'), cls: 'ok' },
      { date: '2026-05-09', sup: 'Minoterie Lazaar', total: 480, status: t('stReceived'), cls: 'ok' },
      { date: '2026-05-08', sup: 'Marché Central · Port', total: 920, status: t('stPartial'), cls: 'warn' },
      { date: '2026-05-07', sup: 'Huileries Sefrioui', total: 1680, status: t('stReceived'), cls: 'ok' },
      { date: '2026-05-06', sup: 'Boucherie Errazi', total: 3540, status: t('stReceived'), cls: 'ok' },
      { date: '2026-05-05', sup: 'Avicole Atlas', total: 480, status: t('stCancelled'), cls: 'bad' },
    ];
    const tones = { ok: 'good', warn: 'warn', bad: 'bad' };
    return historyCard(hist.map(h => ({ ...h, date: fmtDateShort(h.date), tone: tones[h.cls] })));
  }

  function renderSuggestedOrder() {
    const items = [
      { n: 'Viande hachée bœuf', q: '14 kg', c: 1330, sup: 'Boucherie Errazi' },
      { n: 'Agneau épaule', q: '12 kg', c: 2016, sup: 'Boucherie Errazi' },
      { n: 'Merguez', q: '4 kg', c: 312, sup: 'Boucherie Errazi' },
      { n: 'Tomates fraîches', q: '24 kg', c: 192, sup: 'Marché Inezgane' },
      { n: 'Courgettes', q: '12 kg', c: 108, sup: 'Marché Inezgane' },
      { n: 'Menthe fraîche', q: '80 bottes', c: 240, sup: 'Marché Inezgane' },
      { n: 'Avocats', q: '8 kg', c: 256, sup: 'Fruits Premium' },
      { n: 'Coriandre fraîche', q: '24 bottes', c: 96, sup: 'Marché Inezgane' },
      { n: 'Lait entier', q: '60 L', c: 480, sup: 'Centrale Danone' },
      { n: 'Œufs', q: '240 unités', c: 336, sup: 'Avicole Atlas' },
      { n: 'Coca-Cola 33cl', q: '240 bouteilles', c: 1440, sup: 'NABC' },
      { n: 'Eau minérale 50cl', q: '120 bouteilles', c: 360, sup: 'Sidi Ali' },
      { n: 'Pain rond', q: '120 unités', c: 240, sup: 'Bakery El Ouafy' },
      { n: 'Couscous fin', q: '12 kg', c: 216, sup: 'Métro Casablanca' },
      { n: 'Semoule fine', q: '14 kg', c: 168, sup: 'Métro Casablanca' },
      { n: 'Sucre blanc', q: '10 kg', c: 90, sup: 'Métro Casablanca' },
      { n: 'Fromage frais', q: '4 kg', c: 248, sup: 'Métro Casablanca' },
      { n: 'Beurre', q: '6 kg', c: 468, sup: 'Centrale Danone' },
    ];
    const total = items.reduce((s, x) => s + x.c, 0);
    return kit().card(t('autoOrderT'), '', `<p class="st-hint">${esc(t('autoOrderB'))}</p>
        <table class="st-table kpg-rows"><thead><tr><th>${esc(t('colArticle'))}</th><th>${esc(t('colSupplier'))}</th><th class="n">${esc(t('ordQty'))}</th><th class="n">${esc(t('mScanTotal'))}</th></tr></thead>
          <tbody>${items.map(x => `<tr><td><b>${esc(x.n)}</b></td><td class="s">${esc(x.sup)}</td><td class="n">${esc(x.q)}</td><td class="n k">${esc(fmtMad(x.c))}</td></tr>`).join('')}</tbody></table>
        <div class="st-line st-sum"><div><b>${esc(t('autoOrderTotal'))} : ${esc(fmtMad(total))}</b><small>${esc(t('autoOrderSave'))}</small></div>
          <div class="st-acts"><button data-activation=write class="kb sm" type="button" data-action="stock-edit-suggested">${esc(t('btnEditFirst'))}</button>
            <button data-activation=write class="kb sm" type="button" data-action="stock-send-suggested">${esc(t('btnSendSuggested'))}</button></div></div>`);
  }

  function openQuickOrder(itemId, opts = {}) {
    const it = getInv().find(x => x.id === itemId);
    if (!it) return;
    if (it.retail && S.stockOrders?.real()) { S.stockOrders.open('', it.id); return; }   /* tailles, pièces entières, fournisseur : la vraie fenêtre */
    const L = QO_COPY[lang()] || QO_COPY.fr;
    const buy = S.stockOrders?.article(it), suggested = buy?.want > 0 ? buy.want * buy.factor : Math.max(1, Math.round((it.parLevel * 1.2 - currentStockFor(it)) * 10) / 10);   // la même quantité que « Proposer les quantités »
    const sups = getSup();
    const sup = sups.find(s => it.supplierId && s.id === it.supplierId) || sups.find(s => s.name === String(it.supplier || '').split(' · ')[0]) || sups[0] || null;
    const supOptions = sups.map(s => `<option value="${esc(s.id || s.name)}" ${sup && s === sup ? 'selected' : ''}>${esc(s.name)}${s.location ? ' · ' + esc(s.location) : ''}</option>`).join('');
    const phoneOk = (v) => /^\+?[\d\s.-]{8,}$/.test(String(v || '').trim());
    const waNum = (v) => { let d = String(v || '').replace(/\D/g, ''); if (d.startsWith('00')) d = d.slice(2); if (d.startsWith('0')) d = '212' + d.slice(1); return d; };
    const costLine = (q) => it.costPerUnit > 0 ? fmtMad(q * it.costPerUnit) : L.noCost;
    const m = window.Kiwi.modal({
      title: t('mQoTitle'),
      tag: opts.urgent === true ? 'URGENT' : '',
      desc: `${esc(it.name)} · ${esc(catLabel(it.category))}`,
      width: 560,
      body: `
        <div class="st-mb-row">
          <div class="st-mb-field">
            <label class="st-mb-label">${esc(t('mQoQty'))}</label>
            <div class="st-qo-qty">
              <button type="button" data-stock-qo-dec>−</button>
              <input class="st-mb-input mono" type="number" step="0.5" min="0.5" value="${suggested}" data-stock-qo-qty />
              <button type="button" data-stock-qo-inc>+</button>
              <span style="font-size:12px; color:var(--n-500); margin-left:6px;">${esc(ctUnit(it.unit))}</span>
            </div>
          </div>
          <div class="st-mb-field">
            <label class="st-mb-label">${esc(t('mQoSup'))}</label>
            ${sups.length ? `<select class="st-mb-input" data-stock-qo-sup>${supOptions}</select>` : `<input class="st-mb-input" type="text" value="${esc(L.noSupplier)}" disabled />`}
          </div>
        </div>
        ${S.stockSourcing ? S.stockSourcing.orderHint(it) : ''}
        <div class="st-mb-field" style="margin-bottom:14px;">
          <label class="st-mb-label">${esc(t('mQoNote'))}</label>
          <textarea class="st-mb-textarea" placeholder="${esc(L.notePh)}" data-stock-qo-note></textarea>
        </div>
        <div class="st-qo-summary">
          <span class="l">${esc(L.costLabel)}</span>
          <span class="v" data-stock-qo-total>${esc(costLine(suggested))}</span>
        </div>
        <p class="st-qo-how" data-stock-qo-how style="margin:12px 0 0; font-size:12px; color:var(--n-500); line-height:1.5;"></p>
      `,
      foot: `<button class="st-btn" data-dismiss-modal>${esc(STR[lang()].btnCancel || 'Annuler')}</button><button data-activation=write class="st-btn primary" data-stock-qo-send></button>`,
    });
    requestAnimationFrame(() => {
      wireDismiss(m?.el || topBackdrop());
      const qty = document.querySelector('[data-stock-qo-qty]');
      const totalEl = document.querySelector('[data-stock-qo-total]');
      const supSel = document.querySelector('[data-stock-qo-sup]');
      const how = document.querySelector('[data-stock-qo-how]');
      const sendBtn = document.querySelector('[data-stock-qo-send]');
      const chosen = () => sups.find(s => (s.id || s.name) === supSel?.value) || sup;
      const sync = () => {
        const s = chosen();
        const wa = !!(s && phoneOk(s.contact));
        if (sendBtn) sendBtn.textContent = wa ? L.sendWa : L.copy;
        if (how) how.textContent = wa ? L.howWa(s.name) : s ? L.howNoPhone(s.name) : L.howNoSupplier;
      };
      const recompute = () => { if (totalEl) totalEl.textContent = costLine(parseFloat(qty.value) || 0); };
      S.stockSourcing?.wireOrder(m?.el || topBackdrop(), supSel, sync);
      document.querySelector('[data-stock-qo-dec]')?.addEventListener('click', () => { qty.value = Math.max(0.5, (parseFloat(qty.value) || 1) - 0.5); recompute(); });
      document.querySelector('[data-stock-qo-inc]')?.addEventListener('click', () => { qty.value = (parseFloat(qty.value) || 1) + 0.5; recompute(); });
      qty?.addEventListener('input', recompute);
      supSel?.addEventListener('change', sync);
      sync();
      sendBtn?.addEventListener('click', () => {
        const s = chosen();
        const q = Math.max(0, parseFloat(qty.value) || 0);
        if (!q) return;
        const note = (document.querySelector('[data-stock-qo-note]')?.value || '').trim();
        /* « 16,8 kg » pour un fournisseur francophone, pas « 16.8 ». Chiffres
         * latins dans les trois langues, comme partout ailleurs dans Kiwi. */
        const qTxt = Number(q).toLocaleString(lang() === 'en' ? 'en-US' : 'fr-FR', { maximumFractionDigits: 2 });
        const text = L.message(s ? s.name : '', qTxt, it.unit, it.name, note);
        const po = recordQuickOrder(it, s, q, note);
        closeTopModal();
        if (po) { try { rerenderTabBody(); } catch (_) {} }
        if (s && phoneOk(s.contact)) {
          window.open(`https://wa.me/${waNum(s.contact)}?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
          window.Kiwi.toast(L.toastWa(s.name), { type: 'info', desc: po ? `${L.toastWaDesc} ${L.poSaved(po.number)}` : L.toastWaDesc, duration: 5200 });
        } else {
          Promise.resolve(navigator.clipboard?.writeText?.(text)).then(
            () => window.Kiwi.toast(L.toastCopied, { type: 'info', desc: s ? L.howNoPhone(s.name) : L.howNoSupplier, duration: 4200 }),
            () => window.Kiwi.toast(L.toastCopyFail, { type: 'warning', desc: text, duration: 6000 }),
          );
        }
      });
    });
  }

  function openOrderPicker() {
    const L = PICK_COPY[lang()] || PICK_COPY.fr;
    const items = getInv().slice().sort((a, b) => {
      const ra = a.parLevel > 0 ? currentStockFor(a) / a.parLevel : 9, rb = b.parLevel > 0 ? currentStockFor(b) / b.parLevel : 9;
      return ra - rb || String(a.name).localeCompare(String(b.name));
    });
    if (!items.length) { window.Kiwi.toast(L.empty, { type: 'info' }); return; }
    const m = window.Kiwi.modal({
      title: L.title, width: 480,
      body: `<p style="margin:0 0 12px; font-size:13px; color:var(--n-500);">${esc(L.intro)}</p>
        <div style="display:grid; gap:6px; max-height:56vh; overflow:auto;">${items.slice(0, 200).map((it) => `
          <button type="button" class="st-btn" data-pick-item="${esc(it.id)}" style="display:flex; justify-content:space-between; width:100%; text-align:start;">
            <span>${esc(it.name)}</span><span style="color:var(--n-500); font-size:12px;">${esc(fmtUnit(currentStockFor(it), it.unit))} ${esc(L.stock)}</span>
          </button>`).join('')}</div>`,
      foot: `<button class="st-btn" data-dismiss-modal>${esc(STR[lang()].btnCancel || 'Annuler')}</button>`,
    });
    requestAnimationFrame(() => {
      const scope = m?.el || topBackdrop();
      wireDismiss(scope);
      scope?.querySelectorAll('[data-pick-item]').forEach((b) => b.addEventListener('click', () => {
        const id = b.dataset.pickItem; closeTopModal(); openQuickOrder(id);
      }));
    });
  }

  function recordQuickOrder(it, supplier, qty, note) {
    const P = window.KiwiProcurement;
    if (supplier?.name && S.stockOrders?.real()) return S.stockOrders.quick(it, supplier, qty, note);
    if (!P?.createOrder || !it.retail || !supplier?.id || !(P.isUltra?.())) return null;
    const row = P.createOrder({ supplierId: supplier.id, note, lines: [{ itemId: it.id, name: it.name, qty, unit: it.unit, unitCost: it.costPerUnit }] });
    return row && !row.error ? row : null;
  }

  function openSupplierProfile(supplierId) {
    const s=withPriceTrend(getSup()).find(x=>x.id===supplierId);if(!s)return;
    const history=supplierHistory(s),pcl=s.priceChangeLast30d;
    const m=window.Kiwi.modal({title:s.name,desc:`${esc(s.location)} · ${esc(catLabel(s.category))}`,width:720,
      body:`<div class="st-md-stats"><div class="st-md-stat"><div class="l">${esc(t('colSupSpend'))}</div><div class="v">${esc(fmtMad(s.monthlySpend))}</div></div><div class="st-md-stat"><div class="l">${catalogLabel('recordedDeliveries','Livraisons enregistrées')}</div><div class="v">${history.length}</div></div><div class="st-md-stat"><div class="l">${esc(t('colSupPrice'))}</div><div class="v">${pcl==null?'·':esc(fmtPct(pcl,1))}</div></div></div>
      <div class="st-md-section"><div class="st-md-section-t">${esc(t('colSupDeliv'))}</div><p>${esc(s.deliverySchedule||'')} · ${esc(s.paymentTerms||'')}</p></div>
      <div class="st-md-section"><div class="st-md-section-t">${esc(t('mSupHistory'))}</div><div class="st-md-list">${history.length?history.map(h=>`<div class="st-md-list-row"><div><span class="d">${esc(supplierDate(h.at))}</span><span class="n">${esc(h.reference)}</span></div><div class="v">${esc(fmtMad(h.total))}</div></div>`).join(''):`<div class="rmw-empty">${catalogLabel('noDeliveries','Aucune livraison enregistrée pour ce fournisseur.')}</div>`}</div></div>`,
      foot:`<div class="catalog-supplier-actions"><button class="st-btn" data-catalog-profile="stock-call-supplier" data-supplier-id="${esc(s.id)}" data-name="${esc(s.name)}" data-phone="${esc(s.contact)}">${svg('phone',14)}${esc(t('mSupCall'))}</button><button class="st-btn" data-catalog-profile="stock-wa-supplier" data-supplier-id="${esc(s.id)}" data-name="${esc(s.name)}" data-phone="${esc(s.contact)}">${esc(t('mSupWa'))}</button><button data-activation=write class="st-btn" data-catalog-profile="stock-edit-supplier" data-supplier-id="${esc(s.id)}">${esc(t('titleEdit'))}</button><button class="st-btn primary" data-catalog-profile="stock-new-po" data-supplier-id="${esc(s.id)}">${esc(t('mSupOrd'))}</button></div>`});
    m.el.querySelectorAll('[data-catalog-profile]').forEach(button=>button.onclick=()=>{m.close();window.Kiwi.handlers[button.dataset.catalogProfile]?.(button);});
    requestAnimationFrame(()=>wireDismiss(m?.el||topBackdrop()));
  }

  function renderMiniPriceChart(values) {
    const W = 600, H = 90, PAD = { l: 28, r: 8, t: 6, b: 16 };
    const innerW = W - PAD.l - PAD.r, innerH = H - PAD.t - PAD.b;
    const max = Math.max(...values), min = Math.min(...values);
    const range = max - min || 1;
    const labels = ['Déc', 'Jan', 'Fév', 'Mars', 'Avr', 'Mai'];
    const xAt = (i) => PAD.l + (i / (values.length - 1)) * innerW;
    const yAt = (v) => PAD.t + innerH - ((v - min) / range) * innerH * 0.85;
    const path = values.map((v, i) => `${i === 0 ? 'M' : 'L'} ${xAt(i)} ${yAt(v)}`).join(' ');
    const points = values.map((v, i) => `<circle cx="${xAt(i)}" cy="${yAt(v)}" r="3" fill="var(--atlas)" />`).join('');
    const xLabels = labels.map((l, i) => `<text x="${xAt(i)}" y="${H - 4}" text-anchor="middle" font-size="9">${esc(l)}</text>`).join('');
    return `
      <svg class="st-md-mini-chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet">
        <path class="line" d="${path}" />
        ${points}
        <g class="axis">${xLabels}</g>
      </svg>
    `;
  }

  function openAddSupplier() { openSupplierForm(null); }

  function openEditSupplier(id) {
    const s = getSup().find(x => x.id === id);
    if (s) openSupplierForm(s);
  }

  function openSupplierForm(existing) {
    const isEdit = !!existing;
    const title = isEdit ? t('editSupTitle') : t('addSupTitle');
    const cta = isEdit ? t('editSupBtn') : t('addSupBtn');
    const catOptions = allCategories().map(c =>
      `<option value="${esc(c.id)}" ${existing?.category === c.id ? 'selected' : ''}>${esc(c.label)}</option>`
    ).join('');
    const m = window.Kiwi.modal({
      title,
      width: 600,
      body: `
        <div class="st-mb-row">
          <div class="st-mb-field">
            <label class="st-mb-label">${esc(t('supName'))}</label>
            <input class="st-mb-input" type="text" placeholder="${esc(t('supplierExample'))}" value="${esc(existing?.name || '')}" data-stock-sup-name />
          </div>
          <div class="st-mb-field">
            <label class="st-mb-label">${esc(t('supCat'))}</label>
            <select class="st-mb-input" data-stock-sup-cat>${catOptions}</select>
          </div>
        </div>
        <div class="st-mb-row">
          <div class="st-mb-field">
            <label class="st-mb-label">${esc(t('supPhone'))}</label>
            <input class="st-mb-input mono" type="text" placeholder="+212 …" value="${esc(existing?.contact || '')}" data-stock-sup-phone />
          </div>
          <div class="st-mb-field">
            <label class="st-mb-label">${esc(t('supLoc'))}</label>
            <input class="st-mb-input" type="text" placeholder="${esc(t('cityExample'))}" value="${esc(existing?.location || '')}" data-stock-sup-loc />
          </div>
        </div>
        <div class="st-mb-row">
          <div class="st-mb-field">
            <label class="st-mb-label">${esc(t('supPay'))}</label>
            <select class="st-mb-input" data-stock-sup-pay>
              ${['Comptant','Net 7','Net 15','Net 30','Net 45'].map(p =>
                `<option ${existing?.paymentTerms === p ? 'selected' : ''}>${esc(p)}</option>`
              ).join('')}
            </select>
          </div>
          <div class="st-mb-field">
            <label class="st-mb-label">${esc(t('supDeliv'))}</label>
            <input class="st-mb-input" type="text" placeholder="${esc(t('deliveryExample'))}" value="${esc(existing?.deliverySchedule || '')}" data-stock-sup-deliv />
          </div>
        </div>
        <div class="st-mb-row">
          <div class="st-mb-field">
            <label class="st-mb-label">${esc(t('supRating'))}</label>
            <input class="st-mb-input mono" type="number" min="1" max="5" step="0.1" placeholder="·" value="${esc(existing?.rating != null ? existing.rating : '')}" data-stock-sup-rating />
          </div>
          <div class="st-mb-field">
            <label class="st-mb-label">${esc(t('supSpend'))}</label>
            <input class="st-mb-input mono" type="number" min="0" step="50" placeholder="0" value="${esc(existing?.monthlySpend ?? '')}" data-stock-sup-spend />
          </div>
        </div>
      `,
      foot: `<button class="st-btn" data-dismiss-modal>${esc(STR[lang()].btnCancel || 'Annuler')}</button><button class="st-btn primary" data-stock-sup-confirm>${esc(cta)}</button>`,
    });
    const scope = m?.el || topBackdrop();
    wireDismiss(scope);
    scope?.querySelector('[data-stock-sup-confirm]')?.addEventListener('click', () => {
      const name = (scope.querySelector('[data-stock-sup-name]')?.value || '').trim();
      if (!name) { scope.querySelector('[data-stock-sup-name]')?.focus(); return; }
      const category = scope.querySelector('[data-stock-sup-cat]')?.value || 'epicerie';
      const contact = (scope.querySelector('[data-stock-sup-phone]')?.value || '').trim();
      const location = (scope.querySelector('[data-stock-sup-loc]')?.value || '').trim();
      const paymentTerms = scope.querySelector('[data-stock-sup-pay]')?.value || 'Net 30';
      const deliverySchedule = (scope.querySelector('[data-stock-sup-deliv]')?.value || '·').trim();
      const ratingVal = (scope.querySelector('[data-stock-sup-rating]')?.value || '').trim();
      const ratingRaw = ratingVal ? parseFloat(ratingVal) : NaN;
      const rating = isNaN(ratingRaw) ? null : Math.min(5, Math.max(1, ratingRaw));
      const spendRaw = parseFloat(scope.querySelector('[data-stock-sup-spend]')?.value);
      const monthlySpend = isNaN(spendRaw) ? 0 : spendRaw;

      if (isEdit) {
        if (existing.retail && window.KiwiProcurement?.updateSupplier) {
          window.KiwiProcurement.updateSupplier(existing.id, {
            name, phone: contact, address: location, categories: category, paymentTerms,
            leadDays: parseInt(deliverySchedule, 10) || 0,
          });
          closeTopModal();
          window.Kiwi.toast(t('editSupToast', name), { type: 'success' });
          if (S.stPageActive) render();
          return;
        }
        if (existing.id.startsWith('usr-')) {
          const i = S.stUserSuppliers.findIndex(x => x.id === existing.id);
          if (i >= 0) { S.stUserSuppliers[i] = { ...S.stUserSuppliers[i], name, category, contact, location, paymentTerms, deliverySchedule, rating, monthlySpend }; stSaveOverlay(); }
        } else {
          stSupOverrides[existing.id] = { ...(stSupOverrides[existing.id] || {}), name, category, contact, location, paymentTerms, deliverySchedule, rating, monthlySpend };
          stSaveOverlay();
        }
        closeTopModal();
        window.Kiwi.toast(t('editSupToast', name) + stDemoNote(), { type: 'success' });
        if (S.stPageActive) render();
        return;
      }

      if (isRetailStock() && window.KiwiProcurement?.addSupplier) {
        window.KiwiProcurement.addSupplier({ name, phone: contact, address: location, categories: category, paymentTerms, leadDays: parseInt(deliverySchedule, 10) || 0 });
        closeTopModal();
        window.Kiwi.toast(t('addSupToast', name), { type: 'success' });
        if (S.stPageActive) render();
        return;
      }

      const sup = {
        id: 'usr-sup-' + Date.now().toString(36),
        name, location, category, contact,
        deliverySchedule,
        avgInvoice: monthlySpend > 0 ? Math.round(monthlySpend / 4) : 0,
        paymentTerms,
        rating,
        monthlySpend,
        priceChangeLast30d: 0,
      };
      S.stUserSuppliers.push(sup);
      stSaveOverlay();
      closeTopModal();
      window.Kiwi.toast(t('addSupToast', name) + stDemoNote(), { type: 'success' });
      if (S.stPageActive) render();
    });
  }

  function confirmDeleteSupplier(id) {
    const s = getSup().find(x => x.id === id);
    if (!s) return;
    const m = window.Kiwi.modal({
      title: t('deleteSupTitle'),
      width: 480,
      body: `<p style="margin:0; color:var(--n-700); line-height:1.55;">${esc(t('deleteSupBody', s.name))}</p>`,
      foot: `<button class="st-btn" data-dismiss-modal>${esc(STR[lang()].btnCancel || 'Annuler')}</button><button data-activation=write class="st-btn primary" style="background:#b32a2a; border-color:#9a1f1f;" data-stock-sup-delete-confirm>${esc(t('deleteSupBtn'))}</button>`,
    });
    const scope = m?.el || topBackdrop();
    wireDismiss(scope);
    scope?.querySelector('[data-stock-sup-delete-confirm]')?.addEventListener('click', () => {
      if (s.retail && window.KiwiProcurement?.updateSupplier) {
        window.KiwiProcurement.updateSupplier(s.id, { active: false });
        closeTopModal();
        window.Kiwi.toast(t('deleteSupToast', s.name), { type: 'info' });
        if (S.stPageActive) render();
        return;
      }
      if (s.id.startsWith('usr-')) {
        S.stUserSuppliers = S.stUserSuppliers.filter(x => x.id !== s.id);
      } else {
        stDeletedSups.add(s.id);
        stSaveOverlay();
      }
      closeTopModal();
      window.Kiwi.toast(t('deleteSupToast', s.name), { type: 'info' });
      if (S.stPageActive) render();
    });
  }

  function sendSuggestedOrder() {
    const btn = document.querySelector('[data-action="stock-send-suggested"]');
    if (btn) { btn.setAttribute('disabled', ''); btn.style.opacity = '0.65'; btn.innerHTML = 'Envoi en cours…'; }
    setTimeout(() => {
      window.Kiwi.toast('4 commandes envoyées · WhatsApp confirmé · 8 920 MAD', { type: 'success', duration: 4500 });
      if (btn) { btn.removeAttribute('disabled'); btn.style.opacity = '1'; btn.innerHTML = esc(t('btnSendSuggested')); }
    }, 1500);
  }

  /* Bon de commande au fournisseur (stock en photos, 15 déc. 2026) : le même texte WhatsApp et
     le même PDF que la caisse, depuis assets/stock-pics.js chargé au premier clic. */
  let stockPicsLoad = null;
  function stockPics() {
    if (!stockPicsLoad) stockPicsLoad = new Promise((ok, ko) => {
      const el = document.createElement('script');
      let kit = null;
      const take = (e) => { kit = e.detail; };
      document.addEventListener('kiwi-stock-pics', take, { once: true });
      el.src = 'assets/stock-pics.js?v=15';
      el.onload = () => (kit ? ok(kit) : ko(new Error('stock-pics')));
      el.onerror = () => { document.removeEventListener('kiwi-stock-pics', take); stockPicsLoad = null; el.remove(); ko(new Error('stock-pics')); };
      document.head.appendChild(el);
    }).catch((e) => { stockPicsLoad = null; throw e; });
    return stockPicsLoad;
  }
  function poFor(el) {
    const d = retailProcurementDoc();
    const order = (d.orders || []).find((o) => o.id === el?.dataset?.orderId);
    if (!order) return null;
    const sup = (d.suppliers || []).find((x) => String(x.id) === String(order.supplierId)) || {};
    const named = getSup().find((x) => String(x.name || '').trim().toLowerCase() === String(sup.name || '').trim().toLowerCase()) || {};
    return { order, supplier: { name: sup.name || '', phone: named.contact || sup.phone || '' } };
  }
  function poPatch(id, fn) {
    const P = window.KiwiProcurement; let row = null;
    if (!P || !P.store) return null;
    P.store.update((d) => { row = (d.orders || []).find((x) => x.id === id) || null; if (row) { fn(row); row.updatedAt = Date.now(); } return d; });
    return row;
  }
  function poMarkSent(id, via) { poPatch(id, (o) => { if (o.status === 'draft') { o.status = 'sent'; o.sentAt = Date.now(); o.sentVia = via; } }); }
  const HP = window.Kiwi && window.Kiwi.handlers;
  const PO_SEND_COPY = {
    fr: { noPhone: 'Pas de numéro WhatsApp · modifiez le fournisseur', waOff: 'WhatsApp indisponible', pdfFail: 'Le PDF n’a pas pu être créé',
      todo: 'À envoyer au fournisseur', todoHint: 'Préparées à la caisse ou ici. Envoyez-les, ou marquez-les envoyées si vous avez appelé.', gone: 'Envoyées, en attente de livraison', calm: 'Aucune commande en attente.',
      toSend: 'À envoyer', askedTill: 'Demandée à la caisse', created: 'Créée', by: 'par', wanted: 'livraison souhaitée', sentOn: 'Envoyée le', via: { whatsapp: 'WhatsApp', pdf: 'PDF', manuel: 'marquée à la main' }, note: 'Note', got: 'reçu',
      wa: 'Envoyer sur WhatsApp', again: 'Renvoyer', markSent: 'Marquer envoyée', edit: 'Modifier', cancel: 'Annuler', receive: 'Marquer reçue', receiveRest: 'Recevoir le reste', closeRest: 'Le reste ne viendra pas',
      noPhoneYet: 'Aucun numéro sur la fiche de ce fournisseur. Ajoutez-le dans l’onglet Fournisseurs pour envoyer sur WhatsApp.',
      sentOk: 'Commande marquée envoyée.', cancelT: 'Annuler cette commande ?', cancelB: 'Elle passe dans l’historique. Si elle est déjà partie, prévenez aussi le fournisseur.', cancelYes: 'Annuler la commande', keep: 'Garder', cancelOk: 'Commande annulée.', closeOk: 'Commande terminée.',
      recvT: 'Recevoir la commande', useBy: 'Date limite (facultative)', recvB: 'Corrigez les quantités et les prix avec le bon de livraison. Un nouveau prix change le coût et les marges.', recvGo: 'Ajouter au stock', recvOk: 'Réception enregistrée, stock à jour.', recvNone: 'Indiquez au moins une quantité.', recvFail: 'La réception n’a pas pu être enregistrée.', price: 'Prix', per: 'par', ordered: 'commandé',
      editT: 'Modifier la commande', editB: 'Mettez 0 pour retirer un article.', editGo: 'Enregistrer', editOk: 'Commande modifiée.', qty: 'Quantité' },
    en: { noPhone: 'No WhatsApp number · edit the supplier', waOff: 'WhatsApp is unavailable', pdfFail: 'The PDF could not be created',
      todo: 'To send to the supplier', todoHint: 'Prepared at the till or here. Send them, or mark them as sent if you called.', gone: 'Sent, waiting for delivery', calm: 'No open order.',
      toSend: 'To send', askedTill: 'Requested at the till', created: 'Created', by: 'by', wanted: 'delivery wanted', sentOn: 'Sent on', via: { whatsapp: 'WhatsApp', pdf: 'PDF', manuel: 'marked by hand' }, note: 'Note', got: 'received',
      wa: 'Send on WhatsApp', again: 'Send again', markSent: 'Mark as sent', edit: 'Edit', cancel: 'Cancel', receive: 'Mark as received', receiveRest: 'Receive the rest', closeRest: 'The rest will not come',
      noPhoneYet: 'No number on this supplier’s card. Add it in the Suppliers tab to send on WhatsApp.',
      sentOk: 'Order marked as sent.', cancelT: 'Cancel this order?', cancelB: 'It moves to the history. If it has already gone out, tell the supplier too.', cancelYes: 'Cancel the order', keep: 'Keep it', cancelOk: 'Order cancelled.', closeOk: 'Order closed.',
      recvT: 'Receive the order', useBy: 'Expiry date (optional)', recvB: 'Correct quantities and prices with the delivery note. A new price changes the cost and the margins.', recvGo: 'Add to stock', recvOk: 'Receipt saved, stock updated.', recvNone: 'Enter at least one quantity.', recvFail: 'The receipt could not be saved.', price: 'Price', per: 'per', ordered: 'ordered',
      editT: 'Edit the order', editB: 'Set 0 to remove an item.', editGo: 'Save', editOk: 'Order updated.', qty: 'Quantity' },
    ar: { noPhone: 'لا يوجد رقم واتساب · عدّل المورّد', waOff: 'واتساب غير متاح', pdfFail: 'تعذّر إنشاء ملف PDF',
      todo: 'للإرسال إلى المورّد', todoHint: 'أُعدّت في الصندوق أو هنا. أرسلها، أو علّمها كمرسلة إذا اتصلت.', gone: 'أُرسلت، في انتظار التسليم', calm: 'لا توجد طلبيات جارية.',
      toSend: 'للإرسال', askedTill: 'طُلبت من الصندوق', created: 'أُنشئت', by: 'بواسطة', wanted: 'التسليم المطلوب', sentOn: 'أُرسلت في', via: { whatsapp: 'واتساب', pdf: 'PDF', manuel: 'عُلّمت يدويا' }, note: 'ملاحظة', got: 'استُلم',
      wa: 'إرسال عبر واتساب', again: 'إعادة الإرسال', markSent: 'تعليم كمرسلة', edit: 'تعديل', cancel: 'إلغاء', receive: 'تعليم كمستلمة', receiveRest: 'استلام الباقي', closeRest: 'الباقي لن يصل',
      noPhoneYet: 'لا يوجد رقم في بطاقة هذا المورّد. أضفه في تبويب الموردين للإرسال عبر واتساب.',
      sentOk: 'عُلّمت الطلبية كمرسلة.', cancelT: 'إلغاء هذه الطلبية؟', cancelB: 'تنتقل إلى السجل. إذا أُرسلت من قبل، أخبر المورّد أيضا.', cancelYes: 'إلغاء الطلبية', keep: 'احتفظ بها', cancelOk: 'أُلغيت الطلبية.', closeOk: 'انتهت الطلبية.',
      recvT: 'استلام الطلبية', useBy: 'تاريخ الصلاحية (اختياري)', recvB: 'صحّح الكميات والأثمان حسب وصل التسليم. الثمن الجديد يغيّر التكلفة والهوامش.', recvGo: 'إضافة إلى المخزون', recvOk: 'سُجّل الاستلام وتحدّث المخزون.', recvNone: 'أدخل كمية واحدة على الأقل.', recvFail: 'تعذّر تسجيل الاستلام.', price: 'الثمن', per: 'لكل', ordered: 'المطلوب',
      editT: 'تعديل الطلبية', editB: 'ضع 0 لحذف مادة.', editGo: 'حفظ', editOk: 'عُدّلت الطلبية.', qty: 'الكمية' },
  };
  const L = () => PO_SEND_COPY[lang()] || PO_SEND_COPY.fr;
  const poOf = (el) => (retailProcurementDoc().orders || []).find((o) => o.id === el?.dataset?.orderId) || null;
  const poValue = (input) => { const n = parseFloat(String((input && input.value) || '').replace(/\s/g, '').replace(',', '.')); return Number.isFinite(n) && n > 0 ? Math.round(n * 1000) / 1000 : 0; };
  function poConfirm(title, body, yes, run) {
    const W = L(), m = window.Kiwi.modal({ title, width: 440, body: `<p style="margin:0;font-size:14px;line-height:1.5;">${esc(body)}</p>`,
      foot: `<button class="st-btn" data-dismiss-modal>${esc(W.keep)}</button><button data-activation=write class="st-btn primary" data-po-yes>${esc(yes)}</button>` });
    requestAnimationFrame(() => { const scope = m?.el || topBackdrop(); wireDismiss(scope); scope?.querySelector('[data-po-yes]')?.addEventListener('click', () => { closeTopModal(); run(); rerenderTabBody(); }); });
  }
  /* Une seule fenêtre de lignes : corriger la commande, ou dire ce qui est arrivé. */
  function poLines(o, receive) {
    const W = L(), dated = !S.stockOrders || S.stockOrders.dated(), rows = (o.lines || []).map((l) => ({ l, left: Math.max(0, Math.round(((+l.qty || 0) - (+l.receivedQty || 0)) * 1000) / 1000) }));
    /* Le prix convenu, tapé à la commande ; sinon le dernier prix reçu (coût de l'article), pas celui du jour où la commande a été écrite. */
    if (receive) { const inv = new Map(getInv().map((it) => [String(it.id), it])); rows.forEach((x) => { const c = +(inv.get(String(x.l.itemId)) || {}).costPerUnit || 0; x.price = Math.round((x.l.priceAgreed && !(+x.l.receivedQty > 0) ? +x.l.unitCost || 0 : c > 0 ? c * (+x.l.factor > 0 ? +x.l.factor : 1) : +x.l.unitCost || 0) * 100) / 100; }); }
    const m = window.Kiwi.modal({ title: receive ? W.recvT : W.editT, desc: esc(o.number || ''), width: 620,
      body: `<p class="st-hint">${esc(receive ? W.recvB : W.editB)}</p>${rows.map(({ l, left, price }, i) => `<div class="st-line" style="display:flex;flex-wrap:wrap;gap:12px;align-items:center;padding:10px 0;border-bottom:1px solid var(--n-100);">${poPhoto(l, 44)}
          <div style="flex:1 1 150px;min-width:0;"><b>${esc(l.name || l.itemId)}</b><small style="display:block;color:var(--n-500);">${receive ? `${esc(W.ordered)} ${esc(poNum(left))} · ` : ''}${esc(l.packText || l.unit || '')}</small></div>
          <div class="st-qo-qty"><button type="button" data-po-step="-1" data-i="${i}" aria-label="${esc(l.name || '')} −" style="width:44px;height:44px;">−</button><input class="st-mb-input" type="text" inputmode="decimal" data-po-qty="${i}" value="${esc(poNum(receive ? left : l.qty))}" aria-label="${esc(W.qty)} ${esc(l.name || '')}" style="width:76px;min-height:44px;text-align:center;font-size:16px;"><button type="button" data-po-step="1" data-i="${i}" aria-label="${esc(l.name || '')} +" style="width:44px;height:44px;">+</button></div>
          ${receive ? `<label style="font-size:12px;color:var(--n-500);">${esc(W.price)} ${esc(W.per)} ${esc(ctUnit(l.unit || ''))}<input class="st-mb-input" type="text" inputmode="decimal" data-po-price="${i}" value="${price > 0 ? esc(poNum(price)) : ''}" style="display:block;width:110px;min-height:44px;margin-top:2px;text-align:end;font-size:15px;"></label>${dated ? `<label style="font-size:12px;color:var(--n-500);">${esc(W.useBy)}<input class="st-mb-input" type="date" data-po-dlc="${i}" style="display:block;width:150px;min-height:44px;margin-top:2px;font-size:15px;"></label>` : ''}` : ''}</div>`).join('')}${receive && S.stockOrders ? S.stockOrders.payChoice(o) : ''}`,
      foot: `<button class="st-btn" data-dismiss-modal>${esc(STR[lang()].btnCancel || 'Annuler')}</button><button data-activation=write class="st-btn primary" data-po-go>${esc(receive ? W.recvGo : W.editGo)}</button>` });
    /* Posé tout de suite : attendre l'image suivante laissait un appui sans effet sur une machine qui peine. */
    const wire = () => {
      const scope = m?.el || topBackdrop(); if (!scope) return; wireDismiss(scope); scope.classList.add('st-or-win');
      const q = (i) => scope.querySelector(`[data-po-qty="${i}"]`);
      scope.querySelectorAll('[data-po-step]').forEach((btn) => btn.addEventListener('click', () => { const el = q(btn.dataset.i); el.value = poNum(Math.max(0, poValue(el) + Number(btn.dataset.poStep))); }));
      scope.querySelectorAll('[data-po-qty]').forEach((el) => el.addEventListener('focus', () => setTimeout(() => el.select(), 0)));
      scope.querySelector('[data-po-go]')?.addEventListener('click', (ev) => {
        const picked = rows.map(({ l }, i) => ({ itemId: l.itemId, variantId: l.variantId || '', qty: poValue(q(i)), price: receive ? poValue(scope.querySelector(`[data-po-price="${i}"]`)) : 0, dlc: receive ? (scope.querySelector(`[data-po-dlc="${i}"]`) || {}).value || '' : '' }));
        if (!picked.some((x) => x.qty > 0)) { window.Kiwi.toast(W.recvNone, { type: 'warn' }); return; }
        ev.currentTarget.disabled = true;
        if (receive) {
          const later = !!S.stockOrders?.payLater(scope), out = S.stockOrders ? S.stockOrders.receive(o, picked) : window.KiwiProcurement?.receivePurchase?.(o.id, { lines: picked }), ok = !!(out && !out.error);
          if (out && out.error === 'whole') { ev.currentTarget.disabled = false; return; }   /* une demi-robe : la fenêtre reste ouverte, le catalogue l'a dit */
          closeTopModal(); window.Kiwi.toast(ok ? W.recvOk : W.recvFail, { type: ok ? 'success' : 'warn' });
          if (ok && later) S.stockOrders.owe(out, (retailProcurementDoc().suppliers || []).find((x) => String(x.id) === String(o.supplierId)));
        } else {
          poPatch(o.id, (row) => { row.lines = (row.lines || []).map((l) => { const hit = picked.find((x) => x.itemId === l.itemId && x.variantId === (l.variantId || '')); return hit ? { ...l, qty: hit.qty } : l; }).filter((l) => +l.qty > 0); row.editedAt = Date.now(); });
          closeTopModal(); window.Kiwi.toast(W.editOk, { type: 'success' });
        }
        rerenderTabBody();
      });
    };
    if (m?.el) wire(); else requestAnimationFrame(wire);
  }
  if (HP) {
    HP['stock-po-sent'] = (el) => { const o = poOf(el); if (!o) return; poMarkSent(o.id, 'manuel'); window.Kiwi.toast(L().sentOk, { type: 'success' }); rerenderTabBody(); };
    HP['stock-po-edit'] = (el) => { const o = poOf(el); if (o) poLines(o, false); };
    HP['stock-po-receive'] = (el) => { const o = poOf(el); if (o) poLines(o, true); };
    HP['stock-po-cancel'] = (el) => { const o = poOf(el); if (o) poConfirm(L().cancelT, L().cancelB, L().cancelYes, () => { poPatch(o.id, (x) => { x.status = 'cancelled'; x.cancelledAt = Date.now(); }); window.Kiwi.toast(L().cancelOk, { type: 'info' }); }); };
    HP['stock-po-close'] = (el) => { const o = poOf(el); if (!o) return; poPatch(o.id, (x) => { x.status = 'received'; x.closedAt = Date.now(); }); window.Kiwi.toast(L().closeOk, { type: 'success' }); rerenderTabBody(); };
    HP['stock-po-wa'] = (el) => {
      const po = poFor(el); if (!po) return;
      stockPics().then((K) => {
        if (!K.waDigits(po.supplier.phone)) { window.Kiwi.toast(L().noPhone, { type: 'warn' }); return; }
        if (K.whatsapp(po.supplier.phone, K.orderText(po.order, po.supplier))) { poMarkSent(po.order.id, 'whatsapp'); rerenderTabBody?.(); }
      }).catch(() => window.Kiwi.toast(L().waOff, { type: 'warn' }));
    };
    HP['stock-po-pdf'] = (el) => {
      const po = poFor(el); if (!po) return;
      stockPics().then((K) => K.sharePdf(po.order, po.supplier)).then((how) => { if (how === 'shared' || how === 'downloaded') { poMarkSent(po.order.id, 'pdf'); rerenderTabBody?.(); } })
        .catch(() => window.Kiwi.toast(L().pdfFail, { type: 'warn' }));
    };
  }

  return { stockPics, priceTrend30d, renderPriceRises, computeRealSupplierPriceChanges, renderRealSupplierPriceChanges, renderSuppliers, supplierDate, supplierHistory, renderSupRow, renderOrders, renderActiveOrders, renderHistoryTable, renderSuggestedOrder, openQuickOrder, openOrderPicker, recordQuickOrder, openSupplierProfile, renderMiniPriceChart, openAddSupplier, openEditSupplier, openSupplierForm, confirmDeleteSupplier, sendSuggestedOrder };
});
