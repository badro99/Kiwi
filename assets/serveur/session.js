    function consumeAttendanceCode() {
      attendanceCode = '';
      const input = $('#attendance-code');
      if (input) input.value = '';
    }

    function svBrowseMode() { return document.body.classList.contains('is-browse-mode'); }

    function svBrowseGuard() {
      if (!svBrowseMode()) return false;
      toast(SV_BROWSE_MSG, 2600);
      return true;
    }

    function svApplyBrowseLock(on) {
      $$('#screen-main .tab').forEach(t => { t.inert = on && !t.classList.contains('tab-profil'); });
      const bar = $('#menu-cart-bar');
      if (bar) bar.inert = on;
      $$('.modal-veil').forEach(m => { m.inert = on && !SV_BROWSE_OPEN_MODALS.includes(m.id); });
    }

    function renderPinDots() {
      $$('.pin-dot').forEach((d, i) => {
        d.classList.toggle('is-filled', i < pinInput.length);
      });
    }

    /* Tout échec retombait sur « Email ou code personnel incorrect » : une coupure
       réseau, un pointage non écrit ou une session révoquée accusaient le code
       de l'employé, qui le retapait en boucle. Chaque cause dit maintenant la
       sienne ; sans code ni statut c'est le réseau (fetch a levé avant toute
       réponse). Retourne true quand la session n'existe plus. */
    function pinError(code, status) {
      const gone = code === 'employee-session-required' || status === 401;
      const msg = gone ? 'Session expirée · reconnectez-vous'
        : code === 'store-suspended' ? 'Cet établissement est suspendu'
        : code === 'subscription-required' ? 'Abonnement en attente de validation'
        : (code === 'not-configured' || code === 'rate-limit-unavailable') ? 'Service momentanément indisponible'
        : code === 'attendance-code-invalid' ? 'Code de pointage incorrect ou expiré'
        : (code === 'attendance-full' || code === 'too-many-punches') ? 'Pointage refusé · voyez avec votre responsable'
        : code === 'too_many_attempts' ? 'Trop d\'essais · réessayez plus tard'
        : code === 'attendance-write-failed' ? 'Pointage non enregistré · réessayez'
        : (!code && !status) ? 'Connexion indisponible · vérifiez le réseau'
        : 'Opération impossible · réessayez';
      toast(msg);
      return gone;
    }

    /* Le propriétaire a retiré cet employé (ou son code a changé) pendant qu'il
       était en service : /api/employee répond 401 à chaque sondage. L'app restait
       ouverte, sans erreur, sur des données figées. On referme proprement. */
    function endRevokedSession() {
      if (SV_DEMO) return;
      stopServiceSync();
      clearEmployeeOperationalState();
      resetToEmployeePortal('Session expirée · reconnectez-vous');
    }

    async function handlePinKey(key) {
      if (pinBusy) return;
      if (key === 'back') {
        if (pinInput.length === 0) return;
        pinInput = pinInput.slice(0, -1);
        renderPinDots();
        return;
      }
      if (pinInput.length >= 4) return;
      pinInput += key;
      renderPinDots();

      if (pinInput.length === 4) {
        // Capture the entered code before we reset pinInput.
        const entered = pinInput;
        pinBusy = true;
        if (!SV_DEMO) return; // live portal uses the email + PIN form below
        // Success pop on the 4 dots, staggered left → right.
        const dots = $$('.pin-dot');
        dots.forEach((d, i) => {
          setTimeout(() => d.classList.add('is-success'), i * 70);
        });
        // Wait for the pop choreography (~500ms total — 3*70 stagger + 360 anim)
        // before transitioning to the next screen, so the user sees it.
        setTimeout(() => {
          pinInput = '';
          pinBusy = false;
          // Clear both filled + success states for next login cycle
          dots.forEach(d => d.classList.remove('is-success', 'is-filled'));
          // Resolve the role: an operator-managed PIN (if any) wins, otherwise the
          // demo rule — 0000 → non-server employee (plongeur), any other → serveur.
          activeRole = resolveRole(entered);
          applyRoleToClockin();
          resetNfc(); consumeAttendanceCode();   // jamais le code du pointage précédent dans le champ
          showScreen('screen-clockin');
          lucide.createIcons();
        }, 560);
      }
    }

    function openEmployeeSession(data) {
      liveEmployeeState = data;
      employeeStoreZone = data.store && data.store.timezone || '';
      try { localStorage.setItem('kiwiEmployeeMerchant', data.merchant || ''); } catch (_) {}
      applyEmployeeLive(data);
      /* Bootstrap ran before login and therefore had no tenant yet. Load the
         authenticated restaurant's menu now instead of waiting for the user
         to hide/show or reload the app. */
      try { svRebuildCarte(); svFetchCarte(); } catch (_) {}
      activeRole = resolveRole('');
      if (!activeRole) throw new Error('employee-role-missing');
      const open = data.attendance && data.attendance.open;
      if (open) {
        shiftStart = new Date(Number(open.inTs) || Date.now());
        if (!SV_DEMO) { try { svAnnounceOrphans(); } catch (_) {} }
        startServiceSync();
        applyRoleToMain();
        renderSchedule();
        renderHours();
        updateShiftMeta();
        setTab(activeRole.defaultTab);
        renderAll();
        showScreen('screen-main');
      } else {
        shiftStart = null;
        prepareAttendanceGate('clock-in');
      }
      try { document.dispatchEvent(new CustomEvent('kiwi-employee-authenticated')); } catch (_) {}
      if (window.lucide) lucide.createIcons();
    }

    /* Managed PINs (from the operator console via /api/config) win over the demo
       rule, additively — if none match, behavior is exactly as before.

       WHO GETS THE FLOOR. This used to read `role === 'plongeur'`, so the
       dishwasher was the only employee held back and EVERY other role walked
       into the tables view: a cook, a cashier, a stockroom hand, a hairdresser.
       They are not waiters. The decision now comes from assets/staff-roles.js —
       floor service and management open the full app, everyone else lands on the
       restricted view (clock-in, shift, hours, profile), which is all they need.

       The restricted role object is the plongeur one, so it keeps `restricted`,
       its single tab and its schedule id — but never its NAME: a cashier is
       shown "Caissier", not "Plongeur". Unknown roles stay on the floor (see
       KiwiRoles.isService) so nobody loses access they have today, and the file
       failing to load falls straight back to the old rule. */
    function resolveRole(entered) {
      if (!SV_DEMO && liveEmployeeState && liveEmployeeState.employee) {
        const emp = liveEmployeeState.employee;
        const raw = emp.role || '';
        const storeType = String(liveEmployeeState.store && liveEmployeeState.store.type || '').toLowerCase();
        const nonDining = storeType && !['restaurant', 'cafe', 'café'].includes(storeType);
        if (nonDining) {
          return Object.assign({}, ROLES.plongeur, {
            id: emp.id || ROLES.plongeur.id,
            name: emp.firstName || String(emp.name || 'Employé').split(/\s+/)[0],
            fullName: emp.name || 'Employé', initials: emp.initials || 'E',
            role: window.KiwiRoles ? KiwiRoles.label(raw) : (raw || 'Employé'),
            tabs: ['tables', 'notifications', 'profil'], defaultTab: 'tables',
            restricted: true, tradeWorkspace: true,
          });
        }
        const R = window.KiwiRoles;
        const floor = emp.floorAccess === false ? false : R ? R.isService(raw, emp.department) : /serveur|service|salle|manager|propri/i.test(raw);
        const base = floor ? ROLES.serveur : ROLES.plongeur;
        return Object.assign({}, base, {
          id: emp.id || base.id,
          name: emp.firstName || String(emp.name || 'Employé').split(/\s+/)[0],
          fullName: emp.name || 'Employé',
          initials: emp.initials || 'E',
          role: R ? R.label(raw) : (raw || 'Employé'),
        });
      }
      /* Ici vivait un repli qui comparait `entered` aux codes de KiwiConfig.pins.
         Il ne pouvait plus rien décider — le portail réel appelle resolveRole('')
         et le pavé à quatre chiffres est réservé à la démo — et il n'existait que
         parce que /api/config expédiait les codes au navigateur. Ce n'est plus le
         cas : le rôle vient de la session employé (liveEmployeeState), sinon rien. */
      return SV_DEMO ? ((entered === '0000') ? ROLES.plongeur : ROLES.serveur) : null;
    }

    function employeeSchedule(data) {
      const map = (data && data.schedule) || {};
      const monday = employeeCivilDate();
      monday.setHours(12, 0, 0, 0);
      monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
      const week = [];
      for (let i = 0; i < 7; i++) {
        const d = new Date(monday); d.setDate(monday.getDate() + i);
        const key = employeeCivilKey(d);
        const s = map[key];
        week.push(s && !s.off && s.start && s.end ? { in: s.start, out: s.end } : null);
      }
      return { week, dates: map, monthHours: '·' };
    }

    function applyEmployeeLive(data) {
      if (!data || !data.employee) return;
      const wasPaused = isEmployeePaused();
      liveEmployeeState = data;
      employeeStoreZone = data.store && data.store.timezone || '';
      tickClock();
      const emp = data.employee;
      currentUser = emp.id || 'employee';
      loadServiceHistory();

      Object.keys(servers).forEach((k) => { delete servers[k]; });
      (data.colleagues || []).forEach((c) => {
        servers[c.id] = { name: c.name || 'Employé', initials: c.initials || 'E', status: c.status || 'off-duty' };
      });
      if (!servers[currentUser]) servers[currentUser] = { name: emp.name, initials: emp.initials || 'E', status: data.attendance && data.attendance.open ? 'on-duty' : 'off-duty' };
      const nowPaused = !!(data.attendance && data.attendance.open && data.attendance.open.pauseTs);
      if (shiftStart && wasPaused !== nowPaused) {
        serviceNotify('Gestion du service', nowPaused ? 'La caisse vous a mis en pause.' : 'La caisse a terminé votre pause.', {
          type: 'team-message', id: 'pause-' + (nowPaused ? 'start-' : 'end-') + Date.now(), ts: Date.now(),
        });
      }
      if (shiftStart) {
        (data.messages || []).forEach((message) => {
          if (!message || !message.id || teamMessageSeen.has(message.id)) return;
          teamMessageSeen.add(message.id);
          serviceNotify(message.sender || 'Caisse', message.text || '', {
            type: 'team-message', id: message.id, ts: message.ts,
          });
        });
      }

      const floor = data.floor || { zones: [], tables: [], staff: [] };
      const zoneNames = Object.create(null), floorStaff = Object.create(null);
      (floor.zones || []).forEach((z) => { zoneNames[z.id] = z.name || 'Salle'; });
      (floor.staff || []).forEach((s) => { floorStaff[s.id] = s.name || ''; });
      const colleagueByName = Object.create(null);
      (data.colleagues || []).forEach((c) => { colleagueByName[String(c.name || '').trim().toLowerCase()] = c.id; });
      /* A refresh carries the owner's latest geometry/assignment, not the
         live order state held by this service app. Preserve that state while
         replacing the plan so polling cannot turn an occupied table empty. */
      const previousTables = Object.assign({}, tables);
      Object.keys(tables).forEach((k) => { delete tables[k]; });
      (floor.tables || []).forEach((t) => {
        const rawAssigned = Array.isArray(t.servers) && t.servers.length ? t.servers : (t.server ? [t.server] : []);
        const assignedIds = Array.from(new Set(rawAssigned.map((rawId) => {
          const id = String(rawId || '');
          return servers[id] ? id : (colleagueByName[String(floorStaff[id] || '').trim().toLowerCase()] || '');
        }).filter(Boolean))).slice(0, 3);
        const assigned = assignedIds[0] || '';
        const id = String(t.num || t.id || '').trim() || String(t.id || 'Table');
        /* The file still contains sample tables for the standalone demo. On a
           live login those objects exist before the first cloud poll, so
           preserving them here made T1/T2/T4 look occupied after every reload.
           Preserve only state that this live session has actually received
           from /api/service/events. */
        /* Vivante : un instantané de service, ou une visite que le serveur a ouverte
           (installée sur ce téléphone, avant son premier instantané). Elle garde sa
           tablée, son numéro, ses heures ; le plan ne donne que zone, places et
           serveurs. Et c'est le MÊME objet, vidé puis rempli : un geste qui tient la
           table pendant une attente réseau lit et écrit la table vivante (étape 8,
           tools/serveur-floor-refresh-test.mjs). */
        const previous = serviceStateVersion.has(id) || serviceTableSessions.has(id) ? (previousTables[id] || null) : null;
        const next = {
          zone: t.zone || 'salle', zoneLabel: zoneNames[t.zone] || 'Salle', server: assigned, servers: assignedIds,
          covers: previous && previous.covers > 0 ? previous.covers : tableSeats(t), seats: tableSeats(t),
          status: previous ? previous.status : (t.status === 'occupied' ? 'ka-yaklo' : 'khawya'),
          elapsed: previous ? (previous.elapsed || 0) : 0,
        };
        if (previous) ['paidAt', 'orderNo', 'openedTs', 'openedHere'].forEach((k) => { if (previous[k] != null) next[k] = previous[k]; });   // paidAt : l'heure d'une table « Réglée » (serveur-paid-stay.js)
        const same = previousTables[id] || {};
        Object.keys(same).forEach((k) => { delete same[k]; });
        tables[id] = Object.assign(same, next);
      });
      SCHEDULE_DATA[emp.id] = employeeSchedule(data);
      const storeName = data.store && data.store.name || '';
      /* Le serveur renvoie le slug quand le commerce n'a pas de nom enregistré :
         ce n'est pas une enseigne, on laisse alors le repli habituel. */
      if (storeName && storeName !== data.merchant) svStoreName = storeName;
      document.querySelectorAll('.ci-restaurant').forEach((el) => { el.textContent = storeName; });
      const sc = document.getElementById('kg-sc-meta'); if (sc) sc.textContent = storeName;
    }

    function applyRoleToClockin() {
      const r = activeRole;
      const greetEl = $('.ci-greeting');
      const roleEl  = $('.ci-role');
      if (greetEl) greetEl.innerHTML = `${esc(employeeHello(''))} <em>${esc(r.name)}</em>`;
      if (roleEl)  roleEl.textContent = svName('Café Atlas') ? `${employeeRoleName(r.role)} · ${svName('Café Atlas')}` : employeeRoleName(r.role);
    }

    function applyRoleToMain() {
      const r = activeRole;
      const av = $('.tb-avatar');
      const nm = $('.tb-name');
      const pAv = $('.profil-avatar');
      const pNm = $('.profil-name');
      const pRl = $('.profil-role');
      if (av)  av.textContent  = r.initials;
      if (nm)  nm.textContent  = r.fullName;
      if (pAv) pAv.textContent = r.initials;
      if (pNm) pNm.textContent = r.fullName;
      if (pRl) pRl.textContent = svName('Café Atlas') ? `${employeeRoleName(r.role)} · ${svName('Café Atlas')}` : employeeRoleName(r.role);
      document.body.classList.toggle('is-role-restricted', r.restricted);
      $$('.bt-btn').forEach(btn => {
        btn.hidden = !r.tabs.includes(btn.dataset.tab);
      });
    }

