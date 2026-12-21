#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from "node:fs";
import os from "node:os";
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { suite } from './browser-trace.mjs';
const root = process.cwd(), require = createRequire(path.join(root, 'app/package.json'));
const puppeteer = require('puppeteer-core');
const server = http.createServer((req, res) => {
  const p = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://localhost').pathname));
  if (!p.startsWith(root + path.sep)) return res.writeHead(403).end();
  fs.readFile(p, (err, data) => { res.writeHead(err ? 404 : 200, { 'Content-Type': ({'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml'})[path.extname(p)] || 'application/octet-stream' }); res.end(err ? '' : data); });
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const browser = await puppeteer.launch({ executablePath: process.env.KIWI_CHROMIUM_BIN || process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--no-sandbox'] });
const S = suite('caisse-keys', { browser });
try {
  await S.run('physical keys and payment controls', async t => {
    const page = t.watch(await browser.newPage()); t.defer(() => page.close());
    await page.setViewport({width:1366,height:900});
    await page.setBypassServiceWorker(true);
    await page.goto(`http://127.0.0.1:${server.address().port}/kiwi-caisse.html?demo&skin=2027`, {waitUntil:'domcontentloaded'});
    await page.waitForFunction(() => window.KiwiTillFrame && customElements.get('k-pay'));
    await page.evaluate(() => {
      document.body.classList.add('is-unlocked');
      document.querySelectorAll('.modal-veil.is-open,.drawer-veil.is-open').forEach(e => e.classList.remove('is-open'));
      const menu = document.createElement('div'), bill = document.createElement('div');
      document.body.append(menu,bill); menu.style.cssText = 'width:600px;height:700px'; bill.style.cssText = 'width:432px;height:700px';
      window.KiwiTillFrame.mount({menu,bill,rail:document.createElement("div"),act:()=>{}});
      window.KiwiTillFrame.openPay({bill:'Test',due:100,method:null,noTip:true});
    });
    const visible = () => page.evaluate(() => { const p = window.KiwiTillFrame.pane('pay'); return [...p.shadowRoot.querySelectorAll('.keyhint')].filter(k => getComputedStyle(k).display !== 'none').length; });
    assert.equal(await visible(), 0);
    await page.keyboard.press('F2');
    assert.equal(await page.evaluate(() => document.documentElement.classList.contains('kiwi-hw-keys')), true);
    assert.equal(await page.evaluate(() => window.KiwiTillFrame.pane('pay').p().method), 'cash');
    assert.ok(await visible() >= 3);
    for (const width of [1366,1024]) { await page.setViewport({width,height:900}); await page.screenshot({path:path.join(process.env.KIWI_SHOT_DIR || os.tmpdir(), `caisse-keys-${width}.png`)}); }
    await page.evaluate(() => { const i = document.createElement('input'); i.id='ep-search-q'; document.body.prepend(i); });
    await page.keyboard.press('/');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'ep-search-q');
    await page.keyboard.press('F3');
    assert.equal(await page.evaluate(() => window.KiwiTillFrame.pane('pay').p().method), 'cash');
    assert.ok(!fs.readFileSync(path.join(root,'assets/caisse-keys.js'),'utf8').includes('—'));
  });
} finally { await browser.close(); server.close(); }
process.exit(await S.finish({ exit: false }));   // sans elle, un scénario rouge sortait en 0 (5 déc. 2026)
