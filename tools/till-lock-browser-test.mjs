#!/usr/bin/env node
/* Une caisse partagée dit qui vend (Browse, 28 décembre 2026).
 *
 * Deux caissiers sur la même caisse : elle restait ouverte au nom du premier, et une
 * passation de caisse confirmée avec le code de l'entrant laissait les ventes au sortant.
 * Tenu ici, sur la vraie caisse et la vraie base :
 *   1 · la règle, sans écran ;
 *   2 · cinq minutes sans un geste : le pavé couvre, la commande en cours reste, les
 *       commandes de la salle continuent d'arriver, et la vente suivante part au nom du code tapé ;
 *   3 · « Changer de caissier » : tout de suite, sur la même page ;
 *   4 · la passation change la personne en poste, donc le nom des ventes ;
 *   5 · éteint, rien ne se verrouille. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { ROOT, openShop, sleep } from './shop-world.mjs';

const src = fs.readFileSync(path.join(ROOT, 'assets/caisse/till-lock.js'), 'utf8');
{
  const grab = (n) => { const i = src.indexOf('function ' + n + '('); return src.slice(i, src.indexOf('\n    }\n', i) + 6); };
  const ctx = vm.createContext({ window: { KiwiConfig: {} }, slug: 'browse', currentMerchantSlug: () => ctx.slug });
  vm.runInContext('const TILL_LOCK_MS = 300000;' + grab('tillLockOn') + grab('tillLockDecide'), ctx);
  const on = (slug, features) => { ctx.slug = slug; ctx.window.KiwiConfig = { features }; return ctx.tillLockOn(); };
  assert.deepEqual([on('browse', {}), on('sweet-browse', {}), on('amira-cafe', {}), on('amira-cafe', { tillLock: true }), on('browse', { tillLock: false })], [true, true, false, true, false]);
  const s = { on: true, covered: false, open: true, staff: true, canReopen: true, idleMs: 300000 };
  const say = (o) => ctx.tillLockDecide({ ...s, ...o });
  assert.equal(say({}), 'lock'); assert.equal(say({ idleMs: 299000 }), 'recent'); assert.equal(say({ on: false }), 'off');
  assert.equal(say({ open: false }), 'not-open'); assert.equal(say({ staff: false }), 'nobody'); assert.equal(say({ canReopen: false }), 'no-way-back');
  console.log('  ✓ la règle : cinq minutes, seulement là où elle est allumée, jamais sans pouvoir rouvrir');
}

const w = await openShop({ type: 'restaurant', name: 'till-lock' });
const dish = JSON.parse(w.db.prepare('SELECT data FROM menus WHERE merchant = ?').get(w.merchant).data).items.filter((i) => i.price > 0);
const feature = (v) => w.db.prepare('UPDATE merchant_config SET features = ? WHERE merchant = ?').run(JSON.stringify({ ...JSON.parse(w.db.prepare('SELECT features FROM merchant_config WHERE merchant = ?').get(w.merchant).features || '{}'), tillLock: v }), w.merchant);
const last = () => w.sql('SELECT seller_name, amount, method FROM sales WHERE merchant = ? ORDER BY ts DESC LIMIT 1', w.merchant)[0];
const count = () => w.sql('SELECT COUNT(*) n FROM sales WHERE merchant = ?', w.merchant)[0].n;
const cart = (d) => d.page.evaluate(() => [...document.querySelectorAll('*')].filter((e) => e.shadowRoot && e.shadowRoot.querySelector('#pri')).map((e) => e.shadowRoot.textContent.replace(/\s+/g, ' ')).pop() || '');
const covered = (d) => d.page.evaluate(() => { const p = document.getElementById('cp-pin-screen'); if (!p || getComputedStyle(p).display === 'none') return false; const at = document.elementFromPoint(innerWidth / 2, innerHeight / 2); return p.contains(at); });
const idle = (d) => d.page.evaluate(() => { tillLockLast -= 5 * 60000; });
const start = async (t, who) => { const d = await w.till(t, 'tablet', { who, printer: true }); await d.hit('^Ouvrir la caisse$'); await d.keys('500'); await d.hit('.', { sel: '[data-w=commit]', after: 900 }); return d; };
/* La carte est ouverte, ou une commande vient d'être payée et « Nouvelle commande » la rouvre. */
const add = async (d, i) => {
  const sel = `.tile[data-item="${dish[i].id}"]`;
  for (let n = 0; n < 5; n++) {
    try { await d.hit('.', { sel, after: 600, wait: 2500 }); return; } catch (_) { /* pas encore là */ }
    try { await d.hit('Nouvelle commande', { after: 700, wait: 400 }); } catch (_) { /* la carte arrive */ }
  }
  throw new Error('no tile for ' + dish[i].name);
};
/* Un cas par processus quand un numéro est donné : `node tools/till-lock-browser-test.mjs 2`. */
const only = +process.argv[2] || 0;
const pay = async (d) => { const n = count(); await d.hit('^Encaisser'); await d.hit('^Espèces'); await d.hit('.', { sel: '[data-w="confirm"]', after: 1500 }); for (let i = 0; i < 60 && count() === n; i++) await sleep(150); assert.equal(count(), n + 1, 'the sale reached the server'); await sleep(1800); return last(); };

