#!/usr/bin/env node
/* Kiwi · supermarket-paid-browser-test · avec quoi un supermarché paie (30 décembre 2026).
 *
 *   · « Mouvement de caisse » demande : caisse, coffre, argent du patron, carte,
 *     virement, chèque, ou plus tard ; seule la caisse change l'attendu ;
 *   · à payer plus tard : une facture datée sur le relevé du fournisseur, créé s'il est nouveau ;
 *   · payé hors caisse : le paiement sur le relevé, ou une ligne dans Dépenses ;
 *   · sans réseau la saisie attend sur l'appareil, puis part une seule fois ;
 *   · une boutique (vêtements) garde sa feuille.
 *   · le tableau de bord : délai du fournisseur, facture datée, liste « À payer ».
 *   node tools/supermarket-paid-browser-test.mjs [boutique|dashboard]
 */
import { openShop, sleep } from './shop-world.mjs';

const SHOT = process.env.SHOT || '', type = process.argv[2] === 'boutique' ? 'boutique' : 'epicerie', desk = process.argv[2] === 'dashboard', market = type === 'epicerie';
let n = 0, bad = 0;
const ok = (cond, msg, detail) => { if (cond) { n++; console.log('  ✓ ' + msg); } else { bad++; console.log('  ✗ ' + msg + (detail === undefined ? '' : ' · ' + JSON.stringify(detail))); } };
const flat = (s) => String(s || '').split(/\s+/).join(' ');
const shop = await openShop({ type, plan: 'ultra', name: 'paid' });
const ledger = () => shop.sql("SELECT party_id, direction, kind, method, amount_cents, ref, status, note FROM money_ledger WHERE party_type = 'supplier' ORDER BY created_at, rowid");
try {
  if (desk) {
    /* ── Tableau de bord : le délai, l'échéancier, et payer une échéance ── */
    const d = await shop.dashboard(null, 'desktop', {}), D = d.page; await sleep(800);
    ok(await D.$('[data-nav=fournisseurs]'), 'Fournisseurs has its own line in the menu');
    await D.evaluate(async (m) => { const post = (u, b) => fetch(u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ merchant: m, ...b }) }).then((r) => r.json());
      const s = (await post('/api/suppliers', { action: 'create', id: 'sup-sidi-ali', supplier: { name: 'Sidi Ali Distribution' } })).supplier, day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
      await post('/api/suppliers/entry', { supplierId: s.id, type: 'bill', amountCents: 50000, method: 'other', note: 'Eau', idemKey: 'seed-bill-1', due: day(15) });
      await post('/api/suppliers/entry', { supplierId: s.id, type: 'payment', amountCents: 20000, method: 'transfer', idemKey: 'seed-pay-1' }); }, shop.merchant);
    await D.evaluate(() => { const e = document.querySelector('[data-nav=fournisseurs]'); if (e) e.click(); }); await sleep(3000);
    const dt = async (sel) => flat(await D.evaluate((s) => [...document.querySelectorAll(s)].filter((e) => e.offsetParent !== null).map((e) => e.innerText).join(' | '), sel));
    const click = async (sel) => { await D.evaluate((s) => { const e = document.querySelector(s); if (e) e.scrollIntoView({ block: 'center' }); }, sel); await sleep(200); await D.click(sel); await sleep(900); };
    const menu = async (a) => { await D.evaluate((x) => document.querySelector('[data-action="' + x + '"]').click(), a); await sleep(900); };   // rangé sous « … »
    if (SHOT) await D.screenshot({ path: SHOT + '/paid-6-due.png' });
    ok(/Sidi Ali Distribution/.test(await dt('[data-sp-due]')) && /300/.test(await dt('[data-sp-due]')) && /1[45] jours/.test(await dt('[data-sp-due]')), 'the dashboard lists what is due, what is left of it and in how many days', await dt('[data-sp-due]'));
    await click('[data-sp-due] [data-action="sup-pay"]'); if (SHOT) await D.screenshot({ path: SHOT + '/paid-7-pay.png' });
    ok(await D.$eval('[data-sp-form] [name=amount]', (e) => e.value) === '300', 'Payer proposes what is left of that bill'); await click('[data-sp-form] [data-dismiss]');
    await click('.sp-list [data-action="sup-open"]'); await menu('sup-edit'); await click('[data-sp-sup] [data-sp-terms] [data-k="30"]'); if (SHOT) await D.screenshot({ path: SHOT + '/paid-8-terms.png' });
    await click('[data-sp-sup] [type=submit]'); await sleep(800); ok(shop.sql('SELECT terms_days AS d FROM suppliers')[0].d === 30, 'the supplier is paid in 30 days');
    await menu('sup-bill'); await D.type('[data-sp-form] [name=amount]', '1200'); const def = await D.$eval('[data-sp-form] [name=due]', (e) => Math.round((Date.parse(e.value) - Date.now()) / 86400000));
    ok(def >= 28 && def <= 30, 'a new bill takes the 30 days of the supplier', def); await click('[data-sp-form] [data-sp-terms] [data-k="60"]'); if (SHOT) await D.screenshot({ path: SHOT + '/paid-9-bill.png' });
    await click('[data-sp-form] [type=submit]'); const big = ledger().find((x) => x.amount_cents === 120000); const g2 = big && Math.round((Date.parse(String(big.ref).slice(4)) - Date.now()) / 86400000);
    ok(big && g2 >= 58 && g2 <= 60, 'this one bill can be due later than the others', big);
    ok(/à payer le/.test(await dt('.sp-host, .dash-genpage')) && !/due:/.test(await dt('.sp-host, .dash-genpage')), 'the statement says the date in words'); if (SHOT) await D.screenshot({ path: SHOT + '/paid-10-card.png' });
    ok(!d.errors.length, 'no page error', d.errors);
  } else {
  const t = await shop.till(null, 'tablet', { who: 'owner', printer: true });
  const shot = (x) => (SHOT ? t.page.screenshot({ path: SHOT + '/paid-' + x + '.png' }) : null);
  const S = '#mz-cash-move-sheet', text = async (sel) => flat(await t.page.evaluate((s) => [...document.querySelectorAll(s)].filter((e) => e.offsetParent !== null).map((e) => e.innerText).join(' | '), sel));
  const pad = async (code) => { for (const k of code) {
    const at = await t.until((x) => { for (const p of document.querySelectorAll('k-pin-pad')) { const b = p.shadowRoot && p.shadowRoot.querySelector('[data-key="' + x + '"]'), r = b && b.getBoundingClientRect(); if (r && r.width) return [r.x + r.width / 2, r.y + r.height / 2]; } return null; }, k, 2500).catch(() => null);
    if (!at) return;
    await t.page.mouse.click(at[0], at[1]); await sleep(120); } };
  const open = async () => { await t.page.keyboard.press('Escape'); await sleep(200); await t.page.evaluate(() => document.querySelector('#bq-cash-move').click()); await sleep(700); };
  const amount = (v) => t.page.evaluate((x) => { const i = document.querySelector('#mzcm-amount'); i.value = ''; i.focus(); }, v).then(() => t.page.keyboard.type(String(v)));
  const tap = async (sel) => { await t.page.evaluate((s) => { const e = document.querySelector(s); if (e) e.scrollIntoView({ block: 'center' }); }, S + ' ' + sel); await sleep(250); await t.page.click(S + ' ' + sel); await sleep(250); };
  const save = async () => { await tap('[data-mzcm-confirm]'); await sleep(700); await pad(shop.codes.owner); await sleep(1800); };
  const sent = async () => { for (let i = 0; i < 20; i++) { if (!(await t.page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('kiwi:tillPaid')).some((k) => JSON.parse(localStorage.getItem(k)).length)))) return true; await sleep(400); } return false; };
  const drawer = () => shop.sql("SELECT movement_amount_cents AS a, counterparty_actor_id AS p, movement_category AS c FROM cash_session_events WHERE event_type = 'movement'");
  const now = async () => (await text(S + ' .modal-subtle'));

  await t.hit('^Ouvrir la caisse$'); await t.keys('200'); await t.hit('.', { sel: '[data-w=commit]' }); await sleep(1800);
  await open(); await shot('1-open');
  if (!market) {
    ok(!(await text(S + ' [data-paid]')) && /Fournisseurs/.test(await text(S + ' .tc-grid')), 'a clothing boutique keeps its sheet');
  } else {
    ok((await t.page.$$eval(S + ' [data-paid]', (l) => l.map((x) => x.dataset.paid))).join() === 'drawer,safe,own,card,transfer,cheque,later', 'the sheet asks how it is paid');
    const start = await now();
    /* À payer plus tard, fournisseur neuf */
    await amount(500); await tap('[data-paid=later]'); await tap('[data-till-cat=drinks]');
    await tap('[data-mzcm-confirm]'); ok(await text('#mz-cash-move-sheet.is-open h3') && !ledger().length, 'nothing is owed to nobody: a supplier is asked first');
    await sleep(600); await tap('[data-till-payee-new]'); await t.page.keyboard.type('Sidi Ali Distribution'); await tap('[data-paid-days="15"]'); await shot('2-later'); await save();
    ok(await sent(), 'the entry reached the server');
    let l = ledger(); const due = String((l[0] || {}).ref || ''), gap = Math.round((Date.parse(due.slice(4)) - Date.now()) / 86400000);
    ok(l.length === 1 && l[0].direction === 'in' && l[0].kind === 'bill' && l[0].amount_cents === 50000 && l[0].status === 'posted' && gap >= 13 && gap <= 15, 'pay later is a bill on the supplier statement, due in 15 days', l);
    ok(shop.sql("SELECT name FROM suppliers")[0].name === 'Sidi Ali Distribution', 'the new supplier has a card');
    /* Virement : une ancienne facture */
    await open(); ok(await now() === start, 'the till count did not move', [start, await now()]); ok(/À payer plus tard/.test(await text(S + ' .cm-list')), 'the shift list says it is not from the till', await text(S + ' .cm-list'));
    await amount(200); await tap('[data-paid=transfer]'); ok(!(await text(S + ' [data-till-cat=bank]')), 'a bank deposit only comes from the till'); await tap('[data-till-cat=supplier]'); await sleep(700);
    await tap('[data-till-payee]'); await tap('[data-paid-goods="0"]'); await shot('3-transfer'); await save(); await sent();
    l = ledger(); ok(l.length === 2 && l[1].direction === 'out' && l[1].method === 'transfer' && l[1].amount_cents === 20000 && l[1].party_id === l[0].party_id, 'a transfer pays part of the older bill', l);
    ok(!drawer().length, 'none of it is a till movement');
    /* La caisse, livraison du jour */
    await open(); await amount(50); await tap('[data-till-cat=drinks]'); await sleep(500); await tap('[data-till-payee]'); await shot('4-drawer'); await save(); await sleep(1500);
    l = ledger(); const m = drawer();
    ok(m.length === 1 && m[0].a === 5000 && m[0].c === 'drinks' && /^supplier:/.test(m[0].p), 'cash from the till is a till movement', m);
    ok(l.length === 4 && l.slice(2).map((x) => x.direction).sort().join() === 'in,out', 'and pays today’s delivery: no false advance at the supplier', l);
    /* L'argent du patron, une réparation, réseau coupé */
    await open(); ok(/150/.test(await now()), 'only the till payment changed the count', await now());
    await t.page.setOfflineMode(true); await amount(80); await tap('[data-paid=own]'); await tap('[data-till-cat=repairs]'); await t.page.type('#mzcm-detail', 'Frigo'); await save();
    const doc = () => { const r = shop.sql("SELECT data FROM store_docs WHERE feature = 'expenses'")[0]; return r ? JSON.parse(r.data).list : []; };
    ok(!doc().length && !(await sent()), 'without network it waits on the device');
    await t.page.setOfflineMode(false); await t.page.evaluate(() => window.dispatchEvent(new Event('online'))); await sent(); await sleep(500);
    const e = doc(); ok(e.length === 1 && e[0].method === 'own' && e[0].category === 'repairs' && e[0].amountCents === 8000 && /Frigo/.test(e[0].note), 'then it is one line in Dépenses, with how it was paid', e);
    await open(); ok(/150/.test(await now()), 'the count is still right', await now()); await shot('5-list');
  }
  ok(!t.errors || !t.errors.filter((x) => !/ERR_INTERNET|Failed to load|Failed to fetch/.test(String(x))).length, 'no page error', t.errors);
  }
} finally { await shop.stop(); }
console.log(`${bad ? '✗' : '✓'} supermarket-paid-browser-test (${type}) · ${n} checks${bad ? ', ' + bad + ' failed' : ''}`);
process.exit(bad ? 1 : 0);
