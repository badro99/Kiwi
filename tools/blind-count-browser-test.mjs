#!/usr/bin/env node
/* Le comptage à l'aveugle, sur la vraie caisse et la vraie base (Jon's Burgers, 29 décembre 2026).
 *
 * « Attendu 5 000 », puis « combien avez-vous trouvé ? » : avec 5 200 dans le tiroir, il suffisait
 * d'écrire 5 000. Tenu ici, au restaurant de centre commercial qui l'allume :
 *   1 · la personne en caisse compte et clôture sans jamais lire l'attendu, l'écart ni un total qui le donne ;
 *   2 · la passation non plus ;
 *   3 · le propriétaire en poste voit tout, comme avant ;
 *   4 · le tableau de bord reçoit chaque comptage, écart 0 compris, et garde les jours passés ;
 *   5 · éteint, rien ne change.
 * KIWI_BLIND_SHOTS=<dossier> garde les écrans. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { openShop, sleep } from './shop-world.mjs';

const SHOTS = process.env.KIWI_BLIND_SHOTS || '', only = +process.argv[2] || 0;
const shot = async (d, name) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await d.page.screenshot({ path: path.join(SHOTS, name + '.png') }); } };
const w = await openShop({ type: 'restaurant', name: 'blind-count' });
const feature = (f) => w.db.prepare('UPDATE merchant_config SET features = ? WHERE merchant = ?').run(JSON.stringify({ ...JSON.parse(w.db.prepare('SELECT features FROM merchant_config WHERE merchant = ?').get(w.merchant).features || '{}'), ...f }), w.merchant);
const counts = (type) => w.sql('SELECT expected_cents e, counted_cents c, gap_cents g, actor_id a FROM cash_session_events WHERE merchant = ? AND event_type = ? ORDER BY occurred_ts', w.merchant, type);
const landed = async (type, n) => { for (let i = 0; i < 80 && counts(type).length < n; i++) await sleep(150); assert.equal(counts(type).length, n, type + ' reached the server'); return counts(type)[n - 1]; };

/* Tout ce qu'un œil peut lire, ombres comprises : visible, dans l'écran ou à portée de défilement. */
const eye = (d) => d.page.evaluate(() => {
  const out = [];
  const walk = (root) => {
    for (const n of root.childNodes) {
      if (n.nodeType === 3) { const t = n.textContent.trim(); if (t) out.push(t); continue; }
      if (n.nodeType !== 1 || /^(SCRIPT|STYLE|TEMPLATE)$/.test(n.tagName)) continue;
      const cs = getComputedStyle(n);
      if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) continue;
      if (n.tagName === 'INPUT') { if (n.value) out.push(n.value); continue; }
      if (n.tagName === 'SLOT') { for (const s of n.assignedNodes()) if (s.nodeType === 3) out.push(s.textContent.trim()); }
      walk(n.shadowRoot || n);
      if (n.shadowRoot) walk(n);
    }
  };
  walk(document.body);
  return out.join(' ').replace(/[\u00a0\u202f\u2009]/g, ' ').replace(/(\d) (?=\d{3}\b)/g, '$1').replace(/\s+/g, ' ');
});
const never = async (d, where, ...amounts) => { const t = await eye(d); for (const a of amounts) assert.doesNotMatch(t, new RegExp('(^|[^\\d,.])' + a + '(?![\\d])'), `${where} shows ${a}`); assert.doesNotMatch(t, /Attendu|Écart/i, where + ' speaks of an expected amount or a difference'); };
const open = async (t, who, float) => { const d = await w.till(t, 'tablet', { who }); await d.hit('^Ouvrir la caisse$'); await d.keys(float); await d.hit('.', { sel: '[data-w=commit]', after: 900 }); return d; };
const sold = () => w.sql('SELECT COUNT(*) n FROM sales WHERE merchant = ?', w.merchant)[0].n;
const sell = async (d) => {
  const n = sold();
  await d.hit('.', { sel: '.tile[data-item="b_the"]', after: 500 }).catch(async () => { await d.hit('^Nouvelle commande', { after: 700 }); await d.hit('.', { sel: '.tile[data-item="b_the"]', after: 500 }); });
  await d.hit('^Encaisser'); await d.hit('^Espèces'); await d.hit('^Exact$'); await d.hit('.', { sel: '[data-w=confirm]', after: 900 });
  await d.hit('^À emporter$', { sel: 'dialog button,k-sheet button,button', after: 900 });   // en centre commercial : « Sur place ou à emporter ? »
  for (let i = 0; i < 60 && sold() === n; i++) await sleep(150);
  assert.equal(sold(), n + 1, 'the sale reached the server'); await sleep(1500);
};
/* Clôturer demande le code de la personne en poste. */
const sign = async (d, who) => { const PAD = 'k-sheet[data-till-pin] k-pin-pad'; assert.ok(await d.until((s) => !!document.querySelector(s), PAD), 'the code pad opens'); await sleep(500); for (const c of w.codes[who]) await d.tap(`${PAD} >>> [data-key="${c}"]`, { after: 90 }); await sleep(1400); };
const service = async (d) => { await d.hit('^Plus$', { after: 600 }); await shot(d, 'menu'); await d.hit('Fin de service', { after: 900 }); };

