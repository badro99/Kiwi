#!/usr/bin/env node
/* Tickets · le classement se touche et se lit sur une tablette comme sur un téléphone (r22, tickets#A2).
 * tickets-touch-targets-browser-test mesure des commandes isolées à 390 px. Sur le vrai tableau, à la
 * taille d'une tablette (1 024 px, tactile, et la même avec un pavé tactile et un clavier), les
 * listes du classement mesuraient 38 px, les cases « Argent en jeu » 17 px, et les étiquettes des
 * filtres, des champs et des puces de classement s'écrivaient à 10 ou 11 px. Vrai tickets.html,
 * données synthétiques, rien ne part vers un serveur :
 *  1. sur la carte : « Classer » ouvre l'éditeur ; ses listes, sa case « Argent en jeu » et
 *     « Enregistrer » font au moins 44 px de haut, comme les pastilles de filtre ;
 *  2. dans « Signaler un problème » : les listes Type et Zone et la case « Argent en jeu » aussi ;
 *  3. les étiquettes de filtre, de champ, de classement et les puces s'écrivent à 12 px au moins. */
import assert from 'node:assert/strict';
import { harness, realPage } from './surface-matrix-lib.mjs';
import { TICKET_TAXONOMY } from '../functions/api/tickets/_taxonomy.js';

let h;
try { h = await harness('tickets-classification-tablet'); }
catch (error) { console.error('Browser launch unavailable: ' + error.message.split('\n')[0]); process.exit(3); }
const now = Date.now();
const rows = [
  { id: 7, number: '#7', body: 'Synthetic: the total differs from the drawer.', status: 'problem', kind: 'bug', area: 'reports-money', subkind: 'wrong-figures', moneyAtRisk: true, createdAt: now - 7200000, updatedAt: now - 3600000, images: [], followups: [] },
  { id: 8, number: '#8', body: 'Synthetic: clearer stock adjustment.', status: 'problem', kind: 'improvement', area: 'menu-stock', moneyAtRisk: false, createdAt: now - 3600000, updatedAt: now - 1800000, images: [], followups: [] },
];
const routes = { 'GET /api/tickets': () => ({ body: { tickets: rows, taxonomy: TICKET_TAXONOMY } }) };
const VIEWS = {
  'tablet tactile': { viewport: 'tablet' },
  'tablet clavier': { viewport: 'tablet', size: { width: 1024, height: 768, deviceScaleFactor: 1, isMobile: false, hasTouch: false } },
  'phone': { viewport: 'phone' },
};
const TEXT = '.filter-label, .classification-editor label, .classification-grid label > span, .classification-heading small, .classification-heading > span, .classification-chip, .money-toggle small, .editor-money-toggle';
/* Height of what the finger hits: a checkbox counts by its whole label. */
const measure = (page, scope) => page.evaluate((scope, TEXT) => {
  const shown = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !e.closest('[hidden]'); };
  const name = (e) => (e.className || e.tagName.toLowerCase()) + ' « ' + (e.textContent || e.name || '').trim().replace(/\s+/g, ' ').slice(0, 24) + ' »';
  const root = document.querySelector(scope);
  const controls = [...root.querySelectorAll('select, button.classify-button, button.classification-save, button.filter-pill, button.filter-reset, input[type=checkbox]')].filter((e) => shown(e.closest('label') || e))
    .map((e) => { const hit = e.type === 'checkbox' ? e.closest('label') || e : e; return { what: name(hit), h: Math.round(hit.getBoundingClientRect().height) }; });
  const text = [...root.querySelectorAll(TEXT)].filter(shown).filter((e) => e.textContent.trim()).map((e) => ({ what: name(e), px: parseFloat(getComputedStyle(e).fontSize) }));
  return { controls, text };
}, scope, TEXT);

for (const [label, view] of Object.entries(VIEWS)) {
  await h.S.run(`classement · 44 px et 12 px · ${label}`, async (t) => {
    const { page, ctx } = await realPage(h, 'fr', view.viewport, routes);
    t.defer(() => ctx.close()); t.watch(page);
    if (view.size) await page.setViewport(view.size);
    const errors = []; page.on('pageerror', (e) => errors.push(e.message));
    // coverage: surface=shell-tickets locale=fr viewport=tablet
    // coverage: surface=shell-tickets locale=fr viewport=phone
    await page.goto(h.base + '/tickets.html?lang=fr', { waitUntil: 'load' });
    await page.waitForSelector('.ticket-card .classify-button', { visible: true, timeout: 20000 });

    t.step('the card editor');
    await page.click('.ticket-card .classify-button');
    await page.waitForSelector('.ticket-card .classification-editor:not([hidden]) select', { visible: true });
    const board = await measure(page, 'body');
    t.step('the composer');
    await page.click('#openComposer');
    await page.waitForSelector('#composer[open] #ticketKind', { visible: true });
    const composer = await measure(page, '#composer');

    const small = [...board.controls, ...composer.controls].filter((c) => c.h < 44).map((c) => c.what + ' ' + c.h + 'px');
    const tiny = [...board.text, ...composer.text].filter((x) => x.px < 12).map((x) => x.what + ' ' + x.px + 'px');
    assert.ok(board.controls.some((c) => /select/.test(c.what)) && composer.controls.some((c) => /select/.test(c.what)), 'both editors were measured');
    assert.deepEqual([...new Set(small)], [], 'every classification control reaches 44 px');
    assert.deepEqual([...new Set(tiny)], [], 'every classification label reads at 12 px or more');
    assert.deepEqual(errors, []);
  });
}

await h.close();
await h.S.finish();
