#!/usr/bin/env node
/* Trois choses que Kiwi taisait, ou disait de travers (liste du 28 décembre 2026).
 *
 *   node tools/till-notices-browser-test.mjs
 *
 *  1 · pressing : une commande annulée réclamait encore son solde et proposait de s'annuler ;
 *  2 · crédit : un responsable connecté accorde sans taper son code, et rien ne disait que le plafond était dépassé ;
 *  3 · facture depuis une vente : une TVA jamais réglée partait à 0 % sans un mot.
 * Vrais écrans, vrai serveur d'essai, commerces inventés. */
import assert from 'node:assert/strict';
import { openShop, sleep } from './shop-world.mjs';

const PIC = process.env.PICS, now = Date.now(), iso = (h) => new Date(now - h * 3600e3).toISOString();
const flat = (s) => String(s || '').replace(/\s+/g, ' ');
const open = async (d) => { await d.hit('^Ouvrir la caisse$'); await d.keys('500'); await d.hit('^Ouvrir la caisse$', { sel: '[data-w=commit]' }); await sleep(900); };
const [pressing, boutique] = await Promise.all([openShop({ type: 'pressing', name: 'annulee' }), openShop({ type: 'boutique', name: 'plafond' })]);
let bad = 0;
try {
  const order = (id, extra) => ({ id, displayNo: id, clientId: 'c1', lines: [{ itemId: 'chemise', services: ['repassage'], qty: 1, unitPrice: 26, unitPriceCents: 2600 }], pieces: [{ pid: id + '-1', itemId: 'chemise', label: 'Chemise', svcs: ['repassage'], status: 'recu' }],
    droppedAt: iso(5), readyAt: iso(-20), updatedAt: now - 3600e3, rack: null, pay: { mode: 'pickup', paid: 0 }, ...extra });
  pressing.doc('pressing-orders', { customers: [{ id: 'c1', name: 'Salma Test', phone: '' }], seq: 12, cancellations: [{ id: '0011', cancelledAt: iso(1), cancelledBy: { id: 'st_manager', name: 'Karim Test', role: 'manager' } }],
    orders: [order('0010', {}), order('0011', { cancelledAt: iso(1), cancelledBy: { id: 'st_manager', name: 'Karim Test', role: 'manager' } })] });
  await pressing.S.run('pressing · une commande annulée ne réclame plus rien', async (t) => {
    const d = await pressing.till(t, 'tablet'); await open(d).catch(() => {});
    const sheet = async (tab, no) => {
      await d.page.evaluate(() => document.querySelector('[data-px-view="commandes"], [data-px-view="atelier"], [data-px-view="suivi"]')?.click()); await sleep(500);
      await d.page.evaluate((k) => document.querySelector(`[data-px-board-filter="${k}"]`).click(), tab); await sleep(400);
      await d.page.evaluate((n) => [...document.querySelectorAll('[data-px-order]')].find((e) => e.dataset.pxOrder === n || e.textContent.includes(n)).click(), no); await sleep(500);
      const words = flat(await d.page.evaluate(() => document.querySelector('#px-detail-veil.is-open').innerText));
      if (PIC) await d.page.screenshot({ path: `${PIC}/px-${no}.png` });
      await d.page.evaluate(() => document.querySelector('#px-detail-veil [data-px-close]').click()); await sleep(300);
      return words;
    };
    const live = await sheet('todo', '0010'), gone = await sheet('history', '0011');
    assert.match(live, /Solde · \d+ MAD/, 'une commande en cours garde son solde'); assert.match(live, /Annuler/);
    assert.doesNotMatch(gone, /Solde|Au retrait|Annuler(?!e)|Étiquettes|Reçu Trait/, 'annulée : rien à encaisser ni à annuler : ' + gone);
    assert.match(gone, /annulée .*Karim Test/, 'et elle dit par qui : ' + gone);
  });

  await boutique.S.run('crédit · un responsable connecté dépasse le plafond, la caisse le dit', async (t) => {
    boutique.db.prepare('INSERT INTO credit_accounts (merchant, source, customer_key, limit_cents, updated_ts) VALUES (?,?,?,?,?)').run(boutique.merchant, 'carnet', 'k-1', 10000, now);
    const d = await boutique.till(t, 'tablet'); await open(d);
    const url = '/assets/credit-book/' + (await d.page.evaluate(() => fetch('/assets/pos-boutique/checkout.js').then((r) => r.text()))).match(/till-credit\.js\?v=\d+/)[0];
    const out = await d.page.evaluate(async (u, m) => { const C = await import(u), said = []; const r = await C.creditGate({ merchant: m, source: 'carnet', customer: 'k-1', name: 'Salma Test', amountCents: 15000, toast: (a, b) => said.push(a + ' | ' + b) }); return { r, said }; }, url, boutique.merchant);
    assert.equal(out.r.ok, true, JSON.stringify(out)); assert.equal(out.said.length, 1);
    assert.match(flat(out.said[0]), /^Plafond de crédit dépassé \| Salma Test doit maintenant 150 MAD, pour un plafond de 100 MAD\. Accordé par Nadia Test\.$/);
  });

  await boutique.S.run('facture depuis une vente · la TVA jamais réglée est dite avant de numéroter', async (t) => {
    const d = await boutique.dashboard(t, 'phone', { nav: 'accueil' });
    const ask = async () => { await d.page.evaluate((ts) => { window.KiwiInvoice.makeSaleInvoice({ serverSaleId: 'v-1', amount: 120, ref: '#1', ts }, 'preview'); }, now); assert.ok(await d.until(() => !!document.querySelector('[data-inv-cust-name]'), null, 6000)); await sleep(300); };
    await ask();
    assert.match(flat(await d.text('[data-inv-novat]')), /TVA à 0 % : la vôtre n’est pas réglée\. Si vous êtes assujetti, réglez-la d’abord dans Paramètres, Ticket de caisse\./);
    if (PIC) await d.page.screenshot({ path: `${PIC}/novat.png` });
    await d.page.evaluate(() => { document.querySelector('[data-inv-cust-name]').closest('.modal-veil').remove(); const own = window.KiwiReceipt.config; window.KiwiReceipt.config = (v) => { const c = own(v); return { ...c, vat: { ...c.vat, mode: 'rate', rate: 20 } }; }; });
    await ask();
    assert.equal(await d.page.evaluate(() => !!document.querySelector('[data-inv-novat]')), false, 'une TVA réglée ne reçoit pas d’avertissement');
  });
} finally { bad += await pressing.S.finish({ exit: false }) || 0; await pressing.stop(); bad += await boutique.S.finish({ exit: false }) || 0; await boutique.stop(); process.exit(bad ? 1 : 0); }
