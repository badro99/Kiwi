/* Un commerce fictif complet, pour jouer une promesse du début à la fin.
 *
 * Restaurant ou boutique : la vraie pile locale (tools/service-night/stack.mjs, toutes les
 * fonctions du serveur et la vraie base), un vrai compte, de vrais écrans ouverts dans Chromium,
 * touchés au doigt ou à la souris, puis la base relue. Aucune donnée ni fonction n'est feinte :
 * une épreuve qui fabriquait elle-même la fenêtre qu'elle testait est restée verte quatre mois
 * devant un bouton mort (« Déclarer une perte », août à décembre 2026).
 *
 *   const shop = await openShop({ type: 'boutique', name: 'stock-loss' });
 *   await shop.S.run('…', async (t) => {
 *     const d = await shop.dashboard(t, 'desktop', { nav: 'stock' });
 *     await d.tap('[data-action="…"]'); …; assert.equal(shop.sql('SELECT …')[0].n, 1);
 *   });
 *   await shop.stop();
 *
 * Rien ne sort de la machine ; les codes sont tirés au hasard et jamais écrits. */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { suite } from './browser-trace.mjs';
import { pinPage } from './clock-page.mjs';
import { waitCodePad, typeCode } from './till-code-pad.mjs';

export const ROOT = process.env.KIWI_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const VIEWS = {
  phone: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  tablet: { width: 1180, height: 820, deviceScaleFactor: 1, hasTouch: true },
  small: { width: 1024, height: 768, deviceScaleFactor: 1, hasTouch: true },
  laptop: { width: 1280, height: 800, deviceScaleFactor: 1 },
  desktop: { width: 1440, height: 900, deviceScaleFactor: 1 },
};

/* ── ce que les deux commerces vendent ────────────────────────────────── */
const INGREDIENTS = [
  ['i_tomate', 'Tomates', 'kg', 18, 9, 24], ['i_poulet', 'Poulet fermier', 'kg', 12.5, 42, 15], ['i_huile', 'Huile d’olive', 'L', 6, 78, 10],
  ['i_menthe', 'Menthe fraîche', 'botte', 30, 2.5, 40], ['i_lait', 'Lait entier', 'L', 9, 7.2, 20], ['i_boeuf', 'Viande hachée', 'kg', 4, 95, 12],
];
const SHELVES = [['c_abaya', 'Abayas'], ['c_robe', 'Robes'], ['c_acc', 'Accessoires']];
const PRODUCTS = [
  ['p_nour', 'Abaya Nour', 'c_abaya', 690, 310, [['noir', 'Noir', '#111111', ['S', 'M', 'L'], [3, 5, 2]], ['beige', 'Beige', '#D8C3A5', ['S', 'M'], [1, 4]]]],
  ['p_lina', 'Robe Lina', 'c_robe', 420, 180, [['bleu', 'Bleu', '#2F5DA8', ['36', '38', '40', '42'], [2, 6, 4, 0]]]],
  ['p_foulard', 'Foulard soie', 'c_acc', 149.5, 60, [['unique', 'Gris', '#A0A0A0', ['TU'], [18]]]],
  ['p_sac', 'Sac cabas cuir', 'c_acc', 890, 410, [['camel', 'Camel', '#B07A45', ['TU'], [2]], ['noir', 'Noir', '#111111', ['TU'], [1]]]],
  ['p_ceinture', 'Ceinture tressée', 'c_acc', 120, 45, [['marron', 'Marron', '#6B4226', ['80', '90', '100'], [4, 4, 4]]]],
];
const ean13 = (n) => { const s = '20' + String(n).padStart(10, '0'); const sum = [...s].reduce((t, d, i) => t + +d * (i % 2 ? 3 : 1), 0); return s + ((10 - (sum % 10)) % 10); };
function shelf(now) {
  const at = now - 9e8, products = [], variants = [];
  for (const [id, name, categoryId, priceMAD, cost, colors] of PRODUCTS) {
    products.push({ id, name, categoryId, priceMAD, cost, kind: 'taille', format: 'piece', createdAt: at, metaAt: at, reorderLevel: 2, parLevel: 8 });
    for (const [colorId, colorLabel, colorHex, sizes, stocks] of colors) {
      sizes.forEach((size, i) => variants.push({ id: `v_${id.slice(2)}_${colorId}_${size}`, productId: id, colorId, colorFamily: colorId, colorLabel, colorHex, size, stock: stocks[i], base: stocks[i], baseAt: at, metaAt: at,
        barcodes: [{ code: ean13(variants.length + 1), type: 'kiwi', primary: true, at }] }));
    }
  }
  return { v: 1, categories: SHELVES.map(([id, name], order) => ({ id, name, order, color: '#0B6E4F', metaAt: at })), products, variants, seq: 100, removed: {}, moves: [] };
}
const larder = () => ({ schemaVersion: 2, items: INGREDIENTS.map(([id, name, unit, currentStock, costPerUnit, parLevel]) => ({ id, name, category: 'Frais', unit, currentStock, costPerUnit, parLevel, reorderLevel: Math.round(parLevel / 3), supplier: '' })),
  itemOv: {}, delItems: [], sups: [], supOv: {}, delSups: [], cats: [], categories: [], catOv: {}, delCats: [], stockOv: {} });