function clearEmployeeOperationalState() {
      serviceDraftTimers.forEach((timer) => clearTimeout(timer));
      serviceDraftTimers.clear();
      svPendingRef.clear();
      svPendingBatches.clear();
      serviceTableSessionRevisions.clear();
      new Set([...Object.keys(tableOrders), ...dirtyOrders]).forEach((id) => svSetTableLines(id, null));
      tableClients.clear();
      /* Effacé AUSSI du stockage : un identifiant de paiement laissé derrière
         soi appartiendrait à l'employé suivant qui ouvre la même table. */
      employeePaymentRefForget(null);
      serviceBillAwaiting.clear();
      activeTableId = null; menuContextId = null;
      svResetSheets();   // aucune feuille ni brouillon ne survit à la session (assets/serveur/payment-support.js)
    }

function prepareAttendanceGate(action) {
      attendanceAction = action === 'clock-out' ? 'clock-out' : 'clock-in';
      applyRoleToClockin();
      resetNfc(); consumeAttendanceCode();   // jamais le code du pointage précédent dans le champ
      const button = $('#ci-button');
      const caption = $('#nfc-caption');
      if (button) {
        const label = button.querySelector('span');
        if (label) label.textContent = attendanceAction === 'clock-out' ? 'Pointer le départ' : 'Pointer l’arrivée';
      }
      if (caption) caption.textContent = attendanceAction === 'clock-out'
        ? 'Saisissez le code de la caisse pour terminer le service'
        : 'Saisissez le code de la caisse pour ouvrir le service';
      showScreen('screen-clockin');
      if (teamKit()) { mountTeamClock(); return; }
      setTimeout(() => { const input = $('#attendance-code'); if (input) input.focus(); }, 80);
    }

