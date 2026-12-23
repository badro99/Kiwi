(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.KiwiBriefingPersistence = factory();
}(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  function createPersistence(deps) {
  var slug = deps.slug, localKey = deps.localKey, validSettings = deps.validSettings;
  var render = deps.render, compute = deps.compute, isReal = deps.isReal, localStorage = deps.localStorage;
  var LIMITS = deps.limits, MAX_DAYS = 370, CLOCK_SKEW = 86400000, FEATURE = 'briefing';
  var doc = { days: [] }, docSlug = '', localKept = true, cloud = null, corrupt = {};
  function stableJSON(value) {
    if (!value || typeof value !== 'object') return JSON.stringify(value);
    if (Array.isArray(value)) return '[' + value.map(stableJSON).join(',') + ']';
    return '{' + Object.keys(value).sort().map(function (key) {
      return JSON.stringify(key) + ':' + stableJSON(value[key]);
    }).join(',') + '}';
  }
  function safeDoc(value, venue) {
    value = value && typeof value === 'object' ? value : {};
    venue = venue == null ? slug() : String(venue);
    /* A day record must look like one: a string id, a YYYY-MM-DD business day,
       a lines array when it has lines, and an edit clock that is a finite number.
       A clock past the trusted one (plus the skew the settings clocks allow) is a
       broken device clock: it is pulled back to now, so it cannot sort above every
       honest record and win the day for good. */
    var nowMs = Date.now();
    var days = Array.isArray(value.days) ? value.days.filter(function (x) {
      return x && typeof x === 'object' && (typeof x.id === 'string' || typeof x.id === 'number') && String(x.id)
        && typeof x.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x.day)
        && (x.lines == null || Array.isArray(x.lines)) && venue && x.venue === venue;
    }).map(function (x) {
      var at = Number(x.updatedAt);
      if (!Number.isFinite(at) || at < 0) at = 0;
      else if (at > nowMs + CLOCK_SKEW) at = nowMs;
      return at === x.updatedAt ? x : Object.assign({}, x, { updatedAt: at });
    }) : [];
    days.sort(function (a, b) {
      var clock = (+b.updatedAt || 0) - (+a.updatedAt || 0);
      if (clock) return clock;
      var left = stableJSON(a), right = stableJSON(b);
      return left < right ? -1 : left > right ? 1 : 0;
    });
    var seen = Object.create(null);
    var settings = validSettings(value.settings), clocks = {};
    Object.keys(settings).forEach(function (key) {
      var at = value.settingsFieldsAt && value.settingsFieldsAt[key];
      var clock = typeof at === 'number' && Number.isFinite(at) ? at : Number(value.settingsAt) || 0;
      /* A field clock is Lamport: an edit lands at max(now, previous + 1), so two
         edits in one millisecond legitimately sit just past Date.now(). Only a
         clock far in the future (a broken device clock) is discarded. */
      clocks[key] = clock > Date.now() + CLOCK_SKEW ? 0 : clock;
    });
    /* One record per business day (the most recently edited wins), then the
       retention keeps the most recent BUSINESS days, not the most recently
       edited ones: reopening an old briefing must not displace a newer day. */
    /* The day's record is chosen whole, but what the cashier did to a card is
       not: two devices that each handled a different card of the same day keep
       both acknowledgements (per card, the latest time), whichever record wins. */
    var states = Object.create(null);
    days.forEach(function (row) {
      var bucket = states[row.day] || (states[row.day] = { handled: {}, dismissed: {} });
      ['handled', 'dismissed'].forEach(function (field) {
        var map = row[field];
        if (!map || typeof map !== 'object' || Array.isArray(map)) return;
        Object.keys(map).forEach(function (id) {
          var at = +map[id] || 0;
          if (!(id in bucket[field]) || at > bucket[field][id]) bucket[field][id] = at;
        });
      });
    });
    var perDay = days.filter(function (row) {
      if (seen[row.day]) return false;
      seen[row.day] = true; return true;
    }).map(function (row) {
      var bucket = states[row.day], next = Object.assign({}, row);
      if (Object.keys(bucket.handled).length || row.handled) next.handled = bucket.handled;
      if (Object.keys(bucket.dismissed).length || row.dismissed) next.dismissed = bucket.dismissed;
      return next;
    });
    var keepDays = Object.create(null);
    perDay.map(function (row) { return String(row.day); }).sort().reverse().slice(0, MAX_DAYS).forEach(function (d) { keepDays[d] = true; });
    return { settings: settings, settingsAt: Number(value.settingsAt) || 0, settingsFieldsAt: clocks, days: perDay.filter(function (row) { return keepDays[String(row.day)]; }) };
  }
  /* r22 briefing#B0 · an unreadable briefing (a write cut by a full quota, another
     version) held the cards the cashier handled. Its raw bytes are set aside under
     <key>:corrupt:<hash> before any write, announced (kiwi:briefing-corrupt) and
     listed by assets/queue-recovery.js; while that copy has no room on the device,
     the unreadable original is not overwritten. */
  function quarantine(key, raw) {
    if (raw == null) return;
    var sum = 0; for (var i = 0; i < raw.length; i++) sum = (sum * 31 + raw.charCodeAt(i)) | 0;
    var id = key + ':corrupt:' + (sum >>> 0), kept = 'memory';
    if (corrupt[key] && corrupt[key].key === id) return;
    try { localStorage.setItem(id, raw); kept = 'local'; } catch (_) {}
    corrupt[key] = { key: id, raw: raw, kept: kept };
    try { if (deps.canDispatch && deps.canDispatch()) deps.dispatch({ store: 'briefing', key: key, durable: false, corrupt: true, kept: kept }); } catch (_) {}
    try { if (typeof window !== 'undefined' && window.dispatchEvent) window.dispatchEvent(new CustomEvent('kiwi:briefing-corrupt', { detail: { key: id, doc: key, kept: kept } })); } catch (_) {}
  }
  function recoveryCopies(key, acknowledge) {
    var rows = Object.keys(corrupt).map(function (doc) { var c = corrupt[doc]; return { key: c.key, doc: doc, kept: c.kept, raw: c.raw }; });
    var stored = []; try { stored = (deps.keys ? deps.keys() : Object.keys(globalThis.localStorage || {})) || []; } catch (_) {}
    stored.forEach(function (k) {
      var m = /^(.+):corrupt:\d+$/.exec(String(k));
      if (!m || m[1].indexOf('kiwi:' + FEATURE + ':') !== 0 || rows.some(function (r) { return r.key === k; })) return;
      var raw = null; try { raw = localStorage.getItem(k); } catch (_) {}
      if (raw != null) rows.push({ key: k, doc: m[1], kept: 'local', raw: raw });
    });
    if (key === undefined) return rows.map(function (r) { return { key: r.key, doc: r.doc, kept: r.kept, bytes: 2 * (r.key.length + r.raw.length) }; });
    var row = rows.filter(function (r) { return r.key === key; })[0];
    if (!row) return null;
    if (acknowledge) { if (corrupt[row.doc] && corrupt[row.doc].key === key) delete corrupt[row.doc]; try { localStorage.removeItem(key); } catch (_) {} }
    return row.raw;
  }
  function readLocal() {
    var venue = slug();
    docSlug = venue;
    if (!venue) return { days: [] };
    var key = localKey(), raw = null;
    try { raw = localStorage.getItem(key); } catch (_) { localKept = false; return { days: [], error: 'local-read-unavailable' }; }
    try { var parsed = raw === null ? { days: [] } : JSON.parse(raw); if (!parsed || !Array.isArray(parsed.days)) throw new Error('invalid-document'); localKept = true; return safeDoc(parsed, venue); }
    catch (_) { quarantine(key, raw); localKept = false; return { days: [], error: 'local-read-unavailable' }; }
  }
  function own() {
    if (docSlug !== slug()) doc = readLocal();
    return doc;
  }
  function writeLocal(value) {
    var venue = slug();
    doc = safeDoc(value, venue); docSlug = venue;
    if (venue) {
      var ok = false;
      var guard = corrupt[localKey()];
      if (!(guard && guard.kept !== 'local')) { try { localStorage.setItem(localKey(), JSON.stringify(doc)); ok = true; } catch (_) { console.warn("[briefing] writeLocal failed"); } }
      var was = localKept;
      localKept = ok;
      if (!(ok && was)) {
        try {
          if (deps.canDispatch()) {
            deps.dispatch({ store: 'briefing', key: localKey(), durable: ok });
          }
        } catch (_) { console.warn("[briefing] writeLocal failed"); }
      }
    }
    render();
  }
  function mergeDocs(a, b) {
    var left = safeDoc(a), right = safeDoc(b);
    var settings = {}, clocks = {};
    Object.keys(LIMITS).forEach(function (key) {
      var la = left.settingsFieldsAt[key], ra = right.settingsFieldsAt[key];
      var chosen = la == null ? right : ra == null ? left : la > ra ? left : la < ra ? right : stableJSON(left.settings[key]) > stableJSON(right.settings[key]) ? left : right;
      if (chosen.settings[key] != null) { settings[key] = chosen.settings[key]; clocks[key] = chosen.settingsFieldsAt[key]; }
    });
    return safeDoc({ days: left.days.concat(right.days), settings: settings, settingsFieldsAt: clocks, settingsAt: Math.max(left.settingsAt, right.settingsAt) });
  }
  /* A store awaiting activation cannot write its briefing (the server refuses
     every operational document until Kiwi activates it). Asking anyway was a
     refused POST per recompute and a « copie cloud non confirmée » warning on a
     shop that has nothing wrong. The day stays on this device until then. */
  function held() {
    try {
      if (typeof window === 'undefined') return false;
      /* Juste après un changement d'établissement, KiwiSubscription parle
       * encore de l'ancien : le registre des magasins sait déjà. */
      var V = window.KiwiVenue;
      if (V && typeof V.isPendingVenue === 'function' && typeof V.getVenue === 'function' && V.isPendingVenue(V.getVenue())) return true;
      var S = window.KiwiSubscription; return !!(S && typeof S.active === 'function' && !S.active());
    }
    catch (_) { return false; }
  }
  /* Un envoi à la fois. Deux calculs rapprochés partaient ensemble : le second revenait « occupé »,
     sa note « à renvoyer » restait, et la carte disait « Copie cloud non confirmée » alors que le
     serveur avait tout. Ce qui change pendant le trajet part au suivant, une fois. */
  var trips = {};
  function traveling() { var t = trips[localKey() + ':cloud-save']; return !!(t && (t.waiting || t.sending)); }
  function confirmed(key, id) {
    try { if (!id || localStorage.getItem(key) === id) localStorage.removeItem(key); } catch (_) { console.warn("[briefing] save failed"); }
  }
  function save() {
    writeLocal(doc);
    if (held()) return Promise.resolve({ ok: false, error: 'pending-activation' });
    var key = localKey() + ':cloud-save', venue = slug(), trip = trips[key] || (trips[key] = {});
    trip.mark = String(Date.now()) + ':' + Math.random().toString(36).slice(2);
    try { localStorage.setItem(key, trip.mark); } catch (_) { localKept = false; }
    if (!trip.waiting) {
      var mine = trip.waiting = Promise.resolve(trip.sending).then(function () {
        var id = trip.mark, handle = cloud;
        trip.waiting = null; trip.sending = mine;
        return Promise.resolve().then(function () {
          if (!handle) throw new Error('cloud-unavailable');
          return handle.bind();
        }).then(function () {
          if (venue !== slug()) throw new Error('venue-changed');
          return handle.pushNow();
        }).then(function (result) {
          if (!result || !result.ok) throw new Error('cloud-unconfirmed');
          confirmed(key, id); return { ok: true, id: id };
        }).catch(function () { return { ok: false, id: id, error: 'cloud-unconfirmed' }; })
          .then(function (result) { if (trip.sending === mine) trip.sending = null; render(); return result; });
      });
    }
    render();
    return trip.waiting;
  }
  function attachCloud() {
    if (cloud || !isReal() || !slug() || !deps.cloudDoc() || !deps.cloudDoc().attach) return;
    cloud = deps.cloudDoc().attach({
      feature: FEATURE, slug: slug, localKey: localKey,
      read: function () { return safeDoc(own()); }, write: writeLocal, merge: mergeDocs,
      isEmpty: function (x) { return !x || (!(x.days || []).length && !Object.keys(x.settings || {}).length); },
      canPush: function () { return !held(); }, durable: function () { return localKept; },
      onPulled: function () { compute(); },
      /* Reparti tout seul après un « occupé » ou une coupure, et accepté : la note s'en va aussi. */
      onPushed: function (sent) { if (stableJSON(safeDoc(sent)) === stableJSON(safeDoc(own()))) { confirmed(localKey() + ':cloud-save'); render(); } }
    });
  }
  last = recoveryCopies;
  return { own: own, writeLocal: writeLocal, recoveryCopies: recoveryCopies, mergeDocs: mergeDocs, save: save, attachCloud: attachCloud, reload: function () { doc = readLocal(); }, bind: function () { return cloud && cloud.bind ? cloud.bind() : false; }, durable: function () { return localKept; }, cloudFailed: function () { try { return !localKept || (!held() && !traveling() && !!localStorage.getItem(localKey() + ':cloud-save')); } catch (_) { localKept = false; return true; } } };
  }
  /* The page's briefing copies, at the contract of the recovery panel (assets/queue-recovery.js). */
  var last = null;
  return { createPersistence: createPersistence, recoveryCopies: function (key, acknowledge) { return last ? last(key, acknowledge) : (key === undefined ? [] : null); } };
}));
