/* ═══════════════════════════════════════════════════════════════════════════
 * Kiwi · FILE D'IMPRESSION CUISINE
 * ---------------------------------------------------------------------------
 * A kitchen ticket is not a toast and not a best-effort side effect. It is an
 * operational job: it must print once, survive a refresh, retry a temporarily
 * unavailable bridge, and never come out twice because the order poll returned
 * the same row again.
 *
 * The shared order queue remains the source of truth. One explicitly selected
 * caisse can become the restaurant's PRINT HUB and print accepted orders that
 * were entered on another till, the server app or OrderPro. Local orders keep
 * printing on the till that created them for backwards compatibility. Selecting
 * a single hub is deliberate: browser storage cannot arbitrate two physical
 * printers, so silently enabling every till would manufacture duplicates.
 * ═══════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  var HUB_KEY = 'kiwiKitchenPrintHubV1';
  var QUEUE_PREFIX = 'kiwiKitchenPrintQueueV1:';
  var DONE_PREFIX = 'kiwiKitchenPrintDoneV1:';
  var REPRINT_PREFIX = 'kiwiReceiptReprintsV1:';
  var RECOVER_PREFIX = 'kiwiKitchenPrintRecoverV1:';
  var LABEL_PREFIX = 'kiwiKitchenPrintLabelsV1:';
  var SEEN_PREFIX = 'kiwiKitchenPrintUnprintedV1:';
  var MAX_JOBS = 120;
  var MAX_DONE = 500;
  var MAX_RECOVER = 240;   // two full queues of evicted tickets; past that, the loss is announced
  var MAX_AGE = 30 * 60 * 1000;
  var RETRY_MS = 1200;
  var RETRY_MAX_MS = 15000;
  /* Le pont a douze secondes pour rendre son verdict (printer-bridge.js ·
     watchRelayJob). Au-delà on ne sait plus, et « on ne sait pas » n'est ni
     « imprimé » ni « à réimprimer » : voir relayVerdict. */
  var RELAY_VERDICT_MS = 20000;
  var HUB_LEASE_MS = 45000;
  var HUB_RENEW_MS = 15000;
  var RESUME_WAIT_MS = 4000;
  var resuming = null;
  var MAX_RECORDS = 120;
  var running = false;
  /* Browse, 25 nov. 2026 : de 13:03 à la fin du service, aucun bon ni reçu de
     la file n'est parti, alors que les tickets test et la réimpression directe
     sortaient. Un appel d'impression qui ne rend jamais la main laisse
     `running` à vrai, et la file entière attend derrière lui sans un mot. Au
     bout de STUCK_MS, l'appel est abandonné et son bon repart en file : le
     relais le dédoublonne par sa clé (clientRef « kq.<id> »), donc une
     relance ne fait pas deux bons. Une réponse tardive est encore lue. */
  var STUCK_MS = 45000;
  var runningSince = 0, runningJob = null, runGen = 0;
  var timer = null;
  var lastSuccess = null;
  var lastError = '';
  var records = [];
  var nativeWriteTimer = null;

  /* Pasta Corner, 9 déc. 2026 : stockage du navigateur plein, le reçu d'une
     vente encaissée n'a pas été mis en file, donc pas imprimé (le bon cuisine,
     plus petit, passait encore). Imprimer ne doit pas dépendre de la place
     disque : une écriture refusée garde la file EN MÉMOIRE pour cette page, le
     ticket part, et seule la reprise après rechargement est perdue. Une
     écriture qui réussit plus tard reprend la main sur la copie mémoire. */
  var memOnly = {};
  function get(k) {
    if (Object.prototype.hasOwnProperty.call(memOnly, k)) return memOnly[k];
    try { return localStorage.getItem(k); } catch (_) { return null; }
  }
  function put(k, v) { try { localStorage.setItem(k, v); delete memOnly[k]; return true; } catch (_) { return false; } }
  /* Une file illisible n'est plus remplacée par le repli sans trace : ses octets bruts sont mis de côté
     (kiwi:kitchen-print-corrupt:…) avant la prochaine écriture, annoncés, et exportables comme la file des ventes. */
  var CORRUPT_PREFIX = 'kiwi:kitchen-print-corrupt:', corruptMemory = {};
  function quarantine(k, raw) {
    if (!raw) return;
    var sum = 0; for (var i = 0; i < raw.length; i++) sum = (sum * 31 + raw.charCodeAt(i)) | 0;
    var id = CORRUPT_PREFIX + (sum >>> 0) + ':' + k;
    if (corruptMemory[id] !== undefined) return;
    corruptMemory[id] = raw; put(id, raw);
    try { window.dispatchEvent(new CustomEvent('kiwi:kitchen-print-corrupt', { detail: { key: id } })); } catch (_) {}
  }
  function json(k, fallback) {
    var raw = get(k) || '';
    try { var value = JSON.parse(raw || 'null'); return value == null ? fallback : value; }
    catch (_) { quarantine(k, raw); return fallback; }
  }
  /* recoveryCopies() liste, recoveryCopies(key) lit, recoveryCopies(key, true) accuse réception et supprime. */
  function recoveryCopies(key, acknowledge) {
    var keys = Object.keys(corruptMemory);
    try { for (var i = 0; i < localStorage.length; i++) { var k = String(localStorage.key(i)); if (k.indexOf(CORRUPT_PREFIX) === 0 && keys.indexOf(k) < 0) keys.push(k); } } catch (_) {}
    if (key === undefined) return keys.map(function (k) { var raw = corruptMemory[k] !== undefined ? corruptMemory[k] : (get(k) || ''); return { key: k, bytes: 2 * (k.length + raw.length) }; });
    if (keys.indexOf(key) < 0) return null;
    var raw = corruptMemory[key] !== undefined ? corruptMemory[key] : get(key);
    if (acknowledge) { delete corruptMemory[key]; try { localStorage.removeItem(key); } catch (_) {} }
    return raw;
  }
  function safeReason(value) { return String(value || '').toLowerCase().replace(/[^a-z0-9:_-]/g, '-').slice(0, 80); }
  function record(state, job, detail) {
    records.push({ at: Date.now(), state: safeReason(state), id: cleanId(job && job.id), type: safeReason(job && job.type || 'kitchen'), error: safeReason(detail && detail.error), via: safeReason(detail && detail.via) });
    records = records.slice(-MAX_RECORDS);
    persistNative();
  }
  function merchant() {
    try {
      if (window.KiwiKitchenRelay && KiwiKitchenRelay.merchant) return KiwiKitchenRelay.merchant() || '';
      return get('kiwiPaired') === '1' ? (get('kiwiLiveMerchant') || '') : '';
    } catch (_) { return ''; }
  }
  function qKey() { return QUEUE_PREFIX + (merchant() || 'unpaired'); }
  function dKey() { return DONE_PREFIX + (merchant() || 'unpaired'); }
  function rKey() { return REPRINT_PREFIX + (merchant() || 'unpaired'); }
  function rkKey() { return RECOVER_PREFIX + (merchant() || 'unpaired'); }
  function hubConfig() { return json(HUB_KEY, {}) || {}; }
  function deviceId() {
    try {
      if (window.KiwiNative && window.KiwiNative.deviceId) return String(window.KiwiNative.deviceId);
      var key = 'kiwi:caisse:terminal-id:v1', value = get(key);
      if (value) return value;
      value = 'web_' + Math.random().toString(36).slice(2) + Date.now().toString(36);
      put(key, value); return value;
    } catch (_) { return 'unknown-device'; }
  }
  /* ── LE BAIL EXCLUSIF L'ÉTAIT DANS CHAQUE NAVIGATEUR, PAS ENTRE EUX ─────
   * Le bail ci-dessus vit dans le localStorage de CET appareil, et celui d'un
   * iPad ne sait rien de celui de la caisse d'à côté : deux tills pouvaient
   * donc chacune se croire LE hub et sortir deux fois le même bon en cuisine.
   * L'arbitrage réel se fait maintenant côté serveur (functions/api/print/
   * _hub-lease.js, écriture conditionnelle sur store_docs). Ce qu'on garde ici
   * est la réponse du serveur, et elle ne sert qu'à DIRE NON : tant qu'on n'a
   * rien appris, la caisse continue de fonctionner comme avant — un commerce
   * hors ligne avec une seule caisse doit imprimer ses tickets. */
  var HUB_FEATURE = 'printhub';
  var remote = { checkedAt: 0, holder: null, rev: 0, pending: null };
  function remoteDenies() {
    var h = remote.holder;
    return !!(h && h.deviceId && h.deviceId !== deviceId() && Number(h.expiresAt || 0) > Date.now());
  }
  function chosenHere() {
    var c = hubConfig(), m = merchant();
    return !!(m && c.enabled === true && c.merchant === m && c.deviceId === deviceId());
  }
  /* ── UNE TABLETTE QUI DORT N'A PAS DÉMISSIONNÉ ─────────────────────────
   * Browse, 2026-10-05 : le comptoir était le hub à 11 h 04, ne l'était plus à
   * 11 h 09, de nouveau à 11 h 44 (réactivé à la main), puis plus du tout dès
   * 12 h 08, alors que la caisse servait encore à 16 h. Les bons du téléphone
   * serveur n'avaient plus aucun appareil pour les imprimer. Cause : le bail
   * local expirait pendant qu'Android gelait l'onglet (écran éteint, appli du
   * pont au premier plan), et `renewHub` ne renouvelait qu'un bail VIVANT. Une
   * pause de 45 s éteignait donc le hub pour toujours, sans un mot.
   * Le choix « cette caisse imprime » est celui de l'opérateur ; seul le
   * serveur peut le contredire (une autre caisse a pris la main entre-temps).
   * Un bail échu ici est donc repris, et redemandé au serveur. */
  function resumeHub() {
    var c = hubConfig(), now = Date.now();
    if (!c.activatedAt) c.activatedAt = Number(c.updatedAt || 0) || now;
    c.updatedAt = now; c.expiresAt = now + HUB_LEASE_MS;
    put(HUB_KEY, JSON.stringify(c)); persistNative();
    record('hub-resumed', null);
    /* Les bons distants attendent la réponse du serveur, mais jamais plus de
       quatre secondes : un réseau muet ne doit pas bloquer la cuisine. */
    var settle = function () { resuming = null; };
    var cap = new Promise(function (resolve) { setTimeout(resolve, RESUME_WAIT_MS); });
    resuming = Promise.race([claimRemote(true), cap]).then(settle, settle);
  }
  function isHub() {
    if (remoteDenies() || !chosenHere()) return false;
    if (Number(hubConfig().expiresAt || 0) <= Date.now()
        && (!(window.KiwiPoll && window.KiwiPoll.mode() !== 'live') && !document.hidden || readQueue().length)) resumeHub();
    return !remoteDenies();
  }
  function hubQS() { var m = merchant(); return '?feature=' + HUB_FEATURE + (m ? '&merchant=' + encodeURIComponent(m) : ''); }
  function claimRemote(enabled) {
    if (remote.pending) return remote.pending;
    var m = merchant();
    if (!m || m === 'unpaired') return Promise.resolve({ arbitrated: false });
    try { if (typeof fetch !== 'function') return Promise.resolve({ arbitrated: false }); } catch (_) { return Promise.resolve({ arbitrated: false }); }
    var via = enabled ? printPath() : '';
    remote.pending = import('./request-deadline.mjs').then(function (net) { return net.deadlineFetch('/api/store' + hubQS(), { credentials: 'same-origin' }); })
      .then(function (r) { return r.json().catch(function () { return null; }); })
      .then(function (read) {
        var rev = Number(read && read.rev) || 0;
        remote.rev = rev;
        return Promise.all([import('./request-deadline.mjs'), via]).then(function (ready) { return ready[0].deadlineFetch('/api/store', {
          method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            feature: HUB_FEATURE, merchant: m, baseRev: rev,
            data: { hub: enabled ? { deviceId: deviceId(), name: deviceName(), via: ready[1] || undefined } : null },
          }),
        }); }).then(function (r) {
          return r.json().catch(function () { return null; }).then(function (j) { return { status: r.status, j: j }; });
        });
      })
      .then(function (res) {
        remote.checkedAt = Date.now();
        var j = res.j;
        if (j && j.ok) {
          remote.holder = enabled ? { deviceId: deviceId(), expiresAt: Date.now() + HUB_LEASE_MS } : null;
          return { arbitrated: true, granted: !!enabled };
        }
        if (j && (j.error === 'print-hub-taken' || j.error === 'print-hub-held')) {
          remote.holder = j.holder || null;
          return { arbitrated: true, granted: false, holder: j.holder || null, why: j.why || '' };
        }
        /* `stale` : une autre caisse a écrit entre notre lecture et notre
           écriture. C'est précisément la course qu'on cherchait à fermer — on
           ne réessaie pas en boucle, on relira au prochain renouvellement. */
        if (j && j.error === 'stale') { remote.holder = null; return { arbitrated: true, granted: false }; }
        /* Serveur muet, migration pas passée, hors ligne : on n'arbitre pas, et
           surtout on ne bloque pas. Mieux vaut un doublon possible dans un
           commerce à deux caisses qu'aucun ticket dans tous les autres. */
        remote.holder = null;
        return { arbitrated: false };
      })
      .catch(function () { remote.holder = null; return { arbitrated: false }; })
      .finally(function () { remote.pending = null; });
    return remote.pending;
  }
  /* Le serveur ne confie pas les commandes à une caisse qui n'a que le pont pour imprimer quand aucun
     pont ne répond (functions/api/print/_hub-lease.js) : on lui dit donc par où passe le papier. */
  function printPath() { try { return Promise.resolve(window.KiwiPrinter.ping.path()).catch(function () { return ''; }); } catch (_) { return Promise.resolve(''); } }
  function deviceName() {
    try { return String((window.KiwiNative && window.KiwiNative.deviceName) || document.title || '').slice(0, 60); } catch (_) { return ''; }
  }
  function setHub(enabled) {
    var m = merchant(), now = Date.now(), current = hubConfig(), id = deviceId();
    if (enabled && current.enabled && current.merchant === m && current.deviceId !== id && Number(current.expiresAt || 0) > now) return false;
    var takeover = !!(enabled && current.deviceId && current.deviceId !== id && Number(current.expiresAt || 0) <= now);
    put(HUB_KEY, JSON.stringify({ enabled: !!enabled, merchant: m, deviceId: id, updatedAt: now, activatedAt: enabled ? now : 0, expiresAt: enabled ? now + HUB_LEASE_MS : 0 }));
    persistNative();
    if (takeover) try { if (window.KiwiCaisseToast) window.KiwiCaisseToast('Cette caisse imprime maintenant', 4200, 'success'); } catch (_) {}
    /* L'arbitrage réel est distant et asynchrone : on rend la main tout de
       suite (l'interface doit répondre), et si le serveur désigne une AUTRE
       caisse, on se retire en le disant — c'est le seul moment où l'opérateur
       peut encore comprendre pourquoi l'imprimante ne le suit pas. */
    claimRemote(!!enabled).then(function (r) {
      if (!r.arbitrated || r.granted !== false || !enabled) { emit(); return; }
      var c2 = hubConfig();
      put(HUB_KEY, JSON.stringify({ enabled: false, merchant: c2.merchant, deviceId: c2.deviceId, updatedAt: Date.now(), expiresAt: 0 }));
      record('hub-refused', null, { error: 'print-hub-taken' });
      try {
        if (r.why === 'no-bridge') window.KiwiCaisseToast(
          'Cette caisse ne peut pas imprimer les commandes', 9000, 'warn',
          'Aucun pont d’impression ne répond. Vérifiez la tablette du pont, puis réessayez.'
        );
        else if (window.KiwiCaisseToast) window.KiwiCaisseToast(
          'Une autre caisse imprime déjà', 5200, 'warn',
          (r.holder && r.holder.name ? r.holder.name : 'Un autre appareil') + ' tient l’impression : désactivez-la là-bas d’abord.'
        );
      } catch (_) {}
      emit();
    });
    emit();
    if (enabled) flush();
    return isHub();
  }
  function renewHub() {
    if ((document.hidden || (window.KiwiPoll && window.KiwiPoll.mode() !== 'live')) && !readQueue().length) return;
    if (!isHub()) return;
    var c = hubConfig();
    if (!c.activatedAt) c.activatedAt = Number(c.updatedAt || 0) || Date.now();
    c.updatedAt = Date.now(); c.expiresAt = c.updatedAt + HUB_LEASE_MS;
    put(HUB_KEY, JSON.stringify(c)); persistNative();
    /* Renouveler, c'est aussi redemander : une caisse rallumée pendant le
       service doit apprendre qu'elle n'est plus le hub, sans attendre qu'un
       humain rouvre le panneau. */
    claimRemote(true);
  }
  function readQueue() {
    var q = json(qKey(), []);
    if (!Array.isArray(q)) q = [];
    var now = Date.now();
    var kept = q.filter(function (job) {
      return job && job.id && job.payload && now - Number(job.createdAt || 0) < MAX_AGE;
    });
    var fresh = kept.slice(-MAX_JOBS);
    if (fresh.length !== q.length) {
      /* Une demi-heure sans imprimante, ou plus de cent vingt bons en attente,
         et la file se purgeait SANS UN MOT : le bon le plus ancien disparaissait
         pendant que la caisse affichait toujours « en attente ». La purge reste
         nécessaire — un stockage n'est pas infini — mais elle se journalise, et
         elle prévient, parce que ce qui part ici est un plat qui ne sortira pas.
         Le texte complet du bon évincé entre aussi dans la liste de récupération :
         l'historique ne se contente plus d'un diagnostic, il garde le papier. */
      var drops = [];
      q.forEach(function (job) {
        if (fresh.indexOf(job) >= 0) return;
        if (!job || !job.id || !job.payload) return;
        /* Déposé sur le relais : le serveur garde ce papier 24 h et dit lui-même s'il n'est pas sorti. Le
           déclarer perdu ici faisait réimprimer, une demi-heure après, un bon déjà servi (24 déc. 2026). */
        if (job.relayId || job.doubtId) { record('left-to-server', job); return; }
        if (printerless(job)) { record('no-printer', job); return; }
        var state = kept.indexOf(job) >= 0 ? 'dropped-overflow' : 'dropped-expired';
        record(state, job);
        drops.push({ job: job, state: state });
      });
      if (drops.length) bookRecoveries(drops);
      lastError = kept.length < q.length ? 'ticket-expired' : 'queue-overflow';
      if (drops.length) warnDropped(lastError, drops.map(function (d) { return d.job; }));
      writeQueue(fresh);
    }
    return fresh;
  }
  /* ── CE QUI TOMBE DE LA FILE RETOMBE DANS LA LISTE DE RÉCUPÉRATION ─────
   * La purge ne disait qu'une chose : quel bon est parti, et pourquoi. Un
   * patron prévenu n'avait pourtant aucun moyen de le reprendre : la commande
   * n'était que dans le localStorage de CET appareil, le serveur n'en sait
   * rien. La liste de récupération garde donc le PAYLOAD ENTIER de chaque bon
   * évincé, sous une clé à part, avec sa propre borne (240, indépendante des
   * 120 de la file : une purge peut évincer d'un coup les deux tiers d'une
   * file). Un geste « Réimprimer » renvoie le bon dans la FILE DURABLE, sous
   * une identité neuve : registre `done` intact, doublon impossible, et le
   * même chemin réseau, relais et pont que l'original. L'entrée n'est retirée
   * de la liste que si la file a réellement ACCEPTÉ le bon : refusé (file
   * pleine), il reste reprisable. */
  function readRecover() {
    var r = json(rkKey(), []);
    if (!Array.isArray(r)) return [];
    return r.filter(function (x) { return x && x.id && x.payload && (x.type === 'receipt' || x.type === 'kitchen'); });
  }
  function bookRecoveries(drops) {
    var r = readRecover();
    drops.forEach(function (drop) {
      var job = drop.job;
      r = r.filter(function (x) { return x && x.id !== job.id; });
      r.push({
        id: job.id,
        type: job.type === 'receipt' ? 'receipt' : 'kitchen',
        payload: job.payload,
        station: job.station || (job.payload && job.payload.station) || '',
        createdAt: Number(job.createdAt || 0) || Date.now(),
        at: Date.now(),
        reason: safeReason(drop.state)
      });
    });
    var lost = r.length > MAX_RECOVER ? r.slice(0, r.length - MAX_RECOVER) : [];
    var body = JSON.stringify(r.slice(-MAX_RECOVER));
    var written = put(rkKey(), body);
    if (!written) { trimDone(50); written = put(rkKey(), body); }
    // Never silently: an older ticket leaving the reprint list is logged and announced.
    if (lost.length) {
      lost.forEach(function (x) { record('dropped-from-recovery', { id: x.id, type: x.type }); });
      try { if (window.KiwiCaisseToast) window.KiwiCaisseToast(tr('Bons trop anciens pour être réimprimés'), 12000, 'warn', tr('La liste de reprise est pleine. Ces bons restent dans l’historique des impressions.') + ' · ' + lost.length); } catch (_) {}
    }
    return written;
  }
  function reprintDropped(id) {
    var entries = readRecover();
    if (!entries.length) return null;
    var entry = null;
    if (id) {
      for (var i = 0; i < entries.length; i++) {
        if (entries[i] && entries[i].id === String(id)) { entry = entries[i]; break; }
      }
    } else {
      entry = entries[entries.length - 1];
    }
    if (!entry) return null;
    /* `force: true` donne au bon repris une identité fraîche : le registre
       anti-doublon protège le chemin automatique, pas ce geste humain. Le
       contenu du papier vit dans le payload ; la date du travail, elle,
       repart de maintenant, sinon la péremption de trente minutes effacerait
       de la file le bon qu'on vient tout juste de reprendre (et le temps du
       ticket affiché reste celui du payload, d'origine). */
    var reply = enqueue([{
      id: entry.id,
      type: entry.type,
      payload: entry.payload,
      station: entry.station,
      createdAt: Date.now(),
    }], { force: true });
    if (reply && reply.accepted) {
      var rest = entries.filter(function (x) { return x !== entry; });
      var body = JSON.stringify(rest.slice(-MAX_RECOVER));
      if (!put(rkKey(), body)) { trimDone(50); put(rkKey(), body); }
      record('recovered-reprint', { id: entry.id, type: entry.type }, { via: 'recovery' });
      emit();
    }
    return reply;
  }
  /* ── UNE ÉCRITURE QUI ÉCHOUE N'EST PAS UNE ÉCRITURE ───────────────────
   * `put` avale l'exception et rend `false` ; personne ne lisait ce `false`.
   * Un stockage saturé (navigateur plein, mode privé, quota atteint) donnait
   * donc exactement le scénario qu'on redoute en service : la caisse annonce
   * « ticket en file », rien n'est écrit, et le bon disparaît au rechargement.
   * On fait d'abord de la place là où c'est sans risque — le registre `done`
   * est un anti-doublon, pas une donnée comptable, et ses entrées anciennes ne
   * protègent plus rien — puis on réessaie. Si ça échoue encore, on le DIT. */
  function trimDone(keep) {
    var d = readDone();
    if (d.length <= keep) return false;
    return put(dKey(), JSON.stringify(d.slice(-keep)));
  }
  var lastFullWarnAt = 0;
  function storageFull(where) {
    lastError = 'storage-full';
    record('storage-write-failed', null, { error: where });
    try { window.dispatchEvent(new CustomEvent('kiwi:kitchen-print-storage-full', { detail: { where: where } })); } catch (_) {}
    /* Une fois par minute : en service, chaque ticket redirait la même chose. */
    if (Date.now() - lastFullWarnAt < 60000) return;
    lastFullWarnAt = Date.now();
    try {
      if (window.KiwiCaisseToast) window.KiwiCaisseToast(
        'Mémoire de l’appareil saturée', 6000, 'warn',
        'Le ticket s’imprime, mais ne survivrait pas à un rechargement de la page.'
      );
    } catch (_) {}
  }
  function writeQueue(q) {
    var body = JSON.stringify((q || []).slice(-MAX_JOBS));
    var written = put(qKey(), body);
    if (!written) { trimDone(50); written = put(qKey(), body); }
    if (!written) { memOnly[qKey()] = body; storageFull('queue'); }
    persistNative();
    return written;
  }
  function readDone() {
    var d = json(dKey(), []);
    return Array.isArray(d) ? d : [];
  }
  function markDone(id) {
    var d = readDone().filter(function (x) { return x && x.id !== id; });
    d.push({ id: id, at: Date.now() });
    var doneBody = JSON.stringify(d.slice(-MAX_DONE));
    if (!put(dKey(), doneBody)) {
      memOnly[dKey()] = doneBody;
      /* Le registre `done` est ce qui empêche un rechargement de rejouer un bon
         déjà sorti. Ne pas pouvoir l'écrire est donc un risque de DOUBLON, pas
         une perte : on le nomme, et le comptoir sait quoi surveiller. */
      storageFull('done-ledger');
    }
    persistNative();
  }
  function alreadyDone(id) { return readDone().some(function (x) { return x && x.id === id; }); }
  function cleanId(value) { return String(value || '').replace(/[^a-zA-Z0-9:_-]/g, '-').slice(0, 140); }
  function printerReady() {
    try {
      var p = window.KiwiPrinter;
      if (!p || !p.printKitchen) return false;
      if (p.hasStationBindings && p.hasStationBindings()) return true;
      return !!(p.isConnected ? p.isConnected() : (p.isConfigured && p.isConfigured()));
    } catch (_) { return false; }
  }
  /* Un restaurant qui travaille à l'écran cuisine n'a pas d'imprimante : rien à réclamer sur une caisse
     qui n'en a jamais eu. Celle qui a déjà imprimé, elle, a perdu la sienne. */
  function printerless(x) { return /^(printer-)?not-configured$/.test(x.lastError || '') && !readDone().length; }
  /* Deux essais ratés de suite, donc pas un simple hoquet : le papier attend l'imprimante. */
  function isWaiting(x) { return !x.uncertain && !x.relayId && Number(x.attempts) > 1 && !printerless(x); }
  function status() {
    var q = readQueue();
    return {
      hub: isHub(), pending: q.length, printerReady: printerReady(), running: running,
      pendingReceipts: q.filter(function (job) { return job.type === 'receipt'; }).length,
      /* Ni imprimés ni réessayables tout seuls · ils attendent un humain. */
      uncertain: q.filter(function (job) { return !!job.uncertain; }).length,
      awaitingRelay: q.filter(function (job) { return !!job.relayId && !job.uncertain; }).length,
      waiting: q.filter(isWaiting).length,
      leaseExpiresAt: Number(hubConfig().expiresAt || 0),
      recoverable: readRecover().length,
      lastSuccess: lastSuccess, lastError: lastError || (q[0] && q[0].lastError) || '',
    };
  }
  function emit() {
    var s = status();
    try { window.dispatchEvent(new CustomEvent('kiwi:kitchen-print-status', { detail: s })); } catch (_) {}
    var badge = document.getElementById('kitchen-print-count');
    if (badge) {
      /* A word, not a lone dot: the state has to read without a legend. */
      badge.textContent = s.pending ? String(s.pending) : (s.hub && s.printerReady ? 'Prête' : 'Inactif');
      badge.classList.toggle('is-state', !s.pending);
      badge.setAttribute('aria-label', s.pending ? s.pending + ' ticket(s) en attente' : (s.hub ? 'Impression automatique prête' : 'Hub non activé'));
    }
  }
  /* « Imprimer » sur le téléphone serveur (assets/caisse/offline.js) : seul le
     hub sort l'addition, les autres caisses préviennent le caissier. */
  window.addEventListener('kiwi:bill-print-request', function (e) {
    var r = e && e.detail;
    if (!r || r.handled) return;
    r.handled = true;
    try { (isHub() ? r.print : r.notify)(); } catch (_) {}
  });
  /* Une commande du téléphone serveur (ou d'OrderPro) arrive et AUCUNE caisse
     n'est hub d'impression : elle n'existait jusqu'ici que sur l'écran, jamais
     sur papier, sans un mot. On le dit au caissier, avec le geste qui répare.
     Seulement pour une commande récente, et pas plus d'une fois par 5 minutes.
     Quand cette caisse a une imprimante, le geste est là : « Imprimer ici » la
     prend comme poste d'impression et sort les bons restés en plan (24 déc. 2026,
     il fallait trouver la case dans le panneau de l'imprimante). */
  var lastNoHubWarnAt = 0, strays = [];
  function jobTime(plan) { return (Array.isArray(plan) ? plan : []).reduce(function (t, x) { return Math.min(t, Number(x && x.createdAt) || t); }, Date.now()); }
  function printStraysHere() {
    var held = strays.splice(0), first = held.reduce(function (t, x) { return Math.min(t, jobTime(x.plan)); }, Date.now());
    if (!setHub(true)) return;
    var c = hubConfig(); c.activatedAt = first; put(HUB_KEY, JSON.stringify(c)); persistNative();   /* les bons en attente datent d'avant l'activation */
    held.forEach(function (x) { enqueue(x.plan, x.options); });
    try { if (window.KiwiCaisseToast) window.KiwiCaisseToast('Cette caisse imprime maintenant', 4200, 'success'); } catch (_) {}
  }
  function warnNoHub(plan, options) {
    var now = Date.now(), at = jobTime(plan);
    if (now - at > 10 * 60 * 1000) return;
    var held = remote.holder && remote.holder.deviceId && Number(remote.holder.expiresAt || 0) > now;
    if (held && !remote.holder.asleep) return;
    if (!held) strays = strays.filter(function (x) { return now - jobTime(x.plan) < 10 * 60 * 1000; }).concat({ plan: plan, options: options }).slice(-20);
    if (now - lastNoHubWarnAt < 5 * 60 * 1000) return;
    lastNoHubWarnAt = now;
    /* En veille, l'appareil sortira ses bons lui-même au réveil : « Imprimer ici » les sortirait deux fois. */
    if (!held && printerReady() && mountRecoveryToast(tr('Commande serveur non imprimée'), tr('Aucune caisse n’imprime les commandes des serveurs.'), function () { return actionButton('Imprimer ici', printStraysHere); }, 30000)) return;
    try {
      if (window.KiwiCaisseToast) window.KiwiCaisseToast(
        'Commande serveur non imprimée', 9000, 'warn',
        held ? 'L’appareil qui imprime les commandes est en veille. Rouvrez Kiwi dessus : elle sortira toute seule.'
          : 'Aucune caisse n’imprime les commandes des serveurs. Imprimante › « Faire de ce poste le hub d’impression ».'
      );
    } catch (_) {}
  }
  function tr(value) {
    try {
      var lang = window.KiwiCaisseLang;
      if (lang && typeof lang.tr === 'function') return String(lang.tr(value));
    } catch (_) {}
    return value;
  }
  /* ── L'AVEU DU BON DROPPÉ CHANGE DE MAIN ──────────────────────────────
   * La purge se disait avec le message des simples file d'attente :
   * « le ticket reste dans la file », alors que le bon venait d'en SORTIR.
   * Ce qui part a désormais son propre avertissement, avec le geste qui
   * répare : un bouton « Réimprimer » posé sur le même empilement que les
   * toasts de la caisse. Là où la pile n'existe pas (signal, écran nu), le
   * toast registre reste la voix de repli, comme avant. */
  function warnDropped(lastError, jobs) {
    var ids = jobs.map(function (j) { return String(j.id); }), receipts = jobs.every(function (j) { return j.type === 'receipt'; });
    var title = tr(receipts ? 'Reçu non imprimé' : 'Bon de cuisine non imprimé');
    var desc = tr('L’imprimante n’a rien sorti. Vérifiez-la, puis réimprimez d’un geste.');
    try { window.dispatchEvent(new CustomEvent('kiwi:kitchen-print-recovery', { detail: { recoverable: readRecover().length, reason: safeReason(lastError) } })); } catch (_) {}
    if (mountRecoveryToast(title, desc, function () { return buildRecoveryButton(ids); })) return;
    try {
      if (window.KiwiCaisseToast) window.KiwiCaisseToast(title, 9000, 'warn', desc);
    } catch (_) {}
  }
  function mountRecoveryToast(head, desc, makeButton, ms) {
    try {
      var stack = document.getElementById('toast-stack');
      if (!stack || typeof document.createElement !== 'function') return false;
      if (typeof stack.querySelector !== 'function' || stack.querySelector('[data-kiwi-recover]')) return false;
      var el = document.createElement('div');
      el.className = 'toast is-warn';
      el.setAttribute('data-kiwi-recover', '');
      el.setAttribute('role', 'alert');
      var copy = document.createElement('span');
      copy.className = 'toast-copy';
      var title = document.createElement('span');
      title.className = 'toast-title';
      title.textContent = head;
      copy.appendChild(title);
      var detail = document.createElement('span');
      detail.className = 'toast-desc';
      detail.textContent = desc;
      copy.appendChild(detail);
      var button = makeButton();
      copy.appendChild(button);
      el.appendChild(copy);
      stack.appendChild(el);
      setTimeout(function () {
        try { if (el.parentNode) el.parentNode.removeChild(el); } catch (_) {}
      }, ms || 12000);
      button.addEventListener('click', function () { if (button.disabled && el.parentNode) el.parentNode.removeChild(el); });
      return true;
    } catch (_) { return false; }
  }
  /* Un geste posé sur le message : un seul appui compte. */
  function actionButton(label, run) {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'toast-action';
    btn.textContent = tr(label);
    btn.addEventListener('click', function () { if (btn.disabled) return; btn.disabled = true; run(btn); });
    return btn;
  }
  /* Le bouton reprend TOUS les bons de cette purge (une saturation peut en
   * évincer plusieurs d'un coup), puis s'éteint : un second appui ne lance
   * rien. Si la file en refuse un (pleine), il se rallume pour ceux-là. */
  function buildRecoveryButton(ids) {
    return actionButton('Réimprimer', function (btn) {
      var refused = [];
      (ids && ids.length ? ids : [null]).forEach(function (id) {
        var reply = null;
        try { reply = reprintDropped(id); } catch (_) {}
        if (!reply || !reply.accepted) { if (id && readRecover().some(function (x) { return x.id === id; })) refused.push(id); }
      });
      if (refused.length) { ids = refused; btn.disabled = false; }
    });
  }
  function schedule() {
    var q = readQueue();
    if (!q.length) {
      if (timer) clearTimeout(timer);
      timer = null;
      return;
    }
    var now = Date.now();
    /* Un bon « incertain » attend quelqu'un, pas l'heure : compté ici, son échéance déjà passée
       relançait la file toutes les 0 ms, sans fin, jusqu'à la réponse du comptoir. */
    var dueAt = q.reduce(function (earliest, job) {
      if (job && job.uncertain) return earliest;
      var at = Number(job && job.nextAt || 0);
      return !at ? now : Math.min(earliest, at);
    }, Number.MAX_SAFE_INTEGER);
    var delay = Math.max(0, Math.min(RETRY_MAX_MS, dueAt - now));
    if (timer) clearTimeout(timer);
    timer = setTimeout(function () {
      timer = null;
      flush();
    }, delay);
  }
  function retry(job, reason) {
    var q = readQueue();
    var hit = q.find(function (x) { return x.id === job.id; });
    if (hit) {
      hit.attempts = Number(hit.attempts || 0) + 1;
      hit.lastError = reason || 'print-failed';
      /* The old fixed 10 s interval raced its own `nextAt`: the interval could
         fire a few milliseconds too early, miss the job, then wait another
         full interval. One transient transport failure therefore became a
         visible 15-20 s pause. Retry quickly once, then back off precisely to
         the job deadline instead of polling on an unrelated clock. */
      hit.nextAt = Date.now() + Math.min(
        RETRY_MAX_MS,
        RETRY_MS * Math.pow(2, Math.min(5, Math.max(0, hit.attempts - 1)))
      );
      writeQueue(q);
    }
    lastError = reason || 'print-failed';
    record('retry-scheduled', job, { error: lastError });
    emit(); schedule();
  }
  /* ── « ACCEPTÉ PAR LE RELAIS » N'EST PAS « SORTI SUR LE PAPIER » ────────
   * `relayEnqueue` rend `{ok:true, queued:true, id}` dès que le SERVEUR a pris
   * le travail. L'impression physique vient après, et peut échouer ou expirer.
   * La file lisait ce `ok` comme une réussite : elle soldait le travail, le
   * retirait de la file et l'inscrivait au registre `done` — donc plus aucun
   * moyen de le reprendre. Et comme un bon est découpé en un travail PAR
   * POSTE, le ticket du bar pouvait sortir pendant que celui de la cuisine
   * mourait en silence : « le ticket ne contenait pas toute la commande ».
   *
   * Un travail accepté attend donc son verdict, dans la file, sans compter de
   * tentative. Le pont émet `kiwi:printer-relay-status` : `ok` le solde,
   * un échec franc le remet en file (rien n'est sorti), et un verdict
   * INCERTAIN ne fait ni l'un ni l'autre — réimprimer d'office peut doubler un
   * plat, abandonner peut en perdre un. Le travail reste alors visible et
   * arrêté : c'est au comptoir de trancher, avec le bouton de réimpression. */
  function parkAwaitingRelay(job, relayId) {
    var q = readQueue();
    var hit = q.find(function (x) { return x.id === job.id; });
    if (!hit) return;
    hit.relayId = String(relayId || '');
    noteRelayLabel(hit.relayId, job);
    hit.awaitingUntil = Date.now() + RELAY_VERDICT_MS;
    hit.nextAt = hit.awaitingUntil;
    hit.lastError = '';
    writeQueue(q);
    record('relay-accepted', job, { via: 'relay' });
    emit(); schedule();
  }
  function patchJob(id, mutate) {
    var q = readQueue();
    var hit = q.find(function (x) { return x.id === id; });
    if (!hit) return null;
    mutate(hit);
    writeQueue(q);
    return hit;
  }
  function markUncertain(job, reason) {
    patchJob(job.id, function (hit) {
      hit.doubtId = hit.relayId || hit.doubtId || '';   // le verdict du relais peut arriver plus tard (imprimante rallumée)
      hit.relayId = '';
      hit.awaitingUntil = 0;
      hit.uncertain = true;
      hit.lastError = safeReason(reason || 'output-unknown');
    });
    lastError = safeReason(reason || 'output-unknown');
    record('relay-uncertain', job, { error: lastError });
    emit();
  }
  function relayVerdict(detail) {
    var id = detail && detail.id;
    if (!id) return;
    var job = readQueue().find(function (x) { return x && (x.relayId === String(id) || x.doubtId === String(id)); });
    if (!job) return;
    if (detail.ok) { complete(job, { via: 'relay' }); return; }
    if (detail.uncertain) { markUncertain(job, detail.reason); return; }
    /* Un échec tardif : le serveur garde le papier et l'alerte propose « Réimprimer » (pollUnprinted). */
    if (job.doubtId) { writeQueue(readQueue().filter(function (x) { return x.id !== job.id; })); record('left-to-server', job, { error: detail.reason }); emit(); pollUnprinted(); return; }
    /* Échec franc : le pont affirme que rien n'est sorti. On peut réessayer
       sans risquer un doublon · c'est exactement ce pour quoi la file existe. */
    patchJob(job.id, function (hit) { hit.relayId = ''; hit.awaitingUntil = 0; });
    retry(job, detail.reason || 'relay-failed');
  }
  /* Le pont cesse de sonder après douze secondes alors que le serveur garde le
     travail dix minutes : un silence n'est donc pas une réussite. Sans ce
     balayage, un travail resterait en attente jusqu'à sa péremption. */
  function sweepStaleAwaits() {
    var now = Date.now();
    readQueue().forEach(function (x) {
      if (x && x.relayId && !x.uncertain && Number(x.awaitingUntil || 0) <= now) {
        markUncertain(x, 'relay-no-verdict');
      }
    });
  }
  function complete(job, result) {
    writeQueue(readQueue().filter(function (x) { return x.id !== job.id; }));
    markDone(job.id);
    lastSuccess = { id: job.id, at: Date.now(), via: result && result.via || '' };
    lastError = '';
    record('completed', job, { via: result && result.via });
    emit();
  }
  function releaseStuck() {
    if (!running || !runningSince || Date.now() - runningSince < STUCK_MS) return false;
    var job = runningJob;
    running = false; runningSince = 0; runningJob = null; runGen += 1;
    record('stuck-released', job, { error: 'print-call-hung' });
    if (job) retry(job, 'print-call-hung');
    return true;
  }
  function flush() {
    if (running && !releaseStuck()) return Promise.resolve(status());
    sweepStaleAwaits();
    var q = readQueue();
    /* Une autre caisse a pris l'impression pendant notre sommeil : ses bons
       sont les siens, les sortir ici les doublerait en cuisine. */
    if (remoteDenies() && q.some(function (x) { return x && x.remote; })) {
      q.filter(function (x) { return x && x.remote; }).forEach(function (x) { record('handed-to-hub', x); });
      q = q.filter(function (x) { return x && !x.remote; });
      writeQueue(q);
    }
    if (!q.length) { emit(); return Promise.resolve(status()); }
    var now = Date.now();
    var arbitrating = !!resuming;
    var job = q.find(function (x) {
      /* Le serveur n'a pas encore dit qui imprime (reprise après un sommeil) :
         un bon distant attend sa réponse, quelques centaines de millisecondes. */
      if (x.remote && arbitrating) return false;
      /* Un travail incertain attend une décision humaine · le réimprimer
         d'office est exactement le doublon qu'on refuse. */
      if (x.uncertain) return false;
      /* Un travail accepté par le relais attend son verdict, pas une relance. */
      if (x.relayId && Number(x.awaitingUntil || 0) > now) return false;
      return !x.nextAt || Number(x.nextAt) <= now;
    });
    if (!job) {
      if (arbitrating) resuming.then(function () { flush(); });
      else schedule();
      return Promise.resolve(status());
    }
    running = true; runningSince = Date.now(); runningJob = job; emit();
    var gen = ++runGen;
    record('printing', job);
    var station = job.station || (job.payload && job.payload.station) || '';
    /* Receipt jobs carry the canonical KiwiReceipt document (shop is a block,
       prices live on line.total, and totals live under doc.totals). Feeding that
       document to KiwiPrinter.printReceipt invokes the legacy flat encoder,
       which stringifies shop as "[object Object]" and prints blank amounts.
       Keep the durable queue, but let the canonical renderer encode its own
       document before KiwiPrinter transports the resulting bytes. */
    var print = job.type === 'receipt'
      ? (window.KiwiReceipt && typeof window.KiwiReceipt.print === 'function'
          /* Thermique seul : un envoi raté reste en file et réessaie, au lieu d'ouvrir
             la boîte d'impression du système et d'être compté imprimé (Pasta Corner, 6 déc.). */
          ? window.KiwiReceipt.print(job.payload, { thermalOnly: true })
          : Promise.resolve({ ok: false, reason: 'receipt-renderer-unavailable' }))
      : (window.KiwiPrinter && typeof window.KiwiPrinter.printKitchen === 'function'
          ? window.KiwiPrinter.printKitchen(job.payload, { station: station, clientRef: 'kq.' + job.id })
          : Promise.resolve({ ok: false, reason: 'printer-not-configured' }));
    return Promise.resolve(print).then(function (result) {
      if (gen !== runGen) {
        /* Abandonné par releaseStuck : seule une réussite compte encore. */
        record('late-answer', job, { error: result && result.reason, via: result && result.via });
        if (result && result.ok && result.queued && result.id) parkAwaitingRelay(job, result.id);
        else if (result && result.ok) complete(job, result);
        return result || { ok: false };
      }
      running = false; runningSince = 0; runningJob = null;
      if (result && result.ok && result.queued && result.id) parkAwaitingRelay(job, result.id);
      else if (result && result.ok) complete(job, result);
      /* Délai dépassé APRÈS l'envoi : le pont a peut-être imprimé. On ne
         réessaie pas seul (deux bons en cuisine) ; la file le garde « incertain »
         et c'est l'humain devant l'imprimante qui tranche (retryNow). */
      else if (result && result.uncertain) markUncertain(job, result.reason || 'bridge-timeout');
      else retry(job, result && result.reason || 'print-failed');
      if (readQueue().length) setTimeout(flush, 120);
      return result || { ok: false };
    }, function (error) {
      if (gen !== runGen) return { ok: false, reason: 'late-error' };
      running = false; runningSince = 0; runningJob = null;
      retry(job, error && error.message || 'print-failed');
      return { ok: false, reason: lastError };
    });
  }
  function retryNow(only) {
    var q = readQueue();
    /* Relancer à la main, c'est trancher : on lève l'incertitude et l'attente
       d'un verdict qui ne viendra plus. Personne d'autre que l'humain devant
       l'imprimante ne peut décider qu'il manque vraiment du papier.
       `only` « waiting » (« Réessayer » de l'alerte) : ceux qui n'ont jamais été acceptés. */
    q.forEach(function (job) {
      if (only === 'waiting' && (job.uncertain || job.relayId)) return;
      if (job.uncertain) record('staff-reprint-confirmed', job, { error: job.lastError || '' });
      job.nextAt = 0; job.uncertain = false; job.relayId = ''; job.doubtId = ''; job.awaitingUntil = 0;
    });
    writeQueue(q);
    return flush();
  }
  /* ── LES PAPIERS QUI NE SONT PAS SORTIS, POUR L'ALERTE DE LA CAISSE ──────
   * (caisse-print-recovery.js). « unsure » : envoyé en direct (pont local, prise de
   * l'iPad), l'imprimante n'a jamais répondu ; seul quelqu'un devant elle sait, et
   * rien ne le lui demandait. « waiting » : l'imprimante est éteinte ou sans papier,
   * la file réessaie. « relay » : le serveur suit ce papier et a sa propre alerte. */
  function papers() {
    return readQueue().map(function (x) {
      var p = x.payload || {};
      return {
        id: x.id, type: x.type, error: x.lastError || '', ref: String(p.meta && p.meta.ref || ''),
        state: x.uncertain && !x.doubtId ? 'unsure' : isWaiting(x) ? 'waiting' : x.relayId || x.doubtId ? 'relay' : 'new',
        label: [p.table, p.order].filter(Boolean).join(' · ').slice(0, 60),
      };
    });
  }
  function settleUnsure(printed) {
    papers().forEach(function (u) {
      if (u.state !== 'unsure') return;
      if (printed) { complete({ id: u.id, type: u.type }, { via: 'staff' }); return; }
      record('staff-reprint-confirmed', u);
      patchJob(u.id, function (hit) { hit.uncertain = false; hit.nextAt = 0; });
    });
    emit();
    return flush();
  }

  /* plan = [{id, payload, station}]. Every remote job is accepted only by the
     selected exclusive hub. `remote: 'connected'` remains a compatibility
     spelling for older callers, but it does not authorize a direct local print:
     otherwise two connected caisses can both emit the same kitchen ticket.
     Every path still uses the same stable job id + done ledger. */
  function enqueue(plan, options) {
    options = options || {};
    if ((options.remote === true || options.remote === 'connected') && !isHub()) {
      if (!options.voided) warnNoHub(plan, options);   /* sans hub, ce bon n'est sorti nulle part : rien à annuler */
      return { accepted: 0, skipped: 'not-print-hub' };
    }
    /* Turning a till into the hub during service must not empty the last half
       hour of the server queue onto paper.  The polling API intentionally
       replays recent rows after a refresh; the done ledger handles refreshes,
       while this activation boundary handles the very first opt-in. */
    /* `updatedAt` avance à chaque renouvellement (15 s) : s'en servir comme
       frontière jetait une commande OrderPro relevée plus de 5 s après le
       dernier renouvellement. La frontière est l'activation, pas le bail. */
    var hubNow = hubConfig();
    var activatedAt = options.remote === true ? Number(hubNow.activatedAt || hubNow.updatedAt || 0) : 0;
    /* ── RÉIMPRIMER, C'EST UN GESTE HUMAIN ────────────────────────────────
     * L'identifiant stable et le registre `done` sont ce qui empêche un même
     * bon de sortir deux fois · c'est la garde qui protège la cuisine. Mais
     * elle s'appliquait AUSSI quand le caissier demande expressément une
     * réimpression : le bon était déjà « fait », donc rien ne repartait, et
     * même quand le papier n'était jamais physiquement sorti (bourrage,
     * imprimante éteinte, ticket perdu). Le caissier appuyait, la caisse
     * répondait « Impression du bon envoyée », et il ne se passait rien.
     * Une réimpression reçoit donc son PROPRE identifiant : le registre reste
     * intact pour le chemin automatique · aucun sondage, aucun rechargement ne
     * peut rejouer un bon · et le papier demandé à la main sort toujours.
     * Il naît aussi MAINTENANT, pas à l'heure de la commande : la file jette ce
     * qui a plus d'une demi-heure, et le bon d'une commande de 12 h 30 redemandé
     * à 13 h 15 n'est jamais sorti alors que la caisse le disait envoyé (24 déc. 2026). */
    var force = options.force === true;
    var q = readQueue(), done = readDone(), accepted = 0, refused = 0;
    var doneIds = Object.create(null), queuedIds = Object.create(null);
    done.forEach(function (x) { if (x && x.id) doneIds[x.id] = 1; });
    q.forEach(function (x) { if (x && x.id) queuedIds[x.id] = 1; });
    (Array.isArray(plan) ? plan : []).forEach(function (raw) {
      if (!raw || !raw.payload) return;
      var createdAt = (!force && Number(raw.createdAt)) || Date.now();
      if (!force && activatedAt && createdAt < activatedAt - 5000) return;
      var id = cleanId(raw.id);
      if (!id) return;
      if (force) id = cleanId(id + ':r' + Date.now().toString(36) + '-' + accepted);
      else if (doneIds[id] || queuedIds[id]) return;
      /* File pleine : l'écriture gardait les 120 derniers, donc le plus vieux
         bon en attente sortait de la file pendant que le nouveau se disait
         accepté. Le plus vieux est la table qui attend depuis le plus
         longtemps ; c'est le nouveau qu'on refuse, et on le dit tout de suite. */
      if (q.length >= MAX_JOBS) { refused++; record('refused-overflow', { id: id, type: raw.type }); return; }
      q.push({
        id: id,
        type: raw.type === 'receipt' ? 'receipt' : 'kitchen',
        payload: raw.payload,
        station: raw.station || (raw.payload && raw.payload.station) || '',
        createdAt: createdAt,
        remote: options.remote === true || options.remote === 'connected',
        attempts: 0,
        nextAt: 0,
        lastError: ''
      });
      queuedIds[id] = 1; accepted++;
      record('queued', { id: id, type: raw.type });
    });
    var stored = writeQueue(q);
    emit();
    /* Stockage plein : la file vit en mémoire (writeQueue), le ticket part
       quand même. On le dit à l'appelant sans le refuser. */
    var memoryOnly = !stored && accepted > 0;
    if (refused) {
      lastError = 'queue-overflow';
      try {
        if (window.KiwiCaisseToast) window.KiwiCaisseToast(
          'File d’impression pleine', 7000, 'warn',
          refused + ' bon(s) non mis en file : imprimez depuis l’aperçu ou annoncez-le à la cuisine.'
        );
      } catch (_) {}
    }
    if (accepted) { schedule(); flush(); }
    var out = refused
      ? { accepted: accepted, refused: refused, skipped: accepted ? undefined : 'queue-full', pending: readQueue().length }
      : { accepted: accepted, pending: readQueue().length };
    if (memoryOnly) out.memoryOnly = true;
    return out;
  }

  function enqueueReceipt(saleId, payload, intent) {
    var sale = cleanId(saleId), kind = intent === 'manual-reprint' ? 'manual-reprint' : 'original';
    if (!sale || !payload) return { accepted: 0, skipped: 'bad-receipt' };
    var counters = json(rKey(), {}) || {}, id = sale + ':original';
    if (kind === 'manual-reprint') {
      counters[sale] = Math.max(0, Number(counters[sale] || 0)) + 1;
      put(rKey(), JSON.stringify(counters)); persistNative();
      id = sale + ':manual-reprint:' + counters[sale];
    }
    return enqueue([{ id: id, type: 'receipt', payload: payload, createdAt: Date.now() }]);
  }

  function nativePlugin() {
    try { var c = window.Capacitor; return c && c.isNativePlatform && c.isNativePlatform() && c.Plugins && c.Plugins.KiwiPrinterSocket; } catch (_) { return null; }
  }
  function ledgerName() { return 'print-ledger-' + cleanId(merchant() || 'unpaired').toLowerCase().slice(0, 70); }
  function nativeSnapshot() {
    return JSON.stringify({ version: 1, merchant: merchant(), queue: json(qKey(), []), done: json(dKey(), []), reprints: json(rKey(), {}), recover: json(rkKey(), []), hub: hubConfig(), records: records.slice(-MAX_RECORDS) });
  }
  function persistNative() {
    var plugin = nativePlugin(); if (!plugin || typeof plugin.ledgerWrite !== 'function') return;
    clearTimeout(nativeWriteTimer);
    nativeWriteTimer = setTimeout(function () { plugin.ledgerWrite({ name: ledgerName(), value: nativeSnapshot() }).catch(function () {}); }, 40);
  }
  function restoreNative() {
    var plugin = nativePlugin();
    if (!plugin || typeof plugin.ledgerRead !== 'function') return Promise.resolve(false);
    return plugin.ledgerRead({ name: ledgerName() }).then(function (result) {
      if (!result || !result.value) { persistNative(); return false; }
      var saved = JSON.parse(result.value);
      if (!saved || saved.merchant !== merchant()) return false;
      put(qKey(), JSON.stringify(Array.isArray(saved.queue) ? saved.queue : []));
      put(dKey(), JSON.stringify(Array.isArray(saved.done) ? saved.done : []));
      put(rKey(), JSON.stringify(saved.reprints && typeof saved.reprints === 'object' ? saved.reprints : {}));
      put(rkKey(), JSON.stringify(Array.isArray(saved.recover) ? saved.recover.slice(-MAX_RECOVER) : []));
      if (saved.hub && saved.hub.deviceId === deviceId()) put(HUB_KEY, JSON.stringify(saved.hub));
      records = Array.isArray(saved.records) ? saved.records.slice(-MAX_RECORDS) : [];
      record('native-restored', null);
      return true;
    }).catch(function () { record('native-restore-failed', null, { error: 'ledger-read' }); return false; });
  }
  /* L'état de la file, lisible depuis le serveur (assets/printer/print-diag.js) :
     sans lui, une file arrêtée ne se voit qu'au comptoir. Aucun contenu de bon. */
  function diag() {
    var q = readQueue(), now = Date.now();
    return {
      hub: isHub(), running: running, runningFor: running && runningSince ? now - runningSince : 0,
      printerReady: printerReady(), lastError: lastError, lastSuccess: lastSuccess, recoverable: readRecover().length,
      jobs: q.slice(0, 12).map(function (j) {
        return { id: String(j.id || '').slice(-48), type: j.type, station: String(j.station || '').slice(0, 24), age: now - Number(j.createdAt || now), tries: Number(j.attempts || 0), err: j.lastError || '', uncertain: !!j.uncertain, relay: !!j.relayId, remote: !!j.remote, wait: j.nextAt ? Number(j.nextAt) - now : 0 };
      }),
      log: records.slice(-25).map(function (r) { return [r.at, r.state, String(r.id || '').slice(-40), r.error, r.via]; }),
    };
  }
  function exportDiagnostics() {
    return JSON.stringify({ exportedAt: Date.now(), merchant: merchant(), status: status(), transitions: records.slice(-MAX_RECORDS) }, null, 2);
  }

  window.addEventListener('kiwi:printer-relay-status', function (e) {
    try { relayVerdict((e && e.detail) || {}); } catch (_) {}
  });
  window.addEventListener('online', flush);
  window.addEventListener('kiwi:printer-config', flush);
  window.addEventListener('kiwi:station-printers-config', flush);
  window.addEventListener('storage', function (e) {
    if (e.key === HUB_KEY || (e.key && e.key.indexOf(QUEUE_PREFIX) === 0)) { emit(); flush(); }
  });

  /* ── Le bon qui n'est jamais sorti ─────────────────────────────────────────
   * Un bon déposé sur le relais appartient au serveur pendant dix minutes. Si
   * le pont du comptoir est hors ligne, il expire : la liste « Non imprimé »
   * des réglages Imprimante le garde 24 h, mais personne n'ouvre ces réglages
   * en plein service, et rien ne disait au comptoir qu'un bon de cuisine ne
   * sortirait jamais. Ce poste se souvient de la table ou de la commande de
   * chaque bon qu'il a déposé (le serveur ne les connaît pas), puis demande
   * toutes les trois minutes ce qui n'est pas sorti et le dit une fois par bon,
   * avec la table. Il ne sonde que s'il dépose sur le relais. */
  var LABEL_KEEP_MS = 48 * 3600 * 1000;
  var UNPRINTED_EVERY_MS = 3 * 60 * 1000;
  function lKey() { return LABEL_PREFIX + (merchant() || 'unpaired'); }
  function sKey() { return SEEN_PREFIX + (merchant() || 'unpaired'); }
  function noteRelayLabel(relayId, job) {
    var p = (job && job.payload) || {};
    var text = [p.table, p.order].filter(Boolean).join(' · ').slice(0, 60);
    if (!relayId) return;
    var memory = json(lKey(), {}), cutoff = Date.now() - LABEL_KEEP_MS;
    Object.keys(memory).forEach(function (k) { if (!memory[k] || memory[k].t < cutoff) delete memory[k]; });
    memory[relayId] = { l: text, t: Date.now() };
    var keys = Object.keys(memory);
    if (keys.length > 200) keys.sort(function (a, b) { return memory[a].t - memory[b].t; }).slice(0, keys.length - 200).forEach(function (k) { delete memory[k]; });
    put(lKey(), JSON.stringify(memory));
  }
  function relayLabel(id) { var hit = json(lKey(), {})[String(id || '')]; return (hit && hit.l) || ''; }
  /* Browse, 25 nov. 2026 : l'imprimante cuisine éteinte, un bon expire, le
   * toast de 12 s passe, la caisse se recharge, et plus rien ne dit que la
   * cuisine n'a jamais reçu la commande. Chaque sondage annonce donc TOUS les
   * bons encore non imprimés (ids et tables), pas seulement les nouveaux :
   * l'alerte de la caisse (caisse-print-recovery.js) reste tant qu'un bon
   * attend, revient après un rechargement, et porte « Réimprimer ». Le toast,
   * lui, ne sonne qu'une fois par bon. */
  function announceUnprinted(jobs) {
    var seen = json(sKey(), []);
    var kitchen = (jobs || []).filter(function (j) { return j && j.kind === 'kitchen' && j.id; });
    var fresh = kitchen.filter(function (j) { return seen.indexOf(j.id) < 0; });
    var labelsOf = function (list) { return list.map(function (j) { return relayLabel(j.id); }).filter(Boolean).join(', '); };
    try { window.dispatchEvent(new CustomEvent('kiwi:kitchen-print-unprinted', { detail: { count: kitchen.length, ids: kitchen.map(function (j) { return j.id; }), labels: labelsOf(kitchen) } })); } catch (_) {}
    if (!fresh.length) return [];
    put(sKey(), JSON.stringify(seen.concat(fresh.map(function (j) { return j.id; })).slice(-100)));
    var names = labelsOf(fresh);
    var title = fresh.length > 1 ? tr(fresh.length + ' bons de cuisine non imprimés') : tr('Bon de cuisine non imprimé');
    var desc = (names ? names + ' · ' : '') + tr('Touchez « Réimprimer » sur l’alerte.');
    try { if (window.KiwiCaisseToast) window.KiwiCaisseToast(title, 12000, 'warn', desc); } catch (_) {}
    return fresh;
  }
  /* « Réimprimer » de l'alerte : le serveur garde le bon 24 h et en dépose une
   * copie (action reprint-expired, une copie par tentative, un double tap n'en
   * fait qu'une). La copie hérite de la table du bon, pour qu'une nouvelle
   * panne la nomme encore. relay-offline : le pont ne récupère plus rien, la
   * copie expirerait en silence, le serveur refuse et on le dit. */
  function reprintUnprinted(ids) {
    var who = merchant();
    var list = (ids || []).map(String).filter(Boolean);
    if (!who || !list.length || typeof fetch !== 'function') return Promise.resolve({ ok: false, sent: 0, failed: list.length, why: 'unavailable' });
    var sent = 0, failed = 0, why = '';
    return import('./request-deadline.mjs').then(function (net) {
      return Promise.all(list.map(function (id) {
        return net.deadlineFetch('/api/print/jobs?merchant=' + encodeURIComponent(who), {
          method: 'POST', credentials: 'same-origin', cache: 'no-store',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'reprint-expired', id: id }),
        }, 10000).then(function (r) { return r.json(); }).then(function (j) {
          if (j && j.ok) {
            sent += 1;
            var memory = json(lKey(), {});
            if (j.id && memory[id]) { memory[j.id] = { l: memory[id].l, t: Date.now() }; put(lKey(), JSON.stringify(memory)); }
          } else { failed += 1; why = (j && j.error) || why || 'refused'; }
        }).catch(function () { failed += 1; why = why || 'network'; });
      }));
    }).catch(function () { failed = list.length - sent; why = why || 'network'; })
      .then(function () { return pollUnprinted(); })
      .then(function () { return { ok: failed === 0, sent: sent, failed: failed, why: why }; });
  }
  function pollUnprinted() {
    var who = merchant();
    if (!who || typeof fetch !== 'function' || !Object.keys(json(lKey(), {})).length) return Promise.resolve([]);
    try { if (document.hidden) return Promise.resolve([]); } catch (_) {}
    /* Hard deadline on the request and its body: a poll that never settles must
       not leave expired or failed cloud jobs undiscovered (the next tick asks again). */
    return import('./request-deadline.mjs').then(function (net) { return net.deadlineFetch('/api/print/jobs?merchant=' + encodeURIComponent(who), { credentials: 'same-origin', cache: 'no-store' }, 10000); })
      .then(function (r) { return r.json(); })
      .then(function (j) { return j && j.ok ? announceUnprinted(j.jobs) : []; })
      .catch(function () { return []; });
  }
  var lastPollAt = 0;
  function pollSoon() { if (Date.now() - lastPollAt < 60000) return; lastPollAt = Date.now(); pollUnprinted(); }
  setInterval(pollUnprinted, UNPRINTED_EVERY_MS);
  /* Après un rechargement, l'alerte revient sans attendre trois minutes. */
  try { var bootPoll = setTimeout(pollUnprinted, 8000); if (bootPoll && bootPoll.unref) bootPoll.unref(); } catch (_) {}
  /* Les imprimantes du relais sont testées à l'ouverture puis toutes les 30 min, chaque minute chez Browse (assets/printer-health.js,
     Browse, 25 nov. 2026) : chargé ici pour ne pas prendre de place de plus dans la page de la caisse. */
  /* La copie serveur du routage par poste (assets/printer/station-backup.js) : restaurée si la caisse l'a perdue. */
  function stationBackup() { var host = document.head || document.body; if (host && !document.getElementById('station-backup-script')) { var b = document.createElement('script'); b.id = 'station-backup-script'; b.src = '/assets/printer/station-backup.js?v=7'; b.defer = true; host.appendChild(b); } }
  /* Une caisse neuve n'a aucun routage : elle le demande tout de suite, sinon le reçu et le tiroir des premières
     ventes disent « aucune imprimante » pendant 14 s (24 déc. 2026). Les autres attendent la fin de l'ouverture. */
  function newTill() { try { if (merchant() && get('kiwiStationPrinters:' + merchant()) == null && get('kiwiStationPrinters') == null) stationBackup(); } catch (_) {} }
  newTill(); try { document.addEventListener('kiwi-paired', function () { setTimeout(newTill, 0); }); } catch (_) {}
  try {
    var healthBoot = setTimeout(function () {
      var host = document.head || document.body; stationBackup();
      /* L'état de la file part au serveur (document printdiag), pour qu'une file arrêtée se voie à distance. */
      if (host && !document.getElementById('print-diag-script')) { var d = document.createElement('script'); d.id = 'print-diag-script'; d.src = '/assets/printer/print-diag.js?v=5'; d.defer = true; host.appendChild(d); }
      /* Stockage plein : retire la copie locale du grand livre des ventes quand IndexedDB a la même (assets/printer/storage-relief.js). */
      if (host && !document.getElementById('storage-relief-script')) { var sr = document.createElement('script'); sr.id = 'storage-relief-script'; sr.src = '/assets/printer/storage-relief.js?v=2'; sr.defer = true; host.appendChild(sr); }
      if (!host || document.getElementById('printer-health-script') || !document.getElementById('toast-stack')) return;
      var s = document.createElement('script'); s.id = 'printer-health-script'; s.src = '/assets/printer-health.js?v=5'; s.defer = true; host.appendChild(s);
    }, 12000);
    if (healthBoot && healthBoot.unref) healthBoot.unref();
  } catch (_) {}
  setInterval(renewHub, HUB_RENEW_MS);
  setInterval(function () { if (releaseStuck()) flush(); }, 15000);
  /* Au réveil, reprendre le bail AVANT que le prochain sondage des commandes
     ne livre les bons arrivés pendant le sommeil. */
  function onWake() { try { if (!document.hidden) { renewHub(); emit(); flush(); pollSoon(); } } catch (_) {} }
  try { document.addEventListener('visibilitychange', onWake); } catch (_) {}
  window.addEventListener('pageshow', onWake);
  window.addEventListener('focus', onWake);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { emit(); if (readQueue().length) { schedule(); flush(); } });
  else { emit(); if (readQueue().length) { schedule(); flush(); } }

  window.KiwiKitchenPrint = {
    enqueue: enqueue, flush: flush, retryNow: retryNow, status: status, papers: papers, settleUnsure: settleUnsure,
    enqueueReceipt: enqueueReceipt, exportDiagnostics: exportDiagnostics, recoveryCopies: recoveryCopies,
    isHub: isHub, setHub: setHub, pending: function () { return readQueue().length; },
    reprintDropped: reprintDropped, diag: diag,
    /* Ce que la liste de reprise garde, sans le contenu du papier : le panneau
       « Tickets non imprimés » (printer/pairing-ui.js) l'affiche avec « Réimprimer ». */
    recoverList: function () { return readRecover().map(function (x) { var p = x.payload || {}; return { id: x.id, type: x.type, createdAt: x.createdAt, reason: x.reason, label: [p.table, p.order].filter(Boolean).join(' · ').slice(0, 60) }; }); },
    relayLabel: relayLabel, pollUnprinted: pollUnprinted, reprintUnprinted: reprintUnprinted,
    maxAge: MAX_AGE,
    /* Le bon de cette commande est-il sorti d'ici, ou attend-il ici ? L'annulation suit le papier. */
    printedHere: function (sourceId) {
      var head = cleanId(sourceId) + ':';
      return head.length > 1 && readDone().concat(readQueue()).some(function (x) { return !!x && String(x.id || '').indexOf(head) === 0; });
    },
    /* Test seams: intentionally read-only outside the automated test harness. */
    _readQueue: readQueue, _alreadyDone: alreadyDone, _remote: remote, _claimRemote: claimRemote,
    _readRecover: readRecover,
  };
  window.KiwiKitchenPrint.ready = restoreNative().then(function () { emit(); if (readQueue().length) { schedule(); flush(); } });
})();
