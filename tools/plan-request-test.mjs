#!/usr/bin/env node
/* plan-request-test · trial to paid from the ended-trial panel (Fable, 2 Dec 2026, scorecard 1037).
 *
 * Converting used to be a WhatsApp conversation with an operator. The panel now
 * lets the owner pick a plan and a cycle at the public prices; the request lands
 * in the operator console as one task per account, and « J'ai payé » (shown only
 * when Kiwi's bank details are configured, never hard-coded) files a second task
 * with the transfer reference. Nothing activates by itself.
 *
 * Part 1 runs the real route on a real SQLite schema and real sessions.
 * Part 2 drives the real panel (entitlements-v2.js + plan-request.js) in Chromium,
 * on a 360 px phone in Arabic. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const imp = (p) => import(pathToFileURL(path.join(ROOT, p)).href);
const R = await imp('functions/api/support/plan-request.js');
const { makeSession, sessionCookie } = await imp('functions/auth/_lib.js');

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; console.log('  ✓ ' + m); };
console.log('plan-request-test');

/* ── 1 · the route ── */
ok(JSON.stringify(R.planCatalog().map((p) => [p.id, p.monthly, p.annual && p.annual.total])) === JSON.stringify([['basic', 150, 1188], ['plus', 300, 2988], ['pro', 399, 4200], ['ultra', 1499, null]]),
  'the plans and prices are the public ones (CLAUDE.md §7), Ultra has no yearly plan');
ok(R.requestTask('shop', 'ultra', 'annual') === null && R.requestTask('shop', 'gold', 'monthly') === null, 'an unknown plan or a yearly Ultra is refused');
ok(R.paymentReference('amira-cafe') === R.paymentReference('amira-cafe') && /^KIWI-AMIRACAF-[0-9A-Z]{7}$/.test(R.paymentReference('amira-cafe')), 'the transfer reference is stable per account');
ok(R.paymentReference('amira-cafe') !== R.paymentReference('amiracafe') && R.paymentReference('amira-cafe-tanger') !== R.paymentReference('amira-cafe-rabat'), 'and unique: shops whose names start alike never share one');
ok(R.bankDetails({}) === null && R.bankDetails({ KIWI_BANK_RIB: 'not a rib' }) === null, 'no configured RIB, no bank block');
ok(R.bankDetails({ KIWI_BANK_RIB: '011 780 0000 1234 5678 9012 34', KIWI_BANK_HOLDER: 'Kiwi SARL' }).holder === 'Kiwi SARL', 'a configured RIB is read from the settings');

