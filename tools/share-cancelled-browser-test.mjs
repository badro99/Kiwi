#!/usr/bin/env node
/* Une addition partagée au téléphone, une part annulée à la caisse, puis réglée de nouveau : les deux
 * écrans se suivent, sans que personne ne recharge ni ne rouvre la table.
 *
 *   node tools/share-cancelled-browser-test.mjs
 *
 * Joué à la main le 25 décembre 2026 (table 2, 140,50 MAD, deux parts de 70,25) :
 *   · la note ouverte à la caisse demandait encore 70,25 après l'annulation, au lieu de 140,50 ;
 *   · le téléphone gardait « 1 / 2 réglées » pour toujours ;
 *   · la part réglée de nouveau dans la minute sortait du journal de la caisse avec l'annulée ;
 *   · le téléphone arrondissait 140,50 à 141, et la vente s'appelait « 1 · Part 1 » à la caisse.
 * Les calculs, cas par cas : share-cancelled-elsewhere-test.mjs. */
import assert from 'node:assert/strict';
import { openShop, sleep } from './shop-world.mjs';
import { waiterOrder } from './service-night/devices.mjs';

const shop = await openShop({ type: 'restaurant', name: 'part-annulee' });
const flat = (t) => String(t || '').replace(/[\s\u00a0\u202f]+/g, ' ').trim();

try {
  await shop.S.run('partage au téléphone · une part annulée à la caisse se règle de nouveau, les deux écrans suivent', async (t) => {
    const till = await shop.till(null, 'tablet', { printer: true }); t.watch(till.page);
    await till.hit('^Ouvrir la caisse$'); await till.keys('500'); await till.hit('.', { sel: '[data-w=commit]' });
    await till.until(() => !document.querySelector('k-cash-count')); await sleep(900);

    const cookie = await shop.night.cookies.waiter(shop.night.waiters[0].id), at = cookie.indexOf('=');
    const phone = await shop.device(t, 'phone', 'fr', [{ name: cookie.slice(0, at), value: cookie.slice(at + 1) }],
      { kiwiEmployeeMerchant: shop.merchant, ['kiwi-employee-language:' + shop.merchant]: 'fr' });
    // coverage: surface=employee locale=fr viewport=phone
    await phone.page.goto(shop.base + '/kiwi-serveur.html', { waitUntil: 'load' });
    await phone.page.waitForSelector('.table-card[data-table]', { visible: true, timeout: 20000 });
    await waiterOrder(phone.page, 2, ['p_kefta', 'p_tajine']); await sleep(1200);

    /* ce qu'un écran montre, attendu sans y toucher */
    const waits = async (d, sel, re, what) => { const t0 = Date.now(); let s = ''; while (Date.now() - t0 < 20000) { s = flat(await d.text(sel)); if (re.test(s)) return s; await sleep(200); } assert.fail(`${what} : « ${s.slice(-220)} », attendu ${re}`); };
    const bill = async () => flat(await till.page.evaluate(() => { const out = []; const walk = (r) => r.querySelectorAll('*').forEach((e) => { if (e.shadowRoot) walk(e.shadowRoot); if (e.matches('button,k-button') && e.offsetWidth && /Encaisser/.test(e.innerText || '')) out.push(e.innerText); }); walk(document); return out.join(' | '); }));
    const asks = async (amount, what) => { const t0 = Date.now(); let s = ''; while (Date.now() - t0 < 20000) { s = await bill(); if (s.includes('Encaisser ' + amount)) return; await sleep(200); } assert.fail(`${what} : la caisse demande « ${s} », attendu ${amount}`); };

    await till.hit('^Salle'); await sleep(500); await till.hit('.', { sel: '[data-table="2"]' });
    await asks('140,50', 'la note de la table 2');

    if (!(await phone.see('#screen-table.is-active'))) await phone.hit('.', { sel: '.table-card[data-table="2"]' });
    const screen = await waits(phone, '#screen-table.is-active', /140,50 MAD/, 'le téléphone au centime');
    assert.match(screen, /^.{0,20}Table 2/, 'le téléphone dit « Table 2 »'); assert.doesNotMatch(screen, /141 MAD/);
    await phone.hit('^Encaisser'); await sleep(900); await phone.hit("^Partager l'addition"); await sleep(900);
    await phone.hit('^2$', { sel: '.is-open button' }); await phone.hit('^Lancer le partage'); await sleep(900);
    const payShare = async () => {
      await phone.hit('^Cash$'); await sleep(700); await phone.hit('^Confirmer$'); await sleep(1500);
      await phone.hit('^Fermer$', { sel: '.modal-foot a, .is-open button', wait: 3000 }).catch(() => {}); await sleep(500);
    };
    await payShare();
    await asks('70,25', 'une part prise au téléphone, la note déjà ouverte à la caisse');

    await till.hit('^Plus$'); await sleep(700); await till.hit('^Annuler une vente$'); await sleep(1200);
    await till.hit('^Table 2 #\\S+ · part 1', { sel: '.kx-rp-row' }); await sleep(900);
    await till.hit('^Annuler la vente$'); await sleep(900);
    await till.hit('^Annuler définitivement$');
    await waits(phone, '.is-open', /0 \/ 2 réglées/, 'le téléphone rouvre la part');
    await asks('140,50', 'la note, la part annulée');

    await payShare(); await waits(phone, '.is-open', /1 \/ 2 réglées/, 'la part réglée de nouveau');
    await payShare();
    const books = shop.sql("SELECT amount_cents c, void_ts IS NOT NULL v, label l FROM sales ORDER BY ts");
    assert.deepEqual(books.map((s) => [s.c, s.v]), [[7025, 1], [7025, 0], [7025, 0]], 'aux livres : une part annulée, deux valides');
    assert.ok(books.every((s) => /^Table 2 #\S+ · part [12]$/.test(s.l)), 'chaque vente dit sa table : ' + books.map((s) => s.l).join(' | '));
    assert.equal(shop.sql("SELECT status FROM table_sessions WHERE table_no = '2' ORDER BY opened_ts DESC LIMIT 1")[0].status, 'closed', 'la table est fermée');
    const counted = await till.until(() => { const l = journal.filter((e) => /^Table 2 /.test(e.label || '') && !e.voided); return l.length === 2 && Math.round(l.reduce((s, e) => s + e.amount, 0) * 100); }, null, 40000);
    assert.equal(counted, 14050, 'le journal de la caisse compte les deux parts valides, 140,50 MAD');
    assert.deepEqual([till.errors, phone.errors], [[], []], 'aucune erreur de page');
  });
} finally { await shop.stop(); }
shop.S.finish();
