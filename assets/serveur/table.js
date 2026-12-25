function openTableDetail(id) {
      if (svBrowseGuard()) return;
      const t = tables[id];
      if (!t) return;
      if (isEmployeePaused()) { toast('Reprenez le service pour prendre une commande'); return; }

      // Commande OrderPro en attente : ouvre directement le détail pour valider l'envoi en cuisine
      const pending = svPendingOrderFor(id);
      if (pending) {
        activeTableId = id;
        setTableLock(id, 'acquire');
        ensureTableOrder(id);
        renderTableDetail();
        showScreen('screen-table');
        lucide.createIcons();
        return;
      }

      // Khawya tables → covers picker first
      if (t.status === 'khawya') {
        openNewTableModal(id);
        return;
      }
      // Khlass tables → just show info briefly
      if (t.status === 'khlass') {
        const svPaidEv = new CustomEvent('kiwi-serveur-paid-stay', { detail: { id } }); if (liveEmployeeState?.store?.tablesStayPaid === true) { try { document.dispatchEvent(svPaidEv); } catch (_) {} } if (!svPaidEv.detail.out) toast(`Table ${id} déjà réglée`);   // serveur-paid-stay.js répond par l'événement, sans global partagé
        return;
      }
      activeTableId = id;
      setTableLock(id, 'acquire');
      ensureTableOrder(id);
      renderTableDetail();
      showScreen('screen-table');
      lucide.createIcons();
    }

