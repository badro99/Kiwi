#!/usr/bin/env node
/* ═══════════════════════════════════════════════════════════════════════════
 * Kiwi · LES IMPRIMANTES SE RÉVEILLENT AVEC LA COMMANDE, PAS AVEC LE PAIEMENT
 * ---------------------------------------------------------------------------
 * Le pont du comptoir interroge le relais toutes les 5 s au repos, toutes les
 * secondes pendant 2 min après un travail. Le premier ticket d'un service
 * attendait donc ce pas de 5 s, plus le réveil de l'imprimante elle-même.
 * Le réveil part maintenant dès qu'une commande commence (premier article,
 * table ouverte, fenêtre de paiement), et il couvre TOUTES les imprimantes que
 * la commande va toucher : la caisse et chaque poste lié (cuisine, bar), en UN
 * seul dépôt. Chaque imprimante qui a imprimé ou a été réveillée dans la
 * dernière minute est sautée, si bien qu'ajouter dix articles ne coûte qu'un
 * appel. L'appli iPad, qui parle aux imprimantes en direct, frappe elle-même à
 * chacune (25 déc. 2026, tools/print-ipad-printers-test.mjs) : rien ne part au serveur.
 * Avec un pont local, le réveil reste local : aucune requête vers le serveur.
 * ═══════════════════════════════════════════════════════════════════════════ */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE = fs.readFileSync(path.join(root, 'assets/printer/transports.js'), 'utf8');
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const flush = () => new Promise((r) => setTimeout(r, 0));

const CAISSE = { ip: '192.168.1.199', port: 9100 };
const KITCHEN = { id: 'k', name: 'Cuisine', type: 'network', ip: '192.168.1.100', port: 9100 };
const BAR = { id: 'b', name: 'Bar', type: 'network', ip: '192.168.1.87', port: 9100 };
const UNUSED = { id: 'old', name: 'Ancienne', type: 'network', ip: '192.168.1.50', port: 9100 };

function world({ bridge = false, socket = false, stations = { profiles: [KITCHEN, BAR, UNUSED], bindings: { cuisson: 'k', bar: 'b' } } } = {}) {
  let now = 1_800_000_000_000;
  const calls = [];
  const listeners = {};
  const FakeDate = class extends Date { static now() { return now; } };
  const fetch = (url, opts = {}) => {
    const body = opts.body ? JSON.parse(opts.body) : null;
    calls.push({ url: String(url), method: opts.method || 'GET', body });
    const json = (j, status = 200) => Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(j) });
    if (/127\.0\.0\.1:\d+\/kiwi\/ping/.test(url)) return bridge ? json({ ok: true, name: 'kiwi-printer-bridge', version: '1.6.0', capability: 'kbc_' + 'a'.repeat(64) }) : Promise.reject(new Error('refused'));
    if (/127\.0\.0\.1:\d+\/kiwi\/pair/.test(url)) return json({ ok: true, capability: 'cap-test' });
    if (/127\.0\.0\.1:\d+\/kiwi\/targets/.test(url)) return json({ ok: true });
    if (/127\.0\.0\.1:\d+\/kiwi\/wake/.test(url)) return json({ ok: true, warm: true });
    if (/\/api\/print\/jobs/.test(url)) return json({ ok: true, id: 'pj_' + calls.length });
    return json({ ok: false }, 404);
  };
  const sent = [], knocked = [];
  const sandbox = {
    console, JSON, Math, String, Number, Object, Array, Error, RegExp, Promise, Uint8Array, Date: FakeDate,
    setTimeout: (fn, ms) => (ms > 1000 ? 1 : setTimeout(fn, 0)), clearTimeout() {},
    AbortController: class { constructor() { this.signal = { aborted: false }; } abort() { this.signal.aborted = true; } },
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init && init.detail; } },
    fetch, navigator: {},
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
  };
  sandbox.window = sandbox;
  sandbox.addEventListener = (type, fn) => { (listeners[type] = listeners[type] || []).push(fn); };
  sandbox.dispatchEvent = (e) => { (listeners[e.type] || []).forEach((fn) => fn(e)); return true; };
  sandbox.KiwiEscPos = { toB64: (b) => Buffer.from(b).toString('base64') };
  if (socket) {
    sandbox.Capacitor = { isNativePlatform: () => true, isPluginAvailable: () => true,
      Plugins: { KiwiPrinterSocket: { send: (o) => { sent.push(o); return Promise.resolve({ ok: true, bytes: 3 }); }, probe: (o) => { knocked.push(o); return Promise.resolve({ ok: true, ms: 8 }); } } } };
  }
  vm.createContext(sandbox);
  vm.runInContext(SOURCE, sandbox, { filename: 'transports.js' });
  const store = {};
  const t = sandbox.__kiwiPrinterTransports({
    getConfig: () => ({ ip: CAISSE.ip, port: CAISSE.port }), setConfig() {}, currentMerchantKey: () => 'amira-cafe',
    ls: (k) => store[k] ?? null, set: (k, v) => { store[k] = v; }, fallbackNotice() {}, noteBridgeState() {},
    getStationConfig: () => stations, say() {},
  });
  const relayWakes = () => calls.filter((c) => /\/api\/print\/jobs/.test(c.url) && c.body && c.body.kind === 'wake');
  const localWakes = () => calls.filter((c) => /\/kiwi\/wake/.test(c.url));
  return { t, calls, sent, knocked, relayWakes, localWakes, tick: (ms) => { now += ms; }, emit: (type) => sandbox.dispatchEvent(new sandbox.CustomEvent(type, {})) };
}
const ips = (body) => (body.targets || [body.target]).map((x) => x.ip);