try {
  feature(true);
  if (!only || only === 1) await w.S.run('five idle minutes: covered, the order stays, the next sale carries the new code', async (t) => {
    const d = await start(t, 'cashier');
    await add(d, 0);
    assert.equal((await pay(d)).seller_name, 'Sara Test');
    await add(d, 1);
    const before = await cart(d);
    assert.ok(before.includes(dish[1].name), before);
    await idle(d);
    assert.ok(await d.until(() => typeof tillLockCovered !== 'undefined' && tillLockCovered), 'locked by itself');
    assert.equal(await covered(d), true, 'the pad is what the finger meets');
    assert.equal(await d.page.evaluate(() => document.body.classList.contains('is-unlocked')), true, 'the till keeps working underneath');
    await d.page.keyboard.press('F2'); await sleep(300);
    assert.equal(await covered(d), true, 'shortcuts are off');
    t.step('the manager types their code');
    await d.code('manager');
    assert.ok(await d.until(() => !tillLockCovered));
    assert.equal(await d.page.evaluate(() => currentCashier.name), 'Karim Test');
    assert.equal(await cart(d), before, 'the same order, on the same page');
    assert.equal((await pay(d)).seller_name, 'Karim Test');
    t.step('covered: the till may take its update');
    await idle(d); await d.until(() => tillLockCovered);
    /* Le module ne se charge pas sur localhost : on le pose, sans attendre son horloge. */
    await d.page.addScriptTag({ url: '/assets/till-auto-update.js' });
    assert.equal(await d.page.evaluate(() => KiwiTillAutoUpdate.state().busyUi), false, 'a covered till may update');
    assert.deepEqual(d.errors, []);
  });

  if (!only || only === 2) await w.S.run('switch cashier, then the handover: each time the sales change name', async (t) => {
    const d = await start(t, 'cashier');
    await add(d, 0);
    const before = await cart(d);
    t.step('Changer de caissier');
    assert.equal(await d.page.evaluate(() => { tillKitLockCashier(); return tillLockCovered; }), true);
    await d.code('manager');
    await d.until(() => !tillLockCovered);
    assert.equal(await cart(d), before);
    assert.equal((await pay(d)).seller_name, 'Karim Test');
    t.step('Passation : Karim → Nadia, le code de Nadia');
    await d.page.evaluate(() => openHandover());
    const due = await d.page.evaluate(() => handoverState.expected);
    await d.page.evaluate((n) => { const i = document.getElementById('ho-count'); i.value = String(n); i.dispatchEvent(new Event('input', { bubbles: true })); }, due);
    await d.tap('#ho-count-next');
    const names = await d.page.evaluate(() => [...document.querySelectorAll('#ho-cashiers .ho-cashier-name')].map((e) => e.textContent));
    assert.ok(names.includes('Nadia Test') && names.includes('Karim Test') && !names.includes('Sara Test'), 'Sara holds the drawer; whoever takes over may already be at the till: ' + names);
    await d.tap('#ho-cashiers .ho-cashier', { text: 'Nadia' });
    await d.page.evaluate((n) => { const i = document.getElementById('ho-verify'); i.value = String(n); i.dispatchEvent(new Event('input', { bubbles: true })); }, due);
    await d.tap('#ho-verify-confirm', { after: 900 });
    for (const c of w.codes.owner) await d.tap('k-sheet[open] k-pin-pad >>> [data-key="' + c + '"]', { after: 90 });
    assert.ok(await d.until(() => window.KiwiStaff && window.KiwiStaff.name === 'Nadia Test'), 'the incoming person is on duty everywhere');
    await d.page.evaluate(() => closeHandover()); await sleep(500);
    await add(d, 0);
    assert.equal((await pay(d)).seller_name, 'Nadia Test');
    assert.equal(w.sql("SELECT COUNT(*) n FROM cash_session_events WHERE merchant = ? AND event_type = 'handover'", w.merchant)[0].n, 1);
    assert.deepEqual(d.errors, []);
  });

  feature(false);
  if (!only || only === 3) await w.S.run('off: an idle till stays open', async (t) => {
    const d = await start(t, 'cashier');
    await idle(d); await sleep(6000);
    assert.equal(await covered(d), false);
    assert.deepEqual(d.errors, []);
  });
} finally { await w.stop(); await w.S.finish(); }
