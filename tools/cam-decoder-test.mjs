/* cam-decoder · the boutique and maison till camera reads barcodes without
 * BarcodeDetector (Safari, iPad), through the vendored ZXing loaded on demand
 * (scorecard 319).
 *
 * The real vendored decoder reads a real EAN-13 drawn pixel by pixel, through
 * the same detect(video) shape openCamScan already loops on. */
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { registerHooks } from 'node:module';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
/* Every import the assets make, as node's loader resolves it: the URL a browser fetches. */
const resolved = [];
registerHooks({ resolve(specifier, context, next) {
  const r = next(specifier, context);
  if (context.parentURL && r.url.startsWith('file:')) { const u = new URL(r.url); resolved.push({ from: '/' + path.relative(ROOT, fileURLToPath(context.parentURL)), url: '/' + path.relative(ROOT, fileURLToPath(u)) + u.search }); }
  return r;
} });
/* The service worker, run: the URLs its install event precaches (kiwi-sw.js). */
async function swPrecache() {
  const on = {}, added = [];
  const self = { addEventListener: (t, f) => { on[t] = f; }, skipWaiting() {}, clients: { claim() {} }, location: { origin: 'https://kiwi.test' } };
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'kiwi-sw.js'), 'utf8'), { self, caches: { open: async () => ({ add: async (u) => { added.push(u); }, match: async (u) => { added.push(u); }, put: async () => {}, delete: async () => true }), keys: async () => [] }, fetch: async () => { throw new Error('hors ligne'); }, URL, console, setTimeout, clearTimeout, Promise });   // match : un fichier à empreinte passe par match/put (kiwi-sw.js › precacheOne)
  let pending = null;
  on.install({ waitUntil: (p) => { pending = p; } });
  await pending;
  return new Set(added);
}
const precached = await swPrecache();
let zxingSrc = null;
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
let n = 0;
const ok = (c, m) => { if (!c) { console.error('✗ ' + m); process.exit(1); } n++; };

/* ── An EAN-13 as pixels ───────────────────────────────────────────────── */
const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const R = L.map((c) => c.replace(/./g, (b) => (b === '0' ? '1' : '0')));
const G = R.map((c) => c.split('').reverse().join(''));
const PARITY = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
function ean13(twelve) {
  const d = twelve.split('').map(Number);
  const sum = d.reduce((s, x, i) => s + x * (i % 2 ? 3 : 1), 0);
  return twelve + ((10 - (sum % 10)) % 10);
}
function bars(code) {
  const d = code.split('').map(Number), par = PARITY[d[0]];
  let s = '101';
  for (let i = 1; i <= 6; i++) s += (par[i - 1] === 'L' ? L : G)[d[i]];
  s += '01010';
  for (let i = 7; i <= 12; i++) s += R[d[i]];
  return s + '101';
}
function image(code, mod = 3, h = 80) {
  const b = '0'.repeat(12) + bars(code) + '0'.repeat(12);
  const w = b.length * mod, data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = b[Math.floor(x / mod)] === '1' ? 0 : 255, i = (y * w + x) * 4;
    data[i] = data[i + 1] = data[i + 2] = v; data[i + 3] = 255;
  }
  return { w, h, data };
}
const CODE = ean13('611124578901');
const img = image(CODE);
const blank = { w: img.w, h: img.h, data: new Uint8ClampedArray(img.w * img.h * 4).fill(255) };

/* ── A document: scripts run the vendored bundle, canvases serve pixels ── */
let frame = img, scripts = 0, failLoad = false, drawn = 0;
const doc = {
  head: { appendChild(s) {
    scripts++;
    setTimeout(() => {
      if (failLoad) { s.onerror(); return; }
      ok(s.src === 'assets/vendor/zxing-browser.min.js?v=1', 'the same stamped URL the service worker precaches');
      zxingSrc = s.src;
      vm.runInThisContext(read('assets/vendor/zxing-browser.min.js'));
      s.onload();
    }, 0);
  } },
  createElement(tag) {
    if (tag === 'script') return {};
    const cv = { width: 0, height: 0 };
    cv.getContext = () => ({
      drawImage() { drawn++; },
      getImageData: (x, y, w, h) => ({ width: w, height: h, data: frame.w === w && frame.h === h ? frame.data : new Uint8ClampedArray(w * h * 4).fill(255) }),
    });
    return cv;
  },
};
globalThis.document = doc;
globalThis.window = globalThis; globalThis.self = globalThis;
delete globalThis.BarcodeDetector;