try {
  feature({ mallRestaurant: true, blindCount: true });
  if (!only || only === 1) await w.S.run('the cashier counts, types what they found, and reads nothing else', async (t) => {
    const d = await open(t, 'cashier', '437');
    await sell(d); const price = Math.round(w.sql('SELECT amount FROM sales WHERE merchant = ?', w.merchant)[0].amount), due = 437 + price;
    await shot(d, '1-till');
    t.step('end of service, exact count');
    await service(d); await shot(d, '1-count'); await never(d, 'the count', due);
    await d.hit('', { sel: '[data-denom="1"]', after: 150 }); await d.keys(due);
    await shot(d, '1-counted'); assert.doesNotMatch(await eye(d), /Attendu|Écart/i, 'their own total, no comparison');
    await d.hit('^Continuer$', { sel: '[data-w=commit]', after: 700 }); await shot(d, '1-review'); await d.keys('0'); await sleep(200); assert.doesNotMatch(await eye(d), /Attendu|Écart|Enregistré dans Kiwi/i, 'the card step asks for the terminal, and says nothing of Kiwi');
    await d.hit('^Clôturer la caisse$', { sel: '[data-w=commit]', after: 600 }); await sign(d, 'cashier');
    const row = await landed('close', 1); assert.deepEqual([row.e, row.c, row.g], [due * 100, due * 100, 0], 'the server keeps the whole truth');
    await shot(d, '1-closed'); assert.doesNotMatch(await eye(d), /Attendu|Écart|Imprimer le rapport Z/i, 'nor after the close');
    t.step('the owner reads the difference of zero in the daily report');
    const o = await w.dashboard(t, 'laptop', { nav: 'rapport' }); await o.tap('button', { text: '^Aujourd.hui$', after: 1200 }); await shot(o, '1-report');
    assert.match(await o.text('.dash-genpage'), /Écart[^|]{0,40}?(^|[^\d,])0(,00)? ?MAD/i);
    assert.deepEqual(d.errors.filter((e) => !/WebSocket/.test(e)), []);
  });

  if (!only || only === 7) await w.S.run('no other screen of the till gives the answer away', async (t) => {
    const d = await open(t, 'cashier', '437'), before = sold();
    await sell(d); await sell(d); assert.equal(sold(), before + 2);
    const paid = w.sql('SELECT amount FROM sales WHERE merchant = ? ORDER BY ts DESC LIMIT 2', w.merchant).reduce((n, x) => n + Math.round(x.amount), 0);
    await sleep(6000);   // les messages « Commande encaissée » s'effacent
    for (const [i, name] of ['Mouvement caisse', 'Ventes du service', 'Réimprimer', 'Équipe', 'Rapports?|Ventes du jour|Journal'].entries()) {
      t.step(name); await d.hit('^Plus$', { after: 600 });
      try { await d.hit('^(' + name + ')$', { after: 1200, wait: 1500 }); } catch (e) { if (i < 4) throw e; await d.page.keyboard.press('Escape'); continue; }
      await shot(d, '7-' + i); const text = await eye(d);
      for (const sum of [437 + paid, paid]) assert.doesNotMatch(text, new RegExp('(^|[^\\d,.])' + sum + '(?![\\d])'), name + ' shows ' + sum);
      for (let k = 0; k < 3; k++) { await d.page.keyboard.press('Escape'); await sleep(250); }
      if (!(await d.page.evaluate(() => !document.querySelector('.modal.open,.overlay.open,dialog[open]')))) await d.hit('^Fermer$|^Retour$|^Annuler$', { wait: 1500 }).catch(() => {});
    }
  });

  if (!only || only === 2) await w.S.run('short by 200: the cashier is not told, the owner is', async (t) => {
    const n = counts('close').length, d = await open(t, 'cashier', '900');
    await service(d); await d.hit('', { sel: '[data-denom="200"]', after: 150 }); await d.keys(3); await d.hit('', { sel: '[data-denom="100"]', after: 150 }); await d.keys(1);
    await never(d, 'a short count', 900);
    await d.hit('^Continuer$', { sel: '[data-w=commit]', after: 700 }); await d.keys('0'); await shot(d, '2-review'); await never(d, 'the last step', 900);
    await d.hit('^Clôturer', { sel: '[data-w=commit]', after: 600 }); await sign(d, 'cashier');
    const row = await landed('close', n + 1); assert.equal(row.g, -20000); await shot(d, '2-closed'); await never(d, 'after the close', 900);
  });

  if (!only || only === 3) await w.S.run('a handover is blind too', async (t) => {
    const n = counts('handover').length, d = await open(t, 'manager', '611'); await shot(d, '3-till');
    await d.hit('^Plus$', { after: 600 }); await d.hit('Passation', { after: 800 }); await shot(d, '3-handover'); await never(d, 'the handover', 611);
    await d.write('#ho-count', '600'); await d.tap('#ho-count-next', { after: 600 }); await shot(d, '3-next'); await never(d, 'its second step', 611);
    await d.tap('[data-ho-cashier]', { text: 'Sara Test' }); await d.write('#ho-verify', '600'); await d.tap('#ho-verify-confirm');
    await sign(d, 'cashier');
    assert.ok(await d.until(() => !document.querySelector('#ho-step-done').hidden)); await shot(d, '3-done'); await never(d, 'the end of the handover', 611);
    const row = await landed('handover', n + 1); assert.deepEqual([row.e, row.c, row.g], [61100, 60000, -1100]);
  });

  if (!only || only === 4) await w.S.run('the owner on shift sees everything, as before', async (t) => {
    const n = counts('close').length, d = await open(t, 'owner', '750');
    await service(d); await d.hit('', { sel: '[data-denom="50"]', after: 150 }); await d.keys(14); await shot(d, '4-count'); assert.match(await eye(d), /750/, 'the expected amount is there');
    assert.match(await eye(d), /Attendu|Écart/i);
    await d.hit('^Continuer$', { sel: '[data-w=commit]', after: 700 }); await shot(d, '4-review');
    await d.hit('^Clôturer', { sel: '[data-w=commit]', after: 1500 }); assert.equal((await landed('close', n + 1)).g, -5000);
    await sleep(800); await shot(d, '4-closed'); assert.match(await eye(d), /Attendu[\s\S]*Imprimer le rapport Z/);
  });

  if (!only || only === 5) await w.S.run('the dashboard: the bell, the daily report, and every past day', async (t) => {
    const past = (id, days, expected, counted, type = 'close') => { const at = Date.now() - days * 86400000; w.db.prepare("INSERT INTO cash_session_events (id, merchant, session_id, terminal_id, event_type, expected_cents, counted_cents, gap_cents, actor_id, opened_ts, occurred_ts) VALUES (?, ?, 's', 't', ?, ?, ?, ?, 'st_cashier', ?, ?)").run(id, w.merchant, type, expected, counted, counted == null ? null : counted - expected, at - 3600e3, at); };
    const today = new Date().getUTCDate(); for (let i = 1; i < Math.min(today, 9); i++) past('past' + i, i, 100000 + i * 1000, i % 3 ? 100000 + i * 1000 : i === 3 ? 99000 : 112000);
    if (only) { past('now0', 0.01, 45000, 45000); past('now1', 0.02, 90000, 70000); }
    const o = await w.dashboard(t, 'laptop', { nav: 'rapport' });
    await o.tap('[data-action="cash-gaps"]', { after: 900 });
    assert.ok(await o.until(() => document.querySelectorAll('[data-cg-day]').length > 1), 'the counts are listed');
    await shot(o, '5-gaps'); const page = await o.text('.dash-genpage');
    assert.match(page, /Écarts de caisse/); assert.match(page, /Sara Test/); assert.match(page, /− 200 MAD/); assert.match(page, /(^|[^\d,])0 MAD/);
    await o.page.evaluate(() => window.KiwiI18n.setLang('ar')); await sleep(900); await shot(o, '5-gaps-ar'); await o.page.evaluate(() => window.KiwiI18n.setLang('en')); await sleep(900); await shot(o, '5-gaps-en'); await o.page.evaluate(() => window.KiwiI18n.setLang('fr')); await sleep(900);
    await o.tap('[data-cg="prev"]', { after: 1200 }); await o.tap('[data-cg="next"]', { after: 1200 });
    await o.tap('[data-cg-day]', { after: 1200 }); assert.ok(await o.until(() => !document.querySelector('[data-cash-gaps]') && /Rapport/.test(document.querySelector('.dash-genpage h1')?.innerText || '')), 'a line opens that day');
    await shot(o, '5-report');
    await o.page.evaluate(() => window.Kiwi.handlers['notif-feed-open']?.()); await sleep(1500); await shot(o, '5-bell'); assert.match(await eye(o), /écart 0/i, 'the bell tells the exact closing');
    const p = await w.dashboard(t, 'phone', { nav: 'rapport' }); await p.page.evaluate(() => window.KiwiCashGaps.open()); await p.until(() => document.querySelectorAll('[data-cg-day]').length > 1); await sleep(500); await shot(p, '5-phone');
    assert.deepEqual(o.errors.concat(p.errors).filter((e) => !/WebSocket/.test(e)), []);
  });

  if (!only || only === 6) await w.S.run('off: the cashier reads what they always read, and the page is not offered', async (t) => {
    feature({ blindCount: false });
    const d = await open(t, 'cashier', '320'); await service(d); assert.match(await eye(d), /320/); assert.match(await eye(d), /Attendu|Écart/i);
    const o = await w.dashboard(t, 'laptop', { nav: 'rapport' }); assert.equal(await o.page.evaluate(() => !!document.querySelector('[data-action="cash-gaps"]')), false);
  });
} finally { await w.stop(); await w.S.finish(); }