function renderTableDetail() {
      svTouchDrafts();
      const id = activeTableId;
      if (!id) return;
      // Special path: if this table has a split in progress, show
      // the resume/cancel view instead of the normal order detail.
      if (tableSplits.has(id) && serviceReopenedBillsAvailable && !serviceReopenedBills.has(id)) {
        return renderTableDetailSplit(id);
      }
      const t = tables[id];
      const order = ensureTableOrder(id);
      if (!serviceReopenedBillsAvailable) {
        $('#td-table-name').textContent = `${id} · ${employeeCoverCount(t.covers || t.seats || 0)}`;
        $('#td-table-meta').textContent = 'Vérification des notes indisponible';
        $('#td-body').innerHTML = '<div class="td-pending-banner"><div class="td-pending-copy"><strong>Vérification indisponible</strong><span>La caisse peut encaisser. Le serveur ne peut pas confirmer ici qu’une note rouverte est encore due.</span></div></div>';
        $('#td-footer').innerHTML = '<button class="td-btn ghost" disabled>Vérification en cours · encaisser au comptoir</button>';
        return;
      }
      const reopened = serviceReopenedBills.get(id);
      if (reopened) {
        /* A reopened payment is not an unsent kitchen order. Its original
         * kitchen rows remain paid on the closed visit, so show the due part
         * without offering a misleading zero-MAD employee payment or a second
         * kitchen send. The cashier owns this split until it is settled. */
        $('#td-table-name').textContent = `${id} · ${employeeCoverCount(t.covers || t.seats || 0)}`;
        $('#td-table-meta').textContent = 'Note rouverte · règlement au comptoir';
        const pill = $('#td-status-pill');
        pill.dataset.status = 'bgha-ykhlass';
        pill.textContent = 'Note rouverte';
        const lines = (reopened.lines || []).map(line => `<div class="td-item">
          <span style="font-weight:700;width:32px;text-align:center">${esc(line.qty)}×</span>
          <span class="td-item-name">${esc(line.name)}</span>
          <span class="td-item-price">${fmtMAD(line.total)}</span></div>`).join('');
        $('#td-body').innerHTML = `<div class="td-pending-banner"><div class="td-pending-copy">
          <strong>Note ${esc(reopened.ref || '')} rouverte en caisse</strong>
          <span>${reopened.part === false ? `Total à régler : ${fmtMAD(reopened.amountCents / 100)}` : `Partie à régler : ${fmtMAD(reopened.amountCents / 100)}. Les autres parties déjà payées restent réglées.`}</span>
          </div></div><div class="td-order-list">${lines}</div>`;
        $('#td-footer').innerHTML = '<button class="td-btn ghost" disabled>Encaisser cette note au comptoir</button>';
        lucide.createIcons();
        return;
      }
      const total = order.reduce((s, l) => s + l.price * l.qty, 0);
      const isDirty = dirtyOrders.has(id);

      const currentActor = (activeRole && (activeRole.fullName || activeRole.name)) || 'Serveur';
      const activeLock = serviceTableLocks && serviceTableLocks[id];
      const isLockedByOther = activeLock && activeLock.actor && activeLock.actor !== currentActor && (Date.now() - Number(activeLock.ts || 0) < 60000);
      const lockBannerHtml = isLockedByOther ? `
        <div class="td-lock-banner">
          <i data-lucide="lock"></i>
          <span><strong>${esc(activeLock.actor)}</strong> prend la commande sur cette table</span>
        </div>
      ` : '';

      /* ── UNE COMMANDE QUI ATTEND, ET LE SERVEUR QUI PEUT DIRE OUI ─────────
       * L'app prévenait déjà (« nouvelle commande »), affichait déjà les
       * lignes — et n'offrait aucun geste : il fallait traverser la salle
       * pour qu'une autre paire de mains appuie au comptoir. Le bouton est
       * ici, sur la table concernée. Refuser reste au comptoir. */
      const pendingOrder = svPendingOrderFor(id);
      const pendingBannerHtml = pendingOrder && (pendingOrder.staff || pendingOrder.channel === 'serveur') ? `<div class="td-pending-banner"><div class="td-pending-copy"><strong>Commande ${esc(serviceOrderRef(pendingOrder))} · En attente de la caisse</strong><span>Elle part en cuisine dès que la caisse la valide.</span></div></div>` : pendingOrder ? `
        <div class="td-pending-banner">
          <div class="td-pending-copy">
            <strong>Commande ${esc(serviceOrderRef(pendingOrder))} en attente</strong>
            <span>Arrivée par le menu en ligne · elle n'est pas encore partie en cuisine.</span>
          </div>
          <button class="td-pending-go" data-accept-order="${esc(pendingOrder.id)}">Accepter · envoyer en cuisine</button>
        </div>
      ` : '';

      $('#td-table-name').textContent = `${id} · ${employeeCoverCount(t.covers || t.seats || 0)}`;
      $('#td-table-meta').textContent = (t.status === 'khawya' || t.status === 'khlass')
        ? employeeTranslation(statusLabel[t.status])
        : `${employeeTranslation(statusLabel[t.status])} · ${employeeMinuteCount(t.elapsed)}`;
      const pill = $('#td-status-pill');
      pill.dataset.status = t.status;
      pill.textContent = employeeTranslation(statusLabel[t.status]);

      // Body
      const body = $('#td-body');
      if (order.length === 0) {
        body.innerHTML = pendingBannerHtml + lockBannerHtml + `
          <div class="td-empty">
            <i data-lucide="utensils"></i>
            <p>Aucun article, appuyez sur <strong>Prendre la commande</strong> pour ouvrir le menu.</p>
          </div>
        `;
      } else {
        /* Once the guest asks for the bill, the priced lines become a receipt,
           not an editable cart. Extra items still go through "Ajouter", then
           must be sent before payment can resume. */
        const isEditable = (t.status === 'a-commander' || t.status === 'ka-yaklo');
        const itemsHTML = order.map(l => {
          const noteTxt = (l.note || '').trim();
          const optTxt = optsSummary(l.opts);
          const optLine = optTxt ? `<span class="td-item-optline">${SLIDERS_SVG}${esc(optTxt)}</span>` : '';
          const isPart = l.kind === 'formula-part';
          const isFormula = l.kind === 'formula';
          const displayName = isPart
            ? `<span style="color:var(--forest-ink);font-size:11px;font-weight:600;margin-right:4px;">[${esc(l.slotLabel || 'Choix')}]</span> ${esc(svLineName(l))}`
            : (isFormula ? `${esc(svLineName(l))} <span style="font-size:9.5px;font-weight:700;letter-spacing:0.05em;color:var(--forest-ink);background:var(--mint-tint);padding:1px 6px;border-radius:4px;margin-left:6px;">FORMULE</span>` : esc(svLineName(l)));
          const displayPrice = isPart
            ? `<span class="td-item-price" style="font-size:12px;color:var(--ink-4);">inclus</span>`
            : `<span class="td-item-price">${fmtMAD(l.price * l.qty)}</span>`;

          if (isEditable) {
            const stepper = isPart
              ? `<div class="td-item-qty" style="justify-content:center;color:var(--ink-4);font-size:13px;">↳</div>`
              : `
                <div class="td-item-qty">
                  <button class="td-qty-btn minus" data-qty="dec" aria-label="Annuler un ${esc(l.name)}" ${l.voidPending ? 'disabled title="En attente de la cuisine"' : ''}>−</button>
                  <span class="td-qty-num">${l.qty}</span>
                  <button class="td-qty-btn plus" data-qty="inc" aria-label="Plus">+</button>
                </div>`;
            return `
              <div class="td-item" data-order-uid="${l.uid}">
                ${stepper}
                <span class="td-item-name">${displayName}</span>
                ${displayPrice}
                ${optLine}${svPromoLine(l)}
                <input class="td-item-note${noteTxt ? ' has-note' : ''}" data-note-uid="${l.uid}"
                  placeholder="Note cuisine, ex. bien chaud, sans oignon" aria-label="Note cuisine, ${esc(l.name)}" />
              </div>
            `;
          } else {
            return `
              <div class="td-item" data-order-uid="${l.uid}">
                <span style="font-weight:700;width:32px;text-align:center;font-feature-settings:'tnum' 1;">${l.qty}×</span>
                <span class="td-item-name">${displayName}</span>
                ${displayPrice}
                ${!isPart && l.sentQty > 0 ? `<button type="button" class="td-qty-btn minus" data-qty="dec" aria-label="Annuler un ${esc(l.name)}" ${l.voidPending ? 'disabled title="En attente de la cuisine"' : ''}>−</button>` : ''}
                ${optLine}${svPromoLine(l)}
                ${noteTxt ? `<span class="td-item-noteline">Note cuisine · ${esc(noteTxt)}</span>` : ''}
              </div>
            `;
          }
        }).join('');

        body.innerHTML = pendingBannerHtml + `
          <div class="td-order-list">${itemsHTML}</div>
          <div class="td-summary">
            <div class="td-row"><span>Sous-total</span><span class="mono">${fmtMAD(total)}</span></div>
            <div class="td-row"><span>Service (compris)</span><span class="mono">0 MAD</span></div>
            <div class="td-total-row">
              <span class="lbl">Total</span>
              <span class="val">${fmtMAD(total)}</span>
            </div>
          </div>
        `;
        // Set each per-dish note input's value safely (avoids HTML-escaping issues).
        order.forEach(l => {
          const inp = body.querySelector(`.td-item-note[data-note-uid="${l.uid}"]`);
          if (inp) inp.value = l.note || '';
        });
      }

      // Footer buttons depend on status
      const footer = $('#td-footer'); if (order.length) svCourseAsk('decorate', { tableId: id, body: $('#td-body'), all: order });   /* entrées, plats, desserts */
      const lancerHTML = isDirty && !svCourseAsk('nothing-fresh', { tableId: id, all: order }) ? `
        <button class="td-btn primary lancer-btn" data-action="lancer">
          <i data-lucide="send-horizontal"></i> Lancer la commande
        </button>` : '';
      let fHTML = '';
      if (t.status === 'a-commander' || t.status === 'ka-yaklo') {
        if (order.length === 0) {
          fHTML = `
            <button class="td-btn primary" data-action="take-order">
              <i data-lucide="book-open"></i> Prendre la commande
            </button>
            <button class="td-btn danger sm" data-action="cancel-table">
              <i data-lucide="x"></i> Fermer la table
            </button>
          `;
        } else {
          fHTML = lancerHTML + `
            <button class="td-btn ${isDirty ? 'ghost' : 'primary'}" data-action="take-order">
              <i data-lucide="plus"></i> ${isDirty ? 'Ajouter encore' : 'Ajouter articles'}
            </button>
            <div class="td-btn-row">
              <button class="td-btn warn row-pair" data-action="ask-bill">
                <i data-lucide="receipt"></i> Addition
              </button>
              <button class="td-btn dark row-pair" data-action="pay" ${(liveEmployeeState?.store?.serverPayments !== false) ? '' : 'hidden'}>
                <i data-lucide="credit-card"></i> Encaisser
              </button>
            </div>
          `;
        }
      } else if (t.status === 'bgha-ykhlass') {
        fHTML = lancerHTML + `
          <button class="td-btn ${isDirty || !(liveEmployeeState?.store?.serverPayments !== false) ? 'ghost' : 'primary'}" data-action="pay" ${isDirty || !(liveEmployeeState?.store?.serverPayments !== false) ? 'disabled aria-disabled="true"' : ''}>
            <i data-lucide="credit-card"></i> ${isDirty ? 'Envoyez d’abord les modifications' : ((liveEmployeeState?.store?.serverPayments !== false) ? 'Encaisser ' : 'Encaissement à la caisse · ') + fmtMAD(total)}
          </button>
          <div class="td-btn-row">
            <button class="td-btn ghost row-pair" data-action="print-bill">
              <i data-lucide="printer"></i> Imprimer
            </button>
            <button class="td-btn ghost row-pair" data-action="take-order">
              <i data-lucide="plus"></i> Ajouter
            </button>
          </div>
        `;
      } else if (t.status === 'ka-tkhdam') {
        fHTML = `
          <button class="td-btn ghost" disabled style="opacity:.6">
            <i data-lucide="loader"></i> Paiement en cours…
          </button>
        `;
      } else if (t.status === 'khlass') {
        fHTML = `
          <button class="td-btn ghost" disabled>
            <i data-lucide="check-circle-2"></i> Table réglée
          </button>
        `;
      }
      if (t.status === 'a-commander' || t.status === 'ka-yaklo' || t.status === 'bgha-ykhlass') {
        fHTML += `
          <button class="td-btn danger sm" data-action="cancel-table" type="button"><i data-lucide="x"></i> Annuler toute la table</button>
          <div class="td-extra-row">
            <button class="td-extra-btn" type="button" data-action="transfer-table"><i data-lucide="arrow-right-left"></i>Changer table</button>
            <button class="td-extra-btn" type="button" data-action="merge-table"><i data-lucide="merge"></i>Fusionner</button>
          </div>
        `;
      }
      footer.innerHTML = fHTML;
      lucide.createIcons();
    }

