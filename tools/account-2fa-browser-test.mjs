#!/usr/bin/env node
/* Mon profil › « Vérification en deux étapes » dans un vrai Chromium, sur le
 * vrai tableau de bord. Chaque requête /auth/totp est servie par la vraie route
 * (functions/auth/totp.js) sur SQLite, avec une vraie session de compte.
 *
 * Tenu ici : la ligne ouvre la fenêtre ; « Activer » affiche un QR qui encode
 * l'URI otpauth et la clé lisible ; un code juste active et montre dix codes
 * de secours (téléchargeables) ; la fenêtre suivante dit « activée » et le
 * nombre de codes restants ; mot de passe + code de secours désactivent.
 * Captures à trois largeurs dans .kiwi/results/account-2fa/. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { suite } from './browser-trace.mjs';
import { onRequestGet, onRequestPost } from '../functions/auth/totp.js';
import { base32Decode, totpCode } from '../functions/auth/_totp.js';
import { hashPassword, makeSession, SESS_COOKIE } from '../functions/auth/_lib.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let puppeteer;
try { puppeteer = createRequire(path.join(ROOT, 'app/package.json'))('puppeteer-core'); }
catch { console.log('○ skip: puppeteer-core unavailable — browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }
const bin = process.env.KIWI_CHROMIUM_BIN || process.env.CHROME_BIN || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(fs.existsSync);
if (!bin) { console.log('○ skip: Chromium unavailable — browser assertions not executed'); process.exit(process.env.CI ? 1 : 0); }

const SECRET = 'account-2fa-browser-secret-long-enough';
const PASS = 'portail-vert-du-riad-42';
const db = new DatabaseSync(':memory:');
db.exec(fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8'));
const { salt, hash } = await hashPassword(PASS);
db.prepare(`INSERT INTO accounts (id, email, name, business, salt, hash, created_ts, status, session_epoch)
            VALUES ('acc-1', 'patron@test.kiwi', 'Patron', 'TEST KIWI', ?, ?, 1, 'active', 0)`).run(salt, hash);
const norm = (sql) => String(sql).replace(/\s+/g, ' ').trim();
const DB = { prepare(sql) { const q = norm(sql); let a = []; const s = {
  bind(...v) { a = v; return s; },
  async first() { const r = db.prepare(q).get(...a); return r === undefined ? null : r; },
  async all() { return { results: db.prepare(q).all(...a) }; },
  async run() { const r = db.prepare(q).run(...a); return { success: true, meta: { changes: Number(r.changes) } }; },
}; return s; } };
const env = { DB, AUTH_SECRET: SECRET };
let cookie = await makeSession('acc-1', SECRET, 0);

const TYPES = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2', '.png': 'image/png', '.webp': 'image/webp' };
const server = http.createServer((req, res) => {
  const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname.slice(1)) || 'dashboard.html';
  const file = path.join(ROOT, rel);
  if (rel.includes('..') || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
  res.end(fs.readFileSync(file));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const origin = `http://127.0.0.1:${server.address().port}`;
const outDir = path.join(ROOT, '.kiwi/results/account-2fa');
fs.mkdirSync(outDir, { recursive: true });

const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const T = suite('account-2fa', { browser });

await T.run('Mon profil · activer puis désactiver la vérification en deux étapes', async (t) => {
  const ctx = await browser.createBrowserContext();
  t.defer(() => ctx.close());
  const p = t.watch(await ctx.newPage());
  const mine = [];
  p.on('pageerror', (e) => { if (/account-actions|2fa|totp/i.test(String(e.stack || e.message))) mine.push(e.message); });
  await p.setRequestInterception(true);
  p.on('request', async (req) => {
    const u = new URL(req.url());
    if (u.pathname !== '/auth/totp') { req.continue().catch(() => {}); return; }
    const request = new Request('https://kiwi.test/auth/totp', { method: req.method(), headers: { 'Content-Type': 'application/json', Cookie: `${SESS_COOKIE}=${cookie}`, 'CF-Connecting-IP': '10.9.0.1' }, body: req.method() === 'GET' ? undefined : req.postData() });
    const r = await (req.method() === 'GET' ? onRequestGet : onRequestPost)({ request, env });
    const fresh = (r.headers.get('Set-Cookie') || '').match(/kiwi_sess=([^;]+)/);
    if (fresh) cookie = fresh[1];
    req.respond({ status: r.status, contentType: 'application/json', body: await r.text() }).catch(() => {});
  });
  await p.evaluateOnNewDocument(() => { try { localStorage.setItem('kiwiOnboarded', '1'); localStorage.setItem('kiwiSkipOnboard', '1'); localStorage.setItem('kiwiLang', 'fr'); } catch (_) {} });
  await p.setViewport({ width: 1280, height: 860 });
  await p.goto(`${origin}/dashboard.html?lang=fr`, { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.Kiwi && window.Kiwi.handlers && window.Kiwi.handlers['account-2fa'] && window.KiwiQR, { timeout: 30000 });
  await p.evaluate(() => {
    window.KiwiMe = { email: 'patron@test.kiwi' };
    document.querySelectorAll('.kiwi-backdrop').forEach((b) => b.remove());
    window.__saved = [];
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () { if (this.download) { window.__saved.push(this.download); return; } return click.call(this); };
  });
  const open = () => p.evaluate(() => window.Kiwi.handlers['account-2fa']());
  const shot = async (name) => {
    for (const [w, h] of [[390, 844], [768, 1024], [1280, 860]]) { await p.setViewport({ width: w, height: h }); await new Promise((r) => setTimeout(r, 250)); await p.screenshot({ path: path.join(outDir, `${name}-${w}.png`) }); }
    await p.setViewport({ width: 1280, height: 860 });
  };

  await open();
  await p.waitForSelector('[data-2fa-do="start"]');
  const intro = await p.$eval('.kiwi-modal', (m) => m.innerText);
  assert.match(intro, /Vérification en deux étapes/);
  assert.match(intro, /6 chiffres/);
  await shot('1-off');

  await p.click('[data-2fa-do="start"]');
  await p.waitForSelector('.kiwi-modal [data-2fa="code"]');
  const key = await p.$eval('.kiwi-modal p[dir="ltr"]', (x) => x.textContent.replace(/\s/g, ''));
  assert.match(key, /^[A-Z2-7]{32}$/, 'the readable key is shown');
  const qr = await p.evaluate((k) => {
    const want = (window.KiwiQR.svg(`otpauth://totp/Kiwi:patron%40test.kiwi?secret=${k}&issuer=Kiwi&algorithm=SHA1&digits=6&period=30`, { size: 184, margin: 2, ecl: 'M', dark: '#0A0F0D', light: '#F7F5F0' }).match(/ d="([^"]+)"/) || [])[1];
    const got = document.querySelector('[data-2fa-qr] svg path') && document.querySelector('[data-2fa-qr] svg path').getAttribute('d');
    return !!want && got === want;
  }, key);
  assert.equal(qr, true, 'the QR encodes the otpauth URI of this secret');
  await shot('2-scan');

  assert.equal(await p.$eval('[data-2fa-others]', (c) => c.checked), true, 'signing out the other devices is the default');
  await p.type('.kiwi-modal [data-2fa="pw"]', PASS);
  await p.type('.kiwi-modal [data-2fa="code"]', '000000');
  await p.click('[data-2fa-do="confirm"]');
  await p.waitForFunction(() => /incorrect/.test((document.querySelector('[data-2fa-err]') || {}).textContent || ''));
  const good = await totpCode(base32Decode(key), Math.floor(Date.now() / 30000));
  await p.$eval('.kiwi-modal [data-2fa="code"]', (i) => { i.value = ''; });
  await p.type('.kiwi-modal [data-2fa="code"]', good);
  await p.click('[data-2fa-do="confirm"]');
  await p.waitForSelector('.kiwi-modal ol li');
  const codes = await p.$$eval('.kiwi-modal ol li', (li) => li.map((x) => x.textContent));
  assert.equal(codes.length, 10, 'ten recovery codes, shown once');
  assert.ok(codes.every((c) => /^[a-hjkmnp-z2-9]{5}-[a-hjkmnp-z2-9]{5}$/.test(c)));
  await shot('3-recovery');
  await p.click('[data-2fa-do="download"]');
  assert.deepEqual(await p.evaluate(() => window.__saved), ['kiwi-codes-de-secours.txt']);
  await p.click('[data-2fa-do="close"]');
  await p.waitForFunction(() => !document.querySelector('.kiwi-backdrop.in'));
  assert.ok(db.prepare("SELECT enabled_ts FROM account_totp WHERE account_id='acc-1'").get().enabled_ts > 0, 'on in the base');
  assert.equal(db.prepare("SELECT session_epoch FROM accounts WHERE id='acc-1'").get().session_epoch, 1, 'the other devices are signed out');

  await new Promise((r) => setTimeout(r, 350));
  await open();
  await p.waitForSelector('[data-2fa-do="disable"]');
  assert.match(await p.$eval('.kiwi-modal', (m) => m.innerText), /Activée[\s\S]*10\s+codes de secours restants/);
  await shot('4-on');
  await p.type('.kiwi-modal [data-2fa="pw"]', PASS);
  await p.type('.kiwi-modal [data-2fa="code"]', codes[0]);
  await p.click('[data-2fa-do="disable"]');
  await p.waitForFunction(() => !document.querySelector('[data-2fa-do="disable"]'));
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM account_totp").get().n, 0, 'off in the base');
  assert.deepEqual(mine, []);
});

await browser.close();
server.close();
await T.finish();
