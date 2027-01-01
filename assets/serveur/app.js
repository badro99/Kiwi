/* Pure centime allocation and durable, merchant-scoped loyalty delivery.
   Plus, tout en bas : les lots « Lancer » laissés sur la tablette (svOrphanBatches), annoncés et jamais rejoués. */
function serveurPaymentSupport() {
  if (serveurPaymentSupport.instance) return serveurPaymentSupport.instance;
  function allocate(total, weights) {
    const sum = weights.reduce((a, b) => a + b, 0);
    const out = weights.map(w => sum ? Math.floor(total * w / sum) : 0);
    let left = total - out.reduce((a, b) => a + b, 0);
    if (sum > 0) for (let j = 0; left > 0; j = (j + 1) % out.length) {
      if (weights[j] > 0) { out[j]++; left--; }
    }
    return out;
  }
  function equal(cents, n, pct) {
    const base = Math.floor(cents / n);
    const bases = Array.from({ length: n }, (_, i) => i === n - 1 ? cents - base * (n - 1) : base);
    const tips = allocate(Math.round(cents * pct / 100 + 1e-9), bases);
    return bases.map((amountCents, i) => ({ amountCents, tipCents: tips[i] }));
  }
  const authNeeded = new Set();
  function announce(kind, merchant) {
    try {
      if (typeof toast !== 'function' || typeof employeePick !== 'function') return;
      toast(kind === 'auth'
        ? employeePick('Points fidélité en attente · reconnectez-vous pour les envoyer', 'Loyalty points pending · sign in again to send them', 'نقاط الولاء قيد الانتظار · سجّل الدخول من جديد لإرسالها')
        : employeePick('Points fidélité refusés par le serveur pour un achat', 'Loyalty points refused by the server for a purchase', 'رفض الخادم نقاط الولاء لعملية شراء'), 7000);
    } catch (_) {}
  }
  function status(merchant) { return { pending: Object.keys(read(merchant)).length, authNeeded: authNeeded.has(merchant) }; }
  const memory = new Map(), busy = new Set(), prefix = 'kiwi:serveur:loyalty:';
  function report() { console.warn('[serveur] loyalty storage unavailable; retry kept in memory'); }
  function read(merchant) {
    const entries = memory.get(merchant) || {};
    try { Object.assign(entries, JSON.parse(localStorage.getItem(prefix + merchant) || '{}')); } catch (_) { report(); }
    memory.set(merchant, entries);
    return entries;
  }
  function persist(merchant, entries) {
    memory.set(merchant, entries);
    try { localStorage.setItem(prefix + merchant, JSON.stringify(entries)); } catch (_) { report(); }
  }
  async function flush(merchant) {
    if (!merchant || busy.has(merchant) || navigator.onLine === false) return;
    busy.add(merchant);
    try {
      const entries = read(merchant);
      persist(merchant, entries);
      for (const [ref, body] of Object.entries(entries)) {
        try {
          const ctl = typeof AbortController === 'function' ? new AbortController() : null;
          let timer, response, data;
          // Promise-race deadline: a transport or body that ignores abort cannot keep this merchant busy forever.
          const deadline = new Promise((_, reject) => { timer = setTimeout(() => { if (ctl) ctl.abort(); reject(new Error('request-timeout')); }, 12000); });
          try {
            await Promise.race([deadline, (async () => {
              response = await fetch('/api/employee-clients', {
                method: 'POST', credentials: 'same-origin', cache: 'no-store', signal: ctl ? ctl.signal : undefined,
                headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
              });
              data = response.ok && await response.json();
            })()]);
          } finally { clearTimeout(timer); }
          // An expired session (401) is not a refusal of the purchase: keep it under the same key until the employee signs in again.
          if (response.status === 401) { authNeeded.add(merchant); announce('auth', merchant); break; }
          // A definitive refusal (4xx other than 401/408/429) will never succeed: drop it instead of retrying forever, and say so.
          const refused = !response.ok && response.status >= 400 && response.status < 500 && response.status !== 408 && response.status !== 429;
          if (data && data.ok) { authNeeded.delete(merchant); delete entries[ref]; persist(merchant, entries); }
          else if (refused) { delete entries[ref]; persist(merchant, entries); announce('refused', merchant); }
        } catch (_) { break; }
      }
    } finally { busy.delete(merchant); }
  }
  function enqueue(body) {
    const entries = read(body.merchant);
    const ref = body.saleId ? 'employee-sale:' + body.saleId : body.ref;
    entries[ref] = { ...body, ref };
    persist(body.merchant, entries);
    void flush(body.merchant);
  }
  function retry() {
    const merchant = (typeof liveEmployeeState !== 'undefined' && liveEmployeeState && liveEmployeeState.merchant)
      || (typeof svSlug === 'function' ? svSlug() : '');
    if (merchant) void flush(merchant);
  }
  serveurPaymentSupport.instance = { allocate, equal, enqueue, flush, status };
  window.addEventListener('online', retry);
  setInterval(retry, 30000);
  setTimeout(retry, 0);
  return serveurPaymentSupport.instance;
}

