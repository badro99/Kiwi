// Après une édition volontaire : python3 tools/rebuild-boutique-ticket-fixtures.py
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { retailCoreUrl } from './pos-retail-module-url-check.mjs';
if (!vm.SourceTextModule) {
  const child = spawnSync(process.execPath, ['--experimental-vm-modules', fileURLToPath(import.meta.url)], { stdio: 'inherit' });
  process.exit(child.status ?? 1);
}
const read = file => fs.readFileSync(file, 'utf8');
const original = gunzipSync(fs.readFileSync('tools/fixtures/pos-boutique/original.js.gz')).toString();
const map = JSON.parse(read('tools/fixtures/pos-boutique/split.json'));
const pristine = Object.entries(map.splitFiles).every(([file, hash]) => createHash('sha256').update(fs.readFileSync(file)).digest('hex') === hash);
if (pristine) {
assert.equal(createHash('sha256').update(original).digest('hex'), map.sha256);
// Every body fragment is identical, including whitespace, comments and strings.
const joined = [];
for (const chunk of map.chunks) {
  const source = read(chunk.file);
  const lead = source.match(/^(?:import .*;\n)+/)[0];
  const tail = source.match(/\nexport \{[^\n]+\};\n$/)[0];
  const expected = chunk.fragments.map(f => original.slice(f.start, f.end)).join('');
  assert.equal(source.slice(lead.length, -tail.length), expected, chunk.file + ': byte-identical body');
  for (const f of chunk.fragments) joined.push(f);
}
joined.sort((a,b) => a.start-b.start);
assert.equal(map.prefix + joined.map(f => original.slice(f.start,f.end)).join('') + map.suffix, original);
} else console.log('○ Boutique split proven at split time; files edited since, proof archived');
function realm(real) {
  const calls = [], values = new Map(), registered = [];
  const product = { price: 100, sizes: { TU: 5 }, colors: ['ivoire'] };
  const target = () => ({ addEventListener(name) { calls.push(['event',name]); }, removeEventListener() {} });
  const window = { ...target(), KiwiEnv: { isReal: () => real }, KiwiPosDispatch: { register(s) { registered.push(s); }, lock() {} },
    KiwiPosReprint: { provide(id, fn) { calls.push(['reprint',id]); this.provider = fn; } },
    KiwiBoutiqueCatalog: { compat: () => ({ P: new Proxy({}, { get: () => product }), RAYONS: [], BY_EAN: {} }) } };
  const document = { ...target(), documentElement: {}, querySelector: () => null, querySelectorAll: () => [] };
  const localStorage = { getItem(k) { calls.push(['read',k]); return values.get(k) ?? null; }, setItem(k,v) { calls.push(['write',k,String(v)]); values.set(k,String(v)); } };
  class Clock extends Date { constructor(...args) { super(...(args.length ? args : [1800000000000])); } static now() { return 1800000000000; } }
  const context = vm.createContext({ window, document, localStorage, Date: Clock, console, navigator: { onLine: true },
    location: { hostname: real ? 'kiwi-os.com' : 'localhost', search: '' },
    setTimeout() {}, clearTimeout() {}, setInterval() {}, clearInterval() {},
    fetch: async url => { calls.push(['fetch',url]); return { ok: true, json: async () => ({ credits: [] }) }; } });
  return { context, window, calls, registered, values };
}
async function modules(context) {
  const cache = new Map();
  function get(url) {
    if (!cache.has(url.href)) cache.set(url.href, new vm.SourceTextModule(read(fileURLToPath(url)), { context, identifier: url.href }));
    return cache.get(url.href);
  }
  const url = retailCoreUrl('boutique');
  const entry = get(url);
  await entry.link((specifier, owner) => get(new URL(specifier, owner.identifier)));
  await entry.evaluate();
  assert.equal(cache.size, 87, 'exactly one instance per stamped module (87th: market-out.js, what leaves a supermarket unsold; 86th: market-icon-lost.js, a supermarket picture that cannot arrive leaves its mark instead of a broken image; 85th: market-shelf.js, aisles, subcategories and suppliers of a supermarket; 84th: till-paid.js, how a supermarket expense is paid; 83rd: scan-guard.js, a barcode never lands in an amount; 76th to 82nd: the supermarket, its weights, by-weight.js, its desk, market.js, its shelf, market-inv.js, the money it gives back, market-refund.js on the shared refund-split.js, the scan and count screen it shares with the dashboard, market-stock.js, and its product form, market-form.js; 75th and 74th: the loyalty reward shared with the home shop, retail-reward.js, on the shared rule, loyalty-rules.js; 73rd: the long lists by pages, retail-pages.js; 72nd: the packaging each sale takes from stock, pos-boutique/pack-out.js; 71st: the register day, drawer money to the Z, pos-boutique/register.js; 70th: the camera scan sheet shared with the Maison till, retail-cam-scan.js; 69th: the online shop orders the till watches, pos-boutique/web-orders.js; 68th: the camera barcode reader, ZXing when the browser has no BarcodeDetector, cam-decoder.js; 67th: the cancelled avoir that undoes its return, avoir-undo.js; 66th: the cash drawer kick shared with the Maison till, pos-maison/drawer.js; 65th: the payment correction applied to the till journal, method-fix.js; 64th: the WhatsApp outreach tab shared with the Maison till, relances.js; 63rd: the ticket line gestures, swipe to duplicate and tap to edit, line-gestures.js; 62nd: the open tickets shared with the Maison till, retail-open-tickets.js; 61st: the fully offered ticket, offered.js; 60th: the Wallet card QR on the receipt, wallet-link.js; 55th to 59th: the piece sold without a label, odd-box.js; the receipt number scanned back to its ticket, ticket-scan.js; the stock movements chooser, stock-move.js; the cash movement shared with the Maison till, pos-maison/cash-moves.js, with the category of a till sortie, till-categories.js; 54th: the exchange price cut, exch-cut.js; 53rd: the drafts that survive a closed window, boutique-drafts.js; 52nd: the field error shared with the Maison till, field-error.js; 49th: oversell.js, vendre hors stock; 50th and 51st: the gift ticket, gift-ticket.js and receipt-gift.js), including cyclic imports (the money module is the sixth, the 2027 kit module the seventh, the ticket-remise and search modules the eighth and ninth, the inventory tools the tenth, the stock-movements screen the eleventh, the no-sale drawer the twelfth, the shared product photos the thirteenth, the ticket-number module the fourteenth, the till inventory access the fifteenth, the size screen the sixteenth, the two-ticket Z split the seventeenth, the size split and the size colours the eighteenth and nineteenth, the delivery returns screen the twentieth, the readable barcodes the twenty-first, the delivery recipient card the twenty-second (it creates the Ozon parcel), Ozon Express the twenty-third, the receipt document the twenty-fourth, the delivery exchange the twenty-fifth, the label picker the twenty-sixth, the return window the twenty-seventh, the merchant policies the twenty-eighth, and the bargain arithmetic and its switch, bargain.js and bargain-ui.js, and the cashier menu the 2027 kit opens, me-menu.js, and the shop-to-shop transfers, transfers.js, and the read-only stock of a sister shop, sister-stock.js, and the acompte settlement shared with the Maison till, retail-settle.js, and the discount sent with each sale, shared with the Maison till, pos-maison/sale-discount.js, and the exchange queue, exchange-queue.js, and the seller commissions: the day-close « Ventes par vendeur », pos-boutique/seller-day.js, and the « Vendu par » row of the payment sheet, pos-boutique/seller-pick.js, and the advance restock, pos-boutique/avance-restock.js, and the best sellers tab shared with the Maison till, retail-bestsellers.js, and the ticket price list (pos-boutique/price-list.js with the till-price-list.js it loads)), plus the card check and the calm-typing helper (pos-boutique/card-check.js, pos-boutique/calm-typing.js)');
}
for (const real of [false,true]) {
  const a = realm(real), b = realm(real);
  if (pristine) {
    // The monolith also runs with the shared inventory gate loaded.
    vm.runInContext('(function () {' + read('assets/till-inventory-access.js').replace(/export /g, '') + '\n})();', a.context);
    vm.runInContext(original, a.context);
  }
  await modules(b.context);
  await new Promise(r => setImmediate(r));
  assert.equal(b.registered.length,1);
  assert.equal(b.registered[0].id, 'boutique');
  for (const key of ['mount', 'onShow']) assert.equal(typeof b.registered[0][key], 'function');
  assert.equal(typeof b.window.KiwiPosReprint.provider, 'function');
  if (pristine) {
  assert.deepEqual(Object.keys(a.window).sort(), Object.keys(b.window).sort());
  const globals = w => JSON.stringify(w, (_key, value) => typeof value === 'function' ? value.toString() : value);
  assert.equal(globals(a.window), globals(b.window), 'global values and public function sources');
  assert.deepEqual(a.calls, b.calls, 'initialization order and persistence');
  assert.deepEqual([...a.values], [...b.values]);
  assert.equal(a.registered.length,1); assert.equal(b.registered.length,1);
  assert.equal(JSON.stringify(a.registered[0].greet), JSON.stringify(b.registered[0].greet));
  assert.equal(a.registered[0].id,b.registered[0].id);
  for (const name of ['mount','onShow']) assert.equal(a.registered[0][name].toString(),b.registered[0][name].toString());
  assert.equal(JSON.stringify(a.window.KiwiPosReprint.provider()), JSON.stringify(b.window.KiwiPosReprint.provider()));
  }
}
if (pristine) console.log('PASS Boutique split: exact body reconstruction; demo/real globals, registration, initialization, storage and reprint parity');
// Dispatcher waits for registration after the complete module graph loads.
const dispatch = read('assets/pos-dispatch.js');
const loader = dispatch.slice(dispatch.indexOf('  function ensureLoaded('), dispatch.indexOf('  function rootFor('));
for (const module of [false, true]) {
  const tags = [], apps = {}, loading = {};
  const context = vm.createContext({ apps, loading, EVERY_TILL: { deps: [] }, loadDep: () => Promise.resolve(), Promise, Error, encodeURIComponent,
    document: { createElement: tag => ({ tag }), head: { appendChild: el => tags.push(el) } } });
  vm.runInContext(loader + '\nthis.load = ensureLoaded;', context);
  const entry = { id: 'boutique', file: 'pos-boutique', rev: retailCoreUrl('boutique').searchParams.get('v'), module };
  const pending = context.load(entry);
  assert.equal(context.load(entry), pending, 'deduplicated load');
  const script = tags.find(t => t.tag === 'script');
  assert.equal(script.type, module ? 'module' : undefined);
  let resolved = false; pending.then(() => { resolved = true; });
  await Promise.resolve(); assert.equal(resolved, false);
  apps.boutique = {}; script.onload(); await pending;
  assert.equal(resolved, true);
}
/* A trade that needs other files first: all asked for at once, run one by one in their order, the trade last. */
const withDeps = dispatch.slice(dispatch.indexOf('  function loadDep('), dispatch.indexOf('  function rootFor('));
for (const module of [false, true]) {
  const hints = [], run = [], apps = {}, loading = {};
  const context = vm.createContext({ apps, loading, Promise, Error, encodeURIComponent,
    document: { createElement: tag => ({ tag }), head: { appendChild: el => (/preload/.test(el.rel || '') ? hints : run).push(el) } } });
  vm.runInContext(withDeps + '\nEVERY_TILL.deps.length = 0; this.load = ensureLoaded;', context);   // les fichiers communs à toutes les caisses se jouent à part
  const pending = context.load({ id: 'x', file: 'pos-x', rev: '7', module, deps: [{ file: 'a', rev: '1' }, { file: 'b', rev: '2' }, { file: 'c', rev: '3' }] });
  await Promise.resolve();
  assert.deepEqual(hints.map(h => [h.rel, h.as, h.href]), [['preload', 'script', 'assets/b.js?v=2'], ['preload', 'script', 'assets/c.js?v=3'],
    ['preload', 'style', 'assets/pos-x.css?v=7'], [module ? 'modulepreload' : 'preload', module ? undefined : 'script', 'assets/pos-x.js?v=7']], 'every file is asked for before the first one answers');
  for (const [i, file] of ['a.js?v=1', 'b.js?v=2', 'c.js?v=3'].entries()) {
    for (let spin = 0; spin < 50 && run.length <= i; spin++) await Promise.resolve();
    assert.equal(run.length, i + 1, 'one file runs at a time'); assert.equal(run[i].src, 'assets/' + file); run[i].onload();
  }
  for (let spin = 0; spin < 50 && run.length < 5; spin++) await Promise.resolve();
  assert.deepEqual(run.slice(3).map(t => t.href || t.src), ['assets/pos-x.css?v=7', 'assets/pos-x.js?v=7'], 'the trade itself comes last');
  apps.x = {}; run[4].onload(); await pending;
}
console.log('PASS Boutique loader: classic/module paths, deduplication, registration barrier and files asked for in one go');
