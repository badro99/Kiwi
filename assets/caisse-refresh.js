/* ═══════════════════════════════════════════════════════════════════════════
 * Kiwi · RAFRAÎCHIR — un bouton, toutes les caisses.
 * ---------------------------------------------------------------------------
 * Une caisse de comptoir reste ouverte des jours. Entre-temps le tableau de
 * bord a importé un inventaire, l'autre poste a vendu, l'opérateur a allumé un
 * module, une commande en ligne est tombée. La page, elle, montre encore ce
 * qu'elle avait lu à l'ouverture. Les modules se relisent bien tout seuls — au
 * retour sur l'onglet, avec 20 s de délai de garde — mais un plein écran de
 * caisse ne « revient » jamais sur son onglet : il n'en a pas quitté. D'où ce
 * bouton, et d'où le fait qu'il pose la question TOUT DE SUITE, sans délai.
 *
 * Ce qu'il relit vraiment, quand le magasin est réel :
 *   · l'inventaire            KiwiBoutiqueCatalog.sync()   → /api/catalog
 *   · les documents magasin   KiwiCloudDoc.pullAll()       → /api/store
 *     (plan de salle, classeur du jour… selon le métier)
 *   · les commandes en ligne  KiwiOrderInbox.refresh()     → /api/order/queue
 *   · les modules et les PIN  KiwiConfig.reload()          → /api/config
 * Chaque module absent de ce métier est simplement sauté.
 *
 * Le bouton recharge maintenant la page comme le bouton du navigateur. La
 * caisse sauvegarde déjà le service sur `beforeunload`, donc le rechargement
 * bénéficie du même filet que Chrome sans exiger sa barre d'outils.
 *
 * Et il ne ment pas. « Déjà à jour » n'est affiché que si au moins un appel a
 * VRAIMENT eu une réponse : sinon le message dit que le serveur n'a pas
 * répondu, et que ce qui est à l'écran reste ce que sait cette tablette. Un
 * commerçant qui lit « à jour » alors que le réseau est tombé prend une
 * décision sur une information fausse — c'est précisément ce qu'un bouton de
 * synchronisation doit rendre impossible.
 * ═══════════════════════════════════════════════════════════════════════════ */
/* Two files merged into one on 21 October. Each part stays isolated: an error
   thrown while the first loads is reported, as a separate file would report it,
   and the second part still runs. */
