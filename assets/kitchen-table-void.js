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

    /* Les visites déjà annoncées, par qui : « till: » cette caisse a annulé la
       table, « poll: » la file a appris l'annulation d'ailleurs. Les deux
       chemins peuvent se croiser (un sondage arrive pendant que l'annulation
       de cette caisse attend sa réponse) : le premier imprime, l'autre se tait. */
    function voidedSessions() {
      return voidedSessions.seen || (voidedSessions.seen = new Set());
    }

    function printTableVoid(id, expectedSession) {
      try {
        if (!expectedSession || voidedSessions().has('poll:' + expectedSession)) return;
        /* Ce qui est parti en cuisine depuis cette caisse ; sinon les tickets
           de la visite (téléphone, serveur), tels que le serveur les connaît. */
        const sent = (tableOrders[id] || []).filter(l => l && l.sent);
        const voided = sent.length ? sent
          : canonicalOrdersForTable(id).flatMap(entry => (entry.order && entry.order.relayLines) || []);
        if (!voided.length) return;
        voidedSessions().add('till:' + expectedSession);
        /* Un bon par station, ses choix de formule avec, dédupliqué par la
           visite : une réponse perdue puis rejouée n'imprime pas deux bons. */
        printKitchenTickets({ table: id, sentAt: new Date() }, kitchenItemsFromLines(voided, voided),
          { sourceId: 'void-table-' + expectedSession, voided: true });
      } catch (_) {}
    }

    /* Une table annulée AILLEURS (application serveur, autre caisse) : la
       caisse l'apprend par sa file, le ticket passe « rejected », et elle le
       retirait de l'écran sans rien imprimer. Le poste d'impression (le hub,
       `remote: true`, comme pour les commandes à distance) imprime ANNULÉ pour
       un ticket que la cuisine avait reçu. Appelé par orderpro-ingest.js
       avant retireRejectedKitchenTicket. */
    function printRemoteVoid(ticket, order) {
      try {
        if (!ticket || ticket.status === 'held' || ticket.paid || ticket.pickedUp) return;
        if (!Array.isArray(ticket.items) || !ticket.items.length) return;
        const session = String(ticket.session || (order && order.session) || '');
        if (session && voidedSessions().has('till:' + session)) return;
        if (session) voidedSessions().add('poll:' + session);
        /* L'heure du bon et du travail est celle de l'annulation, pas de la
           commande : la file du hub écarte un travail daté d'avant son
           activation (kitchen-print-queue.js · activatedAt). */
        const at = new Date();
        printKitchenTickets(Object.assign({}, ticket, { sentAt: at }), ticket.items,
          { remote: true, sourceId: 'void-' + String(ticket.opId || (order && order.id) || ''), voided: true, createdAt: at.getTime() });
      } catch (_) {}
    }
