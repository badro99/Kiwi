#!/usr/bin/env node
/* « Suivis et notes » dans la console (assets/admin/desk-followups.js), réseau synthétique.
 * Un suivi changé ailleurs est refusé sans perdre le résultat écrit ; on relit, on confirme ;
 * une note dont la réponse s'est perdue ne s'écrit jamais deux fois. Tout se fait au clavier. */
import { forLocales } from './test-locales.mjs';
import assert from 'node:assert/strict';
import { harness, realPage, verify } from './surface-matrix-lib.mjs';
const h = await harness('operator-followups');
async function tabTo(page, selector) {
  for (let i = 0; i < 80; i++) {
    if (await page.evaluate((s) => document.activeElement?.matches(s), selector)) return;
    await page.keyboard.press('Tab');
  }
  assert.fail('Le clavier n’atteint pas ' + selector);
}
try {
  for (const locale of forLocales(['fr', 'en', 'ar'])) for (const viewport of ['phone', 'tablet', 'desktop']) await h.S.run(`${locale} · ${viewport}`, async (t) => {
    const merchant = 'synthetic-followups';
    const task = { id: 'task-synthetic', merchant, signal_key: 'manual:1', title: 'Synthetic next step', detail: '', priority: 3, version: 1, status: 'open', outcome: '', assignee: '', due_ts: null, snoozed_until: null, created_ts: 1, updated_ts: 1 };
    const patches = [], notes = []; let refuse = true, noteRefusal = true, now = Date.now();
    const table = (rows) => ({ available: true, rows });
    const { page, ctx } = await realPage(h, locale, viewport, {
      'GET /api/admin/clients': { clients: [{ merchant, business: 'Synthetic merchant', store_status: 'active', status: 'active' }] },
      'GET /api/admin/overview': { clients: { accounts: 1, stores: 1 } }, 'GET /api/admin/operators': { operators: [{ id: 'op1', label: 'Synthetic operator' }] }, 'GET /api/admin/origin-devices': { devices: [] },
      'GET /api/admin/workspace': () => ({ body: { now, merchant: '', actor: { id: 'op1' }, sources: { tasks: table([task]), notes: table(notes), events: table([]) } } }),
      'PATCH /api/admin/tasks': (req) => {
        const data = JSON.parse(req.postData()); patches.push(data);
        if (refuse) { task.version = 2; return { status: 409, body: { error: 'version-conflict' } }; }
        assert.equal(data.version, task.version); Object.assign(task, { status: data.status, outcome: data.outcome, version: task.version + 1, updated_ts: Date.now() }); return { body: { ok: true, task } };
      },
      'POST /api/admin/notes': (req) => {
        const data = JSON.parse(req.postData());
        if (!notes.some((n) => n.id === data.id)) notes.push({ ...data, actor: 'Synthetic operator', ts: Date.now() });
        if (noteRefusal) { noteRefusal = false; return { status: 503, body: { error: 'notes-storage-unavailable' } }; }
        return { body: { ok: true } };
      },
    });
    t.defer(() => ctx.close()); t.watch(page);
    const key = `operator-followups-${locale}-${viewport}`, shot = () => verify({ ...h, baseline: { ...h.baseline, [key]: {} } }, t, { page, region: '#op-desk' }, key, locale);
    const says = (sel) => page.$eval(sel, (e) => e.textContent.trim());
    // coverage: surface=console locale=fr viewport=phone
    // coverage: surface=console locale=fr viewport=tablet
    // coverage: surface=console locale=fr viewport=desktop
    // coverage: surface=console locale=en viewport=phone
    // coverage: surface=console locale=en viewport=tablet
    // coverage: surface=console locale=en viewport=desktop
    // coverage: surface=console locale=ar viewport=phone
    // coverage: surface=console locale=ar viewport=tablet
    // coverage: surface=console locale=ar viewport=desktop
    await page.goto(h.base + '/kiwi-admin.html?lang=' + locale + '#followups', { waitUntil: 'load' });
    now = await page.evaluate(() => Date.now());
    await page.waitForSelector('#op-desk .dk-row', { timeout: 30000 });
    assert.equal(await says('#op-desk .dk-verdict'), { fr: '1 suivi en cours, rien en retard', en: '1 follow-up open, nothing late', ar: 'متابعات جارية: 1، ولا شيء متأخر' }[locale]);
    await page.focus('#op-desk .dk-row'); await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.querySelector('.dk-task')?.getClientRects().length);
    t.step('refus : le résultat reste, rien n’est annoncé comme fait');
    await page.select('.dk-task [name=status]', 'resolved');
    await page.focus('.dk-task [name=status]'); await tabTo(page, '.dk-task [name=outcome]'); await page.keyboard.type('Synthetic resolution');
    await tabTo(page, '.dk-task [type=submit]'); await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.querySelector('.dk-task .dk-error').textContent.length > 0);
    assert.equal(await page.$eval('.dk-task [name=outcome]', (e) => e.value), 'Synthetic resolution');
    assert.equal(await page.$eval('.dk-task [name=status]', (e) => e.value), 'resolved', 'l’état choisi reste aussi'); assert.equal(task.status, 'open');
    await shot(); refuse = false;
    t.step('relire puis confirmer');
    await tabTo(page, '[data-dk=again]'); await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.querySelector('.dk-task [type=submit]') && !document.querySelector('.dk-task [type=submit]').disabled);
    assert.equal(await page.$eval('.dk-task [name=outcome]', (e) => e.value), 'Synthetic resolution', 'le résultat survit à la relecture');
    await page.select('.dk-task [name=status]', 'resolved'); await page.click('.dk-task [type=submit]');
    await page.waitForFunction(() => !document.querySelector('#op-desk .dk-list .dk-row'));
    assert.equal(task.status, 'resolved'); assert.equal(patches.length, 2); assert.equal(patches[1].version, 2);
    t.step('note : une réponse perdue ne fait pas deux notes');
    await page.waitForFunction(() => location.hash === '#followups' || !matchMedia('(max-width:720px)').matches, { timeout: 5000 }).catch(() => {});   // au téléphone, la page finit de revenir à la liste
    await page.evaluate((m) => { location.hash = 'followups/shop/' + m; }, merchant); await page.waitForFunction(() => document.querySelector('.dk-compose [name=body]')?.getClientRects().length);
    await page.focus('.dk-compose [name=body]'); await page.keyboard.type('Synthetic internal note');
    await tabTo(page, '.dk-compose [type=submit]'); await page.keyboard.press('Enter');
    /* Le mot de l'étape d'avant (« Suivi enregistré ») reste cinq secondes à l'écran : attendre « un mot » laissait
       cliquer pendant que le premier envoi tenait encore le bouton. On attend le refus lui-même. */
    await page.waitForFunction(() => document.querySelector('.dk-toast')?.textContent.includes('notes-storage-unavailable') && !document.querySelector('.dk-compose [type=submit]').disabled);
    assert.equal(await page.$eval('.dk-compose [name=body]', (e) => e.value), 'Synthetic internal note', 'le texte reste après un refus');
    await page.click('.dk-compose [type=submit]');
    await page.waitForFunction(() => document.querySelector('.dk-journal')?.textContent.includes('Synthetic internal note') && !document.querySelector('.dk-compose [name=body]').value);
    assert.equal(notes.length, 1); assert.equal(notes[0].merchant, merchant); await shot();
  });
} finally { await h.close(); await h.S.finish(); }
