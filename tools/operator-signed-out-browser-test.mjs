#!/usr/bin/env node
/* 19 Dec 2026: the console answered « service indisponible » when the operator sign-in
 * (30 days) was over and a locked owner session was open in the same browser: every
 * /api/admin call came back 423 "locked". It must ask for the code, then bring the clients back.
 *   node tools/operator-signed-out-browser-test.mjs */
import assert from 'node:assert/strict';
import http from 'node:http';
import { harness, realPage } from './surface-matrix-lib.mjs';

const h = await harness('operator-signed-out');
/* On 127.0.0.1 a refused read opens the demo console; the page must behave as on kiwi-os.com, so the
   same files are served with that one local exception taken out. */
const files = h.base;
const site = http.createServer(async (rq, res) => {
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
try {
  for (const [status, error] of [[423, 'locked'], [403, 'forbidden']]) await h.S.run(`${status} ${error}`, async (t) => {
    let signedIn = false;
    const route = (body) => () => signedIn ? { body } : { status, body: { error } };
    const routes = {
      'GET /api/admin/clients': route({ clients: [{ merchant: 'boutique-essai', business: 'Boutique Essai', plan: 'pro', status: 'active', account_id: 'compte-essai', email: 'essai@example.test' }], now: Date.now(), senior: true }),
      'GET /api/admin/overview': route({ clients: { accounts: 1, stores: 1 } }),
      'GET /api/admin/workspace': route({ now: Date.now(), sources: {} }),
      'GET /api/admin/operators': route({ operators: [] }),
      'GET /api/admin/origin-devices': route({ devices: [] }),
    };
    const { page, ctx } = await realPage(h, 'fr', 'desktop', routes); t.defer(() => ctx.close()); t.watch(page);
    await page.exposeFunction('signIn', () => { signedIn = true; });
    await page.evaluateOnNewDocument(() => {
      const real = window.fetch;
      window.fetch = async (url, o) => String(url) === '/auth/operator' ? (await window.signIn(), new Response('{"ok":true}', { status: 200 })) : real(url, o);
    });
    await page.goto(h.base + '/kiwi-admin.html#clients', { waitUntil: 'load' });
    t.step('the console asks for the operator code, in plain words');
    await page.waitForSelector('.kop-veil input', { timeout: 8000 });
    assert.equal(await page.$eval('.kop-title', (e) => e.textContent), 'Votre connexion a expiré');
    await page.waitForFunction(() => /connexion opérateur a expiré/.test(document.querySelector('#cli-body').textContent), { timeout: 5000 });
    assert.equal(await page.$eval('#cli-count', (e) => e.textContent), 'connexion expirée');
    t.step('cancelled, it stays closed until Rafraîchir');
    await page.click('.kop-cancel');
    await page.waitForFunction(() => !document.querySelector('.kop-veil'));
    await page.evaluate(() => window.KiwiAdminApi.request('/clients').catch(() => {}));
    assert.equal(await page.$('.kop-veil'), null);
    await page.waitForFunction(() => !document.querySelector('#refresh').disabled);
    await page.click('#refresh');
    await page.waitForSelector('.kop-veil input', { timeout: 8000 });
    t.step('the right code brings the clients back');
    await new Promise((ok) => setTimeout(ok, 400));
    await page.type('.kop-veil input', '0000');
    await Promise.all([page.waitForNavigation({ waitUntil: 'load' }), page.keyboard.press('Enter')]);
    await page.waitForFunction(() => /Boutique Essai|boutique-essai/.test(document.querySelector('#cli-body').textContent), { timeout: 8000 });
    assert.equal(await page.$('.kop-veil'), null);
  });
} finally { site.close(); await h.close(); }