function renderTableDetailSplit(id) {
      const t = tables[id];
      const split = tableSplits.get(id);
      const paidTotal = split.parts.reduce((s, p) => s + (p.paid ? p.amountCents : 0), 0) / 100;
      const remaining = split.parts.length - split.paidCount;
      const remainingAmt = (split.totalCents - Math.round(paidTotal * 100)) / 100;
      const pct = Math.round((split.paidCount / split.parts.length) * 100);

      $('#td-table-name').textContent = `${id} · ${t.covers} couvert${t.covers > 1 ? 's' : ''}`;
      $('#td-table-meta').textContent = `Partage en cours · ${split.paidCount}/${split.parts.length} réglées`;
      const pill = $('#td-status-pill');
      pill.dataset.status = 'ka-tkhdam';
      pill.textContent = `Partage ${split.paidCount}/${split.parts.length}`;

      // Body: split banner with progress + read-only order
      const order = ensureTableOrder(id);
      const orderHTML = order.map(l => {
        const optTxt = optsSummary(l.opts);
        return `
        <div class="td-item" style="opacity:0.55">
          <span style="font-weight:700;width:32px;text-align:center;font-feature-settings:'tnum' 1;">${l.qty}×</span>
          <span class="td-item-name">${esc(svLineName(l))}</span>
          <span class="td-item-price">${fmtMAD(l.price * l.qty)}</span>
          ${optTxt ? `<span class="td-item-optline">${SLIDERS_SVG}${esc(optTxt)}</span>` : ''}${svPromoLine(l)}
        </div>`;
      }).join('');

      $('#td-body').innerHTML = `
        <div class="td-split-banner">
          <div class="td-split-banner-row">
            <div class="td-split-banner-icon"><i data-lucide="split"></i></div>
            <div class="td-split-banner-text">
              <div class="td-split-banner-title">Partage en cours · ${split.paidCount}/${split.parts.length}</div>
              <div class="td-split-banner-sub">${fmtMAD(paidTotal)} réglés / ${fmtMAD(split.totalCents / 100)} · reste ${fmtMAD(remainingAmt)}</div>
            </div>
          </div>
          <div class="td-split-progress">
            <div class="td-split-progress-fill" style="width:${pct}%"></div>
          </div>
        </div>
        <div class="td-order-list">${orderHTML}</div>
      `;

      // Footer: primary Continuer + cancel
      $('#td-footer').innerHTML = `
        <button class="td-btn primary lancer-btn" data-action="resume-split">
          <i data-lucide="play"></i> Continuer le partage · ${remaining} part${remaining > 1 ? 's' : ''}
        </button>
        <button class="td-btn danger sm" data-action="cancel-split">
          <i data-lucide="x"></i> Annuler le partage
        </button>
      `;
      lucide.createIcons();
    }

