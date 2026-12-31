/* Caisse · Stock en photos · voir, commander, recevoir, compter et jeter en touchant des photos.
 *
 * Propriétaire, 15 décembre 2026 : « que même un enfant de cinq ans comprenne ». Repris le
 * 19 décembre 2026 : le bouton Stock montre d'abord le stock, plus deux grandes portes.
 * Interrupteur God mode `features.stockPictures` (restaurant, Amira Café d'abord) : quand il
 * est allumé, cet écran REMPLACE l'ancien (assets/caisse/inventory.js), réception comprise.
 *
 * En haut, trois gestes : Déclarer une perte, Commander, Recevoir. Dessous, quatre onglets :
 *   Vue d'ensemble · valeur, alertes, commandes en cours, dates limites, dernières pertes ;
 *   Articles       · une photo par article, une barre verte, orange ou rouge, des filtres ;
 *   Fournisseurs   · les fiches du tableau de bord, en lecture seule ;
 *   Inventaire     · compter en photos, à l'aveugle ; le patron valide (pos-inventory-count.js).
 *
 * Rien de nouveau côté données :
 *   - les articles sont ceux du patron (document `stock`, lu par KiwiCaisseStock) ;
 *   - l'unité de commande est celle de la fiche fournisseur (purchaseUnit, factor) : un « + »
 *     sur un pack de 6 L compte 6 L en stock ;
 *   - une commande est un bon du document `procurement`, celui de Stock › Commandes, marqué
 *     origin:'caisse'. Elle part sur WhatsApp, en PDF, ou CHEZ LE PATRON (`toOwnerAt`) : il la
 *     reçoit dans son tableau de bord et s'occupe du fournisseur, sans numéro à saisir ici ;
 *   - une réception écrit les mêmes mouvements `receipt` que la réception de caisse (ids
 *     stables, code responsable si le serveur le demande) et un bon de réception ;
 *   - un prix plus de 20 % au-dessus du dernier est noté (priceAlerts) : la cloche le montre ;
 *   - une perte écrit les mêmes mouvements que l'ancien écran (commitWaste).
 *
 * Rien ne se perd : panier, réception entamée et commande en correction sont gardés sur
 * l'appareil, par établissement (`kiwi:skpDraft:<slug>`), jusqu'à l'envoi ou « Vider ».
 *
 * Les quantités se tapent ou se règlent au − et au +. Elles se peignent sur place : redessiner
 * la page sous le doigt avalait des appuis.
 *
 * z-index 39 comme l'ancien écran : le verrou (480), le code responsable et les toasts passent
 * devant. Chargé à la première ouverture (data-caisse-lazy="stock-pictures"). */
