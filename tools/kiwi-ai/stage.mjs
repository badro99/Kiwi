/* Kiwi AI · la scène : le vrai serveur local, les deux commerces fictifs, le vrai tableau de bord dans Chrome.
 *
 *   const stage = await openStage({ ai: true });
 *   const d = await stage.dashboard('atlas', 'phone', 'fr');   // d.page : Puppeteer
 *   await stage.api('atlas', '/api/agent/tool', { … });         // la session du patron
 *   await stage.stop();
 *
 * L'heure du serveur et celle des pages sont le 24 décembre 2026, 11 h 42. Rien ne sort de la
 * machine, sauf les appels à Workers AI quand ai:true (cf.mjs, comptés). Les codes sont tirés
 * au hasard et jamais écrits. */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { atlas, nour, seed, NOW } from './world.mjs';
import { real } from './clock.mjs';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const VIEWS = {
  phone: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  tablet: { width: 1024, height: 1180, deviceScaleFactor: 2, hasTouch: true },
  desktop: { width: 1440, height: 900, deviceScaleFactor: 2 },
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function openStage({ ai = false, browser = true, verbose = false, now = NOW } = {}) {
  if (ai) process.env.KIWI_STACK_AI = typeof ai === 'string' ? ai : path.join(ROOT, 'tools/kiwi-ai/cf.mjs'); else delete process.env.KIWI_STACK_AI;
  const offset = now - real();
  const { startNight } = await import('../service-night/stack.mjs');
  const lib = await import('../../functions/auth/_lib.js');
  const night = await startNight({ copy: false, clockOffsetMs: offset, verbose });
  const { db, base, secret } = night, shops = {};
  for (const t of ['merchant_config', 'menus', 'store_docs', 'order_desk', 'print_bridges']) db.prepare(`DELETE FROM ${t} WHERE merchant = ?`).run(night.merchant);
  for (const make of [atlas, nour]) {
    const shop = make(), id = 'acc-' + shop.key, code = String(1000 + crypto.randomInt(8999));
    db.prepare("INSERT INTO accounts(id,email,business,salt,hash,created_ts,status) VALUES(?,?,?,'s','h',?,'active')").run(id, shop.key + '@kiwi-ai.test', shop.name, now);
    seed(db, shop, id, now);
    try { db.prepare('UPDATE accounts SET merchant = ? WHERE id = ?').run(shop.merchant, id); } catch (_) {}
    db.prepare('INSERT INTO staff_pins(id,merchant,name,role,pin,created_ts) VALUES(?,?,?,?,?,?)').run('own_' + shop.key, shop.merchant, 'Patron', 'owner', code, now);
    shops[shop.key] = { shop, code, cookie: { name: lib.SESS_COOKIE, value: await lib.makeSession(id, secret) }, jar: null };
  }

  /* Une requête avec la session du patron ; le code du tableau de bord est donné une fois, comme à l'écran. */
  async function api(key, url, body, { method, raw = false } = {}) {
    const s = shops[key], jar = s.jar || (s.jar = new Map([[s.cookie.name, s.cookie.value]]));
    const send = async (u, b, m) => {
      const res = await fetch(base + u, { method: m || (b ? 'POST' : 'GET'), headers: { cookie: [...jar].map(([k, v]) => k + '=' + v).join('; '), origin: base, ...(b ? { 'content-type': 'application/json' } : {}) }, body: b ? JSON.stringify(b) : undefined });
      for (const c of res.headers.getSetCookie?.() || []) { const [kv] = c.split(';'), i = kv.indexOf('='); jar.set(kv.slice(0, i), kv.slice(i + 1)); }
      return res;
    };
    if (!s.proved) { const r = await send('/api/pin/verify', { pin: s.code, surface: 'dashboard' }); s.proved = r.ok; if (!r.ok) throw new Error('code refusé : ' + r.status); }
    const res = await send(url, body, method);
    if (raw) return res;
    const text = await res.text(); let j; try { j = JSON.parse(text); } catch (_) { j = { text }; }
    return { status: res.status, ...j };
  }

  let chrome = null;
  if (browser) {
    const puppeteer = createRequire(path.join(ROOT, 'app/package.json'))('puppeteer-core');
    const bin = process.env.KIWI_CHROMIUM_BIN || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(fs.existsSync);
    chrome = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox', '--lang=fr-FR', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost'] });
  }
  async function dashboard(key, view = 'desktop', lang = 'fr', { storage = {}, dark = false, url = '/dashboard.html' } = {}) {
    const s = shops[key], ctx = await chrome.createBrowserContext(), page = await ctx.newPage(), errors = [], size = typeof view === 'string' ? VIEWS[view] : view;
    await page.setCookie({ ...s.cookie, domain: 'localhost', path: '/' });
    await page.setViewport(size); await page.setBypassServiceWorker(true); await page.emulateTimezone('Africa/Casablanca');
    await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }]);
    page.setDefaultTimeout(30000);
    page.on('pageerror', (e) => errors.push(String(e.stack || e).split('\n').slice(0, 3).join(' < ').slice(0, 300)));
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_NAME_NOT_RESOLVED|WebSocket/.test(m.text())) errors.push('console: ' + m.text().slice(0, 200)); });
    await page.evaluateOnNewDocument((entries, off) => {
      const Real = Date, realNow = Real.now.bind(Real);
      function D(...a) { if (!new.target) return new Real(realNow() + off).toString(); return a.length ? new Real(...a) : new Real(realNow() + off); }
      D.prototype = Real.prototype; D.now = () => realNow() + off; D.parse = Real.parse; D.UTC = Real.UTC; Object.setPrototypeOf(D, Real); window.Date = D;
      try { for (const [k, v] of Object.entries(entries)) if (localStorage.getItem(k) === null) localStorage.setItem(k, v); } catch (_) {}
      try { Object.defineProperty(navigator.serviceWorker, 'register', { value: () => new Promise(() => {}), configurable: true }); } catch (_) {}
      window.open = (u) => { (window.__opened = window.__opened || []).push(String(u)); return null; };
    }, { kiwiDemos: '0', kiwiLang: lang, ...storage }, now - real());
    const d = { page, ctx, errors, close: () => ctx.close().catch(() => {}) };
    d.until = async (fn, arg = null, ms = 15000) => { const t0 = Date.now(); let v; for (;;) { try { v = await page.evaluate(fn, arg); if (v) return v; } catch (_) {} if (Date.now() - t0 > ms) return v; await sleep(120); } };
    await page.goto(base + url, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-kiwi-pin-input]', { timeout: 40000 }); await sleep(500);
    for (let i = 0; i < 3; i++) {
      await page.evaluate(() => document.querySelector('[data-kiwi-pin-input]')?.focus());
      for (const k of s.code) { await page.keyboard.press(k); await sleep(50); }
      if (await d.until(() => { const l = document.querySelector('[data-kiwi-lock]'); return !l || l.classList.contains('is-unlocking') || getComputedStyle(l).display === 'none'; }, null, 8000)) break;
    }
    await d.until(() => window.Kiwi && !document.querySelector('[data-kiwi-lock]'), null, 15000); await sleep(900);
    return d;
  }
  return { base, db, shops, api, dashboard, chrome, night, now, async stop() { if (chrome) await chrome.close().catch(() => {}); night.stop(); } };
}