function returnToFloor() {
      if (activeTableId) setTableLock(activeTableId, 'release');
      activeTableId = null;
      menuContextId = null;
      showScreen('screen-main');
      setTab('tables');  // setTab renders the tables panel + hides the cart bar
      lucide.createIcons();
    }

function svPendingOrderFor(tableId) {
      let found = null;
      serviceCanonicalOrders.forEach((order) => {
        if (found) return;
        if (String(order.table) !== String(tableId)) return;
        if (order.status !== 'pending') return;
        found = order;
      });
      return found;
    }

async function postServiceCancellation(body) {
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
        if (controller.signal.aborted && !err.ownerAnswer) throw new Error('délai dépassé · synchronisez la table avant de réessayer');
        throw err;
      } finally { clearTimeout(timer); }
    }

function applyGroupedLineQtyDelta(lines, line, delta, adjustSentQty) {
      if (!line || line.kind === 'formula-part') return lines || [];
      const members = line.formulaUid
        ? (lines || []).filter(candidate => candidate.formulaUid === line.formulaUid)
        : [line];
      members.forEach(member => {
        member.qty = Math.max(0, (+member.qty || 0) + delta);
        if (adjustSentQty && member.sentQty != null) {
          member.sentQty = Math.max(0, (+member.sentQty || 0) + delta);
        }
      });
      return (lines || []).filter(member => (+member.qty || 0) > 0);
    }

