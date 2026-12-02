#!/usr/bin/env node
/* wallet-dashboard-browser-test · the Wallet card settings in the real
 * dashboard (assets/wallet-dashboard.js), synthetic server only.
 *
 *   node tools/wallet-dashboard-browser-test.mjs
 *
 * What this holds, with real clicks from the customer directory:
 *   · opening « Programme fidélité » loads the Wallet panel under the
 *     programme, filled from the shop's « wallet » document;
 *   · the preview card is Kiwi-branded (no colour pickers) with the programme's stamps;
 *   · the count line says how many customers hold the card, by phone type;
 *   · the self-check lists web, Apple and Google, ready or why not;
 *   · « Enregistrer » posts { feature:'wallet', merchant, data, baseRev } with
 *     the revision it read, and a stale answer is said, then reread;
 *   · a shop on an explicit Basic plan (Loyalty+ comes with Plus,
 *     functions/api/_rules-plans.js) sees why and a button to the plans, not
 *     the switch, and the button opens the plan picker. */
import assert from 'node:assert/strict';
import { randomInt } from 'node:crypto';
import { harness, realPage, sleep } from './surface-matrix-lib.mjs';

const h = await harness('wallet-dashboard');
const merchant = 'matrix-real';
const OWNER = String(randomInt(1000, 10000));

async function click(page, selector) {
  await page.waitForSelector(selector, { visible: true, timeout: 20000 });
  await page.$eval(selector, (el) => el.scrollIntoView({ block: 'center', inline: 'center' }));
  await page.click(selector);
}
async function unlock(page) {
  await page.waitForSelector('[data-kiwi-lock] [data-kiwi-pin-input]', { timeout: 30000 });
  await sleep(600);
  await page.focus('[data-kiwi-lock] [data-kiwi-pin-input]');
  for (const d of OWNER) { await page.keyboard.press(d); await sleep(60); }
  await page.waitForFunction(() => { const l = document.querySelector('[data-kiwi-lock]'); return !l || l.classList.contains('is-unlocking') || getComputedStyle(l).display === 'none' || l.hidden; }, { timeout: 15000 });
  await sleep(2600);
}

