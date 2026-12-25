#!/usr/bin/env node
import printerTestSource from './printer-test-source.cjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
let pass = 0;
function ok(value, message) {
  if (!value) { console.error('  ✗ ' + message); process.exitCode = 1; return; }
  pass++;
}

const bridge = printerTestSource() + '\n' + read('assets/printer/pairing-ui.js');
const socketIndex = bridge.indexOf('return nativeSocketFirst(bytes, null, viaWebTransports)');
const relayIndex = bridge.indexOf('function viaRelayOrFail');
ok(socketIndex > 0 && relayIndex > 0, 'le transport socket natif et le relais existent');
ok(/function nativeSocketFirst[\s\S]*if \(!nativeSocket\(\) \|\| !nativeSocketTarget\(target\)\) return next\(\);/.test(bridge), 'sans plugin ou sans IP, la chaîne web reprend immédiatement');
ok(/function printBytesToTarget[\s\S]*nativeSocketFirst\(bytes, networkTarget,[\s\S]*bridgePrintBytes/.test(bridge), 'une cible de poste IP essaie le socket avant le pont et le relais');
ok(/function printBytes[\s\S]*function viaWebTransports[\s\S]*return nativeSocketFirst\(bytes, null, viaWebTransports\)/.test(bridge), 'la configuration globale essaie le socket avant Bluetooth, USB, pont et relais');
ok(/Rechercher sur le réseau/.test(bridge) && /socket\.scan\(\{ port:/.test(bridge), 'le modal natif propose la recherche réseau');
ok(/socket\.probe\(\{ host:[\s\S]*nativeSocketSend\(slip, target\)/.test(bridge), 'Tester sonde puis imprime un ticket court');

/* The plugin's TypeScript contract, compiled: what the caisse may call and get
 * back type-checks, and what it may not (an unknown code, uncertain: false, a
 * send without data) is refused by the compiler. */
{
  const { createRequire } = await import('node:module');
  let ts = null;
  try { ts = createRequire(import.meta.url)('../app/node_modules/typescript'); } catch { console.log('○ skip  typescript unavailable (npm --prefix app ci)'); }
  if (ts) {
    const DEFS = path.join(root, 'app/plugins/kiwi-printer-socket/src/definitions.ts');
    const head = "import type { KiwiPrinterSocketPlugin, PrinterSocketError, PrinterSocketErrorCode } from './definitions';\ndeclare const p: KiwiPrinterSocketPlugin;\n";
    const probes = {
      good: head + "export const a = [p.send({ host: '192.0.2.1', port: 9100, data: 'G0A=' }), p.probe({ host: '192.0.2.1', port: 9100 }), p.scan(), p.scan({ port: 9100 })];\n"
        + "export const codes: PrinterSocketErrorCode[] = ['local-network-denied', 'bad-args', 'send-timeout', 'send-failed'];\n"
        + "export const cut: PrinterSocketError = { ok: false, code: 'send-timeout', message: '', uncertain: true };\n",
      unknownCode: head + "export const c: PrinterSocketErrorCode = 'jammed';\n",
      uncertainFalse: head + "export const e: PrinterSocketError = { ok: false, code: 'send-failed', message: '', uncertain: false };\n",
      sendNoData: head + "export const s = p.send({ host: 'h', port: 9100 });\n",
      probeNoOptions: head + "export const q = p.probe();\n",
    };
    const dir = path.dirname(DEFS), files = Object.fromEntries(Object.entries(probes).map(([k, v]) => [path.join(dir, '__probe_' + k + '.ts'), v]));
    const options = { strict: true, noEmit: true, target: ts.ScriptTarget.ES2020, lib: ['lib.es2020.d.ts'], types: [], skipLibCheck: true };
    const host = ts.createCompilerHost(options);
    const getSourceFile = host.getSourceFile.bind(host), fileExists = host.fileExists.bind(host), readFile = host.readFile.bind(host);
    host.getSourceFile = (name, v) => files[name] != null ? ts.createSourceFile(name, files[name], v) : getSourceFile(name, v);
    host.fileExists = (name) => files[name] != null || fileExists(name);
    host.readFile = (name) => files[name] ?? readFile(name);
    const program = ts.createProgram(Object.keys(files), options, host);
    const errors = (k) => program.getSemanticDiagnostics(program.getSourceFile(path.join(dir, '__probe_' + k + '.ts'))).length
      + program.getSyntacticDiagnostics(program.getSourceFile(path.join(dir, '__probe_' + k + '.ts'))).length;
    ok(errors('good') === 0, 'les définitions TypeScript compilent send, probe et scan (scan sans options), et les codes publics, uncertain compris');
    ok(errors('unknownCode') > 0, 'un code d’erreur hors liste est refusé : les codes publics sont typés');
    ok(errors('uncertainFalse') > 0, 'uncertain ne peut valoir que true : un échec après le début de l’envoi est typé incertain');
    ok(errors('sendNoData') > 0, 'send exige ses options (data compris)');
    ok(errors('probeNoOptions') > 0, 'probe exige ses options');
  }
}

// SocketAttempt moved to its own file on 9 Dec 2026 so printer-socket-swift-test can compile it.
const swift = read('app/plugins/kiwi-printer-socket/ios/Sources/KiwiPrinterSocket/KiwiPrinterSocketPlugin.swift')
  + '\n' + read('app/plugins/kiwi-printer-socket/ios/Sources/KiwiPrinterSocket/SocketAttempt.swift');
ok(/import Network/.test(swift) && /NWConnection\(/.test(swift), 'iOS utilise Network.framework');
/* Jon's Burgers, 12 déc. 2026 : « Réseau local refusé » alors que la connexion
 * attendait pour une autre raison (iPad hors Wi-Fi, pas de route). Toute attente
 * comptait comme un refus, et le refus coupe la recherche de l'imprimante.
 * Apple (TN3179) : le refus se lit dans currentPath.unsatisfiedReason. */
ok(/case \.waiting/.test(swift) && /unsatisfiedReason == \.localNetworkDenied/.test(swift) && /-65570/.test(swift) && !/sawWaiting/.test(swift),
  'iOS ne signale le refus réseau local que si le chemin le dit (unsatisfiedReason, TN3179, ou DNS -65570) ; une attente ordinaire n’est plus un refus');
ok(/active < 32/.test(swift) && /nextHost <= 254/.test(swift), 'le scan iOS couvre le /24 avec 32 connexions maximum');

// SocketSend.java holds the socket itself since 9 Dec 2026 (printer-socket-jvm-test runs it).
const java = read('app/plugins/kiwi-printer-socket/android/src/main/java/com/kiwios/printersocket/KiwiPrinterSocketPlugin.java')
  + '\n' + read('app/plugins/kiwi-printer-socket/android/src/main/java/com/kiwios/printersocket/SocketSend.java');
ok(/newFixedThreadPool\(32\)/.test(java) && /new Socket\(\)/.test(java), 'Android utilise java.net.Socket avec 32 connexions maximum');
ok(/if outcome\.uncertain \{ result\["uncertain"\] = true \}/.test(swift), 'iOS transmet uncertain à la caisse');
ok(/if \(sent\.uncertain\) result\.put\("uncertain", true\)/.test(java), 'Android transmet uncertain à la caisse');

const plist = read('app/ios/App/App/Info.plist');
ok(/NSLocalNetworkUsageDescription[\s\S]*Kiwi envoie vos tickets à l'imprimante thermique de votre réseau local\./.test(plist), 'Info.plist explique précisément le réseau local en français');
ok(/NSBonjourServices[\s\S]*_printer\._tcp[\s\S]*_pdl-datastream\._tcp[\s\S]*_ipp\._tcp/.test(plist), 'Info.plist déclare les trois services Bonjour');
ok(!plist.includes('NSBluetoothAlwaysUsageDescription'), 'iOS v1 ne demande pas Bluetooth');

const manifest = read('app/android/app/src/main/AndroidManifest.xml');
for (const permission of ['INTERNET', 'ACCESS_WIFI_STATE', 'ACCESS_NETWORK_STATE', 'CAMERA']) {
  ok(manifest.includes('android.permission.' + permission), 'Android déclare ' + permission);
}
ok(!manifest.includes('android.permission.BLUETOOTH'), 'Android v1 ne demande pas Bluetooth');

const pkg = JSON.parse(read('app/package.json'));
ok(pkg.dependencies['kiwi-printer-socket'] === 'file:plugins/kiwi-printer-socket', 'le plugin local est une dépendance de l’app');

/* Run the real module: a successful socket print never reaches the fallback (two papers), a
 * plain failure gets one second try on a fresh connection, an uncertain one gets nothing. */
{
  const vm = await import('node:vm');
  const strict = await import('node:assert/strict');
  let plugin = true, cfg = { ip: '192.0.2.1' }, answers = [], fallback = 0, now = 1_800_000_000_000;
  const sends = [], notices = [];
  const window = {
    Capacitor: { isNativePlatform: () => plugin, isPluginAvailable: () => true, Plugins: { KiwiPrinterSocket: {
      send: async (options) => { sends.push(options); const a = answers.length > 1 ? answers.shift() : answers[0]; if (a instanceof Error) throw a; return a; },
      probe: async () => ({ ok: false, code: 'timeout' }), scan: async () => ({ ok: true, hosts: [] }) } } },
    KiwiEscPos: { toB64: (bytes) => Buffer.from(bytes).toString('base64') },
    addEventListener() {}, dispatchEvent: (e) => { notices.push(e); return true; },
  };
  const ctx = vm.createContext({ window, navigator: {}, Promise, Date: { now: () => now }, CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init.detail; } },
    setTimeout: (fn, ms) => { if (ms > 1000) return 0; now += ms; queueMicrotask(fn); return 1; }, clearTimeout() {} });
  vm.runInContext(read('assets/printer/transports.js'), ctx);
  const t = window.__kiwiPrinterTransports({ getConfig: () => cfg, setConfig() {}, getStationConfig: () => null, currentMerchantKey: () => 'x', ls: () => null, set() {}, fallbackNotice() {}, noteBridgeState() {} });
  const bytes = new Uint8Array([27, 64, 10]);
  const next = async () => { fallback++; return { ok: true, via: 'fallback' }; };
  const go = async (target, ...said) => { answers = said; sends.length = 0; fallback = 0; now += 600000; return t.nativeSocketFirst(bytes, target, next); };

  strict.equal((await go(null, { ok: true, bytes: 3 })).via, 'socket');
  strict.equal(fallback, 0, 'run: successful socket sends never duplicate on fallback');
  strict.deepEqual({ ...sends[0] }, { host: '192.0.2.1', port: 9100, data: 'G0AK', timeoutMs: 4000 });

  strict.equal((await go({ ip: '192.0.2.2', port: 9200 }, { ok: false, code: 'local-network-denied' })).via, 'fallback');
  strict.deepEqual([sends.length, sends[0].host, sends[0].port], [1, '192.0.2.2', 9200], 'run: iOS refused the local network, insisting changes nothing');
  strict.equal(notices.at(-1).detail.reason, 'local-network-denied', 'run: and the till is told why');

  strict.equal((await go(null, { ok: false, code: 'timeout' }, { ok: true, bytes: 3 })).via, 'socket', 'run: a printer that slept through the first connection gets a second one');
  strict.deepEqual([sends.length, fallback, sends[1].timeoutMs], [2, 0, 6000], 'run: and more time, before any other printer');
  strict.equal((await go(null, new Error('unreachable'))).via, 'fallback', 'run: a connection that never opened falls through after two tries');
  strict.deepEqual([sends.length, fallback], [2, 1]);

  /* A send cut after the connection opened may already be on paper: no second
     try, no bridge, no relay. */
  for (const code of ['send-timeout', 'send-failed']) {
    const r = await go(null, { ok: false, code, uncertain: true });
    strict.deepEqual([r.uncertain, r.reason, sends.length, fallback], [true, code, 1, 0], `run: ${code} stays uncertain and is sent once`);
  }
  strict.deepEqual([(await go(null, { ok: false, code: 'timeout' }, { ok: false, code: 'send-failed', uncertain: true })).uncertain, sends.length, fallback], [true, 2, 0], 'run: the same on the second try');

  plugin = false; await go(null, { ok: true }); strict.deepEqual([sends.length, fallback], [0, 1], 'run: no plugin, no socket');
  plugin = true; cfg = {}; await go(null, { ok: true }); strict.deepEqual([sends.length, fallback], [0, 1], 'run: no address, no socket');
  pass += 11;
}

console.log('print-socket-test: ' + pass + ' contrôles' + (process.exitCode ? ' · ÉCHEC' : ' ✓'));
