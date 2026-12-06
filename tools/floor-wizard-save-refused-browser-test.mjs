#!/usr/bin/env node
/* Plan de salle · un plan composé que l'appareil refuse d'enregistrer le dit
 * (r22, floor#B0, assets/pages/tables-operations/actions-layout.js).
 *
 * L'assistant « Composer le plan » appelait pdsSave(state) dans un catch muet,
 * et pdsWriteLocal avale lui-même un refus d'écriture : un stockage plein
 * affichait « Plan composé · N couverts » pour un plan qui n'était pas sur
 * l'appareil. Ici, le vrai tableau de bord de démonstration, le vrai éditeur :
 *  1 · écriture du plan refusée : l'assistant appliqué, aucune annonce de
 *      succès, une alerte « Plan non enregistré sur cet appareil » avec
 *      « Réessayer », et l'ancien plan toujours stocké ;
 *  2 · le stockage revient, « Réessayer » pressé : le plan composé est sur
 *      l'appareil (mêmes tables qu'à l'écran) et le succès est annoncé ;
 *  3 · témoin : sans refus, le succès vient tout de suite et rien n'alerte. */
import assert from 'node:assert/strict';
import { harness, dashboardWalker, sleep } from './surface-matrix-lib.mjs';

const h = await harness('floor-wizard-save-refused');
const nav = dashboardWalker(h);
let checks = 0;
const check = (yes, msg, detail) => { assert.ok(yes, msg + (detail === undefined ? '' : ' · ' + JSON.stringify(detail))); checks++; console.log('  ✓ ' + msg); };

/* Le plan stocké de ce lieu, tel que l'appareil le relirait. */
const stored = (page) => page.evaluate(() => {
  const key = 'kiwiPlanDeSalle:' + window.KiwiVenue.getVenue(), raw = localStorage.getItem(key);
  let tables = null; try { tables = raw ? (JSON.parse(raw).tables || []).map((t) => String(t.id)).sort() : null; } catch (_) {}
  return { key, raw, tables };
});
const onScreen = (page) => page.evaluate(() => [...document.querySelectorAll('[data-pds-canvas] [data-pds-table]')].map((el) => String(el.getAttribute('data-pds-table'))).sort());

async function composePlan(t, page) {
  await page.evaluate(() => {
    window.__toasts = [];
    if (!window.__toastSpy) { window.__toastSpy = true; addEventListener('kiwi:toast', (e) => window.__toasts.push(e.detail)); }
  });
  t.step('open « Composer le plan »');
  await page.evaluate(() => {
    const b = document.querySelector('[data-pds-action="open-wizard"]');
    if (!b) throw new Error('no open-wizard control');
    b.click();
  });
  await page.waitForSelector('[data-wiz-go]', { visible: true, timeout: 10000 });
  await page.click('[data-wiz-go]');
  await page.waitForSelector('[data-wiz-apply]', { visible: true, timeout: 10000 });
  t.step('apply the proposed plan');
  await page.click('[data-wiz-apply]');
  await sleep(1200);
}
const toasts = (page) => page.evaluate(() => window.__toasts.slice());
const refuse = (page, on) => page.evaluate((yes) => {
  if (!window.__realSet) window.__realSet = Storage.prototype.setItem;
  Storage.prototype.setItem = yes
    ? function (k, v) { if (/^kiwiPlanDeSalle/.test(String(k))) { const e = new Error('QuotaExceededError'); e.name = 'QuotaExceededError'; throw e; } return window.__realSet.call(this, k, v); }
    : window.__realSet;
}, on);

try {
  await h.S.run('assistant · écriture refusée puis « Réessayer »', async (t) => {
    // coverage: surface=dashboard-tables locale=fr viewport=desktop
    const { page } = await nav.open(t, 'dashboard-tables', 'fr', 'desktop');
    const before = await stored(page);
    check(/^kiwiPlanDeSalle:\w+/.test(before.key), 'the demo venue’s plan is read from its own key', before.key);
    await refuse(page, true);
    await composePlan(t, page);
    const shown = await onScreen(page);
    const said = await toasts(page);
    check(shown.length > 0 && JSON.stringify(shown) !== JSON.stringify(before.tables), 'the composed plan is on screen', { shown: shown.length });
    check(!said.some((x) => /Plan composé/.test(x.title)), 'no « Plan composé » is announced for a plan the device refused', said);
    const alert = await page.waitForFunction(() => {
      const el = [...document.querySelectorAll('.kiwi-toast')].find((x) => /Plan non enregistré sur cet appareil/.test(x.textContent));
      return el && el.getAttribute('role') === 'alert' && el.querySelector('.ta') ? el.querySelector('.ta').textContent : false;
    }, { timeout: 8000 });
    check(await alert.jsonValue() === 'Réessayer', 'an alert says « Plan non enregistré sur cet appareil » and offers « Réessayer »');
    const kept = await stored(page);
    check(kept.raw === before.raw, 'the device still holds what it held before, nothing half-written');

    t.step('storage comes back, « Réessayer »');
    await refuse(page, false);
    await page.evaluate(() => { window.__toasts = []; });
    const retry = await page.evaluateHandle(() => [...document.querySelectorAll('.kiwi-toast')].find((x) => /Plan non enregistré/.test(x.textContent)).querySelector('.ta'));
    const box = await retry.asElement().boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await sleep(800);
    const after = await stored(page);
    check(after.tables && after.tables.length > 0 && JSON.stringify(after.tables) === JSON.stringify(await onScreen(page)), 'after « Réessayer » the device holds the plan on screen', { stored: after.tables && after.tables.length });
    check((await toasts(page)).some((x) => /Plan composé/.test(x.title)), 'and the success is announced then');
  });

  await S2();
} finally {
  await h.close();
}

async function S2() {
  await h.S.run('assistant · témoin sans refus', async (t) => {
    const { page } = await nav.open(t, 'dashboard-tables', 'fr', 'desktop');
    await refuse(page, false);
    await composePlan(t, page);
    const said = await toasts(page);
    check(said.some((x) => /Plan composé/.test(x.title)) && !said.some((x) => /non enregistré/.test(x.title)), 'with storage working, « Plan composé » comes at once and nothing alerts', said);
    check(JSON.stringify((await stored(page)).tables) === JSON.stringify(await onScreen(page)), 'and the plan on screen is the plan stored');
  });
}
console.log(`✓ floor-wizard-save-refused · ${checks} checks`);
await h.S.finish();
