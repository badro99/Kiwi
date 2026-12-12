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
ok(/via: 'socket'/.test(bridge) && /timeoutMs: 4000/.test(bridge), 'un envoi natif réussi annonce socket avec un délai de 4 s');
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
ok(/case \.waiting/.test(swift) && /local-network-denied/.test(swift), 'iOS signale la permission réseau local refusée');
/* Jon's Burgers, 12 déc. 2026 : « Réseau local refusé » alors que la connexion
 * attendait pour une autre raison (iPad hors Wi-Fi, pas de route). Toute attente
 * comptait comme un refus, et le refus coupe la recherche de l'imprimante.
 * Apple (TN3179) : le refus se lit dans currentPath.unsatisfiedReason. */
ok(/unsatisfiedReason == \.localNetworkDenied/.test(swift), 'iOS lit le refus dans le chemin réseau (unsatisfiedReason, TN3179), pas dans l’attente');
ok(!/sawWaiting/.test(swift), 'une attente non expliquée ne se transforme plus en refus réseau local');
ok(/-65570/.test(swift), 'le refus de politique DNS (-65570) compte comme refus réseau local');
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

/* Run: mutation return r.ok ? next() : r preserves all text contracts but
 * sends a successful socket print through the fallback, duplicating paper. */
{
  const vm = await import('node:vm');
  const strict = await import('node:assert/strict');
  const { createRequire } = await import('node:module');
  const { declaration } = createRequire(import.meta.url)('./js-declarations.cjs');
  const source = read('assets/printer/transports.js');
  let plugin = true, cfg = { ip: '192.0.2.1' }, answer = { ok: true, bytes: 3 }, fallback = 0;
  const sends = [], failures = [];
  const ctx = vm.createContext({ window: { Capacitor: { isNativePlatform: () => plugin,
    isPluginAvailable: () => true, Plugins: { KiwiPrinterSocket: { send: async options => {
      sends.push(options); if (answer instanceof Error) throw answer; return answer;
    } } } }, KiwiEscPos: { toB64: bytes => Buffer.from(bytes).toString('base64') } },
    getConfig: () => cfg, noteNativeFailure: reason => failures.push(reason), nativeFailureCount: 0 });
  vm.runInContext(['nativeSocket', 'nativeSocketTarget', 'nativeSocketSend', 'nativeSocketFirst']
    .map(name => declaration(source.slice(source.indexOf('  function ' + name + '(')), name)).join('\n'), ctx);
  const bytes = new Uint8Array([27, 64, 10]);
  const next = async () => { fallback++; return { ok: true, via: 'fallback' }; };
  strict.equal((await ctx.nativeSocketFirst(bytes, null, next)).via, 'socket');
  strict.equal(fallback, 0, 'run: successful socket sends never duplicate on fallback');
  strict.equal(sends[0].host, '192.0.2.1'); strict.equal(sends[0].port, 9100);
  strict.equal(sends[0].timeoutMs, 4000); strict.equal(sends[0].data, 'G0AK');
  answer = { ok: false, code: 'local-network-denied' };
  strict.equal((await ctx.nativeSocketFirst(bytes, { ip: '192.0.2.2', port: 9200 }, next)).via, 'fallback');
  strict.equal(sends[1].host, '192.0.2.2'); strict.equal(sends[1].port, 9200);
  answer = new Error('unreachable'); await ctx.nativeSocketFirst(bytes, null, next);
  strict.deepEqual(failures, ['local-network-denied', 'unreachable']);
  /* A send cut after bytes left (send-timeout, uncertain) may already be on paper:
     the bridge or relay must not print it a second time. */
  const before = fallback;
  answer = { ok: false, code: 'send-timeout', uncertain: true };
  const cut = await ctx.nativeSocketFirst(bytes, null, next);
  strict.equal(cut.uncertain, true, 'run: an uncertain native send is reported as uncertain');
  strict.equal(fallback, before, 'run: an uncertain native send never falls through to another transport');
  failures.pop(); sends.pop();
  plugin = false; await ctx.nativeSocketFirst(bytes, null, next);
  plugin = true; cfg = {}; await ctx.nativeSocketFirst(bytes, null, next);
  strict.equal(sends.length, 3, 'run: missing plugin or IP bypasses socket');
  strict.equal(fallback, 4);
  /* Run: a send cut after the connection opened may already be on paper. It
   * must come back uncertain and never reach the bridge or the relay. */
  plugin = true; cfg = { ip: '192.0.2.1' };
  for (const code of ['send-timeout', 'send-failed']) {
    answer = { ok: false, code, uncertain: true };
    const r = await ctx.nativeSocketFirst(bytes, null, next);
    strict.equal(r.uncertain, true, `run: ${code} stays uncertain`);
    strict.equal(r.reason, code);
  }
  strict.equal(fallback, 4, 'run: an uncertain socket send never falls through to a second transport');
  answer = { ok: false, code: 'timeout' };
  const plain = await ctx.nativeSocketFirst(bytes, null, next);
  strict.equal(plain.via, 'fallback', 'run: a connection that never opened still falls through');
  strict.equal(fallback, 5);
  pass += 5;
}

console.log('print-socket-test: ' + pass + ' contrôles' + (process.exitCode ? ' · ÉCHEC' : ' ✓'));
