#!/usr/bin/env node
// The pages of the person that lead somewhere (assets/sky/page-help.js, page-set.js): the help centre shows the
// guides Kiwi really keeps for the trade, forgives a wrong letter, opens a guide where it is, leads to the page it
// speaks of, and carries an unanswered question into the request. The settings say what is set today, open a window
// drawn for this look behind every line, and list no setting that changes nothing. Whatever closes over them, no
// entry of the menu lights up.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { harness, sleep } from './surface-matrix-lib.mjs';
import { openStore } from './page-template-lib.mjs';
import { text } from './build-help-sample.mjs';
import { STARTER_ARTICLES } from '../functions/api/_support.js';

const h = await harness('sky-help'), OWN = '.sk-own.is[data-own]';
const ready = (page) => page.waitForFunction(() => window.KiwiSkyMe && window.KiwiSkyTrip && window.KiwiSkyHome && window.KiwiSkyHome.up, { timeout: 25000 });
const press = (page, s) => page.evaluate((q) => { const e = [...document.querySelectorAll(q)].find((x) => x.checkVisibility()); if (!e) throw new Error('nothing at ' + q); e.click(); }, s);
const on = (page, id) => page.waitForFunction((x) => window.KiwiSkyTrip.page === x && document.querySelector(`.sk-own.is[data-own="${x}"]`), { timeout: 15000 }, id);
const person = async (page, k, id) => { await press(page, '.vexel-topbar-merchant'); await page.waitForSelector('.me-r'); await press(page, `.me-r[data-k=${k}]`); await on(page, id); };
const lit = (page) => page.evaluate(() => document.querySelectorAll('.sidebar nav a.active').length);
const old = (page) => page.evaluate(() => [...document.querySelectorAll('.kiwi-menu,.kiwi-backdrop,.kiwi-drawer-backdrop,.sk-404')].filter((e) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && e.getBoundingClientRect().height > 2).map((e) => e.className));
const shut = async (page) => { await page.keyboard.press('Escape'); await page.waitForFunction(() => !document.querySelector('.pp')); await sleep(250); };

