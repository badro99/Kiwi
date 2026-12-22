/* Ce que la cuisine a accepté mais que la file relue ne montre pas encore (22 déc. 2026). La ligne de ce téléphone le
   garde (`unread`, écrit par l'accord de « Lancer »), sinon la table se vidait jusqu'à la relecture : « Aucun article »,
   plus d'« Encaisser », et des plats ressaisis en double. Dès que la commande est lue, ou qu'une relecture partie après
   l'accord (`asked`) a répondu, la file fait foi et la part envoyée quitte la ligne : elle n'est pas comptée deux fois.
   `settled` : les commandes qu'un paiement partiel vient de solder, parties elles aussi. */
function svShedReadLines(tableId, asked, settled) {
      let shed = false;
      (tableOrders[tableId] || []).forEach((line) => {
        if (!line || !Array.isArray(line.unread) || !line.unread.length) return;
        const waiting = line.unread.filter((u) => !(serviceOrderStatus.has(u.order) || (settled || []).includes(u.order) || Number(asked) > Number(u.at)));
        if (waiting.length === line.unread.length) return;
        const read = line.unread.reduce((n, u) => n + u.qty, 0) - waiting.reduce((n, u) => n + u.qty, 0);
        line.unread = waiting; shed = true;
        line.qty = Math.max(0, (Number(line.qty) || 0) - read);
        line.sentQty = Math.min(line.qty, Math.max(0, (Number(line.sentQty) || 0) - read));
        /* Un lot en vol compte à partir de l'ancien « déjà envoyé » : sans ce report, son accord marquerait envoyé un plat tapé depuis. */
        const pending = svReadPending(tableId);
        if (pending && pending.baseSentQty && pending.baseSentQty[line.uid]) { pending.baseSentQty[line.uid] = Math.max(0, pending.baseSentQty[line.uid] - read); svWritePending(tableId, pending); }
      });
      if (shed) svSaveDrafts();
    }
