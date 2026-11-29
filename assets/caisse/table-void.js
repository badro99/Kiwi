/* Kiwi Caisse · le bon ANNULÉ d'une table entière.
 *
 * Script classique, chargé après caisse-kitchen.js (kiwi-caisse.html, liste
 * data-caisse-script), comme caisse/courses.js : une déclaration de fonction
 * globale qui lit l'état de la caisse (tableOrders, canonicalOrdersForTable)
 * à l'appel. Rien ne s'exécute au chargement. Sorti ici parce que
 * caisse-kitchen.js et caisse-floor.js sont à leur plafond de taille.
 *
 * Annuler UN plat imprimait déjà « ANNULÉ » (caisse-floor/cancellations.js ·
 * printKitchenVoid). Annuler TOUTE la table ne prévenait que l'écran cuisine :
 * une cuisine qui travaille au bon imprimé préparait la table annulée
 * (Pasta Corner, 29 nov. 2026, tickets #130 et #131). cancelSentTable
 * l'appelle après l'accord du serveur, avant de libérer la table. */

    function printTableVoid(id, expectedSession) {
      try {
        /* Ce qui est parti en cuisine depuis cette caisse ; sinon les tickets
           de la visite (téléphone, serveur), tels que le serveur les connaît. */
        const sent = (tableOrders[id] || []).filter(l => l && l.sent);
        const voided = sent.length ? sent
          : canonicalOrdersForTable(id).flatMap(entry => (entry.order && entry.order.relayLines) || []);
        if (!voided.length || !expectedSession) return;
        /* Un bon par station, ses choix de formule avec, dédupliqué par la
           visite : une réponse perdue puis rejouée n'imprime pas deux bons. */
        printKitchenTickets({ table: id, sentAt: new Date() }, kitchenItemsFromLines(voided, voided),
          { sourceId: 'void-table-' + expectedSession, voided: true });
      } catch (_) {}
    }
