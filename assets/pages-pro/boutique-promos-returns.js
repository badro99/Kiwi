/* Boutique promos / returns. */
(() => {
  'use strict';
  if (!window.Kiwi) return;
  const { toast, modal, drawer, handlers } = window.Kiwi;
  /* Le routeur appelle handler(élément, data-arg) ; un appel direct passe la
     valeur seule. Ces actions lisaient l'élément comme identifiant : la fiche
     affichait « [object HTMLDivElement] » et les segments ne réagissaient pas. */
  const argOf = (el, arg) => (typeof el === 'string' ? el : arg);
  const esc = (value) => String(value == null ? '' : value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  /* fr / en / ar pick for the returns page (the language helper of the inventory IIFE is not in reach here). */
  const _rL = (fr, en, ar) => { const l = window.KiwiI18n?.getLang?.(); return l === 'en' ? en : l === 'ar' ? ar : fr; };
  /* Dernière journée commerciale où un avoir reste utilisable : le serveur le
     fait expirer à la bascule (05:00) qui clôt cette journée, dont la date civile
     serait le lendemain. Même lecture que la caisse (pos-boutique et pos-maison, sales.js). */
  const creditLastDay = (until) => {
    const t = Number(until) || Date.now();
    let day = '';
    try { if (window.KiwiDayReport && window.KiwiDayReport.businessDay) day = String(window.KiwiDayReport.businessDay(t - 1)); } catch (_) {}
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
    return m ? new Date(+m[1], +m[2] - 1, +m[3], 12) : new Date(t - 5 * 3600000 - 1);
  };

  /* ═══════════════════ Inline SVG icon set ═══════════════════ */
  /* Material Symbols (Outlined, 400) recopiées depuis assets/icons/material/.
   * Forme native : viewBox 0 -960 960 960, tracé plein piloté par `color`. */
  const msym = (d, px) =>
    `<svg width="${px}" height="${px}" viewBox="0 -960 960 960" fill="currentColor"><path d="${d}"/></svg>`;
  /* redeem.svg */
  const D_REDEEM = 'M160-280v80h640v-80H160Zm0-440h88q-5-9-6.5-19t-1.5-21q0-50 35-85t85-35q30 0 55.5 15.5T460-826l20 26 20-26q18-24 44-39t56-15q50 0 85 35t35 85q0 11-1.5 21t-6.5 19h88q33 0 56.5 23.5T880-640v440q0 33-23.5 56.5T800-120H160q-33 0-56.5-23.5T80-200v-440q0-33 23.5-56.5T160-720Zm0 320h640v-240H596l84 114-64 46-136-184-136 184-64-46 82-114H160v240Zm228.5-331.5Q400-743 400-760t-11.5-28.5Q377-800 360-800t-28.5 11.5Q320-777 320-760t11.5 28.5Q343-720 360-720t28.5-11.5ZM600-720q17 0 28.5-11.5T640-760q0-17-11.5-28.5T600-800q-17 0-28.5 11.5T560-760q0 17 11.5 28.5T600-720Z';

  const SVG = {
    /* Les trois canaux de remboursement se disaient avec deux dessins pour trois
     * sens : le « $ » servait à la fois la carte et les espèces, et les chevrons
     * de code servaient le bon d'achat. Un canal, une icône — Material Symbols,
     * recopiées depuis assets/icons/material/ (nom du fichier en commentaire). */
    voucher:  msym(D_REDEEM, 18),
    voucherSm: msym(D_REDEEM, 13),  /* pied de modale : la rangée est en 13 */
    /* search.svg, download.svg */
    search:   msym('M784-120 532-372q-30 24-69 38t-83 14q-109 0-184.5-75.5T120-580q0-109 75.5-184.5T380-840q109 0 184.5 75.5T640-580q0 44-14 83t-38 69l252 252-56 56ZM380-400q75 0 127.5-52.5T560-580q0-75-52.5-127.5T380-760q-75 0-127.5 52.5T200-580q0 75 52.5 127.5T380-400Z', 16),
    download: msym('M480-320 280-520l56-58 104 104v-326h80v326l104-104 56 58-200 200ZM240-160q-33 0-56.5-23.5T160-240v-120h80v120h480v-120h80v120q0 33-23.5 56.5T720-160H240Z', 15),
    edit:      msym('M200-200h57l391-391-57-57-391 391v57Zm-80 80v-170l528-527q12-11 26.5-17t30.5-6q16 0 31 6t26 18l55 56q12 11 17.5 26t5.5 30q0 16-5.5 30.5T817-647L290-120H120Zm640-584-56-56 56 56Zm-141 85-28-29 57 57-29-28Z', 13),
    box:       msym('M200-80q-33 0-56.5-23.5T120-160v-451q-18-11-29-28.5T80-680v-120q0-33 23.5-56.5T160-880h640q33 0 56.5 23.5T880-800v120q0 23-11 40.5T840-611v451q0 33-23.5 56.5T760-80H200Zm0-520v440h560v-440H200Zm-40-80h640v-120H160v120Zm200 280h240v-80H360v80Zm120 20Z', 20),
    block:     msym('M324-111.5Q251-143 197-197t-85.5-127Q80-397 80-480t31.5-156Q143-709 197-763t127-85.5Q397-880 480-880t156 31.5Q709-817 763-763t85.5 127Q880-563 880-480t-31.5 156Q817-251 763-197t-127 85.5Q563-80 480-80t-156-31.5ZM480-160q54 0 104-17.5t92-50.5L228-676q-33 42-50.5 92T160-480q0 134 93 227t227 93Zm252-124q33-42 50.5-92T800-480q0-134-93-227t-227-93q-54 0-104 17.5T284-732l448 448ZM480-480Z', 13),
    check:     msym('M382-240 154-468l57-57 171 171 367-367 57 57-424 424Z', 13),
    x:         msym('m256-200-56-56 224-224-224-224 56-56 224 224 224-224 56 56-224 224 224 224-56 56-224-224-224 224Z', 13),
    swap:      msym('M280-160 80-360l200-200 56 57-103 103h287v80H233l103 103-56 57Zm400-240-56-57 103-103H440v-80h287L624-743l56-57 200 200-200 200Z', 13),
    /* Seul usage : la tuile « Notifier WhatsApp », à côté de card et voucher en 18.
     * Marque tierce — elle reste au trait, elle ne peut pas venir de Material. */
    wa:       '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.38 8.38 0 01-.9 3.8 8.5 8.5 0 01-7.6 4.7 8.38 8.38 0 01-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 01-.9-3.8 8.5 8.5 0 014.7-7.6 8.38 8.38 0 013.8-.9h.5a8.48 8.48 0 018 8v.5z"/></svg>',
    card:     '<svg width="18" height="18" viewBox="0 -960 960 960" fill="currentColor"><path d="M880-720v480q0 33-23.5 56.5T800-160H160q-33 0-56.5-23.5T80-240v-480q0-33 23.5-56.5T160-800h640q33 0 56.5 23.5T880-720Zm-720 80h640v-80H160v80Zm0 160v240h640v-240H160Zm0 240v-480 480Z"/></svg>',  /* credit_card.svg */
    cash:     '<svg width="18" height="18" viewBox="0 -960 960 960" fill="currentColor"><path d="M560-440q-50 0-85-35t-35-85q0-50 35-85t85-35q50 0 85 35t35 85q0 50-35 85t-85 35ZM280-320q-33 0-56.5-23.5T200-400v-320q0-33 23.5-56.5T280-800h560q33 0 56.5 23.5T920-720v320q0 33-23.5 56.5T840-320H280Zm80-80h400q0-33 23.5-56.5T840-480v-160q-33 0-56.5-23.5T760-720H360q0 33-23.5 56.5T280-640v160q33 0 56.5 23.5T360-400Zm440 240H120q-33 0-56.5-23.5T40-240v-440h80v440h680v80ZM280-400v-320 320Z"/></svg>',  /* payments.svg */
    flag:      msym('M200-120v-680h360l16 80h224v400H520l-16-80H280v280h-80Zm300-440Zm86 160h134v-240H510l-16-80H280v240h290l16 80Z', 14),
  };

  /* ═══════════════════ Number formatters ═══════════════════ */
  const fmtMAD = (n, dec = 2) => (window.KiwiNumber?.format(n, { minimumFractionDigits: dec, maximumFractionDigits: dec }) ?? n.toLocaleString(document.documentElement?.lang === 'en' ? 'en-GB' : 'fr-FR', { minimumFractionDigits: dec, maximumFractionDigits: dec }));

  /* Les promotions vivent dans assets/boutique-promos-dashboard.js (nav-promos et bpd-*).
   * La page de démonstration « Maison Mansour » qui était ici (chiffres inventés,
   * boutons qui n'écrivaient rien) est retirée : elle ne s'affichait plus, mais
   * ses neuf gestionnaires restaient livrés et répondaient « fait » sans rien faire. */

  /* ═══════════════════ NAV-RETURNS ═══════════════════════════════════════════
   * Retours & échanges. Width 980. Pending list, return-policy editor, fraud
   * watch, refund issuance row.
   * ─────────────────────────────────────────────────────────────────────────── */
  let liveReturns = [];
  /* Les lignes que la page affiche : « Exporter » écrit exactement celles-là. */
  let _rxRows = [];
  /* Retours & échanges · même grammaire que l'inventaire : la page prend la
     largeur, les chiffres en tête, puis des tableaux à lignes fines. */
  function _rxCss() {
    if (document.getElementById('rx-css')) return;
    const st = document.createElement('style');
    st.id = 'rx-css';
    st.textContent = `
      .kpg .rx-table { width: 100%; border-collapse: collapse; }
      .kpg .rx-table .rx-row[hidden] { display: none; }
      .kpg .rx-table tr[data-action] { cursor: pointer; }
      .kpg .rx-table tr[data-action]:hover td { background: color-mix(in srgb, var(--atlas) 4%, transparent); }
      .kpg .rx-note { margin: 0 0 12px; font-size: 13px; line-height: 1.5; color: var(--n-500); }
      .kpg .rx-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 16px; }
      .kpg .rx-grid > .kpg-card { margin: 0; }
      .kpg .rx-grid { margin-top: 16px; }
      .kpg .rx-grid + .kpg-card { margin-top: 16px; }
      .kpg .rx-fields { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 14px; }
      .kpg .rx-fields label { display: block; font-size: 13px; font-weight: 500; color: var(--n-600); margin-bottom: 6px; }
      .kpg .rx-fields input { width: 100%; height: 36px; padding: 0 12px; border: 1px solid var(--n-200); border-radius: 10px; background: var(--paper-soft); color: var(--ink); font: 400 14px var(--sans); }
      .kpg .rx-fields small { display: block; margin-top: 4px; font-size: 12px; color: var(--n-500); }
      .kpg .rx-rules { list-style: none; margin: 0 0 14px; padding: 0; font-size: 14px; line-height: 1.5; }
      .kpg .rx-rules li { display: flex; gap: 9px; padding: 4px 0; }
      .kpg .rx-rules li > span:first-child { flex: none; margin-top: 2px; color: var(--atlas); }
      .kpg .rx-fraud { display: flex; gap: 12px; align-items: flex-start; padding: 12px 0; border-top: 1px solid var(--n-100); }
      .kpg .kb.rx-danger { color: color-mix(in srgb, var(--danger) 65%, var(--ink)); }
      .kpg .rx-fraud .ico { flex: none; width: 36px; height: 36px; border-radius: 50%; display: grid; place-items: center; background: color-mix(in srgb, var(--danger) 12%, transparent); color: var(--danger); }
      .kpg .rx-fraud .tx { flex: 1; min-width: 0; font-size: 13px; color: var(--n-500); line-height: 1.45; }
      .kpg .rx-fraud .tx b { display: block; font-size: 14px; font-weight: 500; color: var(--ink); }
      .kpg .rx-channels { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 16px; }
      .kpg .rx-channels > .kpg-card { display: flex; flex-direction: column; align-items: center; gap: 8px; margin: 0; padding: 16px; font: inherit; text-align: center; cursor: pointer; }
      .kpg .rx-channels > .kpg-card:hover { border-color: var(--atlas); }
      .kpg .rx-channels b { display: block; font-size: 14px; font-weight: 500; }
      .kpg .rx-channels small { display: block; margin-top: 2px; font-size: 12px; color: var(--n-500); }
      .kpg .rx-table small { font-size: 13px; color: var(--n-500); }
      @media (min-width: 641px) {
        .kpg .rx-table th { padding: 0 10px 10px; font-size: 13px; font-weight: 500; text-align: start; color: var(--n-500); border-bottom: 1px solid var(--n-200); }
        .kpg .rx-table td { padding: 12px 10px; font-size: 14px; vertical-align: middle; border-bottom: 1px solid var(--n-100); }
        .kpg .rx-table tr:last-child td { border-bottom: 0; }
        .kpg .rx-table td.rx-state { text-align: end; white-space: nowrap; }
        .kpg .rx-table td.rx-state > * { vertical-align: middle; margin-inline-start: 6px; }
        .kpg .rx-table td.k { font-weight: 600; white-space: nowrap; text-align: end; }
        .kpg .rx-table th.k, .kpg .rx-table th.rx-state { text-align: end; }
        .kpg .rx-table td:first-child b, .kpg .rx-table td b { display: block; font-weight: 500; }
        .kpg .rx-table td small { display: block; margin-top: 2px; }
        .kpg .rx-table th:first-child, .kpg .rx-table td:first-child { padding-inline-start: 0; }
        .kpg .rx-table th:last-child, .kpg .rx-table td:last-child { padding-inline-end: 0; }
      }
      @media (max-width: 640px) { .kpg table.rx-table td.rx-name { order: 1; flex: 1 1 50%; flex-direction: column; align-items: flex-start; font-size: 14px; font-weight: 500; color: var(--ink); } .kpg table.rx-table td.rx-date { order: 4; font-size: 13px; font-weight: 400; color: var(--n-500); } .kpg table.rx-table td.rx-date b { display: inline; font-weight: 400; } .kpg .rx-fields { grid-template-columns: 1fr; } .kpg .rx-table td.rx-state { gap: 6px; } }
    `;
    document.head.appendChild(st);
  }
  let liveReturnsCloud = null;
  let liveReturnsCache = [];
  let returnsState = '', returnsLoading = false, returnsServer = false;
  let liveReturnsSlug = '';
  let liveCredits = [];
  let liveCreditsLoadedSlug = '';
  let liveCreditsOwnerSlug = '';   // le commerce à qui appartient la liste en mémoire
  let liveCreditsLoading = false;
  let liveCreditsTimer = null;
  let liveCreditsChanged = false, liveCreditsShown = false;   // re-render only on a real change
  function realReturnsStore() {
    try { return !!window.KiwiEnv?.isReal?.() || !!window.KiwiVenue?.isCustom?.(); } catch (_) { return false; }
  }
  function bindLiveReturns() {
    if (!realReturnsStore() || !window.KiwiCloudDoc) return;
    const slug = window.KiwiCloudDoc.currentSlug();
    if (slug !== liveReturnsSlug) {
      liveReturnsSlug = slug; liveReturns = []; liveReturnsCache = []; returnsState = ''; returnsServer = false;
      try {
        const cache = JSON.parse(localStorage.getItem('kiwi:bqReturns') || 'null');
        if (cache?.m === slug && Array.isArray(cache.list)) liveReturns = liveReturnsCache = cache.list.slice(0, 500);
      } catch (_) {}
    }
    if (!liveReturnsCloud) {
      liveReturnsCloud = window.KiwiCloudDoc.attach({
        feature: 'returns', slug: () => window.KiwiCloudDoc.currentSlug(),
        read: () => ({ list: liveReturnsCache }),
        write: (doc) => {
          const before = JSON.stringify(liveReturnsCache);
          liveReturnsCache = Array.isArray(doc && doc.list) ? doc.list.slice(0, 500) : [];
          if (!returnsServer) liveReturns = liveReturnsCache;
          /* Le journal de la caisse complète le registre serveur (articles,
             cliente, échanges) : un retour fait pendant que la page est ouverte
             doit s'y voir. On ne repeint que si quelque chose a changé. */
          if (JSON.stringify(liveReturnsCache) !== before && onReturns()) handlers['nav-returns']();
        },
        isEmpty: (doc) => !doc || !Array.isArray(doc.list) || !doc.list.length,
      });
    }
    liveReturnsCloud.bind();
    loadReturnsLedger(slug, !!rxView?.takeRefresh?.());
  }
  /* À l'écran, pas seulement dans le DOM : une relecture ne ramène pas sur les retours. */
  const onReturns = () => window.Kiwi.activePage === 'returns' && !!document.querySelector('[data-live-returns]');
  let ledgerChanged = false, ledgerPeriod = '';
  const loadReturnsLedger = async (slug, again) => {
    const period = rxView?.selectedPeriod() || null, periodKey = JSON.stringify(period);
    if (!slug || returnsLoading || (returnsState && !again && ledgerPeriod === periodKey)) return;
    ledgerPeriod = periodKey;
    returnsLoading = true;
    try {
      /* Même lecture que la tuile « Taux retour » de l'accueil (returns-ledger.js). */
      const ledger = await import('../returns-ledger.js');
      const list = await ledger.readReturnsLedger(slug, period);
      if (slug !== liveReturnsSlug) return;
      ledgerChanged = !returnsServer || JSON.stringify(list) !== JSON.stringify(liveReturns);
      liveReturns = list;
      returnsServer = true;
      returnsState = 'ready';
    } catch (_) { if (slug === liveReturnsSlug) { ledgerChanged = returnsState !== 'failed'; returnsState = 'failed'; } }
    finally {
      returnsLoading = false;
      if (periodKey !== JSON.stringify(rxView?.selectedPeriod() || null)) { loadReturnsLedger(liveReturnsSlug, true); return; }
      /* Relu toutes les 30 s avec les avoirs : une relecture identique ne
         reconstruit pas la page sous le doigt du commerçant. */
      if (ledgerChanged && onReturns()) handlers['nav-returns']();
      ledgerChanged = false;
    }
  }

  function loadLiveCredits() {
    if (!realReturnsStore() || typeof fetch !== 'function') return;
    const currentSlug = () => window.KiwiCloudDoc?.currentSlug?.() || window.KiwiVenue?.getCurrentVenueData?.()?.slug || '';
    const slug = currentSlug();
    /* Le registre affiché est celui du commerce chargé en dernier : changer de
       boutique le vide tout de suite (les avoirs d'une autre ne s'affichent pas
       le temps de la réponse), et une réponse qui arrive après un nouveau
       changement est jetée. */
    if (liveCreditsOwnerSlug !== slug) { liveCredits = []; liveCreditsLoadedSlug = ''; liveCreditsShown = false; }
    liveCreditsOwnerSlug = slug;
    if (liveCreditsLoading) return;
    if (!slug || liveCreditsLoadedSlug === slug) return;
    liveCreditsLoading = true;
    import('../request-deadline.mjs').catch(() => _rBoundedFallback()).then(m => m.deadlineFetch('/api/store-credits?merchant=' + encodeURIComponent(slug), { headers: { Accept: 'application/json' } }))
      .then((response) => { if (!response?.ok) throw new Error('credits-http'); return response.json(); })
      .then((data) => {
        if (currentSlug() !== slug) return;
        if (!data || !Array.isArray(data.credits)) throw new Error('credits-shape');
        /* Une relecture qui ne change rien ne reconstruit pas la page sous le
           doigt du commerçant (un rendu pendant un clic l'avale). */
        const before = JSON.stringify(liveCredits), first = liveCreditsLoadedSlug !== slug && !liveCreditsShown;
        liveCredits = data.credits;
        liveCreditsLoadedSlug = slug;
        liveCreditsChanged = first || JSON.stringify(liveCredits) !== before;
        liveCreditsShown = true;
      }).catch(() => { if (currentSlug() === slug) toast(_rL('Avoirs indisponibles. Réessayez dans quelques instants.', 'Credits unavailable. Try again shortly.', 'الأرصدة غير متاحة. أعد المحاولة بعد قليل.'), { type: 'warn' }); }).finally(() => {
        liveCreditsLoading = false;
        clearTimeout(liveCreditsTimer);
        liveCreditsTimer = setTimeout(() => {
          liveCreditsLoadedSlug = '';
          if (onReturns()) {
            loadLiveCredits();
            if (liveReturnsSlug && returnsState === 'ready') loadReturnsLedger(liveReturnsSlug, true);
          }
        }, 30000);
        if (liveCreditsChanged && liveCreditsLoadedSlug === slug && onReturns()) handlers['nav-returns']();
        liveCreditsChanged = false;
      });
  }
  /* r22 · returns#A0/B0 · le module de délai qui ne se charge pas ne rend plus
     un fetch nu (qui pouvait attendre toujours) : le repli garde la même
     échéance de 12 s, lecture du corps comprise. */
  const _rBoundedFallback = () => ({ deadlineFetch: (u, o) => {
    const c = new AbortController(), tm = setTimeout(() => c.abort(), 12000);
    return fetch(u, { ...(o || {}), signal: c.signal }).then((r) => {
      const read = r.json.bind(r);
      r.json = () => Promise.race([read(), new Promise((_, no) => c.signal.addEventListener('abort', () => no(new Error('request-timeout'))))]).finally(() => clearTimeout(tm));
      return r;
    }, (e) => { clearTimeout(tm); throw e; });
  } });
  async function mutateLiveCredit(payload) {
    const slug = window.KiwiCloudDoc?.currentSlug?.() || window.KiwiVenue?.getCurrentVenueData?.()?.slug || '';
    const response = await (await import('../request-deadline.mjs').catch(() => _rBoundedFallback())).deadlineFetch('/api/store-credits', {
      method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ ...payload, merchant: slug }),
    });
    let data = null; try { data = await response.json(); } catch (_) {}
    if (!response.ok || !data || data.error) throw new Error((data && data.error) || `http-${response.status}`);
    // Paint the server-confirmed value immediately. The reconciliation fetch
    // can overlap an earlier cloud-document refresh; relying on that fetch
    // alone occasionally left the register showing the old balance even
    // though the correction had been accepted and journaled.
    if (data.credit && data.credit.code) {
      const index = liveCredits.findIndex((credit) => credit && credit.code === data.credit.code);
      if (index >= 0) liveCredits[index] = data.credit;
      else liveCredits.unshift(data.credit);
    }
    liveCreditsLoadedSlug = '';
    loadLiveCredits();
    if (onReturns()) handlers['nav-returns']();
    return data;
  }
  handlers['credit-adjust'] = (el) => {
    const code = el.dataset.code || '';
    const m = modal({
      tag: _rL('AUTORISATION PROPRIÉTAIRE', 'OWNER AUTHORISATION', 'تفويض المالك'), title: _rL(`Corriger ${code}`, `Correct ${code}`, `تصحيح ${code}`),
      desc: _rL('La correction est ajoutée au journal permanent avec votre motif.', 'The correction is added to the permanent log with your reason.', 'يُضاف التصحيح إلى السجل الدائم مع سببك.'), width: 500,
      body: `<div class="kf-group"><label class="kf-label">${_rL('Variation du solde (MAD)', 'Balance change (MAD)', 'تغيّر الرصيد (MAD)')}</label><input class="kf-input" type="number" step="0.01" data-credit-delta placeholder="${_rL('Ex. -50 ou 50', 'E.g. -50 or 50', 'مثال: -50 أو 50')}" /></div><div class="kf-group"><label class="kf-label">${_rL('Motif obligatoire', 'Reason (required)', 'السبب (إلزامي)')}</label><input class="kf-input" maxlength="500" data-credit-reason placeholder="${_rL('Pourquoi ce solde doit être corrigé', 'Why this balance needs correcting', 'سبب تصحيح هذا الرصيد')}" /></div>`,
      foot: `<button class="kb ghost" data-cancel>${_rL('Annuler', 'Cancel', 'إلغاء')}</button><button data-activation=write class="kb atlas" data-action="credit-adjust-confirm" data-code="${esc(code)}">${_rL('Confirmer la correction', 'Confirm correction', 'تأكيد التصحيح')}</button>`,
    });
    m.el.querySelector('[data-cancel]')?.addEventListener('click', () => m.el.querySelector('.kiwi-modal-close')?.click());
  };
  handlers['credit-adjust-confirm'] = async (el) => {
    const root = el.closest('.kiwi-backdrop') || document;
    const delta = Number(root.querySelector('[data-credit-delta]')?.value || 0);
    const reason = String(root.querySelector('[data-credit-reason]')?.value || '').trim();
    if (!delta || !reason) { toast(_rL('Montant et motif obligatoires', 'Amount and reason are required', 'المبلغ والسبب إلزاميان'), { type: 'warning' }); return; }
    el.disabled = true;
    try {
      await mutateLiveCredit({ action: 'adjust', id: `credit-adjust-${Date.now().toString(36)}`, code: el.dataset.code, deltaCents: Math.round(delta * 100), reason });
      root.querySelector('.kiwi-modal-close')?.click(); toast(_rL('Solde corrigé et journalisé', 'Balance corrected and logged', 'تم تصحيح الرصيد وتسجيله'), { type: 'success' });
    } catch (error) { el.disabled = false; toast(_rL('Correction refusée', 'Correction refused', 'تم رفض التصحيح'), { type: 'error', desc: error.message === 'manager-required' ? _rL('Compte propriétaire ou responsable requis.', 'Owner or manager account required.', 'يلزم حساب المالك أو المسؤول.') : _rL('Vérifiez le solde et réessayez.', 'Check the balance and try again.', 'تحقق من الرصيد وأعد المحاولة.') }); }
  };
  handlers['credit-cancel'] = async (el) => {
    const code = el.dataset.code || '';
    const credit = liveCredits.find(item => item.code === code);
    if (!credit) return;
    const { confirmCreditCancellation } = await import('../credit-cancel-dialog.js');
    if (!await confirmCreditCancellation({ modal, credit, code, esc, fmtMAD, translate: _rL })) return;
    el.disabled = true;
    try {
      await mutateLiveCredit({ action: 'cancel', id: `credit-cancel-${Date.now().toString(36)}`, code, reason: 'Annulation depuis le registre propriétaire' });
      toast(_rL('Avoir annulé', 'Store credit cancelled', 'تم إلغاء رصيد المتجر'), { type: 'success' });
    } catch (error) { el.disabled = false; toast(_rL('Annulation refusée', 'Cancellation refused', 'تم رفض الإلغاء'), { type: 'error', desc: error.message === 'manager-required' ? _rL('Compte propriétaire ou responsable requis.', 'Owner or manager account required.', 'يلزم حساب المالك أو المسؤول.') : _rL('Cet avoir ne peut plus être annulé.', 'This store credit can no longer be cancelled.', 'لم يعد بالإمكان إلغاء رصيد المتجر هذا.') }); }
  };
  let rxView = null;
  handlers['nav-returns'] = () => {
    const real = realReturnsStore();
    if (real && !rxView) { const from = window.Kiwi.activePage; import('../returns-ledger.js').then((m) => { rxView = m; m.watchPeriod(() => onReturns() && handlers['nav-returns']()); if (window.Kiwi.activePage === from) handlers['nav-returns'](); }, (e) => console.warn('[retours] module indisponible, nouvel essai à la prochaine ouverture', e)); return; }
    bindLiveReturns();
    loadLiveCredits();
    /* Le registre serveur ne connaît que le montant, le motif et le ticket :
       sans le journal de la caisse, chaque ligne disait « 1 × Retour » pour une
       « Cliente de passage », et un échange (qui ne passe pas par le registre)
       n'apparaissait jamais. On rapproche chaque ligne serveur de l'écriture de
       la caisse au même ticket et au même montant, et on ajoute les échanges. */
    const shownReturns = () => {
      if (!returnsServer) return liveReturns;
      const local = Array.isArray(liveReturnsCache) ? liveReturnsCache : [];
      const cents = (v) => Math.round((Number(v) || 0) * 100);
      const used = new Set();
      const out = liveReturns.map((row) => {
        if (!row || (Array.isArray(row.items) && row.items.length && row.client)) return row;
        const k = local.findIndex((l, i) => !used.has(i) && l && l.kind !== 'echange'
          && String(l.saleRef || '') === String(row.saleRef || '') && cents(l.amount) === cents(row.amount));
        if (k < 0) return row;
        used.add(k);
        const l = local[k];
        return Object.assign({}, row, {
          items: Array.isArray(row.items) && row.items.length ? row.items : l.items,
          client: row.client || l.client, reason: row.reason || l.reason, actor: row.actor || l.actor,
        });
      });
      local.forEach((l) => { if (l && l.kind === 'echange') out.push(l); });
      return out;
    };
    /* Période du sélecteur, ticket d'origine, montant crédité : returns-ledger.js. */
    const pending = real ? rxView.returnRows(shownReturns(), _rL) : demoRets;

    const flagged = real ? [] : [
      { name: 'Diana K. (US)',  reason: _rL('4 retours en 28 j · 2 sur articles soldés', '4 returns in 28 days · 2 on sale items', '4 مرتجعات في 28 يومًا · 2 منها على أصناف مخفّضة'), amt: '4 280 MAD', risk: _rL('Élevé', 'High', 'مرتفعة') },
      { name: 'Sofia A. (FR)',  reason: _rL('3 retours en 30 j · après des publications Instagram', '3 returns in 30 days · after Instagram posts', '3 مرتجعات في 30 يومًا · بعد منشورات إنستغرام'), amt: '2 940 MAD', risk: _rL('Modéré', 'Moderate', 'متوسطة') },
    ];
    const creditRows = real ? liveCredits : [];

    _rxCss();
    _rxRows = pending;
    const sumAmt = pending.reduce((t, r) => t + (Number(r.amt) || 0), 0), nItems = pending.reduce((t, r) => t + (Number(r.qty) || 1), 0);
    const nExch = pending.filter((r) => r.kind === 'echange' || r.status === 'neutral').length;
    const activeCredits = creditRows.filter((c) => c.status === 'active');
    const creditBalance = activeCredits.reduce((t, c) => t + (Number(c.balanceCents) || 0), 0) / 100;
    const nPend = pending.filter((r) => r.status === 'pend').length;
    const _nn = { retour: ['retour', 'return', 'مرتجع', 'مرتجعات'], echange: ['échange', 'exchange', 'استبدال', 'عمليات استبدال'], bon: ['bon', 'voucher', 'قسيمة', 'قسائم'], demande: ['demande', 'request', 'طلب', 'طلبات'] };
    const plural = (n, k) => { const w = _nn[k]; const l = window.KiwiI18n?.getLang?.(); return l === 'en' ? `${n} ${w[1]}${n === 1 ? '' : 's'}` : l === 'ar' ? `${n} ${n === 1 ? w[2] : w[3]}` : `${n} ${n > 1 ? w[0] + 's' : w[0]}`; };
    const statusChip = (r) => {
      if (real && r.kind === 'refund') return `<span class="kpg-badge good">${_rL('Remboursé', 'Refunded', 'تم الاسترجاع')}</span>`;
      if (real && _rL('fr', 'en', 'ar') !== 'fr') return r.kind === 'echange' ? `<span class="kpg-badge neutral">${_rL('', 'Exchanged', 'تم الاستبدال')}</span>` : `<span class="kpg-badge good">${_rL('', 'Returned', 'تم الإرجاع')}</span>`;
      if (real) return r.kind === 'echange' ? '<span class="kpg-badge neutral">Échangé</span>' : '<span class="kpg-badge good">Retourné</span>';
      return r.status === 'pend' ? `<span class="kpg-badge warn">${_rL('En attente', 'Pending', 'قيد الانتظار')}</span>` : r.status === 'ok' ? `<span class="kpg-badge good">${_rL('Approuvé', 'Approved', 'تمت الموافقة')}</span>`
        : r.status === 'ref' ? `<span class="kpg-badge bad">${_rL('Refusé', 'Refused', 'مرفوض')}</span>` : `<span class="kpg-badge neutral">${_rL('Échangé', 'Exchanged', 'تم الاستبدال')}</span>`;
    };
    /* Un retour de 14,50 MAD s'affichait « 15 » (0 décimale) : entiers sans
       décimales, sinon deux. */
    const fmtAmt = (n) => fmtMAD(n, Math.round(Number(n || 0) * 100) % 100 === 0 ? 0 : 2);
    const retRow = (r) => `
      <tr class="rx-row" data-ret-row data-ret-search="${esc([real ? r.ticket : r.id, r.name, r.reason, r.client, r.actor].join(' ').toLowerCase())}" ${real ? '' : `data-action="ret-detail" data-arg="${esc(r.id)}"`}>
        <td class="rx-date"><b>${esc(r.d)}</b><small${real ? '' : ` title="${esc(r.id)}"`}>${esc(real ? r.ticket : r.id)}</small></td>
        <td class="rx-name"><b>${esc(r.name)}</b><small>${esc(r.reason)}</small></td>
        <td>${esc(r.client)}${real ? `<small>${esc(r.actor)}</small>` : ''}</td>
        <td class="k" data-l="${_rL('Montant', 'Amount', 'المبلغ')}">${fmtAmt(r.amt)} MAD</td>
        <td class="rx-state">${statusChip(r)}${r.status === 'pend' ? `
          <button class="kb-icon sm" data-action="ret-approve" data-arg="${esc(r.id)}" data-bubble="stop" title="${_rL('Approuver', 'Approve', 'موافقة')}" aria-label="${_rL('Approuver', 'Approve', 'موافقة')}">${SVG.check}</button>
          <button class="kb-icon sm" data-action="ret-refuse" data-arg="${esc(r.id)}" data-bubble="stop" title="${_rL('Refuser', 'Refuse', 'رفض')}" aria-label="${_rL('Refuser', 'Refuse', 'رفض')}">${SVG.x}</button>
          <button class="kb-icon sm" data-action="ret-exchange" data-arg="${esc(r.id)}" data-bubble="stop" title="${_rL('Échanger', 'Exchange', 'استبدال')}" aria-label="${_rL('Échanger', 'Exchange', 'استبدال')}">${SVG.swap}</button>` : ''}</td>
      </tr>`;
    const creditRow = (credit) => {
      const issued = (credit.events || []).find((event) => event.action === 'issue') || {};
      const products = Array.isArray(issued.lines) && issued.lines.length
        ? issued.lines.map((line) => `${line.qty || 1}× ${line.name || _rL('Article', 'Item', 'منتج')}`).join(' · ') : (credit.reason || _rL('Retour', 'Return', 'مرتجع'));
      const search = [credit.code, credit.customerName, credit.originalRef, credit.originalSaleId, products].join(' ').toLowerCase();
      const tag = credit.status === 'active' ? `<span class="kpg-badge good">${_rL('Actif', 'Active', 'نشط')}</span>` : credit.status === 'consumed' ? `<span class="kpg-badge neutral">${_rL('Utilisé', 'Used', 'مستخدم')}</span>`
        : credit.status === 'cancelled' ? `<span class="kpg-badge bad">${_rL('Annulé', 'Cancelled', 'ملغى')}</span>` : `<span class="kpg-badge neutral">${esc(credit.status)}</span>`;
      return `<tr class="rx-row rx-credit" data-credit-row data-credit-search="${esc(search)}">
        <td data-l="${_rL('Client', 'Customer', 'الزبون')}"><b>${esc(credit.customerName || _rL('Porteur du bon', 'Voucher holder', 'حامل القسيمة'))}</b><small>${_rL('Vente', 'Sale', 'عملية البيع')} ${esc(credit.originalRef || credit.originalSaleId || '·')} · ${esc(products)}</small></td>
        <td class="k" data-l="${_rL('Solde', 'Balance', 'الرصيد')}">${fmtMAD(Number(credit.balanceCents || 0) / 100, 2)} MAD<small>${_rL('sur', 'of', 'من')} ${fmtMAD(Number(credit.amountCents || 0) / 100, 2)}</small></td>
        <td data-l="${_rL('Bon', 'Voucher', 'القسيمة')}"><b>${esc(credit.code)}</b><small>${new Date(Number(credit.createdAt) || Date.now()).toLocaleDateString(_rL('fr-FR', 'en-GB', 'ar-MA-u-nu-latn'))}</small></td>
        <td data-l="${_rL('Émis par', 'Issued by', 'صادرة عن')}">${esc(issued.actor || credit.issuedBy || _rL('Caisse', 'Till', 'الصندوق'))}<small>${_rL('expire le', 'expires', 'تنتهي في')} ${creditLastDay(credit.expiresAt).toLocaleDateString(_rL('fr-FR', 'en-GB', 'ar-MA-u-nu-latn'))}</small></td>
        <td class="rx-state">${tag}
          ${credit.status !== 'cancelled' ? `<button data-activation=write class="kb sm" data-action="credit-adjust" data-code="${esc(credit.code)}">${_rL('Corriger', 'Correct', 'تصحيح')}</button>` : ''}
          ${credit.status === 'active' ? `<button data-activation=write class="kb sm rx-danger" data-action="credit-cancel" data-code="${esc(credit.code)}">${_rL('Annuler', 'Cancel', 'إلغاء')}</button>` : ''}</td>
      </tr>`;
    };

    window.Kiwi.appPage('returns', {
      title: _rL('Retours & échanges', 'Returns & exchanges', 'المرتجعات والاستبدال'),
      subtitle: real ? `${(window.KiwiVenue?.getCurrentVenueData?.() || {}).fullDisplay || _rL('Boutique', 'Shop', 'المتجر')} · ${rxView.periodLabel(_rL)} · ${_rL('enregistrés depuis la caisse', 'recorded from the till', 'مسجّلة من الصندوق')}` : _rL('Maison Mansour · Gueliz', 'Maison Mansour · Gueliz', 'Maison Mansour · غيليز'),
      actions: `${real ? `<button class="kb" data-action="returns-refresh" title="${_rL('Un retour fait sur une autre caisse peut ne pas encore y figurer', 'A return made on another till may not appear yet', 'قد لا يظهر مرتجع تم في صندوق آخر بعد')}">${_rL('Actualiser', 'Refresh', 'تحديث')} · ${rxView.ledgerAgeLabel(_rL)}</button>` : ''}${pending.length ? `<button data-activation=money class="kb" data-action="ret-export">${SVG.download || ''}${_rL('Exporter', 'Export', 'تصدير')}</button>` : ''}${real ? '' : `<button class="kb" data-action="ret-policy-jump">${SVG.edit}${_rL('Politique', 'Policy', 'السياسة')}</button>`}`,
      body: `<div class="kx-kpi-strip" data-zone="figures">
          ${real ? `
          <div class="kx-kpi"><div class="l">${_rL('Articles retournés', 'Items returned', 'المنتجات المرتجعة')}</div><div class="v">${nItems}</div><div class="d">${plural(pending.length - nExch, 'retour')} · ${plural(nExch, 'echange')}</div></div>
          <div class="kx-kpi"><div class="l">${_rL('Montant retourné', 'Amount returned', 'المبلغ المرتجع')}</div><div class="v">${fmtAmt(sumAmt)}<span class="u">MAD</span></div><div class="d">${_rL('Valeur des articles rendus', 'Value of items handed back', 'قيمة المنتجات المُعادة')}</div></div>
          <div class="kx-kpi"><div class="l">${_rL('Avoirs actifs', 'Active store credits', 'أرصدة المتجر النشطة')}</div><div class="v">${activeCredits.length}</div><div class="d">${plural(creditRows.length, 'bon')} ${_rL('émis au total', 'issued in total', 'صادرة في المجموع')}</div></div>
          <div class="kx-kpi"><div class="l">${_rL('Solde des avoirs', 'Store credit balance', 'رصيد المتجر')}</div><div class="v">${fmtAmt(creditBalance)}<span class="u">MAD</span></div><div class="d">${_rL('Encore utilisable en caisse', 'Still usable at the till', 'لا يزال قابلًا للاستخدام في الصندوق')}</div></div>` : `
          <div class="kx-kpi warn"><div class="l">${_rL('En attente', 'Pending', 'قيد الانتظار')}</div><div class="v">${nPend}</div><div class="d">${_rL('Fenêtre de retour 14 jours', '14-day return window', 'مهلة الإرجاع 14 يومًا')}</div></div>
          <div class="kx-kpi"><div class="l">${_rL('Montant concerné', 'Amount concerned', 'المبلغ المعني')}</div><div class="v">${fmtAmt(sumAmt)}<span class="u">MAD</span></div><div class="d">${plural(pending.length, 'demande')}</div></div>
          <div class="kx-kpi"><div class="l">${_rL('Taux de retour 30 j', '30-day return rate', 'معدل الإرجاع خلال 30 يومًا')}</div><div class="v">${_rL('4,8 %', '4.8%', '4,8 %')}</div><div class="d">${_rL('Taux d\'échange', 'Exchange rate', 'معدل الاستبدال')} ${_rL('12,1 %', '12.1%', '12,1 %')}</div></div>
          <div class="kx-kpi"><div class="l">${_rL('Clients signalés', 'Flagged customers', 'زبائن مُبلَّغ عنهم')}</div><div class="v">${flagged.length}</div><div class="d">${_rL('3 retours ou plus en 30 jours', '3 or more returns in 30 days', '3 مرتجعات أو أكثر خلال 30 يومًا')}</div></div>`}
        </div>

        <div data-zone="content" data-live-returns>
        <section class="kpg-card">
          <header class="kpg-card-head"><h2>${real ? _rL('Articles retournés', 'Items returned', 'المنتجات المرتجعة') : _rL('Demandes de retour', 'Return requests', 'طلبات الإرجاع')}</h2></header><p class="rx-note">${real ? _rL('Article, motif, client et employé, tels qu’enregistrés à la caisse.', 'Item, reason, customer and employee, as recorded at the till.', 'المنتج والسبب والزبون والموظف كما سُجّلت في الصندوق.') : _rL('Approuvez, refusez ou échangez. Touchez une ligne pour l’historique client.', 'Approve, refuse or exchange. Tap a row for the customer history.', 'وافق أو ارفض أو استبدل. المس سطرًا لعرض سجل الزبون.')}</p>
          ${pending.length ? '<div class="kpg-toolbar">' + '<label class="kpg-search">' + SVG.search + '<input id="ret-search" placeholder="' + _rL('Article, client, motif…', 'Item, customer, reason…', 'المنتج أو الزبون أو السبب…') + '" aria-label="' + _rL('Rechercher un retour', 'Search returns', 'البحث في المرتجعات') + '" /></label></div>' : ''}
${real && returnsState === 'ready' && liveReturns.truncated ? `<p role="status" class="rx-note" data-returns-truncated>${_rL('Seuls les 5 000 retours les plus récents sont affichés. Choisissez une période plus courte pour voir les plus anciens.', 'Only the 5,000 most recent returns are shown. Pick a shorter period to see older ones.', 'تظهر هنا أحدث 5 000 مرتجع فقط. اختر فترة أقصر لترى المرتجعات الأقدم.')}</p>` : ''}
          ${real && returnsState !== 'ready' ? `<p role="status" class="rx-note">${returnsState === 'failed' ? _rL('Historique serveur indisponible. Cache local uniquement, historique incomplet.', 'Server history unavailable. Local cache only, history is incomplete.', 'سجل الخادم غير متاح. ذاكرة محلية فقط، السجل غير مكتمل.') : _rL('Chargement de l’historique serveur…', 'Loading server history…', 'جارٍ تحميل سجل الخادم…')}</p>` : ''}
          ${pending.length ? `<table class="kpg-rows rx-table"><thead><tr><th>${_rL('Date', 'Date', 'التاريخ')}</th><th>${_rL('Article', 'Item', 'المنتج')}</th><th>${_rL('Client', 'Customer', 'الزبون')}</th><th class="k">${_rL('Montant', 'Amount', 'المبلغ')}</th><th class="rx-state">${_rL('Statut', 'Status', 'الحالة')}</th></tr></thead><tbody>
            ${pending.map(retRow).join('')}
          </tbody></table>` : `<div class="rx-note">${_rL('Aucun retour enregistré pour cette boutique. Les retours faits à la caisse apparaissent ici.', 'No returns recorded for this shop. Returns made at the till appear here.', 'لا توجد مرتجعات مسجّلة لهذا المتجر. تظهر هنا المرتجعات التي تتم في الصندوق.')}</div>`}
        </section>

        ${real ? `<section class="kpg-card" data-credit-register>
          <header class="kpg-card-head"><h2>${_rL('Registre des avoirs', 'Store credit register', 'سجل أرصدة المتجر')}</h2></header><p class="rx-note">${_rL('Émission, utilisation, solde, échéance et employé, conservés dans le registre serveur.', 'Issue, use, balance, expiry and employee, kept in the server register.', 'الإصدار والاستخدام والرصيد وتاريخ الانتهاء والموظف، محفوظة في سجل الخادم.')}</p>
          ${creditRows.length ? '<div class="kpg-toolbar"><label class="kpg-search">' + SVG.search + '<input id="ret-credit-search" placeholder="' + _rL('Code, client ou vente d’origine…', 'Code, customer or original sale…', 'الرمز أو الزبون أو عملية البيع الأصلية…') + '" aria-label="' + _rL('Rechercher un avoir', 'Search store credits', 'البحث في أرصدة المتجر') + '" /></label></div>' : ''}

          <div id="ret-credit-rows" class="rx-credit-rows">
            ${creditRows.length ? `<table class="kpg-rows rx-table"><thead><tr><th>${_rL('Client', 'Customer', 'الزبون')}</th><th class="k">${_rL('Solde', 'Balance', 'الرصيد')}</th><th>${_rL('Bon', 'Voucher', 'القسيمة')}</th><th>${_rL('Émis par', 'Issued by', 'صادرة عن')}</th><th class="rx-state">${_rL('Statut', 'Status', 'الحالة')}</th></tr></thead><tbody>${creditRows.map(creditRow).join('')}</tbody></table>`
              : `<div class="rx-note">${liveCreditsLoading ? _rL('Chargement du registre…', 'Loading the register…', 'جارٍ تحميل السجل…') : _rL('Aucun avoir émis pour cette boutique.', 'No store credit issued for this shop.', 'لم يُصدر أي رصيد متجر لهذا المتجر.')}</div>`}
          </div>
        </section>` : ''}

        ${real ? '<div data-ret-policy-real></div>' : `
        <div class="rx-grid">
          <section class="kpg-card">
            <header class="kpg-card-head"><h2>${_rL('Politique de retour', 'Return policy', 'سياسة الإرجاع')}</h2><span>${_rL('Modifiable', 'Editable', 'قابلة للتعديل')}</span></header>
            <p class="rx-note">${_rL('Affichée sur le ticket et la fiche produit. Toute modification s\'applique aux nouvelles ventes uniquement.', 'Shown on the receipt and the product page. Any change applies to new sales only.', 'تظهر على الإيصال وصفحة المنتج. يسري أي تعديل على المبيعات الجديدة فقط.')}</p>
            <div class="rx-fields" id="retPolicy">
              <div><label for="ret-win">${_rL('Fenêtre de retour', 'Return window', 'مهلة الإرجاع')}</label><input id="ret-win" type="number" value="14" min="0" max="90" step="1"/><small>${_rL('jours après l\'achat', 'days after purchase', 'أيام بعد الشراء')}</small></div>
              <div><label for="ret-fee">${_rL('Frais de remise en stock', 'Restocking fee', 'رسوم إعادة التخزين')}</label><input id="ret-fee" type="number" value="0" min="0" max="50" step="1"/><small>${_rL('pourcentage retenu', 'percentage withheld', 'النسبة المقتطعة')}</small></div>
            </div>
            <p class="rx-note"><b>${_rL('Règles de condition', 'Condition rules', 'قواعد الحالة')}</b></p>
            <ul class="rx-rules"><li><span>${SVG.check}</span><span>${_rL('Article non porté, non lavé, étiquette d\'origine présente', 'Item unworn, unwashed, original tag attached', 'منتج غير مرتدى وغير مغسول والبطاقة الأصلية موجودة')}</span></li><li><span>${SVG.check}</span><span>${_rL('Emballage et coffret-cadeau intacts', 'Packaging and gift box intact', 'التغليف وعلبة الهدية سليمان')}</span></li><li><span>${SVG.check}</span><span>${_rL('Articles soldés > 30 % : crédit boutique uniquement', 'Items on sale over 30% off: store credit only', 'منتجات مخفّضة بأكثر من 30 %: رصيد المتجر فقط')}</span></li><li><span>${SVG.check}</span><span>${_rL('Articles personnalisés (broderie, gravure) : non-retournables', 'Personalised items (embroidery, engraving): non-returnable', 'منتجات مخصّصة (تطريز أو نقش): غير قابلة للإرجاع')}</span></li><li><span>${SVG.check}</span><span>${_rL('Bijoux : sceau anti-fraude non rompu', 'Jewellery: anti-tamper seal unbroken', 'المجوهرات: ختم مكافحة التلاعب سليم')}</span></li></ul>
            <button data-activation=write class="kb sm" data-action="ret-policy-save">${_rL('Enregistrer la politique', 'Save policy', 'حفظ السياسة')}</button>
          </section>

          <section class="kpg-card">
            <header class="kpg-card-head"><h2>${_rL('Veille fraude', 'Fraud watch', 'مراقبة الاحتيال')}</h2><span>${flagged.length} ${_rL('clients signalés', 'flagged customers', 'زبائن مُبلَّغ عنهم')}</span></header>
            <p class="rx-note">${_rL('3 retours ou plus sur 30 jours glissants. Vous pouvez bloquer leurs futures demandes de retour.', '3 or more returns over a rolling 30 days. You can block their future return requests.', '3 مرتجعات أو أكثر خلال 30 يومًا متتالية. يمكنك حظر طلبات الإرجاع القادمة منهم.')}</p>
            ${flagged.map((f) => `
              <div class="rx-fraud">
                <span class="ico">${SVG.flag}</span>
                <span class="tx"><b>${f.name}</b>${f.reason}<br>${_rL('Volume retours', 'Return volume', 'حجم المرتجعات')} : ${f.amt} · ${_rL('Risque', 'Risk', 'الخطورة')} ${f.risk}</span>
                <label class="kx-toggle">
                  <input type="checkbox" data-action="ret-block" data-arg="${f.name}"/>
                  <span class="track"></span>
                </label>
              </div>
            `).join('')}
            <p class="rx-note"><b>${_rL('Astuce.', 'Tip.', 'نصيحة.')}</b> ${_rL('Bloquer un client n\'empêche pas l\'achat, uniquement les retours. Notification email envoyée automatiquement.', 'Blocking a customer does not stop purchases, only returns. An email notification is sent automatically.', 'حظر الزبون لا يمنعه من الشراء، بل من الإرجاع فقط. يُرسل إشعار بالبريد الإلكتروني تلقائيًا.')}</p>
          </section>
        </div>

        <section class="kpg-card">
          <header class="kpg-card-head"><h2>${_rL('Émission rapide d\'un remboursement', 'Quick refund', 'استرداد سريع للمبلغ')}</h2></header>
          <p class="rx-note">${_rL('Choisissez le canal, la commande d\'origine sera automatiquement liée pour la conformité.', 'Choose the channel. The original order is linked automatically for compliance.', 'اختر القناة، وسيُربط الطلب الأصلي تلقائيًا لأغراض الامتثال.')}</p>
          <div class="rx-channels">
            <button data-activation=money class="kpg-card" data-action="ret-refund-original">${SVG.card}<span><b>${_rL('Carte d\'origine', 'Original card', 'البطاقة الأصلية')}</b><small>Visa / Mastercard · ${_rL('1-3 jours', '1-3 days', '1-3 أيام')}</small></span></button>
            <button data-activation=write class="kpg-card" data-action="ret-refund-credit">${SVG.voucher}<span><b>${_rL('Crédit boutique', 'Store credit', 'رصيد المتجر')}</b><small>${_rL('Bon valable 12 mois', 'Voucher valid for 12 months', 'قسيمة صالحة 12 شهرًا')}</small></span></button>
            <button data-activation=money class="kpg-card" data-action="ret-refund-whatsapp">${SVG.wa}<span><b>${_rL('Notifier WhatsApp', 'Notify on WhatsApp', 'إشعار عبر واتساب')}</b><small>${_rL('Lien de remboursement', 'Refund link', 'رابط الاسترداد')}</small></span></button>
          </div>
        </section>
`}
        </div>`,
    });
    if (real) import('./returns-policy.js?v=5').then((m) => m.mount());   // le réglage de fenêtre est réel sur un compte réel
    setTimeout(() => {
      const rs = document.querySelector('#ret-search');
      if (rs) rs.addEventListener('input', () => {
        const q = rs.value.trim().toLowerCase();
        document.querySelectorAll('[data-ret-row]').forEach((row) => { row.hidden = !!q && !String(row.dataset.retSearch || '').includes(q); });
      });
      const search = document.querySelector('#ret-credit-search');
      if (!search) return;
      search.addEventListener('input', () => {
        const q = search.value.trim().toLowerCase();
        document.querySelectorAll('[data-credit-row]').forEach((row) => {
          row.hidden = !!q && !String(row.dataset.creditSearch || '').includes(q);
        });
      });
    }, 0);
  };

  /* ═══════════════════ AUX · returns handlers ═══════════════════════════════ */

  /* La démonstration : la fiche, le remboursement et l'échange parlent de la ligne touchée, et la réponse
     donnée s'y lit ensuite. */
  const demoRets = [
    { id: 'R-7821', d: '24/04', name: 'Caftan brodé taille S',         amt: 2450,  reason: 'Taille',                client: 'Anna M. (DE)',     status: 'pend',  emoji: 'C' },
    { id: 'R-7822', d: '23/04', name: 'Babouches cuir caramel',         amt: 380,   reason: 'Défaut · couture',      client: 'Sophie L. (FR)',   status: 'pend',  emoji: 'B' },
    { id: 'R-7823', d: '23/04', name: 'Tapis berbère 1,2 × 1,8 m',     amt: 4200,  reason: 'Cadeau non désiré',     client: 'Karen B. (US)',    status: 'pend',  emoji: 'T' },
    { id: 'R-7824', d: '22/04', name: 'Théière argentée gravée',       amt: 950,   reason: 'N\'a pas plu',          client: 'Carmen R. (ES)',   status: 'ok',    emoji: 'TH' },
    { id: 'R-7825', d: '22/04', name: 'Coussin tissé Kilim',            amt: 290,   reason: 'Défaut · tache',        client: 'Hassan J. (MA)',   status: 'pend',  emoji: 'CO' },
    { id: 'R-7826', d: '21/04', name: 'Bracelet argent berbère',       amt: 1200,  reason: 'Taille',                client: 'Karima O. (MA)',   status: 'neutral', emoji: 'BR' },
  ];
  /* sous le nouveau dessin, l'exemple se lit aujourd'hui : la plus récente date d'hier, dans la fenêtre de 14 jours annoncée au-dessus */
  if (((document.documentElement || {}).dataset || {}).sky) demoRets.forEach((r) => { const day = new Date(Date.now() - (25 - parseInt(r.d, 10)) * 864e5); r.d = String(day.getDate()).padStart(2, '0') + '/' + String(day.getMonth() + 1).padStart(2, '0'); });
  const demoRet = (id) => demoRets.find((r) => r.id === id) || demoRets[0];
  const retMad = (n) => fmtMAD(n, 0) + ' MAD';
  const retDone = (id, status) => { demoRet(id).status = status; document.querySelectorAll('.kiwi-backdrop .kiwi-modal-close').forEach((b) => b.click()); if (onReturns()) handlers['nav-returns'](); };

  handlers['ret-detail'] = (el, arg) => {
    const id = argOf(el, arg);
    const r = demoRet(id), told = r === demoRets[0], cap = (t, top) => `<div style="font-family: var(--mono); font-size: 11px; letter-spacing: 0.1em; color: var(--n-500); text-transform: uppercase; margin: ${top}px 0 8px;">${t}</div>`;
    const samplePhotos = ['mint-soft', 'rgba(217,154,43,0.16)', 'var(--paper-soft)', 'rgba(11,110,79,0.10)'];
    modal({
      tag: _rL('DEMANDE DE RETOUR', 'RETURN REQUEST', 'طلب إرجاع') + ' · ' + (id || '·'),
      title: r.name,
      desc: told ? _rL('Anna M. (DE) · achat le 17/04/2026 · ticket #T-21847', 'Anna M. (DE) · purchased 17/04/2026 · receipt #T-21847', 'Anna M. (DE) · اشترت في 17/04/2026 · إيصال #T-21847') : r.client,
      width: 640,
      body: `
        <div class="kx-stat-3">
          <div class="stat"><div class="l">${_rL('MONTANT', 'AMOUNT', 'المبلغ')}</div><div class="v">${fmtMAD(r.amt, r.amt % 1 ? 2 : 0)}</div><div class="sub">${_rL('MAD payés', 'MAD paid', 'MAD مدفوعة')}</div></div>
          ${told ? `<div class="stat"><div class="l">${_rL('JOURS', 'DAYS', 'الأيام')}</div><div class="v">7 / 14</div><div class="sub">${_rL('restants', 'left', 'متبقية')}</div></div>
          <div class="stat"><div class="l">${_rL('CLIENT', 'CUSTOMER', 'الزبون')}</div><div class="v">3</div><div class="sub">${_rL('achats antérieurs', 'previous purchases', 'مشتريات سابقة')}</div></div>` : `<div class="stat"><div class="l">${_rL('DEMANDE', 'REQUESTED', 'الطلب')}</div><div class="v">${r.d}</div><div class="sub">${_rL('reçue ce jour-là', 'received that day', 'وصل في هذا اليوم')}</div></div>`}
        </div>

        ${cap(told ? _rL('MOTIF DÉTAILLÉ', 'DETAILED REASON', 'السبب بالتفصيل') : _rL('MOTIF DU RETOUR', 'REASON FOR THE RETURN', 'سبب الإرجاع'), 14)}
        <div style="font-size: 13px; color: var(--n-700); line-height: 1.55; padding: 12px; background: var(--paper-soft); border-radius: 10px;">
          ${told ? '« La taille S est trop serrée à l\'épaule pour ma morphologie. Je souhaite échanger contre une taille M ou être remboursée. L\'article n\'a pas été porté, l\'étiquette est encore présente. »' : esc(r.reason)}
        </div>

        ${told ? cap(_rL('PHOTOS FOURNIES', 'PHOTOS PROVIDED', 'الصور المرفقة'), 16) + `
        <div style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px;">
          ${samplePhotos.map((c, i) => `
            <div style="aspect-ratio: 1; background: ${c}; border-radius: 10px; display: flex; align-items: center; justify-content: center; color: var(--n-500); font-size: 11px; font-family: var(--mono); border: 1px solid var(--n-200);">${_rL('PHOTO', 'PHOTO', 'صورة')} ${i+1}</div>
          `).join('')}
        </div>

        ${cap(_rL('HISTORIQUE CLIENTE · 3 ACHATS', 'CUSTOMER HISTORY · 3 PURCHASES', 'سجل الزبونة · 3 مشتريات'), 16)}
        <div style="display: flex; flex-direction: column; gap: 6px;">
          ${[
            ['17/04/2026', 'Caftan brodé taille S',     '2 450 MAD', _rL('achat actuel', 'current purchase', 'الشراء الحالي')],
            ['08/02/2026', 'Foulard soie écru',         '720 MAD',   _rL('aucun retour', 'no returns', 'لا مرتجعات')],
            ['12/12/2025', 'Coffret huile argan',       '380 MAD',   _rL('aucun retour', 'no returns', 'لا مرتجعات')],
          ].map(([d, item, amt, st]) => `
            <div style="display: grid; grid-template-columns: 90px 1fr 110px auto; gap: 10px; padding: 8px 0; border-bottom: 1px solid var(--n-200); font-size: 12.5px; align-items: center;">
              <div class="mono" style="color: var(--n-500);">${d}</div>
              <div>${item}</div>
              <div class="mono" style="text-align: right;">${amt}</div>
              <div style="font-size: 11px; color: var(--n-500); font-family: var(--mono); letter-spacing: 0.04em;">${st}</div>
            </div>
          `).join('')}
        </div>` : ''}
      `,
      foot: r.status !== 'pend' ? '' : `
        <button class="kb ghost" data-action="ret-refuse" data-arg="${id || ''}" data-bubble="stop" style="color: var(--danger);">${SVG.x} ${_rL('Refuser', 'Refuse', 'رفض')}</button>
        <button data-activation=write class="kb ghost" data-action="ret-refund-credit" data-arg="${id || ''}" data-bubble="stop">${SVG.voucherSm} ${_rL('Crédit boutique', 'Store credit', 'رصيد المتجر')}</button>
        <button class="kb ghost" data-action="ret-exchange" data-arg="${id || ''}" data-bubble="stop">${SVG.swap} ${_rL('Échanger', 'Exchange', 'استبدال')}</button>
        <button data-activation=money class="kb atlas" data-action="ret-approve" data-arg="${id || ''}" data-bubble="stop">${SVG.check} ${_rL('Approuver remboursement', 'Approve refund', 'الموافقة على استرداد المبلغ')}</button>
      `,
    });
  };

  handlers['ret-approve'] = (el, arg) => {
    const id = argOf(el, arg);
    modal({
      tag: _rL('CHOISIR LE CANAL', 'CHOOSE THE CHANNEL', 'اختر القناة'),
      title: _rL('Comment rembourser ?', 'How to refund?', 'كيف يتم استرداد المبلغ؟'),
      desc: `${_rL('Demande', 'Request', 'الطلب')} ${id || '·'} · ${retMad(demoRet(id).amt)} · ${demoRet(id).client}`,
      width: 540,
      body: `
        <div style="display: grid; gap: 10px;">
          <div class="wiz-choice" data-channel="card">
            <div class="wc-ic">${SVG.card}</div>
            <div><div class="wc-t">${_rL("Carte d'origine", 'Original card', 'البطاقة الأصلية')}</div><div class="wc-d">${_rL('Crédité en 1 à 3 jours ouvrés. Aucun frais.', 'Credited within 1 to 3 working days. No fees.', 'يُضاف المبلغ خلال 1 إلى 3 أيام عمل. دون أي رسوم.')}</div></div>
          </div>
          <div class="wiz-choice" data-channel="credit">
            <div class="wc-ic">${SVG.voucher}</div>
            <div><div class="wc-t">${_rL('Crédit boutique', 'Store credit', 'رصيد المتجر')}</div><div class="wc-d">${_rL('Bon valable 12 mois sur tous les articles. +10 % offerts en bonus.', 'Voucher valid for 12 months on all items. +10% bonus included.', 'قسيمة صالحة 12 شهرًا على جميع المنتجات، مع مكافأة إضافية 10 %.')}</div></div>
          </div>
          <div class="wiz-choice" data-channel="cash">
            <div class="wc-ic">${SVG.cash}</div>
            <div><div class="wc-t">${_rL('Espèces / virement', 'Cash / bank transfer', 'نقدًا / تحويل بنكي')}</div><div class="wc-d">${_rL('Disponible immédiatement à la caisse ou sous 48 h par virement.', 'Available immediately at the till or within 48 h by transfer.', 'متاح فورًا في الصندوق أو خلال 48 ساعة بالتحويل.')}</div></div>
          </div>
        </div>
      `,
      foot: `<button class="kb ghost" data-cancel>${_rL('Annuler', 'Cancel', 'إلغاء')}</button>`,
    }).el.addEventListener('click', (e) => {
      const ch = e.target.closest('[data-channel]');
      if (ch) {
        retDone(id, 'ok');
        const labels = { card: _rL('sur la carte d\'origine', 'to the original card', 'على البطاقة الأصلية'), credit: _rL('en crédit boutique, +10\u00a0%', 'as store credit, +10%', 'كرصيد متجر، +10\u00a0%'), cash: _rL('en espèces à la caisse', 'in cash at the till', 'نقدًا في الصندوق') };
        toast(_rL('Remboursement approuvé', 'Refund approved', 'تمت الموافقة على استرداد المبلغ'), { type: 'success', desc: _rL(`${id || 'Demande'} remboursée ${labels[ch.dataset.channel]}.`, `${id || 'Request'} refunded ${labels[ch.dataset.channel]}.`, `تم استرداد مبلغ ${id || 'الطلب'} ${labels[ch.dataset.channel]}.`), duration: 3500 });
      }
      if (e.target.closest('[data-cancel]')) e.target.closest('.kiwi-backdrop').querySelector('.kiwi-modal-close').click();
    });
  };

  handlers['ret-refuse'] = (el, arg) => {
    const id = argOf(el, arg);
    modal({
      tag: _rL('CONFIRMATION', 'CONFIRMATION', 'تأكيد'),
      title: _rL('Refuser la demande de retour ?', 'Refuse the return request?', 'رفض طلب الإرجاع؟'),
      desc: _rL(`Le client recevra une notification expliquant le motif. Cette action est définitive pour ${id || 'cette demande'}.`, `The customer will be notified of the reason. This is final for ${id || 'this request'}.`, `سيتلقى الزبون إشعارًا بالسبب. هذا الإجراء نهائي بالنسبة إلى ${id || 'هذا الطلب'}.`),
      width: 480,
      body: `
        <div class="kf-group">
          <label class="kf-label">${_rL('Motif du refus (visible par le client)', 'Reason for refusal (visible to the customer)', 'سبب الرفض (يظهر للزبون)')}</label>
          <select class="kf-input">
            <option>${_rL('Article hors fenêtre de retour', 'Item outside the return window', 'المنتج خارج مهلة الإرجاع')}</option>
            <option>${_rL('Étiquette d\'origine manquante', 'Original tag missing', 'البطاقة الأصلية مفقودة')}</option>
            <option>${_rL('Article porté ou lavé', 'Item worn or washed', 'المنتج مرتدى أو مغسول')}</option>
            <option>${_rL('Article personnalisé non retournable', 'Personalised item, non-returnable', 'منتج مخصّص غير قابل للإرجاع')}</option>
            <option>${_rL('Sceau anti-fraude rompu', 'Anti-tamper seal broken', 'ختم مكافحة التلاعب مكسور')}</option>
          </select>
        </div>
      `,
      foot: `<button class="kb ghost" data-cancel>${_rL('Annuler', 'Cancel', 'إلغاء')}</button><button class="kb danger" data-confirm>${SVG.x} ${_rL('Refuser définitivement', 'Refuse permanently', 'رفض نهائي')}</button>`,
    }).el.addEventListener('click', (e) => {
      if (e.target.closest('[data-cancel]')) e.target.closest('.kiwi-backdrop').querySelector('.kiwi-modal-close').click();
      if (e.target.closest('[data-confirm]')) {
        retDone(id, 'ref');
        toast(_rL('Demande refusée', 'Request refused', 'تم رفض الطلب'), { type: 'danger', desc: _rL('Notification SMS envoyée au client.', 'SMS notification sent to the customer.', 'تم إرسال إشعار نصي إلى الزبون.'), duration: 3200 });
      }
    });
  };

  handlers['ret-exchange'] = (el, arg) => {
    const id = argOf(el, arg);
    const r = demoRet(id), same = [r.name, r.amt];
    const items = (r === demoRets[0] ? [['Caftan brodé taille M', 2450], ['Caftan brodé taille L', 2450], ['Caftan brodé taille XL', 2600], ['Caftan brodé col V, taille M', 2700], ['Caftan brodé Riad, taille M', 3200]] : [same, ...demoRets.filter((x) => x !== r).map((x) => [x.name, x.amt])])
      .map(([n, a]) => [n, retMad(a), a === r.amt ? _rL('Même prix', 'Same price', 'نفس السعر') : a > r.amt ? _rL(`${retMad(a - r.amt)} à payer`, `${retMad(a - r.amt)} to pay`, `يُدفع ${retMad(a - r.amt)}`) : _rL(`${retMad(r.amt - a)} à rendre`, `${retMad(r.amt - a)} to give back`, `يُعاد ${retMad(r.amt - a)}`)]);
    modal({
      tag: _rL('ÉCHANGE', 'EXCHANGE', 'استبدال') + ' · ' + (id || '·'),
      title: _rL('Choisir un article de remplacement', 'Choose a replacement item', 'اختر منتجًا بديلًا'),
      desc: `${_rL('Article retourné :', 'Item returned:', 'المنتج المرتجع:')} ${r.name} · ${retMad(r.amt)}`,
      width: 580,
      body: `
        <div class="kf-group">
          <label class="kf-label">${_rL('Rechercher dans le catalogue', 'Search the catalogue', 'البحث في الكتالوج')}</label>
          <input class="kf-input" placeholder="Caftan brodé, babouches…"/>
        </div>
        <div style="font-family: var(--mono); font-size: 11px; letter-spacing: 0.1em; color: var(--n-500); text-transform: uppercase; margin: 14px 0 8px;">${_rL(`${items.length} RÉSULTATS`, `${items.length} RESULTS`, `${items.length} نتائج`)}</div>
        <div style="display: flex; flex-direction: column; gap: 6px; max-height: 300px; overflow-y: auto;">
          ${items.map(([n, p, st], idx) => `
            <div class="wiz-choice" data-pick="${idx}" style="padding: 12px 14px;">
              <div class="wc-ic">${SVG.box}</div>
              <div style="flex: 1;">
                <div class="wc-t">${n}</div>
                <div class="wc-d">${st}</div>
              </div>
              <div style="font-family: var(--mono); font-weight: 600; font-size: 13px;">${p}</div>
            </div>
          `).join('')}
        </div>
      `,
      foot: `<button class="kb ghost" data-cancel>${_rL('Annuler', 'Cancel', 'إلغاء')}</button>`,
    }).el.addEventListener('click', (e) => {
      const pick = e.target.closest('[data-pick]');
      if (pick) {
        const idx = +pick.dataset.pick; retDone(id, 'neutral');
        toast(_rL('Échange enregistré', 'Exchange recorded', 'تم تسجيل الاستبدال'), { type: 'success', desc: _rL(`Nouveau ticket : ${items[idx][0]}. Étiquette d'expédition envoyée par WhatsApp.`, `New receipt: ${items[idx][0]}. Shipping label sent on WhatsApp.`, `إيصال جديد: ${items[idx][0]}. تم إرسال ملصق الشحن عبر واتساب.`), duration: 3600 });
      }
      if (e.target.closest('[data-cancel]')) e.target.closest('.kiwi-backdrop').querySelector('.kiwi-modal-close').click();
    });
  };

  handlers['ret-block'] = (el, arg) => {
    const name = argOf(el, arg);
    const cb = document.querySelector(`input[type="checkbox"][data-action="ret-block"][data-arg="${name}"]`);
    if (!cb) return;
    if (!cb.checked) {
      toast(_rL(`${name} déblocké`, `${name} unblocked`, `تم رفع الحظر عن ${name}`), { type: 'info', duration: 2200 });
      return;
    }
    cb.checked = false;
    modal({
      tag: _rL('CONFIRMATION', 'CONFIRMATION', 'تأكيد'),
      title: _rL(`Bloquer ${name} des retours ?`, `Block ${name} from returns?`, `حظر ${name} من الإرجاع؟`),
      desc: _rL('Les futures demandes seront automatiquement refusées. Le client peut continuer d\'acheter normalement.', 'Future requests will be refused automatically. The customer can keep buying as usual.', 'سيتم رفض الطلبات القادمة تلقائيًا. يمكن للزبون متابعة الشراء بشكل طبيعي.'),
      width: 460,
      foot: `<button class="kb ghost" data-cancel>${_rL('Annuler', 'Cancel', 'إلغاء')}</button><button class="kb danger" data-confirm>${SVG.block} ${_rL('Bloquer', 'Block', 'حظر')}</button>`,
    }).el.addEventListener('click', (e) => {
      if (e.target.closest('[data-cancel]')) {
        e.target.closest('.kiwi-backdrop').querySelector('.kiwi-modal-close').click();
      }
      if (e.target.closest('[data-confirm]')) {
        e.target.closest('.kiwi-backdrop').querySelector('.kiwi-modal-close').click();
        cb.checked = true;
        toast(_rL(`${name} bloqué·e des retours`, `${name} blocked from returns`, `تم حظر ${name} من الإرجاع`), { type: 'warn', desc: _rL('Email automatique envoyé.', 'Automatic email sent.', 'تم إرسال بريد إلكتروني تلقائي.'), duration: 3200 });
      }
    });
  };

  handlers['ret-policy-save'] = () => {
    if (realReturnsStore()) { import('./returns-policy.js?v=5').then((m) => m.save()); return; }
    const root = document.getElementById('retPolicy');
    const inputs = root ? root.querySelectorAll('input[type="number"]') : [];
    const win = inputs[0]?.value || '14';
    const fee = inputs[1]?.value || '0';
    toast(_rL('Politique de retour enregistrée', 'Return policy saved', 'تم حفظ سياسة الإرجاع'), { type: 'success', desc: _rL(`Fenêtre ${win} j · restocking ${fee} %. Appliquée aux nouvelles ventes.`, `Window ${win} d · restocking ${fee}%. Applied to new sales.`, `المهلة ${win} يومًا · رسوم إعادة التخزين ${fee} %. تُطبَّق على المبيعات الجديدة.`), duration: 3200 });
  };

  handlers['ret-policy-jump'] = () => {
    const el = document.getElementById('retPolicy');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    toast(_rL('Politique de retour', 'Return policy', 'سياسة الإرجاع'), { type: 'info', desc: _rL('Modifiez la fenêtre ou les frais de restocking ci-dessous.', 'Edit the window or the restocking fee below.', 'عدّل المهلة أو رسوم إعادة التخزين أدناه.'), duration: 2400 });
  };

  handlers['ret-export'] = () => {
    if (!realReturnsStore()) { toast(_rL('Export retours · CSV en cours', 'Returns export · CSV in progress', 'تصدير المرتجعات · ملف CSV قيد الإعداد'), { type: 'info', desc: _rL('6 demandes · ouvert dans Excel ou Numbers.', '6 requests · opens in Excel or Numbers.', '6 طلبات · يُفتح في Excel أو Numbers.'), duration: 2600 }); return; }
    const rows = _rxRows || [];
    if (!rows.length) { toast(_rL('Aucun retour à exporter', 'No returns to export', 'لا توجد مرتجعات للتصدير'), { type: 'info' }); return; }
    const cell = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const csv = [[_rL('Date', 'Date', 'التاريخ'), _rL('Référence', 'Reference', 'المرجع'), _rL('Article', 'Item', 'المنتج'), _rL('Motif', 'Reason', 'السبب'), _rL('Type', 'Type', 'النوع'), _rL('Client', 'Customer', 'الزبون'), _rL('Employé', 'Employee', 'الموظف'), _rL('Montant MAD', 'Amount MAD', 'المبلغ MAD')].map(cell).join(';')]
      .concat(rows.map((r) => [r.d, r.ticket || r.id, r.name, r.reason, r.kind === 'echange' ? _rL('Échange', 'Exchange', 'استبدال') : r.kind === 'refund' ? _rL('Remboursement', 'Refund', 'استرجاع') : _rL('Retour', 'Return', 'مرتجع'), r.client, r.actor, String(Number(r.amt) || 0).replace('.', ',')].map(cell).join(';')))
      .join('\r\n');
    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'retours-' + new Date().toISOString().slice(0, 10) + '.csv';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast(_rL('Retours exportés', 'Returns exported', 'تم تصدير المرتجعات'), { type: 'success', desc: _rL(rows.length + ' ligne' + (rows.length > 1 ? 's' : '') + ' · séparateur point-virgule, ouvrable dans Excel.', rows.length + ' row' + (rows.length === 1 ? '' : 's') + ' · semicolon-separated, opens in Excel.', rows.length + ' ' + (rows.length === 1 ? 'سطر' : 'أسطر') + ' · مفصولة بفاصلة منقوطة، تُفتح في Excel.'), duration: 2600 });
  };

  handlers['ret-refund-original'] = () => toast(_rL('Remboursement carte d\'origine', 'Refund to original card', 'استرداد المبلغ إلى البطاقة الأصلية'), { type: 'success', desc: _rL('Crédité en 1-3 jours ouvrés. Confirmation par SMS au client.', 'Credited within 1-3 working days. Confirmation sent to the customer by SMS.', 'يُضاف المبلغ خلال 1-3 أيام عمل. يتلقى الزبون تأكيدًا برسالة نصية.'), duration: 3000 });
  handlers['ret-refund-credit'] = (el, arg) => { const id = argOf(el, arg); if (id) retDone(id, 'ok'); toast(_rL('Crédit boutique émis', 'Store credit issued', 'تم إصدار رصيد المتجر'), { type: 'success', desc: _rL('Bon valable 12 mois · +10 % offerts en bonus de fidélité.', 'Voucher valid for 12 months · +10% loyalty bonus.', 'قسيمة صالحة 12 شهرًا · مكافأة ولاء 10 %.'), duration: 3000 }); };
  handlers['ret-refund-whatsapp'] = () => toast(_rL('Lien WhatsApp envoyé', 'WhatsApp link sent', 'تم إرسال رابط واتساب'), { type: 'success', desc: _rL('Le client recevra un lien sécurisé pour confirmer son IBAN.', 'The customer will get a secure link to confirm their IBAN.', 'سيتلقى الزبون رابطًا آمنًا لتأكيد رقم الحساب البنكي (IBAN).'), duration: 3000 });

})();
