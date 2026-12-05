/* Kiwi Employee/Service app — small same-origin client for /api/employee. */
(function () {
  'use strict';
  // Bound transport and JSON reads, even when a transport ignores abort.
  async function fetchDeadline(url, options, readBody) {
    try {
      const { deadlineFetch } = await import('./request-deadline.mjs');
      const sentAt = Date.now();
      const response = await deadlineFetch(url, options, 12000);
      /* L'instant de réception se prend ici, à l'arrivée des en-têtes, avant d'attendre le corps. */
      if (response && typeof response === 'object') { response.sentAt = sentAt; response.receivedAt = Date.now(); }
      if (readBody !== false && response && typeof response.json === 'function') {
        const data = await response.json().then(value => ({ value }), error => {
          if (error.code === 'request-timeout') throw error;
          return { error };
        });
        response.json = () => data.error ? Promise.reject(data.error) : Promise.resolve(data.value);
      }
      return response;
    } catch (error) {
      if (error.code === 'request-timeout') error.code = 'timeout';
      throw error;
    }
  }

  /* Horloge du serveur : médiane des derniers échantillons, chacun pris au milieu de
     l'aller-retour (l'en-tête Date est tronquée à la seconde, donc visée à +500 ms) ;
     un aller-retour lent n'est pas retenu. Même règle que l'horloge de confiance de
     la caisse (assets/pairing-commit.js). */
  var clockOffset = 0, clockSamples = [], CLOCK_SLOW_RTT = 2000, CLOCK_MAX_SAMPLES = 9;
  function learnClock(dateHeader, sentAt, receivedAt) {
    var server = Date.parse(String(dateHeader || '')), rtt = receivedAt - sentAt;
    if (!isFinite(server) || !isFinite(sentAt) || !isFinite(receivedAt) || !(rtt >= 0) || rtt > CLOCK_SLOW_RTT) return false;
    clockSamples.push(Math.round(server + 500 - (sentAt + rtt / 2)));
    if (clockSamples.length > CLOCK_MAX_SAMPLES) clockSamples = clockSamples.slice(-CLOCK_MAX_SAMPLES);
    var sorted = clockSamples.slice().sort(function (a, b) { return a - b; }), mid = sorted.length >> 1;
    clockOffset = sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
    return true;
  }
  function serverNow() { return Date.now() + clockOffset; }
  var lastData = null;
  /* Employé dont le cookie de session porte les envois de la file. Vidé dès
     qu'une autre connexion commence : la file d'un employé ne part jamais
     sous la session d'un autre. */
  var queueOwner = '';
  function remember(data) {
    if (data && data.employee) {
      lastData = data;
      var owner = data.merchant && data.employee.id ? String(data.merchant) + ':' + String(data.employee.id) : '';
      if (owner) {
        // Une session (re)trouvée envoie la file ; un sondage ne devance pas la relance prévue.
        var changed = owner !== queueOwner;
        queueOwner = owner;
        try { applyDecisions(owner, data.corrections); } catch (_) { console.warn("[employee-live] decisions failed"); }
        if (changed || (!retryTimer && (readQueue(owner).length || unreported(owner).length))) schedule(0);
      }
      try { document.dispatchEvent(new CustomEvent('kiwi-employee-data', { detail: data })); } catch (_) { console.warn("[employee-live] remember failed"); }
    }
    return data;
  }
  function call(method, body) {
    return fetchDeadline('/api/employee', {
      method: method,
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    }).then(async function (r) {
      var serverDate = r.headers && r.headers.get('Date');
      if (serverDate) learnClock(serverDate, r.sentAt, r.receivedAt);
      let data = {}, unreadable = false;
      try { data = await r.json(); } catch (_) { unreadable = true; console.warn("[employee-live] call failed"); }
      /* Un 2xx dont le corps est illisible n'est ni un succès ni un refus : on
         ne sait pas ce que le serveur a enregistré. Sans statut, la file
         garde le geste et le rejoue sous le même opId. */
      if (r.ok && unreadable) { var u = new Error('response-unreadable'); u.code = 'response-unreadable'; u.uncertain = true; throw u; }
      if (!r.ok) { var e = new Error(data.error || 'employee-request-failed'); e.code = data.error || ''; e.status = r.status; throw e; }
      return data;
    });
  }
  function newOpId() {
    try { if (window.crypto && typeof window.crypto.randomUUID === 'function') return window.crypto.randomUUID(); } catch (_) { console.warn("[employee-live] newOpId failed"); }
    return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12);
  }

  /* ---------- File durable des pointages ----------
     Un pointage (arrivée, départ) est d'abord écrit sur le téléphone, rangé
     par magasin et par employé, avec l'heure réelle du geste et son identité
     (opId), puis envoyé dans l'ordre. Réseau coupé ou serveur indisponible :
     il reste sur le téléphone et repart au retour du réseau ou à la
     réouverture de l'app, seulement pendant la fenêtre de 12 h. Le serveur reconnaît l'opId : un pointage renvoyé
     n'en fait jamais deux. */
  var QUEUE_PREFIX = 'kiwiEmployeePunchQueue:';
  var outcomes = {};
  var lastBlock = null;
  var flushing = Promise.resolve();
  var retryTimer = null;
  var retryDelay = 0;
  function store() { try { return window.localStorage || null; } catch (_) { return null; } }
  var copies = {}, recovery = {}, recoveryBlocked = {}, persistence = {};
  var saving = Promise.resolve();
  function saveTask(fn) {
    var task = saving.then(fn, fn);
    saving = task.catch(function () { console.warn("[employee-live] saveTask failed"); });
    return task;
  }
  function valid(items) {
    return Array.isArray(items) ? items.filter(function (i) { return i && i.opId && (i.done || i.kind === 'clock-in' || i.kind === 'clock-out'); }) : [];
  }
  function merge(a, b) {
    var byId = new Map();
    valid(a).concat(valid(b)).forEach(function (i) {
      var old = byId.get(i.opId);
      if (!old || i.done) byId.set(i.opId, i);
    });
    return Array.from(byId.values()).sort(function (a, b) { return a.at - b.at; });
  }
  // Une transaction terminée, pas seulement une requête réussie, confirme la copie.
  function idb(owner, items) {
    return new Promise(function (resolve) {
      var request, db, tx, settled = false;
      var timer = setTimeout(function () { finish(null); try { tx && tx.abort(); } catch (_) {} }, 4000);
      function finish(value) { if (settled) return; settled = true; clearTimeout(timer); if (db) db.close(); resolve(value); }
      try { request = window.indexedDB.open('kiwiEmployeePunchQueue', 1); } catch (_) { finish(null); return; }
      request.onerror = request.onblocked = function () { finish(null); };
      request.onupgradeneeded = function () { request.result.createObjectStore('queues'); };
      request.onsuccess = function () {
        db = request.result;
        if (settled) { db.close(); return; }
        var read;
        try {
          tx = db.transaction('queues', items ? 'readwrite' : 'readonly');
          var bucket = tx.objectStore('queues');
          if (items) bucket.put(items, QUEUE_PREFIX + owner);
          else read = bucket.get(QUEUE_PREFIX + owner);
          tx.oncomplete = function () { finish(items ? true : valid(read.result)); };
          tx.onerror = tx.onabort = function () { finish(null); };
        } catch (_) { finish(null); }
      };
    });
  }
  function records(owner) {
    function read(key) {
      var raw;
      try {
        raw = store().getItem(key);
        var rows = JSON.parse(raw || '[]');
        if (!Array.isArray(rows)) throw new Error('queue-shape');
        return rows;
      } catch (_) {
        recovery[owner] = true;
        if (raw != null) {
          try {
            var stamp = Date.now(), backup = key + ':quarantine:' + stamp;
            while (store().getItem(backup) !== null) backup = key + ':quarantine:' + (++stamp);
            store().setItem(backup, raw);
            store().setItem(QUEUE_PREFIX + owner + ':recovery', '1');
            store().removeItem(key);
            try { window.dispatchEvent(new Event('kiwi:punch-quarantine')); } catch (_) {}
          } catch (_) { recoveryBlocked[owner] = true; }
        } else recoveryBlocked[owner] = true;
        return [];
      }
    }
    var local = read(QUEUE_PREFIX + owner), history = read(QUEUE_PREFIX + owner + ':outcomes');
    try { if (store().getItem(QUEUE_PREFIX + owner + ':recovery')) recovery[owner] = true; } catch (_) {}
    return merge(merge(local, history), copies[owner] || []);
  }
  /* Copies mises à l'écart (octets bruts gardés sous une clé « :quarantine: ») : même contrat que les autres
     files (assets/queue-recovery.js) — recoveryCopies() liste, recoveryCopies(clé) lit, recoveryCopies(clé, true)
     accuse réception et supprime ; le drapeau de récupération tombe quand plus aucune copie ne reste. */
  function recoveryCopies(key, acknowledge) {
    var keys = [];
    try { for (var n = 0; n < store().length; n++) { var k = String(store().key(n)); if (k.indexOf(QUEUE_PREFIX) === 0 && k.indexOf(':quarantine:') > 0) keys.push(k); } } catch (_) {}
    if (key === undefined) return keys.map(function (k) { var raw = ''; try { raw = store().getItem(k) || ''; } catch (_) {} return { key: k, bytes: 2 * (k.length + raw.length) }; });
    if (keys.indexOf(key) < 0) return null;
    var raw = null;
    try { raw = store().getItem(key); } catch (_) {}
    if (acknowledge) {
      try { store().removeItem(key); } catch (_) {}
      var owner = key.slice(QUEUE_PREFIX.length).split(':quarantine:')[0].replace(/:outcomes$/, '');
      if (!keys.some(function (other) { return other !== key && other.indexOf(QUEUE_PREFIX + owner + ':') === 0; })) {
        try { store().removeItem(QUEUE_PREFIX + owner + ':recovery'); } catch (_) {}
        delete recovery[owner]; delete recoveryBlocked[owner];
      }
      renderCorrections();
    }
    return raw;
  }
  /* La décision du responsable revient sur le téléphone : l'heure d'origine du geste reste celle affichée. */
  function applyDecisions(owner, decided) {
    if (!Array.isArray(decided) || !decided.length) return;
    var byOp = {}; decided.forEach(function (c) { if (c && c.opId) byOp[c.opId] = c; });
    var items = records(owner), changed = false;
    items = items.map(function (i) {
      var c = byOp[i.opId];
      if (c && !i.done && (c.status === 'approved' || c.status === 'rejected') && i.decision !== c.status) { changed = true; return Object.assign({}, i, { reported: true, decision: c.status }); }
      return i;
    });
    if (changed) saveTask(function () { return writeQueue(owner, items).then(function () { copies[owner] = items; renderCorrections(); }); });
  }
  function needsCorrection(i) { return !i.done && serverNow() - Number(i.at) > 12 * 3600000; }
  function readQueue(owner) { return records(owner).filter(function (i) { return !i.done && !needsCorrection(i); }); }
  /* Un geste de plus de 12 h n'est jamais rejoué comme pointage : il part au
     serveur comme DEMANDE de correction (aucun effet sur les heures) que le
     responsable accepte ou refuse. Il reste affiché sur le téléphone. */
  function unreported(owner) { return records(owner).filter(function (i) { return needsCorrection(i) && !i.reported; }); }
  function markReported(owner, opId, state) {
    var items = records(owner).map(function (i) { return i.opId === opId ? Object.assign({}, i, { reported: state }) : i; });
    return writeQueue(owner, items).then(function () { copies[owner] = items; });
  }
  // Même couche de langue que le planning employé : document.documentElement.lang.
  function correctionWords(lang) {
    if (lang === 'ar') return { title: 'تسجيل حضور يحتاج إلى تصحيح من المسؤول', in: 'حضور', out: 'انصراف', dismiss: 'إخفاء هذا التسجيل من الهاتف', sent: 'أُرسل إلى المسؤول للقرار', unsent: 'لم يُرسل بعد إلى المسؤول', persistence: 'تعذر حفظ الحضور على هذا الجهاز: ', unreadable: 'تعذر قراءة سجل الحضور. احتُفظ بالبيانات للاستعادة، تواصل مع المسؤول.', approved: 'وافق المسؤول: احتُسب بالوقت الأصلي', rejected: 'رفضه المسؤول: لم يُحتسب' };
    if (lang === 'en') return { title: 'Punch to be corrected by a manager', in: 'Clock in', out: 'Clock out', dismiss: 'Dismiss this punch from this phone', sent: 'Sent to your manager for a decision', unsent: 'Not yet sent to your manager', persistence: 'Attendance could not be saved on this device: ', unreadable: 'Attendance storage could not be read. Data is retained for recovery, contact your manager.', approved: 'Approved by your manager: counted at the original time', rejected: 'Refused by your manager: not counted' };
    return { title: 'Pointage à corriger par un responsable', in: 'Arrivée', out: 'Départ', dismiss: 'Masquer ce pointage sur ce téléphone', sent: 'Transmis au responsable pour décision', unsent: 'Pas encore transmis au responsable', persistence: 'Pointage non sauvegardé sur cet appareil : ', unreadable: 'Le stockage des pointages est illisible. Les données sont conservées pour récupération, contactez votre responsable.', approved: 'Approuvé par le responsable : compté à l’heure d’origine', rejected: 'Refusé par le responsable : non compté' };
  }
  /* r22 employee#A2: the panel and each correction row are kept and updated by opId, so a
     refresh or an arriving decision never rebuilds them under an employee who is reading
     or has a row's button focused. Only a row that left the queue goes away. */
  var correctionView = null;
  function correctionWhen(item, lang) {
    var zone = lastData && lastData.store && lastData.store.timezone || 'Africa/Casablanca';
    return new Date(Number(item.at)).toLocaleString(lang === 'ar' ? 'ar-MA' : lang === 'en' ? 'en-GB' : 'fr-FR', { timeZone: (globalThis.KiwiZoneLaw?.effectiveZone(zone, Number(item.at)) || zone), year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  }
  function holdsFocus(el) { var active = document.activeElement; return !!(active && el && (el === active || (typeof el.contains === 'function' && el.contains(active)))); }
  function renderCorrections() {
    if (!document.createElement || !document.body) return;
    var container = document.getElementById('main-content');
    if (!container) return;
    var panel = document.getElementById('employee-punch-corrections');
    var view = correctionView && panel && panel === correctionView.panel ? correctionView : null;
    if (panel && !view) panel.remove();
    var items = queueOwner ? records(queueOwner).filter(needsCorrection) : [];
    if (!items.length && !recovery[queueOwner] && !persistence[queueOwner]) { if (view) view.panel.remove(); correctionView = null; return; }
    var lang = document.documentElement.lang, words = correctionWords(lang);
    if (!view) {
      panel = document.createElement('section');
      panel.id = 'employee-punch-corrections';
      panel.className = 'employee-punch-corrections';
      panel.tabIndex = -1;
      view = correctionView = { panel: panel, title: document.createElement('h2'), unreadable: document.createElement('p'), failure: document.createElement('p'), rows: {}, order: [] };
      view.unreadable.setAttribute('role', 'alert'); view.failure.setAttribute('role', 'alert');
      panel.appendChild(view.title); panel.appendChild(view.unreadable); panel.appendChild(view.failure);
      container.prepend(panel);
    }
    panel = view.panel;
    panel.setAttribute('aria-label', words.title);
    panel.dir = lang === 'ar' ? 'rtl' : 'ltr';
    view.title.textContent = words.title;
    view.unreadable.textContent = recovery[queueOwner] ? words.unreadable : ''; view.unreadable.hidden = !recovery[queueOwner];
    view.failure.textContent = persistence[queueOwner] ? words.persistence + persistence[queueOwner] : ''; view.failure.hidden = !persistence[queueOwner];
    var live = {};
    items.forEach(function (item) { live[String(item.opId)] = item; });
    var lostFocus = -1;
    view.order = view.order.filter(function (key, at) {
      if (live[key]) return true;
      if (lostFocus < 0 && holdsFocus(view.rows[key].row)) lostFocus = at;
      view.rows[key].row.remove(); delete view.rows[key];
      return false;
    });
    items.forEach(function (item) {
      var key = String(item.opId), cell = view.rows[key];
      if (!cell) {
        cell = view.rows[key] = { row: document.createElement('div'), label: document.createElement('p'), button: document.createElement('button'), state: document.createElement('p') };
        cell.button.type = 'button';
        cell.button.addEventListener('click', function () {
          var owner = queueOwner;
          saveTask(function () { return dropItem(owner, item.opId, { result: 'correction-dismissed' }); }).then(renderCorrections);
        });
        cell.row.appendChild(cell.label); cell.row.appendChild(cell.button); cell.row.appendChild(cell.state);
        panel.appendChild(cell.row); view.order.push(key);
      }
      var label = [item.kind === 'clock-in' ? words.in : words.out, correctionWhen(item, lang)].join(' · ');
      if (cell.label.textContent !== label) cell.label.textContent = label;
      if (cell.button.textContent !== words.dismiss) cell.button.textContent = words.dismiss;
      var state = item.decision === 'approved' ? words.approved : item.decision === 'rejected' ? words.rejected : item.reported === true ? words.sent : words.unsent;
      if (cell.state.textContent !== state) cell.state.textContent = state;
    });
    if (lostFocus >= 0) { var next = view.order.length && view.rows[view.order[Math.min(lostFocus, view.order.length - 1)]].button; try { (next || panel).focus({ preventScroll: true }); } catch (_) {} }
  }
  function loadQueue(owner) {
    return idb(owner).then(function (items) { copies[owner] = merge(records(owner), items || []); });
  }
  function writeQueue(owner, items) {
    var saved = false;
    // Les accusés empêchent une ancienne copie de ressusciter un geste déjà envoyé.
    items = merge(items, records(owner).filter(function (i) { return i.done || needsCorrection(i); }));
    // Un accusé de plus de 24 h ne protège plus rien (le serveur refuse au-delà de 12 h).
    var horizon = serverNow() - 86400000;
    items = items.filter(function (i) { return !i.done || Number(i.at) > horizon || (i.outcome && i.outcome.result === 'correction-dismissed'); });
    var pending = items.filter(function (i) { return !i.done; });
    try {
      if (recoveryBlocked[owner]) throw new Error('queue-recovery-required');
      var history = items.filter(function (i) { return i.done; });
      if (history.length) store().setItem(QUEUE_PREFIX + owner + ':outcomes', JSON.stringify(history));
      else store().removeItem(QUEUE_PREFIX + owner + ':outcomes');
      if (pending.length) store().setItem(QUEUE_PREFIX + owner, JSON.stringify(pending));
      else store().removeItem(QUEUE_PREFIX + owner);
      saved = true;
    } catch (_) { persistence[owner] = 'localStorage'; if (owner === queueOwner) renderCorrections(); }
    return idb(owner, items).then(function (stored) {
      persistence[owner] = [saved ? '' : 'localStorage', stored ? '' : 'IndexedDB'].filter(Boolean).join(', ');
      if (owner === queueOwner) renderCorrections();
      if (saved || stored) copies[owner] = items;
      return saved || !!stored;
    });
  }
  function dropItem(owner, opId, outcome) {
    var items = records(owner).map(function (i) { return i.opId === opId ? { opId: opId, at: i.at, kind: i.kind, done: true, outcome: outcome || null } : i; });
    return writeQueue(owner, items).then(function () { copies[owner] = items; });
  }
  function bodyFor(item) {
    var deviceId = item.deviceId || '';
    if (!deviceId) {
      try { deviceId = store().getItem('kiwiAttendanceDevice') || newOpId(); store().setItem('kiwiAttendanceDevice', deviceId); } catch (_) { deviceId = 'legacy-device'; }
    }
    return { capturedAt: Number(item.at) || 0, deviceId: deviceId, action: item.kind, attendanceCode: item.code || '', opId: item.opId, progress: item.progress || null,
      capturedAgoMs: Math.max(0, serverNow() - (Number(item.at) || serverNow())) };
  }
  // Réseau absent, serveur indisponible : on garde et on retente.
  /* 408 : le délai d'une requête n'est pas un refus du serveur. */
  function transient(err) { return !err || !err.status || err.status >= 500 || err.status === 408; }
  // Session absente ou trop d'essais : on garde aussi, sans perdre le geste.
  function keeps(err) { return transient(err) || err.status === 401 || (err.status === 429 && err.code !== 'too-many-punches'); }
  function notify(detail) {
    try { document.dispatchEvent(new CustomEvent('kiwi-employee-punch-queue', { detail: detail })); } catch (_) { console.warn("[employee-live] notify failed"); }
  }
  function schedule(delay) {
    if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
    retryTimer = setTimeout(function () { retryTimer = null; flush(); }, delay);
  }
  function runOnce() {
    var owner = queueOwner;
    if (!owner) return Promise.resolve();
    var sent = 0, approvals = 0, rejected = [];
    function step() {
      if (queueOwner !== owner) return Promise.resolve();
      var item = readQueue(owner)[0], stale = false;
      if (!item) { item = unreported(owner)[0]; stale = !!item; }
      if (!item) { lastBlock = null; return Promise.resolve(); }
      if (stale) {
        var report = bodyFor(item); report.attendanceCode = ''; report.progress = null;
        return call('POST', report).then(function () {
          return markReported(owner, item.opId, true).then(step);
        }, function (err) {
          if (keeps(err)) { lastBlock = err; return; }
          return markReported(owner, item.opId, 'refused').then(step);
        });
      }
      return call('POST', bodyFor(item)).then(function (data) {
        return dropItem(owner, item.opId, { result: data.pendingApproval ? 'approval' : 'sent' }).then(function () {
          outcomes[item.opId] = { data: data };
          if (data.pendingApproval) approvals++;
          sent++;
          return step();
        });
      }, function (err) {
        if (keeps(err)) { lastBlock = err; return; }
        // Refus définitif du serveur : retiré et signalé.
        return dropItem(owner, item.opId, { result: 'rejected', status: err.status, reason: ['attendance-code-invalid', 'attendance-capture-overlaps', 'attendance-shift-too-long', 'attendance-full', 'too-many-punches'].indexOf(err.code) >= 0 ? err.code : 'employee-request-failed' }).then(function () {
          outcomes[item.opId] = { error: err };
          rejected.push({ action: item.kind, error: err.code || 'employee-request-failed', at: item.at });
          return step();
        });
      });
    }
    return loadQueue(owner).then(step).then(function () {
      // The correction panel is display only: it must never stop a retry.
      try { renderCorrections(); } catch (_) { console.warn("[employee-live] step failed"); }
      var pending = readQueue(owner).length, retry = pending + unreported(owner).length;
      if (retry && lastBlock && lastBlock.status !== 401) {
        retryDelay = Math.min(300000, retryDelay ? retryDelay * 2 : 15000);
        schedule(retryDelay);
      } else if (!retry) retryDelay = 0;
      if (approvals && typeof window.toast === 'function') {
        var lang = document.documentElement.lang;
        window.toast(lang === 'ar' ? 'تم حفظ تسجيل الحضور لموافقة المسؤول' : lang === 'en' ? 'Punch kept for manager approval' : 'Pointage conservé pour validation du responsable', 4200);
      }
      if (sent || rejected.length) notify({ pending: pending, sent: approvals ? 0 : sent, approvals: approvals, rejected: rejected });
      if (sent && queueOwner === owner) call('GET').then(remember).catch(function () { console.warn("[employee-live] post-punch refresh failed"); });
    });
  }
  function flush() {
    flushing = flushing.then(runOnce, runOnce).catch(function () { console.warn("[employee-live] flush failed"); });
    return flushing;
  }
  function punch(kind, attendanceCode, progress, opId) {
    var item = { kind: kind, opId: opId || newOpId(), at: serverNow(), code: String(attendanceCode || ''), progress: progress || null };
    var owner = queueOwner;
    // Sans identité connue ni stockage durable : envoi direct, comme avant.
    if (!owner) return call('POST', bodyFor(item)).then(remember);
    return saveTask(function () {
      return loadQueue(owner).then(function () {
        return writeQueue(owner, readQueue(owner).concat([item]));
      });
    }).then(function (saved) {
      if (!saved) return call('POST', bodyFor(item)).then(remember);
      return flush().then(function () {
        var out = outcomes[item.opId];
        delete outcomes[item.opId];
        if (out && out.error) throw out.error;
        if (out) return remember(out.data);
        var err = lastBlock;
        // Session perdue ou essais épuisés : ce geste-ci est refusé à l'écran, comme avant.
        if (err && !transient(err)) return dropItem(owner, item.opId, { result: 'rejected', status: err.status, reason: err.status === 401 ? 'session-required' : 'rate-limited' }).then(function () { throw err; });
        notify({ pending: readQueue(owner).length, queued: kind });
        var open = lastData && lastData.attendance && lastData.attendance.open;
        return { ok: true, queued: true, action: kind,
          entry: kind === 'clock-in' ? { inTs: item.at, outTs: 0, pending: true } : Object.assign({}, open || {}, { outTs: item.at, pending: true }) };
      });
    });
  }
  try {
    window.addEventListener('online', function () { retryDelay = 0; schedule(0); });
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible' && queueOwner && readQueue(queueOwner).length) schedule(0); });
  } catch (_) { console.warn("[employee-live] punch failed"); }

  if (typeof MutationObserver === 'function') new MutationObserver(renderCorrections).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });

  window.KiwiEmployeePunchQueue = { recoveryCopies: recoveryCopies };
  window.KiwiEmployeeLive = {
    login: function (email, pin) {
      queueOwner = '';
      renderCorrections();
      return call('POST', { action: 'login', email: email, pin: pin }).then(function () { return call('GET'); }).then(remember);
    },
    refresh: function () { return call('GET').then(remember); },
    // Un geste, une identité : une arrivée ou un départ rejoué en retard ne compte jamais deux fois.
    clockIn: function (attendanceCode, opId) { return punch('clock-in', attendanceCode, null, opId); },
    clockOut: function (progress, attendanceCode, opId) { return punch('clock-out', attendanceCode, progress, opId); },
    punchOutcomes: function () { return queueOwner ? records(queueOwner).filter(function (i) { return i.done && i.outcome; }).map(function (i) { return { opId: i.opId, at: i.at, action: i.kind, outcome: Object.assign({}, i.outcome) }; }) : []; },
    pendingPunches: function () { return queueOwner ? readQueue(queueOwner).length : 0; },
    flushPunches: function () { return flush(); },
    requestPlanning: function (request) { return call('POST', Object.assign({ action: 'planning-request' }, request || {})); },
    cancelPlanningRequest: function (requestId) { return call('POST', { action: 'planning-request-cancel', requestId: requestId }); },
    claimOpenShift: function (shiftId) { return call('POST', { action: 'planning-open-shift-claim', shiftId: shiftId }); },
    requestShiftSwap: function (day) { return call('POST', { action: 'planning-swap-request', day: day }); },
    claimShiftSwap: function (requestId, offeredDay) { return call('POST', { action: 'planning-swap-claim', requestId: requestId, offeredDay: offeredDay }); },
    cancelPlanningOpportunity: function (id) { return call('POST', { action: 'planning-opportunity-cancel', requestId: id, shiftId: id }); },
    // Archive des notices antérieures au fil du planning, page par page.
    planningNoticesPage: function (offset) { return call('POST', { action: 'planning-notices-page', offset: Number(offset) || 0 }); },
    // Notifications du planning sur ce téléphone (app iOS, assets/employee-push.js).
    planningPush: function (on, token, lang) { return call('POST', { action: on ? 'push-register' : 'push-unregister', token: token, lang: lang || '' }); },
    /* Avant de fermer la session, on vide la file. Hors ligne avec des
       pointages en attente, la session reste ouverte côté serveur : c'est elle
       qui les enverra au retour du réseau. */
    logout: function () {
      var owner = queueOwner;
      /* Ce téléphone cesse de recevoir le planning de l'employé qui s'en va. */
      var pushed = ''; try { pushed = (JSON.parse(localStorage.getItem('kiwiEmployeePush') || 'null') || {}).token || ''; } catch (_) {}
      var unpush = pushed ? call('POST', { action: 'push-unregister', token: pushed }).then(function () { try { localStorage.removeItem('kiwiEmployeePush'); } catch (_) {} }, function () {}) : Promise.resolve();
      return unpush.then(function () { return flush(); }).then(function () {
        return call('POST', { action: 'logout' }).then(function (r) {
          if (queueOwner === owner) { queueOwner = ''; renderCorrections(); }
          return r;
        }, function (err) {
          var pending = owner ? readQueue(owner).length : 0;
          if (pending && !err.status) return { ok: false, pending: pending };
          throw err;
        });
      });
    },
    data: function () { return lastData; },
  };
  /* « Mes ventes » : la carte ne se charge que pour un vendeur à la commission
     (assets/serveur/my-commission.js), et seulement sur l'écran qui a les heures. */
  document.addEventListener('kiwi-employee-data', function (e) {
    if (!e || !e.detail || !e.detail.sellerCommission || !document.getElementById('kg-hours-card') || document.querySelector('script[data-my-commission]')) return;
    var s = document.createElement('script'); s.src = '/assets/serveur/my-commission.js?v=1'; s.setAttribute('data-my-commission', '');
    (document.head || document.body).appendChild(s);
  });
  // App native (Capacitor) : pas de service worker — le bundle embarqué est versionné par la release.
  var nativeApp = !!(window.Capacitor && typeof window.Capacitor.isNativePlatform === 'function' && window.Capacitor.isNativePlatform());
  if (!nativeApp && 'serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('/kiwi-sw.js?v=674').then(function (reg) {
        try { reg.update(); } catch (_) { console.warn("[employee-live] punch failed"); }
        if (window.KiwiPWAUpdate) window.KiwiPWAUpdate.watch(reg);
      }).catch(function () { console.warn("[employee-live] punch failed"); });
    });
  }
})();
