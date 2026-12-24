#!/usr/bin/env node
/* Kiwi · la vitesse de chaque écran, mesurée toujours de la même façon.
 *
 * Un serveur local qui répond comme Cloudflare (HTTP/2, brotli, les règles de
 * cache de _headers), un Chrome ralenti comme une tablette d'entrée de gamme
 * sur une 4G ordinaire, et pour chaque écran la médiane de plusieurs passages.
 * Rien ne sort de la machine : aucune adresse extérieure n'est jointe, /api/
 * répond « hors ligne » sauf pour les scénarios qui apportent leurs réponses.
 *
 *   node tools/speed-bench.mjs                          tous les écrans
 *   node tools/speed-bench.mjs --only=landing,till      certains
 *   node tools/speed-bench.mjs --root <copie du site>   une autre version
 *   node tools/speed-bench.mjs --runs=5 --cpu=4 --out resultats.json
 *
 * Comparer deux versions : une copie de chaque (git archive), même machine,
 * même heure, --runs=5, puis tools/speed-bench.mjs --compare avant.json apres.json.
 * Mode d'emploi et lecture des chiffres : docs/ops/SPEED.md. */
import fs from 'node:fs';
import http2 from 'node:http2';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (name, fallback) => {
  const i = process.argv.findIndex((a) => a === '--' + name || a.startsWith('--' + name + '='));
  if (i < 0) return fallback;
  const a = process.argv[i];
  return a.includes('=') ? a.slice(a.indexOf('=') + 1) : (process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : true);
};
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const median = (list) => { const s = list.filter((n) => Number.isFinite(n)).sort((a, b) => a - b); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null; };