(function () {
  'use strict';
  if (window.openStockPictures) return;

  const ICON = {
    add: 'M440-440H200v-80h240v-240h80v240h240v80H520v240h-80v-240Z',
    remove: 'M200-440v-80h560v80H200Z',
    close: 'm256-200-56-56 224-224-224-224 56-56 224 224 224-224 56 56-224 224 224 224-56 56-224-224-224 224Z',
    arrow_back: 'm313-440 224 224-57 56-320-320 320-320 57 56-224 224h487v80H313Z',
    shopping_cart: 'M223.5-103.5Q200-127 200-160t23.5-56.5Q247-240 280-240t56.5 23.5Q360-193 360-160t-23.5 56.5Q313-80 280-80t-56.5-23.5Zm400 0Q600-127 600-160t23.5-56.5Q647-240 680-240t56.5 23.5Q760-193 760-160t-23.5 56.5Q713-80 680-80t-56.5-23.5ZM246-720l96 200h280l110-200H246Zm-38-80h590q23 0 35 20.5t1 41.5L692-482q-11 20-29.5 31T622-440H324l-44 80h480v80H280q-45 0-68-39.5t-2-78.5l54-98-144-304H40v-80h130l38 80Zm134 280h280-280Z',
    local_shipping: 'M155-195q-35-35-35-85H40v-440q0-33 23.5-56.5T120-800h560v160h120l120 160v200h-80q0 50-35 85t-85 35q-50 0-85-35t-35-85H360q0 50-35 85t-85 35q-50 0-85-35Zm113.5-56.5Q280-263 280-280t-11.5-28.5Q257-320 240-320t-28.5 11.5Q200-297 200-280t11.5 28.5Q223-240 240-240t28.5-11.5ZM120-360h32q17-18 39-29t49-11q27 0 49 11t39 29h272v-360H120v360Zm628.5 108.5Q760-263 760-280t-11.5-28.5Q737-320 720-320t-28.5 11.5Q680-297 680-280t11.5 28.5Q703-240 720-240t28.5-11.5ZM680-440h170l-90-120h-80v120ZM360-540Z',
    check: 'M382-240 154-468l57-57 171 171 367-367 57 57-424 424Z',
    check_circle: 'm424-296 282-282-56-56-226 226-114-114-56 56 170 170Zm56 216q-83 0-156-31.5T197-197q-54-54-85.5-127T80-480q0-83 31.5-156T197-763q54-54 127-85.5T480-880q83 0 156 31.5T763-763q54 54 85.5 127T880-480q0 83-31.5 156T763-197q-54 54-127 85.5T480-80Zm0-80q134 0 227-93t93-227q0-134-93-227t-227-93q-134 0-227 93t-93 227q0 134 93 227t227 93Zm0-320Z',
    chat: 'M240-400h320v-80H240v80Zm0-120h480v-80H240v80Zm0-120h480v-80H240v80ZM80-80v-720q0-33 23.5-56.5T160-880h640q33 0 56.5 23.5T880-800v480q0 33-23.5 56.5T800-240H240L80-80Zm126-240h594v-480H160v525l46-45Zm-46 0v-480 480Z',
    description: 'M320-240h320v-80H320v80Zm0-160h320v-80H320v80ZM240-80q-33 0-56.5-23.5T160-160v-640q0-33 23.5-56.5T240-880h320l240 240v480q0 33-23.5 56.5T720-80H240Zm280-520v-200H240v640h480v-440H520ZM240-800v200-200 640-640Z',
    inventory_2: 'M200-80q-33 0-56.5-23.5T120-160v-451q-18-11-29-28.5T80-680v-120q0-33 23.5-56.5T160-880h640q33 0 56.5 23.5T880-800v120q0 23-11 40.5T840-611v451q0 33-23.5 56.5T760-80H200Zm0-520v440h560v-440H200Zm-40-80h640v-120H160v120Zm200 280h240v-80H360v80Zm120 20Z',
    done_all: 'M268-240 42-466l57-56 170 170 56 56-57 56Zm226 0L268-466l56-57 170 170 368-368 56 57-424 424Zm0-226-57-56 198-198 57 56-198 198Z',
    warning: 'm40-120 440-760 440 760H40Zm138-80h604L480-720 178-200Zm330.5-51.5Q520-263 520-280t-11.5-28.5Q497-320 480-320t-28.5 11.5Q440-297 440-280t11.5 28.5Q463-240 480-240t28.5-11.5ZM440-360h80v-200h-80v200Zm40-100Z',
    chevron_right: 'M504-480 320-664l56-56 240 240-240 240-56-56 184-184Z',
    search: 'M784-120 532-372q-30 24-69 38t-83 14q-109 0-184.5-75.5T120-580q0-109 75.5-184.5T380-840q109 0 184.5 75.5T640-580q0 44-14 83t-38 69l252 252-56 56ZM380-400q75 0 127.5-52.5T560-580q0-75-52.5-127.5T380-760q-75 0-127.5 52.5T200-580q0 75 52.5 127.5T380-400Z',
    call: 'M798-120q-125 0-247-54.5T329-329Q229-429 174.5-551T120-798q0-18 12-30t30-12h162q14 0 25 9.5t13 22.5l26 140q2 16-1 27t-11 19l-97 98q20 37 47.5 71.5T387-386q31 31 65 57.5t72 48.5l94-94q9-9 23.5-13.5T670-390l138 28q14 4 23 14.5t9 23.5v162q0 18-12 30t-30 12ZM241-600l66-66-17-94h-89q5 41 14 81t26 79Zm358 358q39 17 79.5 27t81.5 13v-88l-94-19-67 67ZM241-600Zm358 358Z',
    delete: 'M280-120q-33 0-56.5-23.5T200-200v-520h-40v-80h200v-40h240v40h200v80h-40v520q0 33-23.5 56.5T680-120H280Zm400-600H280v520h400v-520ZM360-280h80v-360h-80v360Zm160 0h80v-360h-80v360ZM280-720v520-520Z',
    edit: 'M200-200h57l391-391-57-57-391 391v57Zm-80 80v-170l528-527q12-11 26.5-17t30.5-6q16 0 31 6t26 18l55 56q12 11 17.5 26t5.5 30q0 16-5.5 30.5T817-647L290-120H120Zm640-584-56-56 56 56Zm-141 85-28-29 57 57-29-28Z',
    person: 'M367-527q-47-47-47-113t47-113q47-47 113-47t113 47q47 47 47 113t-47 113q-47 47-113 47t-113-47ZM160-160v-112q0-34 17.5-62.5T224-378q62-31 126-46.5T480-440q66 0 130 15.5T736-378q29 15 46.5 43.5T800-272v112H160Zm80-80h480v-32q0-11-5.5-20T700-306q-54-27-109-40.5T480-360q-56 0-111 13.5T260-306q-9 5-14.5 14t-5.5 20v32Zm296.5-343.5Q560-607 560-640t-23.5-56.5Q513-720 480-720t-56.5 23.5Q400-673 400-640t23.5 56.5Q447-560 480-560t56.5-23.5ZM480-640Zm0 400Z',
    backspace: 'M360-200q-20 0-37.5-9T294-234L120-480l174-246q11-16 28.5-25t37.5-9h400q33 0 56.5 23.5T840-680v400q0 33-23.5 56.5T760-200H360Zm400-80v-400 400Zm-400 0h400v-400H360L218-480l142 200Zm96-40 104-104 104 104 56-56-104-104 104-104-56-56-104 104-104-104-56 56 104 104-104 104 56 56Z',
    trending_up: 'm136-240-56-56 296-298 160 160 208-206H640v-80h240v240h-80v-104L536-320 376-480 136-240Z',
    trending_down: 'M640-240v-80h104L536-526 376-366 80-664l56-56 240 240 160-160 264 264v-104h80v240H640Z',
    send: 'M120-160v-640l760 320-760 320Zm80-120 474-200-474-200v140l240 60-240 60v140Zm0 0v-400 400Z',
  };
  const ic = (name, size) => ICON[name] ? `<svg class="skp-i" width="${size || 24}" height="${size || 24}" viewBox="0 -960 960 960" aria-hidden="true" fill="currentColor"><path d="${ICON[name]}"/></svg>` : '';

  /* ---------- langue ---------- */
  const s = (n, one, many) => n + ' ' + (n > 1 ? many : one);
  const T = {
    fr: {
      title: 'Stock', loss: 'Déclarer une perte', order: 'Commander', receive: 'Recevoir', close: 'Fermer', back: 'Retour',
      tabHome: 'Vue d’ensemble', tabItems: 'Articles', tabSup: 'Fournisseurs', tabCount: 'Inventaire', all: 'Tout',
      empty: 'Aucun article. Le patron les ajoute dans le tableau de bord, page Stock.', none: 'Aucun article ne correspond.', search: 'Chercher un article', clear: 'Effacer',
      value: 'Valeur du stock', tracked: (n) => s(n, 'article suivi', 'articles suivis'), ok: 'En stock', low: 'Stock bas', out: 'Rupture',
      nextDeliv: 'Prochaine livraison', noDeliv: 'Aucune date prévue', running: 'Commandes en cours', alerts: 'À commander', allGood: 'Tout est au niveau, aucune alerte.',
      dlc: 'Dates limites', useBy: 'Date limite', expired: 'Périmé', days: (n) => 'J-' + n, losses: 'Dernières pertes', noLoss: 'Aucune perte déclarée.',
      left: 'Reste', min: 'Alerte à', target: 'Niveau visé', per: 'par', addOrder: 'Commander', inCart: 'Dans la commande', lossShort: 'Perte', lastPrice: 'Dernier prix',
      items: (n) => s(n, 'article', 'articles'), resumeOrder: 'Commande commencée', resumeRecv: 'Réception commencée', replaceAsk: 'Effacer la réception déjà commencée ?', replaceYes: 'Oui, effacer', resumeCount: 'Inventaire commencé', resume: 'Reprendre', empties: 'Vider', emptied: 'Commande vidée.',
      unsent: (n) => n > 1 ? n + ' commandes ne sont pas encore envoyées' : 'Une commande n’est pas encore envoyée', see: 'Voir',
      pickSome: 'Touchez une photo pour l’ajouter.', seeOrder: 'Voir la commande', got: 'reçu', addMore: 'Ajouter', review: 'Ma commande', editing: 'Corriger', supplier: 'Fournisseur', noSupplier: 'Sans fournisseur', deliver: 'Livraison souhaitée', note: 'Note', save: 'Valider la commande', saveEdit: 'Enregistrer la correction',
      saved: (n) => n > 1 ? n + ' commandes enregistrées' : 'Commande enregistrée', edited: 'Commande corrigée.',
      sendTitle: 'Envoyer la commande', wa: 'Envoyer sur WhatsApp', pdf: 'PDF', toOwner: 'Envoyer au patron', toOwnerSub: 'Le patron la reçoit dans son tableau de bord et s’occupe du fournisseur.', allOwner: 'Tout envoyer au patron', later: 'Plus tard', done: 'Terminé',
      ownerOk: 'Envoyée au patron. Elle est dans son tableau de bord.', addPhone: 'Ajouter son WhatsApp', phone: 'Numéro WhatsApp du fournisseur', phoneSave: 'Enregistrer', phoneBad: 'Numéro invalide', phoneOk: 'Numéro enregistré, aussi dans le tableau de bord.',
      waOpen: 'WhatsApp est ouvert : appuyez sur Envoyer.', waFail: 'Impossible d’ouvrir WhatsApp sur cet appareil.', pdfFail: 'Le PDF n’a pas pu être créé.', pdfMaking: 'Création du PDF…',
      st: { draft: 'À envoyer', owner: 'Chez le patron', sent: 'Envoyée', partial: 'Reçue en partie' }, by: 'par', orders: 'Mes commandes', noOrders: 'Aucune commande en cours.',
      noOrder: 'Recevoir sans commande', noOrderSub: 'Une livraison qui n’a pas été commandée ici', edit: 'Corriger', cancel: 'Annuler la commande', cancelAsk: 'Annuler cette commande ?', cancelSent: 'Elle est déjà partie : prévenez aussi le fournisseur.', cancelYes: 'Oui, annuler', keep: 'Non, garder', cancelled: 'Commande annulée.',
      closeRest: 'Le reste ne viendra pas', closed: 'Commande terminée.', ordered: 'Commandé', price: 'Prix', date: 'Date de réception', checkQty: 'Corrigez seulement ce qui est différent.',
      prices: 'Les prix', pricesHint: 'Regardez le bon de livraison et répondez pour chaque article.', toPrices: 'Voir les prix', samePrice: 'Même prix', changeP: 'Changer', setPrice: 'Mettre le prix', noPrice: 'Prix pas encore connu', newPrice: 'Nouveau prix', before: 'Avant', total: 'Total', pricesOf: (a, b) => a + ' sur ' + b + ' prix confirmés', okPrice: 'Valider ce prix', yesPrice: (p) => 'Oui, c’est bien ' + p, dontKnow: 'Je ne connais pas le prix', unknownP: 'Le patron vérifiera', farMore: 'C’est beaucoup plus que d’habitude. Regardez bien le bon.', farLess: 'C’est beaucoup moins que d’habitude. Regardez bien le bon.', costUp: 'Les nouveaux prix sont passés dans les coûts et les marges.', notAll: 'Il manque quelque chose ?', yesNext: 'C’est normal, continuer', validate: 'Valider la réception', next: 'Suivant',
      missing: (n) => s(n, 'article arrive', 'articles arrivent') + ' en moins.', check: 'Vérifier', nothing: 'Indiquez au moins une quantité.',
      recvDone: 'Réception enregistrée', stockUp: (n) => 'Stock mis à jour · ' + s(n, 'article', 'articles'), priceUp: 'Prix en hausse', priceUpSub: 'Le patron est prévenu dans son tableau de bord.', was: 'avant',
      refused: 'Refusé · vérifiez la quantité et réessayez.', approve: (n) => n > 1 ? 'Valider ' + n + ' mouvements de stock' : 'Valider un mouvement de stock', approved: 'Validé par le responsable.', approveLater: 'Un responsable devra valider.', offline: 'Le stock n’est pas encore prêt. Réessayez dans un instant.',
      lossPick: 'Touchez ce qui est perdu.', lossHow: 'Quelle quantité ?', lossWhy: 'Pourquoi ?', lossNote: 'Précision (facultatif)', lossSave: 'Enregistrer la perte', lossAnyway: 'Enregistrer quand même', lossOver: (v) => 'C’est plus que le stock enregistré (' + v + ').', lossOk: 'Perte enregistrée.',
      why: { perime: 'Périmé', casse: 'Cassé', avarie: 'Abîmé', offert: 'Offert', 'repas-equipe': 'Repas équipe', autre: 'Autre' },
      supNote: 'Cette liste vient du tableau de bord. Seul le patron peut la modifier.', noPhone: 'Numéro non renseigné dans le tableau de bord', call: 'Appeler', place: 'Adresse', delivDays: 'Livraison', terms: 'Paiement', supplies: 'Fournit', noSup: 'Aucun fournisseur dans le tableau de bord.', hello: 'Bonjour',
      toCount: 'À compter', counted: 'Comptés', countHint: 'Comptez, puis tapez le nombre. Rien ne change avant l’accord du patron.', countOf: (a, b) => a + ' sur ' + b + ' comptés', countReview: 'Vérifier et envoyer', countSend: 'Envoyer au patron', countBack: 'Continuer à compter', countTitle: 'Vérifier l’inventaire', gap: 'Différent du stock enregistré', same: 'Conforme', whyGap: 'Motif (facultatif)', countGaps: (n) => s(n, 'différence', 'différences'),
      countDone: 'Inventaire envoyé', countDoneSub: 'Le stock change quand le patron valide dans son tableau de bord.', countFail: 'Envoi impossible. Votre comptage est gardé : réessayez quand la connexion revient.', restart: 'Recommencer', restartAsk: 'Effacer ce comptage ?', restartYes: 'Oui, effacer', sending: 'Envoi…', today: 'Aujourd’hui',
      cats: { viandes: 'Viandes', poissons: 'Poissons', legumes: 'Légumes', epicerie: 'Épicerie', epices: 'Épices', laitiers: 'Produits laitiers', boissons: 'Boissons', consommables: 'Consommables', cafe: 'Café', fruits: 'Fruits', emballages: 'Emballages', entretien: 'Entretien', boulangerie: 'Boulangerie' },
    },
    en: {
      title: 'Stock', loss: 'Record a loss', order: 'Order', receive: 'Receive', close: 'Close', back: 'Back',
      tabHome: 'Overview', tabItems: 'Items', tabSup: 'Suppliers', tabCount: 'Stock count', all: 'All',
      empty: 'No items yet. The owner adds them on the dashboard, Stock page.', none: 'No matching item.', search: 'Search an item', clear: 'Clear',
      value: 'Stock value', tracked: (n) => s(n, 'item tracked', 'items tracked'), ok: 'In stock', low: 'Low', out: 'Out of stock',
      nextDeliv: 'Next delivery', noDeliv: 'No date planned', running: 'Open orders', alerts: 'To order', allGood: 'Everything is at level, no alert.',
      dlc: 'Use-by dates', useBy: 'Use by', expired: 'Expired', days: (n) => 'D-' + n, losses: 'Latest losses', noLoss: 'No loss recorded.',
      left: 'Left', min: 'Alert at', target: 'Target level', per: 'per', addOrder: 'Order', inCart: 'In the order', lossShort: 'Loss', lastPrice: 'Last price',
      items: (n) => s(n, 'item', 'items'), resumeOrder: 'Order in progress', resumeRecv: 'Receipt in progress', replaceAsk: 'Clear the receipt already started?', replaceYes: 'Yes, clear it', resumeCount: 'Count in progress', resume: 'Continue', empties: 'Empty', emptied: 'Order emptied.',
      unsent: (n) => n > 1 ? n + ' orders are not sent yet' : 'One order is not sent yet', see: 'View',
      pickSome: 'Tap a picture to add it.', seeOrder: 'See the order', got: 'received', addMore: 'Add items', review: 'My order', editing: 'Edit', supplier: 'Supplier', noSupplier: 'No supplier', deliver: 'Delivery date', note: 'Note', save: 'Confirm the order', saveEdit: 'Save changes',
      saved: (n) => n > 1 ? n + ' orders saved' : 'Order saved', edited: 'Order updated.',
      sendTitle: 'Send the order', wa: 'Send on WhatsApp', pdf: 'PDF', toOwner: 'Send to the owner', toOwnerSub: 'The owner gets it on the dashboard and handles the supplier.', allOwner: 'Send all to the owner', later: 'Later', done: 'Done',
      ownerOk: 'Sent to the owner. It is on the dashboard.', addPhone: 'Add their WhatsApp', phone: 'Supplier WhatsApp number', phoneSave: 'Save', phoneBad: 'Invalid number', phoneOk: 'Number saved, on the dashboard too.',
      waOpen: 'WhatsApp is open: tap Send.', waFail: 'WhatsApp cannot open on this device.', pdfFail: 'The PDF could not be created.', pdfMaking: 'Creating the PDF…',
      st: { draft: 'To send', owner: 'With the owner', sent: 'Sent', partial: 'Partly received' }, by: 'by', orders: 'My orders', noOrders: 'No open order.',
      noOrder: 'Receive without an order', noOrderSub: 'A delivery that was not ordered here', edit: 'Edit', cancel: 'Cancel the order', cancelAsk: 'Cancel this order?', cancelSent: 'It has already gone out: tell the supplier too.', cancelYes: 'Yes, cancel', keep: 'No, keep it', cancelled: 'Order cancelled.',
      closeRest: 'The rest will not come', closed: 'Order closed.', ordered: 'Ordered', price: 'Price', date: 'Date received', checkQty: 'Only change what is different.',
      prices: 'Prices', pricesHint: 'Look at the delivery note and answer for each item.', toPrices: 'See the prices', samePrice: 'Same price', changeP: 'Change', setPrice: 'Enter the price', noPrice: 'No price yet', newPrice: 'New price', before: 'Before', total: 'Total', pricesOf: (a, b) => a + ' of ' + b + ' prices confirmed', okPrice: 'Confirm this price', yesPrice: (p) => 'Yes, it is ' + p, dontKnow: 'I do not know the price', unknownP: 'The owner will check', farMore: 'This is much more than usual. Check the delivery note.', farLess: 'This is much less than usual. Check the delivery note.', costUp: 'The new prices are now in your costs and margins.', notAll: 'Is something missing?', yesNext: 'That is right, continue', validate: 'Confirm receipt', next: 'Next',
      missing: (n) => s(n, 'item is', 'items are') + ' short.', check: 'Check again', nothing: 'Enter at least one quantity.',
      recvDone: 'Receipt saved', stockUp: (n) => 'Stock updated · ' + s(n, 'item', 'items'), priceUp: 'Price went up', priceUpSub: 'The owner is notified on the dashboard.', was: 'before',
      refused: 'Refused · check the quantity and try again.', approve: (n) => n > 1 ? 'Approve ' + n + ' stock movements' : 'Approve a stock movement', approved: 'Approved by the manager.', approveLater: 'A manager will need to approve it.', offline: 'Stock is not ready yet. Try again in a moment.',
      lossPick: 'Tap what was lost.', lossHow: 'How much?', lossWhy: 'Why?', lossNote: 'Detail (optional)', lossSave: 'Save the loss', lossAnyway: 'Save anyway', lossOver: (v) => 'That is more than the recorded stock (' + v + ').', lossOk: 'Loss saved.',
      why: { perime: 'Expired', casse: 'Broken', avarie: 'Spoiled', offert: 'Given away', 'repas-equipe': 'Staff meal', autre: 'Other' },
      supNote: 'This list comes from the dashboard. Only the owner can change it.', noPhone: 'No number on the dashboard', call: 'Call', place: 'Address', delivDays: 'Delivery', terms: 'Payment', supplies: 'Supplies', noSup: 'No supplier on the dashboard.', hello: 'Hello',
      toCount: 'To count', counted: 'Counted', countHint: 'Count, then type the number. Nothing changes until the owner agrees.', countOf: (a, b) => a + ' of ' + b + ' counted', countReview: 'Check and send', countSend: 'Send to the owner', countBack: 'Keep counting', countTitle: 'Check the count', gap: 'Different from the recorded stock', same: 'Matches', whyGap: 'Reason (optional)', countGaps: (n) => s(n, 'difference', 'differences'),
      countDone: 'Count sent', countDoneSub: 'Stock changes once the owner approves it on the dashboard.', countFail: 'Could not send. Your count is kept: try again when the connection is back.', restart: 'Start over', restartAsk: 'Erase this count?', restartYes: 'Yes, erase', sending: 'Sending…', today: 'Today',
      cats: { viandes: 'Meat', poissons: 'Fish', legumes: 'Vegetables', epicerie: 'Grocery', epices: 'Spices', laitiers: 'Dairy', boissons: 'Drinks', consommables: 'Supplies', cafe: 'Coffee', fruits: 'Fruit', emballages: 'Packaging', entretien: 'Cleaning', boulangerie: 'Bakery' },
    },
    ar: {
      title: 'المخزون', loss: 'تسجيل خسارة', order: 'طلب', receive: 'استلام', close: 'إغلاق', back: 'رجوع',
      tabHome: 'نظرة عامة', tabItems: 'المواد', tabSup: 'الموردون', tabCount: 'الجرد', all: 'الكل',
      empty: 'لا توجد مواد. يضيفها المالك من لوحة التحكم، صفحة المخزون.', none: 'لا توجد مادة مطابقة.', search: 'ابحث عن مادة', clear: 'مسح',
      value: 'قيمة المخزون', tracked: (n) => n + ' مادة متابعة', ok: 'متوفر', low: 'منخفض', out: 'نفد',
      nextDeliv: 'التسليم القادم', noDeliv: 'لا يوجد تاريخ', running: 'الطلبات الجارية', alerts: 'يجب طلبها', allGood: 'كل شيء في المستوى، لا تنبيه.',
      dlc: 'تواريخ الصلاحية', useBy: 'تاريخ الصلاحية', expired: 'منتهي', days: (n) => 'باقي ' + n + ' يوم', losses: 'آخر الخسائر', noLoss: 'لا توجد خسائر.',
      left: 'الباقي', min: 'تنبيه عند', target: 'المستوى المطلوب', per: 'لكل', addOrder: 'اطلب', inCart: 'في الطلب', lossShort: 'خسارة', lastPrice: 'آخر ثمن',
      items: (n) => n + ' مادة', resumeOrder: 'طلب لم يكتمل', resumeRecv: 'استلام لم يكتمل', replaceAsk: 'مسح الاستلام الذي بدأ؟', replaceYes: 'نعم، امسح', resumeCount: 'جرد لم يكتمل', resume: 'متابعة', empties: 'إفراغ', emptied: 'تم إفراغ الطلب.',
      unsent: (n) => n > 1 ? n + ' طلبات لم تُرسل بعد' : 'طلب لم يُرسل بعد', see: 'عرض',
      pickSome: 'المس صورة لإضافتها.', seeOrder: 'عرض الطلب', got: 'المستلم', addMore: 'إضافة', review: 'طلبي', editing: 'تصحيح', supplier: 'المورد', noSupplier: 'بدون مورد', deliver: 'تاريخ التسليم', note: 'ملاحظة', save: 'تأكيد الطلب', saveEdit: 'حفظ التصحيح',
      saved: () => 'تم حفظ الطلب', edited: 'تم تصحيح الطلب.',
      sendTitle: 'إرسال الطلب', wa: 'إرسال عبر واتساب', pdf: 'PDF', toOwner: 'إرسال إلى المالك', toOwnerSub: 'يصل إلى المالك في لوحة التحكم ويتكفل بالمورد.', allOwner: 'إرسال الكل إلى المالك', later: 'لاحقا', done: 'تم',
      ownerOk: 'أُرسل إلى المالك. الطلب في لوحة التحكم.', addPhone: 'إضافة رقم واتساب', phone: 'رقم واتساب المورد', phoneSave: 'حفظ', phoneBad: 'رقم غير صالح', phoneOk: 'تم حفظ الرقم، في لوحة التحكم أيضا.',
      waOpen: 'واتساب مفتوح: اضغط إرسال.', waFail: 'تعذر فتح واتساب على هذا الجهاز.', pdfFail: 'تعذر إنشاء ملف PDF.', pdfMaking: 'جارٍ إنشاء PDF…',
      st: { draft: 'للإرسال', owner: 'عند المالك', sent: 'أُرسل', partial: 'استُلم جزئيا' }, by: 'بواسطة', orders: 'طلباتي', noOrders: 'لا يوجد طلب جار.',
      noOrder: 'استلام بدون طلب', noOrderSub: 'سلعة وصلت دون طلب من هنا', edit: 'تصحيح', cancel: 'إلغاء الطلب', cancelAsk: 'إلغاء هذا الطلب؟', cancelSent: 'لقد أُرسل: أخبر المورد أيضا.', cancelYes: 'نعم، إلغاء', keep: 'لا، احتفظ به', cancelled: 'تم إلغاء الطلب.',
      closeRest: 'الباقي لن يصل', closed: 'انتهى الطلب.', ordered: 'المطلوب', price: 'الثمن', date: 'تاريخ الاستلام', checkQty: 'غيّر فقط ما هو مختلف.',
      prices: 'الأثمان', pricesHint: 'انظر إلى وصل التسليم وأجب عن كل مادة.', toPrices: 'عرض الأثمان', samePrice: 'نفس الثمن', changeP: 'تغيير', setPrice: 'أدخل الثمن', noPrice: 'الثمن غير معروف بعد', newPrice: 'ثمن جديد', before: 'قبل', total: 'المجموع', pricesOf: (a, b) => 'تم تأكيد ' + a + ' من ' + b, okPrice: 'تأكيد هذا الثمن', yesPrice: (p) => 'نعم، هو ' + p, dontKnow: 'لا أعرف الثمن', unknownP: 'سيتحقق منه المالك', farMore: 'هذا أكثر بكثير من المعتاد. راجع وصل التسليم.', farLess: 'هذا أقل بكثير من المعتاد. راجع وصل التسليم.', costUp: 'دخلت الأثمان الجديدة في التكاليف والهوامش.', notAll: 'هل ينقص شيء؟', yesNext: 'هذا صحيح، متابعة', validate: 'تأكيد الاستلام', next: 'التالي',
      missing: (n) => n + ' مادة ناقصة.', check: 'تحقق', nothing: 'أدخل كمية واحدة على الأقل.',
      recvDone: 'تم تسجيل الاستلام', stockUp: (n) => 'تم تحديث المخزون · ' + n + ' مادة', priceUp: 'ارتفاع في الثمن', priceUpSub: 'تم إشعار المالك في لوحة التحكم.', was: 'قبل',
      refused: 'مرفوض · تحقق من الكمية وأعد المحاولة.', approve: (n) => 'اعتماد ' + n + ' حركة مخزون', approved: 'اعتمده المسؤول.', approveLater: 'يجب أن يعتمده المسؤول.', offline: 'المخزون غير جاهز بعد. أعد المحاولة بعد لحظة.',
      lossPick: 'المس ما ضاع.', lossHow: 'كم الكمية؟', lossWhy: 'لماذا؟', lossNote: 'توضيح (اختياري)', lossSave: 'تسجيل الخسارة', lossAnyway: 'تسجيل رغم ذلك', lossOver: (v) => 'أكثر من المخزون المسجل (' + v + ').', lossOk: 'تم تسجيل الخسارة.',
      why: { perime: 'منتهي', casse: 'مكسور', avarie: 'تالف', offert: 'مجاني', 'repas-equipe': 'وجبة الفريق', autre: 'آخر' },
      supNote: 'هذه القائمة من لوحة التحكم. المالك وحده يعدلها.', noPhone: 'لا يوجد رقم في لوحة التحكم', call: 'اتصال', place: 'العنوان', delivDays: 'التسليم', terms: 'الأداء', supplies: 'يزود بـ', noSup: 'لا يوجد مورد في لوحة التحكم.', hello: 'السلام عليكم',
      toCount: 'للعد', counted: 'معدود', countHint: 'عدّ ثم اكتب الرقم. لا يتغير شيء قبل موافقة المالك.', countOf: (a, b) => a + ' من ' + b + ' معدود', countReview: 'تحقق وأرسل', countSend: 'إرسال إلى المالك', countBack: 'متابعة العد', countTitle: 'تحقق من الجرد', gap: 'مختلف عن المخزون المسجل', same: 'مطابق', whyGap: 'السبب (اختياري)', countGaps: (n) => n + ' فرق',
      countDone: 'أُرسل الجرد', countDoneSub: 'يتغير المخزون عندما يوافق المالك من لوحة التحكم.', countFail: 'تعذر الإرسال. عملك محفوظ: أعد المحاولة عند عودة الاتصال.', restart: 'إعادة', restartAsk: 'مسح هذا الجرد؟', restartYes: 'نعم، امسح', sending: 'جارٍ الإرسال…', today: 'اليوم',
      cats: { viandes: 'لحوم', poissons: 'أسماك', legumes: 'خضر', epicerie: 'بقالة', epices: 'توابل', laitiers: 'ألبان', boissons: 'مشروبات', consommables: 'مستهلكات', cafe: 'قهوة', fruits: 'فواكه', emballages: 'تغليف', entretien: 'تنظيف', boulangerie: 'مخبزة' },
    },
  };
  function lang() { try { const l = window.KiwiCaisseLang && window.KiwiCaisseLang.get && window.KiwiCaisseLang.get(); return T[l] ? l : 'fr'; } catch (_) { return 'fr'; } }
  function t(k, a, b) { let v = T[lang()][k]; if (v == null) v = T.fr[k]; return typeof v === 'function' ? v(a, b) : v; }
  const tt = (k, a, b) => esc(t(k, a, b));
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m])); }
  function num(v) { const n = parseFloat(String(v == null ? '' : v).replace(/\s/g, '').replace(',', '.')); return isFinite(n) ? n : 0; }
  function round(n, k) { const f = Math.pow(10, k == null ? 3 : k); return Math.round((+n || 0) * f) / f; }
  /* « 96 bouteilles », « 2 caisses (10 kg) » : le pluriel français du mot, jamais celui d'un symbole. */
  const units = (u, n) => { const w = String(u || ''); return lang() !== 'fr' || !(Math.abs(+n) >= 2) ? w : w.replace(/^([a-zà-ÿœ]{3,})(?= \(|$)/i, (m) => (/[sxz]$/i.test(m) ? m : m + (/(eau|eu)$/i.test(m) ? 'x' : 's'))); };
  const qty = (n) => String(round(n)).replace('.', lang() === 'en' ? '.' : ',');
  function mad(n) { const [a, b] = Math.abs(+n || 0).toFixed(2).split('.'); return ((+n || 0) < 0 ? '−' : '') + a.replace(/\B(?=(\d{3})+$)/g, '\u00a0') + (lang() === 'en' ? '.' : ',') + b + '\u00a0MAD'; }
  function toast(msg) { try { if (typeof window.toast === 'function') { window.toast(msg); return; } } catch (_) {} try { console.info(msg); } catch (_) {} }
  const locale = () => ({ ar: 'ar-MA', en: 'en-GB' }[lang()] || 'fr-FR');
  const day = (ts) => new Date(ts || Date.now()).toLocaleDateString(locale(), { day: 'numeric', month: 'short' });
  const fold = (v) => String(v || '').toLowerCase().replace(/œ/g, 'oe').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  /* `currentCashier` est un `let` de caisse-app.js : visible des scripts, pas posé sur window. */
  function cashier() {
    let c = null;
    try { if (typeof currentCashier !== 'undefined') c = currentCashier; } catch (_) {}
    if (!c || typeof c !== 'object' || !c.name) c = window.KiwiStaff;
    return c && typeof c === 'object' ? { id: String(c.id || ''), name: String(c.name || '') } : { id: '', name: '' };
  }
  function todayIso() { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  const opId = (prefix) => prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

  /* ---------- le kit (photos, bon de commande) ---------- */
  let K = null, kitLoading = null;
  function kit() {
    if (window.KiwiStockPics) return Promise.resolve(window.KiwiStockPics);
    if (!kitLoading) kitLoading = new Promise((ok, ko) => {
      const link = document.querySelector('[data-caisse-lazy="stock-pics"]');
      const el = document.createElement('script'); el.src = link ? link.getAttribute('href') : '/assets/stock-pics.js';
      el.onload = () => ok(window.KiwiStockPics); el.onerror = () => { kitLoading = null; el.remove(); ko(new Error('stock-pics')); };
      document.head.appendChild(el);
    });
    return kitLoading;
  }

  /* ---------- les données ---------- */
  const stock = () => window.KiwiCaisseStock || null;
  const proc = () => window.KiwiProcurement || null;
  const slug = () => { try { return String((stock() && stock().slug && stock().slug()) || ''); } catch (_) { return ''; } };
  const snapshot = () => { try { return (stock() && stock().snapshot()) || {}; } catch (_) { return {}; } };
  function overlayOv() {
    /* itemOv (photoKey, cartes fournisseur) n'est pas dans snapshot() : on lit la copie locale du document stock. */
    try { const raw = slug() && localStorage.getItem('kiwi:stockOverlay:' + slug()); const d = raw ? JSON.parse(raw) : null; return (d && d.itemOv) || {}; } catch (_) { return {}; }
  }
  function cardsFor(sub, ov) {
    const a = (ov && Array.isArray(ov.suppliers) && ov.suppliers.length ? ov.suppliers : (sub && Array.isArray(sub.suppliers) ? sub.suppliers : [])).filter(Boolean);
    return a.slice().sort((x, y) => (+x.rank || 99) - (+y.rank || 99));
  }
  /* Le nom d'une catégorie : celui de la maison si on la connaît, sinon celui du patron. Deux
     catégories au même nom (« Viandes » et « viandes ») n'en font qu'une à l'écran. */
  function catName(id, snap) {
    const key = fold(id), own = ((snap && snap.categories) || []).find((c) => c && String(c.id) === String(id));
    const known = T[lang()].cats[key] || (own && T[lang()].cats[fold(own.label || own.name)]);
    const raw = known || (own && (own.label || own.name)) || String(id || '');
    return raw ? raw.charAt(0).toUpperCase() + raw.slice(1) : t('cats').consommables;
  }
  const level = (it) => it.stock <= 0 ? 'out' : (it.reorder > 0 && it.stock < it.reorder ? 'low' : 'ok');   /* sous le minimum, comme le tableau de bord et le point du matin */
  function articles() {
    const S = stock(); if (!S) return [];
    const snap = snapshot(), ovs = overlayOv();
    const subs = new Map((snap.subcategories || []).map((x) => [String(x.id), x]));
    return (S.items() || []).filter((it) => it && it.id && !/^test smoke/i.test(it.name)).map((it) => {
      const ov = ovs[it.id] || {}, cards = cardsFor(subs.get(String(it.id)), ov);
      const main = cards.find((c) => it.supplier && fold(c.supplierName) === fold(it.supplier)) || cards[0] || null;
      const unit = it.unit || 'unité', pu = (main && main.purchaseUnit) || unit, factor = main && +main.factor > 0 ? +main.factor : 1;
      /* Le dernier prix reçu (costAt) passe avant la fiche du fournisseur : une livraison sans
         fournisseur change le coût sans toucher la fiche, et « Même prix » ramènerait l'ancien. */
      const art = { id: String(it.id), name: it.name, unit, cat: it.cat, catName: catName(it.cat, snap), stock: round(it.stock), par: +it.par || 0, reorder: +it.reorder || 0, cost: +it.cost || 0,
        supplierName: (main && main.supplierName) || it.supplier || '', purchaseUnit: pu, factor,
        lastPrice: ov.costAt > 0 && it.cost > 0 ? round(it.cost * factor, 2) : main && +main.defaultPrice > 0 ? +main.defaultPrice : (it.cost > 0 ? it.cost * factor : 0), photoKey: ov.photoKey || '' };
      art.packText = factor !== 1 ? `${pu} (${qty(factor)} ${units(unit, factor)})` : pu;
      art.photo = K ? K.photoKey(art) : '';
      art.level = level(art);
      return art;
    }).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  }
  const byIdMap = () => new Map(articles().map((a) => [a.id, a]));
  /* Ce qu'il faut commander pour revenir au niveau visé, en conditionnements entiers. */
  const suggest = (a) => Math.max(1, Math.ceil(round((Math.max(a.par, a.reorder) - Math.max(0, a.stock)) / (a.factor || 1))));
  /* Les fournisseurs : la fiche du tableau de bord fait foi, numéro compris. Un numéro saisi à la
     caisse ne sert que si la fiche n'en a pas. */
  function suppliersAll() {
    const out = [], seen = new Map(), P = proc(), snap = snapshot();
    const push = (row) => { seen.set(fold(row.name), row); out.push(row); return row; };
    (snap.suppliers || []).forEach((x) => {
      if (!x || !x.name || seen.has(fold(x.name))) return;
      push({ id: String(x.id || ''), name: String(x.name), phone: String(x.contact || x.phone || '').trim(), place: String(x.location || ''), days: String(x.deliverySchedule || ''), terms: String(x.paymentTerms || ''), email: String(x.email || ''), cat: x.category ? catName(x.category, snap) : '', items: [] });
    });
    ((P && P.doc && P.doc().suppliers) || []).forEach((x) => {
      if (!x || !x.name || x.active === false) return;
      const hit = seen.get(fold(x.name)) || out.find((r) => r.id && r.id === String(x.id));
      const row = hit || push({ id: String(x.id), name: String(x.name), phone: '', place: '', days: '', terms: '', email: '', cat: '', items: [] });
      if (!row.phone) row.phone = String(x.phone || '').trim();
      if (!row.place) row.place = String(x.address || '');
      if (!row.terms) row.terms = String(x.paymentTerms || '');
      if (!row.email) row.email = String(x.email || '');
      if (!row.id) row.id = String(x.id);
    });
    /* Un fournisseur qui n'existe que sur la fiche d'un article reste choisissable. */
    articles().forEach((a) => {
      if (!a.supplierName) return;
      const row = seen.get(fold(a.supplierName)) || push({ id: '', name: a.supplierName, phone: '', place: '', days: '', terms: '', email: '', cat: '', items: [] });
      row.items.push(a);
    });
    return out;
  }
  const supplierByName = (name) => suppliersAll().find((x) => fold(x.name) === fold(name)) || null;
  /* La fiche procurement du fournisseur (même id que la page Stock quand il existe). */
  function ensureSupplier(sup) {
    const P = proc(); if (!P || !sup || !sup.name) return '';
    const hit = (P.doc().suppliers || []).find((x) => x && ((sup.id && x.id === sup.id) || fold(x.name) === fold(sup.name)));
    if (hit) return hit.id;
    const row = P.addSupplier({ id: sup.id || undefined, name: sup.name, phone: sup.phone || '' });
    return row ? row.id : '';
  }
  const allOrders = () => (proc() && proc().doc().orders) || [];
  const openOrders = () => allOrders().filter((o) => o && ['draft', 'sent', 'partial'].includes(o.status));
  const unsentOrders = () => openOrders().filter((o) => o.status === 'draft' && !o.toOwnerAt && o.origin === 'caisse');
  const orderById = (id) => allOrders().find((o) => o.id === id) || null;
  function supplierOf(o) {
    const row = ((proc() && proc().doc().suppliers) || []).find((x) => x.id === o.supplierId);
    const name = (row && row.name) || ((snapshot().suppliers || []).find((x) => String(x.id) === String(o.supplierId)) || {}).name || '';
    const full = name ? supplierByName(name) : null;
    return { id: o.supplierId, name, phone: (full && full.phone) || (row && row.phone) || '' };
  }
  const orderState = (o) => o.status === 'draft' ? (o.toOwnerAt ? 'owner' : 'draft') : o.status;
  function patchOrder(id, fn) {
    const P = proc(); if (!P || !P.store) { toast(t('offline')); return null; }
    let row = null;
    P.store.update((d) => { row = (d.orders || []).find((o) => o.id === id) || null; if (row) { fn(row); row.updatedAt = Date.now(); } return d; });
    return row;
  }

  /* ---------- état, et ce qui est gardé sur l'appareil ---------- */
  const st = { tab: 'home', step: '', cat: 'all', level: 'all', q: '', cart: {}, free: {}, groups: [], editId: '', held: null, saved: [], recv: null, result: null, sheet: null, phoneFor: '', count: null, countView: 'all', countDone: 0, countErr: '', busy: false };
  let root = null, parts = {}, last = {}, draftSlug = null;
  const draftKey = () => 'kiwi:skpDraft:' + (slug() || 'local');
  function saveDraft() {
    try {
      const d = { v: 1, cart: st.cart, free: st.free, groups: st.groups.map((g) => ({ key: g.key, supplier: g.supplier, expected: g.expected, note: g.note })), editId: st.editId, held: st.held, recv: st.recv, at: Date.now() };
      const any = Object.keys(d.cart).length || Object.keys(d.free).length || d.recv || d.editId || d.held;
      if (any) localStorage.setItem(draftKey(), JSON.stringify(d)); else localStorage.removeItem(draftKey());
    } catch (_) {}
  }
  function loadDraft() {
    const key = draftKey(); if (draftSlug === key) return;
    draftSlug = key;
    Object.assign(st, { cart: {}, free: {}, groups: [], editId: '', held: null, recv: null, count: null, saved: [], countDone: 0 });
    try {
      const d = JSON.parse(localStorage.getItem(key) || 'null'); if (!d || d.v !== 1) return;
      st.cart = d.cart || {}; st.free = d.free || {}; st.groups = (d.groups || []).map((g) => Object.assign({ lines: [] }, g));
      st.editId = d.editId || ''; st.held = d.held || null; st.recv = d.recv && Array.isArray(d.recv.rows) ? d.recv : null;
    } catch (_) {}
    if (st.editId && !openOrders().some((o) => o.id === st.editId)) dropEdit();
    if (st.recv && st.recv.orderId && !openOrders().some((o) => o.id === st.recv.orderId)) st.recv = null;
  }
  const filled = (cart) => Object.keys(cart).filter((k) => cart[k] > 0);
  const cartN = () => filled(st.cart).length;
  /* Corriger une commande emprunte le panier : celui qui était commencé attend à côté. */
  function dropEdit() { st.editId = ''; st.cart = (st.held && st.held.cart) || {}; st.groups = ((st.held && st.held.groups) || []).map((g) => Object.assign({ lines: [] }, g)); st.held = null; }

  function css() {
    if (document.getElementById('skp-style')) return;
    const el = document.createElement('style'); el.id = 'skp-style';
    el.textContent = `
.skp{--skp-bg:var(--paper,#F7F5F0);--skp-fg:var(--ink,#0A0F0D);--skp-card:color-mix(in srgb,var(--skp-fg) 4%,var(--skp-bg));--skp-line:color-mix(in srgb,var(--skp-fg) 12%,transparent);--skp-soft:color-mix(in srgb,var(--skp-fg) 8%,transparent);--skp-dim:color-mix(in srgb,var(--skp-fg) 66%,var(--skp-bg));--skp-acc:var(--atlas,#0B6E4F);--skp-acc-ink:color-mix(in srgb,var(--skp-acc) 62%,var(--skp-fg));--skp-acc-soft:color-mix(in srgb,var(--skp-acc) 16%,var(--skp-bg));--skp-on-acc:#F7F5F0;--skp-ok:color-mix(in srgb,var(--skp-acc) 78%,var(--mint,#7DF2B0));--skp-low:var(--warning,#D99A2B);--skp-low-ink:color-mix(in srgb,var(--skp-low) 48%,var(--skp-fg));--skp-low-soft:color-mix(in srgb,var(--skp-low) 18%,var(--skp-bg));--skp-bad:var(--danger,#C94A3A);--skp-bad-ink:color-mix(in srgb,var(--skp-bad) 66%,var(--skp-fg));--skp-bad-soft:color-mix(in srgb,var(--skp-bad) 15%,var(--skp-bg));position:fixed;inset:0;z-index:39;background:var(--skp-bg);color:var(--skp-fg);display:none;flex-direction:column;font-family:inherit;}
.skp.is-open{display:flex;}
/* La barre d'onglets du téléphone flotte à 101 : elle cachait « Valider » et la dernière rangée du pavé. */
html.skp-on #kit-tabbar{display:none!important;}
.skp *{box-sizing:border-box;}
.skp button,.skp input,.skp select{font:inherit;color:inherit;}
.skp button:focus-visible,.skp input:focus-visible,.skp select:focus-visible,.skp a:focus-visible{outline:3px solid color-mix(in srgb,var(--skp-acc) 55%,transparent);outline-offset:2px;}
.skp-i{flex:none;display:block;}
.skp-top{display:flex;align-items:center;gap:10px;padding:calc(12px + env(safe-area-inset-top)) 18px 12px;}
.skp-top h2{margin:0;font-size:24px;font-weight:700;flex:1;min-width:0;letter-spacing:-.01em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.skp-doors{display:flex;gap:10px;}
.skp-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:52px;padding:0 18px;border-radius:16px;border:1px solid var(--skp-line);background:var(--skp-card);font-size:16px!important;font-weight:600!important;cursor:pointer;text-decoration:none;color:inherit;white-space:nowrap;}
.skp .skp-btn.primary{background:var(--skp-acc);border-color:var(--skp-acc);color:var(--skp-on-acc);}
.skp .skp-btn.bad{color:var(--skp-bad-ink);}
.skp-btn.sm{min-height:44px;padding:0 14px;border-radius:14px;font-size:15px!important;}
.skp-btn.big{min-height:60px;font-size:18px!important;border-radius:18px;padding:0 22px;}
.skp-btn.wide{flex:1;}
.skp-btn:disabled{opacity:.4;cursor:default;}
.skp-btn.ico{width:52px;min-width:52px;padding:0;}
.skp-n{min-width:26px;height:26px;padding:0 7px;border-radius:13px;background:var(--mint,#7DF2B0);color:#053B2C;font-size:15px;font-weight:700;display:inline-flex;align-items:center;justify-content:center;}
.skp-nav{padding:0 18px 12px;border-bottom:1px solid var(--skp-line);}
.skp-tabs{display:flex;gap:4px;padding:5px;border-radius:18px;background:var(--skp-soft);max-width:760px;}
.skp-tab{flex:1;min-height:46px;padding:0 12px;border:0;border-radius:14px;background:none;font-size:16px!important;font-weight:600!important;cursor:pointer;white-space:nowrap;position:relative;z-index:1;}
.skp .skp-tab.on{color:var(--skp-on-acc);}
.skp-tabs:not([data-kw-lens]) .skp-tab.on{background:var(--skp-acc);}
.skp-tools{border-bottom:1px solid var(--skp-line);padding:12px 18px;display:flex;flex-direction:column;gap:10px;}
.skp-nav:empty,.skp-tools:empty,.skp-foot:empty,.skp-sheet:empty{display:none;}
.skp-find{display:flex;align-items:center;gap:10px;min-height:50px;padding:0 14px;border-radius:16px;border:1px solid var(--skp-line);background:var(--skp-card);flex:1;min-width:200px;}
.skp-find .skp-i{opacity:.6;}
.skp-find input{flex:1;min-width:0;border:0;background:none;outline:none!important;font-size:17px;min-height:46px;}
.skp-line{display:flex;gap:10px;flex-wrap:wrap;align-items:center;}
.skp-chips{display:flex;gap:8px;overflow-x:auto;scrollbar-width:none;margin:0 -18px;padding:2px 18px;}
.skp-chips::-webkit-scrollbar{display:none;}
.skp-chip{flex:none;min-height:46px;padding:0 16px;border-radius:999px;border:1px solid var(--skp-line);background:var(--skp-card);font-size:16px!important;font-weight:600!important;cursor:pointer;display:inline-flex;align-items:center;gap:8px;}
.skp .skp-chip.on{background:var(--skp-fg);color:var(--skp-bg);border-color:var(--skp-fg);}
.skp-chip small{font-size:14px;font-weight:600;opacity:.7;font-variant-numeric:tabular-nums;}
.skp-dot{width:11px;height:11px;border-radius:50%;background:var(--skp-ok);flex:none;}
.skp-dot.low{background:var(--skp-low);}.skp-dot.out{background:var(--skp-bad);}
.skp-body{flex:1;overflow:auto;padding:18px;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;}
.skp-wrap{max-width:1180px;margin:0 auto;display:flex;flex-direction:column;gap:16px;}
.skp-wrap.narrow{max-width:860px;}
.skp-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(172px,1fr));gap:14px;}
.skp-card{position:relative;display:flex;flex-direction:column;align-items:stretch;gap:6px;padding:12px;border-radius:22px;background:var(--skp-card);border:2px solid transparent;text-align:center;}
button.skp-card{cursor:pointer;}
.skp-card.on{border-color:var(--skp-acc);background:var(--skp-acc-soft);}
.skp-pic{width:100%;aspect-ratio:1.15;display:flex;align-items:center;justify-content:center;border:0;background:none;padding:0;cursor:pointer;}
.skp-pic img{width:84%;height:100%;object-fit:contain;}
.skp-letter{width:96px;height:96px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:40px;font-weight:700;background:var(--skp-acc-soft);color:var(--skp-acc-ink);}
.skp-name{font-size:16px;font-weight:600;line-height:1.2;min-height:2.4em;display:flex;align-items:center;justify-content:center;}
.skp-grid.prices{grid-template-columns:repeat(auto-fill,minmax(212px,1fr));}
.skp-cash b{display:block;font-size:26px;font-weight:700;letter-spacing:-.02em;font-variant-numeric:tabular-nums;}.skp-cash small{font-size:15px;color:var(--skp-dim);}
.skp-cash b.none{font-size:17px;color:var(--skp-low-ink);letter-spacing:0;}
.skp-said{display:flex;align-items:center;justify-content:center;gap:6px;font-weight:700;font-size:16px;color:var(--skp-acc-ink);}.skp-said.ask{color:var(--skp-low-ink);}
.skp-shift{display:inline-flex;align-items:center;vertical-align:middle;white-space:nowrap;gap:4px;font-weight:700;color:var(--skp-ok);}.skp-shift.up{color:var(--skp-low-ink);}
.skp-answer{display:flex;flex-direction:column;gap:8px;margin-top:auto;padding-top:6px;}.skp-answer .skp-btn{width:100%;justify-content:center;min-height:54px;}
.skp-box.pay{max-width:760px;}.skp-pay{display:grid;grid-template-columns:1fr 1fr;gap:22px;align-items:start;}.skp-cmp{min-height:56px;align-content:flex-start;}.skp-pay .skp-btn{white-space:normal;line-height:1.2;}.skp .skp-chip{white-space:nowrap;}.skp-paycol{display:flex;flex-direction:column;gap:12px;min-width:0;}.skp-paycol .skp-btn{justify-content:center;}
.skp-cashbox{font-size:18px;font-weight:600;}.skp-cashbox b{font-size:46px;font-weight:700;letter-spacing:-.03em;font-variant-numeric:tabular-nums;}.skp-cashbox b.none{opacity:.35;}.skp-cashbox small{color:var(--skp-dim);font-size:16px;}
.skp-pay .skp-why{display:flex;}.skp .skp-box .skp-pay h3{padding-inline-end:0;font-size:21px;}.skp-pad{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;padding-top:58px;}.skp-pad button{min-height:74px;border:0;border-radius:20px;background:var(--skp-soft);font-size:28px!important;font-weight:700!important;cursor:pointer;display:flex;align-items:center;justify-content:center;touch-action:manipulation;}.skp-pad button:active{background:var(--skp-acc);color:var(--skp-on-acc);}
.skp .skp-btn.quiet{background:none;border-color:transparent;color:var(--skp-dim);text-decoration:underline;text-underline-offset:4px;}
.skp-unit{font-size:14px;color:var(--skp-dim);}
.skp-have{font-size:15px;color:var(--skp-dim);font-variant-numeric:tabular-nums;}
.skp-have b{font-size:21px;color:var(--skp-fg);font-weight:700;}
.skp-bar{position:relative;display:block;height:10px;border-radius:999px;background:var(--skp-soft);margin:2px 0;}
.skp-bar i{position:absolute;inset-block:0;inset-inline-start:0;border-radius:inherit;background:var(--skp-ok);min-width:10px;}
.skp-bar.low i{background:var(--skp-low);}.skp-bar.out i{background:var(--skp-bad);}
.skp-bar u{position:absolute;top:-3px;bottom:-3px;width:2px;border-radius:1px;background:var(--skp-fg);opacity:.45;}
.skp-tag{font-size:14px;font-weight:700;padding:4px 10px;border-radius:999px;background:var(--skp-soft);display:inline-block;white-space:nowrap;}
.skp-tag.ok{background:var(--skp-acc-soft);color:var(--skp-acc-ink);}.skp-tag.low{background:var(--skp-low-soft);color:var(--skp-low-ink);}.skp-tag.out{background:var(--skp-bad-soft);color:var(--skp-bad-ink);}
.skp-step{display:flex;align-items:center;gap:6px;width:100%;}.skp-card .skp-step{gap:4px;}.skp-card .skp-step button{width:44px;}.skp-card .skp-step input{font-size:20px;letter-spacing:-.02em;padding:0;}.skp-card .skp-step input.long{font-size:16px;}
.skp-step button{width:50px;height:52px;flex:none;border-radius:15px;border:0;background:var(--skp-soft);display:flex;align-items:center;justify-content:center;cursor:pointer;touch-action:manipulation;padding:0;}
.skp .skp-step button.plus{background:var(--skp-acc);color:var(--skp-on-acc);}
.skp-step input{flex:1;width:0;min-width:46px;height:52px;border-radius:15px;border:1px solid var(--skp-line);background:var(--skp-bg);text-align:center;font-size:22px;font-weight:700;font-variant-numeric:tabular-nums;padding:0 2px;}
.skp-foot{display:flex;gap:12px;align-items:center;padding:12px 18px calc(12px + env(safe-area-inset-bottom));border-top:1px solid var(--skp-line);}
.skp-foot .grow{flex:1;min-width:0;}
.skp-hint{font-size:16px;color:var(--skp-dim);margin:0;}
.skp-sec{background:var(--skp-card);border-radius:24px;padding:18px;border:1px solid var(--skp-line);}
.skp-sec h3,.skp-h3{margin:0 0 10px;font-size:19px;font-weight:700;display:flex;align-items:center;gap:10px;}
.skp-sec h3 .end{margin-inline-start:auto;font-size:16px;color:var(--skp-dim);font-weight:600;}
.skp-two{display:grid;grid-template-columns:2fr 1fr;gap:16px;}
.skp-worth b{display:block;font-size:34px;font-weight:700;letter-spacing:-.02em;font-variant-numeric:tabular-nums;margin:2px 0;}
.skp-health{display:flex;gap:4px;height:14px;margin:16px 0 12px;}
.skp-health i{border-radius:7px;background:var(--skp-ok);min-width:8px;}
.skp-health i.low{background:var(--skp-low);}.skp-health i.out{background:var(--skp-bad);}
.skp-tiles{display:flex;flex-direction:column;gap:16px;}
.skp-tiles .skp-sec{flex:1;}
.skp-tiles b{display:block;font-size:22px;margin:4px 0 2px;}
.skp-row{display:flex;align-items:center;gap:12px;padding:12px 0;border-top:1px solid var(--skp-line);flex-wrap:wrap;}
.skp-row:first-of-type{border-top:0;}
.skp-row>img,.skp-mini{width:56px;height:56px;object-fit:contain;flex:none;}
.skp-mini{border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:22px;background:var(--skp-acc-soft);color:var(--skp-acc-ink);}
.skp-row .txt{flex:1;min-width:150px;}
.skp-row .txt b{display:block;font-size:17px;}
.skp-row .txt small{display:block;font-size:14px;color:var(--skp-dim);margin-top:2px;}
.skp-dlc{flex:none;font-size:14px;color:var(--skp-dim);}
.skp-dlc input{display:block;width:158px;min-height:44px;margin-top:2px;border-radius:15px;border:1px solid var(--skp-line);padding:0 12px;font-size:15px;color:var(--skp-fg);background:var(--skp-bg);}
.skp-row .lvl{width:170px;}
.skp-row .skp-step{width:182px;flex:none;}
.skp-acts{display:flex;flex-wrap:wrap;gap:10px;}
.skp-field{display:flex;flex-direction:column;gap:6px;font-size:15px;font-weight:600;min-width:0;flex:1;}
.skp-field input,.skp-field select{min-height:52px;width:100%;border-radius:15px;border:1px solid var(--skp-line);padding:0 14px;font-size:17px;background:var(--skp-bg);}
.skp-fields{display:flex;flex-wrap:wrap;gap:12px;margin-top:14px;}
.skp-fields .skp-field{min-width:200px;}
.skp-ord{display:flex;align-items:center;gap:14px;padding:14px 16px;border-radius:20px;background:var(--skp-card);border:1px solid var(--skp-line);cursor:pointer;text-align:start;width:100%;}
.skp-sec .skp-ord{background:var(--skp-bg);margin-top:10px;}
.skp-ord .txt{flex:1;min-width:0;}
.skp-ord .txt b{display:block;font-size:17px;font-weight:700;}
.skp-ord .txt small{display:block;font-size:14px;color:var(--skp-dim);margin-top:3px;}
.skp-pics{display:flex;flex-wrap:wrap;gap:4px;}
.skp-pics img{width:42px;height:42px;object-fit:contain;}
.skp-call{display:flex;align-items:center;gap:12px;padding:14px 16px;border-radius:20px;background:var(--skp-acc-soft);flex-wrap:wrap;}
.skp-call b{font-size:17px;}.skp-call .grow{flex:1;min-width:160px;}
.skp-call.warn{background:var(--skp-low-soft);}
.skp-done{max-width:620px;margin:6vh auto 0;text-align:center;display:flex;flex-direction:column;align-items:center;gap:12px;}
.skp-done>.skp-i{width:84px;height:84px;padding:18px;border-radius:50%;background:var(--skp-acc-soft);color:var(--skp-acc-ink);}
.skp-done h3{font-size:26px;margin:4px 0 0;}
.skp-sheet{position:absolute;inset:0;background:rgba(5,12,9,.5);display:flex;align-items:center;justify-content:center;padding:18px;}
.skp-box{background:var(--skp-bg);border:1px solid var(--skp-line);border-radius:28px;padding:22px;width:min(560px,100%);max-height:100%;overflow:auto;display:flex;flex-direction:column;gap:14px;position:relative;}
.skp-box h3{margin:0;font-size:22px;font-weight:700;padding-inline-end:56px;}
.skp-box .x{position:absolute;top:14px;inset-inline-end:14px;}
.skp-box .skp-lead{display:flex;gap:16px;align-items:center;}
.skp-box .skp-lead>img{width:112px;height:112px;object-fit:contain;flex:none;}
.skp-box .skp-lead .grow{flex:1;min-width:0;}
.skp-facts{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px;}
.skp-facts div{padding:10px 12px;border-radius:14px;background:var(--skp-card);font-size:14px;color:var(--skp-dim);overflow-wrap:anywhere;}
.skp-facts b{display:block;color:var(--skp-fg);font-size:17px;}
.skp-why{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;}
.skp-why .skp-chip{justify-content:center;border-radius:16px;min-height:54px;padding:0 8px;}
.skp-sup .tel{font-size:22px;font-weight:700;font-variant-numeric:tabular-nums;direction:ltr;unicode-bidi:isolate;}
.skp-sups{display:grid;grid-template-columns:repeat(auto-fill,minmax(310px,1fr));gap:14px;}
.skp-sups .skp-sec{display:flex;flex-direction:column;gap:12px;}
.skp-sups h3{margin:0;}
@media (max-width:820px){
.skp-top{flex-wrap:wrap;}
.skp-doors{order:3;width:100%;}.skp-doors .skp-btn{flex:1;padding:0 10px;flex-direction:column;gap:3px;min-height:66px;font-size:14px!important;position:relative;white-space:normal;line-height:1.15;text-align:center;}
.skp-doors .skp-n{position:absolute;top:6px;inset-inline-end:8px;}
.skp-two{grid-template-columns:1fr;}
.skp-grid.prices{grid-template-columns:repeat(2,1fr);}.skp-pay{grid-template-columns:1fr;gap:12px;}.skp-pad{padding-top:0;gap:8px;}.skp-pad button{min-height:56px;}.skp-cmp{min-height:0;}.skp-pay .skp-lead>img,.skp-pay .skp-lead>.skp-letter{width:72px;height:72px;}.skp-pay .skp-btn.quiet{min-height:40px;}.skp-paycol{gap:8px;}
.skp-tabs{overflow-x:auto;scrollbar-width:none;}.skp-tab{flex:1 0 auto;}
.skp-grid{grid-template-columns:repeat(auto-fill,minmax(148px,1fr));gap:10px;}
.skp-card{padding:10px;}
.skp-step button{width:44px;}
.skp-row .lvl{width:100%;order:3;}
.skp-sups{grid-template-columns:1fr;}
.skp-foot{flex-wrap:wrap;}.skp-foot .skp-btn{flex:1;}.skp-foot .grow{flex-basis:100%;}
.skp-sheet{align-items:flex-end;padding:0;}.skp-box{border-radius:28px 28px 0 0;padding-bottom:calc(22px + env(safe-area-inset-bottom));}
}
@media (prefers-reduced-motion:no-preference){.skp-bar i{transition:width .25s;}.skp-box{animation:skp-up .22s cubic-bezier(.2,.8,.3,1);}@keyframes skp-up{from{transform:translateY(16px);opacity:0;}}}
`;
    document.head.appendChild(el);
  }

  /* ---------- briques ---------- */
  function pic(a, small) {
    const url = a.photo && K ? K.src(a.photo) : '';
    if (url) return `<img src="${esc(url)}" alt="" loading="lazy" decoding="async">`;
    return `<span class="${small ? 'skp-mini' : 'skp-letter'}">${esc((a.name || '?').trim().charAt(0).toUpperCase())}</span>`;
  }
  const pics = (lines, n) => `<div class="skp-pics">${(lines || []).slice(0, n || 6).map((l) => l.photo && K ? `<img src="${esc(K.src(l.photo))}" alt="">` : '').join('')}</div>`;
  const btn = (act, icon, label, cls, attrs) => `<button type="button" class="skp-btn${cls ? ' ' + cls : ''}" data-skp="${act}"${attrs || ''}>${icon ? ic(icon) : ''}${label ? `<span>${label}</span>` : ''}</button>`;
  /* `scope|id` nomme une quantité ; readQ et writeQ savent où elle vit. */
  function stepper(scope, id, label) {
    const v = readQ(scope, id), key = esc(scope + '|' + id);
    return `<div class="skp-step"><button type="button" data-skp="less" data-skp-for="${key}" aria-label="${esc(label)} −">${ic('remove', 26)}</button><input type="text" inputmode="decimal" autocomplete="off" enterkeyhint="done"${v != null && qty(v).length > 3 ? ' class="long"' : ''} data-skp-q="${key}" value="${v == null ? '' : esc(qty(v))}" placeholder="${scope === 'count' ? '…' : '0'}" aria-label="${esc(label)}"><button type="button" class="plus" data-skp="more" data-skp-for="${key}" aria-label="${esc(label)} +">${ic('add', 26)}</button></div>`;
  }
  function bar(a) {
    const full = Math.max(a.par, a.reorder * 1.5, a.par || a.reorder ? 0 : a.stock, 1e-9);
    const pct = a.level === 'out' ? 0 : Math.max(4, Math.min(100, a.stock / full * 100)), tick = a.reorder > 0 ? Math.min(98, a.reorder / full * 100) : 0;
    return `<span class="skp-bar ${a.level}"><i style="width:${a.level === 'out' ? 10 : pct}${a.level === 'out' ? 'px' : '%'}"></i>${tick ? `<u style="inset-inline-start:${tick}%"></u>` : ''}</span>`;
  }
  const have = (a) => `<span class="skp-have"><b>${esc(qty(a.stock))}</b>${a.par > 0 ? ' / ' + esc(qty(a.par)) : ''} ${esc(units(a.unit, a.par > 0 ? a.par : a.stock))}</span>`;
  const tag = (cls, text) => `<span class="skp-tag ${cls}">${esc(text)}</span>`;
  const stateTag = (o) => { const k = orderState(o); return tag({ draft: 'low', owner: 'ok', sent: 'ok', partial: 'low' }[k] || '', t('st')[k] || k); };
  const nameOf = (o) => supplierOf(o).name || t('noSupplier');

  function tools(opts) {
    const list = articles(), cats = [...new Set(list.map((a) => a.catName))].sort((a, b) => a.localeCompare(b, 'fr'));
    if (st.cat !== 'all' && !cats.includes(st.cat)) st.cat = 'all';
    const n = (k) => list.filter((a) => a.level === k).length;
    const lv = (opts && opts.levels) ? ['all', 'ok', 'low', 'out'].map((k) => `<button type="button" class="skp-chip${st.level === k ? ' on' : ''}" data-skp-level="${k}" aria-pressed="${st.level === k}">${k === 'all' ? '' : `<span class="skp-dot ${k}"></span>`}${k === 'all' ? tt('all') : tt(k)}<small>${k === 'all' ? list.length : n(k)}</small></button>`).join('') : '';
    return ((opts && opts.before) || '')
      + `<div class="skp-line"><label class="skp-find">${ic('search')}<input type="search" data-skp-find value="${esc(st.q)}" placeholder="${tt('search')}" aria-label="${tt('search')}"></label>${lv ? `<div class="skp-line">${lv}</div>` : ''}${(opts && opts.after) || ''}</div>`
      + (cats.length > 1 ? `<div class="skp-chips" data-keep-x><button type="button" class="skp-chip${st.cat === 'all' ? ' on' : ''}" data-skp-cat="all">${tt('all')}</button>${cats.map((c) => `<button type="button" class="skp-chip${st.cat === c ? ' on' : ''}" data-skp-cat="${esc(c)}">${esc(c)}</button>`).join('')}</div>` : '');
  }
  function filtered(list) {
    const q = fold(st.q);
    return list.filter((a) => (st.cat === 'all' || a.catName === st.cat) && (!q || fold(a.name + ' ' + a.supplierName + ' ' + a.catName).includes(q)));
  }
  const nothing = () => `<p class="skp-hint" style="text-align:center;margin-top:10vh;">${articles().length ? tt('none') : tt('empty')}</p>`;

  /* ---------- les onglets ---------- */
  const TABS = [['home', 'tabHome'], ['items', 'tabItems'], ['sup', 'tabSup'], ['count', 'tabCount']];
  function topTabs() {
    const n = cartN();
    return `<h2>${tt('title')}</h2><div class="skp-doors">${btn('go-loss', 'delete', tt('loss'))}${btn('go-order', 'shopping_cart', tt('order') + (n ? `</span><span class="skp-n">${n}` : ''), 'primary')}${btn('go-receive', 'local_shipping', tt('receive'), 'primary')}</div>${btn('close', 'close', '', 'ico', ` aria-label="${tt('close')}"`)}`;
  }
  const topFlow = (title) => `${btn('back', 'arrow_back', '', 'ico', ` aria-label="${tt('back')}"`)}<h2>${esc(title)}</h2>${btn('close', 'close', '', 'ico', ` aria-label="${tt('close')}"`)}`;

  function ordCard(o, act) {
    const who = [o.number, t('items', (o.lines || []).length), day(o.createdAt), o.by ? t('by') + ' ' + o.by : ''].filter(Boolean).join(' · ');
    return `<button type="button" class="skp-ord" data-skp="${act}" data-skp-order="${esc(o.id)}">${pics(o.lines, 3)}<span class="txt"><b>${esc(nameOf(o))}</b><small>${esc(who)}</small></span>${stateTag(o)}${ic('chevron_right')}</button>`;
  }
  function losses(map) {
    const I = window.KiwiInventory; let rows = [];
    try { rows = ((I && I.history && I.history()) || []).filter((r) => r && +r.qty < 0 && (r.refType === 'waste' || ['loss', 'expiry', 'gift', 'staff-meal'].includes(r.reason))); } catch (_) {}
    const why = t('why'), fromReason = { expiry: 'perime', gift: 'offert', 'staff-meal': 'repas-equipe' };
    return rows.slice(0, 20).map((r) => {
      const a = map.get(String(r.itemId)) || { name: r.itemId, unit: '', cost: 0 }, meta = r.meta || {};
      return { a, q: Math.abs(+r.qty || 0), value: Math.abs(+r.qty || 0) * (r.unitCost != null ? +r.unitCost : a.cost), why: why[meta.wasteReason] || why[fromReason[r.reason]] || why.autre, who: String(r.actor || ''), note: String(r.note || meta.note || ''), ts: r.occurredTs };
    });
  }
  function bodyHome() {
    const list = articles(), map = new Map(list.map((a) => [a.id, a]));
    if (!list.length) return nothing();
    const out = list.filter((a) => a.level === 'out'), low = list.filter((a) => a.level === 'low'), okN = list.length - out.length - low.length;
    const worth = list.reduce((sum, a) => sum + Math.max(0, a.stock) * a.cost, 0), orders = openOrders();
    const next = orders.filter((o) => o.expectedDate).sort((a, b) => String(a.expectedDate).localeCompare(String(b.expectedDate)))[0];
    const resume = [
      cartN() ? `<div class="skp-call">${ic('shopping_cart')}<span class="grow"><b>${tt('resumeOrder')}</b> · ${tt('items', cartN())}</span>${btn('empty-cart', '', tt('empties'), 'sm')}${btn('resume-order', '', tt('resume'), 'sm primary')}</div>` : '',
      recvCall(),
    ].join('');
    const seg = (n, k) => n ? `<i class="${k}" style="flex-grow:${n}"></i>` : '';
    const key = (n, k) => `<button type="button" class="skp-chip" data-skp-level="${k}"><span class="skp-dot ${k}"></span>${tt(k)}<small>${n}</small></button>`;
    const hero = `<div class="skp-two"><div class="skp-sec skp-worth"><span class="skp-hint">${tt('value')}</span><b>${esc(mad(worth))}</b><span class="skp-hint">${tt('tracked', list.length)}</span><div class="skp-health">${seg(okN, 'ok')}${seg(low.length, 'low')}${seg(out.length, 'out')}</div><div class="skp-line">${key(okN, 'ok')}${key(low.length, 'low')}${key(out.length, 'out')}</div></div>`
      + `<div class="skp-tiles"><div class="skp-sec"><span class="skp-hint">${tt('nextDeliv')}</span>${next ? `<b>${esc(day(next.expectedDate + 'T12:00:00'))}</b><span class="skp-hint">${esc(nameOf(next))}</span>` : `<b style="font-size:19px;">${tt('noDeliv')}</b>`}</div><div class="skp-sec"><span class="skp-hint">${tt('running')}</span><b>${orders.length}</b><span class="skp-hint">${orders.length ? esc([...new Set(orders.map(nameOf))].slice(0, 3).join(' · ')) : tt('noOrders')}</span></div></div></div>`;
    const running = orders.length ? `<div class="skp-sec"><h3>${tt('running')}<span class="end">${orders.length}</span></h3>${orders.slice(0, 6).map((o) => ordCard(o, 'order-sheet')).join('')}${orders.length > 6 ? `<div class="skp-acts" style="margin-top:12px;">${btn('go-orders', '', tt('see'), 'sm')}</div>` : ''}</div>` : '';
    const alerts = out.concat(low);
    const alertBox = `<div class="skp-sec"><h3>${tt('alerts')}<span class="end">${alerts.length || ''}</span></h3>${alerts.length ? alerts.map((a) => `<div class="skp-row">${pic(a, 1)}<div class="txt"><b>${esc(a.name)}</b><small>${esc([a.catName, a.supplierName].filter(Boolean).join(' · '))}</small></div>${tag(a.level, t(a.level))}<div class="lvl">${have(a)}${bar(a)}</div><div class="skp-acts">${btn('loss-item', 'delete', tt('lossShort'), 'sm', ` data-skp-item="${esc(a.id)}"`)}${st.cart[a.id] > 0 ? btn('resume-order', 'check', `${tt('inCart')} · ${esc(qty(st.cart[a.id]))}`, 'sm') : btn('add-suggest', 'shopping_cart', tt('addOrder'), 'sm primary', ` data-skp-item="${esc(a.id)}"`)}</div></div>`).join('') : `<p class="skp-hint skp-line">${ic('check_circle')}${tt('allGood')}</p>`}</div>`;
    let lots = [];
    try { lots = (window.KiwiInventoryConsumption && window.KiwiInventoryConsumption.expiring && window.KiwiInventoryConsumption.expiring({ horizonDays: 7, items: [...map.values()] })) || []; } catch (_) {}
    const dlc = lots.length ? `<div class="skp-sec"><h3>${tt('dlc')}<span class="end">${lots.length}</span></h3>${lots.slice(0, 12).map((l) => { const a = map.get(String(l.itemId)) || { name: l.name, unit: l.unit }; return `<div class="skp-row">${pic(a, 1)}<div class="txt"><b>${esc(a.name)}</b><small>${esc(qty(l.remainingQty) + ' ' + (l.unit || a.unit) + ' · ' + day(l.expiresAt))}</small></div>${tag(l.status === 'expired' ? 'out' : 'low', l.status === 'expired' ? t('expired') : t('days', Math.max(0, l.daysLeft)))}${btn('loss-item', 'delete', tt('lossShort'), 'sm', ` data-skp-item="${esc(l.itemId)}" data-skp-lot="${esc(l.lotId || '')}" data-skp-lotq="${esc(l.remainingQty)}"`)}</div>`; }).join('')}</div>` : '';
    const lost = losses(map);
    const lossBox = `<div class="skp-sec"><h3>${tt('losses')}${lost.length ? `<span class="end">${esc(mad(lost.reduce((sum, l) => sum + l.value, 0)))}</span>` : ''}</h3>${lost.length ? lost.map((l) => `<div class="skp-row">${pic(l.a, 1)}<div class="txt"><b>${esc(l.a.name)}</b><small>${esc([day(l.ts) + ' ' + new Date(l.ts).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' }), l.who, l.note].filter(Boolean).join(' · '))}</small></div>${tag('', l.why)}<span class="skp-have"><b>−${esc(qty(l.q))}</b> ${esc(units(l.a.unit, l.q))}</span><span class="skp-have">${esc(mad(l.value))}</span></div>`).join('') : `<p class="skp-hint">${tt('noLoss')}</p>`}</div>`;
    return `<div class="skp-wrap">${resume}${hero}${running}${alertBox}${dlc}${lossBox}</div>`;
  }
  function bodyItems() {
    const rank = { out: 0, low: 1, ok: 2 };
    const list = filtered(articles()).filter((a) => st.level === 'all' || a.level === st.level).sort((a, b) => rank[a.level] - rank[b.level]);
    return list.length ? `<div class="skp-grid">${list.map((a) => `<button type="button" class="skp-card" data-skp="item-sheet" data-skp-item="${esc(a.id)}"><span class="skp-pic">${pic(a)}</span><span class="skp-name">${esc(a.name)}</span>${have(a)}${bar(a)}<span>${tag(a.level, t(a.level))}</span></button>`).join('')}</div>` : nothing();
  }
  function bodySup() {
    const list = suppliersAll().sort((a, b) => a.name.localeCompare(b.name, 'fr'));
    const fact = (k, v) => v ? `<div>${tt(k)}<b>${esc(v)}</b></div>` : '';
    return list.length ? `<div class="skp-wrap"><p class="skp-hint">${tt('supNote')}</p><div class="skp-sups">${list.map((x) => {
      const ok = K && K.waDigits(x.phone);
      return `<div class="skp-sec skp-sup"><h3>${ic('local_shipping')}<span>${esc(x.name)}</span>${x.cat ? `<span class="end">${esc(x.cat)}</span>` : ''}</h3>${x.phone ? `<span class="tel">${esc(x.phone)}</span>` : `<span class="skp-hint">${tt('noPhone')}</span>`}${ok ? `<div class="skp-acts"><a class="skp-btn sm wide" href="tel:${esc(x.phone.replace(/[^+\d]/g, ''))}">${ic('call')}<span>${tt('call')}</span></a>${btn('sup-wa', 'chat', 'WhatsApp', 'sm wide', ` data-skp-phone="${esc(x.phone)}"`)}</div>` : ''}${x.place || x.days || x.terms || x.email ? `<div class="skp-facts">${fact('place', x.place)}${fact('delivDays', x.days)}${fact('terms', x.terms)}${x.email ? `<div>E-mail<b>${esc(x.email)}</b></div>` : ''}</div>` : ''}${x.items.length ? `<div>${pics(x.items, 6)}<span class="skp-hint">${tt('supplies')} : ${esc(x.items.slice(0, 5).map((a) => a.name).join(', '))}${x.items.length > 5 ? ' +' + (x.items.length - 5) : ''}</span></div>` : ''}</div>`;
    }).join('')}</div></div>` : `<p class="skp-hint" style="text-align:center;margin-top:10vh;">${tt('noSup')}</p>`;
  }

  /* ---------- commander ---------- */
  function pickGrid(scope, hint) {
    const list = filtered(articles());
    return list.length ? `${hint ? `<p class="skp-hint" style="margin-bottom:14px;">${esc(hint)}</p>` : ''}<div class="skp-grid">${list.map((a) => `<div class="skp-card${readQ(scope, a.id) > 0 ? ' on' : ''}" data-skp-card="${esc(scope + '|' + a.id)}"><button type="button" class="skp-pic" data-skp="more" data-skp-for="${esc(scope + '|' + a.id)}" aria-label="${esc(a.name)} +">${pic(a)}</button><div class="skp-name">${esc(a.name)}</div><div class="skp-have"><span class="skp-dot ${a.level}" style="display:inline-block;margin-inline-end:6px;"></span>${tt('left')} ${esc(qty(a.stock))} ${esc(units(a.unit, a.stock))}</div><div class="skp-unit">${esc(a.packText)}</div>${stepper(scope, a.id, a.name)}</div>`).join('')}</div>` : nothing();
  }
  function buildGroups() {
    const map = byIdMap(), groups = new Map(), prev = st.groups;
    filled(st.cart).forEach((id) => {
      const a = map.get(id); if (!a) return; const key = a.supplierName || '';
      if (!groups.has(key)) groups.set(key, { key, lines: [] });
      groups.get(key).lines.push(a);
    });
    /* on garde les choix déjà faits (fournisseur changé, date, note) */
    st.groups = [...groups.values()].map((g) => { const old = prev.find((p) => p.key === g.key) || {}; return { key: g.key, supplier: old.supplier == null ? g.key : old.supplier, expected: old.expected || '', note: old.note || '', lines: g.lines }; });
  }
  function bodyReview() {
    const sups = suppliersAll().map((x) => x.name);
    return `<div class="skp-wrap narrow">${st.groups.map((g, i) => {
      const names = g.supplier && !sups.includes(g.supplier) ? sups.concat(g.supplier) : sups;
      return `<div class="skp-sec"><label class="skp-field"><span class="skp-line">${ic('local_shipping')}${tt('supplier')}</span><select data-skp-g="supplier" data-i="${i}"><option value="">${tt('noSupplier')}</option>${names.map((n) => `<option value="${esc(n)}"${n === g.supplier ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label>${g.lines.map((a) => `<div class="skp-row">${pic(a, 1)}<div class="txt"><b>${esc(a.name)}</b><small>${esc(a.packText)}</small></div>${stepper('cart', a.id, a.name)}</div>`).join('')}<div class="skp-fields"><label class="skp-field">${tt('deliver')}<input type="date" data-skp-g="expected" data-i="${i}" min="${esc(todayIso())}" value="${esc(g.expected)}"></label><label class="skp-field">${tt('note')}<input type="text" maxlength="300" data-skp-g="note" data-i="${i}" value="${esc(g.note)}"></label></div></div>`;
    }).join('')}</div>`;
  }
  /* Les trois façons d'envoyer. Sans numéro connu, le patron est le bouton principal : il reçoit
     le bon dans son tableau de bord et s'occupe du fournisseur. */
  function sendActions(o) {
    const sup = supplierOf(o), ok = !!(K && K.waDigits(sup.phone)), id = ` data-skp-order="${esc(o.id)}"`, gone = orderState(o) !== 'draft';
    const wa = ok ? btn('send-wa', 'chat', tt('wa'), gone ? 'wide' : 'big wide primary', id) : '';
    const owner = o.status === 'draft' && !o.toOwnerAt ? btn('send-owner', 'person', tt('toOwner'), ok ? 'wide' : 'big wide primary', id) : '';
    const ask = st.phoneFor === o.id ? `<div class="skp-fields" style="margin:0;align-items:flex-end;"><label class="skp-field">${tt('phone')}<input type="tel" inputmode="tel" data-skp-tel placeholder="06 12 34 56 78"></label>${btn('save-phone', 'check', tt('phoneSave'), 'primary', id)}</div>` : '';
    return `${ok ? `<p class="skp-hint">${esc(sup.name)} · <span dir="ltr">${esc(sup.phone)}</span></p>` : ''}<div class="skp-acts">${wa}${owner}</div>${owner ? `<p class="skp-hint">${tt('toOwnerSub')}</p>` : ''}<div class="skp-acts">${btn('send-pdf', 'description', tt('pdf'), 'sm', id)}${!ok && sup.name && st.phoneFor !== o.id ? btn('ask-phone', 'chat', tt('addPhone'), 'sm', id) : ''}</div>${ask}`;
  }
  const lineText = (o) => (o.lines || []).map((l) => `${l.name} : ${qty(l.qty)} ${units(l.packText || l.unit || '', l.qty)}`).join(' · ');
  function bodySend() {
    return `<div class="skp-wrap narrow">${st.saved.map(orderById).filter((o) => o && o.status !== 'cancelled').map((o) => `<div class="skp-sec" style="display:flex;flex-direction:column;gap:12px;"><h3 style="margin:0;">${esc(nameOf(o))}<span class="end">${esc(o.number)}</span>${stateTag(o)}</h3>${pics(o.lines, 8)}<p class="skp-hint">${esc(lineText(o))}</p>${sendActions(o)}</div>`).join('')}</div>`;
  }
  const bodyOrders = () => { const list = openOrders(); return `<div class="skp-wrap narrow">${list.length ? list.map((o) => ordCard(o, 'order-sheet')).join('') : `<p class="skp-hint">${tt('noOrders')}</p>`}</div>`; };

  /* ---------- recevoir ---------- */
  const recvCall = () => st.recv ? `<div class="skp-call">${ic('local_shipping')}<span class="grow"><b>${tt('resumeRecv')}</b> · ${tt('items', st.recv.rows.length)}</span>${btn('drop-recv', '', tt('clear'), 'sm')}${btn('resume-recv', '', tt('resume'), 'sm primary')}</div>` : '';
  function bodyRecvHome() {
    const list = openOrders();
    return `<div class="skp-wrap narrow">${recvCall()}<h3 class="skp-h3" style="margin:0;">${tt('orders')}</h3>${list.length ? list.map((o) => ordCard(o, 'recv-order')).join('') : `<p class="skp-hint">${tt('noOrders')}</p>`}<button type="button" class="skp-ord" data-skp="recv-free">${ic('inventory_2', 40)}<span class="txt"><b>${tt('noOrder')}</b><small>${tt('noOrderSub')}</small></span>${ic('chevron_right')}</button></div>`;
  }
  function bodyRecv() {
    const r = st.recv, sups = suppliersAll();
    return `<div class="skp-wrap narrow"><div class="skp-sec">${r.orderId ? `<p class="skp-hint">${tt('checkQty')}</p>` : ''}${r.rows.map((x, i) => `<div class="skp-row">${pic(x, 1)}<div class="txt"><b>${esc(x.name)}</b><small>${x.ordered != null ? tt('ordered') + ' ' + esc(qty(x.ordered)) + ' · ' : ''}${esc(x.packText)}</small></div><label class="skp-dlc">${tt('useBy')}<input type="date" data-skp-dlc="${i}" value="${esc(x.dlc || '')}" aria-label="${tt('useBy')} ${esc(x.name)}"></label>${stepper('recv', i, x.name)}</div>`).join('')}<div class="skp-fields">${r.orderId ? '' : `<label class="skp-field">${tt('supplier')}<select data-skp-r="supplier"><option value="">${tt('noSupplier')}</option>${sups.map((x) => `<option${x.name === r.supplier ? ' selected' : ''} value="${esc(x.name)}">${esc(x.name)}</option>`).join('')}</select></label>`}<label class="skp-field">${tt('date')}<input type="date" data-skp-r="date" value="${esc(r.date)}" max="${esc(todayIso())}"></label></div></div></div>`;
  }
  const priceUp = (x) => x.last > 0 && num(x.price) > x.last * 1.2;
  /* Les prix, l'un après l'autre : le dernier prix est proposé, jamais recopié en silence. Chaque
     article demande une réponse (même prix, nouveau prix, je ne sais pas) avant de valider, parce que
     ce prix devient le coût de l'article et celui des plats. x.ok : '', same, new, unknown. */
  const arrived = () => st.recv.rows.map((x, i) => ({ x, i })).filter((o) => o.x.q > 0);
  const recvSum = () => arrived().reduce((sum, o) => sum + o.x.q * num(o.x.price), 0);
  const perUnit = (x) => x.factor !== 1 && num(x.price) > 0 ? `${mad(num(x.price) / x.factor)} ${t('per')} ${x.unit}` : '';
  function shift(x, price) {
    if (!(x.last > 0) || !(price > 0) || round(price, 2) === round(x.last, 2)) return '';
    const pct = Math.round((price - x.last) / x.last * 100), up = price > x.last;
    return `<span class="skp-shift ${up ? 'up' : 'down'}">${ic(up ? 'trending_up' : 'trending_down', 20)}${up ? '+' : '−'}${Math.abs(pct)} %</span>`;
  }
  function bodyPrices() {
    return `<p class="skp-hint" style="margin-bottom:14px;">${tt('pricesHint')}</p><div class="skp-grid prices">${arrived().map(({ x, i }) => {
      const at = ` data-skp-i="${i}"`, known = num(x.price) > 0, now = known ? `<span class="skp-cash"><b>${esc(mad(num(x.price)))}</b><small>${tt('per')} ${esc(x.purchaseUnit)}</small></span>${perUnit(x) ? `<small class="skp-unit">${esc(perUnit(x))}</small>` : ''}` : `<span class="skp-cash"><b class="none">${tt('noPrice')}</b></span>`;
      const said = x.ok === 'same' ? `<span class="skp-said">${ic('check', 22)}${tt('samePrice')}</span>` : x.ok === 'new' ? `<span class="skp-said">${ic('check', 22)}${tt('newPrice')}</span>${x.last > 0 ? `<small class="skp-unit">${tt('before')} ${esc(mad(x.last))} ${shift(x, num(x.price))}</small>` : ''}` : x.ok === 'unknown' ? `<span class="skp-said ask">${ic('warning', 22)}${tt('unknownP')}</span>` : '';
      return `<div class="skp-card${x.ok ? ' on' : ''}"><span class="skp-pic">${pic(x)}</span><div class="skp-name">${esc(x.name)}</div><div class="skp-have">${esc(qty(x.q))} ${esc(units(x.packText, x.q))}</div>${now}${said}<div class="skp-answer">${!x.ok && known ? btn('price-same', 'check', tt('samePrice'), 'primary', at) : ''}${btn('price-edit', 'edit', known ? tt('changeP') : tt('setPrice'), known || x.ok ? '' : 'primary', at)}</div></div>`;
    }).join('')}</div>`;
  }
  const typed = (sh, x) => round(num(sh.v) * (sh.by === 'unit' ? x.factor : 1), 4);
  /* Un prix très loin du dernier se confirme une seconde fois : 9 tapé pour 90. */
  const farOff = (x, price) => x.last > 0 && price > 0 ? (price > x.last * 2.5 ? 'farMore' : price < x.last * 0.4 ? 'farLess' : '') : '';
  function cashHtml(sh, x) {
    const price = typed(sh, x), far = sh.sure ? farOff(x, price) : '';
    return `<div class="skp-cashbox"><b${sh.v ? '' : ' class="none"'}>${esc(sh.v || '0')}</b> MAD <small>${tt('per')} ${esc(sh.by === 'unit' ? x.unit : x.purchaseUnit)}</small></div>`
      + `<div class="skp-line skp-hint skp-cmp">${x.last > 0 ? `<span>${tt('before')} ${esc(mad(sh.by === 'unit' ? x.last / x.factor : x.last))}</span>${shift(x, price)}` : ''}${price > 0 ? `<span>${tt('total')} <b>${esc(mad(price * x.q))}</b></span>` : ''}</div>${far ? `<div class="skp-call warn">${ic('warning')}<span class="grow">${tt(far)}</span></div>` : ''}`
      + `<button type="button" class="skp-btn primary big" data-skp="price-ok"${price > 0 ? '' : ' disabled'}>${ic('check')}<span>${far ? tt('yesPrice', mad(num(sh.v)) + ' ' + t('per') + ' ' + (sh.by === 'unit' ? x.unit : x.purchaseUnit)) : tt('okPrice')}</span></button>`;
  }
  function priceSheet(sh) {
    const x = st.recv && st.recv.rows[sh.i]; if (!x) return '';
    const chip = (by, label) => `<button type="button" class="skp-chip${sh.by === by ? ' on' : ''}" data-skp-by="${by}" aria-pressed="${sh.by === by}">${tt('per')} ${esc(label)}</button>`;
    return `<div class="skp-pay"><div class="skp-paycol"><div class="skp-lead">${pic(x)}<div class="grow"><h3>${esc(x.name)}</h3><p class="skp-hint">${esc(qty(x.q))} ${esc(units(x.packText, x.q))}</p></div></div>${x.factor !== 1 ? `<div class="skp-why">${chip('pack', x.purchaseUnit)}${chip('unit', x.unit)}</div>` : ''}<div class="skp-paycol" data-skp-cash>${cashHtml(sh, x)}</div>${btn('price-unknown', '', tt('dontKnow'), 'quiet')}</div>`
      + `<div class="skp-pad" dir="ltr">${['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0', 'del'].map((k) => `<button type="button" data-skp-key="${k}"${k === 'del' ? ` aria-label="${tt('clear')}"` : ''}>${k === 'del' ? ic('backspace', 30) : k}</button>`).join('')}</div></div>`;
  }
  function paintPrice() {
    const sh = st.sheet, x = sh && sh.kind === 'price' && st.recv && st.recv.rows[sh.i], el = x && parts.sheet.querySelector('[data-skp-cash]'); if (!el) return;
    el.innerHTML = cashHtml(sh, x);
    parts.sheet.querySelectorAll('[data-skp-by]').forEach((b) => { const on = b.getAttribute('data-skp-by') === sh.by; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
    last.sheet = sheetHtml();
  }
  function pressKey(k) {
    const sh = st.sheet; if (!sh || sh.kind !== 'price') return;
    if (k === 'del') sh.v = sh.v.slice(0, -1);
    else if (k === ',') { if (!sh.v.includes(',')) sh.v = (sh.v || '0') + ','; }
    else if (!/,\d\d$/.test(sh.v) && sh.v.replace(/\D/g, '').length < 8) sh.v = (sh.v === '0' ? '' : sh.v) + k;
    sh.sure = false; paintPrice();
  }
  function answerPrice(i, ok, price) { const x = st.recv && st.recv.rows[i]; if (!x) return; x.ok = ok; if (price != null) x.price = price; st.sheet = null; saveDraft(); render(); }
  function bodyDone() {
    const r = st.result || { kind: 'recv', n: 0, alerts: [] };
    if (r.kind === 'count') return `<div class="skp-done">${ic('check', 84)}<h3>${tt('countDone')}</h3><p class="skp-hint">${tt('countDoneSub')}</p>${btn('home', '', tt('done'), 'primary big')}</div>`;
    return `<div class="skp-done">${ic('check', 84)}<h3>${tt('recvDone')}</h3><p class="skp-hint">${tt('stockUp', r.n)}</p>${r.fresh ? `<p class="skp-hint">${tt('costUp')}</p>` : ''}${r.alerts.length ? `<div class="skp-call warn" style="text-align:start;width:100%;"><div class="grow"><b class="skp-line">${ic('warning')}${tt('priceUp')}</b>${r.alerts.map((a) => `<div style="margin-top:6px;">${esc(a.name)} : ${esc(mad(a.prev))} → <b>${esc(mad(a.price))}</b> (+${Math.round(a.pct)} %)</div>`).join('')}<p class="skp-hint" style="margin-top:8px;">${tt('priceUpSub')}</p></div></div>` : ''}${btn('home', '', tt('done'), 'primary big')}</div>`;
  }

  /* ---------- perte ---------- */
  function bodyLoss() {
    const list = filtered(articles());
    return list.length ? `<p class="skp-hint" style="margin-bottom:14px;">${tt('lossPick')}</p><div class="skp-grid">${list.map((a) => `<button type="button" class="skp-card" data-skp="loss-item" data-skp-item="${esc(a.id)}"><span class="skp-pic">${pic(a)}</span><span class="skp-name">${esc(a.name)}</span><span class="skp-have">${tt('left')} ${esc(qty(a.stock))} ${esc(units(a.unit, a.stock))}</span></button>`).join('')}</div>` : nothing();
  }

  /* ---------- inventaire ---------- */
  function countSession() {
    const C = window.KiwiPosInventoryCount;
    if (!st.count && C && C.session && stock()) st.count = C.session({ engine: 'ledger', rows: articles().map((a) => ({ id: a.id, name: a.name, unit: a.unit, cat: a.cat, cost: a.cost, stock: a.stock, supplier: a.supplierName })) });
    return st.count;
  }
  const countRow = (id) => { const c = countSession(); return c ? c.items.find((x) => x.itemId === id) : null; };
  const countTools = () => {
    const c = countSession(), done = c ? c.items.filter((x) => x.counted).length : 0, all = c ? c.items.length : 0;
    return tools({ after: `<div class="skp-line">${[['all', t('all'), all], ['todo', t('toCount'), all - done], ['done', t('counted'), done]].map(([k, l, n]) => `<button type="button" class="skp-chip${st.countView === k ? ' on' : ''}" data-skp-cview="${k}">${esc(l)}<small>${n}</small></button>`).join('')}</div>` });
  };
  function bodyCount() {
    const c = countSession(); if (!c) return `<p class="skp-hint">${tt('offline')}</p>`;
    const seen = new Map(c.items.map((x) => [x.itemId, x]));
    const list = filtered(articles()).filter((a) => seen.has(a.id) && (st.countView === 'all' || (st.countView === 'done') === !!seen.get(a.id).counted));
    return `<p class="skp-hint" style="margin-bottom:14px;">${tt('countHint')}</p>${list.length ? `<div class="skp-grid">${list.map((a) => `<div class="skp-card${seen.get(a.id).counted ? ' on' : ''}" data-skp-card="${esc('count|' + a.id)}"><button type="button" class="skp-pic" data-skp="more" data-skp-for="${esc('count|' + a.id)}" aria-label="${esc(a.name)} +">${pic(a)}</button><div class="skp-name">${esc(a.name)}</div><div class="skp-unit">${esc(a.unit)}</div>${stepper('count', a.id, a.name)}</div>`).join('')}</div>` : nothing()}`;
  }
  function bodyCountReview() {
    const c = countSession(), map = byIdMap(), rows = c.items.filter((x) => x.counted), gaps = rows.filter((x) => c.hasGap(x));
    return `<div class="skp-wrap narrow">${st.countErr ? `<div class="skp-call warn">${ic('warning')}<span class="grow">${esc(st.countErr)}</span></div>` : ''}<div class="skp-sec"><h3>${tt('countOf', rows.length, c.items.length)}<span class="end">${tt('countGaps', gaps.length)}</span></h3>${gaps.concat(rows.filter((x) => !c.hasGap(x))).map((x) => { const a = map.get(x.itemId) || { name: x.productName }; return `<div class="skp-row">${pic(a, 1)}<div class="txt"><b>${esc(a.name)}</b><small>${c.hasGap(x) ? tt('gap') : tt('same')}</small></div><span class="skp-have"><b>${esc(qty(x.countedQty))}</b> ${esc(units(x.unit, x.countedQty))}</span>${c.hasGap(x) ? `<label class="skp-field" style="flex:0 1 220px;"><select data-skp-why="${esc(x.itemId)}" aria-label="${tt('whyGap')}"><option value="">${tt('whyGap')}</option>${c.reasons.map(([code, label]) => `<option value="${esc(code)}"${x.reason === code ? ' selected' : ''}>${esc(label)}</option>`).join('')}</select></label>` : ''}</div>`; }).join('')}</div></div>`;
  }

  /* ---------- feuilles ---------- */
  function sheetHtml() {
    const sh = st.sheet; if (!sh) return '';
    const x = btn('sheet-close', 'close', '', 'ico x', ` aria-label="${tt('close')}"`), box = (inner) => `<div class="skp-box" role="dialog" aria-modal="true">${x}${inner}</div>`;
    if (sh.kind === 'confirm') return box(`<h3>${esc(sh.title)}</h3>${sh.text ? `<p class="skp-hint">${esc(sh.text)}</p>` : ''}<div class="skp-acts">${btn('sheet-close', '', esc(sh.no || t('back')), 'wide')}${btn('sheet-yes', '', esc(sh.yes), 'wide primary')}</div>`);
    if (sh.kind === 'order') {
      const o = orderById(sh.id); if (!o) return '';
      const id = ` data-skp-order="${esc(o.id)}"`;
      return box(`<h3>${esc(nameOf(o))}</h3><div class="skp-line">${stateTag(o)}<span class="skp-hint">${esc([o.number, day(o.createdAt), o.by ? t('by') + ' ' + o.by : ''].filter(Boolean).join(' · '))}</span></div><div>${(o.lines || []).map((l) => `<div class="skp-row" style="padding:8px 0;">${pic(l, 1)}<div class="txt"><b>${esc(l.name)}</b><small>${esc(l.packText || l.unit || '')}</small></div><span class="skp-have"><b>${esc(qty(l.qty))}</b>${+l.receivedQty > 0 ? ` · ${tt('got')} ${esc(qty(l.receivedQty))}` : ''}</span></div>`).join('')}</div>${o.note ? `<p class="skp-hint">${esc(o.note)}</p>` : ''}<div class="skp-acts">${btn('recv-order', 'local_shipping', tt('receive'), 'big wide' + (o.status === 'draft' && !o.toOwnerAt ? '' : ' primary'), id)}</div>${o.status === 'partial' ? '' : sendActions(o)}<div class="skp-acts">${o.status === 'draft' ? btn('order-edit', 'edit', tt('edit'), 'sm', id) : ''}${o.status === 'partial' ? btn('order-close', 'check', tt('closeRest'), 'sm', id) : btn('order-cancel', 'delete', tt('cancel'), 'sm bad', id)}</div>`);
    }
    if (sh.kind === 'price') { const inner = priceSheet(sh); return inner && box(inner).replace('skp-box', 'skp-box pay'); }
    const a = byIdMap().get(sh.id); if (!a) return '';
    const lead = `<div class="skp-lead">${pic(a)}<div class="grow"><h3>${esc(a.name)}</h3><div style="margin:8px 0 4px;">${have(a)}</div>${bar(a)}</div></div>`;
    if (sh.kind === 'loss') return box(`${lead}<b>${tt('lossHow')} (${esc(a.unit)})</b>${stepper('loss', a.id, a.name)}<b>${tt('lossWhy')}</b><div class="skp-why">${Object.keys(WHY).map((k) => `<button type="button" class="skp-chip${sh.why === k ? ' on' : ''}" data-skp-lwhy="${k}" aria-pressed="${sh.why === k}">${esc(t('why')[k])}</button>`).join('')}</div><label class="skp-field">${tt('lossNote')}<input type="text" maxlength="200" data-skp-lnote value="${esc(sh.note || '')}"></label><p class="skp-hint" data-skp-over style="color:var(--skp-low-ink);font-weight:600;"${sh.q > a.stock ? '' : ' hidden'}>${tt('lossOver', qty(a.stock) + ' ' + a.unit)}</p><div class="skp-acts"><button type="button" class="skp-btn primary big wide" data-skp="loss-save"${sh.q > 0 && sh.why ? '' : ' disabled'}>${ic('check')}<span>${sh.q > a.stock ? tt('lossAnyway') : tt('lossSave')}</span></button></div>`);
    const fact = (k, v) => v ? `<div>${tt(k)}<b>${esc(v)}</b></div>` : '';
    return box(`${lead}<div class="skp-facts">${fact('min', a.reorder > 0 ? qty(a.reorder) + ' ' + a.unit : '')}${fact('target', a.par > 0 ? qty(a.par) + ' ' + a.unit : '')}${fact('supplier', a.supplierName)}${fact('lastPrice', a.lastPrice > 0 ? mad(a.lastPrice) + ' ' + t('per') + ' ' + a.purchaseUnit : '')}</div><b>${tt('order')} · ${esc(a.packText)}</b>${stepper('cart', a.id, a.name)}<div class="skp-acts">${btn('loss-item', 'delete', tt('loss'), 'wide', ` data-skp-item="${esc(a.id)}"`)}${btn('resume-order', 'shopping_cart', tt('seeOrder'), 'wide primary', cartN() ? '' : ' disabled')}</div>`);
  }
  const WHY = { perime: 'expiry', casse: 'loss', avarie: 'loss', offert: 'gift', 'repas-equipe': 'staff-meal', autre: 'loss' };

  /* ---------- pied de page ---------- */
  function foot() {
    const grow = (text) => `<span class="grow skp-hint">${text}</span>`, n = cartN();
    if (st.step === 'pick') return grow(n ? tt('items', n) : tt('pickSome')) + (n && !st.editId ? btn('empty-cart', 'delete', tt('empties')) : '') + btn('to-review', 'chevron_right', tt('seeOrder'), 'primary big', n ? '' : ' disabled');
    if (st.step === 'review') return grow(tt('items', n)) + btn('back', 'add', tt('addMore')) + btn('save-orders', 'check', st.editId ? tt('saveEdit') : tt('save'), 'primary big', n ? '' : ' disabled');
    if (st.step === 'send') { const left = st.saved.map(orderById).filter((o) => o && orderState(o) === 'draft').length; return left > 1 ? grow('') + btn('home', '', tt('later'), 'big') + btn('all-owner', 'person', tt('allOwner'), 'primary big') : grow('') + btn('home', left ? '' : 'done_all', left ? tt('later') : tt('done'), left ? 'big' : 'primary big'); }
    if (st.step === 'free') { const f = filled(st.free).length; return grow(f ? tt('items', f) : tt('pickSome')) + btn('free-next', 'chevron_right', tt('next'), 'primary big', f ? '' : ' disabled'); }
    if (st.step === 'recv') { const r = arrived().length; return grow(tt('items', r)) + btn('to-prices', 'chevron_right', tt('toPrices'), 'primary big', r ? '' : ' disabled'); }
    if (st.step === 'recv-price') { const r = arrived(), ok = r.filter((o) => o.x.ok).length; return grow(`${tt('pricesOf', ok, r.length)} · ${tt('total')} ${esc(mad(recvSum()))}`) + btn('recv-ok', 'check', tt('validate'), 'primary big', r.length && ok === r.length ? '' : ' disabled'); }
    if (st.step === 'count-review') return grow('') + btn('back', '', tt('countBack'), 'big') + btn('count-send', 'send', st.busy ? tt('sending') : tt('countSend'), 'primary big', st.busy ? ' disabled' : '');
    if (!st.step && st.tab === 'count' && countSession()) { const c = countSession(), d = c.items.filter((x) => x.counted).length; return grow(tt('countOf', d, c.items.length)) + (d ? btn('count-restart', '', tt('restart')) : '') + btn('count-review', 'check', tt('countReview'), 'primary big', d ? '' : ' disabled'); }
    return '';
  }

  /* ---------- rendu ---------- */
  function view() {
    const editing = st.editId && orderById(st.editId);
    switch (st.step) {
      case 'pick': { const u = unsentOrders().length; return { top: topFlow(editing ? `${t('editing')} ${editing.number}` : t('order')), tools: tools({ before: u && !editing ? `<div class="skp-call warn" style="padding:8px 14px;"><span class="grow"><b>${tt('unsent', u)}</b></span>${btn('go-orders', '', tt('see'), 'sm')}</div>` : '' }), body: pickGrid('cart') }; }
      case 'review': return { top: topFlow(editing ? `${t('editing')} ${editing.number}` : t('review')), body: bodyReview() };
      case 'send': return { top: topFlow(t('sendTitle')), body: bodySend() };
      case 'orders': return { top: topFlow(t('orders')), body: bodyOrders() };
      case 'recv-home': return { top: topFlow(t('receive')), body: bodyRecvHome() };
      case 'free': return { top: topFlow(t('noOrder')), tools: tools(), body: pickGrid('free') };
      case 'recv-price': return { top: topFlow(t('prices')), body: bodyPrices() };
      case 'recv': { const o = st.recv.orderId && orderById(st.recv.orderId); return { top: topFlow(o ? `${nameOf(o)} · ${o.number}` : t('noOrder')), body: bodyRecv() }; }
      case 'loss': return { top: topFlow(t('loss')), tools: tools(), body: bodyLoss() };
      case 'count-review': return { top: topFlow(t('countTitle')), body: bodyCountReview() };
      case 'done': return { top: topFlow(t('title')), body: bodyDone() };
    }
    return { top: topTabs(), tabs: true, tools: st.tab === 'items' ? tools({ levels: true }) : st.tab === 'count' ? countTools() : '', body: st.tab === 'items' ? bodyItems() : st.tab === 'sup' ? bodySup() : st.tab === 'count' ? bodyCount() : bodyHome() };
  }
  function put(name, html) {
    if (last[name] === html) return;
    last[name] = html; const el = parts[name], row = el.querySelector('[data-keep-x]'), x = row ? row.scrollLeft : 0;
    el.innerHTML = html;
    const now = el.querySelector('[data-keep-x]'); if (now) now.scrollLeft = x;
  }
  /* La barre d'onglets reste en place : la lentille glisse d'un onglet à l'autre. */
  function putTabs(on) {
    const el = parts.nav, want = on ? lang() : '';
    if (last.nav !== want) { last.nav = want; el.innerHTML = on ? `<div class="skp-tabs" role="tablist" data-lens-demo>${TABS.map(([k, l]) => `<button type="button" class="skp-tab${st.tab === k ? ' on' : ''}" role="tab" data-lens-item data-skp-tab="${k}" aria-selected="${st.tab === k}">${tt(l)}</button>`).join('')}</div>` : ''; }
    el.querySelectorAll('[data-skp-tab]').forEach((b) => { const me = b.getAttribute('data-skp-tab') === st.tab; if (b.classList.contains('on') !== me) { b.classList.toggle('on', me); b.setAttribute('aria-selected', String(me)); } });
  }
  function render() {
    if (!root) return;
    if (st.step === 'review') buildGroups();
    if ((st.step === 'recv' || st.step === 'recv-price') && !st.recv) st.step = 'recv-home';
    const v = view(), where = (st.step || 'tab:' + st.tab), same = last.where === where, y = parts.body.scrollTop;
    last.where = where;
    put('top', v.top); putTabs(!!v.tabs); put('tools', v.tools || ''); put('body', v.body); put('foot', foot()); put('sheet', sheetHtml());
    parts.body.scrollTop = same ? y : 0;
  }
  /* Une mise à jour venue d'ailleurs ne redessine rien sous un doigt qui écrit. */
  function softRender() {
    const el = document.activeElement;
    if (!root || !root.classList.contains('is-open') || (el && root.contains(el) && /^(INPUT|SELECT)$/.test(el.tagName))) return;
    render();
  }

  /* ---------- quantités ---------- */
  function readQ(scope, id) {
    if (scope === 'cart') return st.cart[id] || 0;
    if (scope === 'free') return st.free[id] || 0;
    if (scope === 'recv') return st.recv.rows[+id] ? st.recv.rows[+id].q : 0;
    if (scope === 'loss') return (st.sheet && st.sheet.q) || 0;
    const row = countRow(id); return row && row.counted ? row.countedQty : null;
  }
  function writeQ(scope, id, value) {
    const v = value == null ? null : Math.min(999999, Math.max(0, round(value)));
    if (scope === 'cart' || scope === 'free') { if (v > 0) st[scope][id] = v; else delete st[scope][id]; saveDraft(); }
    else if (scope === 'recv') { if (st.recv.rows[+id]) st.recv.rows[+id].q = v || 0; saveDraft(); }
    else if (scope === 'loss') { if (st.sheet) st.sheet.q = v || 0; }
    else { const row = countRow(id); if (row) { row.counted = v != null; row.countedQty = v || 0; if (v == null) row.reason = ''; st.count.save(); } }
    paintQ(scope, id);
  }
  function paintQ(scope, id) {
    const key = scope + '|' + id, v = readQ(scope, id);
    root.querySelectorAll('[data-skp-q]').forEach((el) => { if (el.getAttribute('data-skp-q') !== key) return; if (el !== document.activeElement) el.value = v == null ? '' : qty(v); el.classList.toggle('long', el.value.length > 3); });
    root.querySelectorAll('[data-skp-card]').forEach((el) => { if (el.getAttribute('data-skp-card') === key) el.classList.toggle('on', scope === 'count' ? v != null : v > 0); });
    put('foot', foot());
    if (scope === 'count') put('tools', countTools());
    if (scope === 'cart' && parts.sheet.querySelector('[data-skp="resume-order"]')) parts.sheet.querySelector('[data-skp="resume-order"]').disabled = !cartN();
    if (scope === 'loss') paintLoss();
    /* Les morceaux peints à la main ne correspondent plus au dernier texte posé. */
    last.body = last.body && last.body + ' '; if (st.sheet) last.sheet = last.sheet + ' ';
  }
  function paintLoss() {
    const sh = st.sheet, a = sh && byIdMap().get(sh.id); if (!a) return;
    const over = parts.sheet.querySelector('[data-skp-over]'), go = parts.sheet.querySelector('[data-skp="loss-save"]');
    if (over) over.hidden = !(sh.q > a.stock);
    if (go) { go.disabled = !(sh.q > 0 && sh.why); go.querySelector('span').textContent = sh.q > a.stock ? t('lossAnyway') : t('lossSave'); }
    parts.sheet.querySelectorAll('[data-skp-lwhy]').forEach((b) => { const on = b.getAttribute('data-skp-lwhy') === sh.why; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
  }
  function bump(key, dir) {
    const at = key.indexOf('|'), scope = key.slice(0, at), id = key.slice(at + 1), now = readQ(scope, id);
    if (document.activeElement && document.activeElement.getAttribute && document.activeElement.getAttribute('data-skp-q') === key) document.activeElement.blur();
    writeQ(scope, id, Math.max(0, (now || 0) + dir));
  }

  /* ---------- commandes ---------- */
  function saveOrders() {
    const P = proc(); if (!P || !P.store) { toast(t('offline')); return; }
    const who = cashier(), editing = st.editId ? orderById(st.editId) : null, saved = [];
    const groups = st.groups.map((g) => ({ g, lines: g.lines.filter((a) => st.cart[a.id] > 0).map((a) => {
      const old = editing && (editing.lines || []).find((l) => l.itemId === a.id);
      return { itemId: a.id, name: a.name, qty: round(st.cart[a.id]), unit: a.purchaseUnit, packText: a.packText, factor: a.factor, stockUnit: a.unit, unitCost: round(a.lastPrice, 4), photo: a.photo || '', receivedQty: (old && +old.receivedQty) || 0 };
    }) })).filter((x) => x.lines.length);
    if (!groups.length) return;
    /* La commande corrigée garde son numéro ; un article passé chez un autre fournisseur part
       dans une nouvelle commande. */
    const first = editing ? (groups.find((x) => fold(x.g.supplier) === fold(supplierOf(editing).name)) || groups[0]) : null;
    groups.forEach((x) => {
      const sup = x.g.supplier ? (supplierByName(x.g.supplier) || { name: x.g.supplier }) : null, supplierId = sup ? ensureSupplier(sup) : '';
      const common = { supplierId, expectedDate: String(x.g.expected || ''), note: String(x.g.note || '').slice(0, 300), lines: x.lines };
      if (x === first) { const row = patchOrder(editing.id, (o) => Object.assign(o, common, { editedBy: who.name, editedAt: Date.now() })); if (row) saved.push(row.id); return; }
      P.store.update((d) => {
        d.seq = (+d.seq || 0) + 1; const now = Date.now();
        const row = Object.assign({ id: 'po-' + now.toString(36) + '-' + String(d.seq).padStart(3, '0'), number: 'BC-' + String(d.seq).padStart(5, '0'), status: 'draft', currency: 'MAD', origin: 'caisse', by: who.name, byId: who.id, createdAt: now, updatedAt: now }, common);
        if (!Array.isArray(d.orders)) d.orders = [];
        d.orders.unshift(row); saved.push(row.id); return d;
      });
    });
    if (editing) dropEdit(); else { st.cart = {}; st.groups = []; }
    st.saved = saved; st.phoneFor = ''; saveDraft();
    toast(editing ? t('edited') : t('saved', saved.length));
    go('send');
  }
  function editOrder(id) {
    const o = orderById(id); if (!o || o.status !== 'draft') return;
    if (!st.editId && (cartN() || st.groups.length)) st.held = { cart: st.cart, groups: st.groups.map((g) => ({ key: g.key, supplier: g.supplier, expected: g.expected, note: g.note })) };
    const map = byIdMap(), name = supplierOf(o).name;
    st.editId = id; st.cart = {}; const keys = new Set();
    (o.lines || []).forEach((l) => { const a = map.get(String(l.itemId)); if (a && +l.qty > 0) { st.cart[a.id] = +l.qty; keys.add(a.supplierName || ''); } });
    st.groups = [...keys].map((key) => ({ key, supplier: name, expected: o.expectedDate || '', note: o.note || '', lines: [] }));
    saveDraft(); st.sheet = null; go('review');
  }
  function markSent(id, via) { const who = cashier(); patchOrder(id, (o) => { if (o.status === 'draft') o.status = 'sent'; o.sentAt = Date.now(); o.sentVia = via; o.sentFrom = 'caisse'; o.sentBy = who.name; }); }
  function sendOwner(ids) {
    const who = cashier(); let n = 0;
    ids.forEach((id) => { if (patchOrder(id, (o) => { if (!o.toOwnerAt) { o.toOwnerAt = Date.now(); o.toOwnerBy = who.name; } })) n++; });
    if (n) toast(t('ownerOk')); render();
  }
  function sendWa(id) {
    const o = orderById(id); if (!o) return; const sup = supplierOf(o);
    if (!K || !K.whatsapp(sup.phone, K.orderText(o, sup))) { toast(t('waFail')); return; }
    markSent(id, 'whatsapp'); toast(t('waOpen')); render();
  }
  function sendPdf(id) {
    const o = orderById(id); if (!o || !K) return;
    toast(t('pdfMaking'));
    K.sharePdf(o, supplierOf(o)).then((how) => { if (how === 'shared' || how === 'downloaded') { markSent(id, 'pdf'); render(); } }).catch(() => toast(t('pdfFail')));
  }
  function savePhone(id) {
    const input = root.querySelector('[data-skp-tel]'), phone = input ? input.value.trim() : '', o = orderById(id), P = proc();
    if (!K || !K.waDigits(phone)) { toast(t('phoneBad')); if (input) input.focus(); return; }
    if (!o || !P) return;
    const sup = supplierOf(o);
    P.updateSupplier(o.supplierId, { phone });
    /* Aussi sur la fiche du tableau de bord, seulement si elle n'a pas de numéro. */
    try { if (stock().setSupplierContact) stock().setSupplierContact(sup.name, phone); } catch (_) {}
    st.phoneFor = ''; toast(t('phoneOk')); render();
  }
  function ask(title, text, yes, no, fn) { st.sheet = { kind: 'confirm', title, text, yes, no, fn }; render(); }

  /* ---------- réception ---------- */
  function startRecvOrder(id, sure) {
    const o = openOrders().find((x) => x.id === id); if (!o) return;
    if (st.recv && st.recv.orderId !== id && sure !== true) { ask(t('replaceAsk'), t('resumeRecv') + ' · ' + t('items', st.recv.rows.length), t('replaceYes'), t('keep'), () => startRecvOrder(id, true)); return; }
    st.sheet = null;
    if (!(st.recv && st.recv.orderId === id)) {
      const map = byIdMap();
      st.recv = { orderId: id, date: todayIso(), supplier: supplierOf(o).name, op: opId('skp'), rows: (o.lines || []).filter((l) => l && l.itemId).map((l) => {
        const a = map.get(String(l.itemId)) || {}, left = Math.max(0, round((+l.qty || 0) - (+l.receivedQty || 0))), last = (l.priceAgreed && !(+l.receivedQty > 0) && +l.unitCost) || a.lastPrice || +l.unitCost || 0;
        return { id: String(l.itemId), name: l.name || a.name || '', photo: l.photo || a.photo || '', packText: l.packText || a.packText || l.unit || '', purchaseUnit: l.unit || a.purchaseUnit || '', factor: +l.factor > 0 ? +l.factor : (a.factor || 1), unit: l.stockUnit || a.unit || l.unit || '', ordered: left, q: left, last, price: last ? round(last, 2) : '', supplierName: supplierOf(o).name };
      }) };
      saveDraft();
    }
    go('recv');
  }
  function startRecvFree(sure) {
    if (st.recv && st.recv.orderId && sure !== true) { ask(t('replaceAsk'), t('resumeRecv') + ' · ' + t('items', st.recv.rows.length), t('replaceYes'), t('keep'), () => startRecvFree(true)); return; }
    const map = byIdMap(), had = new Map(((st.recv && st.recv.rows) || []).map((x) => [x.id, x]));
    const rows = filled(st.free).filter((id) => map.get(id)).map((id) => { const a = map.get(id); return { id, name: a.name, photo: a.photo, packText: a.packText, purchaseUnit: a.purchaseUnit, factor: a.factor, unit: a.unit, ordered: null, q: st.free[id], last: a.lastPrice, price: a.lastPrice ? round(a.lastPrice, 2) : '', supplierName: a.supplierName }; });
    /* Revenir ajouter un article garde les prix déjà confirmés. */
    rows.forEach((x) => { const p = had.get(x.id); if (p && p.ok) { x.ok = p.ok; x.price = p.price; } });
    const names = [...new Set(rows.map((r) => r.supplierName))];
    st.recv = { orderId: '', date: todayIso(), supplier: names.length === 1 ? names[0] || '' : '', op: opId('skp'), rows };
    saveDraft(); go('recv');
  }
  function receivedAt(iso) {
    if (!iso || iso === todayIso()) return Date.now();
    const d = new Date(iso + 'T12:00:00'); return isFinite(d.getTime()) ? d.getTime() : Date.now();
  }
  function toPrices() {
    const r = st.recv, n = r.rows.filter((x) => x.q > 0).length, short = r.rows.filter((x) => x.ordered != null && x.q < x.ordered).length;
    if (!n) { toast(t('nothing')); return; }
    if (short) ask(t('notAll'), t('missing', short), t('yesNext'), t('check'), () => go('recv-price')); else go('recv-price');
  }
  function commitRecv() {
    const S = stock(), P = proc(), r = st.recv;
    if (!S || !S.move || !P || !P.store) { toast(t('offline')); return; }
    const rows = r.rows.filter((x) => x.q > 0), op = r.op, at = receivedAt(r.date), who = cashier(), order = r.orderId ? orderById(r.orderId) : null;
    const supName = order ? supplierOf(order).name : r.supplier, supId = order ? order.supplierId : (supName ? ensureSupplier(supplierByName(supName) || { name: supName }) : '');
    const alerts = [], lines = []; let failed = false;
    rows.forEach((x, i) => {
      const price = num(x.price), f = x.factor || 1, stockQty = round(x.q * f), unitCost = price > 0 ? round(price / f, 4) : null, lineSup = supName || x.supplierName || '';
      const meta = { supplierId: supId, supplierName: lineSup, receiptRef: op, operationId: op + ':line:' + i, receivedAt: at, purchaseQty: x.q, purchaseUnit: x.purchaseUnit, factor: f, origin: 'stock-pictures' };
      if (order) meta.orderId = order.id;
      if (x.dlc) meta.expiresAt = new Date(x.dlc + 'T23:59:59').getTime();   // la date limite du lot : KiwiInventoryConsumption.expiring()
      if (priceUp(x)) { const pct = round((price - x.last) / x.last * 100, 1); alerts.push({ itemId: x.id, name: x.name, prev: x.last, price, pct, unit: x.purchaseUnit }); meta.priceJump = { prev: x.last, price, pct }; }
      const mv = S.move(x.id, stockQty, 'receipt', op + ':line:' + i, unitCost, meta, who.name ? who : undefined);
      if (!mv) { failed = true; return; }
      if (price > 0 && x.ok !== 'unknown' && S.setReceivedCost) { try { S.setReceivedCost(x.id, price / f, at, { supplier: lineSup, purchaseUnit: x.purchaseUnit, factor: f }); } catch (_) {} }
      lines.push({ itemId: x.id, name: x.name, qty: stockQty, unit: x.unit, unitCost: unitCost || 0, purchaseQty: x.q, purchaseUnit: x.purchaseUnit, price, priceUnknown: x.ok === 'unknown' || undefined, photo: x.photo || '' });
    });
    if (failed && !lines.length) { toast(t('refused')); return; }
    /* le bon de réception, et la commande qui se remplit */
    const rid = 'grn-' + op;
    P.store.update((d) => {
      if (!Array.isArray(d.receipts)) d.receipts = [];
      if (d.receipts.some((x) => x && x.id === rid)) return d;
      d.seq = (+d.seq || 0) + 1; const now = Date.now();
      d.receipts.unshift({ id: rid, number: 'BR-' + String(d.seq).padStart(5, '0'), orderId: order ? order.id : '', supplierId: supId || '', externalRef: '', lines, receivedAt: at, receivedBy: who.name, origin: 'caisse', priceAlerts: alerts, createdAt: now, updatedAt: now });
      const live = order ? (d.orders || []).find((x) => x.id === order.id) : null;
      if (live) {
        lines.forEach((l) => { const ol = (live.lines || []).find((x) => String(x.itemId) === l.itemId); if (ol) ol.receivedQty = round((+ol.receivedQty || 0) + l.purchaseQty); });
        live.status = (live.lines || []).every((x) => +x.receivedQty >= +x.qty) ? 'received' : 'partial'; live.updatedAt = now;
      }
      return d;
    });
    if (!order) st.free = {};
    st.recv = null; saveDraft();
    st.result = { kind: 'recv', n: lines.length, alerts, fresh: rows.some((x) => x.ok === 'new') };
    if (failed) toast(t('refused'));
    go('done');
  }

  /* ---------- perte : mêmes mouvements que l'ancien écran (inventory.js, commitWaste) ---------- */
  function saveLoss() {
    const S = stock(), sh = st.sheet, a = sh && byIdMap().get(sh.id), who = cashier();
    if (!S || !S.move || !a) { toast(t('offline')); return; }
    if (!(sh.q > 0) || !WHY[sh.why]) return;
    const C = window.KiwiInventoryConsumption; let cost = a.cost || null;
    try { const alloc = C && C.allocateCost ? C.allocateCost(a.id, sh.q, a.cost) : null; if (alloc != null) cost = alloc; } catch (_) {}
    const ref = sh.op || (sh.op = opId('waste-'));
    const mv = S.move(a.id, -sh.q, WHY[sh.why], ref, cost, { operationId: ref, wasteReason: sh.why, lotId: sh.lot || undefined, actorId: who.id, note: (sh.note || '').trim() || undefined }, who.name ? who : undefined);
    if (!mv) { toast(t('refused')); return; }
    st.sheet = null; toast(t('lossOk')); render();
  }

  /* ---------- inventaire ---------- */
  function sendCount() {
    const c = countSession(); if (!c || st.busy) return;
    st.busy = true; st.countErr = ''; render();
    c.send().then((r) => {
      st.busy = false;
      if (r && r.ok) { st.count = null; st.countView = 'all'; st.result = { kind: 'count' }; st.step = 'done'; } else st.countErr = t('countFail');
      render();
    }, () => { st.busy = false; st.countErr = t('countFail'); render(); });
  }

  /* Le serveur refuse un mouvement sans responsable : on demande son code, comme l'ancien écran. */
  let approvalOpen = false;
  function awaiting() { const I = window.KiwiInventory; try { return ((I && I.refused && I.refused()) || []).filter((r) => r && r.why === 'reason-forbidden'); } catch (_) { return []; } }
  function askApproval(force) {
    const rows = awaiting(), I = window.KiwiInventory;
    if (!rows.length || approvalOpen || !root || !root.classList.contains('is-open')) return;
    if (typeof window.requireManager !== 'function' || !I || typeof I.approveRefused !== 'function') { toast(t('approveLater')); return; }
    const ids = rows.map((r) => r.id);
    approvalOpen = true;
    window.requireManager(t('approve', ids.length), (who) => {
      approvalOpen = false;
      if (!(who && who.approval) && !force) { askApproval(true); return; }
      I.approveRefused((who && who.approval) || '', ids).then((out) => toast(out && out.ok ? t('approved') : t('approveLater')));
    }, { kind: 'inventory', movementIds: ids }, { act: { kind: 'generic', key: 'act.stock_update' }, needsServer: true, noShift: !!force, onCancel: () => { approvalOpen = false; toast(t('approveLater')); } });
  }
  window.addEventListener('kiwi-inventory-refused', (e) => { if (e && e.detail && e.detail.why === 'reason-forbidden') askApproval(); });

  /* ---------- gestes ---------- */
  function go(step) { st.step = step; render(); if (parts.body) parts.body.scrollTop = 0; }
  function browse(step) { st.q = ''; st.cat = 'all'; go(step); }
  const BACK = { review: 'pick', orders: '', 'recv-home': '', free: 'recv-home', loss: '', 'count-review': '', done: '', send: '' };
  function back() {
    if (st.step === 'pick') { if (st.editId) { dropEdit(); saveDraft(); } st.step = ''; st.tab = 'home'; }
    else if (st.step === 'recv') st.step = st.recv.orderId ? 'recv-home' : 'free';
    else if (st.step === 'recv-price') st.step = 'recv';
    else st.step = BACK[st.step] || '';
    st.phoneFor = ''; render();
  }
  const ACT = {
    close: () => closeStockPictures(), back, home: () => { st.tab = 'home'; st.saved = []; st.phoneFor = ''; go(''); },
    'go-loss': () => browse('loss'), 'go-order': () => browse('pick'), 'go-receive': () => go('recv-home'), 'go-orders': () => go('orders'),
    'resume-order': () => { st.sheet = null; go('review'); }, 'resume-recv': () => go('recv'), 'drop-recv': () => { st.recv = null; saveDraft(); render(); },
    'empty-cart': () => { if (st.editId) dropEdit(); else { st.cart = {}; st.groups = []; } saveDraft(); toast(t('emptied')); render(); },
    'to-review': () => go('review'), 'save-orders': saveOrders, 'free-next': () => startRecvFree(), 'recv-free': () => browse('free'), 'to-prices': toPrices, 'recv-ok': () => { if (arrived().every((o) => o.x.ok)) commitRecv(); },
    'price-ok': () => { const sh = st.sheet, x = st.recv && st.recv.rows[sh.i], p = x ? typed(sh, x) : 0; if (p > 0 && !sh.sure && farOff(x, p)) { sh.sure = true; paintPrice(); return; } if (p > 0) answerPrice(sh.i, round(p, 2) === round(x.last, 2) ? 'same' : 'new', p); },
    'price-unknown': () => { const x = st.recv.rows[st.sheet.i]; answerPrice(st.sheet.i, 'unknown', x && x.last ? round(x.last, 2) : ''); },
    'all-owner': () => sendOwner(st.saved.filter((id) => { const o = orderById(id); return o && orderState(o) === 'draft'; })),
    'sheet-close': () => { const sh = st.sheet; st.sheet = (sh && sh.under) || null; st.phoneFor = ''; render(); },
    'sheet-yes': () => { const fn = st.sheet && st.sheet.fn; st.sheet = null; if (fn) fn(); render(); },
    'loss-save': saveLoss, 'count-review': () => { st.countErr = ''; go('count-review'); }, 'count-send': sendCount,
    'count-restart': () => ask(t('restartAsk'), '', t('restartYes'), t('keep'), () => { if (st.count) st.count.clear(); st.count = null; }),
  };
  const ORDER_ACT = {
    'order-sheet': (id) => { st.sheet = { kind: 'order', id }; render(); }, 'recv-order': startRecvOrder, 'order-edit': editOrder,
    'send-wa': sendWa, 'send-pdf': sendPdf, 'send-owner': (id) => sendOwner([id]), 'save-phone': savePhone, 'ask-phone': (id) => { st.phoneFor = id; render(); const el = root.querySelector('[data-skp-tel]'); if (el) el.focus(); },
    'order-cancel': (id) => { const o = orderById(id); if (!o) return; ask(t('cancelAsk'), [nameOf(o) + ' · ' + o.number, o.status === 'sent' ? t('cancelSent') : ''].filter(Boolean).join('. '), t('cancelYes'), t('keep'), () => { const who = cashier(); patchOrder(id, (x) => { x.status = 'cancelled'; x.cancelledAt = Date.now(); x.cancelledBy = who.name; }); if (st.recv && st.recv.orderId === id) { st.recv = null; saveDraft(); } toast(t('cancelled')); }); },
    'order-close': (id) => { const who = cashier(); patchOrder(id, (x) => { x.status = 'received'; x.closedAt = Date.now(); x.closedBy = who.name; }); st.sheet = null; toast(t('closed')); render(); },
  };
  const ITEM_ACT = {
    'item-sheet': (id) => { st.sheet = { kind: 'item', id }; render(); },
    'loss-item': (id, b) => { st.sheet = { kind: 'loss', id, q: num(b.getAttribute('data-skp-lotq')), lot: b.getAttribute('data-skp-lot') || '', why: b.hasAttribute('data-skp-lotq') ? 'perime' : '', note: '' }; render(); },
    'add-suggest': (id) => { const a = byIdMap().get(id); if (a) { st.cart[id] = suggest(a); saveDraft(); render(); } },
  };
  function onClick(e) {
    if (e.target === parts.sheet) { ACT['sheet-close'](); return; }
    const pick = (attr) => { const el = e.target.closest('[' + attr + ']'); return el ? el.getAttribute(attr) : null; };
    const tab = pick('data-skp-tab'); if (tab) { st.tab = tab; st.q = ''; st.cat = 'all'; go(''); return; }
    const cat = pick('data-skp-cat'); if (cat) { st.cat = cat; render(); parts.body.scrollTop = 0; return; }
    const lv = pick('data-skp-level'); if (lv) { st.level = lv; if (st.tab !== 'items') { st.tab = 'items'; st.cat = 'all'; st.q = ''; } go(''); return; }
    const cv = pick('data-skp-cview'); if (cv) { st.countView = cv; go(''); return; }
    const why = pick('data-skp-lwhy'); if (why && st.sheet) { st.sheet.why = why; paintLoss(); last.sheet += ' '; return; }
    const key = pick('data-skp-key'); if (key) { pressKey(key); return; }
    const by = pick('data-skp-by'); if (by && st.sheet) { st.sheet.by = by; st.sheet.sure = false; paintPrice(); return; }
    const b = e.target.closest('[data-skp]'); if (!b || b.disabled) return;
    const act = b.getAttribute('data-skp');
    if (act === 'more' || act === 'less') { bump(b.getAttribute('data-skp-for'), act === 'more' ? 1 : -1); return; }
    if (act === 'sup-wa') { if (!K || !K.whatsapp(b.getAttribute('data-skp-phone'), t('hello'))) toast(t('waFail')); return; }
    if (act === 'price-same') { answerPrice(+b.getAttribute('data-skp-i'), 'same'); return; }
    if (act === 'price-edit') { st.sheet = { kind: 'price', i: +b.getAttribute('data-skp-i'), v: '', by: 'pack' }; render(); return; }
    if (ORDER_ACT[act]) ORDER_ACT[act](b.getAttribute('data-skp-order'));
    else if (ITEM_ACT[act]) ITEM_ACT[act](b.getAttribute('data-skp-item'), b);
    else if (ACT[act]) ACT[act]();
  }
  function onInput(e) {
    const el = e.target, get = (a) => el.getAttribute(a), is = (a) => el.hasAttribute(a);
    if (is('data-skp-q')) { const key = get('data-skp-q'), at = key.indexOf('|'), raw = el.value.trim(); if (raw && !/^[\d\s]*[.,]?\d*$/.test(raw)) { el.value = raw.replace(/[^\d.,]/g, ''); } writeQ(key.slice(0, at), key.slice(at + 1), el.value.trim() === '' ? null : num(el.value)); return; }
    if (is('data-skp-find')) { st.q = el.value; put('body', view().body); parts.body.scrollTop = 0; return; }
    if (is('data-skp-dlc')) { const x = st.recv && st.recv.rows[+get('data-skp-dlc')]; if (x) { x.dlc = el.value; saveDraft(); last.body += ' '; } return; }
    if (is('data-skp-r')) { if (st.recv) { st.recv[get('data-skp-r')] = el.value; saveDraft(); last.body += ' '; } return; }
    if (is('data-skp-g')) { const g = st.groups[+get('data-i')]; if (g) { g[get('data-skp-g')] = el.value; saveDraft(); last.body += ' '; } return; }
    if (is('data-skp-lnote') && st.sheet) { st.sheet.note = el.value; last.sheet += ' '; return; }
    if (is('data-skp-why')) { const row = countRow(get('data-skp-why')); if (row) { row.reason = el.value; st.count.save(); last.body += ' '; } }
  }
  /* Toucher une quantité la sélectionne : on tape le nouveau nombre par-dessus. */
  function onFocus(e) { if (e.target.hasAttribute && e.target.hasAttribute('data-skp-q')) { const el = e.target; setTimeout(() => { try { if (document.activeElement === el) el.select(); } catch (_) {} }, 0); } }
  function onBlur(e) { const el = e.target; if (el.hasAttribute && el.hasAttribute('data-skp-q')) { const key = el.getAttribute('data-skp-q'), at = key.indexOf('|'); const v = readQ(key.slice(0, at), key.slice(at + 1)); el.value = v == null ? '' : qty(v); } }
  /* Un clavier branché tape aussi le prix. Écouté sur le document : le bouton touché est redessiné,
     le focus retombe sur la page et l'écran n'entendrait plus rien. */
  function onPadKey(e) {
    if (!st.sheet || st.sheet.kind !== 'price' || !root.classList.contains('is-open') || e.metaKey || e.ctrlKey || e.altKey) return;
    const k = /^\d$/.test(e.key) ? e.key : e.key === ',' || e.key === '.' ? ',' : e.key === 'Backspace' ? 'del' : '';
    if (k) { e.preventDefault(); e.stopPropagation(); pressKey(k); }
  }
  function onKey(e) {
    if (e.key === 'Enter' && e.target.matches && e.target.matches('[data-skp-q],[data-skp-find]')) e.target.blur();
    if (e.key === 'Escape' && st.sheet) { e.stopPropagation(); ACT['sheet-close'](); }
  }

  function openStockPictures(opts) {
    css();
    if (!root) {
      root = document.createElement('div'); root.className = 'skp'; root.id = 'skp-screen';
      root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', t('title'));
      [['top', 'header'], ['nav', 'div'], ['tools', 'div'], ['body', 'div'], ['foot', 'footer'], ['sheet', 'div']].forEach(([k, tagName]) => { parts[k] = document.createElement(tagName); parts[k].className = 'skp-' + k; root.appendChild(parts[k]); });
      root.addEventListener('click', onClick); root.addEventListener('input', onInput); root.addEventListener('change', onInput);
      root.addEventListener('focusin', onFocus); root.addEventListener('focusout', onBlur); root.addEventListener('keydown', onKey); document.addEventListener('keydown', onPadKey, true);
      document.body.appendChild(root);
      try { if (stock() && stock().subscribe) stock().subscribe(() => softRender()); } catch (_) {}
      try { if (proc() && proc().store && proc().store.subscribe) proc().store.subscribe(() => softRender()); } catch (_) {}
    }
    root.setAttribute('dir', lang() === 'ar' ? 'rtl' : 'ltr');
    loadDraft();
    Object.assign(st, { tab: 'home', step: opts && opts.step === 'receive' ? 'recv-home' : '', sheet: null, saved: [], phoneFor: '', q: '', cat: 'all', level: 'all', busy: false, countErr: '' });
    root.classList.add('is-open'); document.documentElement.classList.add('skp-on');
    render();
    return kit().then((k) => {
      K = k; last = { where: last.where, nav: last.nav }; render();
      const S = stock();
      if (S && S.pull) S.pull().then(softRender).catch(() => {});
      if (awaiting().length) askApproval();
    }).catch(() => render());
  }
  function closeStockPictures() { if (root) root.classList.remove('is-open'); document.documentElement.classList.remove('skp-on'); }

  window.openStockPictures = openStockPictures;
  window.closeStockPictures = closeStockPictures;
})();