function resetNfc() {
      nfcTapped = false;
      const z = $('#nfc-zone'), c = $('#nfc-caption'), b = $('#ci-button');
      if (z) z.classList.remove('is-tapped');
      if (c) c.textContent = attendanceAction === 'clock-out'
        ? 'Saisissez le code de la caisse pour terminer le service'
        : 'Saisissez le code de la caisse pour ouvrir le service';
      if (b) b.disabled = true;
    }

function fireNfcTap() {
      if (nfcTapped) return;
      if (!SV_DEMO && attendanceCode.length !== 6) return;
      nfcTapped = true;
      const z = $('#nfc-zone'), c = $('#nfc-caption'), b = $('#ci-button');
      if (SV_DEMO) {
        if (z) z.classList.add('is-tapped');
        if (c) c.textContent = attendanceAction === 'clock-out'
          ? `Départ autorisé · ${activeRole.name}`
          : `Arrivée autorisée · ${activeRole.name}`;
      } else if (c) {
        /* Six chiffres tapés ne prouvent rien : « Arrivée autorisée » et la coche
           s'affichaient avant que le serveur ait comparé le code à celui de la
           caisse, puis un code faux se faisait refuser après coup. Ici on dit
           seulement que le code est saisi ; l'autorisation vient de la réponse. */
        c.textContent = 'Code saisi · il sera vérifié au pointage';
      }
      if (b) b.disabled = false;
    }

