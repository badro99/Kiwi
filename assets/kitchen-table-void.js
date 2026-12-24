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

    /* Ce que la cuisine sait déjà : « till:<visite> », cette caisse a annulé la
       table ; « order:<ticket> » (et « poll:<visite> »), la file a appris
       l'annulation d'un ticket. Les deux chemins peuvent se croiser (un sondage
       arrive pendant que l'annulation de cette caisse attend sa réponse) : ce
       que l'un a imprimé, l'autre le tait. Par ticket : une commande annulée tôt
       ne fait plus taire l'annulation du reste de la table. */
    function voidedSessions() {
      return voidedSessions.seen || (voidedSessions.seen = new Set());
    }

    function printTableVoid(id, expectedSession) {
      try {
        if (!expectedSession) return;
        const seen = voidedSessions();
        const told = (ticket) => seen.has(ticket ? 'order:' + ticket : 'poll:' + expectedSession);
        /* Ce qui est parti en cuisine depuis cette caisse ; sinon les tickets
           de la visite (téléphone, serveur), tels que le serveur les connaît. */
        const sent = (tableOrders[id] || []).filter(l => l && l.sent);
        const voided = sent.length ? sent.filter(l => !told(l.canonicalOrderId))
          : canonicalOrdersForTable(id).flatMap(entry => (entry.order && !told(entry.id) && entry.order.relayLines) || []);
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
       retirait de l'écran sans rien imprimer. L'annulation suit le papier : la
       caisse d'où le bon est sorti imprime ANNULÉ, où que le geste ait été fait ;
       sinon c'est le poste d'impression (le hub, `remote: true`, comme pour les
       commandes à distance). Sans hub, annuler une commande de téléphone acceptée
       à cette caisse n'imprimait rien (24 déc. 2026). Appelé par
       orderpro-ingest.js avant retireRejectedKitchenTicket. */
    function printRemoteVoid(ticket, order) {
      try {
        if (!ticket || ticket.status === 'held' || ticket.paid || ticket.pickedUp) return;
        if (!Array.isArray(ticket.items) || !ticket.items.length) return;
        const session = String(ticket.session || (order && order.session) || ''), id = String(ticket.opId || (order && order.id) || '');
        if (session && voidedSessions().has('till:' + session)) return;
        if (session) voidedSessions().add('poll:' + session);
        if (id) voidedSessions().add('order:' + id);
        const KP = window.KiwiKitchenPrint, local = 'local-' + ticket.num + '-' + (ticket.sentAt instanceof Date ? ticket.sentAt.getTime() : '');
        const here = !!(KP && KP.printedHere && (KP.printedHere(id) || KP.printedHere(local)));
        /* L'heure du bon et du travail est celle de l'annulation, pas de la
           commande : la file du hub écarte un travail daté d'avant son
           activation (kitchen-print-queue.js · activatedAt). */
        const at = new Date();
        printKitchenTickets(Object.assign({}, ticket, { sentAt: at }), ticket.items,
          { remote: !here, sourceId: 'void-' + id, voided: true, createdAt: at.getTime() });
      } catch (_) {}
    }

    /* Les refus récents du serveur (functions/api/order/_queue-poll.js · expired) : un ticket
       encore à l'écran que le serveur dit refusé quitte la cuisine, en le disant. Annulé
       ailleurs (serveur, autre caisse), son bon ANNULÉ sort d'ici : cette liste passe avant la
       ligne « rejected », et la cuisine au papier n'apprenait rien (24 déc. 2026). */
    function buryRejected(expired) {
      const dead = new Set((expired || []).map((e) => e && String(e.id || '')));
      let touched = false;
      for (let i = kdsOrders.length - 1; i >= 0 && dead.size; i--) {
        const t = kdsOrders[i];
        if (!t || !t.opId || !dead.has(String(t.opId))) continue;
        retireRejectedKitchenTicket(t, { id: t.opId });
        try { toast(tr(`${ticketNo(t)} refusée ou annulée · retirée de la cuisine`)); } catch (_) {}
        touched = true;
      }
      return touched;
    }

    /* L'icône « Imprimer le bon » d'une commande en ligne : une réimpression forcée, et
       une phrase vraie. Sans imprimante connectée, le bon attend dans la file, il n'est
       pas « envoyé ». */
    function printOrder(orderId) {
      let ticket = opTickets.get(orderId);
      if (!ticket) {
        const remote = (window.KiwiOrderInbox?.orders?.() || {})[orderId];
        if (remote) { opIngest(Object.assign({}, remote, { localKitchenAction: true })); ticket = opTickets.get(orderId); }
      }
      if (!ticket) { toast(tr('Commande introuvable pour impression')); return false; }
      printKitchenTickets(ticket, ticket.items || [], { remote: false, force: true });
      const queue = window.KiwiKitchenPrint, state = queue && queue.status ? queue.status() : null;
      if (!state || state.printerReady) toast(tr('Impression du bon envoyée'));
      else toast(tr('Imprimante non connectée · le bon sortira dès qu’elle répond'), 5200, 'warn');
      return true;
    }

    var kitchenPaper = Object.freeze({ bury: buryRejected, printOrder });   // caisse-app.js
