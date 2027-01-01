#!/usr/bin/env node
/* Kiwi · client-gifts-browser-test · ce que la maison prend gratuitement se voit à sa vraie valeur.
 *
 * TALIBI's MARKET (1er janv. 2027) passe les courses de la famille sur le client « Dar », à 100 %.
 *   · une vraie caisse vend 2 huiles offertes à Dar : 0 au tiroir, rien en « Dépensé » ;
 *   · la page Clients dit « Offert 43 MAD » à côté, la fiche dit le mois et le coût d'achat ;
 *   · le nouveau tableau de bord dit la même chose ;
 *   · l'application déjà installée (ses propres écrans, son carnet déjà lu) le voit aussi.
 *   node tools/client-gifts-browser-test.mjs      (SHOT=dossier pour les images ; OLD=<commit> des écrans installés)
 */
import { execFileSync } from 'node:child_process';
import { openShop, sleep } from './shop-world.mjs';

const SHOT = process.env.SHOT || '', OLD = process.env.OLD || '';
let n = 0, bad = 0;
const ok = (cond, msg, detail) => { if (cond) { n++; console.log('  ✓ ' + msg); return; } bad++; console.log('  ✗ ' + msg + (detail === undefined ? '' : ' · ' + JSON.stringify(detail))); };
const flat = (s) => String(s || '').split(/\s+/).join(' ');
const shop = await openShop({ type: 'epicerie', plan: 'ultra', name: 'gifts' });
try {
  const t = await shop.till(null, 'tablet', { who: 'owner', printer: true });
  const shot = (x, p = t.page) => (SHOT ? p.screenshot({ path: SHOT + '/gift-' + x + '.png' }) : null);
  await t.hit('^Ouvrir la caisse$'); await t.keys('200'); await t.hit('.', { sel: '[data-w=commit]' }); await sleep(1500);
  await t.page.evaluate(() => {
    const C = window.KiwiBoutiqueCatalog;
    C.batch(() => { const epi = C.addCategory('Épicerie'), add = (o) => { const p = C.addProduct({ kind: 'tu', categoryId: epi.id, ...o }); C.ensureVariant({ productId: p.id, colorId: 'unique', size: 'TU', stock: 12 }); };
      add({ name: 'Huile de table 1 L', priceMAD: 21.5, cost: 18 }); add({ name: 'Sucre 1 kg', priceMAD: 7 }); });
  });
  await sleep(2500);
  const sell = async (names, client, free) => {
    for (const name of names) { await t.hit(name, { sel: '[data-bq-item]' }); await sleep(500); }
    await t.tap('[data-bq-tk-act=client]'); await sleep(500);
    if (client) { await t.hit('.', { sel: '#bq-cl-new' }); await sleep(400); await t.page.click('#bq-cl-name'); await t.type(client); await t.hit('.', { sel: '#bq-cl-create' }); } else await t.hit('Dar', { sel: '#bq-clientm button, .bq-cl-row, [data-bq-client]' });
    await sleep(900); await shot('1-ticket' + free);
    if (free) { await t.hit('^Remise$'); await sleep(600); await shot('2-remise'); await t.hit('^(Offert|−?100 ?%)$'); await sleep(900); await shot('3-offert'); }
    return sleep(300);
  };
  await sell(['Huile de table', 'Huile de table'], 'Dar', true);
  await t.hit('^Encaisser', { sel: 'button' }); await sleep(3500); await shot('4-done');
  const sale = shop.sql('SELECT id, merchant, amount_cents AS a, gross_amount_cents AS g, discount_amount_cents AS d, lines FROM sales')[0] || {}, line = JSON.parse(sale.lines || '[]')[0] || {};
  ok(sale.a === 0 && sale.g === 4300 && sale.d === 4300 && line.q === 2 && line.of === 21.5, 'the till takes 0 and the sale keeps its 43 MAD', sale);

  const clients = async (view, o = {}) => { const d = await shop.dashboard(null, view, o); await d.until(() => !!(window.Kiwi && window.Kiwi.handlers['clients-directory'] && window.KiwiClients && window.KiwiClients.count())); await d.page.evaluate(() => document.querySelector('.sidebar a[data-action="clients-directory"]').click()); return d; };
  const gifts = (p) => p.evaluate(async () => (await fetch('/api/clients?gifts=1&merchant=' + encodeURIComponent(window.KiwiClients.bookId()))).json());
  const row = (p) => p.evaluate(() => [...document.querySelectorAll('[data-cd-id]')].map((r) => r.innerText.replace(/\s+/g, ' ')).find((x) => /Dar/.test(x)) || '');
  const open = (p) => p.evaluate(() => [...document.querySelectorAll('[data-cd-id]')].find((r) => /Dar/.test(r.innerText)).click());
  const card = (p) => p.evaluate(() => { const m = [...document.querySelectorAll('.kiwi-modal')].pop(); return m ? m.innerText.replace(/\s+/g, ' ') : ''; });
  const views = [
    async () => { const d = await clients( 'desktop'); await sleep(2500);
      const g = Object.values((await gifts(d.page)).gifts)[0] || {}; ok(g.total === 4300 && g.month === 4300 && Object.values(g.items)[0] === 2, 'the server answers 43 MAD, this month, 2 bottles', g);
      const r = await row(d.page); await shot('5-list', d.page); ok(/0 MAD Offert 43 MAD/.test(r), 'the list says what was given beside what was paid', r);
      await open(d.page); await sleep(900); const c = await card(d.page); await shot('6-card', d.page);
      ok(/Offert ce mois-ci 43 MAD/.test(c) && /Coût d’achat de ce mois-ci 36 MAD/.test(c) && !/depuis le début/.test(c), 'the card says the month and what it cost the shop', c);
      ok(/Offert ?2× Huile de table 1 L ?Ticket [^ ]+ ?43 MAD/.test(c), 'the ticket says Offert and its value', c); },
    async () => { const d = await clients( 'phone'); await sleep(2500); await shot('7-phone', d.page); const r = await row(d.page); ok(/Offert 43 MAD/.test(r), 'the phone list too', r);
      await open(d.page); await sleep(900); await shot('8-phone-card', d.page); ok(/Offert ce mois-ci 43 MAD/.test(await card(d.page)), 'and its card'); },
    async () => { const d = await clients( 'desktop', { storage: { kiwiSky: '1' } }); await sleep(3500); const text = () => d.page.evaluate(() => document.body.innerText.replace(/\s+/g, ' '));
      await shot('9-sky', d.page); ok(/Offert 43 MAD/.test(await text()), 'the new dashboard says it in its list'); await d.hit('Dar', { sel: '.lv-row, .lv-tr, .lv-tr0, .lv-w [role=button], .lv-w button' }); await sleep(1300); await shot('10-sky-card', d.page);
      const c = await text(); ok(/Offert ce mois-ci 43 MAD/.test(c) && /Coût d’achat de ce mois-ci 36 MAD/.test(c), 'and in the card', c.slice(-900)); },
  ];
  await Promise.all(views.map((view) => view().catch((e) => ok(false, e.message))));

  /* L'application installée : ses écrans à elle, un carnet lu AVANT ce changement. */
  if (OLD) {
    const d = await clients( 'phone'), old = (f) => execFileSync('git', ['show', OLD + ':' + f], { encoding: 'utf8', maxBuffer: 1 << 26 });
    await d.page.setRequestInterception(true);
    d.page.on('request', (q) => { const f = new URL(q.url()).pathname.slice(1); if (/^assets\/clients-(store|directory|book)\.js$/.test(f)) q.respond({ status: 200, contentType: 'text/javascript', body: old(f) }); else q.continue(); });
    const before = shop.sql("SELECT MAX(srv_ts) AS m FROM clients")[0].m;
    await d.page.evaluate((m) => { for (const k of Object.keys(localStorage)) { if (/client/i.test(k) && /cur/i.test(k)) localStorage[k] = String(m); const v = localStorage[k]; if (/client/i.test(k) && /Offert/.test(v)) localStorage[k] = v.replace(/Offert[^"]*/g, 'offert').replace(/"amount":43/g, '"amount":0'); } }, Math.min(before, Date.parse('2027-01-01T13:00:00Z')));
    await d.page.reload(); await sleep(6000); await d.page.evaluate(() => window.Kiwi.handlers['clients-directory'](null)); await sleep(1200);
    await shot('11-installed', d.page); await open(d.page); await sleep(900); await shot('12-installed-card', d.page); const c = await card(d.page);
    ok(/Offert · 43 MAD en [a-zéû]+/.test(c) && /43 MAD$|43 MAD /.test(c), 'the installed app shows the ticket, its value and the month', c);
  }
} finally { await shop.stop(); }
console.log(`client-gifts-browser-test: ${n} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