const M = await import('../assets/cam-decoder.js');

/* Load failure (offline before the first visit) answers null, and a later open tries again. */
failLoad = true;
ok(await M.makeDetector(['ean_13']) === null, 'no decoder file: null, openCamScan says the camera is unavailable');
failLoad = false;
const det = await M.makeDetector(['ean_13']);
ok(det && typeof det.detect === 'function', 'after a failed load, the next open loads the decoder');
ok(scripts === 2, 'the failed load is retried, not cached as a failure');
ok(globalThis.ZXingBrowser && typeof globalThis.ZXingBrowser.BrowserMultiFormatReader === 'function', 'the vendored bundle exposes BrowserMultiFormatReader');

let hits = await det.detect({ videoWidth: img.w, videoHeight: img.h });
ok(hits.length === 1 && hits[0].rawValue === CODE, 'the real ZXing reads the EAN-13 ' + CODE + ' (got ' + JSON.stringify(hits) + ')');
ok(drawn === 1, 'each read draws one video frame');
frame = blank;
hits = await det.detect({ videoWidth: blank.w, videoHeight: blank.h });
ok(Array.isArray(hits) && hits.length === 0, 'a frame without a code answers [] (the loop keeps going), not an exception');
hits = await det.detect({ videoWidth: 0, videoHeight: 0 });
ok(hits.length === 0 && drawn === 2, 'a video not ready yet is skipped without drawing');
const again = await M.makeDetector(['ean_13']);
ok(again && scripts === 2, 'an already loaded decoder is not fetched twice');

/* A large camera frame is scaled down before decoding. */
{
  const sizes = [];
  const d2 = M.zxingDetector({ createElement: () => { const cv = {}; cv.getContext = () => ({ drawImage() { sizes.push([cv.width, cv.height]); }, getImageData: (x, y, w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4).fill(255) }) }); return cv; } });
  await d2.detect({ videoWidth: 1920, videoHeight: 1080 });
  ok(sizes[0][0] === 960 && sizes[0][1] === 540, 'a 1920 px frame is read at 960 px');
}

/* BarcodeDetector wins when the browser has it (Chrome, Android). */
{
  let made = null;
  globalThis.BarcodeDetector = class { constructor(o) { made = o; } static async getSupportedFormats() { return ['ean_13', 'qr_code', 'aztec']; } detect() { return []; } };
  const before = scripts;
  const nat = await M.makeDetector(['ean_13', 'ean_8', 'qr_code']);
  ok(nat instanceof globalThis.BarcodeDetector, 'native BarcodeDetector is used when present');
  ok(JSON.stringify(made.formats) === '["ean_13","qr_code"]', 'only the formats the browser supports are asked for');
  ok(scripts === before, 'no ZXing load on a browser with BarcodeDetector');
  globalThis.BarcodeDetector = class { constructor() { throw new Error('nope'); } };
  const fb = await M.makeDetector(['ean_13']);
  ok(fb && !(fb instanceof globalThis.BarcodeDetector) && typeof fb.detect === 'function', 'a BarcodeDetector that throws falls back to ZXing');
  delete globalThis.BarcodeDetector;
}

/* cameraOk: getUserMedia alone, no BarcodeDetector required. */
{
  const nav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { value: { mediaDevices: { getUserMedia() {} } }, configurable: true });
  ok(M.cameraOk() === true, 'a Safari with getUserMedia and no BarcodeDetector may open the camera');
  Object.defineProperty(globalThis, 'navigator', { value: {}, configurable: true });
  ok(M.cameraOk() === false, 'no getUserMedia: no camera button');
  if (nav) Object.defineProperty(globalThis, 'navigator', nav);
}

