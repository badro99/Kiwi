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
        if (!ticket || ticket.status === 'held' || ((ticket.paid || ticket.pickedUp) && !stillCooking(ticket, order))) return;
        if (!Array.isArray(ticket.items) || !ticket.items.length) return;
        const session = String(ticket.session || (order && order.session) || ''), id = String(ticket.opId || (order && order.id) || '');
        if (session && voidedSessions().has('till:' + session)) return;
        if (session) voidedSessions().add('poll:' + session);
        if (id) voidedSessions().add('order:' + id);
        const here = paperFromHere(ticket, id);
        /* L'heure du bon et du travail est celle de l'annulation, pas de la
           commande : la file du hub écarte un travail daté d'avant son
           activation (kitchen-print-queue.js · activatedAt). */
        const at = new Date();
        printKitchenTickets(Object.assign({}, ticket, { sentAt: at }), ticket.items,
          { remote: !here, sourceId: 'void-' + id, voided: true, createdAt: at.getTime() });
      } catch (_) {}
    }

    /* Un emporter payé dont la vente vient d'être annulée (functions/api/order/_voided-takeaway.js) :
       au comptoir, payer remet, mais le plat est encore au feu. Prêt, ou vieux de deux heures, il
       n'y a plus rien à arrêter, et le papier ne ferait que chercher un plat déjà sorti. */
    function stillCooking(ticket, order) {
      return !!(order && order.cancelled) && ticket.type === 'takeaway' && ticket.status !== 'ready'
        && Date.now() - new Date(ticket.sentAt || 0).getTime() < 2 * 3600000;
    }

    /* Le premier bon de ce ticket est-il sorti d'ici ? */
    function paperFromHere(ticket, id) {
      const KP = window.KiwiKitchenPrint, local = 'local-' + ticket.num + '-' + (ticket.sentAt instanceof Date ? ticket.sentAt.getTime() : '');
      return !!(KP && KP.printedHere && (KP.printedHere(id) || KP.printedHere(local)));
    }

    /* LE TICKET DÉJÀ PARTI SUIT LA FILE (24 déc. 2026). Un plat annulé restait sur l'écran cuisine
       de la caisse, et se préparait. Un plat en plus et une note (« sans oignon ») tapés sur le
       téléphone du serveur étaient facturés ou enregistrés sans que la cuisine les lise : ni à
       l'écran sur un bon de la caisse, ni sur le papier (le bon du plat en plus portait le numéro
       du premier, la file d'impression le prenait pour une copie).
       Les plats se suivent par l'identifiant de leur ligne. Seul l'écart s'imprime, là où le
       premier bon est sorti, sinon au poste d'impression : EN PLUS, ANNULÉ, MODIFIÉ (une note).
       `rows` : kitchenLines(order.lines) ; `itemOf` : une ligne de la file en plat de cuisine.
       Rend vrai quand la table n'a plus rien à préparer sur ce ticket. */
    function followTicketLines(ticket, order, rows, itemOf) {
      const till = order.channel === 'caisse', table = order.mode === 'table' && !ticket.offPlan, ts = Number(order.updated_ts) || 0;
      if (!Array.isArray(order.lines) || !Array.isArray(ticket.items) || !/^(accepted|ready|served)$/.test(order.status)) return false;
      if (ticket.relayLines && !till) return false;
      if (ts && ts < Math.max(Number(ticket.heardTs) || 0, Number(ticket.moreTs) || 0)) return false;   // une réponse partie avant le dernier geste
      if (!order.own && typeof takeawayMoreWaits === 'function' && takeawayMoreWaits(ticket, rows)) return false;   // un plat en plus d'ici, pas encore arrivé
      const first = till && !!ticket.relayLines && !ticket.heardTs;
      if (first) {   // les plats du bon tapé ici, reliés à leurs lignes ; au moindre doute, on n'y touche pas
        const sent = kitchenLines(ticket.relayLines), uids = new Set(sent.map(line => String(line.uid || '')));
        if (sent.length !== ticket.items.length || sent.some((line, i) => line.name !== ticket.items[i].n)) return false;
        if (uids.has('') && rows.some(row => !uids.has(String((row && row.uid) || '')))) return false;
        ticket.items.forEach((item, i) => { item.uid = item.uid || String(sent[i].uid || ''); });
      }
      const left = ticket.items.slice(), more = [], less = [], noted = [], next = []; let by = '';
      rows.forEach((row) => {
        const q = Math.max(0, +(row && row.qty) || 0), uid = String((row && row.uid) || '');
        if (!q) return;
        if (!row.side) by = String(row.more || '');   // le geste qui a ajouté ce plat ; ses choix au bar le suivent
        let item = (uid && left.find(it => it.uid === uid))   // sans numéro (partie de formule, ancien bon) : le même plat
          || left.find(it => !it.uid && it.n === row.name && String(it.formulaUid || '') === String(row.formulaUid || ''));
        if (!item) { if (itemOf) { item = itemOf(row); next.push(item); more.push({ ...item, by }); } return; }
        left.splice(left.indexOf(item), 1);
        const before = item.q;
        if (itemOf) {
          const read = itemOf(row), said = item.said != null ? item.said : first ? read.cmt : String(item.cmt || '');
          if (read.cmt !== said) {
            Object.assign(item, { cmt: read.cmt, note: read.note, paperNote: '' });
            noted.push({ ...item, q: Math.min(before, q), ...(read.cmt ? {} : { cmt: '', note: 'note retirée : ' + said }) });
          }
          item.said = read.cmt;
        }
        Object.assign(item, { q, uid: item.uid || uid });
        if (q > before) more.push({ ...item, q: q - before, stationReady: false, stationAccepted: false });
        if (q < before) less.push({ ...item, q: before - q });
        next.push(item);
      });
      /* Un plat en plus que la file ne connaît pas (refusé, ou en route) reste à faire. */
      const alone = typeof takeawayAlone === 'function' ? takeawayAlone(ticket) : [];
      if (alone.length) left.slice().forEach((item) => { if (takeawayUidOf(item.uid, alone)) { left.splice(left.indexOf(item), 1); next.push(item); } });
      ticket.items = next;
      ticket.heardTs = Math.max(ts, Number(ticket.heardTs) || 0);
      if (!order.own && ticket.status !== 'held') {
        const id = String(order.id || ''), here = order.localKitchenAction === true || paperFromHere(ticket, id);
        const slip = (items, sourceId, kind, hub) => { if (items.length) printKitchenTickets(Object.assign({}, ticket, { sentAt: new Date(), following: null }), items, Object.assign({
          remote: here && !hub ? false : (order.mode === 'table' && order.session && order.server ? 'connected' : true), sourceId, createdAt: ts || Date.now() }, kind)); };
        /* Ajouté sur une autre caisse, le plat y a déjà son bon : ici, seul le poste
           d'impression l'imprime, sous le numéro du geste (une copie, pas deux). */
        new Set(more.map((it) => it.by || '')).forEach((g) => slip(more.filter((it) => (it.by || '') === g), id + '-plus-' + (g || ts), { head: 'EN PLUS · ' }, !!g));
        if (order.status === 'accepted' && ticket.status === 'ready' && !ticket.pickedUp && more.some((it) => it.by)) { ticket.status = 'new'; ticket.readyAt = null; }
        if (order.status === 'accepted') {   // prêt ou servi : la cuisine a fini
          slip(noted, id + '-note-' + ts, { head: 'MODIFIÉ · ' });
          const gone = less.concat(left);
          slip(gone, 'void-' + (gestureOf(gone) || id + '-' + ts), { voided: true });
        }
      }
      if (!table && typeof followTakeawayBill === 'function') followTakeawayBill(ticket, order);   // la note aussi (caisse-takeaway-more.js)
      return !next.length;
    }
    /* Une annulation tapée ICI imprime elle-même son bon (printKitchenVoid). La file peut l'apprendre
       avant la réponse du serveur : son bon porte alors le numéro du geste, et un seul papier sort. */
    function kitchenGesture(line) {
      const open = kitchenGesture.open || (kitchenGesture.open = new Map());
      if (line) open.set(String(line.canonicalUid || line.uid || ''), line.cancelRequestId);
      return open;
    }
    function gestureOf(items) {
      const open = kitchenGesture(), uid = items.map(it => it.uid).find(id => id && open.has(id)), request = open.get(uid);
      open.delete(uid);
      return request || '';
    }
    /* Et la carte suit tout de suite, sans attendre la file (cancellations.js, réponse du serveur). */
    function kitchenHeardVoid(data, line) {
      try {
        kitchenGesture().delete(String((line && (line.canonicalUid || line.uid)) || ''));
        const ticket = data && data.orderId && (opTickets.get(data.orderId) || kdsOrders.find(t => t && t.opId === data.orderId));
        if (!ticket || !Array.isArray(data.remainingLines)) return;
        const order = { id: data.orderId, own: true, channel: ticket.opChannel || 'caisse', mode: ticket.type === 'dineIn' ? 'table' : 'takeout',
          status: data.orderStatus, lines: data.remainingLines, updated_ts: data.updatedTs };
        /* Plus rien à préparer : la carte s'en va, sans un second bon ANNULÉ. */
        const empty = !data.remainingLines.length;
        if (empty) ticket.items = [];
        if (empty || followTicketLines(ticket, order, kitchenLines(data.remainingLines), null)) retireRejectedKitchenTicket(ticket);
        updateKdsCount();
        if (kdsEl.classList.contains('is-open')) kdsPaint();
      } catch (_) {}
    }

    /* Les refus récents du serveur (functions/api/order/_queue-poll.js · expired) : un ticket
       encore à l'écran que le serveur dit refusé quitte la cuisine, en le disant. Annulé
       ailleurs (serveur, autre caisse), son bon ANNULÉ sort d'ici : cette liste passe avant la
       ligne « rejected », et la cuisine au papier n'apprenait rien (24 déc. 2026). */
    function buryRejected(expired) {
      const dead = new Map((expired || []).filter(Boolean).map((e) => [String(e.id || ''), e]));
      let touched = false;
      for (let i = kdsOrders.length - 1; i >= 0 && dead.size; i--) {
        const t = kdsOrders[i];
        if (!t || !t.opId || !dead.has(String(t.opId))) continue;
        retireRejectedKitchenTicket(t, { id: t.opId, cancelled: dead.get(String(t.opId)).cancelled });
        try { toast(tr(`Commande ${ticketNo(t)} refusée ou annulée · retirée de la cuisine`)); } catch (_) {}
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
