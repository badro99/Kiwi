/* Kiwi AI · l'écran seul, sur un commerce d'essai, sans tableau de bord ni compte : une photo en deux secondes.
 *
 *   node tools/kiwi-ai/preview.mjs <dossier> [nom…]        les photos de la liste (SHOTS), ou celles nommées
 *   const p = await openPreview(); const page = await p.page({ shop: 'atlas', view: 'phone', lang: 'fr', dark: false });
 *
 * Les recherches passent par la vraie route (functions/api/agent/_door.js, lookup) sur une base en
 * mémoire. La porte et la session se testent ailleurs, sur le vrai serveur. */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { NOW } from './world.mjs';
import { localShops } from './shop-local.mjs';
import { openShop } from '../../functions/api/agent/_shop-data.js';
import { lookup } from '../../functions/api/agent/_door.js';
import { converse } from '../../functions/api/agent/_brain.js';
import { words } from '../../assets/kiwi-ai/core/known.mjs';
import { fake } from './fake-ai.mjs';
import { build, buildFiles } from '../build-kiwi-ai.mjs';
import { onRequestPost as saveRoute } from '../../functions/api/agent/save.js';
import { onRequestPost as billRoute } from '../../functions/api/ai/bill.js';
import { onRequestPost as voiceRoute } from '../../functions/api/ai/voice.js';
import * as receipts from '../../functions/api/expenses/receipt.js';
import { makeSession, SESS_COOKIE } from '../../functions/auth/_lib.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), TYPE = { '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };
export const SIZE = { phone: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, small: { width: 360, height: 700, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, tablet: { width: 1024, height: 1180, deviceScaleFactor: 1.5, hasTouch: true }, desktop: { width: 1440, height: 900, deviceScaleFactor: 1.5 } };
/* Ce que le faux modèle répond, selon la question. */
const PLAY = [
  [/lundi|monday|الاثنين/i, { calls: [['sales', { period: 'last_30_days', by: 'weekday' }]] }, { pace: 25, text: 'Le lundi est votre jour le plus calme, mais il rapporte encore.\n\n- **Fermer le lundi** ne fait gagner que si vos frais de ce jour dépassent sa marge.\n- Essayez d’abord d’ouvrir **de midi à 17 h**, là où il y a du monde.\n\nDites-moi ce que coûte une journée de personnel et je fais le calcul.' }],
  [/lente?ur|slow/i, { slow: 60000, text: 'Trop tard.' }],
];
const script = (q) => { if (/quota/i.test(q)) return { status: 429 }; if (/occup/i.test(q)) return { status: 503 }; if (/panne/i.test(q)) return { f: fake({ throw: 500 }) }; const l = PLAY.find(([re]) => re.test(q)); return { f: fake(...(l ? l.slice(1) : [{ pace: 25, text: 'Je regarde vos ventes et je reviens vers vous.' }])) }; };
const P2 = { sent: [], model: [], old: 0 };
/* Les photos de factures. SEEN : ce que le vrai modèle a répondu pour les factures d'essai (bills.mjs) ; `reads` : ce qu'il répondra
 * aux prochaines, un nom de SEEN, une réponse à lui, ou { status }. La réserve de photos vit en mémoire. */
export const SEEN = JSON.parse(fs.readFileSync(new URL('./bills-seen.json', import.meta.url), 'utf8'));
export const store = () => { const m = new Map(); return { all: m, put: async (k, v, o) => { m.set(k, { v: Buffer.from(v), o }); }, get: async (k) => (m.has(k) ? { body: m.get(k).v, httpMetadata: (m.get(k).o || {}).httpMetadata } : null), head: async (k) => (m.has(k) ? { key: k } : null), delete: async (k) => { m.delete(k); } }; };
export const eye = (next) => ({ run: async (model, p, o) => { const a = next(model, p, o); if (a && a.wait) await new Promise((r) => setTimeout(r, a.wait)); const v = a && a.wait ? a.say : a; if (v && v.status) throw Object.assign(new Error(v.error || 'essai ' + v.status), { status: v.status }); return { choices: [{ message: { content: typeof v === 'string' && !SEEN[v] ? v : JSON.stringify(SEEN[v] || v) } }], usage: { prompt_tokens: 1959, completion_tokens: 200 } }; } });
/* La voix : `voices` dit ce que Whisper écrira des prochaines, un texte ou { status } ou { wait, say } ; `ears` garde ce qu'il a reçu. */
const withEar = (voices, ears, other) => ({ run: async (model, p, o) => { if (!/whisper/.test(model)) return other.run(model, p, o); const a = voices.length ? voices.shift() : 'combien hier ?', v = a && a.wait ? a.say : a; ears.push({ model, bytes: typeof p.audio === 'string' ? Buffer.from(p.audio, 'base64') : Buffer.from(p.audio), lang: p.language, opts: o }); if (a && a.wait) await new Promise((r) => setTimeout(r, a.wait)); if (v && v.status) throw Object.assign(new Error('essai ' + v.status), { status: v.status }); return { text: v }; } });
/* Un micro dans la page : un son dont le test règle le volume (window.__mic.vol(0.3)), un refus ou une absence. live() : les prises encore ouvertes. */
export const fakeMic = (page) => page.evaluate(() => {
  const M = window.__mic = { asked: 0, tracks: [], deny: '', v: 0.3, gain: [], vol(v) { M.v = v; M.gain.forEach((g) => { g.gain.value = v; }); }, live: () => M.tracks.filter((t) => t.readyState === 'live').length };
  navigator.mediaDevices.getUserMedia = async (c) => {
    M.asked++; M.want = c; if (M.slow) await new Promise((r) => setTimeout(r, M.slow)); if (M.deny) throw new DOMException('non', M.deny);
    const A = new AudioContext(), o = A.createOscillator(), g = A.createGain(), d = A.createMediaStreamDestination(); o.frequency.value = 220; g.gain.value = M.v; o.connect(g); g.connect(d); o.start(); M.gain.push(g); await A.resume(); M.tracks.push(...d.stream.getTracks()); return d.stream;
  };
});
/* La caisse d'essai : ce que les fonctions du tableau de bord écrivent quand un prix change ou qu'un article se retire.
 * delay : le temps que la copie met à partir ; mode « lost » : elle ne part jamais, « refuse » : l'écriture échoue. */
export function writeTill(db, merchant, kind, rows) {
  const menu = db.prepare('SELECT data FROM menus WHERE merchant = ?').get(merchant), cat = db.prepare('SELECT data FROM catalogs WHERE merchant = ?').get(merchant), by = new Map(rows.map((r) => [r.id, r.to]));
  if (menu) { const m = JSON.parse(menu.data); for (const i of m.items) if (by.has(i.id)) { if (kind === 'avail') i.avail = by.get(i.id); else i.price = by.get(i.id); } db.prepare('UPDATE menus SET data = ? WHERE merchant = ?').run(JSON.stringify(m), merchant); }
  if (cat) { const c = JSON.parse(cat.data); for (const p of c.products) if (by.has(p.id)) { if (kind === 'avail') p.archived = !by.get(p.id); else p.priceMAD = by.get(p.id); } db.prepare('UPDATE catalogs SET data = ? WHERE merchant = ?').run(JSON.stringify(c), merchant); }
}
/* now : un autre jour que ce 24 décembre, pour voir l’écran d’un mois de janvier. */
export async function openPreview({ owner = true, now = NOW } = {}) {
  const workshop = await buildFiles(), code = await build(workshop), L = await localShops(), KEY = 'banc-apercu-kiwi-ai-secret-01', till = { delay: 900, mode: '', got: [] };
  const MEDIA = store(), reads = [], seen = [], voices = [], ears = [], cookieOf = async (merchant) => `${SESS_COOKIE}=${await makeSession('acc-' + Object.values(L.shops).find((x) => x.merchant === merchant).key, KEY, 0, 'f'.repeat(32))}`;
  const env = { ...L.env, AUTH_SECRET: KEY, MEDIA, AI: withEar(voices, ears, eye((model, p, o) => { seen.push({ model, p, opts: o }); return reads.length ? reads.shift() : 'boissons'; })) };
  /* Une vraie route, avec une vraie session du patron de ce commerce. */
  const real = async (r, fn, method, url, merchant, body, type = 'application/json') => { const a = await fn({ env, request: new Request('https://kiwi.test' + url, { method, headers: { 'content-type': type, cookie: await cookieOf(merchant) }, body }) }); r.statusCode = a.status; r.setHeader('content-type', a.headers.get('content-type') || 'application/json'); return r.end(Buffer.from(await a.arrayBuffer())); }, whole = async (q) => { const L2 = []; for await (const c of q) L2.push(c); return Buffer.concat(L2); };
  const srv = http.createServer(async (q, r) => {
    const u = new URL(q.url, 'http://x');
    if (u.pathname === '/api/agent/tool') { let s = ''; for await (const c of q) s += c; const b = JSON.parse(s), shop = await openShop(L.env, b.merchant, { now }), results = []; for (const c of b.calls) { try { results.push(await lookup(shop, c.name, c.args, b.lang, { owner, may: async () => true })); } catch (e) { console.error('✗', c.name, e); results.push({ ask: 'failed' }); } } r.setHeader('content-type', 'application/json'); return r.end(JSON.stringify({ ok: true, owner, results })); }
    if (u.pathname === '/__till') {
      let s = ''; for await (const c of q) s += c; const b = JSON.parse(s); till.got.push(b); if (till.mode === 'refuse') { r.statusCode = 500; return r.end('{}'); }
      if (till.mode !== 'lost') setTimeout(() => writeTill(L.db, b.merchant, b.kind, b.rows), till.delay); return r.end('{}');
    }
    /* Écrire, lire une photo de facture, garder la photo : les vraies routes. */
    if (u.pathname === '/api/agent/save' || u.pathname === '/api/ai/bill' || u.pathname === '/api/ai/voice') { const b = await whole(q); return real(r, u.pathname.endsWith('save') ? saveRoute : u.pathname.endsWith('voice') ? voiceRoute : billRoute, 'POST', u.pathname, JSON.parse(b).merchant, b); }
    if (u.pathname === '/api/expenses/receipt') {
      const m = u.searchParams.get('merchant'), path_ = u.pathname + u.search; if (q.method === 'POST') { if (till.photo === 'refuse') { r.statusCode = 503; return r.end('{}'); } return real(r, receipts.onRequestPost, 'POST', path_, m, await whole(q), q.headers['content-type']); } if (q.method === 'DELETE') return real(r, receipts.onRequestDelete, 'DELETE', path_, m);
      if (await MEDIA.head(`private/expenses/${m}/${u.searchParams.get('id')}.jpg`)) return real(r, receipts.onRequestGet, 'GET', path_, m);
      /* Les factures du commerce d'essai ont toutes la même petite image. */
      r.setHeader('content-type', 'image/png'); return r.end(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'));
    }
    /* La vraie boucle (recherches, masque, chiffres vérifiés) avec un faux modèle : ce que l'écran reçoit est ce qu'il recevra. */
    if (u.pathname === '/api/ai/chat') {
      let s = ''; for await (const c of q) s += c; const b = JSON.parse(s), play = script(b.q); P2.sent.push(b); if (play.status) { r.statusCode = play.status; return r.end('{}'); }
      r.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8' });
      /* L'IA relit d'abord chaque phrase (functions/api/ai/chat.js). Ici elle dit comme les règles, ou rien quand elles n'ont pas compris :
       * ce qu'elle change et ce qu'elle coûte se vérifie dans kiwi-ai-reader-test.mjs. */
      /* La relecture de sa propre réponse : contente, sauf si l'essai en décide autrement (P2.check). */
      if (b.check) { r.write(`data: ${JSON.stringify({ check: P2.check ? P2.check(b) : { ok: true } })}\n\n`); r.write('data: {"done":{"calls":[],"turns":0}}\n\n'); return r.end(); }
      if (b.read === true) { const same = P2.read ? P2.read(b) : b.guess && b.guess.calls && b.guess.calls.length ? { calls: b.guess.calls, focus: null } : null; r.write(`data: ${JSON.stringify({ read: same })}\n\n`); if (b.keep === true || same && (same.calls || same.unclear || same.ok)) { r.write('data: {"done":{"calls":[],"turns":0}}\n\n'); return r.end(); } }
      const shop = await openShop(L.env, b.merchant, { now }), people = { clients: [...await shop.clients(), ...await shop.debtors()].map((c) => c.name), team: (await shop.team()).members.map((m) => m.name) };
      try { await converse({ shop, W: (await words(shop)).card, people, owner, lang: b.lang, q: b.q, history: b.history || [], guess: b.guess, emit: (e) => r.write(`data: ${JSON.stringify(e)}\n\n`), look: (n, a) => lookup(shop, n, a, b.lang, { owner, may: async () => true }), run: async (m, p) => { P2.model.push({ q: b.q, body: JSON.stringify(p) }); return { stream: await play.f.run(m, p), model: m }; } }); } catch (e) { console.error('✗ chat', e.message); r.write('data: {"error":"failed"}\n\n'); } return r.end();
    }
    /* `old` : combien de fois le cache rend encore l'ancien fichier, juste après une mise en ligne. */
    if (u.pathname === '/assets/kiwi-ai/kiwi-ai-files.js') { r.setHeader('content-type', 'text/javascript; charset=utf-8'); return r.end(P2.old-- > 0 ? 'export const make = () => { throw new Error("ancien"); }; export const PRINT="hancien";' : workshop); }
    if (u.pathname === '/kiwi-ai.js') { r.setHeader('content-type', 'text/javascript; charset=utf-8'); return r.end(code); }
    if (u.pathname === '/') { r.setHeader('content-type', 'text/html; charset=utf-8'); return r.end('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><link rel="stylesheet" href="/assets/fonts/legacy-faces.css"><body style="margin:0;background:#ddd"><script src="/kiwi-ai.js"></script>'); }
    if (u.pathname === '/favicon.ico') return r.end();
    const f = path.join(ROOT, path.normalize(u.pathname)); if (!f.startsWith(path.join(ROOT, 'assets')) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.statusCode = 404; return r.end(); }
    r.setHeader('content-type', TYPE[path.extname(f)] || 'application/octet-stream'); fs.createReadStream(f).pipe(r);
  });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok)); const base = `http://localhost:${srv.address().port}`;
  const puppeteer = createRequire(path.join(ROOT, 'app/package.json'))('puppeteer-core'), bin = process.env.KIWI_CHROMIUM_BIN || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(fs.existsSync);
  const chrome = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox', '--lang=fr-FR', '--autoplay-policy=no-user-gesture-required'] });
  async function page({ shop = 'atlas', view = 'phone', lang = 'fr', dark = false, who = '', start = 'home', ai = null, host = true, pace = 1, person = '', account = '', box = null } = {}) {
    box = box || await chrome.createBrowserContext(); const p = await box.newPage(), errors = []; p.on('pageerror', (e) => errors.push(String(e.stack || e).slice(0, 400))); p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
    await p.setViewport(typeof view === 'string' ? SIZE[view] : view); await p.goto(base, { waitUntil: 'load' });
    if (ai != null) await p.evaluate((v) => localStorage.setItem('kiwiAiCloud', v), ai);
    await p.evaluate((o) => window.KiwiAI.open({ ...o, host: o.host ? { save: async (kind, rows) => { const r = await fetch('/__till', { method: 'POST', body: JSON.stringify({ merchant: o.merchant, kind, rows }) }); if (!r.ok) throw new Error('refusé'); if (window.__stop) throw Object.assign(new Error('non'), { code: window.__stop }); }, page: (name) => { window.__page = name; } } : null }) && null, { host, pace, person, account, merchant: L.shops[shop].merchant, lang, dark, who, view: start, today: new Date(now).toISOString().slice(0, 10) });
    p.errors = errors; p.box = box; p.in = (fn, ...a) => p.evaluate(new Function('a', `const root = document.querySelector('kiwi-ai').shadowRoot, app = document.querySelector('kiwi-ai'); return (${fn})(root, app, ...a)`), a);
    p.run = async (name, args, label) => { await p.evaluate(([n, a, l]) => document.querySelector('kiwi-ai').asker.direct(n, a, l), [name, args, label]); await p.settle(); };
    /* Écrire dans la vraie boîte et envoyer, comme un doigt. */
    p.ask = async (text, wait = true) => { await p.in((root, app, t) => { app.input.value = t; app.grow(); app.form.requestSubmit(); }, text); if (wait) await p.settle(); };
    /* Des photos choisies avec le bouton : le vrai champ de fichier, de vrais fichiers. */
    p.photo = async (files, wait = true) => { const f = (await p.evaluateHandle(() => document.querySelector('kiwi-ai').file)).asElement(); await f.uploadFile(...[].concat(files)); if (wait) await p.settle(); };
    p.settle = async (ms = 900) => { await p.waitForFunction(() => { const r = document.querySelector('kiwi-ai').shadowRoot; return !r.querySelector('.mark.work, .wait:not(.shot)'); }, { timeout: 20000 }).catch(() => errors.push('toujours en attente')); await new Promise((s) => setTimeout(s, ms)); };
    await p.settle(1100); return p;
  }
  return { base, chrome, page, L, till, env, MEDIA, reads, seen, voices, ears, sent: P2.sent, model: P2.model, aged: (n) => { P2.old = n; }, checks: (fn) => { P2.check = fn; }, reads_: (fn) => { P2.read = fn; }, stop: async () => { await chrome.close(); srv.close(); } };
}
/* Les photos : [nom, réglages, geste] */
export const SHOTS = [
  ['home-phone', { who: 'Youssef' }], ['home-phone-dark', { dark: true, who: 'Youssef' }], ['home-phone-ar', { lang: 'ar', who: 'يوسف' }], ['home-phone-nour', { shop: 'nour', who: 'Salma' }],
  ['home-desktop', { view: 'desktop', who: 'Youssef' }], ['home-desktop-dark', { view: 'desktop', dark: true, who: 'Youssef' }], ['home-desktop-ar', { view: 'desktop', lang: 'ar' }], ['home-tablet', { view: 'tablet', who: 'Youssef' }],
  ['why-phone', {}, (p) => p.run('why_changed', { period: 'yesterday' }, 'Pourquoi hier a baissé ?')], ['item-phone', {}, (p) => p.run('item', { item: 'tajine poulet citron', price: 80 }, 'Et si je passe le tajine poulet à 80 ?')], ['profit-phone', {}, (p) => p.run('profit', { period: '2026-11' }, 'Combien il me reste en novembre ?')], ['profit-desktop', { view: 'desktop' }, (p) => p.run('profit', { period: '2026-11' }, 'Combien il me reste en novembre ?')],
  ['price-phone', {}, (p) => p.ask('augmente toutes les boissons de 5 %')], ['price-phone-ar', { lang: 'ar' }, (p) => p.ask('ارفع أثمنة المشروبات بـ 5%')], ['price-desktop', { view: 'desktop' }, (p) => p.ask('augmente toutes les boissons de 5 %')],
  ['applied-phone', {}, async (p) => { await p.ask('mets le tajine poulet citron à 78'); await p.ask('applique', false); await new Promise((r) => setTimeout(r, 2600)); }], ['shock-phone', {}, (p) => p.ask('et si le poulet augmente de 15 % ?')], ['shock-phone-dark', { dark: true }, (p) => p.ask('et si le poulet augmente de 15 % ?')], ['all-phone', {}, (p) => p.ask('et si j’augmente tout de 5 % ?')],
  ['expense-phone', {}, (p) => p.ask('ajoute une dépense de 1200 dh chez Distrib Boissons hier par virement')], ['expense-phone-ar', { lang: 'ar' }, (p) => p.ask('أضف مصروف 350 درهم كهرباء')], ['reminder-phone', {}, (p) => p.ask('rappelle-moi de payer le loyer le 2 janvier')], ['goal-phone', {}, (p) => p.ask('fixe un objectif de 260 000 pour janvier')], ['hide-phone', {}, (p) => p.ask('retire le soda de la carte')], ['promo-phone-nour', { shop: 'nour' }, (p) => p.ask('fais une promo de 20 % sur les abayas')],
  ['ask-phone', {}, (p) => p.ask('combien hier ?')], ['blank-phone', {}, async (p) => { await p.in((root, app) => app.go('talk')); await p.settle(700); }], ['choose-phone', {}, (p) => p.ask('combien rapporte la salade ?')],
  ['agree-phone', {}, (p) => p.ask('Ça vaut le coup d’ouvrir le lundi matin, tu en penses quoi ?')], ['agree-phone-ar', { lang: 'ar' }, (p) => p.ask('واش كاين شي فايدة نحل نهار الاثنين فالصباح ولا نرتاح؟')],
  ['think-phone', { ai: 'on' }, async (p) => { await p.ask('Une lenteur : que ferais-tu à ma place ?', false); await new Promise((r) => setTimeout(r, 1200)); }], ['ai-phone', { ai: 'on' }, (p) => p.ask('Ça vaut le coup d’ouvrir le lundi matin, tu en penses quoi ?')],
  ['alone-phone', { ai: 'off' }, (p) => p.ask('Que ferais-tu à ma place pour les fêtes ?')], ['quota-phone', { ai: 'on' }, (p) => p.ask('quota : que ferais-tu à ma place ?')], ['broken-phone', { ai: 'on' }, (p) => p.ask('panne : que ferais-tu à ma place ?')],
  ['menu-phone', {}, async (p) => { await p.ask('combien hier ?'); await p.in((root, app) => { app.asker.stop(); app.mem.talk = null; app.go('talk'); }); await p.ask('et la TVA de novembre ?'); await p.in((root, app) => app.menu(true)); await p.settle(700); }],
  ['menu-phone-ar', { lang: 'ar' }, async (p) => { await p.ask('شحال بعت البارح؟'); await p.in((root, app) => app.menu(true)); await p.settle(700); }],
  ['talk-desktop', { view: 'desktop', ai: 'on' }, async (p) => { await p.ask('combien hier ?'); await p.ask('et avant-hier ?'); await p.ask('Ça vaut le coup d’ouvrir le lundi matin, tu en penses quoi ?'); }],
  ['tax-phone', { start: 'tax' }], ['tax-desktop', { view: 'desktop', start: 'tax' }], ['tax-phone-ar', { start: 'tax', lang: 'ar' }],
];
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [dir = '.kiwi/notes/shots', ...names] = process.argv.slice(2), out = path.resolve(ROOT, dir); fs.mkdirSync(out, { recursive: true });
  const P = await openPreview();
  const todo = SHOTS.filter(([name]) => !names.length || names.some((n) => name === n || (n.endsWith('*') && name.startsWith(n.slice(0, -1)))));
  /* Trois à la fois : trois fois plus vite, sans étouffer la machine. */
  const one = async () => { for (let s; (s = todo.shift());) { const [name, o, act] = s, p = await P.page(o); if (act) await act(p); await p.screenshot({ path: path.join(out, name + '.png') }); console.log('·', name, p.errors.length ? p.errors : ''); await p.close(); } };
  try { await Promise.all([one(), one(), one()]); } finally { await P.stop(); }
}
