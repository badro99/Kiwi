/* Kiwi Offline DB — durable, tenant-scoped command outbox.
 *
 * Dexie is deliberately hidden behind this small API. Feature modules enqueue
 * business commands; they never depend on IndexedDB tables or Dexie itself.
 * That keeps migrations possible and prevents one merchant, tab or vertical
 * from replaying another merchant's work.
 *
 * Invariants:
 *   - command ids are stable and unique (retrying cannot duplicate an action)
 *   - every row carries an explicit tenant and channel
 *   - one sender owns a short lease; another tab cannot send the same row
 *   - permanent rejections remain inspectable instead of blocking the queue
 *   - legacy localStorage queues are removed only after a committed migration
 */
(function () {
  'use strict';

  var Dexie = window.Dexie;
  var DB_NAME = 'kiwi-runtime-v1';
  var LEASE_MS = 30000;
  var MAX_ATTEMPTS = 1000;
  var db = null;
  var openError = null;
  var listeners = new Set();
  var instanceId = Math.random().toString(36).slice(2);
  var channel = null;
  try { if (window.BroadcastChannel) channel = new BroadcastChannel('kiwi-outbox-v1'); } catch (_) {}

  function cleanPart(value, max) {
    return String(value == null ? '' : value).trim().slice(0, max || 96);
  }
  function now() { return Date.now(); }
  function clone(value) {
    try { return structuredClone(value); }
    catch (_) { return JSON.parse(JSON.stringify(value)); }
  }
  function token() {
    try { return window.crypto.randomUUID(); }
    catch (_) { return now() + '-' + Math.random().toString(36).slice(2); }
  }
  function signal(detail, remote) {
    detail = detail || {};
    listeners.forEach(function (fn) { try { fn(detail); } catch (_) {} });
    try { window.dispatchEvent(new CustomEvent('kiwi:outbox', { detail: detail })); } catch (_) {}
    if (!remote) {
      try { if (channel) channel.postMessage({ source: instanceId, detail: detail }); } catch (_) {}
    }
  }
  if (channel) channel.onmessage = function (event) {
    var message = event && event.data;
    if (!message || message.source === instanceId) return;
    signal(message.detail || { type: 'change' }, true);
  };
  function assertScope(tenant, channel) {
    tenant = cleanPart(tenant, 96);
    channel = cleanPart(channel, 48);
    if (!tenant || !channel) throw new Error('KiwiOffline requires an explicit tenant and channel');
    return { tenant: tenant, channel: channel };
  }
  function assertId(id) {
    id = cleanPart(id, 128);
    if (!id) throw new Error('KiwiOffline requires a stable command id');
    return id;
  }

  if (Dexie) {
    db = new Dexie(DB_NAME);
    db.version(1).stores({
      outbox: '&id, tenant, channel, [tenant+channel], state, nextAt, createdAt, leaseUntil, updatedAt',
      meta: '&key, updatedAt',
    });
  } else {
    openError = new Error('Dexie is unavailable');
  }

  var readyPromise = db ? db.open().then(function () {
    /* Persistent storage is a best-effort durability improvement. Browsers may
       decline it; the outbox remains valid IndexedDB either way. */
    try {
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
    } catch (_) {}
    return true;
  }).catch(function (err) {
    openError = err || new Error('IndexedDB could not be opened');
    return false;
  }) : Promise.resolve(false);

  function ready() { return readyPromise; }
  function available() { return !!db && !openError; }

  /* LA CONNEXION PERDUE SE REPREND (Browse, 25 nov. 2026). Une tablette qui
   * dort, un navigateur qui recycle son processus IndexedDB : la base ouverte
   * au chargement devient inutilisable (« Connection to Indexed Database
   * server lost », DatabaseClosedError, transaction expirée) et chaque appel
   * échouait jusqu'au prochain rechargement de la page. Au comptoir, cela
   * donnait « Fermeture de table non protégée » à chaque sondage. On rouvre
   * la base une fois et on rejoue l'opération : chacune est une transaction
   * entière, idempotente par son id, donc rejouer est sûr. Une base qui n'a
   * jamais pu s'ouvrir réessaie aussi, au plus toutes les 30 s. */
  var LOST = /server lost|DatabaseClosed|InvalidState|connection is closing|UnknownError|TimeoutError|timed out|backing store|Database deleted/i;
  var reopenedAt = 0, epoch = 0, reopening = null;
  /* UNE SEULE REPRISE À LA FOIS (iPad, 18-22 déc. 2026). Au réveil, la lecture
   * de la file, son compte et la fermeture de table échouent ensemble : chaque
   * appel fermait la base que l'autre venait de rouvrir, et le dernier servi
   * recevait « Database has been closed ». `seen` est la connexion dont l'appel
   * s'est servi : si elle a été remplacée depuis, il rejoue sans la refermer. */
  function reopen(seen) {
    if (!db) return Promise.resolve(false);
    if (reopening) return reopening;
    if (seen !== undefined && seen !== epoch && !openError) return Promise.resolve(true);
    reopenedAt = now();
    epoch++;
    try { db.close(); } catch (_) {}
    reopening = readyPromise = db.open().then(function () { openError = null; return true; })
      .catch(function (err) { openError = err || new Error('IndexedDB could not be opened'); return false; })
      .then(function (ok) { reopening = null; return ok; });
    return readyPromise;
  }
  function lost(err) {
    return LOST.test(String((err && err.name) || '') + ' ' + String((err && err.message) || err || ''));
  }
  function guarded(run) {
    var seen = epoch;
    function attempt() {
      return ready().then(function (ok) {
        if (!ok) throw openError || new Error('Offline database unavailable');
        seen = epoch;
        return run();
      });
    }
    function again(err) {
      var neverOpened = !!db && openError && now() - reopenedAt > 30000;
      if (!db || !(lost(err) || neverOpened)) throw err;
      return reopen(seen).then(function (ok) {
        if (!ok) throw err;
        signal({ type: 'reconnected' });
        return attempt();
      });
    }
    /* Le service IndexedDB de l'iPad redémarre parfois après la page : une base
     * rouverte trop tôt est refusée une seconde fois. Un dernier essai, une
     * demi-seconde plus tard, puis l'appelant prend son chemin de secours. */
    return attempt().catch(again).catch(function (err) {
      if (!db || !lost(err)) throw err;
      return new Promise(function (resolve) { setTimeout(resolve, 500); }).then(function () { return again(err); });
    });
  }

  function enqueue(channel, tenant, payload, opts) {
    opts = opts || {};
    var scope;
    try { scope = assertScope(tenant, channel); }
    catch (err) { return Promise.reject(err); }
    var id;
    try { id = assertId(opts.id || (payload && payload.id)); }
    catch (err) { return Promise.reject(err); }
    return guarded(function () {
      return db.transaction('rw', db.outbox, function () {
        return db.outbox.get(id).then(function (existing) {
          if (existing) {
            /* The id is global by design. A collision across tenants is not a
               duplicate we can accept: it is an ownership error. */
            if (existing.tenant !== scope.tenant || existing.channel !== scope.channel) {
              throw new Error('Outbox id already belongs to another scope');
            }
            /* A refund approval is deliberately short-lived. If the till was
               offline past its expiry, the manager re-authorises the SAME
               immutable refund and we replace only that queued command's
               capability. The stable id, tenant and channel cannot change. */
            if (opts.replaceExisting) {
              var refreshedAt = now();
              return db.outbox.update(id, {
                payload: clone(payload), state: 'pending', attempts: 0,
                updatedAt: refreshedAt, nextAt: refreshedAt,
                leaseToken: '', leaseUntil: 0, lastStatus: 0, lastError: '', lastAttemptAt: 0,
              }).then(function () {
                signal({ type: 'replace', tenant: scope.tenant, channel: scope.channel, id: id });
                return { ok: true, duplicate: true, replaced: true, id: id };
              });
            }
            return { ok: true, duplicate: true, id: id };
          }
          var at = now();
          return db.outbox.add({
            id: id,
            tenant: scope.tenant,
            channel: scope.channel,
            payload: clone(payload),
            state: 'pending',
            attempts: 0,
            createdAt: Number(opts.createdAt) || at,
            updatedAt: at,
            nextAt: at,
            leaseToken: '',
            leaseUntil: 0,
            lastStatus: 0,
            lastError: '',
            lastAttemptAt: 0,
          }).then(function () {
            signal({ type: 'enqueue', tenant: scope.tenant, channel: scope.channel, id: id });
            return { ok: true, duplicate: false, id: id };
          });
        });
      });
    });
  }

  function claim(channel, tenant, opts) {
    opts = opts || {};
    var scope;
    try { scope = assertScope(tenant, channel); }
    catch (err) { return Promise.reject(err); }
    return guarded(function () {
      return db.transaction('rw', db.outbox, function () {
        var at = now();
        return db.outbox.where('[tenant+channel]').equals([scope.tenant, scope.channel]).toArray().then(function (rows) {
          rows = rows.filter(function (row) {
            return row && (row.state === 'pending' && (opts.force || (+row.nextAt || 0) <= at)
              || row.state === 'sending' && (opts.force || (+row.leaseUntil || 0) <= at));
          }).sort(function (a, b) { return (+a.createdAt || 0) - (+b.createdAt || 0); });
          var row = rows[0];
          if (!row) return null;
          var lease = token();
          return db.outbox.update(row.id, {
            state: 'sending', leaseToken: lease, leaseUntil: at + LEASE_MS, updatedAt: at,
            lastAttemptAt: at,
          }).then(function () {
            row.state = 'sending';
            row.leaseToken = lease;
            row.leaseUntil = at + LEASE_MS;
            row.lastAttemptAt = at;
            return row;
          });
        });
      });
    });
  }

  function acknowledge(id, leaseToken) {
    id = assertId(id);
    return guarded(function () {
      return db.transaction('rw', db.outbox, function () {
        return db.outbox.get(id).then(function (row) {
          if (!row) return false;
          if (leaseToken && row.leaseToken !== leaseToken) return false;
          return db.outbox.delete(id).then(function () {
            signal({ type: 'ack', tenant: row.tenant, channel: row.channel, id: id });
            return true;
          });
        });
      });
    });
  }

  function reject(id, leaseToken, opts) {
    id = assertId(id);
    opts = opts || {};
    return guarded(function () {
      return db.transaction('rw', db.outbox, function () {
        return db.outbox.get(id).then(function (row) {
          if (!row || leaseToken && row.leaseToken !== leaseToken) return false;
          var attempts = Math.min(MAX_ATTEMPTS, (+row.attempts || 0) + 1);
          var permanent = !!opts.permanent;
          /* 2s, 4s, 8s … capped at five minutes. The first successful online
             event still asks the transport to flush immediately. */
          var delay = Math.min(300000, 1000 * Math.pow(2, Math.min(8, attempts)));
          return db.outbox.update(id, {
            state: permanent ? 'blocked' : 'pending',
            attempts: attempts,
            nextAt: permanent ? Number.MAX_SAFE_INTEGER : now() + delay,
            updatedAt: now(),
            leaseToken: '',
            leaseUntil: 0,
            lastStatus: Math.max(0, Math.min(999, +opts.status || 0)),
            lastError: cleanPart(opts.error || '', 180),
          }).then(function () {
            signal({ type: permanent ? 'blocked' : 'retry', tenant: row.tenant, channel: row.channel, id: id });
            return true;
          });
        });
      });
    });
  }

  /* Z reconciliation may prove a blocked financial receipt is absent remotely.
   * Re-arm the SAME immutable command; never replace its money, tenant, channel
   * or id with a reconstruction from a report total. A live sender's lease is
   * not touched. This is deliberately separate from force-claiming due work. */
  function reactivate(channel, tenant, id, permit) {
    var scope = assertScope(tenant, channel);
    id = assertId(id);
    return ready().then(function (ok) {
      if (!ok) throw openError || new Error('Offline database unavailable');
      return db.transaction('rw', db.outbox, function () {
        return db.outbox.get(id).then(function (row) {
          if (!row) return false;
          if (row.tenant !== scope.tenant || row.channel !== scope.channel) {
            throw new Error('Outbox id already belongs to another scope');
          }
          if (row.state !== 'blocked') return false;
          if (!permit || permit.id !== id || permit.merchant !== scope.tenant
            || permit.changed !== 'visit-rule-relaxed' || !permit.comparisonId
            || permit.reason !== row.lastError || Number(permit.status) !== Number(row.lastStatus)
            || !['table-session-missing','service-session-table-mismatch','open-service-session-required','send-order-before-payment'].includes(permit.reason)
            || ![404,409].includes(Number(permit.status))
            || row.lastReactivatedComparison === permit.comparisonId
            || !Number.isSafeInteger(permit.comparedAt) || permit.comparedAt <= (row.lastReactivatedAt || 0)) return false;
          var at = now();
          return db.outbox.update(id, {
            state: 'pending', nextAt: at, updatedAt: at,
            lastReactivatedComparison: permit.comparisonId, lastReactivatedAt: permit.comparedAt,
            attempts: 0, lastStatus: 0, lastError: '',
          }).then(function () {
            signal({ type: 'reactivate', tenant: scope.tenant, channel: scope.channel, id: id });
            return true;
          });
        });
      });
    });
  }

  function list(channel, tenant) {
    var scope = assertScope(tenant, channel);
    return guarded(function () {
      return db.outbox.where('[tenant+channel]').equals([scope.tenant, scope.channel]).sortBy('createdAt');
    });
  }

  // Only a scoped blocked row can be marked as held or retired by settlement.
  function quarantineState(channel, tenant, id, settled) {
    return ready().then(function (ok) {
      if (!ok) return false;
      return db.transaction('rw', db.outbox, function () {
        return db.outbox.get(id).then(function (row) {
          if (!row || row.channel !== channel || row.tenant !== tenant || row.state !== 'blocked') return false;
          if (settled) return db.outbox.delete(id).then(function () { return true; });
          row.payload._serverHeld = true;
          return db.outbox.put(row).then(function () { return true; });
        });
      });
    }).then(function (changed) {
      if (changed) signal({ type: 'quarantine', tenant: tenant, channel: channel, id: id });
      return changed;
    });
  }

  function stats(channel, tenant) {
    return list(channel, tenant).then(function (rows) {
      return rows.reduce(function (out, row) {
        out.total++;
        if (row.state === 'blocked') {
          if (!(row.payload || {})._serverHeld) out.blocked++;
          else out.held++;
          var p = row.payload || {};
          out.blockedEntries.push({ id: row.id, amountCents: Number(p.amountCents) || Math.round(Number(p.amount) * 100) || 0,
            method: String(p.method || ''), ts: Number(p.ts) || row.createdAt,
            reason: row.lastError || 'unknown', status: Number(row.lastStatus) || 0, table: String(p.table || '') });
        }
        else out.pending++;
        if (row.state === 'sending') out.sending++;
        if (row.lastStatus) out.lastStatus = row.lastStatus;
        if (row.lastError) out.lastError = row.lastError;
        if ((+row.lastAttemptAt || 0) > out.lastAttemptAt) out.lastAttemptAt = +row.lastAttemptAt;
        if (!out.oldestPendingAt || (+row.createdAt || 0) < out.oldestPendingAt) out.oldestPendingAt = +row.createdAt || 0;
        return out;
      }, { blockedEntries: [], pending: 0, blocked: 0, held: 0, sending: 0, total: 0, storageError: false, lastStatus: 0, lastError: '', lastAttemptAt: 0, oldestPendingAt: 0 });
    }).catch(function () {
      return { blockedEntries: [], pending: 0, blocked: 0, held: 0, sending: 0, total: 0, storageError: true, lastStatus: 0, lastError: '', lastAttemptAt: 0, oldestPendingAt: 0 };
    });
  }

  function migrateLegacy(storageKey, channel, mapRow) {
    var rows;
    try { rows = JSON.parse(localStorage.getItem(storageKey) || '[]'); }
    catch (_) { rows = []; }
    if (!Array.isArray(rows) || !rows.length) return ready().then(function () { return 0; });
    return ready().then(function (ok) {
      if (!ok) throw openError || new Error('Offline database unavailable');
      var records = rows.map(function (row) {
        var mapped = mapRow ? mapRow(row) : row;
        /* A row we cannot identify must stay in the legacy queue for support;
           silently skipping it and then deleting the source would be loss. */
        if (!mapped) throw new Error('Legacy outbox contains an unscoped command');
        var scope = assertScope(mapped.tenant, channel);
        var payload = mapped.payload || mapped;
        return {
          id: assertId(mapped.id || (payload && payload.id)),
          tenant: scope.tenant,
          channel: scope.channel,
          payload: clone(payload),
          state: mapped.blocked || mapped._blocked ? 'blocked' : 'pending',
          attempts: 0,
          createdAt: +mapped.createdAt || +(payload && payload.ts) || now(),
          updatedAt: now(),
          nextAt: mapped.blocked || mapped._blocked ? Number.MAX_SAFE_INTEGER : now(),
          leaseToken: '', leaseUntil: 0,
          lastStatus: +(mapped.status || mapped._status) || 0,
          lastError: cleanPart(mapped.error || mapped._error || '', 180),
          lastReactivatedComparison: mapped.lastReactivatedComparison || '', lastReactivatedAt: Number(mapped.lastReactivatedAt) || 0,
          lastAttemptAt: 0,
        };
      });
      return db.transaction('rw', db.outbox, function () {
        return Promise.all(records.map(function (record) {
          return db.outbox.get(record.id).then(function (existing) {
            if (existing && (existing.tenant !== record.tenant || existing.channel !== record.channel)) {
              throw new Error('Legacy outbox id belongs to another scope');
            }
            return existing ? false : db.outbox.add(record).then(function () { return true; });
          });
        }));
      }).then(function (added) {
        /* This is the commit marker: only a completed transaction may retire
           the legacy queue. A crash before here leaves the original untouched. */
        localStorage.removeItem(storageKey);
        signal({ type: 'migrate', channel: channel, count: added.filter(Boolean).length });
        return added.filter(Boolean).length;
      });
    });
  }

  /* A small durable shelf beside the outbox, for state that must outlive a
     full localStorage (whose quota is a few megabytes, IndexedDB's is far
     larger). The till keeps its "recorded here, not yet queued" sales in it
     (kiwi-caisse.html, held sales). Both calls resolve; neither throws. */
  function getMeta(key) {
    key = cleanPart(key, 160);
    if (!key) return Promise.resolve(null);
    return ready().then(function (ok) {
      if (!ok) return null;
      return db.meta.get(key).then(function (row) { return row ? clone(row.value) : null; });
    }).catch(function () { return null; });
  }
  function putMeta(key, value) {
    key = cleanPart(key, 160);
    if (!key) return Promise.resolve(false);
    return ready().then(function (ok) {
      if (!ok) return false;
      return db.meta.put({ key: key, value: clone(value), updatedAt: now() }).then(function () { return true; });
    }).catch(function () { return false; });
  }

  function subscribe(fn) {
    listeners.add(fn);
    return function () { listeners.delete(fn); };
  }

  window.KiwiOffline = {
    version: 1,
    ready: ready,
    available: available,
    error: function () { return openError; },
    enqueue: enqueue,
    claim: claim,
    acknowledge: acknowledge,
    reject: reject,
    reactivate: reactivate,
    list: list,
    stats: stats,
    /* Rouvre la base sans attendre une erreur reconnue (live-link/queue-store.js
       › dbRetrySoon, une fois par minute tant que la file ne se lit pas). */
    reconnect: function () { return reopen(); },
    quarantineState: quarantineState,
    migrateLegacy: migrateLegacy,
    getMeta: getMeta,
    putMeta: putMeta,
    subscribe: subscribe,
  };
})();
