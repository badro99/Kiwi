function serviceNorm(value) {
      let s = String(value || '').trim().toLowerCase();
      try { s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch (_) {}
      return s.replace(/\s+/g, ' ');
    }

function serviceTableId(value) {
      const wanted = serviceNorm(value).replace(/^table\s*/, '').replace(/^t(?=\d+$)/, '');
      return Object.keys(tables).find((id) => serviceNorm(id).replace(/^t(?=\d+$)/, '') === wanted) || '';
    }

function loadServiceHistory() {
      const key = 'kiwi-service-notifications:' + ((liveEmployeeState && liveEmployeeState.merchant) || svSlug() || 'store') + ':' + (currentUser || 'employee');
      if (serviceHistoryKey === key) return;
      serviceHistoryKey = key;
      serviceNotifications.length = 0;
      serviceEventSeen.clear();
      try {
        const saved = JSON.parse(localStorage.getItem(key) || '[]');
        (Array.isArray(saved) ? saved : []).slice(0, 100).forEach((item) => {
          if (!item || !item.id) return;
          item.unread = false;
          serviceNotifications.push(item);
          serviceEventSeen.add(item.id);
        });
      } catch (_) {}
    }

function saveServiceHistory() {
      if (!serviceHistoryKey) return;
      /* Au-delà des 100 dernières, les plus anciennes ne disparaissent plus :
         elles passent dans l'archive de cet appareil, même cloison marchand +
         employé que l'historique, 500 au plus, plus récentes d'abord. Le
         centre de notifications les relit avec « Voir plus ». */
      if (serviceNotifications.length > 100) {
        const archiveKey = serviceHistoryKey + ':archive';
        let saved = [];
        try { saved = JSON.parse(localStorage.getItem(archiveKey) || '[]'); } catch (_) {}
        const kept = (Array.isArray(saved) ? saved : []).filter((item) => item && item.id);
        const seen = new Set(kept.map((item) => item.id));
        const all = serviceNotifications.slice(100).filter((item) => item && item.id && !seen.has(item.id))
          .map((item) => ({ ...item, unread: false })).concat(kept);
        /* Pleine, l'archive se resserre (les plus anciennes partent) avant d'abandonner.
           Un vrai refus se dit UNE fois : le message revenait à chaque notice, toute
           la soirée (rework serveur, étape 10). */
        if ([500, 100].some((n) => { try { localStorage.setItem(archiveKey, JSON.stringify(all.slice(0, n))); return true; } catch (_) { return false; } })) {
          serviceNotifications.splice(100); saveServiceHistory.archiveWarned = false;
        } else if (!saveServiceHistory.archiveWarned) { saveServiceHistory.archiveWarned = true; toast(employeePick('Notifications non sauvegardées sur cet appareil. Gardez cette page ouverte.', 'Notifications could not be saved on this device. Keep this page open.', 'تعذر حفظ الإشعارات على هذا الجهاز. أبقِ الصفحة مفتوحة.')); }
      }
      let durable = true; try { localStorage.setItem(serviceHistoryKey, JSON.stringify(serviceNotifications.slice(0, 100))); } catch (_) { durable = false; } if (durable !== serviceHistoryDurable) { serviceHistoryDurable = durable; if (!durable) toast(employeePick('Notifications non sauvegardées sur cet appareil. Gardez cette page ouverte.', 'Notifications could not be saved on this device. Keep this page open.', 'تعذر حفظ الإشعارات على هذا الجهاز. أبقِ الصفحة مفتوحة.')); try { window.dispatchEvent(new CustomEvent('kiwi:local-save', { detail: { store: 'service-history', key: serviceHistoryKey, durable } })); } catch (_) {} }   // r22 serveur#B0 : l'historique refusé le dit une fois, son état est tenu (serviceHistoryDurable) et annoncé à chaque changement, retour compris
    }

async function publishServiceTableState(id, status, covers, closeSession) {
      if (svBrowseMode()) return { ok: false, error: 'browse-mode' };
      const merchant = (liveEmployeeState && liveEmployeeState.merchant) || svSlug();
      if (!merchant || SV_DEMO) return { ok: !!SV_DEMO, demo: !!SV_DEMO };
      let closeData = null;
      if (closeSession) {
        try {
          /* Close the canonical visit FIRST. Publishing "free" while its
             OrderPro session is still open lets the next queue poll reopen the
             table. The two requests used to race and the UI announced success
             without checking either one. */
          const response = await svFetchJson('/api/order/queue', {
            method: 'POST', credentials: 'same-origin', cache: 'no-store',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ merchant, closeTable: id, closedBy: 'service',
              expectedSession: serviceTableSessions.get(id) || '',
              expectedRevision: serviceTableSessionRevisions.get(id) || undefined }),
          });
          closeData = response.data;
          if (!response.ok || !closeData || !closeData.ok) {
            return { ok: false, error: (closeData && closeData.error) || ('close-' + response.status) };
          }
        } catch (err) { return { ok: false, error: err && err.timeout ? 'timeout' : 'offline' }; }
      }
      try {
        const response = await svFetchJson('/api/service/events', {
          method: 'POST', credentials: 'same-origin', cache: 'no-store',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ merchant, state: {
            table: id, status, covers: Math.max(0, Number(covers) || 0),
            syncVersion: SERVICE_BILL_SYNC_VERSION,
            /* Plus de `lines`. Ce document dit qui est assis, pas ce qu'il a
               commandé — l'addition vient de la file. Les envoyer entretenait
               une seconde vérité vivante. */
          } }),
        });
        const data = response.data; if (data && Array.isArray(data.events)) { loadServiceHistory(); data.events.forEach((e) => { if (e && e.id) serviceEventSeen.add(e.id); }); }   // son propre geste ne revient pas en avis
        return {
          ok: !!(response.ok && data && data.ok),
          error: response.ok ? (data && data.error) : ('state-' + response.status),
          unpaid: Number(closeData && closeData.unpaid) || 0,
          sessionClosed: !!closeData,
        };
      } catch (err) {
        return { ok: false, error: err && err.timeout ? 'timeout' : 'offline', sessionClosed: !!closeData,
          unpaid: Number(closeData && closeData.unpaid) || 0 };
      }
    }

