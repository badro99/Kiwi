function openNewTableModal(tableId) {
      if (svBrowseGuard()) return;
      newTableId = tableId;
      newTableCovers = Math.max(2, tables[tableId]?.covers || 2);
      $('#nt-table-id').textContent = tableId;
      renderNewTableChips();
      $('#new-table-modal').classList.add('is-open');
      lucide.createIcons();
    }

function renderNewTableChips() {
      $('#nt-covers-chips').innerHTML = [1,2,3,4,5,6,7,8].map(n =>
        `<button class="nt-chip ${n === newTableCovers ? 'is-active' : ''}" data-nt-covers="${n}">${n}</button>`
      ).join('');
    }

async function confirmNewTable() {
      if (!newTableId) return;
      const id = newTableId;
      const confirm = $('#nt-confirm');
      if (confirm) confirm.disabled = true;
      if (!SV_DEMO) {
        try {
          const response = await svFetchJson('/api/order/queue', {   // délai réel : « Installer » ne reste jamais grisé
            method: 'POST', credentials: 'same-origin', cache: 'no-store',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ merchant: svSlug(), openTable: id, covers: newTableCovers }),
          });
          const saved = response.data;
          if (!response.ok || !saved || !saved.ok || !saved.session) throw new Error('open-failed');
          serviceTableSessions.set(id, String(saved.session));
          serviceTableSessionRevisions.set(id, Number(saved.revision) || 0);
        } catch (_) {
          if (confirm) confirm.disabled = false;
          toast(`Table ${id} · ouverture non enregistrée, réessayez`, 4800);
          return;
        }
      }
      $('#new-table-modal').classList.remove('is-open');
      const t = tables[id];
      t.covers = newTableCovers;
      t.status = 'ka-yaklo';
      t.elapsed = 0;
      /* A physical table is reusable; its previous visit is not. Drop any
         canonical rows still cached on this phone before creating the next
         bill. The new visit has no order yet, so nothing legitimate is lost. */
      Array.from(serviceCanonicalOrders.entries()).forEach(([orderId, order]) => {
        if (String(order.table) === String(id)) serviceCanonicalOrders.delete(orderId);
      });
      tableOrders[id] = [];
      publishServiceTableState(id, t.status, t.covers, false);
      activeTableId = id;
      newTableId = null;
      if (confirm) confirm.disabled = false;
      renderTableDetail();
      showScreen('screen-table');
      lucide.createIcons();
    }

function openTransferTableModal(tableId) {
      trfFromId = tableId;
      trfSelectedToId = null;
      $('#trf-from-id').textContent = tableId;
      const btnText = $('#trf-btn-text');
      if (btnText) btnText.textContent = 'Déplacer';
      const confirmBtn = $('#trf-confirm');
      if (confirmBtn) confirmBtn.disabled = true;
      renderTransferTableGrid();
      $('#transfer-table-modal').classList.add('is-open');
      lucide.createIcons();
    }

function renderTransferTableGrid() {
      const grid = $('#trf-target-grid');
      if (!grid) return;
      const freeTables = Object.keys(tables).filter(id => id !== trfFromId && tables[id] && tables[id].status === 'khawya');
      if (!freeTables.length) {
        grid.innerHTML = '<div style="grid-column:1/-1;padding:16px;text-align:center;color:var(--ink-3);font-size:13px;">Aucune table libre disponible actuellement.</div>';
        return;
      }
      grid.innerHTML = freeTables.map(id => {
        const t = tables[id];
        const isSel = id === trfSelectedToId;
        return `
          <div class="trf-target-card ${isSel ? 'is-selected' : ''}" data-trf-to="${id}">
            <div class="trf-tname">${id}</div>
            <div class="trf-tmeta">${t.covers || 2} pl. · Libre</div>
          </div>
        `;
      }).join('');
    }

