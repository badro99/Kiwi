// vision-import-deadline-test · r22, vision#A0 and vision#B0.
// A0: the dashboard's photo import (assets/ai-image-import.js) gave up at 45 s while the
//     server read the photo with two models and no deadline (menu) or 2 × 25 s: a valid
//     fallback answer late in its budget was thrown away, and the daily quota spent.
//     Now each model gets VISION_IMPORT_TIMEOUT_MS on the server, the pair is bounded,
//     and the client waits CLIENT_IMPORT_DEADLINE_MS, longer than the pair and under
//     Safari's one minute. Proven with a simulated clock against the live files.
// B0: a menu price read above 99 999 was clamped to 99 999 in silence. Now the price
//     stays empty, the read value comes back (priceTooHigh) and the review says so.
// Red-before: AII_SRC (ai-image-import.js), MI_SRC / SI_SRC (menu-/salle-import.js),
// MS_SRC (menu-scan.js) replace the live file.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = new URL('..', import.meta.url).pathname;
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const load = async (env, rel) => {
  if (!process.env[env]) return import('../' + rel);
  const tmp = path.join(ROOT, path.dirname(rel), '.zz-' + env.toLowerCase() + '-' + process.pid + '.js');
  fs.writeFileSync(tmp, fs.readFileSync(process.env[env]));
  try { return await import(tmp); } finally { fs.rmSync(tmp, { force: true }); }
};
const { VISION_IMPORT_TIMEOUT_MS, CLIENT_IMPORT_DEADLINE_MS } = await import('../functions/api/ai/_vision.js');
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; console.log('  ✓ ' + m); };

ok(VISION_IMPORT_TIMEOUT_MS * 2 + 3000 <= CLIENT_IMPORT_DEADLINE_MS && CLIENT_IMPORT_DEADLINE_MS < 60000,
  `the client deadline (${CLIENT_IMPORT_DEADLINE_MS} ms) outlasts two model budgets (2 × ${VISION_IMPORT_TIMEOUT_MS}) plus transit, under Safari's minute`);

/* A0 client: a simulated clock. The server's answer is a timer at `replyAt`; the client's
   own deadline is whatever ai-image-import.js arms. Firing in time order shows who wins. */
async function clientCall(replyAt) {
  const timers = [];
  const fakeSet = (fn, ms) => { timers.push({ fn, ms }); return timers.length; };
  const win = { KiwiCloudDoc: { currentSlug: () => 'pasta-corner' } };
  const ctx = vm.createContext({ window: win, KiwiCloudDoc: win.KiwiCloudDoc, document: { createElement: () => ({}) }, AbortController, Promise, JSON, Error, Object, setTimeout: fakeSet, clearTimeout: () => {},
    fetch: (_, o) => new Promise((resolve, reject) => {
      o.signal.addEventListener('abort', () => reject(new Error('aborted')));
      fakeSet(() => resolve({ status: 200, ok: true, json: async () => ({ ok: true, items: [{ name: 'Tajine', price: 80 }] }) }), replyAt);
    }) });
  vm.runInContext(process.env.AII_SRC ? fs.readFileSync(process.env.AII_SRC, 'utf8') : read('assets/ai-image-import.js'), ctx);
  const outcome = win.KiwiAiImageImport.callApi('/api/ai/menu-import', { kind: 'image', image: 'data:image/jpeg;base64,AA' }).then((d) => ({ ok: true, d }), (e) => ({ ok: false, e: e.message }));
  await new Promise(setImmediate);
  const armed = timers.filter((t) => t.ms !== replyAt).map((t) => t.ms);
  for (const t of [...timers].sort((a, b) => a.ms - b.ms)) { t.fn(); await new Promise(setImmediate); }
  return { ...(await outcome), armed };
}
{
  const late = VISION_IMPORT_TIMEOUT_MS * 2 - 500;   // the fallback answers half a second before its own deadline
  const r = await clientCall(late);
  ok(r.ok && r.d.items[0].name === 'Tajine', `a fallback answer at ${late} ms reaches the owner (old client gave up at 45 000): ${JSON.stringify(r.ok ? 'ok' : r.e)}`);
  ok(r.armed.length === 1 && r.armed[0] === CLIENT_IMPORT_DEADLINE_MS, 'the client arms exactly the shared deadline: ' + r.armed);
  const never = await clientCall(CLIENT_IMPORT_DEADLINE_MS + 5000);
  ok(!never.ok && never.e === 'timeout', 'a server silent past the deadline still ends in a named timeout');
}

