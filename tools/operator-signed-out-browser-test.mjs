#!/usr/bin/env node
/* 19 Dec 2026: the console is locked at every entry. Opened by its link (address bar, bookmark), it
 * shows nothing until the operator code is typed in that tab; a refresh keeps it, the link again locks
 * it. Every refusal (403, or 423 when a locked owner session is open in the same browser) asks for the
 * code instead of announcing « service indisponible ». The server side: tools/console-pass-test.mjs.
 *   node tools/operator-signed-out-browser-test.mjs */
import assert from 'node:assert/strict';
import http from 'node:http';
import { consoleDoor } from '../functions/auth/_console-pass.js';
import { harness, realPage } from './surface-matrix-lib.mjs';

const h = await harness('operator-signed-out');
/* On 127.0.0.1 a refused read opens the demo console; the page must behave as on kiwi-os.com, so the
   same files are served with that one local exception taken out. */
const files = h.base;
const site = http.createServer(async (rq, res) => {
  if (rq.url === '/__door') { const d = await consoleDoor(new Request('https://kiwi.test/kiwi-admin'), {}, '/kiwi-admin'); res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end(await d.text()); }
  const r = await fetch(files + rq.url);
  let body = Buffer.from(await r.arrayBuffer());
  if (rq.url.includes('/admin/console-kit.js')) {
    const text = body.toString(), live = text.replace(/var MOCK_ALLOWED = [^;]+;/, 'var MOCK_ALLOWED = false;');
    assert.notEqual(live, text);
    body = Buffer.from(live);
  }
  res.writeHead(r.status, { 'Content-Type': r.headers.get('content-type') }); res.end(body);
});
await new Promise((ok) => site.listen(0, '127.0.0.1', ok));
h.base = `http://127.0.0.1:${site.address().port}`;
const SHOP = { merchant: 'boutique-essai', business: 'Boutique Essai', plan: 'pro', status: 'active', demo: false, email: 'essai@example.test' };
const PASS = 'op.1234567890123.' + 'a'.repeat(64);
try {
  for (const [status, error] of [[423, 'locked'], [403, 'forbidden']]) await h.S.run(`${status} ${error}`, async (t) => {
    /* As the server does: nothing without this tab's pass (functions/auth/_console-pass.js). */
    const route = (body) => (rq) => rq.headers()['x-kiwi-console'] === PASS ? { body } : { status, body: { error } };
    const routes = {
      'GET /api/admin/clients': route({ clients: [SHOP] }),
      'GET /api/admin/overview': route({ clients: { accounts: 1, stores: 1 } }),
      'GET /api/admin/workspace': route({ now: Date.now(), sources: {} }),
      'GET /api/admin/operators': route({ operators: [] }),
      'GET /api/admin/origin-devices': route({ devices: [] }),
    };
    const { page, ctx } = await realPage(h, 'fr', 'desktop', routes); t.defer(() => ctx.close()); t.watch(page);
    const sign = (p) => p.evaluateOnNewDocument((pass) => {
      const real = window.fetch;
      window.fetch = async (url, o) => String(url) === '/auth/operator' ? new Response(JSON.stringify({ ok: true, pass }), { status: 200 }) : real(url, o);
    }, PASS);
    await sign(page);
    const link = h.base + '/kiwi-admin.html#clients';
    const locked = () => page.waitForSelector('.kop-veil input', { timeout: 8000 });
    const open = () => page.waitForFunction(() => /Boutique Essai/.test(document.querySelector('#cli-body').textContent), { timeout: 8000 });
    await page.goto(link, { waitUntil: 'load' });
    t.step('opened by its link, the console asks for the operator code and shows nothing');
    await locked();
    await page.waitForFunction(() => /console est verrouillée/.test(document.querySelector('#cli-body').textContent), { timeout: 5000 });
    assert.equal(await page.$eval('#cli-count', (e) => e.textContent), 'console verrouillée');
    assert.ok(!(await page.evaluate(() => document.body.textContent)).includes('Boutique Essai'));
    t.step('cancelled, it stays closed until Rafraîchir');
    await page.click('.kop-cancel');
    await page.waitForFunction(() => !document.querySelector('.kop-veil'));
    await page.evaluate(() => window.KiwiAdminApi.request('/clients').catch(() => {}));
    assert.equal(await page.$('.kop-veil'), null);
    await page.waitForFunction(() => !document.querySelector('#refresh').disabled);
    await page.click('#refresh');
    await locked();
    t.step('the right code brings the clients, and a refresh keeps them');
    await new Promise((ok) => setTimeout(ok, 400));
    await page.type('.kop-veil input', '0000');
    await Promise.all([page.waitForNavigation({ waitUntil: 'load' }), page.keyboard.press('Enter')]);
    await open(); assert.equal(await page.$('.kop-veil'), null);
    await page.reload({ waitUntil: 'load' }); await open(); assert.equal(await page.$('.kop-veil'), null);
    t.step('opened by its link again, same tab: the code again');
    await page.goto('about:blank'); await page.goto(link, { waitUntil: 'load' }); await locked();
    assert.ok(!(await page.evaluate(() => document.body.textContent)).includes('Boutique Essai'));
  });
  await h.S.run('the door', async (t) => {
    const { page, ctx } = await realPage(h, 'fr', 'phone', {}); t.defer(() => ctx.close()); t.watch(page);
    await page.goto(h.base + '/__door', { waitUntil: 'load' });
    await page.waitForSelector('.kop-veil.is-in input');
    assert.equal(await page.evaluate(() => document.body.textContent.replace(/\s+/g, ' ').trim().startsWith('Accès opérateur')), true, 'the code and nothing else');
    if (process.argv[2] === '--shot') { await new Promise((ok) => setTimeout(ok, 500)); await page.screenshot({ path: process.argv[3] }); }
    await Promise.all([page.waitForNavigation(), page.click('.kop-cancel')]);
    assert.equal(new URL(page.url()).pathname, '/');
  });
} finally { site.close(); await h.close(); }
// Sans ce verdict, un échec s'affichait et la suite sortait quand même en 0.
await h.S.finish();