try {
  assert.equal(fs.readFileSync(new URL('../assets/sky/sample-help.json', import.meta.url), 'utf8'), text(), 'the sample reads the guides Kiwi writes');
  await Promise.all([
    h.S.run('the help centre', async (t) => {
      const { ctx, page } = await openStore(h, 'cafe', { size: 'wide', data: { storage: { kiwiSky: '1' } } }); t.defer(() => ctx.close()); t.watch(page); await ready(page);
      const mine = STARTER_ARTICLES.filter((g) => g.types.includes('all') || g.types.includes('restaurant')).map((g) => g.title.fr).sort();
      t.step('every guide of this trade, and no other'); await person(page, 'help', 'account-help'); await page.waitForSelector(OWN + ' .hc-r', { timeout: 8000 }); assert.deepEqual(await page.evaluate((o) => [...document.querySelectorAll(o + ' .hc-r>.f b')].map((b) => b.textContent).sort(), OWN), mine); assert.equal(await lit(page), 0);
      t.step('a guide opens where it is, and another beside it'); const g = STARTER_ARTICLES.find((x) => x.slug && x.feature === 'reservations' && mine.includes(x.title.fr)), at = (s) => `${OWN} .hc-r[data-key="art-${g.slug}"] ${s}`; await press(page, at('.f')); await page.waitForSelector(at('.in')); const said = await page.evaluate((s) => document.querySelector(s).innerText, at('.in')); assert.ok(g.body.fr.split('\n').filter((l) => /^\d+[.)]/.test(l)).every((l) => said.includes(l.replace(/^\d+[.)]\s+/, '').replace(/\*\*/g, ''))), 'all its steps'); await press(page, `${OWN} .hc-r:not(.on) .f`); await page.waitForFunction((o) => document.querySelectorAll(o + ' .hc-r.on').length === 2, {}, OWN);
      t.step('one wrong letter, answered as it is typed'); await page.click(OWN + ' .hc-q input'); await page.keyboard.type('imprimmante'); await page.waitForFunction((o) => { const L = [...document.querySelectorAll(o + ' .hc-r>.f b')]; return L.length > 0 && L.length < 6 && L.some((b) => /imprim/i.test(b.textContent)); }, { timeout: 5000 }, OWN); assert.equal(await page.evaluate(() => document.activeElement.value), 'imprimmante', 'the hand stays in the field');
      t.step('no answer: the question goes into the request as it was typed'); await page.evaluate((o) => { const i = document.querySelector(o + ' .hc-q input'); i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); }, OWN); await page.keyboard.type('zzzz qqqq'); await page.waitForSelector(OWN + ' [data-hc=put]', { timeout: 5000 }); await press(page, OWN + ' [data-hc=put]'); await page.waitForFunction(() => { const x = document.querySelector('.pp textarea'); return x && x.value === 'zzzz qqqq'; }, { timeout: 8000 }); await shut(page); assert.equal(await lit(page), 0);
      t.step('the page a guide speaks of'); await page.evaluate((o) => { const i = document.querySelector(o + ' .hc-q input'); i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); }, OWN); await page.waitForSelector(at('.f')); if (!(await page.$(at('.in')))) await press(page, at('.f')); await page.waitForSelector(at('[data-hc=go]')); await press(page, at('[data-hc=go]')); await on(page, 'reservations');
    }),
    h.S.run('the settings', async (t) => {
      const { ctx, page } = await openStore(h, 'cafe', { size: 'wide', data: { storage: { kiwiSky: '1' } } }); t.defer(() => ctx.close()); t.watch(page); await ready(page); await person(page, 'set', 'settings'); await page.waitForSelector(OWN + ' .se-r');
      const keys = await page.evaluate((o) => [...document.querySelectorAll(o + ' .se-r')].map((b) => b.dataset.key), OWN);
      t.step('nothing that changes nothing'); assert.equal(await page.evaluate((o) => /devise|chiffrement|transparence/i.test(document.querySelector(o).innerText), OWN), false); assert.ok(keys.length > 11);
      t.step('behind every line, something drawn'); for (const k of keys.filter((x) => !/^(nav-equipe|export-my-data)/.test(x))) { await press(page, `${OWN} .se-r[data-key="${k}"]`); await page.waitForSelector('.pp', { timeout: 5000 }).catch(() => assert.fail('nothing opens: ' + k)); await sleep(120); assert.deepEqual(await old(page), [], k); assert.equal(await page.evaluate(() => window.KiwiSkyTrip.page), 'settings', k); await shut(page); assert.equal(await lit(page), 0, 'after ' + k); }
      t.step('the target of a day is kept and shown'); await press(page, `${OWN} .se-r[data-key^=settings-edit-store-goal]`); await page.waitForSelector('.fm-n input'); await page.click('.fm-n input', { clickCount: 3 }); await page.keyboard.type('31500'); await press(page, '.fm-foot .k button'); await page.waitForFunction((o) => /31.500/.test((document.querySelector(o + ' .se-r[data-key^=settings-edit-store-goal]') || { innerText: '' }).innerText), { timeout: 8000 }, OWN); await page.waitForFunction(() => !document.querySelector('.pp'));
      t.step('the sample connects no channel, and shows none as connected'); await press(page, OWN + ' .se-r[data-key^=add-integration]'); await page.waitForSelector('.pp .fm-gl button'); assert.deepEqual(await page.evaluate(() => [[...document.querySelectorAll('.pp .fm-gl button')].every((b) => b.disabled), /Bank|actives|synchronis/i.test(document.querySelector('.pp').innerText)]), [true, false]); await shut(page);
      t.step('another language, from the list on its line'); await press(page, OWN + ' .se-r[data-key=settings-lang]'); await page.waitForSelector('.pp.mn button'); await page.evaluate(() => [...document.querySelectorAll('.pp.mn button')].find((b) => /English/.test(b.textContent)).click()); await page.waitForFunction((o) => document.documentElement.lang === 'en' && document.querySelector('#sk-h1').textContent === 'Settings' && /Your business/.test(document.querySelector(o).innerText), { timeout: 8000 }, OWN);
    })
  ]);
} finally { await h.close(); }
await h.S.finish();
