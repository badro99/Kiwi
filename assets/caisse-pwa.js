/* Kiwi Caisse — PWA registration, install affordance, offline reflection. */
(function () {
  'use strict';
  // App native (Capacitor) : pas de service worker ni de bouton « Installer » —
  // le bundle embarqué est versionné par la release (docs/roadmaps/KIWI_APP_PLAN.md §1.4).
  if (window.Capacitor && typeof window.Capacitor.isNativePlatform === 'function' && window.Capacitor.isNativePlatform()) return;
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('/kiwi-sw.js?v=685').then(function (reg) {
        try { reg.update(); } catch (_) {}
        if (window.KiwiPWAUpdate) window.KiwiPWAUpdate.watch(reg);
        /* La caisse se recharge seule sur la nouvelle version quand rien n'est
           en cours (till-auto-update.js). Chargé d'ici : la coquille est figée
           en nombre de balises <script> (file-size-ratchet). */
        var au = document.createElement('script');
        au.src = '/assets/till-auto-update.js?v=2';
        au.defer = true;
        document.head.appendChild(au);
      }).catch(function () {});
    });
  }
  /* Le plein écran revient au premier appui après un rechargement
     (till-fullscreen-resume.js) ; chargé d'ici pour la même raison. */
  window.addEventListener('load', function () {
    var fr = document.createElement('script');
    fr.src = '/assets/till-fullscreen-resume.js?v=1';
    fr.defer = true;
    document.head.appendChild(fr);
    /* La réparation de la caisse (till-repair.js) : fichiers mélangés après
       un déploiement, elle vide le cache et recharge. Hors du register du SW :
       elle doit exister même quand le SW ne s'enregistre pas. */
    var tr = document.createElement('script');
    tr.src = '/assets/till-repair.js?v=4';
    tr.defer = true;
    document.head.appendChild(tr);
  });
  /* Le son Kiwi (kiwi-chime.js) : orderpro-inbox.js le demande à chaque nouvelle
     commande en ligne ; sans lui, son ancien double bip. Chargé d'ici, pas par
     une balise : la coquille est au plafond de balises <script>. */
  var ch = document.createElement('script');
  ch.src = '/assets/kiwi-chime.js?v=4';
  ch.defer = true;
  document.head.appendChild(ch);
  /* L'écran tourné vers le client (kiwi-ecran-client.html), sur un deuxième
     moniteur. Chargé d'ici pour la même raison. */
  var cs = document.createElement('script');
  cs.src = '/assets/client-screen/till.js?v=6';
  cs.defer = true;
  document.head.appendChild(cs);

  var deferred = null;
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault(); deferred = e;
    showInstall();
  });

  /* Les deux pastilles de ce fichier flottaient dans les coins bas et se
     posaient sur du contenu : « Installer la caisse » (right:16/bottom:16)
     atterrissait pile sur le chip carnet de clients (#kcb-chip, right:18/
     bottom:18) et l'état réseau (left:12/bottom:12) recouvrait la ligne
     « Sortir » du pied de rail. Elles vivent maintenant DANS ce pied
     (.quick-actions) : elles prennent leur propre place au lieu de flotter
     au-dessus de quelque chose. Repli flottant seulement si le pied n'existe
     pas — et alors au-dessus de la pile de chips établie (18 / 82 / 146). */
  function railFoot() { return document.querySelector('.quick-actions'); }

  function showInstall() {
    if (document.getElementById('kiwi-install')) return;
    var foot = railFoot();
    var b = document.createElement('button');
    b.id = 'kiwi-install';
    b.type = 'button';
    /* French only until 30 Nov 2026 (Fable review): the caisse dictionary
       never had these two strings, so the walker left them in French. */
    var lang = 'fr';
    try { lang = (document.documentElement.getAttribute('lang') || localStorage.getItem('kiwiCaisseLang') || 'fr').slice(0, 2); } catch (_) {}
    var L = { fr: ['Installer la caisse', 'Installer la caisse sur cet appareil'], en: ['Install the till', 'Install the till on this device'], ar: ['تثبيت الصندوق', 'تثبيت الصندوق على هذا الجهاز'] }[lang] || ['Installer la caisse', 'Installer la caisse sur cet appareil'];
    b.title = L[1];
    if (foot) {
      b.className = 'qa-btn ghost';
      b.innerHTML = '<svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="M480-320 280-520l56-58 104 104v-326h80v326l104-104 56 58-200 200ZM240-160q-33 0-56.5-23.5T160-240v-120h80v120h480v-120h80v120q0 33-23.5 56.5T720-160H240Z"/></svg><span>' + L[0] + '</span>';
    } else {
      b.textContent = L[0];
      b.style.cssText = 'position:fixed;right:18px;bottom:146px;z-index:9998;padding:12px 18px;' +
        'border:0;border-radius:12px;background:#0B6E4F;color:#F7F5F0;font:600 14px/1 "Inter Tight",system-ui;' +
        'box-shadow:0 8px 24px -8px rgba(11,110,79,.5);cursor:pointer';
    }
    b.addEventListener('click', function () {
      if (!deferred) return;
      deferred.prompt();
      deferred.userChoice.finally(function () { deferred = null; b.remove(); });
    });
    /* En tête du pied : c'est un réglage d'appareil, comme « Mode nuit » et
       « Plein écran » — et jamais entre « Fin de service » et « Sortir ». */
    if (foot) foot.insertBefore(b, foot.firstChild); else document.body.appendChild(b);
  }
  window.addEventListener('appinstalled', function () {
    var b = document.getElementById('kiwi-install'); if (b) b.remove();
  });

  function toast(msg, kind) {
      if (window.KiwiCaisseLang) { msg = window.KiwiCaisseLang.tr(msg); }
    var stack = document.getElementById('toast-stack');
    if (!stack) {
      stack = document.createElement('div');
      stack.id = 'toast-stack';
      stack.className = 'toast-stack';
      document.body.appendChild(stack);
    }
    var el = document.createElement('div');
    el.className = 'toast' + (kind ? ' is-' + kind : '');
    el.textContent = msg;
    stack.appendChild(el);
    setTimeout(function () { el.classList.add('fade'); }, 3000);
    setTimeout(function () { el.remove(); }, 3300);
  }

  // Offline/online + real server queue reflection — visible enough to act on.
  var refreshingStatus = false;
  var pairingRepairing = null;
  var pairingRepairAttemptedAt = 0;
  function repairPairing(force, interactive) {
    if (pairingRepairing) return pairingRepairing;
    if (!window.KiwiCaissePairing || typeof window.KiwiCaissePairing.repair !== 'function') {
      return Promise.reject(new Error('pairing-repair-unavailable'));
    }
    var now = Date.now();
    if (!force && pairingRepairAttemptedAt && now - pairingRepairAttemptedAt < 60 * 1000) {
      return Promise.reject(new Error('pairing-repair-throttled'));
    }
    pairingRepairAttemptedAt = now;
    /* `interactive` n'est passé QUE sur un geste du caissier. La tentative
       silencieuse doit le rester : un pavé à six chiffres qui s'ouvrirait seul
       par-dessus la caisse en plein service serait pire que la panne. */
    pairingRepairing = Promise.resolve(
      window.KiwiCaissePairing.repair({ interactive: !!interactive })
    ).finally(function () { pairingRepairing = null; });
    return pairingRepairing;
  }

  /* ── QUAND LE 403 N'EST PAS UNE PANNE, MAIS UNE IDENTITÉ PERDUE ──────────
   * L'identité d'une caisse vit à deux endroits : `kiwiPairedVenue` dans le
   * localStorage, et le cookie httpOnly `kiwi_till` que seul le serveur lit.
   * Rien ne les tient ensemble, et iPadOS sait très bien effacer le second en
   * gardant le premier. La tablette continue alors d'encaisser en se croyant
   * appairée et chaque vente repart en 403 — la tablette photographiée en
   * portait trente et une. La réparation silencieuse ci-dessus suppose une
   * session propriétaire que ce navigateur n'a typiquement pas. On demande
   * donc au serveur ce que la tablette ne peut pas savoir seule
   * (GET /api/pair/state) : un refus AVÉRÉ cesse d'être un mur, il devient le
   * bouton qui le répare. Les ventes restent en file pendant tout ce temps. */
  var pairingLost = null, pairingProbeAt = 0, pairingProbing = false;
  function pairedMerchant() {
    try {
      var cp = window.KiwiCaissePairing;
      var pv = cp && cp.pairedVenue && cp.pairedVenue();
      if (pv && pv.merchant) return String(pv.merchant);
    } catch (_) {}
    try {
      var raw = JSON.parse(localStorage.getItem('kiwiPairedVenue') || 'null');
      if (raw && raw.merchant) return String(raw.merchant);
    } catch (_) {}
    return '';
  }
  function probePairing() {
    if (pairingProbing || Date.now() < pairingProbeAt || !navigator.onLine) return;
    var m = pairedMerchant();
    if (!m) return;
    pairingProbing = true;
    pairingProbeAt = Date.now() + 30000;
    var tid = '';
    try { tid = (window.KiwiCaissePairing && window.KiwiCaissePairing.terminalId && window.KiwiCaissePairing.terminalId()) || ''; } catch (_) {}
    fetch('/api/pair/state?merchant=' + encodeURIComponent(m) + (tid ? '&terminalId=' + encodeURIComponent(tid) : ''), { headers: { Accept: 'application/json' }, credentials: 'same-origin' })
      .then(function (r) { return r && r.ok ? r.json() : null; })
      .then(function (d) {
        /* Seule une réponse EXPLICITE dépaire l'affichage. Un 503 (lecture de
           révocation indisponible) ou une coupure réseau ne prouvent rien, et
           envoyer un commerçant taper un code pour une panne de base serait
           lui faire perdre son temps pendant le service. */
        if (d && typeof d.paired === 'boolean') pairingLost = !d.paired;
        pairingProbing = false;
        status();
      })
      .catch(function () { pairingProbing = false; });
  }
  function canRepair() {
    try { return !!(window.KiwiCaissePairing && window.KiwiCaissePairing.repairWithCode); } catch (_) { return false; }
  }
  function pairingAuthFailure(q) {
    return !!q && (q.lastStatus === 401
      || (q.lastStatus === 403 && (q.lastError === 'forbidden-merchant' || /^HTTP 403$/i.test(q.lastError || ''))));
  }
  function heldSales() {
    try { return window.KiwiCaisseHeldSales ? Number(window.KiwiCaisseHeldSales.count()) || 0 : 0; } catch (_) { return 0; }
  }
  function cashJournalStatus() {
    try { if (window.KiwiCashSessions && window.KiwiCashSessions.status) return window.KiwiCashSessions.status(); } catch (_) {}
    return { pendingCount: 0, pendingPairing: false, storageError: false };
  }
  function attemptTime(ts) {
    if (!ts) return '';
    try { return new Date(ts).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }); }
    catch (_) { return ''; }
  }
  function serverFailure(error) {
    return error === 'server-unreachable' || error === 'Failed to fetch' || error === 'Load failed' || error === 'network';
  }
  function status() {
    try {
      if (!refreshingStatus && window.KiwiLive?.refreshQueue) {
        refreshingStatus = true;
        Promise.resolve(window.KiwiLive.refreshQueue()).finally(function () { refreshingStatus = false; });
      }
    } catch (_) { refreshingStatus = false; }
    var d = document.getElementById('kiwi-net') || (function () {
      var s = document.createElement('button'); s.id = 'kiwi-net'; s.type = 'button';
      s.setAttribute('aria-live', 'polite');
      var host = railFoot();
      if (host) {
        /* Dernière ligne du pied, sous « Sortir » : une ligne d'état, pas une
           pastille posée par-dessus. Pastille de couleur + libellé. */
        s.style.cssText = 'width:100%;display:grid;grid-template-columns:8px minmax(0,1fr);align-items:center;' +
          'gap:10px;padding:10px 12px;border:1px solid transparent;border-radius:14px;text-align:left;' +
          'font-family:"Inter Tight",system-ui;background:transparent;transition:background .24s,border-color .24s,opacity .2s;cursor:pointer';
        s.innerHTML = '<i class="kn-dot" style="width:8px;height:8px;flex:0 0 8px;border-radius:50%"></i>' +
          '<span style="min-width:0"><b class="kn-txt" style="display:block;font-size:12px;line-height:1.2"></b>' +
          '<small class="kn-detail" style="display:block;margin-top:3px;font-size:10px;line-height:1.25;font-weight:500;opacity:.7"></small></span>';
        host.appendChild(s);
      } else {
        s.style.cssText = 'position:fixed;right:18px;bottom:210px;z-index:9998;padding:7px 10px;border-radius:999px;' +
          'font:600 11px/1.2 system-ui;color:white;box-shadow:0 4px 14px rgba(0,0,0,.18);pointer-events:auto';
        document.body.appendChild(s);
      }
      return s;
    })();
    if (d.dataset.syncing === '1') return;
    var q = { pending: 0, blocked: 0, storageError: false };
    try { if (window.KiwiLive?.queueStatus) q = window.KiwiLive.queueStatus(); } catch (_) {}
    var cashJournal = cashJournalStatus();
    var held = heldSales();
    var tone, label, detail;
    if (held) {
      /* Recorded on this till, refused by the queue (storage full). Not in q
         at all, so it is said first, with the one instruction that matters. */
      tone = '#9F3028';
      label = held + (held > 1 ? ' ventes non envoyées' : ' vente non envoyée');
      detail = (held > 1 ? 'Enregistrées sur cette caisse' : 'Enregistrée sur cette caisse') + ' · ne pas encaisser à nouveau';
    } else if (q.storageError || cashJournal.storageError) {
      tone = '#9F3028';
      label = 'Protection locale à vérifier';
      detail = 'À vérifier avec le support · rien n’est supprimé';
    } else if (cashJournal.repairRequired) {
      tone = '#9F3028';
      label = 'Journal caisse · preuve terminal refusée';
      detail = cashJournal.pendingCount + ' événement(s) conservé(s) · toucher pour réparer';
    } else if (cashJournal.pendingPairing) {
      tone = '#9F3028';
      label = 'Journal caisse · appairage requis';
      detail = cashJournal.pendingCount + ' événement(s) conservé(s)' + (q.pending ? ' · ' + q.pending + ' vente(s) à synchroniser' : ' · ventes synchronisées');
    } else if (!navigator.onLine) {
      tone = '#B85245';
      label = 'Hors ligne' + (q.pending ? ' · ' + q.pending + ' en attente' : '');
      detail = q.pending ? 'Opérations protégées sur cet appareil' : 'La caisse continue normalement';
    } else if (q.pending && pairingAuthFailure(q)) {
      tone = '#9F3028';
      probePairing();
      if (pairingLost === true && canRepair() && !pairingRepairing) {
        label = 'Caisse à réappairer · ' + q.pending + ' en attente';
        detail = 'Toucher pour saisir un code · rien n’est perdu';
      } else {
        label = 'Appairage à vérifier · ' + q.pending + ' en attente';
        detail = pairingRepairing ? 'Réactivation sécurisée en cours · opérations conservées'
          : pairingLost === false ? 'Preuve caisse valide · refus à diagnostiquer' : 'Vérification sécurisée en cours';
      }
      /* Repair only after the state endpoint explicitly proves the till cookie
         is absent/stale. The stable terminal proof is tried first; throttling
         prevents a denied terminal from creating another retry loop. */
      if (pairingLost === true && !pairingRepairing
          && (!pairingRepairAttemptedAt || Date.now() - pairingRepairAttemptedAt >= 60 * 1000)) {
        repairPairing(false).then(function () {
          if (window.KiwiLive && window.KiwiLive.flush) return window.KiwiLive.flush(true);
        }).then(status).catch(function () { status(); });
      }
    } else if (q.pending && q.lastStatus === 403 && q.lastError === 'employee-on-pause') {
      tone = '#A56A16';
      label = 'Employé en pause · ' + q.pending + ' en attente';
      detail = 'Reprenez le service pour transmettre · opérations conservées';
    } else if (q.pending && q.lastStatus === 403 && q.lastError === 'on-shift-service-required') {
      tone = '#A56A16';
      label = 'Service requis · ' + q.pending + ' en attente';
      detail = 'Ouvrez la caisse avec un employé en service';
    } else if (q.pending) {
      tone = '#A56A16';
      label = q.pending + ' opération' + (q.pending > 1 ? 's' : '') + ' à synchroniser';
      var attempted = attemptTime(q.lastAttemptAt);
      detail = q.sending ? 'Envoi sécurisé en cours'
        : serverFailure(q.lastError)
          ? 'Serveur non joignable' + (attempted ? ' · dernier essai ' + attempted : '') + ' · nouvel essai automatique'
          : q.lastError === 'timeout'
            ? 'Serveur trop lent' + (attempted ? ' · dernier essai ' + attempted : '') + ' · nouvel essai automatique'
            : 'En attente · toucher pour réessayer';
    } else if (cashJournal.pendingCount) {
      tone = '#A56A16';
      label = 'Journal caisse · synchronisation en attente';
      detail = cashJournal.pendingCount + ' événement(s) conservé(s) · reprise automatique';
    } else if (q.blocked) {
      var lang = 'fr';
      try { lang = localStorage.getItem('kiwiCaisseLang') || 'fr'; } catch (_) {}
      var pendingCopy = {"fr": ["Transmission des opérations conservées", "En attente d’envoi au propriétaire · copie locale conservée"], "en": ["Uploading preserved operations", "Waiting to send to the owner · local copy preserved"], "ar": ["إرسال العمليات المحفوظة", "في انتظار الإرسال إلى المالك · النسخة المحلية محفوظة"]};
      tone = 'var(--atlas)';
      label = (pendingCopy[lang] || pendingCopy.fr)[0] + ' · ' + q.blocked;
      detail = (pendingCopy[lang] || pendingCopy.fr)[1];
    } else {
      tone = '#287B55';
      label = 'Synchronisé';
      detail = q.engine === 'indexeddb' ? 'Opérations protégées hors ligne' : 'En ligne';
    }
    var dot = d.querySelector('.kn-dot'), txt = d.querySelector('.kn-txt'), sub = d.querySelector('.kn-detail');
    if (dot && txt) {
      /* Nominal : le pied reste calme — pastille verte, libellé discret. Les
         trois états anormaux réclament une action, donc la ligne se peint. */
      var nominal = tone === '#287B55' || tone === 'var(--atlas)';
      dot.style.background = tone;
      d.style.background = nominal ? 'transparent' : tone;
      d.style.borderColor = nominal ? 'transparent' : 'rgba(255,255,255,.14)';
      d.style.color = nominal ? '#6a6e6c' : '#F7F5F0';
      d.style.opacity = nominal ? '.78' : '1';
      /* Repeint toutes les 2 à 3 s : on n'écrit que ce qui change. Le même mot réécrit réveillait la page
         et repassait par le français avant d'être retraduit. */
      if (txt.__said !== label) txt.textContent = txt.__said = label;
      if (sub && sub.__said !== detail) sub.textContent = sub.__said = detail;
    } else {
      d.style.background = tone;
      d.textContent = label;
    }
    if (d.__said !== label + detail) { d.__said = label + detail; d.title = label + ' · ' + detail; }
    d.onclick = function () {
      if (d.dataset.syncing === '1') return;
      if (heldSales()) {
        var sent = 0;
        try { sent = window.KiwiCaisseHeldSales.retry(); } catch (_) {}
        if (heldSales()) toast('Toujours enregistrée sur cette caisse · nouvel essai automatique', 'warn');
        else if (sent) toast('Ventes transmises à la file d’envoi');
        status();
        return;
      }
      var qNow = { pending: 0, blocked: 0, storageError: false };
      try { if (window.KiwiLive && window.KiwiLive.queueStatus) qNow = window.KiwiLive.queueStatus(); } catch (_) {}
      var journalNow = cashJournalStatus();
      if (!qNow.pending && !qNow.blocked && !qNow.storageError) {
        if (journalNow.storageError) toast('Journal caisse non enregistré · stockage local à vérifier, gardez cette page ouverte', 'danger');
        else if (journalNow.repairRequired) {
          d.dataset.syncing = '1';
          repairPairing(true, true).then(function (result) {
            if (result && result.pad) return;
            if (window.KiwiCashSessions && window.KiwiCashSessions.retry) return window.KiwiCashSessions.retry();
          }).catch(function () {
            toast('Réparation impossible · événements conservés, contactez le support', 'danger');
          }).finally(function () { delete d.dataset.syncing; status(); });
          return;
        }
        else if (journalNow.pendingPairing) toast('Appairez cette caisse pour transmettre son journal · événements conservés', 'warn');
        else if (journalNow.pendingCount) toast('Journal caisse en attente · reprise automatique, événements conservés', 'warn');
        status();
        return;
      }
      if (qNow.blocked) {
        var dialog = document.createElement('dialog');
        dialog.style.cssText = 'max-width:min(620px,90vw);max-height:80vh;overflow:auto;border:1px solid #9F3028;border-radius:16px;padding:24px';
        var title = document.createElement('h2');
        title.textContent = qNow.blocked + ' opération(s) à transmettre au propriétaire';
        dialog.appendChild(title);
        (qNow.blockedEntries || []).forEach(function (b) {
          var line = document.createElement('p');
          line.textContent = b.id + ' · ' + (Number(b.amountCents)/100).toFixed(2) + ' MAD · ' + b.method
            + ' · ' + new Date(b.ts).toLocaleString() + ' · ' + b.reason;
          dialog.appendChild(line);
        });
        var close = document.createElement('button'); close.textContent = 'Fermer';
        close.onclick = function () { dialog.close(); }; dialog.appendChild(close);
        dialog.addEventListener('close', function () { dialog.remove(); });
        document.body.appendChild(dialog); dialog.showModal();
        return;
      }
      if (!navigator.onLine) {
        toast('Appareil hors ligne · connexion Internet requise', 'warn');
        status();
        return;
      }
      d.dataset.syncing = '1';
      if (dot) dot.style.background = '#F2A900';
      d.style.background = '#A56A16';
      d.style.borderColor = 'rgba(255,255,255,.14)';
      d.style.color = '#F7F5F0';
      d.style.opacity = '1';
      if (txt) txt.textContent = 'Synchronisation en cours…';
      if (sub) sub.textContent = 'Envoi des opérations au serveur…';
      if (txt) txt.__said = ''; if (sub) sub.__said = '';   // status() réécrira la ligne, même si l'état est le même qu'avant
      var flushPromise;
      try {
        /* A 401/403 is not a connectivity problem. First renew the secure till
           proof, then replay the exact same durable receipt IDs. */
        if (qNow.pending && pairingAuthFailure(qNow) && pairingLost === true) {
          if (sub) sub.textContent = 'Réactivation sécurisée de cette caisse…';
          flushPromise = repairPairing(true, true).then(function (result) {
            /* The interactive fallback has only OPENED the six-digit pad. It
               has not restored the httpOnly till proof yet. Replaying the
               queue here produced the second 403 visible in ticket #0077.
               submit() in caisse-pairing owns replay after redemption. */
            if (result && result.pad) return { waitingForPairCode: true };
            return (window.KiwiLive && window.KiwiLive.flush) ? window.KiwiLive.flush(true) : Promise.resolve();
          });
        } else {
          flushPromise = (window.KiwiLive && window.KiwiLive.flush)
            ? (qNow.blocked && window.KiwiLive.retryBlockedSales
              ? window.KiwiLive.retryBlockedSales().then(function () { return window.KiwiLive.flush(true); })
              : window.KiwiLive.flush(true))
            : Promise.resolve();
        }
      } catch (err) {
        flushPromise = Promise.reject(err);
      }
      Promise.resolve(flushPromise).then(function (result) {
        delete d.dataset.syncing;
        if (result && result.waitingForPairCode) {
          status();
          return;
        }
        var after = { pending: 0, blocked: 0, storageError: false };
        try { if (window.KiwiLive && window.KiwiLive.queueStatus) after = window.KiwiLive.queueStatus(); } catch (_) {}
        var journalAfter = cashJournalStatus();
        if (!after.pending && !after.blocked && !after.storageError && journalAfter.storageError) {
          toast('Ventes transmises · protection du journal caisse à vérifier', 'danger');
        } else if (!after.pending && !after.blocked && !after.storageError && journalAfter.pendingCount) {
          toast(journalAfter.pendingPairing ? 'Ventes transmises · journal caisse en attente d’appairage' : 'Ventes transmises · journal caisse encore en attente', 'warn');
        } else if (!after.pending && !after.blocked && !after.storageError) {
          pairingLost = false;
          toast('Synchronisation réussie · opérations transmises');
        } else if (pairingAuthFailure(after)) {
          toast('Autorisation caisse refusée · vérification de l’appairage', 'danger');
        } else if (after.lastStatus === 403 && after.lastError === 'employee-on-pause') {
          toast('Employé en pause · reprenez le service avant de transmettre', 'warn');
        } else if (after.lastStatus === 403 && after.lastError === 'on-shift-service-required') {
          toast('Employé en service requis pour transmettre cette vente', 'warn');
        } else if (after.lastStatus >= 500) {
          toast('Serveur momentanément indisponible (' + after.lastStatus + ') · réessai automatique', 'warn');
        } else if (serverFailure(after.lastError)) {
          toast('Serveur non joignable · opérations conservées, nouvel essai automatique', 'warn');
        } else if (after.lastError === 'timeout') {
          toast('Serveur trop lent · opérations conservées, nouvel essai automatique', 'warn');
        } else if (after.lastError) {
          toast('Synchronisation en attente · ' + after.lastError, 'warn');
        }
        status();
      }).catch(function (err) {
        delete d.dataset.syncing;
        if (err && (err.status === 401 || err.status === 403)) {
          /* « Ouvrez cette caisse depuis le tableau de bord » envoyait le
             commerçant chercher un ordinateur pendant le service. Ce terminal
             peut se réappairer tout seul avec un code à six chiffres : on
             ouvre le pavé plutôt que de le renvoyer ailleurs. */
          pairingLost = true;
          if (canRepair()) {
            try { window.KiwiCaissePairing.repairWithCode(); } catch (_) {}
          } else {
            toast('Réappairage requis · ouvrez cette caisse depuis le tableau de bord. Les opérations restent conservées.', 'danger');
          }
        } else {
          toast('Échec de synchronisation · ' + (err && err.message || 'erreur réseau'), 'danger');
        }
        status();
      });
    };
  }
  window.addEventListener('online', status);
  window.addEventListener('offline', status);
  window.addEventListener('kiwi:sale-queue', status);
  window.addEventListener('kiwi:held-sales', status);
  window.addEventListener('kiwi:outbox', status);
  window.addEventListener('kiwi:cash-sessions', status);
  window.addEventListener('kiwi:cash-sessions-ready', status);
  window.setInterval(status, 5000);

  /* The 14 vertical POS screens originally shipped a clickable "simulate
     outage" control backed by an in-memory boolean. In production that boolean
     did not follow navigator.onLine, so a real Wi-Fi loss still looked online
     to payment guards. Keep manual simulation for localhost demos only; on a
     real/paired till, drive every mounted vertical from the browser signal. */
  function realTill() {
    try {
      return !!window.KiwiEnv?.isReal?.() || !!window.KiwiPlatform?.isPaired?.() || !!JSON.parse(localStorage.getItem('kiwiPairedVenue') || 'null');
    } catch (_) { return false; }
  }
  function netButtons() {
    return Array.prototype.slice.call(document.querySelectorAll('button[title="Simuler une coupure réseau"], button[data-kiwi-real-net]'));
  }
  function syncVerticalNetwork() {
    if (!realTill()) return;
    var shouldBeOffline = !navigator.onLine;
    netButtons().forEach(function (b) {
      b.dataset.kiwiRealNet = '1';
      b.title = shouldBeOffline ? 'Connexion indisponible' : 'Connexion active';
      b.setAttribute('aria-label', b.title);
      b.style.cursor = 'default';
      if (b.classList.contains('is-off') === shouldBeOffline) return;
      b.dataset.kiwiNetworkSync = '1';
      try { b.click(); } catch (_) {}
      delete b.dataset.kiwiNetworkSync;
    });
  }
  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest && e.target.closest('button[title="Simuler une coupure réseau"], button[data-kiwi-real-net]');
    if (!b || !realTill() || b.dataset.kiwiNetworkSync === '1') return;
    e.preventDefault();
    e.stopImmediatePropagation();
    syncVerticalNetwork();
  }, true);
  window.addEventListener('online', syncVerticalNetwork);
  window.addEventListener('offline', syncVerticalNetwork);
  function watchVerticals() {
    syncVerticalNetwork();
    try { new MutationObserver(syncVerticalNetwork).observe(document.body, { childList: true, subtree: true }); } catch (_) {}
  }
  if (document.readyState !== 'loading') watchVerticals();
  else document.addEventListener('DOMContentLoaded', watchVerticals);

  window.KiwiNetworkState = { sync: syncVerticalNetwork, isRealTill: realTill };
  if (document.readyState !== 'loading') status();
  else document.addEventListener('DOMContentLoaded', status);
})();