async function confirmTransferTable() {
      if (!trfFromId || !trfSelectedToId) return;
      const from = trfFromId;
      const to = trfSelectedToId;
      const confirmBtn = $('#trf-confirm');
      if (confirmBtn) confirmBtn.disabled = true;

      const fromT = tables[from];
      const toT = tables[to];
      if (!fromT || !toT) return;

      if (!SV_DEMO) {
        /* Un geste, une opération : renvoyé après une réponse perdue, le même
           identifiant fait rejouer au serveur le déplacement déjà fait au lieu
           de répondre « table vide ». Oublié après un refus net (4xx). */
        let intent = confirmTransferTable.pendingIntent;
        if (!intent || intent.merchant !== svSlug() || intent.from !== from || intent.to !== to) {
          intent = confirmTransferTable.pendingIntent = { merchant: svSlug(), from, to,
            operationId: 'ui-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8),
            expectedSession: serviceTableSessions.get(from) || '',
            expectedRevision: serviceTableSessionRevisions.get(from) || 0 };
        }
        try {
          const res = await svPostTableMove(intent, {
              merchant: svSlug(),
              transferTable: { from, to, covers: fromT.covers, server: activeRole.fullName || activeRole.name || '',
                operationId: intent.operationId,
                expectedSession: intent.expectedSession,
                expectedRevision: intent.expectedRevision }
            });
          const data = res.data;
          if (!res.ok || !data || !data.ok) {
            if (res.status >= 400 && res.status < 500) delete confirmTransferTable.pendingIntent;
            throw new Error((data && data.error) || 'transfer-failed');
          }
          delete confirmTransferTable.pendingIntent;
          serviceTableSessionRevisions.set(to, Number(data.revision) || (serviceTableSessionRevisions.get(from) || 0));
        } catch (err) {
          if (confirmBtn) confirmBtn.disabled = false;
          if (err && err.lost) return;
          toast(`Déplacement impossible : ${err.message === 'table-kitchen-locked' ? 'commande déjà envoyée en cuisine' : svErrLabel(err.message)}`, 4800);
          return;
        }
      }

      // Local State Migration
      toT.status = fromT.status;
      toT.covers = fromT.covers;
      toT.elapsed = fromT.elapsed;
      toT.orderNo = fromT.orderNo;
      tableOrders[to] = tableOrders[from] || [];
      if (dirtyOrders.has(from)) {
        dirtyOrders.delete(from);
        dirtyOrders.add(to);
      }
      if (tableSplits.has(from)) {
        tableSplits.set(to, tableSplits.get(from));
        tableSplits.delete(from);
      }
      /* Le « Lancer » resté sans réponse suit la table : laissé sous l'ancien numéro, il repartait vers la
         table vide au retour du réseau, et la nouvelle table renvoyait les mêmes plats sous une autre référence. */
      const movedBatch = svReadPending(from);
      if (movedBatch) { svForgetPending(from); svWritePending(to, movedBatch); }
      // L'acompte suit la visite déplacée, comme son partage.
      if (serviceVisitCredit.has(from)) serviceVisitCredit.set(to, serviceVisitCredit.get(from));
      else serviceVisitCredit.delete(to);
      serviceVisitCredit.delete(from);
      if (serviceTableSessions.has(from)) {
        const movedRevision = serviceTableSessionRevisions.get(to) || serviceTableSessionRevisions.get(from) || 0;
        serviceTableSessions.set(to, serviceTableSessions.get(from));
        serviceTableSessionRevisions.set(to, movedRevision);
        serviceTableSessions.delete(from);
        serviceTableSessionRevisions.delete(from);
      }

      // Reset Source Table
      fromT.status = 'khawya';
      fromT.covers = 0;
      fromT.elapsed = 0;
      delete fromT.orderNo;
      delete tableOrders[from];

      // Update Canonical Orders cached on this device
      Array.from(serviceCanonicalOrders.values()).forEach(order => {
        if (order && String(order.table) === String(from)) order.table = to;
      });

      publishServiceTableState(from, 'khawya', 0, false);
      publishServiceTableState(to, toT.status, toT.covers, false);

      $('#transfer-table-modal').classList.remove('is-open');
      activeTableId = to;
      toast(`Table ${from} déplacée vers Table ${to}`);
      renderTableDetail();
      if (currentTab === 'tables') renderTables();
    }

