#!/usr/bin/env node
/* Tickets · un rafraîchissement discret ne déplace pas la personne qui lit ou classe un ticket (r22, tickets#B1).
 * assets/tickets-board.js:render reconstruisait toutes les cartes à chaque lecture discrète (toutes les
 * 30 s, au retour sur l'onglet, après une action) : l'éditeur de classement ouvert se refermait avec
 * les choix en cours, le focus tombait sur la page. Vrai tickets.html, tablette, données
 * synthétiques ; le retour sur l'onglet déclenche la lecture discrète :
 *  1. éditeur ouvert sur #7, « Zone » changée sans enregistrer, focus sur la liste : un ticket arrive
 *     ailleurs ; la carte #7 est le même nœud, l'éditeur reste ouvert, le choix et le focus aussi,
 *     et le nouveau ticket s'affiche ;
 *  2. focus sur « Copier le texte » de #8 et #8 modifié ailleurs : sa carte est refaite avec le nouveau
 *     texte et le focus revient sur « Copier le texte » de la nouvelle carte ;
 *  3. #8 passé « à tester » ailleurs : il quitte la colonne, #7 ne bouge pas.
 * Preuve rouge avant : l'ancien assets/tickets-board.js remis sur le disque le temps d'un passage. */
import assert from 'node:assert/strict';
import { harness, realPage } from './surface-matrix-lib.mjs';
import { TICKET_TAXONOMY } from '../functions/api/tickets/_taxonomy.js';

let h;
try { h = await harness('tickets-quiet-refresh'); }
catch (error) { console.error('Browser launch unavailable: ' + error.message.split('\n')[0]); process.exit(3); }
const now = Date.now();
const base = () => [
  { id: 7, number: '#7', body: 'Synthetic: the total differs from the drawer.', status: 'problem', kind: 'bug', area: 'reports-money', moneyAtRisk: false, createdAt: now - 7200000, updatedAt: now - 3600000, images: [], followups: [] },
  { id: 8, number: '#8', body: 'Synthetic: clearer stock adjustment.', status: 'problem', kind: 'improvement', area: 'menu-stock', moneyAtRisk: false, createdAt: now - 3600000, updatedAt: now - 1800000, images: [], followups: [] },
];

await h.S.run('lecture discrète : la carte en cours garde son éditeur, ses choix et le focus', async (t) => {
  let rows = base(), reads = 0;
  const routes = { 'GET /api/tickets': () => { reads++; return { body: { tickets: rows, taxonomy: TICKET_TAXONOMY } }; } };
  const { page, ctx } = await realPage(h, 'fr', 'tablet', routes);
  t.defer(() => ctx.close()); t.watch(page);
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  // coverage: surface=shell-tickets locale=fr viewport=tablet
  await page.goto(h.base + '/tickets.html?lang=fr', { waitUntil: 'load' });
  await page.waitForSelector('[data-ticket-id="7"] .classify-button', { visible: true, timeout: 20000 });
  const quietRead = async () => {
    const before = reads;
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    for (let i = 0; i < 160 && reads <= before; i++) await new Promise((r) => setTimeout(r, 50));
    await new Promise((r) => setTimeout(r, 400));
  };

  t.step('the reviewer opens #7, changes the zone, keeps the cursor there');
  await page.click('[data-ticket-id="7"] .classify-button');
  await page.waitForSelector('[data-ticket-id="7"] .classification-editor:not([hidden]) select[name="area"]', { visible: true });
  await page.select('[data-ticket-id="7"] select[name="area"]', 'printing');
  await page.focus('[data-ticket-id="7"] select[name="area"]');
  await page.evaluate(() => { document.querySelector('[data-ticket-id="7"]').__mark = 'seen'; });

  t.step('a ticket arrives elsewhere');
  rows = [...rows, { id: 9, number: '#9', body: 'Synthetic: a new report.', status: 'problem', kind: 'question', moneyAtRisk: false, createdAt: now, updatedAt: now, images: [], followups: [] }];
  await quietRead();
  await page.waitForSelector('[data-ticket-id="9"]', { timeout: 5000 });
  const seven = await page.evaluate(() => {
    const card = document.querySelector('[data-ticket-id="7"]');
    const a = document.activeElement;
    return { same: card.__mark === 'seen', open: !card.querySelector('.classification-editor').hidden, zone: card.querySelector('select[name="area"]').value, focus: a && a.name, inCard: card.contains(a) };
  });
  assert.equal(seven.same, true, 'the card of #7 is the same node (old code rebuilt it)');
  assert.equal(seven.open, true, 'its classification editor is still open');
  assert.equal(seven.zone, 'printing', 'with the zone the reviewer chose, unsaved');
  assert.ok(seven.inCard && seven.focus === 'area', 'and the focus is still on that list: ' + JSON.stringify(seven));

  t.step('#8 edited elsewhere while the reviewer is on its copy button');
  await page.focus('[data-ticket-id="8"] [data-action="copy-text"], [data-ticket-id="8"] .copy-button');
  const copyKey = await page.evaluate(() => { const a = document.activeElement; return a.dataset.action ? '[data-action="' + a.dataset.action + '"]' : '.copy-button'; });
  rows = rows.map((r) => (r.id === 8 ? { ...r, body: 'Synthetic: clearer stock adjustment, with the count screen.', updatedAt: Date.now() } : r));
  await quietRead();
  const eight = await page.evaluate((copyKey) => {
    const card = document.querySelector('[data-ticket-id="8"]');
    return { text: card.textContent.includes('with the count screen'), focus: document.activeElement === card.querySelector(copyKey) };
  }, copyKey);
  assert.equal(eight.text, true, 'the card of #8 shows the new text');
  assert.equal(eight.focus, true, 'the focus is back on the same control of the rebuilt card (old code: the page)');

  t.step('#8 moved to testing elsewhere');
  rows = rows.map((r) => (r.id === 8 ? { ...r, status: 'testing', updatedAt: Date.now() } : r));
  await quietRead();
  const moved = await page.evaluate(() => ({ inTesting: !!document.querySelector('#listTesting [data-ticket-id="8"]'), inProblem: !!document.querySelector('#listProblem [data-ticket-id="8"]'), seven: document.querySelector('[data-ticket-id="7"]').__mark === 'seen' }));
  assert.deepEqual(moved, { inTesting: true, inProblem: false, seven: true }, '#8 changed column, #7 stayed put');
  assert.deepEqual(errors, []);
});

await h.close();
await h.S.finish();