async function setTableLock(id, action) {
      const merchant = (liveEmployeeState && liveEmployeeState.merchant) || svSlug();
      if (!merchant || SV_DEMO || !id) return;
      try {
        const response = await (await import('../request-deadline.mjs?v=1')).deadlineFetch('/api/service/events', {
          method: 'POST', credentials: 'same-origin', cache: 'no-store',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            merchant,
            lock: {
              table: id,
              action: action || 'acquire',
              actor: activeRole.fullName || activeRole.name || 'Serveur'
            }
          })
        });
        const data = await response.json(); return { ok: !!(response.ok && data && data.ok), error: response.ok ? data?.error : 'lock-' + response.status }; } catch (error) { return { ok: false, error: error?.code === 'request-timeout' ? 'timeout' : 'offline' }; }
    }

function serviceNotify(title, body, meta) {
      const noticeId = (meta && meta.id) || ('notice-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7));
      loadServiceHistory();
      if (serviceEventSeen.has(noticeId)) return;
      serviceEventSeen.add(noticeId);
      const quiet = !!(meta && meta.quiet); /* rattrapage (1re lecture, ou avis de plus de 5 min) : rangé, sans toast ni pastille ; sinon chaque connexion rejouait tout, « Table libérée » vingt fois (Jon's Burgers, 3 déc.) */
      serviceNotifications.unshift({
        id: noticeId,
        title: String(title || 'Notification'), body: String(body || ''),
        table: String(meta && meta.table || ''), type: String(meta && meta.type || 'service'),
        ts: Number(meta && meta.ts) || Date.now(), unread: !quiet && currentTab !== 'notifications',
      });
      saveServiceHistory();
      if (serviceNotifications.length > 100) serviceNotifications.length = 100;
      if (!quiet && currentTab !== 'notifications') serviceUnread++;
      try { renderNotifications(); } catch (_) {}
      updateNotificationBadge(); if (quiet) return;
      toast(body ? `${employeeTranslation(title)} · ${employeeTranslation(body)}` : title, 4200);
      try {
        if (window.Notification && Notification.permission === 'granted' && document.visibilityState !== 'visible') {
          new Notification(employeeTranslation(title), { body: body ? employeeTranslation(body) : '', tag: 'kiwi-service-' + title + '-' + body });   // la langue du serveur, comme l'avis
        }
      } catch (_) {}
    }

async function pollServiceOrders(merchant, since) {
      const orders = [];
      let cursor = null;
      for (let page = 0; page < 100; page++) {
        if (merchant !== svSlug() || !shiftStart) return null;
        const url = '/api/order/queue?merchant=' + encodeURIComponent(merchant)
          + '&since=' + encodeURIComponent(since) + '&role=service'
          + (cursor ? '&cursor=' + encodeURIComponent(JSON.stringify(cursor)) : '');
        const response = await svFetchJson(url, {
          credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' },
        }, SV_POLL_TIMEOUT_MS);
        if (!response.ok) return null;
        const data = response.data;
        if (!data || !data.ok || data.ordersAvailable === false) return null;
        orders.push(...(Array.isArray(data.orders) ? data.orders : []));
        if (!data.nextCursor) return { ...data, orders };
        cursor = data.nextCursor;
      }
      return null; // never present a partial queue as a complete one
    }

function ingestServiceOrders(data, asked) {
      if (!data || !data.ok || data.ordersAvailable === false) return;
      serviceOrderSince = data.now || serviceOrderSince;
      serviceCanonicalReady = true;
      serviceMineTables.clear();
      servicePausedTables.clear();
      ((data.service && data.service.mineTables) || []).forEach((id) => serviceMineTables.add(serviceTableId(id) || String(id)));
      ((data.service && data.service.pausedTables) || []).forEach((id) => servicePausedTables.add(serviceTableId(id) || String(id)));
      serviceTableSessions.clear();
      serviceTableSessionRevisions.clear();
      serviceVisitCredit.clear();
      /* « En cours · N mn » vient de l'heure d'ouverture que le serveur a
         écrite (`opened_ts`), pas d'un compteur local. Le compteur repartait
         de zéro à chaque rechargement, et une table ouverte depuis une heure
         par un collègue ou par la caisse affichait « 0 mn » ; un téléphone
         verrouillé, dont setInterval est suspendu, prenait du retard. On
         oublie l'heure de toute table avant de relire les sessions vivantes :
         une table sans session retombe sur le compteur, jamais sur une heure
         périmée. */
      Object.keys(tables).forEach((k) => { delete tables[k].openedTs; });
      (data.sessions || []).forEach((session) => {
        if (!session || session.mode !== 'table') return;
        const id = serviceTableId(session.table);
        if (id && session.id) {
          serviceTableSessions.set(id, String(session.id));
          serviceTableSessionRevisions.set(id, Number(session.seen_ts) || 0);
          if (Number(session.creditCents) > 0) serviceVisitCredit.set(id, Math.round(Number(session.creditCents)));
          else serviceVisitCredit.delete(id);
          if (tables[id] && Number(session.opened_ts) > 0) {
            tables[id].openedTs = Number(session.opened_ts);
            tables[id].elapsed = Math.max(0, Math.floor((Date.now() - tables[id].openedTs) / 60000));
          }
        }
        const canonical = serviceStateVersion.get(id);
        /* Un instantané qui ferme la table (libre, réglée) mais plus ancien que la visite ouverte parle de la tablée
           d'avant : les deux heures viennent du serveur (étape 11, nuit simulée : table « Réglée » à 0 MAD, nouvelle tablée refusée). */
        const before = canonical && (canonical.status === 'khawya' || canonical.status === 'khlass') && Math.max(Number(session.opened_ts) || 0, Number(session.placed_ts) || 0) > (Number(canonical.ts) || 0);   /* placed_ts : une addition déplacée sur une table réglée plus tôt est une nouvelle tablée ici (Browse, 7 déc. 2026) */
        if (id && tables[id] && ((tables[id].status === 'khawya' && !(canonical && canonical.status === 'khawya'))
          || (before && (tables[id].status === 'khawya' || tables[id].status === 'khlass')))) {
          tables[id].status = 'ka-yaklo'; delete tables[id].paidAt;
        }
      });
      /* A read that left before this phone opened a table predates its visit: keep the visit (svStartTableVisit). */
      Object.keys(tables).forEach((id) => { const h = tables[id].openedHere; if (h && h.at > (asked || Infinity) && !serviceTableSessions.has(id)) { serviceTableSessions.set(id, h.session); serviceTableSessionRevisions.set(id, h.revision); if (h.openedTs) tables[id].openedTs = h.openedTs; } });
      try { svRecoverAfterIngest(); } catch (_) {}
      serviceReopenedBills.clear();
      serviceReopenedBillsAvailable = data.reopenedBillsAvailable !== false;
      (data.reopenedBills || []).forEach((bill) => {
        const id = serviceTableId(bill && bill.table);
        if (id && bill && String(bill.session || '') === serviceTableSessions.get(id)) {
          serviceReopenedBills.set(id, bill);
        }
      });
      (data.orders || []).concat((data.expired || []).map((o) => ({ ...o, status: 'rejected' }))).forEach((order) => {   /* refusée à la caisse : seulement dans « expired » */
        if (!order || !order.id) return;
        const before = serviceOrderStatus.get(order.id) || '';
        serviceOrderStatus.set(order.id, order.status);
        const table = serviceTableId(order.table) || order.table || '';
        if (order.mode === 'table' && table) {
          if (order.status === 'rejected' || order.paid) serviceCanonicalOrders.delete(order.id);
          else {
            serviceCanonicalOrders.set(order.id, { ...order, table }); svCourseAsk('fire-request', { order, table });   /* le chef a lancé un service */
            if (tables[table] && !tables[table].orderNo) tables[table].orderNo = serviceOrderRef(order);
          }
        }
        const shouldNotify = !isEmployeePaused() && (serviceMineTables.has(table) || servicePausedTables.has(table));
        if (shouldNotify && order.status === 'pending' && before !== 'pending') {
          serviceNotify(`Table ${table}`, `nouvelle commande ${serviceOrderRef(order)}`.trim(), { table, type: 'orderpro', id: 'order-' + order.id + '-pending', ts: order.updated_ts });
        } else if (shouldNotify && order.status === 'ready' && before !== 'ready') {
          serviceNotify(`Table ${table}`, `commande ${serviceOrderRef(order)} prête`.trim(), { table, type: 'ready', id: 'order-' + order.id + '-ready', ts: order.updated_ts });
        }
      });
      /* La file d'un serveur ne renvoie que les commandes de la visite OUVERTE : une commande payée avec sa visite n'y revient
         jamais « payée ». Réglée à la caisse et réinstallée en cinq secondes, la table gardait la commande d'avant, et le téléphone
         l'encaissait une seconde fois (nuit simulée 6 : 427 MAD pour 181,50). Les visites fermées sont dans chaque réponse. */
      const closedVisits = new Set((data.closedSessions || []).map((s) => String((s && s.id) || '')).filter(Boolean));
      if (closedVisits.size) Array.from(serviceCanonicalOrders.entries()).forEach(([orderId, order]) => { if (order && order.session && closedVisits.has(String(order.session))) serviceCanonicalOrders.delete(orderId); });
      /* Rebuild the SENT part of every bill from the canonical order queue.
         Ready/accepted notifications are status changes only; they cannot
         append items. This also removes any old fabricated snapshot that was
         already stored in service-events but has no KDS/order counterpart. */
      Object.keys(tableOrders).forEach((table) => svShedReadLines(table, asked));
      Object.keys(tables).forEach((table) => reconcileCanonicalServiceBill(table));
      svWhenIdle('all', () => { try { renderAll(); } catch (_) {} }); import('./open-table-follow.mjs?v=4').then((m) => { m.releaseVoidedShares(data.sessions); m.followOpenTable(); }).catch(() => {});   // la salle sous le doigt, puis l'écran de table ouvert (fermé ailleurs, addition changée)
    }

function reconcileCanonicalServiceBill(table) {
      if (!serviceCanonicalReady || !tables[table]) return;
      const canonical = [];
      serviceCanonicalOrders.forEach((order) => {
        if (String(order.table) !== String(table)) return;
        (order.lines || []).forEach((line, index) => canonical.push({
          uid: 'order-' + order.id + '-' + index,
          canonicalUid: line.uid || line.id || '',
          cloudKey: 'order:' + order.id + ':' + index,
          orderId: order.id,
          id: line.id || '', name: line.name || 'Article',
          price: Math.max(0, Number(line.unitPrice) || 0),
          ...(line.promo && line.promo.id ? { promo: line.promo } : {}),
          qty: Math.max(1, Number(line.qty) || 1),
          sentQty: Math.max(1, Number(line.qty) || 1),
          note: line.note || '',
          kind: line.kind || '',
          formulaUid: line.formulaUid || '',
          formulaName: line.formulaName || '',
          slotLabel: line.slotLabel || '',
          formulaSlotId: line.formulaSlotId || '',
          lineId: line.lineId || '', ...(line.crs ? { crs: line.crs } : {}),
          opts: Array.isArray(line.visuals) ? line.visuals.map((visual) => ({
            group: visual.group || '', label: visual.label || '',
            p: Math.max(0, Number(visual.price) || 0), emoji: visual.emoji || '',
          })) : [],
          sourceCanonical: true,
          voidPending: !!line.voidAlert,
        }));
      });
      /* Keep only THIS phone's not-yet-sent draft. A line hydrated from caisse
         is never a local draft (`sourceCaisse`), so an orphan 373 MAD snapshot
         cannot survive merely because its quantities look sent. A dish the
         kitchen accepted stays until the queue shows it (svShedReadLines). */
      svShedReadLines(table);
      const localDraft = (tableOrders[table] || []).filter((line) =>
        line.sourceLocal === true
        && (Number(line.sentQty || 0) < Number(line.qty || 0) || (Number(line.qty) > 0 && (line.unread || []).length > 0)));
      tableOrders[table] = canonical.concat(localDraft);
      if (!canonical.length && !localDraft.length && tables[table].status === 'ka-yaklo') {
        /* Occupancy may still be real (clients seated), only the invented bill
           is removed. Never close the table from a missing order alone. */
        tables[table].elapsed = Math.max(0, Number(tables[table].elapsed) || 0);
      }
    }

function ingestServiceEvents(data, asked) {
      if (!data || !data.ok) return; const catchUp = !serviceEventSince;
      serviceEventSince = data.now || serviceEventSince;
      window.KiwiServiceRequests?.ingest(data, {
        merchant: svSlug(), notify: toast, refresh: pollServiceSync,
        openTable: value => { const id = serviceTableId(value); if (svBrowseMode()) return; if (id && tables[id]) { setTab('tables'); openTableDetail(id); } },
      });
      if (data.locks && typeof data.locks === 'object') serviceTableLocks = data.locks;
      Object.keys(data.states || {}).forEach((key) => {
        const state = data.states[key] || {};
        const id = serviceTableId(state.table || key) || String(state.table || key);
        if (!tables[id]) return;
        if (tables[id].openedHere && tables[id].openedHere.at > (asked || Infinity)) return;   // read before this phone opened the table: the previous party's « Libre » (nuit simulée 10, svStartTableVisit)
        /* Service states are snapshots, not permanent table history. The till
           itself expires a saved service after twelve hours; the phone must
           use the same boundary or yesterday's occupied tables reappear on a
           fresh clock-in merely because the page was reloaded. */
        if (Number(state.ts) && Number(state.ts) < Date.now() - 12 * 60 * 60 * 1000) return;
        /* Employee drafts from a PREVIOUS attendance period do not belong to a
           newly clocked-in phone. A real open bill is continuously owned and
           echoed by the caisse (`source: caisse`), so it still crosses shift
           changes; an orphan employee-only snapshot does not get resurrected
           merely because another account signs in on the same device. */
        const currentShiftStart = shiftStart instanceof Date ? shiftStart.getTime() : 0;
        if (state.source === 'employee' && currentShiftStart
          && Number(state.ts || 0) < currentShiftStart) return;
        /* Versions before v2 could publish the sample bill that booted with
           this single-file demo into a real restaurant. Those poisoned states
           are exactly the bills that reappear after refresh. Never hydrate a
           live phone from any legacy bill payload; a current caisse snapshot
           or a new employee action replaces it normally. */
        const legacyBillState = Array.isArray(state.lines)
          && Number(state.syncVersion || 0) < SERVICE_BILL_SYNC_VERSION;
        if (legacyBillState) {
          serviceStateVersion.set(id, {
            status: 'khawya', ts: Number(state.ts) || 0,
            source: 'legacy-cleanup', hasLines: true,
          });
          tables[id].status = 'khawya';
          tables[id].elapsed = 0;
          delete tables[id].orderNo;
          tableOrders[id] = [];
          return;
        }
        if ((state.status === 'khawya' || state.status === 'khlass') && serviceTableSessions.has(id)
          && (Number(tables[id].openedTs) > (Number(state.ts) || 0)   // la tablée d'avant : la visite ouverte depuis gagne (voir ingestServiceOrders)
            || Array.from(serviceCanonicalOrders.values()).some((o) => o && !o.paid && o.status !== 'rejected' && String(o.table) === String(id) && String(o.session || '') === serviceTableSessions.get(id)))) return;   // nuit 18 : la file tient une commande non payée de la visite ouverte ; un « Réglée »/« Libre » de salle n'y touche pas (la file se lit depuis un curseur, la commande jetée ne revenait plus), c'est la file qui la dira payée
        serviceStateVersion.set(id, {
          status: state.status, ts: Number(state.ts) || 0, source: state.source || '',
          hasLines: Array.isArray(state.lines),
        });
        tables[id].status = state.status || tables[id].status; if (state.status === 'khlass') tables[id].paidAt = Number(state.ts) || tables[id].paidAt || Date.now();
        if (state.covers) tables[id].covers = state.covers;
        const awaiting = serviceBillAwaiting.get(id);
        const stateTs = Number(state.ts) || 0;
        if (awaiting && (stateTs > awaiting.after || Date.now() > awaiting.until)) serviceBillAwaiting.delete(id);
        /* ── L'INSTANTANÉ NE FABRIQUE PLUS D'ADDITION ────────────────────────
         * Ce bloc reconstruisait des lignes à partir de `state.lines` tant que
         * la file n'avait pas répondu. C'était la DERNIÈRE porte par laquelle un
         * document partagé pouvait devenir une addition — et donc la dernière
         * source des factures fantômes au démarrage : une table qui s'ouvre
         * avec des articles que personne n'a commandés, parce qu'un instantané
         * ancien, écrit par un autre appareil, arrivait avant la file.
         *
         * L'addition n'a plus qu'une source : la file des commandes. Le temps
         * qu'elle réponde — une seconde ou deux — la table s'affiche occupée
         * (le statut, lui, appartient bien à cet instantané) avec une addition
         * vide. Montrer « rien, pour l'instant » est honnête ; montrer des
         * articles peut-être faux ne l'est pas, et c'est ce qu'on encaissait. */
        if (serviceCanonicalReady) reconcileCanonicalServiceBill(id);
        if (state.status === 'khawya' || state.status === 'khlass') {
          tables[id].elapsed = 0;
          delete tables[id].orderNo;
          Array.from(serviceCanonicalOrders.entries()).forEach(([orderId, order]) => {
            if (String(order.table) === String(id)) serviceCanonicalOrders.delete(orderId);
          });
          /* Nuit simulée 15 : la tablée d'avant réglée à la caisse pendant que le serveur tapait la suivante. Les plats tapés
             APRÈS ce règlement, jamais envoyés, sont à la nouvelle tablée : ils restent, et la table reste occupée (sinon ils
             disparaissaient). Un plat tapé avant (un café abandonné de la tablée réglée) part avec elle : il ne rouvre pas la
             table. L'heure du règlement est celle du serveur, ramenée à l'horloge du téléphone par la réponse (data.now est
             l'heure du serveur moins CURSOR_LAG_MS, 2 s, functions/api/order/_lib.js). */
          const settledHere = (Number(state.ts) || 0) - (Number(data.now) > 0 ? Number(data.now) + 2000 - Date.now() : 0);
          const typed = (tableOrders[id] || []).filter((l) => l && !(Number(l.sentQty) > 0) && (Number(l.qty) || 0) > 0 && Number(l.typedAt) > settledHere);
          tableOrders[id] = typed;
          if (typed.length) { tables[id].status = 'ka-yaklo'; delete tables[id].paidAt; dirtyOrders.add(id); }
        }
      });
      (data.events || []).forEach((event) => {
        if (!event || serviceEventSeen.has(event.id)) return;
        if (event.guestRequest) { serviceEventSeen.add(event.id); return; } const quiet = catchUp || Date.now() - (Number(event.ts) || 0) > 300000;
        const id = serviceTableId(event.table) || event.table;
        if (event.type === 'table-seated' && tables[id]) {
          /* Une app rouverte relit aussi les avis passés : « installé » d'une tablée partie depuis ne rouvre pas sa table
             (22 déc. 2026). L'état de la table, plus récent que l'avis, a déjà parlé. */
          if (!Object.entries(data.states || {}).some(([k, s]) => s && (serviceTableId(s.table || k) || String(s.table || k)) === id && Number(s.ts) > Number(event.ts))) {
            tables[id].status = 'a-commander'; tables[id].covers = event.covers || tables[id].covers; tables[id].elapsed = 0;
          }
          serviceNotify(`Table ${id}`, `${event.customer || 'Clients'} installé${event.covers ? ` · ${event.covers} pers.` : ''} · menus à apporter`, { table: id, type: event.type, id: event.id, ts: event.ts, quiet });
          return;
        }
        if (event.type === 'guest-call') {
          const asks = { water: 'Demande de l’eau', bread: 'Demande du pain', napkins: 'Demande des serviettes', 'clear-table': 'Demande de débarrasser' };
          serviceNotify(`Table ${id}`, asks[event.action] || 'Appelle un serveur', {
            table: id, type: event.type, id: event.id, ts: event.ts, quiet,
          });
          return;
        }
        if (event.type !== 'table-state') { serviceEventSeen.add(event.id); return; }
        const messages = {
          'a-commander': 'Clients installés · menus à apporter',
          'ka-yaklo': 'Table ouverte · commande en cours',
          'bgha-ykhlass': 'Addition demandée',
          'ka-tkhdam': 'Paiement en cours',
          'khlass': 'Addition réglée',
          'khawya': 'Table libérée',
        };
        if (messages[event.status]) serviceNotify(`Table ${id}`, messages[event.status], { table: id, type: event.status, id: event.id, ts: event.ts, quiet });
      });
      svWhenIdle('all', () => { try { renderAll(); } catch (_) {} });
    }

function pollServiceSync() {
      if (SV_DEMO || !shiftStart || !liveEmployeeState) return;
      const merchant = liveEmployeeState.merchant || svSlug();
      if (!merchant) return;
      /* Every clocked-in role needs live attendance and manager messages. Only
         floor-service roles continue into orders, tables and KDS events. */
      const restricted = !!activeRole.restricted;
      if (window.KiwiEmployeeLive) {
        KiwiEmployeeLive.refresh().then((data) => {
          applyEmployeeLive(data);
          activeRole = resolveRole('');
          applyRoleToMain();
          if (!activeRole.tabs.includes(currentTab)) setTab(activeRole.defaultTab);   // un poste changé au tableau de bord pendant le service
          svWhenIdle('all', () => { try { renderAll(); } catch (_) {} });
          /* Un rôle sans plan de salle n'a que cette lecture pour savoir s'il
             est à jour. */
          if (restricted) svSyncMark(true);
        }).catch((err) => {
          if (err && err.status === 401) { endRevokedSession(); return; }
          if (restricted) svSyncMark(false);
        });
      }
      if (restricted) return;
      /* Menu edits made by the owner on another device reach the service app
         on the same short live-sync cadence as orders and table events.
         svFetchCarte shares an in-flight read and skips a fresh one. */
      try { svFetchCarte(); } catch (_) {}
      /* ── Une erreur de synchro n'est plus avalée ───────────────────────────
         Les deux lectures (événements de salle, puis file des commandes) ont
         chacune un délai. Le tour ne compte comme une synchro réussie que si
         les DEUX ont répondu ; sinon l'en-tête le dit (svSyncMark), avec
         l'heure de la dernière mise à jour réelle. */
      const asked = Date.now();   // a table this phone opens after this instant is newer than both answers
      svFetchJson('/api/service/events?merchant=' + encodeURIComponent(merchant) + '&since=' + serviceEventSince, {
        credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' },
      }, SV_POLL_TIMEOUT_MS).then((r) => (r.ok ? r.data : null)).then((events) => {
        if (merchant !== svSlug() || !shiftStart) return SV_POLL_SKIP;
        ingestServiceEvents(events, asked);
        return pollServiceOrders(merchant, serviceOrderSince).then((orders) => ({ events, orders }));
      }).then((res) => {
        if (res === SV_POLL_SKIP) return;
        ingestServiceOrders(res.orders, asked);
        const synced = !!(res.events && res.events.ok && res.orders && res.orders.ok); svSyncMark(synced); if (synced) { try { svDrainPendingBatches(); } catch (_) {} }
      }).catch(() => { svSyncMark(false); });
      servicePlanTick++;
      /* Team, schedule and floor assignments share this six-second live loop.
         Eighteen seconds was long enough for a newly assigned table to look
         broken during service even though the cloud write had succeeded. */
    }

function svSyncMark(ok) {
      const wasFailing = svSync.failing;
      if (ok) { svSync.lastOkAt = Date.now(); svSync.failing = false; }
      else svSync.failing = true;
      svRenderSyncStatus();
      /* La ligne au-dessus du plan dépend de cet état : on la redessine quand
         il change, sans attendre (et sans repeindre sous le doigt). */
      if (wasFailing !== svSync.failing && currentTab === 'tables') {
        svWhenIdle('tables', () => { try { renderTables(); } catch (_) {} });
      }
    }

function svSyncReset() {
      svSync.lastOkAt = 0; svSync.failing = false; svSync.resumedAt = 0;
      svRenderSyncStatus();
    }

function svDataStale() {
      if (SV_DEMO || !shiftStart || !liveEmployeeState) return false;
      if (svKnownOffline() || svSync.failing) return true;
      if (!svSync.lastOkAt) return false;          // premier tour en cours : la ligne des tables le dit
      /* Un téléphone verrouillé ne sonde pas : on ne compte le silence qu'à
         partir du retour à l'écran. */
      const cadence = (window.KiwiLiveSocket && KiwiLiveSocket.live && KiwiLiveSocket.live()) ? SERVICE_SYNC_LIVE : SERVICE_SYNC_FAST;
      const since = Math.max(svSync.lastOkAt, svSync.resumedAt || 0);
      return Date.now() - since > cadence * 3 + SV_POLL_TIMEOUT_MS;
    }

function svClock(ts) {
      const d = new Date(ts);
      return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    }

function svRenderSyncStatus() {
      const el = document.getElementById('tb-sync');
      if (!el) return;
      const stale = svDataStale();
      document.body.classList.toggle('sv-stale', stale);
      if (!stale) {
        el.hidden = true;
        if (el.dataset.fr) { el.dataset.fr = ''; el.textContent = ''; }
        return;
      }
      /* Écrit en français ; l'observateur de langue le traduit (patron
         « Hors ligne · dernière mise à jour HH:MM » dans EMPLOYEE_PATTERNS). */
      const fr = svSync.lastOkAt
        ? `Hors ligne · dernière mise à jour ${svClock(svSync.lastOkAt)}`
        : 'Hors ligne · pas encore synchronisé';
      if (el.dataset.fr !== fr) { el.dataset.fr = fr; el.textContent = fr; }
      el.hidden = false;
    }

function svFloorNoteHTML() {
      if (SV_DEMO || !shiftStart || !liveEmployeeState || serviceCanonicalReady) return '';
      if (activeRole && activeRole.restricted) return '';
      if (!Object.keys(tables).length) return '';
      return (svSync.failing || svKnownOffline())
        ? `<div class="floor-note is-down" role="status">${SV_ICON_OFFLINE}<span>${esc(employeeTranslation("Serveur injoignable · l'état des tables n'est peut-être pas à jour"))}</span></div>`
        : `<div class="floor-note" role="status">${SV_ICON_SYNC}<span>${esc(employeeTranslation('Synchronisation des tables…'))}</span></div>`;
    }

function svFloorEmptyHTML() {
      const floorKnown = SV_DEMO || !!(liveEmployeeState && liveEmployeeState.floor);
      let icon, title, body;
      if (floorKnown) {
        icon = '<i data-lucide="layout-grid"></i>';
        title = 'Aucune table dans le plan de salle';
        body = 'Le responsable compose le plan de salle depuis le tableau de bord.';
      } else if (svSync.failing || svKnownOffline()) {
        icon = SV_ICON_OFFLINE;
        title = 'Serveur injoignable';
        body = "Les tables s'afficheront au retour du réseau.";
      } else {
        icon = SV_ICON_SYNC;
        title = 'Chargement des tables…';
        body = 'Le plan de salle arrive du serveur.';
      }
      return `<div class="tables-empty" role="status">
        <div class="tables-empty-icon">${icon}</div>
        <strong>${esc(employeeTranslation(title))}</strong>
        <p>${esc(employeeTranslation(body))}</p>
      </div>`;
    }

function joinServiceSocket() {
      try {
        if (!window.KiwiLiveSocket || SV_DEMO || !liveEmployeeState) return;
        const merchant = liveEmployeeState.merchant || svSlug();
        if (merchant) KiwiLiveSocket.on(merchant, 'service', pollServiceSync);
      } catch (_) {}
    }

function svDrainPendingBatches() {
      if (SV_DEMO || svBrowseMode()) return;
      const now = Date.now();
      if (now - svDrainAt < 4000) { if (!svDrainTimer) svDrainTimer = setTimeout(() => { svDrainTimer = 0; try { svDrainPendingBatches(); } catch (_) {} }, 4001 - (now - svDrainAt)); return; }
      svDrainAt = now;
      const prefix = 'kiwi:service-pending-v1:';
      const merchant = (liveEmployeeState && liveEmployeeState.merchant) || svSlug() || 'store';
      const operator = (liveEmployeeState && (liveEmployeeState.staffId || liveEmployeeState.employeeId)) || currentUser || 'employee';
      const mine = prefix + merchant + ':' + operator + ':';
      const ids = [];
      try {
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key && key.indexOf(mine) === 0) ids.push(key.slice(mine.length));
        }
      } catch (_) { return; }
      ids.forEach((id) => {
        const pending = svReadPending(id);
        if (!pending || svSendFlights.has(id)) return; // un « Lancer » en vol finit seul
        /* Un lot très ancien n'est plus une commande en cours : le rejouer
           enverrait en cuisine des plats d'un service terminé. On le laisse
           visible plutôt que de l'imprimer. */
        if (Date.now() - Number(pending.createdAt || 0) > SV_DRAFT_TTL) return;
        try {
          svSendOrder(id).then((r) => {
            if (!r || !r.ok || r.nothing) return;
            /* Le lot rejoué est en cuisine : si plus rien n'attend, le drapeau « non envoyée » tombe aussi (sinon « Lancer » restait affiché sans rien à envoyer). */
            if (!(tableOrders[id] || []).some((l) => (+l.qty || 0) > (+l.sentQty || 0))) svLinesSent(id);
            if (activeTableId === id) renderTableDetail();
            toast('Commande en attente envoyée · cuisine', 3200);
          }).catch(() => {});
        } catch (_) {}
      });
    }