const SECRET = 'plan-request-secret-0123456789abcdef';
const db = new DatabaseSync(':memory:');
db.exec(fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8'));
const now = Date.now();
for (const [id, email] of [['acc-own', 'own@plan.test'], ['acc-other', 'other@plan.test']]) {
  db.prepare(`INSERT INTO accounts (id,email,name,business,salt,hash,created_ts,status) VALUES (?,?,?,?,'s','h',?,'active')`).run(id, email, 'Nom', 'Commerce', now);
}
db.prepare(`INSERT INTO merchant_config (merchant,features,type,account_id,name,status,updated_ts) VALUES ('fin-essai','{}','boutique','acc-own','Fin essai','pending',?)`).run(now);
db.prepare(`INSERT INTO merchant_config (merchant,features,type,account_id,name,status,updated_ts) VALUES ('autre','{}','boutique','acc-other','Autre','pending',?)`).run(now);
const DB = {
  prepare(q) {
    const st = db.prepare(q);
    return { bind(...p) { return {
      async first() { const r = st.get(...p); return r === undefined ? null : r; },
      async all() { return { results: st.all(...p) }; },
      async run() { const r = st.run(...p); return { meta: { changes: Number(r.changes) }, success: true }; },
    }; } };
  },
  async batch(stmts) { const out = []; for (const s of stmts) out.push(await s.run()); return out; },
};
const cookie = async (aid) => sessionCookie(await makeSession(aid, SECRET)).split(';')[0];
const call = async (env, aid, method, body, merchant = 'fin-essai') => {
  const headers = { 'CF-Connecting-IP': '10.2.2.2', 'Content-Type': 'application/json' };
  if (aid) headers.Cookie = await cookie(aid);
  const request = new Request('https://kiwi.test/api/support/plan-request' + (method === 'GET' ? '?merchant=' + merchant : ''), { method, headers, body: method === 'POST' ? JSON.stringify({ merchant, ...body }) : undefined });
  const res = await (method === 'GET' ? R.onRequestGet : R.onRequestPost)({ request, env });
  return { status: res.status, body: await res.json() };
};
const env = { AUTH_SECRET: SECRET, DB };
const tasks = () => db.prepare(`SELECT signal_key, title, priority, status FROM operator_tasks WHERE merchant='fin-essai' ORDER BY signal_key`).all();

let r = await call(env, null, 'GET');
ok(r.status === 403, 'no session: refused');
r = await call(env, null, 'POST', { action: 'request', plan: 'plus', cycle: 'monthly' }, 'cafe-atlas');
ok(r.status === 403, 'a demo shop is never a requester');
r = await call({ DB }, 'acc-own', 'POST', { action: 'request', plan: 'plus', cycle: 'monthly' });
ok(r.status === 403 && !tasks().length, 'no auth configured: refused, not opened to everyone');
r = await call(env, 'acc-other', 'POST', { action: 'request', plan: 'plus', cycle: 'monthly' });
ok(r.status === 403 && !tasks().length, 'another account cannot file a request for this store');
r = await call(env, 'acc-own', 'GET');
ok(r.status === 200 && r.body.bank === null && r.body.reference === R.paymentReference('fin-essai') && r.body.request === null, 'the owner reads plans, reference, and no bank block while none is configured');
r = await call(env, 'acc-own', 'POST', { action: 'request', plan: 'pro', cycle: 'annual' });
ok(r.status === 200 && r.body.request.status === 'open', 'the owner files the request');
let t = tasks();
ok(t.length === 1 && t[0].signal_key === 'plan-request' && /Activer Kiwi Pro · annuel/.test(t[0].title) && t[0].priority === 2, 'one console task: plan and cycle in the title');
ok(/4200 MAD par an/.test(db.prepare(`SELECT detail FROM operator_tasks WHERE merchant='fin-essai'`).get().detail), 'the detail carries the price the operator will bill');
r = await call(env, 'acc-own', 'POST', { action: 'request', plan: 'plus', cycle: 'monthly' });
await call(env, 'acc-own', 'POST', { action: 'request', plan: 'plus', cycle: 'monthly' });
t = tasks();
ok(t.length === 1 && /Kiwi Plus · mensuel/.test(t[0].title), 'a second request updates the same task, it does not pile up');
ok(db.prepare(`SELECT COUNT(*) n FROM operator_task_events WHERE merchant='fin-essai'`).get().n === 2, 'the same request twice within a minute (a double tap) writes nothing more');
db.prepare(`UPDATE operator_tasks SET status='resolved', outcome='activé' WHERE merchant='fin-essai'`).run();
r = await call(env, 'acc-own', 'POST', { action: 'request', plan: 'basic', cycle: 'monthly' });
ok(tasks()[0].status === 'open', 'a request after a closed one reopens it');
ok(db.prepare(`SELECT COUNT(*) n FROM operator_task_events WHERE merchant='fin-essai'`).get().n === 3, 'every move is in the task history');
r = await call(env, 'acc-own', 'POST', { action: 'paid', plan: 'basic', cycle: 'monthly' });
ok(r.status === 409 && r.body.error === 'no-bank-details', '« J\'ai payé » needs configured bank details');
r = await call(env, 'acc-own', 'POST', { action: 'request', plan: 'ultra', cycle: 'annual' });
ok(r.status === 400, 'a yearly Ultra is refused by the server too');
const envBank = { ...env, KIWI_BANK_RIB: '011 780 0000 1234 5678 9012 34', KIWI_BANK_HOLDER: 'Kiwi SARL' };
r = await call(envBank, 'acc-own', 'POST', { action: 'paid', plan: 'basic', cycle: 'monthly' });
t = tasks();
const pd = t.find((x) => x.signal_key === 'plan-paid');
ok(r.status === 200 && t.length === 2 && pd && pd.priority === 1 && /Paiement déclaré/.test(pd.title), '« J\'ai payé » files an urgent second task to match against the bank');

/* ── 2 · the panel, 360 px, Arabic ── */
const require = createRequire(path.join(ROOT, 'app/package.json'));
let puppeteer = null; try { puppeteer = require('puppeteer-core'); } catch (_) {}
const bin = process.env.KIWI_CHROMIUM_BIN || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(fs.existsSync);
assert.ok(puppeteer && bin, 'Chromium and app/node_modules are required for the panel part');
const posts = [];
let filed = null;
const page = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/assets/entitlements.css"></head><body>
<script>window.KiwiConfig={subscription:{active:false,state:'expired'}};window.KiwiIdentity={ready:Promise.resolve({authenticated:true,onboarded:true})};window.KiwiCloudDoc={currentSlug:function(){return 'fin-essai';}};</script>
<script src="/assets/entitlements-v2.js"></script><script src="/assets/plan-request.js"></script></body></html>`;
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://local');
  if (u.pathname === '/') { res.setHeader('Content-Type', 'text/html'); res.end(page); return; }
  if (u.pathname === '/api/support/plan-request') {
    res.setHeader('Content-Type', 'application/json');
    if (req.method === 'POST') {
      let body = ''; req.on('data', (c) => { body += c; });
      req.on('end', () => { const b = JSON.parse(body); posts.push(b); if (b.action === 'request') filed = { status: 'open', title: 'x' }; res.end(JSON.stringify({ ok: true, request: filed, paid: b.action === 'paid' ? { status: 'open' } : null })); });
      return;
    }
    res.end(JSON.stringify({ plans: R.planCatalog(), bank: { rib: '011 780 0000 1234 5678 9012 34', holder: 'Kiwi SARL', bank: '' }, reference: 'KIWI-FINESSAI', request: filed, paid: null }));
    return;
  }
  if (u.pathname.startsWith('/api/')) { res.setHeader('Content-Type', 'application/json'); res.end('{}'); return; }
  const f = path.join(ROOT, decodeURIComponent(u.pathname));
  if (!f.startsWith(ROOT + path.sep) || !fs.existsSync(f)) { res.statusCode = 404; res.end(); return; }
  res.setHeader('Content-Type', f.endsWith('.js') ? 'text/javascript' : 'text/css');
  res.end(fs.readFileSync(f));
});
await new Promise((res) => server.listen(0, '127.0.0.1', res));
const browser = await puppeteer.launch({ executablePath: bin, headless: true, args: ['--no-sandbox'] });
const pause = (ms) => new Promise((res) => setTimeout(res, ms));
try {
  const p = await browser.newPage();
  const errors = []; p.on('pageerror', (e) => errors.push(String(e)));
  await p.setViewport({ width: 360, height: 760, isMobile: true, hasTouch: true });
  await p.goto(`http://127.0.0.1:${server.address().port}/`);
  await p.evaluate(() => window.KiwiSubscription.open());
  await p.waitForSelector('.kpr [data-kpr-plan="pro"]', { timeout: 5000 });
  const text = await p.$eval('.kiwi-entitlement-card', (c) => c.innerText);
  ok(/انتهت تجربتك/.test(text) && /اختر الباقة/.test(text), 'the ended-trial panel offers the plan choice, in Arabic');
  ok(!/Choisissez|Envoyer|Mensuel/.test(text), 'and carries no French');
  const fits = await p.$$eval('.kpr-chip, .kpr-send', (els) => els.every((e) => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + 0.5 && r.height >= 44; }));
  ok(fits, 'every choice fits 360 px and is at least 44 px tall');
  ok(await p.$eval('[data-kpr-plan="plus"]', (e) => e.getAttribute('aria-pressed')) === 'true', 'Plus is the starting choice');
  await p.click('[data-kpr-plan="ultra"]'); await pause(50);
  ok(await p.$eval('[data-kpr-cycle="annual"]', (e) => e.disabled), 'Ultra has no yearly choice');
  await p.click('[data-kpr-plan="pro"]'); await pause(50);
  await p.click('[data-kpr-cycle="annual"]'); await pause(50);
  await p.click('[data-kpr-send]');
  await p.waitForSelector('[data-kpr-paid]', { timeout: 5000 });
  ok(posts.length === 1 && posts[0].action === 'request' && posts[0].plan === 'pro' && posts[0].cycle === 'annual' && posts[0].merchant === 'fin-essai', 'a real tap sends Pro, yearly, for this store');
  const bank = await p.$eval('.kpr-bank', (e) => e.innerText);
  ok(/011 780 0000 1234 5678 9012 34/.test(bank) && /KIWI-FINESSAI/.test(bank), 'then the configured RIB and the reference show');
  await p.click('[data-kpr-paid]'); await pause(300);
  ok(posts.length === 2 && posts[1].action === 'paid' && await p.$eval('[data-kpr-paid]', (e) => e.disabled), '« J\'ai payé » is sent once, then the button rests');
  ok(!errors.length, 'no page error (' + errors.join(' | ') + ')');
} finally { await browser.close(); server.close(); }
console.log(`✓ plan-request-test · ${checks} checks`);
