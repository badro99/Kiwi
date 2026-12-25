
    /* Never leave an item correction locked behind a stalled network. A timed
       out write may still have committed, so the line keeps one stable request
       id and the next tap verifies/replays that same operation. */
    async function postCaisseCancellation(body) {
      if (window.KiwiTillTenant?.mismatch()) throw new Error('caisse appairée à un autre commerce · réappairez-la avant d\u2019annuler');
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);
      try {
        const res = await fetch('/api/order/queue', {
          method: 'POST', credentials: 'same-origin', cache: 'no-store',
          headers: { 'Content-Type': 'application/json' }, signal: controller.signal,
          body: JSON.stringify(body),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok || !data?.ok) throw Object.assign(new Error(data?.error || `serveur ${res.status}`), { ownerAnswer: !!data?.ownerApproval });
        return data;
      } catch (err) {
        if (controller.signal.aborted && !err.ownerAnswer) throw new Error('délai dépassé · vérifiez la commande après synchronisation avant de réessayer');
        throw err;
      } finally { clearTimeout(timer); }
    }

    /* One tap on a sent line removes one unit from the unpaid bill and records
       an approved kitchen void, ONCE A MANAGER CODE HAS APPROVED IT (Browse,
       21 nov. 2026 : « il faut verrouiller et suivre les annulations »). The
       void is written under that person's name (actorProof), never « Caisse »,
       and the server refuses a till void without it. Server confirms first. */
    /* UN PLAT ANNULÉ APRÈS SON ENVOI. L'écran cuisine reçoit l'annulation ;
       une cuisine qui travaille au papier n'a que le bon déjà imprimé, et
       continue de préparer le plat. Le chemin de l'envoi (file durable, un
       bon par station) imprime donc « ANNULÉ » sur la même imprimante que le
       plat, dédupliqué par l'identifiant de l'annulation : une réponse perdue
       puis rejouée n'imprime pas deux bons. Une formule part avec ses choix,
       pour une unité, comme le geste qui l'annule. */
    function printKitchenVoid(tableId, line, requestId, scope, qtyBefore) {
      try {
        if (!line || line.kind === 'formula-part' || !requestId) return;
        const all = scope && scope.cart ? cart : (tableOrders[tableId] || []);
        const per = Math.max(1, Number(qtyBefore) || 1);
        const parts = line.kind === 'formula' && line.formulaUid
          ? all.filter(l => l && l.kind === 'formula-part' && l.formulaUid === line.formulaUid)
          : [];
        const unit = [Object.assign({}, line, { qty: 1 })].concat(parts.map(p =>
          Object.assign({}, p, { qty: Math.max(1, Math.round((Number(p.qty) || 1) / per)) })));
        const own = !tableId && scope && scope.cart && typeof takeawayVoidPaper === 'function' ? takeawayVoidPaper(line, scope, qtyBefore) : null; return printKitchenTickets(own ? own.order : { table: tableId || '', sentAt: new Date() }, (own && own.items) || kitchenItemsFromLines(unit),
          { sourceId: 'void-' + requestId, voided: true });
      } catch (_) {}
    }

    async function cancelCaisseLineImmediately(tableId, line, scope) {
      scope = scope || { tableId }; const offers = window.KiwiMenuPromos?.deals; if (offers?.instead) line = offers.instead(scope.cart ? cart : tableOrders[tableId], line);   /* « 2 pour 1 » : l'unité qui laisse l'offre juste (caisse/deals.js) */
      if (!line || line.voidBusy) return;
      const qtyBefore = Number(line.qty) || 1;
      const slug = currentMerchantSlug();
      if (storeIsReal() && !slug) {
        toast((globalThis.window?.KiwiCaisseLang || { tr: s => s }).tr('Annulation impossible · caisse non appairée, article conservé'));
        return;
      }
      if (slug && !(scope.who && scope.who.actorProof)) {
        const viaManager = () => requireManager(line.orderProPending ? `Retirer ${line.name} · commande du client` : `Annuler ${line.name} · déjà envoyé en cuisine`, actor => cancelCaisseLineImmediately(tableId, line, Object.assign({}, scope, { who: actor })), null, { needsServer: true, act: { kind: 'generic', key: line.orderProPending ? 'act.remove_ordered' : 'act.cancel_item', args: { item: line.name } } });
        /* Accords du patron (assets/owner-approval.js) : quand il l'a demandé, son
           téléphone décide d'abord ; sans réponse, le code manager reprend la main. */
        const ask = { kind: 'void-sent', ref: String(line.canonicalUid || line.uid || line.id || ''), label: `${qtyBefore} × ${line.name}`,
          amountCents: Math.round((Number(line.price) || 0) * qtyBefore * 100), handled: false,
          onApproved: grant => cancelCaisseLineImmediately(tableId, line, Object.assign({}, scope, { who: Object.assign({}, grant.actor, { ownerApproval: grant.id }) })), onFallback: viaManager };
        try { if (!line.reopenedBill) document.dispatchEvent(new CustomEvent('kiwi-owner-approval', { detail: ask })); } catch (_) {}   /* note rouverte : il a déjà accordé l'annulation de la vente entière */
        if (!ask.handled) viaManager();
        return;
      }
      currentOrder().patchLine(line, { ["voidBusy"]: true });
      toast(`${line.orderProPending ? 'Retrait' : 'Annulation'} de ${line.name}…`);

      if (slug) {
        try {
          // Keep the operation identity across a lost response / retry.
          currentOrder().patchLine(line, { ["cancelRequestId"]: line.cancelRequestId || ('voi-' + crypto.randomUUID()) }); if (typeof kitchenGesture === 'function') kitchenGesture(line);
          const owner = tableId && canonicalOrdersForTable(tableId).find(entry =>
            (entry.order.relayLines || []).some(item => item.uid === line.uid));
          const data = await postCaisseCancellation({
              merchant: slug, actorProof: scope.who.actorProof,
              voidLine: {
                /* Une commande à emporter n'a pas de table : elle se désigne
                 * par son identifiant de file, que `voidLine` accepte déjà
                 * (functions/api/order/queue.js · `if (b.voidLine.orderId)`). */
                ...(scope.orderId || line.canonicalOrderId || owner?.id ? { orderId: scope.orderId || line.canonicalOrderId || owner.id } : {}),
                ...(tableId ? { table: tableId, reopened: reopenedNote(tableId, line) } : {}),
                immediate: true,
                requestId: line.cancelRequestId,
                lineId: line.canonicalUid || line.uid || line.id,
                itemId: line.id || '', name: line.baseName || line.name || '',
                qty: 1,
                reason: 'item_cancelled',
                isWaste: 0,
                actor: scope.who.name || 'Caisse',
                /* L'accord du patron couvre CETTE ligne seulement (_queue-quantities.js). */
                ...(scope.who.ownerApproval ? { ownerApproval: scope.who.ownerApproval } : {})
              }
          });
          if (data && data.alertSent) {
            currentOrder().patchLine(line, { ["voidPending"]: true });
            toast(`Annulation demandée · attente de la cuisine · ${line.name}`);
            if (tableId) renderRightPanel(tableId);
            return;
          }
          // A poll may already have applied this revision while the request
          // was in flight. Set server quantities, never subtract twice.
          if (!data.reopened && !Array.isArray(data.remainingLines)) throw new Error('réponse incomplète · synchronisez la commande');
          const reconcile = (list) => { const kept = follow(list); return offers?.cancelled ? offers.cancelled(kept) : kept; };
          const follow = (list) => data.reopened ? applyGroupedLineQtyDelta(list, line, -1) : (list || []).filter(item => {
            const owned = item === line || item.uid === line.uid
              || (line.formulaUid && item.formulaUid === line.formulaUid);
            if (!owned) return true;
            const remote = data.remainingLines.find(row => String(row.uid || row.id) === String(item.canonicalUid || item.uid))
              || (!item.canonicalUid && data.remainingLines.find(row => !row.uid && row.id === item.id));
            if (!remote) return false;
            currentOrder().patchLine(item, { qty: Number(remote.qty), voidPending: !!remote.voidAlert }, ['cancelRequestId']);
            return item.qty > 0;
          });
          const voidRequestId = line.cancelRequestId, unseen = data.reopened ? data.orderStatus !== 'accepted' : !scope.cart && /^(?:pending|rejected)$/.test(data.orderStatus || (line.orderProPending ? 'pending' : ''));   /* pas encore acceptée (ou vidée avant de l'être), ou note rouverte dont la cuisine a fini : aucun bon ANNULÉ */
          if (!unseen) printKitchenVoid(tableId, line, voidRequestId, scope, qtyBefore); if (typeof kitchenHeardVoid === 'function') kitchenHeardVoid(data, line);
          if (scope.cart) { currentOrder().replaceCart(reconcile(cart)); if (typeof saveVrapEdits === 'function') saveVrapEdits(); }
          else currentOrder().replaceTable(tableId, reconcile(tableOrders[tableId]));
          shift.cancels = (Number(shift.cancels) || 0) + 1;   // la ligne « Annulations » du Z (jamais comptée avant le 21 nov. 2026)
          try { persistShift(); } catch (_) {}
          currentOrder().patchLine(line, {}, ["cancelRequestId"]);
          toast(unseen ? `${line.name} retiré de la commande` : `${line.name} annulé en cuisine`);
          return;
        } catch (err) {
          toast(`Article conservé · ${tillWhy(err)}`);
          return;
        } finally {
          currentOrder().patchLine(line, { ["voidBusy"]: false });
          renderMenu();
          if (tableId) {
            if (mode === 'order') renderOrderPanel(tableId);
            else renderRightPanel(tableId);
          } else renderCart();
        }
      }

      /* Local demo: there is no kitchen server to notify. A paper kitchen
         still gets its slip. */
      printKitchenVoid(tableId, line, 'demo-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8), scope, qtyBefore);
      if (scope.cart) {
        currentOrder().replaceCart(applyGroupedLineQtyDelta(cart, line, -1)); if (typeof takeawayDropUnit === 'function') takeawayDropUnit(line, qtyBefore);
      } else {
        currentOrder().replaceTable(tableId, applyGroupedLineQtyDelta(tableOrders[tableId] || [], line, -1));
      }
      currentOrder().patchLine(line, { ["voidBusy"]: false });
      renderMenu();
      if (tableId) {
        try { persistShift(); } catch (_) {}
        if (mode === 'order') renderOrderPanel(tableId);
        else renderRightPanel(tableId);
      } else renderCart();
    }