function enterServiceAfterClockIn(btn, cloudStart) {
      /* New flow — mirrors the dashboard intro sequence:
       *   0       button morphs into a check
       *   640     clockin screen leaves (zoom + blur, 380ms)
       *   1020    GREETING FLASH appears (paper bg fades in, h1 slides up)
       *   1900    typewriter reveal begins
       *   2700    caret drops, sentence reads clean
       *   3300    greeting fades + main screen zooms in (existing animation)
       *   4000    greeting removed
       */
      setTimeout(() => {
        $('#screen-clockin').classList.add('is-leaving');

        // 380ms later — clockin gone, swap to main (kept hidden) + show greeting
        setTimeout(() => {
          shiftStart = cloudStart || new Date();
          startServiceSync();
          $$('.screen').forEach(s => s.classList.remove('is-leaving'));
          showScreen('screen-main');
          const main = $('#screen-main');
          main.classList.add('is-pre-hidden');
          btn.classList.remove('is-loading');
          // Wire identity + role-restricted tabs BEFORE first paint
          applyRoleToMain();
          renderSchedule();
          renderHours();
          updateShiftMeta();
          // Pre-render so the dive-in shows real data, not empty bones.
          // Restricted roles land straight in the profil tab.
          setTab(activeRole.defaultTab);
          renderAll();
          lucide.createIcons();

          runGreetingFlash(main);
        }, 380);
      }, 640);
    }

