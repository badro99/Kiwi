#!/usr/bin/env node
/* « Le livreur m'a payé », sur la commande elle-même.
 *
 *   node tools/courier-paid-browser-test.mjs
 *
 * 28 décembre 2026, joué : un commerce qui livre avec son propre livreur n'avait, sur la page Livraisons, aucun moyen de
 * dire que l'argent était revenu ; la commande se confirmait seule au quinzième jour. L'encaissement existait, mais dans
 * une autre page (Acomptes). Ici : la commande confirmée, l'argent rapporté le soir en deux fois, le tiroir et le jour. */
import assert from 'node:assert/strict';
import { openShop, sleep } from './shop-world.mjs';

const PIC = process.env.PICS;
for (const type of ['boutique', 'maison']) {
  const shop = await openShop({ type, name: 'livreur-' + type }), { db, merchant } = shop, now = Date.now(), id = 'dlv-played-1';
  /* Une vente partie en livraison hier : 0 MAD entré, 320 à recevoir (sale.js · settlementKind 'receivable'). */
  db.prepare("INSERT INTO sales (id, merchant, amount, amount_cents, method, label, ref, ts, lines, channel, payment_parts) VALUES (?,?,0,0,'delivery','Livraison','LIV-7',?,?,'delivery',?)").run(id, merchant, now - 86400e3, JSON.stringify([{ n: 'Article livré', q: 2, t: 320 }]), JSON.stringify([{ method: 'delivery', amountCents: 32000 }]));
  db.prepare("INSERT INTO sale_receipts (merchant, sale_id, gross_ticket_cents, created_ts) VALUES (?,?,32000,?)").run(merchant, id, now - 86400e3);
  await shop.S.run(`${type} · le livreur rapporte l'argent le soir`, async (t) => {
    const d = await shop.till(t, 'tablet');
    await d.hit('^Ouvrir la caisse$'); await d.keys('500'); await d.hit('^Ouvrir la caisse$', { sel: '[data-w=commit]' }); await sleep(700);
    await d.hit('^Plus$'); await d.hit('^Livraisons');
    assert.ok(await d.until(() => !!document.querySelector('[data-bqd-paid]'), null, 12000), 'le bouton est sur la commande');
    if (PIC) await d.page.screenshot({ path: `${PIC}/liv-${type}.png` });
    await d.tap('[data-bqd-paid]'); await sleep(300);
    assert.equal(await d.page.evaluate(() => document.querySelector('.bqd-row .kdc-form input').value), '320', 'ce qui reste dû est déjà écrit');
    if (PIC) await d.page.screenshot({ path: `${PIC}/liv-form-${type}.png` });
    await d.page.evaluate(() => window.dispatchEvent(new Event('focus'))); await sleep(500);
    await d.write('.bqd-row .kdc-form input', '200'); await d.tap('.bqd-row .kdc-ok');
    assert.ok(await d.until(() => /120,00 MAD|120 MAD/.test(document.querySelector('.bqd-row .bqd-amt')?.innerText || ''), null, 12000), 'il reste 120');
    await d.tap('[data-bqd-paid]'); await sleep(300); await d.tap('.bqd-row .kdc-ok');
    assert.ok(await d.until(() => !document.querySelector('[data-bqd-paid]'), null, 12000), 'la commande est soldée');
    const got = db.prepare('SELECT amount_cents c FROM delivery_collections WHERE merchant = ? AND sale_id = ? ORDER BY ts').all(merchant, id).map((r) => r.c);
    assert.deepEqual(got.sort((a, b) => a - b), [12000, 20000]);
    assert.deepEqual(shop.sql('SELECT method, SUM(amount_cents) c FROM sales WHERE merchant = ? AND id <> ? GROUP BY method', merchant, id).map((r) => [r.method, r.c]), [['cash', 32000]], 'espèces, une fois, aujourd’hui');
    if (PIC) await d.page.screenshot({ path: `${PIC}/liv-done-${type}.png` });
    /* La clôture attend le fond plus ce que le livreur a laissé. */
    await sleep(3500); await d.hit('^Plus$'); 
    await d.until(() => { let hit = null; (function walk(r) { for (const e of r.querySelectorAll('*')) { if (e.matches('[data-id^="act:"]') && /Fin de service|Clôtur/.test(e.textContent)) hit = e; if (e.shadowRoot) walk(e.shadowRoot); } })(document); if (hit) hit.scrollIntoView({ block: 'center' }); return !!hit; });
    await d.hit('Fin de service|Clôtur', { sel: '[data-id^="act:"]' });
    if (type === 'maison') { assert.ok(await d.until(() => /Attendu en caisse/.test(document.body.innerText), null, 12000)); assert.match((await d.page.evaluate(() => document.querySelector('.cloture-veil.is-open').innerText)).replace(/\s+/g, ' '), /Espèces des livraisons \+ 320 MAD .*Attendu en caisse 820 MAD/); }
    else { assert.ok(await d.until(() => document.querySelector('k-sheet[open] k-cash-count')?.count, null, 12000)); assert.deepEqual(await d.page.evaluate(() => { const c = document.querySelector('k-cash-count').count; return [c.opening, c.cashSales, c.cashDeliveries]; }), [500, 0, 320]); }
    if (PIC) await d.page.screenshot({ path: `${PIC}/liv-close-${type}.png` });
    assert.deepEqual(d.errors, []);
  });
  await shop.stop();
  const code = await shop.S.finish({ exit: false }); if (code) process.exitCode = code;
}
process.exit(process.exitCode || 0);
