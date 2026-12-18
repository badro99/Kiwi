/* Kiwi · pressing operational subpages
 * Keeps the shared owner dashboard intact and replaces only the navigation
 * destinations that are specific to the exact `pressing` trade.
 */
(function () {
  'use strict';

  var host = null;
  var current = false;
  var currentPage = '';

  /* Langue : le tableau de bord pressing n'existait qu'en français alors que la
     barre latérale, elle, se traduisait. Chaque phrase porte ses trois langues. */
  function lang() {
    try { return (window.KiwiI18n && KiwiI18n.getLang && KiwiI18n.getLang()) || 'fr'; } catch (_) { return 'fr'; }
  }
  function L(fr, en, ar) {
    var l = lang();
    return l === 'en' ? en : l === 'ar' ? ar : fr;
  }
  /* Pluriel : le français traite 0 et 1 au singulier (« 0 pièce »), l'anglais
     seulement 1. L'arabe a un duel et un pluriel de 3 à 10. */
  function plural(n, fr, en, ar) {
    n = Math.abs(Number(n) || 0);
    var l = lang();
    if (l === 'en') return n === 1 ? en[0] : en[1];
    if (l === 'ar') return n === 2 && ar[2] ? ar[2] : (n >= 3 && n <= 10 ? ar[1] : ar[0]);
    return n < 2 ? fr[0] : fr[1];
  }
  function pieces(n) { return plural(n, ['pièce', 'pièces'], ['piece', 'pieces'], ['قطعة', 'قطع', 'قطعتان']); }

  function pageMeta(nav) {
    var m = {
      'pressing-orders': [L('Dépôts & commandes', 'Drop-offs & orders', 'الإيداعات والطلبات')],
      'pressing-workshop': [L('Atelier & flux', 'Workshop & workflow', 'الورشة وسير العمل')],
      'pressing-pickup': [L('Retraits & rack', 'Pick-up & rack', 'الاستلام والتعليق')],
      'pressing-services': [L('Services & tarifs', 'Services & pricing', 'الخدمات والأسعار')],
      'pressing-quality': [L('Qualité & vigilances', 'Quality & care notes', 'الجودة والملاحظات')],
      'pressing-delivery': [L('Collecte & livraison', 'Collection & delivery', 'الجمع والتوصيل')]
    };

    return m[nav];
  }
  var PAGE_IDS = ['pressing-orders', 'pressing-workshop', 'pressing-pickup', 'pressing-services', 'pressing-quality', 'pressing-delivery'];

  var MATERIAL_ICONS = { shirt:'shirt', play:'play', scan:'scan-line', clock:'clock', rack:'inventory-2', alert:'alert-triangle', money:'banknote', workflow:'account-tree', bell:'bell', van:'truck', droplet:'droplets', check:'check', tag:'tag', message:'message-circle', list:'list', settings:'settings' };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]; }); }
  function num(n) { return (window.KiwiNumber?.format(Math.round(Number(n) || 0), {}) ?? Math.round(Number(n) || 0).toLocaleString(document.documentElement?.lang === 'en' ? 'en-GB' : 'fr-FR', {})); }
  /* Un montant : « 14,50 MAD » dès qu'il a des centimes, « 226 MAD » sinon.
     Arrondir à l'entier un solde de 14,50 faisait lire 15 au patron. */
  function mad(n) {
    n = Number(n) || 0;
    var whole = Math.abs(n - Math.round(n)) < 0.005;
    try { if (window.KiwiNumber && KiwiNumber.number) return KiwiNumber.number(n, whole ? 0 : 2) + ' MAD'; } catch (_) {}
    return (whole ? String(Math.round(n)) : n.toFixed(2).replace('.', ',')) + ' MAD';
  }
  /* L'heure du commerce, pas celle de l'appareil : un patron qui regarde son
     tableau de bord depuis un téléphone resté à l'heure d'un autre pays voyait
     « 18:00 » au lieu de l'heure promise au client. Même fuseau que la journée
     commerciale (KiwiDayReport). */
  function venueZone() {
    try { if (window.KiwiDayReport && KiwiDayReport.timezone) return KiwiDayReport.timezone(); } catch (_) {}
    return 'Africa/Casablanca';
  }
  function when(s) {
    var none = L('Échéance non définie', 'No due date', 'لا موعد محدد');
    if (!s) return none;
    var d = new Date(s); if (!Number.isFinite(d.getTime())) return none;
    var l = lang();
    var loc = l === 'en' ? 'en-GB' : l === 'ar' ? 'ar-MA-u-nu-latn' : 'fr-FR';
    try {
      var zone = venueZone();
      return d.toLocaleDateString(loc, { day: '2-digit', month: 'short', timeZone: (globalThis.KiwiZoneLaw?.effectiveZone(zone, d) || zone) }) + ' · ' +
        d.toLocaleTimeString(loc, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: (globalThis.KiwiZoneLaw?.effectiveZone(zone, d) || zone) });
    } catch (_) {
      return d.toLocaleDateString(loc, { day: '2-digit', month: 'short' }) + ' · ' + d.toLocaleTimeString(loc, { hour: '2-digit', minute: '2-digit' });
    }
  }
  function venue() { try { return window.KiwiVenue && KiwiVenue.getCurrentVenueData(); } catch (_) { return null; } }
  function isPressing() {
    var v = venue();
    return !!(v && (v.subtype === 'pressing' || v.trade === 'pressing'));
  }
  /* L'heure du serveur apprise par pressing-ops (r22 pressing#B1), l'appareil à défaut. */
  function opsNow() { try { var t = window.KiwiPressingOps && KiwiPressingOps.now ? +KiwiPressingOps.now() : NaN; return isFinite(t) ? t : Date.now(); } catch (_) { return Date.now(); } }
  function summary() {
    try { return window.KiwiPressingOps ? KiwiPressingOps.summary() : { orders:[], active:0,received:0,treating:0,ready:0,late:0,due:0,pieces:0,attention:0,racks:0,unnotified:0 }; }
    catch (_) { return { orders:[], active:0,received:0,treating:0,ready:0,late:0,due:0,pieces:0,attention:0,racks:0,unnotified:0 }; }
  }
  /* L'encaissé du jour, sur la journée COMMERCIALE (fuseau du commerce, coupure
     à 5 h) : la même fenêtre que la tuile « Aujourd'hui » de l'Accueil. Minuit
     de l'appareil faisait diverger les deux chiffres, et ce pressing-ci
     compte les vêtements déposés tard le soir avec ceux du lendemain matin. */
  function todayRevenue() {
    try {
      var id = KiwiVenue.getVenue();
      var b = window.KiwiDateRange && KiwiDateRange.bounds ? KiwiDateRange.bounds('aujourdhui') : null;
      var start, end;
      if (b && b.length) { start = b[0]; end = b[1]; }
      else { var d = new Date(); d.setHours(0,0,0,0); start = d.getTime(); end = start + 86400000; }
      if (!Number.isFinite(end)) end = Date.now() + 1;
      return KiwiSales.totals(id, start, end).revenue || 0;
    } catch (_) { return 0; }
  }
  /* The ops snapshot freezes `status` when the till syncs. An order that crosses
     its readyAt while the till is idle still reads 'trait' there, even though
     summary() — which recomputes — already counts it ready. Deriving here keeps
     the lists and the counters above them answering the same question. */
  function effStatus(o) {
    try {
      if (window.KiwiPressingOps && KiwiPressingOps.orderStatus) {
        return KiwiPressingOps.orderStatus(o.pieces, o.readyAt);
      }
    } catch (_) {}
    return o.status;
  }
  /* Une commande annulée n'est ni active ni remise : elle ne doit plus figurer
     dans les files, où elle gardait son état d'avant et son bouton « Annuler ». */
  function isCancelled(o) { return !!(o && o.cancelledAt); }
  function statusLabel(o) {
    var st = effStatus(o);
    if (st === 'pret') return [L('Prêt', 'Ready', 'جاهز'), 'ready'];
    if (st === 'trait') return [L('En traitement', 'In progress', 'قيد المعالجة'), ''];
    if (st === 'livre') return [L('Remis', 'Handed over', 'تم التسليم'), 'muted'];
    var late = o.readyAt && new Date(o.readyAt).getTime() < opsNow();
    return late ? [L('En attente de retrait', 'Awaiting pick-up', 'بانتظار الاستلام'), 'ready'] : [L('Reçu', 'Received', 'مستلم'), ''];
  }
  function sortedActive(s) {
    return s.orders.filter(function (o) { return !isCancelled(o); }).filter(function (o) { return effStatus(o) !== 'livre'; }).sort(function (a,b) {
      var al = a.readyAt && new Date(a.readyAt).getTime() < opsNow();
      var bl = b.readyAt && new Date(b.readyAt).getTime() < opsNow();
      if (al !== bl) return al ? -1 : 1;
      return new Date(a.readyAt || 0) - new Date(b.readyAt || 0);
    });
  }

  function garmentPreview(pieces) {
    pieces = pieces || [];
    var shared = window.KiwiPressingGarmentIcons;
    if (!shared || !shared.render || !pieces.length) return '<span class="pxd-garments is-empty" aria-hidden="true"></span>';
    var labels = pieces.map(function (p) { return p.label || p.itemId || L('Article', 'Item', 'قطعة'); });
    var icons = pieces.slice(0,3).map(function (p) {
      return '<span class="pxd-garment">' + shared.render({ id:p.itemId, art:p.art, label:p.label, cat:p.cat, variantId:p.variantId }, 'pxd-garment-art') + '</span>';
    }).join('');
    if (pieces.length > 3) icons += '<b class="pxd-garment-more">+' + (pieces.length-3) + '</b>';
    return '<span class="pxd-garments" aria-label="' + esc(L('Articles : ', 'Items: ', 'القطع: ') + labels.join(', ')) + '">' + icons + '</span>';
  }

  function orderRows(rows, limit, emptyTitle, emptyBody) {
    rows = rows.slice(0, limit || rows.length);
    if (!rows.length) return empty('list', emptyTitle || L('Aucune commande à afficher', 'No orders to show', 'لا طلبات للعرض'),
      emptyBody || L('Les nouveaux dépôts apparaîtront ici dès qu’ils seront enregistrés sur la caisse.', 'New drop-offs will appear here as soon as they are saved on the till.', 'ستظهر الإيداعات الجديدة هنا فور تسجيلها في الصندوق.'),
      emptyTitle ? '' : L('Nouveau dépôt', 'New drop-off', 'إيداع جديد'), 'comptoir');
    return '<div class="pxd-order-list">' + rows.map(function (o) {
      var st = statusLabel(o);
      var canCancel = effStatus(o) !== 'livre';
      var n = (o.pieces || []).length;
      return '<div class="pxd-order" data-pxd-order="' + esc(o.id) + '">' +
        '<div><span class="pxd-order-id">' + esc(o.id) + '</span><span class="pxd-order-time">' + esc(when(o.readyAt)) + '</span></div>' +
        garmentPreview(o.pieces) +
        '<div class="pxd-order-main"><b>' + esc((o.customer && o.customer.name) || L('Client de passage', 'Walk-in customer', 'زبون عابر')) + '</b><span>' + num(n) + ' ' + pieces(n) + (o.rack ? ' · ' + L('cintre ', 'hanger ', 'شماعة ') + esc(o.rack) : '') + (o.due ? ' · ' + L('solde ', 'balance ', 'الرصيد ') + mad(o.due) : '') + '</span></div>' +
        '<div class="pxd-order-right"><span class="pxd-status ' + st[1] + '">' + st[0] + '</span>' +
        (canCancel ? '<button class="pxd-cancel-btn" type="button" data-pxd-cancel="' + esc(o.id) + '" title="' + esc(L('Annuler la commande', 'Cancel the order', 'إلغاء الطلب')) + '">' + L('Annuler', 'Cancel', 'إلغاء') + '</button>' : '') +
        '</div></div>';
    }).join('') + '</div>';
  }
  var cancelledShown = 20;
  function empty(ic, title, body, cta, view) {
    return '<div class="pxd-empty"><div><span class="pxd-empty-icon">' + icon(ic) + '</span><b>' + esc(title) + '</b><p>' + esc(body) + '</p>' +
      (cta ? '<button class="pxd-btn" type="button" data-pxd-open="' + esc(view || 'comptoir') + '">' + esc(cta) + '</button>' : '') + '</div></div>';
  }
  function icon(name) {
    var icons = {
      shirt: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M20.38 3.46 16 2a4 4 0 0 1-8 0L3.62 3.46a2 2 0 0 0-1.34 2.23l.58 3.47a1 1 0 0 0 .99.84H6v10a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V10h2.15a1 1 0 0 0 .99-.84l.58-3.47a2 2 0 0 0-1.34-2.23z"/></svg>',
      workflow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect width="8" height="8" x="3" y="3" rx="2"/><path d="M7 11v4a2 2 0 0 0 2 2h4"/><rect width="8" height="8" x="13" y="13" rx="2"/></svg>',
      rack: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="m15 12-8.5 8.5c-.83.83-2.17.83-3 0 0 0 0 0 0 0a2.12 2.12 0 0 1 0-3L12 9"/><path d="M17.64 15 22 10.64"/><path d="m20.91 3.26-2.17-2.17a2.12 2.12 0 0 0-3 0L12 4.82l6.91 6.91 3.73-3.73a2.12 2.12 0 0 0 0-3z"/></svg>',
      alert: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
      money: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect width="20" height="12" x="2" y="6" rx="2"/><circle cx="12" cy="12" r="2"/><path d="M6 12h.01M18 12h.01"/></svg>',
      play: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="10"/><polygon points="10 8 16 12 10 16 10 8"/></svg>',
      scan: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2"/></svg>',
      bell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>',
      check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><polyline points="20 6 9 17 4 12"/></svg>',
      list: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>',
      clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>',
      van: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect width="14" height="10" x="1" y="6" rx="2"/><polygon points="15 8 19 8 23 12 23 16 15 16 15 8"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg>'
    };
    return icons[name] || '';
  }
  /* Les classes de l'en-tête de carte étaient `pxd-card-ic` et `pxd-link-btn`,
     que la feuille de style ne connaît pas (elle définit `pxd-card-mark`,
     `pxd-card-title` et `pxd-link`) : l'icône n'avait aucune taille et
     s'affichait en grand, en noir, au-dessus du titre de chaque carte. */
  function cardHead(ic,title,sub,cta,view) {
    return '<div class="pxd-card-head"><div class="pxd-card-title"><span class="pxd-card-mark">' + icon(ic) + '</span><div><h3>' + esc(title) + '</h3><p>' + esc(sub) + '</p></div></div>' +
      (cta ? '<button class="pxd-link" type="button" data-pxd-page="' + esc(view) + '">' + esc(cta) + ' →</button>' : '') + '</div>';
  }
  function flow(s) {
    var stages = [
      [L('Reçues', 'Received', 'مستلمة'), s.received, L('À trier et contrôler', 'To sort and check', 'للفرز والمراجعة')],
      [L('En traitement', 'In progress', 'قيد المعالجة'), s.treating, L('Au moins une pièce en cours', 'At least one garment in progress', 'قطعة واحدة على الأقل قيد المعالجة')],
      [L('Prêtes', 'Ready', 'جاهزة'), s.ready, L('À ranger ou remettre', 'To rack or hand over', 'للتعليق أو التسليم')],
      [L('Remises', 'Handed over', 'مسلّمة'), s.delivered, L('Déjà rendues au client', 'Already returned to the customer', 'أُعيدت للزبون')]
    ];
    var mx = Math.max.apply(Math, stages.map(function (x) { return x[1]; }).concat([1]));
    return '<div class="pxd-flow">' + stages.map(function (x) {
      return '<div class="pxd-stage"><div class="pxd-stage-num">' + num(x[1]) + '</div><div class="pxd-stage-name">' + x[0] + '</div><div class="pxd-stage-sub">' + x[2] + '</div><div class="pxd-stage-bar"><i style="width:' + Math.max(3, Math.round(x[1] / mx * 100)) + '%"></i></div></div>';
    }).join('') + '</div>';
  }
  /* « Marqué prévenu · qui · quand · canal » : jamais un instant ISO brut. */
  function notifiedLine(o) {
    var words = { 'Marqué prévenu': L('Marqué prévenu', 'Marked notified', 'تم وضع علامة تم الإبلاغ'), 'Appel': L('Appel', 'Call', 'مكالمة'), 'Par SMS': L('Par SMS', 'By SMS', 'عبر رسالة نصية'),
      'Par WhatsApp': L('Par WhatsApp', 'By WhatsApp', 'عبر واتساب'), 'En personne': L('En personne', 'In person', 'شخصيًا') };
    return KiwiPressingOps.notificationLine(o, { tr: function (t) { return words[t] || t; }, fmt: when });
  }
  function rackBody(s) {
    var ready = s.orders.filter(function (o) { return !isCancelled(o); }).filter(function (o) { return effStatus(o) === 'pret'; }).sort(function (a,b) { return new Date(a.readyAt || 0) - new Date(b.readyAt || 0); });
    if (!ready.length) return empty('rack', L('Rien de prêt pour le moment', 'Nothing ready yet', 'لا شيء جاهز حاليًا'), L('Les commandes prêtes et leur emplacement apparaîtront ici.', 'Ready orders and their location will appear here.', 'ستظهر هنا الطلبات الجاهزة ومكانها.'), L('Ouvrir le rangement', 'Open the rack', 'فتح التعليق'), 'rangement');
    return '<div class="pxd-rack">' + ready.slice(0,5).map(function (o) {
      return '<div class="pxd-rack-row"><div><b>' + esc(o.customer && o.customer.name || o.id) + '</b><span>' + esc(o.id) + (o.notified ? ' · ' + esc(notifiedLine(o)) : ' · ' + L('à prévenir', 'to notify', 'للإبلاغ')) + '</span></div><span class="pxd-rack-slot">' + esc(o.rack || L('À ranger', 'To rack', 'للتعليق')) + '</span></div>';
    }).join('') + '</div>' + (s.unnotified ? '<div class="pxd-callout"><b>' + num(s.unnotified) + ' ' + plural(s.unnotified, ['client à prévenir', 'clients à prévenir'], ['customer to notify', 'customers to notify'], ['زبون للإبلاغ', 'زبائن للإبلاغ', 'زبونان للإبلاغ']) + '</b><span>' + L('Depuis la fiche de la commande sur la caisse, ouvrez WhatsApp pour envoyer le message « c’est prêt ». Kiwi ne l’envoie pas tout seul.', 'From the order sheet on the till, open WhatsApp to send the “it’s ready” message. Kiwi does not send it by itself.', 'من بطاقة الطلب في الصندوق افتح واتساب لإرسال رسالة «جاهز». لا يرسلها Kiwi تلقائيًا.') + '</span></div>' : '');
  }

  function kpisBand(s) {
    return '<section class="pxd-kpis" aria-label="' + esc(L('État de l’atelier', 'Workshop status', 'حالة الورشة')) + '">' +
      kpi('shirt', L('Pièces dans l’atelier', 'Garments in the workshop', 'القطع في الورشة'), s.pieces, L('Toutes les pièces non remises', 'Every garment not yet handed over', 'كل القطع التي لم تُسلَّم'), '') +
      kpi('workflow', L('Commandes en traitement', 'Orders in progress', 'طلبات قيد المعالجة'), s.treating, L('Au moins une pièce en cours', 'At least one garment in progress', 'قطعة واحدة على الأقل قيد المعالجة'), '') +
      kpi('rack', L('Prêtes au retrait', 'Ready for pick-up', 'جاهزة للاستلام'), s.ready, num(s.racks) + ' ' + plural(s.racks, ['cintre occupé', 'cintres occupés'], ['hanger in use', 'hangers in use'], ['شماعة مستعملة', 'شماعات مستعملة', 'شماعتان مستعملتان']), '') +
      kpi('alert', L('En attente de retrait', 'Awaiting pick-up', 'بانتظار الاستلام'), s.late, L('Promesse dépassée, non remise', 'Promise date passed, not handed over', 'تجاوزت الموعد ولم تُسلَّم'), s.late ? 'alert' : '') +
      kpi('money', L('Solde à encaisser', 'Balance to collect', 'الرصيد المطلوب تحصيله'), mad(s.due), L('Encaissé aujourd’hui · ', 'Collected today · ', 'المحصّل اليوم · ') + mad(todayRevenue()), '') +
    '</section>';
  }

  function renderHome() {
    if (!host || !current) return;
    var s = summary();
    var v = venue() || {};
    var active = sortedActive(s);
    host.innerHTML = '<div class="pxd-shell">' +
      '<header class="pxd-hero"><div><div class="pxd-eyebrow">' + L('Pilotage pressing', 'Dry-cleaning control', 'إدارة المصبنة') + '</div><h1>' + L('Votre atelier, sans angle mort.', 'Your workshop, no blind spots.', 'ورشتك بلا نقاط عمياء.') + '</h1><p>' + esc(v.fullDisplay || v.name || L('Pressing', 'Dry cleaner', 'المصبنة')) + ' · ' + L('du dépôt à la remise, pièce par pièce', 'from drop-off to hand-over, garment by garment', 'من الإيداع إلى التسليم، قطعة بقطعة') + '</p></div>' +
      '<div class="pxd-hero-actions"><button class="pxd-btn" type="button" data-pxd-open="retrait">' + icon('scan') + L('Retrait express', 'Quick pick-up', 'استلام سريع') + '</button><button data-activation=write class="pxd-btn primary" type="button" data-pxd-open="comptoir">' + icon('play') + L('Nouveau dépôt', 'New drop-off', 'إيداع جديد') + '</button></div></header>' +
      kpisBand(s) +
      '<div class="pxd-grid"><div class="pxd-stack">' +
        '<section class="pxd-card">' + cardHead('workflow', L('Flux atelier', 'Workshop flow', 'سير الورشة'), L('La charge réelle à chaque étape', 'The real load at each stage', 'الحمل الفعلي في كل مرحلة'), L('Ouvrir l’atelier', 'Open the workshop', 'فتح الورشة'), 'pressing-workshop') + flow(s) + '</section>' +
        '<section class="pxd-card">' + cardHead('clock', L('Priorités du jour', 'Today’s priorities', 'أولويات اليوم'), L('Échéances les plus proches et retraits en attente', 'Nearest due dates and pick-ups waiting', 'أقرب المواعيد والاستلامات المنتظرة'), L('Toutes les commandes', 'All orders', 'كل الطلبات'), 'pressing-orders') + orderRows(active,6) + '</section>' +
      '</div><aside class="pxd-stack side">' +
        '<section class="pxd-card">' + cardHead('play', L('Actions rapides', 'Quick actions', 'إجراءات سريعة'), L('Les gestes de comptoir les plus fréquents', 'The most frequent counter gestures', 'أكثر حركات الصندوق تكرارًا'), '', '') +
          '<div class="pxd-action-grid">' + action('shirt', L('Nouveau dépôt', 'New drop-off', 'إيداع جديد'), L('Créer le bon et étiqueter', 'Create the ticket and label', 'إنشاء الطلب وطباعة الملصقات'), 'comptoir') + action('scan', L('Retrait express', 'Quick pick-up', 'استلام سريع'), L('Téléphone ou scan du ticket', 'Phone number or ticket scan', 'الهاتف أو مسح التذكرة'), 'retrait') + action('rack', L('Ranger au rack', 'Put on the rack', 'التعليق'), L('Attribuer un cintre', 'Assign a hanger', 'تخصيص شماعة'), 'rangement') + action('bell', L('Clients à prévenir', 'Customers to notify', 'زبائن للإبلاغ'), s.unnotified ? num(s.unnotified) + ' ' + plural(s.unnotified, ['message en attente', 'messages en attente'], ['message waiting', 'messages waiting'], ['رسالة بانتظار الإرسال', 'رسائل بانتظار الإرسال', 'رسالتان بانتظار الإرسال']) : L('Tout est à jour', 'All up to date', 'كل شيء محدّث'), 'retrait') + '</div></section>' +
        '<section class="pxd-card">' + cardHead('rack', L('Retraits & rack', 'Pick-up & rack', 'الاستلام والتعليق'), L('Commandes prêtes, emplacement et notification', 'Ready orders, location and notification', 'الطلبات الجاهزة ومكانها والإبلاغ'), L('Gérer', 'Manage', 'إدارة'), 'pressing-pickup') + rackBody(s) + '</section>' +
        '<section class="pxd-card">' + cardHead('alert', L('Qualité & vigilance', 'Quality & care', 'الجودة والانتباه'), L('Textiles délicats et instructions du comptoir', 'Delicate textiles and counter instructions', 'الأقمشة الحساسة وتعليمات الصندوق'), L('Contrôler', 'Review', 'مراجعة'), 'pressing-quality') +
          (s.attention ? '<div class="pxd-callout" style="margin-top:18px"><b>' + num(s.attention) + ' ' + plural(s.attention, ['pièce documentée', 'pièces documentées'], ['documented garment', 'documented garments'], ['قطعة موثّقة', 'قطع موثّقة', 'قطعتان موثّقتان']) + '</b><span>' + L('Les réserves restent liées au vêtement pour sécuriser la remise.', 'Notes stay attached to the garment to secure the hand-over.', 'تبقى الملاحظات مرتبطة بالقطعة لتأمين التسليم.') + '</span></div>' : empty('check', L('Aucune vigilance ouverte', 'No open care note', 'لا ملاحظات مفتوحة'), L('Les taches et instructions saisies au comptoir apparaîtront ici.', 'Stains and instructions entered at the counter will appear here.', 'ستظهر هنا البقع والتعليمات المسجلة في الصندوق.'), '', '')) + '</section>' +
      '</aside></div></div>';
  }
  function kpi(ic,label,value,sub,cls) {
    return '<article class="pxd-kpi ' + cls + '"><div class="pxd-kpi-top"><span>' + esc(label) + '</span><span class="pxd-kpi-icon">' + icon(ic) + '</span></div><strong>' + esc(value) + '</strong><small>' + esc(sub) + '</small></article>';
  }
  function action(ic,title,sub,view) {
    return '<button class="pxd-action" type="button" data-pxd-open="' + esc(view) + '">' + icon(ic) + '<b>' + esc(title) + '</b><span>' + esc(sub) + '</span></button>';
  }

  /* ── Gabarit de page (docs/specs/page-template.md) ─────────────────────────
     Les six pages du pressing suivent le gabarit commun : en-tête de
     Kiwi.appPage, chiffres .kx-kpi-strip, cartes .kpg-card, tableaux
     table.kpg-rows, états .kpg-badge. L'Accueil (renderHome) garde ses
     propres classes pxd-* plus haut : on n'y touche pas. */
  var PG = {
    add: 'M440-440H200v-80h240v-240h80v240h240v80H520v240h-80v-240Z',
    scan: 'M80-720v-200h200v80H160v120H80Zm720 0v-120H680v-80h200v200h-80ZM80-40v-200h80v120h120v80H80Zm600 0v-80h120v-120h80v200H680ZM280-240h400v-480H280v480Zm0 80q-33 0-56.5-23.5T200-240v-480q0-33 23.5-56.5T280-800h400q33 0 56.5 23.5T760-720v480q0 33-23.5 56.5T680-160H280Zm80-400h240v-80H360v80Zm0 120h240v-80H360v80Zm0 120h240v-80H360v80Zm-80 80v-480 480Z',
    bell: 'M160-200v-80h80v-280q0-83 50-147.5T420-792v-28q0-25 17.5-42.5T480-880q25 0 42.5 17.5T540-820v28q80 20 130 84.5T720-560v280h80v80H160Zm320-300Zm0 420q-33 0-56.5-23.5T400-160h160q0 33-23.5 56.5T480-80ZM320-280h320v-280q0-66-47-113t-113-47q-66 0-113 47t-47 113v280Z',
    shirt: 'M120-160q-17 0-28.5-11.5T80-200q0-10 4-18.5T96-232l344-258v-70q0-17 12-28.5t29-11.5q25 0 42-18t17-43q0-25-17.5-42T480-720q-25 0-42.5 17.5T420-660h-80q0-58 41-99t99-41q58 0 99 40.5t41 98.5q0 47-27.5 84T520-526v36l344 258q8 5 12 13.5t4 18.5q0 17-11.5 28.5T840-160H120Zm120-80h480L480-420 240-240Z',
    rack: 'M200-80q-33 0-56.5-23.5T120-160v-451q-18-11-29-28.5T80-680v-120q0-33 23.5-56.5T160-880h640q33 0 56.5 23.5T880-800v120q0 23-11 40.5T840-611v451q0 33-23.5 56.5T760-80H200Zm0-520v440h560v-440H200Zm-40-80h640v-120H160v120Zm200 280h240v-80H360v80Zm120 20Z',
    ok: 'm424-296 282-282-56-56-226 226-114-114-56 56 170 170Zm56 216q-83 0-156-31.5T197-197q-54-54-85.5-127T80-480q0-83 31.5-156T197-763q54-54 127-85.5T480-880q83 0 156 31.5T763-763q54 54 85.5 127T880-480q0 83-31.5 156T763-197q-54 54-127 85.5T480-80Zm0-80q134 0 227-93t93-227q0-134-93-227t-227-93q-134 0-227 93t-93 227q0 134 93 227t227 93Zm0-320Z',
    warn: 'm40-120 440-760 440 760H40Zm138-80h604L480-720 178-200Zm330.5-51.5Q520-263 520-280t-11.5-28.5Q497-320 480-320t-28.5 11.5Q440-297 440-280t11.5 28.5Q463-240 480-240t28.5-11.5ZM440-360h80v-200h-80v200Zm40-100Z'
  };
  function mi(name) { return '<svg viewBox="0 -960 960 960" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="' + PG[name] + '"/></svg>'; }
  /* Un montant sans l'unité, pour .v : l'unité va dans .u. */
  function amt(n) {
    n = Number(n) || 0;
    var whole = Math.abs(n - Math.round(n)) < 0.005;
    try { if (window.KiwiNumber && KiwiNumber.number) return KiwiNumber.number(n, whole ? 0 : 2); } catch (_) {}
    return whole ? String(Math.round(n)) : n.toFixed(2).replace('.', ',');
  }
  function fig(label, value, hint, unit, warn) {
    return '<div class="kx-kpi' + (warn ? ' warn' : '') + '"><div class="l">' + esc(label) + '</div><div class="v">' + esc(value) + (unit ? '<span class="u">' + esc(unit) + '</span>' : '') + '</div><div class="d">' + esc(hint) + '</div></div>';
  }
  function pageFigures(s) {
    return '<div class="kx-kpi-strip" data-zone="figures" aria-label="' + esc(L('État de l’atelier', 'Workshop status', 'حالة الورشة')) + '">' +
      fig(L('Pièces dans l’atelier', 'Garments in the workshop', 'القطع في الورشة'), num(s.pieces), L('Toutes les pièces non remises', 'Every garment not yet handed over', 'كل القطع التي لم تُسلَّم')) +
      fig(L('Commandes en traitement', 'Orders in progress', 'طلبات قيد المعالجة'), num(s.treating), L('Au moins une pièce en cours', 'At least one garment in progress', 'قطعة واحدة على الأقل قيد المعالجة')) +
      fig(L('Prêtes au retrait', 'Ready for pick-up', 'جاهزة للاستلام'), num(s.ready), num(s.racks) + ' ' + plural(s.racks, ['cintre occupé', 'cintres occupés'], ['hanger in use', 'hangers in use'], ['شماعة مستعملة', 'شماعات مستعملة', 'شماعتان مستعملتان'])) +
      fig(L('En attente de retrait', 'Awaiting pick-up', 'بانتظار الاستلام'), num(s.late), L('Promesse dépassée, non remise', 'Promise date passed, not handed over', 'تجاوزت الموعد ولم تُسلَّم'), '', s.late > 0) +
      fig(L('Solde à encaisser', 'Balance to collect', 'الرصيد المطلوب تحصيله'), amt(s.due), L('Encaissé aujourd’hui · ', 'Collected today · ', 'المحصّل اليوم · ') + mad(todayRevenue()).replace(' MAD', '\u00a0MAD'), 'MAD') +
    '</div>';
  }
  /* L'en-tête : le commerce, puis un fait qui n'est pas déjà un chiffre de la page. */
  function pageSub(s) {
    var v = venue() || {};
    var name = String(v.fullDisplay || v.name || L('Pressing', 'Dry cleaner', 'المصبنة')).split(' · ').join(' ');
    return name + ' · ' + num(s.active) + ' ' + plural(s.active, ['commande active', 'commandes actives'], ['active order', 'active orders'], ['طلب نشط', 'طلبات نشطة', 'طلبان نشطان']);
  }
  function open(view, label, icon, kind) {
    return '<button type="button" class="kb' + (kind === 'primary' ? ' atlas' : '') + '" data-pxd-open="' + esc(view) + '"' + (kind === 'primary' ? ' data-activation=write' : '') + '>' + (icon ? mi(icon) : '') + esc(label) + '</button>';
  }
  var HEAD_PICKUP = function () { return open('retrait', L('Retrait express', 'Quick pick-up', 'استلام سريع'), 'scan'); };
  function cardT(title, hint, extra) {
    return '<div class="kpg-card-head"><h2>' + esc(title) + '</h2>' + (hint ? '<span>' + esc(hint) + '</span>' : '') + (extra || '') + '</div>';
  }
  function emptyBlock(ic, title, body, cta, view) {
    return '<div class="kx-empty"><div class="ico">' + mi(ic) + '</div><h3>' + esc(title) + '</h3><p>' + esc(body) + '</p>' +
      (cta ? '<button type="button" class="kb" data-pxd-open="' + esc(view || 'comptoir') + '">' + esc(cta) + '</button>' : '') + '</div>';
  }
  function badge(o) {
    var st = effStatus(o);
    if (st === 'pret') return [L('Prêt', 'Ready', 'جاهز'), 'good'];
    if (st === 'trait') return [L('En traitement', 'In progress', 'قيد المعالجة'), 'warn'];
    if (st === 'livre') return [L('Remis', 'Handed over', 'تم التسليم'), 'neutral'];
    var late = o.readyAt && new Date(o.readyAt).getTime() < opsNow();
    return late ? [L('En attente de retrait', 'Awaiting pick-up', 'بانتظار الاستلام'), 'bad'] : [L('Reçu', 'Received', 'مستلم'), 'neutral'];
  }
  var TH = {
    client: function () { return L('Client', 'Customer', 'الزبون'); }, bon: function () { return L('Bon', 'Ticket', 'الطلب'); },
    pieces: function () { return L('Pièces', 'Garments', 'القطع'); }, rack: function () { return L('Cintre', 'Hanger', 'الشماعة'); },
    due: function () { return L('Solde', 'Balance', 'الرصيد'); }, status: function () { return L('Statut', 'Status', 'الحالة'); },
    actions: function () { return L('Actions', 'Actions', 'إجراءات'); }
  };
  function th(k) { return '<th scope="col">' + esc(TH[k]()) + '</th>'; }
  function thActions() { return '<th scope="col"><span class="pxd-sr">' + esc(TH.actions()) + '</span></th>'; }
  function who(o) { return esc((o.customer && o.customer.name) || L('Client de passage', 'Walk-in customer', 'زبون عابر')); }
  function bonCell(o, instant) { return '<td data-l="' + esc(TH.bon()) + '">' + esc(o.id) + '<small>' + esc(when(instant)) + '</small></td>'; }
  function piecesCell(o) {
    var n = (o.pieces || []).length;
    return '<td class="pxd-pcell"><div class="pxd-pc">' + garmentPreview(o.pieces) + '<span>' + num(n) + ' ' + pieces(n) + '</span></div></td>';
  }
  function cancelBtn(id, label, title) {
    return '<button class="kb sm" type="button" data-pxd-cancel="' + esc(id) + '"' + (title ? ' title="' + esc(title) + '"' : '') + '>' + esc(label) + '</button>';
  }
  /* Les commandes en cours : file de travail, atelier, vigilances. */
  function orderTable(rows, emptyTitle, emptyBody) {
    if (!rows.length) return emptyBlock('shirt', emptyTitle || L('Aucune commande à afficher', 'No orders to show', 'لا طلبات للعرض'),
      emptyBody || L('Les nouveaux dépôts apparaîtront ici dès qu’ils seront enregistrés sur la caisse.', 'New drop-offs will appear here as soon as they are saved on the till.', 'ستظهر الإيداعات الجديدة هنا فور تسجيلها في الصندوق.'),
      emptyTitle ? '' : L('Nouveau dépôt', 'New drop-off', 'إيداع جديد'), 'comptoir');
    return '<table class="kpg-rows"><thead><tr>' + th('client') + th('bon') + th('pieces') + th('rack') + th('due') + th('status') + thActions() + '</tr></thead><tbody>' +
      rows.map(function (o) {
        var b = badge(o), canCancel = effStatus(o) !== 'livre';
        return '<tr data-pxd-order="' + esc(o.id) + '"><td data-l="' + esc(TH.client()) + '">' + who(o) + '</td>' + bonCell(o, o.readyAt) + piecesCell(o) +
          '<td' + (o.rack ? ' data-l="' + esc(TH.rack()) + '"' : ' class="z"') + '>' + esc(o.rack || '') + '</td>' +
          '<td' + (o.due ? ' class="k" data-l="' + esc(TH.due()) + '"' : ' class="z"') + '>' + (o.due ? esc(mad(o.due)) : '') + '</td>' +
          '<td data-l="' + esc(TH.status()) + '"><span class="kpg-badge ' + b[1] + '">' + esc(b[0]) + '</span></td>' +
          '<td' + (canCancel ? ' class="pxd-cx"' : ' class="z"') + '>' + (canCancel ? cancelBtn(o.id, L('Annuler', 'Cancel', 'إلغاء'), L('Annuler la commande', 'Cancel the order', 'إلغاء الطلب')) : '') + '</td></tr>';
      }).join('') + '</tbody></table>';
  }
  function deliveredTable(rows) {
    if (!rows.length) return emptyBlock('ok', L('Aucune commande remise pour l’instant', 'No order handed over yet', 'لا طلبات مسلّمة بعد'), L('Les commandes remises au client apparaîtront ici.', 'Orders handed over to the customer will appear here.', 'ستظهر هنا الطلبات المسلّمة للزبون.'));
    return '<table class="kpg-rows"><thead><tr>' + th('client') + th('bon') + th('pieces') + th('status') + '</tr></thead><tbody>' +
      rows.slice(0, 20).map(function (o) {
        var b = badge(o);
        return '<tr data-pxd-order="' + esc(o.id) + '"><td data-l="' + esc(TH.client()) + '">' + who(o) + '</td>' + bonCell(o, o.collectedAt || o.readyAt) + piecesCell(o) +
          '<td data-l="' + esc(TH.status()) + '"><span class="kpg-badge ' + b[1] + '">' + esc(b[0]) + '</span></td></tr>';
      }).join('') + '</tbody></table>';
  }
  /* Les annulations restent consultables, avec qui les a faites : une commande
     qui disparaît sans trace est un litige qu'on ne peut plus trancher. */
  function cancelledTable(rows) {
    var more = rows.length - cancelledShown;
    return '<table class="kpg-rows"><thead><tr>' + th('client') + th('bon') + th('pieces') + '<th scope="col">' + esc(L('Détails', 'Details', 'التفاصيل')) + '</th>' + th('status') + thActions() + '</tr></thead><tbody>' +
      rows.slice(0, cancelledShown).map(function (o) {
        var by = o.cancelledBy && (o.cancelledBy.name || o.cancelledBy.role);
        /* Une annulation sans auteur n'a jamais été enregistrée par le serveur : c'est
           celle de l'ancien bouton, qui n'écrivait que dans ce navigateur. La caisse
           voit toujours cette commande vivante. On le dit, et on propose de la refaire
           pour de bon, plutôt que de l'annuler ou de la ressusciter à l'insu du patron. */
        var local = !by && !(o.cancelledBy && o.cancelledBy.id);
        var facts = [];
        if (by) facts.push(L('annulée par ', 'cancelled by ', 'ألغاها ') + esc(by));
        if (local) facts.push(L('annulation non enregistrée : la caisse la voit encore active', 'cancellation not saved: the till still sees it as active', 'الإلغاء غير مسجل: الصندوق لا يزال يراه نشطًا'));
        if (o.refundDue > 0) facts.push(mad(o.refundDue) + ' ' + L('à rembourser, à traiter par le responsable', 'refund due, manager action required', 'مبلغ واجب الرد، يتطلب تدخل المسؤول'));
        if (o.paid > 0) facts.push(mad(o.paid) + ' ' + L('encaissés', 'collected', 'محصّل'));
        return '<tr data-pxd-order="' + esc(o.id) + '"><td data-l="' + esc(TH.client()) + '">' + who(o) + '</td>' + bonCell(o, o.cancelledAt) + piecesCell(o) +
          '<td' + (facts.length ? ' data-l="' + esc(L('Détails', 'Details', 'التفاصيل')) + '"' : ' class="z"') + '>' + facts.join(' · ') + '</td>' +
          '<td data-l="' + esc(TH.status()) + '"><span class="kpg-badge ' + (local ? 'warn' : 'bad') + '">' + esc(local ? L('À confirmer', 'To confirm', 'للتأكيد') : L('Annulée', 'Cancelled', 'ملغاة')) + '</span></td>' +
          '<td' + (local ? ' class="pxd-cx"' : ' class="z"') + '>' + (local ? cancelBtn(o.id, L('Réessayer', 'Retry', 'إعادة المحاولة')) : '') + '</td></tr>';
      }).join('') + '</tbody></table>' +
      (more > 0 ? '<div class="pxd-more"><button class="kb sm" type="button" data-pxd-more-cancelled>' + esc(L('Afficher plus (', 'Show more (', 'عرض المزيد (') + num(more) + L(' restantes)', ' left)', ' متبقية)')) + '</button></div>' : '');
  }
  /* Le flux : une ligne par étape, son volume et sa barre. */
  function flowTable(s) {
    var stages = [
      [L('Reçues', 'Received', 'مستلمة'), s.received, L('À trier et contrôler', 'To sort and check', 'للفرز والمراجعة')],
      [L('En traitement', 'In progress', 'قيد المعالجة'), s.treating, L('Au moins une pièce en cours', 'At least one garment in progress', 'قطعة واحدة على الأقل قيد المعالجة')],
      [L('Prêtes', 'Ready', 'جاهزة'), s.ready, L('À ranger ou remettre', 'To rack or hand over', 'للتعليق أو التسليم')],
      [L('Remises', 'Handed over', 'مسلّمة'), s.delivered, L('Déjà rendues au client', 'Already returned to the customer', 'أُعيدت للزبون')]
    ];
    var mx = Math.max.apply(Math, stages.map(function (x) { return x[1]; }).concat([1]));
    return '<table class="kpg-rows"><thead><tr><th scope="col">' + esc(L('Étape', 'Stage', 'المرحلة')) + '</th><th scope="col">' + esc(L('Commandes', 'Orders', 'الطلبات')) + '</th><th scope="col" aria-hidden="true"></th></tr></thead><tbody>' +
      stages.map(function (x) {
        return '<tr><td data-l="' + esc(L('Étape', 'Stage', 'المرحلة')) + '">' + esc(x[0]) + '<small>' + esc(x[2]) + '</small></td><td class="k" data-l="' + esc(L('Commandes', 'Orders', 'الطلبات')) + '">' + num(x[1]) + '</td>' +
          '<td class="z"><div class="pxd-bar" aria-hidden="true"><i style="width:' + Math.max(3, Math.round(x[1] / mx * 100)) + '%"></i></div></td></tr>';
      }).join('') + '</tbody></table>';
  }
  /* Les commandes prêtes : cintre, prévenu ou non, solde. */
  function rackTable(s) {
    var ready = s.orders.filter(function (o) { return !isCancelled(o); }).filter(function (o) { return effStatus(o) === 'pret'; }).sort(function (a,b) { return new Date(a.readyAt || 0) - new Date(b.readyAt || 0); });
    if (!ready.length) return emptyBlock('rack', L('Rien de prêt pour le moment', 'Nothing ready yet', 'لا شيء جاهز حاليًا'), L('Les commandes prêtes et leur emplacement apparaîtront ici.', 'Ready orders and their location will appear here.', 'ستظهر هنا الطلبات الجاهزة ومكانها.'), L('Ouvrir le rangement', 'Open the rack', 'فتح التعليق'), 'rangement');
    return '<table class="kpg-rows"><thead><tr>' + th('client') + th('bon') + th('rack') + '<th scope="col">' + esc(L('Prévenu', 'Notified', 'الإبلاغ')) + '</th>' + th('due') + '</tr></thead><tbody>' +
      ready.map(function (o) {
        return '<tr data-pxd-order="' + esc(o.id) + '"><td data-l="' + esc(TH.client()) + '">' + who(o) + '</td><td data-l="' + esc(TH.bon()) + '">' + esc(o.id) + '</td>' +
          '<td data-l="' + esc(TH.rack()) + '">' + esc(o.rack || L('À ranger', 'To rack', 'للتعليق')) + '</td>' +
          '<td data-l="' + esc(L('Prévenu', 'Notified', 'الإبلاغ')) + '">' + (o.notified ? esc(notifiedLine(o)) : '<span class="kpg-badge warn">' + esc(L('À prévenir', 'To notify', 'للإبلاغ')) + '</span>') + '</td>' +
          '<td' + (o.due ? ' class="k" data-l="' + esc(TH.due()) + '"' : ' class="z"') + '>' + (o.due ? esc(mad(o.due)) : '') + '</td></tr>';
      }).join('') + '</tbody></table>';
  }
  function notice(s) {
    if (!s.unnotified) return '';
    return '<div class="kpg-notice warn" data-zone="notice">' + mi('bell') + '<div><b>' + num(s.unnotified) + ' ' + plural(s.unnotified, ['client à prévenir', 'clients à prévenir'], ['customer to notify', 'customers to notify'], ['زبون للإبلاغ', 'زبائن للإبلاغ', 'زبونان للإبلاغ']) + '</b><p>' +
      esc(L('Depuis la fiche de la commande sur la caisse, ouvrez WhatsApp pour envoyer le message « c’est prêt ». Kiwi ne l’envoie pas tout seul.', 'From the order sheet on the till, open WhatsApp to send the “it’s ready” message. Kiwi does not send it by itself.', 'من بطاقة الطلب في الصندوق افتح واتساب لإرسال رسالة «جاهز». لا يرسلها Kiwi تلقائيًا.')) + '</p></div></div>';
  }
  /* Quelques lignes « libellé · valeur » : deux colonnes, pas de repli à gérer. */
  function factRows(rows) {
    return '<table class="pxd-facts"><tbody>' + rows.map(function (r) { return '<tr><td>' + esc(r[0]) + '</td><td>' + esc(r[1]) + '</td></tr>'; }).join('') + '</tbody></table>';
  }

  /* Chaque page : { actions, notice, content }. Le titre est celui de pageMeta. */
  function pageParts(nav, s, active) {
    var cancelled = s.orders.filter(isCancelled), part = { actions: '', notice: '', content: '' };
    if (nav === 'pressing-orders') {
      var handed = s.orders.filter(function (o) { return !isCancelled(o); }).filter(function (o) { return effStatus(o) === 'livre'; });
      part.actions = HEAD_PICKUP() + open('comptoir', L('Nouveau dépôt', 'New drop-off', 'إيداع جديد'), 'add', 'primary');
      part.content = '<section class="kpg-card">' + cardT(L('Commandes actives', 'Active orders', 'الطلبات النشطة'), L('Triées par urgence et date de retrait', 'Sorted by urgency and pick-up date', 'مرتبة حسب الاستعجال وتاريخ الاستلام')) + orderTable(active) + '</section>' +
        '<section class="kpg-card">' + cardT(L('Commandes remises', 'Handed-over orders', 'الطلبات المسلّمة'), L('Historique conservé pour le suivi client', 'History kept for customer follow-up', 'السجل محفوظ لمتابعة الزبائن')) + deliveredTable(handed) + '</section>' +
        (cancelled.length ? '<section class="kpg-card">' + cardT(L('Commandes annulées', 'Cancelled orders', 'الطلبات الملغاة'), L('Avec la personne qui les a annulées', 'With the person who cancelled them', 'مع من ألغاها')) + cancelledTable(cancelled) + '</section>' : '');
    } else if (nav === 'pressing-workshop') {
      part.actions = open('comptoir', L('Nouveau dépôt', 'New drop-off', 'إيداع جديد'), 'add', 'primary');
      part.content = '<section class="kpg-card">' + cardT(L('Vue atelier', 'Workshop view', 'نظرة على الورشة'), L('Une commande avance selon l’état de ses pièces', 'An order moves with the state of its garments', 'يتقدم الطلب بحسب حالة قطعه')) + flowTable(s) + '</section>' +
        '<section class="kpg-card">' + cardT(L('File de production', 'Production queue', 'قائمة الإنتاج'), L('Promesses échues en premier, puis échéances les plus proches', 'Passed promises first, then nearest due dates', 'المواعيد المتجاوزة أولًا ثم الأقرب')) + orderTable(active) + '</section>';
    } else if (nav === 'pressing-pickup') {
      part.actions = open('retrait', L('Retrait express', 'Quick pick-up', 'استلام سريع'), 'scan', 'primary');
      part.notice = notice(s);
      part.content = '<section class="kpg-card">' + cardT(L('Prêtes au retrait', 'Ready for pick-up', 'جاهزة للاستلام'), L('Cintre, notification et solde sur le même écran', 'Hanger, notification and balance on one screen', 'الشماعة والإبلاغ والرصيد في شاشة واحدة')) + rackTable(s) + '</section>' +
        '<section class="kpg-card">' + cardT(L('Retrait en trois gestes', 'Pick-up in three steps', 'الاستلام في ثلاث خطوات'), L('À la caisse : recherchez le téléphone, encaissez le solde, remettez les pièces.', 'On the till: search the phone number, collect the balance, hand over the garments.', 'في الصندوق: ابحث بالهاتف، حصّل الرصيد، سلّم القطع.')) +
          factRows([[L('1 · Identifier le client', '1 · Find the customer', '1 · تحديد الزبون'), L('Téléphone ou scan', 'Phone or scan', 'الهاتف أو المسح')], [L('2 · Vérifier les pièces', '2 · Check the garments', '2 · التحقق من القطع'), L('Bon détaillé', 'Detailed ticket', 'الطلب المفصّل')], [L('3 · Libérer le cintre', '3 · Free the hanger', '3 · تحرير الشماعة'), L('Après la remise', 'After hand-over', 'بعد التسليم')]]) + '</section>';
    } else if (nav === 'pressing-services') {
      /* Les compteurs suivent les services de la caisse : un compteur à zéro
         s'écrit « 0 pièce » (singulier), jamais « 0 pièces actives ». */
      var serviceLabels = { lavage: L('Lavage', 'Washing', 'الغسيل'), repassage: L('Repassage', 'Ironing', 'الكي'), detachage: L('Détachage', 'Stain removal', 'إزالة البقع'), retouche: L('Retouche', 'Alterations', 'التعديل') };
      var load = Object.keys(serviceLabels).map(function (id) {
        var count = Number((s.services || {})[id] || 0);
        return [serviceLabels[id], num(count) + ' ' + pieces(count) + ' ' + plural(count, ['active', 'actives'], ['in progress', 'in progress'], ['نشطة', 'نشطة', 'نشطتان'])];
      });
      part.actions = open('tarifs', L('Ouvrir la caisse', 'Open the till', 'فتح الصندوق')) + '<button type="button" class="kb atlas" data-activation=write data-pxd-new-item>' + mi('add') + esc(L('Nouvel article', 'New item', 'قطعة جديدة')) + '</button>';
      part.content = '<section class="kpg-card pxd-pce" data-pce-card><div data-pce-host></div></section>' +
        '<div class="pxd-two"><section class="kpg-card">' + cardT(L('Charge par traitement', 'Load by treatment', 'الحمل حسب المعالجة'), L('Pièces des commandes encore présentes dans l’atelier.', 'Garments of the orders still in the workshop.', 'قطع الطلبات التي لا تزال في الورشة.')) + factRows(load) + '</section>' +
        '<section class="kpg-card">' + cardT(L('Application des tarifs', 'How prices apply', 'تطبيق الأسعار'), L('Une modification s’applique aux prochains dépôts. Les anciens tickets gardent le nom et le prix convenus avec le client.', 'A change applies to the next drop-offs. Past tickets keep the name and price agreed with the customer.', 'يسري التعديل على الإيداعات القادمة. تحتفظ التذاكر السابقة بالاسم والسعر المتفق عليهما مع الزبون.')) +
          factRows([[L('Caisse appairée', 'Paired till', 'صندوق مقترن'), L('Synchronisée par établissement', 'Synced per business', 'متزامن لكل منشأة')], [L('Article masqué', 'Hidden item', 'قطعة مخفية'), L('Conservé dans l’historique', 'Kept in the history', 'محفوظ في السجل')], [L('Prix vide', 'Empty price', 'سعر فارغ'), L('Service non proposé', 'Service not offered', 'الخدمة غير متوفرة')]]) + '</section></div>';
    } else if (nav === 'pressing-quality') {
      var attention = active.filter(function (o) { return (o.pieces || []).some(function (p) { return p.notes; }); });
      part.actions = open('commandes', L('Ouvrir la file de travail', 'Open the work queue', 'فتح قائمة العمل'));
      part.content = '<section class="kpg-card">' + cardT(L('Vigilances actives', 'Active care notes', 'الملاحظات النشطة'), L('Taches et instructions particulières', 'Stains and special instructions', 'البقع والتعليمات الخاصة')) +
        (attention.length ? orderTable(attention) : emptyBlock('ok', L('Aucune vigilance ouverte', 'No open care note', 'لا ملاحظات مفتوحة'), L('Une tache ou une instruction saisie au comptoir apparaîtra ici.', 'A stain or instruction entered at the counter will appear here.', 'ستظهر هنا أي بقعة أو تعليمة تُسجَّل في الصندوق.'), L('Nouveau dépôt', 'New drop-off', 'إيداع جديد'), 'comptoir')) + '</section>' +
        '<section class="kpg-card">' + cardT(L('Avant la remise', 'Before hand-over', 'قبل التسليم'), L('Kiwi ne contrôle pas la qualité à votre place : une commande est « prête » quand vous la marquez prête, ou quand l’heure promise au client est atteinte.', 'Kiwi does not check quality for you: an order is “ready” when you mark it ready, or when the time promised to the customer is reached.', 'لا يراقب Kiwi الجودة نيابةً عنك: يصبح الطلب «جاهزًا» عندما تحدده جاهزًا أو عند بلوغ الوقت الموعود للزبون.')) +
          factRows([[L('Commandes prêtes', 'Ready orders', 'طلبات جاهزة'), num(s.ready)], [L('Pièces documentées', 'Documented garments', 'قطع موثّقة'), num(s.attention)], [L('Clients encore à prévenir', 'Customers still to notify', 'زبائن لم يُبلَّغوا بعد'), num(s.unnotified)]]) + '</section>';
    } else {
      part.content = '<div data-prd-host></div>';   /* collectes et livraisons : assets/pressing-rounds.js (scorecard 917) */
    }
    return part;
  }

  function showPage(nav) {
    if (!current || PAGE_IDS.indexOf(nav) < 0 || !window.Kiwi || !Kiwi.appPage) return;
    var meta = pageMeta(nav), s = summary(), part = pageParts(nav, s, sortedActive(s));
    currentPage = nav;
    Kiwi.appPage(nav, { title: meta[0], subtitle: pageSub(s), actions: part.actions, body: part.notice + pageFigures(s) + '<div class="pxd-pg" data-zone="content">' + part.content + '</div>' });
    if (nav === 'pressing-services') requestAnimationFrame(function () {
      var editor = document.querySelector('[data-pce-host]');
      if (editor && window.KiwiPressingCatalog) KiwiPressingCatalog.mountEditor(editor);
      if (editor) import('./pressing-b2b-card.js?v=5').then(function (m) { return m.mount(editor); }).catch(function () {});   // remise B2B du commerçant
    });
    if (nav === 'pressing-delivery') requestAnimationFrame(function () {
      var rh = document.querySelector('[data-prd-host]');
      if (rh) import('./pressing-rounds.js?v=3').then(function (m) { m.mount(rh, { lang: lang, readyOrders: function () { return summary().orders.filter(function (o) { return !isCancelled(o) && effStatus(o) === 'pret'; }).map(function (o) { return { id: o.id, ref: o.id, name: (o.customer && o.customer.name) || '', phone: (o.customer && o.customer.phone) || '' }; }); } }); }).catch(function () {});
    });
  }
  /* Une relecture périodique ne doit pas reconstruire l'éditeur de tarifs sous
     les doigts du commerçant : sur « Services & tarifs », seuls les volumes par
     traitement dépendent des commandes, on ne repeint que ces cartes-là. */
  function refreshCurrent() {
    if (!currentPage) return;
    if (currentPage === 'pressing-services' || currentPage === 'pressing-delivery') {   /* les tournées se repeignent elles-mêmes, jamais sous les doigts */
      if (document.querySelector('[data-pce-host] input:focus, [data-pce-host] select:focus')) return;
      var band = document.querySelector('.pxd-pg') && document.querySelector('.kx-kpi-strip[data-zone="figures"]');
      if (band) band.outerHTML = pageFigures(summary());
      return;
    }
    showPage(currentPage);
  }
  function openTill(view) {
    try { sessionStorage.setItem('kiwiPressingStartView', view || 'comptoir'); } catch (_) {}
    window.location.href = 'kiwi-caisse.html';
  }
  function ensureHost() {
    if (host && host.isConnected) return host;
    var container = document.querySelector('.container');
    if (!container) return null;
    host = document.createElement('section');
    host.className = 'pressing-home';
    host.setAttribute('aria-label', 'Tableau de bord pressing');
    container.insertBefore(host, container.querySelector('.status-bar') || null);
    return host;
  }
  function activate() {
    current = isPressing();
    document.body.classList.remove('is-pressing');
    if (host) host.remove();
    host = null;
    try { if (current && window.KiwiPressingOps && KiwiPressingOps.bindCloud) KiwiPressingOps.bindCloud(); } catch (_) {}
    try { if (current && window.KiwiPressingCatalog && KiwiPressingCatalog.bind) KiwiPressingCatalog.bind(); } catch (_) {}
  }

  /* Annuler depuis le tableau de bord. L'ancien bouton écrivait une annulation
     dans ce navigateur seulement : le serveur refuse d'enregistrer une
     annulation qui ne vient pas de /api/pressing/cancel (c'est la preuve de qui
     a annulé), la copie restait « à envoyer » pour toujours, et la caisse
     continuait d'afficher la commande comme active. On passe maintenant par la
     même route que la caisse, avec la session du propriétaire à la place du
     code manager, puis on applique ici ce que le serveur a enregistré. */
  function cancelOnServer(id) {
    var merchant = '';
    try { merchant = KiwiPressingOps.scope(); } catch (_) {}
    if (!merchant) return Promise.resolve({ ok: false, error: 'no-merchant' });
    return fetch('/api/pressing/cancel', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ merchant: merchant, orderId: String(id) })
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) { return r.ok && j && j.ok ? j : { ok: false, error: (j && j.error) || ('http-' + r.status) }; });
    }).catch(function () { return { ok: false, error: 'network' }; });
  }
  function cancelMessage(error) {
    if (error === 'order-not-found') return L('Cette commande n’est pas encore arrivée sur le serveur : réessayez dans un instant.', 'This order has not reached the server yet: try again in a moment.', 'لم يصل هذا الطلب إلى الخادم بعد: أعد المحاولة بعد لحظة.');
    if (error === 'network') return L('Pas de connexion : l’annulation n’a pas été enregistrée.', 'No connection: the cancellation was not saved.', 'لا اتصال: لم يُسجَّل الإلغاء.');
    return L('L’annulation n’a pas pu être enregistrée.', 'The cancellation could not be saved.', 'تعذر تسجيل الإلغاء.');
  }

  /* The shared dashboard registers its delegated sidebar listener during the
   * venues boot, before this module. Listen at window capture level so a
   * pressing destination is claimed before that generic handler can turn it
   * into a boutique starter page. */
  window.addEventListener('click', function (e) {
    var open = e.target.closest && e.target.closest('[data-pxd-open]');
    if (open) { e.preventDefault(); openTill(open.dataset.pxdOpen); return; }
    var newItem = e.target.closest && e.target.closest('[data-pxd-new-item]');
    if (newItem) {
      e.preventDefault();
      var catalogHost = document.querySelector('[data-pce-host]');
      if (catalogHost && window.KiwiPressingCatalog && KiwiPressingCatalog.toggleNew) KiwiPressingCatalog.toggleNew(catalogHost);
      return;
    }
    var moreCancelled = e.target.closest && e.target.closest('[data-pxd-more-cancelled]');
    if (moreCancelled) { e.preventDefault(); cancelledShown += 20; if (currentPage) showPage(currentPage); return; }
    var cancel = e.target.closest && e.target.closest('[data-pxd-cancel]');
    if (cancel) {
      e.preventDefault();
      var id = cancel.dataset.pxdCancel;
      var row = null;
      try { row = KiwiPressingOps.summary().orders.filter(function (o) { return o.id === id; })[0]; } catch (_) {}
      var paid = row ? Number(row.paid) || 0 : 0;
      var ask = L('Confirmer l’annulation de la commande ', 'Confirm cancelling order ', 'تأكيد إلغاء الطلب ') + id + ' ?' +
        (paid > 0 ? '\n\n' + mad(paid) + ' ' + L('ont déjà été encaissés sur cette commande. L’annulation ne rembourse rien : ces encaissements restent au journal des ventes.', 'were already collected on this order. Cancelling does not refund anything: those payments stay in the sales journal.', 'تم تحصيلها مسبقًا على هذا الطلب. الإلغاء لا يردّ أي مبلغ: تبقى هذه المدفوعات في سجل المبيعات.') : '');
      if (confirm(ask)) {
        cancel.disabled = true;
        cancelOnServer(id).then(function (res) {
          cancel.disabled = false;
          if (!res.ok) { if (typeof Kiwi !== 'undefined' && Kiwi.toast) Kiwi.toast(cancelMessage(res.error), { type: 'warn', force: true }); return; }
          if (window.KiwiPressingOps && KiwiPressingOps.cancelOrder) {
            KiwiPressingOps.cancelOrder(id, res.actor, res.cancelledAt);
            if (typeof Kiwi !== 'undefined' && Kiwi.toast) Kiwi.toast(L('Commande ', 'Order ', 'الطلب ') + id + L(' annulée', ' cancelled', ' ملغى'));
            if (currentPage) showPage(currentPage);
            else renderHome();
          }
        });
      }
      return;
    }
    var page = e.target.closest && e.target.closest('[data-pxd-page]');
    if (page) { e.preventDefault(); showPage(page.dataset.pxdPage); return; }
    var nav = e.target.closest && e.target.closest('.sidebar nav a[data-nav]');
    if (!nav || !current) return;
    if (PAGE_IDS.indexOf(nav.dataset.nav) >= 0) {
      e.preventDefault(); e.stopImmediatePropagation(); showPage(nav.dataset.nav); return;
    }
  }, true);

  function boot() {
    activate();
    try { if (window.KiwiPressingOps && KiwiPressingOps.bindCloud) KiwiPressingOps.bindCloud(); } catch (_) {}
    try { if (window.KiwiPressingOps) KiwiPressingOps.subscribe(function () { refreshCurrent(); }); } catch (_) {}
    try { if (window.KiwiPressingCatalog) KiwiPressingCatalog.subscribe(function () { if (currentPage === 'pressing-services') showPage(currentPage); }); } catch (_) {}
    try { KiwiVenue.subscribe(activate); } catch (_) {}
    window.addEventListener('kiwi:langchange', function () { activate(); if (currentPage && current) showPage(currentPage); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  window.KiwiPressingDashboard = { render: renderHome, showPage: showPage, isActive: function () { return current; } };
})();