function enterBrowseMode() {
      document.body.classList.add('is-browse-mode');
      svApplyBrowseLock(true);
      // Hard guarantee: no shift in flight when consulting from home.
      shiftStart = null;

      $$('.screen').forEach(s => s.classList.remove('is-leaving'));
      showScreen('screen-main');
      const main = $('#screen-main');
      main.classList.remove('is-pre-hidden', 'is-entering');

      applyRoleToMain();
      // Force profil tab — schedule + hours is the only sensible view
      // when off-shift, regardless of role.
      setTab('profil');
      renderSchedule();
      renderHours();
      try { renderAll(); } catch (e) {}
      // Topbar shift-meta: replace "En service · 0h 00" with "Hors service"
      const tbMeta = $('#tb-shift-meta');
      if (tbMeta) tbMeta.textContent = 'Hors service';
      lucide.createIcons();
    }

function exitBrowseMode() {
      document.body.classList.remove('is-browse-mode');
      svApplyBrowseLock(false);
      // Reset topbar back to default for the next clock-in cycle.
      const tbMeta = $('#tb-shift-meta');
      if (tbMeta) tbMeta.textContent = 'En service · 0h 00';
    }

function runGreetingFlash(mainEl) {
      const greetEl = $('[data-kiwi-greet]');
      if (!greetEl) {
        // Fallback: skip flash, just reveal main
        mainEl.classList.remove('is-pre-hidden');
        mainEl.classList.add('is-entering');
        const tab = $('.tab-tables');
        tab.classList.add('is-fresh');
        setTimeout(() => tab.classList.remove('is-fresh'), 1300);
        setTimeout(() => mainEl.classList.remove('is-entering'), 700);
        return;
      }

      // --- Dynamic copy — picks per role ---
      const line1El = $('#greet-line1');
      const subEl   = $('#greet-sub');
      if (line1El) line1El.textContent = `${employeeHello(activeRole.name)},`;
      if (subEl) {
        if (activeRole.restricted) {
          // Non-server staff — generic welcome, no table-counting.
          subEl.textContent = `${svName('Café Atlas') || 'Service'} · ${employeeRoleName(activeRole.role).toLocaleLowerCase(employeeLocale())} · ${employeeShiftWish()}`;
        } else {
          const myCount = Object.keys(tables).filter(id => isMineTable(tables[id])).length;
          const tod = (typeof timeOfDay === 'function') ? timeOfDay() : 'ce soir';
          const paused = Object.entries(servers).filter(([id, s]) => id !== currentUser && s.status === 'on-pause');
          let sub = `${employeeTableCount(myCount)} ${tod} · ${employeeShiftWish()}`;
          if (paused.length > 0) sub = `${employeeTableCount(myCount)} ${tod} · ${paused[0][1].name.split(' ')[0]} ${employeeLanguage === 'ar' ? 'في استراحة' : employeeLanguage === 'en' ? 'on break' : 'en pause'}`;
          subEl.textContent = sub;
        }
      }

      // --- Wrap <em> in .em-clip + measure natural width ---
      let emClip = null;
      const greetH1 = greetEl.querySelector('h1');
      const greetEm = greetH1 && greetH1.querySelector('em');
      if (greetEm && !greetEm.parentNode.classList.contains('em-clip')) {
        const naturalW = Math.ceil(greetEm.getBoundingClientRect().width) + 6;
        emClip = document.createElement('span');
        emClip.className = 'em-clip';
        emClip.style.setProperty('--em-w', naturalW + 'px');
        greetEm.parentNode.insertBefore(emClip, greetEm);
        emClip.appendChild(greetEm);
      } else if (greetEm) {
        // Re-fire path (logout/login): wrapper exists, re-measure
        emClip = greetEm.parentNode;
        emClip.classList.remove('is-revealed', 'is-typing');
        // Force reflow before re-revealing
        void emClip.offsetWidth;
      }

      // t=0: show backdrop + slide up h1
      greetEl.classList.add('is-visible');
      greetEl.setAttribute('aria-hidden', 'false');

      // t=880: typewriter reveal begins
      setTimeout(() => emClip && emClip.classList.add('is-revealed', 'is-typing'), 880);

      // t=1680: caret drops
      setTimeout(() => emClip && emClip.classList.remove('is-typing'), 1680);

      // t=2280: greeting fades + main zooms in
      setTimeout(() => {
        greetEl.classList.remove('is-visible');
        greetEl.setAttribute('aria-hidden', 'true');
        mainEl.classList.remove('is-pre-hidden');
        mainEl.classList.add('is-entering');
        // The "fresh" stagger lives on tab-tables; only fire it if the user
        // lands there (servers). Restricted roles land on profil.
        if (!activeRole.restricted) {
          const tab = $('.tab-tables');
          tab.classList.add('is-fresh');
          setTimeout(() => tab.classList.remove('is-fresh'), 1300);
        }
        setTimeout(() => mainEl.classList.remove('is-entering'), 700);
      }, 2280);
    }