function openMergeTableModal(tableId) {
      mrgSourceId = tableId;
      mrgSelectedTargetId = null;
      $('#mrg-source-id').textContent = tableId;
      const btnText = $('#mrg-btn-text');
      if (btnText) btnText.textContent = 'Fusionner';
      const confirmBtn = $('#mrg-confirm');
      if (confirmBtn) confirmBtn.disabled = true;
      renderMergeTableGrid();
      $('#merge-table-modal').classList.add('is-open');
      lucide.createIcons();
    }

function renderMergeTableGrid() {
      const grid = $('#mrg-target-grid');
      if (!grid) return;
      // Other active tables
      const otherTables = Object.keys(tables).filter(id => id !== mrgSourceId && tables[id] && tables[id].status !== 'khawya' && tables[id].status !== 'khlass');
      if (!otherTables.length) {
        grid.innerHTML = '<div style="grid-column:1/-1;padding:16px;text-align:center;color:var(--ink-3);font-size:13px;">Aucune autre table active à fusionner.</div>';
        return;
      }
      grid.innerHTML = otherTables.map(id => {
        const t = tables[id];
        const isSel = id === mrgSelectedTargetId;
        return `
          <div class="trf-target-card ${isSel ? 'is-selected' : ''}" data-mrg-target="${id}">
            <div class="trf-tname">${id}</div>
            <div class="trf-tmeta">${t.covers || 2} cvts · ${employeeTranslation(statusLabel[t.status] || t.status)}</div>
          </div>
        `;
      }).join('');
    }

async function confirmMergeTable() {
      if (!mrgSourceId || !mrgSelectedTargetId) return;
      const source = mrgSourceId;
      const target = mrgSelectedTargetId;
      const confirmBtn = $('#mrg-confirm');
      if (confirmBtn) confirmBtn.disabled = true;

      const sourceT = tables[source];
      const targetT = tables[target];
      if (!sourceT || !targetT) return;
      if (svReadPending(source) && svReadPending(target)) {   // deux « Lancer » sans réponse : un seul lot survivrait à la fusion
        if (confirmBtn) confirmBtn.disabled = false;
        return void toast(employeePick('Fusion impossible · attendez la confirmation du Lancer', 'Cannot merge · wait for the Send to be confirmed', 'تعذّر الدمج · انتظر تأكيد الإرسال'), 4800); }

      let merged = null;
      if (!SV_DEMO) {
        // Même règle que le transfert : une seule opération par geste.
        let intent = confirmMergeTable.pendingIntent;
        if (!intent || intent.merchant !== svSlug() || intent.from !== source || intent.to !== target) {
          intent = confirmMergeTable.pendingIntent = { merchant: svSlug(), from: source, to: target,
            operationId: 'ui-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8),
            expectedSession: serviceTableSessions.get(source) || '',
            expectedRevision: serviceTableSessionRevisions.get(source) || 0 };
        }
        try {
          const res = await svPostTableMove(intent, {
              merchant: svSlug(),
              mergeTables: { targetTable: target, sourceTable: source, server: activeRole.fullName || activeRole.name || '',
                operationId: intent.operationId,
                expectedSession: intent.expectedSession,
                expectedRevision: intent.expectedRevision }
            });
          const data = res.data;
          if (!res.ok || !data || !data.ok) {
            if (res.status >= 400 && res.status < 500) delete confirmMergeTable.pendingIntent;
            throw new Error((data && data.error) || 'merge-failed');
          }
          delete confirmMergeTable.pendingIntent;
          merged = data;
        } catch (err) {
          if (confirmBtn) confirmBtn.disabled = false;
          if (err && err.lost) return;
          toast(`Fusion impossible : ${err.message === 'table-kitchen-locked' ? 'commande déjà envoyée en cuisine' : svErrLabel(err.message)}`, 4800);
          return;
        }
      }

      // Merge order lines
      const sourceLines = tableOrders[source] || [];
      const targetLines = tableOrders[target] || [];
      tableOrders[target] = targetLines.concat(sourceLines);
      targetT.covers = (targetT.covers || 0) + (sourceT.covers || 0);

      if (dirtyOrders.has(source)) {
        dirtyOrders.delete(source);
        dirtyOrders.add(target);
      }
      const mergedBatch = svReadPending(source);   // même règle qu'au déplacement (deux lots en attente : fusion refusée plus haut)
      if (mergedBatch) { svForgetPending(source); svWritePending(target, mergedBatch); }

      /* Ce qui a déjà été payé sur l'une ou l'autre table suit la visite
         fusionnée : on facture le reste que le serveur vient de calculer, et
         les partages en cours, bâtis sur l'ancienne addition de chaque table,
         n'ont plus de sens. Un partage repris rejouerait des parts déjà
         payées ; un nouveau partage se fait sur le reste. */
      if (merged && Number.isFinite(Number(merged.creditCents))) {
        if (Number(merged.creditCents) > 0) serviceVisitCredit.set(target, Math.round(Number(merged.creditCents)));
        else serviceVisitCredit.delete(target);
      }
      serviceVisitCredit.delete(source);
      [source, target].forEach((id) => {
        tableSplits.delete(id);
        const session = serviceTableSessions.get(id);
        if (!session || SV_DEMO) return;
        try {
          const refs = empPayRefsRead(), key = 'split:' + empPayRefKey('visit') + ':' + session;
          if (refs[key]) { delete refs[key]; localStorage.setItem(EMP_PAY_REFS_KEY, JSON.stringify(refs)); }
        } catch (_) {}
      });

      sourceT.status = 'khawya'; sourceT.covers = 0; sourceT.elapsed = 0;   // la table d'origine est libre
      delete sourceT.orderNo;
      delete tableOrders[source];
      serviceTableSessions.delete(source);
      serviceTableSessionRevisions.delete(source);

      // Update Canonical Orders cached on this device
      Array.from(serviceCanonicalOrders.values()).forEach(order => {
        if (order && String(order.table) === String(source)) order.table = target;
      });

      /* La fusion a déjà fermé la visite d'origine côté serveur : redemander sa fermeture était refusé
         (409 session-required) et la table restait « En cours » partout. On publie seulement « libre ». */
      publishServiceTableState(source, 'khawya', 0, false);
      publishServiceTableState(target, targetT.status, targetT.covers, false);

      $('#merge-table-modal').classList.remove('is-open');
      activeTableId = target;
      toast(`Table ${source} fusionnée dans Table ${target}`);
      renderTableDetail();
      if (currentTab === 'tables') renderTables();
    }
