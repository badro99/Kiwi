#!/usr/bin/env node
/* Les pages de travail de la console (assets/admin/desk*.js), réseau synthétique : support, articles,
 * démos, annuaire, Glovo, accompagnement, équipe, santé. Chacune s'ouvre par son adresse, dit sa
 * phrase, ne déborde pas et ne laisse pas de français en anglais ni en arabe. Les gestes qui comptent
 * sont joués : une réponse refusée garde son texte, une décision s'annule, une fiche ne se retire
 * qu'au deuxième appui, une source muette n'est jamais un zéro, un code refusé ne se perd pas.
 * Suivis et notes : tools/operator-followups-browser-test.mjs.
 *   node tools/console-desk-browser-test.mjs [--shots dossier] */
import assert from 'node:assert/strict';
import { forLocales } from './test-locales.mjs';
import { harness, realPage, verify } from './surface-matrix-lib.mjs';
import { fillSecret, secret } from './browser-trace.mjs';

const shots = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : '';
const SHOPS = [['cafe-essai', 'Café Essai', 'cafe', 'Tanger'], ['boutique-essai', 'Boutique Essai', 'boutique', 'Rabat'], ['forno-essai', 'Forno Essai', 'pizzeria', 'Casablanca']];
const PAGES = ['support', 'articles', 'demos', 'directory', 'glovo', 'onboarding', 'operators', 'health', 'site'];
const table = (rows) => ({ available: true, rows });
const h = await harness('console-desk');

