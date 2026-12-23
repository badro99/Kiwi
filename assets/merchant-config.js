/* Kiwi — merchant config consumer (client side of the operator console).
 *
 * Reads the per-merchant config an operator set in kiwi-admin.html:
 *   • features — modules toggled OFF (pricing/tier control) are hidden here.
 *   • pins     — the staff ROSTER ({ name, role }), never the four-digit codes.
 *
 * Fail-safe by design: if /api/config is missing (GitHub Pages, local static
 * server) or the request errors, NOTHING changes — every app keeps its current
 * hardcoded behavior. So this can ship to all surfaces without touching the demo.
 *
 * A module is hidden by tagging its entry point  data-feature="<key>"  in the
 * app; when the operator sets features[key] === false, every matching node is
 * hidden and  body.feat-off-<key>  is added (for CSS that needs it). Apps that
 * build nav dynamically can call  window.KiwiConfig.apply()  after rendering, or
 * listen for the  kiwi-config  event. The roster is exposed on
 * window.KiwiConfig.pins for the caisse/serveur to consult additively (never
 * replacing their defaults).
 *
 * IL N'Y A PLUS DE CODE DANS CETTE RÉPONSE. `pins` portait autrefois le code à
 * quatre chiffres lui-même, et chaque surface comparait dans le navigateur : le
 * code qui ouvre le tiroir-caisse vivait donc en clair dans la mémoire de la
 * page, à portée de n'importe quel script ou extension, et le service worker
 * pouvait le déposer dans le cache HTTP au passage. Le nom garde son rôle —
 * dire QUI est sur la liste — et « ce code est-il le bon ? » est désormais une
 * question posée à POST /api/pin/verify, qui répond par une identité et jamais
 * par un code. Ne remettez pas `pin`/`code` ici.
 * Vanilla, no deps, no innerHTML.
 */