function openVoidReasonModal(tableId, line) {
      if (line.voidPending) { toast('Annulation déjà en attente de la cuisine'); return; }
      voidLineTarget = { tableId: tableId, line: line };
      selectedVoidReason = 'client_change';
      selectedVoidIsWaste = 0;
      $('#void-dish-name').textContent = `1× ${line.name}`;
      const chips = document.querySelectorAll('#void-reasons-chips .void-reason-chip');
      chips.forEach(c => c.classList.toggle('is-active', c.dataset.voidReason === 'client_change'));
      $('#void-reason-modal').classList.add('is-open');
      lucide.createIcons();
    }

async function confirmVoidLine() {
      if (!voidLineTarget) return;
      const { tableId, line } = voidLineTarget;
      const confirmBtn = $('#void-confirm');
      if (confirmBtn) confirmBtn.disabled = true;

      if (!SV_DEMO) {
        const voidKey = tableId + '|' + (line.canonicalUid || line.uid), voidIds = confirmVoidLine.ids || (confirmVoidLine.ids = new Map());   // « annuler 1 » est un delta : rejoué, rien de plus
        if (!voidIds.has(voidKey)) voidIds.set(voidKey, 'voi-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12));
        try {
          const data = await postServiceCancellation({
              merchant: svSlug(),
              voidLine: { requestId: voidIds.get(voidKey),
                table: tableId,
                ...(line.orderId ? { orderId: line.orderId } : {}),
                lineId: line.canonicalUid || line.uid || line.id,
                qty: 1,
                reason: selectedVoidReason,
                isWaste: selectedVoidIsWaste,
                actor: activeRole.fullName || activeRole.name || 'Serveur'
              }
          });
          voidIds.delete(voidKey);
          if (data.alertSent) {
            line.voidPending = true;
            toast(`Annulation demandée · attente de la cuisine · ${line.name}`);
            $('#void-reason-modal').classList.remove('is-open');
            if (confirmBtn) confirmBtn.disabled = false;
            voidLineTarget = null;
            renderTableDetail();
            return;
          }
          toast(`${line.name} annulé en cuisine`);
        } catch (err) {
          toast(`Annulation : ${err.message || 'erreur réseau'}`);
          if (confirmBtn) confirmBtn.disabled = false;
          return;
        }
      }

      svSetTableLines(tableId, applyGroupedLineQtyDelta(tableOrders[tableId] || [], line, -1, true));
      markDirty(tableId);
      $('#void-reason-modal').classList.remove('is-open');
      if (confirmBtn) confirmBtn.disabled = false;
      voidLineTarget = null;
      renderTableDetail();
    }

async function changeOrderQty(tableId, uid, delta) {
      /* One change per line at a time. Two quick taps computed the same target
         from the same line.qty before the first request returned, so one tap
         was lost, and two « − » could open two void requests. */
      const inFlight = changeOrderQty.inFlight || (changeOrderQty.inFlight = new Set());
      const flightKey = tableId + '|' + uid;
      if (inFlight.has(flightKey)) return;
      inFlight.add(flightKey);
      try {
      const order = tableOrders[tableId];
      if (!order) return;
      const offers = window.KiwiMenuPromos && window.KiwiMenuPromos.deals, tapped = order.find(l => l.uid === uid), line = delta < 0 && offers && offers.instead ? offers.instead(order, tapped) : tapped;   // « 2 pour 1 » : l'unité qui laisse l'offre juste (caisse/deals.js)
      if (!line) return;
      if (line.voidPending && delta < 0) { toast('Annulation déjà en attente de la cuisine'); return; }
      if (line.kind === 'formula-part') return;

      if (line.kind === 'formula' && delta > 0) {
        openFormulaSheet(line.id, 1);
        return;
      }

      // Pre-send local modification
      if (!line.sentQty || (line.qty > line.sentQty && (delta > 0 || line.qty - 1 >= line.sentQty))) {   // une unité attend encore « Lancer » : le geste reste ici
        svSetTableLines(tableId, applyGroupedLineQtyDelta(order, line, delta, false));
        markDirty(tableId);
        renderTableDetail();
        return;
      }

      /* Plat envoyé. Sur un plat accepté, « + » et « − » sont des deltas : un
         geste rejoué après un délai comptait deux fois. Chaque geste garde son
         identifiant tant qu'il n'a pas de réponse (le serveur rend la première)
         et dit l'état lu de la commande ; sans réponse, la table est relue. */
      const pending = changeOrderQty.pending || (changeOrderQty.pending = new Map());
      const send = async (qty, extra) => {
        const key = flightKey + '|' + qty, seen = serviceCanonicalOrders.get(line.orderId), kept = pending.get(key);   // déjà visible à la relecture : geste fait, le suivant est neuf
        const done = kept && [...serviceCanonicalOrders.values()].some(o => (o.lines || []).some(l => l && (l.editReq === kept || (l.voidAlert && l.voidAlert.requestId === kept))));
        const requestId = (!done && kept) || 'edl-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
        pending.set(key, requestId);
        try {
          const res = await svFetchJson('/api/order/queue', { method: 'POST', credentials: 'same-origin', cache: 'no-store', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ merchant: svSlug(), editLine: { table: tableId, ...(line.orderId ? { orderId: line.orderId } : {}), lineId: line.canonicalUid || line.uid || line.id,
              qty, requestId, ...(seen && seen.updated_ts ? { seenTs: seen.updated_ts } : {}), ...extra, actor: activeRole.fullName || activeRole.name || 'Serveur' } }) });
          pending.delete(key);
          if (seen && res.data && res.data.updatedTs) seen.updated_ts = res.data.updatedTs;
          if (res.data && res.data.error === 'order-changed') { pollServiceSync(); toast(employeePick('La commande a changé · vérifiez la table', 'The order changed · check the table', 'تغيّر الطلب · تحقق من الطاولة')); return null; }
          return res;
        } catch (err) {
          pollServiceSync();
          toast(err && err.timeout ? employeePick('Pas de réponse · vérifiez la table avant de réessayer', 'No answer · check the table before trying again', 'لا رد · تحقق من الطاولة قبل إعادة المحاولة') : employeePick('Pas de réseau · vérifiez la table avant de réessayer', 'No network · check the table before trying again', 'لا توجد شبكة · تحقق من الطاولة قبل إعادة المحاولة'));
          return null;
        }
      };
      if (delta < 0) {
        const newQty = line.qty + delta;
        if (newQty <= 0) {
          openVoidReasonModal(tableId, line);
          return;
        }
        if (!SV_DEMO) {
          const res = await send(newQty, { isWaste: 0 });
          if (!res) return;
          const data = res.data;
          if (!res.ok || (data && !data.ok)) {
            toast(`Modification refusée · ${svErrLabel(data && data.error)}`);
            return;
          }
          if (data.alertSent || data.tier === 2) {
            line.voidPending = true;
            toast(`Réduction demandée · attente de la cuisine · ${line.name}`);
            renderTableDetail();
            return;
          }
          toast(`${line.name} modifié (${newQty}×)`);
        }
        line.qty = newQty;
        line.sentQty = Math.min(line.sentQty, line.qty);
        renderTableDetail();
        return;
      }

      if (delta > 0) {
        if (offers && offers.covers && offers.covers(line.id) && !line.kind && !(line.opts || []).length && !(line.note || '').trim()) { addToTableOrder(tableId, line.id); renderTableDetail(); return; }   // une offre court : un tour neuf, au prix de l'offre, à lancer
        const targetQty = line.qty + delta;
        if (!SV_DEMO) {
          const res = await send(targetQty, {});
          if (!res) return;
          const data = res.data;
          if (!res.ok || (data && !data.ok)) {
            toast(`Ajout refusé · ${svErrLabel(data && data.error)}`);
            return;
          }
          if (data.action === 'appended' && data.appendedLine) {
            if (data.replayed && (tableOrders[tableId] || []).some(l => l.uid === data.appendedLine.uid || l.canonicalUid === data.appendedLine.uid)) return;
            svAddLine(tableId, {
              uid: data.appendedLine.uid || newLineUid(),
              id: line.id,
              name: line.name,
              price: Number.isFinite(+data.appendedLine.unitPrice) ? +data.appendedLine.unitPrice : line.price,   // « + » sur le plat offert : le nouveau se paie
              qty: data.appendedLine.qty || delta,
              opts: line.opts || [],
              note: '',
              sentQty: data.appendedLine.qty || delta,   // déjà écrite en cuisine par ce geste : « Lancer » ne la renvoie pas
            });
            toast(`+1 ${line.name} ajouté`);
            renderTableDetail();
            return;
          }
        }
        line.qty = targetQty;
        if (line.sentQty) line.sentQty = targetQty;
        renderTableDetail();
        return;
      }
      } finally { inFlight.delete(flightKey); }
    }

function empPayRefsRead() {
      try {
        const raw = JSON.parse(localStorage.getItem(EMP_PAY_REFS_KEY) || '{}');
        return raw && typeof raw === 'object' ? raw : {};
      } catch (_) { return {}; }
    }