function updateWelcomeCopy() {
      const myCount = Object.keys(tables).filter(id => isMineTable(tables[id])).length;
      const paused = Object.entries(servers).filter(([id, s]) => id !== currentUser && s.status === 'on-pause');
      $('#wb-line1').textContent = `${employeeHello(activeRole.name)}!`;
      const tod = timeOfDay();
      let line2 = `${employeeTableCount(myCount)} ${tod} · ${employeeShiftWish()}`;
      if (paused.length > 0) {
        line2 = `${employeeTableCount(myCount)} ${tod} · ${paused[0][1].name.split(' ')[0]} ${employeeLanguage === 'ar' ? 'في استراحة' : employeeLanguage === 'en' ? 'on break' : 'en pause'}`;
      }
      $('#wb-line2').textContent = line2;
    }

function resetToEmployeePortal(message) {
      window.KiwiServiceRequests?.reset();
      stopServiceSync();
      clearEmployeeOperationalState();
      shiftStart = null;
      tablesPaid = 0;
      pinInput = '';
      renderPinDots();
      pinGreetLastEmployee();
      showScreen('screen-pin');
      if (teamKit()) window.KiwiTeamPin.reset();
      if (message) toast(message);
    }

function pinGreetLastEmployee() {
      const who = document.querySelector('[data-pin-who]');
      const sw = document.querySelector('[data-pin-switch]');
      if (!who || !sw) return;
      const first = String((document.querySelector('.tb-name') || {}).textContent || '').trim().split(/\s+/)[0];
      if (!first || first === 'Serveur') return;
      who.dataset.employee = first;
      who.dataset.venue = who.dataset.venue || who.textContent;
      who.textContent = employeeHello(first);
      sw.hidden = false;
    }