/* Lots « Lancer » non confirmés laissés sur cette tablette par un AUTRE serveur
   (déconnecté, téléphone changé), ou par celui-ci mais trop anciens pour être
   rejoués : le balayage ne les envoie jamais, donc personne ne les voyait.
   On les annonce une fois, avec les tables concernées, sans rien rejouer. */
function svOrphanBatches() {
  const merchant = (liveEmployeeState && liveEmployeeState.merchant) || svSlug() || 'store';
  const me = (liveEmployeeState && (liveEmployeeState.staffId || liveEmployeeState.employeeId)) || currentUser || 'employee';
  const prefix = 'kiwi:service-pending-v1:' + merchant + ':';
  const found = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || key.indexOf(prefix) !== 0) continue;
      const rest = key.slice(prefix.length), cut = rest.indexOf(':');
      if (cut < 1) continue;
      let pending = null;
      try { pending = JSON.parse(localStorage.getItem(key) || 'null'); } catch (_) { continue; }
      if (!pending || !pending.ref || !Array.isArray(pending.lines) || !pending.lines.length) continue;
      const stale = Date.now() - Number(pending.createdAt || 0) > SV_DRAFT_TTL;
      const operator = rest.slice(0, cut);
      if (operator !== String(me) || stale) found.push({ operator, table: rest.slice(cut + 1), stale, ref: pending.ref });
    }
  } catch (_) {}
  return found;
}
function svAnnounceOrphans() {
  const svOrphanAnnounced = svAnnounceOrphans.seen || (svAnnounceOrphans.seen = new Set());   // annoncés une fois par chargement de page
  const fresh = svOrphanBatches().filter((o) => !svOrphanAnnounced.has(o.ref));
  if (!fresh.length) return 0;
  fresh.forEach((o) => svOrphanAnnounced.add(o.ref));
  const tables = Array.from(new Set(fresh.map((o) => o.table))).join(', ');
  toast(employeePick('Commandes non envoyées en cuisine, laissées sur cette tablette · voyez avec le responsable', 'Orders not sent to the kitchen were left on this tablet · check with your manager', 'طلبات لم تُرسل إلى المطبخ بقيت على هذا الجهاز · راجع المسؤول') + ' (' + tables + ')', 9000);
  return fresh.length;
}

/* ── Feuilles et brouillons (chasse du 26 nov. 2026) ──────────────────────
   Les feuilles (options, formule, couverts, paiement…) sont posées sur TOUS
   les écrans. Ce qui suit les garde justes quand le sol bouge sous elles. */

/* Fin de session : aucune feuille, aucun brouillon ne passe à la personne
   suivante. Une feuille d'options restée ouverte couvrait l'écran du code
   (vidéo iPad d'un client) et avalait le premier chiffre. Chaque remise à
   zéro est isolée : au tout premier appel, certaines variables du noyau ne
   sont pas encore déclarées. */
function svResetSheets() {
  if (typeof document === 'undefined') return;
  document.querySelectorAll('.modal-veil.is-open').forEach((el) => el.classList.remove('is-open'));
  [() => { clearTimeout(cardSuccessTimer); clearTimeout(cardFootTimer); },
    () => { optDraft = null; }, () => { fmlDraft = null; }, () => { newTableId = null; },
    () => { voidLineTarget = null; }, () => { trfFromId = null; trfSelectedToId = null; },
    () => { mrgSourceId = null; mrgSelectedTargetId = null; }, () => { payTableId = null; },
    () => { splitPayCallback = null; cashAmountOverride = null; cashPay = null; cashSettled = false; },
  ].forEach((reset) => { try { reset(); } catch (_) {} });
}