function startServiceSync() {
      if (serviceSyncTimer || SV_DEMO) return;
      try { svRestoreDrafts(); } catch (_) {}
      try { svDrainPendingBatches(); } catch (_) {}
      pollServiceSync();
      const tick = () => {
        joinServiceSocket();
        const live = window.KiwiLiveSocket && KiwiLiveSocket.live();
        serviceSyncTimer = setTimeout(() => {
          try { pollServiceSync(); } catch (_) {}
          tick();
        }, live ? SERVICE_SYNC_LIVE : SERVICE_SYNC_FAST);
      };
      tick();
    }

function stopServiceSync() {
      if (serviceSyncTimer) clearTimeout(serviceSyncTimer);
      try { if (window.KiwiLiveSocket) KiwiLiveSocket.stop(); } catch (_) {}
      serviceSyncTimer = null;
      serviceOrderSince = 0;
      serviceEventSince = 0;
      servicePlanTick = 0;
      serviceOrderStatus.clear();
      serviceCanonicalOrders.clear();
      serviceReopenedBills.clear();
      serviceReopenedBillsAvailable = !!SV_DEMO;
      serviceCanonicalReady = false;
      serviceEventSeen.clear();
      serviceStateVersion.clear();
      serviceBillAwaiting.clear();
      serviceHistoryKey = '';
      serviceMineTables.clear();
      servicePausedTables.clear();
      try { svSyncReset(); } catch (_) {}
    }