function logoutEmployeeSession() {
      /* Clear synchronously, before the asynchronous cookie logout. A fast
         second login must not have even one event-loop turn in which the former
         employee's draft can publish under the new identity. */
      stopServiceSync();
      clearEmployeeOperationalState();
      if (!SV_DEMO && window.KiwiEmployeeLive) {
        window.KiwiEmployeeLive.logout().catch(() => {});
      }
      resetToEmployeePortal('Session fermée');
    }

async function finishClockOut() {
      if (!SV_DEMO && window.KiwiEmployeeLive) {
        const saved = await window.KiwiEmployeeLive.clockOut(window.__kiwiShiftProgress || null, attendanceCode);
        if (saved && saved.queued) toast(PUNCH_SAVED, 3200);
      }
      await afterClockOut();
    }

async function afterClockOut() {
      if (!SV_DEMO && window.KiwiEmployeeLive) {
        consumeAttendanceCode();
        await window.KiwiEmployeeLive.logout();
      }
      resetToEmployeePortal(employeeLanguage === 'en' ? 'Shift closed' : employeeLanguage === 'ar' ? 'تم إنهاء الوردية' : 'Fin de service enregistrée');
    }

function teamKit() { return !SV_DEMO && !!window.KiwiTeamPin; }

function mountTeamSignIn() {
      if (!teamKit()) return;
      /* The pad only collects the code. The sign-in is the shipped form's
         KiwiEmployeeLive.login, which also hands the phone's offline punches
         to whoever signs in (owner, 2026-10-27: 2027 is a skin). */
      let signedInData = null;
      window.KiwiTeamPin.signIn($('#screen-pin'), {
        request: (email, code) => {
          signedInData = null;
          return Promise.resolve().then(() => window.KiwiEmployeeLive.login(email, code)).then(
            (data) => { signedInData = data; return { kind: 'answer', status: 200, json: true, body: Object.assign({ ok: true }, data || {}) }; },
            (err) => (err && err.status
              ? { kind: 'answer', status: err.status, json: true, body: { error: err.code || '' } }
              : { kind: 'network' }));
        },
        signedIn: () => Promise.resolve(signedInData || window.KiwiEmployeeLive.refresh()).then(openEmployeeSession),
      });
    }