try { (function () {
  'use strict';

  var ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"'
    + ' stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
    + '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/>'
    + '<path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/></svg>';

  function css() {
    if (document.getElementById('kx-refresh-css')) return;
    var st = document.createElement('style');
    st.id = 'kx-refresh-css';
    /* Le bouton emprunte la classe de son voisin « Verrouiller » : il vit dans
     * le même pied de rail, sur seize métiers dont chacun a son propre préfixe.
     * Copier la classe est ce qui le fait ressembler EXACTEMENT au bouton d'à
     * côté partout, sans une ligne de CSS par métier. Ne reste ici que ce qui
     * lui est propre : le tour qui tourne, et l'état occupé. */
    st.textContent = [
      '.kx-refresh { cursor: pointer; }',
      '.kx-refresh[disabled] { cursor: default; opacity: 0.6; }',
      '.kx-refresh.is-busy svg { animation: kx-spin 900ms linear infinite; transform-origin: 50% 50%; }',
      '@keyframes kx-spin { to { transform: rotate(360deg); } }',
      '@media (prefers-reduced-motion: reduce) { .kx-refresh.is-busy svg { animation: none; } }',
    ].join('\n');
    document.head.appendChild(st);
  }

  /* Une caisse APPAIRÉE est un vrai commerce, par définition : le code à six
   * chiffres l'a liée à un établissement nommé. KiwiEnv.isReal() ne connaît que
   * le domaine et la session marchande — il ignore l'appairage, et c'est le seul
   * module de la caisse à s'en contenter. Résultat : une caisse liée à sa
   * boutique mais sans session ouverte répondait « rien à synchroniser » à
   * chaque appui sur « Rafraîchir ». Même prédicat que partout ailleurs. */
  function real() {
    try {
      if (window.KiwiEnv && window.KiwiEnv.isReal && window.KiwiEnv.isReal()) return true;
      if (window.KiwiPlatform && typeof window.KiwiPlatform.isPaired === 'function') return window.KiwiPlatform.isPaired();
      return !!JSON.parse(localStorage.getItem('kiwiPairedVenue') || 'null');
    } catch (_) { return false; }
  }

  /* ── la synchro ───────────────────────────────────────────────────────────
   * Tout en parallèle : ces quatre appels ne dépendent pas les uns des autres,
   * et le commerçant attend devant l'écran. Aucun ne peut faire échouer le
   * bouton — chacun se rabat sur « je n'ai rien appris ». */
  var busy = null, TASK_MS = 20000;

  function run() {
    if (busy) return busy;                     // double tap = un seul aller-retour
    if (!real()) {
      return Promise.resolve({ real: false, reached: false, changed: [], orders: -1 });
    }

    var changed = [];
    /* `label` nul = l'appel compte pour joindre le serveur, mais n'a rien à
     * annoncer. La config répond « oui je t'ai répondu », pas « quelque chose a
     * changé » : l'afficher ferait dire « modules à jour » à chaque appui, ce
     * qui ne veut plus rien dire au bout de trois fois. */
    function task(label, fn) {
      var p;
      try { p = fn(); } catch (_) { return Promise.resolve(null); }
      if (!p || typeof p.then !== 'function') return Promise.resolve(null);
      return capped(p.then(function (v) { if (v === true && label) changed.push(label); return v; }), null);
    }
    /* Aucun module ne retient le tour. Passé TASK_MS sans réponse il compte pour
     * « rien appris » : sans cette borne, un seul appel muet gardait `busy`
     * pour toujours, et le rafraîchissement automatique ne repartait plus
     * avant le rechargement de la caisse. */
    function capped(p, fallback) {
      return new Promise(function (resolve) {
        var t = setTimeout(function () { resolve(fallback); }, TASK_MS);
        p.then(function (v) { clearTimeout(t); resolve(v); },
          function () { clearTimeout(t); resolve(fallback); });
      });
    }

    var cat = window.KiwiBoutiqueCatalog;
    var doc = window.KiwiCloudDoc;
    var box = window.KiwiOrderInbox;
    var cfg = window.KiwiConfig;
    /* La carte du restaurant/café. Elle ne passe pas par KiwiCloudDoc — elle se
     * lit sur /api/menu, publique — donc pullAll() ne la ramène pas et
     * « Rafraîchir » la laissait derrière. C'est pourtant le geste exact du
     * serveur à qui le patron vient de dire « j'ai changé le prix du tajine ». */
    var carte = window.KiwiCaisseCarte;

    busy = Promise.all([
      cat && cat.sync ? task('inventaire', function () { return cat.sync(); }) : null,
      doc && doc.pullAll ? task('documents', function () { return doc.pullAll(); }) : null,
      carte && carte.fetch ? task('carte', function () { return carte.fetch(); }) : null,
      cfg && cfg.reload ? task(null, function () { return cfg.reload(); }) : null,
      box && box.refresh
        ? capped(Promise.resolve().then(function () { return box.refresh(); }), -1)
        : Promise.resolve(-1),
    ]).then(function (r) {
      /* Les rangs suivent l'ordre du tableau ci-dessus : inventaire, documents,
       * carte, config, commandes. Toute insertion les décale — c'est pour ça
       * qu'ils sont nommés ici plutôt que lus à la volée plus bas. */
      var configOk = r[3] === true;
      var orders = typeof r[4] === 'number' ? r[4] : -1;
      /* « Joint » veut dire : une réponse est revenue du serveur. /api/config
       * répond à toute caisse appairée, la file de commandes seulement si le
       * module est allumé — d'où les deux, plus toute donnée qui a bougé. */
      var reached = configOk || orders >= 0 || changed.length > 0;
      repaint();
      return { real: true, reached: reached, changed: changed, orders: orders };
    }).then(function (out) { busy = null; return out; },
      function () { busy = null; return { real: true, reached: false, changed: [], orders: -1 }; });

    return busy;
  }

  /* Le métier ouvert se redessine avec ce qui vient d'arriver. onShow() est
   * déjà le geste « on revient sur cet écran » que chaque module sait faire ;
   * le catalogue, lui, prévient ses abonnés tout seul en fusionnant. */
  function repaint() {
    try {
      var d = window.KiwiPosDispatch;
      if (d && d.repaint) d.repaint();
    } catch (_) {}
  }

  /* La phrase, séparée de son affichage : c'est LA règle d'honnêteté du bouton,
   * et une fonction pure se laisse vérifier (tools/caisse-refresh-test.js).
   * « Déjà à jour » est la seule sortie qui affirme quelque chose sur le monde ;
   * elle ne doit sortir d'ici que derrière `reached`. */
  function message(out) {
    if (!out || !out.real) return "Démo locale, il n'y a pas de serveur à interroger";
    if (!out.reached) return "Serveur injoignable, l'écran garde ce que sait cette tablette";
    var bits = [];
    var ch = out.changed || [];
    if (ch.length) bits.push(ch.join(', ') + ' à jour');
    if (out.orders > 0) bits.push(out.orders + (out.orders > 1 ? ' nouvelles commandes' : ' nouvelle commande'));
    return bits.length ? 'Rafraîchi · ' + bits.join(' · ') : 'Déjà à jour';
  }

  /* ── le bouton ──────────────────────────────────────────────────────────── */
  function reloadPage() {
    window.location.reload();
  }

  function click(btn) {
    if (btn.disabled) return;
    btn.disabled = true;
    btn.classList.add('is-busy');
    reloadPage();
  }

  function make(className, label) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = (className ? className + ' ' : '') + 'kx-refresh';
    b.title = (globalThis.window?.KiwiCaisseLang || { tr: s => s }).tr('Recharger la caisse · dépannage uniquement, synchronisation automatique');
    /* Pas d'aria-label : le nom est le mot affiché (« Rafraîchir », traduit),
       le title en donne le détail. Un nom qui ne contient pas le mot visible
       trompe la commande vocale (axe, label-content-name-mismatch). */
    b.innerHTML = ICON + '<span>' + label + '</span>';
    b.addEventListener('click', function () { click(b); });
    return b;
  }

  /* Monte le bouton dans un écran de caisse. Deux formes rencontrées :
   *   · les métiers (pos-*.js) et le pressing : un pied de rail où vit
   *     « Verrouiller » (#xx-lock). On se pose juste avant, en copiant sa
   *     classe — donc au même format, quel que soit le préfixe du métier.
   *   · le restaurant : .quick-actions et ses .qa-btn.
   * Idempotent : rappeler mount() sur un écran déjà servi ne fait rien. */
  function mount(root) {
    if (!root || root.querySelector('.kx-refresh')) return null;
    css();

    var lock = root.querySelector('button[id$="-lock"]');
    if (lock && lock.parentNode) {
      var cls = (lock.className || '').replace(/\bkx-refresh\b/g, '').trim();
      var b = make(cls, 'Rafraîchir');
      lock.parentNode.insertBefore(b, lock);
      return b;
    }

    var qa = root.querySelector('.quick-actions');
    if (qa) {
      var q = make('qa-btn ghost', 'Rafraîchir');
      qa.insertBefore(q, qa.firstChild);
      return q;
    }
    return null;
  }

  window.KiwiCaisseRefresh = { run: run, mount: mount, message: message, reload: reloadPage };
  var autoTimer = null, autoDelay = 30000;
  /* Un poke de la socket dit « quelque chose a bougé quelque part », pas « tout
   * a changé ». Il relançait pourtant ce rafraîchissement complet (une vingtaine
   * de documents, le catalogue, la config, la file) : chez Santos, le bail du
   * hub réveillait la socket toutes les 15 s, 22 requêtes à chaque fois
   * (5 déc. 2026). Un poke n'en relance donc qu'un par 30 s ; ceux qui tombent
   * entre-temps attendent la fin de l'intervalle et n'en font qu'un. Les
   * modules qui doivent réagir tout de suite (file des commandes, salle, ventes)
   * écoutent le poke eux-mêmes. */
  var lastAutoRun = 0, PUSH_GAP_MS = 30000, FOCUS_GAP_MS = 15000, pushTimer = null, pushAt = 0;
  /* Socket ouverte : chaque changement arrive avec son nom, la relève complète
   * n'est plus qu'un filet. */
  function pushed() { var p = window.KiwiPoll; return !!(p && p.pushed && p.pushed()); }
  function scheduleAutoRefresh() {
    if (autoTimer) clearTimeout(autoTimer);
    autoTimer = null;
    if (!document.hidden) {
      autoTimer = setTimeout(autoRefresh, window.KiwiPoll?.delay(autoDelay) ?? autoDelay);
      if (autoTimer && autoTimer.unref) autoTimer.unref();
    }
  }
  function autoRefresh() {
    if (autoTimer) clearTimeout(autoTimer);
    autoTimer = null;
    if (document.hidden) return;
    if (navigator.onLine === false || (new URLSearchParams(location.search).get('op') === '1' && !window.KiwiTillServiceReady)) {
      scheduleAutoRefresh(); return;
    }
    lastAutoRun = Date.now();
    if (pushTimer) { clearTimeout(pushTimer); pushTimer = null; }
    Promise.resolve(run()).then(function (out) {
      autoDelay = out && ((out.changed || []).length || out.orders > 0) ? 30000 : Math.min(pushed() ? 300000 : 120000, autoDelay * 2);
      var locked = ['pin-screen', 'clockin-screen'].some(function (id) {
        var el = document.getElementById(id);
        return el && el.style.display !== 'none';
      });
      if (locked || window.KiwiTillServiceReady === false) autoDelay = 300000;
    }).catch(function () { autoDelay = Math.min(120000, autoDelay * 2); }).then(scheduleAutoRefresh);
  }
  function wakeAutoRefresh() {
    autoDelay = 30000;
    autoRefresh();
  }
  /* Pas de relève complète moins de `gap` après la précédente : elle attend la
     fin de ce délai, et ne se perd pas. De deux rendez-vous, le plus proche. */
  function wakeWithin(gap) {
    var at = lastAutoRun + gap, wait = at - Date.now();
    if (wait <= 0 || document.hidden) { wakeAutoRefresh(); return; }
    if (pushTimer && pushAt <= at) return;
    if (pushTimer) clearTimeout(pushTimer);
    pushAt = at;
    pushTimer = setTimeout(function () { pushTimer = null; wakeAutoRefresh(); }, wait);
  }
  /* Revenir sur la fenêtre relisait toute la caisse à chaque aller-retour. */
  function wakeFromFocus() { wakeWithin(FOCUS_GAP_MS); }
  /* Déverrouiller une caisse qui vient de s'ouvrir : tous ses documents ont
   * une seconde. On ne les redemande pas, on repart seulement sur 30 s. La file
   * des commandes, elle, est relue : verrouillée, la caisse ne la regardait plus
   * que toutes les cinq minutes, et cette lecture la remet sur 6 s. Sans elle,
   * une table ouverte sur le téléphone attendait aussi longtemps ici. */
  function wakeUnlocked() {
    var doc = window.KiwiCloudDoc, box = window.KiwiOrderInbox;
    if (!(doc && doc.readWithin && doc.readWithin(15000))) { wakeAutoRefresh(); return; }
    if (box && box.refresh && real()) Promise.resolve(box.refresh()).catch(function () {});
    autoDelay = 30000; scheduleAutoRefresh();
  }
  /* La socket a dit CE QUI a bougé : on ne relit que ça, tout de suite. Une
   * vente au comptoir relançait sinon les vingt-trois lectures ci-dessus. Les
   * commandes, la salle et les ventes ont leurs propres lecteurs. */
  function runOnly(names) {
    var has = function (n) { return names.indexOf(n) >= 0; };
    var doc = window.KiwiCloudDoc, cat = window.KiwiBoutiqueCatalog, carte = window.KiwiCaisseCarte, cfg = window.KiwiConfig;
    var quiet = function (fn) { try { return Promise.resolve(fn()).catch(function () { return false; }); } catch (_) { return Promise.resolve(false); } };
    if (cfg && cfg.reload && (has('config') || has('team'))) quiet(function () { return cfg.reload(); });
    if (carte && carte.team && (has('attendance') || has('team'))) quiet(function () { return carte.team(); });
    return Promise.all([
      doc && doc.pullAll ? quiet(function () { return doc.pullAll(names); }) : false,
      cat && cat.sync && has('stock') ? quiet(function () { return cat.sync(); }) : false,
      carte && carte.fetch && has('menu') ? quiet(function () { return carte.fetch(); }) : false,
    ]).then(function (r) { if (r.indexOf(true) >= 0) repaint(); });
  }
  function wakeFromPush(e) {
    var fromSocket = e && e.detail && e.detail.source === 'socket';
    var names = fromSocket && e.detail.features;
    if (names && names.length) { if (!document.hidden && real()) runOnly(names); return; }
    if (fromSocket) wakeWithin(PUSH_GAP_MS); else wakeAutoRefresh();
  }
  window.addEventListener('online', wakeAutoRefresh);
  window.addEventListener('focus', wakeFromFocus);
  document.addEventListener('visibilitychange', wakeFromFocus);
  document.addEventListener('kiwi-paired', wakeAutoRefresh);
  document.addEventListener('kiwi:caisse-service-ready', wakeUnlocked);
  document.addEventListener('kiwi:request-wake', wakeFromPush);
  scheduleAutoRefresh();
})(); } catch (e) { setTimeout(function () { throw e; }); }
/* Kiwi · shared attendance-code generator for every specialist caisse. */
(function () {
  'use strict';
  var veil = null, timer = null, expiresTs = 0;

  function merchant() {
    try {
      if (window.KiwiPlatform && typeof window.KiwiPlatform.pairedMerchant === 'function') {
        return window.KiwiPlatform.pairedMerchant();
      }
      var p = JSON.parse(localStorage.getItem('kiwiPairedVenue') || 'null');
      return String((p && (p.merchant || p.venueId || p.id)) || '');
    } catch (_) { return ''; }
  }
  function real() {
    try { return !!((window.KiwiEnv && window.KiwiEnv.isReal && window.KiwiEnv.isReal()) || merchant()); }
    catch (_) { return false; }
  }
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function clock(ts, fallback) {
    return Number(ts) ? new Date(Number(ts)).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : fallback;
  }
  /* Pointage envoyé plus tard depuis le téléphone : le délai déclaré reste
     visible pour que le gérant puisse le questionner. */
  function deferredNote(entry) {
    var ms = Math.max(Number(entry && entry.inDeferredMs) || 0, Number(entry && entry.outDeferredMs) || 0);
    /* Départ oublié : le serveur a fermé le service au plafond quotidien (functions/api/employee/_attendance.js). */
    if (entry && entry.autoClosed) {
      var l2 = String((document.documentElement && document.documentElement.lang) || 'fr').slice(0, 2);
      return '<div class="team-meta" data-kx-autoclosed>' + esc(l2 === 'ar' ? 'نسي تسجيل الانصراف · أُغلقت الخدمة عند الحد اليومي، للمراجعة'
        : l2 === 'en' ? 'Forgotten clock-out · shift closed at the daily maximum, to check'
        : 'Départ oublié · service fermé au plafond quotidien, à vérifier') + '</div>';
    }
    if (!ms) return '';
    var total = Math.max(1, Math.round(ms / 60000)), h = Math.floor(total / 60), m = total % 60;
    var lang = String((document.documentElement && document.documentElement.lang) || 'fr').slice(0, 2);
    var text = lang === 'ar' ? 'أُرسل لاحقاً من الهاتف · التأخير المصرَّح به ' + (h ? h + ' س ' + m + ' د' : m + ' د')
      : lang === 'en' ? 'Sent later from the phone · declared delay ' + (h ? h + ' h ' + m + ' min' : m + ' min')
      : 'Envoyé plus tard depuis le téléphone · délai déclaré ' + (h ? h + ' h ' + String(m).padStart(2, '0') : m + ' min');
    return '<div class="team-meta" data-kx-deferred>' + esc(text) + '</div>';
  }
  function renderHistory(entries) {
    var host = veil && veil.querySelector('[data-kx-attendance-history]');
    if (!host) return;
    var rows = (Array.isArray(entries) ? entries : []).slice(0, 5);
    host.innerHTML = rows.length ? '<div class="team-section-label">Derniers pointages</div>' + rows.map(function (entry) {
      return '<div style="padding:9px 0;border-bottom:1px solid var(--line);font-size:12px;"><div style="display:flex;justify-content:space-between;gap:12px;"><b>'
        + esc(entry.name || 'Employé') + '</b><span>' + esc(clock(entry.inTs, '·')) + ' → '
        + esc(clock(entry.outTs, 'En service')) + '</span></div>' + deferredNote(entry) + '</div>';
    }).join('') : '<div class="team-meta">Aucun pointage enregistré.</div>';
  }
  function renderExpiry() {
    var label = veil && veil.querySelector('[data-kx-attendance-expiry]');
    if (!label) return;
    var remaining = Math.max(0, expiresTs - Date.now());
    if (!remaining) { label.textContent = (globalThis.window?.KiwiCaisseLang || { tr: s => s }).tr('Code expiré · générez-en un nouveau'); return; }
    var seconds = Math.ceil(remaining / 1000);
    label.textContent = 'Valide encore ' + Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
  }
  function refreshHistory() {
    var id = merchant();
    if (!id) return Promise.resolve();
    return fetch('/api/team/live?merchant=' + encodeURIComponent(id), {
      credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' },
    }).then(function (response) { return response.ok ? response.json() : null; })
      .then(function (data) { if (data && data.merchant === id) renderHistory(data.recentAttendance); })
      .catch(function () {});
  }
  function generate() {
    var id = merchant();
    var value = veil.querySelector('[data-kx-attendance-value]');
    var button = veil.querySelector('[data-kx-attendance-new]');
    value.textContent = '······'; button.disabled = true;
    return fetch('/api/team/live', {
      method: 'POST', credentials: 'same-origin', cache: 'no-store',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ merchant: id, action: 'generate-attendance-code' }),
    }).then(function (response) {
      return response.json().catch(function () { return {}; }).then(function (data) {
        if (!response.ok) throw new Error(data.error || 'attendance-code-write-failed');
        value.textContent = String(data.code || '').replace(/(.{3})/, '$1 ');
        expiresTs = Number(data.expiresTs) || 0; renderExpiry();
        if (timer) clearInterval(timer);
        timer = setInterval(renderExpiry, 1000);
      });
    }).catch(function () {
      value.textContent = (globalThis.window?.KiwiCaisseLang || { tr: s => s }).tr('Erreur');
      veil.querySelector('[data-kx-attendance-expiry]').textContent = (globalThis.window?.KiwiCaisseLang || { tr: s => s }).tr('Code non généré · vérifiez la connexion');
    }).then(function () { button.disabled = false; });
  }
  function close() {
    if (veil) veil.classList.remove('is-open');
    if (timer) clearInterval(timer);
    timer = null;
  }
  function open() {
    if (!veil) {
      veil = document.createElement('div'); veil.className = 'modal-veil'; veil.id = 'kx-attendance-code-modal';
      veil.innerHTML = '<div class="modal" role="dialog" aria-modal="true" aria-labelledby="kx-attendance-title" style="max-width:420px;text-align:center;">'
        + '<h3 class="modal-title" id="kx-attendance-title">Code de pointage</h3><p class="modal-subtle">À saisir dans Kiwi Équipe pour pointer l’arrivée ou le départ.</p>'
        + '<div class="mono" data-kx-attendance-value style="font-size:54px;font-weight:760;letter-spacing:.16em;margin:28px 0 8px;">······</div>'
        + '<p class="modal-subtle" data-kx-attendance-expiry>Génération du code…</p><div data-kx-attendance-history style="margin-top:22px;text-align:left;"></div>'
        + '<div class="modal-actions is-visible"><button class="ma-btn primary" data-kx-attendance-new type="button">Nouveau code</button>'
        + '<button class="ma-btn secondary" data-kx-attendance-close type="button">Fermer</button></div></div>';
      veil.addEventListener('click', function (event) { if (event.target === veil) close(); });
      veil.querySelector('[data-kx-attendance-new]').addEventListener('click', generate);
      veil.querySelector('[data-kx-attendance-close]').addEventListener('click', close);
      document.body.appendChild(veil);
    }
    veil.classList.add('is-open'); generate(); refreshHistory();
  }
  function mount(root) {
    if (!root || !real() || root.querySelector('.kx-attendance-code')) return null;
    var lock = root.querySelector('button[id$="-lock"]');
    if (!lock || !lock.parentNode) return null;
    var button = document.createElement('button'); button.type = 'button';
    button.className = ((lock.className || '').trim() + ' kx-attendance-code').trim();
    button.setAttribute('aria-label', 'Code de pointage');
    button.innerHTML = '<i data-lucide="key-round"></i><span>Code de pointage</span>';
    button.addEventListener('click', open); lock.parentNode.insertBefore(button, lock);
    return button;
  }
  window.KiwiCaisseAttendanceCode = { mount: mount, open: open };
})();