// 1 · Sans pont local : UN dépôt pour la caisse et les postes liés, jamais l'imprimante oubliée.
{
  const w = world();
  await w.t.wakePrinter();
  await flush();
  const wakes = w.relayWakes();
  ok(wakes.length === 1, `one relay request wakes every printer of the order (got ${wakes.length})`);
  ok(JSON.stringify(ips(wakes[0].body)) === JSON.stringify([CAISSE.ip, KITCHEN.ip, BAR.ip]), `the counter, kitchen and bar printers are named, the unbound one is not → ${ips(wakes[0].body)}`);
  ok(wakes[0].body.target && wakes[0].body.target.ip === CAISSE.ip, 'the first target is also sent as `target`, so an older server still wakes the counter printer');
  ok(/merchant=amira-cafe/.test(wakes[0].url), 'the wake carries the paired merchant');

  // 2 · Dix articles de plus dans la minute : aucune requête.
  for (let i = 0; i < 10; i++) { w.tick(3000); await w.t.wakePrinter(); }
  await flush();
  ok(w.relayWakes().length === 1, `adding items within a minute costs nothing more (got ${w.relayWakes().length})`);

  // 3 · Une minute plus tard la commande continue : un seul nouveau réveil.
  w.tick(31000);
  await w.t.wakePrinter();
  ok(w.relayWakes().length === 2 && ips(w.relayWakes()[1].body).length === 3, 'after a minute the order wakes the printers again, in one request');
}

// 4 · Un vrai ticket vaut un réveil : l'imprimante qui vient d'imprimer est sautée.
{
  const w = world();
  await w.t.relayEnqueue(new Uint8Array([27, 64, 10]), { ip: KITCHEN.ip, port: 9100 }, 'other', 'order-kitchen-1');
  w.tick(20000);
  await w.t.wakePrinter();
  const wakes = w.relayWakes();
  ok(wakes.length === 1 && JSON.stringify(ips(wakes[0].body)) === JSON.stringify([CAISSE.ip, BAR.ip]), `the kitchen printed 20 s ago, so only the counter and bar wake → ${wakes.length && ips(wakes[0].body)}`);
}

// 5 · Un réveil ciblé ne touche que sa cible.
{
  const w = world();
  await w.t.wakePrinter({ ip: BAR.ip, port: 9100 });
  ok(w.relayWakes().length === 1 && JSON.stringify(ips(w.relayWakes()[0].body)) === JSON.stringify([BAR.ip]), 'a targeted wake names only that printer');
  await w.t.wakePrinter();
  ok(JSON.stringify(ips(w.relayWakes()[1].body)) === JSON.stringify([CAISSE.ip, KITCHEN.ip]), 'the bar is remembered after its own wake');
}

// 6 · Un restaurant sans postes liés : la caisse seule.
{
  const w = world({ stations: { profiles: [UNUSED], bindings: {} } });
  await w.t.wakePrinter();
  ok(w.relayWakes().length === 1 && JSON.stringify(ips(w.relayWakes()[0].body)) === JSON.stringify([CAISSE.ip]), 'no bound station: only the counter printer wakes');
}

