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
import { build } from '../build-kiwi-ai.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), TYPE = { '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };
export const SIZE = { phone: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, small: { width: 360, height: 700, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, tablet: { width: 1024, height: 1180, deviceScaleFactor: 1.5, hasTouch: true }, desktop: { width: 1440, height: 900, deviceScaleFactor: 1.5 } };
/* Ce que le faux modèle répond, selon la question. */
const PLAY = [
  [/lundi|monday|الاثنين/i, { calls: [['sales', { period: 'last_30_days', by: 'weekday' }]] }, { pace: 25, text: 'Le lundi est votre jour le plus calme, mais il rapporte encore.\n\n- **Fermer le lundi** ne fait gagner que si vos frais de ce jour dépassent sa marge.\n- Essayez d’abord d’ouvrir **de midi à 17 h**, là où il y a du monde.\n\nDites-moi ce que coûte une journée de personnel et je fais le calcul.' }],
  [/lente?ur|slow/i, { slow: 60000, text: 'Trop tard.' }],
];
const script = (q) => { if (/quota/i.test(q)) return { status: 429 }; if (/occup/i.test(q)) return { status: 503 }; if (/panne/i.test(q)) return { f: fake({ throw: 500 }) }; const l = PLAY.find(([re]) => re.test(q)); return { f: fake(...(l ? l.slice(1) : [{ pace: 25, text: 'Je regarde vos ventes et je reviens vers vous.' }])) }; };
const P2 = { sent: [] };
export async function openPreview({ owner = true } = {}) {
  const code = await build(), L = await localShops();
  const srv = http.createServer(async (q, r) => {
    const u = new URL(q.url, 'http://x');
    if (u.pathname === '/api/agent/tool') { let s = ''; for await (const c of q) s += c; const b = JSON.parse(s), shop = await openShop(L.env, b.merchant, { now: NOW }), results = []; for (const c of b.calls) { try { results.push(await lookup(shop, c.name, c.args, b.lang, { owner, may: async () => true })); } catch (e) { console.error('✗', c.name, e); results.push({ ask: 'failed' }); } } r.setHeader('content-type', 'application/json'); return r.end(JSON.stringify({ ok: true, owner, results })); }
    /* La vraie boucle (recherches, masque, chiffres vérifiés) avec un faux modèle : ce que l'écran reçoit est ce qu'il recevra. */
    if (u.pathname === '/api/ai/chat') {
      let s = ''; for await (const c of q) s += c; const b = JSON.parse(s), play = script(b.q); P2.sent.push(b); if (play.status) { r.statusCode = play.status; return r.end('{}'); }
      r.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8' }); const shop = await openShop(L.env, b.merchant, { now: NOW }), people = { clients: (await shop.clients()).map((c) => c.name), team: (await shop.team()).members.map((m) => m.name) };
      try { await converse({ shop, W: (await words(shop)).card, people, owner, lang: b.lang, q: b.q, history: b.history || [], guess: b.guess, emit: (e) => r.write(`data: ${JSON.stringify(e)}\n\n`), look: (n, a) => lookup(shop, n, a, b.lang, { owner, may: async () => true }), run: async (m, p) => ({ stream: await play.f.run(m, p), model: m }) }); } catch (e) { console.error('✗ chat', e.message); r.write('data: {"error":"failed"}\n\n'); } return r.end();
    }
    if (u.pathname === '/kiwi-ai.js') { r.setHeader('content-type', 'text/javascript; charset=utf-8'); return r.end(code); }
    if (u.pathname === '/') { r.setHeader('content-type', 'text/html; charset=utf-8'); return r.end('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><link rel="stylesheet" href="/assets/fonts/legacy-faces.css"><body style="margin:0;background:#ddd"><script src="/kiwi-ai.js"></script>'); }
    if (u.pathname === '/favicon.ico') return r.end();
    const f = path.join(ROOT, path.normalize(u.pathname)); if (!f.startsWith(path.join(ROOT, 'assets')) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.statusCode = 404; return r.end(); }
    r.setHeader('content-type', TYPE[path.extname(f)] || 'application/octet-stream'); fs.createReadStream(f).pipe(r);
  });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok)); const base = `http://localhost:${srv.address().port}`;
  const puppeteer = createRequire(path.join(ROOT, 'app/package.json'))('puppeteer-core'), bin = process.env.KIWI_CHROMIUM_BIN || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(fs.existsSync);
  const chrome = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox', '--lang=fr-FR'] });
  async function page({ shop = 'atlas', view = 'phone', lang = 'fr', dark = false, who = '', start = 'home', ai = null } = {}) {
    const box = await chrome.createBrowserContext(), p = await box.newPage(), errors = []; p.on('pageerror', (e) => errors.push(String(e.stack || e).slice(0, 400))); p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
    await p.setViewport(typeof view === 'string' ? SIZE[view] : view); await p.goto(base, { waitUntil: 'load' });
    if (ai != null) await p.evaluate((v) => localStorage.setItem('kiwiAiCloud', v), ai);
    await p.evaluate((o) => window.KiwiAI.open(o) && null, { merchant: L.shops[shop].merchant, lang, dark, who, view: start, today: '2026-12-24' });
    p.errors = errors; p.in = (fn, ...a) => p.evaluate(new Function('a', `const root = document.querySelector('kiwi-ai').shadowRoot, app = document.querySelector('kiwi-ai'); return (${fn})(root, app, ...a)`), a);
    p.run = async (name, args, label) => { await p.evaluate(([n, a, l]) => document.querySelector('kiwi-ai').run(n, a, l), [name, args, label]); await p.settle(); };
    /* Écrire dans la vraie boîte et envoyer, comme un doigt. */
    p.ask = async (text, wait = true) => { await p.in((root, app, t) => { app.input.value = t; app.grow(); app.form.requestSubmit(); }, text); if (wait) await p.settle(); };
    p.settle = async (ms = 900) => { await p.waitForFunction(() => { const r = document.querySelector('kiwi-ai').shadowRoot; return !r.querySelector('.mark.work, .wait'); }, { timeout: 20000 }).catch(() => errors.push('toujours en attente')); await new Promise((s) => setTimeout(s, ms)); };
    await p.settle(1100); return p;
  }
  return { base, chrome, page, L, sent: P2.sent, stop: async () => { await chrome.close(); srv.close(); } };
}
/* Les photos : [nom, réglages, geste] */
export const SHOTS = [
  ['home-phone', { who: 'Youssef' }], ['home-phone-dark', { dark: true, who: 'Youssef' }], ['home-phone-ar', { lang: 'ar', who: 'يوسف' }], ['home-phone-nour', { shop: 'nour', who: 'Salma' }],
  ['home-desktop', { view: 'desktop', who: 'Youssef' }], ['home-desktop-dark', { view: 'desktop', dark: true, who: 'Youssef' }], ['home-desktop-ar', { view: 'desktop', lang: 'ar' }], ['home-tablet', { view: 'tablet', who: 'Youssef' }],
  ['why-phone', {}, (p) => p.run('why_changed', { period: 'yesterday' }, 'Pourquoi hier a baissé ?')], ['item-phone', {}, (p) => p.run('item', { item: 'tajine poulet citron', price: 80 }, 'Et si je passe le tajine poulet à 80 ?')], ['profit-phone', {}, (p) => p.run('profit', { period: '2026-11' }, 'Combien il me reste en novembre ?')], ['profit-desktop', { view: 'desktop' }, (p) => p.run('profit', { period: '2026-11' }, 'Combien il me reste en novembre ?')],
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
