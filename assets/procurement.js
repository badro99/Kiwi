/* Kiwi Procurement — supplier and purchasing documents linked to the stock
 * movement ledger. Basic keeps suppliers + direct receipts. Ultra adds purchase
 * orders and three-way invoice matching. No document mutates a stock snapshot. */
(function () {
  'use strict';
  if (!window.KiwiStore?.define) return;

  var store = window.KiwiStore.define('procurement', {
    cloud: 'procurement',
    blank: function () { return { suppliers: [], orders: [], receipts: [], returns: [], invoices: [], seq: 0 }; },
    isEmpty: function (d) { return !d || !(d.suppliers?.length || d.orders?.length || d.receipts?.length || d.returns?.length || d.invoices?.length); },
    merge: function (mine, theirs) {
      var out = { suppliers: [], orders: [], receipts: [], returns: [], invoices: [], seq: Math.max(+(mine?.seq || 0), +(theirs?.seq || 0)) };
      ['suppliers', 'orders', 'receipts', 'returns', 'invoices'].forEach(function (key) {
        var map = new Map();
        (theirs?.[key] || []).concat(mine?.[key] || []).forEach(function (row) {
          if (!row?.id) return; var old = map.get(row.id);
          if (!old || +(row.updatedAt || row.createdAt || 0) >= +(old.updatedAt || old.createdAt || 0)) map.set(row.id, row);
        });
        out[key] = Array.from(map.values()).sort(function (a, b) { return +(b.createdAt || 0) - +(a.createdAt || 0); }).slice(0, 1000);
      });
      return out;
    },
  });

  function ultra() {
    var p = String(window.KiwiVenue?.getPlan?.() || window.KiwiConfig?.plan || '').toLowerCase();
    return p === 'ultra' || p === 'ultimate';
  }
  function id(prefix, seq) { return prefix + '-' + Date.now().toString(36) + '-' + String(seq || 0).padStart(3, '0'); }
  function cleanLine(x) {
    var qty = Math.round(Math.max(0, +(x?.qty || 0)) * 1000) / 1000;
    /* Coût unitaire = taux conservé à 4 décimales, comme le registre
     * (inventory-ledger.js) : à 2 décimales, un ingrédient au gramme tombe à
     * 0,00 et fausse le coût matière. L'affichage arrondit en aval. */
    var cost = Math.round(Math.max(0, +(x?.unitCost || 0)) * 10000) / 10000;
    return { itemId: String(x?.itemId || '').slice(0, 80), variantId: String(x?.variantId || '').slice(0, 80), name: String(x?.name || '').slice(0, 120), qty: qty, unit: String(x?.unit || 'unité').slice(0, 24), unitCost: cost };
  }
  function addSupplier(input) {
    input = input || {}; var now = Date.now(); var row;
    /* input.id honore un identifiant déterministe (guichet unique : même
     * fournisseur, deux appareils → même id, convergence au merge) ; sans id,
     * comportement historique inchangé. */
    var fixedId = String(input.id || '').slice(0, 80);
    if (fixedId) {
      var known = store.get().suppliers.find(function (s) { return s && s.id === fixedId; });
      if (known) return known;
    }
    store.update(function (d) {
      if (fixedId && d.suppliers.some(function (s) { return s && s.id === fixedId; })) {
        row = d.suppliers.find(function (s) { return s && s.id === fixedId; }); return d;
      }
      row = { id: fixedId || nextId(d, 'sup'), name: String(input.name || '').trim().slice(0, 120), phone: String(input.phone || '').trim().slice(0, 40), email: String(input.email || '').trim().slice(0, 120),
        address: String(input.address || '').trim().slice(0, 240), taxId: String(input.taxId || '').trim().slice(0, 80), paymentTerms: String(input.paymentTerms || '').trim().slice(0, 120),
        categories: String(input.categories || '').trim().slice(0, 240), notes: String(input.notes || '').trim().slice(0, 500),
        leadDays: Math.max(0, Math.round(+input.leadDays || 0)), active: input.active !== false, createdAt: now, updatedAt: now };
      if (!row.name) return d; d.suppliers.unshift(row); return d;
    });
    return row?.name ? row : null;
  }
  function updateSupplier(supplierId, patch) {
    supplierId = String(supplierId || ''); patch = patch || {}; var row = null;
    store.update(function (d) {
      row = d.suppliers.find(function (s) { return s && s.id === supplierId; }) || null;
      if (!row) return d;
      ['name', 'phone', 'email', 'address', 'taxId', 'paymentTerms', 'categories', 'notes'].forEach(function (key) {
        if (patch[key] !== undefined) row[key] = String(patch[key] == null ? '' : patch[key]).trim().slice(0, key === 'notes' ? 500 : key === 'address' || key === 'categories' ? 240 : 120);
      });
      if (patch.leadDays !== undefined) row.leadDays = Math.max(0, Math.round(+patch.leadDays || 0));
      if (patch.active !== undefined) row.active = patch.active !== false;
      row.updatedAt = Date.now(); return d;
    });
    return row;
  }
  function nextId(d, prefix) { d.seq = (+d.seq || 0) + 1; return id(prefix, d.seq); }
  /* Le prix qu'un fournisseur annonce pour un article (boutique : un produit
   * du catalogue). Rangé sur sa fiche, `quotes[itemId]`, pour mettre les
   * fournisseurs d'un article en concurrence (assets/stock/sourcing.js). Un prix
   * nul ou absent retire l'offre. 400 articles au plus par fiche. */
  function setQuote(supplierId, itemId, price) {
    supplierId = String(supplierId || ''); itemId = String(itemId || '').slice(0, 80);
    var mad = Math.round(Math.max(0, +price || 0) * 100) / 100; var row = null;
    if (!itemId) return null;
    store.update(function (d) {
      row = d.suppliers.find(function (s) { return s && s.id === supplierId; }) || null;
      if (!row) return d;
      var quotes = Object.assign({}, row.quotes && typeof row.quotes === 'object' ? row.quotes : {});
      if (mad > 0) quotes[itemId] = { price: mad, at: Date.now() }; else delete quotes[itemId];
      var keys = Object.keys(quotes);
      if (keys.length > 400) keys.sort(function (a, b) { return +(quotes[a].at || 0) - +(quotes[b].at || 0); }).slice(0, keys.length - 400).forEach(function (k) { delete quotes[k]; });
      row.quotes = quotes; row.updatedAt = Date.now(); return d;
    });
    return row;
  }
  function createOrder(input) {
    if (!ultra()) return { error: 'ultra-required' };
    input = input || {}; var lines = (input.lines || []).map(cleanLine).filter(function (x) { return x.itemId && x.qty > 0; });
    if (!input.supplierId || !lines.length) return { error: 'invalid-order' };
    var row; store.update(function (d) {
      var now = Date.now(); row = { id: nextId(d, 'po'), number: 'BC-' + String(d.seq).padStart(5, '0'), supplierId: String(input.supplierId), status: 'draft', currency: 'MAD', expectedDate: String(input.expectedDate || ''), note: String(input.note || '').slice(0, 500), lines: lines.map(function (x) { return Object.assign({}, x, { receivedQty: 0 }); }), createdAt: now, updatedAt: now };
      d.orders.unshift(row); return d;
    }); return row;
  }
  function markSent(orderId) {
    if (!ultra()) return { error: 'ultra-required' }; var hit = null;
    store.update(function (d) { hit = d.orders.find(function (x) { return x.id === orderId; }); if (hit && hit.status === 'draft') { hit.status = 'sent'; hit.sentAt = Date.now(); hit.updatedAt = hit.sentAt; } return d; });
    return hit;
  }
  function cancelOrder(orderId, reason) {
    if (!ultra()) return { error: 'ultra-required' }; var hit = null;
    store.update(function (d) {
      hit = d.orders.find(function (x) { return x.id === orderId; });
      if (hit && !['received', 'cancelled'].includes(hit.status)) {
        hit.status = 'cancelled'; hit.cancelReason = String(reason || '').slice(0, 240);
        hit.cancelledAt = Date.now(); hit.updatedAt = hit.cancelledAt;
      }
      return d;
    });
    return hit;
  }
  function economatReceiptLocation() {
    var inventory = window.KiwiInventory;
    return String(inventory && inventory.locationId && inventory.locationId() || 'principal').slice(0, 80);
  }
  /* Une boutique commande « Robe, M » et « Robe, L » : même article, deux lignes. Sans taille, la clé reste l'article. */
  function lineKey(x) { return String((x && x.itemId) || '') + (x && x.variantId ? '|' + x.variantId : ''); }
  function lineOf(list, x) {
    list = list || []; var key = lineKey(x);
    return list.find(function (l) { return lineKey(l) === key; }) || list.find(function (l) { return !l.variantId && String(l.itemId) === String(x.itemId); }) || null;
  }
  function writeReceipt(input, order) {
    input = input || {};
    var lines = (input.lines || []).map(cleanLine).filter(function (x) { return x.itemId && x.qty > 0; });
    if (!lines.length) return { error: 'invalid-receipt' };
    /* Identifiant déterministe (guichet unique) : rejouer le même dépôt
     * retrouve la même réception au lieu d'en créer une seconde. Sans
     * receiptId, comportement historique inchangé. */
    var fixedId = !order ? String(input.receiptId || '').slice(0, 80) : '';
    if (fixedId) {
      var prior = store.get().receipts.find(function (r) { return r && r.id === fixedId; });
      if (prior) return prior;
    }
    var gate = input.updateCosts || null; // {itemId: true} — restreint la MAJ des coûts (cases à cocher)
    var row; store.update(function (d) {
      if (fixedId) {
        var dup = d.receipts.find(function (x) { return x && x.id === fixedId; });
        if (dup) { row = dup; return d; }
        d.seq = (+d.seq || 0) + 1;
      }
      var liveOrder = order?.id ? d.orders.find(function (x) { return x.id === order.id; }) : null;
      var now = Date.now(); row = { id: fixedId || nextId(d, 'grn'), number: 'BR-' + String(d.seq).padStart(5, '0'), orderId: liveOrder?.id || '', supplierId: String(input.supplierId || liveOrder?.supplierId || ''), externalRef: String(input.externalRef || '').slice(0, 100), lines: lines, receivedAt: +input.receivedAt || now, receivedBy: String(input.receivedBy || '').slice(0, 100), createdAt: now, updatedAt: now };
      d.receipts.unshift(row);
      if (liveOrder) {
        lines.forEach(function (line) { var ol = lineOf(liveOrder.lines, line); var key = lineKey(line); var got = input.orderQty && input.orderQty[key] != null ? +input.orderQty[key] : line.qty; if (ol) ol.receivedQty = Math.round(((+ol.receivedQty || 0) + got) * 1000) / 1000; });
        var complete = liveOrder.lines.every(function (x) { return +x.receivedQty >= +x.qty; });
        liveOrder.status = complete ? 'received' : 'partial'; liveOrder.updatedAt = now;
      }
      return d;
    });
    lines.forEach(function (line, idx) {
      /* skipMovements : l'appelant est le seul propriétaire des mouvements
       * (guichet unique — le registre déduplique sur l'id du mouvement). */
      if (!input.skipMovements) {
        window.KiwiInventory?.add?.({ id: `inv-${row.id}-${idx}`, itemId: line.itemId, variantId: line.variantId, locationId: economatReceiptLocation(), qty: line.qty, reason: 'receipt', unitCost: line.unitCost || (input.orderQty ? null : 0), refType: 'receipt', refId: row.id, occurredTs: row.receivedAt, note: row.externalRef || row.number,
          meta: input.useBy && input.useBy[lineKey(line)] ? { expiresAt: input.useBy[lineKey(line)] } : null });   // la date limite du lot reçu
      }
      /* skipCosts : l'appelant applique ses propres règles (cases à cocher). */
      if (!input.skipCosts && line.unitCost > 0 && (!gate || gate[line.itemId])) window.KiwiCost?.setItemCost?.(line.itemId, line.unitCost, row.supplierId);
    });
    /* « Mettre à jour le coût » : l'ARTICLE prend aussi le prix reçu (même valeur
     * que la copie du coût), sinon le coût des plats restait sur l'ancien prix.
     * La page Stock l'écrit (stock.js › kiwi-article-cost) ; sans elle, rien ne casse. */
    var costed = input.skipCosts ? [] : lines.filter(function (line) { return line.unitCost > 0 && (!gate || gate[line.itemId]); })
      .map(function (line) { return { itemId: line.itemId, cost: line.unitCost }; });
    if (costed.length) { try { window.dispatchEvent(new CustomEvent('kiwi-article-cost', { detail: { lines: costed, receiptId: row.id } })); } catch (_) {} }
    return row;
  }
  function receiveDirect(input) { return writeReceipt(input || {}, null); }
  function receiveOrder(orderId, input) {
    if (!ultra()) return { error: 'ultra-required' };
    var order = store.get().orders.find(function (x) { return x.id === orderId; });
    if (!order || ['cancelled', 'received'].includes(order.status)) return { error: 'invalid-order-state' };
    input = Object.assign({}, input || {}, { supplierId: order.supplierId }); return writeReceipt(input, order);
  }
  /* Recevoir une commande depuis le tableau de bord, quel que soit le forfait. La commande compte en
     conditionnements (« 2 packs de 6 L »), le stock en unités : 12 L entrent, et le reste à
     recevoir se lit toujours en packs. */
  function receivePurchase(orderId, input) {
    input = input || {};
    var order = store.get().orders.find(function (x) { return x.id === orderId; });
    if (!order || ['cancelled', 'received'].includes(order.status)) return { error: 'invalid-order-state' };
    var orderQty = {}, useBy = {};
    var lines = (input.lines || []).map(function (l) {
      var ol = l ? lineOf(order.lines, l) : null, qty = +(l && l.qty) || 0;
      if (!ol || !(qty > 0)) return null;
      var f = +ol.factor > 0 ? +ol.factor : 1; orderQty[lineKey(ol)] = qty; if (/^\d{4}-\d\d-\d\d$/.test(l.dlc || '')) useBy[lineKey(ol)] = new Date(l.dlc + 'T23:59:59').getTime();
      return { itemId: ol.itemId, variantId: ol.variantId, name: ol.name, qty: qty * f, unit: ol.stockUnit || ol.unit, unitCost: (+l.price || 0) / f };
    }).filter(Boolean);
    return writeReceipt({ supplierId: order.supplierId, lines: lines, orderQty: orderQty, useBy: useBy, receivedAt: input.receivedAt, receivedBy: input.receivedBy, skipMovements: input.skipMovements, skipCosts: input.skipCosts }, order);
  }
  function returnToSupplier(input) {
    input = input || {};
    var lines = (input.lines || []).map(cleanLine).filter(function (x) { return x.itemId && x.qty > 0; });
    if (!input.supplierId || !lines.length) return { error: 'invalid-return' };
    var row;
    store.update(function (d) {
      var now = Date.now(); row = { id: nextId(d, 'ret'), number: 'RF-' + String(d.seq).padStart(5, '0'),
        supplierId: String(input.supplierId), externalRef: String(input.externalRef || '').slice(0, 100), note: String(input.note || '').slice(0, 500),
        lines: lines, returnedAt: +input.returnedAt || now, createdAt: now, updatedAt: now };
      if (!Array.isArray(d.returns)) d.returns = [];
      d.returns.unshift(row); return d;
    });
    lines.forEach(function (line, idx) {
      if (input.skipMovements) return;
      window.KiwiInventory?.add?.({ id: `inv-${row.id}-${idx}`, itemId: line.itemId, variantId: line.variantId, locationId: economatReceiptLocation(), qty: -line.qty,
        reason: 'supplier-return', unitCost: line.unitCost || null, refType: 'supplier-return', refId: row.id, occurredTs: row.returnedAt, note: row.externalRef || row.number });
    });
    return row;
  }
  function attachInvoice(input) {
    if (!ultra()) return { error: 'ultra-required' };
    input = input || {}; var lines = (input.lines || []).map(cleanLine).filter(function (x) { return x.itemId && x.qty > 0; });
    if (!input.supplierId || !lines.length) return { error: 'invalid-invoice' };
    /* Identifiant déterministe (guichet unique) : rejouer retrouve la facture.
     * Le rapprochement est recalculé (déterministe lui aussi). */
    var fixedId = String(input.invoiceId || '').slice(0, 80);
    if (fixedId) {
      var prior = store.get().invoices.find(function (v) { return v && v.id === fixedId; });
      if (prior) { prior.match = matchInvoice(prior.id); return prior; }
    }
    var row; store.update(function (d) {
      if (fixedId) {
        var dup = d.invoices.find(function (x) { return x && x.id === fixedId; });
        if (dup) { row = dup; return d; }
      }
      var now = Date.now(); row = { id: fixedId || nextId(d, 'inv'), number: String(input.number || ('FA-' + d.seq)).slice(0, 100), supplierId: String(input.supplierId), orderId: String(input.orderId || ''), receiptId: String(input.receiptId || ''), lines: lines, status: 'received', issuedAt: +input.issuedAt || now, createdAt: now, updatedAt: now }; d.invoices.unshift(row); return d; });
    row.match = matchInvoice(row.id); return row;
  }
  function matchInvoice(invoiceId) {
    var d = store.get(); var inv = d.invoices.find(function (x) { return x.id === invoiceId; }); if (!inv) return null;
    var order = d.orders.find(function (x) { return x.id === inv.orderId; });
    var receipt = d.receipts.find(function (x) { return x.id === inv.receiptId; });
    var issues = [];
    inv.lines.forEach(function (ln) {
      var po = order?.lines.find(function (x) { return x.itemId === ln.itemId; });
      var grn = receipt?.lines.find(function (x) { return x.itemId === ln.itemId; });
      if (!po) issues.push({ itemId: ln.itemId, type: 'not-ordered' });
      else if (Math.abs(ln.unitCost - po.unitCost) > 0.01) issues.push({ itemId: ln.itemId, type: 'price', ordered: po.unitCost, invoiced: ln.unitCost });
      if (!grn || Math.abs(ln.qty - grn.qty) > 0.001) issues.push({ itemId: ln.itemId, type: 'quantity', received: grn?.qty || 0, invoiced: ln.qty });
    });
    var result = { ok: !!order && !!receipt && !issues.length, issues: issues, checkedAt: Date.now() };
    store.update(function (x) { var live = x.invoices.find(function (y) { return y.id === invoiceId; }); if (live) { live.match = result; live.status = result.ok ? 'matched' : 'exception'; live.updatedAt = result.checkedAt; } return x; });
    return result;
  }
  function message(orderId) {
    var d = store.get(); var o = d.orders.find(function (x) { return x.id === orderId; }); if (!o) return '';
    var s = d.suppliers.find(function (x) { return x.id === o.supplierId; });
    return [`Bonjour ${s?.name || ''},`, `Commande ${o.number}`, ...o.lines.map(function (x) { return `• ${x.name || x.itemId} · ${x.qty} ${x.unit}`; }), o.expectedDate ? `Livraison souhaitée : ${o.expectedDate}` : '', 'Merci.'].filter(Boolean).join('\n');
  }

  window.KiwiProcurement = { store: store, lineKey: lineKey, isUltra: ultra, addSupplier: addSupplier, updateSupplier: updateSupplier, setQuote: setQuote, createOrder: createOrder, markSent: markSent, cancelOrder: cancelOrder, receiveDirect: receiveDirect, receiveOrder: receiveOrder, receivePurchase: receivePurchase, returnToSupplier: returnToSupplier, attachInvoice: attachInvoice, matchInvoice: matchInvoice, message: message, doc: function () { return store.get(); } };
})();