// 7 · Appli iPad avec la prise native : elle frappe elle-même à chaque imprimante de la commande, sans le serveur.
{
  const w = world({ socket: true });
  const r = await w.t.wakePrinter();
  ok(w.relayWakes().length === 0 && w.localWakes().length === 0, 'the native app never wakes through the server');
  ok(JSON.stringify(w.knocked.map((k) => k.host)) === JSON.stringify([CAISSE.ip, KITCHEN.ip, BAR.ip]), `it knocks at the counter, kitchen and bar, not at the unbound one → ${w.knocked.map((k) => k.host)}`);
  ok(r && r.ok && r.via === 'socket' && r.count === 3, `and answers for the three → ${JSON.stringify(r)}`);
  for (let i = 0; i < 10; i++) { w.tick(3000); await w.t.wakePrinter(); }
  ok(w.knocked.length === 3, `ten more items in the minute knock at nobody (got ${w.knocked.length})`);
  w.tick(31000);
  await w.t.wakePrinter();
  ok(w.knocked.length === 6 && w.sent.length === 0, 'a minute later the order knocks once more, and nothing was ever written');
}

// 8 · Pont local présent : le réveil reste sur 127.0.0.1, une imprimante après l'autre, zéro requête serveur.
{
  const w = world({ bridge: true });
  await w.t.wakePrinter();
  await flush();
  ok(w.t.bridgeMode === 'secure', 'the fake bridge answers as a paired, secure bridge');
  ok(w.relayWakes().length === 0, `a till with a local bridge never wakes through the server (got ${w.relayWakes().length})`);
  ok(JSON.stringify(w.localWakes().map((c) => c.body.printerIp)) === JSON.stringify([CAISSE.ip, KITCHEN.ip, BAR.ip]), `each printer gets its local wake → ${w.localWakes().map((c) => c.body.printerIp)}`);
}

// 9 · « kiwi:sale-activity » : l'événement que les caisses boutique et maison envoient au premier article.
{
  const w = world();
  w.emit('kiwi:sale-activity');
  await flush(); await flush();
  ok(w.relayWakes().length === 1, 'the sale-activity event wakes the printers');
  w.emit('kiwi:sale-activity');
  await flush();
  ok(w.relayWakes().length === 1, 'and a second item right after does not');
}

// 10 · Les caisses déclenchent le réveil au bon moment.
{
  const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
  const boutique = read('assets/pos-boutique/sales.js');
  const maison = read('assets/pos-maison/sales.js');
  const floor = read('assets/caisse-floor.js');
  const fn = (src, name) => { const i = src.indexOf('function ' + name + '('); return i < 0 ? '' : src.slice(i, src.indexOf('\n  }', i)); };
  ok(/kiwi:sale-activity/.test(fn(boutique, 'addToTicket')), 'boutique: adding to the ticket announces sale activity');
  ok(/kiwi:sale-activity/.test(fn(maison, 'addToTicket')), 'maison: adding to the ticket announces sale activity');
  ok(/kiwi:sale-activity/.test(fn(floor, 'openTable')), 'restaurant: opening a table announces sale activity');
  /* Le kit 2027 (la seule caisse restaurant depuis le 2 déc.) ouvre son paiement
     sans passer par les fenêtres classiques : une table restée ouverte huit
     minutes payait sans réveil, et le ticket attendait le pas de 5 s du pont
     (Pasta Corner, Table 7, 5 déc. 2026 : 4,6 s avant la prise en charge). */
  const kit = read('assets/caisse/till-frame.js');
  const fn4 = (src, name) => { const i = src.indexOf('function ' + name + '('); return i < 0 ? '' : src.slice(i, src.indexOf('\n    }', i)); };
  ok(/kiwi:sale-activity/.test(fn4(kit, 'tillKitOpenPay')), 'restaurant 2027: « Encaisser » announces sale activity');
  ok(/kiwi:sale-activity/.test(fn4(kit, 'tillKitPayShare')), 'restaurant 2027: paying one share announces sale activity');
}

console.log(`✓ printer wake: ${n} checks (one request for every printer of the order, a minute of memory per printer, the native app knocks by itself)`);
