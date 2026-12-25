/* Stock state owner. Exports named ledger, movement, count and receipt methods.
 * Reads injected functions only; browser services are listed in the split contract. */
window.KiwiStockState = (read) => {
  'use strict';
  const stStockOverrides = {};
  let stCountsCache = [];
  let stCountsLastFetched = 0;
  const currentStockFor = (...args) => read().currentStockFor(...args);
  const retailCatalog = (...args) => read().retailCatalog(...args);
  const retailSetProductStock = (...args) => read().retailSetProductStock(...args);
  const stShowReal = (...args) => read().stShowReal(...args);
  const stockLocationId = (...args) => read().stockLocationId(...args);
  const stockUnitId = (...args) => read().stockUnitId(...args);

  function ledgerOpeningFor(it) {
    if (it?.retail) return +it.currentStock || 0;
    const override = stStockOverrides[it.id];
    if (override?.unsynced) it.stockSyncFailed = true;
    const legacy = override && typeof override === 'object' ? it.currentStock : (override != null ? override : it.currentStock);
    try {
      const L = window.KiwiInventory;
      if (stShowReal() && L && L.isReal && L.isReal()) {
        /* Avant la première synchro, l'appareil ne sait pas si le serveur a
         * déjà le solde initial de cet article : en écrire un ici, horodaté
         * maintenant, masquait celui du serveur et revenait en 409. */
        const locationId = stockLocationId();
        if (typeof L.synced === 'function' && !L.synced()) {
          return (L.history?.(it.id, { locationId }) || []).length ? L.balance(it.id, { locationId }) : legacy;
        }
        L.ensureOpening(it.id, +legacy || 0, { unitCost: +it.costPerUnit || null, locationId });
        return L.balance(it.id, { locationId });
      }
    } catch (_) {}
    return legacy;
  }

  function moveStock(it, qty, reason, refType, refId, note, unitCost, meta) {
    if (!it || !qty) return null;
    if (it.retail && retailCatalog()) return moveRetailStock(it, qty, reason, refType, refId, refType === 'manual' ? note : '');
    try {
      const L = window.KiwiInventory;
      if (stShowReal() && L && L.isReal && L.isReal()) {
        const locationId = meta && meta.locationId ? meta.locationId : stockLocationId();
        const movementMeta = Object.assign({}, meta || {}, { unitId: (meta && meta.unitId) || stockUnitId() });
        delete movementMeta.locationId;
        /* movementId explicite ⇒ le registre déduplique sur l'id (rejouer le
         * même dépôt est un no-op). Absent ⇒ comportement historique (UUID). */
        const payload = {
          itemId: it.id, locationId, qty, reason, refType: refType || 'manual', refId: refId || '',
          note: note || '', unitCost: unitCost == null ? (+it.costPerUnit || null) : unitCost,
          meta: movementMeta,
        };
        if (movementMeta.movementId) payload.id = movementMeta.movementId;
        delete movementMeta.movementId;
        const accepted = L.add(payload);
        if (!accepted) throw new Error('stock-movement-rejected');
        return accepted;
      }
      if (stShowReal()) throw new Error('stock-ledger-unavailable');
    } catch (_) {
      const previous = stStockOverrides[it.id];
      stStockOverrides[it.id] = { quantity: (previous?.quantity ?? currentStockFor(it)) + qty, status: 'failed', unsynced: true };
      it.stockSyncFailed = true;
      return null;
    }
    stStockOverrides[it.id] = currentStockFor(it) + qty;
    return null;
  }

  /* Un mouvement boutique s'applique comme DELTA sur le registre du catalogue :
   * jamais « lire le stock, calculer une cible, la réécrire » (une vente de la
   * caisse entre les deux était écrasée, et une perte sur un produit à 0 ne
   * s'écrivait pas). Le registre garde le vrai négatif (décision du 4 nov.) ;
   * la fiche l'affiche 0 avec l'écart. Refus (fractionnaire, catalogue absent,
   * écriture refusée) : null, et rien n'est écrit. */
  function moveRetailStock(it, qty, reason, refType, refId, note) {
    const delta = +qty || 0;
    const C = retailCatalog();
    if (!C || !delta) return null;
    const why = reason || 'ajust';
    if (!Number.isInteger(delta)) { C.adjustStock('', delta, why); return null; }
    const extra = refId || note ? { ref: String(refId || ''), note: String(note || '') } : undefined;
    let ok = true;
    C.batch(() => {
      let variants = C.listVariants(it.id) || [];
      if (!variants.length) {
        const made = C.addVariant({ productId: it.id, colorId: 'sans-couleur', colorLabel: 'Sans couleur', colorHex: '#A0A0A0', size: 'TU', stock: 0 });
        variants = made ? (C.listVariants(it.id) || []) : [];
        if (!variants.length) { ok = false; return; }
      }
      const byStock = variants.slice().sort((a, b) => (+b.stock || 0) - (+a.stock || 0));
      if (delta > 0) { ok = C.adjustStock(byStock[0].id, delta, why, extra) != null; return; }
      let remove = -delta;
      byStock.forEach((v) => {
        const take = Math.min(remove, Math.max(0, +v.stock || 0));
        if (take) { ok = (C.adjustStock(v.id, -take, why, extra) != null) && ok; remove -= take; }
      });
      /* Ce qui dépasse le stock affiché est une vraie perte : elle s'inscrit
       * au registre (négatif) sur la déclinaison la mieux fournie. */
      if (remove) ok = (C.adjustStock(byStock[0].id, -remove, why, extra) != null) && ok;
    });
    if (!ok) return null;
    return { itemId: it.id, qty: delta, reason: why, refType: refType || 'manual', refId: refId || '' };
  }

  /* « Il y en a 5 » parle de tout l'article. Une taille sous zéro (vendue
   * « quand même ») gardait son trou derrière ce chiffre : 5 comptées en
   * laissaient 4. Chaque trou remonte à 0, l'écart s'écrit ensuite. */
  function fillHoles(C, id, why, ref) {
    (C.listVariants(id) || []).forEach((v) => {
      const n = Math.round(+(v.ledgerStock ?? v.stock) || 0);
      if (n < 0) C.adjustStock(v.id, -n, why, ref ? { ref: String(ref) } : undefined);
    });
  }

  function countStock(it, counted, refId) {
    const ref = refId || ('count-' + Date.now()), C = it.retail && Number.isInteger(+counted) && retailCatalog();
    const diff = Math.round((counted - currentStockFor(it)) * 1000) / 1000;
    if (C) fillHoles(C, it.id, 'count', ref);
    if (diff) moveStock(it, diff, 'count', 'count', ref, 'Ajustement issu du comptage');
    return diff;
  }

  /* « Mettre à jour le coût » à la réception écrivait le prix dans la copie
   * du coût (KiwiCost) et sur la carte fournisseur, jamais sur l'article : le
   * coût matière des plats restait sur l'ancien prix. L'article prend ici la
   * MÊME valeur ; restaurant-recipes.js l'entend au kiwi-stock-changed de
   * stSaveOverlay et recalcule les fiches. Les ventes passées gardent le coût
   * figé dans leur ligne. */
  function applyReceiptCosts(S, list) {
    if (!stShowReal() || (S.isRetailStock && S.isRetailStock())) return 0;
    let n = 0;
    (list || []).forEach((x) => {
      const cost = Math.round(+(x && x.cost) * 10000) / 10000, id = x && x.itemId;
      if (!id || !(cost > 0)) return;
      S.stItemOverrides[id] = Object.assign({}, S.stItemOverrides[id] || {}, { costPerUnit: cost, costAt: Date.now(), updatedAt: Date.now() });   // costAt : la caisse propose ce prix à la prochaine réception
      n += 1;
    });
    if (n) S.stSaveOverlay();
    return n;
  }

  function stIntakePostAllOwner(S, helpers) {
    const { stIntakePostingCanonical, stIntakePostingIds, stIntakePostingLines, stIntakePrepare, stIntakeSupplierId, stSha256Hex } = helpers;
    return async function stIntakePostAll(ctx) {
    const P = window.KiwiProcurement || null;
    const K = window.KiwiInventory || null;
    const C = window.KiwiCost || null;
    const docId = String((ctx && ctx.docId) || '');
    if (!docId) throw new Error('intake-doc-required');
    /* Sans registre, aucun mouvement ne doit partir : un K.add absent
     * avalerait chaque ligne en silence et le document serait marqué
     * confirmé sur du vide. */
    if (!K || typeof K.add !== 'function') throw new Error('intake-ledger-required');
    const owner = (typeof K.merchant === 'function') ? String(K.merchant() || '') : '';
    if (!owner) throw new Error('intake-merchant-required');
    const supplierName = String(ctx.supplierName || '');
    const externalRef = String(ctx.externalRef || '');
    const receivedAt = +ctx.receivedAt || Date.now();
    const issuedAt = +ctx.issuedAt || receivedAt;

    let supplierId = '';
    if (P) {
      const list = (P.doc && P.doc().suppliers) || [];
      const norm = supplierName.trim().toLowerCase();
      const known = list.find((s) => String((s && s.name) || '').trim().toLowerCase() === norm);
      if (known) supplierId = known.id;
      else if (norm) {
        const created = P.addSupplier({ id: stIntakeSupplierId(supplierName), name: supplierName });
        supplierId = (created && created.id) || '';
      }
    }

    const normalizedCtx = Object.assign({}, ctx, {
      receivedAt, issuedAt, lines: ctx.lines || [],
    });
    const canonical = stIntakePostingCanonical(normalizedCtx);
    const postLines = stIntakePostingLines(normalizedCtx);
    const cleanLines = postLines.map((l) => ({
      itemId: l.itemId, name: l.name, qty: l.qty, unit: l.unit, unitCost: l.unitCost,
    }));
    if (!cleanLines.length) throw new Error('intake-lines-required');
    const ids = await stIntakePostingIds(owner, docId, postLines.length);

    /* Avant la première écriture locale, le serveur fige l'empreinte du
     * brouillon relu. Un crash puis une nouvelle extraction/correction ne peut
     * donc pas réutiliser les ids indexés avec un autre contenu. */
    const postingHash = await stSha256Hex(new TextEncoder().encode(JSON.stringify(canonical)));
    await stIntakePrepare(docId, postingHash, cleanLines.length);

    let receipt = null;
    if (P && P.receiveDirect) {
      receipt = P.receiveDirect({
        receiptId: ids.receiptId, supplierId, externalRef, receivedAt,
        lines: cleanLines, skipMovements: true, skipCosts: true,
      });
      if (!receipt || receipt.error) throw new Error((receipt && receipt.error) || 'receipt-failed');
    }

    postLines.forEach((l, idx) => {
      /* Acceptation vérifiée ligne par ligne : K.add rend null quand le
       * registre refuse (pas réel, pas de marchand, ligne invalide). Un
       * refus silencieux serait une confirmation mensongère — on lève, la
       * reprise rejouera (ids déterministes, couches convergentes). */
      const accepted = K.add({
        id: ids.movementIds[idx],
        itemId: l.itemId, qty: +l.qty, reason: 'receipt',
        refType: 'receipt', refId: receipt ? receipt.id : ids.receiptId,
        note: [supplierName, externalRef].filter(Boolean).join(' · '),
        unitCost: l.unitCost, occurredTs: receivedAt,
        meta: {
          supplierId: l.cardSupplierId || supplierId,
          supplierName, externalRef, receiptRef: ids.receiptId,
          receivedAt, rank: l.cardRank || 1,
          expiresAt: l.dlc ? new Date(l.dlc + 'T23:59:59').getTime() : null,
        },
      });
      if (!accepted) throw new Error('intake-movement-rejected:' + l.itemId);
      if (l.updateCost && +l.unitCost > 0 && C && C.setItemCost) {
        try { C.setItemCost(l.itemId, +l.unitCost, supplierName); } catch (_) {}
      }
    });
    try { S.stockState.applyReceiptCosts(S, postLines.filter((l) => l.updateCost && +l.unitCost > 0).map((l) => ({ itemId: l.itemId, cost: +l.unitCost }))); } catch (_) {}

    /* K.add est local-first et ne constitue pas un accusé de réception D1.
     * Sans ce sync explicite, le document pouvait être marqué confirmed puis
     * l'onglet mourir avant que le setTimeout du registre pousse ses lignes. */
    if (typeof K.sync !== 'function' || await K.sync() !== true) {
      throw new Error('intake-movement-sync-required');
    }

    let invoice = null;
    if (P && P.attachInvoice) {
      const inv = P.attachInvoice({
        invoiceId: ids.invoiceId, supplierId, number: externalRef,
        issuedAt, receiptId: receipt ? receipt.id : ids.receiptId,
        lines: cleanLines, source: String(ctx.source || 'pdf'),
      });
      if (inv && !inv.error) invoice = inv;
    }
    return { receiptId: receipt ? receipt.id : ids.receiptId, invoiceId: invoice ? invoice.id : null, movementIds: ids.movementIds };
  };
  }

  function fetchServerCountsOwner(S, helpers) {
    const {  } = helpers;
    return async function fetchServerCounts() {
    // Pace attempts too: a paused/offline read must not render and retry forever.
    S.stCountsLastFetched = Date.now();
    try {
      const resp = await fetch('/api/inventory/counts');
      const data = await resp.json();
      if (data && Array.isArray(data.counts)) {
        S.stCountsCache = data.counts;
        S.stCountsLastFetched = Date.now();
      }
    } catch (_) {}
  };
  }

  function stLegacyPostAllOwner(S, helpers) {
    const { stUpsertSupplierCard } = helpers;
    return function stLegacyPostAll(ctx) {
    const supplier = String((ctx && ctx.supplier) || '');
    const externalRef = String((ctx && ctx.externalRef) || '');
    const date = String((ctx && ctx.date) || '');
    const receivedAt = +((ctx && ctx.receivedAt) || Date.now());
    const receiptRef = String((ctx && ctx.receiptRef) || ('receipt-' + Date.now().toString(36)));
    const lines = Array.isArray(ctx && ctx.lines) ? ctx.lines : [];
    const items = Array.isArray(ctx && ctx.items) ? ctx.items : [];
    const receivingLines = lines.map((line) => {
      const it = items.find((x) => x.id === line.itemId);
      return {
        itemId: line.itemId,
        name: it?.name || line.itemId,
        qty: line.qty,
        unit: it?.unit || 'unité',
        unitCost: line.cost,
      };
    });
    let receiptId = receiptRef;
    if (window.KiwiProcurement?.receiveDirect) {
      let known = window.KiwiProcurement.doc()?.suppliers?.find((s) => String(s.name || '').toLowerCase() === supplier.toLowerCase());
      if (!known) known = window.KiwiProcurement.addSupplier({ name: supplier });
      const receipt = window.KiwiProcurement.receiveDirect({
        receiptId: receiptRef,
        supplierId: known?.id || supplier,
        externalRef,
        receivedAt,
        lines: receivingLines,
        skipMovements: true,
        skipCosts: true,
      });
      if (receipt && receipt.id) receiptId = receipt.id;
      if (window.KiwiProcurement?.attachInvoice) {
        try {
          window.KiwiProcurement.attachInvoice({
            supplierId: known?.id || supplier,
            number: externalRef,
            date,
            receiptId,
            lines: receivingLines,
            source: 'pdf',
          });
        } catch (_) {}
      }
    }
    // La boucle moveStock reste la SEULE à écrire des mouvements sur ce chemin.
    lines.forEach((line) => {
      const it = items.find((x) => x.id === line.itemId);
      if (!it) return;
      const { supId, supRank } = stUpsertSupplierCard(it, supplier, line);
      moveStock(it, line.qty, 'receipt', 'receipt', receiptRef,
        [supplier, externalRef, date].filter(Boolean).join(' · '), line.cost || null, {
          supplierId: supId,
          supplierName: supplier,
          externalRef,
          receiptRef,
          receivedAt,
          rank: supRank,
          expiresAt: line.dlc ? new Date(line.dlc + 'T23:59:59').getTime() : null,
        });
      if (line.updateCost && line.cost > 0 && window.KiwiCost?.setItemCost) {
        window.KiwiCost.setItemCost(it.id, line.cost, supplier);
      }
    });
    try { S.stockState.applyReceiptCosts(S, lines.filter((l) => l.updateCost && +l.cost > 0).map((l) => ({ itemId: l.itemId, cost: +l.cost }))); } catch (_) {}
    return { receiptId };
  };
  }

  /* The stock document format (moved from assets/stock.js on 2026-12-09): a
   * pure function; the overlay store, its merge and the cloud copy call it. */
  function migrateStockDocV2(d) {
    if (!d || typeof d !== 'object') return d;
    if ((d.schemaVersion || 1) >= 2 && Array.isArray(d.subcategories)) return d;

    const categories = Array.isArray(d.cats) ? [...d.cats] : (Array.isArray(d.categories) ? [...d.categories] : []);
    const knownCatIds = new Set(categories.map(c => c && c.id));
    const subcategories = [];

    const originals = new Map();
    (Array.isArray(d.items) ? d.items : []).forEach(item => {
      if (!item || !item.id) return;
      originals.set(String(item.id), item);
      const catId = String(item.category || item.cat || 'epicerie');
      if (!knownCatIds.has(catId)) {
        categories.push({ id: catId, label: String(item.category || item.cat || 'Épicerie') });
        knownCatIds.add(catId);
      }
      const supCards = [];
      if (item.supplier) {
        supCards.push({
          id: 'sup-card-' + item.id,
          supplierName: String(item.supplier),
          defaultPrice: Number.isFinite(+item.costPerUnit) ? +item.costPerUnit : (Number.isFinite(+item.cost) ? +item.cost : 0),
          purchaseUnit: String(item.unit || 'unité'),
          factor: 1,
          rank: 1,
        });
      }
      subcategories.push({
        id: String(item.id),
        categoryId: catId,
        name: String(item.name || 'Article'),
        unit: String(item.unit || 'unité'),
        defaultCost: Number.isFinite(+item.costPerUnit) ? +item.costPerUnit : (Number.isFinite(+item.cost) ? +item.cost : 0),
        suppliers: supCards,
        currentStock: Number.isFinite(+item.currentStock) ? +item.currentStock : (Number.isFinite(+item.stock) ? +item.stock : 0),
        parLevel: item.parLevel != null ? +item.parLevel : (item.par != null ? +item.par : null),
        reorderLevel: item.reorderLevel != null ? +item.reorderLevel : (item.reorder != null ? +item.reorder : null),
        usageThisWeek: +item.usageThisWeek || 0,
        theoreticalUsage: +item.theoreticalUsage || 0,
        updatedAt: +item.updatedAt || Date.now(),
      });
    });

    d.schemaVersion = 2;
    d.cats = categories;
    d.categories = categories;
    d.subcategories = subcategories;

    /* Enveloppe de compatibilité. On PART de l'article d'origine et on n'écrase
       que les champs projetés : reconstruire depuis une liste fixe détruit en
       silence tout champ hors liste (lastDelivery, deliveryFrequency, status,
       sku, notes…), et stOverlayRaw() réécrit le document migré dans
       localStorage dès la lecture — la perte est immédiate et irréversible. */
    d.items = subcategories.map(s => Object.assign({}, originals.get(s.id) || {}, {
      id: s.id,
      name: s.name,
      category: s.categoryId,
      unit: s.unit,
      costPerUnit: s.defaultCost,
      supplier: (s.suppliers && s.suppliers[0] && s.suppliers[0].supplierName) || '',
      currentStock: s.currentStock != null ? +s.currentStock : 0,
      parLevel: s.parLevel,
      reorderLevel: s.reorderLevel,
      usageThisWeek: s.usageThisWeek != null ? +s.usageThisWeek : 0,
      theoreticalUsage: s.theoreticalUsage != null ? +s.theoreticalUsage : 0,
      updatedAt: s.updatedAt,
    }));
    return d;
  }

  async function stIntakeRequest(url, options) {
    const slow = options && (options.method === 'PUT' || url === '/api/ai/invoice' || /"action":"prepare"/.test(options.body));
    const controller = new AbortController(), expires = Date.now() + (slow ? 90000 : 15000);
    async function bounded(work) {
      let timer;
      try {
        return await Promise.race([Promise.resolve().then(work), new Promise((_, reject) => {
          timer = setTimeout(() => { reject(new Error('request-timeout')); controller.abort(); }, Math.max(0, expires - Date.now()));
        })]);
      } finally { clearTimeout(timer); }
    }
    const res = await bounded(() => fetch(url, { ...options, signal: controller.signal }));
    const json = res.json && res.json.bind(res);
    if (json) res.json = () => bounded(json);
    return res;
  }

  return Object.freeze({ stIntakeRequest, ledgerOpeningFor, moveStock, moveRetailStock, countStock, fillHoles,
    overrides: () => stStockOverrides,
    counts: () => stCountsCache, replaceCounts: value => { stCountsCache = value; },
    countsFetchedAt: () => stCountsLastFetched, markCountsFetched: value => { stCountsLastFetched = value; },
    applyReceiptCosts, stLegacyPostAll: stLegacyPostAllOwner, stIntakePostAll: stIntakePostAllOwner, fetchServerCounts: fetchServerCountsOwner,
    migrateStockDocV2,
  });
};
