    function tableSeats(t) {
      if (+t.seats > 0) return +t.seats;
      const m = String(t.type || '').match(/(\d+)/);
      return m ? +m[1] : 2;
    }

function moveBtPill(forceInstant) {
      const cap = $('#bt-capsule'), pill = $('#bt-pill');
      if (!cap || !pill) return;
      const active = cap.querySelector('.bt-btn[aria-pressed="true"]');
      if (!active || cap.offsetWidth === 0) return;  // hidden / not laid out yet
      const capR = cap.getBoundingClientRect(), r = active.getBoundingClientRect();
      const left = Math.round(r.left - capR.left), w = Math.round(r.width);
      const set = (l, width) => { pill.style.transform = `translateX(${l}px)`; pill.style.width = width + 'px'; };
      pill.style.opacity = '1';
      if (forceInstant || btPillLeft === null) {
        pill.style.transition = 'none'; set(left, w); void pill.offsetWidth; pill.style.transition = '';
        btPillLeft = left; btPillW = w; return;
      }
      if (left === btPillLeft && w === btPillW) return;
      // phase 1: stretch the pill to span old + new, phase 2: settle on the target
      const spanLeft = Math.min(btPillLeft, left);
      const spanW = Math.max(btPillLeft + btPillW, left + w) - spanLeft;
      set(spanLeft, spanW);
      setTimeout(() => set(left, w), 115);
      btPillLeft = left; btPillW = w;
    }

function setTab(name) {
      if (svBrowseMode() && name !== 'profil') { svBrowseGuard(); return; }
      const content = $('#main-content');
      if (content && name !== currentTab) content.scrollTop = 0;
      currentTab = name;
      $$('.bt-btn').forEach(b => b.setAttribute('aria-pressed', b.dataset.tab === name ? 'true' : 'false'));
      moveBtPill();
      $$('.tab').forEach(t => {
        const match = t.dataset.tab === name;
        t.hidden = !match;
        t.classList.toggle('is-active', match);
      });
      // Refresh content per tab
      if (name === 'tables')   renderTables();
      if (name === 'menu')     { renderMenuContext(); renderCatPills(); renderMenu(); }
      if (name === 'notifications') {
        serviceUnread = 0;
        serviceNotifications.forEach((item) => { item.unread = false; });
        renderNotifications();
        updateNotificationBadge();
      }
      if (name === 'profil')   renderProfil();
      // Always update cart bar visibility on tab switch
      renderCartBar();
      lucide.createIcons();
    }

function updateFilterCounts() {
      updateNotificationBadge();
    }

function updateNotificationBadge() {
      const badge = $('#bt-notification-badge');
      if (!badge) return;
      badge.textContent = serviceUnread > 99 ? '99+' : String(serviceUnread);
      badge.hidden = serviceUnread < 1;
    }

function filterMatches(t) {
      if (activeFilter === 'all') return true;
      if (activeFilter === 'occupied') return ['a-commander','ka-yaklo','bgha-ykhlass','ka-tkhdam'].includes(t.status);
      if (activeFilter === 'bgha') return t.status === 'bgha-ykhlass';
      if (activeFilter === 'khawya') return t.status === 'khawya';
      return true;
    }

