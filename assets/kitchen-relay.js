/* ═══════════════════════════════════════════════════════════════════════════
 * Kiwi · RELAIS CUISINE  (assets/kitchen-relay.js)
 * ---------------------------------------------------------------------------
 * Le bon de commande quitte enfin l'appareil.
 *
 * Jusqu'ici « Envoyer en cuisine » poussait le bon dans un tableau JavaScript
 * de la page de la caisse et l'imprimait. Deux conséquences que le comptoir a
 * fini par remonter mot pour mot :
 *   · une tablette posée en cuisine ne recevait RIEN de ce qu'un serveur venait
 *     de saisir — l'écran cuisine de la caisse et celui de la cuisine sont deux
 *     pages, dans deux navigateurs, sur deux appareils, qui ne partagent ni
 *     mémoire ni stockage ;
 *   · sans imprimante thermique, il n'existait aucun chemin du tout. Or on ne
 *     vend PAS d'imprimante en cuisine : la tablette EST le passe.
 *
 * Ce fichier est le transport, et rien d'autre. Il ne dessine pas, il ne décide
 * pas : il pose un bon sur le serveur, relit la file, et fait avancer un état.
 * Les deux pages qui l'utilisent — kiwi-caisse.html (elle écrit) et
 * kiwi-cuisine.html (elle lit et bumpe) — parlent donc exactement le même
 * protocole, sur le même endpoint gardé que le reste du site.
 *
 * ── Fail-soft, sérieusement ────────────────────────────────────────────────
 * Une cuisine tourne dans un sous-sol, derrière un mur porteur, sur le wifi du
 * voisin. Un bon qui se perd parce que le réseau a hoqueté trois secondes est
 * un plat qui ne sort pas. Tout envoi qui échoue est donc mis en file dans
 * localStorage et rejoué — avec le MÊME identifiant, que la caisse mint
 * elle-même avant d'appeler, pour que le rejeu ne puisse jamais faire sortir le
 * plat deux fois (le serveur est idempotent sur cet identifiant).
 *
 * Sans backend déployé du tout, rien ne casse : la caisse se comporte
 * exactement comme avant, ses bons vivent dans sa page, et la file d'envoi
 * s'écoulera au premier déploiement.
 *
 * Load order : après caisse-pairing.js (il lit le magasin appairé).
 * ═══════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  var QKEY = 'kiwiKitchenQueue';
  var MAX_QUEUED = 60;
  var STALE_MS = 6 * 60 * 60 * 1000;   // un bon de ce matin ne part plus ce soir
  var RETRY_MS = 15000;
  var retryTimer = null;
  /* Le serveur n'est pas déployé (404/405 sur la route) : on garde les bons —
   * un déploiement peut arriver dans l'heure — mais on cesse de marteler. */
  var backendAbsent = false;

  function ls(k) { try { return localStorage.getItem(k); } catch (_) { return null; } }
  function put(k, v) { try { localStorage.setItem(k, v); return true; } catch (_) { return false; } }
  /* r22 · kitchen#B0/B1 · LE SECOND REFUGE. Quand la tablette refuse
   * localStorage, la file et les copies de preuve ne vivaient qu'en mémoire :
   * fermer la page les perdait. Elles vont maintenant aussi dans la base
   * IndexedDB partagée (assets/offline-db.js, table meta), et y sont relues au
   * démarrage. Une copie de preuve a son verdict (local, idb, en cours,
   * mémoire) et l'original n'est pas modifié tant qu'elle n'est pas durable. */
  var IDB_Q = 'kitchenRelay:queue', IDB_EV = 'kitchenRelay:evidence:', IDB_IDX = 'kitchenRelay:evidenceIndex';
  function offline() {
    var o = window.KiwiOffline;
    return o && typeof o.putMeta === 'function' && typeof o.getMeta === 'function' ? o : null;
  }
  var idbQ = false;
  function mirrorQ(rows) {
    var o = offline(); if (!o) return;
    o.putMeta(IDB_Q, { rows: rows, at: Date.now() }).then(function (ok) {
      idbQ = !!ok;
      try { window.dispatchEvent(new CustomEvent('kiwi:kitchen-relay-queue', { detail: { durable: ok ? 'idb' : 'memory', count: rows.length } })); } catch (_) {}
    }, function () { idbQ = false; });
  }
  function clearMirrorQ() {
    var o = offline(); if (!o || !idbQ) return;
    idbQ = false; o.putMeta(IDB_Q, { rows: [], at: Date.now() }).catch(function () {});
  }

  function paired() {
    try { return !!(window.KiwiCaissePairing && KiwiCaissePairing.isPaired && KiwiCaissePairing.isPaired()); }
    catch (_) { return false; }
  }
  /* Le commerçant de CET appareil. La caisse le tient de son appairage ; la
   * tablette cuisine, du sien. Jamais d'un paramètre d'URL : le serveur le
   * re-dérive de toute façon du cookie de caisse, et le lire ici ne servirait
   * qu'à interroger la file d'un autre commerce et à se faire refuser. */
  /* Le commerce auquel CET appareil est appairé. kiwiLiveMerchant ne répond
   * pas à cette question : c'est une clé du navigateur entier, que la console
   * opérateur (« Ouvrir dashboard ») et le tableau de bord réécrivent pour le
   * commerce qu'ils affichent. Un onglet caisse ouvert à côté relevait alors la
   * file de cet AUTRE commerce · ses commandes à emporter s'affichaient au
   * comptoir, encaissables et annulables (ticket #0142 : une commande de Pasta
   * Corner sur la caisse d'Amira Café). L'appairage, lui, ne change qu'en
   * rachetant un code (assets/pairing-commit.js), sur la caisse comme sur la
   * tablette cuisine. kiwiLiveMerchant ne reste qu'un repli pour un appairage
   * ancien qui n'aurait pas écrit son commerce. */
  function pairedMerchant() {
    try {
      var cp = window.KiwiCaissePairing;
      var pv = (cp && cp.pairedVenue && cp.pairedVenue())
        || JSON.parse(ls('kiwiPairedVenue') || 'null');
      if (pv && pv.merchant) return String(pv.merchant);
    } catch (_) {}
    return '';
  }

  function merchant() {
    var m = pairedMerchant() || ls('kiwiLiveMerchant') || '';
    if (!m) return '';
    /* `kiwiPaired` lu directement, et pas seulement via KiwiCaissePairing : la
     * tablette cuisine (kiwi-cuisine.html) ne charge PAS le module d'appairage
     * de la caisse — elle rachète son code toute seule et écrit les mêmes clés.
     * Passer par le module aurait rendu ce fichier inutilisable sur la seule
     * page pour laquelle il a été écrit. */
    return (ls('kiwiPaired') === '1' || paired()) ? m : '';
  }

  /* L'identifiant du bon, décidé PAR L'APPELANT et avant l'appel. C'est ce qui
   * rend le rejeu sûr : deux tentatives du même envoi portent le même
   * identifiant, donc la seconde est reconnue comme un renvoi et non comme une
   * deuxième commande. Forme imposée par le serveur : ord- puis 6 à 48
   * caractères parmi [a-z0-9-]. */
  var ALPHA = 'abcdefghijklmnopqrstuvwxyz0123456789';
  function newId() {
    var r = '';
    try {
      var b = new Uint8Array(8);
      crypto.getRandomValues(b);
      for (var i = 0; i < b.length; i++) r += ALPHA[b[i] % ALPHA.length];
    } catch (_) {
      for (var j = 0; j < 8; j++) r += ALPHA[Math.floor(Math.random() * ALPHA.length)];
    }
    return 'ord-' + Date.now().toString(36) + '-' + r;
  }

  /* ── La file de secours ─────────────────────────────────────────────────── */
  /* #0163 · a full localStorage made the fallback queue a silent bin: the
   * write threw, was swallowed, and the order existed nowhere. When the disk
   * refuses, the queue lives in memory for this page and says so. */
  var memQ = null;
  /* r21 · une file illisible n'est plus remplacée par [] sans trace : ses octets bruts sont mis
   * de côté (kiwi:kitchen-relay-corrupt:…) avant la prochaine écriture, annoncés, et exportables
   * comme la file des ventes (assets/queue-recovery.js). Les bons de plus de six heures suivent
   * le même chemin (kiwi:kitchen-relay-expired:…) : ils ne disparaissent plus, la caisse les
   * montre et attend un accusé. */
  var CORRUPT_PREFIX = 'kiwi:kitchen-relay-corrupt:', EXPIRED_PREFIX = 'kiwi:kitchen-relay-expired:';
  var keptCopies = {}, copyState = {}, heldCorrupt = null;
  function durable(id) { return copyState[id] === 'local' || copyState[id] === 'idb'; }
  function announce(id) {
    try { window.dispatchEvent(new CustomEvent('kiwi:kitchen-relay-evidence', { detail: { key: id, durable: durable(id), where: copyState[id] } })); } catch (_) {}
  }
  function indexEvidence(o, id, add) {
    return o.getMeta(IDB_IDX).then(function (idx) {
      idx = Array.isArray(idx) ? idx.filter(function (k) { return k !== id; }) : [];
      if (add) idx.push(id);
      return o.putMeta(IDB_IDX, idx);
    });
  }
  /* Une copie devenue durable libère ce qu'elle retenait : la file en mémoire
   * peut de nouveau aller sur le disque. */
  function release() {
    if (heldCorrupt && durable(heldCorrupt)) heldCorrupt = null;
    if (memQ && !heldCorrupt) writeQ(memQ);
  }
  function keepCopy(prefix, tag, raw) {
    if (!raw) return null;
    var sum = 0; for (var i = 0; i < raw.length; i++) sum = (sum * 31 + raw.charCodeAt(i)) | 0;
    var id = prefix + (sum >>> 0) + ':' + tag;
    if (keptCopies[id] !== undefined) return id;
    keptCopies[id] = raw;
    if (put(id, raw)) copyState[id] = 'local';
    else {
      var o = offline();
      copyState[id] = o ? 'pending' : 'memory';
      if (o) o.putMeta(IDB_EV + id, raw).then(function (ok) {
        return ok ? indexEvidence(o, id, true) : false;
      }).then(function (ok) { copyState[id] = ok ? 'idb' : 'memory'; }, function () { copyState[id] = 'memory'; })
        .then(function () { announce(id); release(); });
    }
    announce(id);
    return id;
  }
  function readQ() {
    if (memQ) return memQ.slice();
    var raw = ls(QKEY) || '';
    try { var q = JSON.parse(raw || '[]'); if (Array.isArray(q)) return q; heldCorrupt = keepCopy(CORRUPT_PREFIX, QKEY, raw); release(); return []; }
    catch (_) { heldCorrupt = keepCopy(CORRUPT_PREFIX, QKEY, raw); release(); return []; }
  }
  /* recoveryCopies() liste, recoveryCopies(key) lit, recoveryCopies(key, true) accuse réception et supprime. */
  function recoveryCopies(key, acknowledge) {
    var keys = Object.keys(keptCopies);
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = String(localStorage.key(i));
        if ((k.indexOf(CORRUPT_PREFIX) === 0 || k.indexOf(EXPIRED_PREFIX) === 0) && keys.indexOf(k) < 0) keys.push(k);
      }
    } catch (_) {}
    if (key === undefined) return keys.map(function (k) { var r = keptCopies[k] !== undefined ? keptCopies[k] : (ls(k) || ''); return { key: k, bytes: 2 * (k.length + r.length), durable: copyState[k] === undefined ? true : durable(k), where: copyState[k] || 'local' }; });
    if (keys.indexOf(key) < 0) return null;
    var raw2 = keptCopies[key] !== undefined ? keptCopies[key] : ls(key);
    if (acknowledge) {
      var o = copyState[key] === 'idb' || copyState[key] === 'pending' ? offline() : null;
      delete keptCopies[key]; delete copyState[key]; try { localStorage.removeItem(key); } catch (_) {}
      if (o) o.putMeta(IDB_EV + key, null).then(function () { return indexEvidence(o, key, false); }).catch(function () {});
    }
    return raw2;
  }
  function writeQ(q) {
    var rows = q.slice(-MAX_QUEUED);
    /* L'original illisible reste en place tant que sa copie n'est pas durable. */
    if (!heldCorrupt) {
      try { localStorage.setItem(QKEY, JSON.stringify(rows)); memQ = null; clearMirrorQ(); return true; }
      catch (_) {}
    }
    memQ = rows; mirrorQ(rows); return false;
  }
  function enqueue(body) {
    var q = readQ().filter(function (x) { return x && x.create && x.create.id !== body.create.id; });
    /* File pleine : writeQ gardait les 60 derniers, donc le plus ancien bon
       encore jamais parti en cuisine disparaissait sans un mot pendant que le
       nouveau se disait « en file ». On refuse le nouveau, à voix haute. */
    if (q.length >= MAX_QUEUED) { schedule(); return 'full'; }
    q.push({ merchant: body.merchant, create: body.create, at: Date.now() });
    var durable = writeQ(q);
    schedule();
    return durable;
  }
  function dequeue(id) {
    writeQ(readQ().filter(function (x) { return !(x && x.create && x.create.id === id); }));
  }
  function pending() { return readQ().length; }

  function schedule() {
    if (retryTimer) return;
    retryTimer = setInterval(function () {
      var q = readQ();
      if (!q.length) { clearInterval(retryTimer); retryTimer = null; return; }
      var now = Date.now();
      /* Un bon vieux de six heures ne repart plus : le service est fini, le plat a été fait à la
         voix ou pas du tout. Le renvoyer ferait sortir un tajine du matin au milieu du service du
         soir. Mais il ne disparaît pas en silence : il passe dans la liste « expirés » que la
         caisse montre, avec le bon tel qu'il était, jusqu'à ce que quelqu'un l'accuse. */
      var fresh = q.filter(function (x) { return x && (now - (x.at || 0)) < STALE_MS; });
      if (fresh.length !== q.length) {
        var gone = q.filter(function (x) { return !(x && (now - (x.at || 0)) < STALE_MS); });
        /* La file ne change que si la copie des bons expirés est durable ;
           sinon ils restent dans la file (sans repartir) jusqu'à ce qu'elle le soit. */
        var cid = keepCopy(EXPIRED_PREFIX, String((gone[0] && gone[0].at) || now), JSON.stringify(gone));
        if (durable(cid)) writeQ(fresh);
      }
      if (!fresh.length) return;
      post(fresh[0], true);
    }, RETRY_MS);
  }

  /* ── L'envoi ────────────────────────────────────────────────────────────── */
  /* A send that hangs is worse than one that fails: the caller waits, and the
   * order is neither delivered nor queued. Past this, it joins the retry queue
   * (the server is idempotent on the id, so a late first copy is harmless). */
  var SEND_TIMEOUT_MS = 12000;
  function post(body, isRetry) {
    var controller = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = controller ? setTimeout(function () { controller.abort(); }, SEND_TIMEOUT_MS) : null;
    function later(extra) {
      var queued = isRetry ? true : enqueue(body);
      var out = { ok: false, retryLater: true, queued: queued === true };
      if (queued === 'full') out.full = true;
      if (extra) for (var k in extra) out[k] = extra[k];
      return out;
    }
    return fetch('/api/order/queue', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ merchant: body.merchant, create: body.create }),
      cache: 'no-store',
      signal: controller ? controller.signal : undefined,
    }).then(function (r) {
      if (r.status === 404 || r.status === 405 || r.status === 503) {
        backendAbsent = true;
        return later({ offline: true });
      }
      /* Un refus de FOND (bon vide, identifiant malformé, trop de lignes) ne
         se répare pas en réessayant. Le garder en file ferait cogner la caisse
         contre le même mur toutes les quinze secondes jusqu'à la fermeture.
         #0163 · but an auth/tenant answer (401/403: a till check that failed
         on a busy database) or a refusal the server itself marks `retry: true`
         (stale-table-visit, table-operation-conflict) is NOT final: dropping
         it lost a Pasta Corner order after its paper ticket had printed. */
      if (r.status >= 400 && r.status < 500 && r.status !== 408 && r.status !== 429) {
        return r.json().catch(function () { return { ok: false }; }).then(function (j) {
          if (r.status === 401 || r.status === 403 || (j && j.retry === true)) {
            return later({ error: j && j.error, status: r.status });
          }
          dequeue(body.create.id);
          return j || { ok: false };
        });
      }
      if (!r.ok) return later();
      backendAbsent = false;
      /* r21 · le bon ne quitte la file qu'une fois la réponse LUE : un 2xx dont le corps est
       * illisible (coupure en plein milieu, portail captif qui répond 200) ne prouve pas que le plat
       * est arrivé. Il reste en file, marqué incertain ; le rejeu est sans risque, le serveur est
       * idempotent sur l'identifiant. */
      return r.json().then(function (j) { return j; }, function () { return null; }).then(function (j) {
        if (!j || typeof j !== 'object' || j.ok !== true) return later({ uncertain: true, status: r.status });
        dequeue(body.create.id);
        /* ── LE NUMÉRO QUI ARRIVAIT TROP TARD POUR ÊTRE DIT ─────────────────
         * Une reprise de file jetait la réponse du serveur. Le bon partait
         * donc bien en cuisine au retour du réseau, mais le NUMÉRO définitif
         * n'était annoncé à personne : la caisse gardait son compteur local,
         * le papier déjà sorti aussi, et la cuisine appelait un autre numéro.
         * Deux écrans, deux vérités, et un plat que personne ne réclame.
         * L'appelant direct lit la promesse ; la reprise, elle, n'a plus
         * d'appelant — d'où cet événement. */
        if (isRetry && j && j.ok && j.number != null) {
          try {
            window.dispatchEvent(new CustomEvent('kiwi:kitchen-relay-number', {
              detail: { id: body.create.id, number: j.number, session: j.session || '' },
            }));
          } catch (_) {}
        }
        return j;
      });
    }).catch(function () {
      return later({ offline: true });
    }).finally(function () { if (timer) clearTimeout(timer); });
  }

  /* Poser un bon. `ticket` = { id, mode, table, server, lines }.
   * Rend une promesse, mais l'appelant n'a AUCUNE raison de l'attendre : la
   * caisse doit rendre la main au serveur immédiatement — c'est la file de
   * secours, pas l'utilisateur, qui porte le réseau. */
  /* Une caisse réappairée en plein service (assets/till-tenant.js) : le bon
     de A partirait dans la cuisine de B, et la file de secours le
     rejouerait. Rien ne part, rien n'est mis en file. */
  function tenantLocked() {
    try { return !!(window.KiwiTillTenant && window.KiwiTillTenant.mismatch()); } catch (_) { return false; }
  }
  function send(ticket) {
    if (tenantLocked()) return Promise.resolve({ ok: false, skipped: true, reason: 'tenant-mismatch' });
    var m = merchant();
    if (!m || !ticket || !ticket.id) return Promise.resolve({ ok: false, skipped: true });
    var lines = (ticket.lines || []).filter(function (l) { return l && l.name; });
    /* Un plat en plus sur une commande à emporter déjà partie (_queue-more.js) :
     * `more` la nomme, `keep` dit ce qu'il reste des lignes d'un téléphone. */
    var keep = ticket.more && Array.isArray(ticket.keep) ? ticket.keep.slice(0, 60) : undefined;
    if (!lines.length && !keep) return Promise.resolve({ ok: false, skipped: true });
    var body = {
      merchant: m,
      create: {
        id: ticket.id,
        more: ticket.more || undefined,
        keep: keep,
        mode: ticket.mode === 'takeout' ? 'takeout' : 'table',
        table: ticket.table || '',
        server: ticket.server || '',
        lines: lines,
        /* Une commande Glovo / livraison maison saisie au comptoir : la tablette
         * cuisine affiche le logo et le numéro de la plateforme. */
        delivery: ticket.delivery && ticket.delivery.id ? { id: ticket.delivery.id, ref: ticket.delivery.ref || '', name: ticket.delivery.name || '', brand: ticket.delivery.brand || undefined } : undefined,
        /* Visites de cette table que la caisse a déjà encaissées : le serveur
         * les ferme avant d'y rattacher le bon (voir createTicket, queue.js). */
        settledSessions: Array.isArray(ticket.settledSessions) ? ticket.settledSessions.slice(0, 20) : undefined,
        /* « Envoyer la suite » et les plats retenus « à suivre » : l'écran
         * cuisine distant les affiche comme la caisse (voir cleanFollowing). */
        course: ticket.course === 'suite' ? 'suite' : undefined,
        following: Array.isArray(ticket.following) && ticket.following.length ? ticket.following.slice(0, 40) : undefined,
      },
    };
    /* La commande attend encore le réseau : le serveur ne la connaît pas, son
     * plat en plus attend derrière elle, dans l'ordre. */
    if (ticket.more && readQ().some(function (x) { return x && x.create && (x.create.id === ticket.more || x.create.more === ticket.more); })) {
      var queued = enqueue(body);
      return Promise.resolve({ ok: false, retryLater: true, queued: queued === true, full: queued === 'full' || undefined, offline: true });
    }
    return post(body, false);
  }
  function waiting(id) { return readQ().some(function (x) { return x && x.create && x.create.id === id; }); }

  /* ── Le passe ne doit jamais attendre une réponse qui ne vient pas ────────
   * Le relevé et les gestes de la cuisine n'avaient aucun délai. Une seule
   * requête restée pendue (wifi du sous-sol, portail captif, réseau natif qui
   * ignorait l'annulation) gardait le verrou du sondage de kiwi-cuisine.html :
   * plus aucun bon n'arrivait, et la pastille disait toujours « En ligne ».
   * Chaque appel part maintenant avec un délai réel ; au-delà, il est coupé
   * (AbortError) et compte comme un échec réseau, exactement comme un wifi
   * tombé. Le temps est remis à zéro seulement quand la RÉPONSE entière est
   * lue : un corps qui traîne est coupé lui aussi. */
  var KITCHEN_TIMEOUT_MS = 8000;
  function withTimeout(ms, run) {
    var controller = (typeof AbortController === 'function' && typeof setTimeout === 'function')
      ? new AbortController() : null;
    var timer = controller ? setTimeout(function () { controller.abort(); }, ms) : null;
    var work;
    try { work = Promise.resolve(run(controller ? controller.signal : undefined)); }
    catch (e) { work = Promise.reject(e); }
    return work.finally(function () { if (timer) clearTimeout(timer); });
  }

  /* Faire avancer un bon (prête, servie). Même route, même garde.
   * Trois réponses, que kiwi-cuisine.html traite différemment :
   *   · le JSON du serveur          le geste est arrivé ;
   *   · { ok:false, final:true }    le serveur a RÉPONDU et refuse (transition
   *                                 impossible, bon introuvable) : rejouer ne
   *                                 changera rien, le prochain relevé dira la
   *                                 vérité ;
   *   · null                        rien n'est arrivé (réseau, délai, 5xx,
   *                                 401/403 d'une caisse surchargée, 408/429,
   *                                 ou un refus que le serveur marque
   *                                 `retry: true`) : on garde le geste. */
  function bump(id, status, station) {
    var m = merchant();
    if (!m || !id) return Promise.resolve(null);
    return withTimeout(KITCHEN_TIMEOUT_MS, function (signal) {
      return fetch('/api/order/queue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ merchant: m, id: id, status: status, station: station || '' }),
        cache: 'no-store',
        signal: signal,
      }).then(function (r) {
        if (r.ok) return r.json();
        var retryable = r.status < 400 || r.status >= 500
          || r.status === 401 || r.status === 403 || r.status === 408 || r.status === 429;
        if (retryable) return null;
        return r.json().catch(function () { return null; }).then(function (j) {
          /* Seul un refus EXPLICITE de notre API est final. Une page HTML
             (route absente, portail captif) n'est pas une réponse du serveur. */
          if (!j || !j.error || j.retry === true) return null;
          return { ok: false, final: true, status: r.status, error: String(j.error) };
        });
      });
    }).catch(function () { return null; });
  }

  /* Relever la file. `role: 'kitchen'` dit au serveur de NE PAS compter ce
     sondage comme une preuve que le comptoir est allumé — voir queue.js. */
  function pull(since, role, cursor) {
    var m = merchant();
    if (!m) return Promise.resolve(null);
    var u = '/api/order/queue?merchant=' + encodeURIComponent(m) + '&since=' + (since || 0)
      + (role ? '&role=' + encodeURIComponent(role) : '')
      + (cursor ? '&cursor=' + encodeURIComponent(JSON.stringify(cursor)) : '');
    return withTimeout(KITCHEN_TIMEOUT_MS, function (signal) {
      return fetch(u, { headers: { Accept: 'application/json' }, cache: 'no-store', signal: signal })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (j) { learnClock(j); return j; });
    }).catch(function () { return null; });
  }

  /* L'horloge du serveur, apprise à chaque relevé. created_ts est l'heure du
   * SERVEUR : mesurer l'âge d'un bon (et la purge de 6 h) avec l'horloge de la
   * tablette, c'est se tromper de l'écart de cette horloge, et imprimer son
   * heure avec le fuseau de la tablette plutôt que celui du magasin.
   * now() = l'heure du serveur ; hm(ts) = HH:MM dans le fuseau du magasin.
   * Rien appris (hors ligne, ou avant le premier relevé) : l'horloge et le fuseau de la
   * tablette, lu avec la loi du Maroc, car une table de fuseaux ancienne affichait une
   * heure de trop puis se corrigeait sous les yeux de la brigade. */
  var clockOffset = 0, clockZone = '', deviceZone = '', hmFormats = {};
  try { if (globalThis.KiwiZoneLaw) deviceZone = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (_) {}
  function learnClock(j) {
    if (!j || j.ok === false) return;
    var sn = Number(j.serverNow);
    if (isFinite(sn) && sn > 1e12) clockOffset = sn - Date.now();
    if (typeof j.zone === 'string' && j.zone) clockZone = j.zone;
  }
  function serverNow() { return Date.now() + clockOffset; }
  function hm(ts) {
    var t = ts || serverNow(), zone = clockZone || deviceZone;
    if (zone) {
      try {
        var f = hmFormats[zone] || (hmFormats[zone] = new (globalThis.KiwiZoneLaw && globalThis.KiwiZoneLaw.DateTimeFormat || Intl.DateTimeFormat)('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }));
        return f.format(t);
      } catch (_) { clockZone = deviceZone = ''; }
    }
    var d = new Date(t);
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }

  /* Advance the caller's `since` only after the whole window arrived. A
   * 100-row partial response is not a completed poll; treating its `now` as
   * final silently lost every remaining order after a busy reconnect. */
  function pullAll(since, role) {
    var all = [];
    function page(cursor, count) {
      if (count > 100) return Promise.resolve(null); // fail visibly, never return a partial queue
      return pull(since, role, cursor).then(function (j) {
        if (!j || !j.ok || j.ordersAvailable === false) return j;
        all.push.apply(all, Array.isArray(j.orders) ? j.orders : []);
        if (j.nextCursor) return page(j.nextCursor, count + 1);
        j.orders = all;
        return j;
      });
    }
    return page(null, 0);
  }

  /* Le stock d'un plat annulé revient par un événement que le registre de
   * consommation écoute (assets/inventory-consumption.js) : le relais n'appelle
   * plus ce module directement. Même instant, même idempotence par id. */
  function reverseStock(entry) {
    try { window.dispatchEvent(new CustomEvent('kiwi:kitchen-void-reverse', { detail: entry })); } catch (_) {}
  }
  /* Annuler une ligne en cuisine (pré-cuisson immédiat ou alerte cuisson) */
  function voidLine(payload) {
    var m = merchant();
    if (!m || !payload || tenantLocked()) return Promise.resolve(null);
    return fetch('/api/order/queue', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ merchant: m, voidLine: payload }),
      cache: 'no-store',
    }).then(function (r) { return r.ok ? r.json() : null; })
      .then(function (res) {
        if (res && res.directVoid && !payload.isWaste && !res.isWaste) {
          reverseStock(res);
        }
        return res;
      })
      .catch(function () { return null; });
  }

  /* Acquitter une demande d'annulation (chef valide l'arrêt ou dit "déjà prêt") */
  function ackVoid(orderId, action, isWaste) {
    var m = merchant();
    if (!m || !orderId || tenantLocked()) return Promise.resolve(null);
    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, 12000);
    return fetch('/api/order/queue', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ merchant: m, ackVoid: { orderId: orderId, action: action || 'accept', isWaste: isWaste } }),
      signal: controller.signal,
      cache: 'no-store',
    }).then(function (r) { return r.ok ? r.json() : null; })
      .then(function (res) {
        if (res && res.action === 'accepted') {
          var entries = Array.isArray(res.voids) ? res.voids : [res];
          entries.forEach(function (entry) {
            if (entry.isWaste || isWaste) return;
            reverseStock(entry);
          });
        }
        return res;
      })
      .catch(function () { return null; })
      .finally(function () { clearTimeout(timer); });
  }

  // Le réseau revient : on vide la file sans attendre le prochain quart d'heure.
  window.addEventListener('online', function () {
    backendAbsent = false;
    var q = readQ();
    if (q.length) post(q[0], true);
  });
  if (readQ().length) schedule();
  /* Au démarrage : ce que la page précédente n'a pu garder qu'en IndexedDB. */
  function restoreFromOffline() {
    var o = offline(); if (!o) return Promise.resolve(false);
    return Promise.resolve(o.ready ? o.ready() : true).then(function () { return o.getMeta(IDB_Q); }).then(function (m) {
      var rows = m && Array.isArray(m.rows) ? m.rows : [];
      if (rows.length) {
        idbQ = true;
        var have = readQ(), ids = {};
        have.forEach(function (x) { if (x && x.create) ids[x.create.id] = 1; });
        var merged = have.concat(rows.filter(function (x) { return x && x.create && !ids[x.create.id]; }));
        writeQ(merged);
        if (merged.length) schedule();
      }
      return o.getMeta(IDB_IDX);
    }).then(function (idx) {
      return Promise.all((Array.isArray(idx) ? idx : []).map(function (id) {
        if (keptCopies[id] !== undefined) return null;
        return o.getMeta(IDB_EV + id).then(function (raw) {
          if (raw && keptCopies[id] === undefined) { keptCopies[id] = raw; copyState[id] = 'idb'; announce(id); }
        });
      }));
    }).then(function () { return true; }, function () { return false; });
  }
  var restored = restoreFromOffline();

  window.KiwiKitchenRelay = {
    restored: function () { return restored; },
    queueDurability: function () { return memQ ? (idbQ ? 'idb' : 'memory') : 'local'; },
    merchant: merchant,
    newId: newId,
    send: send,
    bump: bump,
    pull: pull,
    pullAll: pullAll,
    now: serverNow,
    hm: hm,
    pending: pending,
    waiting: waiting,
    timeoutMs: KITCHEN_TIMEOUT_MS,
    voidLine: voidLine,
    ackVoid: ackVoid,
    reachable: function () { return !backendAbsent; },
    recoveryCopies: recoveryCopies,
    expired: function () { return recoveryCopies().filter(function (c) { return c.key.indexOf(EXPIRED_PREFIX) === 0; }).length; },
  };
})();