function world() {
  const w = { now: Date.now(), sent: [], refuse: null };
  const H = 36e5, day = 24 * H, at = (hours) => w.now - hours * H;
  w.build = () => {
    const ticket = (id, o) => ({ id, reference: 'SUP-' + id, merchant: 'cafe-essai', store_type: 'cafe', summary: 'Le ticket ne sort plus', category: 'impression', priority: 'normal', status: 'open', channel: 'app', contact: '', assignee: '', created_ts: at(5), updated_ts: at(4), triage: null, diagnostics: {}, attachments: [],
      messages: [{ id: 'm' + id, kind: 'client', channel: 'app', author: 'Samir', body: 'Depuis midi rien ne sort.', delivery: '', ts: at(5) }], ...o });
    w.tickets = [ticket('101', { priority: 'urgent' }), ticket('102', { merchant: 'boutique-essai', summary: 'Une deuxième caisse' })];
    w.demos = [{ id: 'd1', reference: 'D-1', first_name: 'Salma', business: 'Riad Essai', trade: 'hotel', phone: '0612345678', email: '', slot_day: 'today', slot_part: 'any', lang: 'fr', page: '/fr/', note: '', status: 'new', notified: 'sent', handled_by: '', created_ts: at(1), updated_ts: at(1) }];
    w.listings = [{ id: 'l1', slug: 'chez-samira', name: 'Chez Samira', trade: 'restaurant', city: 'meknes', address: '1, rue Essai', description: 'Cuisine du jour.', website: '', status: 'approved', kind: 'public', contact_name: 'Samira', contact_phone: '', contact_email: '', show_phone: 0, whatsapp: 0, created_ts: at(90), updated_ts: at(80), reviewed_by: 'Essai' }];
    w.sources = { tasks: table([]), notes: table([]), events: table([]), support: table(w.tickets.map((x) => ({ id: x.id, merchant: x.merchant, reference: x.reference, summary: x.summary, priority: x.priority, status: x.status, created_ts: x.created_ts, updated_ts: x.updated_ts }))),
      caisseSync: table([{ merchant: 'cafe-essai', app: 'caisse', deviceId: 'caisse-1', updated_ts: at(.1), sync: { total: 2, pending: 1, blocked: 1, oldestPendingAt: at(.1), blockedEntries: [{ id: 'v1', amountCents: 12500, reason: 'amount' }] } }]),
      zChecks: table([]), conflicts: table([]), tenantGuard: table([]), bridges: table([]), errors: table([]), integrations: table([]), shopify: table([]), activity: table([]), board: table([]), print: { available: false, rows: [] } };
  };
  w.build();
  const body = (req) => { const d = JSON.parse(req.postData() || '{}'); w.sent.push({ how: req.method() + ' ' + new URL(req.url()).pathname.replace('/api/admin', ''), ...d }); return d; };
  const write = (apply) => (req) => { const d = body(req); if (w.refuse) return { status: w.refuse.status, body: { error: w.refuse.error } }; return { body: { ok: true, ...apply(d) } }; };
  const query = (req) => new URL(req.url()).searchParams;
  w.routes = {
    'GET /api/admin/clients': () => ({ body: { now: w.now, senior: true, clients: SHOPS.map(([merchant, business, type, city]) => ({ merchant, business, name: 'Client Essai', type, city, plan: 'pro', demo: false, email: 'a@example.test', status: 'active', store_status: 'active', last_ts: at(1), today_amount: 0, today_count: 0, created_ts: at(24 * 60) })) } }),
    'GET /api/admin/overview': { clients: { accounts: 3, stores: 3 } }, 'GET /api/admin/origin-devices': { devices: [] },
    'GET /api/admin/operators': () => ({ body: { operators: w.people || [{ id: 'op1', label: 'Zoé Essai', created_ts: at(24 * 90) }, { id: 'op2', label: 'Ali Essai', created_ts: at(24 * 90) }] } }),
    'GET /api/admin/workspace': (req) => ({ body: { now: w.now, merchant: query(req).get('merchant') || '', actor: { id: 'op1' }, sources: w.sources } }),
    'GET /api/admin/support': (req) => query(req).get('escalation') ? { body: { escalation: { unalerted: w.silent || 0, urgent: 1, tickets: [] } } } : { body: { tickets: w.tickets.filter((x) => !query(req).get('status') || x.status === query(req).get('status')) } },
    'PATCH /api/admin/support': write((d) => { const x = w.tickets.find((k) => k.id === d.id); if (d.action === 'status') x.status = d.status; if (d.action === 'assign') x.assignee = d.assignee; if (d.action === 'reply' || d.action === 'note') { x.messages.push({ id: 'r' + w.sent.length, kind: d.action, channel: 'app', author: 'Zoé Essai', body: d.body, delivery: '', ts: w.now }); if (d.action === 'reply') x.status = 'waiting-client'; } return { delivery: { ok: true } }; }),
    'GET /api/admin/support-articles': (req) => ({ body: query(req).get('id') ? { versions: [] } : { articles: [{ id: 'a1', slug: 'imprimante', category: 'caisse', store_types: ['all'], feature_key: '', status: 'published', revision: 2, stale: true, title_fr: 'L’imprimante', title_en: 'The printer', title_ar: 'الطابعة', body_fr: '1.', body_en: '1.', body_ar: '1.' }] } }),
    'GET /api/admin/demo-requests': () => ({ body: { requests: w.demos, counts: w.demos.reduce((c, r) => ({ ...c, [r.status]: (c[r.status] || 0) + 1 }), {}) } }),
    'GET /api/admin/site-counts': (req) => ({ body: { ready: true, days: Number(query(req).get('days')), since: '2026-12-21', pages: { '/fr/': { view: 200, whatsapp: 9, trial: 4, try: 11, demo: 3, 'demo-sent': 2 }, '/ar/كاشير-البقالة/': { view: 12, whatsapp: 2 }, autre: { view: 3 } } } }),
    'PATCH /api/admin/demo-requests': write((d) => { w.demos.find((r) => r.id === d.id).status = d.status; return {}; }),
    'GET /api/admin/directory': (req) => { const v = query(req).get('view'); return { body: { listings: w.listings.filter((l) => l.status === v), counts: { approved: w.listings.filter((l) => l.status === 'approved').length, removed: w.listings.filter((l) => l.status === 'removed').length }, trades: [['restaurant', 'Restaurant']], cities: [['meknes', 'Meknès']] } }; },
    'PATCH /api/admin/directory': write((d) => { w.listings.find((l) => l.id === d.id).status = d.action === 'remove' ? 'removed' : 'approved'; return {}; }),
    'GET /api/admin/glovo-stores': () => ({ body: { ok: true, configured: true, recent: [], merchants: SHOPS.map(([merchant, name]) => ({ merchant, name })), stores: [{ store_id: 'ESSAI-1', merchant: 'forno-essai', name: 'Forno Essai', prep_minutes: 20, status: 'active', last_ts: at(2), last_err: '', marketplace: 0, closing_until: null, menu_status: 'SUCCESS', menu_ts: at(9), menu_day: '', menu_count: 0, bulk_status: '', bulk_ts: 0, api_err: '', api_err_ts: 0 }] } }),
    'POST /api/admin/operators': write((d) => { w.people = [{ id: 'op1', label: 'Zoé Essai', created_ts: 1 }, { id: 'op2', label: 'Ali Essai', created_ts: 1 }, { id: 'op3', label: d.label, created_ts: w.now }]; return { id: 'op3' }; }),
  };
  return w;
}
async function open(t, locale, viewport) {
  const w = world(), { page, ctx } = await realPage(h, locale, viewport, w.routes); t.defer(() => ctx.close()); t.watch(page);
  const go = async (route) => { await page.evaluate((r) => { location.hash = r; }, route); await page.waitForFunction((r) => document.body.dataset.workspace === r && document.querySelector('#op-desk .dk-verdict')?.textContent.trim(), { timeout: 8000 }, route.split('/')[0]); };
  await page.goto(h.base + '/kiwi-admin.html?lang=' + locale + '#support', { waitUntil: 'load' });
  w.now = await page.evaluate(() => Date.now()); w.build();
  await page.waitForFunction(() => window.KiwiDesk?.world().data, { timeout: 8000 }); await page.evaluate(() => Promise.all([window.KiwiDesk.refresh(), window.KiwiDesk.read(true)]));
  return { w, page, go, say: (s) => page.$eval(s, (e) => e.textContent.replace(/\s+/g, ' ').trim()), press: (s) => page.$eval(s, (e) => e.click()),
    until: (fn, ...args) => page.waitForFunction(fn, { timeout: 6000 }, ...args) };
}