/* Après chaque relecture des visites, ce qu'un rechargement ou une réponse
   perdue a laissé en route (rework serveur, étape 4).
   · Un onglet qu'iOS a recyclé repart sans partage en mémoire : la table montrait
     l'addition entière et « Encaisser » ouvrait un nouvel encaissement, alors
     qu'une part était peut-être déjà au serveur. Chaque partage enregistré et pas
     fini revient : « Split en cours », la pastille de la salle, et les parts avec
     leurs identifiants (une part rejouée n'est jamais écrite deux fois).
   · Un déplacement ou une fusion dont les réponses se sont perdues, et que le
     serveur montre fait (plus de visite à la table d'origine, une à la table
     d'arrivée), est rejoué avec le même identifiant : le serveur répond « déjà
     fait » et le téléphone applique le geste comme après une réponse reçue. Sans
     cela la table d'origine restait occupée et vide, la table d'arrivée libre. */
function svRecoverAfterIngest() {
      if (SV_DEMO) return;
      let refs = null;
      try { refs = empPayRefsRead(); } catch (_) {}
      if (refs) serviceTableSessions.forEach((session, tableId) => {
        if (tableSplits.has(tableId)) return;
        const saved = svSavedSplit(refs, session);
        if (saved && !saved.parts.every(p => p.paid)) tableSplits.set(tableId, saved);
      });
      const settle = (confirm, setTables) => {
        const intent = confirm.pendingIntent;
        if (!intent || !intent.lost || intent.settling || intent.merchant !== svSlug()) return;
        if (serviceTableSessions.get(intent.from) || !serviceTableSessions.get(intent.to)) return;
        intent.settling = true;
        setTables(intent.from, intent.to);
        Promise.resolve().then(confirm).catch(() => {}).finally(() => { intent.settling = false; });
      };
      settle(confirmTransferTable, (from, to) => { trfFromId = from; trfSelectedToId = to; });
      settle(confirmMergeTable, (from, to) => { mrgSourceId = from; mrgSelectedTargetId = to; });
    }