/* Ce qu'une feuille ouverte lit dans la carte : le plat, ses groupes
   d'options et, pour une formule, chaque plat proposé. svApplyCarte la prend
   avant d'échanger la carte et la compare après. */
function svSheetSig() {
  try { if (!optDraft && !fmlDraft) return null; } catch (_) { return null; }   // aucune feuille ouverte (ou noyau pas encore chargé)
  const groupsOf = (ids) => (ids || []).map((g) => [g, optionGroups[g] || null]);
  const dish = (id) => { const it = menuItems.find((m) => m.id === id); return it ? [it, groupsOf(svDishGroups(id, null, true))] : null; };   // ses packs et leurs étapes aussi
  const formula = (id) => {
    const it = menuItems.find((m) => m.id === id);
    if (!it || !it.formula) return null;
    const pool = (typeof svFormulaItems !== 'undefined' && svFormulaItems.length) ? svFormulaItems : menuItems;
    const parts = (it.formula.slots || []).flatMap((s) => (s.choices || []).map((c) => {
      const part = pool.find((x) => x.id === c.itemId);
      return part ? [part, groupsOf(part.opts && part.opts.length ? part.opts : itemOptions[c.itemId])] : null;
    }));
    return [it, groupsOf(itemOptions[id]), parts];
  };
  return { opt: optDraft ? JSON.stringify(dish(optDraft.itemId)) : '', fml: fmlDraft ? JSON.stringify(formula(fmlDraft.itemId)) : '' };
}
/* Le patron retire le plat ou change ses options pendant que sa feuille est
   ouverte : elle lisait la nouvelle carte avec l'ancien brouillon, les
   touchers ne faisaient plus rien et « Ajouter » était mort. On la ferme et
   on le dit ; un changement ailleurs sur la carte ne la touche pas. */
function svSheetsAfterCarte(before) {
  if (!before || (!before.opt && !before.fml)) return;
  const after = svSheetSig();
  let closed = false;
  if (before.opt && optDraft && after.opt !== before.opt) { closeOptionsSheet(); closed = true; }
  if (before.fml && fmlDraft && after.fml !== before.fml) { closeFormulaSheet(); closed = true; }
  if (closed) toast(employeePick('La carte vient de changer · reprenez ce plat', 'The menu just changed · pick this dish again', 'تغيّرت القائمة للتو · اختر هذا الطبق من جديد'), 4200);
}

/* Feuille d'options : un toucher ne reconstruit plus la feuille. Les pastilles
   et le prix changent sur place, et le sous-titre réserve dès l'ouverture la
   hauteur de sa version la plus longue : rien ne bouge sous le doigt. */
