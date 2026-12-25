/* OrderPro payment. Exports: sendServiceRequest, callServer, openBill, renderBill, closeBill, setTipPercent, confirmBill, openSplit, closeSplit, setSplitMode, setEgalCount, setArticleCount, setSplitPerson, toggleSplitItem, refreshSplitUI, personSubtotal, renderSplitArticle, confirmSplit, sendOrder, onSessionClosed, LIVE, onOrderStatus, applyOrderStatus, watchTableOrder, dropUnavailable, restartMenu, playChime, showTakeout, resumeTakeout, repaintOrder.
 * Reads/writes only the declared live scope below; browser capabilities are checked by orderpro-boundary-test.
 * Classic lexical adapter intentionally preserves original function bodies, including assignments. */
KiwiOrderMenu.orderProParts.define('payment', ["$","$$","MENU","NET","ORDER_DONE","ORDER_STATE_KEY","PREP_STAGE","SESSION","TIP_LEVELS","activeMenuFilter","cart","closeCart","cur","currentOrderId","describeOptionChoices","describeOptionVisuals","describeOptions","escapeHtml","fmtAmount","gotoScreen","groupLabel","itemOf","lastStatus","lineKey","loadSent","money","moveTable","nameOf","openCustomizer","orderMode","orderNumber","pendingRef","rebuildSent","refreshCartUI","reloadMenu","renderMenu","renderMenuSubtabs","saveSent","sentLines","sentOrders","serviceRequestPending","sessionTotal","showToast","splitState","t","tableNumber","tipPercent","toCents","totals"], function (scope) {
  const draft = { create: KiwiOrderMenu.orderProParts.extension('draft', 'create') };
  const splitMoney = KiwiOrderMenu.orderProParts.extension('money', 'compute');
  with (scope) {
    async function sendServiceRequest(action) {
      if (serviceRequestPending || !SESSION.id || SESSION.closed) return false;
      serviceRequestPending = true;
      const res = await NET.serviceRequest(SESSION.id, action);
      serviceRequestPending = false;
      if (res && res.ok) return true;
      if (res && res.error === 'session-closed') SESSION.markClosed('settle');
      else showToast(t('request_failed'));   // pas « commande non envoyée » : le repas, lui, est bien parti
      return false;
    }

    async function callServer() {
      const pill = document.querySelector('[data-service="call-server"]');
      pill.classList.add('is-pulled');
      if (await sendServiceRequest('call-server')) {
        showToast(`${t('toast_server_coming_pre')} ${tableNumber}`, true);
      }
      setTimeout(() => pill.classList.remove('is-pulled'), 4000);
    }

    function openBill() {
      renderBill();
      setTipPercent(splitStands() ? tipPercent : 0);

      $('#bill-sheet').classList.add('is-open');
      $('#bill-sheet').setAttribute('aria-hidden', 'false');
    }

    function renderBill() {
      $('#bill-table').textContent = tableNumber;
      const ordersEl = $('#bill-orders');
      if (ordersEl) {
        const off = o => o.status === 'rejected' || !o.lines.length;
        ordersEl.innerHTML = sentOrders.map(o => `
          <li class="bill-order${off(o) ? ' is-refused' : ''}">
            <span>${escapeHtml(t('bill_order_label'))} ${escapeHtml(o.number || '')}</span>
            <span>${escapeHtml(t(off(o) ? 'bill_order_refused' : ORDER_STATE_KEY[o.status] || 'prep_accepted'))}</span>
          </li>${(o.gone || []).map(l => `
          <li class="bill-order">
            <span><s>${escapeHtml(dishRow(l))}</s></span>
            <span>${escapeHtml(t('line_gone'))}</span>
          </li>`).join('')}`).join('');
        ordersEl.hidden = !sentOrders.length;
      }

      // Aggregate sent lines by lineKey
      const agg = new Map();
      for (const l of sentLines) {
        // Same dish at two prices (a promotion that ended) stays two rows.
        const key = lineKey(l.id, l.options, l.note) + '|' + toCents(l.unitPrice);
        if (agg.has(key)) agg.get(key).qty += l.qty;
        else agg.set(key, { ...l });
      }
      const billItems = [...agg.values()];

      const itemsEl = $('#bill-items');
      if (billItems.length === 0) {
        itemsEl.innerHTML = `<li class="bill-empty">${t('bill_empty')}</li>`;
      } else {
        itemsEl.innerHTML = billItems.map(l => {
          const opts = describeOptions(l);
          return `
            <li class="bill-row">
              <div class="bill-row-info">
                <div class="bill-row-name">${l.qty}× ${escapeHtml(nameOf(l.id))}</div>
                ${opts ? `<div class="bill-row-opts">${escapeHtml(opts)}</div>` : ''}
              </div>
              <div class="bill-row-price">${money(l.qty * l.unitPrice)}</div>
            </li>
          `;
        }).join('');
      }

      // Update bill subtitle (e.g. "Table 7")
      const subtitleEl = $('#bill-subtitle');
      if (subtitleEl) subtitleEl.innerHTML = `${t('badge_table')} <span id="bill-table">${tableNumber}</span>`;

      $('#bill-subtotal-value').textContent = `${money(sessionTotal)}`;
      if (globalThis.KiwiGuest) globalThis.KiwiGuest.decorateBill();
    }

    function closeBill() {
      $('#bill-sheet').classList.remove('is-open');
      $('#bill-sheet').setAttribute('aria-hidden', 'true');
    }

    function setTipPercent(pct) {
      tipPercent = pct;
      const amounts = splitMoney(toCents(sessionTotal), pct, 1);
      const tipAmt = amounts.tip / 100, total = amounts.total / 100;

      const tipAmtEl = $('#tip-amount');
      tipAmtEl.textContent = `+${money(pct === 0 ? 0 : tipAmt)}`;
      tipAmtEl.classList.toggle('is-zero', pct === 0);

      // Jar fill — 20% tip fills jar to top, 25%+ overflows
      const fillPct = Math.min(100, pct * 5);
      const offset = 86 * (1 - fillPct / 100);
      const fill = $('#tip-jar-fill');
      const shimmer = $('#tip-jar-shimmer');
      if (fill) fill.style.transform = `translateY(${offset}px)`;
      if (shimmer) shimmer.style.transform = `translateY(${offset}px)`;

      // Level label
      const level = TIP_LEVELS.find(l => pct >= l.min && pct <= l.max) || TIP_LEVELS[0];
      const lbl = $('#tip-level');
      lbl.textContent = t(level.key);
      lbl.classList.toggle('is-empty', !!level.empty);
      lbl.classList.toggle('is-celebrated', !!level.celebrated);

      // Sparkles + shimmer
      const wrap = $('#tip-jar-wrap');
      wrap.classList.toggle('is-overflow', pct >= 20);
      wrap.classList.toggle('is-fancy', pct >= 13);

      // Chip active state
      $$('.tip-chip').forEach(c => {
        c.classList.toggle('is-active', parseInt(c.dataset.tip, 10) === pct);
      });

      // Total
      $('#bill-total-value').textContent = `${money(total)}`;
      paintSplit();
    }

    async function confirmBill() {
      if (!await sendServiceRequest('ask-bill')) return;
      if (globalThis.KiwiGuest) globalThis.KiwiGuest.billAsked();
      closeBill();
      // This requests the whole table's bill, not this phone's subtotal or an
      // unsaved tip. A successful write is not a promise that staff has arrived.
      showToast(`${t('toast_bill_asked_pre')} ${tableNumber}`, true);
    }

    function openSplit() {
      if (sessionTotal === 0) return; // nothing to split
      // Reset assignments when opening fresh; a confirmed split reopens as it was left
      if (!splitStands()) { splitState.assignments = {}; splitState.selectedPerson = 0; }
      refreshSplitUI();
      setSplitMode(splitState.mode);
      $('#split-sheet').classList.add('is-open');
      $('#split-sheet').setAttribute('aria-hidden', 'false');
    }

    function closeSplit() {
      $('#split-sheet').classList.remove('is-open');
      $('#split-sheet').setAttribute('aria-hidden', 'true');
    }

    function setSplitMode(mode) {
      splitState.mode = mode;
      $$('.split-mode-tab').forEach(tab =>
        tab.classList.toggle('is-active', tab.dataset.splitMode === mode));
      $('#split-egal').hidden = mode !== 'egal';
      $('#split-article').hidden = mode !== 'article';
      refreshSplitUI();
    }

    function setEgalCount(count) {
      splitState.egalCount = count;
      $$('[data-egal-count]').forEach(c =>
        c.classList.toggle('is-active', parseInt(c.dataset.egalCount, 10) === count));
      refreshSplitUI();
    }

    function setArticleCount(count) {
      splitState.articleCount = count;
      if (splitState.selectedPerson >= count) splitState.selectedPerson = 0;
      // Drop any assignment that points to a now-out-of-range person
      Object.keys(splitState.assignments).forEach(k => {
        if (splitState.assignments[k] >= count) delete splitState.assignments[k];
      });
      $$('[data-article-count]').forEach(c =>
        c.classList.toggle('is-active', parseInt(c.dataset.articleCount, 10) === count));
      refreshSplitUI();
    }

    function setSplitPerson(idx) {
      splitState.selectedPerson = idx;
      renderSplitArticle();
    }

    function toggleSplitItem(lineIdx) {
      const cur = splitState.assignments[lineIdx];
      if (cur === splitState.selectedPerson) delete splitState.assignments[lineIdx];
      else splitState.assignments[lineIdx] = splitState.selectedPerson;
      renderSplitArticle();
    }

    function refreshSplitUI() {
      const amounts = splitMoney(toCents(sessionTotal), tipPercent, splitState.egalCount);
      const subtotal = amounts.subtotal / 100, tipAmt = amounts.tip / 100, grand = amounts.total / 100;
      // Subtitle
      const subtitleEl = $('#split-subtitle');
      if (subtitleEl) {
        subtitleEl.textContent = t('split_subtitle_tpl')
          .replace('{n}', tableNumber || '·')
          .replace('{total}', fmtAmount(grand))
          .replace('{cur}', cur());
      }
      if (splitState.mode === 'egal') {
        $('#split-egal-subtotal').textContent = `${money(subtotal)}`;
        $('#split-egal-tip').textContent = `${money(tipAmt)}`;
        $('#split-egal-per').textContent = shareRows(amounts.parts).join('\n');
      } else {
        renderSplitArticle();
      }
    }

    /* Un article par assiette : deux thés commandés ensemble se partagent entre deux personnes, comme à la caisse. */
    const splitUnits = () => sentLines.flatMap(line => Number.isInteger(line.qty)
      ? Array.from({ length: line.qty }, () => ({ line, cents: toCents(line.unitPrice) }))
      : [{ line, cents: Math.round(line.qty * toCents(line.unitPrice)) }]);

    function personSubtotal(personIdx) {
      return splitUnits().reduce((sum, unit, idx) => splitState.assignments[idx] === personIdx ? sum + unit.cents : sum, 0) / 100;
    }

    function renderSplitArticle() {
      const tabsEl = $('#split-people-tabs');
      const poolEl = $('#split-items-pool');
      if (!tabsEl || !poolEl) return;
      /* r22 · orderpro#B1. Each render rebuilds the tabs and the pool: the person
         a guest just chose from the keyboard lost the focus with its button.
         Whatever split control held the focus gets it back after the rebuild. */
      const had = document.activeElement;
      const focusSel = had && had.closest && (had.closest('#split-people-tabs [data-split-person]')
        ? `#split-people-tabs [data-split-person="${had.getAttribute('data-split-person')}"]`
        : had.closest('#split-items-pool [data-split-item]') ? `#split-items-pool [data-split-item="${had.getAttribute('data-split-item')}"]` : '');

      const people = Array.from({ length: splitState.articleCount }, (_, i) => i);
      const weights = people.map(i => toCents(personSubtotal(i)));
      const amounts = splitMoney(toCents(sessionTotal), tipPercent, people.length, weights);
      tabsEl.innerHTML = people.map(i => {
        const total = amounts.parts[i] / 100;
        const isActive = splitState.selectedPerson === i;
        return `
          <button class="split-person-tab ${isActive ? 'is-active' : ''}" type="button" data-split-person="${i}">
            <span class="name">${t('split_person_pre')} ${i + 1}</span>
            <span class="val">${money(total)}</span>
          </button>
        `;
      }).join('');

      poolEl.innerHTML = splitUnits().map(({ line, cents }, idx) => {
        const owner = splitState.assignments[idx], opts = describeOptions(line);
        const isMine = owner === splitState.selectedPerson;
        const isOther = owner != null && owner !== splitState.selectedPerson;
        const ownerLabel = isOther ? `${t('split_person_pre')} ${owner + 1}` : '';
        return `
          <div class="split-pool-item ${isMine ? 'is-mine' : ''} ${isOther ? 'is-other' : ''}"
               data-split-item="${idx}" ${isOther ? `data-owner="${escapeHtml(ownerLabel)}"` : ''}>
            <span class="info">
              <span class="name">${escapeHtml(nameOf(line.id))}</span>
              ${opts ? `<small>${escapeHtml(opts)}</small>` : ''}
            </span>
            <span class="price">${money(cents / 100)}</span>
          </div>
        `;
      }).join('');
      const back = focusSel && document.querySelector(focusSel);
      if (back && back.focus) back.focus({ preventScroll: true });
    }

    /* r22 · orderpro#B1. A split assigns plates by their place in splitUnits, and a
       status that comes back while the sheet is open (an order refused at the
       till) rebuilds that list: a dish then slid to whoever held the next place,
       and the sheet kept the old amounts. The owners travel with the line itself,
       a refused line leaves the split, and the open sheet is redrawn. */
    function keepSplitAcross(rebuild) {
      const open = $('#split-sheet') && $('#split-sheet').classList.contains('is-open');
      const owners = open ? splitUnits().map((unit, idx) => [unit.line, splitState.assignments[idx]]) : null;
      rebuild();
      if (!open) return;
      const next = {};
      splitUnits().forEach((unit, idx) => {
        const at = owners.findIndex(([was]) => was === unit.line);   // deux assiettes du même plat : chacune la sienne
        const who = at < 0 ? null : owners.splice(at, 1)[0][1];
        if (who != null) next[idx] = who;
      });
      splitState.assignments = next;
      if (sessionTotal === 0) closeSplit();
      else refreshSplitUI();
    }

    /* Des parts égales ne diffèrent que d'un centime : « 4 × 55,28 MAD, 4 × 55,27 MAD », pas huit montants. */
    function shareRows(parts, counted) {
      const same = new Map();
      parts.forEach(c => same.set(c, (same.get(c) || 0) + 1));
      return [...same].map(([c, n]) => (counted || same.size > 1 ? `${n} × ` : '') + money(c / 100));
    }
    /* Ce que chacun doit, ou null tant qu'un article n'est à personne. */
    function splitParts() {
      if (splitState.mode === 'egal') return splitMoney(toCents(sessionTotal), tipPercent, splitState.egalCount).parts;
      const weights = Array.from({ length: splitState.articleCount }, (_, i) => toCents(personSubtotal(i)));
      return weights.reduce((sum, n) => sum + n, 0) === toCents(sessionTotal) ? splitMoney(toCents(sessionTotal), tipPercent, weights.length, weights).parts : null;
    }
    /* Le partage confirmé reste écrit dans l'addition, au-dessus de « Demander l'addition »,
       tant que les plats n'ont pas changé : un message de trois secondes ne s'annonce pas au serveur. */
    function splitStands() { return !!splitState.told && splitState.told === `${SESSION.id}|${sessionTotal}`; }
    function paintSplit() {
      const note = $('#bill-split'), parts = splitStands() ? splitParts() : null;
      note.hidden = !parts;
      note.textContent = !parts ? '' : [t('toast_split_egal')].concat(splitState.mode === 'egal' ? shareRows(parts, true)
        : parts.map((c, i) => c ? `${t('split_person_pre')} ${i + 1} · ${money(c / 100)}` : '').filter(Boolean)).join('\n');
    }

    function confirmSplit() {
      if (!splitParts()) { showToast(t('split_tap_items')); return; }
      splitState.told = `${SESSION.id}|${sessionTotal}`;
      closeSplit();
      paintSplit();
      $('#bill-confirm-btn').scrollIntoView?.({ block: 'center' });   // la suite du geste : demander l'addition
    }

    const dishRow = l => `${l.qty}× ${nameOf(l.id)}`;

    /* Les lignes que le serveur a écrites, avec les choix faits sur ce téléphone :
       son prix, et l'identité sous laquelle il dira ce qu'il en reste. Une offre
       « X achetés, Y offerts » en fait deux d'une seule, toujours à la suite.
       Autre chose que ça : null, le téléphone garde les siennes. */
    function servedLines(mine, theirs) {
      const out = [];
      let j = 0, used = 0;
      for (const s of Array.isArray(theirs) ? theirs : []) {
        if (!s || s.kind === 'formula-part') continue;
        if (mine[j] && used >= mine[j].qty) { j++; used = 0; }
        const l = mine[j], qty = Number(s.qty), unitPrice = Number(s.unitPrice);
        if (!l || String(l.id) !== String(s.id) || !(qty > 0) || used + qty > l.qty || !isFinite(unitPrice)) return null;
        used += qty;
        out.push({ id: l.id, options: l.options, note: l.note || '', qty, unitPrice, uid: String(s.uid || '') });
      }
      return j === mine.length - 1 && used === mine[j].qty ? out : null;
    }

    /* Le comptoir peut corriger une commande envoyée. Les quantités qui restent
       viennent du serveur ; rend ce qui a été retiré, ou null si rien n'a bougé. */
    function followLines(o, kept) {
      if (!Array.isArray(kept) || !o.lines.length || !o.lines.every(l => l.uid)) return null;
      const left = new Map(kept), gone = [];
      let moved = false;
      o.lines.forEach(l => {
        const qty = Number(left.get(l.uid)) || 0;
        if (qty === l.qty) return;
        moved = true;
        if (qty < l.qty) gone.push({ ...l, qty: l.qty - qty });
        l.qty = qty;
      });
      if (!moved) return null;
      o.lines = o.lines.filter(l => l.qty > 0);
      o.gone = (o.gone || []).concat(gone);
      o.total = o.lines.reduce((c, l) => c + toCents(l.unitPrice) * l.qty, 0) / 100;
      return gone;
    }

    /* Le récapitulatif d'après l'envoi : ce qui arrive, un plat par ligne avec
       ce qui a été choisi (« 1× Kefta · 1× Kefta » ne se vérifie pas), le total
       calculé par la caisse, puis, barré, ce que l'équipe a retiré. Une commande
       refusée est barrée en entier. */
    function paintRecap(o) {
      const el = $(orderMode === 'takeout' ? '#cashier-items' : '#success-items');
      const refused = o.status === 'rejected', gone = o.gone || [];
      const how = l => [describeOptions(l), l.note ? `« ${l.note} »` : ''].filter(Boolean).join(' · ');
      const list = (ls, off) => ls.map(l => {
        const dish = `<bdi>${escapeHtml(dishRow(l))}</bdi>`, chosen = how(l);   // « 1× » reste devant son plat en arabe
        return `<span class="recap-line">${off ? `<s>${dish}</s>` : dish}${chosen && !off ? `<small>${escapeHtml(chosen)}</small>` : ''}</span>`;
      }).join('');
      /* La liste défile seule : l'écran ne défile pas, et le total reste en vue sur un petit téléphone. */
      el.innerHTML = `<span class="recap-list" tabindex="0">${list(refused ? o.lines.concat(gone) : o.lines, refused)}${!refused && gone.length
        ? `<span class="recap-gone">${escapeHtml(t('line_gone'))}${list(gone, true)}</span>` : ''}</span>`
        + (!refused && orderMode !== 'takeout' && o.total > 0 ? `<span class="recap-total"><span>${escapeHtml(t('cashier_total'))}</span><strong>${escapeHtml(money(o.total))}</strong></span>` : '');
      if (orderMode === 'takeout') $('#cashier-total').textContent = money(o.total);
    }

    async function sendOrder(again) {
      if (!cart.size) return;
      if (globalThis.KiwiOrderMenu && KiwiOrderMenu.blocked()) {
        showToast(t(KiwiOrderMenu.ordering() ? 'closed_why' : 'ordering_off_note'));
        return;
      }
      const btn = $('#send-btn');
      if (btn.classList.contains('is-loading')) return;
      if (SESSION.closed) { gotoScreen('screen-thanks'); return; }
      if (orderMode === 'takeout') readySound();
      const label = $('#send-label');
      const prevLabel = label ? label.textContent : '';
      const loadingOwner = { scope: SESSION.sendScope() };
      btn.orderProLoadingOwner = loadingOwner;
      const releaseLoading = (restoreLabel = true) => {
        if (btn.orderProLoadingOwner !== loadingOwner) return;
        btn.classList.remove('is-loading');
        if (label && restoreLabel) label.textContent = prevLabel;
        delete btn.orderProLoadingOwner;
      };
      btn.classList.add('is-loading');
      if (label) label.textContent = t('order_sending');

      const totalNow = totals().total;
      // Snapshot current cart into sentLines (for à-table bill aggregation)
      const linesCopy = [...cart.values()].map(l => ({ ...l, options: { ...l.options } }));

      // Resolve the visit BEFORE choosing its retry identity.
      if ((!SESSION.id || SESSION.mode !== orderMode || String(SESSION.table || '') !== String(orderMode === 'table' ? tableNumber : ''))
          && !(await SESSION.open(orderMode, orderMode === 'table' ? tableNumber : ''))) {
        releaseLoading();
        return;
      }
      loadingOwner.scope = SESSION.sendScope();

      /* On n'envoie plus ni les noms ni les prix : rien que des identifiants et
         des quantités. Le serveur ouvre la carte publiée par le commerçant, y
         lit le prix et recalcule le total. Avant, une requête modifiée créait
         une commande à 1 MAD pour un plat à 250 et le ticket cuisine sortait
         avec le faux prix. */
      const makeLinesPayload = ref => draft.create({ ...scope, linesCopy }).makeLinesPayload(ref);

      // Hash the exact payload with neutral formula IDs, then restore its ref
      // before deriving the real formulaUid/lineId values. No basket is stored.
      const neutralPayload = makeLinesPayload('');
      const attempt = await SESSION.prepareSend(neutralPayload);
      if (SESSION.closed || attempt.scope !== SESSION.sendScope()) {
        SESSION.clearPendingSend(attempt);
        pendingRef = '';
        releaseLoading();
        return;
      }
      pendingRef = attempt.ref;
      const linesPayload = neutralPayload.map(line => !line.formulaUid ? line : {
        ...line, formulaUid: (pendingRef + line.formulaUid).slice(0, 40),
        ...(line.lineId ? { lineId: (pendingRef + line.lineId).slice(0, 60) } : {}),
      });

      /* Le prix reste celui de la carte publiée. Ceci dit seulement ce que le client a LU,
         pour qu'un prix monté entre-temps lui soit montré au lieu d'être facturé. */
      const basket = JSON.stringify(neutralPayload), told = sendOrder.told;
      const shown = told && told.basket === basket ? told.sum : Number($('#cart-grand')?.dataset?.total) || totalNow;

      let res = await NET.placeOrder({
        mode: orderMode,                       // 'table' | 'takeout'
        table: orderMode === 'table' ? tableNumber : '',
        session: SESSION.id || '',
        ref: pendingRef,
        lines: linesPayload,
        shown,
        ...(globalThis.KiwiGuest ? globalThis.KiwiGuest.orderExtras() : {}),
      });

      const currentVisit = !SESSION.closed && attempt.scope === SESSION.sendScope();
      releaseLoading(currentVisit);
      // A response can outlive payment and an explicit reorder. Retire an
      // acknowledged old attempt, but never apply it to the new visit's UI.
      if (!currentVisit) {
        if (res && res.ok) SESSION.clearPendingSend(attempt);
        if (pendingRef === attempt.ref) pendingRef = '';
        return;
      }

      if (!res || !res.ok) {
        const err = res && res.error;
        /* La session a été fermée pendant qu'on commandait : l'addition vient
           d'être réglée. Le dire franchement vaut mieux qu'un « échec » qui
           inviterait à réessayer indéfiniment. */
        if (err === 'session-closed') {
          /* À emporter, la visite finit avec la remise de la commande précédente :
             celle-ci en ouvre une autre. */
          if (orderMode === 'takeout' && again !== true) {
            SESSION.clearPendingSend(attempt);
            pendingRef = '';
            SESSION.id = '';
            return sendOrder(true);
          }
          SESSION.markClosed('settle');
          return;
        }
        if (err === 'service-closed') { showToast(t('order_closed')); reloadMenu(); return; }   // les horaires viennent de changer : la page se relit, et dit quand elle rouvre
        if (err === 'price-changed') {
          SESSION.clearPendingSend(attempt);
          pendingRef = '';
          sendOrder.told = { basket, sum: Number(res.total) || 0 };
          await reloadMenu();
          showToast(t('order_total_new').replace('{n}', money(sendOrder.told.sum)));
          return;
        }
        /* La caisse a déplacé la table entre deux battements : on suit, et la
           même commande repart sous le bon numéro. */
        if (err === 'session-table-mismatch' && await followVisit(await NET.sessionStatus(SESSION.id))) {
          SESSION.clearPendingSend(attempt);
          pendingRef = '';
          return sendOrder();
        }
        /* « Servir au ftour » arrivé trop tard : on décoche, on le dit, le
           client renvoie la même commande pour tout de suite. */
        if (err === 'ftour-unavailable') {
          SESSION.clearPendingSend(attempt);
          pendingRef = '';
          if (globalThis.KiwiGuest) globalThis.KiwiGuest.ftourRefused();
          return;
        }
        /* La file est pleine : renvoyer échouerait pareil. On le dit, et on
           envoie le client vers l'équipe. */
        if (err === 'queue-full' || err === 'table-queue-full') {
          SESSION.clearPendingSend(attempt);
          pendingRef = '';
          showToast(t('order_busy'));
          return;
        }
        /* La carte a bougé sous les doigts du client — un plat épuisé, un plat
           retiré. On le dit avec le nom, et on retire la ligne : réessayer à
           l'identique échouerait exactement pareil. */
        if (err === 'menu-changed') {
          SESSION.clearPendingSend(attempt);
          pendingRef = '';
          const invalidOpts = Array.isArray(res.invalidOptions) ? res.invalidOptions.filter(Boolean) : [];
          const gone = [].concat(res.unavailable || [], res.unknown || []).filter(Boolean);

          if (invalidOpts.length) {
            await reloadMenu();   // la fiche se rouvre sur la carte d'aujourd'hui : celle d'avant proposait encore le choix retiré
            const targetNames = invalidOpts.join(', ');
            showToast(t('order_options_changed').replace('{n}', targetNames || t('order_item_fallback')));
            let reopened = false;
            for (const [key, line] of [...cart.entries()]) {
              const m = itemOf(line.id);
              const match = invalidOpts.includes(line.id) || (m && invalidOpts.includes(m.name));
              if (match && m) {
                openCustomizer(m, line.qty, key);
                reopened = true;
                break;
              }
            }
            if (!reopened) {
              refreshCartUI();
              reloadMenu();
            }
            return;
          }

          if (gone.length) {
            const targetGone = gone.join(', ');
            showToast(t('order_gone').replace('{n}', targetGone || t('order_item_fallback')));
            await reloadMenu();
            dropUnavailable(res.unknown || [], res.unavailable || []);
            return;
          }

          showToast(t('order_menu_updated'));
          reloadMenu();
          return;
        }
        const lost = err === 'network' || err === 'request-timeout';
        showToast(err === 'request-timeout' ? t('order_timeout')
          : lost && !attempt.durable ? t('order_retry_local')
          : lost ? t('order_unconfirmed') : t('order_failed'));
        return;                                // cart intact — they can retry
      }

      SESSION.clearPendingSend(attempt);
      pendingRef = '';
      $('#toast').classList.remove('is-visible');   // « renvoyez » n'a plus cours une fois la commande partie
      globalThis.KiwiOrderMenu?.basketLost?.(t, null);
      currentOrderId = String(res.id || '');
      lastStatus = '';
      /* Le total qui compte est celui que le SERVEUR a calculé. S'il diffère de
         ce que le téléphone affichait (un prix changé au bureau il y a dix
         secondes), c'est le sien qui est vrai, et le client doit voir celui-là
         sur son écran de confirmation. */
      const serverTotal = Number(res.total);
      const shownTotal = isFinite(serverTotal) && serverTotal > 0 ? serverTotal : totalNow;
      closeCart();
      // One record per order, priced by the server (a replayed send is the same order).
      const lines = servedLines(linesCopy, res.lines) || linesCopy.map(l => ({
        id: l.id, options: l.options, note: l.note || '', qty: l.qty, unitPrice: l.unitPrice }));
      let sent = sentOrders.find(o => o.id === currentOrderId);
      // `until`: how long a reopened page still looks for this takeaway order.
      if (!sent) sentOrders.push(sent = { id: currentOrderId, number: String(res.number || ''), status: 'pending', total: shownTotal, lines,
        until: Math.max(Date.now(), Number(res.ftour) || 0) + 3 * 60 * 60 * 1000 });
      rebuildSent();
      saveSent();
      if (orderMode === 'takeout') {
        showTakeout(sent);
        LIVE.start();
      } else {
        $('#success-table').textContent = tableNumber;
        paintRecap(sent);
        gotoScreen('screen-success');
        watchTableOrder();
        if (globalThis.KiwiGuest) globalThis.KiwiGuest.onSent(lines, res);
      }
      cart.clear();
      refreshCartUI();
    }

    function onSessionClosed() {
      LIVE.stop();
      const sendButton = $('#send-btn');
      if (sendButton && sendButton.orderProLoadingOwner?.scope === SESSION.sendScope()) {
        sendButton.classList.remove('is-loading');
        delete sendButton.orderProLoadingOwner;
      }
      pendingRef = '';
      cart.clear();
      refreshCartUI();
      /* Titre, phrase et icône disent la même chose, et rien ne reste ouvert devant. */
      closeSheets();
      const off = SESSION.closedBy === 'cancelled';
      const say = (id, key) => { const el = $(id); if (el) { el.setAttribute('data-i18n', key); el.textContent = t(key); } };
      say('#thanks-title', off ? 'cancelled_title_a' : 'thanks_title_a');
      say('#thanks-title-em', off ? 'cancelled_title_em' : 'thanks_title_em');
      say('#thanks-sub', SESSION.paidEnd() ? 'thanks_sub' : off ? 'thanks_cancelled' : 'thanks_expired');
      $('#thanks-mark').innerHTML = off ? '<i data-icon="close"></i>' : '<i data-icon="check"></i>';   // dessinée par onClosed(), avec les autres icônes de l'écran
      if (globalThis.KiwiGuest) globalThis.KiwiGuest.onClosed();
      gotoScreen('screen-thanks');
    }

    function closeSheets() {
      ['cart', 'custom', 'bill', 'split'].forEach((name) => {
        const sheet = $(`#${name}-sheet`);
        if (sheet) { sheet.classList.remove('is-open'); sheet.setAttribute('aria-hidden', 'true'); }
      });
    }

    /* La visite a bougé sans se terminer : la caisse a changé la table de place,
       ou l'a réunie avec une autre. Le téléphone gardait son ancien numéro, ses
       commandes suivantes étaient toutes refusées, et une table réunie lisait
       « votre addition est réglée ». Vrai quand il a suivi. */
    async function followVisit(s) {
      if (!s || !s.ok || SESSION.mode !== 'table') return false;
      const joined = /^merged-into-(.+)$/.exec(String(s.closedBy || ''));
      const table = String((s.status === 'open' ? s.table : joined && joined[1]) || '');
      if (!table || table === String(SESSION.table)) return false;
      if (s.status !== 'open' && !(await SESSION.join(table))) return false;
      moveTable(table);
      return true;
    }

    const LIVE = (() => {
      const FAST = 4000;      // une commande est en jeu
      const SLOW = 15000;     // simplement assis, la carte ouverte
      let timer = null, running = false;

      const busy = () => (!!currentOrderId && !ORDER_DONE.has(lastStatus))
        || sentOrders.some(o => !ORDER_DONE.has(o.status));

      async function tick() {
        if (!running || document.hidden) return;

        if (SESSION.id && !SESSION.closed) {
          const s = await NET.sessionStatus(SESSION.id);
          // Injoignable ⇒ on ne conclut RIEN. Déclarer la session fermée sur un
          // réseau qui tousse mettrait le client dehors au milieu du repas.
          if (!(await followVisit(s)) && s && s.ok && s.status !== 'open') {
            /* À emporter, c'est la commande qui dit la fin, pas la visite : une autre
               peut encore attendre, et la prochaine en ouvrira une nouvelle. */
            if (SESSION.mode === 'takeout') {
              if (!busy()) SESSION.id = '';
            } else {
              // Settlement ends the shared visit for EVERY phone, including
              // phones with a draft. Only the explicit reorder action may reseat.
              SESSION.markClosed(s.closedBy);
              return;
            }
          }
        }

        /* Toutes les commandes encore en jeu, pas seulement la dernière : un
           refus de la première doit arriver même après une deuxième commande. */
        const watched = new Set(sentOrders.filter(o => !ORDER_DONE.has(o.status)).map(o => o.id));
        if (currentOrderId) watched.add(currentOrderId);
        for (const id of watched) {
          const r = await NET.orderStatus(id);
          if (r && r.ok) onOrderStatus(id, String(r.status || 'pending'), r.kept);
        }
        stayAwake(running && orderMode === 'takeout' && takeoutLive().some(o => o.status !== 'ready'));
        schedule();
      }

      function schedule() {
        clearTimeout(timer);
        if (!running || document.hidden) return;
        timer = setTimeout(tick, busy() ? FAST : SLOW);
      }
      function start() { running = true; clearTimeout(timer); tick(); }
      function stop() { running = false; clearTimeout(timer); stayAwake(false); }
      function kick() { if (running) { clearTimeout(timer); tick(); } }

      document.addEventListener('visibilitychange', () => { if (!document.hidden) kick(); });
      window.addEventListener('online', kick);
      window.addEventListener('pageshow', kick);

      return { start, stop, kick };
    })();

    function onOrderStatus(id, status, kept) {
      const o = sentOrders.find(x => x.id === id);
      // A refusal strikes the whole order; its lines stay to be read.
      const gone = o && status !== 'rejected' ? followLines(o, kept) : null;
      const moved = !!o && o.status !== status;
      if (o && (moved || gone)) {
        o.status = status;
        keepSplitAcross(() => {
          rebuildSent();
          saveSent();
          if ($('#bill-sheet').classList.contains('is-open')) { renderBill(); setTipPercent(tipPercent); }
        });
        /* La commande à l'écran a son propre message (applyOrderStatus) ; une
           commande précédente refusée doit être dite, avec son numéro. */
        if (status === 'rejected' && id !== currentOrderId) {
          showToast(orderMode === 'takeout' ? t('take_refused').replace('{n}', takeoutRef(o)) : t('order_refused_n').replace('{n}', o.number || '?'));
        }
        if (id === currentOrderId && (gone || status === 'rejected')) paintRecap(o);
        if (gone && gone.length) showToast(`${t('line_gone')} · ${gone.map(dishRow).join(' · ')}`);
        paintOrderPill();
      }
      if (id === currentOrderId) applyOrderStatus(status);
      else if (moved && status === 'ready' && orderMode === 'takeout') { showTakeout(o); playChime(); }
    }

    /* Ce que l'écran dit d'une commande, redit quand le client change de langue. */
    function paintStatus(status) {

      // Salle — l'écran « c'est parti »
      const em = $('.success-eta em');
      if (em) {
        em.removeAttribute('data-i18n');
        em.textContent = status === 'pending' ? t('prep_waiting')
                       : status === 'ready' ? t('prep_ready')
                       : status === 'served' ? t('order_served')
                       : status === 'rejected' ? t('order_refused')
                       : t('prep_accepted');
      }
      /* « Envoyée en cuisine » n'est vrai qu'une fois la caisse d'accord :
         avant, la commande attend au comptoir. Refusée, le titre et l'icône le
         disent aussi : « Commande envoyée » et sa coche restaient au-dessus. */
      const refused = status === 'rejected';
      const title = $('.success-title span'), titleEm = $('.success-title em');
      if (title) {
        title.setAttribute('data-i18n', refused ? 'cancelled_title_a' : 'success_title_a');
        title.textContent = t(refused ? 'cancelled_title_a' : 'success_title_a');
      }
      if (titleEm) {
        titleEm.removeAttribute('data-i18n');
        titleEm.textContent = t(refused ? 'refused_title_em' : status === 'pending' ? 'success_title_em' : 'success_title_em_kitchen');
      }
      $('#screen-success')?.classList.toggle('is-off', refused);

      // Comptoir — la barre de préparation
      const bar = $('#prep-bar-fill');
      if (bar) bar.style.width = (PREP_STAGE[status] || PREP_STAGE.pending) + '%';
    }

    function applyOrderStatus(status) {
      if (status === lastStatus) return;
      lastStatus = status;
      paintStatus(status);
      if (orderMode === 'takeout') { stepTakeout(status); return; }
      if (status === 'rejected') { showToast(t('order_refused')); currentOrderId = ''; }
    }

    /* ── À emporter ─────────────────────────────────────────────────────────
       Pas d'addition à suivre : chaque commande a son numéro et son écran, et
       c'est la caisse qui les fait avancer (acceptée, prête, remise, refusée).
       Le client ne confirme rien, surtout pas un paiement. */
    function takeoutRef(o) { return 'OPD-' + ((o && o.number) || '?'); }
    function takeoutLive() { return sentOrders.filter(o => !ORDER_DONE.has(o.status)); }
    /* Celle à montrer : prête d'abord, sinon la dernière envoyée. */
    function takeoutNow() { const live = takeoutLive(); return live.find(o => o.status === 'ready') || live.pop(); }

    function stepTakeout(status) {
      const o = sentOrders.find(x => x.id === currentOrderId);
      /* Pendant qu'il choisit autre chose sur la carte, seule une commande prête
         l'interrompt ; la pastille de la carte dit le reste. */
      const browsing = $('#screen-menu').classList.contains('is-active');
      if (!ORDER_DONE.has(status)) {
        if (o && (status === 'ready' || !browsing)) showTakeout(o);
        if (status === 'ready') playChime();
        return;
      }
      /* Remise, refusée ou retirée du suivi : une autre commande de ce téléphone
         prend la place. Sinon c'est la fin, dite pour ce qu'elle est. */
      currentOrderId = '';
      const next = takeoutNow();
      if (status === 'archived') showToast(t('order_archived'));
      if (next || cart.size) {
        if (status === 'rejected') showToast(t('take_refused').replace('{n}', takeoutRef(o)));
        if (!browsing) { if (next) showTakeout(next); else gotoScreen('screen-menu'); }
        return;
      }
      SESSION.markClosed(status === 'rejected' ? 'cancelled' : status);
    }

    /* Sur la carte, la commande en cours reste à un geste. */
    function paintOrderPill() {
      const pill = $('#order-pill');
      if (!pill) return;
      const o = orderMode === 'takeout' ? takeoutNow() : null;
      pill.hidden = !o;
      if (!o) return;
      const state = o.status === 'ready' ? 'take_ready' : o.status === 'accepted' ? 'take_accepted' : 'prep_waiting';
      pill.classList.toggle('is-ready', o.status === 'ready');
      pill.innerHTML = `<bdi dir="ltr">${escapeHtml(takeoutRef(o))}</bdi><span>${escapeHtml(t(state))}</span>`;
    }

    function watchTableOrder() {
      paintStatus('pending');
      lastStatus = '';
      LIVE.start();
      LIVE.kick();
    }

    function dropUnavailable(ids, names) {
      const byId = new Set((ids || []).map(String));
      const byName = new Set((names || []).map(n => String(n).toLowerCase()));
      let hit = false;
      for (const m of MENU) {
        const gone = byId.has(m.id) || byName.has(String(m.name || '').toLowerCase());
        if (gone) { m.avail = false; hit = true; }
      }
      const out = [];
      let again = null;
      for (const [key, line] of [...cart.entries()]) {
        const m = itemOf(line.id);
        /* Une carte relue ne contient plus le plat épuisé : sans cette ligne, il restait au
           panier et chaque envoi échouait pareil. */
        if (!m || m.avail === false) { out.push(nameOf(line.id)); cart.delete(key); hit = true; }
        else if (!again && draft.create({}).lostChoice(m, line.options)) again = [m, line.qty, key];
      }
      globalThis.KiwiOrderMenu?.basketLost?.(t, out);
      /* Le plat est là, c'est un de ses choix qui manque : sa fiche se rouvre pour en prendre un autre. */
      if (again) openCustomizer(...again);
      if (!hit) return;
      refreshCartUI();
      renderMenu(activeMenuFilter());
    }

    function restartMenu() {
      $$('.menu-tab').forEach(t => { t.classList.toggle('is-active', t.dataset.tab === 'all'); t.setAttribute('aria-selected', String(t.dataset.tab === 'all')); });
      renderMenuSubtabs('all');
      renderMenu('all');
      paintOrderPill();
      gotoScreen('screen-menu');
    }

    /* Un téléphone ne laisse sonner une page qu'après un geste dessus : le son se
       prépare au toucher qui envoie la commande, et sert encore quand elle est prête. */
    let sound = null;
    function readySound() {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      try {
        if (!sound && Ctx) sound = new Ctx();
        if (sound && sound.state !== 'running') Promise.resolve(sound.resume()).catch(() => {});
      } catch (_) { /* audio unavailable */ }
    }

    /* Un écran qui s'éteint arrête la page, et elle ne sonnerait plus : il reste allumé
       tant qu'une commande se prépare, trois quarts d'heure au plus. */
    let awake = null, awakeFrom = 0;
    async function stayAwake(on) {
      if (on && !awakeFrom) awakeFrom = Date.now();
      if (!on || Date.now() - awakeFrom > 45 * 60 * 1000) {
        const lock = awake;
        awake = null;
        if (!on) awakeFrom = 0;
        if (lock && lock.release) lock.release().catch(() => {});
        return;
      }
      if (awake || !navigator.wakeLock) return;
      awake = {};
      try {
        const lock = await navigator.wakeLock.request('screen');
        if (!awake) { lock.release().catch(() => {}); return; }
        awake = lock;
        lock.addEventListener('release', () => { if (awake === lock) awake = null; });
      } catch (_) { awake = null; }
    }

    function playChime() {
      readySound();
      const ctx = sound;
      if (!ctx) return;
      try {
        const tone = (freq, startSec, durSec, peak) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.value = freq;
          const t0 = ctx.currentTime + startSec;
          gain.gain.setValueAtTime(0, t0);
          gain.gain.linearRampToValueAtTime(peak, t0 + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.0008, t0 + durSec);
          osc.connect(gain).connect(ctx.destination);
          osc.start(t0);
          osc.stop(t0 + durSec + 0.05);
        };
        tone(740, 0.00, 0.45, 0.35); // F#5
        tone(988, 0.18, 0.55, 0.35); // B5
      } catch (_) { /* audio unavailable */ }
    }

    /* L'écran d'une commande à emporter, là où elle en est. Sans commande nommée :
       la dernière en cours, celle de la pastille. */
    function showTakeout(order) {
      const o = order || takeoutNow();
      if (!o) return;
      currentOrderId = o.id;
      lastStatus = o.status;
      orderNumber = takeoutRef(o);
      ['#cashier-number-digits', '#prep-number', '#ready-number'].forEach(id => { $(id).textContent = orderNumber; });
      paintRecap(o);
      paintStatus(o.status);
      closeSheets();
      gotoScreen(o.status === 'ready' ? 'screen-ready' : o.status === 'pending' ? 'screen-cashier' : 'screen-preparing');
    }

    /* Une page rechargée, ou rouverte par le tag du comptoir, retrouve la commande en
       cours : son numéro est tout ce que le client a à montrer. Le serveur dit où elle en
       est, et une commande finie laisse la carte s'ouvrir comme d'habitude. */
    async function resumeTakeout() {
      const kept = SESSION._read();
      if (!kept || !kept.id || kept.mode !== 'takeout' || kept.closedAt) return false;
      SESSION.id = kept.id; SESSION.mode = 'takeout'; SESSION.table = '';
      loadSent(kept.id);
      for (const o of takeoutLive()) {
        const late = !(Date.now() < Number(o.until));
        const r = late ? null : await NET.orderStatus(o.id);
        if (r && r.ok) { o.status = String(r.status || 'pending'); followLines(o, r.kept); }
        else if (late || r || (NET.readError && NET.readError.status === 404)) o.status = 'archived';
      }
      const o = takeoutNow();
      if (!o) sentOrders = [];
      rebuildSent();
      saveSent();
      if (!o) { SESSION.id = ''; return false; }
      orderMode = 'takeout';
      showTakeout(o);
      document.addEventListener('click', readySound, { once: true });
      LIVE.start();
      return true;
    }

    /* Le client a changé de langue : ce que le code avait écrit la suit. */
    function repaintOrder() {
      paintOrderPill();
      const o = sentOrders.find(x => x.id === currentOrderId);
      if (!o) return;
      paintRecap(o);
      paintStatus(o.status);
    }


    return Object.freeze({ sendServiceRequest, callServer, openBill, renderBill, closeBill, setTipPercent, confirmBill, openSplit, closeSplit, setSplitMode, setEgalCount, setArticleCount, setSplitPerson, toggleSplitItem, refreshSplitUI, personSubtotal, renderSplitArticle, confirmSplit, sendOrder, onSessionClosed, LIVE, onOrderStatus, applyOrderStatus, watchTableOrder, dropUnavailable, restartMenu, playChime, showTakeout, resumeTakeout, repaintOrder });
  }
});