(function () {
  'use strict';

  /* ── UN ?merchant= N'EST PAS UNE PREUVE ────────────────────────────────────
   * L'opérateur ouvre un client par « Ouvrir dashboard », c'est-à-dire par un
   * ?merchant=<slug> dans l'adresse. Ce paramètre était pris pour argent
   * comptant ET ÉCRIT dans kiwiLiveMerchant — la clé qui désigne le locataire
   * pour tout le reste : les ventes remontées, le rapport de journée, la
   * caisse appairée. Conséquence, chez n'importe qui : ouvrir une seule fois
   * une adresse portant le slug d'un autre commerce faisait basculer la
   * session entière sous ce slug, et elle y restait après la fermeture de
   * l'onglet. Observé sur le navigateur du propriétaire pendant la recette.
   *
   * Le paramètre vaut donc pour CETTE page, et rien de plus. Il ne s'écrit
   * nulle part tant que /api/me n'a pas confirmé que l'appelant est bien un
   * opérateur portant sur ce magasin — c'est identity.js qui appelle alors
   * confirmScope(). Un commerçant ordinaire qui atterrit sur une telle adresse
   * regarde une page qui ne lui répond pas, puis retrouve son magasin ; sa
   * session, elle, n'a pas bougé. */
  var urlScope = '';
  try { urlScope = new URLSearchParams(location.search).get('merchant') || ''; } catch (_) {}
  // A query parameter is only a request. It becomes a trusted target after
  // identity.js receives /api/me's operator-scoped response and calls
  // confirmScope(). This distinction lets owner-side writes name the selected
  // client without ever trusting a hand-written ?merchant= value.
  var scopeConfirmed = false;

  function merchant() {
    if (urlScope) return urlScope;
    try {
      var h = JSON.parse(localStorage.getItem('kiwiPairHandoff') || 'null');
      if (h && h.merchant) return h.merchant;
    } catch (_) {}
    try {
      var pv = JSON.parse(localStorage.getItem('kiwiPairedVenue') || 'null');
      if (pv && pv.merchant) return pv.merchant;
    } catch (_) {}
    try { return localStorage.getItem('kiwiLiveMerchant') || 'cafe-atlas'; } catch (_) { return 'cafe-atlas'; }
  }

  /* Le serveur a confirmé la portée : on peut l'inscrire. Appelé par
     identity.js quand /api/me répond operator + scoped. */
  function confirmScope(slug) {
    var s = String(slug || urlScope || '').trim();
    if (!s) return false;
    urlScope = s;
    scopeConfirmed = true;
    try { localStorage.setItem('kiwiLiveMerchant', s); } catch (_) {}
    return true;
  }

  /* `pins` is the ACTIVE store's staff list — the till pad's answer to "who is
   * standing here". `seenPins` is every roster this session has been handed,
   * across every store of this account, restricted to account owners.
   *
   * The dashboard needs the second one, but only to COUNT it: "has this account
   * configured anyone at all?", which is what decides whether its pad may refuse
   * a code. Which code is correct is settled by /api/pin/verify — neither list
   * carries one any more. */
  var cfg = { features: {}, pins: [], seenPins: [], type: '', plan: '', planExplicit: false, loaded: false,
    subscription: { state: 'unknown', active: true },
    accountPinsReady: false,
    apply: applyFeatures, syncPins: syncPins, syncType: syncType,
    newStore: registerNewStore, off: featureOff,
    /* Le slug serveur du magasin à l'écran. menu-catalog.js le demandait déjà
     * (`C.storeSlug`) — il n'a jamais été exposé, donc il retombait sur sa
     * propre re-slugification du nom, et la carte déménageait au premier
     * renommage. Une seule réponse à « où écrire », pour tout le monde. */
    storeSlug: storeSlug,
    /* Voir merchant() : un ?merchant= ne s'inscrit qu'une fois le serveur
       d'accord. identity.js est le seul appelant légitime. */
    confirmScope: confirmScope,
    /* Relire la config MAINTENANT. L'opérateur vient d'allumer un module pour ce
     * commerçant : sans ceci, la caisse ne l'apprend qu'au prochain chargement de
     * page — et une caisse de comptoir reste ouverte des jours entiers. */
    reload: function () { return fetchConfig(); } };
  window.KiwiConfig = cfg;
  cfg.slugNow = function () { return storeSlug() || merchant() || ''; };   // la clé du pays gardé hors ligne (kiwi-country.js)
  /* Hors du Maroc seulement : la devise et le ticket du pays (assets/kiwi-country.js,
     qui charge à son tour receipt-country.js). Un commerce marocain ne télécharge rien. */
  var countryLoading = false;
  function loadCountry(p) {
    if (countryLoading || !p || !p.currency || p.currency === 'MAD') return;
    countryLoading = true;
    var el = document.createElement('script'); el.src = 'assets/kiwi-country.js?v=5'; el.async = true;
    (document.head || document.documentElement).appendChild(el);
  }
  try { var cachedCountry = localStorage.getItem('kiwiCountry@' + cfg.slugNow()); if (cachedCountry) loadCountry(JSON.parse(cachedCountry)); } catch (_) {}

  /* Un module coupé par l'opérateur. `=== false` et rien d'autre : une clé
   * absente veut dire ALLUMÉ (c'est ce qui laisse les clients d'avant
   * intacts), et une config jamais reçue — pas de backend, hors ligne — ne
   * doit fermer aucune porte. */
  /* Team planning is part of Kiwi's core operating layer: `payroll:false`
   * only withholds pay figures (assets/team.js), it never removes scheduling.
   * Réservations obeys God mode again (14 Dec 2026, Athletica Wear): a new
   * store is born with it off, and `reservations:false` hides the sidebar
   * entry and its doors like any other module. */
  var HANDLER_ALIASES = {
    /* `nav-terminals` n'a jamais existé : la page s'ouvre par `nav-terminaux`
       (déduit de la clé). Les deux entrées qui restent sont celles de la
       fiche matériel de démonstration, que la porte doit couvrir aussi. */
    terminaux: ['terminal-catalog', 'add-terminal'],
    depenses: ['open-depenses'],
    orderpro: ['orderpro-tags', 'orderpro-guestpage'],
    crm: ['clients-directory'],
    loyalty: ['loyalty'],
    reservations: ['new-reservation'],
    kds: ['nav-kds', 'open-kds'],
    salle: ['tables'],
    tables: ['salle'],
    vrap: ['a-emporter', 'takeout'],
    waitlist: ['attente'],
    tableTransfer: ['table-transfer', 'caisse-transfer', 'deplacer-table'],
    'table-transfer': ['tableTransfer', 'caisse-transfer', 'deplacer-table'],
    tableMerge: ['table-merge', 'caisse-merge', 'fusionner-tables', 'fusionner'],
    'table-merge': ['tableMerge', 'caisse-merge', 'fusionner-tables', 'fusionner'],
    remboursement: ['refund', 'returns'],
    refund: ['remboursement'],
    cashMove: ['cash-move', 'mouvement-caisse'],
    'cash-move': ['cashMove', 'mouvement-caisse'],
    passation: ['shift-handoff'],
    openDrawer: ['open-drawer'],
    'open-drawer': ['openDrawer'],
  };

  /* La boutique en ligne est un module payant, éteint tant qu'un opérateur
     n'a pas écrit commerce: true (comme Order Pro côté serveur). */
  /* Dépenses (le registre du patron, assets/expenses/) : ouvert à tous les
     propriétaires depuis le 30 nov. 2026 ; seul un opérateur qui écrit
     expenses: false le coupe pour un commerçant. */
  function optInOff(key) {
    if (key === 'expenses') return !!(cfg.features && cfg.features.expenses === false);
    if (key === 'courseMenu') return !(cfg.features && cfg.features.courseMenu === true);   /* service par plats, God mode, éteint par défaut */
    return key === 'weborders' && !(cfg.features && cfg.features.commerce === true);
  }
  /* « Chèques et effets » tient le portefeuille marocain (LCN, banques du
     Maroc) : un commerce d'un autre pays ne le voit pas (CHICTRATEC SL,
     Espagne, 24 nov. 2026). Sans pays connu, rien ne change. */
  function foreignOff(key) {
    var c = cfg.countryProfile && cfg.countryProfile.code;
    return key === 'cheques' && !!c && c !== 'MA';
  }
  /* mallRestaurant (God mode, restaurant de centre commercial) : pas de salle,
     et une vente payée ne s'annule pas, elle se rembourse (counter-flow.js). */
  function featureOff(key) {
    if (key === 'payroll') return false;
    if (foreignOff(key)) return true;
    if (optInOff(key)) return true;
    if (cfg.features && cfg.features[key] === false) return true;
    var aliases = HANDLER_ALIASES[key];
    if (aliases && cfg.features) {
      for (var i = 0; i < aliases.length; i++) {
        if (cfg.features[aliases[i]] === false) return true;
      }
    }
    if (cfg.features && cfg.features.mallRestaurant === true && (key === 'salle' || key === 'cancelSale')) return true;
    return false;
  }

  var pinSeen = Object.create(null);
  function ownerRole(role) {
    var r = String(role || '').trim().toLowerCase();
    try { r = r.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch (_) {}
    return /^(owner|proprietaire|direction|patron)$/.test(r);
  }
  function rememberPins(list) {
    if (!Array.isArray(list)) return;
    list.forEach(function (x) {
      /* `seenPins` crosses store boundaries, so it must contain account owners
       * only. Managers remain in cfg.pins, the active store's roster. */
      if (!ownerRole(x && x.role)) return;
      /* Dédoublonné par personne, plus par code : le code n'arrive plus. Un
       * patron présent dans deux boutiques ne compte donc qu'une fois, ce qui
       * est bien ce que « ce compte a-t-il quelqu'un de configuré ? » demande. */
      var key = String((x && x.name) || '').trim().toLowerCase() + '|' + String((x && x.role) || '').trim().toLowerCase();
      if (pinSeen[key]) return;
      pinSeen[key] = 1;
      cfg.seenPins.push({ name: (x && x.name) || '', role: (x && x.role) || '' });
    });
  }

  /* ── WHICH store is on screen ──────────────────────────────────────────────
   * One login can hold several établissements — a boutique and a restaurant —
   * and each is its own store: its own type, its own modules, its own staff, its
   * own till, its own money. The session says who is signed in; it cannot say
   * which shop they are currently looking at. So every sync names the active
   * store, and the server accepts the name only after checking the store really
   * belongs to that account.
   *
   * Without this the server had one slug per LOGIN, so a client who added a
   * second shop had its type overwrite the first shop's and its staff PINs merge
   * into one list. Empty on the caisse/serveur (no venue engine) and before the
   * venue engine settles — both fall back to the session-derived slug, which is
   * exactly the old behaviour. */
  function slugMerchant(s) {
    return String(s || '')
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .toLowerCase().trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }
  /* Two venue ids are synthetic and must never be registered as a store:
   * 'own' is the empty placeholder shown to a merchant who has not created one
   * yet (it borrows the account name, or reads "Mon établissement" when there
   * isn't one), and 'scoped' is the operator's view of somebody else's client.
   * Registering either would invent a shop in the console that nobody owns. */
  var TRANSIENT = { own: 1, scoped: 1 };
  function storeName() {
    try {
      var KV = window.KiwiVenue;
      if (!KV || !KV.isCustom || !KV.isCustom() || !KV.getCurrentVenueData) return '';
      var v = KV.getCurrentVenueData();
      if (!v || !v.custom || !v.name) return '';
      if (v.id === 'scoped') return scopeConfirmed && v.slug === urlScope ? String(v.name).trim() : '';
      if (TRANSIENT[v.id]) return '';
      return String(v.name).trim();
    } catch (_) { return ''; }
  }
  /* Le slug ne se déduit PLUS du nom : il est porté par l'établissement, gravé
   * une fois (venues.js › slugOf). Sinon corriger l'orthographe de son enseigne
   * changeait l'identité du magasin, et le POST ci-dessous en faisait naître un
   * neuf, vide, chez le serveur. Le nom, lui, continue de partir à chaque envoi :
   * c'est ce qui fait que la correction s'affiche dans la console — sous le même
   * magasin. Repli sur l'ancien calcul quand le moteur de venues est absent. */
  function storeSlug() {
    try {
      var KV = window.KiwiVenue;
      var v = KV && KV.getCurrentVenueData && KV.getCurrentVenueData();
      if (v && v.id === 'scoped') {
        return scopeConfirmed && v.slug && v.slug === urlScope ? String(v.slug) : '';
      }
      if (KV && KV.slugOf && storeName()) { var s = KV.slugOf(); if (s) return s; }
    } catch (_) {}
    return slugMerchant(storeName());
  }

  function postRaw(payload) {
    return fetch('/api/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload),
    });
  }
  function post(payload) {
    var name = storeName();
    var slug = storeSlug();
    if (slug) {
      payload.merchant = slug; payload.name = name;
      // Une boutique créée hors ligne n'a jamais pu se déclarer neuve. Le drapeau
      // attend dans `kiwiFreshStores` et repart avec le premier envoi qui passe.
      if (isFresh(slug)) payload.fresh = true;
    }
    return postRaw(payload).then(function (r) {
      if (r && r.ok && payload.fresh && slug) freshDrop(slug);
      return r;
    });
  }

  /* ── « Cet établissement vient d'être créé » ────────────────────────────────
   * Le serveur ne peut pas deviner la différence entre une boutique ouverte à
   * l'instant et une boutique de six mois qui dit simplement bonjour : les deux
   * envoient le même POST. Ce drapeau-là est la différence, et c'est lui qui
   * décide si la fiche naît avec les cinq modules coupés (voir
   * functions/api/config.js › NEW_STORE_FEATURES) ou tout allumé comme avant.
   *
   * Il ne peut RIEN allumer : côté serveur il n'écrit des valeurs par défaut que
   * dans une fiche qui n'a aucune configuration. Un client existant qui ouvre son
   * tableau de bord ne passe jamais par ici.
   *
   * La liste d'attente survit à un échec réseau — une boutique créée dans le
   * métro se déclarera au prochain envoi réussi. Bornée à 8 pour ne pas laisser
   * traîner un slug abandonné pour toujours. */
  var FRESH_KEY = 'kiwiFreshStores';
  function freshList() { try { return JSON.parse(localStorage.getItem(FRESH_KEY)) || []; } catch (_) { return []; } }
  function freshSave(a) { try { localStorage.setItem(FRESH_KEY, JSON.stringify(a.slice(-8))); } catch (_) {} }
  function freshAdd(slug) { var a = freshList(); if (a.indexOf(slug) < 0) { a.push(slug); freshSave(a); } }
  function freshDrop(slug) { var a = freshList(); var i = a.indexOf(slug); if (i >= 0) { a.splice(i, 1); freshSave(a); } }
  function isFresh(slug) { return !!slug && freshList().indexOf(slug) >= 0; }

  /* Appelé au moment exact de la création : par l'onboarding (première boutique
   * d'un compte) et par le sélecteur d'établissement (venues.js › createVenue).
   * Le nom est passé en clair parce que le moteur de venues n'a pas encore
   * basculé dessus — on ne peut pas lire « le magasin à l'écran », il n'existe
   * pas encore. Sans nom, le serveur retombe sur le slug du compte, ce qui est
   * précisément la première boutique. */
  function registerNewStore(opts) {
    opts = opts || {};
    var name = String(opts.name || '').trim();
    var slug = slugMerchant(name);
    var payload = { fresh: true };
    if (slug) { payload.merchant = slug; payload.name = name; }
    if (opts.type) payload.type = String(opts.type);
    if (opts.city) payload.city = String(opts.city).trim().slice(0, 120);
    if (Array.isArray(opts.pins)) {
      payload.pins = opts.pins;
      /* L'assistant pose le code du patron : il REMPLACE l'ancien (nom et code
       * changés ensemble), au lieu de le laisser ouvert à côté. Le serveur ne
       * l'accepte que de la session du propriétaire (functions/api/config.js). */
      if (opts.pins.some(function (p) { return p && p.role === 'owner'; })) payload.replaceOwner = true;
    }
    return postRaw(payload).then(function (r) {
      /* Un refus de forfait n'est pas un problème de connexion : son code suit
       * l'erreur jusqu'à l'assistant, qui l'explique au lieu de « Reconnectez-vous ». */
      var why = r && r.status === 403 && typeof r.json === 'function'
        ? Promise.resolve().then(function () { return r.json(); }).then(function (d) { return d && d.error; }, function () { return ''; })
        : Promise.resolve('');
      return why.then(function (code) {
        if (code === 'plan-limit-exceeded' && window.Kiwi && window.Kiwi.toast) {
          window.Kiwi.toast(tr({ fr: "Votre forfait couvre un établissement. Kiwi Ultra en gère un nombre illimité.", en: 'Your plan covers one business. Kiwi Ultra covers as many as you need.', ar: 'باقتك تشمل مؤسسة واحدة. Kiwi Ultra تشمل عددا غير محدود.' }), 6000);
        }
        var ok = !!(r && r.ok);
        if (!ok && opts.throwOnError) throw Object.assign(new Error('store-create-failed'), { status: r && r.status || 0, code: code || '' });
        if (ok && slug) freshDrop(slug);
        return ok;
      });
    }).catch(function (error) { if (opts.throwOnError) throw error; return false; });
  }

  /* Push this store's business type (onboarding kiwiBizType) up to the server so
   * the operator console shows the RIGHT module set (a boutique gets boutique
   * modules, not restaurant ones). This POST is also what REGISTERS a newly
   * created établissement against its owner, which is how a client's second shop
   * reaches God mode at all. Fire-and-forget + fail-safe. */
  function syncType(type) {
    if (!type) return Promise.resolve(false);
    return post({ type: String(type) })
      .then(function (r) { return !!(r && r.ok); }).catch(function () { return false; });
  }

  /* Push this store's own staff PINs up to the server so the operator console
   * (God mode) can see and manage them. The server still decides WHO is writing
   * from the session cookie — the slug we send only says which of this account's
   * stores, and is refused if it is not one of them. Fire-and-forget + fail-safe:
   * on a static host (GitHub Pages, local) or offline the POST just fails and
   * nothing changes. `pins` is the client's local shape [{ role, name, code }]. */
  /* In operator view (God mode on a merchant, the 'scoped' venue) there is no
   * owner session, so POST /api/config answers 401. The roster goes to the
   * operator route instead, with the console's authority
   * (functions/api/admin/roster.js). No confirmed slug, nothing is sent. */
  function operatorView() {
    try { var v = window.KiwiVenue && KiwiVenue.getCurrentVenueData && KiwiVenue.getCurrentVenueData(); return !!(v && v.id === 'scoped'); }
    catch (_) { return false; }
  }
  /* Au patron seul (functions/api/config.js › codesToRedo) : une personne a reçu
   * un code déjà pris, sa ligne de caisse ne s'ouvre pas. On le dit, avec son nom. */
  function redoToast(d) {
    var names = d && Array.isArray(d.codesToRedo) ? d.codesToRedo.slice(0, 3).join(', ') : '';
    if (!names || !window.Kiwi || !window.Kiwi.toast) return;
    window.Kiwi.toast(tr({ fr: 'Code à refaire pour ' + names + ' : ce code est déjà celui d’un propriétaire, il n’ouvre pas la caisse. Donnez-lui un nouveau code.',
      en: 'Code to redo for ' + names + ': this code already belongs to an owner, so it does not open the till. Give them a new code.',
      ar: 'الكود خاصو يتعاود لـ' + names + ': هاد الكود ديال مول المحل، ما كيحلّش الكاشة. عطيه كود جديد.' }), { type: 'warn', duration: 9000, force: true });
  }
  /* Un refus du serveur (409, 429, 403…) laissait la caisse sur les anciens codes
   * sans un mot : l'opérateur croyait Achraf 2 enregistré (Mabs, 7 déc. 2026).
   * On dit pourquoi, jamais avec un code. Hors ligne, rien : la reprise s'en charge.
   * force : l'éditeur de la fiche est un tiroir, et un toast sous un tiroir est tu. */
  function refusalText(status, d) {
    var e = (d && d.error) || '';
    var who = d && Array.isArray(d.members) ? d.members.map(function (m) { return m && m.name; }).filter(Boolean).slice(0, 3).join(', ') : '';
    var min = Math.max(1, Math.ceil((Number(d && d.retry_after) || 60) / 60));
    var max = Number(d && d.max) || 0;
    if (e === 'staff-code-taken') return { fr: 'un des codes est déjà celui du propriétaire. Choisissez-en un autre.', en: 'one of the codes already belongs to the owner. Pick another one.', ar: 'واحد من الكودات ديال مول المحل. ختار كود آخر.' };
    if (e === 'duplicate-staff-code') return { fr: (who || 'deux personnes') + ' ont le même code. Donnez à chacun le sien.', en: (who || 'two people') + ' have the same code. Give each one their own.', ar: (who || 'جوج ديال الناس') + ' عندهم نفس الكود. عطي لكل واحد الكود ديالو.' };
    if (status === 429) return { fr: 'trop d’essais. Réessayez dans ' + min + ' min.', en: 'too many attempts. Try again in ' + min + ' min.', ar: 'بزاف ديال المحاولات. عاود من بعد ' + min + ' دقيقة.' };
    if (e === 'too-many-new-codes') return { fr: 'pas plus de ' + max + ' nouveaux codes à la fois. Enregistrez en plusieurs fois.', en: 'no more than ' + max + ' new codes at once. Save them in several goes.', ar: 'ماشي كثر من ' + max + ' كودات جداد فمرة وحدة. سجّلهم على دفعات.' };
    if (e === 'operator-code-required') return { fr: 'entrez d’abord votre code opérateur.', en: 'enter your operator code first.', ar: 'دخّل الكود ديالك ديال المشغّل أولا.' };
    if (e === 'tier') return { fr: 'cette session n’a pas le droit de changer les codes. Déverrouillez avec un code de gérant ou de propriétaire.', en: 'this session may not change the codes. Unlock with a manager or owner code.', ar: 'هاد الجلسة ما عندهاش الحق تبدّل الكودات. حلّها بكود المسيّر ولا مول المحل.' };
    if (e === 'concurrent-update') return { fr: 'quelqu’un enregistrait en même temps. Réessayez.', en: 'someone else was saving at the same time. Try again.', ar: 'شي واحد آخر كان كيسجّل فنفس الوقت. عاود.' };
    if (status === 401 || status === 403) return { fr: 'la session a expiré. Reconnectez-vous puis réessayez.', en: 'the session has expired. Sign in again, then retry.', ar: 'الجلسة سالات. دخل من جديد وعاود.' };
    return { fr: 'le serveur n’a pas pu les enregistrer. Réessayez.', en: 'the server could not save them. Try again.', ar: 'السيرفر ما قدرش يسجّلهم. عاود.' };
  }
  function refusalToast(status, d) {
    if (!window.Kiwi || !window.Kiwi.toast) return;
    var why = refusalText(status, d);
    window.Kiwi.toast(tr({ fr: 'Codes de l’équipe non enregistrés : ', en: 'Team codes not saved: ', ar: 'الكودات ديال الفريق ما تسجّلوش: ' }) + tr(why), { type: 'danger', duration: 10000, force: true });
  }
  /* Message déjà écrit dans les trois langues : la langue de l'interface, sinon le français. */
  function tr(byLang) {
    var L = (window.KiwiI18n && window.KiwiI18n.getLang && window.KiwiI18n.getLang()) || 'fr';
    return byLang[L] || byLang.fr;
  }
  /* Chaque ouverture du tableau de bord relit les codes de l'équipe puis les
   * renvoie (member-state.js › publishPins, opts.auto). Sur l'écran verrouillé,
   * la session est sous le palier gérant et le serveur refuse (`tier`,
   * functions/api/config.js) : le toast « Codes de l'équipe non enregistrés »
   * revenait à chaque chargement alors que personne n'avait rien saisi
   * (9 déc. 2026). Ce refus-là se tait pour un envoi automatique ; une saisie
   * refusée, ou tout autre refus, se dit toujours. Rien n'est gardé sur le
   * disque pour comparer : les codes n'y restent pas, une empreinte non plus. */
  /* La liste que le serveur a déjà (14 déc. 2026). Toute modification d'Équipe
   * (horaires, planning, une fiche qui arrive d'un autre appareil) renvoyait
   * tous les codes (member-state.js › afterTeamChange) : sur une session sous le
   * palier gérant, le serveur refusait et « Codes de l'équipe non enregistrés »
   * s'affichait alors que personne n'avait touché un code. Une liste identique à
   * celle que le serveur vient de donner (envoi automatique après relecture) ou
   * de prendre n'est plus renvoyée : pas de requête, pas de refus, pas de toast.
   * L'empreinte reste en mémoire de la page, jamais sur le disque. */
  var pinsKnown = '';
  var pinsGone = { print: '', done: null };   // le dernier envoi accepté ou en route, pour ce magasin
  function pinsPrint(pins) { try { return JSON.stringify(pins); } catch (_) { return ''; } }
  /* Écran verrouillé : rien ne part, la session n'a encore aucun droit. La dernière liste
   * attend le code et part au déverrouillage, comme un envoi automatique. */
  var pinsHeld = null, pinsWait = null;
  function pinsLocked() { try { return document.documentElement.hasAttribute('data-kiwi-locked') && !document.querySelector('.kob-root'); } catch (_) { return false; } }
  function holdPins(pins) {
    pinsHeld = pins;
    if (!pinsWait) pinsWait = new Promise(function (resolve) {
      window.addEventListener('kiwi:writes-open', function () {
        var latest = pinsHeld; pinsHeld = pinsWait = null;
        resolve(syncPins(latest, { auto: true }));
      }, { once: true });
    });
    return pinsWait;
  }
  function syncPins(pins, opts) {
    if (!Array.isArray(pins)) return Promise.resolve(false);
    if (pinsLocked()) return holdPins(pins);
    var auto = !!(opts && opts.auto);
    var print = pinsPrint(pins);
    if (auto) pinsKnown = print;
    else if (print && print === pinsKnown) return Promise.resolve(true);
    /* opts.quiet : l'appelant dit lui-même le refus (l'installation l'écrit dans sa liste de résultats). */
    var quiet = !!(opts && opts.quiet);
    /* L'ouverture publie la liste deux fois (relecture des codes, puis établissement confirmé). */
    var gone = storeSlug() + '\n' + print;
    if (auto && print && gone === pinsGone.print) return pinsGone.done;
    var send;
    if (operatorView()) {
      var scope = storeSlug();
      if (!scope) return Promise.resolve(false);
      send = fetch('/api/admin/roster', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ merchant: scope, pins: pins }),
      });
    } else send = post({ pins: pins });
    var done = send.then(function (r) {
      if (r && r.ok) { cfg.loaded = true; pinsKnown = print; try { return r.json().then(function (d) { if (d && Array.isArray(d.pins)) cfg.pins = d.pins; redoToast(d); return true; }).catch(function () { return true; }); } catch (_) { return true; } }
      if (!r || !(r.status >= 400)) return false;
      var said = function (d) { if (!quiet && !(auto && d && d.error === 'tier')) refusalToast(r.status, d); return false; };
      try { return r.json().then(said, function () { return said(null); }); } catch (_) { return said(null); }
    }).catch(function () { return false; });
    pinsGone = { print: gone, done: done };
    done.then(function (ok) { if (!ok && pinsGone.done === done) pinsGone = { print: '', done: null }; });
    return done;
  }

  /* A section header with nothing under it is worse than no section at all:
   * "BOUTIQUE" over empty space reads as a broken page, not as a module this
   * client doesn't pay for. So after every pass a sidebar `.sect` whose every
   * following link is one WE hid disappears with them, and comes back the moment
   * one returns. Only our own hides count — the Croissance band is hidden by CSS
   * (body.growth-locked) and must not be read as a switched-off section. */
  function syncSectionHeaders() {
    var nav = document.querySelector('.sidebar nav');
    if (!nav) return;
    var nodes = nav.querySelectorAll('.sect, a');
    var head = null, total = 0, off = 0;
    function settle() {
      if (!head) return;
      if (total && total === off) {
        head.setAttribute('data-feat-empty', '');
        head.style.display = 'none';
      } else if (head.hasAttribute('data-feat-empty')) {
        head.removeAttribute('data-feat-empty');
        head.style.display = '';
      }
    }
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (el.classList.contains('sect')) { settle(); head = el; total = 0; off = 0; continue; }
      total++;
      if (el.hasAttribute('hidden')) off++;
    }
    settle();
  }

  var appliedOff = [];
  function applyFeatures() {
    if (!document.body) return;
    appliedOff = [];
    var nodes = document.querySelectorAll('[data-feature]');
    for (var i = 0; i < nodes.length; i++) {
      var feat = nodes[i].getAttribute('data-feature');
      if (featureOff(feat)) {
        nodes[i].setAttribute('hidden', '');
        nodes[i].style.display = 'none';
        if (appliedOff.indexOf(feat) < 0) appliedOff.push(feat);
        document.body.classList.add('feat-off-' + feat);
      } else {
        nodes[i].removeAttribute('hidden');
        nodes[i].style.display = '';
        document.body.classList.remove('feat-off-' + feat);
      }
    }
    syncSectionHeaders();
    gateHandlers();
    watchLateNodes();
  }

  /* ── La deuxième moitié : les portes, pas seulement les panneaux ────────────
   * Cacher le lien de la barre latérale ne suffit pas. La même destination
   * s'atteint depuis la recherche (⌘K), une carte de l'accueil, une action
   * rapide, la barre du mobile, un raccourci de la caisse, et Kiwi AI qui répond
   * « j'ouvre les terminaux » avec un bouton. Tout cela finit au même endroit :
   * `Kiwi.handlers[nom]`. On garde donc la porte plutôt que de courir après
   * chaque panneau — un module coupé ne s'ouvre plus, d'où qu'on frappe.
   *
   * Le test est fait À L'APPEL, pas au moment où on enveloppe : rallumer un
   * module le rouvre aussitôt, sans rien à restaurer, et une config qui n'est
   * jamais arrivée (hors ligne, hôte statique) ne ferme rien du tout.
   *
   * Les identifiants de nav SONT les clés de modules (venues.js), donc
   * `nav-<clé>` se déduit. Les alias sont les entrées qui portent un autre nom.
   */
  /* LA PORTE TIENT, MÊME SI LE MODULE RÉÉCRIT SON HANDLER APRÈS.
   *
   * Avant, gateOne remplaçait `H[name]` par une enveloppe, une fois, au moment
   * où la config arrivait. Or conformite.js (au DOMContentLoaded) et
   * operations-ui.js (au chargement, priorité basse) réécrivent
   * `H['nav-conformite']` / `H['nav-terminaux']` APRÈS, et leur version, elle,
   * n'était pas gardée : mesuré sur la pile locale, module coupé par
   * l'opérateur, `Kiwi.handlers['nav-terminaux']()` ouvrait le parc d'appareils
   * et `nav-conformite` ouvrait la page, alors que `__kiwiGate` valait
   * `undefined` sur les deux. Le commentaire ci-dessus promettait le contraire,
   * et ⌘K, la carte de l'accueil et Kiwi AI passent tous par là.
   *
   * La garde est donc posée sur la PROPRIÉTÉ, pas sur la valeur : le setter
   * range ce qu'on lui donne, le getter rend toujours cette valeur sous
   * enveloppe. Une réécriture tardive reste gardée ; `featureOff` est relu à
   * chaque appel, donc rallumer le module le rouvre sans rien restaurer.
   * L'enveloppe recopie les marqueurs `__kiwi*` de la fonction qu'elle garde
   * (production-action-guard y lit `__kiwiProductionHonesty` pour ne pas se
   * ré-envelopper à chaque passage). */
  function gateOne(H, name, key) {
    var desc = Object.getOwnPropertyDescriptor(H, name);
    if (!desc) return;
    if (desc.get && desc.get.__kiwiGateAccessor) return;   // déjà posée
    if (desc.configurable === false) return;
    var raw = desc.value;
    if (typeof raw !== 'function') return;
    var cachedFor = null, cachedWrap = null;
    function guard(fn) {
      if (typeof fn !== 'function') return fn;
      if (cachedFor === fn) return cachedWrap;
      var wrapped = function () {
        if (featureOff(key)) return;          // ce module ne fait pas partie de leur Kiwi
        return fn.apply(this, arguments);
      };
      Object.keys(fn).forEach(function (k) { if (k.indexOf('__kiwi') === 0) wrapped[k] = fn[k]; });
      wrapped.__kiwiGate = key;
      cachedFor = fn; cachedWrap = wrapped;
      return wrapped;
    }
    var getter = function () { return guard(raw); };
    getter.__kiwiGateAccessor = true;
    Object.defineProperty(H, name, {
      configurable: true, enumerable: true,
      get: getter,
      set: function (fn) { raw = fn; }
    });
  }
  function gateHandlers() {
    var H = null;
    try { H = window.Kiwi && window.Kiwi.handlers; } catch (_) {}
    if (!H) return;
    Object.keys(cfg.features).forEach(function (key) {
      gateOne(H, 'nav-' + key, key);
      (HANDLER_ALIASES[key] || []).forEach(function (n) { gateOne(H, n, key); });
    });
  }

  /* Half this app paints on demand — a drawer, an in-flow page, a re-rendered
   * sidebar section. Those nodes are born after the config landed, so a hide
   * applied once at boot never reaches them and a switched-off module reappears
   * the moment the client opens the surface that offers it.
   *
   * The observer only exists while something is actually switched off, which for
   * most clients is never: the common path costs nothing. When it does run it is
   * debounced to one pass per task and skips subtrees with no [data-feature] in
   * them. setTimeout, not requestAnimationFrame: a dashboard opened in a
   * background tab paints no frames, and the module would be back on screen the
   * moment the merchant looked at it. */
  var mo = null, moQueued = false;
  /* A modal drawn after boot (the Menu category's « Service », courseMenu) asks for its data-feature nodes to be applied now. */
  document.addEventListener('kiwi-feature-nodes', function () { applyFeatures(); });
  function watchLateNodes() {
    if (!appliedOff.length) {
      if (mo) { mo.disconnect(); mo = null; }
      return;
    }
    if (mo || typeof MutationObserver !== 'function' || !document.body) return;
    mo = new MutationObserver(function (records) {
      if (moQueued) return;
      for (var i = 0; i < records.length; i++) {
        var added = records[i].addedNodes;
        for (var j = 0; j < added.length; j++) {
          var n = added[j];
          if (n.nodeType !== 1) continue;
          if (!n.hasAttribute('data-feature') && !n.querySelector('[data-feature]')) continue;
          moQueued = true;
          setTimeout(function () { moQueued = false; applyFeatures(); }, 0);
          return;
        }
      }
    });
    mo.observe(document.body, { childList: true, subtree: true });
  }

  // Push the server-stored business type into the dashboard's venue engine so the
  // sidebar's vertical section reflects the real trade. Gated to an EXPLICITLY
  // scoped context — the operator's God-mode view (?op=1) or a pinned ?merchant —
  // which is the only place that needs it. A plain demo session (default
  // cafe-atlas slug) is deliberately left alone, so a stray config row can never
  // hijack the multi-venue demo; a real client's own venue is already the right
  // trade from onboarding. Fail-safe: no type, not scoped, or a page without
  // KiwiVenue (caisse/serveur) → does nothing.
  function isScoped() {
    try { var p = new URLSearchParams(location.search); return p.has('op') || p.has('merchant'); }
    catch (_) { return false; }
  }
  function applyServerType() {
    // Apply on the operator's scoped view AND on a real merchant's own dashboard.
    // The dashboard reads bare /api/config (session-derived), so the demo — which
    // has no session — gets an empty type here and this stays a no-op. A boutique
    // must render as a boutique on a plain login, not just under God mode (F3).
    if (!cfg.type || !(isScoped() || onDashboard())) return;
    try { if (window.KiwiVenue && window.KiwiVenue.applyServerType) window.KiwiVenue.applyServerType(cfg.type); } catch (_) {}
  }

  // Where to read config from. An operator (God mode, ?op/?merchant) reads a
  // specific client by slug. A real merchant on their OWN dashboard names the
  // STORE they are looking at — one login can hold several, and the boutique's
  // modules are not the restaurant's. The server verifies the store belongs to
  // this account and otherwise falls back to the account's own; that check is why
  // naming a slug here is safe, where taking the client's word used to let a
  // stale kiwiLiveMerchant read another merchant's PINs → "code incorrect". No
  // store resolved yet (venue engine still booting) ⇒ the bare, session-derived
  // URL, exactly as before. A paired caisse/serveur has no account session, so it
  // keeps passing its paired slug explicitly.
  function onDashboard() { try { return /\/dashboard(?:\.html)?$/.test(location.pathname); } catch (_) { return false; } }
  function configUrl() {
    if (isScoped()) return '/api/config?merchant=' + encodeURIComponent(merchant());
    if (onDashboard()) {
      var s = storeSlug();
      return s ? '/api/config?merchant=' + encodeURIComponent(s) : '/api/config';
    }
    return '/api/config?merchant=' + encodeURIComponent(merchant());
  }

  var lastSlug = null;
  var lastMerchant = null;
  /* The paired till closes the day, so it reports the store's business-day
   * cutoff, once per page life per value. B24 · It no longer reports its ZONE:
   * the device's clock is not the store's (a till paired on a Mac set to Berlin
   * wrote Europe/Berlin for Moroccan hotels). The owner declares the zone in
   * Horaires d'ouverture; none declared = Africa/Casablanca. Failures are silent. */
  var reportedClock = '';
  function reportTillZone(storedZone, storedCutoff) {
    try {
      // A God Mode support session (?op=1) runs on the operator's device, not at the store.
      if (!/caisse/i.test(location.pathname) || /[?&]op=1(?:&|$)/.test(location.search)
        || localStorage.getItem('kiwiPaired') !== '1') return;
      var slug = merchant();
      var cutoff = window.KiwiDayReport && KiwiDayReport.cutoff ? KiwiDayReport.cutoff(slug) : 5;
      var clock = slug + ':' + cutoff;
      if (!slug || cutoff === storedCutoff || clock === reportedClock) return;
      reportedClock = clock;
      fetch('/api/timezone', {
        method: 'POST', credentials: 'same-origin', cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ merchant: slug, businessCutoff: cutoff })
      }).then(function (r) { if (r && r.ok) cfg.businessCutoff = cutoff; else reportedClock = ''; })
        .catch(function () { reportedClock = ''; });
    } catch (_) {}
  }

  /* #0096 · The till closes the day, so its business-day cutoff is the one
     the dashboard must use. Each device used to keep its own: the till
     published its value, but a dashboard holding an older local setting put a
     1–3 am sale on another day than the Z report. Off the till, the cutoff the
     till published wins. The till itself keeps deriving it (reportTillZone). */
  function adoptTillCutoff(serverCutoff) {
    try {
      if (/caisse/i.test(location.pathname) || !Number.isInteger(serverCutoff)) return;
      var R = window.KiwiDayReport, slug = merchant();
      if (!R || !R.cutoff || !R.setCutoff) {
        /* day-report.js loads later, at low priority: try again once it has. */
        if (document.readyState !== 'complete') window.addEventListener('load', function () { adoptTillCutoff(serverCutoff); }, { once: true });
        return;
      }
      if (!slug) return;
      if (R.cutoff(slug) !== serverCutoff) R.setCutoff(serverCutoff, slug);
      /* Les fenêtres du tableau de bord demandent la bascule sous l'identifiant de
         l'établissement (own, scoped…), pas sous le slug : sans ce double, « Aujourd'hui »
         commençait à 5 h quand la caisse avait publié 8 h (audit du 26 nov., #0096). */
      var vid = window.KiwiVenue && window.KiwiVenue.getVenue && window.KiwiVenue.getVenue();
      if (vid && vid !== slug && R.cutoff(vid) !== serverCutoff) R.setCutoff(serverCutoff, vid);
    } catch (_) {}
  }

  /* A slow answer must not land on another store. The merchant can switch
   * établissement while /api/config is in flight; the reply for the store they
   * LEFT then arrived last and applied its type, modules and staff list to the
   * store now on screen. Each call takes a ticket and remembers which store it
   * asked for; the answer is dropped unless it is still the newest call AND the
   * store on screen is still the one it was asked for. */
  var fetchSeq = 0, staleRetries = 0;
  function fetchConfig() {
    var ticket = ++fetchSeq;
    var askedSlug = lastSlug = storeSlug();
    var askedMerchant = lastMerchant = merchant();
    return fetch(configUrl(), { headers: { Accept: 'application/json' } })
      .then(function (r) { return (r && r.ok) ? r.json() : null; })
      .then(function (data) {
        if (!data) return false;               // no backend → keep defaults
        if (ticket !== fetchSeq) return false;     // a newer request is in flight
        /* An operator's scoped view is pinned to one merchant by the URL, and its slug only
           settles once the server confirms the scope: comparing it would drop a good answer. */
        if (!isScoped() && (storeSlug() !== askedSlug || merchant() !== askedMerchant)) {
          /* Stale, and no newer request is in flight (the ticket check above):
             ask again for the store now on screen. On a first sign-in the store
             passes through a placeholder before /api/me names it, and the venue
             watcher has already stopped, so without this nothing asked again
             until the window regained focus. Capped, reset on success. */
          if (staleRetries++ < 3) setTimeout(fetchConfig, 0);
          return false;
        }
        cfg.features = data.features || {};
        cfg.pins = Array.isArray(data.pins) ? data.pins : [];
        rememberPins(cfg.pins);
        cfg.type = data.type || '';
        /* Le pays d'exploitation (assets/country-catalog.js, owner 24/11/2026) : la
           devise des écrans et des tickets. Gardé par commerce, pour une caisse hors ligne. */
        cfg.country = typeof data.country === 'string' ? data.country : 'MA';
        cfg.countryProfile = data.countryProfile && typeof data.countryProfile === 'object' ? data.countryProfile : null;
        try { if (cfg.countryProfile) localStorage.setItem('kiwiCountry@' + (storeSlug() || merchant() || ''), JSON.stringify(cfg.countryProfile)); } catch (_) {}
        loadCountry(cfg.countryProfile);
        cfg.timezone = typeof data.timezone === 'string' ? data.timezone : '';
        cfg.businessCutoff = Number.isInteger(data.businessCutoff) ? data.businessCutoff : null;
        reportTillZone(data.timezone, data.businessCutoff);
        adoptTillCutoff(cfg.businessCutoff);
        /* Server-authoritative entitlement. Empty means unresolved/offline and
           must never be interpreted as a paid tier. planExplicit mirrors the
           row: only an explicitly stored tier counts for venue-count gates
           (ticket #0010) — legacy rows read as Basic for display only. */
        cfg.plan = /^(basic|plus|pro|ultra|ultimate)$/.test(String(data.plan || '').toLowerCase())
          ? String(data.plan).toLowerCase()
          : '';
        cfg.planExplicit = data.planExplicit === true;
        /* Le contrat d'abonnement, propriétaire seulement (functions/api/_subscription-contract.js) ; lu par account-plan.js. */
        cfg.contract = data.contract && typeof data.contract === 'object' ? data.contract : null;
        cfg.subscription = (data.subscription && typeof data.subscription === 'object')
          ? { state: String(data.subscription.state || 'active'), active: data.subscription.active !== false, ...(data.subscription.trial && typeof data.subscription.trial === 'object' ? { trial: { end: String(data.subscription.trial.end || ''), daysLeft: Math.max(0, Number(data.subscription.trial.daysLeft) || 0), expired: data.subscription.trial.expired === true } } : {}) }
          : { state: 'active', active: true };
        cfg.loaded = true;
        staleRetries = 0;
        applyFeatures();
        // Make the server-stored business type authoritative for the dashboard's
        // vertical section (a boutique shows boutique modules, never restaurant),
        // incl. the operator's scoped God-mode view. No-op without a type or when
        // KiwiVenue isn't present (caisse/serveur). Retried once for async nav.
        applyServerType();
        setTimeout(applyServerType, 500);
        // Re-apply shortly after, in case the app built its nav asynchronously.
        setTimeout(applyFeatures, 400);
        try { document.dispatchEvent(new CustomEvent('kiwi-config', { detail: cfg })); } catch (_) {}
        return true;
      })
      .catch(function () { return false; });  /* offline / missing endpoint → app keeps its defaults */
  }

  /* Follow the venue switcher. Two reasons this can't be a one-shot fetch:
   *   · the venue engine settles AFTER this file's first read, so the first
   *     answer is the account-level one and has to be corrected once the store
   *     resolves;
   *   · switching from the boutique to the restaurant switches store, and with it
   *     the modules, the type and the staff list.
   * The short poll is the safety net for load order — it stops the moment a store
   * resolves, and gives up after ~4 s (a caisse, a demo, or a login with no
   * établissement of its own, where there is nothing to follow). */
  /* Claim the store on sight.
   *
   * Registration used to be a side effect of syncing something else — the trade
   * at onboarding, or the staff codes when the team page republished them. That
   * covers a shop created from today on and nothing else: an établissement the
   * merchant opened last month has no reason to sync again, so it would stay
   * unknown to the server, and a store the operator cannot see is a store they
   * cannot configure. So the dashboard claims whichever store is on screen, once
   * per store per session.
   *
   * Cheap and safe: the body carries only the slug and the name, the server's
   * upsert leaves features, plan and type alone, a slug belonging to someone else
   * is refused (403), and with no backend the POST fails and nothing changes. */
  var claimed = {};
  function registerStore() {
    var slug = storeSlug();
    if (!slug || claimed[slug]) return;
    claimed[slug] = true;
    post({}).catch(function () { claimed[slug] = false; });   // retry on the next switch
  }

  function refetchStore() {
    var s = storeSlug();
    if (!s) return false;
    registerStore();
    if (s !== lastSlug) fetchConfig();
    return true;
  }
  function watchStore() {
    if (!onDashboard() || isScoped()) return;
    var subscribed = false;
    function trySubscribe() {
      if (subscribed) return true;
      try {
        if (window.KiwiVenue && window.KiwiVenue.subscribe) {
          window.KiwiVenue.subscribe(refetchStore);
          subscribed = true;
        }
      } catch (_) {}
      return subscribed;
    }
    trySubscribe();                      // venues.js may already be up
    var tries = 0;
    var t = setInterval(function () {
      var subbed = trySubscribe();       // …or it may load after this file
      var resolved = refetchStore();
      if ((subbed && resolved) || ++tries > 10) clearInterval(t);
    }, 400);
  }

  /* UN code, pour toute la maison.
   *
   * Les codes du personnel sont rangés par BOUTIQUE (`staff_pins.merchant`) —
   * c'est juste pour une caisse : le serveur du restaurant n'ouvre pas le tiroir
   * de l'épicerie. Le dashboard, lui, est la surface du PATRON et il embrasse
   * tous ses établissements : son code doit l'ouvrir depuis n'importe lequel.
   *
   * Le code du patron n'est déposé qu'UNE fois, sous la boutique qui existait ce
   * jour-là. On ne demandait qu'à celle affichée, plus la boutique « primaire »
   * de la session — donc un patron dont le code dormait sous son TROISIÈME
   * magasin restait à la porte de son propre dashboard, pendant que le caissier
   * du magasin affiché entrait. On demande maintenant à TOUS ses magasins et on
   * réunit les réponses ; `configuredPins()` côté page ne retient de toute façon
   * que les codes patron/manager.
   *
   * La liste des magasins vient de /api/me, déjà lue par identity.js — aucun
   * appel de plus pour l'obtenir. Chaque lecture reste dérivée de la session :
   * le serveur refuse un slug qui n'appartient pas au compte, donc ceci n'élargit
   * rien, ça finit de poser la question. Compte d'un seul magasin, base pas
   * encore migrée, ou identity.js absent ⇒ la lecture nue d'avant, à l'identique.
   * Jamais sur une vue portée : là, l'opérateur entre par son propre code. */
  function readPinsFrom(url) {
    return fetch(url, { headers: { Accept: 'application/json' } })
      .then(function (r) { return (r && r.ok) ? r.json() : null; })
      .then(function (d) {
        if (!d || !Array.isArray(d.pins)) return false;
        rememberPins(d.pins);
        return true;
      })
      .catch(function () { return false; });
  }
  function fetchAccountPins() {
    if (isScoped() || !onDashboard()) { cfg.accountPinsReady = true; return; }
    cfg.accountPinsReady = false;
    function ready() {
      cfg.accountPinsReady = true;
      try { document.dispatchEvent(new CustomEvent('kiwi-account-pins-ready')); } catch (_) {}
    }
    /* The server can answer the account-wide question directly from the signed
     * session and its store registry. This is the authoritative path: /api/me's
     * browser-facing establishment list can omit a legacy store, which used to
     * omit the owner's PIN with it. If an older backend does not expose the
     * endpoint yet, retain the per-store fallback below. */
    readPinsFrom('/api/config?accountPins=owners').then(function (ok) {
      if (ok) { ready(); return; }
      fallbackFromIdentity();
    });

    function fallbackFromIdentity() {
    /* On attend le portillon d'identité au lieu de le lire tout de suite : ce
     * fichier est chargé AVANT identity.js dans dashboard.html, et deux scripts
     * `defer` s'exécutent à la suite avant DOMContentLoaded — donc au moment où
     * boot() tourne ici, window.KiwiIdentity n'existe pas encore. Lu une seule
     * fois, la liste des magasins était toujours vide et on retombait chaque fois
     * sur la lecture nue, c'est-à-dire sur le bug qu'on répare. ~1 s d'attente
     * maximum, puis on se rabat quand même — jamais de blocage. */
    var tries = 0;
    (function waitForIdentity() {
      var gate = null;
      try { gate = window.KiwiIdentity && window.KiwiIdentity.ready; } catch (_) {}
      if (!gate || typeof gate.then !== 'function') {
        if (++tries > 20) { readPinsFrom('/api/config').then(ready); return; }
        setTimeout(waitForIdentity, 50);
        return;
      }
      gate.then(function (st) {
        var stores = (st && Array.isArray(st.stores)) ? st.stores : [];
        // Compte d'un seul magasin, base pas encore migrée, ou rechargement en
        // cours après un changement de compte ⇒ la lecture nue d'avant.
        if (!stores.length) { readPinsFrom('/api/config').then(ready); return; }
        var asked = Object.create(null);
        var reads = [];
        stores.forEach(function (s) {
          var m = String((s && s.merchant) || '').trim();
          if (!m || asked[m]) return;
          asked[m] = 1;
          reads.push(readPinsFrom('/api/config?merchant=' + encodeURIComponent(m)));
        });
        Promise.all(reads).then(ready, ready);
      }).catch(function () { readPinsFrom('/api/config').then(ready); });
    })();
    }
  }

  function boot() {
    fetchConfig();
    fetchAccountPins();
    watchStore();
    /* Derived cutoff can change when an owner edits closing hours without
       reloading the till. Publish that change before the next settlement. */
    try {
      if (window.KiwiHours && window.KiwiHours.subscribe) window.KiwiHours.subscribe(function () {
        reportTillZone(cfg.timezone, cfg.businessCutoff);
      });
    } catch (_) {}
  }

  /* Un handler enregistré APRÈS l'arrivée de la config (les modules chargés en
     priorité basse) n'a pas encore de porte : on repasse quand tout est chargé. */
  window.addEventListener('load', function () { gateHandlers(); setTimeout(gateHandlers, 400); });
  window.addEventListener('focus', function () { fetchConfig(); });
  window.addEventListener('kiwi:business-cutoff-changed', function () {
    reportTillZone(cfg.timezone, cfg.businessCutoff);
  });
  document.addEventListener('kiwi-paired', function (e) {
    if (e && e.detail && e.detail.merchant) {
      try { localStorage.setItem('kiwiLiveMerchant', e.detail.merchant); } catch (_) {}
    }
    fetchConfig();
  });
  window.addEventListener('storage', function (e) {
    /* Pairing identity is resolved in merchant(), through the shared tenant
       boundary. Do not duplicate its storage-key allowlist here: comparing the
       resolved tenant refreshes cross-tab pairing changes without giving this
       feature module a second, divergent definition of "current merchant". */
    if (e && merchant() !== lastMerchant) fetchConfig();
  });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
