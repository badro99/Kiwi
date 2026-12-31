#!/usr/bin/env node
// A press is never lost. A drawn page (or window) passes each press on to the real button of the page behind it, and that
// page writes itself again whenever a sale, a colleague or the clock changes something. When it did so in the instant
// before the press, the button being held was one that was no longer there: nothing happened, and one pressed again.
// Here the page behind is written again right before EVERY press, word for word, and the press must reach the new button.
import assert from 'node:assert/strict';
import { harness, sleep } from './surface-matrix-lib.mjs';
import { openStore } from './page-template-lib.mjs';

const h = await harness('sky-press');
/* what a press reaches is written down instead of being done: one page then gives all its buttons */
const listen = () => { const was = HTMLElement.prototype.click; window.__reach = (f) => { let got = null; HTMLElement.prototype.click = function () { got = got || this; }; try { f(); } finally { HTMLElement.prototype.click = was; } return got; }; };
const start = async (t, store) => {
  const { ctx, page } = await openStore(h, store, { size: 'wide', data: { storage: { kiwiSky: '1', kiwiDemos: '1' } } }); t.defer(() => ctx.close()); t.watch(page);
  await page.waitForFunction(() => window.KiwiSkyHome && window.KiwiSkyHome.up, { timeout: 25000 }); await sleep(900); await page.evaluate(listen); return page;
};
const go = async (page, nav) => { await page.evaluate((n) => document.querySelector(`.sidebar nav [data-nav="${n}"]`).click(), nav); await page.waitForFunction((n) => { const o = document.querySelector('.sk-own.is[data-own]'); return o && o.dataset.own === n && o.querySelector('button[data-i]'); }, { timeout: 15000 }, nav); await sleep(1300); };