function mountTeamClock() {
      window.KiwiTeamPin.clock($('#screen-clockin'), {
        action: attendanceAction,
        /* The pad only collects the code. The punch goes through the same
           KiwiEmployeeLive call as the shipped button, so a punch made without
           a connection is kept on the phone and sent later (owner, 2026-10-27:
           2027 is a skin, it must not behave differently). The pad's opId is
           the punch's identity, so its retries cannot open a second shift. */
        request: (code, opId) => {
          const live = window.KiwiEmployeeLive;
          const punch = attendanceAction === 'clock-out'
            ? live.clockOut(window.__kiwiShiftProgress || null, code, opId)
            : live.clockIn(code, opId);
          return Promise.resolve(punch).then(
            (saved) => ({ kind: 'answer', status: 200, json: true, body: Object.assign({ ok: true }, saved || {}) }),
            (err) => (err && err.status
              ? { kind: 'answer', status: err.status, json: true, body: { error: err.code || '' } }
              : { kind: 'network' }));
        },
        done: (saved) => {
          if (saved && saved.queued) toast(PUNCH_SAVED, 3200);
          /* The answer is the session as the server now holds it. */
          window.KiwiEmployeeLive.refresh().catch(() => {});
          if (attendanceAction === 'clock-out') {
            afterClockOut().catch(() => resetToEmployeePortal());
            return;
          }
          const start = saved && saved.entry && saved.entry.inTs ? new Date(saved.entry.inTs) : new Date();
          if (liveEmployeeState && liveEmployeeState.attendance) liveEmployeeState.attendance.open = (saved && saved.entry) || null;
          consumeAttendanceCode();
          enterServiceAfterClockIn($('#ci-button'), start);
        },
        signIn: endRevokedSession,
      });
    }

function clockOut() {
      if (!SV_DEMO && attendanceCode.length !== 6) {
        prepareAttendanceGate('clock-out');
        toast('Saisissez le code de la caisse pour pointer le départ');
        return;
      }
      finishClockOut().catch((error) => {
        if (pinError(error && error.code, error && error.status)) endRevokedSession();
      });
    }

