/* Transports imprimante. Enregistrement inerte, initialisation par le noyau. */
(function () {
  'use strict';
  window.__kiwiPrinterTransports = function (core) {
  var getConfig = core.getConfig;
  var setConfig = core.setConfig;
  var currentMerchantKey = core.currentMerchantKey;
  var ls = core.ls;
  var set = core.set;
  var fallbackNotice = core.fallbackNotice;
  var noteBridgeState = core.noteBridgeState;
  var getStationConfig = core.getStationConfig;
  /* transport-part:0 */
  /* The bridge's own port. 9110 is the default, but on a Windows till it is not
   * guaranteed free · and the bridge exits when the port is taken, which on
   * Windows means a console flash the owner never sees, then "pont non détecté"
   * with no way forward. So the shop can start it on another port
   * (KIWI_BRIDGE_PORT, see the .cmd on /printer) and we FIND it instead of
   * insisting on 9110. The winning port is remembered so later loads go straight
   * to it and we never scan again. */
  var BRIDGE_PORTS = [9110, 9111, 9112, 9113, 9114];
  var PORT_KEY = 'kiwiBridgePort';
  var bridgePort = 0;
  var bridgeCapability = '';
  var bridgeMode = 'unknown';
  var localBridge = '';   // '' : pas encore cherché sur cet appareil ; 'up' ; 'down'
  var secureBridgeSeen = false;
  var SECURE_BRIDGE_KEY = 'kiwiBridgeCapabilityRequired';
  function bridgeBase(p) { return 'http://127.0.0.1:' + (p || bridgePort || BRIDGE_PORTS[0]); }
  var BRIDGE_URL = bridgeBase();   // kept for compatibility; prefer bridgeBase()
  /* /transport-part:0 */
  /* transport-part:1 */
  var lastTiming = null;
  var nativeFailureCount = 0;
  var nativeDiscoveryPending = false;
  var nativeDiscoveryRunning = false;

  /* /transport-part:1 */
  /* transport-part:2 */
  // ── bridge transport ───────────────────────────────────────────────────────
  function withTimeout(promise, ms) {
    var ctrl = new AbortController();
    var t = setTimeout(function () { ctrl.abort(); }, ms);
    return { signal: ctrl.signal, done: function () { clearTimeout(t); } };
  }

  function bridgeHeaders(extra) {
    var headers = Object.assign({}, extra || {});
    if (bridgeCapability) headers['X-Kiwi-Bridge-Capability'] = bridgeCapability;
    return headers;
  }

  function bridgeTarget(target) {
    var cfg = getConfig();
    if (target && target.osPrinter) return { osPrinter: String(target.osPrinter) };
    if (target && target.ip) return { ip: String(target.ip), port: Number(target.port) || 9100 };
    if (cfg.osPrinter) return { osPrinter: cfg.osPrinter };
    return cfg.ip ? { ip: cfg.ip, port: Number(cfg.port) || 9100 } : null;
  }

  function saveBridgeTarget(target) {
    var t = bridgeTarget(target);
    // Transition release: keep known, pre-capability installations printing.
    // This does not secure those old servers: upgrade them after these clients
    // are loaded. Never downgrade a bridge that advertised secure commands.
    if (t && bridgePort && bridgeMode === 'legacy') return Promise.resolve({ ok: true, legacy: true });
    if (!t || !bridgeCapability || !bridgePort) return Promise.resolve({ ok: false, error: 'bridge-capability-required' });
    var to = withTimeout(null, 6000);
    return fetch(bridgeBase() + '/kiwi/targets', {
      method: 'POST', headers: bridgeHeaders({ 'Content-Type': 'application/json' }), signal: to.signal,
      body: JSON.stringify({ action: 'save', target: t }),
    }).then(function (r) {
      /* r21 · le délai reste armé jusqu'à la fin du CORPS : un bridge qui envoie ses en-têtes puis
         se fige ne laisse plus l'appairage en attente indéfiniment. */
      return r.json().catch(function () { return to.signal.aborted ? null : {}; }).then(function (j) {
        to.done();
        if (j === null) return { ok: false, error: 'bridge-unreachable' };
        return r.ok && j && j.ok ? j : { ok: false, error: j && j.error || 'bridge-capability-required' };
      });
    }).catch(function () { to.done(); return { ok: false, error: 'bridge-unreachable' }; });
  }

  function pairLocalBridge(code) {
    return ping().then(function (j) {
      if (!j) return { ok: false, error: 'bridge-unreachable' };
      if (bridgeMode !== 'legacy' && !bridgeCapability) return { ok: false, error: 'bridge-capability-required' };
      var to = withTimeout(null, 15000);
      return fetch(bridgeBase() + '/kiwi/relay/pair', {
        method: 'POST', headers: bridgeHeaders({ 'Content-Type': 'application/json' }),
        signal: to.signal, body: JSON.stringify({ code: code }),
      }).then(function (r) {
        return r.json().then(function (body) { to.done(); return r.ok ? body : { ok: false, error: body && body.error || 'bridge-capability-required' }; });
      }).catch(function () { to.done(); return { ok: false, error: 'bridge-unreachable' }; });
    });
  }

  function pingPort(p, ms) {
    var to = withTimeout(null, ms || 1400);
    return fetch(bridgeBase(p) + '/kiwi/ping', { signal: to.signal, cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        to.done();
        if (j && j.lastTiming) lastTiming = j.lastTiming;
        return (j && j.ok) ? j : null;
      })
      .catch(function () { to.done(); return null; });
  }

  /* Try the remembered port, then the rest of the range. Each miss is a refused
   * connection on loopback, which fails in about a millisecond, so a full scan
   * is imperceptible · and it only ever happens once per browser. */
  function ping() {
    var remembered = 0;
    try { remembered = Number(ls(PORT_KEY)) || 0; } catch (_) {}
    var order = BRIDGE_PORTS.slice();
    if (remembered && order.indexOf(remembered) !== -1) {
      order.splice(order.indexOf(remembered), 1);
      order.unshift(remembered);
    }
    var i = 0;
    function step() {
      if (i >= order.length) { bridgePort = 0; bridgeCapability = ''; bridgeMode = 'unknown'; localBridge = 'down'; noteBridgeState(); return null; }
      var p = order[i++];
      return pingPort(p, i === 1 ? 1400 : 600).then(function (j) {
        if (!j) return step();
        // Bind the handshake to the selected bridge, never a previous port.
        bridgeCapability = /^kbc_[0-9a-f]{64}$/.test(j.capability || '') ? String(j.capability) : '';
        secureBridgeSeen = secureBridgeSeen || ls(SECURE_BRIDGE_KEY) === '1';
        var knownLegacy = j.name === 'kiwi-printer-bridge'
          && /^1\.(?:[0-3]\.\d+|4\.[0-4])$/.test(String(j.version || ''))
          && !Object.prototype.hasOwnProperty.call(j, 'capability') && !j.capabilityRequired;
        if (bridgeCapability || j.capabilityRequired) {
          secureBridgeSeen = true;
          set(SECURE_BRIDGE_KEY, '1');
        }
        bridgeMode = knownLegacy && !secureBridgeSeen ? 'legacy' : 'secure';
        noteBridgeState();
        bridgePort = p; localBridge = 'up';
        BRIDGE_URL = bridgeBase(p);
        try { set(PORT_KEY, String(p)); } catch (_) {}
        return j;
      });
    }
    return step();
  }

  // ── transport A: Web Bluetooth (preferred · appless, no IP) ──────────────────
  // Cheap ESC/POS BLE printers expose varied GATT services, so we request broadly
  // and discover a writable characteristic after connecting. The browser shows its
  // own device picker (needs a user gesture). Chrome / Android / desktop Chrome ·
  // not iOS Safari (feature-detected via navigator.bluetooth).
  var bt = { device: null, chr: null, name: '' };
  function btConnected() { return !!(bt.chr && bt.device && bt.device.gatt && bt.device.gatt.connected); }

  function connectBluetooth() {
    if (!navigator.bluetooth) return Promise.reject(new Error('no-web-bluetooth'));
    var SERVICES = [0x18F0, 0xFF00, 0xFFE0,
      '000018f0-0000-1000-8000-00805f9b34fb', '0000ff00-0000-1000-8000-00805f9b34fb',
      '0000ffe0-0000-1000-8000-00805f9b34fb', '49535343-fe7d-4ae5-8fa9-9fafd205e455',
      '6e400001-b5a3-f393-e0a9-e50e24dcca9e'];
    return navigator.bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: SERVICES })
      .then(function (device) {
        bt.device = device; bt.name = device.name || 'Imprimante';
        device.addEventListener('gattserverdisconnected', function () { bt.chr = null; });
        return device.gatt.connect();
      })
      .then(function (server) { return server.getPrimaryServices(); })
      .then(function (services) {
        var chain = Promise.resolve(null);
        services.forEach(function (svc) {
          chain = chain.then(function (found) {
            if (found) return found;
            return svc.getCharacteristics().then(function (chars) {
              for (var i = 0; i < chars.length; i++) {
                var p = chars[i].properties;
                if (p.write || p.writeWithoutResponse) return chars[i];
              }
              return null;
            }, function () { return null; });
          });
        });
        return chain;
      })
      .then(function (chr) {
        if (!chr) throw new Error('no-writable-characteristic');
        bt.chr = chr;
        return { ok: true, name: bt.name };
      });
  }

  function disconnectBluetooth() {
    try { if (bt.device && bt.device.gatt && bt.device.gatt.connected) bt.device.gatt.disconnect(); } catch (_) {}
    bt.chr = null;
  }

  // BLE writes must be chunked under the negotiated MTU; 180 B is safe on cheap printers.
  /* r21 · un write GATT qui ne rend jamais la main ne fige plus le travail d'impression : au-delà
   * de BT_WRITE_MS, la liaison est coupée (une écriture tardive ne sortirait pas en double après
   * le repli sur un autre transport) et l'appelant reçoit un refus. */
  var BT_WRITE_MS = 5000;
  function btWrite(bytes) {
    if (!btConnected()) return Promise.reject(new Error('bt-not-connected'));
    var chr = bt.chr, CH = 180, woResp = !!chr.properties.writeWithoutResponse, i = 0;
    function guarded(p) {
      return new Promise(function (resolve, reject) {
        var t = setTimeout(function () { disconnectBluetooth(); reject(new Error('bt-write-timeout')); }, BT_WRITE_MS);
        p.then(function (v) { clearTimeout(t); resolve(v); }, function (e) { clearTimeout(t); reject(e); });
      });
    }
    function step() {
      if (i >= bytes.length) return Promise.resolve();
      var chunk = bytes.slice(i, i + CH); i += CH;
      var p = guarded(woResp ? chr.writeValueWithoutResponse(chunk) : chr.writeValueWithResponse(chunk));
      return p.then(function () { return new Promise(function (r) { setTimeout(r, 16); }); }).then(step);
    }
    return step();
  }

  // ── transport B: WebUSB (the printer plugged straight into the till) ─────────
  // Both of the first client's printers are USB (WD8260 = USB+LAN, WD8210 =
  // USB+Bluetooth), and a USB receipt printer is the most common setup in a
  // small shop: no IP to type, no bridge to install, no pairing.
  //
  // USB printers expose interface class 7 (printer) with a bulk OUT endpoint ·
  // ESC/POS bytes go straight down it. The browser shows its own device picker
  // (needs a user gesture) and remembers the grant per origin.
  //
  // Caveat worth knowing before promising this to a client: the OS may already
  // own the device. macOS/Linux hand printer-class devices to CUPS, and Windows
  // needs a WinUSB-flavoured driver. When claiming fails we say so and fall
  // through to the other transports rather than dying.
  var usb = { device: null, ep: 0, iface: 0, name: '' };
  function usbSupported() { try { return !!(navigator.usb && navigator.usb.requestDevice); } catch (_) { return false; } }
  function usbConnected() { return !!(usb.device && usb.device.opened && usb.ep); }

  // Find a claimable printer-class interface with a bulk OUT endpoint.
  function usbPickEndpoint(device) {
    var cfg = device.configuration;
    if (!cfg) return null;
    for (var i = 0; i < cfg.interfaces.length; i++) {
      var itf = cfg.interfaces[i];
      for (var a = 0; a < itf.alternates.length; a++) {
        var alt = itf.alternates[a];
        // class 7 = printer. Some cheap units mis-declare as vendor-specific (0xFF),
        // so those are accepted too when they carry a bulk OUT.
        if (alt.interfaceClass !== 7 && alt.interfaceClass !== 0xFF) continue;
        for (var e = 0; e < alt.endpoints.length; e++) {
          var ep = alt.endpoints[e];
          if (ep.direction === 'out' && ep.type === 'bulk') {
            return { iface: itf.interfaceNumber, ep: ep.endpointNumber };
          }
        }
      }
    }
    return null;
  }

  function connectUsb() {
    if (!usbSupported()) return Promise.reject(new Error('no-webusb'));
    return navigator.usb.requestDevice({ filters: [{ classCode: 7 }] })
      .then(function (device) {
        usb.device = device;
        usb.name = [device.manufacturerName, device.productName].filter(Boolean).join(' ') || 'Imprimante USB';
        return device.open();
      })
      .then(function () {
        if (!usb.device.configuration) return usb.device.selectConfiguration(1);
        return null;
      })
      .then(function () {
        var pick = usbPickEndpoint(usb.device);
        if (!pick) throw new Error('no-bulk-out');
        usb.iface = pick.iface; usb.ep = pick.ep;
        return usb.device.claimInterface(pick.iface);
      })
      .then(function () { return { ok: true, name: usb.name }; })
      .catch(function (e) {
        try { if (usb.device && usb.device.opened) usb.device.close(); } catch (_) {}
        usb.device = null; usb.ep = 0;
        throw e;
      });
  }

  /* Silent re-attach. Chrome remembers a USB grant per origin, so after the
   * owner has picked the printer once, navigator.usb.getDevices() hands it back
   * on every later load with NO picker and no user gesture. Without this the
   * cashier had to re-pick the printer every single morning · the permission was
   * still there, Kiwi just wasn't asking for it. Best-effort: any failure simply
   * leaves the panel showing "aucune imprimante", exactly as before. */
  function reconnectUsb() {
    if (!usbSupported() || !navigator.usb.getDevices) return Promise.resolve(null);
    if (usbConnected()) return Promise.resolve({ ok: true, name: usb.name });
    return Promise.resolve().then(function () { return navigator.usb.getDevices(); }).then(function (list) {
      var dev = (list || [])[0];
      if (!dev) return null;
      usb.device = dev;
      usb.name = [dev.manufacturerName, dev.productName].filter(Boolean).join(' ') || 'Imprimante USB';
      return dev.open()
        .then(function () { return dev.configuration ? null : dev.selectConfiguration(1); })
        .then(function () {
          var pick = usbPickEndpoint(dev);
          if (!pick) throw new Error('no-bulk-out');
          usb.iface = pick.iface; usb.ep = pick.ep;
          return dev.claimInterface(pick.iface);
        })
        .then(function () { usb.failure = null; return { ok: true, name: usb.name }; })
        .catch(function (err) { usb.failure = { reason: 'usb-reconnect-' + (err && (err.message === 'no-bulk-out' ? 'no-bulk-out' : err.name) || 'failed'), at: Date.now() }; usb.failures = (usb.failures || []).concat([usb.failure]).slice(-20); usb.device = null; usb.ep = 0; return null; });
    }).catch(function (err) { usb.failure = { reason: 'usb-enumeration-' + (err && err.name || 'failed'), at: Date.now() }; usb.failures = (usb.failures || []).concat([usb.failure]).slice(-20); return null; });
  }

  function disconnectUsb() {
    try {
      if (usb.device && usb.device.opened) {
        usb.device.releaseInterface(usb.iface).catch(function (err) {
          if (window.KiwiReportError) window.KiwiReportError(err, 'hardware:printer_usb_release_interface_failed');
        }).then(function () {
          try { usb.device.close(); } catch (_) {}
        });
      }
    } catch (_) {}
    usb.device = null; usb.ep = 0;
  }

  // Chunked so a long ticket doesn't overrun a small printer buffer.
  function usbWrite(bytes) {
    if (!usbConnected()) return Promise.reject(new Error('usb-not-connected'));
    var CH = 4096, i = 0;
    function step() {
      if (i >= bytes.length) return Promise.resolve();
      var chunk = bytes.slice(i, i + CH); i += CH;
      return usb.device.transferOut(usb.ep, chunk).then(step);
    }
    return step();
  }

  /* ── transport E: socket TCP natif Capacitor ─────────────────────────────
   * Dans l'app, l'iPad et Android ouvrent directement le port ESC/POS de
   * l'imprimante. L'absence du plugin ou tout échec rend immédiatement la main
   * à la chaîne web existante, sans modifier son comportement. */
  function nativeSocket() {
    try {
      var cap = window.Capacitor;
      if (!cap || typeof cap.isNativePlatform !== 'function' || !cap.isNativePlatform()) return null;
      if (typeof cap.isPluginAvailable === 'function' && !cap.isPluginAvailable('KiwiPrinterSocket')) return null;
      var plugin = cap.Plugins && cap.Plugins.KiwiPrinterSocket;
      return plugin && typeof plugin.send === 'function' ? plugin : null;
    } catch (_) { return null; }
  }
  function nativeSocketTarget(target) {
    var cfg = getConfig();
    var t = target && target.ip ? target : (!target && cfg.ip ? cfg : null);
    return t ? { host: t.ip, port: Number(t.port) || 9100 } : null;
  }
  function printQueueIdle() {
    try { var q = window.KiwiKitchenPrint; return !(q && q.status && q.status().running); } catch (_) { return true; }
  }
  function discoveryNotice(detail) {
    try { window.dispatchEvent(new CustomEvent('kiwi:printer-discovery', { detail: detail || {} })); } catch (_) {}
  }
  function maybeDiscoverNativePrinter() {
    var plugin = nativeSocket(), cfg = getConfig();
    if (!nativeDiscoveryPending || nativeDiscoveryRunning || !printQueueIdle() || !plugin || !cfg.ip) return Promise.resolve(null);
    nativeDiscoveryRunning = true;
    return knockPrinter({ ip: cfg.ip, port: cfg.port }).then(function (probe) {
      if (probe && (probe.ok || probe.reason === 'refused')) {
        nativeFailureCount = 0; nativeDiscoveryPending = false;
        discoveryNotice({ ok: true, unchanged: true, ip: cfg.ip });
        return null;
      }
      if (probe && probe.reason === 'local-network-denied') {
        nativeDiscoveryPending = false;
        discoveryNotice({ ok: false, reason: 'local-network-denied', probeOnly: true });
        return null;
      }
      return plugin.scan({ port: Number(cfg.port) || 9100, timeoutMs: 600 }).then(function (scan) {
        /* L'imprimante d'un poste n'est jamais une candidate : quand toutes étaient éteintes et que celle du
           bar se rallumait seule, elle devenait celle des reçus, pour de bon (essai du 25 déc. 2026). */
        var taken = {};
        orderPrinters().forEach(function (p) { taken[p.ip] = 1; });
        var hosts = scan && scan.ok && Array.isArray(scan.hosts) ? scan.hosts.filter(function (h) { return h && !taken[h.host]; }) : [];
        nativeDiscoveryPending = false;
        if (hosts.length === 1) {
          setConfig({ ip: hosts[0].host, port: Number(cfg.port) || 9100 });
          nativeFailureCount = 0;
          discoveryNotice({ ok: true, changed: hosts[0].host !== cfg.ip, ip: hosts[0].host });
        } else if (hosts.length > 1) discoveryNotice({ ok: false, reason: 'multiple-printers', hosts: hosts });
        else discoveryNotice({ ok: false, reason: (scan && scan.code) || 'not-found', hosts: [] });
        return hosts;
      });
    }).catch(function () { nativeDiscoveryPending = false; discoveryNotice({ ok: false, reason: 'unreachable' }); return null; })
      .then(function (value) { nativeDiscoveryRunning = false; return value; }, function () { nativeDiscoveryRunning = false; return null; });
  }
  function noteNativeFailure(reason, host) {
    if (reason === 'local-network-denied') {
      discoveryNotice({ ok: false, reason: reason, probeOnly: true });
      return;
    }
    if (host !== getConfig().ip || reason === 'refused') return;   // la recherche ne sait remplacer que l'imprimante des reçus ; refusée, elle est bien là, occupée
    nativeFailureCount += 1;
    if (nativeFailureCount < 3) return;
    nativeDiscoveryPending = true;
    setTimeout(maybeDiscoverNativePrinter, 0);
  }
  /* ── UNE IMPRIMANTE, UNE LIGNE ───────────────────────────────────────────
   * Browse, 28 nov. au 21 déc. 2026 : 23 premiers essais ratés sur 2 089, cinq
   * fois plus souvent après deux minutes de silence. Une imprimante endormie
   * perd la première demande de connexion ; passé 4 s, le bon de cuisine partait
   * à l'imprimante du comptoir, et le serveur sonnait « pont hors ligne » dans un
   * commerce qui n'a pas de pont. Quatre règles :
   *   · une connexion à la fois par imprimante, elles n'en tiennent qu'une : le
   *     tiroir, le reçu et un simple contact (knockPrinter) se suivent ;
   *   · un échec franc, rien n'est parti, est retenté une fois sur une connexion
   *     neuve avant de changer d'imprimante ; un envoi incertain, jamais ;
   *   · refusée, elle est allumée et sert un autre appareil : le bon attend son
   *     tour quelques secondes, et un simple contact n'en conclut rien ;
   *   · deux échecs de suite : l'imprimante est muette, et les bons suivants
   *     n'attendent plus derrière elle. */
  var FIRST_TRY_MS = 4000;
  var SECOND_TRY_MS = 6000;
  var REFUSED_PAUSE_MS = 400;
  var BUSY_PATIENCE_MS = 5000;
  var JUST_TRIED_MS = 5000;
  var SILENCE_MEMORY_MS = 150000;
  var LINE_GUARD_MS = 20000;     // un appel natif qui ne revient jamais ne ferme pas l'imprimante
  var SLIP_GAP_MS = 120;         // l'écart que la file laisse déjà entre deux bons : aucun raté mesuré
  var lines = {};
  var lineTotals = { sent: 0, rescued: 0, silent: 0 };
  function lineOf(t) {
    var key = t.host + ':' + t.port;
    return lines[key] || (lines[key] = { fails: 0, triedAt: 0, okAt: 0, reason: '', tickets: 0, tail: null });
  }
  function pause(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); }
  function inTurn(line, work, gap) {
    var guard = !line.tail ? null : new Promise(function (resolve) { var h = setTimeout(resolve, LINE_GUARD_MS); if (h && h.unref) h.unref(); });
    var run = line.tail ? Promise.race([line.tail, guard]).then(work) : work();
    var rest = function () { return gap ? pause(gap) : null; };
    var tail = line.tail = run.then(rest, rest);
    tail.then(function () { if (line.tail === tail) line.tail = null; });
    return run;
  }
  /* La caisse le dit tout de suite (assets/printer-health.js), sans attendre son prochain contrôle. */
  function tellLine(t, silent, reason) {
    try { window.dispatchEvent(new CustomEvent('kiwi:printer-line', { detail: { ip: t.host, port: t.port, silent: silent, reason: reason || '' } })); } catch (_) {}
  }
  /* `connect(ms)` ouvre une connexion neuve et rend { ok, reason, uncertain }. */
  function reach(t, line, connect, onlyKnocking) {
    var wasSilent = line.fails > 1, since = Date.now();
    if (line.fails && Date.now() - line.triedAt > SILENCE_MEMORY_MS) line.fails = 0;
    if (!onlyKnocking && line.fails > 1 && Date.now() - line.triedAt < JUST_TRIED_MS) { tellLine(t, true, line.reason); return Promise.resolve({ ok: false, reason: line.reason }); }
    return (function go() {
      return connect(line.fails === 1 ? SECOND_TRY_MS : FIRST_TRY_MS).then(function (r) {
        line.triedAt = Date.now();
        if (r.ok || r.uncertain) {
          if (r.ok) { line.okAt = line.triedAt; if (line.fails && !onlyKnocking) lineTotals.rescued += 1; }
          line.fails = 0;
          if (wasSilent) tellLine(t, false);
          return r;
        }
        if (r.reason === 'refused') {
          if (onlyKnocking) return r;
          if (!wasSilent && line.triedAt - since < BUSY_PATIENCE_MS) return pause(REFUSED_PAUSE_MS).then(go);
          line.fails = Math.max(1, line.fails);
        }
        line.reason = r.reason;
        if (r.reason === 'local-network-denied' || r.reason === 'bad-args') return r;   // insister n'y change rien
        line.fails += 1;
        if (line.fails === 2) lineTotals.silent += 1;
        if (line.fails > 1 && !onlyKnocking) tellLine(t, true, r.reason);
        return line.fails !== 1 || (onlyKnocking && line.tickets) ? r : go();   // un bon attend : à lui le second essai
      });
    })();
  }
  function nativeSocketSend(bytes, target) {
    var plugin = nativeSocket();
    var t = nativeSocketTarget(target);
    if (!plugin || !t) return Promise.resolve({ ok: false, reason: 'socket-unavailable' });
    var line = lineOf(t), data = window.KiwiEscPos.toB64(bytes);
    line.tickets += 1;
    return inTurn(line, function () {
      line.tickets -= 1;
      return reach(t, line, function (ms) {
        return plugin.send({ host: t.host, port: t.port, data: data, timeoutMs: ms }).then(function (r) {
          if (r && r.ok) { if (t.host === getConfig().ip) nativeFailureCount = 0; lineTotals.sent += 1; return { ok: true, via: 'socket', bytes: Number(r.bytes) || bytes.length }; }
          var reason = (r && r.code) || 'socket-unreachable'; noteNativeFailure(reason, t.host);
          /* The plugin says `uncertain` once the connection was open and bytes left:
             the ticket may already be on paper (send-timeout, send-failed). */
          return r && r.uncertain ? { ok: false, reason: reason, uncertain: true } : { ok: false, reason: reason };
        }, function (e) {
          var reason = (e && (e.code || e.message)) || 'socket-unreachable'; noteNativeFailure(reason, t.host);
          return e && (e.uncertain || (e.data && e.data.uncertain)) ? { ok: false, reason: reason, uncertain: true } : { ok: false, reason: reason };
        });
      });
    }, SLIP_GAP_MS);
  }
  /* Un simple contact : la connexion s'ouvre et se referme, rien n'est écrit. Il
   * réveille l'imprimante avant le bon, et dit si elle répond. Un bon ou un autre
   * contact est déjà en route vers elle : sa réponse vaut la nôtre. `restMs` : elle
   * a répondu il y a moins longtemps que cela, on ne la dérange pas. */
  function knockPrinter(target, restMs) {
    var plugin = nativeSocket();
    var t = nativeSocketTarget(target);
    if (!plugin || typeof plugin.probe !== 'function' || !t) return Promise.resolve({ ok: false, reason: 'socket-unavailable' });
    var line = lineOf(t);
    var said = function () { return line.fails ? { ok: false, reason: line.reason, silent: line.fails > 1 } : { ok: true, via: 'socket' }; };
    if (line.tail) return line.tail.then(said);
    if (restMs && !line.fails && Date.now() - line.okAt < restMs) return Promise.resolve(said());
    return inTurn(line, function () {
      return reach(t, line, function (ms) {
        return plugin.probe({ host: t.host, port: t.port, timeoutMs: ms }).then(function (r) {
          return r && r.ok ? { ok: true } : { ok: false, reason: (r && r.code) || 'socket-unreachable' };
        }, function (e) { return { ok: false, reason: (e && (e.code || e.message)) || 'socket-unreachable' }; });
      }, true);
    }).then(function (r) { return r.ok || line.fails ? said() : { ok: false, reason: r.reason }; });
  }
  function nativeSocketFirst(bytes, target, next) {
    if (!nativeSocket() || !nativeSocketTarget(target)) return next();
    /* An uncertain send stops here, like a bridge timeout after sending: handing
       the same ticket to the bridge or the relay would print it twice. */
    return nativeSocketSend(bytes, target).then(function (r) { return r.ok || r.uncertain ? r : next(); }, next);
  }

  /* ── transport C: the bridge · to a TCP printer, or to one the OS already has ──
   * Same helper, two targets. `osPrinter` wins when both are set: it is the
   * deliberate choice made in the panel, while an `ip` can survive in saved
   * config from an earlier setup and would otherwise silently outrank it. */
  /* `target` (optionnel) force la cible : { ip, port } imprime en TCP même si
   * un nom d'imprimante OS est enregistré. Sans lui, un « ticket test réseau »
   * partait vers l'imprimante système et validait une IP jamais essayée. */
  function bridgePrintBytes(bytes, target, ref) {
    var cfg = getConfig();
    if (!(target && (target.ip || target.osPrinter)) && !cfg.ip && !cfg.osPrinter) return Promise.resolve({ ok: false, reason: 'not-configured' });
    // Locate the bridge before the first job if we haven't yet (or if it moved
    // ports since · a restart on a busy 9110 lands somewhere else).
    if (!bridgePort || bridgeMode !== 'secure' || !bridgeCapability) {
      return ping().then(function (j) {
        return j ? bridgePrintNow(bytes, target) : viaRelayOrFail(bytes, target, ref);
      });
    }
    return bridgePrintNow(bytes, target).then(function (res) {
      // Le pont local a disparu entre deux tickets : on oublie son port et on
      // tente le relais · la prochaine impression re-sondera 127.0.0.1 d'abord.
      if (res && res.reason === 'bridge-unreachable') { bridgePort = 0; return viaRelayOrFail(bytes, target, ref); }
      return res;
    });
  }
  function viaRelayOrFail(bytes, target, ref) {
    /* POST /jobs already performs the authoritative "bridge seen recently"
       check.  Probing /bridges first was a redundant round-trip on the exact
       path used by tablets and remote caisses, and could add six seconds before
       the ticket even existed. */
    return relayEnqueue(bytes, target, relayKind(bytes, ref), ref);
  }
  /* Un pont LENT n'est pas un pont ABSENT. Quand le délai de 9 s tombe après
     l'envoi du ticket, le pont l'a peut-être reçu et l'imprime encore : le
     compter « injoignable » envoyait le même ticket au relais, puis la file
     cuisine le réessayait, et la cliente repartait avec deux reçus. Après
     l'envoi, un délai dépassé est donc INCERTAIN (`uncertain: true`) : ni relais,
     ni repli sur une autre imprimante, ni nouvelle tentative automatique. */
  function bridgePrintNow(bytes, target) {
    var cfg = getConfig();
    var to = withTimeout(null, 9000);
    var t = bridgeTarget(target);
    var sent = false;
    if (!t) return Promise.resolve({ ok: false, reason: 'not-configured' });
    return saveBridgeTarget(t).then(function (saved) {
      if (!saved || !saved.ok) return { ok: false, reason: saved && saved.error || 'bridge-capability-required' };
      sent = true;
      return fetch(bridgeBase() + '/kiwi/print', {
        method: 'POST', headers: bridgeHeaders({ 'Content-Type': 'application/json' }), signal: to.signal,
        body: JSON.stringify(t.osPrinter
          ? { printerName: t.osPrinter, dataB64: window.KiwiEscPos.toB64(bytes) }
          : { printerIp: t.ip, port: t.port, dataB64: window.KiwiEscPos.toB64(bytes) }),
      });
    }).then(function (r) {
      if (!r || typeof r.json !== 'function') { to.done(); return { ok: false, reason: r && r.reason || 'print-failed' }; }
      to.done();
      return r.json().then(function (j) {
        if (j && j.timing) lastTiming = j.timing;
        if (r.ok && j && j.ok) notePrinterTouched(t);
        return (r.ok && j && j.ok) ? { ok: true, via: 'bridge', bytes: j.bytes, timing: j.timing } : { ok: false, reason: (j && j.error) || 'print-failed' };
      },
        function () { return { ok: false, reason: 'bad-response' }; });
      }).catch(function (e) {
        to.done();
        if (sent && e && e.name === 'AbortError') return { ok: false, reason: 'bridge-timeout', uncertain: true };
        return { ok: false, reason: 'bridge-unreachable' };
      });
  }

  // ── transport D: le relais cloud (l'iPad, la tablette, tout appareil sans pont) ──
  // Un iPad n'a ni pont local (127.0.0.1), ni Web Bluetooth, ni WebUSB. La caisse
  // DÉPOSE donc le ticket ESC/POS sur kiwi-os.com (/api/print/jobs) et le Kiwi
  // Printer Bridge du comptoir, appairé une fois avec un code, vient le chercher
  // et le pousse à l'imprimante réseau · sortant uniquement, rien à ouvrir, pas
  // d'IP de PC à taper, pas de certificat. Même cible (ip:port / imprimante
  // système) que le pont local ; seul le chemin change. Fail-soft partout :
  // { ok:false, reason } et l'appelant retombe sur l'aperçu à l'écran.
  var RELAY_API = '/api/print';
  var RELAY_PROBE_TTL = 20000;
  var relayState = { at: 0, online: false, bridges: [], provisioned: true, pending: null };
  function relayMerchantQS() {
    var m = '';
    try { m = currentMerchantKey() || ''; } catch (_) {}
    return (m && m !== 'unpaired') ? ('?merchant=' + encodeURIComponent(m)) : '';
  }
  function relayFetch(path, opts, ms) {
    var to = withTimeout(null, ms || 8000);
    var o = Object.assign({ credentials: 'same-origin', cache: 'no-store', signal: to.signal }, opts || {});
    return fetch(RELAY_API + path, o).then(function (r) {
      to.done();
      return r.json().then(function (j) { return { status: r.status, j: j }; }, function () { return { status: r.status, j: null }; });
    }).catch(function () { to.done(); return { status: 0, j: null }; });
  }
  /* Y a-t-il un pont appairé EN LIGNE pour ce commerce ? Mis en cache 20 s :
   * chaque impression ne doit pas coûter un aller-retour de plus. */
  function relayProbe(force) {
    var now = Date.now();
    if (!force && relayState.at && (now - relayState.at) < RELAY_PROBE_TTL) return Promise.resolve(relayState);
    if (relayState.pending) return relayState.pending;
    relayState.pending = relayFetch('/bridges' + relayMerchantQS(), { method: 'GET' }, 6000).then(function (r) {
      relayState.pending = null;
      relayState.at = Date.now();
      relayState.provisioned = !(r.j && r.j.error === 'relay-not-provisioned');
      relayState.online = !!(r.j && r.j.ok && r.j.online);
      relayState.bridges = (r.j && Array.isArray(r.j.bridges)) ? r.j.bridges : [];
      relayState.authed = r.status !== 401;
      return relayState;
    });
    return relayState.pending;
  }
  /* Le serveur n'accepte qu'un jeu de caractères restreint, de 8 à 80 signes
     (functions/api/print/jobs.js). Une clé hors format ferait refuser le dépôt
     tout entier : mieux vaut alors déposer sans clé que ne pas imprimer. */
  function relayClientRef(ref) {
    var clean = String(ref || '').replace(/[^A-Za-z0-9_:.-]/g, '-').slice(0, 80);
    return clean.length >= 8 ? clean : '';
  }
  function relayTargetOf(target) {
    var cfg = getConfig();
    if (target && target.ip) return { ip: target.ip, port: Number(target.port) || 9100 };
    if (target && target.osPrinter) return { osPrinter: target.osPrinter };
    if (cfg.osPrinter) return { osPrinter: cfg.osPrinter };
    if (cfg.ip) return { ip: cfg.ip, port: Number(cfg.port) || 9100 };
    return null;
  }
  /* Observe an accepted relay job without holding the local durable queue.
   * The server owns that job for ten minutes once POST /jobs succeeds. Waiting
   * here for its acknowledgement used to serialize every station ticket for up
   * to twelve seconds: cuisine behind bar behind pass could therefore start
   * printing 30–40 seconds after the caisse receipt. Monitoring remains useful
   * for a concrete printer failure, but it must be a background concern. */
  /* UNE IMPRIMANTE QUI NE RÉPOND PLUS DOIT SE VOIR (Browse, 21 nov. 2026).
   * L'imprimante de caisse s'est éteinte en plein service : pendant trois heures,
   * 26 tickets (dont les Z) sont restés en file puis ont expiré, et la caisse n'a
   * rien dit. Deux raisons : la surveillance s'arrêtait au bout de 12 s, alors
   * qu'une imprimante injoignable laisse le travail « en file » (le serveur le
   * repropose toutes les 10 s pendant 10 min) ; et le message appelait frReason,
   * qui n'existe que dans la fenêtre de réglages, donc plantait sans rien montrer.
   * Désormais chaque travail est suivi jusqu'au bout, et une bannière qui RESTE
   * nomme l'imprimante, dit combien de tickets attendent ou sont perdus, et
   * propose « Réessayer » pour ceux que le serveur a abandonnés. Elle s'efface
   * seule dès qu'un ticket sort de nouveau sur cette imprimante. */
  var relayAlerts = {};
  function relayWhy(reason) {
    var r = String(reason || '');
    /* Android dit d'où il appelle : « connect to /192.168.1.196 … from /192.168.100.200 ». */
    var nets = /to \/?(\d+\.\d+\.\d+)\.\d+\b.*from \/?(\d+\.\d+\.\d+)\.\d+/.exec(r);
    if (nets && nets[1] !== nets[2]) return 'la tablette du pont est sur un autre Wi-Fi';
    if (/timeout|ETIMEDOUT|EHOSTUNREACH|ECONNREFUSED|ENETUNREACH|unreachable|connect/i.test(r)) return 'injoignable sur le réseau';
    if (r === 'expired') return 'délai de 10 min dépassé';
    return r || 'erreur inconnue';
  }
  function relayPrinterLabel(t) {
    var where = (t && (t.ip || t.osPrinter)) || '?';
    try {
      var cfg = typeof getStationConfig === 'function' ? getStationConfig() : null;
      var prof = cfg && (cfg.profiles || []).filter(function (x) { return x && t && ((t.ip && x.ip === t.ip) || (t.osPrinter && x.osPrinter === t.osPrinter)); })[0];
      return (prof && prof.name ? 'Imprimante ' + prof.name : 'Imprimante') + ' (' + where + ')';
    } catch (_) { return 'Imprimante (' + where + ')'; }
  }
  /* The alert speaks the page's language: the bridge's say() (till dictionary, else the printer's own). */
  function tr(text) { return typeof core.say === 'function' ? core.say(text) : text; }
  function fillIn(text, vars) { return Object.keys(vars).reduce(function (out, k) { return out.split('{' + k + '}').join(String(vars[k])); }, text); }
  function esc(text) { return String(text).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function relayAlertPaint(key) {
    var a = relayAlerts[key];
    if (!a) return;
    if (!a.waiting.length && !a.lost.length && !a.bridge && !a.stuck && !a.unsure.length) { try { a.el && a.el.remove(); } catch (_) {} delete relayAlerts[key]; return; }
    try {
      if (!a.el || !a.el.isConnected) {
        a.el = document.createElement('div');
        a.el.setAttribute('role', 'alert');
        a.el.className = 'kiwi-printer-alert';
        a.el.style.cssText = 'position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:99999;max-width:min(640px,calc(100vw - 32px));'
          + 'display:flex;gap:12px;align-items:center;background:var(--ink,#0A0F0D);color:var(--paper,#F7F5F0);padding:12px 14px;'
          + 'border-radius:12px;border-left:6px solid var(--danger,#B44338);box-shadow:0 8px 28px rgba(0,0,0,.35);font-size:14px;line-height:1.35;';
        a.el.innerHTML = `<span data-msg style="flex:1"></span><button type="button" data-retry style="display:none;font:inherit;font-weight:600;background:var(--paper,#F7F5F0);color:var(--ink,#0A0F0D);border:0;border-radius:8px;padding:8px 12px;cursor:pointer">${esc(tr('Réessayer'))}</button>`
          + `<button type="button" data-reprint style="display:none;font:inherit;font-weight:600;background:var(--paper,#F7F5F0);color:var(--ink,#0A0F0D);border:0;border-radius:8px;padding:8px 12px;cursor:pointer">${esc(tr('Pas sorti ? Réimprimer'))}</button>`
          + `<button type="button" data-close aria-label="${esc(tr('Fermer'))}" style="font:inherit;background:transparent;color:inherit;border:0;padding:4px 6px;cursor:pointer;font-size:18px">×</button>`;
        a.el.querySelector('[data-close]').onclick = function () { a.waiting = []; a.lost = []; a.bridge = false; a.stuck = false; a.unsure = []; relayAlertPaint(key); };
        /* Un ticket « incertain » a peut-être imprimé : seule l'équipe, qui voit
           le papier, décide de le renvoyer. Le serveur le remet en file. */
        a.el.querySelector('[data-reprint]').onclick = function () {
          var again = a.unsure.splice(0);
          relayAlertPaint(key);
          var qs = relayMerchantQS();
          again.forEach(function (u) {
            relayFetch('/jobs' + qs, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'requeue-uncertain', id: u }) }, 8000)
              .then(function (r) { if (r.j && r.j.ok && r.j.requeued) watchRelayJob(u, qs, 0, a.target, null, null); });
          });
        };
        a.el.querySelector('[data-retry]').onclick = function () {
          var again = a.lost.splice(0);
          relayAlertPaint(key);
          again.forEach(function (j) { relayEnqueue(j.bytes, j.target, j.kind); });
        };
        document.body.appendChild(a.el);
      }
      /* Pasta Corner, 26 nov. 2026 : le pont avait pris les tickets et restait
         bloqué sur l'imprimante. La caisse ne le disait que 4 s, en bas. */
      var msg = a.stuck && !a.waiting.length && !a.lost.length
        ? a.label + ' · ' + tr('le pont a pris le ticket mais l\u2019imprimante ne l\u2019a pas confirmé. Vérifiez qu\u2019elle est allumée et qu\u2019il reste du papier, puis redémarrez l\u2019app Kiwi Print Bridge sur la tablette.')
        : !a.waiting.length && !a.lost.length && !a.bridge && a.unsure.length
        ? a.label + ' · ' + tr('impression non confirmée.')
        : a.bridge && !a.waiting.length && !a.lost.length
        ? a.label + ' · ' + tr('le pont d\u2019impression ne récupère plus les tickets. Vérifiez que la tablette du pont est allumée, connectée au Wi-Fi et l\u2019application ouverte.')
        : fillIn(tr('{label} ne répond pas ({why}). Vérifiez qu\u2019elle est allumée, branchée au réseau et qu\u2019il reste du papier.'), { label: a.label, why: tr(a.why) });
      if (a.waiting.length) msg += ' ' + fillIn(tr(a.waiting.length > 1 ? '{n} tickets attendent, ils sortiront dès son retour (10 min au plus).' : '{n} ticket attend, il sortira dès son retour (10 min au plus).'), { n: a.waiting.length });
      if (a.lost.length) msg += ' ' + fillIn(tr(a.lost.length > 1 ? '{n} tickets non imprimés.' : '{n} ticket non imprimé.'), { n: a.lost.length });
      if (a.unsure.length) msg += ' ' + fillIn(tr(a.unsure.length > 1 ? '{n} tickets peut-être pas sortis : regardez l\u2019imprimante.' : '{n} ticket peut-être pas sorti : regardez l\u2019imprimante.'), { n: a.unsure.length });
      a.el.querySelector('[data-msg]').textContent = msg;
      a.el.querySelector('[data-retry]').style.display = a.lost.length ? '' : 'none';
      a.el.querySelector('[data-reprint]').style.display = a.unsure.length ? '' : 'none';
    } catch (_) {}
  }
  function relayAlertFor(t) {
    var key = JSON.stringify(t || {});
    return relayAlerts[key] || (relayAlerts[key] = { key: key, target: t, label: relayPrinterLabel(t), why: '', waiting: [], lost: [], bridge: false, stuck: false, unsure: [], el: null });
  }
  function relayAlertDrop(list, id) { var i = list.indexOf(id); if (i >= 0) list.splice(i, 1); }
  /* Observe an accepted relay job without holding the local durable queue.
   * The server owns that job for ten minutes once POST /jobs succeeds, so the
   * watch runs in the background until the job is done, failed or expired. */
  function watchRelayJob(id, qs, bytesLength, target, bytes, kind) {
    var started = Date.now(), claimedSeen = 0;
    var a = target && kind !== 'drawer' ? relayAlertFor(target) : null;   // un tiroir n'est pas un ticket à compter ni à renvoyer
    (function tick() {
      relayFetch('/jobs' + (qs ? qs + '&' : '?') + 'id=' + encodeURIComponent(id), { method: 'GET' }, 5000).then(function (st) {
        var job = st.j && st.j.ok && st.j.job;
        if (job && job.status === 'done') {
          try { window.dispatchEvent(new CustomEvent('kiwi:printer-relay-status', { detail: { ok: true, id: id, bytes: job.bytes || bytesLength } })); } catch (_) {}
          if (a) { a.waiting = []; a.bridge = false; a.stuck = false; relayAlertDrop(a.unsure, id); relayAlertPaint(a.key); }   // l'imprimante répond de nouveau
          return;
        }
        if (job && (job.status === 'failed' || job.status === 'expired')) {
          var reason = job.error || job.status;
          try { window.dispatchEvent(new CustomEvent('kiwi:printer-relay-status', { detail: { ok: false, id: id, reason: reason } })); } catch (_) {}
          if (a) { relayAlertDrop(a.waiting, id); a.why = relayWhy(reason); if (bytes) a.lost.push({ bytes: bytes, target: target, kind: kind }); relayAlertPaint(a.key); }
          else fallbackNotice('Impression distante échouée · ' + relayWhy(reason));
          return;
        }
        if (job && job.status === 'uncertain') {
          var uncertainReason = job.error || 'output-unknown-ack-timeout';
          try { window.dispatchEvent(new CustomEvent('kiwi:printer-relay-status', { detail: { ok: false, uncertain: true, id: id, reason: uncertainReason } })); } catch (_) {}
          if (a) { relayAlertDrop(a.waiting, id); a.stuck = false; if (a.unsure.indexOf(id) < 0) a.unsure.push(id); relayAlertPaint(a.key); }
          else fallbackNotice('Impression incertaine · vérifiez que le ticket est bien sorti');
          return;
        }
        /* Pris par le pont, toujours pas confirmé 15 s plus tard (mesuré ici, pas
           avec l'horloge du serveur) : le pont est coincé sur l'imprimante. */
        if (job && job.status === 'claimed') { if (!claimedSeen) claimedSeen = Date.now(); }
        else claimedSeen = 0;
        if (a && claimedSeen && Date.now() - claimedSeen > 15000 && !a.stuck) { a.stuck = true; relayAlertPaint(a.key); }
        if (a && job && job.status === 'queued' && job.error && a.waiting.indexOf(id) < 0) {
          a.why = relayWhy(job.error); a.waiting.push(id); relayAlertPaint(a.key);   // le pont a essayé : l'imprimante ne répond pas
        } else if (a && job && job.status === 'queued' && !job.claimed_ts && Date.now() - started > 25000 && !a.bridge) {
          a.bridge = true; relayAlertPaint(a.key);   // personne n'a réclamé le ticket : le pont est éteint
        }
        var age = Date.now() - started;
        if (age <= 11 * 60000) { var h = setTimeout(tick, age < 15000 ? 1500 : 5000); if (h && h.unref) h.unref(); }   // unref : un test Node ne reste pas ouvert 11 min
        else if (a) { relayAlertDrop(a.waiting, id); relayAlertPaint(a.key); }
      });
    })();
  }

  /* Dépose le ticket. Dès que le serveur l'a accepté, rendre la main : le pont
   * le réclame de façon atomique et le job reste durable côté serveur. */
  /* `ref` · la clé d'idempotence du dépôt. Un ticket cuisine qui repart après
     un verdict incertain, une reprise de file au rechargement, un double clic
     sur « réimprimer » : le serveur reconnaît la même clé et ne fabrique pas
     un second travail. Sans elle, chaque reprise était un nouveau job, donc un
     nouveau bout de papier. La file donne l'identifiant stable du travail ;
     c'est exactement ce que cette clé doit être. */
  function relayEnqueue(bytes, target, kind, ref) {
    /* Caisse réappairée en plein service (assets/till-tenant.js) : le relais
       est celui du NOUVEAU commerce, son pont imprimerait le ticket de l'autre. */
    try {
      if (window.KiwiTillTenant && window.KiwiTillTenant.mismatch()) return Promise.resolve({ ok: false, reason: 'tenant-mismatch' });
    } catch (_) {}
    var t = relayTargetOf(target);
    if (!t) return Promise.resolve({ ok: false, reason: 'not-configured' });
    var qs = relayMerchantQS();
    /* L'appli a déjà essayé l'imprimante en direct : l'équipe Kiwi doit lire le nom de l'imprimante,
       pas « pont hors ligne », dans un commerce qui n'a pas de pont. */
    var line = t.ip && nativeSocket() ? lineOf({ host: t.ip, port: t.port }) : null;
    return relayFetch('/jobs' + qs, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.assign(
        { target: t, dataB64: window.KiwiEscPos.toB64(bytes), kind: kind || 'other' },
        relayClientRef(ref) ? { clientRef: relayClientRef(ref) } : {},
        line && line.fails ? { direct: { printer: relayPrinterLabel(t), reason: line.reason } } : {}
      )),
    }, 10000).then(function (r) {
      if (!r.j || !r.j.ok) {
        var why = (r.j && r.j.error) || (r.status === 401 ? 'unauthorized' : 'relay-unreachable');
        if (why === 'relay-offline') { relayState.online = false; relayState.at = Date.now(); }
        return { ok: false, reason: why };
      }
      var id = r.j.id;
      notePrinterTouched(t);
      watchRelayJob(id, qs, bytes.length, t, bytes, kind);
      return { ok: true, via: 'relay', queued: true, id: id };
    });
  }
  /* Génère le code à taper sur le pont (ou à lui passer directement quand il
   * tourne sur CETTE machine). { ok, code, expires_ts } */
  function relayPairCode() {
    return relayFetch('/bridges' + relayMerchantQS(), {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'pair-code' }),
    }).then(function (r) { return (r.j && r.j.ok) ? r.j : { ok: false, reason: (r.j && r.j.error) || (r.status === 401 ? 'unauthorized' : 'relay-unreachable') }; });
  }
  function relayRevoke(id) {
    return relayFetch('/bridges' + relayMerchantQS(), {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'revoke', id: id }),
    }).then(function (r) { relayState.at = 0; return !!(r.j && r.j.ok); });
  }
  /* Le genre du ticket, que le serveur garde avec lui. « other » pour tous, jusqu'au 25 déc. 2026 :
     l'alerte « Bon de cuisine non imprimé », qui ne retient que « kitchen », n'a jamais sonné, et un
     tiroir vivait dix minutes comme un ticket, puis s'ouvrait seul au retour de l'imprimante. */
  function relayKind(bytes, ref) {
    if (/^kq\./.test(String(ref || ''))) return 'kitchen';   // la file des bons (kitchen-print-queue.js)
    for (var i = 0; bytes && bytes.length < 40 && i + 1 < bytes.length; i++) {
      if (bytes[i] === 27 && bytes[i + 1] === 112) return 'drawer';   // ESC p, sans rien à lire autour
    }
    return 'other';
  }

  /* LE RÉVEIL PART AVEC LA COMMANDE (28 nov. 2026). Le pont du comptoir
   * interroge le relais toutes les 5 s au repos et toutes les secondes pendant
   * 2 min après un travail (functions/api/print/jobs.js) ; une imprimante
   * endormie met elle-même plusieurs secondes à rouvrir son port. Un réveil au
   * moment de l'encaissement arrivait donc trop tard. Il part maintenant dès
   * que la commande commence (premier article, table ouverte, fenêtre de
   * paiement) et couvre TOUTES les imprimantes que la commande touchera : celle
   * de la caisse et chaque poste lié (cuisine, bar), en UN seul dépôt. Chaque
   * imprimante qui a imprimé ou a été réveillée depuis moins d'une minute est
   * sautée : dix articles coûtent un appel, pas dix. L'appli iPad, qui parle aux
   * imprimantes en direct, frappe elle-même à chacune (knockPrinter), sans passer
   * par le serveur. Un pont local reçoit ses réveils sur 127.0.0.1, sans lui non plus. */
  var WAKE_MEMORY_MS = 60000;
  var MAX_WAKE_TARGETS = 6;
  var printerTouchedAt = {};
  function printerKey(t) { return t && t.ip ? String(t.ip) + ':' + (Number(t.port) || 9100) : ''; }
  function notePrinterTouched(t) { var k = printerKey(t); if (k) printerTouchedAt[k] = Date.now(); }
  /* L'imprimante de la caisse, puis celles des postes LIÉS. Un profil que plus
     aucun poste n'utilise reste dans les réglages mais ne se réveille pas. */
  function orderPrinters() {
    var out = [], seen = {};
    function add(p) {
      if (!p || !p.ip || out.length >= MAX_WAKE_TARGETS) return;
      var t = { ip: String(p.ip), port: Number(p.port) || 9100 };
      if (seen[printerKey(t)]) return;
      seen[printerKey(t)] = 1; out.push(t);
    }
    add(getConfig());
    try {
      var sc = typeof getStationConfig === 'function' ? getStationConfig() : null;
      var bindings = (sc && sc.bindings) || {}, bound = {};
      Object.keys(bindings).forEach(function (station) { if (bindings[station]) bound[bindings[station]] = 1; });
      ((sc && sc.profiles) || []).forEach(function (p) { if (p && bound[p.id]) add(p); });
    } catch (_) {}
    return out;
  }

  /* Plusieurs imprimantes, un seul dépôt : `targets`. `target` garde la
     première, pour qu'un serveur plus ancien réveille au moins la caisse. */
  function wakeViaRelay(t) {
    var list = Array.isArray(t) ? t : [t];
    var qs = relayMerchantQS();
    return relayFetch('/jobs' + qs, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ target: list[0], targets: list, dataB64: 'EAE=', kind: 'wake' }),
    }, 6000).then(function (r) {
      return (r.j && r.j.ok) ? { ok: true, via: 'relay', id: r.j.id, count: list.length } : { ok: false, reason: (r.j && r.j.error) || 'relay-offline' };
    }).catch(function () { return { ok: false, reason: 'relay-unreachable' }; });
  }

  function wakeLocal(t) {
    return saveBridgeTarget(t).then(function (saved) {
      if (!saved || !saved.ok) return { ok: false, reason: saved && saved.error || 'bridge-capability-required' };
      return fetch(bridgeBase() + '/kiwi/wake', {
        method: 'POST', headers: bridgeHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ printerIp: t.ip, port: t.port || 9100 }),
      }).then(function (r) {
        return r.json().then(function (j) {
          if (j && j.timing) lastTiming = j.timing;
          return (j && j.ok) ? { ok: true, via: 'bridge', waking: true } : { ok: false, reason: (j && j.error) || 'wake-failed' };
        }, function () { return { ok: false, reason: 'bad-response' }; });
      });
    }).catch(function () { bridgePort = 0; return { ok: false, reason: 'bridge-unreachable', unreachable: true }; });
  }

  /* Une imprimante après l'autre : le pont enregistre chaque cible avant de la
     réveiller, et deux enregistrements simultanés n'ont rien à y gagner. Celles
     que le pont local n'a pas pu joindre repartent par le relais. */
  function wakeAllLocal(list) {
    var results = [];
    return list.reduce(function (chain, t) {
      return chain.then(function () { return wakeLocal(t).then(function (r) { results.push(r); }); });
    }, Promise.resolve()).then(function () {
      var lost = list.filter(function (_, i) { return results[i] && results[i].unreachable; });
      if (lost.length) return wakeViaRelay(lost);
      var good = results.filter(function (r) { return r && r.ok; }).length;
      return good ? { ok: true, via: 'bridge', waking: true, count: good } : (results[0] || { ok: false, reason: 'wake-failed' });
    });
  }

  /* Sans cible : toutes les imprimantes de la commande. Avec une cible : elle seule. */
  function wakePrinter(target) {
    var list = (target ? [relayTargetOf(target)] : orderPrinters()).filter(function (t) { return t && t.ip; });
    if (!list.length) return Promise.resolve({ ok: false, reason: 'not-configured' });
    var now = Date.now();
    if (nativeSocket()) {
      var quiet = list.filter(function (t) { var l = lineOf({ host: t.ip, port: t.port }); return now - Math.max(l.okAt, l.triedAt) >= WAKE_MEMORY_MS; });
      if (!quiet.length) return Promise.resolve({ ok: true, throttled: true });
      return Promise.all(quiet.map(function (t) { return knockPrinter(t); })).then(function (all) {
        return { ok: all.every(function (r) { return r.ok; }), via: 'socket', count: all.length };
      });
    }
    var due = list.filter(function (t) { return now - (printerTouchedAt[printerKey(t)] || 0) >= WAKE_MEMORY_MS; });
    if (!due.length) return Promise.resolve({ ok: true, throttled: true });
    due.forEach(function (t) { printerTouchedAt[printerKey(t)] = now; });
    if (bridgePort && bridgeMode === 'secure') return wakeAllLocal(due);
    return ping().then(function (j) { return j ? wakeAllLocal(due) : wakeViaRelay(due); });
  }
  /* Comment ce poste atteint une imprimante du commerce : 'direct' (l'appli, un câble, le pont du même
     ordinateur), 'relay' (le serveur, puis la tablette du pont), ou '' tant qu'on n'a pas cherché. Le
     serveur s'en sert pour ne pas confier les commandes à une caisse dont le pont ne répond plus. */
  function printPath() {
    var known = knownPath();
    if (known) return Promise.resolve(known);
    return Promise.race([ping().then(knownPath), new Promise(function (resolve) { setTimeout(function () { resolve(''); }, 2500); })]);
  }
  ping.path = printPath;
  /* Bons sortis en direct, sauvés au second essai, imprimantes muettes : l'état envoyé au serveur
     (assets/printer/print-diag.js) dit de loin si un commerce est vraiment à zéro raté. */
  ping.lines = function () {
    if (!nativeSocket()) return null;
    return Object.assign({}, lineTotals, { down: Object.keys(lines).filter(function (k) { return lines[k].fails > 1; }).slice(0, 8) });
  };
  function knownPath() {
    var denied = Object.keys(lines).some(function (k) { return lines[k].fails && lines[k].reason === 'local-network-denied'; });
    if ((nativeSocket() && !denied) || bridgePort || btConnected() || usbConnected()) return 'direct';
    return nativeSocket() || localBridge === 'down' ? 'relay' : '';
  }
  /* Les lignes directes de l'appli vers les imprimantes, pour leur contrôle (assets/printer-health.js). */
  try { window.KiwiPrinterLines = { direct: function () { return !!nativeSocket(); }, knock: knockPrinter, inUse: orderPrinters }; } catch (_) {}
  /* Les caisses boutique et maison annoncent le premier article par cet
     événement plutôt que d'appeler l'imprimante elles-mêmes. */
  try {
    if (typeof window.addEventListener === 'function') {
      window.addEventListener('kiwi:sale-activity', function () { try { wakePrinter(); } catch (_) {} });
    }
  } catch (_) {}

  /* /transport-part:2 */
  return {
    bridgeBase: bridgeBase,
    withTimeout: withTimeout,
    bridgeHeaders: bridgeHeaders,
    bridgeTarget: bridgeTarget,
    saveBridgeTarget: saveBridgeTarget,
    pairLocalBridge: pairLocalBridge,
    pingPort: pingPort,
    ping: ping,
    btConnected: btConnected,
    connectBluetooth: connectBluetooth,
    disconnectBluetooth: disconnectBluetooth,
    btWrite: btWrite,
    usbSupported: usbSupported,
    usbConnected: usbConnected,
    usbPickEndpoint: usbPickEndpoint,
    connectUsb: connectUsb,
    reconnectUsb: reconnectUsb,
    disconnectUsb: disconnectUsb,
    usbWrite: usbWrite,
    nativeSocket: nativeSocket,
    nativeSocketTarget: nativeSocketTarget,
    printQueueIdle: printQueueIdle,
    discoveryNotice: discoveryNotice,
    maybeDiscoverNativePrinter: maybeDiscoverNativePrinter,
    noteNativeFailure: noteNativeFailure,
    nativeSocketSend: nativeSocketSend,
    nativeSocketFirst: nativeSocketFirst,
    bridgePrintBytes: bridgePrintBytes,
    viaRelayOrFail: viaRelayOrFail,
    bridgePrintNow: bridgePrintNow,
    relayMerchantQS: relayMerchantQS,
    relayFetch: relayFetch,
    relayProbe: relayProbe,
    relayClientRef: relayClientRef,
    relayTargetOf: relayTargetOf,
    watchRelayJob: watchRelayJob,
    relayEnqueue: relayEnqueue,
    relayPairCode: relayPairCode,
    relayRevoke: relayRevoke,
    relayKind: relayKind,
    wakeViaRelay: wakeViaRelay,
    wakePrinter: wakePrinter,
    BRIDGE_PORTS: BRIDGE_PORTS,
    bt: bt,
    usb: usb,
    get bridgeMode() { return bridgeMode; },
    get bridgeCapability() { return bridgeCapability; },
    get lastTiming() { return lastTiming; },
  };
  };
})();
