#!/usr/bin/env node
/* Le Z d'un soir avec Glovo, du comptoir au tableau de bord (Browse, 28 décembre 2026).
 *
 * Une caissière vend à emporter en espèces, reçoit une commande Glovo payée en
 * ligne et une autre payée en espèces par le livreur, puis clôture. Le même
 * total est dit partout : la feuille de clôture, le ticket Z imprimé et le
 * rapport journalier du patron ; les espèces y sont toutes sur une ligne. */
import assert from 'node:assert/strict';
import { openShop, sleep } from './shop-world.mjs';

const SHOTS = process.env.SHOTS || '';
const w = await openShop({ type: 'restaurant', name: 'till-z-delivery' });
const at = Date.now(), [a] = JSON.parse(w.db.prepare('SELECT data FROM menus WHERE merchant = ?').get(w.merchant).data).items.filter((i) => i.price > 0);
w.doc('delivery', { v: 1, platforms: { glovo: { on: true, cash: true, at: 1, payH: [{ at: 1, days: [1, 15] }] } }, house: { on: true, fee: 15, at }, choices: {}, updatedAt: at, prices: { [a.id]: { by: { glovo: 95 }, at } } });
const shot = async (d, name) => { if (SHOTS) await d.page.screenshot({ path: `${SHOTS}/z-${name}.png` }); };
const flat = (s) => String(s || '').replace(/[\s\u00a0\u202f]+/g, ' ');

try {
  await w.S.run('a Glovo evening closes with one total, on screen, on paper and at the owner’s', async (t) => {
    const d = await w.till(t, 'tablet', { printer: true });
    await d.hit('^Ouvrir la caisse$'); await d.keys('500'); await d.hit('.', { sel: '[data-w=commit]', after: 900 });
    const glovo = async () => { await d.hit('^\\s*Livraison\\s*$', { after: 700 }); await d.tap('[data-kdl-pick="glovo"]', { after: 900 }); await d.hit('.', { sel: `.tile[data-item="${a.id}"]`, after: 600 }); await d.hit('^Envoyer · Glovo$', { after: 900 }); };
    t.step('Glovo paid online'); await glovo(); await d.hit('^Payée par Glovo'); await sleep(2500);
    t.step('Glovo paid in cash'); await glovo(); await d.hit('^Espèces'); await sleep(2500);
    t.step('takeaway, 25 MAD in cash');
    await d.hit('^À emporter$|^\\s*À emporter\\s*$', { after: 700 }); await d.hit('^Nouvelle commande', { after: 700 }); await d.hit('^Harira', { after: 500 });
    await d.hit('^Encaisser'); await d.hit('^Espèces'); await d.hit('^50,00 MAD$'); await d.hit('^Valider en espèces'); await sleep(1500); await d.page.touchscreen.tap(590, 60); await sleep(1500);
    assert.deepEqual(w.sql('SELECT channel, method, amount FROM sales WHERE merchant = ? ORDER BY ts', w.merchant).map((x) => [x.channel, x.method, x.amount].join(' ')), ['glovo platform 95', 'glovo cash 95', 'takeaway cash 25']);
    t.step('Fin de service: 500 + 95 + 25 in the drawer');
    await d.hit('^Plus$'); await sleep(500); await d.hit('Fin de service'); await sleep(900);
    for (const [note, count] of [[200, 3], [20, 1]]) { await d.hit('', { sel: `[data-denom="${note}"]`, after: 120 }); await d.keys(count); }
    await shot(d, 'count'); await d.hit('^Continuer$', { sel: '[data-w=commit]' }); await sleep(600); await shot(d, 'close');
    await d.hit('^Clôturer la caisse$', { sel: '[data-w=commit]' });
    const said = (sel) => d.page.evaluate((q) => { const out = [], walk = (r) => { for (const e of r.querySelectorAll('*')) { if (e.shadowRoot) walk(e.shadowRoot); if (e.matches(q)) out.push(e.innerText); } }; walk(document); return out.join(' '); }, sel).then(flat);
    await d.until(() => { const walk = (r) => [...r.querySelectorAll('*')].some((e) => e.matches('.k-z') || (e.shadowRoot && walk(e.shadowRoot))); return walk(document); }, null, 8000);
    await sleep(500); await shot(d, 'sheet');
    const TWO = /Au restaurant \(1\)\s+25(?:,00)? MAD.*?Glovo \(2\)\s+190(?:,00)? MAD.*?en ligne \(carte\)\s+95(?:,00)? MAD.*?espèces\s+95(?:,00)? MAD.*?Total des ventes\s+215(?:,00)? MAD.*?Espèces\s+120(?:,00)? MAD.*?Au restaurant\s+25(?:,00)? MAD.*?Glovo\s+95(?:,00)? MAD.*?En ligne · Glovo\s+95(?:,00)? MAD.*?versement le \d\d\/\d\d.*?Total des paiements\s+215(?:,00)? MAD/i;
    const sheet = await said('.k-z'); assert.match(sheet, TWO, 'the Z on screen'); assert.doesNotMatch(sheet, /dont livraisons/);
    const n = (await d.papers()).length; await d.hit('^Imprimer le rapport Z$'); await sleep(2500);
    const z = flat((await d.papers()).slice(n).map((x) => x.text).join(' ')); assert.match(z, TWO, 'the printed Z');
    assert.match(z, /Espèces encaissées \+ 120(?:,00)? MAD Au restaurant 25(?:,00)? MAD Glovo 95(?:,00)? MAD/i, 'the drawer says where its cash comes from');
    t.step('the owner reads the same day');
    const o = await w.dashboard(t, 'laptop', { nav: 'rapport' }); await o.tap('button', { text: '^Aujourd.hui$', after: 900 });
    assert.match(flat(await o.text('.dash-genpage')), TWO, 'Rapport journalier'); assert.match(flat(await o.text('.dash-genpage')), /Ventes par caissier.*Nadia Test/);
    await o.nav('accueil'); await o.until(() => /dont Glovo/.test((document.querySelector('[data-kpi="revenue"]') || {}).innerText || ''), null, 8000);
    assert.match(flat(await o.text('[data-kpi="revenue"]')), /215 ?MAD.*dont Glovo 95 MAD/, 'home: the whole day, and what comes from Glovo');
    assert.deepEqual(d.errors.concat(o.errors).filter((e) => !/WebSocket/.test(e)), []);
  });
} finally { await w.stop(); await w.S.finish(); }
