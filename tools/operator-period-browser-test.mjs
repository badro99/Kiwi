#!/usr/bin/env node
/* Le portefeuille de la console par période (assets/admin/console-period.js) : chaque choix relit
 * ses chiffres, une réponse en retard ne s'affiche jamais sous le mauvais titre, un refus ramène
 * à la période d'avant, et rien ne déborde au téléphone.
 *   node tools/operator-period-browser-test.mjs [--shots dossier] */
import assert from 'node:assert/strict';
import { harness, realPage } from './surface-matrix-lib.mjs';

const shots = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : '';
const FACTOR = { today: 0, yesterday: 1, week: 5, month: 17, lastmonth: 30, year: 290, custom: 9 };
const SPAN = { week: ['2026-12-14', '2026-12-19'], year: ['2026-01-01', '2026-12-19'], yesterday: ['2026-12-18', '2026-12-18'] };
const SHOPS = [['restaurant-essai', 'Restaurant Essai', 1240, 31], ['boutique-essai', 'Boutique Essai', 3105.5, 12], ['cafe-essai', 'Café Essai', 480, 44]];
const h = await harness('operator-period');
try {
  for (const viewport of ['desktop', 'phone']) await h.S.run(viewport, async (t) => {
    let refuse = '', slow = '';
    const asked = [];
    const roster = async (rq) => {
      const q = new URL(rq.url(), h.base).searchParams, key = q.get('period') || 'today'; asked.push(key);
      if (key === refuse) return { status: 500, body: { error: 'query-failed' } };
      if (key === slow) await new Promise((ok) => setTimeout(ok, 900));
      const [from, to] = key === 'custom' ? [q.get('from'), q.get('to')] : SPAN[key] || ['2026-12-01', '2026-12-19'];
      return { body: { now: Date.now(), senior: true, period: { id: key === 'custom' ? `custom:${from}:${to}` : key, from, to },
        clients: SHOPS.map(([merchant, business, amount, count], i) => ({ merchant, business, name: 'Client Essai', type: 'boutique', city: 'Tanger', plan: 'pro', demo: false,
          email: i < 2 ? 'a@example.test' : 'b@example.test', owner: i < 2 ? 'a@example.test' : 'b@example.test', status: 'active', store_status: 'active', last_ts: Date.now() - 25200000,
          today_amount: 0, today_count: 0, period_amount: amount * FACTOR[key], period_count: count * FACTOR[key] })) } };
    };
    const { page, ctx } = await realPage(h, 'fr', viewport, { 'GET /api/admin/clients': roster, 'GET /api/admin/overview': () => ({ body: { clients: { accounts: 2, stores: 3 } } }),
      'GET /api/admin/workspace': () => ({ body: { now: Date.now(), sources: {} } }), 'GET /api/admin/operators': () => ({ body: { operators: [] } }), 'GET /api/admin/origin-devices': () => ({ body: { devices: [] } }) });
    t.defer(() => ctx.close()); t.watch(page);
    const text = (s) => page.$eval(s, (e) => e.textContent.replace(/[\s  ]+/g, ' ').trim());
    const total = (want) => page.waitForFunction((w) => document.querySelector('.crm-period-total strong').textContent.replace(/[\s  ]/g, '') === w, { timeout: 6000 }, want);
    const pick = (k) => page.$eval(`[data-period="${k}"]`, (b) => b.click());
    await page.goto(h.base + '/kiwi-admin.html#clients', { waitUntil: 'load' });
    await total('0MAD');
    t.step('la semaine : titre, total, dates, compte à plusieurs boutiques');
    await pick('week'); await total('24128MAD');
    assert.equal(await text('#cli-ca'), 'CA de la semaine');
    assert.match(await text('.crm-period-total'), /435 ventes ?14 déc\. 2026 – 19 déc\. 2026/);
    assert.match(await text('.owner-row .num'), /21 ?728 MAD/);
    assert.ok(await page.$eval('.owner-row .num', (e) => e.getBoundingClientRect().width > 0), 'le CA du compte se voit');
    t.step('plusieurs boutiques : une ligne repliée, le + les montre, la relecture et la recherche respectent le choix');
    const shown = () => page.$$eval('tr.store-row', (r) => r.filter((e) => e.getClientRects().length).length);
    assert.equal(await shown(), 0, 'repliées par défaut');
    assert.match(await text('.owner-row .merchant-meta'), /^2 établissements · /, 'la ligne nomme les boutiques');
    await page.focus('.grp-toggle'); await page.keyboard.press('Enter');
    assert.equal(await shown(), 2, 'le + les montre');
    assert.equal(await page.$eval('.grp-toggle', (b) => b.getAttribute('aria-expanded')), 'true');
    await pick('month'); await page.waitForFunction(() => document.querySelector('#cli-ca').textContent === 'CA du mois'); await page.waitForFunction(() => !document.querySelector('.owner-row .num').textContent.includes('…'));
    assert.equal(await shown(), 2, 'une relecture ne les referme pas');
    await pick('week'); await total('24128MAD');
    await page.click('.grp-toggle'); assert.equal(await shown(), 0, 'le − les replie');
    await page.type('#cli-q', SHOPS[0][1]); await page.waitForFunction(() => document.querySelector('#cli-count').textContent.includes(' sur '));
    assert.ok(await page.$$eval('tr[data-merchant]', (r) => r.some((e) => e.getClientRects().length)), 'une recherche montre la boutique trouvée');
    await page.click('#cli-clr'); await page.waitForFunction(() => document.querySelector('.owner-row'));
    if (shots) {
      await page.$eval('#crm-period', (e) => scrollTo(0, e.getBoundingClientRect().top + scrollY - 130));
      await page.screenshot({ path: `${shots}/periode-${viewport}.png` });
      await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }]);
      await page.screenshot({ path: `${shots}/periode-${viewport}-sombre.png` });
      await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }]);
    }
    t.step('une réponse en retard ne prend pas la place de la suivante');
    slow = 'year'; await pick('year');
    assert.equal(await text('.crm-period-total strong'), '…', 'pas d’ancien chiffre sous le nouveau titre');
    await pick('yesterday'); await total('4826MAD');
    await new Promise((ok) => setTimeout(ok, 1200));
    assert.equal(await text('#cli-ca'), 'CA d’hier'); await total('4826MAD');
    t.step('un refus ramène à la période d’avant');
    refuse = 'month'; await pick('month');
    await page.waitForFunction(() => document.querySelector('[data-period="yesterday"]').classList.contains('on'));
    await total('4826MAD'); assert.match(await text('#op-toast'), /Chiffres indisponibles/);
    t.step('des dates au choix, partant de la période affichée');
    await pick('custom'); await total('43430MAD');
    assert.deepEqual(await page.$$eval('.crm-period-dates input', (l) => l.map((i) => i.value)), ['2026-12-18', '2026-12-18']);
    await page.$eval('.crm-period-dates [data-from]', (i) => { i.value = '2026-12-02'; i.dispatchEvent(new Event('change', { bubbles: true })); });
    await page.waitForFunction(() => /2 déc\. 2026 – 18 déc\. 2026/.test(document.querySelector('.crm-period-total').textContent.replace(/[  ]/g, ' ')));
    t.step('le tri suit la période, le total suit la recherche');
    await page.select('#crm-sort', 'revenue');
    assert.match(await text('#cli-body'), /^Client Essai/);
    await page.type('#cli-q', 'café'); await total('4320MAD');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'rien ne déborde');
    assert.ok(asked.includes('custom'));
  });
} finally { await h.close(); }
