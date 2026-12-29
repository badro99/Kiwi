/* La cloche d'un vrai commerce (GET /api/notifications, functions/api/notifications.js).
 *
 * Deux groupes, dans le tiroir de la cloche :
 *   · « À traiter » : ce qui attend quelqu'un (pont d'impression hors ligne,
 *     ticket bloqué, caisse muette, commande à confirmer, accord demandé,
 *     clôture Z qui ne colle pas au serveur, contrat qui se termine) ;
 *   · « Dernières 24 heures » : ce qui s'est passé (réservations, ventes
 *     annulées, plats annulés en cuisine, remboursements).
 * Chaque ligne dit quand, et « Voir » ouvre la page où on la règle.
 *
 * Lu / non lu : le serveur garde, par commerce, l'heure de la dernière
 * ouverture de la cloche (POST /api/notifications). La pastille compte les
 * lignes plus récentes que cette heure, la même sur chaque appareil du
 * commerce. Ouvrir la cloche la remet à zéro ; les lignes restent listées.
 * Si l'envoi échoue, cet appareil retient l'heure en local en attendant.
 *
 * États : chargement (squelette), erreur (dit qu'on ne sait pas, propose de
 * réessayer, garde la dernière lecture si on en a une), vide (dit ce qui
 * viendra s'y ranger), réservé (un rôle sans accès aux chiffres).
 *
 * Une seule pastille sur la cloche : celle-ci additionne les autres (écart de
 * clôture de z-reconciliation.js, opérations de quarantine-ui.js) et les
 * cache, au lieu de poser deux ou trois pastilles côte à côte.
 * Des nombres seulement : aucun nom de client, aucun code. */
