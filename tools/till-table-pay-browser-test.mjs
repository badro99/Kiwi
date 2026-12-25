#!/usr/bin/env node
/* « Le bouton Encaisser disparaît parfois » (note vocale d'une cliente, 25 décembre 2026).
 *
 *   node tools/till-table-pay-browser-test.mjs
 *
 * Sur une table, dès qu'un plat n'était pas encore envoyé, « Envoyer en cuisine » prenait la place
 * d'« Encaisser », et rien d'autre ne permettait de payer. Les deux restent maintenant à l'écran.
 * Joué à la souris sur une vraie caisse : le bouton est là à chaque étape, payer envoie d'abord ce
 * qui attend, la vente inscrite est celle de l'écran, et la monnaie se ferme au clic suivant. */
import assert from 'node:assert/strict';
import { openShop, sleep } from './shop-world.mjs';

const shop = await openShop({ type: 'restaurant', name: 'till-table-pay' });
const flat = (t) => String(t || '').replace(/[\u00a0\u202f]/g, ' ');
/* Les boutons du bas de l'addition, tels qu'on les voit. */
const bill = async (d) => (await d.page.evaluate(() => [...document.querySelector('k-bill').shadowRoot.querySelectorAll('.ft button[data-w]')]
  .filter((b) => b.offsetWidth && !b.disabled && b.getAttribute('aria-disabled') !== 'true').map((b) => b.getAttribute('data-w') + ':' + b.innerText.trim()))).map(flat);
try {
  await shop.S.run('table · « Encaisser » ne disparaît plus tant qu’un plat attend', async (t) => {
    const d = await shop.till(t, 'laptop'), P = await shop.printers();
    await d.hit('^Ouvrir la caisse$'); await d.keys('500'); await d.hit('^Ouvrir la caisse$', { sel: '[data-w=commit]' });
    await sleep(1200); await d.hit('^Salle$'); await sleep(400);
    await d.until(() => [...document.querySelectorAll('[data-table]')].some((x) => x.getBoundingClientRect().width > 30), null, 6000);
    const spot = await d.page.evaluate(() => { const e = [...document.querySelectorAll('[data-table]')].find((x) => x.getBoundingClientRect().width > 30); const r = e && e.getBoundingClientRect(); return r && [r.x + r.width / 2, r.y + r.height / 2]; });
    assert.ok(spot, 'une table libre est sur le plan');
    await d.page.mouse.click(...spot); await d.hit('^Ouvrir la table'); await d.hit('^Tajine poulet');
    let seen = await bill(d);
    assert.ok(seen.some((x) => /^send:Envoyer en cuisine/.test(x)), 'le plat attend son envoi : ' + seen);
    assert.ok(seen.some((x) => /^pay:Encaisser 72,50 MAD/.test(x)), '« Encaisser » reste à côté d’« Envoyer » : ' + seen);
    const n = P.all().length;
    await d.hit('^Encaisser 72,50');
    assert.match(flat(await d.page.evaluate(() => document.querySelector('k-pay').shadowRoot.querySelector('.ord').innerText)), /Tajine poulet[^]*72,50 MAD/, 'l’écran de paiement montre la commande');
    await d.hit('^Espèces');
    let kitchen = ''; for (let i = 0; i < 40 && !kitchen; i++) { kitchen = (P.all().slice(n).find((p) => /Tajine/i.test(p.text)) || {}).text || ''; await sleep(200); }
    assert.match(kitchen, /Tajine/i, 'payer envoie d’abord le plat en cuisine');
    await d.hit('^100,00 MAD$'); await d.hit('^Valider en espèces');
    const card = '.kiwi-paid.has-change.is-in';
    assert.ok(await d.until((s) => !!document.querySelector(s), card, 6000), 'la monnaie à rendre s’affiche');
    await sleep(900); await d.page.mouse.move(300, 500, { steps: 4 }); await d.page.mouse.click(700, 20);
    assert.equal(await d.until((s) => !document.querySelector(s), card, 3000), true, 'la souris bouge, puis le clic suivant la ferme');
    let sales = []; for (let i = 0; i < 40 && !sales.length; i++) { sales = shop.sql('SELECT amount_cents FROM sales WHERE merchant = ?', shop.merchant); await sleep(200); }
    assert.deepEqual(sales.map((s) => s.amount_cents), [7250], 'une seule vente, au montant de l’écran');
    assert.deepEqual(d.errors.filter((e) => !/WebSocket/.test(e)), []);
  });
} finally { await shop.stop(); }
process.exitCode = await shop.S.finish({ exit: false });
process.exit();