/* ── Both tills use it, through one shared scan sheet ─────────────────── */
{
  const f = 'assets/retail-cam-scan.js', src = read(f);
  ok(/const detector = await makeDetector\(CAM_WANT\);\n\s*if \(stopped\) return;\n\s*if \(!detector\)/.test(src), f + ': openCamScan reads through makeDetector and stops cleanly if closed while loading');
  ok(!/new window\.BarcodeDetector/.test(src), f + ': no direct BarcodeDetector left in the scan sheet');
  const stamp = read('assets/pos-maison/sales.js').match(/retail-cam-scan\.js\?v=(\d+)/)[1];
  ok(read('kiwi-sw.js').includes("'/assets/retail-cam-scan.js?v=" + stamp + "'"), 'the service worker precaches the scan sheet at the stamped URL the tills import');
}
for (const [f, prefix] of [['assets/pos-boutique/sales.js', 'bq'], ['assets/pos-maison/sales.js', 'mz']]) {
  const src = read(f);
  ok(/import \{ camSupported, camScanner \} from '\.\.\/retail-cam-scan\.js\?v=\d+';/.test(src), f + ' imports the shared scan sheet');
  ok(src.includes("const openCamScan = camScanner({ prefix: '" + prefix + "'"), f + ': its scanner keeps the ' + prefix + '-cam classes');
  ok(!/new window\.BarcodeDetector/.test(src) && !/mediaDevices\.getUserMedia/.test(src), f + ': no direct camera access left in the till');
}
/* ── The shared scan sheet at run time: each till keeps its classes and its
   message language (the boutique translates, the Maison stays in French). ── */
{
  const saved = {}; for (const k of ['window', 'document', 'navigator']) saved[k] = Object.getOwnPropertyDescriptor(globalThis, k);
  const listeners = {}, appended = [], posted = [];
  const fakeWindow = { addEventListener(t, f) { listeners[t] = f; }, removeEventListener(t) { delete listeners[t]; } };
  Object.defineProperty(globalThis, 'window', { value: fakeWindow, configurable: true });
  Object.defineProperty(globalThis, 'navigator', { value: {}, configurable: true });
  Object.defineProperty(globalThis, 'document', { value: { body: { appendChild: (el) => appended.push(el) }, createElement: () => ({}) }, configurable: true });
  const C = await import('../assets/retail-cam-scan.js');
  const decoder = resolved.find((x) => x.from === '/assets/retail-cam-scan.js' && x.url.startsWith('/assets/cam-decoder.js'));
  ok(decoder && /^\/assets\/cam-decoder\.js\?v=\d+$/.test(decoder.url), 'assets/retail-cam-scan.js imports the shared decoder at a stamped URL (' + (decoder && decoder.url) + ')');
  ok(decoder && precached.has(decoder.url), 'the service worker precaches the decoder module at the URL the scan sheet imports (offline till)');
  Object.defineProperty(globalThis, 'navigator', { value: { mediaDevices: { getUserMedia() {} } }, configurable: true });
  delete fakeWindow.BarcodeDetector;
  ok(C.camSupported() === true, 'assets/retail-cam-scan.js: the camera button no longer needs BarcodeDetector (getUserMedia is enough)');
  Object.defineProperty(globalThis, 'navigator', { value: {}, configurable: true });
  ok(C.camSupported() === false, 'assets/retail-cam-scan.js: no camera and no native scanner, no camera button');
  for (const [prefix, say] of [['bq', (s) => 'EN:' + s], ['mz', (s) => s]]) {
    const toasts = [];
    const open = C.camScanner({ prefix, toast: (m) => toasts.push(m), say });
    delete fakeWindow.__kiwiHostCaps; delete fakeWindow.webkit;
    open(() => {});
    ok(toasts[0] === say('Lecture caméra indisponible sur ce navigateur, utilisez la douchette ou tapez le code') && !appended.length, prefix + ': no camera, the till says so in its own language and opens no sheet');
    fakeWindow.__kiwiHostCaps = { scan: true }; fakeWindow.webkit = { messageHandlers: { kiwiShell: { postMessage: (m) => posted.push(m) } } };
    const codes = [];
    open((c) => codes.push(c)); open((c) => codes.push(c));
    ok(posted.length === 1 && posted[0].scanCode.formats === 'retail', prefix + ': the native scanner is asked once while a scan is open');
    listeners['kiwi-native-scan']({ detail: { status: 'denied' } });
    ok(toasts[1] === say('Autorisez la caméra dans les réglages de l’appareil.'), prefix + ': a refused camera is said in the till language');
    open((c) => codes.push(c)); listeners['kiwi-native-scan']({ detail: { status: 'found', text: ' 6111 ' } });
    ok(posted.length === 2 && codes.join() === '6111', prefix + ': once closed, the next scan reads its trimmed code');
    posted.length = 0;
  }
  for (const [k, d] of Object.entries(saved)) if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k];
}
ok(zxingSrc && precached.has('/' + zxingSrc), 'and the vendored ZXing it loads, at the URL the decoder fetches');

console.log('✓ cam-decoder: ' + n + ' checks');
