    /* =========================================================
       Kiwi Serveur — demo logic
       Single-file. No build, no framework.
       ========================================================= */

    /* Shared identity boundary, loaded synchronously by the serveur shell. */
    function svPaired() {
      return window.KiwiPlatform.pairedVenue();
    }

    function svMerchant() {
      try {
        var q = new URLSearchParams(location.search).get('merchant');
        if (q && /^[a-z0-9][a-z0-9-]{0,63}$/i.test(q)) return q.toLowerCase();
      } catch (_) {}
      var p = svPaired();
      if (p && p.merchant) return String(p.merchant).toLowerCase();
      try { return String(localStorage.getItem('kiwiEmployeeMerchant') || localStorage.getItem('kiwiLiveMerchant') || '').toLowerCase(); } catch (_) { return ''; }
    }

    function svReal() { return window.KiwiEnv.isReal(); }

    function svName(demo) {
      if (svStoreName) return svStoreName;
      var p = svPaired(); if (p && p.name) return p.name;
      if (svReal()) { try { var m = svMerchant(); if (m) return m.split('-').filter(Boolean).map(function (w) { return w.charAt(0).toUpperCase() + w.slice(1); }).join(' '); } catch (_) {} return ''; }
      return demo;
    }

    function svCity(demo) { var p = svPaired(); if (p && p.location) return p.location; return svReal() ? '' : demo; }

    function svApplyIdentity() {
      if (!svReal()) return;
      var nm = svName('Café Atlas'), city = svCity('Maarif · Casablanca');
      document.querySelectorAll('.ci-role, .profil-role').forEach(function (el) { var t = el.textContent.split('·')[0].trim(); el.textContent = nm ? (t + ' · ' + nm) : t; });
      // Blank the demo city / store name even when we have no replacement — a real
      // store with no paired location must NOT keep "Maarif · Casablanca" / "Café Atlas".
      var rest = document.querySelector('.ci-restaurant'); if (rest) rest.textContent = city || '';
      var sc = document.getElementById('kg-sc-meta'); if (sc) sc.textContent = nm || '';
      // Static demo staff-name nodes rendered before the role/clock-in JS runs.
      var g1 = document.getElementById('greet-line1'); if (g1) g1.textContent = 'Bonjour,';
      var who = document.querySelector('[data-pin-who]'); if (who && !who.dataset.employee) who.textContent = nm || 'Kiwi';
      var cg = document.querySelector('.ci-greeting'); if (cg) cg.innerHTML = 'Bonjour <em>bon service</em>';
      var tb = document.querySelector('.tb-name'); if (tb) tb.textContent = 'Serveur';
      var pn = document.querySelector('.profil-name'); if (pn) pn.textContent = 'Serveur';
      var tbAv = document.querySelector('.tb-avatar'); if (tbAv) tbAv.textContent = 'S';
      var pAv = document.querySelector('.profil-avatar'); if (pAv) pAv.textContent = 'S';
    }

    function employeeTranslation(value) {
      if (employeeLanguage === 'fr') return value;
      const direct = (EMPLOYEE_TRANSLATIONS[employeeLanguage] || {})[value];
      if (direct) return direct;
      for (const [pattern, en, ar] of EMPLOYEE_PATTERNS) {
        if (pattern.test(value)) return value.replace(pattern, employeeLanguage === 'ar' ? ar : en);
      }
      if (/^Bonjour(?=[\s,!]|$)/.test(value)) return value.replace(/^Bonjour/, employeeLanguage === 'en' ? 'Hello' : 'مرحباً');
      return (EMPLOYEE_TRANSLATIONS[employeeLanguage] || {})[value] || value;
    }

    function employeeLocale() {
      return employeeLanguage === 'en' ? 'en-GB' : employeeLanguage === 'ar' ? 'ar-MA' : 'fr-FR';
    }

    function employeeHello(name) {
      const greeting = employeeLanguage === 'en' ? 'Hello' : employeeLanguage === 'ar' ? 'مرحباً' : 'Bonjour';
      return name ? `${greeting} ${name}` : greeting;
    }

    /* Ce que le navigateur affiche lui-même (confirm, partage) ne passe pas par
       le traducteur du DOM : la phrase se choisit à la source. */
    function employeePick(fr, en, ar) {
      return employeeLanguage === 'en' ? en : employeeLanguage === 'ar' ? ar : fr;
    }

    function employeeShiftWish() {
      return employeeLanguage === 'en' ? 'have a good shift' : employeeLanguage === 'ar' ? 'نتمنى لك وردية موفقة' : 'bon service';
    }

    function translateEmployeeTextNode(node) {
      if (!node || !node.parentElement || /^(SCRIPT|STYLE|NOSCRIPT)$/.test(node.parentElement.tagName)) return;
      const current = node.nodeValue || '';
      const last = employeeI18nLast.get(node);
      if (!employeeI18nOriginal.has(node) || (last !== undefined && current !== last)) employeeI18nOriginal.set(node, current);
      const original = employeeI18nOriginal.get(node) || '';
      const trimmed = original.trim();
      const translated = trimmed ? employeeTranslation(trimmed) : trimmed;
      const next = trimmed ? original.replace(trimmed, translated) : original;
      employeeI18nLast.set(node, next);
      if (current !== next) node.nodeValue = next;
    }

    function translateEmployeeElement(root) {
      if (!root) return;
      if (root.nodeType === Node.TEXT_NODE) { translateEmployeeTextNode(root); return; }
      if (root.nodeType !== Node.ELEMENT_NODE && root.nodeType !== Node.DOCUMENT_NODE) return;
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let textNode;
      while ((textNode = walker.nextNode())) translateEmployeeTextNode(textNode);
      const elements = root.nodeType === Node.ELEMENT_NODE ? [root, ...root.querySelectorAll(EMPLOYEE_I18N_ATTR_SELECTOR)] : [...root.querySelectorAll(EMPLOYEE_I18N_ATTR_SELECTOR)];
      elements.forEach(translateEmployeeAttrs);
    }

    function translateEmployeeAttrs(el) {
      if (!el || el.nodeType !== Node.ELEMENT_NODE) return;
        let originals = employeeI18nAttrs.get(el);
        if (!originals) { originals = {}; employeeI18nAttrs.set(el, originals); }
        EMPLOYEE_I18N_ATTRS.forEach((attr) => {
          if (!el.hasAttribute(attr)) return;
          const current = el.getAttribute(attr) || '';
          const marker = attr + ':last';
          if (!(attr in originals) || (originals[marker] !== undefined && current !== originals[marker])) originals[attr] = current;
          const next = employeeTranslation(originals[attr]);
          originals[marker] = next;
          if (current !== next) el.setAttribute(attr, next);
        });
    }

    function renderEmployeeLanguage() {
      document.documentElement.lang = employeeLanguage;
      document.documentElement.dir = employeeLanguage === 'ar' ? 'rtl' : 'ltr';
      $$('.profil-language-option').forEach((button) => {
        const active = button.dataset.employeeLanguage === employeeLanguage;
        button.classList.toggle('is-active', active);
        button.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      translateEmployeeElement(document.body);
      try { if (typeof updateWelcomeCopy === 'function') updateWelcomeCopy(); } catch (_) {}
    }

    function setEmployeeLanguage(language) {
      if (!['fr', 'en', 'ar'].includes(language)) return;
      employeeLanguage = language;
      if (window.Capacitor?.isNativePlatform?.()) { try { localStorage.setItem('kiwiNativeLocale', language); } catch (_) {} }
      try { localStorage.setItem(EMPLOYEE_LANGUAGE_KEY, language); } catch (_) {}
      renderEmployeeLanguage();
      renderSchedule();
      renderHours();
      if (currentTab === 'tables') renderTables();
      if (currentTab === 'notifications') renderNotifications();
      if (currentTab === 'profil') renderProfil();
      try { if (typeof window.kgRenderProfil === 'function') window.kgRenderProfil(); } catch (_) {}
      updateShiftMeta();
      translateEmployeeElement(document.body);
    }

    /* ── Le climat ──────────────────────────────────────────────────────────
     * Trois choix, deux états stockés : 'light' et 'dark' s'écrivent dans
     * `kiwiTheme` (la clé du tableau de bord, préservée par tenant-purge parce
     * qu'une préférence d'affichage appartient à l'APPAREIL, pas au
     * commerçant) ; 'auto' EFFACE la clé et retire l'attribut, ce qui rend la
     * main à prefers-color-scheme. C'est pour cela que « système » ne peut pas
     * être une troisième valeur stockée : l'absence est le signal. */
    function currentThemeChoice() {
      try {
        const t = localStorage.getItem('kiwiTheme');
        return (t === 'dark' || t === 'light') ? t : 'auto';
      } catch (_) { return 'auto'; }
    }

    function renderThemeChoice() {
      const choice = currentThemeChoice();
      $$('.profil-theme-option').forEach((b) => {
        b.setAttribute('aria-pressed', b.dataset.themeChoice === choice ? 'true' : 'false');
      });
    }

    function setThemeChoice(choice) {
      try {
        if (choice === 'auto') localStorage.removeItem('kiwiTheme');
        else localStorage.setItem('kiwiTheme', choice);
      } catch (_) {}
      /* On repasse par le même résolveur que le démarrage : « système » doit
         retomber sur le téléphone, pas laisser l'attribut précédent en place. */
      if (window.__kiwiApplyTheme) window.__kiwiApplyTheme();
      renderThemeChoice();
      /* Les icônes Lucide sont des <svg> déjà peints : ils héritent de
         currentColor, donc rien à re-créer ici. */
    }

    

    function employeeDayKey() {
      try { return new (globalThis.KiwiZoneLaw?.DateTimeFormat || Intl.DateTimeFormat)('en-CA', { timeZone: employeeStoreZone || Intl.DateTimeFormat().resolvedOptions().timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); }
      catch (_) { return new Date().toISOString().slice(0, 10); }
    }

    function employeeCivilDate() { return new Date(employeeDayKey() + 'T12:00:00'); }

    function employeeCivilKey(date) { return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`; }

    function tickClock() {
      const now = new Date();
      const zone = employeeStoreZone || Intl.DateTimeFormat().resolvedOptions().timeZone;
      const t = now.toLocaleTimeString(employeeLocale(), { timeZone: (globalThis.KiwiZoneLaw?.effectiveZone(zone, now) || zone), hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
      /* Chaque seconde : on n'écrit que ce qui change. */
      const put = (el, text) => { if (el && el.textContent !== text) el.textContent = text; };
      put($('#ci-time'), t);
      put($('#ci-date'), now.toLocaleDateString(employeeLocale(), { timeZone: (globalThis.KiwiZoneLaw?.effectiveZone(zone, now) || zone), weekday: 'long', day: 'numeric', month: 'long' }));
    }

    /* ---------- Time-of-day greeting helper ---------- */
    function timeOfDay() {
      const h = Number(new (globalThis.KiwiZoneLaw?.DateTimeFormat || Intl.DateTimeFormat)('en-GB', { timeZone: employeeStoreZone || Intl.DateTimeFormat().resolvedOptions().timeZone, hour: '2-digit', hourCycle: 'h23' }).format(new Date()));
      const period = h >= 5 && h < 11 ? 'morning' : h >= 11 && h < 15 ? 'lunch' : h >= 15 && h < 18 ? 'afternoon' : h >= 18 && h < 23 ? 'evening' : 'night';
      const copy = {
        fr: { morning:'ce matin', lunch:'ce midi', afternoon:'cet après-midi', evening:'ce soir', night:'cette nuit' },
        en: { morning:'this morning', lunch:'at lunch', afternoon:'this afternoon', evening:'tonight', night:'tonight' },
        ar: { morning:'هذا الصباح', lunch:'وقت الظهيرة', afternoon:'بعد الظهر', evening:'هذا المساء', night:'هذه الليلة' }
      };
      return copy[employeeLanguage][period];
    }

    function ownTablesTitle() {
      const tod = timeOfDay();
      return employeeLanguage === 'en' ? `Your tables ${tod}` : employeeLanguage === 'ar' ? `طاولاتك ${tod}` : `Vos tables ${tod}`;
    }

    function employeeTableCount(count) {
      if (employeeLanguage === 'ar') return `${count} ${count === 1 ? 'طاولة' : 'طاولات'}`;
      if (employeeLanguage === 'en') return `${count} ${count === 1 ? 'table' : 'tables'}`;
      return `${count} table${count > 1 ? 's' : ''}`;
    }

    function employeeCoverCount(count) {
      if (employeeLanguage === 'ar') return `${count} ${count === 1 ? 'ضيف' : 'ضيوف'}`;
      if (employeeLanguage === 'en') return `${count} ${count === 1 ? 'guest' : 'guests'}`;
      return `${count} couvert${count > 1 ? 's' : ''}`;
    }

    function employeeMinuteCount(count) {
      return employeeLanguage === 'ar' ? `${count} د` : employeeLanguage === 'en' ? `${count} min` : `${count} mn`;
    }

    function employeeRoleName(role) {
      const roleNames = {
        en: { Serveur:'Server', Manager:'Manager', Caissier:'Cashier', Cuisinier:'Kitchen', Plongeur:'Dishwasher' },
        ar: { Serveur:'مقدّم خدمة', Manager:'مدير', Caissier:'أمين الصندوق', Cuisinier:'طاقم المطبخ', Plongeur:'عامل نظافة الأواني' }
      };
      return ((roleNames[employeeLanguage] || {})[role]) || (liveEmployeeState?.employee?.roleNames?.[employeeLanguage] && String(liveEmployeeState.employee.role || '').trim() === role && liveEmployeeState.employee.roleNames[employeeLanguage]) || role;
    }

    function svSlug() {
      try { const p = svPaired(); if (p && p.merchant) return p.merchant; } catch (_) {}
      /* The employee portal is not paired like a till. Its authenticated
         restaurant is pinned by openEmployeeSession() under
         kiwiEmployeeMerchant. Ignoring that key left a correctly signed-in
         employee with no slug, so /api/menu was never requested at all. */
      try { return localStorage.getItem('kiwiEmployeeMerchant') || localStorage.getItem('kiwiLiveMerchant') || ''; } catch (_) { return ''; }
    }

    function svFetchJson(url, init, ms) {
      const ctl = (typeof AbortController === 'function' && typeof setTimeout === 'function') ? new AbortController() : null;
      const timer = ctl ? setTimeout(() => ctl.abort(), ms || SV_NET_TIMEOUT_MS) : null;
      const opts = Object.assign({}, init || {});
      if (ctl) opts.signal = ctl.signal;
      return fetch(url, opts)
        .then((r) => r.json().catch(() => null).then((data) => ({ ok: !!r.ok, status: r.status, data })))
        .catch((err) => {
          if (ctl && ctl.signal.aborted) {
            const timeout = new Error('timeout');
            timeout.name = 'AbortError';
            timeout.timeout = true;
            throw timeout;
          }
          throw err;
        })
        .finally(() => { if (timer) clearTimeout(timer); });
    }

    /* Le système sait déjà qu'il n'y a pas de réseau : inutile d'attendre un
       délai pour le dire. (navigator absent hors navigateur : on tente.) */
    function svKnownOffline() {
      return typeof navigator !== 'undefined' && navigator && navigator.onLine === false;
    }

    function svUserBusy(key) {
      const a = document.activeElement;
      if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.closest(key === 'detail' ? '#screen-table' : '#screen-main')) return true;
      return svTouching || Date.now() - svLastTouch < 900;
    }

    function svWhenIdle(key, fn) {
      if (!svUserBusy(key)) { clearTimeout(svDeferred[key]); delete svDeferred[key]; fn(); return; }
      if (svDeferred[key]) return;
      svDeferred[key] = setTimeout(() => { delete svDeferred[key]; svWhenIdle(key, fn); }, 700);
    }

    /* ---------- Toast ---------- */
    function toast(msg, ms = 1800) { if (typeof ms !== 'number') ms = 3200;   /* un ton passé à la place de la durée : le message partait en un clin d'œil */
      const el = document.createElement('div');
      el.className = 'toast';
      el.textContent = typeof employeeTranslation === 'function' ? employeeTranslation(String(msg)) : msg;
      const stack = $('#toast-stack'); Array.from(stack.children).forEach((c) => { if (c.textContent === el.textContent) c.remove(); }); while (stack.children.length >= 3) stack.firstElementChild.remove(); el.addEventListener('click', () => el.remove()); stack.appendChild(el); /* trois avis au plus, jamais deux fois le même, un toucher le ferme : une pile restait à l'écran (Jon's Burgers, 3 déc.) */
      setTimeout(() => el.classList.add('fade'), ms);
      setTimeout(() => el.remove(), ms + 280);
    }

    /* ---------- Screens ---------- */
    function showScreen(id) {
      /* Quitter l'écran principal quitte la consultation : une session expirée
         ou une déconnexion ne doit pas laisser le prochain employé verrouillé. */
      if (id !== 'screen-main' && svBrowseMode()) exitBrowseMode();
      $$('.screen').forEach(s => {
        const active = s.id === id;
        s.classList.toggle('is-active', active);
        s.setAttribute('aria-hidden', active ? 'false' : 'true');
        s.inert = !active;
      });
      document.body.classList.toggle('is-main-screen', id === 'screen-main');
      if (id === 'screen-main') requestAnimationFrame(() => moveBtPill(true));
      // The cart bar lives inside screen-main; hide it when leaving Main
      if (id !== 'screen-main') {
        const bar = $('#menu-cart-bar');
        if (bar) bar.classList.remove('is-visible');
      }
    }

