/* ═══════════════════════════════════════════════════════════════════════════
 * Kiwi · ORDERPRO PUBLISHER — window.KiwiOrderPro
 * ---------------------------------------------------------------------------
 * The dashboard is the brain. This carries what it knows out to the customer's
 * phone, over the network — the phone shares no browser, no storage and no
 * Bluetooth with the till, so an HTTP round trip is the only link there is.
 *
 * Deliberately NARROW, because half the job already exists: assets/menu-catalog
 * .js publishes a restaurant's carte to POST /api/menu on every edit. This module
 * does NOT duplicate that. It owns the two things nothing else does:
 *
 *   1. BOUTIQUE stock — products × colour × size, counts and barcodes — pushed to
 *      the same POST /api/menu with type='boutique' (functions/api/menu.js runs a
 *      different sanitizer on that type, so the two shapes never collide).
 *   2. MEDIA — uploadMedia() turns a chosen file into an /api/media/… URL. Both
 *      catalogue editors call it, and both store the URL, never the bytes: the
 *      catalogues live in localStorage, where one base64 photo would eat the
 *      whole quota.
 *
 * Guarantees: REAL ONLY (never publishes for a demo/pitch venue — a published
 * catalogue is a public page and the Café Atlas seed must never become one),
 * FAIL-SOFT (no backend ⇒ quiet no-op, the dashboard behaves exactly as today),
 * DEBOUNCED (a merchant editing prices fires dozens of store writes; we publish
 * once, ~1.2 s after they stop).
 *
 * Load me AFTER menu-catalog.js and boutique-catalog.js.
 * ═══════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  var DEBOUNCE_MS = 1200;
  var K = { bizName: 'kiwiBizName', bizType: 'kiwiBizType' };

  function ls(k) { try { return localStorage.getItem(k); } catch (_) { return null; } }

  // Mirror of functions/auth/_lib.js:slugMerchant — one key across
  // dashboard / caisse / OrderPro / D1, with no stored mapping anywhere.
  function slugMerchant(s) {
    var latin = String(s || '')
      .normalize('NFD').replace(/[̀-ͯ]/g, '')
      .toLowerCase().trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    if (latin) return latin;
    /* Nom sans lettre latine : slug « shop-<hash> » stable, identique octet pour
     * octet à functions/auth/_lib.js › nonLatinSlug. Plus de 'client' partagé. */
    var raw = String(s || '').trim();
    if (!raw) return 'client';
    var basis = raw.normalize('NFKC').toLowerCase()
      .replace(/[ً-ٰٟـ]/g, '')
      .replace(/[^\p{L}\p{N}]+/gu, ' ').trim() || raw;
    var h1 = 0x811c9dc5, h2 = 0x9747b28c;
    for (var i = 0; i < basis.length; i++) {
      var c = basis.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
      h2 = Math.imul(h2 ^ c, 0x85ebca6b) >>> 0;
    }
    function pad(n) { n = n.toString(36); return '0000000'.slice(n.length) + n; }
    return 'shop-' + pad(h1) + pad(h2);
  }

  function venueData() {
    try { return window.KiwiVenue && KiwiVenue.getCurrentVenueData && KiwiVenue.getCurrentVenueData(); }
    catch (_) { return null; }
  }
  function isCustom() {
    try { return !!(window.KiwiVenue && KiwiVenue.isCustom && KiwiVenue.isCustom()); }
    catch (_) { return false; }
  }
  // Same gate menu-catalog.js uses before it touches the network: the local pitch
  // demo never makes a call and stays byte-identical.
  function isRealSession() {
    try { return !!(window.KiwiEnv && window.KiwiEnv.isReal && window.KiwiEnv.isReal()); }
    catch (_) { return false; }
  }

  /* The real store this dashboard belongs to — or null, meaning publish nothing. */
  function currentBiz() {
    if (!isCustom()) return null;                    // demo/pitch venue → never publish
    var v = venueData();
    var me = window.KiwiMe || null;
    var name = String((v && v.name) || (me && me.business) || ls(K.bizName) || '').trim();
    if (!name) return null;
    /* Le slug gravé du magasin d'abord (venues.js › slugOf). Re-slugifier le nom
     * publiait la carte sous une NOUVELLE adresse dès qu'on corrigeait
     * l'enseigne — et les puces NFC déjà posées sur les tables, elles, pointent
     * toujours sur l'ancienne. */
    var pinned = '';
    try { pinned = (v && v.slug) || ''; } catch (_) {}
    return { merchant: pinned || slugMerchant(name), name: name, venueId: (v && v.id) || '', type: orderProType(v) };
  }

  /* OrderPro has exactly two verticals. Everything that sells a plate is
   * 'restaurant'; everything that sells a garment off a rail is 'boutique'. An
   * unrecognised trade gets the restaurant flow, which degrades to a plain list
   * of items and prices — never to a broken screen.
   *
   * The SERVER's answer wins. merchant_config.type is what the operator picked
   * in god mode ("Type d'activité"), it survives a cleared browser, and it is
   * the same value the console shows — so a store the operator marked Boutique
   * can never publish itself as a restaurant because a local key was stale. */
  var BOUTIQUE_TRADES = ['boutique', 'pret-a-porter', 'pretaporter', 'mode', 'friperie',
                         'chaussures', 'maroquinerie', 'bijouterie', 'concept-store',
                         'sport', 'vetement', 'habillement'];
  function looksBoutique(raw) {
    raw = String(raw || '').toLowerCase();
    if (!raw) return false;
    for (var i = 0; i < BOUTIQUE_TRADES.length; i++) {
      if (raw.indexOf(BOUTIQUE_TRADES[i]) !== -1) return true;
    }
    return false;
  }
  /* La config en mémoire reste celle du magasin affiché JUSTE AVANT tant que la
   * relecture qui suit un changement de magasin n'est pas revenue. Elle ne parle
   * que pour le sien : sinon un café passait pour une boutique. */
  function serverType(slug) {
    try {
      var c = window.KiwiConfig || {};
      return !slug || !c.typeSlug || c.typeSlug === slug ? c.type || '' : '';
    } catch (_) { return ''; }
  }
  /* Vrai / faux, ou null quand le mot ne dit rien. Les identifiants sont ceux
   * d'assets/trades.js : « maison » ou « fleuriste » vendent des articles sans
   * contenir le mot boutique (orderpro-store-switch-test tient l'accord). */
  var GOODS = /^(epicerie|pharmacie|librairie|fleuriste|maison|pressing|autre)$/;
  var SERVED = /^(restaurant|cafe|fastfood|bakery|pizzeria|traiteur|foodtruck|spa|coiffure|hotel)$/;
  function sellsGoods(raw) {
    if (looksBoutique(raw) || GOODS.test(raw)) return true;
    return SERVED.test(raw) ? false : null;
  }
  function orderProType(v) {
    /* Server first, then the venue record, then the onboarding key (one per
     * account). The FIRST source that knows decides: a stale one further down
     * must not turn a café into a boutique. */
    var said = [serverType(v && v.slug), (v && v.subtype), (v && v.type), ls(K.bizType)];
    for (var i = 0; i < said.length; i++) {
      var goods = sellsGoods(said[i]);
      if (goods !== null) return goods ? 'boutique' : 'restaurant';
    }
    return 'restaurant';
  }
  /* Le catalogue en mémoire est-il celui du magasin affiché ? Il est rangé sous
   * le slug (pages-pro-boutique.js › _bqxVenue), jamais sous l'id de la fiche. */
  function holdsCatalogOf(biz) {
    var C = window.KiwiBoutiqueCatalog;
    return !C || !C.currentVenue || C.currentVenue() === biz.merchant;
  }

  /* ───────────────── boutique snapshot ─────────────────
   * Shaped for functions/api/menu.js's sanitizeShop, which is what OrderPro's
   * boutique vertical reads back. Mapping lives here (one place) so the phone
   * stays dumb and small. */
  function boutiqueSnapshot() {
    var C = window.KiwiBoutiqueCatalog;
    if (!C) return null;
    var products = C.listProducts({ includeArchived: false }) || [];
    if (!products.length) return null;
    var variants = [];
    products.forEach(function (p) {
      (C.listVariants(p.id) || []).forEach(function (v) {
        variants.push({
          // Le client ne voit pas les nuances internes : la variante est publiée
          // sur sa FAMILLE, donc « marine » et « bleu roi » comptent ensemble
          // dans le même bleu sur la fiche téléphone.
          id: v.id, productId: v.productId,
          colorId: (C.colorFamily ? C.colorFamily(v) : v.colorId), size: v.size,
          stock: v.stock,
          // Only the codes — a shopper never needs our barcode bookkeeping.
          barcodes: (v.barcodes || []).map(function (b) { return (b && b.code) != null ? b.code : b; }),
        });
      });
    });
    return {
      categories: (C.listCategories() || []).map(function (c) { return { id: c.id, name: c.name }; }),
      products: products.map(function (p) {
        return {
          id: p.id, name: p.name, categoryId: p.categoryId, priceMAD: p.priceMAD,
          photo: p.photo || '', video: p.video || '',
          // La boutique en ligne lit ce choix ; absent = jamais réglé.
          online: typeof p.online === 'boolean' ? p.online : undefined,
        };
      }),
      variants: variants,
      // La page publique parle le même vocabulaire que la boutique : des
      // familles générales. Les variantes sont publiées sur leur famille (voir
      // plus haut), donc la table envoyée est celle des familles.
      colors: C.colors({ optional: true }),
      // La révision du catalogue partagé dont ce stock est tiré : le serveur
      // refuse une vitrine plus ancienne que celle déjà en ligne.
      catalogRev: C.cloudRev ? C.cloudRev() : 0,
    };
  }

  /* ───────────────── publish ───────────────── */

  var timer = null;
  var lastSent = '';                                 // skip identical re-publishes
  var state = { publishing: false, lastOk: 0, lastError: '' };

  /* Why is nothing being published? Answers in one call, so a silent no-op is
   * never a mystery: KiwiOrderPro.diagnose() in the console. */
  function diagnose() {
    var v = venueData();
    var biz = currentBiz();
    var C = window.KiwiBoutiqueCatalog;
    var products = [];
    try { products = (C && C.listProducts({ includeArchived: false })) || []; } catch (_) {}
    return {
      blocker: !isCustom() ? 'venue-not-custom'
             : !biz ? 'no-business-name'
             : !isRealSession() ? 'not-a-real-session'
             : biz.type !== 'boutique' ? 'type-is-' + biz.type
             : !holdsCatalogOf(biz) ? 'catalogue-of-another-store'
             : !products.length ? 'catalogue-empty'
             : 'none · should publish',
      merchant: biz && biz.merchant,
      name: biz && biz.name,
      resolvedType: biz && biz.type,
      serverType: serverType(v && v.slug),
      venueType: v && (v.subtype || v.type),
      localBizType: ls(K.bizType),
      catalogueVenue: C && C.currentVenue && C.currentVenue(),
      productCount: products.length,
      isCustom: isCustom(),
      isReal: isRealSession(),
      lastError: state.lastError,
      lastOk: state.lastOk,
    };
  }

  function publishNow() {
    var biz = currentBiz();
    // Restaurants are already published by menu-catalog.js — nothing to do here.
    if (!biz) return Promise.resolve({ ok: false, error: 'no-store' });
    if (!isRealSession()) return Promise.resolve({ ok: false, error: 'not-real-session' });
    if (biz.type !== 'boutique') return Promise.resolve({ ok: false, error: 'not-a-boutique' });
    /* Juste après un changement de magasin, le catalogue est encore celui du
     * précédent. Rien ne part ; il prévient (subscribe) dès qu'il a changé. */
    if (!holdsCatalogOf(biz)) return Promise.resolve({ ok: false, error: 'catalogue-of-another-store' });
    var catalog = boutiqueSnapshot();
    if (!catalog) return Promise.resolve({ ok: false, error: 'catalogue-empty' });

    /* Les horaires voyagent avec le catalogue — même raison que pour la carte
     * d'un restaurant : la page client tourne sur le téléphone d'un inconnu et
     * n'a aucun autre moyen de savoir si la boutique est ouverte. */
    try {
      var KH = window.KiwiHours;
      if (KH && KH.isConfigured()) {
        var h = KH.get();
        catalog = Object.assign({}, catalog, { hours: { v: 1, week: h.week, exceptions: h.exceptions } });
      }
    } catch (_) {}
    /* Le magasin est nommé : sans lui, le serveur range la vitrine sous le magasin
     * principal du compte et écrase sa carte (28 déc. 2026). Il vérifie à qui il est. */
    var body = JSON.stringify({ merchant: biz.merchant, name: biz.name, type: 'boutique', data: catalog });
    if (body === lastSent) return Promise.resolve({ ok: true, skipped: true });

    state.publishing = true;
    return fetch('/api/menu', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: body,
    }).then(function (r) {
      return r.json().catch(function () { return null; }).then(function (j) {
        state.publishing = false;
        if (r.ok && j && j.ok) {
          lastSent = body;                           // only cache a CONFIRMED publish
          state.lastOk = Date.now();
          state.lastError = '';
          return j;
        }
        state.lastError = (j && j.error) || ('http-' + r.status);
        /* Un autre appareil a publié un catalogue plus récent : on relit le
           catalogue partagé ; sa fusion notifie, et la publication repart. */
        if (state.lastError === 'stale-shop') {
          try { if (window.KiwiBoutiqueCatalog && window.KiwiBoutiqueCatalog.sync) window.KiwiBoutiqueCatalog.sync(); } catch (_) {}
        }
        return { ok: false, error: state.lastError };
      });
    }).catch(function () {
      // No backend (static host / not deployed yet) → silent no-op, by design.
      state.publishing = false;
      state.lastError = 'network';
      return { ok: false, error: 'network' };
    });
  }

  function schedule() {
    if (timer) clearTimeout(timer);
    timer = setTimeout(function () { timer = null; publishNow(); }, DEBOUNCE_MS);
  }

  /* ───────────────── media upload ─────────────────
   * Turns a chosen File into a URL. Everything about media in Kiwi hangs off
   * this: catalogues store what it returns, never the bytes. */
  var MAX_PHOTO = 16 * 1024 * 1024;   // filet de sécurité : la photo est rétrécie AVANT (voir shrinkPhoto)
  var MAX_VIDEO = 48 * 1024 * 1024;   // ≈ 20 s de vidéo 1080p de téléphone

  /* ── Rétrécir la photo dans le navigateur, avant tout envoi ─────────────
   * Un téléphone de 2026 sort des JPEG de 10 à 14 Mo pour une photo de
   * croissant ; une carte en ligne n'affiche jamais plus de ~1600 px. On
   * décode donc ici, on ramène le grand côté à PHOTO_EDGE, on ré-encode en
   * JPEG : 12 Mo → ~300 Ko. Trois gains d'un coup — le plafond ne se voit
   * plus, l'envoi passe en deux secondes sur la 4G du café, et la carte du
   * client charge vite. createImageBitmap respecte l'orientation EXIF (une
   * photo prise à la verticale reste verticale), et Safari décode le HEIC :
   * une photo HEIC de l'iPad part donc en JPEG au lieu d'être refusée.
   *
   * Ce qu'on ne touche pas : les GIF (animation), les petits PNG (un logo
   * avec transparence), et tout fichier qu'on n'arrive pas à décoder — dans
   * ce cas il part tel quel et c'est le serveur qui dit précisément pourquoi
   * (format, taille). Jamais de refus silencieux côté navigateur. */
  var PHOTO_EDGE = 1600;
  var PHOTO_QUALITY = 0.82;
  var PHOTO_KEEP_BELOW = 700 * 1024;   // en dessous, le gain ne vaut pas le recodage

  function decodeImage(file) {
    if (typeof createImageBitmap === 'function') {
      return createImageBitmap(file, { imageOrientation: 'from-image' })
        .catch(function () { return createImageBitmap(file); })
        .catch(function () { return decodeViaImg(file); });
    }
    return decodeViaImg(file);
  }
  function decodeViaImg(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('decode')); };
      img.src = url;
    });
  }
  function shrinkPhoto(file) {
    var type = (file && file.type) || '';
    if (!/^image\//.test(type) || /gif/.test(type)) return Promise.resolve(file);
    if (/png/.test(type) && file.size <= PHOTO_KEEP_BELOW * 2) return Promise.resolve(file);
    if (file.size <= PHOTO_KEEP_BELOW) return Promise.resolve(file);
    if (typeof document === 'undefined' || !document.createElement) return Promise.resolve(file);
    return decodeImage(file).then(function (src) {
      var w = src.width || src.naturalWidth || 0, h = src.height || src.naturalHeight || 0;
      if (!w || !h) return file;
      var scale = Math.min(1, PHOTO_EDGE / Math.max(w, h));
      var tw = Math.max(1, Math.round(w * scale)), th = Math.max(1, Math.round(h * scale));
      var canvas = document.createElement('canvas');
      canvas.width = tw; canvas.height = th;
      var ctx = canvas.getContext('2d');
      if (!ctx) return file;
      ctx.drawImage(src, 0, 0, tw, th);
      if (src.close) { try { src.close(); } catch (_) {} }
      return new Promise(function (resolve) {
        canvas.toBlob(function (blob) {
          if (!blob || blob.size >= file.size) { resolve(file); return; }
          var name = String(file.name || 'photo').replace(/\.[A-Za-z0-9]{1,6}$/, '') + '.jpg';
          try { resolve(new File([blob], name, { type: 'image/jpeg', lastModified: Date.now() })); }
          catch (_) { blob.name = name; resolve(blob); }
        }, 'image/jpeg', PHOTO_QUALITY);
      });
    }).catch(function () { return file; });
  }

  /* Tout échec sort d'ici avec les MÊMES champs — code, taille réelle, plafond,
   * type, extension — pour qu'un appelant n'ait jamais à redeviner ce qui s'est
   * passé. Trois surfaces appellent uploadMedia (carte restaurant, boutique,
   * atelier menu) et les trois écrivaient leur propre échelle de messages : la
   * même phrase vague y était recopiée trois fois, et aucune des trois ne
   * connaissait les chiffres. */
  function fileFacts(file) {
    var type = (file && file.type) || '';
    return {
      name: (file && file.name) || '', type: type, size: (file && file.size) || 0,
      kind: /^video\//.test(type) ? 'video' : 'photo',
    };
  }
  function failure(code, file, extra) {
    var out = { ok: false, error: code || 'upload-failed' }, facts = fileFacts(file), k;
    for (k in facts) out[k] = facts[k];
    if (extra) for (k in extra) if (extra[k] != null) out[k] = extra[k];
    if (!out.max) out.max = out.kind === 'video' ? MAX_VIDEO : MAX_PHOTO;
    return out;
  }

  function uploadMedia(file) {
    if (!file) return Promise.resolve(failure('no-file', file));
    return shrinkPhoto(file).then(function (ready) { return sendMedia(ready || file); });
  }
  function sendMedia(file) {
    /* /api/media authorizes the exact selected store, not merely the account.
     * Since the owner-only hardening, omitting `merchant` makes every otherwise
     * valid dashboard upload look unauthenticated. Keep the store derived from
     * the same pinned venue identity used by catalogue publishing; never
     * re-slugify the editable display name here. */
    var biz = currentBiz();
    var merchant = biz ? biz.merchant : '';
    var resilient = window.KiwiPlatformOps && window.KiwiPlatformOps.uploads;
    if (resilient && typeof resilient.upload === 'function') {
      return resilient.upload(file, { merchant: merchant }).catch(function (error) {
        return failure((error && (error.code || error.message)) || 'upload-failed', file, error && error.detail);
      });
    }
    var mediaUrl = '/api/media?name=' + encodeURIComponent(file.name || 'file');
    if (merchant) mediaUrl += '&merchant=' + encodeURIComponent(merchant);
    return fetch(mediaUrl, {
      method: 'POST',
      headers: { 'Content-Type': file.type || 'application/octet-stream' },
      body: file,
    }).then(function (r) {
      return r.json().catch(function () { return null; }).then(function (j) {
        if (r.ok && j && j.ok) return j;             // { ok, url, kind }
        return failure((j && j.error) || ('http-' + r.status), file, { status: r.status, max: j && j.max });
      });
    }).catch(function () { return failure('network', file); });
  }

  /* ── Dire ce qui ne va pas, avec le chiffre ──────────────────────────
   * « Envoi impossible, réessayez » demande à un commerçant de refaire ce qui
   * vient d'échouer, sans lui dire que sa vidéo fait 38 Mo pour un plafond de
   * 24. Chaque refus rend ici sa cause ET sa mesure ; seule une vraie panne
   * réseau mérite « réessayez », parce que c'est la seule où réessayer marche. */
  function lang() {
    try { if (window.KiwiI18n && KiwiI18n.getLang) return KiwiI18n.getLang() || 'fr'; } catch (_) {}
    try { return localStorage.getItem('kiwiLang') || 'fr'; } catch (_) {}
    return 'fr';
  }
  function pick(d) { var l = lang(); return d[l] || d.fr; }
  /* Un nombre suivi de son unité se fait couper en RTL et se relit « Mo 38 ».
   * L'isolat le tient ensemble sans toucher au sens. */
  function unit(n, u) { var s = n + ' ' + u; return lang() === 'ar' ? '\u2068' + s + '\u2069' : s; }
  function mb(bytes) {
    var v = (Number(bytes) || 0) / 1048576;
    return unit(v >= 10 ? Math.round(v) : Math.round(v * 10) / 10,
                pick({ fr: 'Mo', en: 'MB', ar: '\u0645.\u0628' }));
  }
  function extOf(name) {
    var m = String(name || '').match(/\.([A-Za-z0-9]{1,6})$/);
    return m ? '.' + m[1].toLowerCase() : '';
  }

  function uploadError(res) {
    var code = (res && res.error) || 'upload-failed';
    var video = (res && res.kind) === 'video';
    var size = mb(res && res.size);
    var max = mb((res && res.max) || (video ? MAX_VIDEO : MAX_PHOTO));
    var got = extOf(res && res.name) || (res && res.type) || '';
    var okList = video ? 'MP4, WebM, MOV' : 'JPG, PNG, WebP, AVIF, GIF';

    if (code === 'too-large') return pick({
      fr: (video ? 'Vidéo trop lourde' : 'Photo trop lourde') + ' : ' + size + '. Le maximum est ' + max + '.',
      en: (video ? 'Video too large' : 'Photo too large') + ': ' + size + '. The maximum is ' + max + '.',
      ar: (video ? '\u0627\u0644\u0641\u064a\u062f\u064a\u0648 \u062b\u0642\u064a\u0644 \u0628\u0632\u0627\u0641' : '\u0627\u0644\u0635\u0648\u0631\u0629 \u062b\u0642\u064a\u0644\u0629 \u0628\u0632\u0627\u0641') + ': ' + size + '. \u0627\u0644\u062d\u062f \u0627\u0644\u0623\u0642\u0635\u0649 ' + max + '.',
    });
    if (code === 'bad-type') return pick({
      fr: (got ? 'Format ' + got + ' non pris en charge.' : 'Format non pris en charge.') + ' Formats acceptés : ' + okList + '.',
      en: (got ? 'Format ' + got + ' is not supported.' : 'Format not supported.') + ' Accepted: ' + okList + '.',
      ar: (got ? '\u0635\u064a\u063a\u0629 ' + got + ' \u0645\u0627\u062e\u062f\u0627\u0645\u0627\u0634.' : '\u0627\u0644\u0635\u064a\u063a\u0629 \u0645\u0627\u062e\u062f\u0627\u0645\u0627\u0634.') + ' \u0627\u0644\u0635\u064a\u063a \u0627\u0644\u0645\u0642\u0628\u0648\u0644\u0629: ' + okList + '.',
    });
    if (code === 'empty' || code === 'no-file') return pick({
      fr: 'Ce fichier est vide · rien à envoyer.',
      en: 'That file is empty · there is nothing to send.',
      ar: '\u0647\u0627\u062f \u0627\u0644\u0645\u0644\u0641 \u062e\u0627\u0648\u064a.',
    });
    if (code === 'offline') return pick({
      fr: 'Vous êtes hors ligne. Le fichier partira dès le retour du réseau.',
      en: "You're offline. The file will go out as soon as the network is back.",
      ar: '\u0646\u062a\u0627 \u062e\u0627\u0631\u062c \u0627\u0644\u0634\u0628\u0643\u0629. \u0627\u0644\u0645\u0644\u0641 \u063a\u0627\u062f\u064a \u064a\u0645\u0634\u064a \u0645\u0644\u064a \u062a\u0631\u062c\u0639.',
    });
    if (code === 'no-media' || code === 'not-configured') return pick({
      fr: 'Stockage média pas encore activé sur votre compte.',
      en: "Media storage isn't enabled on your account yet.",
      ar: '\u062a\u062e\u0632\u064a\u0646 \u0627\u0644\u0645\u064a\u062f\u064a\u0627 \u0645\u0627\u0632\u0627\u0644 \u0645\u0627\u062a\u0641\u0639\u0651\u0644\u0634 \u0641\u0627\u0644\u062d\u0633\u0627\u0628 \u062f\u064a\u0627\u0644\u0643.',
    });
    if (code === 'unauthorized' || code === 'http-401') return pick({
      fr: 'Votre session a expiré. Reconnectez-vous, puis renvoyez le fichier.',
      en: 'Your session expired. Sign in again, then send the file.',
      ar: '\u0627\u0644\u062c\u0644\u0633\u0629 \u0633\u0627\u0644\u0627\u062a. \u062f\u062e\u0644 \u0645\u0646 \u062c\u062f\u064a\u062f \u0648\u0639\u0627\u0648\u062f \u0635\u064a\u0641\u0637.',
    });
    if (code === 'cancelled') return pick({
      fr: 'Envoi annulé.', en: 'Upload cancelled.',
      ar: '\u062a\u0644\u063a\u0627\u062a \u0627\u0644\u0639\u0645\u0644\u064a\u0629.',
    });
    if (code === 'network') return pick({
      fr: 'Réseau interrompu pendant l’envoi. Réessayez.',
      en: 'The network dropped during the upload. Try again.',
      ar: '\u0627\u0644\u0634\u0628\u0643\u0629 \u062a\u0642\u0637\u0639\u0627\u062a. \u0639\u0627\u0648\u062f \u062c\u0631\u0651\u0628.',
    });
    /* Reste les pannes serveur : on nomme le code plutôt que de le cacher, il
     * fait la différence entre un support qui devine et un support qui sait. */
    return pick({
      fr: 'Envoi impossible (' + code + '). Réessayez ; si cela persiste, envoyez ce code au support.',
      en: 'Upload failed (' + code + '). Try again; if it persists, send that code to support.',
      ar: '\u0645\u0627\u0645\u0634\u0627\u0634 \u0627\u0644\u0635\u064a\u0641\u0637 (' + code + '). \u0639\u0627\u0648\u062f \u062c\u0631\u0651\u0628.',
    });
  }

  /* Is media storage actually live? The dashboard can ask before offering the
   * picker, so it says "pas encore activé" instead of failing after the merchant
   * already chose a 20 MB video. */
  function mediaReady() {
    return fetch('/api/media', { headers: { Accept: 'application/json' } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { return !!(j && j.media); })
      .catch(function () { return false; });
  }

  /* ───────────────── wire-up ─────────────────
   * The first version checked once at DOMContentLoaded and gave up. That is too
   * early: venues.js hasn't settled the venue yet and /api/config (which carries
   * the authoritative business type) hasn't answered, so `currentBiz()` was null
   * or typed 'restaurant', the function returned, and the store NEVER published —
   * which is exactly how a stocked boutique ended up serving "carte pas encore
   * publiée" with a restaurant icon.
   *
   * So: bind to every signal that says the picture just changed, and re-attempt.
   * publishNow() is idempotent (it skips an identical payload), so extra
   * attempts are free. */
  var subscribed = false;
  function attempt() {
    var biz = currentBiz();
    if (!biz || biz.type !== 'boutique') return;     // demo venue / restaurant / not ready yet
    if (!subscribed) {
      subscribed = true;
      try { if (window.KiwiBoutiqueCatalog) window.KiwiBoutiqueCatalog.subscribe(schedule); } catch (_) {}
      /* Idem pour les horaires : une fermeture exceptionnelle déclarée le matin
       * doit atteindre la page client avant les commandes de l'après-midi. */
      try { if (window.KiwiHours && window.KiwiHours.subscribe) window.KiwiHours.subscribe(schedule); } catch (_) {}
    }
    publishNow();
  }

  function start() {
    // The venue can settle late, and the server type lands later still.
    try { if (window.KiwiVenue && KiwiVenue.subscribe) KiwiVenue.subscribe(attempt); } catch (_) {}
    document.addEventListener('kiwi-config', attempt);
    // Catch-up passes for a store stocked before this shipped, spread out so at
    // least one lands after venues.js and /api/config have both answered.
    [1500, 4000, 9000].forEach(function (ms) { setTimeout(attempt, ms); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();

  window.KiwiOrderPro = {
    publishNow: publishNow,
    diagnose: diagnose,
    schedule: schedule,
    uploadMedia: uploadMedia,
    uploadError: uploadError,
    mediaReady: mediaReady,
    shrinkPhoto: shrinkPhoto,
    MAX_PHOTO: MAX_PHOTO,
    MAX_VIDEO: MAX_VIDEO,
    merchant: function () { var b = currentBiz(); return b ? b.merchant : ''; },
    type: function () { var b = currentBiz(); return b ? b.type : ''; },
    state: function () { return { publishing: state.publishing, lastOk: state.lastOk, lastError: state.lastError }; },
    slugMerchant: slugMerchant,
  };
})();
