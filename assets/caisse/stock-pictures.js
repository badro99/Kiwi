/* Caisse · Stock en photos · commander et recevoir la marchandise en touchant des photos.
 *
 * Propriétaire, 15 décembre 2026 : « que même un enfant de cinq ans comprenne ».
 * Interrupteur God mode `features.stockPictures` (restaurant, Amira Café d'abord) :
 * quand il est allumé, le bouton Stock de la caisse ouvre cet écran ; l'ancien
 * écran (Vue d'ensemble, Articles, Inventaire, Pertes) reste à un geste,
 * « Stock détaillé ».
 *
 * Rien de nouveau côté données, on réutilise ce qui existe :
 *   - les articles sont ceux que le patron a créés (document `stock`, lu par
 *     KiwiCaisseStock) : l'équipe ne commande jamais un article inconnu ;
 *   - l'unité de commande est celle de la fiche fournisseur (purchaseUnit,
 *     factor) : un « + » sur un pack de 6 L compte 6 L en stock ;
 *   - une commande est un bon du document `procurement` (KiwiProcurement.store),
 *     le même que lit la page Stock › Commandes du tableau de bord, marqué
 *     origin:'caisse' ; elle part au fournisseur sur WhatsApp (texte du bon) ou
 *     en PDF (assets/stock-pics.js) ;
 *   - une réception écrit les mêmes mouvements `receipt` que la réception de
 *     caisse (KiwiCaisseStock.move, ids stables, code responsable si le serveur
 *     le demande) et un bon de réception `procurement` ; le prix saisi devient
 *     le dernier prix de la fiche fournisseur ;
 *   - un prix plus de 20 % au-dessus du dernier est noté sur la réception
 *     (priceAlerts) : la cloche du patron le montre (functions/api/notifications.js).
 *
 * Même plan que l'ancien écran Stock (z-index 39) : le verrou de la caisse (480), le code
 * responsable et les toasts passent toujours devant.
 *
 * Chargé à la première ouverture (data-caisse-lazy="stock-pictures"), avec
 * assets/stock-pics.js (photos, bon de commande). */