function tableCardHTML(id, t, opts = {}) {
      const total = (t.status === 'khawya' || t.status === 'khlass') ? 0 : getTableTotal(id);
      const statusTxt = employeeTranslation(statusLabel[t.status]);
      const split = tableSplits.get(id);
      const pendingOrder = svPendingOrderFor(id);
      let line2 = '';
      if (pendingOrder) {
        line2 = `Commande OrderPro à valider · ${fmtMAD(pendingOrder.total)}`;
      } else if (split) {
        line2 = `Partage en cours · ${split.paidCount}/${split.parts.length} réglées`;
      } else if (t.status === 'khawya')      line2 = employeeTranslation('Disponible');
      else if (t.status === 'khlass')        line2 = employeeTranslation('Réglée') + (t.paidAt ? ' · ' + employeeMinuteCount(Math.max(0, Math.round((Date.now() - t.paidAt) / 60000))) : '');
      else                                    line2 = `${statusTxt} · ${employeeMinuteCount(t.elapsed)}`;

      const displayTotal = total > 0 ? total : (pendingOrder ? pendingOrder.total : 0);
      const showAmount = displayTotal > 0;
      const urgentDot = (t.status === 'bgha-ykhlass' || pendingOrder) ? `<span class="tc-pulse-dot${pendingOrder ? ' is-pending' : ''}"></span>` : '';
      const orderProBadge = pendingOrder ? `<span class="tc-orderpro-badge" style="font-size:9.5px;font-weight:700;letter-spacing:0.04em;color:var(--forest-deep);background:var(--mint);padding:2px 7px;border-radius:6px;margin-left:6px;display:inline-flex;align-items:center;gap:3px;"><i data-lucide="smartphone" style="width:11px;height:11px;"></i>OrderPro</span>` : '';
      const serverInfo = t.server && servers[t.server];
      const serverChip = (opts.showServer && t.server !== currentUser && serverInfo)
        ? `<span class="tc-server-chip">${esc(serverInfo.initials)}</span>`
        : '';

      const currentActor = (activeRole && (activeRole.fullName || activeRole.name)) || 'Serveur';
      const activeLock = serviceTableLocks && serviceTableLocks[id];
      const isLockedByOther = activeLock && activeLock.actor && activeLock.actor !== currentActor && (Date.now() - Number(activeLock.ts || 0) < 60000);
      const lockChip = isLockedByOther ? `<span class="tc-lock-indicator" title="Prise en cours par ${esc(activeLock.actor)}"><i data-lucide="lock"></i></span>` : '';

      return `
        <button type="button" class="table-card${pendingOrder ? ' has-orderpro' : ''}" data-status="${esc(t.status)}" data-table="${esc(id)}">
          ${lockChip}
          <div class="tc-num">${esc(id)}</div>
          <div class="tc-info">
            <div class="tc-line1">${esc(svTable(id))} · ${employeeCoverCount(t.covers || t.seats || 0)} ${orderProBadge} ${serverChip} ${urgentDot}</div>
            <div class="tc-line2">${line2}</div>
          </div>
          <div class="tc-right">
            ${showAmount ? `<div class="tc-amount">${fmtMAD(displayTotal)}</div>` : ''}
          </div>
          <div class="tc-arrow"><i data-lucide="chevron-right"></i></div>
        </button>
      `;
    }

function zoneDisplayLabel(table) {
      const key = String(table && table.zone || 'salle').toLowerCase();
      const labels = employeeLanguage === 'ar'
        ? { salle:'القاعة', terrasse:'الشرفة', etage:'الطابق', étage:'الطابق', comptoir:'المنضدة', patio:'الفناء', jardin:'الحديقة' }
        : employeeLanguage === 'en'
          ? { salle:'Dining room', terrasse:'Terrace', etage:'Upper floor', étage:'Upper floor', comptoir:'Counter', patio:'Patio', jardin:'Garden' }
          : { salle:'Salle', terrasse:'Terrasse', etage:'Étage', étage:'Étage', comptoir:'Comptoir', patio:'Patio', jardin:'Jardin' };
      const supplied = String(table && table.zoneLabel || '').trim();
      /* « Salle », « Terrasse »… : le nom par défaut d'une zone est un mot, pas
         un nom propre ; il suit la langue de l'app quelle que soit sa clé. */
      const FR_ZONES = { salle:'Salle', terrasse:'Terrasse', etage:'Étage', comptoir:'Comptoir', patio:'Patio', jardin:'Jardin' };
      const frKey = employeeLanguage !== 'fr' && Object.keys(FR_ZONES).find((k) => FR_ZONES[k].toLowerCase() === supplied.toLowerCase());
      if (frKey) return labels[frKey];
      return supplied && !(supplied === 'Salle' && (key !== 'salle' || employeeLanguage !== 'fr')) ? supplied : (labels[key] || supplied || labels.salle);
    }

