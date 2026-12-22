    function svPendingKey(id) {
      const merchant = (liveEmployeeState && liveEmployeeState.merchant) || svSlug() || 'store';
      const operator = (liveEmployeeState && (liveEmployeeState.staffId || liveEmployeeState.employeeId)) || currentUser || 'employee';
      return 'kiwi:service-pending-v1:' + merchant + ':' + operator + ':' + String(id);
    }

    function svReadPending(id) {
      let pending = svPendingBatches.get(id) || null;
      if (!pending) try { pending = JSON.parse(localStorage.getItem(svPendingKey(id)) || 'null'); } catch (_) {}
      if (!pending || !pending.ref || !Array.isArray(pending.lines) || !pending.lines.length) return null;
      /* Browse, 22 nov. : un lot de la veille, refusé, rejoué tel quel à chaque « Lancer » de la table 3. Passé 12 h, l'écran fait foi. */
      if (Date.now() - Number(pending.createdAt || 0) > SV_DRAFT_TTL) { svForgetPending(id); return null; }
      svPendingBatches.set(id, pending);
      svPendingRef.set(id, pending.ref);
      return pending;
    }

    function svWritePending(id, pending) {
      svPendingBatches.set(id, pending);
      svPendingRef.set(id, pending.ref);
      try { localStorage.setItem(svPendingKey(id), JSON.stringify(pending)); } catch (_) {}
    }

    function svDraftsKey() {
      const merchant = (liveEmployeeState && liveEmployeeState.merchant) || svSlug() || 'store';
      const operator = (liveEmployeeState && (liveEmployeeState.staffId || liveEmployeeState.employeeId)) || currentUser || 'employee';
      return 'kiwi:service-drafts-v1:' + merchant + ':' + operator;
    }

    function svDraftLines(id) {
      return (tableOrders[id] || []).filter((line) => line
        && line.sourceLocal === true
        && Number(line.sentQty || 0) < Number(line.qty || 0));
    }

    function svSaveDrafts() {
      const tablesOut = {};
      Object.keys(tableOrders).forEach((id) => {
        const lines = svDraftLines(id);
        if (lines.length) tablesOut[id] = lines;
      });
      try {
        if (!Object.keys(tablesOut).length) { localStorage.removeItem(svDraftsKey()); return; }
        localStorage.setItem(svDraftsKey(), JSON.stringify({ at: Date.now(), tables: tablesOut }));
      } catch (_) {
        /* Stockage saturé : le brouillon reste en mémoire et la saisie continue.
           On ne casse pas un service pour un quota. */
      }
    }

    function svTouchDrafts() {
      clearTimeout(svDraftTimer);
      svDraftTimer = setTimeout(svSaveDrafts, 400);
    }

    function svRestoreDrafts() {
      let saved = null;
      try { saved = JSON.parse(localStorage.getItem(svDraftsKey()) || 'null'); } catch (_) { saved = null; }
      if (!saved || !saved.tables || typeof saved.tables !== 'object') return 0;
      /* Un brouillon d'hier n'est plus une commande, c'est un piège : il
         referait surgir des plats que personne n'attend. */
      if (Date.now() - Number(saved.at || 0) > SV_DRAFT_TTL) {
        try { localStorage.removeItem(svDraftsKey()); } catch (_) {}
        return 0;
      }
      let restored = 0;
      Object.keys(saved.tables).forEach((id) => {
        const clean = (Array.isArray(saved.tables[id]) ? saved.tables[id] : []).filter((line) => line && line.name && Number(line.qty) > 0)
          .map((line) => ({ ...line, uid: line.uid || newLineUid(), sourceLocal: true }));
        if (!clean.length) return;
        const existing = tableOrders[id] || [], known = new Set(existing.map((line) => line && line.uid));
        tableOrders[id] = existing.concat(clean.filter((line) => !known.has(line.uid)));
        /* Un brouillon revenu reste à envoyer (sans ce drapeau, plus de « Lancer » après un rechargement) et le compteur d'uid repart après lui. */
        dirtyOrders.add(id); clean.forEach((line) => { const n = /^ln(\d+)$/.exec(line.uid); if (n && +n[1] > lineSeq) lineSeq = +n[1]; });
        restored += clean.length;
      });
      return restored;
    }

    function svForgetPending(id) {
      svPendingBatches.delete(id);
      svPendingRef.delete(id);
      try { localStorage.removeItem(svPendingKey(id)); } catch (_) {}
    }

    function serviceOrderInitials(name) {
      const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
      if (!parts.length) return '';
      return ((parts[0][0] || '') + (parts.length > 1 ? (parts[parts.length - 1][0] || '') : '')).toUpperCase();
    }

    function serviceOrderRef(order) {
      if (!order || order.number == null) return '';
      const n = String(order.number);
      if ((order.channel || 'kiwi') === 'kiwi') {
        const employeePrefix = serviceOrderInitials(order.server);
        if (employeePrefix) return employeePrefix + '-' + n;
        return (order.mode === 'takeout' ? 'OPD-' : 'OP-') + n;
      }
      return n;
    }

    /* Le numéro d'une addition est celui de la première commande ouverte de la visite EN COURS (nuit simulée 15 : réinstallée
       sans passer par « Libre » sur ce téléphone, la table 3 gardait le « ST-93 » de la tablée d'avant sur le reçu de la suivante). */
    function serviceTableOrderRef(tableId) {
      const table = tables[tableId], session = serviceTableSessions.get(tableId) || '';
      const orders = Array.from(serviceCanonicalOrders.values())
        .filter((order) => order && !order.paid && String(order.table) === String(tableId) && (!session || !order.session || String(order.session) === session))
        .sort((a, b) => Number(a.created_ts || 0) - Number(b.created_ts || 0));
      const ref = orders.length ? serviceOrderRef(orders[0]) : '';
      if (ref && table && table.orderNo !== ref) svSetTable(tableId, { orderNo: ref });
      return ref || (table && table.orderNo ? String(table.orderNo) : 'Commande');
    }

    function svSendOrderBatch(tableId) {
      const order = tableOrders[tableId] || [];
      let pending = svReadPending(tableId);
      const delta = [];
      /* Combien de lignes ATTENDENT réellement de partir, avant tout filtrage.
       * C'est la seule mesure qui permet de distinguer « il n'y avait rien à
       * envoyer » de « il y avait quelque chose et on n'a pas su le
       * construire » — deux situations que ce lot confondait, en annonçant la
       * seconde comme un succès. */
      let awaiting = 0;
      let dropped = 0;
      order.forEach((l) => { if (Math.max(0, (+l.qty || 0) - (+l.sentQty || 0)) > 0) awaiting++; });
      order.forEach((l, lineIndex) => {
        const dq = Math.max(0, (+l.qty || 0) - (+l.sentQty || 0));
        if (!dq || svCourseAsk('held', { tableId, l, all: order })) return;   /* service par plats : un plat d'un service plus tardif attend (serveur-courses.js) */
        /* Une ligne sans `id` ne peut pas être tarifée par le serveur (le prix
         * vient de la carte publiée, jamais de la tablette) : elle était
         * SILENCIEUSEMENT sautée. Elle ne partait pas en cuisine, et le lot
         * continuait comme si de rien n'était. On la compte pour pouvoir le
         * dire. */
        if (!l.id) { dropped++; return; }
        if (!l.uid) l.uid = 'svl-' + String(l.id) + '-' + lineIndex + '-' + Math.random().toString(36).slice(2, 9);
        const opts = Array.isArray(l.opts)
          ? l.opts.map(o => o && o.label).filter(Boolean).join(', ')
          : '';
        const visuals = Array.isArray(l.opts)
          ? l.opts.filter(o => o && (o.label || o.name || o.cn)).map(o => ({
              emoji: o.emoji || o.e || '',
              name: o.label || o.name || o.cn || '',
            }))
          : [];
        const linePayload = {
          id: l.id,
          uid: l.uid,
          name: l.name || '',
          qty: dq,
          unitPrice: Math.max(0, +l.price || +l.unitPrice || 0),
          options: opts,
          visuals: visuals,
          optionChoices: Array.isArray(l.opts)
            ? l.opts.map(o => ({ group: o.group, label: o.label }))
            : [],
          note: (l.note || '').trim(),
          station: l.station || '',
        };
        if (l.kind) linePayload.kind = l.kind;
        if (l.formulaUid) linePayload.formulaUid = l.formulaUid;
        if (l.formulaName) linePayload.formulaName = l.formulaName;
        if (l.slotLabel) linePayload.slotLabel = l.slotLabel;
        if (l.formulaSlotId) linePayload.formulaSlotId = l.formulaSlotId;
        if (l.lineId) linePayload.lineId = l.lineId;
        svCourseAsk('line', { payload: linePayload, l, all: order }); delta.push(linePayload);
      });
      if (!pending && delta.length) {
        pending = {
          ref: 'sv-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10),
          lines: delta.map((line) => ({ ...line })),
          baseSentQty: Object.fromEntries(delta.map((line) => [line.uid, Math.max(0, Number(
            (order.find((local) => local && local.uid === line.uid) || {}).sentQty || 0))])),
          createdAt: Date.now(), ...(svCourseAsk('pending', { tableId }) || {}),
        };
        svWritePending(tableId, pending);
      }
      /* ── LE FAUX SUCCÈS ───────────────────────────────────────────────────
       * Ici, ce lot renvoyait `{ ok: true, nothing: true }` — et l'appelant ne
       * regarde que `ok`. Résultat : « Table 4 · commande envoyée · cuisine »,
       * drapeau « non envoyée » effacé, retour au plan de salle… et RIEN n'est
       * parti. La cuisine n'a jamais vu le ticket, le serveur a la confirmation
       * écrite du contraire, et personne ne l'apprend avant que le client
       * réclame. C'est le défaut que le reste de ce fichier combat déjà pour
       * « Lancer la commande » ; il survivait dans sa propre sortie anticipée.
       *
       * Deux cas, et ils n'ont pas la même réponse :
       *  · des lignes attendaient mais aucune n'a pu être construite (pas
       *    d'`id`) ⇒ c'est un ÉCHEC. La table reste marquée non envoyée.
       *  · rien n'attendait ⇒ ce n'est pas un échec, mais ce n'est pas non plus
       *    un envoi : `nothing` remonte, et l'appelant ne doit pas annoncer la
       *    cuisine. */
      if (!pending) {
        if (dropped > 0) return Promise.resolve({ ok: false, error: 'unsendable-lines', dropped });
        return Promise.resolve({ ok: true, nothing: true, awaiting });
      }
      const slug = svSlug();
      if (!slug) return Promise.resolve({ ok: false, error: 'no-merchant' });
      /* Le lot est déjà écrit (svWritePending) : sans réseau, on le dit tout
         de suite au lieu d'attendre un délai ; il repartira au retour du
         réseau avec la même référence (svDrainPendingBatches). */
      if (svKnownOffline()) return Promise.resolve({ ok: false, error: 'offline' });
      return svFetchJson('/api/order/queue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          merchant: slug, create: true, mode: 'table', table: tableId,
          lines: pending.lines, ref: pending.ref, server: activeRole.fullName || activeRole.name || '', ...(pending.course ? { course: pending.course } : {}), ...(pending.following ? { following: pending.following } : {}),
          expectedSession: serviceTableSessions.get(tableId) || '',
          // Appending an independent ticket depends on the visit identity,
          // not seen_ts: every guest phone refreshes that heartbeat.
        }),
      }, SV_SEND_TIMEOUT_MS)
        .then(({ status, data: j }) => {
          if (status === 200 && j && j.ok) {
            /* Acknowledgement is per immutable line batch. A retry must not
               mark a newly-added line as sent merely because the ticket ref
               already exists. */
            const acknowledged = Array.isArray(j.lines) && j.lines.length ? j.lines : pending.lines;
            const currentPending = svReadPending(tableId);
            if (!currentPending || currentPending.ref !== pending.ref) {
              return { ok: false, error: 'pending-conflict' };
            }
            const currentOrder = tableOrders[tableId] || [];
            pending.lines.forEach((sentLine) => {
              const ack = acknowledged.find((line) => line && line.uid && line.uid === sentLine.uid)
                || acknowledged.find((line) => line && line.id === sentLine.id && line.lineId === sentLine.lineId);
              if (!ack) return;
              const qty = Math.max(0, Math.round(Number(ack.qty) || Number(sentLine.qty) || 0));
              const local = currentOrder.find((line) => line && line.uid === sentLine.uid)
                || currentOrder.find((line) => line && line.id === sentLine.id && line.lineId === sentLine.lineId);
              if (!local) return;
              const baseSentQty = pending.baseSentQty && Object.prototype.hasOwnProperty.call(pending.baseSentQty, sentLine.uid)
                ? Number(pending.baseSentQty[sentLine.uid]) || 0
                : Math.max(0, (Number(local.sentQty) || 0) - (Number(sentLine.qty) || 0));
              const wasSent = Number(local.sentQty) || 0;
              local.sentQty = Math.max(wasSent, Math.min(Number(local.qty) || 0, baseSentQty + qty));
              if (local.sentQty > wasSent) (local.unread || (local.unread = [])).push({ order: String(j.id || ''), qty: local.sentQty - wasSent, at: Date.now() });
            });
            const knownState = serviceStateVersion.get(tableId);
            serviceBillAwaiting.set(tableId, {
              after: Number(knownState && knownState.ts) || 0,
              until: Date.now() + 30000,
            });
            if (tables[tableId] && !tables[tableId].orderNo && j.number != null) {
              svSetTable(tableId, { orderNo: serviceOrderRef({
                number: j.number, mode: 'table', channel: 'kiwi',
                server: activeRole.fullName || activeRole.name || '',
              }) });
            }
            if (svReadPending(tableId)?.ref === pending.ref) svForgetPending(tableId);
            const result = {
              ok: true, number: j.number, dropped,
              reference: serviceOrderRef({
                number: j.number, mode: 'table', channel: 'kiwi',
                server: activeRole.fullName || activeRole.name || '',
              }),
              replayed: !!j.replayed, awaitingTill: j.status === 'pending',   // la caisse valide d'abord (features.serveurValidation)
            };
            /* Une ligne sans `id` ne partira jamais (déjà comptée dans `dropped`) : la relancer
               faisait répondre « NON envoyée » à un envoi dont la cuisine avait reçu le reste. */
            const remaining = currentOrder.some((line) => line && line.id && Math.max(0, (+line.qty || 0) - (+line.sentQty || 0)) > 0 && !svCourseAsk('held', { tableId, l: line, all: currentOrder }));
            if (!remaining) return result;
            return svSendOrderBatch(tableId).then((nextResult) => nextResult.ok ? result : nextResult);
          }
          if (status === 400 || (status === 409 && !(j && j.retry))) svForgetPending(tableId);   // refus définitif : rien n'est écrit, et ce lot figé échouerait pareil à chaque « Lancer » ; le prochain envoi part de l'écran, le toast nomme le plat
          return { ok: false, error: status >= 500 ? 'timeout' : ((j && j.error) || ('http-' + status)), names: ['unknown', 'unavailable', 'invalidOptions', 'archived', 'formulaOnly'].flatMap((k) => (j && Array.isArray(j[k]) ? j[k] : [])).filter(Boolean) };
        })
        /* Délai dépassé : le serveur a peut-être reçu le lot. Le lot garde sa
           référence, un nouvel essai sera reconnu comme le même envoi. */
        .catch((err) => ({ ok: false, error: (err && err.timeout) || !svKnownOffline() ? 'timeout' : 'offline' }));   // en ligne, une requête coupée a pu arriver : « gardée », jamais « NON envoyée »
    }

    /* Serialize sends per table. A second tap shares the first promise; the
       first request drains any line added while its ACK was in flight, and no
       ACK can mutate a later pending batch. */
    function svSendOrder(tableId) {
      if (svBrowseMode()) return Promise.resolve({ ok: false, error: 'browse-mode' });
      if (svSendFlights.has(tableId)) return svSendFlights.get(tableId);
      const previous = svSendFlights.get(tableId) || Promise.resolve();
      const run = previous.catch(() => {}).then(() => svSendOrderBatch(tableId));
      const tracked = run.finally(() => {
        if (svSendFlights.get(tableId) === tracked) svSendFlights.delete(tableId);
      });
      svSendFlights.set(tableId, tracked);
      return tracked;
    }

    /* ---------- Generated orders for occupied tables ---------- */
    /* For tables without a seedOrder, generate a plausible order from menu (deterministic) */
    function buildInitialOrder(id, t) {
      if (!SV_DEMO) return [];
      if (seedOrders[id]) return seedOrders[id].map(l => ({ ...l }));
      if (t.status === 'khawya') return [];
      /* Une table réelle sans commande saisie est vide. La suite invente des
         lignes à partir de la carte de démo — inoffensif en vitrine, faux chez
         un client. */
      const seed = parseInt(id.replace('T',''), 10);
      const lines = [];
      const mains = menuItems.filter(m => ['tajines','couscous','pastillas'].includes(m.cat));
      const drinks = menuItems.filter(m => m.cat === 'boissons');
      const starters = menuItems.filter(m => m.cat === 'entrees');
      const main = mains[seed % mains.length];
      lines.push({ id: main.id, name: main.name, qty: t.covers, price: main.price });
      const drink = drinks[seed % drinks.length];
      lines.push({ id: drink.id, name: drink.name, qty: t.covers, price: drink.price });
      if (seed % 2 === 0) {
        const st = starters[seed % starters.length];
        lines.push({ id: st.id, name: st.name, qty: 1, price: st.price });
      }
      return lines;
    }

    function markDirty(tableId) {
      if (!tableId) return;
      dirtyOrders.add(tableId); if (window.KiwiMenuPromos && window.KiwiMenuPromos.deals && tableOrders[tableId]) window.KiwiMenuPromos.deals.settle(null, { [tableId]: tableOrders[tableId] }, { local: true });   /* « 2 pour 1 » sur le brouillon du serveur, avant l'envoi */
      clearTimeout(serviceDraftTimers.get(tableId));
      serviceDraftTimers.set(tableId, setTimeout(() => {
        serviceDraftTimers.delete(tableId);
        const t = tables[tableId];
        if (t && (t.status === 'khawya' || t.status === 'khlass') && (tableOrders[tableId] || []).length) svSetTable(tableId, { status: 'ka-yaklo', paidAt: undefined });   // a basket on a free or paid table is a new party: never publish « libre »/« réglée » under it (night 15: « Table réglée », no « Lancer »)
        if (t) publishServiceTableState(tableId, t.status, t.covers, false);
      }, 300));
    }

    /* LES LIGNES D'UNE TABLE ONT UN PROPRIÉTAIRE (rework serveur, étape 6). Le menu, la fiche de
       table, l'annulation d'une ligne, « Lancer » et la fin de service écrivaient chacun tableOrders
       et dirtyOrders à la main. Ils passent ici : poser les lignes (null les oublie avec leur
       « à envoyer »), en ajouter une, dire qu'elles sont parties ; markDirty dit qu'elles attendent.
       La relecture et la vie d'une visite (sync.js) restent l'autre écrivain : elles posent ce que
       la caisse sait. tools/serveur-state-owners-test.mjs tient les deux. */
    function svSetTableLines(tableId, lines) {
      if (lines == null) { delete tableOrders[tableId]; dirtyOrders.delete(tableId); return []; }
      tableOrders[tableId] = lines;
      return lines;
    }
    function svAddLine(tableId, line) {
      if (line && !line.typedAt) line.typedAt = Date.now();   // l'heure (téléphone) où le plat est tapé : sync.js sait ainsi s'il précède le règlement de la tablée
      (tableOrders[tableId] || (tableOrders[tableId] = [])).push(line);
      return line;
    }
    function svLinesSent(tableId) { dirtyOrders.delete(tableId); }

    function ensureTableOrder(id) {
      if (!tableOrders[id]) {
        const t = tables[id];
        tableOrders[id] = buildInitialOrder(id, t).map(l => ({
          uid:   newLineUid(),
          id:    l.id || '',
          name:  l.name,
          price: l.price,
          qty:   l.qty, sentQty: l.qty,   // commande d'exemple déjà en cuisine
          note:  '',
        }));
      }
      return tableOrders[id];
    }

    function getTableTotal(id) {
      const o = tableOrders[id] || buildInitialOrder(id, tables[id]);
      const bill = o.reduce((s, l) => s + l.price * l.qty, 0);
      const credit = Math.max(0, Number(serviceVisitCredit.get(id)) || 0);
      if (!credit) return bill;
      return Math.max(0, Math.round(bill * 100) - credit) / 100;
    }

