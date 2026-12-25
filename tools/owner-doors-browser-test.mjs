#!/usr/bin/env node
/* Ce que le patron touche dans son tableau de bord, joué sur les vrais écrans d'un vrai commerce fictif.
 *
 *   node tools/owner-doors-browser-test.mjs
 *
 * Les défauts du 24 décembre 2026 :
 *   · demandé avant le code, le rôle revenait vide et y restait : le patron était refusé par son propre
 *     tableau de bord (paie, commandes fournisseur, export de l'équipe, actions de l'assistant) ;
 *   · « Scanner un menu » ne faisait rien au premier toucher : la page avalait le geste avant que le
 *     module soit chargé ;
 *   · la politique de retour s'enregistrait pour de vrai, mais un garde écrit pour la démo la refusait ;
 *   · « Nouvelle commande » d'un restaurant demandait des références tapées à la main, refusait 2,5 kg, et
 *     la réception créait un article fantôme au lieu de remplir le stock ;
 *   · « Livraisons à venir » répondait « aucune livraison » à tout vrai commerce ;
 *   · un refus (« warning », « error ») s'affichait sans couleur et filait en trois secondes ;
 *   · « Déclarer à la CNSS » ne déposait rien et ne le disait pas ; passer la paie au journal annonçait
 *     « bulletins calculés » ; le registre des décisions montrait « create-invoice · op:38b3… ». */
import assert from 'node:assert/strict';
import { openShop, sleep } from './shop-world.mjs';

const [resto, boutique] = await Promise.all([openShop({ type: 'restaurant', name: 'owner-doors' }), openShop({ type: 'boutique', name: 'owner-doors-boutique' })]);
const toasts = (d) => d.page.evaluate(() => [...document.querySelectorAll('.kiwi-toast')].map((t) => `${t.className} · ${t.innerText.replace(/\s+/g, ' ').trim()}`).join(' | '));
const said = (d, re) => d.until((x) => new RegExp(x).test([...document.querySelectorAll('.kiwi-toast')].map((t) => t.innerText.replace(/\s+/g, ' ')).join(' | ')), re.source, 9000);
/* Remplacer ce qu'un champ contient, au clavier. */
const put = async (d, sel, text) => { await d.tap(sel, { after: 60 }); await d.page.evaluate(() => document.activeElement.select()); await d.type(text); };

