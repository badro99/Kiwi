#!/usr/bin/env node
/* Console opérateur · sur tablette et téléphone, chaque action se touche à 44 px et chaque indice d'état
 * se lit à 12 px au moins (r22, console#A1 + console#B1).
 * assets/admin-workspace.css posait les boutons d'action à 38 px (32 px dans une file de suivis) et
 * les indices d'état (badges, puces, fraîcheur des données, détails des chiffres, dates d'une
 * frise, notes du parc) à 10 ou 11 px : ce sont les indices d'erreur et de reprise qu'un opérateur
 * lit sur une tablette au comptoir d'un client. Vrai kiwi-admin.html, données synthétiques (rien
 * ne part vers un serveur), mesures prises dans Chromium sur la journée, le parc et un dossier
 * d'établissement :
 *  1. toute commande visible (bouton, lien d'action, champ, liste) fait au moins 44 px de haut ;
 *  2. tout indice d'état visible est écrit à 12 px au moins.
 * Le bureau garde sa densité pour les commandes ; la taille des indices d'état vaut partout. */
import assert from 'node:assert/strict';
import { harness, realPage } from './surface-matrix-lib.mjs';

const h = await harness('console-touch-status');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const now = Date.now(), merchant = 'synthetic-dossier';
const clients = [
  { merchant, business: 'Synthetic dossier', type: 'restaurant', city: 'Casablanca', owner_name: 'TEST KIWI', email: 'owner@example.test', last_ts: now - 3600000, today_amount: 1200, status: 'active' },
  { merchant: 'synthetic-two', business: 'Synthetic two', type: 'boutique', city: 'Rabat', last_ts: now - 7200000, today_amount: 300, status: 'trial' },
];
const tasks = Array.from({ length: 4 }, (_, i) => ({ id: 'task-' + i, merchant, title: 'Synthetic follow-up ' + i, detail: 'Synthetic context ' + i, version: 1, status: i ? 'open' : 'in_progress', priority: 1 + i, kind: 'incident', due_ts: now - 86400000 * (i - 1), created_ts: now - 86400000 * 3, updated_ts: now - 3600000 }));
const notes = Array.from({ length: 3 }, (_, i) => ({ id: 'note-' + i, merchant, body: 'Synthetic note ' + i, actor: 'Synthetic operator', ts: now - (i + 1) * 3600000 }));
const bridges = [{ id: 'b1', merchant, name: 'Relais comptoir', platform: 'android', version: '1.4.2', last_seen_ts: now - 7200000 }];
const errors = [{ id: 'e1', merchant, message: 'Synthetic error', file: 'assets/x.js', version: '1', count: 4, first_seen_ts: now - 86400000, last_seen_ts: now - 600000 }];
const routes = {
  'GET /api/admin/clients': { clients, now, senior: true, mail: false },
  'GET /api/admin/operators': { operators: [{ id: 'op-1', label: 'Synthetic operator' }] },
  'GET /api/admin/workspace': (req) => {
    const m = new URL(req.url()).searchParams.get('merchant') || '';
    const pick = (rows) => rows.filter((r) => !m || r.merchant === m);
    return { body: { now: Date.now(), merchant: m, sources: { tasks: { available: true, rows: pick(tasks) }, notes: { available: true, rows: pick(notes) }, events: { available: true, rows: [] }, bridges: { available: true, rows: pick(bridges) }, errors: { available: true, rows: pick(errors), truncated: true } } } };
  },
};
/* What the operator can press, and the status clues they read, measured where they paint. */
const STATUS = '.operator-workspace .badge, .op-chip, #op-freshness, .op-stat-detail, .op-task-meta, .op-card-head > span, .op-tabs button span, .op-timeline-item small, .op-table td small, .op-health-notes, .op-lifecycle small, .op-brief-source, .op-board-id, .operator-workspace .client-table .mini';
const measure = (page) => page.evaluate((STATUS) => {
  const shown = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !e.closest('[hidden], dialog:not([open])') && getComputedStyle(e).visibility !== 'hidden'; };
  const label = (e) => (e.tagName.toLowerCase() + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/).join('.') : '') + ' « ' + (e.textContent || e.value || e.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 30) + ' »');
  const controls = [...document.querySelectorAll('.operator-workspace button, .operator-workspace a[href], .operator-workspace select, .operator-workspace input:not([type=hidden]), .operator-workspace summary')]
    .filter(shown).filter((e) => !e.closest('p, li > p')).map((e) => ({ what: label(e), h: Math.round(e.getBoundingClientRect().height) }));
  const status = [...document.querySelectorAll(STATUS)].filter(shown).filter((e) => e.textContent.trim()).map((e) => ({ what: label(e), px: parseFloat(getComputedStyle(e).fontSize) }))
    /* A phone health table labels each cell with ::before. */
    .concat([...document.querySelectorAll('.op-health-table td[data-label]')].filter(shown).filter((e) => getComputedStyle(e, '::before').content !== 'none').map((e) => ({ what: 'label ' + e.dataset.label, px: parseFloat(getComputedStyle(e, '::before').fontSize) })));
  return { controls, status };
}, STATUS);

for (const viewport of ['tablet', 'phone']) {
  await h.S.run(`commandes à 44 px et indices d’état à 12 px · ${viewport}`, async (t) => {
    const { page, ctx } = await realPage(h, 'fr', viewport, routes);
    t.defer(() => ctx.close()); t.watch(page);
    const errs = []; page.on('pageerror', (e) => errs.push(e.message));
    const small = [], tiny = [];
    for (const hash of ['#today', '#fleet', '#merchant/' + merchant]) {
      t.step(hash);
      // coverage: surface=console locale=fr viewport=tablet
      // coverage: surface=console locale=fr viewport=phone
      await page.goto(h.base + '/kiwi-admin.html' + hash, { waitUntil: 'load' });
      await page.waitForFunction(() => document.querySelector('#op-freshness') && !/Connexion aux données/.test(document.querySelector('#op-freshness').textContent), { timeout: 30000 });
      await sleep(500);
      const m = await measure(page);
      assert.ok(m.controls.length > 5 && m.status.length > 2, hash + ' rendered controls and status clues: ' + m.controls.length + '/' + m.status.length);
      small.push(...m.controls.filter((c) => c.h < 44).map((c) => hash + ' ' + c.what + ' ' + c.h + 'px'));
      tiny.push(...m.status.filter((s) => s.px < 12).map((s) => hash + ' ' + s.what + ' ' + s.px + 'px'));
    }
    assert.deepEqual([...new Set(small)], [], 'every control reaches 44 px');
    assert.deepEqual([...new Set(tiny)], [], 'every status clue reads at 12 px or more');
    assert.deepEqual(errs, []);
  });
}

await h.close();
await h.S.finish();