try {
  await h.S.run('a page written again just before the press', async (t) => {
    for (const [store, navs] of [['cafe', ['menu', 'equipe', 'expenses']], ['boutique', ['returns']]]) {
      const page = await start(t, store);
      for (const nav of navs) {
        t.step(store + ' ' + nav); await go(page, nav);
        const r = await page.evaluate(async () => {
          const L = window.KiwiSkyLive, sel = '.sk-own.is[data-own] button[data-i]', words = (e) => e.textContent.replace(/\s+/g, ' ').trim(), total = document.querySelectorAll(sel).length, lost = []; let n = 0;
          for (let k = 0; k < Math.min(total, 40); k++) {
            let b, o; /* the page may be drawing itself again after the press before: it is waited for, never skipped */ for (let w = 0; w < 40; w++) { b = document.querySelectorAll(sel)[k]; o = b && L.orig(b.dataset.i); if (o && o.isConnected) break; await new Promise((q) => setTimeout(q, 25)); } if (!o || !o.isConnected) continue;
            const root = [...document.querySelectorAll('#kw-main > .container > *')].find((x) => x.contains(o)); if (!root || root.matches('.sk-own')) continue; n++;
            const place = [...root.querySelectorAll('*')].indexOf(o), put = root.innerHTML, before = document.createDocumentFragment(); before.append(...root.childNodes); root.innerHTML = put; const want = [...root.querySelectorAll('*')][place];
            const got = window.__reach(() => L.press(b.dataset.i, b)); if (got !== want) lost.push([words(o).slice(0, 40), o.dataset.action || '', got ? 'reached ' + words(got).slice(0, 40) : 'nothing']);
            root.replaceChildren(...before.childNodes); await new Promise((q) => setTimeout(q, 90));
          }
          return { n, lost };
        });
        assert.ok(r.n >= (nav === 'returns' ? 4 : 8), `${nav}: only ${r.n} buttons were tried`); assert.deepEqual(r.lost, [], `${store} ${nav}: a press was lost`);
      }
    }
  });

  await h.S.run('a window written again just before the press', async (t) => {
    const page = await start(t, 'cafe'); let all = 0;
    for (const [nav, label] of [['menu', 'Nouvel article'], ['equipe', 'Ajouter un membre'], ['reservations', 'Nouvelle réservation']]) {
      t.step(label); await go(page, nav); await page.evaluate((l) => [...document.querySelectorAll('.sk-own.is button')].find((x) => x.checkVisibility() && x.innerText.replace(/\s+/g, ' ').trim() === l).click(), label); await page.waitForSelector('.pp.fm .fm-g', { timeout: 6000 }); await sleep(1100);
      const r = await page.evaluate(async () => {
        const src = document.querySelector('[data-sk-src]'), el = document.querySelector('.pp.fm'), sel = 'button:is([data-n],[data-b],[data-t],[data-a])', lost = []; let n = 0;
        for (let k = 0; k < Math.min(el.querySelectorAll(sel).length, 24); k++) {
          const b = el.querySelectorAll(sel)[k]; if (!b || !b.checkVisibility() || b.disabled) continue; n++; const says = b.innerText.replace(/\s+/g, ' ').slice(0, 40);
          const parts = [...src.querySelectorAll('.kiwi-modal-body,.kiwi-drawer-body,.kiwi-modal-foot,.kiwi-drawer-foot')].map((q) => { const put = q.innerHTML, before = document.createDocumentFragment(); before.append(...q.childNodes); q.innerHTML = put; return [q, before]; });
          const got = window.__reach(() => b.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))); if (!got || !got.isConnected) lost.push([says, got ? 'one that is gone' : 'nothing']);
          parts.forEach(([q, before]) => q.replaceChildren(...before.childNodes)); await new Promise((q) => setTimeout(q, 70));
        }
        return { n, lost };
      });
      all += r.n; assert.deepEqual(r.lost, [], `${label}: a press was lost`); for (let k = 0; k < 3 && await page.$('.pp'); k++) { await page.keyboard.press('Escape'); await sleep(500); }
      if (await page.evaluate(() => document.documentElement.dataset.sky !== 'home')) await page.evaluate(() => document.querySelector('.sidebar nav [data-nav="accueil"]').click()); await sleep(600);
    }
    assert.ok(all >= 15, `only ${all} buttons were tried in windows`);
  });
  await h.S.run('a part of the home that changes under the finger', async (t) => {
    /* the name of the plan arrives while « Facturation », on the same line, is being held: the line used to be written again at once, and the press did nothing */
    const page = await start(t, 'cafe'), foot = '.ns > [data-ns="foot"]'; await page.evaluate((f) => document.querySelector(f).scrollIntoView({ block: 'center', behavior: 'instant' }), foot); await sleep(1500);
    const change = (n) => page.evaluate((x) => { const e = document.querySelector('.dash-standard [data-mix-plan-name]'); e.textContent = x; }, n), says = () => page.evaluate((f) => document.querySelector(f).innerText.replace(/\s+/g, ' '), foot);
    t.step('held while it changes, then let go'); const at = await page.evaluate((f) => { const b = document.querySelector(f + ' [data-to="invoicing"]'), r = b.getBoundingClientRect(); window.__b = b; return [r.x + r.width / 2, r.y + r.height / 2]; }, foot);
    await page.mouse.move(...at); await page.mouse.down(); await change('Kiwi Essai'); await sleep(420); assert.equal(await page.evaluate(() => window.__b.isConnected), true, 'the button is still the one being held'); await page.mouse.up();
    await page.waitForFunction(() => window.KiwiSkyTrip.page === 'invoicing', { timeout: 6000 }).catch(() => assert.fail('the press was lost')); await sleep(900); await page.keyboard.press('Escape'); await page.waitForFunction(() => document.documentElement.dataset.sky === 'home', { timeout: 6000 }); await sleep(900);
    assert.match(await says(), /Kiwi Essai/, 'what arrived meanwhile is written'); t.step('a finger that is never lifted does not hold the home for ever'); await page.evaluate((f) => { document.querySelector(f).scrollIntoView({ block: 'center', behavior: 'instant' }); document.querySelector(f).dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); }, foot);
    await change('Kiwi Reprise'); await sleep(900); assert.doesNotMatch(await says(), /Reprise/); await sleep(2900); assert.match(await says(), /Kiwi Reprise/, 'it is written in the end');
  });
  await h.S.run('a line of the home pressed as a hand does, further down', async (t) => {
    /* the button stays down a fifth of a second. The page it leads to is made ready behind meanwhile, and it used to send the window back to its top: the line slid away, the click fell beside it, nothing opened */
    const { ctx, page } = await openStore(h, 'cafe', { size: 'wide', data: { storage: { kiwiSky: '1', kiwiDemos: '1' } } }); t.defer(() => ctx.close()); t.watch(page); await page.waitForFunction(() => window.KiwiSkyHome && window.KiwiSkyHome.up, { timeout: 25000 }); await sleep(2200);
    const seen = () => page.evaluate(() => [document.documentElement.dataset.sky, window.KiwiSkyTrip.page || '', Math.round(scrollY)]), find = async () => { assert.ok(await page.evaluate(() => { const b = [...document.querySelectorAll('.ns button')].find((x) => /en banque/.test(x.innerText)); if (!b) return false; window.__b = b; b.scrollIntoView({ block: 'center', behavior: 'instant' }); return true; }), 'the cheques to bank have their line'); await sleep(1900); return page.evaluate(() => { const r = window.__b.getBoundingClientRect(); return [r.x + 60, r.y + r.height / 2]; }); };
    let at = await find(), was = await seen(); assert.ok(was[2] > 200, 'the home is scrolled');
    t.step('held, then let go beside it'); await page.mouse.move(...at); await page.mouse.down(); await sleep(200); assert.deepEqual(await seen(), was, 'the home does not move under the hand'); await page.mouse.move(at[0], at[1] + 260, { steps: 6 }); await page.mouse.up(); await sleep(900); assert.deepEqual(await seen(), was, 'nothing opens');
    t.step('held, then let go on it'); at = await find(); was = await seen(); await page.mouse.move(...at); await page.mouse.down(); await sleep(200); await page.mouse.up(); await sleep(1500); assert.deepEqual((await seen()).slice(0, 2), ['page', 'cheques'], 'its page opens');
    await page.keyboard.press('Escape'); await page.waitForFunction(() => document.documentElement.dataset.sky === 'home', { timeout: 6000 }); await sleep(900); assert.equal((await seen())[2], was[2], 'and the home is found again where it was left');
  });
} finally { await h.close(); }
await h.S.finish();