try {
  for (const locale of forLocales(['fr', 'en', 'ar'])) for (const viewport of ['desktop', 'tablet', 'phone']) await h.S.run(`${locale} · ${viewport} · les neuf pages`, async (t) => {
    const { page, go } = await open(t, locale, viewport);
    for (const route of PAGES) {
      t.step(route); await go(route); await page.waitForFunction(() => document.querySelector('#op-desk :is(.dk-row,.dk-issue,.dk-matrix,.dk-visits,.dk-empty)'), { timeout: 8000 });
      if (shots) await page.screenshot({ path: `${shots}/${route}-${viewport}-${locale}.png` });
      const key = `console-desk-${route}-${locale}-${viewport}`; await verify({ ...h, baseline: { ...h.baseline, [key]: {} } }, t, { page, region: '#op-desk' }, key, locale);
      assert.deepEqual(await page.evaluate(() => [...window.KiwiDesk.untranslated(), ...window.KiwiOperatorWorkspace.untranslated()]), [], route + ' : tout est traduit');
    }
  });

  for (const viewport of ['desktop', 'phone']) await h.S.run('support · ' + viewport, async (t) => {
    const { w, page, say, press, until } = await open(t, 'fr', viewport);
    assert.equal(await say('.dk-verdict'), '2 demandes ouvertes, dont 1 urgente');
    assert.match(await say('.dk-row'), /Café Essai/, 'l’urgence passe devant');
    if (viewport === 'phone') { await page.click('.dk-row'); await until(() => document.querySelector('#op-desk').classList.contains('dk-opened')); }
    t.step('ce que Santé voit dans cette boutique est dit dans la demande'); assert.match(await say('.dk-seen'), /Vu par Kiwi dans cette boutique.*Ventes bloquées sur une caisse/);
    if (viewport === 'phone') assert.ok(await page.$eval('.dk-say', (e) => e.getBoundingClientRect().top < 360), 'le message se lit sans défiler');
    t.step('refus : le texte reste'); w.refuse = { status: 503, error: 'storage-unavailable' };
    await page.type('.dk-compose [name=body]', 'Vérifiez le rouleau.'); await press('.dk-compose [type=submit]');
    await until(() => document.querySelector('.dk-toast')?.textContent.trim()); assert.equal(await page.$eval('.dk-compose [name=body]', (e) => e.value), 'Vérifiez le rouleau.'); assert.equal(w.tickets[0].messages.length, 1);
    t.step('une relecture pendant la frappe ne touche ni le texte ni le curseur'); await page.focus('.dk-compose [name=body]'); await page.evaluate(() => window.KiwiDesk.read(true));
    assert.ok(await page.evaluate(() => document.activeElement.name === 'body' && document.activeElement.value === 'Vérifiez le rouleau.'));
    t.step('envoi'); w.refuse = null; await press('.dk-compose [type=submit]'); await until(() => document.querySelector('.dk-toast')?.textContent.includes('Réponse envoyée'));
    const sent = w.sent.filter((x) => x.action === 'reply'); assert.equal(sent.length, 2); assert.equal(sent[1].body, 'Vérifiez le rouleau.'); assert.equal(sent[1].id, '101');
    if (viewport === 'desktop') assert.match(await say('.dk-title h3'), /Boutique Essai/, 'la demande suivante s’ouvre');
    t.step('urgence sans alerte : dite en haut et dans le titre de l’onglet'); w.silent = 1; await page.evaluate(() => window.dispatchEvent(new Event('kiwi:support-changed')));
    await until(() => document.title.startsWith('(1) ')); if (viewport === 'desktop') assert.match(await say('.dk-head p'), /1 urgente dont l’e-mail d’alerte n’est pas parti/);
    t.step('du sujet ouvert à Santé : le titre et les filtres sont là'); await page.evaluate(() => { location.hash = 'support/102'; }); await until(() => document.querySelector('.dk-title')); await page.evaluate(() => { location.hash = 'health'; });
    await until(() => document.querySelector('.dk-issue')); assert.ok(await page.$$eval('.dk-head, .dk-filters', (l) => l.length === 2 && l.every((e) => e.getClientRects().length)));
  });

  await h.S.run('démos, annuaire · une décision s’annule', async (t) => {
    const { w, page, go, press, until } = await open(t, 'fr', 'desktop');
    await go('demos'); await until(() => document.querySelector('[data-dk=move][data-value=scheduled]'));
    assert.match(await page.$eval('.dk-reach a[href^="https://wa.me/"]', (a) => a.href), /wa\.me\/212612345678\?text=Bonjour%20Salma/);
    t.step('les issues rares restent rangées, et le rangement ouvert survit à une relecture'); assert.ok(!(await page.$eval('.dk-more', (d) => d.open))); await page.click('.dk-more summary'); await page.evaluate(() => window.KiwiDesk.read(true)); assert.ok(await page.$eval('.dk-more', (d) => d.open && d.querySelector('[data-value=spam]').getClientRects().length > 0));
    await press('[data-dk=move][data-value=scheduled]'); await until(() => document.querySelector('.dk-verdict').textContent === 'Tous les commerçants ont été rappelés'); assert.equal(w.demos[0].status, 'scheduled');
    await press('.dk-toast button'); await until(() => document.querySelector('.dk-row')); assert.equal(w.demos[0].status, 'new', 'Annuler remet la demande à rappeler');
    t.step('annuaire : deux appuis pour retirer'); await go('directory'); await press('.dk-filters [data-value=approved]'); await until(() => document.querySelector('.dk-row') && [...document.querySelectorAll('.dk-detail button')].some((b) => b.textContent.trim() === 'Retirer'));
    const remove = () => page.evaluate(() => [...document.querySelectorAll('.dk-detail button')].find((b) => /^Retirer/.test(b.textContent.trim())).click());
    await remove(); await until(() => [...document.querySelectorAll('.dk-detail button')].some((b) => b.textContent.includes('Retirer de l’annuaire ?'))); assert.equal(w.listings[0].status, 'approved', 'un seul appui ne retire rien');
    await remove(); await until(() => document.querySelector('.dk-toast')?.textContent.includes('retirée')); assert.equal(w.listings[0].status, 'removed');
    await press('.dk-toast button'); await until(() => document.querySelector('.dk-row')); assert.equal(w.listings[0].status, 'approved');
  });

  await h.S.run('santé, équipe · rien d’inventé, rien de perdu', async (t) => {
    const { w, page, go, press, until, say } = await open(t, 'fr', 'desktop');
    await go('health'); assert.match(await say('[data-key=h-blocked]'), /1.*125 MAD refusés par le serveur.*Café Essai/);
    assert.match(await say('[data-key=h-jobs]'), /Cette source ne répond pas/); assert.doesNotMatch(await say('[data-key=h-jobs]'), /\d+ (?:ticket|\/)/, 'une source muette n’est pas un zéro');
    t.step('la relève dit l’urgent, ce qui attend un responsable et ce que le réseau signale'); await go('operators'); assert.equal(await say('.dk-verdict'), '2 demandes à attribuer'); await press('[data-dk=relay]'); await until(() => document.querySelector('.dk-relay'));
    assert.match(await say('.dk-relay'), /Demandes urgentes \(1\) - Café Essai : Le ticket ne sort plus \(SUP-101, sans responsable.*À attribuer \(1\) - Boutique Essai.*Sur le réseau \(1\) - Ventes bloquées sur une caisse : 1 \(Café Essai\)/); await press('[data-dk=unrelay]');
    t.step('un code trop court ou refusé reste dans le champ'); await press('[data-dk=adding]'); await until(() => document.querySelector('[data-dk-form=add]'));
    const value = ['essai', Date.now().toString(36), Math.random().toString(36).slice(2, 8)].join('-'), code = secret('code opérateur essai', value);
    await page.type('[data-dk-form=add] [name=label]', 'Nora Essai'); await fillSecret(page, '[data-dk-form=add] [name=code]', code);
    w.refuse = { status: 503, error: 'storage-unavailable' }; await press('[data-dk-form=add] [type=submit]'); await until(() => document.querySelector('[data-dk-form=add] .dk-error').textContent.trim());
    assert.ok(await page.$eval('[data-dk-form=add] [name=code]', (e, v) => e.value === v, value)); w.refuse = null; await press('[data-dk-form=add] [type=submit]');
    await until(() => [...document.querySelectorAll('.dk-row')].some((r) => r.textContent.includes('Nora Essai'))); assert.ok(!(await page.$('[data-dk-form=add]')));
  });

  await h.S.run('les anciennes adresses mènent aux pages', async (t) => {
    const { page } = await open(t, 'fr', 'desktop');
    for (const [old, route] of [['kiwi-health.html', 'health'], ['kiwi-admin-followups.html', 'followups']]) {
      await page.goto(`${h.base}/${old}?lang=en`, { waitUntil: 'load' }); for (let i = 0; i < 40 && !page.url().includes('#' + route); i++) await new Promise((r) => setTimeout(r, 100));
      assert.ok(page.url().endsWith('/kiwi-admin.html?lang=en#' + route), page.url());
    }
  });
} finally { await h.close(); await h.S.finish(); }