function renderTables() {
      updateFilterCounts();
      $$('.scope-btn').forEach(b => {
        const active = b.dataset.scope === currentScope;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      $$('.filter-chip').forEach(b => {
        const active = b.dataset.filter === activeFilter;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', active ? 'true' : 'false');
      });

      // Scope counts (always reflect totals)
      const mineCount = Object.keys(tables).filter(id => isMineTable(tables[id])).length;
      const allCount = Object.keys(tables).length;
      $('#scope-mine-count').textContent = mineCount;
      $('#scope-all-count').textContent = allCount;
      const scoped = Object.keys(tables).filter(id => currentScope === 'all' || isMineTable(tables[id])).map(id => tables[id]);
      const counts = {
        all: scoped.length,
        occupied: scoped.filter(t => ['a-commander','ka-yaklo','bgha-ykhlass','ka-tkhdam'].includes(t.status)).length,
        bgha: scoped.filter(t => t.status === 'bgha-ykhlass').length,
        khawya: scoped.filter(t => t.status === 'khawya').length,
      };
      Object.keys(counts).forEach(key => { const el = document.querySelector(`[data-filter-count="${key}"]`); if (el) el.textContent = counts[key]; });

      const wrap = $('#tables-zones');
      /* Plan vide : « chargement », « injoignable » ou « réellement vide »,
         jamais la boîte « modifiez le filtre » quand il n'y a rien à filtrer. */
      wrap.innerHTML = !Object.keys(tables).length
        ? svFloorEmptyHTML()
        : svFloorNoteHTML() + (currentScope === 'mine' ? renderOwnTables() : renderAllTables());
      lucide.createIcons();
    }

function renderOwnTables() {
      const myIds = Object.keys(tables).filter(id => isMineTable(tables[id]) && filterMatches(tables[id]));

      // Pause-alert banner if any colleague on pause
      const paused = Object.entries(servers)
        .filter(([id, s]) => id !== currentUser && s.status === 'on-pause');
      let alertHTML = '';
      if (paused.length > 0) {
        alertHTML = paused.map(([id, s]) => {
          const n = Object.keys(tables).filter(tid => tableServerIds(tables[tid]).includes(id)).length;
          return `
            <div class="colleague-alert" data-go-all="${id}">
              <div class="colleague-alert-icon"><i data-lucide="coffee"></i></div>
              <div class="colleague-alert-text">
                <div class="colleague-alert-title">${esc(s.name)} ${employeeLanguage === 'ar' ? 'في استراحة' : employeeLanguage === 'en' ? 'on break' : 'en pause'}</div>
                <div class="colleague-alert-sub">${employeeLanguage === 'ar' ? `${employeeTableCount(n)} للتغطية · اضغط للعرض` : employeeLanguage === 'en' ? `${employeeTableCount(n)} to cover · tap to view` : `${employeeTableCount(n)} à couvrir · tapez pour voir`}</div>
              </div>
              <i data-lucide="chevron-right" class="colleague-alert-chev"></i>
            </div>`;
        }).join('');
      }

      const titleHTML = `
        <div class="scope-title">
          <span>${ownTablesTitle()}</span>
          <span class="scope-count-pill">${myIds.length}</span>
        </div>`;

      const zoneSeen = Object.create(null);
      const zones = myIds
        .map((id) => ({ key: tables[id].zone || 'salle', label: zoneDisplayLabel(tables[id]) }))
        .filter((z) => { if (zoneSeen[z.key]) return false; zoneSeen[z.key] = 1; return true; });
      const zonesHTML = zones.map(z => {
        const ids = myIds.filter(id => tables[id].zone === z.key);
        if (ids.length === 0) return '';
        return `
          <div class="zone-block">
            <div class="section-title-row">
              <span class="section-title">${esc(z.label)}</span>
              <span class="section-count">${employeeTableCount(ids.length)}</span>
            </div>
            <div class="table-list">
              ${ids.map(id => tableCardHTML(id, tables[id])).join('')}
            </div>
          </div>`;
      }).join('');

      const empty = myIds.length ? '' : `<div class="tables-empty">
        <div class="tables-empty-icon"><i data-lucide="utensils-crossed"></i></div>
        <strong>${employeeTranslation('Aucune table ici')}</strong>
        <p>${employeeTranslation('Modifiez le filtre pour retrouver vos tables.')}</p>
        <button type="button" class="empty-cta" data-reset-filter>${employeeTranslation('Afficher toutes les tables')}</button>
      </div>`;
      return alertHTML + titleHTML + zonesHTML + empty;
    }

function renderAllTables() {
      // All 21 tables grouped by server. Order: current user first,
      // then on-pause colleagues (urgent coverage), then other colleagues.
      const filteredCount = Object.keys(tables).filter(id => filterMatches(tables[id])).length;
      const titleHTML = `
        <div class="scope-title">
          <span>Toutes les tables</span>
          <span class="scope-count-pill">${filteredCount}</span>
        </div>`;

      const orderedIds = Object.keys(servers).sort((a, b) => {
        if (a === currentUser) return -1;
        if (b === currentUser) return 1;
        const aP = servers[a].status === 'on-pause' ? 0 : 1;
        const bP = servers[b].status === 'on-pause' ? 0 : 1;
        return aP - bP;
      });

      const sectionsHTML = orderedIds.map(sid => {
        const ids = Object.keys(tables).filter(id => (sid === currentUser ? isMineTable(tables[id]) : tableServerIds(tables[id]).includes(sid)) && filterMatches(tables[id]));
        if (ids.length === 0) return '';
        const s = servers[sid];
        const isMe = sid === currentUser;
        const isOnPause = s.status === 'on-pause';
        const statusText = isOnPause
          ? (employeeLanguage === 'ar' ? 'في استراحة · يحتاج إلى تغطية' : employeeLanguage === 'en' ? 'On break · needs cover' : 'En pause · à couvrir')
          : employeeTranslation('En service');
        return `
          <div class="zone-block">
            <div class="colleague-header">
              <div class="colleague-avatar ${isOnPause ? 'on-pause' : ''} ${isMe ? 'is-me' : ''}">${esc(s.initials)}</div>
              <div class="colleague-info">
                <div class="colleague-name">${esc(s.name)}${isMe ? ' <span class="colleague-you">· vous</span>' : ''}</div>
                <div class="colleague-status ${isOnPause ? 'on-pause' : ''}">${statusText}</div>
              </div>
              <span class="colleague-count">${employeeTableCount(ids.length)}</span>
            </div>
            <div class="table-list">
              ${ids.map(id => tableCardHTML(id, tables[id], { showServer: !isMe })).join('')}
            </div>
          </div>`;
      }).join('');

      const empty = sectionsHTML ? '' : `<div class="tables-empty">
        <div class="tables-empty-icon"><i data-lucide="layout-grid"></i></div>
        <strong>${employeeTranslation('Aucune table ici')}</strong>
        <p>${employeeTranslation('Modifiez le filtre pour retrouver vos tables.')}</p>
        <button type="button" class="empty-cta" data-reset-filter>${employeeTranslation('Afficher toutes les tables')}</button>
      </div>`;
      return titleHTML + sectionsHTML + empty;
    }

    /* ---------- Render-all on demand ---------- */
    function renderAll() {
      renderTables();
      renderCatPills();
      renderMenu();
      renderNotifications();
      renderProfil();
    }

