/* ═══════════════════════════════════════════════════════════════════════════
 * Kiwi · LE REÇU — window.KiwiReceipt
 * ---------------------------------------------------------------------------
 * LE ticket de caisse d'un établissement. Un seul, réglé dans Réglages → Mon
 * compte → Reçu. La caisse ne fabrique plus le sien : elle demande celui-là.
 *
 * Ce qui existait avant : chaque surface composait son reçu à la main. La
 * boutique écrivait `shop: pv.name || 'Kiwi'` et rien d'autre ; la caisse
 * restaurant affichait un ICE de démonstration codé en dur (masqué chez un
 * vrai client, donc AUCUNE mention légale sur le ticket d'un commerce qui en a
 * pourtant l'obligation) et une « TVA 10 % » posée sur toutes les ventes, y
 * compris celles d'une boutique où elle est de 20 % ; cinq métiers avaient leur
 * propre receiptHTML(). Cinq mises en page pour un même commerce, et pas une
 * seule ne savait dire l'ICE du commerçant.
 *
 * ── DEUX FICHES, PAS UNE ───────────────────────────────────────────────────
 * L'identité légale (raison sociale, adresse, téléphone, ICE, IF, RC, patente,
 * CNSS) et l'APPARENCE du reçu (logo, messages, ce qu'on affiche) sont deux
 * documents distincts, exprès :
 *
 *   business  — la fiche de l'établissement. Éditée dans « Mes établissements »
 *               et NULLE PART AILLEURS. L'éditeur de reçu la lit et propose un
 *               raccourci pour la corriger ; il n'en garde pas de copie, sinon
 *               deux ICE cohabiteraient et l'un des deux serait faux.
 *   receipt   — l'apparence, le seul document que l'éditeur de reçu écrit.
 *
 * Les deux sont per-établissement et `cloud:true` : régler son reçu sur l'iPad
 * du comptoir et le retrouver depuis son téléphone n'est pas une option, c'est
 * la définition d'un réglage de compte.
 *
 * ── CE QUI NE SE DÉSACTIVE PAS ─────────────────────────────────────────────
 * LOCKED : l'identité de l'établissement, le numéro de ticket, la date/heure,
 * les articles, les totaux et le paiement. Un commerçant personnalise son reçu ;
 * il ne peut pas en retirer par mégarde ce qui en fait une preuve d'achat. Ces
 * blocs n'ont donc aucun interrupteur — ils ne sont pas « cochés par défaut »,
 * ils ne sont pas cochables.
 *
 * ── UN CHAMP VIDE NE S'IMPRIME PAS ─────────────────────────────────────────
 * Pas de « ICE : — » sur un ticket. Une mention légale absente disparaît de la
 * ligne ; c'est dans les RÉGLAGES qu'on dit au propriétaire ce qui manque, pas
 * sur le ticket du client. Un tiret imprimé à la place d'un ICE ressemble à un
 * ICE illisible, ce qui est pire que son absence.
 *
 * ── LE RECU SE FIGE AU MOMENT DE LA VENTE ──────────────────────────────────
 * snapshot() range le document rendu AVEC la vente. Le commerçant qui change de
 * raison sociale, de logo ou de pied de page en septembre ne réécrit pas les
 * tickets de juillet : une réimpression ressort le ticket tel qu'il a été remis
 * au client, avec son numéro d'origine. C'est la différence entre un reçu et un
 * aperçu.
 *
 * ── UNE MISE EN PAGE, TROIS SORTIES ────────────────────────────────────────
 * build() rend un DOCUMENT ; escpos(), html() et text() le parcourent dans le
 * même ordre. Le thermique, l'aperçu écran et l'impression par le pilote
 * système sortent donc le même ticket — c'est la raison d'être du document
 * intermédiaire, sans lui les trois divergent en trois semaines.
 * ═══════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  var VER = 1;
  var PLATFORM_CREDIT = 'Powered by kiwi-os.com';   /* look.layout 'clean' (Vogue Home, 1er janv. 2027) : le logo sans le nom répété, le total d'abord, des conditions aérées, cette ligne en petit. '' = la mise en page de toujours. */

  /* ═══════════════════ petites fonctions pures ═══════════════════ */

  /* La langue du ticket, quand le réglage dit « auto ».
   *
   * KiwiI18n est la langue du TABLEAU DE BORD — et il n'est pas chargé sur
   * kiwi-caisse.html. « Auto » retombait donc systématiquement sur le français
   * au comptoir : une caissière basculait son écran en arabe et continuait de
   * tendre des reçus français, sur la seule surface où le ticket est imprimé.
   * On lit donc AUSSI la langue du comptoir (assets/caisse-lang.js), qui est
   * la bonne réponse là où le papier sort. Le réglage explicite du commerçant
   * (print.lang) l'emporte toujours sur les deux — il n'entre même pas ici. */
  function lang() {
    var l = '';
    /* Le comptoir d'abord : KiwiCaisseLang n'existe QUE sur kiwi-caisse.html
       (dashboard.html ne le charge pas), donc sa présence dit à elle seule que
       le papier sort ici, et c'est la langue de la personne qui le tend. */
    try { l = (window.KiwiCaisseLang && window.KiwiCaisseLang.get && window.KiwiCaisseLang.get()) || ''; } catch (_) {}
    if (!l) {
      try { l = (window.KiwiI18n && window.KiwiI18n.getLang && window.KiwiI18n.getLang()) || ''; } catch (_) {}
    }
    return (l === 'en' || l === 'ar') ? l : ((ext.country && ext.country.lang()) || 'fr');   // un commerce espagnol : ticket en espagnol (receipt-country.js)
  }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function clone(o) { try { return JSON.parse(JSON.stringify(o)); } catch (_) { return o; } }
  function str(v, max) { return String(v == null ? '' : v).trim().slice(0, max || 120); }
  function num(v) { var n = +v; return isFinite(n) ? n : 0; }  var ext = {};  try { if (document.head) { var rs = document.createElement('script'); rs.src = 'assets/receipt-social.js?v=8'; rs.async = true; document.head.appendChild(rs); } } catch (_) {}   // les logos des réseaux (receipt-social.js), chargés ici : les pages sont à leur plafond de balises. KiwiReceipt.ext : rendus posés par un autre fichier (doc.gift → receipt-gift.js, doc.prebill → receipt-prebill.js, ce fichier étant à son plafond)
  var QR_SVG = /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="\d{1,4}" height="\d{1,4}" viewBox="0 0 \d{1,3} \d{1,3}" shape-rendering="crispEdges" role="img" aria-label="QR code"><rect width="\d{1,3}" height="\d{1,3}" fill="#[0-9a-fA-F]{3,8}"\/><path fill="#[0-9a-fA-F]{3,8}" d="[Mhvz0-9,\-]*"\/><\/svg>$/;   /* le seul dessin admis sur le ticket : celui de qrcode.js, rien d'autre */ function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  /* ═══════════════════ l'établissement concerné ═══════════════════
   * Rigoureusement la même cascade que assets/hours.js : le tableau de bord
   * raisonne en identifiants de venue, la caisse en slugs de magasin, et les
   * deux doivent atterrir sur LA MÊME fiche — sinon le comptoir imprime une
   * enseigne et le bureau en règle une autre. Toute correction ici doit être
   * reportée là-bas (et dans day-report.js), les trois sont solidaires. */
  function venueKey(explicit) {
    if (explicit) {
      try {
        var KV = window.KiwiVenue;
        if (KV && KV.VENUES && KV.VENUES[explicit]) return explicit;   /* déjà une venue */
        var CD = window.KiwiCloudDoc;
        if (KV && KV.VENUES && CD && CD.slugFor) {
          var ids = Object.keys(KV.VENUES);
          for (var i = 0; i < ids.length; i++) {
            if (CD.slugFor(ids[i]) === explicit) return ids[i];        /* c'était un slug */
          }
        }
      } catch (_) {}
      return explicit;
    }
    try { var kv = window.KiwiVenue && window.KiwiVenue.getVenue && window.KiwiVenue.getVenue(); if (kv) return kv; } catch (_) {}
    try { var v = window.KiwiStore && window.KiwiStore.currentVenue && window.KiwiStore.currentVenue(); if (v) return v; } catch (_) {}
    try { var s = window.KiwiCloudDoc && window.KiwiCloudDoc.currentSlug && window.KiwiCloudDoc.currentSlug(); if (s) return s; } catch (_) {}
    try { var dr = window.KiwiDayReport && window.KiwiDayReport.storeSlug && window.KiwiDayReport.storeSlug(); if (dr) return dr; } catch (_) {}
    try { if (window.KiwiPlatform && typeof window.KiwiPlatform.pairedMerchant === 'function') { var pm = window.KiwiPlatform.pairedMerchant(); if (pm) return pm; } } catch (_) {}
    try { var pv = JSON.parse(localStorage.getItem('kiwiPairedVenue') || 'null'); if (pv && pv.merchant) return pv.merchant; } catch (_) {}
    return null;
  }

  /* ═══════════════════ LA FICHE ÉTABLISSEMENT (business) ═══════════════════
   * Les mentions légales marocaines. Ce document est la SOURCE : l'éditeur de
   * reçu, le ticket, la facture et tout ce qui viendra ensuite le lisent, et
   * seule la fiche « Mes établissements » l'écrit. */

  /* `fiscal` et non `if` : `if` est un mot réservé, et une clé qu'on ne peut
   * pas écrire `o.if` finit toujours par être lue de travers quelque part. */
  var LEGAL_FIELDS = [
    { k: 'legalName', label: { fr: 'Raison sociale', en: 'Legal name', ar: 'الاسم القانوني' }, important: true },
    { k: 'address', label: { fr: 'Adresse', en: 'Address', ar: 'العنوان' }, important: true },
    { k: 'city', label: { fr: 'Ville', en: 'City', ar: 'المدينة' }, important: false },
    { k: 'phone', label: { fr: 'Téléphone', en: 'Phone', ar: 'الهاتف' }, important: true },
    { k: 'ice', get label() { return (ext.country && ext.country.taxLabel()) || { fr: 'ICE', en: 'ICE', ar: 'ICE' }; }, important: true },   // « NIF » pour un commerce espagnol
    { k: 'fiscal', label: { fr: 'Identifiant fiscal (IF)', en: 'Tax ID (IF)', ar: 'الرقم الضريبي' }, important: true },
    { k: 'rc', label: { fr: 'Registre de commerce (RC)', en: 'Trade register (RC)', ar: 'السجل التجاري' }, important: true },
    { k: 'patente', label: { fr: 'Patente', en: 'Patente', ar: 'الباتنتا' }, important: true },
    { k: 'cnss', label: { fr: 'CNSS', en: 'CNSS', ar: 'CNSS' }, important: false },
    { k: 'email', label: { fr: 'Email', en: 'Email', ar: 'البريد' }, important: false },
    { k: 'web', label: { fr: 'Site web', en: 'Website', ar: 'الموقع' }, important: false },
  ];

  function blankBusiness() {
    return { v: VER, name: '', tradeName: '', logo: '', slogan: '', legal: {}, updatedAt: 0 };
  }
  function normalizeBusiness(d) {
    var o = blankBusiness();
    if (!d || typeof d !== 'object') return o;
    o.name = str(d.name, 90);
    o.tradeName = str(d.tradeName, 90);
    if (typeof d.logo === 'string' && d.logo.indexOf('data:image/') === 0) o.logo = d.logo.slice(0, 350000);
    o.slogan = str(d.slogan, 120);
    var src = (d.legal && typeof d.legal === 'object') ? d.legal : d;
    LEGAL_FIELDS.forEach(function (f) {
      var v = str(src[f.k], f.k === 'address' ? 160 : 90);
      if (v) o.legal[f.k] = v;
    });
    o.updatedAt = num(d.updatedAt);
    return o;
  }
  function businessEmpty(d) {
    d = normalizeBusiness(d);
    return !d.name && !d.tradeName && !d.logo && !d.slogan && !Object.keys(d.legal).length;
  }

  /* ═══════════════════ LA FICHE REÇU (receipt) ═══════════════════ */

  function blankConfig() {
    return {
      v: VER,
      look: {
        logo: '',            /* data: URI, ≤ 300 ko avant encodage — receipt-ui.js */
        logoOn: true,
        header: '',          /* remplace l'enseigne en tête ; vide = le nom de l'établissement */
        tagline: '',
        contact: 'full',     /* full | compact | off — présentation adresse + téléphone */
      },
      show: {
        cashier: true,
        terminal: true,
        customer: true,
        loyalty: true,
        itemRef: false,      /* la référence article sous chaque ligne */
        itemBarcode: false,  /* le code-barres article, quand la ligne en porte un */
        legal: { ice: true, fiscal: true, rc: true, patente: true, cnss: false },
      },
      /* La TVA. `mode:'none'` par défaut et c'est délibéré : beaucoup de petits
       * commerces marocains ne facturent pas de TVA, et une ligne « TVA 10 % »
       * affichée d'office est un chiffre inventé sur une pièce comptable. Le
       * propriétaire l'active et choisit son taux ; tant qu'il ne l'a pas fait,
       * le ticket montre un total, pas une ventilation. */
      vat: (function () { var dv = ext.country && ext.country.vatDefault(); return { mode: dv ? 'rate' : 'none', rate: dv || 20, included: true }; })(),   // Espagne : IVA 21 % inclus (receipt-country.js)
      msg: {
        welcome: '',
        thanks: '',
        policy: '',          /* retours & échanges */
        social: '', icons: '', socialAt: '',   /* socialAt 'top' : sous le nom (Vogue Home, 4 déc.) · @instagram, page, … une ligne libre · icons : les logos choisis */
        web: '',
        whatsapp: '', phone: '',   /* téléphone du pied, à côté du WhatsApp (Mabs, 29 nov. 2026) */
        qr: 'none',          /* none | web | whatsapp | custom */
        qrText: '',
      },
      print: {
        paper: '80',
        decimals: 'auto',    /* auto | always | never */
        lang: 'auto',        /* auto | fr | en | ar */
        second: '',          /* '' | fr | en | ar — le ticket bilingue */
        density: 'normal',   /* compact | normal | airy */
      },
      validity: { avoirDays: null, avanceDays: null },   // jours de vie d'un avoir / d'une avance ; null = sans limite
      updatedAt: 0,
    };
  }

  var PAPERS = ['80', '58', '57', '76', '110', '112'];

  function normalizeConfig(d) {
    var o = blankConfig();
    if (!d || typeof d !== 'object') return o;
    var L = d.look || {}, S = d.show || {}, M = d.msg || {}, P = d.print || {}, V = d.vat || {};
    /* receipt-ui accepts a 300 KiB PNG/JPEG. Base64 adds roughly one third, so
       truncating the data URI at 200k made a perfectly accepted logo invalid
       before it ever reached the caisse. The receipt API has a matching 500k
       per-string safety rail. Keep the image whole or reject it whole. */
    if (typeof L.logo === 'string' && L.logo.indexOf('data:image/') === 0 && L.logo.length <= 500000) o.look.logo = L.logo;
    o.look.logoOn = L.logoOn !== false; o.look.layout = L.layout === 'clean' ? 'clean' : '';
    o.look.header = str(L.header, 60);
    o.look.tagline = str(L.tagline, 80);
    o.look.contact = ['full', 'compact', 'off'].indexOf(L.contact) >= 0 ? L.contact : 'full';

    ['cashier', 'terminal', 'customer', 'loyalty', 'itemRef', 'itemBarcode'].forEach(function (k) {
      if (S[k] != null) o.show[k] = !!S[k];
    });
    var SL = S.legal || {};
    Object.keys(o.show.legal).forEach(function (k) { if (SL[k] != null) o.show.legal[k] = !!SL[k]; });

    var dv = ext.country && ext.country.vatDefault(); o.vat.mode = (V.mode === 'rate' || (V.mode == null && dv)) ? 'rate' : 'none';   // Espagne : IVA 21 % inclus par défaut (receipt-country.js)
    var r = num(V.rate);
    o.vat.rate = (r > 0 && r <= 100) ? Math.round(r * 100) / 100 : (dv || 20);
    o.vat.included = V.included !== false;

    o.msg.welcome = str(M.welcome, 120);
    o.msg.thanks = str(M.thanks, 120);
    o.msg.policy = str(M.policy, 240);
    o.msg.social = str(M.social, 120); o.msg.socialAt = M.socialAt === 'top' ? 'top' : ''; o.msg.icons = String(M.icons || '').toLowerCase().replace(/[^a-z,]/g, '').slice(0, 60);   /* logos du pied : '' = ceux nommés sur la ligne, 'none' = aucun, 'instagram,tiktok' = choisis dans l'éditeur */
    o.msg.web = str(M.web, 120);
    o.msg.whatsapp = str(M.whatsapp, 40); o.msg.phone = str(M.phone, 30);
    o.msg.qr = ['none', 'web', 'whatsapp', 'custom'].indexOf(M.qr) >= 0 ? M.qr : 'none';
    o.msg.qrText = str(M.qrText, 160);

    o.print.paper = PAPERS.indexOf(String(P.paper)) >= 0 ? String(P.paper) : '80';
    o.print.decimals = ['auto', 'always', 'never'].indexOf(P.decimals) >= 0 ? P.decimals : 'auto';
    o.print.lang = ['auto', 'fr', 'en', 'ar'].indexOf(P.lang) >= 0 ? P.lang : 'auto';
    o.print.second = ['', 'fr', 'en', 'ar'].indexOf(P.second) >= 0 ? P.second : '';
    o.print.density = ['compact', 'normal', 'airy'].indexOf(P.density) >= 0 ? P.density : 'normal';
    /* Un ticket bilingue dans la même langue deux fois n'est pas bilingue. */
    if (o.print.second && o.print.second === o.print.lang) o.print.second = '';

    /* Validité des bons : un entier de 1 à 3650 jours ; vide, 0 ou illisible = sans limite. */
    var VD = d.validity || {}, days = function (x) { var n = x === '' || x == null || typeof x === 'boolean' ? NaN : Math.round(Number(x)); return n >= 1 ? Math.min(3650, n) : null; };
    o.validity = { avoirDays: days(VD.avoirDays), avanceDays: days(VD.avanceDays) };

    o.updatedAt = num(d.updatedAt);
    return o;
  }
  /* Une fiche « vide » = jamais réglée. Sert au miroir serveur : ne jamais
   * écraser la fiche d'un autre appareil avec un formulaire jamais ouvert. */
  function configEmpty(d) {
    if (!d || typeof d !== 'object') return true;
    return !num(d.updatedAt);
  }

  /* ═══════════════════ persistance ═══════════════════ */

  var bizStore = null, cfgStore = null;
  /* Pourquoi la dernière remontée n'est pas partie, quand elle n'est pas partie.
     Vide = rien à signaler. Lu par l'éditeur (receipt-ui.js) pour prévenir. */
  var refused = '';
  function BS() {
    if (bizStore) return bizStore;
    if (!window.KiwiStore || !window.KiwiStore.define) return null;
    bizStore = window.KiwiStore.define('business', {
      blank: blankBusiness, cloud: true,
      isEmpty: function (d) { return businessEmpty(d); },
      merge: mergeByDate(businessEmpty),
    });
    return bizStore;
  }
  function CS() {
    if (cfgStore) return cfgStore;
    if (!window.KiwiStore || !window.KiwiStore.define) return null;
    cfgStore = window.KiwiStore.define('receipt', {
      blank: blankConfig, cloud: true,
      isEmpty: function (d) { return configEmpty(d); },
      merge: mergeByDate(configEmpty),
      /* Le reçu est le seul document de Kiwi qui porte une IMAGE. C'est donc le
       * seul qui puisse se faire refuser pour sa taille — et le refuser en
       * silence serait le pire des cas : le commerçant voit son nouveau ticket
       * dans l'aperçu du tableau de bord et son comptoir imprime l'ancien. */
      onRefused: function (why) { refused = why || 'too-large'; fire(venueKey()); },
    });
    return cfgStore;
  }
  /* Deux appareils qui règlent le même reçu : le dernier enregistré gagne, en
   * bloc. Fusionner champ par champ produirait un ticket que personne n'a
   * validé — l'en-tête d'un appareil sur le pied de page de l'autre. */
  function mergeByDate(isEmpty) {
    return function (mine, theirs) {
      if (!theirs || isEmpty(theirs)) return mine;
      if (!mine || isEmpty(mine)) return theirs;
      return (num(mine.updatedAt) >= num(theirs.updatedAt)) ? mine : theirs;
    };
  }

  var subs = [];
  function subscribe(fn) { if (typeof fn === 'function') subs.push(fn); return function () { subs = subs.filter(function (f) { return f !== fn; }); }; }
  function fire(vid) { subs.forEach(function (f) { try { f(vid); } catch (_) {} }); }
  (function wire() {
    if (!window.KiwiStore || !window.KiwiStore.subscribe) return;
    window.KiwiStore.subscribe('receipt', function (v) { fire(v); });
    window.KiwiStore.subscribe('business', function (v) { fire(v); });
  })();

  /* ── la fiche établissement ─────────────────────────────────────────────── */

  /* Reprise de l'ancien stockage. Les mentions légales vivaient dans
   * `kiwiSet:biz:<carte>:<champ>` — par NAVIGATEUR, et rangées sous
   * l'identifiant d'une carte d'écran, pas d'un établissement. Un commerçant
   * qui avait rempli son ICE le retrouve donc ici, une fois, au premier accès :
   * lui redemander ce qu'il a déjà saisi serait la meilleure façon de lui faire
   * croire que Kiwi perd ses données. */
  var LEGACY_MAP = { name: 'name', address: 'address', city: 'city', phone: 'phone', ice: 'ice', fiscal: 'fiscal', rc: 'rc', patente: 'patente', cnss: 'cnss' };
  var migrated = Object.create(null);
  function legacyBusiness(bizId) {
    var out = {};
    try {
      Object.keys(LEGACY_MAP).forEach(function (k) {
        var v = localStorage.getItem('kiwiSet:biz:' + bizId + ':' + LEGACY_MAP[k]);
        if (v && String(v).trim()) out[k] = String(v).trim();
      });
    } catch (_) {}
    return out;
  }
  function migrateBusiness(vid, bizId) {
    if (!vid || !bizId || migrated[vid + '|' + bizId]) return;
    migrated[vid + '|' + bizId] = 1;
    var s = BS(); if (!s) return;
    var cur = normalizeBusiness(s.get(vid));
    if (!businessEmpty(cur)) return;                 /* déjà réglé : on ne touche à rien */
    var old = legacyBusiness(bizId);
    var keys = Object.keys(old);
    if (!keys.length) return;
    var doc = blankBusiness();
    if (old.name) doc.name = old.name;
    keys.forEach(function (k) { if (k !== 'name') doc.legal[k] = old[k]; });
    doc.updatedAt = Date.now();
    s.set(doc, vid);
  }

  function getBusiness(venueId) {
    var vid = venueKey(venueId);
    var s = BS();
    var doc = normalizeBusiness(s && vid ? s.get(vid) : null);
    /* Le nom affiché n'est pas une mention légale : il vient de l'établissement
     * actif si la fiche ne le porte pas. Un ticket sans enseigne n'existe pas. */
    if (!doc.name) doc.name = venueName(vid);
    return doc;
  }
  function setBusiness(patch, venueId) {
    var vid = venueKey(venueId);
    var s = BS(); if (!s || !vid) return null;
    var doc = normalizeBusiness(s.get(vid));
    patch = patch || {};
    if (patch.name != null) doc.name = str(patch.name, 90);
    if (patch.tradeName != null) doc.tradeName = str(patch.tradeName, 90);
    if (patch.logo != null) doc.logo = (typeof patch.logo === 'string' && patch.logo.indexOf('data:image/') === 0) ? patch.logo.slice(0, 350000) : '';
    if (patch.slogan != null) doc.slogan = str(patch.slogan, 120);
    var src = patch.legal || patch;
    LEGAL_FIELDS.forEach(function (f) {
      if (src[f.k] == null) return;
      var v = str(src[f.k], f.k === 'address' ? 160 : 90);
      if (v) doc.legal[f.k] = v; else delete doc.legal[f.k];
    });
    doc.updatedAt = Date.now();
    s.set(doc, vid);
    /* Enregistrer dans l'éditeur est une action explicite : ne pas attendre le
       debounce générique avant d'envoyer la fiche que la caisse doit imprimer. */
    try { var bc = s.cloud && s.cloud(); if (bc && bc.flush) bc.flush(); } catch (_) {}
    fire(vid);
    return doc;
  }
  function venueName(vid) {
    try {
      var KV = window.KiwiVenue;
      if (KV && KV.VENUES && KV.VENUES[vid]) return KV.VENUES[vid].name || '';
      if (KV && KV.getCurrentVenueData) { var d = KV.getCurrentVenueData(); if (d && d.name) return d.name; }
    } catch (_) {}
    try { var pv = (window.KiwiPlatform && typeof window.KiwiPlatform.pairedVenue === 'function' && window.KiwiPlatform.pairedVenue()) || JSON.parse(localStorage.getItem('kiwiPairedVenue') || 'null'); if (pv && pv.name) return pv.name; } catch (_) {}
    try { if (window.KiwiMe && window.KiwiMe.business) return String(window.KiwiMe.business); } catch (_) {}
    return '';
  }

  /* Ce qui manque encore. Renvoyé aux RÉGLAGES, jamais au ticket. */
  function missing(venueId) {
    var b = getBusiness(venueId);
    return LEGAL_FIELDS.filter(function (f) { return f.important && !b.legal[f.k]; })
      .map(function (f) { return { key: f.k, label: f.label[lang()] || f.label.fr }; });
  }
  function isComplete(venueId) { return missing(venueId).length === 0; }

  /* ── la fiche reçu ──────────────────────────────────────────────────────── */

  function getConfig(venueId) {
    var vid = venueKey(venueId), s = CS();
    return normalizeConfig(s && vid ? s.get(vid) : null);
  }
  function setConfig(cfg, venueId) {
    var vid = venueKey(venueId);
    var s = CS(); if (!s || !vid) return null;
    refused = '';                      /* on repart optimiste : le refus, s'il
                                          revient, viendra du serveur lui-même */
    var doc = normalizeConfig(cfg);
    doc.updatedAt = Date.now();
    s.set(doc, vid);
    /* Même garantie pour l'apparence du reçu. Le bouton Enregistrer doit rendre
       le nouveau ticket disponible au comptoir tout de suite. */
    try { var cc = s.cloud && s.cloud(); if (cc && cc.flush) cc.flush(); } catch (_) {}
    fire(vid);
    return doc;
  }
  function isConfigured(venueId) { return !configEmpty(CS() && venueKey(venueId) ? CS().get(venueKey(venueId)) : null); }

  /* ═══════════════════ LE NUMÉRO DE TICKET ═══════════════════
   * Ce que faisait la caisse restaurant : `'KW-' + random(28000..29999)`. Deux
   * tickets pouvaient porter le même numéro le même jour, et rien ne montait.
   * Un numéro de reçu est une référence comptable ; il se compte.
   *
   * Format : <AAMMJJ>-<NNNN>-<TT>. La date parce qu'un commerçant cherche un
   * ticket par jour ; la séquence parce qu'elle doit monter ; l'étiquette de
   * terminal (KiwiPosSale.deviceTag) parce que deux caisses du même magasin
   * comptent chacune de leur côté hors ligne et ne doivent pas se percuter.
   * Le compteur est LOCAL et remis à zéro chaque jour : une caisse doit pouvoir
   * numéroter un ticket sans réseau. */
  var SEQ_KEY = 'kiwi:receiptSeq:';
  function today6(d) {
    d = d || new Date();
    return String(d.getFullYear()).slice(2) + pad2(d.getMonth() + 1) + pad2(d.getDate());
  }
  function deviceTag() {
    try { if (window.KiwiPosSale && window.KiwiPosSale.deviceTag) return window.KiwiPosSale.deviceTag(); } catch (_) {}
    return '';
  }
  var seqMemo = {};
  function nextRef(venueId, at) {
    var vid = venueKey(venueId) || 'store';
    var day = today6(at instanceof Date ? at : new Date());
    var k = SEQ_KEY + vid + ':' + day;
    /* The in-memory mirror keeps counting when storage refuses the write (full,
       private mode): without it every ticket of the session got -0001. */
    var stored = 0;
    try { stored = parseInt(localStorage.getItem(k), 10) || 0; } catch (_) {}
    var n = Math.max(stored, seqMemo[k] || 0) + 1;
    seqMemo[k] = n;
    try { localStorage.setItem(k, String(n)); } catch (_) {}
    try { pruneSeq(vid, day); } catch (_) {}
    var tag = deviceTag();
    return day + '-' + String(n).padStart(4, '0') + (tag ? '-' + tag : '');
  }
  /* Un compteur par jour et par magasin, ça fait une clé par jour. On garde les
   * quatre derniers jours : assez pour rouvrir la veille, pas assez pour
   * remplir le stockage d'un commerce ouvert depuis trois ans. */
  function pruneSeq(vid, keepDay) {
    var pre = SEQ_KEY + vid + ':';
    var kill = [];
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      if (k && k.indexOf(pre) === 0 && k.slice(pre.length) !== keepDay) kill.push(k);
    }
    if (kill.length > 4) kill.sort().slice(0, kill.length - 4).forEach(function (k) { try { localStorage.removeItem(k); } catch (_) {} });
  }

  /* ═══════════════════ LE DOCUMENT ═══════════════════
   * build(sale, opts) → le ticket, rendu, prêt à imprimer OU à figer.
   *
   *   sale = { ref, ts|time, lines:[{name,qty,unit,total,ref,barcode,note}],
   *            subtotal, discount, tip, total, pay:[{label,amount}] | method,
   *            cashier, terminal, customer:{name,loyalty,points},
   *            kind:'sale'|'refund', of, reason, change, received }
   */
  function build(sale, opts) {
    sale = sale || {}; opts = opts || {};
    var vid = venueKey(opts.venueId);
    var cfg = opts.config ? normalizeConfig(opts.config) : getConfig(vid);
    var biz = opts.business ? normalizeBusiness(opts.business) : getBusiness(vid);
    var L = cfg.print.lang === 'auto' ? lang() : cfg.print.lang;
    var T = dict(L);
    var at = sale.ts != null ? new Date(sale.ts) : (sale.time instanceof Date ? sale.time : new Date(sale.time || Date.now()));
    if (isNaN(at.getTime())) at = new Date();
    var refund = sale.kind === 'refund';

    /* ── les lignes ── */
    var lines = [];
    (Array.isArray(sale.lines) ? sale.lines : []).slice(0, 120).forEach(function (l) {
      var qty = num(l && l.qty) || 1;
      var total = Math.abs(num(l && (l.total != null ? l.total : (l.amount != null ? l.amount : (num(l.unit) * qty)))));
      /* A formula is billed internally as one parent line, but its receipt must
       * explain that total: base menu + every selected component supplement.
       * Free choices remain explicit at 0 MAD. Paid choices carry their exact
       * server-authoritative amount. Subtracting the choice rows from the
       * parent is presentation only and keeps the printed rows equal to the
       * amount actually paid (40 + 0 + 12 = 52, never 52 + 12). */
      var choices = (Array.isArray(l && l.formulaChoices) ? l.formulaChoices : []).slice(0, 60).map(function (choice) {
        return {
          name: str(choice && choice.name, 60) || T.article,
          qty: num(choice && choice.qty) || qty,
          total: Math.abs(num(choice && choice.total)),
        };
      });
      var choiceTotal = choices.reduce(function (sum, choice) { return sum + choice.total; }, 0);
      var o = { name: str(l && l.name, 60) || T.article, qty: qty, total: Math.max(0, total - choiceTotal) };
      var unit = num(l && (l.unit != null ? l.unit : l.price));
      if (unit && qty > 1) o.unit = Math.abs(unit);
      if (cfg.show.itemRef && l && l.ref) o.ref = str(l.ref, 32);
      if (cfg.show.itemBarcode && l && l.barcode) o.barcode = str(l.barcode, 20);
      if (l && l.note) o.note = str(l.note, 60);
      lines.push(o);
      choices.forEach(function (choice) {
        var row = { name: choice.name, qty: choice.qty, total: choice.total, formulaChoice: true };
        if (choice.total && choice.qty > 1) row.unit = choice.total / choice.qty;
        lines.push(row);
      });
    });

    /* ── les totaux ──
     * On part du TOTAL réellement encaissé et on remonte : c'est lui qui a été
     * payé, le reste est de la présentation. L'inverse (recomposer le total à
     * partir des lignes) ferait diverger le ticket et le tiroir dès qu'une
     * remise n'est pas répercutée ligne à ligne. */
    var linesSum = lines.reduce(function (s, l) { return s + l.total; }, 0);
    var discount = Math.abs(num(sale.discount != null ? (sale.discount.amount != null ? sale.discount.amount : sale.discount) : 0));
    var total = sale.total != null ? Math.abs(num(sale.total)) : Math.max(0, linesSum - discount);
    var subtotal = sale.subtotal != null ? Math.abs(num(sale.subtotal)) : (linesSum || total + discount);
    var tip = Math.abs(num(sale.tip));

    /* ── LA PROMOTION EST NOMMÉE, PAS FONDUE DANS « REMISE » ──
     * Une promotion et une remise n'ont pas la même origine : l'une est une
     * décision du magasin qui vaut pour tout le monde, l'autre un geste fait à
     * cette cliente-ci. Les additionner sous un seul mot rend le reçu
     * invérifiable — la cliente a vu « −30 % » en vitrine, elle veut retrouver
     * ces −30 % sur son ticket, et non un total de remise qui ne correspond à
     * aucune affiche. C'est aussi ce qui permet, trois jours plus tard, de
     * savoir à quel titre l'article avait baissé. */
    var promo = Math.abs(num(sale.promo != null ? (sale.promo.amount != null ? sale.promo.amount : sale.promo) : 0));
    var promoLabel = str((sale.promo && sale.promo.label) || '', 40);

    var totals = { subtotal: subtotal, discount: discount, promo: promo, promoLabel: promoLabel, tip: tip, total: total, vat: null };
    if (cfg.vat.mode === 'rate' && total > 0) {
      // Centimes entiers ; la TVA incluse est le résidu du HT arrondi.
      var cents = Math.round(total * 100), rate = Math.round(cfg.vat.rate * 100);
      var htCents = cfg.vat.included ? Math.floor((cents * 10000 + (10000 + rate) / 2) / (10000 + rate)) : cents;
      var ht = htCents / 100;
      var tva = (cfg.vat.included ? cents - htCents : Math.floor((cents * rate + 5000) / 10000)) / 100;
      totals.vat = { rate: cfg.vat.rate, ht: round2(ht), tva: round2(tva), included: cfg.vat.included };
    }

    /* ── le paiement ── */
    var pay = [];
    if (Array.isArray(sale.pay) && sale.pay.length) {
      /* Un mode, une ligne. Une vente réglée en deux fois en espèces (50 puis
         150) imprimait deux lignes « Espèces », que la cliente lit comme deux
         paiements (Santos, ticket 36577). Les parts d'un même libellé
         s'additionnent, en centimes ; deux avoirs différents gardent chacun
         leur ligne parce que leur libellé porte leur code. */
      var byLabel = {};
      sale.pay.forEach(function (p) {
        /* Un avoir ou une carte cadeau : le mot dans la langue du ticket, le code, et ce
           qui reste dessus. La cliente repartait avec « Avoir CC-… » sans savoir combien. */
        var credit = !!(p && p.m === 'avoir' && p.code), gift = credit && /^CC-/.test(p.code);
        var label = credit ? methodLabel(gift ? 'cartecadeau' : 'avoir', T) + ' ' + str(p.code, 24) : methodLabel(p && (p.label || p.method || p.m), T);
        var cents = Math.round(Math.abs(num(p && p.amount)) * 100);
        if (byLabel[label]) { byLabel[label].cents += cents; return; }
        byLabel[label] = { label: label, cents: cents };
        if (credit && p.left != null) { byLabel[label].left = Math.round(Math.abs(num(p.left)) * 100); byLabel[label].leftLabel = gift ? T.leftGift : T.leftCredit; }
        pay.push(byLabel[label]);
      });
      pay = pay.slice(0, 6).map(function (p) {
        var line = { label: p.label, amount: p.cents / 100 };
        if (p.left != null) { line.left = p.left / 100; line.leftLabel = p.leftLabel; }
        return line;
      });
    } else if (sale.method) {
      pay = [{ label: methodLabel(sale.method, T), amount: total + tip }];
    }

    var doc = {
      v: VER,
      lang: L, second: cfg.print.second || '',
      paper: opts.paper || cfg.print.paper,
      density: cfg.print.density, layout: cfg.look.layout,
      decimals: decimalsFor(cfg.print.decimals, [total, subtotal, discount, tip].concat(lines.map(function (l) { return l.total; }), lines.map(function (l) { return l.unit || 0; }), pay.map(function (p) { return p.amount; }), pay.map(function (p) { return p.left || 0; }), [num(sale.received), num(sale.change)])),   /* « 73 × 2 » pour 145, « Rendu 23 » pour 22,50 : l'unité et la monnaie gardent leurs centimes */
      kind: refund ? 'refund' : 'sale',
      shop: shopBlock(biz, cfg),
      welcome: cfg.msg.welcome,
      meta: metaBlock(sale, cfg, at, T, opts),
      lines: lines,
      totals: totals,
      pay: pay,
      cash: (sale.received != null || sale.change != null)
        ? { received: Math.abs(num(sale.received)), change: Math.abs(num(sale.change)) } : null,
      customer: customerBlock(sale, cfg),
      acompte: sale.acompte && Number(sale.acompte.total) > 0
        ? { total: Math.abs(num(sale.acompte.total)), paid: Math.abs(num(sale.acompte.paid)),
            remaining: Math.abs(num(sale.acompte.remaining)),
            until: sale.acompte.untilText ? str(sale.acompte.untilText, 40) : '', brief: Math.min(2, Math.max(0, Math.round(num(sale.acompte.brief)))) } : null,   /* brief : 1 = « Reste à régler » seul (vente du jour), 2 = rien, le règlement le dit déjà */
      refund: refund ? { of: str(sale.of, 40), reason: str(sale.reason, 80) } : null,
      foot: {
        thanks: cfg.msg.thanks,
        policy: cfg.msg.policy,
        social: cfg.msg.social, icons: cfg.msg.icons, socialAt: cfg.msg.socialAt,
        web: cfg.msg.web,
        whatsapp: cfg.msg.whatsapp, phone: cfg.msg.phone,
      },
      qr: qrFor(cfg),
      ticketCode: (!refund && opts.ticketCode && str(sale.ref, 40)) || '', cardUrl: (!refund && str(opts.cardUrl, 300)) || '', cardSvg: (!refund && opts.cardUrl && QR_SVG.test(String(opts.cardSvg || '').slice(0, 60000)) && opts.cardSvg) || '', /* N° en Code 128 pour les retours (boutique) ; QR de la carte fidélité Wallet (assets/wallet-till.js › cardUrl) */
      /* Le mot qui marque une réimpression. `copy: true` demande celui de la
       * langue du ticket — un caissier arabophone imprimait « DUPLICATA » parce
       * que l'appelant écrivait le mot français en dur, sur un reçu par ailleurs
       * entièrement en arabe. Une chaîne reste acceptée telle quelle : un métier
       * qui veut son propre mot (« COPIE ATELIER ») le passe encore. */
      copy: opts.copy === true ? T.copy : str(opts.copy, 40),
      T: T,
    };
    return doc;
  }

  /* ═══════════════════ LA LISTE DES VENTES, EN TICKET ═══════════════════
   * Un récapitulatif — les ventes d'une journée, une ligne chacune — sorti sur
   * le MÊME papier que les reçus : le logo du commerçant, son en-tête, ses
   * mentions légales, sa largeur de rouleau, sa langue, ses décimales. C'est
   * tout l'intérêt de passer par ici plutôt que d'écrire une mise en page à
   * part : le commerçant a choisi son ticket une fois, dans le tableau de bord,
   * et ce document-là en hérite sans qu'on ait à le lui redemander.
   *
   * CE N'EST PAS UN REÇU, et ça doit se voir. Un récapitulatif porte son titre
   * en bandeau, n'affiche ni mode de paiement encaissé, ni rendu, ni cliente,
   * et ne s'appelle jamais « duplicata ». Un papier de 17 670 MAD qu'on peut
   * confondre avec un ticket de vente est un papier dangereux.
   *
   * On ne recalcule rien : chaque ligne est une vente déjà encaissée, et le
   * total est leur somme. Le détail par mode de paiement, quand les ventes le
   * portent, parce que c'est ce qu'on compare au tiroir en fin de journée. */
  function buildSummary(sales, opts) {
    opts = opts || {};
    var vid = venueKey(opts.venueId);
    var cfg = opts.config ? normalizeConfig(opts.config) : getConfig(vid);
    var biz = opts.business ? normalizeBusiness(opts.business) : getBusiness(vid);
    var L = cfg.print.lang === 'auto' ? lang() : cfg.print.lang;
    var T = dict(L);
    var list = (Array.isArray(sales) ? sales : []).slice(0, 300);

    var rows = list.map(function (s) {
      var at = new Date(s && s.ts != null ? s.ts : Date.now());
      if (isNaN(at.getTime())) at = new Date();
      var clock = (window.KiwiDayReport?.wall?.(at) || at);
      return {
        time: pad2(clock.getHours()) + ':' + pad2(clock.getMinutes()),
        ts: at.getTime(),
        ref: str(s && s.ref, 40),
        label: str(s && s.label, 60) || T.article,
        amount: Math.abs(num(s && s.total)),
        method: methodLabel((s && (s.raw || s.method)) || '', T),
      };
    });
    var total = rows.reduce(function (a, r) { return a + r.amount; }, 0);

    /* Par mode de paiement. Une vente sans mode reconnu ne va nulle part
       plutôt que dans un panier « Autre » qui affirmerait ce qu'on ignore. */
    var order = [], by = {};
    rows.forEach(function (r) {
      if (!r.method) return;
      if (!by[r.method]) { by[r.method] = { label: r.method, amount: 0, n: 0 }; order.push(r.method); }
      by[r.method].amount += r.amount;
      by[r.method].n++;
    });

    var from = opts.from != null ? new Date(opts.from) : (rows.length ? new Date(rows[rows.length - 1].ts) : new Date());
    var to = opts.to != null ? new Date(opts.to) : (rows.length ? new Date(rows[0].ts) : new Date());
    var f = (window.KiwiDayReport?.wall?.(from) || from), u = (window.KiwiDayReport?.wall?.(to) || to);

    return {
      v: VER,
      lang: L, second: cfg.print.second || '',
      paper: opts.paper || cfg.print.paper,
      density: cfg.print.density, layout: cfg.look.layout,
      decimals: decimalsFor(cfg.print.decimals, [total].concat(rows.map(function (r) { return r.amount; }))),
      kind: 'summary',
      shop: shopBlock(biz, cfg),
      welcome: '',
      meta: {
        ref: '',
        date: pad2(u.getDate()) + '/' + pad2(u.getMonth() + 1) + '/' + u.getFullYear(),
        time: pad2(f.getHours()) + ':' + pad2(f.getMinutes()) + ' · ' + pad2(u.getHours()) + ':' + pad2(u.getMinutes()),
        ts: to.getTime(),
        label: '',
      },
      summary: {
        title: str(opts.title, 40) || T.report,
        rows: rows,
        byMethod: order.map(function (k) { return by[k]; }),
        count: rows.length,
      },
      lines: [],
      totals: { subtotal: total, discount: 0, promo: 0, promoLabel: '', tip: 0, total: total, vat: null },
      pay: [],
      cash: null,
      customer: null,
      refund: null,
      foot: {
        thanks: '', policy: '', social: '', web: cfg.msg.web, whatsapp: '', phone: '',
      },
      qr: '',
      copy: '',
      T: T,
    };
  }

  function round2(n) { return Math.round(num(n) * 100) / 100; }
  function decimalsFor(mode, amounts) {
    if (mode === 'always') return true;
    if (mode === 'never') return false;
    return amounts.some(function (a) { return Math.abs(num(a) % 1) > 0.004; });
  }

  /* L'en-tête. `header` du réglage l'emporte sur le nom de l'établissement ;
   * la raison sociale ne s'affiche que si elle DIFFÈRE du nom commercial —
   * l'imprimer deux fois de suite fait douter du ticket. */
  function shopBlock(biz, cfg) {
    var name = cfg.look.header || biz.tradeName || biz.name || '';
    var legalName = biz.legal.legalName || '';
    var o = {
      name: name,
      legalName: (legalName && legalName.toLowerCase() !== String(name).toLowerCase()) ? legalName : '',
      tagline: cfg.look.tagline,
      logo: cfg.look.logoOn ? cfg.look.logo : '',
      contact: [],
      legal: [],
    };
    if (cfg.look.contact !== 'off') {
      var addr = [biz.legal.address, biz.legal.city].filter(Boolean);   /* la ville a son champ, elle a sa ligne (Vogue Home, 5 déc.) */
      addr.forEach(function (a) { o.contact.push(a); });
      if (biz.legal.phone) o.contact.push(biz.legal.phone);
      if (cfg.look.contact === 'full' && biz.legal.email) o.contact.push(biz.legal.email);
      /* `compact` : tout sur une ligne, pour les rouleaux 58 mm. */
      if (cfg.look.contact === 'compact') o.contact = [o.contact.join(' · ')].filter(Boolean);
    }
    /* Les mentions légales. UNE ligne par mention présente, et rien du tout
     * pour une mention absente — jamais « ICE : — ». */
    [['ice', 'ICE'], ['fiscal', 'IF'], ['rc', 'RC'], ['patente', 'Patente'], ['cnss', 'CNSS']].forEach(function (p) {
      if (!cfg.show.legal[p[0]]) return;
      var v = biz.legal[p[0]];
      if (v) o.legal.push((p[0] === 'ice' && ext.country ? ext.country.taxId() : p[1]) + ' ' + v);   // NIF en Espagne
    });
    return o;
  }

  function metaBlock(sale, cfg, at, T, opts) {
    /* Le libellé d'une vente partagée (« Table 5 · part 2 », « À emporter · part 1 »)
       est enregistré en français : la comptabilité et le flux serveur reconnaissent
       « · part N » dans le journal. On ne le réécrit donc jamais en stock ; on le
       dit dans la langue du papier au moment de l'imprimer. */
    var shown = str(sale.label, 60), part = T.__lang === 'fr' ? null : /^(.*?)\s*·\s*part\s*(\d+)$/i.exec(shown);
    if (part) shown = (part[1] ? part[1].replace(/^À emporter(?=$|\s)/, T.takeaway) + ' · ' : '') + T.share + ' ' + part[2];
    var clock = (window.KiwiDayReport?.wall?.(at) || at);
    var m = {
      ref: str(sale.ref, 40),
      date: pad2(clock.getDate()) + '/' + pad2(clock.getMonth() + 1) + '/' + clock.getFullYear(),
      time: pad2(clock.getHours()) + ':' + pad2(clock.getMinutes()),
      ts: at.getTime(),
      label: shown,
    };
    if (cfg.show.cashier && sale.cashier) m.cashier = str(String(sale.cashier).trim().split(/\s+/)[0], 40); if (num(sale.pager) >= 1 && num(sale.pager) <= 20) m.pager = Math.round(num(sale.pager));   /* prénom seul : le ticket part avec le client, la vente garde le nom entier (vie privée) · bipeur (restaurant de centre commercial) */
    if (cfg.show.terminal) {
      var t = str(sale.terminal, 24) || opts.terminal || deviceTag();
      if (t) m.terminal = t;
    }
    return m;
  }

  function customerBlock(sale, cfg) {
    if (!cfg.show.customer) return null;
    var c = sale.customer;
    if (!c || (!c.name && !c.phone)) return null;
    var o = { name: str(c.name, 60), phone: str(c.phone, 30), owed: num(c.owed) > 0 ? Math.round(num(c.owed) * 100) / 100 : 0 };   /* owed : tout ce que la cliente doit (boutique, maison), sous son nom */
    if (cfg.show.loyalty && (c.points != null || c.loyalty || c.of)) {
      o.loyalty = c.loyalty ? str(c.loyalty, 60) : null;
      if (num(c.of) > 0) { o.stamps = Math.round(num(c.stamps)); o.of = Math.round(num(c.of)); if (c.toGo === 0) o.toGo = 0; }   /* carte à tampons : « 4/10 » */
      else if (c.points != null) { o.points = Math.round(num(c.points)); if (num(c.earned) > 0) o.earned = Math.round(num(c.earned)); if (c.toGo != null && num(c.toGo) >= 0) o.toGo = Math.round(num(c.toGo)); }   /* ce ticket, et le reste jusqu'à la récompense */
    }
    return o;
  }

  function qrFor(cfg) {
    if (cfg.msg.qr === 'none') return '';
    if (cfg.msg.qr === 'web') return cfg.msg.web || '';
    if (cfg.msg.qr === 'whatsapp') return cfg.msg.whatsapp ? ('https://wa.me/' + cfg.msg.whatsapp.replace(/[^0-9]/g, '').replace(/^00/, '').replace(/^0(?=[5-7])/, '212')) : '';   /* « 06 06 … » local : wa.me veut 212 */
    return cfg.msg.qrText || '';
  }   /* La ligne « réseaux » qui porte un @compte (« Instagram & TikTok @mabs.outfitters ») devient un petit encart : « Suivez-nous · Instagram & TikTok », puis le compte en grand (Mabs, 28 nov. 2026). Sans @, elle reste une ligne libre. */ var socialOf = function (s, T, ic) { ic = String(ic || ''); var pick = ic && ic !== 'none' ? ic.split(',').filter(Boolean) : null; var m = String(s || '').match(/@[A-Za-z0-9._]{2,30}/); if (!m && !(pick && ext.social)) return null; var rest = String(s || '').replace(m ? m[0] : '', ' ').replace(/\s+/g, ' ').replace(/^[\s:·|•,–-]+|[\s:·|•,–-]+$/g, '').trim(); var p = ext.social && ic !== 'none' ? ext.social.parse(rest) : { names: [], left: rest }; return { handle: m ? m[0].replace(/\.+$/, '') : '', names: ext.social ? (pick || p.names) : [], label: (T.follow || 'Suivez-nous') + (p.left ? ' · ' + p.left : '') }; };   /* logos Facebook/Instagram/TikTok : receipt-social.js */

  var METHODS = {
    fr: { cheque: 'Chèque', delivery: 'À payer à la livraison', account: 'Sur le compte client', platform: 'Plateforme de livraison', offered: 'Offert', link: 'Lien de paiement', room: 'Note de chambre', cash: 'Espèces', card: 'Carte bancaire', tap: 'Sans contact', qr: 'QR', wallet: 'Virement', avoir: 'Avoir', gift: 'Carte cadeau', mixed: 'Mixte' },
    en: { cheque: 'Cheque', delivery: 'To pay on delivery', account: 'On account', platform: 'Delivery platform', offered: 'On the house', link: 'Payment link', room: 'Room bill', cash: 'Cash', card: 'Card', tap: 'Contactless', qr: 'QR', wallet: 'Transfer', avoir: 'Credit note', gift: 'Gift card', mixed: 'Split' },
    ar: { cheque: 'شيك', delivery: 'الأداء عند التسليم', account: 'على حساب الزبون', platform: 'منصة التوصيل', offered: 'مجاني', link: 'رابط الدفع', room: 'حساب الغرفة', cash: 'نقداً', card: 'بطاقة', tap: 'بدون تلامس', qr: 'QR', wallet: 'تحويل', avoir: 'رصيد', gift: 'بطاقة هدية', mixed: 'مختلط' },
  };
  function methodLabel(m, T) {
    /* Les accents TOMBENT avant la comparaison. Sans le NFD, « espèces » se
     * réduisait à « espces » — introuvable dans la table — et le ticket
     * imprimait le mot brut du métier au lieu du libellé du reçu. Même piège
     * que slugMerchant : en français, retirer `[^a-z]` d'une chaîne accentuée
     * ne l'aplatit pas, ça la mutile. */
    var k = String(m == null ? '' : m).normalize('NFD').replace(/[̀-ͯ]/g, '')
      .toLowerCase().replace(/[^a-z]/g, '');
    var map = { cheque: 'cheque', check: 'cheque', livraison: 'delivery', delivery: 'delivery', compte: 'account', account: 'account', debt: 'account', platform: 'platform', plateforme: 'platform', complimentary: 'offered', offert: 'offered', offerte: 'offered', link: 'link', lien: 'link', room: 'room', chambre: 'room', credit: 'avoir', split: 'mixed', especes: 'cash', espece: 'cash', cash: 'cash', liquide: 'cash', carte: 'card', card: 'card', cb: 'card', tpe: 'card', tap: 'tap', qr: 'qr', virement: 'wallet', wallet: 'wallet', transfer: 'wallet', avoir: 'avoir', cartecadeau: 'gift', mixte: 'mixed', mixed: 'mixed' };
    var hit = map[k];
    return hit ? (METHODS[T.__lang] || (ext.country && ext.country.methods(T.__lang)) || METHODS.fr)[hit] : str(m, 40);
  }

  /* ═══════════════════ les mots ═══════════════════ */
  var DICT = {
    fr: { __lang: 'fr', follow: 'Suivez-nous', pager: 'BIPEUR', article: 'Article', receipt: 'REÇU', refund: 'REMBOURSEMENT', no: 'N°', date: 'Date', time: 'Heure', cashier: 'Caissier', terminal: 'Terminal', client: 'Client', owed: 'Total dû', points: 'Points', stampCard: 'Carte fidélité', toGo: 'Encore {n} points pour la récompense', ready: 'Récompense prête pour la prochaine visite', subtotal: 'Sous-total', discount: 'Remise', promo: 'Promotion', saved: 'Vous avez économisé', ht: 'Total HT', vat: 'TVA', total: 'TOTAL', totalRefund: 'TOTAL REMBOURSÉ', tip: 'Pourboire', paid: 'Payé', received: 'Reçu', change: 'Rendu', origin: 'Ticket d’origine', reason: 'Motif', thanks: 'Merci de votre visite', copy: 'DUPLICATA', report: 'RAPPORT DE VENTES', period: 'Période', count: 'Ventes', avg: 'Panier moyen', ref: 'Réf.', share: 'part', takeaway: 'À emporter', card: 'Votre carte fidélité : scannez', leftCredit: 'Reste sur l’avoir', leftGift: 'Reste sur la carte', deposit: 'ACOMPTE', depositEnd: 'SOLDE DE L’ACOMPTE', billTotal: 'Total de la note', paidSoFar: 'Payé à ce jour', leftToPay: 'Reste à régler', heldUntil: 'Pièce gardée jusqu’au' },
    en: { __lang: 'en', follow: 'Follow us', pager: 'PAGER', article: 'Item', receipt: 'RECEIPT', refund: 'REFUND', no: 'No.', date: 'Date', time: 'Time', cashier: 'Cashier', terminal: 'Terminal', client: 'Customer', owed: 'Balance due', points: 'Points', stampCard: 'Loyalty card', toGo: '{n} more points to your reward', ready: 'Reward ready for your next visit', subtotal: 'Subtotal', discount: 'Discount', promo: 'Promotion', saved: 'You saved', ht: 'Net', vat: 'VAT', total: 'TOTAL', totalRefund: 'TOTAL REFUNDED', tip: 'Tip', paid: 'Paid', received: 'Received', change: 'Change', origin: 'Original receipt', reason: 'Reason', thanks: 'Thank you for your visit', copy: 'DUPLICATE', report: 'SALES REPORT', period: 'Period', count: 'Sales', avg: 'Average basket', ref: 'Ref.', share: 'share', takeaway: 'Takeaway', card: 'Your loyalty card: scan me', leftCredit: 'Left on the credit note', leftGift: 'Left on the card', deposit: 'DEPOSIT', depositEnd: 'DEPOSIT BALANCE', billTotal: 'Bill total', paidSoFar: 'Paid so far', leftToPay: 'Left to pay', heldUntil: 'Item held until' },
    ar: { __lang: 'ar', follow: 'تابعونا', pager: 'جهاز النداء', article: 'منتج', receipt: 'وصل', refund: 'استرجاع', no: 'رقم', date: 'التاريخ', time: 'الساعة', cashier: 'الصندوق', terminal: 'الجهاز', client: 'الزبون', owed: 'المبلغ المستحق', points: 'نقاط', stampCard: 'بطاقة الوفاء', toGo: 'تبقى {n} نقطة للمكافأة', ready: 'مكافأتكم جاهزة في الزيارة القادمة', subtotal: 'المجموع الفرعي', discount: 'تخفيض', promo: 'عرض', saved: 'وفّرت', ht: 'المجموع دون ض.ق.م', vat: 'ض.ق.م', total: 'المجموع', totalRefund: 'المبلغ المسترجع', tip: 'إكرامية', paid: 'المدفوع', received: 'المستلم', change: 'الباقي', origin: 'الوصل الأصلي', reason: 'السبب', thanks: 'شكراً على زيارتكم', copy: 'نسخة', report: 'تقرير المبيعات', period: 'الفترة', count: 'عدد المبيعات', avg: 'معدل السلة', ref: 'مرجع', share: 'جزء', takeaway: 'للأخذ', card: 'بطاقة الوفاء ديالك: سكاني', leftCredit: 'المتبقي في الرصيد', leftGift: 'المتبقي في البطاقة', deposit: 'عربون', depositEnd: 'باقي العربون', billTotal: 'مجموع الفاتورة', paidSoFar: 'المدفوع إلى الآن', leftToPay: 'الباقي للأداء', heldUntil: 'القطعة محجوزة حتى' },
  };
  function dict(l) { return DICT[l] || (ext.country && ext.country.dict(l)) || DICT.fr; }

  /* Le bon d'avoir : ses propres mots, à part du dictionnaire du reçu. */
  var VOUCHER = {
    fr: { gift: 'CARTE CADEAU', title: 'BON D\'AVOIR', issuedFor: 'Émis pour', left: 'solde restant', code: 'Code', client: 'Cliente', reason: 'Motif', origin: 'Vente d\'origine', issued: 'Émis le', until: 'Valable jusqu\'au', validity: 'Validité', noLimit: 'Sans date limite', use: 'Utilisable en caisse, en une ou plusieurs fois.', noCash: 'Ni repris, ni remboursé en espèces.' },
    en: { gift: 'GIFT CARD', title: 'STORE CREDIT', issuedFor: 'Issued for', left: 'balance left', code: 'Code', client: 'Customer', reason: 'Reason', origin: 'Original sale', issued: 'Issued', until: 'Valid until', validity: 'Validity', noLimit: 'No expiry date', use: 'Use it at the till, in one or several purchases.', noCash: 'Not exchangeable or refundable for cash.' },
    ar: { gift: 'بطاقة هدية', title: 'سند رصيد', issuedFor: 'صدر بمبلغ', left: 'الرصيد المتبقي', code: 'الرمز', client: 'الزبونة', reason: 'السبب', origin: 'البيع الأصلي', issued: 'تاريخ الإصدار', until: 'صالح حتى', validity: 'الصلاحية', noLimit: 'بدون تاريخ انتهاء', use: 'يُستعمل في الصندوق، مرة واحدة أو عدة مرات.', noCash: 'لا يُسترجع ولا يُصرف نقداً.' },
  };

  /* Un bon d'avoir sort du même papier que le reçu : l'enseigne, le logo, les
   * mentions légales, la largeur du rouleau et la langue réglés une fois dans
   * Réglages → Reçu. Il passait par l'impression système et finissait en PDF.
   *   v = { code, amount, balance, holderName, motif, from, at, until } */
  function voucher(v, opts) {
    v = v || {};
    var doc = build({ ts: v.at || Date.now(),
      total: Math.abs(num(v.balance != null ? v.balance : v.amount)),
      subtotal: Math.abs(num(v.amount != null ? v.amount : v.balance)) }, opts);
    var V = VOUCHER[doc.lang] || VOUCHER.fr; if (v.gift) V = Object.assign({}, V, { title: V.gift });   // une carte cadeau : le même bon, son propre titre (pos-boutique/gift-card.js)
    // `until` is the instant the credit expires, at the business-day boundary:
    // the last valid day is the business day just before it (like the till's
    // fmtValidUntil, whose text the tills pass as untilText).
    var lastDay = function (t) {
      var d = '';
      try { if (window.KiwiDayReport && window.KiwiDayReport.businessDay) d = String(window.KiwiDayReport.businessDay(t - 1)); } catch (_) {}
      var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d);
      return m ? new Date(+m[1], +m[2] - 1, +m[3], 12) : new Date(t - 5 * 3600000 - 1);
    };
    /* Sans date limite (Validité des bons vide) : échéance en l'an 2999 au registre. */
    var forever = !!v.until && new Date(v.until).getFullYear() >= 2900;
    var at = new Date(v.at || Date.now()), until = v.until && !forever ? lastDay(+new Date(v.until)) : null;
    var day = function (d) { return d && !isNaN(d.getTime()) ? pad2(d.getDate()) + '/' + pad2(d.getMonth() + 1) + '/' + d.getFullYear() : ''; };
    var balance = Math.abs(num(v.balance != null ? v.balance : v.amount));
    var amount = Math.abs(num(v.amount != null ? v.amount : balance));
    doc.kind = 'voucher';
    doc.voucher = {
      V: V, code: str(v.code, 40), balance: balance, amount: amount,
      holder: str(v.holderName, 60), reason: str(v.motif, 80), origin: str(v.from, 40),
      issued: day((window.KiwiDayReport?.wall?.(at) || at)), until: forever ? V.noLimit : v.untilText ? str(v.untilText, 40) : day(until),
      untilLabel: forever ? V.validity : V.until,
    };
    return doc;
  }
  /* Comme le reçu de la boutique : d'abord la file d'impression durable (elle
   * relance si l'imprimante est éteinte et sert l'iPad par le relais), sinon le
   * thermique direct, l'impression système en dernier recours.
   * Le bon ne sort que sur un geste du caissier : chaque appui est une
   * impression à part entière. En « original », un bon déjà sorti avant un
   * rechargement de la caisse était reconnu comme fait et rien ne partait,
   * alors que la caisse annonçait « Avoir envoyé à l'imprimante ». */
  function printVoucher(v, opts) {
    var doc = voucher(v, opts), key = 'avoir:' + doc.voucher.code;
    var queue = window.KiwiKitchenPrint;
    if (doc.voucher.code && queue && typeof queue.enqueueReceipt === 'function') {
      try {
        var queued = queue.enqueueReceipt(key, doc, 'manual-reprint');
        if (queued && queued.accepted) return Promise.resolve({ ok: true, queued: true });
      } catch (_) {}
    }
    return print(doc, opts);
  }

  /* ═══════════════════ l'argent, écrit ═══════════════════ */
  function money(n, doc) {
    var v = num(n);
    var s = doc && doc.decimals
      ? v.toFixed(2)
      : String(Math.round(v));
    /* Séparateur de milliers en espace insécable fine côté écran, espace
     * simple côté thermique : une imprimante 8 bits ne connaît pas le premier. */
    var parts = s.split('.');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    return parts.join(',');
  }
  function moneyMAD(n, doc) { return money(n, doc) + ' ' + ((ext.country && ext.country.symbol()) || 'MAD'); }   // la devise du pays du commerce

  /* ═══════════════════ SORTIE 1 · ESC/POS (thermique) ═══════════════════ */
  function escpos(doc, o) {
    o = o || {};
    var E = window.KiwiEscPos;
    if (!E || !E.builder) return null;
    var paper = doc.paper || '80';
    var rawCols = E.paperCols ? E.paperCols(paper) : 48;
    var cols = rawCols;   /* toute la largeur du rouleau (48 colonnes en 80 mm), une colonne de marge de chaque côté : à 44 le ticket penchait à gauche (Vogue Home, 5 déc.) */
    /* Une seule graisse sur tout le reçu : le gras, posé une fois. Les tailles
       gardent chacune un rôle (enseigne, bandeaux, TOTAL). */
    var b = E.builder(paper).init().bold(true);
    var T = doc.T || dict(doc.lang);
    var refund = doc.kind === 'refund';
    var rule = function () { b.line(' ' + new Array(cols - 1).join('-')); };
    var row = function (l, r, bold) {
      l = String(l == null ? '' : l); r = String(r == null ? '' : r);
      var usable = cols - 2;
      if (l.length + r.length + 1 > usable) l = l.slice(0, Math.max(0, usable - r.length - 1));
      var gap = Math.max(1, usable - l.length - r.length);
      b.line(' ' + l + new Array(gap + 1).join(' ') + r);
    };

    /* — l'enseigne — */
    b.align('center');
    if (o.logoRaster && o.logoRaster.length) b.raw(o.logoRaster);   /* le nom juste sous le logo, sans ligne vide */
    var clean = doc.layout === 'clean', gap = function (n) { b.raw([0x1B, 0x4A, n]); }, credit = function () { b.feed(1); if (clean) b.raw([0x1B, 0x4D, 1]); b.line(PLATFORM_CREDIT); if (clean) b.raw([0x1B, 0x4D, 0]); }; if (clean && o.logoRaster && o.logoRaster.length) gap(6); else if (doc.shop.name) b.size(2, 2).line(doc.shop.name).size(1, 1); var soTop = doc.foot && doc.foot.socialAt === 'top' ? socialOf(doc.foot.social, T, doc.foot.icons) : null; var drawn = clean && soTop && ext.social && ext.social.leadRaster ? ext.social.leadRaster(soTop.names, handleOf(soTop, doc), cols * 12) : null; if (drawn) b.raw(drawn); else if (soTop && ext.social && ext.social.lead) b.raw(ext.social.lead(soTop.names)).line(handleOf(soTop, doc)).raw([0x1B, 0x32]); else if (soTop) b.line(soTop.handle || doc.foot.social); else if (soTop === null && doc.foot && doc.foot.socialAt === 'top' && doc.foot.social) b.line(doc.foot.social);   /* les réseaux sous le nom, quand la propriétaire l'a choisi */
    if (doc.shop.legalName) b.line(doc.shop.legalName);
    if (doc.shop.tagline) b.line(doc.shop.tagline);
    doc.shop.contact.forEach(function (c) { wrapText(c, cols - 2).forEach(function (l) { b.line(l); }); });   /* coupé entre deux mots, jamais « Tan / ger » */
    doc.shop.legal.forEach(function (l) { b.line(l); });
    if (doc.welcome) b.feed(1).line(doc.welcome);
    if (refund) b.feed(1).size(2, 2).line(T.refund).size(1, 1); else if (T.__lang === 'es' && !doc.summary) b.feed(1).bold(true).line(T.receipt).bold(false);   // Espagne : « FACTURA SIMPLIFICADA »
    if (doc.acompte) b.feed(1).line(doc.acompte.remaining > 0 ? T.deposit : T.depositEnd);
    /* Le bandeau du récapitulatif. En gras et en grand, pour la même raison que
       celui du remboursement : ce papier ne doit pas pouvoir passer pour un
       ticket de vente. */
    if (doc.summary) b.feed(1).size(1, 2).line(doc.summary.title).size(1, 1);
    if (doc.copy) b.line('·' + doc.copy + '·');  var X = doc.gift ? ext.gift : (doc.prebill ? ext.prebill : null); if (X) return X.escpos(b, doc, { T: T, cols: cols, row: row, rule: rule, wrap: wrapText, credit: PLATFORM_CREDIT });

    if (doc.voucher) {
      var vo = doc.voucher, V = vo.V;
      b.feed(1).size(2, 2).line(V.title).line(moneyMAD(vo.balance, doc)).size(1, 1);
      if (vo.balance !== vo.amount) b.line(V.issuedFor + ' ' + moneyMAD(vo.amount, doc) + ', ' + V.left);
      b.align('left'); rule();
      row(V.code, vo.code, true);
      if (vo.holder) row(V.client, vo.holder);
      if (vo.reason) row(V.reason, vo.reason);
      if (vo.origin) row(V.origin, vo.origin);
      if (vo.issued) row(V.issued, vo.issued);
      if (vo.until) row(vo.untilLabel || V.until, vo.until, true);
      rule();
      /* Le code lui-même, en Code 128 : le champ « Scanner ou saisir AV-… » de
         l'encaissement le reçoit tel quel d'une douchette. */
      if (vo.code) b.feed(1).barcode(vo.code, { format: 'code128', height: 64, module: doc.paper === '58' ? 1 : 2 });
      b.align('center').feed(1);
      wrapText(V.use, cols).forEach(function (l) { b.line(l); });
      wrapText(V.noCash, cols).forEach(function (l) { b.line(l); });
      credit();
      b.feed(2).cut();
      return b.bytes();
    }

    /* — quoi, quand, qui — */
    b.align('left'); rule();
    if (doc.meta.ref) row(T.no, doc.meta.ref);
    row(doc.summary ? T.period : T.date, doc.meta.date + '  ' + doc.meta.time);
    if (doc.meta.label) row('', doc.meta.label); if (doc.meta.pager) b.align('center').size(2, 2).line((T.pager || 'BIPEUR') + ' ' + doc.meta.pager).size(1, 1).align('left');   /* lu de loin, comme le nom du commerce */
    if (doc.meta.cashier) row(T.cashier, doc.meta.cashier);
    if (doc.meta.terminal) row(T.terminal, doc.meta.terminal);
    if (doc.customer) {
      row(T.client, doc.customer.name || doc.customer.phone); if (doc.customer.owed > 0) row('  ' + T.owed, moneyMAD(doc.customer.owed, doc));
      if (doc.customer.points != null) row('  ' + T.points, String(doc.customer.points) + (doc.customer.earned ? ' (+' + doc.customer.earned + ')' : ''));
      if (doc.customer.of) row('  ' + T.stampCard, doc.customer.stamps + '/' + doc.customer.of);
      if (doc.customer.loyalty) b.line('  ' + doc.customer.loyalty); if (doc.customer.toGo != null) b.line('  ' + (doc.customer.toGo > 0 ? T.toGo.replace('{n}', doc.customer.toGo) : T.ready));
    }
    if (doc.refund && doc.refund.of) row(T.origin, doc.refund.of);
    if (doc.refund && doc.refund.reason) row(T.reason, doc.refund.reason);

    /* — la liste des ventes, quand c'en est une — */
    if (doc.summary) {
      rule();
      doc.summary.rows.forEach(function (r) {
        row(r.time + '  ' + r.label, moneyMAD(r.amount, doc));
        if (r.ref) b.line('    ' + r.ref + (r.method ? '  ·  ' + r.method : ''));
      });
      rule();
      row(T.count, String(doc.summary.count));
      doc.summary.byMethod.forEach(function (m) {
        row('  ' + m.label + ' (' + m.n + ')', moneyMAD(m.amount, doc));
      });
      b.size(1, 2);
      row(T.total, moneyMAD(doc.totals.total, doc), true);
      b.size(1, 1);
      b.align('center').feed(1);
      if (doc.foot.web) b.line(doc.foot.web);
      if (doc.second) secondLanguage(b, doc, cols);
      credit();
      b.cut();
      if (o.openDrawer) b.drawer();
      return b.bytes();
    }

    /* — le panier — */
    rule();
    doc.lines.forEach(function (l) {
      var left = l.qty + '× ' + l.name, right = moneyMAD(l.total, doc), room = cols - 3 - right.length, cut = left.lastIndexOf(' · '), tail = cut > 0 ? left.slice(cut + 3) : '', w;
      if (left.length > room && room > 8) { w = tail && tail.length <= room ? wrapText(left.slice(0, cut), cols - 2).concat(tail) : wrapText(left, room); left = w.pop(); w.forEach(function (x) { b.line(' ' + x); }); }   // trop long : à la ligne, pas coupé ; la teinte reste entière près du prix
      row(left, right);
      if (l.unit) b.line('    ' + money(l.unit, doc) + ' × ' + l.qty);
      if (l.ref) b.line('    ' + T.ref + ' ' + l.ref);
      if (l.barcode) b.line('    ' + l.barcode);
      if (l.note) b.line('    > ' + l.note);
    });

    /* — l'argent — */
    rule();
    var t = doc.totals;
    if (t.discount > 0 || t.promo > 0) row(T.subtotal, moneyMAD(t.subtotal, doc));
    if (t.promo > 0) row(t.promoLabel || T.promo, '- ' + moneyMAD(t.promo, doc));
    if (t.discount > 0) row(T.discount, '- ' + moneyMAD(t.discount, doc));
    if (t.vat && !clean) { row(T.ht, moneyMAD(t.vat.ht, doc)); row(T.vat + ' ' + t.vat.rate + ' %', moneyMAD(t.vat.tva, doc)); }
    if (t.tip > 0) row(T.tip, moneyMAD(t.tip, doc));
    if (clean) gap(8); b.size(1, 2);
    row(refund ? T.totalRefund : T.total, (refund ? '- ' : '') + moneyMAD(t.total + t.tip, doc), true);
    b.size(1, 1); if (clean) gap(12);
    /* Ce que la cliente a économisé, en toutes lettres, sous le total. C'est la
       ligne qu'on relit dans le sac en rentrant — et la seule preuve papier que
       la promotion affichée en vitrine a bien été appliquée. */
    if (!refund && (t.promo + t.discount) > 0) {
      b.align('center').line(T.saved + ' ' + moneyMAD(t.promo + t.discount, doc)).align('left');
    }
    doc.pay.forEach(function (p) {
      var paid = moneyMAD(p.amount, doc);
      if (p.label.length + paid.length + 1 > cols - 2) { b.line(' ' + p.label); row('', paid); } else row(p.label, paid);   /* rouleau étroit : le code du bon reste entier */
      if (p.left != null) row('  ' + p.leftLabel, moneyMAD(p.left, doc), true);
    });
    if (doc.acompte) {
      if (!doc.acompte.brief) row(T.billTotal, moneyMAD(doc.acompte.total, doc));
      if (!doc.acompte.brief) row(T.paidSoFar, moneyMAD(doc.acompte.paid, doc));
      if (!(doc.acompte.brief >= 2)) row(T.leftToPay, moneyMAD(doc.acompte.remaining, doc), true);
      if (doc.acompte.until && doc.acompte.remaining > 0) row(T.heldUntil, doc.acompte.until);
    }
    if (doc.cash) { row(T.received, moneyMAD(doc.cash.received, doc)); row(T.change, moneyMAD(doc.cash.change, doc)); } if (t.vat && clean) { row(T.vat + ' ' + t.vat.rate + ' %', moneyMAD(t.vat.tva, doc)); row(T.ht, moneyMAD(t.vat.ht, doc)); }
    if (doc.ticketCode) b.feed(1).barcode(doc.ticketCode, { format: 'code128', height: 56, module: doc.paper === '58' || doc.paper === '57' || doc.paper === '44' ? 1 : 2 }); if (doc.cardUrl) b.feed(1).align('center').line(T.card).qr(doc.cardUrl, { module: cols >= 40 ? 6 : 4 }).align('left');

    /* — le pied — */
    b.align('center').feed(1);
    b.line(doc.foot.thanks || T.thanks);
    if (doc.foot.policy) { if (clean) gap(16); b.raw([0x1B, 0x4D, 1, 0x1B, 0x33, clean ? 36 : 22]); wrapText(doc.foot.policy, Math.floor(cols * 4 / 3) - 2).forEach(function (l) { b.line(l); }); b.raw([0x1B, 0x4D, 0, 0x1B, 0x32]); }   /* les conditions en petite police (Font B) : elles se lisent, elles ne prennent pas le ticket */
    var so = doc.foot.socialAt === 'top' ? null : socialOf(doc.foot.social, T, doc.foot.icons); if (so) { b.feed(1).line('· · · · · · · ·').line(so.label).raw(so.names.length ? ext.social.escpos(so.names) : []).size(so.handle.length * 2 <= cols ? 2 : 1, 2).text(so.handle).raw(so.handle ? [0x0A] : []).size(1, 1).line('· · · · · · · ·'); } else if (doc.foot.social && doc.foot.socialAt !== 'top') b.line(doc.foot.social);
    if (doc.foot.web) b.line(doc.foot.web);
    var ct = ext.social && ext.social.contact; if (ct && (doc.foot.whatsapp || doc.foot.phone)) b.raw(ct.escpos(doc.foot)); else { if (doc.foot.whatsapp) b.line('WhatsApp ' + doc.foot.whatsapp); if (doc.foot.phone) b.line('Tel ' + doc.foot.phone); }
    if (doc.second) secondLanguage(b, doc, cols);
    credit();
    b.feed(2).cut();
    if (o.openDrawer) b.drawer();
    return b.bytes();
  }

  /* Le ticket bilingue : la seconde langue reprend le strict nécessaire — le
   * total et le remerciement. Répéter le ticket entier double la longueur du
   * papier pour rien ; ce qu'un client lit dans sa langue, c'est ce qu'il a
   * payé. */
  function secondLanguage(b, doc, cols) {
    var T2 = dict(doc.second);
    b.feed(1);
    b.line(T2.total + ' : ' + moneyMAD(doc.totals.total + doc.totals.tip, doc));
    b.line(doc.foot.thanks || T2.thanks);
  }

  function handleOf(so, doc) { var h = so.handle || doc.foot.social; return doc.layout === 'clean' && so.names && so.names.length ? h.replace(/^@/, '') : h; }   /* le logo d'Instagram tient lieu de @ */  function wrapText(s, cols) {
    var out = [];   /* un retour à la ligne tapé dans l'éditeur reste un retour à la ligne (Vogue Home, 4 déc.) */
    String(s || '').split(/\r?\n/).forEach(function (para) { var cur = ''; para.split(/\s+/).forEach(function (w) {
      if (!w) return; if (!cur) { cur = w; return; }
      if ((cur + ' ' + w).length <= cols) cur += ' ' + w; else { out.push(cur); cur = w; }
    });
    if (cur) out.push(cur); });
    return out;
  }

  /* ═══════════════════ SORTIE 2 · HTML (aperçu, écran, pilote système) ═══
   * La même traversée, dans le même ordre. Sert à trois choses : l'aperçu vivant
   * de l'éditeur, le reçu à l'écran de la caisse (le « reçu numérique »), et
   * l'impression par le pilote système quand aucune thermique n'est joignable. */
  function html(doc, o) {
    o = o || {};
    var T = doc.T || dict(doc.lang);
    var refund = doc.kind === 'refund';
    var out = [];
    /* ── LES CODES NE SE LISENT PAS À L'ENVERS ────────────────────────────────
     * Dans un ticket arabe, le moteur bidirectionnel réordonne les segments
     * latins : « SS-28-GQ » s'affichait « GQ-SS-28 », et « 30/07/2026 21:01 —
     * 21:29 » ressortait « 21:29 — 2026 21:01/07/30 ». Ce ne sont pas des
     * détails : un numéro de ticket recopié à l'envers ne retrouve aucune vente,
     * et une période illisible rend le papier inutilisable au rapprochement.
     * On isole donc chaque valeur latine (LRI … PDI) — le rendu suit la ligne
     * arabe, la valeur garde son propre sens de lecture. */
    var code = function (s) {
      s = String(s == null ? '' : s);
      return s ? '<bdi dir="ltr" class="kr-code">' + esc(s) + '</bdi>' : '';
    };
    var Rh = function (k, vHtml, cls) {
      out.push('<div class="kr-r' + (cls ? ' ' + cls : '') + '"><span>' + esc(k) + '</span><span>' + vHtml + '</span></div>');
    };
    var Ph = function (cls, h) { out.push('<div class="' + cls + '">' + h + '</div>'); };
    var P = function (cls, txt) { out.push('<div class="' + cls + '">' + esc(txt) + '</div>'); };
    var R = function (k, v, cls) {
      out.push('<div class="kr-r' + (cls ? ' ' + cls : '') + '"><span>' + esc(k) + '</span><span>' + esc(v) + '</span></div>');
    };

    out.push('<div class="kr-ticket kr-d-' + esc(doc.density || 'normal') + (doc.lang === 'ar' ? ' kr-rtl' : '') + (doc.layout === 'clean' ? ' kr-clean' : '') + '" dir="' + (doc.lang === 'ar' ? 'rtl' : 'ltr') + '">');
    if (doc.shop.logo) out.push('<div class="kr-logo"><img alt="" src="' + esc(doc.shop.logo) + '"/></div>');
    if (doc.shop.name && !(doc.layout === 'clean' && doc.shop.logo)) P('kr-shop', doc.shop.name); var soTopH = doc.foot && doc.foot.socialAt === 'top' ? socialOf(doc.foot.social, T, doc.foot.icons) : null; if (soTopH && ext.social && ext.social.leadHtml) out.push(ext.social.leadHtml(soTopH.names, handleOf(soTopH, doc))); else if (soTopH) P('kr-c kr-sm', soTopH.handle || doc.foot.social); else if (doc.foot && doc.foot.socialAt === 'top' && doc.foot.social) P('kr-c kr-sm', doc.foot.social);
    if (doc.shop.legalName) P('kr-c kr-sm', doc.shop.legalName);
    if (doc.shop.tagline) P('kr-c kr-sm', doc.shop.tagline);
    doc.shop.contact.forEach(function (c) { P('kr-c kr-sm', c); });
    doc.shop.legal.forEach(function (l) { P('kr-c kr-xs', l); });
    if (doc.welcome) P('kr-c kr-welcome', doc.welcome);
    if (refund) P('kr-banner', T.refund); else if (T.__lang === 'es' && !doc.summary) P('kr-banner', T.receipt);
    if (doc.acompte) P('kr-banner', doc.acompte.remaining > 0 ? T.deposit : T.depositEnd);
    if (doc.summary) P('kr-banner', doc.summary.title);
    if (doc.copy) P('kr-c kr-copy', '·' + doc.copy + '·');  var X = doc.gift ? ext.gift : (doc.prebill ? ext.prebill : null); if (X) return X.html(doc, out, { T: T, P: P, Rh: Rh, code: code, esc: esc, credit: PLATFORM_CREDIT });

    if (doc.voucher) {
      var vh = doc.voucher, VH = vh.V;
      P('kr-banner', VH.title);
      P('kr-c kr-total', moneyMAD(vh.balance, doc));
      if (vh.balance !== vh.amount) P('kr-c kr-sm', VH.issuedFor + ' ' + moneyMAD(vh.amount, doc) + ', ' + VH.left);
      out.push('<div class="kr-rule"></div>');
      Rh(VH.code, code(vh.code), 'kr-total');
      if (vh.holder) R(VH.client, vh.holder);
      if (vh.reason) R(VH.reason, vh.reason);
      if (vh.origin) Rh(VH.origin, code(vh.origin));
      if (vh.issued) Rh(VH.issued, code(vh.issued));
      if (vh.until) Rh(vh.untilLabel || VH.until, code(vh.until), 'kr-total');
      out.push('<div class="kr-rule"></div>');
      var KB = window.KiwiBarcode;
      if (vh.code && KB && KB.svg) Ph('kr-c', KB.svg(vh.code, { format: 'code128', height: 48 }));
      P('kr-c kr-sm', VH.use);
      P('kr-c kr-sm', VH.noCash);
      P('kr-c kr-xs kr-kiwi', PLATFORM_CREDIT);
      out.push('</div>');
      return out.join('');
    }

    out.push('<div class="kr-rule"></div>');
    if (doc.meta.ref) Rh(T.no, code(doc.meta.ref));
    Rh(doc.summary ? T.period : T.date, code(doc.meta.date + '  ' + doc.meta.time));
    if (doc.meta.label) R('', doc.meta.label); if (doc.meta.pager) R(T.pager || 'BIPEUR', String(doc.meta.pager));
    if (doc.meta.cashier) R(T.cashier, doc.meta.cashier);
    if (doc.meta.terminal) R(T.terminal, doc.meta.terminal);
    if (doc.customer) {
      R(T.client, doc.customer.name || doc.customer.phone); if (doc.customer.owed > 0) R(T.owed, moneyMAD(doc.customer.owed, doc), 'kr-owed');
      if (doc.customer.points != null) R(T.points, String(doc.customer.points) + (doc.customer.earned ? ' (+' + doc.customer.earned + ')' : ''));
      if (doc.customer.of) R(T.stampCard, doc.customer.stamps + '/' + doc.customer.of);
      if (doc.customer.loyalty) P('kr-sm', doc.customer.loyalty); if (doc.customer.toGo != null) P('kr-sm', doc.customer.toGo > 0 ? T.toGo.replace('{n}', doc.customer.toGo) : T.ready);
    }
    if (doc.refund && doc.refund.of) Rh(T.origin, code(doc.refund.of));
    if (doc.refund && doc.refund.reason) R(T.reason, doc.refund.reason);

    if (doc.summary) {
      out.push('<div class="kr-rule"></div>');
      doc.summary.rows.forEach(function (r) {
        out.push('<div class="kr-r kr-item"><span>' + esc(r.time + '  ' + r.label) + '</span><span>'
          + esc(moneyMAD(r.amount, doc)) + '</span></div>');
        var sub = [];
        if (r.ref) sub.push(code(r.ref));
        if (r.method) sub.push(esc(r.method));
        if (sub.length) Ph('kr-sub', sub.join(' · '));
      });
      out.push('<div class="kr-rule"></div>');
      R(T.count, String(doc.summary.count));
      doc.summary.byMethod.forEach(function (m) { R(m.label + ' (' + m.n + ')', moneyMAD(m.amount, doc)); });
      R(T.total, moneyMAD(doc.totals.total, doc), 'kr-total');
      out.push('<div class="kr-rule"></div>');
      if (doc.foot.web) P('kr-c kr-xs', doc.foot.web);
      if (doc.second) {
        var T2s = dict(doc.second);
        P('kr-c kr-sm', T2s.total + ' : ' + moneyMAD(doc.totals.total, doc));
      }
      P('kr-c kr-xs kr-kiwi', PLATFORM_CREDIT);
      out.push('</div>');
      return out.join('');
    }

    out.push('<div class="kr-rule"></div>');
    doc.lines.forEach(function (l) {
      var nm = esc(l.qty + '× ' + l.name), cut = nm.lastIndexOf(' · ');   // la teinte ne se coupe pas : « 05 / Fuchsia » ne se lit plus
      if (cut > 0) nm = nm.slice(0, cut) + ' <span style="white-space:nowrap">' + nm.slice(cut + 1) + '</span>';
      out.push('<div class="kr-r kr-item"><span>' + nm + '</span><span>' + esc(moneyMAD(l.total, doc)) + '</span></div>');
      var sub = [];
      if (l.unit) sub.push(code(money(l.unit, doc) + ' × ' + l.qty));
      if (l.ref) sub.push(esc(T.ref) + ' ' + code(l.ref));
      if (l.barcode) sub.push(code(l.barcode));
      if (l.note) sub.push(esc('> ' + l.note));
      if (sub.length) Ph('kr-sub', sub.join(' · '));
    });

    out.push('<div class="kr-rule"></div>');
    var t = doc.totals;
    if (t.discount > 0 || t.promo > 0) R(T.subtotal, moneyMAD(t.subtotal, doc));
    if (t.promo > 0) R(t.promoLabel || T.promo, '- ' + moneyMAD(t.promo, doc));
    if (t.discount > 0) R(T.discount, '- ' + moneyMAD(t.discount, doc));
    if (t.vat && doc.layout !== 'clean') { R(T.ht, moneyMAD(t.vat.ht, doc)); R(T.vat + ' ' + t.vat.rate + ' %', moneyMAD(t.vat.tva, doc)); }
    if (t.tip > 0) R(T.tip, moneyMAD(t.tip, doc));
    R(refund ? T.totalRefund : T.total, (refund ? '- ' : '') + moneyMAD(t.total + t.tip, doc), 'kr-total');
    if (!refund && (t.promo + t.discount) > 0) P('kr-saved', T.saved + ' ' + moneyMAD(t.promo + t.discount, doc));
    doc.pay.forEach(function (p) { R(p.label, moneyMAD(p.amount, doc)); if (p.left != null) R(p.leftLabel, moneyMAD(p.left, doc)); });
    if (doc.acompte) {
      if (!doc.acompte.brief) R(T.billTotal, moneyMAD(doc.acompte.total, doc));
      if (!doc.acompte.brief) R(T.paidSoFar, moneyMAD(doc.acompte.paid, doc));
      if (!(doc.acompte.brief >= 2)) R(T.leftToPay, moneyMAD(doc.acompte.remaining, doc), 'kr-total');
      if (doc.acompte.until && doc.acompte.remaining > 0) R(T.heldUntil, doc.acompte.until);
    }
    if (doc.cash) { R(T.received, moneyMAD(doc.cash.received, doc)); R(T.change, moneyMAD(doc.cash.change, doc)); } if (t.vat && doc.layout === 'clean') { R(T.vat + ' ' + t.vat.rate + ' %', moneyMAD(t.vat.tva, doc)); R(T.ht, moneyMAD(t.vat.ht, doc)); }
    if (doc.ticketCode && window.KiwiBarcode && window.KiwiBarcode.svg) out.push('<div class="kr-c kr-tcode">' + window.KiwiBarcode.svg(doc.ticketCode, { format: 'code128', height: 44 }) + '</div>'); if (doc.cardUrl && QR_SVG.test(String(doc.cardSvg || ''))) out.push('<div class="kr-c kr-card-qr">' + doc.cardSvg + '<div class="kr-xs">' + esc(T.card) + '</div></div>');

    out.push('<div class="kr-rule"></div>');
    P('kr-c kr-thanks', doc.foot.thanks || T.thanks);
    if (doc.foot.policy) P('kr-c kr-xs kr-pre', doc.foot.policy);
    var so = doc.foot.socialAt === 'top' ? null : socialOf(doc.foot.social, T, doc.foot.icons); if (so) { P('kr-c kr-social', so.label); if (so.names.length) out.push(ext.social.html(so.names)); P('kr-c kr-handle', so.handle); } else if (doc.foot.social && doc.foot.socialAt !== 'top') P('kr-c kr-xs', doc.foot.social);
    if (doc.foot.web) P('kr-c kr-xs', doc.foot.web);
    var ct = ext.social && ext.social.contact; if (ct && (doc.foot.whatsapp || doc.foot.phone)) out.push(ct.html(doc.foot)); else { if (doc.foot.whatsapp) P('kr-c kr-xs', 'WhatsApp ' + doc.foot.whatsapp); if (doc.foot.phone) P('kr-c kr-xs', 'Tél ' + doc.foot.phone); }
    if (doc.qr) P('kr-c kr-xs kr-qr', doc.qr);
    if (doc.second) {
      var T2 = dict(doc.second);
      out.push('<div class="kr-rule"></div>');
      P('kr-c kr-sm', T2.total + ' : ' + moneyMAD(doc.totals.total + doc.totals.tip, doc));
      P('kr-c kr-xs', doc.foot.thanks || T2.thanks);
    }
    P('kr-c kr-xs kr-kiwi', PLATFORM_CREDIT);
    out.push('</div>');
    return out.join('');
  }

  /* La feuille de style de l'aperçu. Injectée une fois, sur demande — ce fichier
   * n'a pas de DOM autrement. Les largeurs sont en millimètres réels pour que
   * l'aperçu 58 mm ait la tête d'un 58 mm et pas d'un 80 mm rétréci. */
  function ensureCSS() {
    if (document.getElementById('kiwi-receipt-css')) return;
    var st = document.createElement('style');
    st.id = 'kiwi-receipt-css';
    st.textContent = [
      '.kr-ticket{--kr-w:72mm;width:var(--kr-w);margin:0 auto;background:#fff;color:#111;padding:5mm 4mm;',
      'font-family:var(--mono,ui-monospace,"JetBrains Mono",Menlo,Consolas,monospace);font-size:11px;line-height:1.5;box-sizing:border-box;}',
      '.kr-ticket.kr-w58{--kr-w:52mm;font-size:10px;}',
      '.kr-d-compact{line-height:1.34;}.kr-d-airy{line-height:1.72;}',
      '.kr-rtl{direction:rtl;}',
      /* Le logo en HAUT, AU MILIEU. `text-align` ne centre que du contenu en
         ligne : une image que le navigateur traite autrement restait collée à
         gauche. `display:block` + marges auto centrent la BOÎTE, pas le flux. */
      '.kr-logo{text-align:center;margin:0 auto 1mm;}',
      '.kr-logo img{display:block;margin:0 auto;max-width:90%;max-height:27mm;object-fit:contain;}',
      '.kr-shop{text-align:center;font-weight:700;font-size:16px;letter-spacing:-0.01em;margin-bottom:1mm;}',
      '.kr-c{text-align:center;}.kr-sm{font-size:10px;}.kr-xs{font-size:9px;opacity:.85;}.kr-pre{white-space:pre-line;}',
      '.kr-sub{font-size:9px;opacity:.75;}',
      '.kr-saved{text-align:center;font-weight:700;margin-top:2px;}',
      '.kr-welcome{margin-top:2mm;font-style:normal;}',
      '.kr-banner{text-align:center;font-weight:700;font-size:13px;letter-spacing:.08em;margin:2mm 0;padding:1mm 0;border:1px solid currentColor;}',
      '.kr-copy{font-weight:700;margin-top:1mm;}.kr-owed{font-weight:700;}',
      '.kr-rule{border-top:1px dashed #999;margin:2.4mm 0;}',
      '.kr-r{display:flex;justify-content:space-between;gap:3mm;}',
      '.kr-r>span:last-child{white-space:nowrap;}',
      '.kr-r>span:first-child{overflow-wrap:anywhere;}',
      '.kr-item>span:first-child{font-weight:500;}',
      '.kr-sub{font-size:9px;opacity:.75;padding-inline-start:4mm;}',
      /* Un numero de ticket, un code-barres, une date : des valeurs latines qui
         gardent leur sens de lecture au milieu d une ligne arabe. Sans cela
         « SS-28-GQ » sort « GQ-SS-28 », et un numero recopie a l envers ne
         retrouve aucune vente. */
      '.kr-code{unicode-bidi:isolate;direction:ltr;}',
      '.kr-total{font-weight:700;font-size:14px;margin:1.4mm 0;}',
      '.kr-thanks{margin-top:1mm;}.kr-social{margin-top:2.5mm;padding-top:2mm;border-top:1px dotted currentColor;font-size:10px;}.kr-handle{font-size:16px;font-weight:800;letter-spacing:.01em;line-height:1.25;padding-bottom:2mm;border-bottom:1px dotted currentColor;}',
      '.kr-qr{word-break:break-all;}.kr-card-qr svg{display:block;width:34mm;height:auto;margin:2mm auto 1mm;}',
      '.kr-kiwi{margin-top:3mm;letter-spacing:.14em;opacity:.6;}.kr-clean .kr-kiwi{font-size:7.5px;letter-spacing:.06em;}.kr-clean .kr-pre{margin-top:2mm;line-height:1.75;}.kr-clean .kr-total{margin:2mm 0;}', '.kr-tcode{margin:2mm 0 0;}.kr-tcode svg{display:block;margin:0 auto;max-width:100%;height:auto;}',
    ].join('');
    document.head.appendChild(st);
  }

  /* ═══════════════════ SORTIE 3 · texte brut ═══════════════════
   * Pour les tests et l'assistant ; le reçu WhatsApp a sa propre mise en forme (receipt-whatsapp.js). */
  function text(doc) {
    var cols = 40, T = doc.T || dict(doc.lang), out = [];
    var row = function (l, r) {
      l = String(l || ''); r = String(r || '');
      var gap = Math.max(1, cols - l.length - r.length);
      return l + new Array(gap + 1).join(' ') + r;
    };
    if (doc.shop.name) out.push(doc.shop.name); if (doc.foot && doc.foot.socialAt === 'top' && doc.foot.social) out.push(doc.foot.social);
    if (doc.shop.legalName) out.push(doc.shop.legalName);
    doc.shop.contact.forEach(function (c) { out.push(c); });
    doc.shop.legal.forEach(function (l) { out.push(l); });
    if (doc.kind === 'refund') out.push(T.refund); else if (T.__lang === 'es' && !doc.summary) out.push(T.receipt);
    if (doc.acompte) out.push(doc.acompte.remaining > 0 ? T.deposit : T.depositEnd);
    if (doc.summary) out.push(doc.summary.title);
    if (doc.copy) out.push('·' + doc.copy + '·');  var X = doc.gift ? ext.gift : (doc.prebill ? ext.prebill : null); if (X) return X.text(doc, out, { T: T, cols: cols, row: row });
    out.push(new Array(cols + 1).join('-'));
    if (doc.meta.ref) out.push(row(T.no, doc.meta.ref));
    out.push(row(doc.summary ? T.period : T.date, doc.meta.date + ' ' + doc.meta.time));
    if (doc.meta.cashier) out.push(row(T.cashier, doc.meta.cashier));
    out.push(new Array(cols + 1).join('-'));
    if (doc.summary) {
      doc.summary.rows.forEach(function (r) { out.push(row(r.time + ' ' + r.label, moneyMAD(r.amount, doc))); });
      out.push(new Array(cols + 1).join('-'));
      out.push(row(T.count, String(doc.summary.count)));
      doc.summary.byMethod.forEach(function (m) { out.push(row(m.label + ' (' + m.n + ')', moneyMAD(m.amount, doc))); });
      out.push(row(T.total, moneyMAD(doc.totals.total, doc)));
      return out.join('\n');
    }
    doc.lines.forEach(function (l) { out.push(row(l.qty + '× ' + l.name, moneyMAD(l.total, doc))); });
    out.push(new Array(cols + 1).join('-'));
    if (doc.totals.promo > 0) out.push(row(doc.totals.promoLabel || T.promo, '- ' + moneyMAD(doc.totals.promo, doc)));
    if (doc.totals.discount > 0) out.push(row(T.discount, '- ' + moneyMAD(doc.totals.discount, doc)));
    if (doc.totals.vat) out.push(row(T.vat + ' ' + doc.totals.vat.rate + ' %', moneyMAD(doc.totals.vat.tva, doc)));
    /* Le signe et le libellé du remboursement, comme dans les deux autres
     * sorties. Un total non signé sur un reçu d'avoir se lit comme un
     * encaissement — la seule ligne qu'il ne faut pas se tromper à lire. */
    var refunded = doc.kind === 'refund';
    out.push(row(refunded ? T.totalRefund : T.total,
      (refunded ? '- ' : '') + moneyMAD(doc.totals.total + doc.totals.tip, doc)));
    doc.pay.forEach(function (p) { out.push(row(p.label, moneyMAD(p.amount, doc))); if (p.left != null) out.push(row('  ' + p.leftLabel, moneyMAD(p.left, doc))); });
    if (doc.acompte) {
      if (!doc.acompte.brief) out.push(row(T.billTotal, moneyMAD(doc.acompte.total, doc)));
      if (!doc.acompte.brief) out.push(row(T.paidSoFar, moneyMAD(doc.acompte.paid, doc)));
      if (!(doc.acompte.brief >= 2)) out.push(row(T.leftToPay, moneyMAD(doc.acompte.remaining, doc)));
      if (doc.acompte.until && doc.acompte.remaining > 0) out.push(row(T.heldUntil, doc.acompte.until));
    }
    /* Reçu / Rendu. Le thermique (escpos) et l'écran (html) les portaient déjà ;
       cette sortie-ci les oubliait, et c'est elle qui part à l'imprimante
       système. Un ticket sans le rendu est précisément celui qu'on rouvre pour
       vérifier le rendu. */
    if (doc.cash) {
      out.push(row(T.received, moneyMAD(doc.cash.received, doc)));
      out.push(row(T.change, moneyMAD(doc.cash.change, doc)));
    }
    out.push(doc.foot.thanks || T.thanks);
    return out.join('\n');
  }

  /* ═══════════════════ IMPRIMER ═══════════════════
   * Thermique d'abord, pilote système ensuite. Jamais de toast qui annonce une
   * impression qui n'a pas eu lieu — c'est exactement ce que faisait le bouton
   * « Imprimer » du reçu de la caisse. */
  function rasterLogo(dataUri, paper) {
    if (!dataUri || typeof Image === 'undefined' || typeof document === 'undefined') return Promise.resolve(null);
    return new Promise(function (resolve) {
      var img = new Image();
      img.onload = function () {
        try {
          var dots = ({ '44': 288, '57': 384, '58': 384, '76': 512, '80': 576, '110': 800, '112': 800 })[String(paper || '80')] || 576;
          var maxW = Math.max(64, Math.floor(dots * 0.72)), maxH = Math.min(220, Math.floor(dots * 0.38));
          var scale = Math.min(maxW / img.naturalWidth, maxH / img.naturalHeight, 1);
          var w = Math.max(1, Math.round(img.naturalWidth * scale));
          var h = Math.max(1, Math.round(img.naturalHeight * scale));
          var canvas = document.createElement('canvas');
          canvas.width = w; canvas.height = h;
          var ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (!ctx) { resolve(null); return; }
          ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, w, h);
          var px = ctx.getImageData(0, 0, canvas.width, h).data, ink = function (y) { for (var x = 0; x < w; x++) { var i = (y * w + x) * 4; if (0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2] < 180) return true; } return false; }, top = 0, bot = h; while (top < h - 1 && !ink(top)) top++; while (bot > top + 1 && !ink(bot - 1)) bot--;   /* le blanc autour du dessin, dans le fichier, ne s'imprime pas : le nom tombe juste sous le logo */
          /* ESC * 33 (24-dot double-density) is understood by old Epson heads
             and the inexpensive ESC/POS-compatible printers commonly used at
             Moroccan counters. Several of those silently ignore GS v 0, which
             made the preview correct while the physical ticket lost the logo. */
          var out = [0x1B, 0x33, 24]; // ESC 3: 24-dot line spacing
          for (var band = top; band < bot; band += 24) {
            out.push(0x1B, 0x2A, 33, w & 255, (w >> 8) & 255);
            for (var x = 0; x < w; x++) {
              for (var slice = 0; slice < 3; slice++) {
                var bits = 0;
                for (var bit = 0; bit < 8; bit++) {
                  var y = band + slice * 8 + bit;
                  if (y >= bot) continue;
                  var i = (y * w + x) * 4;
                  var alpha = px[i + 3] / 255;
                  var lum = (0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]) * alpha + 255 * (1 - alpha);
                  if (lum < 180) bits |= (0x80 >> bit);
                }
                out.push(bits);
              }
            }
            out.push(0x0A);
          }
          out.push(0x1B, 0x32); // ESC 2: restore default line spacing
          resolve(out);
        } catch (_) { resolve(null); }
      };
      img.onerror = function () { resolve(null); };
      img.src = dataUri;
    });
  }

  /* Le résultat d'une impression de reçu, en donnée : l'entrée « tickets non imprimés »
     de la caisse le lit (kiwi:receipt-print), sans jamais deviner un échec d'après le texte d'un toast. */
  function print(doc, o) {
    var announce = function (ok) {
      try { window.dispatchEvent(new CustomEvent('kiwi:receipt-print', { detail: { ok: !!ok, id: String(doc && doc.meta && doc.meta.ref || '') } })); } catch (_) { console.warn('[receipt] announce failed'); }
    };
    return (function () {
    o = o || {};
    var KP = window.KiwiPrinter;
    /* HTML receipts have always shown the logo. Direct ESC/POS receipts did
       not: text bytes were sent immediately and the image was never encoded.
       Prepare the raster first, then send one atomic ticket to the printer. */
    return rasterLogo(doc && doc.shop && doc.shop.logo, doc && doc.paper).then(function (logoRaster) {
      var renderOpts = Object.assign({}, o, { logoRaster: logoRaster });
      var bytes = escpos(doc, renderOpts);
      /* UNE IMPRESSION THERMIQUE RATÉE N'EST PAS UNE IMPRESSION RÉUSSIE.
         Le repli navigateur ouvre la boîte de dialogue système et renvoyait
         `{ok:true}` : la caisse annonçait « Reçu imprimé · imprimante système »
         alors que le ticket thermique, lui, n'était jamais sorti — et personne
         n'était prévenu qu'il fallait réessayer. On imprime toujours le repli
         (mieux vaut un reçu A4 que rien), mais le résultat DIT que le thermique
         a échoué, avec sa raison, pour que l'appelant alerte et remette en file. */
      if (KP && bytes && (KP.isConnected ? KP.isConnected() : KP.isConfigured && KP.isConfigured())) {
        return KP.printBytes(bytes, 'caisse').then(function (r) {
          if (r && r.ok) return r;
          if (o.thermalOnly) return thermalMissed(r, (r && r.reason) || 'imprimante injoignable');
          return degraded(browser(doc, o), (r && r.reason) || 'imprimante injoignable');
        }, function (e) {
          if (o.thermalOnly) return thermalMissed(null, (e && e.message) || 'imprimante injoignable');
          return degraded(browser(doc, o), (e && e.message) || 'imprimante injoignable');
        });
      }
      return browser(doc, o);
    });
    })().then(function (r) { announce(r && r.ok); return r; }, function (e) { announce(false); throw e; });
  }
  /* thermalOnly (la file durable) : pas de boîte système, l'échec reste un échec
     et un envoi incertain reste incertain, pour que la file réessaie ou demande. */
  function thermalMissed(r, reason) {
    return Object.assign({}, r || {}, { ok: false, thermalFailed: true, reason: reason });
  }
  /* Le repli a bien produit quelque chose, mais pas ce qui était demandé. */
  function degraded(result, reason) {
    return Promise.resolve(result).then(function (r) {
      return Object.assign({}, r || { ok: false }, { thermalFailed: true, reason: reason || 'inconnu' });
    });
  }

  function browser(doc, o) {
    var KP = window.KiwiPrinter;
    ensurePrintCSS(doc.paper);
    if (KP && KP.browserPrintHTML) return KP.browserPrintHTML(html(doc), doc.paper);
    /* Sans printer-bridge.js (page client, aperçu isolé) : on imprime quand même. */
    var root = document.getElementById('kr-print-root');
    if (root) root.remove();
    root = document.createElement('div');
    root.id = 'kr-print-root';
    root.innerHTML = html(doc);
    document.body.appendChild(root);
    setTimeout(function () {
      try { window.print(); } catch (_) {}
      setTimeout(function () { var r = document.getElementById('kr-print-root'); if (r) r.remove(); }, 600);
    }, 60);
    return { ok: true, via: window.KiwiApiBase && window.KiwiApiBase.native ? 'pdf' : 'browser' };
  }
  /* Le CSS d'impression du reçu Kiwi. printer-bridge en a un pour SES tickets
   * (.kpr-*) ; celui-ci cadre les nôtres (.kr-*) à la largeur du rouleau. */
  function ensurePrintCSS(paper) {
    ensureCSS();
    var w = String(paper || '80');
    var mm = ({ '44': 44, '57': 57, '58': 58, '76': 76, '80': 80, '110': 110, '112': 112 })[w] || 80;
    var prev = document.getElementById('kiwi-receipt-print-css');
    if (prev) { if (prev.getAttribute('data-w') === String(mm)) return; prev.remove(); }
    var st = document.createElement('style');
    st.id = 'kiwi-receipt-print-css';
    st.setAttribute('data-w', String(mm));
    st.textContent =
      '#kr-print-root{display:none;}' +
      '@media print{@page{size:' + mm + 'mm auto;margin:0;}' +
      'html,body{margin:0!important;padding:0!important;background:#fff!important;color:#000!important;color-scheme:light!important;}' +
      'body>*:not(#kr-print-root):not(#kpr-print-root){display:none!important;}' +
      '#kr-print-root{display:block!important;position:static!important;background:#fff!important;color:#000!important;color-scheme:light!important;}' +
      '#kr-print-root .kr-ticket,#kpr-print-root .kr-ticket{--kr-w:' + (mm - 6) + 'mm;box-shadow:none;}' +
      /* ── UN GRIS N'EST PAS UNE NUANCE, C'EST UNE BOUILLIE ────────────────────
       * L'aperçu à l'écran atténue les mentions secondaires (opacity .85, .75,
       * .6) : c'est joli sur une dalle rétro-éclairée. Sur PAPIER, une tête
       * thermique ne connaît que noir ou rien — elle tramote ce gris en points
       * espacés, et à 9 px le pied de page sort délavé, illisible en biais.
       * C'est exactement ce qu'un client nous a montré sur son ticket : entête
       * et TOTAL nets, conditions de retour et « Kiwi » presque effacés.
       * À l'impression, donc : tout en noir plein, et un plancher de taille. */
      '#kr-print-root .kr-ticket *,#kpr-print-root .kr-ticket *{opacity:1!important;color:#000!important;}' +
      '#kr-print-root .kr-xs,#kpr-print-root .kr-xs,' +
      '#kr-print-root .kr-sub,#kpr-print-root .kr-sub{font-size:10px!important;}' +
      '#kr-print-root .kr-sm,#kpr-print-root .kr-sm{font-size:11px!important;}' +
      /* Le logo : centré et net. `print-color-adjust` empêche le navigateur
         d'« économiser l'encre » en éclaircissant l'image — sur un rouleau
         thermique cette économie-là efface le logo. */
      '#kr-print-root .kr-logo img,#kpr-print-root .kr-logo img{display:block;margin:0 auto;' +
      'print-color-adjust:exact;-webkit-print-color-adjust:exact;}}';
    document.head.appendChild(st);
  }

  /* ═══════════════════ FIGER / RÉIMPRIMER ═══════════════════
   * Le document tel qu'il a été remis au client. `T` est retirée (elle se
   * reconstruit depuis `lang`) et les champs vides tombent : une vente porte
   * son ticket, pas un formulaire. */
  function snapshot(doc) {
    if (!doc) return null;
    var s = clone(doc);
    delete s.T;
    /* Le logo est une image ; la répéter sur chaque vente remplirait le
     * stockage en un après-midi. On garde le fait qu'il y en avait un, et la
     * réimpression reprend celui de la fiche. */
    if (s.shop && s.shop.logo) s.shop.logo = '1';
    strip(s);
    return s;
  }
  function strip(o) {
    Object.keys(o).forEach(function (k) {
      var v = o[k];
      if (v === '' || v == null || (Array.isArray(v) && !v.length)) { delete o[k]; return; }
      if (typeof v === 'object' && !Array.isArray(v)) { strip(v); if (!Object.keys(v).length) delete o[k]; }
    });
  }
  /* Rouvrir un ticket figé. `copy` marque la réimpression — deux exemplaires du
   * même reçu qui circulent sans le dire, c'est une pièce qu'on ne peut plus
   * rapprocher. Le NUMÉRO et le CONTENU, eux, ne bougent pas : c'est le même
   * ticket, pas une nouvelle vente. */
  function fromSnapshot(snap, opts) {
    opts = opts || {};
    if (!snap) return null;
    var d = clone(snap);
    d.v = VER;
    d.lang = d.lang || lang();
    d.T = dict(d.lang);
    d.shop = d.shop || {};
    d.shop.contact = d.shop.contact || [];
    d.shop.legal = d.shop.legal || [];
    if (d.shop.logo === '1') {
      var cfg = getConfig(opts.venueId);
      d.shop.logo = cfg.look.logoOn ? cfg.look.logo : '';
    }
    d.lines = d.lines || [];
    /* Un ticket figé avant le 25 déc. 2026 a pu garder le code brut (« platform ») : il est nommé ici, un libellé déjà écrit ne bouge pas. */
    d.pay = (d.pay || []).map(function (p) { return p && p.label ? Object.assign({}, p, { label: methodLabel(p.label, d.T) }) : p; });
    d.totals = d.totals || { subtotal: 0, discount: 0, promo: 0, promoLabel: '', tip: 0, total: 0, vat: null };
    // Un reçu réimprimé depuis une version antérieure n'a pas ces champs : sans
    // ce repli, la ligne « Promotion » afficherait `undefined` sur un duplicata.
    if (d.totals.promo == null) d.totals.promo = 0;
    if (d.totals.promoLabel == null) d.totals.promoLabel = '';
    d.meta = d.meta || {};
    d.foot = d.foot || {};
    /* `copy: true` veut dire « marque-le comme duplicata », pas « écris true » :
       str(true) rendait littéralement « — true — » en travers du ticket, sur le
       seul chemin qui compte (une réimpression passe toujours par le figé).
       Même traduction qu'à la construction, dans la langue du ticket d'origine. */
    if (opts.copy) d.copy = opts.copy === true ? d.T.copy : str(opts.copy, 40);
    if (opts.paper) d.paper = opts.paper;
    return d;
  }

  /* Un ticket de démonstration pour l'aperçu et le test d'impression — SANS
   * enregistrer de vente ni consommer un numéro. `ref` est explicitement une
   * référence d'essai : un ticket de test qui porte un vrai numéro de séquence
   * finit dans une caisse comme une vente qu'on cherchera toute la soirée. */
  function sample(opts) {
    opts = opts || {};
    var T = dict(opts.lang || lang());
    return build({
      ref: 'TEST-0001',
      ts: Date.now(),
      label: opts.label || '',
      cashier: opts.cashier || (T.__lang === 'ar' ? 'أمينة' : 'Amina'),
      lines: [
        { name: T.__lang === 'en' ? 'Cotton shirt' : (T.__lang === 'ar' ? 'قميص قطني' : 'Chemise coton'), qty: 1, total: 240, ref: 'CH-104', barcode: '6111234567890' },
        { name: T.__lang === 'en' ? 'Leather belt' : (T.__lang === 'ar' ? 'حزام جلد' : 'Ceinture cuir'), qty: 2, unit: 90, total: 180 },
      ],
      subtotal: 420, discount: 20, total: 400,
      method: 'card',
      customer: { name: T.__lang === 'ar' ? 'سعاد ب.' : 'Souad B.', points: 40 },
    }, opts);
  }

  /* La préchauffe des deux fiches et leur relecture qui se calme vivent dans
     receipt-live.js, chargé ici comme receipt-social.js (pages au plafond de balises). */
  ext.stores = function () { return [BS(), CS()]; };
  try { if (document.head) { var rl = document.createElement('script'); rl.src = 'assets/receipt-live.js?v=2'; rl.async = true; document.head.appendChild(rl); } } catch (_) {}

  /* ═══════════════════ l'API ═══════════════════ */
  window.KiwiReceipt = {
    /* fiche établissement (source unique des mentions légales) */
    business: getBusiness, saveBusiness: setBusiness, LEGAL_FIELDS: LEGAL_FIELDS,
    missing: missing, isComplete: isComplete, migrateBusiness: migrateBusiness,
    /* fiche reçu */
    config: getConfig, saveConfig: setConfig, blankConfig: blankConfig,
    normalizeConfig: normalizeConfig, isConfigured: isConfigured,
    zone: function () { var d = window.KiwiDayReport; return (d && d.timezone && d.timezone()) || 'Africa/Casablanca'; }, // l'heure du commerce, pour ses papiers
    /* construire / rendre */
    build: build, buildSummary: buildSummary, voucher: voucher, printVoucher: printVoucher,
    html: html, escpos: escpos, text: text, print: print,
    ensureCSS: ensureCSS, sample: sample,
    /* figer / rouvrir */
    snapshot: snapshot, fromSnapshot: fromSnapshot,
    /* numérotation */
    nextRef: nextRef,
    /* divers */
    venueKey: venueKey, subscribe: subscribe, money: money, moneyMAD: moneyMAD, ext: ext,
    /* '' quand la copie serveur est à jour ; sinon la raison du refus. Un reçu
       réglé qui ne quitte pas l'appareil est un reçu que la caisse n'imprimera
       jamais : l'éditeur doit pouvoir le dire. */
    syncRefused: function () { return refused; },
    /* Ce qu'un propriétaire ne peut PAS retirer de son reçu. Exporté pour que
     * l'éditeur affiche la liste au lieu de la sous-entendre. */
    LOCKED: ['shop', 'ref', 'date', 'lines', 'totals', 'pay'],
  };
})();