/* ── Le serveur ─────────────────────────────────────────────────────────── */
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.gif': 'image/gif', '.woff2': 'font/woff2', '.woff': 'font/woff', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon', '.mp4': 'video/mp4', '.webm': 'video/webm', '.wasm': 'application/wasm', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml', '.glb': 'model/gltf-binary', '.hdr': 'application/octet-stream' };
const TEXT = /\.(html|js|mjs|css|svg|json|webmanifest|txt|xml)$/;
function certificate(dir) {
  const key = path.join(dir, 'key.pem'), cert = path.join(dir, 'cert.pem');
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-days', '2', '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost'], { stdio: 'ignore' });
  const der = crypto.createPublicKey(crypto.createPrivateKey(fs.readFileSync(key))).export({ type: 'spki', format: 'der' });
  return { key: fs.readFileSync(key), cert: fs.readFileSync(cert), pin: crypto.createHash('sha256').update(der).digest('base64') };
}
/* Les règles de _headers qui comptent pour la vitesse. */
function cacheRule(p) {
  if (/^\/assets\/(fonts|icons)\//.test(p)) return 'public, max-age=31536000';
  if (p.startsWith('/assets/')) return 'public, max-age=3600, stale-while-revalidate=604800';
  if (p.startsWith('/_next/static/')) return 'public, max-age=31536000, immutable';
  return 'public, max-age=0, must-revalidate';
}
/* Compressé une fois par contenu, gardé dans le dossier temporaire : le premier
   passage ne doit pas payer la compression que Cloudflare a déjà faite. */
const SQUEEZE = path.join(os.tmpdir(), 'kiwi-speed-br');
function squeezed(raw) {
  const file = path.join(SQUEEZE, crypto.createHash('sha1').update(raw).digest('hex') + '.br');
  try { return fs.readFileSync(file); } catch (_) {}
  const out = zlib.brotliCompressSync(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 } });
  try { fs.mkdirSync(SQUEEZE, { recursive: true }); fs.writeFileSync(file, out); } catch (_) {}
  return out;
}
export function warmUp(root) {
  let n = 0; const walk = (dir) => { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const f = path.join(dir, e.name); if (e.isDirectory()) walk(f); else if (TEXT.test(e.name)) { const raw = fs.readFileSync(f); if (raw.length > 256) { squeezed(raw); n++; } } } };
  walk(path.join(root, 'assets')); for (const f of fs.readdirSync(root)) if (TEXT.test(f)) { const raw = fs.readFileSync(path.join(root, f)); if (raw.length > 256) squeezed(raw); }
  return n;
}
export async function serve(root, { api = {}, stack = '' } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kiwi-speed-'));
  const tls = certificate(dir), held = new Map(), log = [], calls = [];
  const server = http2.createSecureServer({ key: tls.key, cert: tls.cert, allowHTTP1: true, settings: { maxConcurrentStreams: 100 } }, async (req, res) => {
    const url = new URL(req.url, 'https://localhost'), p = decodeURIComponent(url.pathname);
    if (p.startsWith('/api/') || p.startsWith('/auth/')) {
      const chunks = []; for await (const c of req) chunks.push(c);
      const call = [Date.now(), req.method, p + url.search.replace(/merchant=[^&]*&?/, '').slice(0, 80), 0, 0, 0]; calls.push(call);
      res.on('finish', () => { call[3] = Date.now() - call[0]; call[4] = res.statusCode; });
      if (stack && api[p] === undefined) {   // la vraie pile locale (tools/kiwi-local-stack.mjs), base fictive
        const headers = {}; for (const [k, v] of Object.entries(req.headers)) if (!k.startsWith(':') && !/^(host|connection|content-length|accept-encoding)$/.test(k)) headers[k] = v;
        if (headers.origin) headers.origin = stack; if (headers.referer) headers.referer = headers.referer.replace(/^https:\/\/localhost:\d+/, stack);
        let r; try { r = await fetch(stack + req.url, { method: req.method, headers, body: /^(GET|HEAD)$/.test(req.method) ? undefined : Buffer.concat(chunks), redirect: 'manual' }); } catch (_) { res.writeHead(502); return res.end(); }
        const raw = Buffer.from(await r.arrayBuffer()), back = {}; r.headers.forEach((v, k) => { if (!/^(set-cookie|connection|keep-alive|transfer-encoding|content-length|date)$/.test(k)) back[k] = v; });
        const set = r.headers.getSetCookie?.() || []; if (set.length) back['set-cookie'] = set;
        const br = raw.length > 512 && /json|text/.test(back['content-type'] || '') && /\bbr\b/.test(req.headers['accept-encoding'] || '');
        if (br) back['content-encoding'] = 'br';
        const out = br ? zlib.brotliCompressSync(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 } }) : raw;
        call[5] = out.length; res.writeHead(r.status, { ...back, 'content-length': out.length }); return res.end(req.method === 'HEAD' ? undefined : out);
      }
      const hit = api[req.method + ' ' + p] ?? api[p];
      const out = typeof hit === 'function' ? await hit({ url, method: req.method, body: Buffer.concat(chunks).toString('utf8') }) : hit;
      if (out === undefined) { res.writeHead(503, { 'content-type': 'application/json' }); return res.end('{"error":"offline"}'); }
      const body = Buffer.from(JSON.stringify(out.body !== undefined ? out.body : out));
      res.writeHead(out.status || 200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      return res.end(body);
    }
    let file = path.resolve(root, '.' + p);
    if (!file.startsWith(root)) { res.writeHead(403); return res.end(); }
    let entry = held.get(p);
    if (!entry) {
      try { if (fs.statSync(file).isDirectory()) file = path.join(file, 'index.html'); } catch (_) { if (fs.existsSync(file + '.html')) file += '.html'; }
      let raw; try { raw = fs.readFileSync(file); } catch (_) { res.writeHead(404, { 'content-type': 'text/plain' }); return res.end('404'); }
      const ext = path.extname(file).toLowerCase();
      entry = { type: MIME[ext] || 'application/octet-stream', etag: '"' + crypto.createHash('sha1').update(raw).digest('hex').slice(0, 20) + '"', raw,
        br: TEXT.test(file) && raw.length > 256 ? squeezed(raw) : null };
      held.set(p, entry);
    }
    const headers = { 'content-type': entry.type, 'cache-control': cacheRule(p), etag: entry.etag, 'x-content-type-options': 'nosniff' };
    if (req.headers['if-none-match'] === entry.etag) { res.writeHead(304, headers); return res.end(); }
    const br = entry.br && /\bbr\b/.test(req.headers['accept-encoding'] || '');
    if (br) headers['content-encoding'] = 'br';
    const body = br ? entry.br : entry.raw;
    headers['content-length'] = body.length;
    log.push(p);
    res.writeHead(200, headers); res.end(req.method === 'HEAD' ? undefined : body);
  });
  await new Promise((ok, ko) => { server.once('error', ko); server.listen(0, 'localhost', ok); });
  return { base: 'https://localhost:' + server.address().port, pin: tls.pin, log, calls, close: () => { server.close(); server.closeAllConnections?.(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

/* ── Les conditions ─────────────────────────────────────────────────────── */
export const NET = {
  /* « 4G rapide » des outils Chrome, l'ordinaire d'un téléphone en ville. */
  '4g': { latency: 165, downloadThroughput: 1.0125e6, uploadThroughput: 1.6875e5 },
  /* « 4G lente », la mesure de référence de Lighthouse et de Google sur mobile. */
  slow4g: { latency: 562.5, downloadThroughput: 1.8e5, uploadThroughput: 8.4375e4 },
  /* L'app native : ses fichiers sont dans l'appareil. */
  local: null,
};
export const VIEW = {
  phone: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  tablet: { width: 1180, height: 820, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  desktop: { width: 1440, height: 900, deviceScaleFactor: 1, isMobile: false, hasTouch: false },
};
/* Posé avant toute ligne de la page. */
function probe() {
  const b = window.__bench = { fcp: 0, lcp: 0, lcpWhat: '', cls: 0, long: [], events: [], ready: 0 };
  const see = (type, fn, extra) => { try { new PerformanceObserver((l) => l.getEntries().forEach(fn)).observe({ type, buffered: true, ...extra }); } catch (_) {} };
  see('paint', (e) => { if (e.name === 'first-contentful-paint') b.fcp = e.startTime; });
  see('largest-contentful-paint', (e) => { b.lcp = e.startTime; b.lcpWhat = (e.element ? e.element.tagName.toLowerCase() + (e.element.className && typeof e.element.className === 'string' ? '.' + e.element.className.trim().split(/\s+/)[0] : '') : '') + (e.url ? ' ' + e.url.split('/').pop().slice(0, 40) : ''); });
  see('layout-shift', (e) => { if (!e.hadRecentInput) b.cls += e.value; });
  see('longtask', (e) => b.long.push([Math.round(e.startTime), Math.round(e.duration)]));
  see('event', (e) => { if (e.interactionId) b.events.push([e.name, Math.round(e.startTime), Math.round(e.duration), Math.round(e.processingStart - e.startTime), Math.round(e.processingEnd - e.processingStart)]); }, { durationThreshold: 16 });
}

/* hosted : la même copie locale, mais la page se croit sur kiwi-os.com (KiwiEnv.isReal, porte d'appairage…) ; rien ne sort de la machine. */
export async function launch(pin, puppeteer, hosted = '') {
  const executablePath = process.env.KIWI_CHROMIUM_BIN || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(fs.existsSync);
  return puppeteer.launch({ executablePath, headless: true, args: ['--no-sandbox', '--ignore-certificate-errors-spki-list=' + pin, '--host-resolver-rules=' + (hosted ? `MAP kiwi-os.com:443 localhost:${hosted},` : '') + 'MAP * ~NOTFOUND, EXCLUDE localhost', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--force-prefers-no-reduced-motion'] });
}

const cost = async (cdp) => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
/* Une page neuve, les mêmes conditions pour tout le monde. */
export async function open(browser, ctx, { view, net, cpu, storage = {}, cookies = [], sw = false, dark = false }) {
  const page = await ctx.newPage();
  for (const c of cookies) await page.setCookie({ ...c, domain: 'localhost', path: '/' });
  await page.setViewport(VIEW[view]);
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }]);
  if (!sw) await page.setBypassServiceWorker(true);
  const cdp = await page.createCDPSession();
  await cdp.send('Performance.enable'); await cdp.send('Network.enable', { maxTotalBufferSize: 1e7, maxResourceBufferSize: 5e6 });
  if (NET[net]) await cdp.send('Network.emulateNetworkConditions', { offline: false, ...NET[net] });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu });
  const wire = { requests: 0, bytes: 0, byType: {}, failed: 0, outside: [] }, kind = new Map();
  cdp.on('Network.requestWillBeSent', (e) => { if (/^https?:/.test(e.request.url)) { wire.requests++; const h = new URL(e.request.url).hostname; if (h !== 'localhost') wire.outside.push(h); } });
  cdp.on('Network.responseReceived', (e) => {
    kind.set(e.requestId, e.type);
    /* Une réponse venue d'ailleurs que cette machine rendrait la mesure fausse, et toucherait le vrai site. */
    const from = e.response.remoteIPAddress || '';
    if (from && !/^(?:127\.|\[?::1\]?$)/.test(from)) { console.error('speed-bench : réponse venue du réseau (' + new URL(e.response.url).hostname + '), arrêt.'); process.exit(2); }
  });
  cdp.on('Network.loadingFinished', (e) => { const t = kind.get(e.requestId) || 'Other'; wire.bytes += e.encodedDataLength; wire.byType[t] = (wire.byType[t] || 0) + e.encodedDataLength; });
  cdp.on('Network.loadingFailed', () => { wire.failed++; });
  await page.evaluateOnNewDocument(probe);
  await page.evaluateOnNewDocument((entries, noSw) => {
    try { for (const [k, v] of Object.entries(entries)) if (localStorage.getItem(k) === null) localStorage.setItem(k, v); } catch (_) {}
    if (noSw) try { Object.defineProperty(navigator.serviceWorker, 'register', { value: () => new Promise(() => {}), configurable: true }); } catch (_) {}
  }, storage, !sw);
  const errors = []; page.on('pageerror', (e) => errors.push(String(e.message || e).split('\n')[0]));
  return { page, cdp, wire, errors };
}
/* Quand l'écran est là ET que le processeur a rendu la main : la fin de la
   dernière tâche longue avant une demi-seconde de calme. */
export const settledAt = (ready, long) => { let t = ready; for (const [s, d] of long.slice().sort((a, b) => a[0] - b[0])) { if (s + d <= t) continue; if (s - t > 500) break; t = s + d; } return t; };

export async function load(s, base, target, ready, { quiet = 1500 } = {}) {
  const before = await cost(s.cdp);
  /* Le guet part avec la page : « prêt » est l'instant où l'écran l'est, pas celui où l'outil regarde. */
  await s.page.evaluateOnNewDocument((src) => { const f = (0, eval)('(' + src + ')'); (function look() { try { if (!window.__bench.ready && f()) window.__bench.ready = performance.now(); } catch (_) {} if (!window.__bench.ready) requestAnimationFrame(look); })(); }, ready.toString());
  await s.page.goto(base + target, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await s.page.waitForFunction(() => window.__bench && window.__bench.ready, { polling: 100, timeout: 120000 });
  let last = -1;
  for (let i = 0; i < 40; i++) { await sleep(quiet / 3); const n = await s.page.evaluate(() => { const l = window.__bench.long; return l.length ? l[l.length - 1][0] + l[l.length - 1][1] : 0; }); const now = await s.page.evaluate(() => performance.now()); if (now - Math.max(n, last) > quiet) break; }
  const b = await s.page.evaluate(() => ({ ...window.__bench, long: window.__bench.long.slice(), dcl: performance.getEntriesByType('navigation')[0].domContentLoadedEventEnd, load: performance.getEntriesByType('navigation')[0].loadEventEnd, nodes: document.querySelectorAll('*').length }));
  const after = await cost(s.cdp), d = (k) => (after[k] - before[k]) * 1000;
  return { firstPaint: Math.round(b.fcp), biggest: Math.round(b.lcp), biggestWhat: b.lcpWhat, ready: Math.round(b.ready), usable: Math.round(settledAt(b.ready, b.long)), shift: +b.cls.toFixed(4), blocked: b.long.reduce((n, [, x]) => n + Math.max(0, x - 50), 0), longest: Math.max(0, ...b.long.map((x) => x[1])), dcl: Math.round(b.dcl),
    script: Math.round(d('ScriptDuration')), style: Math.round(d('RecalcStyleDuration')), layout: Math.round(d('LayoutDuration')), work: Math.round(d('TaskDuration')), heapMB: +(after.JSHeapUsedSize / 1048576).toFixed(1), nodes: b.nodes,
    requests: s.wire.requests, kb: Math.round(s.wire.bytes / 1024), kbByType: Object.fromEntries(Object.entries(s.wire.byType).map(([k, v]) => [k, Math.round(v / 1024)])) };
}
/* L'écran posé, sans qu'on y touche : ce qu'il coûte encore. */
export async function idle(s, ms = 8000) {
  await sleep(500);
  const a = await cost(s.cdp); await sleep(ms); const b = await cost(s.cdp), per = (k) => +((b[k] - a[k]) / (ms / 1000)).toFixed(2);
  return { cpuPct: +((b.TaskDuration - a.TaskDuration) / (ms / 1000) * 100).toFixed(1), restylesPerSec: per('RecalcStyleCount'), layoutsPerSec: per('LayoutCount') };
}
/* Un vrai geste : du doigt posé à l'image suivante, comme le mesure Chrome (INP). */
export async function tap(s, name, act, settle = 700) {
  await s.page.evaluate(() => { window.__bench.events.length = 0; window.__bench.long.length = 0; });
  const a = await cost(s.cdp), t0 = Date.now();
  await act(s.page);
  await sleep(settle);
  const b = await cost(s.cdp), e = await s.page.evaluate(() => ({ events: window.__bench.events.slice(), long: window.__bench.long.slice() }));
  const worst = e.events.reduce((m, x) => Math.max(m, x[2]), 0);
  return { name, ms: worst || 16, longest: Math.max(0, ...e.long.map((x) => x[1])), work: Math.round((b.TaskDuration - a.TaskDuration) * 1000), wall: Date.now() - t0 };
}
/* Un défilement au doigt : combien d'images arrivent en retard. */
export async function scroll(s, { x, y, distance = -2400, speed = 1600 }) {
  await s.page.evaluate(() => { const f = window.__frames = []; let last = performance.now(); window.__framesOn = true; (function tick(t) { f.push(t - last); last = t; if (window.__framesOn) requestAnimationFrame(tick); })(last); });
  await s.cdp.send('Input.synthesizeScrollGesture', { x, y, yDistance: distance, speed, gestureSourceType: 'touch', repeatCount: 0 }).catch(() => {});
  const f = await s.page.evaluate(() => { window.__framesOn = false; return window.__frames.slice(1); });
  const late = f.filter((d) => d > 25).length;
  return { frames: f.length, late, latePct: +(late / Math.max(1, f.length) * 100).toFixed(1), worst: Math.round(Math.max(0, ...f)) };
}

/* ── Les écrans ─────────────────────────────────────────────────────────── */
const visible = (sel) => `() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; }`;
export const SCREENS = {
  landing: { label: 'Site public, accueil', url: '/fr/', view: 'phone', net: 'slow4g', ready: visible('h1') },
  dashboard: { label: 'Tableau de bord', url: '/dashboard.html', view: 'phone', net: '4g', ready: visible('.kpi, [data-kpi], .dr-label') },
  till: { label: 'Caisse', url: '/kiwi-caisse.html', view: 'tablet', net: '4g', ready: '() => document.readyState !== "loading" && window.KiwiPosDispatch' },
  waiter: { label: 'Serveur', url: '/kiwi-serveur.html', view: 'phone', net: '4g', ready: '() => document.readyState !== "loading" && document.body.innerText.trim().length > 20' },
  kitchen: { label: 'Cuisine', url: '/kiwi-cuisine.html', view: 'tablet', net: '4g', ready: '() => document.readyState !== "loading" && document.body.innerText.trim().length > 20' },
  order: { label: 'Commande client (QR)', url: '/OrderPro.html', view: 'phone', net: '4g', ready: '() => document.readyState !== "loading" && document.body.innerText.trim().length > 20' },
  booking: { label: 'Réservation', url: '/booking.html', view: 'phone', net: '4g', ready: '() => document.readyState !== "loading" && document.body.innerText.trim().length > 20' },
  console: { label: 'Console', url: '/kiwi-admin.html', view: 'desktop', net: '4g', ready: '() => document.readyState !== "loading" && document.body.innerText.trim().length > 20' },
};

/* Deux fichiers --out côte à côte : l'écart en %, moins est mieux partout. */
const LINES = [['firstPaint', 'première image', 'ms'], ['biggest', 'plus grande image', 'ms'], ['usable', 'utilisable', 'ms'], ['blocked', 'processeur bloqué', 'ms'], ['shift', 'saut de mise en page', ''], ['requests', 'requêtes', ''], ['kb', 'téléchargé', 'Ko']];
export function compare(before, after) {
  const out = [];
  for (const [id, now] of Object.entries(after.screens)) {
    const then = before.screens[id]; if (!then) continue;
    const rows = LINES.map(([key, label, unit]) => [label, then.cold[key], now.cold[key], unit]);
    rows.push(['repos, un processeur occupé à', then.idle?.cpuPct, now.idle?.cpuPct, '%'], ['repos, recalculs de style par seconde', then.idle?.restylesPerSec, now.idle?.restylesPerSec, '']);
    out.push(now.label, ...rows.filter(([, a, b]) => Number.isFinite(a) && Number.isFinite(b)).map(([label, a, b, unit]) => '  ' + label.padEnd(40) + String(a).padStart(8) + ' → ' + String(b).padStart(8) + ' ' + unit.padEnd(3) + (a ? ' ' + (b > a ? '+' : '') + Math.round((b / a - 1) * 100) + ' %' : '')));
  }
  return out.join('\n');
}

async function main() {
  const from = process.argv.indexOf('--compare');
  if (from > 0) { const [a, b] = process.argv.slice(from + 1, from + 3).map((f) => JSON.parse(fs.readFileSync(f, 'utf8'))); console.log(compare(a, b)); return; }
  const root = path.resolve(arg('root', HERE)), runs = Number(arg('runs', 3)), cpu = Number(arg('cpu', 4)), only = String(arg('only', '') || '').split(',').filter(Boolean);
  const req = createRequire(path.join(HERE, 'app/package.json')), puppeteer = req('puppeteer-core');
  const server = await serve(root), browser = await launch(server.pin, puppeteer), out = { root, at: new Date().toISOString(), cpu, runs, screens: {} };
  try {
    for (const [id, scr] of Object.entries(SCREENS)) {
      if (only.length && !only.includes(id)) continue;
      const cold = [], errors = new Set();
      for (let i = 0; i < runs; i++) {
        const ctx = await browser.createBrowserContext();
        const s = await open(browser, ctx, { view: scr.view, net: scr.net, cpu, storage: { kiwiLang: 'fr', kiwiCaisseLang: 'fr', kiwiSkipOnboard: '1' } });
        cold.push(await load(s, server.base, scr.url, scr.ready));
        if (i === runs - 1) cold.idle = await idle(s, 5000);
        s.errors.forEach((e) => errors.add(e));
        await ctx.close();
      }
      const med = {}; for (const k of Object.keys(cold[0])) med[k] = typeof cold[0][k] === 'number' ? median(cold.map((c) => c[k])) : cold[0][k];
      out.screens[id] = { label: scr.label, cold: med, idle: cold.idle, errors: [...errors] };
      const m = med;
      console.log(`${id.padEnd(10)} paint ${String(m.firstPaint).padStart(5)} | biggest ${String(m.biggest).padStart(5)} | ready ${String(m.ready).padStart(5)} | usable ${String(m.usable).padStart(5)} | blocked ${String(m.blocked).padStart(5)} (longest ${m.longest}) | shift ${m.shift} | ${m.requests} req ${m.kb} KB | script ${m.script} style ${m.style} layout ${m.layout} | ${m.nodes} nodes ${m.heapMB} MB | idle ${cold.idle.cpuPct}% ${cold.idle.restylesPerSec}/s${errors.size ? ' | errors ' + [...errors].slice(0, 2).join(' ; ').slice(0, 160) : ''}`);
    }
  } finally { await browser.close().catch(() => {}); server.close(); }
  const file = arg('out', ''); if (file && file !== true) fs.writeFileSync(file, JSON.stringify(out, null, 1));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().catch((e) => { console.error(e); process.exit(1); });