/* ── LA VISITE D'UNE TABLE, SUR CE TÉLÉPHONE (rework serveur, étape 5) ──
   Ce que ce téléphone tient d'une visite : sa session et sa révision, son
   acompte, ses commandes de la file, ses lignes, son « à envoyer » et son
   partage. La relecture (ingestServiceOrders) la réécrit ; les gestes du
   téléphone (ouvrir, encaisser, annuler, note rouverte, déplacer, fusionner)
   passent par les quatre fonctions ci-dessous. Avant, chacun écrivait ces
   registres à la main, chacun un sous-ensemble différent : la session oubliée
   ici, les commandes de la file là. tools/serveur-state-owners-test.mjs tient
   la règle. */
/* L'état d'une table sur le plan (statut, couverts, minutes, numéro de
   commande, heure réglée) : sync.js l'écrit, pour la relecture comme pour les
   gestes du téléphone (annuler, rendre l'addition, numéroter la commande) ;
   le plan lui-même (zones, places, serveurs) vient de session.js. Une clé à
   undefined s'efface ; null retire la table. Rien pour une table inconnue. */
function svSetTable(id, patch) {
      if (patch === null) { delete tables[id]; return null; }
      const t = tables[id];
      if (!t) return null;
      Object.keys(patch).forEach((k) => { if (patch[k] === undefined) delete t[k]; else t[k] = patch[k]; });
      return t;
    }