(function () {
  'use strict';
  if (window.KiwiNotifFeed) return;
  const T = {
    fr: {
      title: 'Notifications', act: 'À traiter', info: 'Dernières 24 heures',
      loading: 'Lecture des notifications…',
      errorT: 'Notifications indisponibles', errorD: 'Le serveur n’a pas répondu. Rien n’est perdu : réessayez dans un instant.',
      stale: 'Dernière lecture {t}. Le serveur n’a pas répondu.', retry: 'Réessayer',
      deniedT: 'Réservé au patron et aux responsables', deniedD: 'Votre accès ne comprend pas les chiffres du commerce.',
      emptyT: 'Rien à signaler',
      emptyD: 'Les impressions en échec, les caisses hors ligne, les commandes à confirmer, les accords demandés, les écarts de clôture, les nouvelles réservations et les annulations apparaîtront ici.',
      open: 'Voir', now: 'à l’instant', since: 'il y a {t}', min: '{n} min', h: '{n} h', yest: 'hier {h}', unread: 'non lue',
      'print-incident': {
        offline: ['Pont d’impression hors ligne', 'Une caisse a envoyé un ticket et aucun pont d’impression n’a répondu. Vérifiez la tablette du pont et l’imprimante.'],
        stuck: ['Impression bloquée', 'Un ticket a été pris par le pont sans être imprimé. Vérifiez le papier et que l’imprimante est allumée.'],
        direct: ['Imprimante injoignable', 'Une imprimante n’a pas répondu à la caisse. Vérifiez qu’elle est allumée, puis que la caisse et l’imprimante sont sur le même Wi-Fi.'],
      },
      'print-failed': ['{n} ticket non imprimé', '{n} tickets non imprimés', 'L’imprimante n’a pas répondu.'],
      'till-offline': ['Une caisse ne répond plus', '{n} appareils ne répondent plus', 'Silencieux depuis plus de 10 minutes.', '« {label} » est silencieux depuis plus de 10 minutes.'],
      'web-orders': ['{n} commande en ligne à confirmer', '{n} commandes en ligne à confirmer', 'Le client attend votre réponse.', 'La plus ancienne attend depuis {t}.'],
      'orders-pending': ['{n} commande en attente', '{n} commandes en attente', 'Passées par QR ou en livraison, pas encore acceptées.', 'La plus ancienne attend depuis {t}.'],
      approvals: ['{n} demande d’accord', '{n} demandes d’accord', 'La caisse attend votre réponse (sortie d’espèces ou annulation).'],
      'z-gap': ['Clôture du {day} à vérifier', '{n} clôtures à vérifier', 'Compté en caisse : {reported}. Enregistré dans Kiwi : {server}. Différence : {amount}.',
        'Les deux totaux sont égaux ({reported}), mais une vente n’a pas le même montant ou le même moyen de paiement des deux côtés.',
        'Ventes pas encore reçues : {missing}. Ouvrez la caisse avec internet, elle les renvoie toute seule.'],
      'close-ok': ['Caisse juste, écart 0 MAD', 'Compté {counted}, exactement ce qui était attendu.'],
      'close-gap': ['Il manque {amount} à la clôture', '{amount} en trop à la clôture', 'Caisse fermée sans compter', 'Attendu {expected}, compté {counted}.', 'Attendu {expected}. Personne n’a compté le tiroir.', 'Clôture faite par {by}.', 'Motif : {reason}.'],
      'close-why': { counting: 'erreur de comptage', change: 'erreur de monnaie rendue', unrecorded: 'vente ou sortie non saisie', other: 'autre' }, 'close-view': 'Voir le rapport',
      'z-view': 'Voir les ventes du jour', 'z-ok': 'C’est vérifié', 'z-busy': 'Enregistrement…',
      'z-done': 'Clôture du {day} vérifiée', 'z-doneD': 'Cette alerte ne reviendra pas, sauf si l’écart augmente.',
      'z-fail': 'Non enregistré', 'z-failD': 'Le serveur n’a pas répondu. Réessayez dans un instant.',
      'team-check': ['Équipe : {n} fiche à vérifier', 'Équipe : {n} fiches à vérifier', 'À cause d’une mauvaise sauvegarde de Kiwi, une partie des informations de votre équipe a été perdue, pas tout. Les noms, les postes et les codes sont toujours là. Les salaires, téléphones, e-mails et contrats peuvent manquer : ouvrez chaque fiche et complétez-la. Le problème est corrigé, toutes nos excuses.'],
      'team-view': 'Ouvrir l’équipe', 'team-done': 'Équipe vérifiée', 'team-doneD': 'Cette alerte ne reviendra pas.',
      contracts: ['{n} contrat à suivre', '{n} contrats à suivre', 'Le plus proche se termine dans {days} jours (CDD ou stage) : renouvelez ou préparez le départ.', 'Un contrat est terminé depuis {days} jours et la personne est encore dans l’équipe.', 'Le plus proche se termine aujourd’hui (CDD ou stage).'],
      bookings: ['{n} nouvelle réservation', '{n} nouvelles réservations', 'Arrivées ces dernières 24 heures.'],
      'stock-low': ['{n} article en stock bas', '{n} articles en stock bas', 'épuisé', ' et {n} autre', ' et {n} autres'],
      'stock-price': ['{n} prix en hausse à la réception', '{n} prix en hausse à la réception', 'Reçu à la caisse plus de 20 % au-dessus du dernier prix, ces 7 derniers jours.'],
      'stock-orders-todo': ['{n} commande fournisseur à envoyer', '{n} commandes fournisseur à envoyer', 'Préparé à la caisse. À vous de transmettre au fournisseur.'],
      'stock-orders': ['{n} commande fournisseur envoyée de la caisse', '{n} commandes fournisseur envoyées de la caisse', 'Ces dernières 24 heures, dans Stock › Commandes.'],
      voids: ['{n} vente annulée', '{n} ventes annulées', '{amount} au total, sur 24 heures.'],
      'kitchen-voids': ['{n} plat annulé en cuisine', '{n} plats annulés en cuisine', '{amount} au total, sur 24 heures.'],
      refunds: ['{n} remboursement', '{n} remboursements', '{amount} rendus, sur 24 heures.'],
      discounts: ['{n} remise hors de vos règles', '{n} remises hors de vos règles', '{amount} de ventes concernées, sur 24 heures.'],
      phone: 'Alertes sur ce téléphone', phoneD: 'Commandes fournisseur, écarts de caisse et total d’hier, même app fermée.',
    },
    en: {
      title: 'Notifications', act: 'To handle', info: 'Last 24 hours',
      loading: 'Reading notifications…',
      errorT: 'Notifications unavailable', errorD: 'The server did not answer. Nothing is lost: try again in a moment.',
      stale: 'Last read {t}. The server did not answer.', retry: 'Try again',
      deniedT: 'For the owner and managers', deniedD: 'Your access does not include the business figures.',
      emptyT: 'Nothing to report',
      emptyD: 'Failed prints, offline tills, orders to confirm, approval requests, closing gaps, new bookings and cancellations will appear here.',
      open: 'View', now: 'just now', since: '{t} ago', min: '{n} min', h: '{n} h', yest: 'yesterday {h}', unread: 'unread',
      'print-incident': {
        offline: ['Print bridge offline', 'A till sent a ticket and no print bridge answered. Check the bridge tablet and the printer.'],
        stuck: ['Printing stuck', 'The bridge took a ticket without printing it. Check the paper and that the printer is on.'],
        direct: ['Printer unreachable', 'A printer did not answer the till. Check that it is on, then that the till and the printer are on the same Wi-Fi.'],
      },
      'print-failed': ['{n} ticket not printed', '{n} tickets not printed', 'The printer did not answer.'],
      'till-offline': ['A till stopped answering', '{n} devices stopped answering', 'Silent for more than 10 minutes.', '“{label}” has been silent for more than 10 minutes.'],
      'web-orders': ['{n} online order to confirm', '{n} online orders to confirm', 'The customer is waiting for your answer.', 'The oldest has waited {t}.'],
      'orders-pending': ['{n} order waiting', '{n} orders waiting', 'Placed by QR or for delivery, not accepted yet.', 'The oldest has waited {t}.'],
      approvals: ['{n} approval request', '{n} approval requests', 'The till is waiting for your answer (cash out or cancellation).'],
      'z-gap': ['Closing of {day} to check', '{n} closings to check', 'Counted at the till: {reported}. Recorded in Kiwi: {server}. Difference: {amount}.',
        'Both totals are equal ({reported}), but one sale has a different amount or payment method on each side.',
        'Sales not received yet: {missing}. Open the till with internet, it sends them again by itself.'],
      'close-ok': ['Till balanced, difference 0 MAD', 'Counted {counted}, exactly what was expected.'],
      'close-gap': ['Till closed {amount} short', 'Till closed {amount} over', 'Till closed without a count', 'Expected {expected}, counted {counted}.', 'Expected {expected}. Nobody counted the drawer.', 'Closed by {by}.', 'Reason: {reason}.'],
      'close-why': { counting: 'counting error', change: 'wrong change given', unrecorded: 'sale or cash out not entered', other: 'other' }, 'close-view': 'View the report',
      'z-view': 'View the day’s sales', 'z-ok': 'All checked', 'z-busy': 'Saving…',
      'z-done': 'Closing of {day} checked', 'z-doneD': 'This alert will not come back, unless the gap grows.',
      'z-fail': 'Not saved', 'z-failD': 'The server did not answer. Try again in a moment.',
      'team-check': ['Team: {n} card to check', 'Team: {n} cards to check', 'Because of a bad save by Kiwi, part of your team’s information was lost, not all of it. Names, roles and codes are still there. Salaries, phones, e-mails and contracts may be missing: open each card and complete it. The problem is fixed, and we are sorry.'],
      'team-view': 'Open the team', 'team-done': 'Team checked', 'team-doneD': 'This alert will not come back.',
      contracts: ['{n} contract to follow up', '{n} contracts to follow up', 'The nearest ends in {days} days (fixed-term or internship): renew it or plan the departure.', 'A contract ended {days} days ago and the person is still on the team.', 'The nearest ends today (fixed-term or internship).'],
      bookings: ['{n} new booking', '{n} new bookings', 'Received in the last 24 hours.'],
      'stock-low': ['{n} item low in stock', '{n} items low in stock', 'sold out', ' and {n} more', ' and {n} more'],
      'stock-price': ['{n} price up at delivery', '{n} prices up at delivery', 'Received at the till more than 20% above the last price, in the last 7 days.'],
      'stock-orders-todo': ['{n} supplier order to send', '{n} supplier orders to send', 'Prepared at the till. It is up to you to send it to the supplier.'],
      'stock-orders': ['{n} supplier order sent from the till', '{n} supplier orders sent from the till', 'In the last 24 hours, under Stock › Orders.'],
      voids: ['{n} sale cancelled', '{n} sales cancelled', '{amount} in total, over 24 hours.'],
      'kitchen-voids': ['{n} dish cancelled in the kitchen', '{n} dishes cancelled in the kitchen', '{amount} in total, over 24 hours.'],
      refunds: ['{n} refund', '{n} refunds', '{amount} returned, over 24 hours.'],
      discounts: ['{n} discount outside your rules', '{n} discounts outside your rules', '{amount} of sales concerned, over 24 hours.'],
      phone: 'Alerts on this phone', phoneD: 'Supplier orders, till differences and yesterday’s total, even with the app closed.',
    },
    ar: {
      title: 'الإشعارات', act: 'للمعالجة', info: 'آخر 24 ساعة',
      loading: 'جارٍ قراءة الإشعارات…',
      errorT: 'الإشعارات غير متاحة', errorD: 'لم يستجب الخادم. لم يضع شيء: أعد المحاولة بعد قليل.',
      stale: 'آخر قراءة {t}. لم يستجب الخادم.', retry: 'إعادة المحاولة',
      deniedT: 'خاص بصاحب المحل والمسؤولين', deniedD: 'صلاحياتك لا تشمل أرقام المحل.',
      emptyT: 'لا شيء يستدعي الانتباه',
      emptyD: 'ستظهر هنا الطباعات الفاشلة، والصناديق غير المتصلة، والطلبات التي تنتظر التأكيد، وطلبات الموافقة، وفروق الإغلاق، والحجوزات الجديدة، والإلغاءات.',
      open: 'عرض', now: 'الآن', since: 'منذ {t}', min: '{n} د', h: '{n} س', yest: 'أمس {h}', unread: 'غير مقروء',
      'print-incident': {
        offline: ['جسر الطباعة غير متصل', 'أرسل صندوق تذكرة ولم يستجب أي جسر طباعة. تحقق من لوحة الجسر ومن الطابعة.'],
        stuck: ['الطباعة متوقفة', 'أخذ الجسر تذكرة دون طباعتها. تحقق من الورق ومن أن الطابعة مشغّلة.'],
        direct: ['لا يمكن الوصول إلى الطابعة', 'لم تستجب إحدى الطابعات للصندوق. تأكد من أنها مشغّلة، ثم من أن الصندوق والطابعة على شبكة الواي فاي نفسها.'],
      },
      'print-failed': ['{n} تذكرة لم تُطبع', '{n} تذاكر لم تُطبع', 'الطابعة لم تستجب.'],
      'till-offline': ['صندوق توقف عن الاستجابة', '{n} أجهزة توقفت عن الاستجابة', 'صامت منذ أكثر من 10 دقائق.', '«{label}» صامت منذ أكثر من 10 دقائق.'],
      'web-orders': ['{n} طلب عبر الإنترنت ينتظر التأكيد', '{n} طلبات عبر الإنترنت تنتظر التأكيد', 'الزبون ينتظر جوابكم.', 'أقدمها ينتظر منذ {t}.'],
      'orders-pending': ['{n} طلب في الانتظار', '{n} طلبات في الانتظار', 'عبر QR أو التوصيل، لم يُقبل بعد.', 'أقدمها ينتظر منذ {t}.'],
      approvals: ['{n} طلب موافقة', '{n} طلبات موافقة', 'الصندوق ينتظر جوابكم (سحب نقدي أو إلغاء).'],
      'z-gap': ['إغلاق {day} للتحقق', '{n} إغلاقات للتحقق', 'المحسوب في الصندوق: {reported}. المسجل في Kiwi: {server}. الفرق: {amount}.',
        'المجموعان متساويان ({reported})، لكن مبلغ إحدى المبيعات أو طريقة دفعها مختلفة بين الجهتين.',
        'مبيعات لم تصل بعد: {missing}. افتح الصندوق مع الإنترنت وسيعيد إرسالها تلقائيا.'],
      'close-ok': ['الصندوق مضبوط، الفرق 0 MAD', 'المعدود {counted}، وهو المتوقع بالضبط.'],
      'close-gap': ['نقص {amount} عند إقفال الصندوق', 'زيادة {amount} عند إقفال الصندوق', 'أُقفل الصندوق دون عدّ', 'المتوقع {expected}، المعدود {counted}.', 'المتوقع {expected}. لم يَعُدّ أحد نقود الصندوق.', 'أقفله {by}.', 'السبب: {reason}.'],
      'close-why': { counting: 'خطأ في العدّ', change: 'خطأ في ردّ الباقي', unrecorded: 'بيع أو سحب لم يُسجَّل', other: 'سبب آخر' }, 'close-view': 'عرض التقرير',
      'z-view': 'عرض مبيعات اليوم', 'z-ok': 'تم التحقق', 'z-busy': 'جارٍ الحفظ…',
      'z-done': 'تم التحقق من إغلاق {day}', 'z-doneD': 'لن يعود هذا التنبيه إلا إذا زاد الفرق.',
      'z-fail': 'لم يتم الحفظ', 'z-failD': 'لم يستجب الخادم. أعد المحاولة بعد قليل.',
      'team-check': ['الفريق: {n} بطاقة للتحقق', 'الفريق: {n} بطاقات للتحقق', 'بسبب حفظ خاطئ من Kiwi ضاع جزء من معلومات فريقك، وليس كلها. الأسماء والوظائف والرموز ما زالت موجودة. قد تنقص الأجور والهواتف والبريد الإلكتروني والعقود: افتح كل بطاقة وأكملها. تم إصلاح المشكلة، ونعتذر منكم.'],
      'team-view': 'فتح الفريق', 'team-done': 'تم التحقق من الفريق', 'team-doneD': 'لن يعود هذا التنبيه.',
      contracts: ['{n} عقد للمتابعة', '{n} عقود للمتابعة', 'أقرب عقد ينتهي قريبا، الأيام المتبقية: {days} (عقد محدد المدة أو تدريب). جدّده أو حضّر المغادرة.', 'انتهى عقد، والأيام التي مرّت على نهايته: {days}، وما زال الشخص ضمن الفريق.', 'أقرب عقد ينتهي اليوم (عقد محدد المدة أو تدريب).'],
      bookings: ['{n} حجز جديد', '{n} حجوزات جديدة', 'وصلت خلال آخر 24 ساعة.'],
      'stock-low': ['مخزون منخفض: {n}', 'مخزون منخفض: {n}', 'نفد', ' و{n} غيرها', ' و{n} غيرها'],
      'stock-price': ['{n} ثمن مرتفع عند الاستلام', '{n} أثمان مرتفعة عند الاستلام', 'استُلم في الصندوق بأكثر من 20 % فوق آخر ثمن، خلال آخر 7 أيام.'],
      'stock-orders-todo': ['{n} طلب مورد للإرسال', '{n} طلبات موردين للإرسال', 'أُعدّ في الصندوق: عليك إرساله إلى المورد.'],
      'stock-orders': ['{n} طلب مورد أُرسل من الصندوق', '{n} طلبات موردين أُرسلت من الصندوق', 'خلال آخر 24 ساعة، في المخزون › الطلبات.'],
      voids: ['{n} عملية بيع ملغاة', '{n} عمليات بيع ملغاة', 'المجموع {amount} خلال 24 ساعة.'],
      'kitchen-voids': ['{n} طبق ملغى في المطبخ', '{n} أطباق ملغاة في المطبخ', 'المجموع {amount} خلال 24 ساعة.'],
      refunds: ['{n} استرجاع', '{n} استرجاعات', 'تم إرجاع {amount} خلال 24 ساعة.'],
      discounts: ['{n} تخفيض خارج قواعدك', '{n} تخفيضات خارج قواعدك', 'مبيعات بقيمة {amount} خلال 24 ساعة.'],
      phone: 'تنبيهات على هذا الهاتف', phoneD: 'طلبات الموردين وفروق الصندوق ومجموع الأمس، حتى والتطبيق مغلق.',
    },
  };
  /* lu par un lecteur d'écran, invisible à l'œil (le tableau de bord n'a pas de classe pour ça) */
  const SR = 'position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap';
  const ICON = { 'print-incident': 'print', 'print-failed': 'print', 'till-offline': 'wifi_off', 'web-orders': 'shopping_bag',
    'orders-pending': 'receipt_long', approvals: 'gavel', 'z-gap': 'warning', 'close-gap': 'payments', 'close-ok': 'check_circle', contracts: 'assignment', 'team-check': 'assignment',
    bookings: 'event_available', voids: 'block', 'kitchen-voids': 'restaurant', refunds: 'undo', discounts: 'percent',
    'stock-low': 'inventory_2', 'stock-price': 'trending_up', 'stock-orders': 'local_shipping', 'stock-orders-todo': 'shopping_cart' };
  const POLL_MS = 120000;
  const lang = () => { try { return (window.KiwiI18n && window.KiwiI18n.getLang && window.KiwiI18n.getLang()) || 'fr'; } catch (_) { return 'fr'; } };
  const S = () => T[lang()] || T.fr;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  const fill = (s, v) => String(s).replace(/\{(\w+)\}/g, (_, k) => (v[k] == null ? '' : v[k]));
  const slug = () => {
    try { const m = window.KiwiLive && window.KiwiLive.merchant && window.KiwiLive.merchant(); if (m) return String(m); } catch (_) {}
    try { return (window.KiwiClients && window.KiwiClients.bookId && window.KiwiClients.bookId()) || ''; } catch (_) { return ''; }
  };
  /* Comme sur le ticket : 572,50 reste 572,50, et 300 reste 300. */
  const money = (cents) => { try { return window.KiwiNumber.amount(cents / 100) + ' MAD'; } catch (_) { return (cents % 100 ? (cents / 100).toFixed(2).replace('.', ',') : cents / 100) + ' MAD'; } };
  const icon = (n) => (window.KiwiIcon && window.KiwiIcon.svg ? window.KiwiIcon.svg(n, 18) : '');
  const real = () => { try { return !!(window.KiwiEnv && window.KiwiEnv.isReal && window.KiwiEnv.isReal()); } catch (_) { return false; } };
  const localeTag = () => (lang() === 'en' ? 'en-GB' : lang() === 'ar' ? 'ar-MA' : 'fr-FR');
  function dayLabel(day) {
    try { return new Intl.DateTimeFormat(localeTag(), { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(day + 'T12:00:00Z')); } catch (_) { return day; }
  }
  /* « à l'instant », « il y a 12 min », « il y a 3 h », « hier 21:40 », « 7 déc. 14:05 » */
  function when(at, now) {
    if (!at) return '';
    const s = S(), m = Math.round((now - at) / 60000);
    const hm = () => { try { return new Intl.DateTimeFormat(localeTag(), { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(at)); } catch (_) { return ''; } };
    if (m < 1) return s.now;
    if (m < 60) return fill(s.since, { t: fill(s.min, { n: m }) });
    if (m < 12 * 60) return fill(s.since, { t: fill(s.h, { n: Math.round(m / 60) }) });
    const d0 = new Date(now); d0.setHours(0, 0, 0, 0);
    if (at >= d0.getTime() - 86400000 && at < d0.getTime()) return fill(s.yest, { h: hm() });
    if (at >= d0.getTime()) return fill(s.since, { t: fill(s.h, { n: Math.round(m / 60) }) });
    try { return new Intl.DateTimeFormat(localeTag(), { day: 'numeric', month: 'short' }).format(new Date(at)) + ' ' + hm(); } catch (_) { return ''; }
  }
  function waited(at, now) {
    const m = Math.max(1, Math.round((now - at) / 60000)), s = S();
    return m < 60 ? fill(s.min, { n: m }) : fill(s.h, { n: Math.round(m / 60) });
  }

  /* Le titre et la phrase d'une ligne, dans la langue de l'écran. */
  function words(it, now) {
    const s = S(), w = s[it.kind];
    if (!w) return null;
    if (it.kind === 'print-incident') { const p = w[it.sub]; return p ? { title: p[0], desc: p[1] } : null; }
    if (it.kind === 'close-ok' && !Number(it.cents)) return { title: w[0], desc: [fill(w[1], { counted: money(it.counted || 0) }), it.by && fill(s['close-gap'][5], it)].filter(Boolean).join(' ') };
    if (it.kind === 'close-gap' || it.kind === 'close-ok') {
      const cents = Number(it.cents) || 0, uncounted = it.counted == null, why = s['close-why'][it.reason], w = s['close-gap'];
      const v = { amount: money(Math.abs(cents)), expected: money(it.expected || 0), counted: money(it.counted || 0), by: it.by, reason: why };
      return { title: fill(uncounted ? w[2] : cents < 0 ? w[0] : w[1], v), desc: [uncounted ? w[4] : w[3], it.by && w[5], why && w[6]].filter(Boolean).map((x) => fill(x, v)).join(' ') };
    }
    if (it.kind === 'stock-low') {
      const more = it.n - it.items.length, list = it.items.map((x) => x.name + ' (' + (x.status === 'out' ? w[2] : x.left) + ')').join(lang() === 'ar' ? '، ' : ', ');
      return { title: fill(it.n === 1 ? w[0] : w[1], it), desc: list + (more > 0 ? fill(more === 1 ? w[3] : w[4], { n: more }) : '') + '.' };
    }
    const n = Number(it.n) || 0;
    const v = { n, amount: money(it.cents || 0), day: it.day ? dayLabel(it.day) : '', label: it.label || '' };
    let title = fill(n === 1 ? w[0] : w[1], v), desc = fill(w[2], v);
    if (it.kind === 'contracts') {
      const dd = Number(it.days);
      desc = fill(dd < 0 ? w[3] : dd === 0 ? w[4] : w[2], { days: Number.isFinite(dd) ? Math.abs(dd) : '' });
    } else if (it.kind === 'till-offline' && n === 1 && it.label) desc = fill(w[3], v);
    else if ((it.kind === 'web-orders' || it.kind === 'orders-pending') && it.oldest) desc = w[2] + ' ' + fill(w[3], { t: waited(it.oldest, now) });
    else if (it.kind === 'z-gap') {
      const z = { reported: money(it.reported || 0), server: money(it.server || 0), amount: money(Math.abs(it.cents || 0)), missing: Number(it.missing) || 0 };
      desc = fill(Number(it.cents) ? w[2] : w[3], z) + (z.missing ? ' ' + fill(w[4], z) : '');
    }
    return { title, desc };
  }
  /* « C'est vérifié » : la clôture de ce jour ne revient plus (functions/api/_z-review.js). */
  const okHtml = (day) => `<button type="button" class="kb primary" style="margin-top:10px;min-height:44px" data-notif-ok="${esc(day)}">${esc(S()['z-ok'])}</button>`;
  function itemHtml(it, now, seenAt) {
    const w = words(it, now || Date.now());
    if (!w) return '';
    const unread = Number(it.at) > Number(seenAt || 0);
    const t = when(it.at, now || Date.now());
    /* « Voir » seulement si la page existe ici (un espace chargé plus tard n'a pas encore son handler). */
    const H = window.Kiwi && window.Kiwi.handlers;
    const go = it.nav && it.nav.action && (!H || typeof H[it.nav.action] === 'function')
      ? `<button type="button" class="kb ghost" style="margin-top:10px;min-height:44px" data-notif-go="${esc(it.nav.action)}"${it.nav.arg ? ` data-notif-arg="${esc(it.nav.arg)}"` : ''}>${esc(it.kind === 'z-gap' ? S()['z-view'] : it.kind === 'close-gap' || it.kind === 'close-ok' ? S()['close-view'] : it.kind === 'team-check' ? S()['team-view'] : S().open)}</button>` : '';
    const ok = it.kind === 'z-gap' && it.day ? okHtml(it.day) : it.kind === 'close-gap' && it.ref ? okHtml('close:' + it.ref) : it.kind === 'team-check' ? okHtml(it.kind) : '';
    const tone = it.severity === 'action' ? ' style="background:color-mix(in srgb, var(--warn-ink) 14%, var(--surface));color:var(--warn-ink)"' : '';
    return `<div class="notif${unread ? ' unread' : ''}" role="listitem" data-notif-kind="${esc(it.kind)}" data-notif-id="${esc(it.id || it.kind)}">`
      + `<div class="n-ico" aria-hidden="true"${tone}>${icon(ICON[it.kind] || 'notifications')}</div>`
      + `<div class="n-body"><div class="n-title">${unread ? `<span style="${SR}">${esc(S().unread)} · </span>` : ''}${esc(w.title)}</div>`
      + `<div class="n-desc">${esc(w.desc)}</div>`
      + (t ? `<div class="n-time"${it.at ? ` title="${esc(new Date(it.at).toLocaleString(localeTag()))}"` : ''}>${esc(t)}</div>` : '')
      + (ok ? `<div style="display:flex;flex-wrap:wrap;gap:0 8px">${ok}${go}</div>` : go) + '</div></div>';
  }
  const head = (label) => `<div class="kp-sect" role="heading" aria-level="3" style="padding:14px 4px 4px">${esc(label)}</div>`;
  const note = (title, desc, retry, tight) => `<div data-notif-state style="text-align:center;padding:${tight ? 12 : 44}px 16px;">`
    + `<div style="font-size:14px;font-weight:600;color:var(--ink);">${esc(title)}</div>`
    + `<div style="font-size:12.5px;color:var(--n-500);margin-top:6px;line-height:1.5;">${esc(desc)}</div>`
    + (retry ? `<button type="button" class="kb ghost" style="margin-top:14px;min-height:44px" data-notif-retry>${esc(S().retry)}</button>` : '') + `</div>`;
  const skeleton = () => `<div data-notif-state aria-busy="true" role="status"><span style="${SR}">${esc(S().loading)}</span>`
    + [0, 1, 2].map(() => '<div class="notif" aria-hidden="true" style="cursor:default"><div class="n-ico"></div><div class="n-body">'
      + '<div style="height:12px;width:62%;border-radius:6px;background:var(--n-100)"></div>'
      + '<div style="height:10px;width:86%;border-radius:6px;background:var(--n-100);margin-top:8px"></div></div></div>').join('') + '</div>';

  /* items + l'écart de clôture du jour choisi, déjà dans la page (z-reconciliation.js) :
     le serveur ne le répète pas pour ce jour-là. */
  function zDayOf(zNotif) {
    let day = '';
    try { day = (window.KiwiZReconciliation && window.KiwiZReconciliation.reference && (window.KiwiZReconciliation.reference() || {}).day) || ''; } catch (_) {}
    return day || (String(zNotif).match(/\d{4}-\d{2}-\d{2}/) || [])[0] || '';
  }
  function listHtml(state, zNotif) {
    const zDay = zNotif ? zDayOf(zNotif) : '';
    const items = (state.items || []).filter((it) => !(zNotif && it.kind === 'z-gap' && it.day === zDay));
    const now = state.now || Date.now();
    const act = items.filter((it) => it.severity === 'action'), info = items.filter((it) => it.severity !== 'action');
    let html = '';
    if (act.length || zNotif) html += head(S().act) + (zNotif || '') + act.map((it) => itemHtml(it, now, state.seenAt)).join('');
    if (info.length) html += head(S().info) + info.map((it) => itemHtml(it, now, state.seenAt)).join('');
    return html;
  }

  /* ── état partagé ─────────────────────────────────────────────────────── */
  let last = null, lastAt = 0, lastMerchant = '', inflight = null;
  const localSeenKey = () => 'kiwi:notif-seen:v1:' + slug();
  function localSeen() { try { return Number(localStorage.getItem(localSeenKey())) || 0; } catch (_) { return 0; } }
  function unreadOf(state) {
    if (!state || !Array.isArray(state.items)) return 0;
    const seen = Math.max(Number(state.seenAt) || 0, localSeen());
    return state.items.filter((it) => Number(it.at) > seen && (S()[it.kind])).length;
  }
  /* Stock bas : les articles dont le patron a fixé le seuil, lus dans la page déjà chargée (stock.js) :
     aucune requête, aucun calcul au serveur. Une alerte, c'est un article ET son niveau : passer de bas à
     épuisé redevient non lu, comme la pastille de la caisse (pos-boutique/inv-tools.js). L'heure est celle
     où cet appareil l'a vu. */
  function stockLow(m, now) {
    let kept; try { kept = window.KiwiStockBriefing.items().filter((i) => i.tracked); } catch (_) { return []; }
    if (!kept.length) return [];   // aucun seuil, ou un stock pas encore arrivé : la mémoire de cet appareil reste
    const low = kept.filter((i) => i.status === 'low' || i.status === 'out');
    const key = 'kiwi:notif-stock:v1:' + m, ids = low.map((i) => i.id + ':' + i.status);
    let was = {}; try { was = JSON.parse(localStorage.getItem(key)) || {}; } catch (_) {}
    const seen = new Set(Array.isArray(was.ids) ? was.ids : []);
    const news = low.some((i) => !seen.has(i.id + ':' + i.status) && !seen.has(i.id + ':out'));
    const at = news || !(Number(was.at) > 0) ? now : Number(was.at);
    if (news || ids.length !== seen.size || ids.some((id) => !seen.has(id))) { try { localStorage.setItem(key, JSON.stringify({ ids, at })); } catch (_) {} }
    if (!low.length) return [];
    low.sort((a, b) => (a.status === 'out' ? 0 : 1) - (b.status === 'out' ? 0 : 1) || a.balance / a.threshold - b.balance / b.threshold);
    return [{ id: 'stock-low', kind: 'stock-low', severity: 'action', n: low.length, items: low.slice(0, 3), at, nav: { action: 'nav-stock' } }];
  }
  async function read(force) {
    const m = slug();
    if (!m) return { error: 'no-merchant' };
    if (m !== lastMerchant) { last = null; lastAt = 0; lastMerchant = m; }
    if (!force && last && Date.now() - lastAt < 60000) return last;
    if (inflight) return inflight;
    inflight = (async () => {
      try {
        const r = await fetch('/api/notifications?merchant=' + encodeURIComponent(m), { credentials: 'same-origin', cache: 'no-store' });
        if (r.status === 401 || r.status === 403) return { error: 'denied' };
        const b = r.ok ? await r.json() : null;
        if (b && b.ok && Array.isArray(b.items) && m === slug()) {
          last = { items: b.items.concat(stockLow(m, Number(b.now) || Date.now())), seenAt: Math.max(Number(b.seenAt) || 0, localSeen()), now: Number(b.now) || Date.now() };
          lastAt = Date.now();
          ring(last, m);
          return last;
        }
        return { error: 'unavailable' };
      } catch (_) { return { error: 'unavailable' }; }
      finally { inflight = null; }
    })();
    return inflight;
  }
  async function review(day) {
    try {
      const r = await fetch('/api/notifications', { method: 'POST', credentials: 'same-origin', cache: 'no-store',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ merchant: slug(), ...(day === 'team-check' ? { teamChecked: true } : day.startsWith('close:') ? { closeChecked: day.slice(6) } : { reviewed: day }) }) });
      const b = r.ok ? await r.json() : null;
      return !!(b && b.ok);
    } catch (_) { return false; }
  }
  async function markSeen(state) {
    if (!state || !Array.isArray(state.items)) return;
    const at = Math.max(Number(state.now) || 0, ...state.items.map((it) => Number(it.at) || 0));
    if (!(at > 0)) return;
    try { localStorage.setItem(localSeenKey(), String(at)); } catch (_) {}
    if (last) last = { ...last, seenAt: Math.max(Number(last.seenAt) || 0, at) };
    try {
      await fetch('/api/notifications', { method: 'POST', credentials: 'same-origin', cache: 'no-store',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ merchant: slug(), seenAt: at }) });
    } catch (_) {}
  }

  /* ── la pastille ──────────────────────────────────────────────────────── */
  const BELLS = 'button[data-mobile-notifications], .topbar button.icon-btn[aria-label^="Notifications"], button.icon-btn[aria-label^="الإشعارات"]';
  const OTHERS = '[data-z-badge], [data-quarantine-badge]';
  let count = 0;
  function paintBadge() {
    document.querySelectorAll(BELLS).forEach((bell) => {
      if (bell.closest('.kiwi-drawer-backdrop')) return;
      let extra = 0;
      bell.querySelectorAll(OTHERS).forEach((o) => {
        if (!o.hasAttribute('data-notif-folded')) o.setAttribute('data-notif-folded', '');
        /* hidden seul ne suffit pas : une règle .badge { display:flex } l'emporte sur l'attribut. */
        if (!o.hidden) o.hidden = true;
        if (o.style.display !== 'none') o.style.display = 'none';
        extra += o.hasAttribute('data-z-badge') && last && last.items && last.items.some((it) => it.kind === 'z-gap' && Number(it.at) > Number(last.seenAt || 0)) ? 0 : (parseInt(o.textContent, 10) || 0);
      });
      const n = count + extra;
      let b = bell.querySelector('[data-notif-feed-badge]');
      if (!n) { if (b) b.remove(); return; }
      if (!b) { b = document.createElement('span'); b.className = 'badge'; b.setAttribute('data-notif-feed-badge', ''); bell.appendChild(b); }
      const text = n > 9 ? '9+' : String(n);
      if (b.textContent !== text) b.textContent = text;
    });
  }
  let watching = false;
  function watchBells() {
    if (watching) return; watching = true;
    /* z-reconciliation.js et quarantine-ui.js reposent leur pastille à leur rythme. */
    new MutationObserver((list) => {
      if (list.some((m) => [...m.addedNodes].some((n) => n.nodeType === 1 && n.matches && n.matches(OTHERS) && n.style.display !== 'none'))) paintBadge();
    }).observe(document.body, { childList: true, subtree: true });
  }
  async function tick(force) {
    if (!real() || !slug()) return;
    const st = await read(force);
    if (st && !st.error) { count = unreadOf(st); paintBadge(); }
  }

  /* ── le tiroir ───────────────────────────────────────────────────────── */
  /* ── le son Kiwi (assets/kiwi-chime.js) ─────────────────────────────────
     Une ligne plus récente que tout ce qu'on a déjà entendu joue un son : la
     signature pour une commande, plus douce pour une réservation, deux coups
     graves pour ce qui demande la main. La première lecture ne fait que poser
     la référence : ouvrir le tableau de bord ne sonne jamais. On demande le son
     par un évènement ; sans kiwi-chime.js, rien ne sonne et rien ne casse. */
  const RING = { 'web-orders': 'order', 'orders-pending': 'order', bookings: 'booking',
    'print-incident': 'alert', 'print-failed': 'alert', 'till-offline': 'alert', approvals: 'alert', 'z-gap': 'alert', 'close-gap': 'alert', 'stock-orders-todo': 'order' };
  let heardAt = 0, heardFor = '';
  function chime(kind) {
    try { document.dispatchEvent(new CustomEvent('kiwi:chime', { detail: { kind }, cancelable: true })); } catch (_) {}
  }
  function ring(state, m) {
    const items = state.items.filter((it) => it && Number(it.at) > 0 && it.kind !== 'stock-low');   // muette : son heure, celle de cet appareil, ne doit pas couvrir une alarme du serveur
    const newest = items.reduce((n, it) => Math.max(n, Number(it.at)), 0);
    if (heardFor !== m || !heardAt) { heardFor = m; heardAt = Math.max(newest, Number(state.now) || 0); return; }
    const fresh = items.filter((it) => Number(it.at) > heardAt && Number(it.at) > Number(state.seenAt || 0) && RING[it.kind]);
    heardAt = Math.max(heardAt, newest);
    const kinds = new Set(fresh.map((it) => RING[it.kind]));
    const happy = kinds.has('order') ? 'order' : kinds.has('booking') ? 'booking' : '';
    if (happy) chime(happy);
    if (kinds.has('alert')) setTimeout(() => chime('alert'), happy ? 900 : 0);
  }
  const chimeOn = () => { try { return localStorage.getItem('kiwiChime') !== '0'; } catch (_) { return true; } };
  function chimeRow(back) {
    const body = back && back.querySelector('.kiwi-drawer-body');
    if (!body) return;
    let slot = body.querySelector('[data-chime-slot]');
    if (!slot) {
      slot = document.createElement('div'); slot.setAttribute('data-chime-slot', '');
      body.appendChild(slot);
      try { document.dispatchEvent(new CustomEvent('kiwi:chime-mount', { detail: { el: slot } })); } catch (_) {}
    } else if (slot !== body.lastElementChild) body.appendChild(slot);
  }
  /* Dans l'app iPhone : recevoir ces alertes téléphone fermé. La même inscription que Réglages ›
     Le point du matin (handler settings-morning), montrée là où on se pose la question. */
  function phoneRow(back) {
    const body = back && back.querySelector('.kiwi-drawer-body');
    if (!body || body.querySelector('[data-notif-phone]') || !(window.__kiwiHostCaps && window.__kiwiHostCaps.push)) return;
    let on = false;
    try { const v = JSON.parse(localStorage.getItem('kiwiMorningPush') || 'null'); on = !!(v && v.token && v.merchant === slug()); } catch (_) {}
    const row = document.createElement('div');
    row.className = 'kset-row'; row.setAttribute('data-notif-phone', ''); row.setAttribute('data-action', 'settings-morning'); row.setAttribute('role', 'button'); row.setAttribute('tabindex', '0');
    row.innerHTML = `<div style="flex:1;min-width:0"><div style="font-size:14px;font-weight:600">${esc(S().phone)}</div><div class="n-desc">${esc(S().phoneD)}</div></div><div class="kset-toggle${on ? ' on' : ''}" data-kset-toggle><div class="kset-knob"></div></div>`;
    body.insertBefore(row, body.firstChild);
  }
  /* Une alerte du téléphone touchée (app/ios, kiwi-push-open) : la page dont elle parle. L'app la
     redit plusieurs fois, la page peut ne pas être prête : le jeton évite d'ouvrir deux fois. */
  const PUSH_NAV = { 'stock-orders': ['nav-stock', 'orders'], 'close-gap': ['notif-feed-open'] };
  let pushTok = '';
  document.addEventListener('kiwi-push-open', (e) => {
    const d = (e && e.detail) || {}, nav = PUSH_NAV[d.nav];
    if (!nav || !d.token || d.token === pushTok) return;
    pushTok = d.token;
    const run = (left) => { const fn = !document.documentElement.hasAttribute('data-kiwi-later') && window.Kiwi && window.Kiwi.handlers && window.Kiwi.handlers[nav[0]]; if (typeof fn === 'function') fn(null, nav[1]); else if (left) setTimeout(() => run(left - 1), 500); };
    const boot = window.KiwiDashboardBoot;
    if (boot && typeof boot.whenUnlocked === 'function') boot.whenUnlocked(() => run(20)); else run(20);
  });
  function target(back) {
    const body = back && back.querySelector('.kiwi-drawer-body');
    if (!body) return null;
    let el = body.querySelector('[data-notif-feed]');
    /* quarantine-ui.js vide le corps quand il n'y trouve aucune ligne : on se repose. */
    if (!el) { el = document.createElement('div'); el.setAttribute('data-notif-feed', ''); el.setAttribute('role', 'list'); body.appendChild(el); }
    return el;
  }
  async function render(back, zNotif, force) {
    let el = target(back);
    if (!el) return;
    const st = await read(force);
    el = target(back);
    if (!el || !back.isConnected) return;
    chimeRow(back); phoneRow(back);
    /* « Nouveautés » : la campagne envoyée depuis le God mode se revoit d'ici (assets/whats-new.js),
       même quand le reste des notifications ne répond pas : elle a sa propre route. */
    const news = (window.KiwiWhatsNew && window.KiwiWhatsNew.bellHtml()) || '';
    if (st.error === 'denied') { el.innerHTML = (zNotif ? listHtml({ items: [] }, zNotif) : note(S().deniedT, S().deniedD, false)) + news; return; }
    if (st.error) {
      const stale = last && last.items ? `<div class="n-desc" role="status" style="padding:10px 4px 0">${esc(fill(S().stale, { t: when(lastAt, Date.now()) }))}</div>` : '';
      el.innerHTML = (stale ? stale + listHtml(last, zNotif) + note('', '', true, true) : (zNotif ? listHtml({ items: [] }, zNotif) : '') + note(S().errorT, S().errorD, true)) + news;
      return;
    }
    const html = listHtml(st, zNotif);
    el.innerHTML = (html || note(S().emptyT, S().emptyD, false, !!news)) + news;
    count = 0; paintBadge();
    markSeen(st);
  }
  /* interactive/handlers.js › notifications, pour un vrai commerce. */
  function open(opts) {
    const o = opts || {};
    const K = window.Kiwi;
    if (!K || typeof K.drawer !== 'function') return null;
    const d = K.drawer({ title: o.title || S().title, subtitle: '', body: '<div data-notif-feed role="list">' + skeleton() + '</div>' });
    const back = d && d.el;
    if (!back) return d;
    back.addEventListener('click', (e) => {
      const go = e.target.closest && e.target.closest('[data-notif-go]');
      if (go) {
        const action = go.getAttribute('data-notif-go'), arg = go.getAttribute('data-notif-arg') || undefined;
        const fn = window.Kiwi && window.Kiwi.handlers && window.Kiwi.handlers[action];
        if (typeof fn !== 'function') return;
        d.close();
        setTimeout(() => { try { fn(go, arg); } catch (_) {} }, 0);
        return;
      }
      const ok = e.target.closest && e.target.closest('[data-notif-ok]');
      if (ok) {
        if (ok.disabled) return;
        const day = ok.getAttribute('data-notif-ok'), s = S(), label = ok.textContent;
        ok.disabled = true; ok.textContent = s['z-busy'];
        review(day).then((saved) => {
          const toast = window.Kiwi && window.Kiwi.toast;
          const close = day.startsWith('close:') && ((last && last.items) || []).find((it) => it.ref === day.slice(6)), p = day === 'team-check' ? 'team' : 'z';
          if (toast) toast(fill(saved ? s[p + '-done'] : s['z-fail'], { day: p === 'z' ? dayLabel(close ? close.day : day) : '' }), { type: saved ? 'success' : 'warn', desc: saved ? s[(close ? 'team' : p) + '-doneD'] : s['z-failD'] });
          if (!saved) { ok.disabled = false; ok.textContent = label; return; }
          if (o.zNotif && zDayOf(o.zNotif) === day) o.zNotif = '';
          try { window.KiwiZReconciliation.showDashboard(); } catch (_) {}
          render(back, o.zNotif, true);
        });
        return;
      }
      if (e.target.closest && e.target.closest('[data-notif-retry]')) render(back, o.zNotif, true);
    });
    render(back, o.zNotif, true);
    return d;
  }

  window.KiwiNotifFeed = Object.freeze({ open, itemHtml, listHtml, read, unreadOf, when, tick: () => tick(true), _state: () => ({ last, count }) });
  /* Lu, jamais créé : window.Kiwi appartient à interactive.js (tools/ownership-test.mjs). */
  const K = window.Kiwi;
  if (K && K.handlers) {
    K.handlers['notif-feed-fill'] = (el) => (el && el.nodeType === 1 && real() ? render(el.closest('.kiwi-drawer-backdrop'), '', true) : null);
    /* « Voir » sur une demande d'accord : le panneau d'owner-approvals.js. */
    /* le clic sur la cloche (interactive/handlers.js) passe par ici, sans lire de global */
    K.handlers['notif-feed-open'] = (_el, opts) => open(opts && typeof opts === 'object' ? opts : {});
    if (!K.handlers['owner-approvals']) K.handlers['owner-approvals'] = () => window.KiwiOwnerApprovals && window.KiwiOwnerApprovals.open && window.KiwiOwnerApprovals.open();
  }
  if (!window.__kiwiNotifTick) {
    /* Son allumé : une relecture par minute, pour qu'une commande s'entende vite.
       Son coupé : toutes les deux minutes, comme avant (coût Workers). */
    let beat = 0;
    window.__kiwiNotifTick = setInterval(() => { beat++; if (!document.hidden && (chimeOn() || beat % 2 === 0)) tick(true); }, POLL_MS / 2);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(false); });
    window.addEventListener('online', () => tick(true));
    /* Chargé avec la page (dashboard-startup.js) : la première lecture attend que le
       tableau de bord soit ouvert, puis se refait quand l'identité ou la config du
       commerce arrive (avant, le slug peut encore être celui d'un établissement par défaut). */
    let soon = 0;
    const later = (ms) => { clearTimeout(soon); soon = setTimeout(() => tick(true), ms); };
    const boot = window.KiwiDashboardBoot;
    if (boot && typeof boot.whenUnlocked === 'function') boot.whenUnlocked(() => later(1500));
    else window.addEventListener('kiwi:dashboard-unlocked', () => later(1500));
    /* Le stock arrive après la première lecture (appareil neuf) ou change ici : sa ligne et la pastille suivent, sans relire le serveur. */
    let shelf = 0;
    window.addEventListener('kiwi-stock-changed', () => { clearTimeout(shelf); shelf = setTimeout(() => {
      if (!last || lastMerchant !== slug()) return;
      last = { ...last, items: last.items.filter((it) => it.kind !== 'stock-low').concat(stockLow(lastMerchant, last.now + Date.now() - lastAt)) };
      count = unreadOf(last); paintBadge();
    }, 400); });
    document.addEventListener('kiwi-identity', () => later(800));
    document.addEventListener('kiwi-config', () => later(800));
    try { watchBells(); } catch (_) {}
  }
})();
