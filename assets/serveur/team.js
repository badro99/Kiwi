    /* ---------- Notifications tab · iOS Relative Time & Card Layout ---------- */
    function notificationRelativeTime(ts) {
      const now = Date.now();
      const time = Number(ts) || now;
      const d = new Date(time);
      const diffSec = Math.max(0, Math.floor((now - time) / 1000));
      const diffMin = Math.floor(diffSec / 60);
      const lang = (window.employeeLang && employeeLang()) || 'fr';

      if (diffMin <= 59) {
        if (lang === 'ar') {
          if (diffMin < 1) return 'الآن';
          return `منذ ${diffMin} د`;
        }
        if (lang === 'en') {
          if (diffMin < 1) return 'now';
          return `${diffMin}m ago`;
        }
        // Default French
        if (diffMin < 1) return "À l'instant";
        return `Il y a ${diffMin} min`;
      }

      // More than 59 min ago: show exact time (e.g. 14:32)
      return d.toLocaleTimeString(employeeLocale(), { timeZone: (globalThis.KiwiZoneLaw?.effectiveZone((employeeStoreZone || Intl.DateTimeFormat().resolvedOptions().timeZone), d) || (employeeStoreZone || Intl.DateTimeFormat().resolvedOptions().timeZone)), hour: '2-digit', minute: '2-digit' });
    }

    function notificationOrigin(type) {
      const lang = (window.employeeLang && employeeLang()) || 'fr';
      const origins = {
        ready: { fr: 'Cuisine', en: 'Kitchen', ar: 'المطبخ' },
        orderpro: { fr: 'OrderPro', en: 'OrderPro', ar: 'أوردر برو' },
        'bgha-ykhlass': { fr: 'Addition', en: 'Bill', ar: 'الحساب' },
        khlass: { fr: 'Paiement', en: 'Payment', ar: 'الدفع' },
        khawya: { fr: 'Salle', en: 'Floor', ar: 'القاعة' },
        'team-message': { fr: 'Équipe', en: 'Team', ar: 'الفريق' },
      };
      const found = origins[type];
      return (found && (found[lang] || found.fr)) || 'Kiwi POS';
    }

    function notificationIcon(type) {
      if (type === 'team-message') return 'message-square';
      if (type === 'orderpro') return 'smartphone';
      if (type === 'ready') return 'chef-hat';
      if (type === 'khlass') return 'circle-check';
      if (type === 'bgha-ykhlass') return 'receipt-text';
      if (type === 'khawya') return 'door-open';
      return 'bell';
    }

    function renderNotifications() {
      const list = $('#notification-list');
      if (!list) return;
      /* Les 100 dernières d'abord, puis l'archive de cet appareil (voir
         saveServiceHistory), 50 de plus à chaque « Voir plus ». Le compte
         affiché repart de zéro quand l'employé ou le marchand change. */
      let archived = [];
      try {
        const saved = serviceHistoryKey ? JSON.parse(localStorage.getItem(serviceHistoryKey + ':archive') || '[]') : [];
        archived = (Array.isArray(saved) ? saved : []).filter((item) => item && item.id);
      } catch (_) {}
      if (list.dataset.archiveFor !== serviceHistoryKey) {
        list.dataset.archiveFor = serviceHistoryKey;
        list.dataset.archiveShown = '0';
      }
      const archiveShown = Math.min(archived.length, Number(list.dataset.archiveShown) || 0);
      const notices = serviceNotifications.concat(archived.slice(0, archiveShown));
      if (!notices.length) {
        list.innerHTML = `
          <div class="empty-state">
            <div class="empty-state-icon"><i data-lucide="bell"></i></div>
            <h3>Aucune notification</h3>
            <p>Tables installées, commandes OrderPro, plats prêts et additions apparaîtront ici.</p>
          </div>`;
      } else {
        list.innerHTML = notices.map((item) => `
          <button class="notification-card${item.unread ? ' is-unread' : ''}" type="button" data-notification-table="${esc(item.table)}">
            <div class="notif-header">
              <div class="notif-origin">
                <span class="notif-app-icon"><i data-lucide="${notificationIcon(item.type)}"></i></span>
                <span class="notif-app-name">${esc(notificationOrigin(item.type))}</span>
              </div>
              <div class="notif-time-badge">
                <span class="notif-time">${notificationRelativeTime(item.ts)}</span>
                ${item.unread ? '<span class="notif-unread-dot" aria-label="Non lue"></span>' : ''}
              </div>
            </div>
            <div class="notif-content">
              <div class="notification-title">${esc(item.title)}</div>
              <div class="notification-body">${esc(item.body)}</div>
            </div>
          </button>`).join('')
          + (archived.length > archiveShown
            ? `<button class="notification-more" type="button" data-notification-more>${employeePick('Voir plus', 'Show more', 'عرض المزيد')} · ${archived.length - archiveShown} ${employeePick('plus anciennes', 'older', 'أقدم')}</button>`
            : '');
        list.querySelectorAll('[data-notification-table]').forEach((button) => {
          button.addEventListener('click', () => {
            const id = serviceTableId(button.dataset.notificationTable);
            setTab('tables');
            if (id && tables[id]) { openTableDetail(id); }
          });
        });
        const more = list.querySelector('[data-notification-more]');
        if (more) more.addEventListener('click', () => {
          list.dataset.archiveShown = String(archiveShown + 50);
          renderNotifications();
        });
      }
      if (window.lucide) lucide.createIcons();
    }

    /* Temps travaillé du service en cours, PAUSES DÉDUITES. Les tuiles et le
       bandeau comptaient « maintenant moins l'arrivée » : une heure de pause
       restait comptée, puis la fiche d'heures enregistrée au départ (déduite,
       elle, côté serveur) était plus courte que ce que l'employé avait vu
       s'afficher toute la soirée. Même règle que /api/employee clock-out. */
    function shiftElapsedMs() {
      if (!shiftStart) return 0;
      const now = Date.now();
      let ms = now - shiftStart.getTime();
      const open = !SV_DEMO && liveEmployeeState && liveEmployeeState.attendance && liveEmployeeState.attendance.open;
      if (open) {
        (Array.isArray(open.breaks) ? open.breaks : []).forEach((b) => {
          const a = Number(b && b.inTs) || 0, z = Number(b && b.outTs) || 0;
          if (a && z > a) ms -= (z - a);
        });
        if (open.pauseTs) ms -= Math.max(0, now - Number(open.pauseTs));
      }
      return Math.max(0, ms);
    }

    /* ---------- Profil tab ---------- */
    function renderProfil() {
      if (!shiftStart) return;
      renderPauseControl();
      $('#profil-shift-start').textContent = shiftStart.toLocaleTimeString(employeeLocale(), { timeZone: (globalThis.KiwiZoneLaw?.effectiveZone((employeeStoreZone || Intl.DateTimeFormat().resolvedOptions().timeZone), shiftStart) || (employeeStoreZone || Intl.DateTimeFormat().resolvedOptions().timeZone)), hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

      const totalMin = Math.floor(shiftElapsedMs() / 60000);
      const h = Math.floor(totalMin / 60);
      const m = totalMin % 60;
      $('#profil-shift-duration').textContent = `${h}h ${String(m).padStart(2,'0')}`;

      // Tables stats — only meaningful for the serveur.
      if (!activeRole.restricted) {
        const all = Object.values(tables);
        const active = all.filter(t => t.status === 'ka-yaklo' || t.status === 'bgha-ykhlass' || t.status === 'ka-tkhdam').length;
        const paid = all.filter(t => t.status === 'khlass').length + tablesPaid;
        $('#profil-tables-active').textContent = `${active} / ${all.length}`;
        $('#profil-tables-paid').textContent = paid;
      }
      renderHours();
    }

    function isEmployeePaused() {
      const open = liveEmployeeState && liveEmployeeState.attendance && liveEmployeeState.attendance.open;
      return !!((open && open.pauseTs) || (servers[currentUser] && servers[currentUser].status === 'on-pause'));
    }

    function renderPauseControl() {
      const btn = $('#profil-pause');
      if (!btn) return;
      const paused = isEmployeePaused();
      btn.classList.toggle('is-paused', paused);
      const label = btn.querySelector('span');
      if (label) label.textContent = paused ? 'En pause · gérée depuis la caisse' : 'Pause gérée depuis la caisse';
      const icon = btn.querySelector('i');
      if (icon) icon.setAttribute('data-lucide', 'coffee');
    }

    function shiftHHMM(s) {
      if (!s) return null;
      const [h1, m1] = s.in.split(':').map(Number);
      const [h2, m2] = s.out.split(':').map(Number);
      const mins = (h2 * 60 + m2) - (h1 * 60 + m1);
      return `${Math.floor(mins / 60)}h ${String(mins % 60).padStart(2, '0')}`;
    }

    function shiftMinutes(s) {
      if (!s) return 0;
      const [h1, m1] = s.in.split(':').map(Number);
      const [h2, m2] = s.out.split(':').map(Number);
      const a = h1 * 60 + m1, b = h2 * 60 + m2;
      return b > a ? b - a : b === a ? 0 : (1440 - a) + b;
    }

    function renderSchedule() {
      const sched = SCHEDULE_DATA[activeRole.id];
      const week  = $('#kg-week');
      if (!sched || !week) return;
      // Mon=0 … Sun=6 (we display the week starting Monday).
      const today    = employeeCivilDate();
      const todayIdx = (today.getDay() + 6) % 7;
      const monday   = new Date(today);
      monday.setDate(today.getDate() - todayIdx);
      const short = employeeLanguage === 'en'
        ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
        : employeeLanguage === 'ar'
          ? ['إثن', 'ثلا', 'أرب', 'خمي', 'جمع', 'سبت', 'أحد']
          : ['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'];

      week.innerHTML = sched.week.map((s, i) => {
        const d = new Date(monday);
        d.setDate(monday.getDate() + i);
        const isToday = i === todayIdx;
        const isRest  = !s;
        return `<div class="kg-day${isToday ? ' is-today' : ''}${isRest ? ' is-rest' : ''}">
          <div class="kg-day-name">${short[i]}</div>
          <div class="kg-day-num">${d.getDate()}</div>
          <div class="kg-day-hours">${isRest ? 'Repos' : shiftHHMM(s)}</div>
        </div>`;
      }).join('');

      if (!svReal()) {
        const schedule = {};
        for (let i = 0; i < 14; i++) {
          const d = new Date(today); d.setDate(today.getDate() + i);
          const shift = sched.week[(d.getDay() + 6) % 7];
          if (shift) schedule[d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0')] = { start:shift.in, end:shift.out };
        }
        window.KiwiTeamDemoSchedule = () => svReal() ? null : schedule;
        document.dispatchEvent(new CustomEvent('kiwi-demo-schedule', {detail:{schedule}}));
      }
      // "Prochain service": today's shift while it has not ended, else the
      // next working day. It skipped today, so at 01:00 the card said
      // Thursday while the list below still showed tonight's shift.
      // Il ne regardait QUE la semaine affichée et l'horloge de l'appareil :
      // un planning publié la semaine suivante donnait « aucun service », et
      // un téléphone réglé sur un autre fuseau décidait seul si le service du
      // soir était fini. On lit maintenant le planning daté du serveur sur 14
      // jours, avec l'heure du commerce.
      const nowMin = (() => {
        try {
          const parts = new (globalThis.KiwiZoneLaw?.DateTimeFormat || Intl.DateTimeFormat)('en-GB', { timeZone: employeeStoreZone || undefined, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
          const get = (type) => Number((parts.find((x) => x.type === type) || {}).value) || 0;
          return get('hour') * 60 + get('minute');
        } catch (_) { const n = new Date(); return n.getHours() * 60 + n.getMinutes(); }
      })();
      const shiftAtOffset = (offset) => {
        if (svReal()) {
          const d = new Date(today); d.setDate(today.getDate() + offset);
          const raw = sched.dates && sched.dates[employeeCivilKey(d)];
          return raw && !raw.off && raw.start && raw.end ? { in: raw.start, out: raw.end } : null;
        }
        return sched.week[(todayIdx + offset) % 7];
      };
      let nextOffset = -1, s = null;
      for (let off = 0; off < 14 && nextOffset === -1; off++) {
        const candidate = shiftAtOffset(off);
        if (!candidate) continue;
        if (off === 0) {
          const [oh, om] = candidate.out.split(':').map(Number), [ih, im] = candidate.in.split(':').map(Number);
          const endMin = (oh * 60 + om) <= (ih * 60 + im) ? oh * 60 + om + 1440 : oh * 60 + om;
          if (nowMin >= endMin) continue;
        }
        nextOffset = off; s = candidate;
      }
      const dayEl  = $('#kg-sched-next-day');
      const timeEl = $('#kg-sched-next-time');
      const wrapEl = $('#kg-sched-next');
      if (nextOffset >= 0 && dayEl && timeEl) {
        const dafrFull = Array.from({ length: 7 }, (_, i) => {
          const day = new Date(2026, 7, 3 + i, 12);
          return day.toLocaleDateString(employeeLocale(), { weekday: 'long' });
        });
        const nextIdx = (todayIdx + nextOffset) % 7;
        const wrap = todayIdx + nextOffset >= 7;
        const prefix = nextOffset === 0                ? (employeeLanguage === 'en' ? 'Today' : employeeLanguage === 'ar' ? 'اليوم' : "Aujourd'hui")
                     : nextOffset === 1                ? (employeeLanguage === 'en' ? 'Tomorrow' : employeeLanguage === 'ar' ? 'غداً' : 'Demain')
                     : nextOffset === 2                ? (employeeLanguage === 'en' ? 'The day after tomorrow' : employeeLanguage === 'ar' ? 'بعد غدٍ' : 'Après-demain')
                     : wrap                            ? (employeeLanguage === 'en' ? 'Next week' : employeeLanguage === 'ar' ? 'الأسبوع القادم' : 'Semaine prochaine')
                     :                                  dafrFull[nextIdx];
        dayEl.textContent = `${prefix} · ${dafrFull[nextIdx]}`;
        timeEl.textContent = `${s.in} → ${s.out}`;
        if (wrapEl) wrapEl.style.display = '';
      } else if (wrapEl) {
        wrapEl.style.display = 'none';
      }
    }

    function scheduleForDate(sched, date) {
      const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
      const raw = sched && sched.dates && sched.dates[key];
      if (raw) return (!raw.off && raw.start && raw.end) ? { in: raw.start, out: raw.end } : null;
      if (!svReal() && sched && sched.week) {
        const today = new Date(), monday = new Date(today);
        monday.setHours(12, 0, 0, 0); monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));
        const diff = Math.round((new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12) - monday) / 86400000);
        return diff >= 0 && diff < 7 ? sched.week[diff] : null;
      }
      return null;
    }

    function renderMonthSchedule() {
      const sched = SCHEDULE_DATA[activeRole.id];
      const grid = $('#kg-month-grid'), title = $('#kg-month-title');
      if (!grid || !title) return;
      const year = scheduleMonthCursor.getFullYear(), month = scheduleMonthCursor.getMonth();
      title.textContent = scheduleMonthCursor.toLocaleDateString(employeeLocale(), { month: 'long', year: 'numeric' });
      const weekdays = Array.from({ length: 7 }, (_, i) => new Date(2026, 7, 3 + i, 12).toLocaleDateString(employeeLocale(), { weekday: 'short' }));
      const blanks = (new Date(year, month, 1).getDay() + 6) % 7;
      const days = new Date(year, month + 1, 0).getDate();
      const now = employeeCivilDate();
      let html = weekdays.map((day) => `<div class="kg-month-weekday">${day}</div>`).join('');
      for (let i = 0; i < blanks; i++) html += '<div class="kg-month-day is-blank"></div>';
      for (let day = 1; day <= days; day++) {
        const date = new Date(year, month, day, 12), shift = scheduleForDate(sched, date);
        const isToday = day === now.getDate() && month === now.getMonth() && year === now.getFullYear();
        html += `<div class="kg-month-day${isToday ? ' is-today' : ''}">
          <div class="kg-month-day-num">${day}</div>
          ${shift ? `<div class="kg-month-day-shift">${esc(shift.in)}<br>${esc(shift.out)}</div>` : '<div class="kg-month-day-rest">·</div>'}
        </div>`;
      }
      grid.innerHTML = html;
      if (window.lucide) lucide.createIcons();
    }

    function closeMonthSchedule() { $('#month-schedule-modal').classList.remove('is-open'); }

    function formatWorkedMinutes(minutes) {
      const total = Math.max(0, Math.round(Number(minutes) || 0));
      return `${Math.floor(total / 60)}h ${String(total % 60).padStart(2, '0')}`;
    }

    function renderHoursHistory() {
      const monthEl = $('#hours-history-month'), totalEl = $('#hours-history-total'), listEl = $('#hours-history-list');
      if (!monthEl || !totalEl || !listEl) return;
      const year = hoursHistoryCursor.getFullYear(), month = hoursHistoryCursor.getMonth();
      const prefix = `${year}-${String(month + 1).padStart(2, '0')}-`;
      const hours = (liveEmployeeState && liveEmployeeState.pointedHours) || {};
      const rows = Object.keys(hours).filter((key) => key.indexOf(prefix) === 0 && Number(hours[key]) > 0).sort();
      const totalMinutes = rows.reduce((sum, key) => sum + Math.round(Number(hours[key]) * 60), 0);
      monthEl.textContent = hoursHistoryCursor.toLocaleDateString(employeeLocale(), { month: 'long', year: 'numeric' });
      totalEl.textContent = formatWorkedMinutes(totalMinutes);
      listEl.innerHTML = rows.length ? rows.map((key) => {
        const parts = key.split('-').map(Number);
        const date = new Date(parts[0], parts[1] - 1, parts[2], 12);
        return `<div class="hours-history-day"><span>${date.toLocaleDateString(employeeLocale(), { weekday: 'long', day: 'numeric', month: 'long' })}</span><strong>${formatWorkedMinutes(Number(hours[key]) * 60)}</strong></div>`;
      }).join('') : '<div class="hours-history-empty">Aucune heure enregistrée pour ce mois.</div>';
    }

    function closeHoursHistory() { $('#hours-history-modal').classList.remove('is-open'); }

    function renderHours() {
      /* A REAL waiter has no demo schedule/history: keep today's live elapsed,
         but never sum a demo week or show the demo month total ('142h 30').
         Local demo (svReal() false, id always in SCHEDULE_DATA) is unchanged. */
      const real = svReal();
      const sched = SCHEDULE_DATA[activeRole.id];
      // Today — live elapsed since shift start.
      const todayEl = $('#kg-h-today');
      let todayMin = 0;
      if (shiftStart) {
        todayMin = Math.floor(shiftElapsedMs() / 60000);
      }
      if (todayEl) todayEl.textContent = `${Math.floor(todayMin / 60)}h ${String(todayMin % 60).padStart(2, '0')}`;

      // This week — cloud hours already completed + the active shift.
      const today    = employeeCivilDate();
      const todayIdx = (today.getDay() + 6) % 7;
      let weekMin = todayMin;
      if (real && liveEmployeeState) {
        const monday = new Date(today); monday.setHours(12, 0, 0, 0); monday.setDate(today.getDate() - todayIdx);
        const hmap = liveEmployeeState.hours || {};
        for (let i = 0; i < 7; i++) {
          const d = new Date(monday); d.setDate(monday.getDate() + i);
          weekMin += Math.round((Number(hmap[employeeCivilKey(d)]) || 0) * 60);
        }
      } else if (sched) { for (let i = 0; i < todayIdx; i++) weekMin += shiftMinutes(sched.week[i]); }
      const weekEl = $('#kg-h-week');
      if (weekEl) weekEl.textContent = `${Math.floor(weekMin / 60)}h ${String(weekMin % 60).padStart(2, '0')}`;

      // This month — sum the store's real closed shifts.
      const monthEl = $('#kg-h-month');
      if (monthEl) {
        if (!real) monthEl.textContent = sched ? sched.monthHours : '·';
        else {
          const prefix = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-`;
          const mins = Object.keys((liveEmployeeState && liveEmployeeState.hours) || {})
            .filter((k) => k.indexOf(prefix) === 0)
            .reduce((sum, k) => sum + Math.round((Number(liveEmployeeState.hours[k]) || 0) * 60), todayMin);
          monthEl.textContent = `${Math.floor(mins / 60)}h ${String(mins % 60).padStart(2, '0')}`;
        }
      }
    }

    /* Update topbar shift meta every minute */
    function updateShiftMeta() {
      if (!shiftStart) return;
      const totalMin = Math.floor(shiftElapsedMs() / 60000);
      const h = Math.floor(totalMin / 60);
      const m = totalMin % 60;
      $('#tb-shift-meta').textContent = `${employeeTranslation('En service')} · ${h}h ${String(m).padStart(2,'0')}`;
      if (currentTab === 'profil') renderProfil();
      else                          renderHours();
    }