try {
  await h.S.run('wallet card settings in the dashboard · fr · desktop', async (t) => {
    const posts = [];
    let rev = 4;
    const program = { model: 'visit', visit: { target: 8, reward: 'Café' } };
    const routes = {
      'GET /api/me': { authenticated: true, onboarded: true, name: 'Mira Test', business: 'Matrix Kitchen', type: 'restaurant', stores: [{ merchant, name: 'Matrix Kitchen', type: 'restaurant' }] },
      'GET /api/config': { name: 'Matrix Kitchen', type: 'restaurant', plan: 'pro', planExplicit: true, features: { crm: true, loyalty: true }, pins: [{ name: 'Mira Test', role: 'owner' }] },
      'POST /api/pin/verify': (req) => {
        let body = {}; try { body = JSON.parse(req.postData() || '{}'); } catch (_) {}
        return body.pin === OWNER ? { status: 200, body: { ok: true, staff: { id: 'st_owner', name: 'Mira Test', role: 'owner' }, merchant } } : { status: 401, body: { error: 'bad-pin' } };
      },
      'GET /api/clients': { clients: [{ id: 'nora', name: 'Nora Test', stamps: 3, updated_ts: 1 }], cursor: 1, more: false },
      'GET /api/store': (req) => {
        const feature = new URL(req.url()).searchParams.get('feature');
        if (feature === 'fidelity') return { status: 200, body: { ok: true, data: program } };
        if (feature === 'wallet') return { status: 200, body: { ok: true, rev, data: { on: true, name: 'Matrix Café', bg: '#112233', color: '#ffcc00', address: 'Tanger' } } };
        return { status: 200, body: { ok: true, data: null } };
      },
      'POST /api/store': (req) => {
        const body = JSON.parse(req.postData());
        if (body.feature !== 'wallet') return { status: 200, body: { ok: true, rev: 1 } };
        posts.push(body);
        if (posts.length === 1) { rev = 6; return { status: 409, body: { error: 'stale' } }; }
        return { status: 200, body: { ok: true, rev: rev + 1 } };
      },
      'GET /api/wallet/stats': { ok: true, clients: 5, apple: 3, appleInWallet: 2, google: 1, web: 1,
        health: { web: { ok: true, reason: null }, apple: { ok: true, reason: 'apple-no-push' }, google: { ok: false, reason: 'google-not-configured' } } },
      'GET /api/loyalty-stats': { ok: true, members: 42, newMembers30: 7, activeMembers30: 19, memberVisits30: 31, memberSpendCents30: 1234500,
        takingsCents30: 4115000, memberShare30: 0.3, rewards30: 4, rewardPoints30: 0, rewardStamps30: 32, returnBase: 20, returnRate: 0.55,
        newMembersByWeek: [0, 1, 2, 0, 1, 1, 0, 2] },
    };
    const { ctx, page } = await realPage(h, 'fr', 'desktop', routes, { ['kiwi:fidelity:v1:' + merchant]: JSON.stringify(program) });
    t.defer(() => ctx.close()); t.watch(page);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));

    t.step('open the real dashboard and the loyalty programme from the customer directory');
    // coverage: surface=dashboard locale=fr viewport=desktop
    await page.goto(h.base + '/dashboard.html', { waitUntil: 'load', timeout: 60000 });
    await unlock(page);
    await page.waitForFunction(() => window.KiwiClients?.bookId?.() === 'matrix-real' && window.KiwiEnv?.isReal?.());
    await page.evaluate(() => document.querySelector('[data-action="clients-directory"]').click());
    await click(page, '#cd-loyalty');

    t.step('the Wallet panel mounts under the programme, filled from the shop document');
    await page.waitForSelector('.kiwi-modal .kw-wd .kw-wd-card', { visible: true, timeout: 20000 });
    const filled = await page.evaluate(() => {
      const box = document.querySelector('.kiwi-modal .kw-wd');
      const inputs = [...box.querySelectorAll('input')];
      return { on: inputs.find((i) => i.type === 'checkbox').checked, values: inputs.filter((i) => i.type !== 'checkbox').map((i) => i.value) };
    });
    assert.equal(filled.on, true);
    assert.ok(filled.values.includes('Matrix Café') && filled.values.includes('Tanger') && !filled.values.includes('#112233'), JSON.stringify(filled.values));

    t.step('the preview card wears Kiwi riad, never the shop old colours, and the programme stamps');
    const card = await page.$eval('.kiwi-modal .kw-wd-card', (c) => ({ bg: getComputedStyle(c).backgroundColor, text: c.textContent, dots: c.querySelectorAll('.kw-wd-dots i').length }));
    assert.equal(card.bg, 'rgb(3, 26, 19)', "Kiwi's Nuit green, not the shop's #112233");
    assert.match(card.text, /Matrix Café/);
    assert.equal(card.dots, 8, 'one dot per stamp of « 8 visites »');

    t.step('the preview is the Apple Wallet pass (strip, fields, QR) and the NFC link is the /carte address');
    const pass = await page.evaluate(() => ({ strip: document.querySelector('.kiwi-modal .kw-wd-strip img:not(.kw)')?.getAttribute('src') || '', qr: !!document.querySelector('.kiwi-modal .kw-wd-qr svg'),
      nfc: document.querySelector('.kiwi-modal .kw-wd-nfc input')?.value, copy: document.querySelector('.kiwi-modal .kw-wd-nfc button')?.disabled }));
    assert.ok(/\/api\/wallet\/strip\/c3-8-7df2b0-031a13-k@2\.png$/.test(pass.strip) || pass.strip === '', pass.strip);
    assert.equal(pass.qr, true, 'the pass carries its QR');
    assert.equal(pass.nfc, 'https://kiwi-os.com/carte/' + merchant);
    assert.equal(pass.copy, false, 'the card is on, the link can be copied');

    t.step('the card follows the programme as the owner sets it, before saving: points, then back to visits');
    await page.$eval('.kiwi-modal input[name="m"][value="amount"]', (r) => { r.scrollIntoView({ block: 'center' }); });
    await page.click('.kiwi-modal input[name="m"][value="amount"]');
    await page.waitForFunction(() => !!document.querySelector('.kiwi-modal .kw-wd-card .kw-wd-bar'), { timeout: 5000 });
    assert.match(await page.$eval('.kiwi-modal .kw-wd-card', (c) => c.textContent), /Points sur/i);
    await page.click('.kiwi-modal input[name="m"][value="visit"]');
    await page.waitForFunction(() => document.querySelectorAll('.kiwi-modal .kw-wd-card .kw-wd-dots i').length === 8, { timeout: 5000 });

    t.step('the programme results read /api/loyalty-stats: members, share of takings, return rate, weekly bars');
    await page.waitForSelector('.kiwi-modal .kw-lp .kw-lp-tile', { visible: true, timeout: 10000 });
    const lp = await page.$eval('.kiwi-modal .kw-lp', (b) => ({ text: b.textContent.replace(/\s+/g, ' '), tiles: b.querySelectorAll('.kw-lp-tile').length, bars: b.querySelectorAll('.kw-lp-bars i').length }));
    assert.equal(lp.tiles, 5); assert.equal(lp.bars, 8);
    assert.match(lp.text, /Membres\s*42/); assert.match(lp.text, /\+7 ce mois/); assert.match(lp.text, /30 %/); assert.match(lp.text, /55 %/);
    assert.match(lp.text, /12[\s\u202f\u00a0]345 MAD/);

    t.step('the count line reads the stats');
    await page.waitForFunction(() => /5/.test(document.querySelector('.kiwi-modal .kw-wd-stats')?.textContent || ''));
    const stats = await page.$eval('.kiwi-modal .kw-wd-stats', (e) => e.textContent);
    assert.match(stats, /5/); assert.match(stats, /3/); assert.match(stats, /2/);

    t.step('the self-check says each channel: web ready, Apple without updates, Google not connected');
    await page.waitForFunction(() => document.querySelectorAll('.kiwi-modal .kw-wd-health li').length === 3);
    const health = await page.evaluate(() => [...document.querySelectorAll('.kiwi-modal .kw-wd-health li')].map((li) => [li.getAttribute('data-channel'), li.className, li.textContent]));
    assert.deepEqual(health.map((h) => h[0] + ':' + h[1]), ['web:ok', 'apple:warn', 'google:off']);
    assert.match(health[0][2], /Carte web.*prête/); assert.match(health[1][2], /sans mise à jour/); assert.match(health[2][2], /Android.*carte web/);

    t.step('save posts the document with the revision read; a stale answer rereads and the next save wins');
    await page.$eval('.kiwi-modal .kw-wd input:not([type="checkbox"])', (i) => i.scrollIntoView({ block: 'center' }));
    const nameInput = await page.evaluateHandle(() => [...document.querySelectorAll('.kiwi-modal .kw-wd input')].find((i) => i.value === 'Matrix Café'));
    await nameInput.click({ clickCount: 3 });
    await page.keyboard.type('Matrix Kitchen');
    await click(page, '.kiwi-modal .kw-wd-btn.main');
    await page.waitForFunction(() => document.querySelector('.kiwi-modal .kw-wd-btn.main ~ .kw-wd-say.bad'));
    assert.equal(posts.length, 1);
    assert.deepEqual({ feature: posts[0].feature, merchant: posts[0].merchant, baseRev: posts[0].baseRev, name: posts[0].data.name, on: posts[0].data.on, bg: posts[0].data.bg },
      { feature: 'wallet', merchant, baseRev: 4, name: 'Matrix Kitchen', on: true, bg: '#112233' });
    await page.waitForFunction(() => !document.querySelector('.kiwi-modal .kw-wd-btn.main').disabled);
    await sleep(300);
    await click(page, '.kiwi-modal .kw-wd-btn.main');
    await page.waitForFunction(() => { const s = document.querySelector('.kiwi-modal .kw-wd-btn.main ~ .kw-wd-say'); return s && !s.classList.contains('bad') && /enregistr/i.test(s.textContent); }, { timeout: 15000 });
    assert.equal(posts.length, 2);
    assert.equal(posts[1].baseRev, 6, 'the reread revision goes with the second save');
    assert.deepEqual(errors, [], 'no page error');
  });
  await h.S.run('wallet card held back on an explicit Basic plan · fr · desktop', async (t) => {
    const program = { model: 'visit', visit: { target: 8, reward: 'Café' } };
    const routes = {
      'GET /api/me': { authenticated: true, onboarded: true, name: 'Mira Test', business: 'Matrix Kitchen', type: 'restaurant', stores: [{ merchant, name: 'Matrix Kitchen', type: 'restaurant' }] },
      'GET /api/config': { name: 'Matrix Kitchen', type: 'restaurant', plan: 'basic', planExplicit: true, features: { crm: true, loyalty: true }, pins: [{ name: 'Mira Test', role: 'owner' }] },
      'POST /api/pin/verify': (req) => {
        let body = {}; try { body = JSON.parse(req.postData() || '{}'); } catch (_) {}
        return body.pin === OWNER ? { status: 200, body: { ok: true, staff: { id: 'st_owner', name: 'Mira Test', role: 'owner' }, merchant } } : { status: 401, body: { error: 'bad-pin' } };
      },
      'GET /api/clients': { clients: [{ id: 'nora', name: 'Nora Test', stamps: 3, updated_ts: 1 }], cursor: 1, more: false },
      'GET /api/store': (req) => ({ status: 200, body: { ok: true, data: new URL(req.url()).searchParams.get('feature') === 'fidelity' ? program : null } }),
      'POST /api/store': { ok: true, rev: 1 },
      'GET /api/loyalty-stats': { ok: true, members: 0, newMembersByWeek: [] },
    };
    const { ctx, page } = await realPage(h, 'fr', 'desktop', routes, { ['kiwi:fidelity:v1:' + merchant]: JSON.stringify(program) });
    t.defer(() => ctx.close()); t.watch(page);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    t.step('open the loyalty programme on a Basic shop');
    // coverage: surface=dashboard locale=fr viewport=desktop
    await page.goto(h.base + '/dashboard.html', { waitUntil: 'load', timeout: 60000 });
    await unlock(page);
    await page.waitForFunction(() => window.KiwiClients?.bookId?.() === 'matrix-real' && window.KiwiEnv?.isReal?.() && window.KiwiConfig?.planExplicit === true);
    await page.evaluate(() => document.querySelector('[data-action="clients-directory"]').click());
    await click(page, '#cd-loyalty');
    t.step('the Wallet section says Loyalty+ comes with Plus, and offers no switch');
    await page.waitForSelector('.kiwi-modal .kw-wd .kw-wd-held', { visible: true, timeout: 20000 });
    const box = await page.$eval('.kiwi-modal .kw-wd', (b) => ({ text: b.textContent, inputs: b.querySelectorAll('input').length, card: !!b.querySelector('.kw-wd-card') }));
    assert.match(box.text, /Loyalty\+/); assert.match(box.text, /Plus/);
    assert.equal(box.inputs, 0, 'no switch, no fields'); assert.equal(box.card, false, 'no card preview');
    t.step('the button opens the plan picker');
    await click(page, '.kiwi-modal .kw-wd [data-action="upgrade-pro"]');
    await page.waitForFunction(() => /Cinq formules/.test([...document.querySelectorAll('.kiwi-modal')].map((m) => m.textContent).join(' ')), { timeout: 10000 });
    assert.deepEqual(errors, [], 'no page error');
  });
} finally { await h.close(); await h.S.finish(); }