function svDropTableVisit(id) {
      if (tables[id]) { delete tables[id].openedHere; delete tables[id].orderNo; }   // le numéro d'addition appartient à la visite
      serviceTableSessions.delete(id);
      serviceTableSessionRevisions.delete(id);
      serviceVisitCredit.delete(id);
      Array.from(serviceCanonicalOrders.entries()).forEach(([orderId, order]) => {
        if (order && String(order.table) === String(id)) serviceCanonicalOrders.delete(orderId);
      });
      delete tableOrders[id];
      dirtyOrders.delete(id);
      tableSplits.delete(id);
    }
/* Une visite qui commence : rien de la précédente ne reste, puis la session que
   le serveur vient d'ouvrir (aucune en démo) et une addition vide. */
function svStartTableVisit(id, session, revision, openedTs) {
      svDropTableVisit(id);
      if (session) {
        serviceTableSessions.set(id, String(session));
        serviceTableSessionRevisions.set(id, Number(revision) || 0);
        /* Nuit simulée 10 (7 déc.) : une relecture partie AVANT l'ouverture répondait après elle, avec le « Libre » de la tablée
           d'avant. La table repassait libre sous le panier, sans « Lancer », et le téléphone publiait lui-même « libre ».
           Les deux lectures parties avant cet instant ne touchent plus cette table (ingestServiceEvents, ingestServiceOrders). */
        if (tables[id]) tables[id].openedHere = { at: Date.now(), session: String(session), revision: Number(revision) || 0, openedTs: Number(openedTs) || 0 };
        if (tables[id] && Number(openedTs) > 0) tables[id].openedTs = Number(openedTs);
      }
      tableOrders[id] = [];
    }