try {
  await resto.S.run('patron · après le code, sa paie s’ouvre, dit le champ qui manque et calcule', async (t) => {
    const d = await resto.dashboard(t, 'laptop', { nav: 'equipe' });
    const may = await d.until(() => window.KiwiOperations.allowed('payroll', 'prepare-payslips') && window.KiwiOperations.allowed('procurement', 'create-po') && window.KiwiOperations.actor().role);
    assert.equal(may, 'owner', 'le patron est reconnu une fois son code tapé');
    await d.page.evaluate(() => window.KiwiOperationsUI.openPayroll());
    await d.tap('[data-py-team]');
    assert.equal(await d.page.$$eval('[data-py-line]', (all) => all.length), 2, 'l’équipe est reprise');
    const low = await d.page.$$eval('.ops-pay input', (all) => all.filter((e) => e.offsetWidth).map((e) => Math.round(e.getBoundingClientRect().height)).filter((h) => h < 44));
    assert.deepEqual(low, [], 'des champs à la taille d’un doigt');
    await put(d, '[data-py-line]:first-child [data-py-base]', '4500,50');
    await d.tap('[data-py-run]');
    assert.ok(await said(d, /Complétez les champs obligatoires\. Base · MAD · Yassine Test/), 'l’écran nomme le champ et la personne : ' + await toasts(d));
    assert.match(await toasts(d), /\bwarn\b/, 'un refus porte sa couleur');
    assert.equal(await d.page.evaluate(() => document.activeElement.closest('[data-py-line]').querySelector('[data-py-name]').value), 'Yassine Test', 'le curseur y est déjà');
    await d.type('6200');
    await d.tap('[data-py-run]');
    assert.ok(await said(d, /Bulletins calculés/), 'les bulletins sont calculés : ' + await toasts(d));

    await d.page.evaluate(() => window.KiwiOperationsUI.openPayroll('book'));
    await d.tap('[data-py-run-book="export-payroll"]');
    assert.ok(await said(d, /Paie passée au journal/), 'la confirmation nomme ce qui vient d’être fait : ' + await toasts(d));
    assert.match(await d.text('[data-py-act]'), /Kiwi n.envoie rien à la CNSS/, 'l’écran dit que la déclaration se dépose ailleurs');
    await d.page.evaluate(() => window.KiwiOperationsUI.openCommands());
    await d.until(() => document.querySelectorAll('.ops-cm-head').length >= 2);
    const register = await d.page.$$eval('.ops-cm-head', (all) => all.map((e) => e.innerText.replace(/\s+/g, ' ')).join(' | '));
    assert.match(register, /Passage de la paie au journal · PAIE-\d{4}-\d{6}/, 'le registre parle avec des mots : ' + register);
    assert.doesNotMatch(register, /op:|-payroll|-payslips/);
    assert.deepEqual(d.errors, []);
  });

  await resto.S.run('patron · « Scanner un menu » s’ouvre au premier toucher', async (t) => {
    const d = await resto.dashboard(t, 'laptop', { nav: 'menu' });
    await d.tap('[data-action="rmw-menu-scan"]');
    assert.ok(await d.until(() => !!window.KiwiMenuScan && !!document.querySelector('.kiwi-backdrop')), 'la fenêtre du scan est ouverte');
    assert.deepEqual(d.errors, []);
  });

  await resto.S.run('patron · commander 4 kg à 6 MAD, en recevoir 1,5 payé, puis le reste à payer', async (t) => {
    const d = await resto.dashboard(t, 'laptop', { nav: 'stock' });
    const at = new Date(); at.setUTCDate(at.getUTCDate() + 1);
    const tomorrow = at.toISOString().slice(0, 10);
    await d.tap('[data-action="stock-tab"][data-tab="orders"]');
    await d.tap('[data-action="stock-new-order"]');
    await put(d, '[data-or-sup]', 'Ferme Test');
    await d.page.$eval('[data-or-date]', (e, v) => { e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }, tomorrow);
    await put(d, '[data-or-row="i_tomate"] [data-or-qty]', '4');
    await put(d, '[data-or-row="i_tomate"] [data-or-price]', '6');
    await d.tap('[data-or-save]');
    assert.ok(await d.until(() => /Ferme Test/.test(document.querySelector('[data-stock-po]')?.innerText || '')), 'la commande est dans l’onglet, comme celles de la caisse');
    await d.tap('[data-action="stock-tab"][data-tab="overview"]');
    assert.match(await d.text('.st-day'), /Ferme Test/, 'les livraisons à venir la montrent');
    await d.tap('[data-action="stock-tab"][data-tab="orders"]');
    await d.tap('[data-action="stock-po-sent"]');
    await d.tap('[data-action="stock-po-receive"]');
    assert.equal(await d.page.$eval('[data-po-price="0"]', (e) => e.value), '6', 'le prix convenu est proposé, pas l’ancien');
    await put(d, '[data-po-qty="0"]', '1,5');
    await d.tap('.st-or-pay .st-lf-chip', { text: 'Déjà payé' });
    await d.tap('[data-po-go]', { after: 1200 });
    const debts = () => resto.sql("SELECT amount_cents FROM money_ledger WHERE merchant = ? AND kind = 'bill'", resto.merchant).map((r) => r.amount_cents);
    assert.deepEqual(debts(), [], 'déjà payé : rien à devoir');
    await d.tap('[data-action="stock-po-receive"]');
    assert.equal(await d.page.$eval('[data-po-qty="0"]', (e) => e.value), '2,5', 'le reste est proposé');
    await d.tap('[data-po-go]', { after: 1200 });
    assert.ok(await said(d, /15 MAD ajoutés à ce que vous devez à Ferme Test/), 'la dette est annoncée : ' + await toasts(d));
    assert.deepEqual(debts(), [1500], '2,5 kg à 6 MAD, une seule fois');
    const t0 = Date.now(); let moves = [];
    while (moves.length < 2 && Date.now() - t0 < 12000) { moves = resto.sql("SELECT item_id, qty_milli FROM inventory_movements WHERE merchant = ? AND reason = 'receipt' ORDER BY rowid", resto.merchant); await sleep(200); }
    assert.deepEqual(moves.map((m) => `${m.item_id} ${m.qty_milli}`), ['i_tomate 1500', 'i_tomate 2500'], 'le stock de l’article du commerce monte, au gramme près');
    assert.deepEqual(d.errors, []);
  });

  await boutique.S.run('boutique · la politique de retour s’enregistre', async (t) => {
    const d = await boutique.dashboard(t, 'laptop', { nav: 'returns' });
    await put(d, '#ret-window-days', '14');
    await d.tap('[data-action="ret-policy-save"]');
    const t0 = Date.now();
    while (boutique.docOf('policies')?.returnWindowDays !== 14 && Date.now() - t0 < 9000) await sleep(200);
    assert.equal(boutique.docOf('policies')?.returnWindowDays, 14, 'le serveur la garde : ' + await toasts(d));
    assert.doesNotMatch(await toasts(d), /non connectée/);
    assert.deepEqual(d.errors, []);
  });
} finally { await Promise.all([resto.stop(), boutique.stop()]); }
await resto.S.finish({ exit: false }); await boutique.S.finish({ exit: false });
process.exit(process.exitCode || 0);