function svOptSubtitle(price, extra) {
  return `${price} MAD${extra ? ` · +${extra} MAD d'options` : ''} · personnalisez avant d'ajouter à la commande`;
}
function svOptReserve() {
  const sub = document.querySelector('#opt-modal-body .modal-subtle');
  const item = optDraft && menuItems.find((m) => m.id === optDraft.itemId);
  if (!sub || !item || !sub.offsetHeight) return;
  const most = svDishGroups(optDraft.itemId, null, true).reduce((sum, g) => {   // packs et étapes compris : le plus long sous-titre possible
    const def = optionGroups[g], prices = ((def && def.vals) || []).map((v) => Number(v.p) || 0);
    return sum + (+(def && def.price) || 0) + (def && def.kind === 'multi' ? prices.reduce((a, b) => a + b, 0) : Math.max(0, ...prices));
  }, 0);
  if (!most) return;
  const shown = sub.textContent;
  sub.style.minHeight = '';
  sub.textContent = svOptSubtitle(item.price, most);
  const tall = sub.offsetHeight;
  sub.textContent = shown;
  if (tall > sub.offsetHeight) sub.style.minHeight = tall + 'px';
}
function svOptSync() {
  const body = document.getElementById('opt-modal-body');
  const item = optDraft && menuItems.find((m) => m.id === optDraft.itemId);
  if (!body || !item) return;
  svPackStaleSteps(optDraft.itemId, optDraft.sel).forEach((g) => { optDraft.sel[g] = null; });   // un pack décoché oublie ses étapes…
  svPackSync(body, optDraft.itemId, optDraft.sel);   // …et les cache, coché il les montre (assets/serveur/packs.js)
  body.querySelectorAll('.opt-pill').forEach((pill) => {
    const g = pill.dataset.optGroup, def = optionGroups[g], sel = optDraft.sel[g];
    const on = !def ? false : def.kind === 'multi' ? !!(sel && sel.has(pill.dataset.optVal)) : def.kind === 'toggle' ? sel === true : sel === pill.dataset.optVal;
    pill.classList.toggle('on', on);
  });
  const extra = optsExtra(optsFromSel(optDraft.itemId, optDraft.sel));
  const sub = body.querySelector('.modal-subtle'), confirm = body.querySelector('#opt-confirm');
  if (sub) sub.textContent = svOptSubtitle(item.price, extra);
  /* Seul le prix change : le libellé du bouton, déjà traduit par la feuille, reste tel quel. */
  const priceAt = confirm ? confirm.textContent.lastIndexOf(' · ') : -1;
  if (priceAt >= 0) confirm.textContent = confirm.textContent.slice(0, priceAt + 3) + fmtMAD(item.price + extra);
}

/* Vitrine (?demo=1) : pas de commerce derrière, donc pas de vente à écrire.
   La table se libère comme après un paiement confirmé, pour qu'un prospect
   voie espèces, carte et partage aller jusqu'au bout. */
function svDemoSettle(id) {
  if (!tables[id]) return false;
  svReleasePaidTable(id);   // libre, client et visite oubliés, comptée : comme un vrai paiement (payments.js)
  svSetTableLines(id, []);   // vide, pas absent : la commande d'exemple ne revient pas sur la table libérée
  if (activeTableId === id) returnToFloor();
  if (currentTab === 'tables') renderTables();
  if (currentTab === 'notifications') renderNotifications();
  if (currentTab === 'profil') renderProfil();
  toast(employeePick(`Table ${id} · réglée ✓`, `Table ${id} · paid ✓`, `الطاولة ${id} · مدفوعة ✓`));
  return true;
}

/* « Montant reçu » : un montant en dirhams tel qu'on le tape, virgule ou
   point, deux décimales au plus. Tout le reste (« 1e3 », lettres) vaut 0 :
   le champ était un type=number qui lisait « 1e3 » comme 1 000 et ne
   laissait pas saisir 132,50. */
function svMoneyInput(text) {
  const clean = String(text == null ? '' : text).replace(/\s/g, '').replace(',', '.');
  return /^\d+(\.\d{0,2})?$/.test(clean) ? Math.round(parseFloat(clean) * 100) / 100 : 0;
}
function svMoneyText(amount) {
  const cents = Math.max(0, Math.round((Number(amount) || 0) * 100));
  return cents % 100 ? (cents / 100).toFixed(2).replace('.', ',') : String(cents / 100);
}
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

    /* Build the chosen-options array (and €) from a draft selection. */
    function optsFromSel(itemId, sel) {
      const opts = [];
      const formulaOptionIds = typeof svDishGroups === 'function' ? svDishGroups(itemId, sel) : (typeof itemOptions !== 'undefined' ? (itemOptions[itemId] || []) : []);   // packs compris (assets/serveur/packs.js)
      formulaOptionIds.forEach(g => {
        const def = optionGroups[g], s = sel[g], first = opts.length;
        if (def.kind === 'radio' && s) {
          const v = def.vals.find(v => v.n === s);
          opts.push({ group: g, label: s, price: v && v.p ? v.p : 0 });
        } else if (def.kind === 'toggle' && s === true) {
          opts.push({ group: g, label: def.name, price: 0 });
        } else if (def.kind === 'multi' && s && s.size) {
          def.vals.forEach(v => { if (s.has(v.n)) opts.push({ group: g, label: v.n, price: v.p || 0 }); });
        }
        // Le prix de l'option compte une fois par plat : son premier choix pris le porte, comme à la caisse.
        if (opts[first]) opts[first].price += +def.price || 0;
      });
      return opts;
    }

    /* Human summary shown under the order line — multis grouped under their name. */
    function optsSummary(opts) {
      if (!opts || !opts.length) return '';
      const parts = [], multiBy = {};
      opts.forEach(o => {
        const def = optionGroups[o.group];
        if (def && def.kind === 'multi') (multiBy[o.group] = multiBy[o.group] || []).push(o.label);
        else parts.push(o.label);  // radio value or toggle group-name
      });
      Object.keys(multiBy).forEach(g => parts.push(`${optionGroups[g].name}: ${multiBy[g].join(', ')}`));
      return parts.join(' · ');
    }

    /* Le prix est figé quand l'article entre dans la commande ; le serveur
       refait le calcul à l'envoi (priceOrder) et c'est lui qui fait foi. */
    function svPromoPrice(item, unit) {
      const P = window.KiwiMenuPromos;
      const hit = (P && svPromos.length) ? P.resolve(svPromos, { itemId: item.id, catId: item.cat }, unit, Date.now()) : null;
      return hit ? { price: hit.price, promo: hit.promo } : { price: unit, promo: null };
    }

    function svPromoKey(stamp) { return (stamp && window.KiwiMenuPromos) ? window.KiwiMenuPromos.stackKey(stamp) : ''; }

    function svPromoLine(l) {
      const p = l && l.promo;
      if (!p) return '';
      return `<span class="td-item-promoline">${esc(p.badge || '')} · ${esc(p.name || '')}<s>${fmtMAD(p.before * l.qty)}</s></span>`;
    }

    /* Apply a menu document directly to the screen. The network response must
       remain the source of truth even when Web Storage is unavailable (private
       browsing, an installed iOS app after eviction, or a restrictive browser
       policy). Previously svFetchCarte() wrote to localStorage and then asked
       svRebuildCarte() to read it back; a failed write silently discarded a
       perfectly valid live menu and left the Menu tab empty. */
    function svApplyCarte(d) {
      if (!d || !Array.isArray(d.items)) return false;
      const cats = Array.isArray(d.cats) ? d.cats.filter(c => c && c.id) : [];
      svCats = cats;
      const labels = { all: 'Tout' }, order = ['all'], sheetsBefore = svSheetSig();   // ce que lisent les feuilles ouvertes, avant l'échange
      /* Le routage vit sur la categorie (voir assets/menu-catalog.js). Le
         serveur lisait it.station, qui n'existe plus : sans ce report, chaque
         commande annoncait le premier poste de la liste. */
      const catStation = {};
      cats.forEach((c) => { labels[c.id] = c.name || 'Sans nom'; catStation[c.id] = { station: String(c.station || ''), also: Array.isArray(c.also) ? c.also : [] }; order.push(c.id); });
      let loose = false;
      const allRawItems = (d.items || []).concat(Array.isArray(d.formulaItems) ? d.formulaItems : []);
      const allItems = allRawItems.filter(it => it && it.id && it.name && !it.archived).map((it) => ({
        id: it.id,
        cat: (it.catId && labels[it.catId]) ? it.catId : (loose = true, '_autres'),
        subId: it.subId || null,
        subLabel: (() => { const c=cats.find(c=>c.id===it.catId), s=c&&it.subId?(c.sub||[]).find(s=>s.id===it.subId):null; return s?s.name:''; })(),
        name: it.name,
        // Traductions du patron (assets/menu-i18n.js), lues à l'affichage seulement.
        i18n: it.i18n || null,
        price: +it.price || 0,
        // Le poste de préparation, hérité de sa catégorie, pour annoncer au
        // serveur OÙ part sa commande (voir svStationNames).
        station: '', ...catStation[(it.catId && labels[it.catId]) ? it.catId : ''],
        opts: Array.isArray(it.opts) ? it.opts.slice() : [],
        packs: Array.isArray(it.packs) && !(it.formula && Array.isArray(it.formula.slots) && it.formula.slots.length) ? it.packs.map(String) : [],   // ses packs (« Brunch it »), jamais sur une formule (assets/serveur/packs.js)
        formula: it.formula || null, combo: it.combo === true, comboPeople: +it.comboPeople || 0,
        avail: it.avail !== false,
        formulaOnly: it.formulaOnly === true,
        archived: it.archived === true,
      }));
      const items = allItems.filter((it) => it.avail !== false && !it.formulaOnly && !it.archived);
      svFormulaItems = allItems;
      if (loose) { labels._autres = 'Autres'; order.push('_autres'); }
      svStations = (Array.isArray(d.stations) ? d.stations : [])
        .filter(s => s && s.id && s.name)
        .map(s => ({ id: String(s.id), name: String(s.name) }));
      /* Les options du patron remplacent celles de la démo — même forme, donc
         la feuille d'options ci-dessus fonctionne sans changer d'une ligne.
         Un groupe sans choix est écarté : le serveur ouvrirait une feuille où
         il n'y a rien à répondre et rien à valider. */
      const lib = {}, onSale = new Set(allItems.filter((it) => it.avail !== false).map((it) => String(it.id)));
      (Array.isArray(d.opts) ? d.opts : []).forEach((g) => {
        if (!g || !g.id || !g.name || !Array.isArray(g.choices) || !g.choices.length) return;
        const choices = g.choices.filter(c => c && c.name && (!c.itemId || onSale.has(String(c.itemId))));   // un choix lié à un article épuisé n'est plus proposé
        if (!choices.length) return;
        lib[String(g.id)] = {
          name: String(g.name),
          kind: g.kind === 'many' ? 'multi' : 'radio',
          required: !!g.required, price: Math.max(0, +g.price || 0), max: g.kind === 'many' ? Math.max(0, +g.max || 0) : 0,
          pack: g.pack === true, steps: Array.isArray(g.steps) ? g.steps.map(String) : [], packOf: g.packOf && g.pack !== true ? String(g.packOf) : '',   // un pack et ses étapes (assets/serveur/packs.js)
          vals: choices.map(c => ({
            n: String(c.name), p: Math.max(0, +c.price || 0), emoji: String(c.emoji || ''),
          })),
        };
      });
      optionGroups = lib;
      const attach = {};
      items.forEach((m) => {
        const ids = m.packs.length ? svPackQuestions(m, lib, null) : (m.opts || []).filter(id => !!lib[id] && !lib[id].pack && !lib[id].packOf);   // puis ses packs prêts ; une étape n'est jamais posée seule
        if (ids.length) attach[m.id] = ids;
      });
      itemOptions = attach;
      catLabels = labels; catOrder = order; menuItems = items;
      try { svPromos = window.KiwiMenuPromos ? window.KiwiMenuPromos.sanitize(d.promos, d) : []; if (window.KiwiMenuPromos && window.KiwiMenuPromos.deals) window.KiwiMenuPromos.deals.use(d); } catch (_) { svPromos = []; }   /* offres et combos : caisse/deals.js */
      /* L'index libellé → traductions : KiwiMenuI18n.t() retrouve une catégorie,
         une sous-catégorie ou une option par son libellé canonique. */
      try { if (window.KiwiMenuI18n) window.KiwiMenuI18n.index({ cats, items: allItems, opts: Array.isArray(d.opts) ? d.opts : [] }); } catch (_) {}
      if (!catLabels[activeCat]) activeCat = 'all';
      svSheetsAfterCarte(sheetsBefore);   // une feuille dont le plat a changé se ferme, les autres restent
      svWhenIdle('carte', () => { try { renderCatPills(); renderMenu(); } catch (_) {} });   // jamais sous le doigt : le plat touché serait perdu
      return true;
    }

    function svRebuildCarte() {
      if (SV_DEMO) return false;
      const slug = svSlug();
      if (!slug) return false;
      let d = null;
      try { const raw = localStorage.getItem(SV_CARTE_MIRROR + slug); d = raw ? JSON.parse(raw) : null; } catch (_) {}
      return svApplyCarte(d);
    }

    /* Où part cette commande, dit avec les mots du patron.
     *
     * Avant : « cuisine » / « bar », déduits d'une catégorie nommée `boissons`.
     * C'est une catégorie de la DÉMO. Chez un vrai café, dont les rubriques
     * s'appellent cat_1 et cat_2, le test ne tombait jamais juste et le serveur
     * lisait « · cuisine » pour une tournée de thés. Un message qui se trompe
     * sur la destination vaut moins que pas de message du tout.
     *
     * Maintenant : les postes réellement concernés, dans l'ordre du patron. Sans
     * postes déclarés (ou en démo), on ne nomme rien plutôt que d'inventer. */
    function svStationNames(order) {
      if (SV_DEMO || !svStations.length) return '';
      const seen = [];
      (order || []).forEach((l) => {
        const m = ((typeof svFormulaItems !== 'undefined' && svFormulaItems.length) ? svFormulaItems : menuItems).find(mm => mm.id === l.id) || menuItems.find(mm => mm.id === l.id);
        const want = m && m.station;
        const also = ((m && m.also) || []).map(id => svStations.find(s => s.id === id));   // une section peut partir à plusieurs postes
        [svStations.find(s => s.id === want) || svStations[0], ...also].forEach((st) => { if (st && seen.indexOf(st.name) === -1) seen.push(st.name); });
      });
      // L'ordre du patron, pas celui de la saisie.
      seen.sort((a, b) => svStations.findIndex(s => s.name === a) - svStations.findIndex(s => s.name === b));
      return seen.join(' + ').toLowerCase();
    }

    /* ── Une seule lecture de la carte à la fois, et pas deux de suite ──────
     * La carte était demandée par le sondage du service (toutes les 6 s) ET
     * par l'intervalle de 15 s ci-dessous, sans qu'aucun ne voie l'autre :
     * deux téléchargements complets qui se chevauchaient. Une lecture en vol
     * est désormais partagée, et une carte lue il y a moins de
     * SV_CARTE_FRESH_MS n'est pas relue, sauf `force` (retour sur l'app,
     * appairage). La lecture a un délai réel, et elle dit ce que la carte EST
     * pour renderMenu : pas encore lue, lue et vide, ou injoignable. */
    function svFetchCarte() {
      if (SV_DEMO) return;
      const slug = svSlug();
      if (!slug) return;
      if (svCarteFlight && svCarteFlight.slug === slug) return svCarteFlight.promise;
      /* Écran éteint : personne ne lit la carte. Le retour à l'écran relit
         tout de suite (svFetchCarteNow), inutile de réveiller la radio avant. */
      if (svCarteAt && typeof document !== 'undefined' && document.hidden) return Promise.resolve(svCarteState === 'ok');
      if (svCarteSlug === slug && Date.now() - svCarteAt < SV_CARTE_FRESH_MS) {
        return Promise.resolve(svCarteState === 'ok');
      }
      if (svCarteSlug !== slug) svCarteState = 'loading';
      const ctl = (typeof AbortController === 'function' && typeof setTimeout === 'function') ? new AbortController() : null;
      const timer = ctl ? setTimeout(() => ctl.abort(), SV_CARTE_TIMEOUT_MS) : null;
      const promise = fetch('/api/menu?merchant=' + encodeURIComponent(slug), {
        credentials: 'omit', cache: 'no-store', signal: ctl ? ctl.signal : undefined,
      })
        .then(r => (r.ok ? r.json() : null))
        .then((j) => {
          if (!j) { svCarteState = 'error'; return false; }
          const m = j.menu;
          if (!m || !Array.isArray(m.items) || !m.items.length) {
            /* `unreachable` : le serveur répond mais n'a pas pu lire sa base.
               Ce n'est pas une carte vide. */
            svCarteState = j.unreachable ? 'error' : 'empty';
            return false;
          }
          const text = JSON.stringify(m); if (text === svCarteText && svCarteState === 'ok' && menuItems.length) return true;   // la même carte qu'au dernier tour : rien à refaire ni à repeindre
          try { localStorage.setItem(SV_CARTE_MIRROR + slug, text); } catch (_) {}
          /* Paint from the response itself. The mirror is a best-effort offline
             copy, never a prerequisite for showing today's catalogue. */
          const shown = svApplyCarte(m);
          svCarteState = shown ? 'ok' : 'empty'; svCarteText = shown ? text : '';
          return shown;
        })
        .catch(() => { svCarteState = 'error'; return false; })
        .then((shown) => {
          if (timer) clearTimeout(timer);
          svCarteAt = Date.now();
          svCarteSlug = slug;
          if (svCarteFlight && svCarteFlight.promise === promise) svCarteFlight = null;
          /* Rien à montrer : l'écran doit passer de « chargement » à l'état
             réel (vide ou injoignable), pas rester sur une promesse. */
          if (!shown && !menuItems.length) { try { renderMenu(); } catch (_) {} }
          return shown;
        });
      svCarteFlight = { slug, promise };
      return promise;
    }

    /* Retour à l'écran, appairage : on veut la carte du moment, pas celle
       d'il y a dix secondes. Une lecture déjà en vol est partagée. */
    function svFetchCarteNow() { svCarteAt = 0; return svFetchCarte(); }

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

    /* ---------- Notifications tab · iOS Relative Time & Card Layout ---------- */
    function notificationRelativeTime(ts) {
      const now = Date.now();
      const time = Number(ts) || now;
      const d = new Date(time);
      const diffSec = Math.max(0, Math.floor((now - time) / 1000));
      const diffMin = Math.floor(diffSec / 60);
      const lang = employeeLanguage || 'fr';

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
      const lang = employeeLanguage || 'fr';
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
        timeEl.textContent = `${s.in} ${employeeLanguage === 'ar' ? '←' : '→'} ${s.out}`;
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