/* A0 server: both import routes bound each model; both silent ends in a named error. */
for (const [env, rel, call] of [['MI_SRC', 'functions/api/ai/menu-import.js', (m, e) => m.runVision(e, 'data:image/jpeg;base64,AA', 'fr')], ['SI_SRC', 'functions/api/ai/salle-import.js', (m, e) => m.runVision(e, 'data:image/jpeg;base64,AA')]]) {
  const mod = await load(env, rel);
  const realSet = globalThis.setTimeout, seen = [];
  globalThis.setTimeout = (fn, ms, ...a) => { if (ms === VISION_IMPORT_TIMEOUT_MS) { seen.push(ms); return realSet(fn, 0, ...a); } return realSet(fn, ms, ...a); };
  const never = new Promise(() => {});
  let out;
  try {
    out = await Promise.race([call(mod, { AI: { run: () => never } }).then(() => 'answered', (e) => 'rejected:' + e.message), new Promise((r) => realSet(() => r('hung'), 1500))]);
  } finally { globalThis.setTimeout = realSet; }
  ok(/^rejected:.*model-timeout/.test(out), `${rel}: two silent models end in model-timeout, never an endless wait (${out})`);
  ok(seen.length === 2, `${rel}: each model gets VISION_IMPORT_TIMEOUT_MS (${seen.length} deadlines armed)`);
}

/* B0 server: no silent clamp. */
{
  const { validateMenuItems } = await load('MI_SRC', 'functions/api/ai/menu-import.js');
  const v = validateMenuItems({ items: [{ name: 'Caviar', price: 125000 }, { name: 'Méchoui', price: 99999 }, { name: 'Thé', price: 12.5 }] }).items;
  ok(v[0].price === null && v[0].priceTooHigh === 125000, 'a price read at 125 000 is left empty with the read value returned, not clamped to 99 999: ' + JSON.stringify(v[0]));
  ok(v[1].price === 99999 && v[1].priceTooHigh === undefined && v[2].price === 12.5, '99 999 and ordinary prices are unchanged');
}

/* B0 client: the review says which dish and what was read (live menu-scan.js controller). */
for (const lang of ['fr', 'en', 'ar']) {
  let review, events = {};
  const stage = { innerHTML: '' };
  const Kiwi = { modal: () => ({ close() {}, el: { setAttribute() {}, querySelector: (q) => q === '[data-kms-stage]' ? stage : null, addEventListener: (type, cb) => { events[type] = cb; } } }) };
  const i18n = read('assets/i18n.js'), start = i18n.indexOf('const T = '), end = i18n.indexOf('\n  };', start);
  const T = vm.runInNewContext(i18n.slice(start, end + 5) + '; T;');
  const window = { Kiwi, KiwiI18n: { T, getLang: () => lang },
    KiwiCatalogImport: { openMenuWithCsv: (csv, options) => { review = { csv, options }; } },
    KiwiAiImageImport: { busyHtml: () => 'Reading', callApi: async () => ({ items: [{ name: 'Caviar', cat: 'Mer', price: null, priceTooHigh: 125000 }, { name: 'Thé', cat: 'Boissons', price: 12 }] }), downscaleImage: async () => 'data:image/jpeg;base64,AA' } };
  window.KiwiMenuScanReader = undefined;
  vm.runInNewContext(read('assets/menu-scan-reader.js'), { window, document: { createElement: () => ({}) }, setTimeout, clearTimeout });
  vm.runInNewContext(process.env.MS_SRC ? fs.readFileSync(process.env.MS_SRC, 'utf8') : read('assets/menu-scan.js'), { window, Kiwi, KiwiCatalogImport: window.KiwiCatalogImport,
    document: { getElementById: () => true, documentElement: { lang } }, AbortController, localStorage: { getItem: () => lang } });
  window.KiwiMenuScan.open();
  events.change({ target: { matches: () => true, files: [{ type: 'image/jpeg', name: 'carte.jpg', size: 1000 }] } });
  for (let i = 0; i < 5 && !review; i++) await new Promise(setImmediate);
  const want = { fr: 'Prix lu au-delà de 99 999', en: 'Price read above 99,999', ar: 'سعر مقروء يتجاوز 99 999' }[lang];
  ok(review && review.options.scanNotices.some((s) => s.includes(want) && s.includes('Caviar (125000)')), `${lang}: the review names the dish and the price that was read (${JSON.stringify(review && review.options.scanNotices)})`);
}

console.log(`✓ vision-import-deadline · ${n} checks`);
process.exit(0);