(function () {
  'use strict';
  if (window.openStockPictures) return;

  var ICON = {
    add: 'M440-440H200v-80h240v-240h80v240h240v80H520v240h-80v-240Z',
    remove: 'M200-440v-80h560v80H200Z',
    close: 'm256-200-56-56 224-224-224-224 56-56 224 224 224-224 56 56-224 224 224 224-56 56-224-224-224 224Z',
    arrow_back: 'm313-440 224 224-57 56-320-320 320-320 57 56-224 224h487v80H313Z',
    shopping_cart: 'M223.5-103.5Q200-127 200-160t23.5-56.5Q247-240 280-240t56.5 23.5Q360-193 360-160t-23.5 56.5Q313-80 280-80t-56.5-23.5Zm400 0Q600-127 600-160t23.5-56.5Q647-240 680-240t56.5 23.5Q760-193 760-160t-23.5 56.5Q713-80 680-80t-56.5-23.5ZM246-720l96 200h280l110-200H246Zm-38-80h590q23 0 35 20.5t1 41.5L692-482q-11 20-29.5 31T622-440H324l-44 80h480v80H280q-45 0-68-39.5t-2-78.5l54-98-144-304H40v-80h130l38 80Zm134 280h280-280Z',
    local_shipping: 'M155-195q-35-35-35-85H40v-440q0-33 23.5-56.5T120-800h560v160h120l120 160v200h-80q0 50-35 85t-85 35q-50 0-85-35t-35-85H360q0 50-35 85t-85 35q-50 0-85-35Zm113.5-56.5Q280-263 280-280t-11.5-28.5Q257-320 240-320t-28.5 11.5Q200-297 200-280t11.5 28.5Q223-240 240-240t28.5-11.5ZM120-360h32q17-18 39-29t49-11q27 0 49 11t39 29h272v-360H120v360Zm628.5 108.5Q760-263 760-280t-11.5-28.5Q737-320 720-320t-28.5 11.5Q680-297 680-280t11.5 28.5Q703-240 720-240t28.5-11.5ZM680-440h170l-90-120h-80v120ZM360-540Z',
    check: 'M382-240 154-468l57-57 171 171 367-367 57 57-424 424Z',
    chat: 'M240-400h320v-80H240v80Zm0-120h480v-80H240v80Zm0-120h480v-80H240v80ZM80-80v-720q0-33 23.5-56.5T160-880h640q33 0 56.5 23.5T880-800v480q0 33-23.5 56.5T800-240H240L80-80Zm126-240h594v-480H160v525l46-45Zm-46 0v-480 480Z',
    description: 'M320-240h320v-80H320v80Zm0-160h320v-80H320v80ZM240-80q-33 0-56.5-23.5T160-160v-640q0-33 23.5-56.5T240-880h320l240 240v480q0 33-23.5 56.5T720-80H240Zm280-520v-200H240v640h480v-440H520ZM240-800v200-200 640-640Z',
    inventory_2: 'M200-80q-33 0-56.5-23.5T120-160v-451q-18-11-29-28.5T80-680v-120q0-33 23.5-56.5T160-880h640q33 0 56.5 23.5T880-800v120q0 23-11 40.5T840-611v451q0 33-23.5 56.5T760-80H200Zm0-520v440h560v-440H200Zm-40-80h640v-120H160v120Zm200 280h240v-80H360v80Zm120 20Z',
    done_all: 'M268-240 42-466l57-56 170 170 56 56-57 56Zm226 0L268-466l56-57 170 170 368-368 56 57-424 424Zm0-226-57-56 198-198 57 56-198 198Z',
    warning: 'm40-120 440-760 440 760H40Zm138-80h604L480-720 178-200Zm330.5-51.5Q520-263 520-280t-11.5-28.5Q497-320 480-320t-28.5 11.5Q440-297 440-280t11.5 28.5Q463-240 480-240t28.5-11.5ZM440-360h80v-200h-80v200Zm40-100Z',
    chevron_right: 'M504-480 320-664l56-56 240 240-240 240-56-56 184-184Z',
    edit_note: 'M160-400v-80h280v80H160Zm0-160v-80h440v80H160Zm0-160v-80h440v80H160Zm360 560v-123l221-220q9-9 20-13t22-4q12 0 23 4.5t20 13.5l37 37q8 9 12.5 20t4.5 22q0 11-4 22.5T863-380L643-160H520Zm300-263-37-37 37 37ZM580-220h38l121-122-18-19-19-18-122 121v38Zm141-141-19-18 37 37-18-19Z',
    calendar_month: 'M200-80q-33 0-56.5-23.5T120-160v-560q0-33 23.5-56.5T200-800h40v-80h80v80h320v-80h80v80h40q33 0 56.5 23.5T840-720v560q0 33-23.5 56.5T760-80H200Zm0-80h560v-400H200v400Zm0-480h560v-80H200v80Zm0 0v-80 80Zm280 240q-17 0-28.5-11.5T440-440q0-17 11.5-28.5T480-480q17 0 28.5 11.5T520-440q0 17-11.5 28.5T480-400Zm-188.5-11.5Q280-423 280-440t11.5-28.5Q303-480 320-480t28.5 11.5Q360-457 360-440t-11.5 28.5Q337-400 320-400t-28.5-11.5ZM640-400q-17 0-28.5-11.5T600-440q0-17 11.5-28.5T640-480q17 0 28.5 11.5T680-440q0 17-11.5 28.5T640-400ZM480-240q-17 0-28.5-11.5T440-280q0-17 11.5-28.5T480-320q17 0 28.5 11.5T520-280q0 17-11.5 28.5T480-240Zm-188.5-11.5Q280-263 280-280t11.5-28.5Q303-320 320-320t28.5 11.5Q360-297 360-280t-11.5 28.5Q337-240 320-240t-28.5-11.5ZM640-240q-17 0-28.5-11.5T600-280q0-17 11.5-28.5T640-320q17 0 28.5 11.5T680-280q0 17-11.5 28.5T640-240Z',
  };
  function ic(name, size) {
    var d = ICON[name]; if (!d) return '';
    var s = size || 24;
    return '<svg class="skp-i" width="' + s + '" height="' + s + '" viewBox="0 -960 960 960" aria-hidden="true" fill="currentColor"><path d="' + d + '"/></svg>';
  }

  /* ---------- langue ---------- */
  var T = {
    fr: {
      title: 'Stock', order: 'Commander', orderSub: 'Choisir ce qu’il faut acheter', receive: 'Recevoir', receiveSub: 'La marchandise est arrivée',
      detailed: 'Stock détaillé', close: 'Fermer', back: 'Retour', all: 'Tout', empty: 'Aucun article. Le patron les ajoute dans le tableau de bord, page Stock.',
      seeOrder: 'Voir la commande', items: function (n) { return n + (n > 1 ? ' articles' : ' article'); }, pending: function (n) { return n ? n + (n > 1 ? ' commandes à recevoir' : ' commande à recevoir') : 'Aucune commande en attente'; },
      review: 'Ma commande', supplier: 'Fournisseur', noSupplier: 'Sans fournisseur', deliver: 'Livraison souhaitée', note: 'Note pour le fournisseur', saveOrders: 'Valider la commande',
      sendTitle: 'Envoyer aux fournisseurs', sendWa: 'Envoyer sur WhatsApp', sendPdf: 'PDF', sent: 'Envoyée', phoneAsk: 'Numéro WhatsApp du fournisseur', phoneSave: 'Enregistrer', phoneBad: 'Numéro invalide', done: 'Terminé',
      waOpen: 'WhatsApp est ouvert : appuyez sur Envoyer.', waFail: 'Impossible d’ouvrir WhatsApp sur cet appareil.', pdfFail: 'Le PDF n’a pas pu être créé.', pdfMaking: 'Création du PDF…',
      myOrders: 'Mes commandes', noOrders: 'Aucune commande à recevoir.', noOrder: 'Recevoir sans commande', noOrderSub: 'Une livraison que vous n’avez pas commandée ici',
      ordered: 'Commandé', received: 'Reçu', price: 'Prix', per: 'le', date: 'Date de réception', allReceived: 'Tout est reçu', validate: 'Valider la réception', next: 'Suivant',
      recvDone: 'Réception enregistrée', stockUp: function (n) { return 'Stock mis à jour · ' + n + (n > 1 ? ' articles' : ' article'); },
      priceUp: 'Prix en hausse', priceUpSub: 'Le patron est prévenu dans son tableau de bord.', was: 'avant',
      orderSaved: function (n) { return n > 1 ? n + ' commandes enregistrées' : 'Commande enregistrée'; }, partial: 'Partielle', status: { draft: 'À envoyer', sent: 'Envoyée', partial: 'Partielle' },
      pickSome: 'Touchez une photo pour ajouter.', refused: 'Réception refusée · vérifie la quantité et réessaie.', approve: function (n) { return n > 1 ? 'Valider ' + n + ' mouvements de stock' : 'Valider un mouvement de stock'; },
      approved: 'Réception validée par le responsable.', approveLater: 'Le responsable devra valider cette réception.', offline: 'Le stock n’est pas encore prêt. Réessayez dans un instant.',
      today: 'Aujourd’hui', by: 'par',
    },
    en: {
      title: 'Stock', order: 'Order', orderSub: 'Pick what we need to buy', receive: 'Receive', receiveSub: 'The goods have arrived',
      detailed: 'Detailed stock', close: 'Close', back: 'Back', all: 'All', empty: 'No items yet. The owner adds them on the dashboard, Stock page.',
      seeOrder: 'See the order', items: function (n) { return n + (n > 1 ? ' items' : ' item'); }, pending: function (n) { return n ? n + (n > 1 ? ' orders to receive' : ' order to receive') : 'No order waiting'; },
      review: 'My order', supplier: 'Supplier', noSupplier: 'No supplier', deliver: 'Delivery date', note: 'Note for the supplier', saveOrders: 'Confirm the order',
      sendTitle: 'Send to suppliers', sendWa: 'Send on WhatsApp', sendPdf: 'PDF', sent: 'Sent', phoneAsk: 'Supplier WhatsApp number', phoneSave: 'Save', phoneBad: 'Invalid number', done: 'Done',
      waOpen: 'WhatsApp is open: tap Send.', waFail: 'WhatsApp cannot open on this device.', pdfFail: 'The PDF could not be created.', pdfMaking: 'Creating the PDF…',
      myOrders: 'My orders', noOrders: 'No order to receive.', noOrder: 'Receive without an order', noOrderSub: 'A delivery that was not ordered here',
      ordered: 'Ordered', received: 'Received', price: 'Price', per: 'per', date: 'Date received', allReceived: 'Everything arrived', validate: 'Confirm receipt', next: 'Next',
      recvDone: 'Receipt saved', stockUp: function (n) { return 'Stock updated · ' + n + (n > 1 ? ' items' : ' item'); },
      priceUp: 'Price went up', priceUpSub: 'The owner is notified on the dashboard.', was: 'before',
      orderSaved: function (n) { return n > 1 ? n + ' orders saved' : 'Order saved'; }, partial: 'Partial', status: { draft: 'To send', sent: 'Sent', partial: 'Partial' },
      pickSome: 'Tap a picture to add it.', refused: 'Receipt refused · check the quantity and try again.', approve: function (n) { return n > 1 ? 'Approve ' + n + ' stock movements' : 'Approve a stock movement'; },
      approved: 'Receipt approved by the manager.', approveLater: 'A manager will need to approve this receipt.', offline: 'Stock is not ready yet. Try again in a moment.',
      today: 'Today', by: 'by',
    },
    ar: {
      title: 'المخزون', order: 'طلب', orderSub: 'اختر ما يجب شراؤه', receive: 'استلام', receiveSub: 'وصلت السلعة',
      detailed: 'المخزون المفصل', close: 'إغلاق', back: 'رجوع', all: 'الكل', empty: 'لا توجد مواد. يضيفها المالك من لوحة التحكم، صفحة المخزون.',
      seeOrder: 'عرض الطلب', items: function (n) { return n + ' مادة'; }, pending: function (n) { return n ? n + ' طلبات للاستلام' : 'لا يوجد طلب في الانتظار'; },
      review: 'طلبي', supplier: 'المورد', noSupplier: 'بدون مورد', deliver: 'تاريخ التسليم', note: 'ملاحظة للمورد', saveOrders: 'تأكيد الطلب',
      sendTitle: 'إرسال للموردين', sendWa: 'إرسال عبر واتساب', sendPdf: 'PDF', sent: 'أُرسل', phoneAsk: 'رقم واتساب المورد', phoneSave: 'حفظ', phoneBad: 'رقم غير صالح', done: 'تم',
      waOpen: 'واتساب مفتوح: اضغط إرسال.', waFail: 'تعذر فتح واتساب على هذا الجهاز.', pdfFail: 'تعذر إنشاء ملف PDF.', pdfMaking: 'جارٍ إنشاء PDF…',
      myOrders: 'طلباتي', noOrders: 'لا يوجد طلب للاستلام.', noOrder: 'استلام بدون طلب', noOrderSub: 'سلعة وصلت دون طلب من هنا',
      ordered: 'المطلوب', received: 'المستلم', price: 'الثمن', per: 'لكل', date: 'تاريخ الاستلام', allReceived: 'وصل كل شيء', validate: 'تأكيد الاستلام', next: 'التالي',
      recvDone: 'تم تسجيل الاستلام', stockUp: function (n) { return 'تم تحديث المخزون · ' + n + ' مادة'; },
      priceUp: 'ارتفاع في الثمن', priceUpSub: 'تم إشعار المالك في لوحة التحكم.', was: 'قبل',
      orderSaved: function () { return 'تم حفظ الطلب'; }, partial: 'جزئي', status: { draft: 'للإرسال', sent: 'أُرسل', partial: 'جزئي' },
      pickSome: 'المس صورة لإضافتها.', refused: 'رُفض الاستلام · تحقق من الكمية وأعد المحاولة.', approve: function (n) { return 'اعتماد ' + n + ' حركة مخزون'; },
      approved: 'اعتمد المسؤول الاستلام.', approveLater: 'يجب أن يعتمد المسؤول هذا الاستلام.', offline: 'المخزون غير جاهز بعد. أعد المحاولة بعد لحظة.',
      today: 'اليوم', by: 'بواسطة',
    },
  };
  function lang() { try { var l = window.KiwiCaisseLang && window.KiwiCaisseLang.get && window.KiwiCaisseLang.get(); return T[l] ? l : 'fr'; } catch (_) { return 'fr'; } }
  function t(k, n) { var v = (T[lang()] || T.fr)[k]; if (v == null) v = T.fr[k]; return typeof v === 'function' ? v(n) : v; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]; }); }
  function num(v) { var n = parseFloat(String(v == null ? '' : v).replace(',', '.')); return isFinite(n) ? n : 0; }
  function round(n, k) { var f = Math.pow(10, k == null ? 3 : k); return Math.round((+n || 0) * f) / f; }
  function qty(n) { return String(round(n)).replace('.', lang() === 'en' ? '.' : ','); }
  function mad(n) { try { if (window.KiwiNumber && window.KiwiNumber.money) return window.KiwiNumber.money(n); } catch (_) {} return String(round(n, 2)).replace('.', ',') + ' MAD'; }
  function toast(msg) { try { if (typeof window.toast === 'function') { window.toast(msg); return; } } catch (_) {} try { console.info(msg); } catch (_) {} }
  function cashier() { var c = window.currentCashier; return c && typeof c === 'object' ? { id: String(c.id || ''), name: String(c.name || '') } : { id: '', name: '' }; }
  function todayIso() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function opId(prefix) { return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

  /* ---------- le kit (photos, bon de commande) ---------- */
  var kitLoading = null;
  function kit() {
    if (window.KiwiStockPics) return Promise.resolve(window.KiwiStockPics);
    if (!kitLoading) kitLoading = new Promise(function (ok, ko) {
      var link = document.querySelector('[data-caisse-lazy="stock-pics"]');
      var s = document.createElement('script'); s.src = link ? link.getAttribute('href') : '/assets/stock-pics.js';
      s.onload = function () { ok(window.KiwiStockPics); }; s.onerror = function () { kitLoading = null; s.remove(); ko(new Error('stock-pics')); };
      document.head.appendChild(s);
    });
    return kitLoading;
  }
  var K = null;

  /* ---------- les données ---------- */
  function stock() { return window.KiwiCaisseStock || null; }
  function proc() { return window.KiwiProcurement || null; }
  function overlayOv() {
    /* itemOv (photoKey, cartes fournisseur) n'est pas dans snapshot() : on lit la copie locale du document stock. */
    try { var slug = stock() && stock().slug && stock().slug(); var raw = slug && localStorage.getItem('kiwi:stockOverlay:' + slug); var d = raw ? JSON.parse(raw) : null; return (d && d.itemOv) || {}; } catch (_) { return {}; }
  }
  function cardsFor(sub, ov) {
    var a = (ov && Array.isArray(ov.suppliers) && ov.suppliers.length ? ov.suppliers : (sub && Array.isArray(sub.suppliers) ? sub.suppliers : [])).filter(Boolean);
    return a.slice().sort(function (x, y) { return (+x.rank || 99) - (+y.rank || 99); });
  }
  function articles() {
    var S = stock(); if (!S) return [];
    var snap = {}; try { snap = S.snapshot() || {}; } catch (_) {}
    var subs = new Map((snap.subcategories || []).map(function (s) { return [String(s.id), s]; }));
    var ovs = overlayOv();
    return (S.items() || []).filter(function (it) { return it && it.id && !/^test smoke/i.test(it.name); }).map(function (it) {
      var ov = ovs[it.id] || {}, sub = subs.get(String(it.id));
      var cards = cardsFor(sub, ov);
      var main = cards.find(function (c) { return it.supplier && String(c.supplierName || '').trim().toLowerCase() === it.supplier.trim().toLowerCase(); }) || cards[0] || null;
      var unit = it.unit || 'unité';
      var pu = (main && main.purchaseUnit) || unit, factor = main && +main.factor > 0 ? +main.factor : 1;
      var art = { id: it.id, name: it.name, unit: unit, cat: it.cat, stock: it.stock, par: it.par, cost: it.cost,
        supplierName: (main && main.supplierName) || it.supplier || '', purchaseUnit: pu, factor: factor,
        lastPrice: main && +main.defaultPrice > 0 ? +main.defaultPrice : (it.cost > 0 ? it.cost * factor : 0),
        photoKey: ov.photoKey || '' };
      art.packText = factor !== 1 ? pu + ' (' + qty(factor) + ' ' + unit + ')' : pu;
      art.photo = K ? K.photoKey(art) : '';
      art.family = K ? K.familyOf(art) : 'autres';
      return art;
    }).sort(function (a, b) { return a.name.localeCompare(b.name, 'fr'); });
  }
  function suppliersAll() {
    var out = [], seen = new Map();
    var S = stock(), P = proc();
    try { (S && S.suppliers() || []).forEach(function (s) { if (!s || !s.name) return; var row = { id: String(s.id || ''), name: String(s.name), phone: String(s.contact || s.phone || '') }; seen.set(row.name.toLowerCase(), row); out.push(row); }); } catch (_) {}
    try { ((P && P.doc().suppliers) || []).forEach(function (s) {
      if (!s || !s.name || s.active === false) return; var hit = seen.get(String(s.name).toLowerCase()) || out.find(function (r) { return r.id && r.id === s.id; });
      if (hit) { if (s.phone) hit.phone = s.phone; if (!hit.id) hit.id = s.id; return; }
      var row = { id: String(s.id), name: String(s.name), phone: String(s.phone || '') }; seen.set(row.name.toLowerCase(), row); out.push(row);
    }); } catch (_) {}
    /* Un fournisseur qui n'existe que sur la fiche d'un article (Amira : « Dépôt gaz & charbon ») reste choisissable. */
    try { ((S && S.snapshot().subcategories) || []).forEach(function (sub) {
      (sub && Array.isArray(sub.suppliers) ? sub.suppliers : []).forEach(function (c) {
        var name = String((c && c.supplierName) || '').trim(); if (!name || seen.has(name.toLowerCase())) return;
        var row = { id: '', name: name, phone: '' }; seen.set(name.toLowerCase(), row); out.push(row);
      });
    }); } catch (_) {}
    return out;
  }
  function supplierByName(name) { var n = String(name || '').trim().toLowerCase(); return suppliersAll().find(function (s) { return s.name.toLowerCase() === n; }) || null; }
  /* La fiche procurement du fournisseur (même id que la page Stock quand il existe). */
  function ensureSupplier(sup) {
    var P = proc(); if (!P || !sup || !sup.name) return '';
    var d = P.doc(), name = sup.name.trim().toLowerCase();
    var hit = (d.suppliers || []).find(function (s) { return s && (s.id === sup.id || String(s.name || '').trim().toLowerCase() === name); });
    if (hit) return hit.id;
    var row = P.addSupplier({ id: sup.id || undefined, name: sup.name, phone: sup.phone || '' });
    return row ? row.id : '';
  }
  function openOrders() {
    var P = proc(); if (!P) return [];
    return ((P.doc().orders) || []).filter(function (o) { return o && ['draft', 'sent', 'partial'].indexOf(o.status) >= 0; });
  }
  function supplierName(id) { var P = proc(); var s = P && (P.doc().suppliers || []).find(function (x) { return x.id === id; }); return s ? s.name : ''; }

  /* ---------- état de l'écran ---------- */
  var st = { step: 'home', fam: 'all', cart: {}, mode: 'order', groups: [], saved: [], orderId: '', recv: [], date: todayIso(), recvSupplier: '', result: null };
  var root = null;

  function css() {
    if (document.getElementById('skp-style')) return;
    var s = document.createElement('style'); s.id = 'skp-style';
    s.textContent = [
      '.skp{--skp-bg:var(--paper,#F7F5F0);--skp-fg:var(--ink,#0A0F0D);--skp-card:color-mix(in srgb,var(--skp-fg) 5%,var(--skp-bg));--skp-line:color-mix(in srgb,var(--skp-fg) 12%,transparent);--skp-soft:color-mix(in srgb,var(--skp-fg) 7%,transparent);--skp-acc:var(--atlas,#0B6E4F);--skp-acc-soft:color-mix(in srgb,var(--skp-acc) 18%,var(--skp-card));--skp-on-acc:#F7F5F0;position:fixed;inset:0;z-index:39;background:var(--skp-bg);color:var(--skp-fg);display:none;flex-direction:column;font-family:inherit;}',
      '.skp.is-open{display:flex;}',
      '.skp-i{flex:none;}',
      '.skp-head{display:flex;align-items:center;gap:12px;padding:14px 18px;border-bottom:1px solid var(--skp-line);min-height:68px;}',
      '.skp-head h2{margin:0;font-size:24px;font-weight:700;flex:1;letter-spacing:-.01em;}',
      '.skp-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:52px;padding:0 20px;border-radius:16px;border:1px solid var(--skp-line);background:var(--skp-card);color:inherit;font:inherit;font-size:16px;font-weight:600;cursor:pointer;}',
      '.skp-btn.primary{background:var(--skp-acc);border-color:var(--skp-acc);color:var(--skp-on-acc);}',
      '.skp-btn.wa{background:var(--skp-acc);border-color:var(--skp-acc);color:var(--skp-on-acc);}',
      '.skp-btn.big{min-height:64px;font-size:19px;border-radius:20px;}',
      '.skp-btn:disabled{opacity:.45;cursor:default;}',
      '.skp-icon{width:52px;min-width:52px;padding:0;}',
      '.skp-body{flex:1;overflow:auto;padding:18px;-webkit-overflow-scrolling:touch;}',
      '.skp-home{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:18px;max-width:980px;margin:6vh auto 0;}',
      '.skp-door{display:flex;flex-direction:column;align-items:flex-start;gap:14px;padding:30px;border-radius:28px;border:1px solid var(--skp-line);background:var(--skp-card);cursor:pointer;text-align:start;font:inherit;color:inherit;min-height:240px;}',
      '.skp-door .skp-i{width:88px;height:88px;padding:18px;border-radius:20px;background:var(--skp-acc-soft);color:var(--skp-acc);box-sizing:border-box;}',
      '.skp-door b{font-size:30px;font-weight:700;}',
      '.skp-door span{font-size:16px;opacity:.7;}',
      '.skp-door em{font-style:normal;font-size:15px;font-weight:600;color:var(--skp-acc);margin-top:auto;}',
      '.skp-chips{display:flex;gap:10px;overflow-x:auto;padding:12px 18px;border-bottom:1px solid var(--skp-soft);scrollbar-width:none;}',
      '.skp-chip{flex:none;min-height:48px;padding:0 18px;border-radius:999px;border:1px solid var(--skp-line);background:var(--skp-card);font:inherit;font-size:16px;font-weight:600;color:inherit;cursor:pointer;}',
      '.skp-chip.on{background:var(--skp-fg);color:var(--skp-bg);border-color:var(--skp-fg);}',
      '.skp-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(168px,1fr));gap:14px;}',
      '.skp-card{position:relative;display:flex;flex-direction:column;align-items:center;gap:6px;padding:12px 10px 10px;border-radius:22px;background:var(--skp-card);border:2px solid transparent;box-shadow:0 1px 0 var(--skp-soft);}',
      '.skp-card.on{border-color:var(--skp-acc);background:var(--skp-acc-soft);}',
      '.skp-pic{width:100%;aspect-ratio:1;display:flex;align-items:center;justify-content:center;border:0;background:none;padding:0;cursor:pointer;}',
      '.skp-pic img{width:88%;height:88%;object-fit:contain;}',
      '.skp-pic .skp-letter{width:70%;aspect-ratio:1;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:44px;font-weight:700;background:var(--skp-acc-soft);color:var(--skp-acc);}',
      '.skp-name{font-size:16px;font-weight:600;text-align:center;line-height:1.2;min-height:2.4em;display:flex;align-items:center;}',
      '.skp-unit{font-size:13px;opacity:.65;text-align:center;}',
      '.skp-step{display:flex;align-items:center;justify-content:space-between;gap:6px;width:100%;margin-top:4px;}',
      '.skp-step button{width:52px;height:52px;border-radius:16px;border:0;background:var(--skp-soft);color:inherit;display:flex;align-items:center;justify-content:center;cursor:pointer;}',
      '.skp-step button.plus{background:var(--skp-acc);color:var(--skp-on-acc);}',
      '.skp-step b{font-size:24px;font-weight:700;min-width:40px;text-align:center;font-variant-numeric:tabular-nums;}',
      '.skp-badge{position:absolute;top:10px;inset-inline-end:10px;min-width:34px;height:34px;padding:0 8px;border-radius:17px;background:var(--skp-acc);color:var(--skp-on-acc);font-weight:700;font-size:17px;display:flex;align-items:center;justify-content:center;}',
      '.skp-foot{display:flex;gap:12px;align-items:center;padding:14px 18px;border-top:1px solid var(--skp-line);background:var(--skp-bg);}',
      '.skp-foot .grow{flex:1;}',
      '.skp-hint{font-size:16px;opacity:.65;}',
      '.skp-sec{max-width:880px;margin:0 auto 22px;background:var(--skp-card);border-radius:24px;padding:18px;border:1px solid var(--skp-line);}',
      '.skp-sec h3{margin:0 0 12px;font-size:20px;font-weight:700;display:flex;align-items:center;gap:10px;}',
      '.skp-row{display:flex;align-items:center;gap:12px;padding:10px 0;border-top:1px solid var(--skp-line);}',
      '.skp-row:first-of-type{border-top:0;}',
      '.skp-row img,.skp-row .skp-mini{width:56px;height:56px;object-fit:contain;flex:none;}',
      '.skp-row .skp-mini{border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:22px;background:var(--skp-acc-soft);color:var(--skp-acc);}',
      '.skp-row .txt{flex:1;min-width:0;}',
      '.skp-row .txt b{display:block;font-size:17px;}',
      '.skp-row .txt small{display:block;font-size:13px;opacity:.65;}',
      '.skp-row .skp-step{width:auto;margin:0;}',
      '.skp-field{display:flex;flex-direction:column;gap:6px;margin:12px 0 0;font-size:14px;font-weight:600;}',
      '.skp-field input,.skp-field select,.skp-price,.skp select{min-height:52px;border-radius:14px;border:1px solid var(--skp-line);padding:0 14px;font:inherit;font-size:18px;background:var(--skp-card);color:inherit;}',
      '.skp-price{width:118px;text-align:end;font-variant-numeric:tabular-nums;}',
      '.skp-price.up{border-color:#b45309;background:#fff1e0;color:#7a3d00;}',
      '.skp-acts{display:flex;flex-wrap:wrap;gap:10px;margin-top:14px;}',
      '.skp-list{max-width:880px;margin:0 auto;display:flex;flex-direction:column;gap:12px;}',
      '.skp-ord{display:flex;align-items:center;gap:14px;padding:18px;border-radius:22px;background:var(--skp-card);border:1px solid var(--skp-line);cursor:pointer;font:inherit;color:inherit;text-align:start;width:100%;}',
      '.skp-ord .txt{flex:1;}',
      '.skp-ord .txt b{display:block;font-size:19px;}',
      '.skp-ord .txt small{display:block;font-size:14px;opacity:.7;margin-top:2px;}',
      '.skp-tag{font-size:13px;font-weight:700;padding:4px 10px;border-radius:999px;background:var(--skp-soft);}',
      '.skp-tag.ok{background:var(--skp-acc-soft);color:var(--skp-acc);}',
      '.skp-tag.warn{background:#fff1e0;color:#9a4b00;}',
      '.skp-alert{margin-top:12px;padding:14px;border-radius:16px;background:#fff1e0;color:#7a3d00;}',
      '.skp-alert b{display:flex;align-items:center;gap:8px;font-size:17px;}',
      '.skp-alert .skp-i{width:22px;height:22px;}',
      '.skp-pics{display:flex;gap:6px;}',
      '.skp-pics img{width:44px;height:44px;object-fit:contain;}',
      '.skp-done{max-width:620px;margin:8vh auto 0;text-align:center;}',
      '.skp-done>.skp-i{width:84px;height:84px;padding:18px;border-radius:50%;background:var(--skp-acc-soft);color:var(--skp-acc);box-sizing:border-box;}',
      '.skp-done h3{font-size:26px;margin:16px 0 6px;}',
      '@media (max-width:640px){.skp-grid{grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:10px;}.skp-door{min-height:170px;padding:22px;}.skp-door b{font-size:24px;}.skp-price{width:96px;}}',
    ].join('\n');
    document.head.appendChild(s);
  }

  function pic(a, cls) {
    var srcUrl = a.photo && K ? K.src(a.photo) : '';
    if (srcUrl) return '<img src="' + esc(srcUrl) + '" alt="" loading="lazy" decoding="async"' + (cls ? ' class="' + cls + '"' : '') + '>';
    return '<span class="' + (cls === 'row' ? 'skp-mini' : 'skp-letter') + '">' + esc((a.name || '?').trim().charAt(0).toUpperCase()) + '</span>';
  }
  function head(title, back) {
    return '<div class="skp-head">' + (back ? '<button class="skp-btn skp-icon" data-skp="back" aria-label="' + esc(t('back')) + '">' + ic('arrow_back') + '</button>' : '')
      + '<h2>' + esc(title) + '</h2>'
      + (back ? '' : '<button class="skp-btn" data-skp="classic">' + esc(t('detailed')) + '</button>')
      + '<button class="skp-btn skp-icon" data-skp="close" aria-label="' + esc(t('close')) + '">' + ic('close') + '</button></div>';
  }

  /* ---------- écrans ---------- */
  function viewHome() {
    var n = openOrders().length;
    return head(t('title')) + '<div class="skp-body"><div class="skp-home">'
      + '<button class="skp-door" data-skp="go-order">' + ic('shopping_cart', 64) + '<b>' + esc(t('order')) + '</b><span>' + esc(t('orderSub')) + '</span></button>'
      + '<button class="skp-door" data-skp="go-receive">' + ic('local_shipping', 64) + '<b>' + esc(t('receive')) + '</b><span>' + esc(t('receiveSub')) + '</span><em>' + esc(t('pending', n)) + '</em></button>'
      + '</div></div>';
  }
  function cartCount() { return Object.keys(st.cart).filter(function (k) { return st.cart[k] > 0; }).length; }
  function viewPick() {
    var list = articles();
    var fams = K ? K.families().filter(function (f) { return list.some(function (a) { return a.family === f; }); }) : [];
    var shown = st.fam === 'all' ? list : list.filter(function (a) { return a.family === st.fam; });
    var L = lang();
    var chips = '<div class="skp-chips"><button class="skp-chip' + (st.fam === 'all' ? ' on' : '') + '" data-skp-fam="all">' + esc(t('all')) + '</button>'
      + fams.map(function (f) { return '<button class="skp-chip' + (st.fam === f ? ' on' : '') + '" data-skp-fam="' + f + '">' + esc(K.familyLabel(f, L)) + '</button>'; }).join('') + '</div>';
    var grid = shown.length ? '<div class="skp-grid">' + shown.map(function (a) {
      var q = st.cart[a.id] || 0;
      return '<div class="skp-card' + (q ? ' on' : '') + '" data-skp-id="' + esc(a.id) + '">'
        + (q ? '<span class="skp-badge">' + esc(qty(q)) + '</span>' : '')
        + '<button class="skp-pic" data-skp="plus" aria-label="' + esc(a.name) + ' +">' + pic(a) + '</button>'
        + '<div class="skp-name">' + esc(a.name) + '</div><div class="skp-unit">' + esc(a.packText) + '</div>'
        + '<div class="skp-step"><button data-skp="minus" aria-label="−">' + ic('remove', 28) + '</button><b>' + esc(qty(q)) + '</b><button class="plus" data-skp="plus" aria-label="+">' + ic('add', 28) + '</button></div>'
        + '</div>';
    }).join('') + '</div>' : '<p class="skp-hint" style="text-align:center;margin-top:10vh;">' + esc(t('empty')) + '</p>';
    var n = cartCount();
    var title = st.mode === 'order' ? t('order') : t('noOrder');
    return head(title, true) + chips + '<div class="skp-body">' + grid + '</div>'
      + '<div class="skp-foot"><span class="grow skp-hint">' + esc(n ? t('items', n) : t('pickSome')) + '</span>'
      + '<button class="skp-btn primary big" data-skp="' + (st.mode === 'order' ? 'to-review' : 'to-recv-free') + '"' + (n ? '' : ' disabled') + '>' + esc(st.mode === 'order' ? t('seeOrder') : t('next')) + ic('chevron_right') + '</button></div>';
  }
  function stepper(id, q, attr) {
    return '<div class="skp-step"><button data-skp="' + attr + '-minus" data-skp-line="' + esc(id) + '" aria-label="−">' + ic('remove', 26) + '</button><b>' + esc(qty(q)) + '</b><button class="plus" data-skp="' + attr + '-plus" data-skp-line="' + esc(id) + '" aria-label="+">' + ic('add', 26) + '</button></div>';
  }
  function buildGroups() {
    var byId = new Map(articles().map(function (a) { return [a.id, a]; }));
    var groups = new Map();
    Object.keys(st.cart).forEach(function (id) {
      var q = st.cart[id]; var a = byId.get(id); if (!(q > 0) || !a) return;
      var key = a.supplierName || '';
      if (!groups.has(key)) groups.set(key, { supplier: key, expected: '', note: '', lines: [] });
      groups.get(key).lines.push(a);
    });
    /* on garde les choix déjà faits (fournisseur changé, date, note) */
    var prev = st.groups;
    st.groups = Array.from(groups.values()).map(function (g) { var old = prev.find(function (p) { return p.key === g.supplier; }); return { key: g.supplier, supplier: old ? old.supplier : g.supplier, expected: old ? old.expected : '', note: old ? old.note : '', lines: g.lines }; });
  }
  function viewReview() {
    buildGroups();
    var sups = suppliersAll();
    var html = st.groups.map(function (g, gi) {
      var opts = '<option value="">' + esc(t('noSupplier')) + '</option>' + sups.map(function (s) { return '<option value="' + esc(s.name) + '"' + (s.name === g.supplier ? ' selected' : '') + '>' + esc(s.name) + '</option>'; }).join('');
      if (g.supplier && !sups.some(function (s) { return s.name === g.supplier; })) opts += '<option selected value="' + esc(g.supplier) + '">' + esc(g.supplier) + '</option>';
      return '<div class="skp-sec"><h3>' + ic('local_shipping') + '<select data-skp-gsup="' + gi + '" class="skp-price" style="width:auto;flex:1;text-align:start;font-weight:700;font-size:18px;">' + opts + '</select></h3>'
        + g.lines.map(function (a) { return '<div class="skp-row">' + pic(a, 'row') + '<div class="txt"><b>' + esc(a.name) + '</b><small>' + esc(a.packText) + '</small></div>' + stepper(a.id, st.cart[a.id] || 0, 'cart') + '</div>'; }).join('')
        + '<label class="skp-field">' + esc(t('deliver')) + '<input type="date" data-skp-gexp="' + gi + '" value="' + esc(g.expected) + '"></label>'
        + '<label class="skp-field">' + esc(t('note')) + '<input type="text" maxlength="300" data-skp-gnote="' + gi + '" value="' + esc(g.note) + '"></label>'
        + '</div>';
    }).join('');
    return head(t('review'), true) + '<div class="skp-body">' + html + '</div>'
      + '<div class="skp-foot"><span class="grow skp-hint">' + esc(t('items', cartCount())) + '</span><button class="skp-btn primary big" data-skp="save-orders"' + (cartCount() ? '' : ' disabled') + '>' + ic('check') + esc(t('saveOrders')) + '</button></div>';
  }
  function viewSend() {
    var P = proc(); var d = P ? P.doc() : { orders: [], suppliers: [] };
    var rows = st.saved.map(function (id) { return (d.orders || []).find(function (o) { return o.id === id; }); }).filter(Boolean);
    var html = rows.map(function (o) {
      var sup = (d.suppliers || []).find(function (s) { return s.id === o.supplierId; }) || {};
      var phone = sup.phone || (supplierByName(sup.name) || {}).phone || '';
      var ok = K && K.waDigits(phone);
      return '<div class="skp-sec"><h3>' + ic('local_shipping') + esc(sup.name || t('noSupplier')) + ' <span class="skp-tag' + (o.status === 'sent' ? ' ok' : '') + '">' + esc(o.number) + ' · ' + esc((T[lang()].status || T.fr.status)[o.status] || o.status) + '</span></h3>'
        + '<div class="skp-pics">' + (o.lines || []).slice(0, 8).map(function (l) { return l.photo && K ? '<img src="' + esc(K.src(l.photo)) + '" alt="">' : ''; }).join('') + '</div>'
        + '<div class="skp-hint" style="margin-top:8px;">' + esc((o.lines || []).map(function (l) { return l.name + ' ' + qty(l.qty) + ' ' + (l.packText || l.unit || ''); }).join(' · ')) + '</div>'
        + (ok ? '' : '<label class="skp-field">' + esc(t('phoneAsk')) + '<div style="display:flex;gap:10px;"><input type="tel" inputmode="tel" data-skp-phone="' + esc(o.id) + '" placeholder="06 12 34 56 78" style="flex:1;"><button class="skp-btn" data-skp="save-phone" data-skp-order="' + esc(o.id) + '">' + esc(t('phoneSave')) + '</button></div></label>')
        + '<div class="skp-acts"><button class="skp-btn wa big" data-skp="send-wa" data-skp-order="' + esc(o.id) + '"' + (ok ? '' : ' disabled') + '>' + ic('chat') + esc(t('sendWa')) + '</button>'
        + '<button class="skp-btn big" data-skp="send-pdf" data-skp-order="' + esc(o.id) + '">' + ic('description') + esc(t('sendPdf')) + '</button></div></div>';
    }).join('');
    return head(t('sendTitle'), false).replace(/<button class="skp-btn" data-skp="classic">[^]*?<\/button>/, '') + '<div class="skp-body">' + html + '</div>'
      + '<div class="skp-foot"><span class="grow"></span><button class="skp-btn primary big" data-skp="home">' + ic('done_all') + esc(t('done')) + '</button></div>';
  }
  function viewRecvHome() {
    var list = openOrders();
    var byId = new Map(articles().map(function (a) { return [a.id, a]; }));
    var cards = list.length ? list.map(function (o) {
      var n = (o.lines || []).length;
      var pics = (o.lines || []).slice(0, 4).map(function (l) { var a = byId.get(l.itemId) || l; var key = l.photo || (a && a.photo); return key && K ? '<img src="' + esc(K.src(key)) + '" alt="">' : ''; }).join('');
      return '<button class="skp-ord" data-skp="open-order" data-skp-order="' + esc(o.id) + '"><div class="skp-pics">' + pics + '</div><div class="txt"><b>' + esc(supplierName(o.supplierId) || t('noSupplier')) + '</b><small>' + esc(o.number) + ' · ' + esc(t('items', n)) + ' · ' + esc(new Date(o.createdAt || Date.now()).toLocaleDateString(lang() === 'ar' ? 'ar-MA' : lang() === 'en' ? 'en-GB' : 'fr-FR')) + '</small></div>'
        + '<span class="skp-tag' + (o.status === 'partial' ? ' warn' : '') + '">' + esc((T[lang()].status || T.fr.status)[o.status] || o.status) + '</span>' + ic('chevron_right') + '</button>';
    }).join('') : '<p class="skp-hint">' + esc(t('noOrders')) + '</p>';
    return head(t('receive'), true) + '<div class="skp-body"><div class="skp-list">'
      + '<h3 style="margin:4px 0 0;font-size:20px;">' + esc(t('myOrders')) + '</h3>' + cards
      + '<button class="skp-ord" data-skp="recv-free" style="margin-top:14px;">' + ic('inventory_2', 40) + '<div class="txt"><b>' + esc(t('noOrder')) + '</b><small>' + esc(t('noOrderSub')) + '</small></div>' + ic('chevron_right') + '</button>'
      + '</div></div>';
  }
  /* lignes de réception : [{ id, name, photo, packText, purchaseUnit, factor, unit, ordered, q, price, last, supplierName }] */
  function recvRowsHtml() {
    return st.recv.map(function (r, i) {
      var up = r.last > 0 && num(r.price) > r.last * 1.2;
      return '<div class="skp-row">' + pic(r, 'row') + '<div class="txt"><b>' + esc(r.name) + '</b><small>'
        + (r.ordered != null ? esc(t('ordered')) + ' ' + esc(qty(r.ordered)) + ' · ' : '') + esc(r.packText) + '</small></div>'
        + stepper(String(i), r.q, 'recv')
        + '<label style="display:flex;flex-direction:column;align-items:flex-end;gap:2px;font-size:12px;opacity:.85;">' + esc(t('price')) + ' ' + esc(t('per')) + ' ' + esc(r.purchaseUnit)
        + '<input class="skp-price' + (up ? ' up' : '') + '" inputmode="decimal" data-skp-price="' + i + '" value="' + esc(r.price === '' ? '' : String(r.price).replace('.', ',')) + '" placeholder="0"></label></div>';
    }).join('');
  }
  function viewRecv() {
    var o = st.orderId ? openOrders().find(function (x) { return x.id === st.orderId; }) : null;
    var title = o ? (supplierName(o.supplierId) || t('receive')) + ' · ' + o.number : t('noOrder');
    var sups = suppliersAll();
    var supSel = o ? '' : '<label class="skp-field">' + esc(t('supplier')) + '<select data-skp-rsup>' + '<option value="">' + esc(t('noSupplier')) + '</option>' + sups.map(function (s) { return '<option' + (s.name === st.recvSupplier ? ' selected' : '') + ' value="' + esc(s.name) + '">' + esc(s.name) + '</option>'; }).join('') + '</select></label>';
    return head(title, true) + '<div class="skp-body"><div class="skp-sec">'
      + (o ? '<div class="skp-acts" style="margin:0 0 10px;"><button class="skp-btn primary big" data-skp="recv-all" style="flex:1;">' + ic('done_all') + esc(t('allReceived')) + '</button></div>' : '')
      + recvRowsHtml()
      + supSel
      + '<label class="skp-field">' + esc(t('date')) + '<input type="date" data-skp-rdate value="' + esc(st.date) + '" max="' + esc(todayIso()) + '"></label>'
      + '</div></div>'
      + '<div class="skp-foot"><span class="grow skp-hint">' + esc(t('items', st.recv.filter(function (r) { return r.q > 0; }).length)) + '</span><button class="skp-btn primary big" data-skp="recv-commit">' + ic('check') + esc(t('validate')) + '</button></div>';
  }
  function viewDone() {
    var r = st.result || { n: 0, alerts: [] };
    var alerts = r.alerts.length ? '<div class="skp-alert" style="text-align:start;"><b>' + ic('warning') + esc(t('priceUp')) + '</b>'
      + r.alerts.map(function (a) { return '<div style="margin-top:6px;">' + esc(a.name) + ' : ' + esc(mad(a.prev)) + ' → <b style="display:inline">' + esc(mad(a.price)) + '</b> (+' + esc(Math.round(a.pct)) + ' %)</div>'; }).join('')
      + '<div style="margin-top:8px;font-size:14px;">' + esc(t('priceUpSub')) + '</div></div>' : '';
    return head(t('recvDone'), false).replace(/<button class="skp-btn" data-skp="classic">[^]*?<\/button>/, '') + '<div class="skp-body"><div class="skp-done">' + ic('check', 84) + '<h3>' + esc(t('recvDone')) + '</h3><p class="skp-hint">' + esc(t('stockUp', r.n)) + '</p>' + alerts
      + '<div class="skp-acts" style="justify-content:center;"><button class="skp-btn primary big" data-skp="home">' + esc(t('done')) + '</button></div></div></div>';
  }

  function render() {
    if (!root) return;
    var keep = root.querySelector('.skp-body'); var scroll = keep ? keep.scrollTop : 0;
    var html = st.step === 'pick' ? viewPick() : st.step === 'review' ? viewReview() : st.step === 'send' ? viewSend()
      : st.step === 'recv-home' ? viewRecvHome() : st.step === 'recv' ? viewRecv() : st.step === 'done' ? viewDone() : viewHome();
    root.innerHTML = html;
    var body = root.querySelector('.skp-body'); if (body && st.keepScroll) body.scrollTop = scroll;
    st.keepScroll = false;
  }

  /* ---------- actions ---------- */
  function saveOrders() {
    var P = proc(); if (!P || !P.store) { toast(t('offline')); return; }
    var who = cashier(), saved = [];
    st.groups.forEach(function (g) {
      var lines = g.lines.filter(function (a) { return st.cart[a.id] > 0; }).map(function (a) {
        return { itemId: a.id, name: a.name, qty: round(st.cart[a.id]), unit: a.purchaseUnit, packText: a.packText, factor: a.factor, stockUnit: a.unit, unitCost: round(a.lastPrice, 4), photo: a.photo || '', receivedQty: 0 };
      });
      if (!lines.length) return;
      var sup = g.supplier ? (supplierByName(g.supplier) || { name: g.supplier }) : null;
      var supplierId = sup ? ensureSupplier(sup) : '';
      var row = null;
      P.store.update(function (d) {
        d.seq = (+d.seq || 0) + 1; var now = Date.now();
        row = { id: 'po-' + now.toString(36) + '-' + String(d.seq).padStart(3, '0'), number: 'BC-' + String(d.seq).padStart(5, '0'), supplierId: supplierId, status: 'draft', currency: 'MAD',
          expectedDate: String(g.expected || ''), note: String(g.note || '').slice(0, 300), origin: 'caisse', by: who.name, byId: who.id, lines: lines, createdAt: now, updatedAt: now };
        if (!Array.isArray(d.orders)) d.orders = [];
        d.orders.unshift(row); return d;
      });
      if (row) saved.push(row.id);
    });
    st.cart = {}; st.groups = []; st.saved = saved;
    toast(t('orderSaved', saved.length));
    st.step = 'send'; render();
  }
  function orderById(id) { var P = proc(); return P ? (P.doc().orders || []).find(function (o) { return o.id === id; }) : null; }
  function supplierOf(o) { var P = proc(); var s = P && (P.doc().suppliers || []).find(function (x) { return x.id === o.supplierId; }); if (!s) return { name: '', phone: '' }; var alt = supplierByName(s.name); return { name: s.name, phone: s.phone || (alt && alt.phone) || '' }; }
  function markSent(id, via) {
    var P = proc(); if (!P) return;
    P.store.update(function (d) { var o = (d.orders || []).find(function (x) { return x.id === id; }); if (o && o.status === 'draft') { o.status = 'sent'; o.sentAt = Date.now(); o.sentVia = via; o.updatedAt = o.sentAt; } return d; });
  }
  function savePhone(id) {
    var input = root.querySelector('[data-skp-phone="' + id + '"]'); var phone = input ? input.value.trim() : '';
    if (!K.waDigits(phone)) { toast(t('phoneBad')); return; }
    var o = orderById(id); var P = proc(); if (!o || !P) return;
    P.updateSupplier(o.supplierId, { phone: phone });
    render();
  }
  function sendWa(id) {
    var o = orderById(id); if (!o) return;
    var sup = supplierOf(o);
    if (!K.whatsapp(sup.phone, K.orderText(o, sup))) { toast(t('waFail')); return; }
    markSent(id, 'whatsapp'); toast(t('waOpen')); st.keepScroll = true; render();
  }
  function sendPdf(id) {
    var o = orderById(id); if (!o) return;
    toast(t('pdfMaking'));
    K.sharePdf(o, supplierOf(o)).then(function (how) { if (how === 'shared' || how === 'downloaded') { markSent(id, 'pdf'); st.keepScroll = true; render(); } })
      .catch(function () { toast(t('pdfFail')); });
  }
  function startRecvOrder(id) {
    var o = openOrders().find(function (x) { return x.id === id; }); if (!o) return;
    var byId = new Map(articles().map(function (a) { return [a.id, a]; }));
    st.orderId = id; st.date = todayIso(); st.recvSupplier = supplierName(o.supplierId);
    st.recv = (o.lines || []).map(function (l) {
      var a = byId.get(l.itemId) || {};
      var left = Math.max(0, round((+l.qty || 0) - (+l.receivedQty || 0)));
      var factor = +l.factor > 0 ? +l.factor : (a.factor || 1);
      return { id: l.itemId, name: l.name || a.name || '', photo: l.photo || a.photo || '', packText: l.packText || a.packText || l.unit || '', purchaseUnit: l.unit || a.purchaseUnit || '', factor: factor,
        unit: l.stockUnit || a.unit || l.unit || '', ordered: left, q: left, last: a.lastPrice || +l.unitCost || 0, price: a.lastPrice || +l.unitCost || '', supplierName: st.recvSupplier, line: l };
    }).filter(function (r) { return r.id; });
    st.step = 'recv'; render();
  }
  function startRecvFree() {
    var byId = new Map(articles().map(function (a) { return [a.id, a]; }));
    st.orderId = ''; st.date = todayIso();
    st.recv = Object.keys(st.cart).filter(function (id) { return st.cart[id] > 0 && byId.get(id); }).map(function (id) {
      var a = byId.get(id);
      return { id: id, name: a.name, photo: a.photo, packText: a.packText, purchaseUnit: a.purchaseUnit, factor: a.factor, unit: a.unit, ordered: null, q: st.cart[id], last: a.lastPrice, price: a.lastPrice || '', supplierName: a.supplierName };
    });
    var names = st.recv.map(function (r) { return r.supplierName; }).filter(Boolean);
    st.recvSupplier = names.sort(function (a, b) { return names.filter(function (x) { return x === b; }).length - names.filter(function (x) { return x === a; }).length; })[0] || '';
    st.step = 'recv'; render();
  }
  function receivedAt() {
    var day = st.date || todayIso();
    if (day === todayIso()) return Date.now();
    var d = new Date(day + 'T12:00:00'); return isFinite(d.getTime()) ? d.getTime() : Date.now();
  }
  function commitRecv() {
    var S = stock(), P = proc();
    if (!S || !S.move || !P || !P.store) { toast(t('offline')); return; }
    var rows = st.recv.filter(function (r) { return r.q > 0; });
    if (!rows.length) { st.step = st.orderId ? 'recv-home' : 'pick'; render(); return; }
    var op = st.op || (st.op = opId('skp'));
    var at = receivedAt(), who = cashier();
    var order = st.orderId ? orderById(st.orderId) : null;
    var supName = order ? supplierName(order.supplierId) : st.recvSupplier;
    var supId = order ? order.supplierId : (supName ? ensureSupplier(supplierByName(supName) || { name: supName }) : '');
    var alerts = [], lines = [], failed = false, done = 0;
    rows.forEach(function (r, i) {
      var price = num(r.price);
      var stockQty = round(r.q * (r.factor || 1));
      var unitCost = price > 0 ? round(price / (r.factor || 1), 4) : null;
      var lineSup = supName || r.supplierName || '';
      var meta = { supplierId: supId, supplierName: lineSup, receiptRef: op, operationId: op + ':line:' + i, receivedAt: at,
        purchaseQty: r.q, purchaseUnit: r.purchaseUnit, factor: r.factor || 1, origin: 'stock-pictures' };
      if (order) meta.orderId = order.id;
      if (r.last > 0 && price > r.last * 1.2) { var pct = (price - r.last) / r.last * 100; alerts.push({ itemId: r.id, name: r.name, prev: r.last, price: price, pct: round(pct, 1), unit: r.purchaseUnit }); meta.priceJump = { prev: r.last, price: price, pct: round(pct, 1) }; }
      var mv = S.move(r.id, stockQty, 'receipt', op + ':line:' + i, unitCost, meta, who.name ? who : undefined);
      if (!mv) { failed = true; return; }
      done++;
      if (price > 0 && lineSup && S.updateSupplierPrice) { try { S.updateSupplierPrice(r.id, lineSup, price); } catch (_) {} }
      lines.push({ itemId: r.id, name: r.name, qty: stockQty, unit: r.unit, unitCost: unitCost || 0, purchaseQty: r.q, purchaseUnit: r.purchaseUnit, price: price, photo: r.photo || '' });
    });
    if (failed && !done) { toast(t('refused')); return; }
    /* le bon de réception, et la commande qui se remplit */
    var rid = 'grn-' + op;
    P.store.update(function (d) {
      if (!Array.isArray(d.receipts)) d.receipts = [];
      if (d.receipts.some(function (x) { return x && x.id === rid; })) return d;
      d.seq = (+d.seq || 0) + 1; var now = Date.now();
      d.receipts.unshift({ id: rid, number: 'BR-' + String(d.seq).padStart(5, '0'), orderId: order ? order.id : '', supplierId: supId || '', externalRef: '', lines: lines,
        receivedAt: at, receivedBy: who.name, origin: 'caisse', priceAlerts: alerts, createdAt: now, updatedAt: now });
      var live = order ? (d.orders || []).find(function (x) { return x.id === order.id; }) : null;
      if (live) {
        rows.forEach(function (r) { var ol = (live.lines || []).find(function (x) { return x.itemId === r.id; }); if (ol) ol.receivedQty = round((+ol.receivedQty || 0) + r.q); });
        live.status = (live.lines || []).every(function (x) { return +x.receivedQty >= +x.qty; }) ? 'received' : 'partial'; live.updatedAt = now;
      }
      return d;
    });
    st.op = ''; st.cart = {}; st.recv = []; st.orderId = '';
    st.result = { n: done, alerts: alerts };
    if (failed) toast(t('refused'));
    st.step = 'done'; render();
  }

  /* Le serveur refuse une réception sans responsable : on demande son code, comme l'ancien écran. */
  var approvalOpen = false;
  function awaiting() { var I = window.KiwiInventory; try { return ((I && I.refused && I.refused()) || []).filter(function (r) { return r && r.why === 'reason-forbidden'; }); } catch (_) { return []; } }
  function askApproval(force) {
    var rows = awaiting(), I = window.KiwiInventory;
    if (!rows.length || approvalOpen || !root || !root.classList.contains('is-open')) return;
    if (typeof window.requireManager !== 'function' || !I || typeof I.approveRefused !== 'function') { toast(t('approveLater')); return; }
    var ids = rows.map(function (r) { return r.id; });
    approvalOpen = true;
    window.requireManager(t('approve', ids.length), function (who) {
      approvalOpen = false;
      if (!(who && who.approval) && !force) { askApproval(true); return; }
      I.approveRefused((who && who.approval) || '', ids).then(function (out) { toast(out && out.ok ? t('approved') : t('approveLater')); });
    }, { kind: 'inventory', movementIds: ids }, { needsServer: true, noShift: !!force, onCancel: function () { approvalOpen = false; toast(t('approveLater')); } });
  }
  window.addEventListener('kiwi-inventory-refused', function (e) { if (e && e.detail && e.detail.why === 'reason-forbidden') askApproval(); });

  function onClick(e) {
    var fam = e.target.closest('[data-skp-fam]'); if (fam) { st.fam = fam.getAttribute('data-skp-fam'); render(); return; }
    var b = e.target.closest('[data-skp]'); if (!b || b.disabled) return;
    var act = b.getAttribute('data-skp');
    var card = b.closest('[data-skp-id]'); var id = card ? card.getAttribute('data-skp-id') : '';
    var line = b.getAttribute('data-skp-line'); var oid = b.getAttribute('data-skp-order');
    switch (act) {
      case 'close': closeStockPictures(); return;
      case 'classic': closeStockPictures(); if (typeof window.__openStockClassic === 'function') window.__openStockClassic(); return;
      case 'home': st.step = 'home'; st.saved = []; render(); return;
      case 'back':
        st.step = st.step === 'review' ? 'pick' : st.step === 'recv' ? (st.orderId ? 'recv-home' : 'pick') : st.step === 'pick' && st.mode === 'receive' ? 'recv-home' : 'home';
        render(); return;
      case 'go-order': st.mode = 'order'; st.cart = {}; st.fam = 'all'; st.step = 'pick'; render(); return;
      case 'go-receive': st.step = 'recv-home'; render(); return;
      case 'recv-free': st.mode = 'receive'; st.cart = {}; st.fam = 'all'; st.step = 'pick'; render(); return;
      case 'plus': if (id) { st.cart[id] = round((st.cart[id] || 0) + 1); st.keepScroll = true; render(); } return;
      case 'minus': if (id) { st.cart[id] = Math.max(0, round((st.cart[id] || 0) - 1)); if (!st.cart[id]) delete st.cart[id]; st.keepScroll = true; render(); } return;
      case 'cart-plus': st.cart[line] = round((st.cart[line] || 0) + 1); st.keepScroll = true; render(); return;
      case 'cart-minus': st.cart[line] = Math.max(0, round((st.cart[line] || 0) - 1)); if (!st.cart[line]) delete st.cart[line]; st.keepScroll = true; render(); if (!cartCount()) { st.step = 'pick'; render(); } return;
      case 'recv-plus': var rp = st.recv[+line]; if (rp) { rp.q = round(rp.q + 1); st.keepScroll = true; render(); } return;
      case 'recv-minus': var rm = st.recv[+line]; if (rm) { rm.q = Math.max(0, round(rm.q - 1)); st.keepScroll = true; render(); } return;
      case 'to-review': st.step = 'review'; render(); return;
      case 'to-recv-free': startRecvFree(); return;
      case 'save-orders': saveOrders(); return;
      case 'save-phone': savePhone(oid); return;
      case 'send-wa': sendWa(oid); return;
      case 'send-pdf': sendPdf(oid); return;
      case 'open-order': startRecvOrder(oid); return;
      case 'recv-all': st.recv.forEach(function (r) { if (r.ordered != null) r.q = r.ordered; }); commitRecv(); return;
      case 'recv-commit': commitRecv(); return;
    }
  }
  function onInput(e) {
    var el = e.target;
    if (el.hasAttribute('data-skp-price')) { var r = st.recv[+el.getAttribute('data-skp-price')]; if (r) { r.price = el.value; el.classList.toggle('up', r.last > 0 && num(el.value) > r.last * 1.2); } return; }
    if (el.hasAttribute('data-skp-rdate')) { st.date = el.value || todayIso(); return; }
    if (el.hasAttribute('data-skp-rsup')) { st.recvSupplier = el.value; return; }
    if (el.hasAttribute('data-skp-gexp')) { var g = st.groups[+el.getAttribute('data-skp-gexp')]; if (g) g.expected = el.value; return; }
    if (el.hasAttribute('data-skp-gnote')) { var g2 = st.groups[+el.getAttribute('data-skp-gnote')]; if (g2) g2.note = el.value; return; }
    if (el.hasAttribute('data-skp-gsup')) { var g3 = st.groups[+el.getAttribute('data-skp-gsup')]; if (g3) g3.supplier = el.value; return; }
  }

  function openStockPictures() {
    css();
    if (!root) {
      root = document.createElement('div'); root.className = 'skp'; root.id = 'skp-screen';
      root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', t('title'));
      root.addEventListener('click', onClick); root.addEventListener('input', onInput); root.addEventListener('change', onInput);
      document.body.appendChild(root);
    }
    root.setAttribute('dir', lang() === 'ar' ? 'rtl' : 'ltr');
    st.step = 'home'; st.saved = [];
    root.classList.add('is-open');
    render();
    return kit().then(function (k) {
      K = k; render();
      var S = stock();
      if (S && S.pull) S.pull().then(function () { if (root.classList.contains('is-open')) { st.keepScroll = true; render(); } }).catch(function () {});
      if (awaiting().length) askApproval();
    }).catch(function () { render(); });
  }
  function closeStockPictures() { if (root) root.classList.remove('is-open'); }

  window.openStockPictures = openStockPictures;
  window.closeStockPictures = closeStockPictures;
})();
