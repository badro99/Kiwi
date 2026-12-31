#!/usr/bin/env node
// Every door of the demo's home, pressed. The demo is what the shared link shows, and it is there, and only there, that a
// place nobody drew leads to « not built » (a true shop opens today's page instead): no test of a true shop can see it.
// The press must land on a page, on a window, on Kiwi AI, or change something under the eyes; never on « not built »,
// never on a window of the former look. Run on a computer and on a phone, which do not show the same doors.
import assert from 'node:assert/strict';
import { harness, sleep } from './surface-matrix-lib.mjs';
import { openStore } from './page-template-lib.mjs';

const h = await harness('sky-doors');
try {
  await Promise.all(['wide', 'phone'].map((size) => h.S.run('the doors of the home, ' + size, async (t) => {
    const { ctx, page } = await openStore(h, 'cafe', { size, data: { storage: { kiwiSky: '1', kiwiDemos: '1' } } }); t.defer(() => ctx.close()); t.watch(page);
    await page.waitForFunction(() => window.KiwiSkyHome && window.KiwiSkyHome.up && document.querySelector('.ns button'), { timeout: 25000 }); await sleep(1800);
    /* a press that lasts is a door too: a Kiwi logo held down is the entrance of Kiwi's own team. Drawn here, its code is never shown in clear */
    const at = await page.evaluate(() => { const e = [...document.querySelectorAll('.kw-topbar-brand,.sidebar .brand-logo')].find((x) => { const r = x.getBoundingClientRect(); return x.checkVisibility() && r.left >= 0 && r.right < innerWidth; }), r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
    await page.mouse.move(...at); await page.mouse.down(); await page.waitForSelector('.pp.fm .fm-t input', { timeout: 6000 }).catch(() => assert.fail('the logo held down opened nothing drawn')); await page.mouse.up(); await sleep(900);
    assert.deepEqual(await page.evaluate(() => [document.documentElement.dataset.sky, document.querySelector('.pp.fm .fm-t input').type, document.querySelector('.kop-veil').checkVisibility({ visibilityProperty: true, opacityProperty: true })]), ['home', 'password', false], 'the team’s entrance');
    await page.focus('.pp.fm .fm-t input'); await page.keyboard.type('ab'); await page.keyboard.press('Enter'); await page.waitForFunction(() => /court/.test(document.querySelector('.pp.fm').innerText), { timeout: 4000 }); await page.keyboard.press('Escape'); await page.waitForFunction(() => !document.querySelector('.pp.fm') && !document.querySelector('.kop-veil'), { timeout: 4000 });
    const doors = (i) => page.evaluate((i) => { const L = [...document.querySelectorAll('.ns button,.ns a,.ns [role=button]')].filter((b) => b.checkVisibility() && !b.disabled && !b.matches('[data-ns-x]')); if (i == null) return L.length; const b = L[i]; if (!b) return null; const n = (b.getAttribute('aria-label') || b.innerText || b.className).replace(/\s+/g, ' ').trim().slice(0, 50); b.click(); return n; }, i);
    const n = await doors(); assert.ok(n > 25, n + ' doors'); const lost = [], old = []; let gone = 0;
    for (let i = 0; i < n; i++) {
      const name = await doors(i); if (name == null) continue; await sleep(420);
      const at = await page.evaluate(() => { const r = document.documentElement, ai = r.classList.contains('kiwi-ai-open'), away = r.dataset.sky !== 'home', big = [...document.body.children].find((e) => { if (e.closest('[class*="sk-"],[class*="pp"],[class*="ns"],[class*="kw-"],kiwi-ai,.dashboard,.kiwi-toasts,[data-sk-src]') || !e.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return false; const c = getComputedStyle(e), b = e.getBoundingClientRect(); return c.position === 'fixed' && b.width * b.height > innerWidth * innerHeight * .4; }); return { ai, away, lost: r.dataset.sky === 'page' && !window.KiwiSkyTrip.page && !ai, old: big ? big.className || big.localName : '' }; });
      if (at.lost) lost.push(name); if (at.old) old.push(name + ' → ' + at.old); if (at.ai || at.away) gone++;
      if (at.ai) { await page.evaluate(() => document.querySelector('kiwi-ai').close()); await sleep(500); }
      for (let k = 0; k < 3 && await page.$('.pp:not([inert]),.sk-cal,.kw-pop'); k++) { await page.keyboard.press('Escape'); await sleep(260); }
      if (await page.evaluate(() => document.documentElement.dataset.sky !== 'home')) { await page.evaluate(() => document.querySelector('.sidebar [data-nav="accueil"]').click()); await page.waitForFunction(() => document.documentElement.dataset.sky === 'home', { timeout: 6000 }); await sleep(380); }
    }
    /* the buttons around the page belong to every page: pressed with a true click on the home, then on a page. A name the sky does not know led to « not built » there (the cross of the app's card, the link to copy) */
    for (const on of ['', 'stock']) {
      const F = '.topbar button,.topbar a,.sidebar button,.sidebar a:not(nav a),.kw-tabbar button', back = async () => { for (let k = 0; k < 3 && await page.$('.pp:not([inert]),.sk-cal,.kw-pop'); k++) { await page.keyboard.press('Escape'); await sleep(260); } if (await page.evaluate(() => { const ai = document.documentElement.classList.contains('kiwi-ai-open'); if (ai) document.querySelector('kiwi-ai').close(); return ai; })) await sleep(500); await page.evaluate((v) => { const here = document.documentElement.dataset.sky === 'home' ? '' : window.KiwiSkyTrip.page || '?'; if (v !== here) document.querySelector(`.sidebar [data-nav="${v || 'accueil'}"]`).click(); }, on); await sleep(1100); };
      await back(); let tried = 0; const many = await page.evaluate((q) => document.querySelectorAll(q).length, F);
      for (let i = 0; i < many; i++) {
        const spot = await page.evaluate((q, i) => { const b = document.querySelectorAll(q)[i]; if (!b || b.disabled || b.closest('nav') || b.matches('.merchant-logout,[data-action="logout"],[href],.kw-hamburger,[data-kw-tab="menu"]') || !b.checkVisibility({ visibilityProperty: true })) return null; const r = b.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2, e = document.elementFromPoint(x, y); return e && b.contains(e) ? [x, y, (b.getAttribute('aria-label') || b.innerText || b.className).replace(/\s+/g, ' ').trim().slice(0, 40)] : null; }, F, i); if (!spot) continue;
        await page.mouse.click(spot[0], spot[1]); await sleep(520); tried++; if (await page.evaluate(() => document.documentElement.dataset.sky === 'page' && !window.KiwiSkyTrip.page && !document.documentElement.classList.contains('kiwi-ai-open'))) lost.push((on || 'accueil') + ' · ' + spot[2]); await back();
      }
      assert.ok(tried > (size === 'phone' ? 2 : 4), `${on || 'accueil'}: ${tried} buttons around the page`);
    }
    assert.ok(gone > 12, `${gone} of ${n} doors lead somewhere`); assert.deepEqual(lost, [], 'not built'); assert.deepEqual(old, [], 'the former look');
  })));
} finally { await h.close(); }
await h.S.finish();