/* Déplacer ou fusionner une table (rework serveur, étape 4). La réponse se perd
   (5xx du bord, connexion coupée) alors que le serveur a souvent déjà fait le
   geste : le téléphone disait « Fusion impossible, réessayez », et la table
   d'origine, libérée au sondage suivant, ne se laissait plus refusionner. Le
   même identifiant d'opération est rejoué une fois (le serveur répond « déjà
   fait », functions/api/order/_queue-tables.js). Un refus net (4xx) n'est
   jamais rejoué. Deux réponses perdues : ni « impossible » ni « fait », le
   téléphone fait relire la salle ; l'intention reste, marquée perdue, et
   svRecoverAfterIngest la termine dès que la salle relue montre le geste fait. */
async function svPostTableMove(intent, body) {
      const once = () => svFetchJson('/api/order/queue', {
        method: 'POST', credentials: 'same-origin', cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }).catch((err) => { if (!err || err.timeout || !svKnownOffline()) return { ok: false, status: 0, data: null }; throw err; });
      const lost = (res) => !res.ok && !(res.status >= 400 && res.status < 500);
      let res = await once();
      if (lost(res)) res = await once();
      if (!lost(res)) return res;
      if (intent) intent.lost = true;
      toast(employeePick('Réponse perdue · vérifiez la salle avant de recommencer', 'Answer lost · check the floor before trying again', 'ضاع الرد · تحقّق من القاعة قبل إعادة المحاولة'), 6000);
      try { pollServiceSync(); } catch (_) {}
      const err = new Error('lost'); err.lost = true; throw err;
    }