/* Chercher l'élément visible, l'amener à l'écran, vérifier que rien ne le couvre. « a >>> b » entre dans un composant. */
function aim(sel, text, nth) {
  let set = [document];
  for (const part of sel.split('>>>')) set = set.flatMap((r) => [...(r.shadowRoot || r).querySelectorAll(part.trim())]);
  const words = (e) => (e.innerText || e.value || e.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim();
  const seen = set.filter((e) => { const b = e.getBoundingClientRect(); return b.width > 1 && b.height > 1 && getComputedStyle(e).visibility !== 'hidden' && (!text || new RegExp(text, 'i').test(words(e))); });
  const e = seen[nth];
  if (!e) return { why: `absent (${seen.length} visible)` };
  if (e.disabled) return { why: 'désactivé' };
  const under = () => {
    const b = e.getBoundingClientRect(), x = Math.min(innerWidth - 1, Math.max(0, b.left + b.width / 2)), y = Math.min(innerHeight - 1, Math.max(0, b.top + b.height / 2));
    let at = document.elementFromPoint(x, y);
    while (at && at.shadowRoot) { const deeper = at.shadowRoot.elementFromPoint(x, y); if (!deeper || deeper === at) break; at = deeper; }
    for (let n = at; n; n = n.parentNode || n.host) if (n === e) return { hit: { x, y, w: Math.round(b.width), h: Math.round(b.height), words: words(e).slice(0, 60) } };
    return { at };
  };
  const box = e.getBoundingClientRect();
  if (box.top < 0 || box.bottom > innerHeight || box.left < 0 || box.right > innerWidth) e.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
  let r = under();
  if (!r.hit) { e.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' }); r = under(); }   /* sous une barre fixe : on fait défiler, comme une main */
  if (r.hit) return r.hit;
  const at = r.at;
  return { why: 'couvert par ' + (at ? at.tagName.toLowerCase() + '.' + String(at.className).slice(0, 60) : 'rien') };
}

/* Toucher ce qu'on lit : le premier élément touchable, visible et découvert dont les mots correspondent, composants compris. */
function read(words, nth, sel) {
  const re = new RegExp(words, 'i'), hits = [], ok = [];
  const say = (e) => (e.innerText || e.value || e.getAttribute('aria-label') || e.placeholder || '').replace(/\s+/g, ' ').trim();
  const walk = (root) => { for (const e of root.querySelectorAll('*')) { if (e.shadowRoot) walk(e.shadowRoot);
    if (!e.matches(sel || 'button,[data-action],[role=button],[role=tab],[role=option],a[href],input,select,textarea,label,[tabindex="0"],summary,[data-table],[data-item],[data-id]') || !re.test(say(e))) continue;
    const r = e.getBoundingClientRect(); if (r.width > 1 && r.height > 1 && getComputedStyle(e).visibility !== 'hidden') hits.push(e); } };
  walk(document);
  const top = (e) => {
    const r = e.getBoundingClientRect(), x = Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2)), y = Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2));
    let at = document.elementFromPoint(x, y);
    while (at && at.shadowRoot) { const deeper = at.shadowRoot.elementFromPoint(x, y); if (!deeper || deeper === at) break; at = deeper; }
    for (let n = at; n; n = n.parentNode || n.host) if (n === e) return { x, y, w: Math.round(r.width), h: Math.round(r.height), off: e.disabled || e.getAttribute('aria-disabled') === 'true', words: say(e).slice(0, 70) };
    return null;
  };
  for (const e of hits) { let t = top(e); if (!t) { e.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' }); t = top(e); } if (t) ok.push(t); if (ok.length > nth) break; }
  return ok[nth] || { why: hits.length ? `couvert (${hits.length})` : 'absent' };
}

/* Un pont d'impression sur l'appareil lui-même (127.0.0.1:9110), comme sur le PC du comptoir. Chaque adresse
 * a son humeur : 'ok', 'off' (l'imprimante refuse) ou 'mute' (le papier part, aucune réponse ne revient). */
function localPrinter() {
  const real = window.fetch, box = window.__printer = { mode: {}, sent: [] };
  const say = (body, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));
  window.fetch = function (url, o) {
    const u = String((url && url.url) || url);
    if (!/^http:\/\/127\.0\.0\.1:911\d\//.test(u)) return real.apply(this, arguments);
    if (!/:9110\//.test(u)) return Promise.reject(new TypeError('Failed to fetch'));
    if (/\/ping/.test(u)) return say({ ok: true, name: 'kiwi-printer-bridge', version: '1.4.2' });
    if (!/\/print$/.test(u)) return say({ ok: true });
    const job = JSON.parse(o.body), ip = job.printerIp, mode = box.mode[ip] || 'ok';
    box.sent.push({ ip, b64: job.dataB64, mode });
    if (mode === 'off') return say({ ok: false, error: 'printer-unreachable' }, 502);
    if (mode === 'ok') return say({ ok: true, bytes: job.dataB64.length });
    return new Promise((_, no) => o.signal.addEventListener('abort', () => no(new DOMException('Aborted', 'AbortError'))));
  };
}

/* Internet, entre l'appareil et le serveur : 'ok', 'cut' (chaque connexion tombe tout de suite) ou 'hang' (le Wi-Fi est là,
 * rien ne revient jamais : le cas le plus fréquent d'une panne d'opérateur) ou 'down' (le serveur répond 503). Placé devant le serveur, il vaut aussi pour le
 * service worker, que l'interception de la page ne voit pas. Et comme Cloudflare Pages, « /page.html » y répond 308 vers
 * « /page » : le serveur d'essai ne le faisait pas, et une copie hors ligne inutilisable passait toutes les épreuves. */
async function startNet(port, host = 'localhost') {
  const http = await import('node:http'), live = new Set(), N = { mode: 'ok' };
  const server = http.createServer((q, a) => {
    if (N.mode === 'cut') return q.socket.destroy();
    if (N.mode === 'hang') return;
    if (N.mode === 'down') { a.writeHead(503, { 'Content-Type': 'text/plain' }); return a.end('panne'); }
    const page = q.url.match(/^\/(kiwi-[a-z-]+|dashboard|booking)\.html(\?.*)?$/);
    if (page) { a.writeHead(308, { Location: '/' + page[1] + (page[2] || '') }); return a.end(); }
    const b = http.request({ port, host: 'localhost', method: q.method, path: q.url, headers: host === 'localhost' ? q.headers : { ...q.headers, host: 'localhost:' + port, ...(q.headers.origin ? { origin: 'http://localhost:' + port } : {}) } }, (r) => {
      setTimeout(() => { if (N.mode !== 'ok') return; a.writeHead(r.statusCode, r.headers); r.pipe(a); }, N.slow && N.slow[0].test(q.url) ? N.slow[1] : 0); });   // N.slow = [/adresse/, ms] : une seule réponse lente
    b.on('error', () => q.socket.destroy()); q.pipe(b);
  });
  server.on('connection', (k) => { live.add(k); k.on('error', () => {}); k.on('close', () => live.delete(k)); });
  server.on('upgrade', (q, k) => k.destroy());
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  N.base = `http://${host}:${server.address().port}`; N.stop = () => { live.forEach((k) => k.destroy()); server.close(); };
  N.set = (mode) => { N.mode = mode; if (mode !== 'hang') live.forEach((k) => k.destroy()); };   // une connexion restée muette ne se réveille pas toute seule
  return N;
}

/* Le commerce lui-même, posé dans la base : son nom, sa formule, son équipe avec un code par personne, son stock.
 * Les épreuves (openShop) et la copie d'essai (tools/test-shop.mjs) partent du même. */
export function stockShop({ db, merchant, accountId }, { type = 'restaurant', plan = 'pro', now = Date.now() } = {}) {
  const doc = (feature, data) => db.prepare('INSERT OR REPLACE INTO store_docs (merchant, feature, data, rev, updated_ts) VALUES (?, ?, ?, 1, ?)').run(merchant, feature, JSON.stringify(data), now);
  /* Le nom donne le même identifiant que le commerce, comme chez un vrai client. */
  const label = merchant.replace(/-/g, ' ').replace(/^test kiwi/, 'TEST KIWI');
  db.prepare('UPDATE accounts SET business = ? WHERE id = ?').run(label, accountId);
  db.prepare('UPDATE merchant_config SET name = ?, type = ?, plan = ? WHERE merchant = ?').run(label, type, plan, merchant);
  const codes = {};
  for (const role of ['owner', 'manager', 'cashier']) { do codes[role] = String(1000 + crypto.randomInt(8999)); while (Object.entries(codes).some(([k, v]) => k !== role && v === codes[role])); }
  const pin = db.prepare('INSERT INTO staff_pins(id, merchant, name, role, pin, created_ts) VALUES(?,?,?,?,?,?)');
  pin.run('st_owner', merchant, 'Nadia Test', 'owner', codes.owner, now); pin.run('st_manager', merchant, 'Karim Test', 'manager', codes.manager, now); pin.run('st_cashier', merchant, 'Sara Test', 'cashier', codes.cashier, now);
  /* L'équipe vit dans la page Équipe, comme chez un vrai commerce : le tableau de bord republie sa liste à chaque ouverture, et une personne qui n'y est pas perdrait son code de caisse. */
  const roster = JSON.parse(db.prepare("SELECT data FROM store_docs WHERE merchant = ? AND feature = 'team'").get(merchant)?.data || '{"members":[]}').members;
  doc('team', { members: [...roster, { id: 'st_manager', firstName: 'Karim', lastName: 'Test', function: 'manager', department: 'Management', pinCode: codes.manager }, { id: 'st_cashier', firstName: 'Sara', lastName: 'Test', function: 'cashier', department: 'Caisse', pinCode: codes.cashier }] });
  if (type === 'restaurant') doc('stock', larder());
  else db.prepare('INSERT OR REPLACE INTO catalogs(merchant, data, rev, updated_ts) VALUES(?,?,1,?)').run(merchant, JSON.stringify(shelf(now)), now);
  return { doc, label, codes };
}

/* `host` : le même commerce sous un nom qui n'est pas cet ordinateur (« kiwi.example »), pour voir ce que la page fait en ligne. */
export async function openShop({ type = 'restaurant', plan = 'pro', name = 'shop-world', headless = true, internet = false, host = 'localhost' } = {}) {
  let puppeteer;
  try { puppeteer = createRequire(path.join(ROOT, 'app/package.json'))('puppeteer-core'); }
  catch { console.log('○ skip: puppeteer-core unavailable, browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }
  const bin = process.env.KIWI_CHROMIUM_BIN || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(fs.existsSync);
  if (!bin) { console.log('○ skip: Chromium unavailable, browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }
  const { startNight } = await import('./service-night/stack.mjs');
  const night = await startNight({ copy: false }), { db, merchant } = night, wire = internet || host !== 'localhost' ? await startNet(night.port, host) : null, base = wire ? wire.base : night.base, now = Date.now();
  const { doc, label, codes } = stockShop(night, { type, plan, now });

  const browser = await puppeteer.launch({ executablePath: bin, headless, args: ['--no-sandbox', '--lang=fr-FR', ...(host === 'localhost' ? ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost'] : [`--host-resolver-rules=MAP ${host} 127.0.0.1, MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1`, '--unsafely-treat-insecure-origin-as-secure=' + base])] });
  const S = suite(name, { browser }), stops = [];
  const [cookieName, ...cookieValue] = night.cookies.owner.split('='), ownerCookie = { name: cookieName, value: cookieValue.join('=') };

  async function device(t, view, lang, cookies = [], storage = {}, printer = false, offlineCopy = false, zone = 'Africa/Casablanca') {
    const ctx = await browser.createBrowserContext(), page = await ctx.newPage(), size = typeof view === 'string' ? VIEWS[view] : view;
    if (t) { t.watch(page); t.defer(() => ctx.close().catch(() => {})); }
    const d = { page, ctx, taps: 0, errors: [], refused: [] };
    for (const c of cookies) await page.setCookie({ ...c, domain: host, path: '/' });
    await page.setViewport(size); if (!offlineCopy) await page.setBypassServiceWorker(true); await page.emulateTimezone(zone);
    await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }]);
    page.setDefaultTimeout(20000); page.setDefaultNavigationTimeout(60000);
    page.on('pageerror', (e) => d.errors.push(String(e.stack || e).split('\n').slice(0, 3).join(' < ').slice(0, 300)));
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_NAME_NOT_RESOLVED|^WebSocket connection to /.test(m.text())) d.errors.push('console: ' + m.text().slice(0, 200)); });
    page.on('response', (r) => { if (r.status() >= 400 && r.url().startsWith(base)) d.refused.push(`${r.status()} ${r.request().method()} ${r.url().slice(base.length).split('?')[0]}`); });
    page.on('dialog', (x) => { d.errors.push('boîte native : ' + x.message().slice(0, 120)); x.accept().catch(() => {}); });
    await pinPage(page);   // une épreuve jouée à une autre date (tools/clock-dates.mjs)
    await page.evaluateOnNewDocument((entries) => {
      /* Une fois par appareil : la page consomme kiwiPairHandoff, le reposer à chaque rechargement rejouait l'ouverture depuis le tableau de bord. */
      try { if (!localStorage.getItem('shopWorldSeeded')) { for (const [k, v] of Object.entries(entries)) if (localStorage.getItem(k) === null) localStorage.setItem(k, v); localStorage.setItem('shopWorldSeeded', '1'); } } catch (_) {}
      try { window.print = () => { window.__printed = (window.__printed || 0) + 1; }; window.open = (u) => { (window.__opened = window.__opened || []).push(String(u)); return null; }; } catch (_) {}
      if (!entries.shopWorldOfflineCopy) try { Object.defineProperty(navigator.serviceWorker, 'register', { value: () => new Promise(() => {}), configurable: true }); } catch (_) {}
    }, { ...(offlineCopy ? { shopWorldOfflineCopy: '1' } : {}), kiwiDemos: '0', kiwiLang: lang, kiwiCaisseLang: lang, kiwiServeurLang: lang, ...storage });

    if (printer) {
      const { escposText } = await import('./service-night/devices.mjs');
      await page.evaluateOnNewDocument(localPrinter);
      d.printer = (ip, mode) => page.evaluate((i, m) => { window.__printer.mode[i] = m; }, ip, mode);
      d.papers = async () => (await page.evaluate(() => window.__printer.sent)).map((x) => ({ ip: x.ip, mode: x.mode, text: escposText(Buffer.from(x.b64, 'base64')) }));
    }
    d.until = async (fn, arg = null, ms = 12000) => { const t0 = Date.now(); let v; for (;;) { try { v = await page.evaluate(fn, arg); if (v) return v; } catch (_) {} if (Date.now() - t0 > ms) return v; await sleep(120); } };
    d.see = (sel, text = '') => page.evaluate((s, x) => [...document.querySelectorAll(s)].some((e) => { const r = e.getBoundingClientRect(); return r.width > 2 && r.height > 2 && getComputedStyle(e).visibility !== 'hidden' && (!x || new RegExp(x, 'i').test(e.innerText)); }), sel, text);
    d.text = (sel) => page.evaluate((s) => [...document.querySelectorAll(s)].filter((e) => e.offsetWidth).map((e) => e.innerText.replace(/\s+/g, ' ').trim()).join(' | '), sel);
    /* Un toucher au centre de l'élément, comme un doigt. Couvert, absent ou désactivé : l'épreuve le dit. */
    d.tap = async (sel, { text = '', nth = 0, wait = 8000, after = 300 } = {}) => {
      const t0 = Date.now(); let r;
      while ((r = await page.evaluate(aim, sel, text, nth)).why) { if (Date.now() - t0 > wait) throw new Error(`toucher « ${sel}${text ? ' /' + text + '/' : ''} » : ${r.why}`); await sleep(120); }
      if (size.hasTouch) await page.touchscreen.tap(r.x, r.y); else await page.mouse.click(r.x, r.y);
      d.taps++; await sleep(after); return r;
    };
    d.hit = async (words, { nth = 0, wait = 8000, after = 450, sel = '' } = {}) => {
      const t0 = Date.now(); let r;
      while ((r = await page.evaluate(read, words, nth, sel)).why || r.off) { if (Date.now() - t0 > wait) throw new Error(`toucher /${words}/ : ${r.why || 'désactivé'}`); await sleep(120); }
      if (size.hasTouch) await page.touchscreen.tap(r.x, r.y); else await page.mouse.click(r.x, r.y);
      d.taps++; await sleep(after); return r;
    };
    /* un montant sur le pavé de la caisse, touche par touche (« , » compris) */
    d.keys = async (digits) => { for (const c of String(digits)) await d.hit(`^${c}$`, { after: 70, sel: '[data-kp-key],[data-key]' }); };
    d.type = async (text) => { await page.keyboard.type(String(text), { delay: 25 }); await sleep(200); };
    d.write = async (sel, value) => { await d.tap(sel, { after: 80 }); await page.evaluate(() => { let a = document.activeElement; while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement; if (a && a.select) a.select(); }); await d.type(value); };
    return d;
  }

  /* Le tableau de bord du propriétaire : session ouverte, code tapé à chaque ouverture, comme en vrai. */
  async function dashboard(t, view = 'desktop', { lang = 'fr', nav = '', who = 'owner', storage = {}, zone } = {}) {
    const d = await device(t, view, lang, [ownerCookie], storage, false, false, zone);
    const locked = () => { const l = document.querySelector('[data-kiwi-lock]'); return !l || l.classList.contains('is-unlocking') || getComputedStyle(l).display === 'none'; };
    d.nav = async (id) => { await page0(id); if (!(await d.until((x) => window.Kiwi && window.Kiwi.activePage === x, id))) throw new Error('la page « ' + id + ' » ne s’est pas ouverte'); await sleep(700); };
    const page0 = (id) => d.page.evaluate((x) => { const el = document.querySelector(`[data-nav="${x}"]`); if (el) el.click(); else window.Kiwi.handlers.nav?.(null, x); }, id);
    d.open = async (id) => {
      // coverage: surface=dashboard locale=fr viewport=desktop
      await d.page.goto(base + '/dashboard.html', { waitUntil: 'domcontentloaded' });
      await d.page.waitForSelector('[data-kiwi-pin-input]', { timeout: 30000 }); await sleep(600);
      for (let i = 0; i < 3; i++) {
        await d.page.evaluate(() => document.querySelector('[data-kiwi-pin-input]')?.focus());
        for (const k of codes[who]) { await d.page.keyboard.press(k); await sleep(60); }
        if (await d.until(locked, null, 8000)) break;
      }
      await d.until(() => window.Kiwi && !document.querySelector('[data-kiwi-lock]'), null, 15000); await sleep(900);
      if (id) await d.nav(id);
    };
    await d.open(nav); return d;
  }

  /* La caisse appairée, ouverte avec le code d'une personne de l'équipe. */
  async function till(t, view = 'tablet', { lang = 'fr', who = 'owner', printer = false, offlineCopy = false } = {}) {
    const handoff = () => JSON.stringify({ merchant, type, name: label, subtype: type, location: '', ts: Date.now() });
    const d = await device(t, view, lang, [ownerCookie], { kiwiPairHandoff: handoff() }, printer, offlineCopy);
    // coverage: surface=caisse-entry locale=fr viewport=desktop
    await d.page.goto(base + '/kiwi-caisse.html?pair=1', { waitUntil: 'domcontentloaded' });
    await d.page.waitForFunction((m) => { try { return JSON.parse(localStorage.getItem('kiwiPairedVenue') || 'null')?.merchant === m; } catch (_) { return false; } }, { timeout: 30000 }, merchant);
    d.code = async (role = who) => { const pad = await waitCodePad(d.page, 45000); await sleep(800); await typeCode(d.page, pad, codes[role]); };
    /* Le voile (logo) couvre l'écran tant que le métier se charge : la caisse n'est ouverte qu'après lui. */
    d.ready = () => d.until(() => document.body.classList.contains('is-unlocked') && !document.getElementById('vx-veil'), null, 20000);
    /* « Ouvrir la caisse » touché de nouveau au tableau de bord, en plein service : la même tablette, appairée une seconde fois. */
    d.reopen = async () => {
      await d.page.evaluate((h) => localStorage.setItem('kiwiPairHandoff', h), handoff());
      // coverage: surface=caisse-entry locale=fr viewport=desktop
      await d.page.goto(base + '/kiwi-caisse.html?pair=1', { waitUntil: 'domcontentloaded' });
      await d.code(); await d.ready(); await sleep(400);
    };
    await d.code(); await d.ready(); await sleep(400); return d;
  }

  /* Les imprimantes du commerce : ce qui sort vraiment du relais, papier par papier, en texte. */
  async function printers() {
    const { bridge } = await import('./service-night/devices.mjs'), list = night.bridges.map((b) => bridge(night, b, {}));
    stops.push(() => list.forEach((p) => { p.stopped = true; }));
    const all = () => list.flatMap((p) => p.printed).sort((x, y) => x.at - y.at);
    return { all, async after(n, ms = 15000) { const t0 = Date.now(); while (all().length <= n && Date.now() - t0 < ms) await sleep(150); await sleep(600); return all().slice(n); } };
  }

  return {
    S, night, base, internet: wire, db, merchant, label, codes, doc, device, dashboard, till, printers, browser, ownerCookie,
    sql: (q, ...args) => db.prepare(q).all(...args),
    docOf: (feature) => { const r = db.prepare('SELECT data FROM store_docs WHERE merchant = ? AND feature = ?').get(merchant, feature); return r ? JSON.parse(r.data) : null; },
    catalogue: () => JSON.parse(db.prepare('SELECT data FROM catalogs WHERE merchant = ?').get(merchant).data),
    async stop() { stops.forEach((f) => f()); await browser.close().catch(() => {}); if (wire) wire.stop(); night.stop(); },
  };
}