/* Un déplacement : toute la visite suit la table. La révision que le serveur a
   répondue (revision, 0 en démo) l'emporte sur l'ancienne. */
function svMoveTableVisit(from, to, revision) {
      tableOrders[to] = tableOrders[from] || [];
      delete tableOrders[from];
      if (dirtyOrders.has(from)) { dirtyOrders.delete(from); dirtyOrders.add(to); }
      if (tableSplits.has(from)) { tableSplits.set(to, tableSplits.get(from)); tableSplits.delete(from); }
      if (serviceVisitCredit.has(from)) serviceVisitCredit.set(to, serviceVisitCredit.get(from));
      else serviceVisitCredit.delete(to);
      serviceVisitCredit.delete(from);
      if (serviceTableSessions.has(from)) {
        const movedRevision = Number(revision) || serviceTableSessionRevisions.get(to) || serviceTableSessionRevisions.get(from) || 0;
        serviceTableSessions.set(to, serviceTableSessions.get(from));
        serviceTableSessionRevisions.set(to, movedRevision);
        serviceTableSessions.delete(from);
        serviceTableSessionRevisions.delete(from);
      }
      serviceCanonicalOrders.forEach((order) => { if (order && String(order.table) === String(from)) order.table = to; });
    }
/* Une fusion : les lignes s'ajoutent à celles de la table d'arrivée, qui garde
   sa visite. Ce qui a déjà été payé sur l'une ou l'autre table suit la visite
   fusionnée : l'acompte est celui que le serveur vient de calculer
   (creditCents, NaN en démo), et les partages en cours, bâtis sur l'ancienne
   addition de chaque table, n'ont plus de sens. Un partage repris rejouerait
   des parts déjà payées ; un nouveau partage se fait sur le reste. */
function svMergeTableVisit(source, target, creditCents) {
      tableOrders[target] = (tableOrders[target] || []).concat(tableOrders[source] || []);
      delete tableOrders[source];
      if (dirtyOrders.has(source)) { dirtyOrders.delete(source); dirtyOrders.add(target); }
      if (Number.isFinite(creditCents)) {
        if (creditCents > 0) serviceVisitCredit.set(target, Math.round(creditCents));
        else serviceVisitCredit.delete(target);
      }
      serviceVisitCredit.delete(source);
      [source, target].forEach(svForgetSplit);
      serviceTableSessions.delete(source);
      serviceTableSessionRevisions.delete(source);
      serviceCanonicalOrders.forEach((order) => { if (order && String(order.table) === String(source)) order.table = target; });
    }


