#!/usr/bin/env node
/* La fin de journée d'une boutique, jouée sur deux vraies caisses d'un vrai faux magasin.
 *
 *   node tools/boutique-closing-browser-test.mjs
 *
 * Les défauts du 24 décembre 2026, relevés chez les vraies boutiques :
 *   · 49 clôtures sur 50 disaient « compté = attendu » alors que personne n'avait compté : une
 *     caisse fermée sans compter s'écrit maintenant « non compté », à l'écran, sur le papier et
 *     dans le registre ;
 *   · le tiroir de la deuxième caisse attendait l'argent de la première (ou d'un service déjà
 *     fermé) ; il n'attend plus que ce qu'ELLE a pris, le total du jour reste celui du magasin ;
 *   · une caisse ne lisait les ventes du magasin qu'au chargement : la robe vendue à 15 h sur la
 *     première restait introuvable dans « Échanges » de la seconde ;
 *   · une pièce échangée ne se disait nulle part, et sous le doigt les lignes du comptage sautaient.
 * Et du 25 : la cloche du patron annonçait « les écarts de clôture » et répondait « Rien à signaler »
 * devant un tiroir où il manquait de l'argent. */
import assert from 'node:assert/strict';
import { openShop, sleep } from './shop-world.mjs';

const shop = await openShop({ type: 'boutique', name: 'fin-de-journee' });
const flat = (t) => String(t || '').replace(/[\s\u00a0\u202f]+/g, ' ').trim();
const real = (d) => d.errors.filter((e) => !/WebSocket/.test(e));

const open = async (d, float) => { await d.hit('^Ouvrir la caisse$'); await d.keys(String(float)); await d.hit('.', { sel: '[data-w=commit]' }); await d.until(() => !document.querySelector('k-cash-count')); await sleep(900); };
/* un article, payé ; au téléphone le ticket s'ouvre d'abord */
const sell = async (d, id, how, phone = false) => {
  await d.hit('.', { sel: `[data-bq-item=${id}]` }); await sleep(300);
  if (await d.see('#bq-sheet-add')) await d.hit('.', { sel: '#bq-sheet-add' });
  if (phone) await d.hit('.', { sel: '.vx-peek' });
  await d.hit('^Encaisser'); await d.hit('.', { sel: `[data-bq-m=${how}]` });
  await d.hit('.', { sel: how === 'especes' ? '#bq-cash-ok' : '#bq-card-ok' });
  await d.until(() => !document.querySelector('#bq-cash-ok, #bq-card-ok')?.offsetWidth); await sleep(900);
};
const menu = async (d, id, phone) => {
  await d.hit(phone ? '.' : '^Plus$', phone ? { sel: '.vx-burger' } : {});
  await d.until((i) => { const all = []; (function walk(r) { for (const e of r.querySelectorAll('*')) { if (e.matches(`[data-id="${i}"]`)) all.push(e); if (e.shadowRoot) walk(e.shadowRoot); } })(document); if (all[0]) all[0].scrollIntoView({ block: 'center' }); return all.length; }, id);
  await d.hit('.', { sel: `[data-id="${id}"]` });
};
const closing = async (d, phone = false) => { await menu(d, 'act:5', phone); assert.ok(await d.until(() => document.querySelector('k-sheet[open] k-cash-count')?.count), 'la feuille de comptage s’ouvre'); await sleep(500); return d.page.evaluate(() => document.querySelector('k-cash-count').count); };
/* où sont les lignes, la première touche et le bouton : ce que le doigt vise ne doit pas bouger */
const spots = (d) => d.page.evaluate(() => { const r = document.querySelector('k-cash-count').shadowRoot, y = (s) => { const e = [...r.querySelectorAll(s)].find((x) => x.getClientRects().length); return e ? Math.round(e.getBoundingClientRect().top) : null; };
  return { touche: y('[data-kp-key="1"],[data-key="1"]'), bouton: y('[data-w=commit]') }; });
const z = async (d) => { assert.ok(await d.until(() => document.querySelector('k-sheet[open] .k-z')), 'le rapport Z s’affiche'); await sleep(300); return flat(await d.text('.k-z')); };
const paper = async (d, from) => { for (let i = 0; i < 60; i++) { const all = (await d.papers()).filter((p) => /RAPPORT Z/.test(p.text)); if (all.length > from) return flat(all[from].text); await sleep(150); } return ''; };
const closings = () => shop.sql("SELECT expected_cents e, counted_cents c, gap_cents g, gap_reason r FROM cash_session_events WHERE event_type = 'close' ORDER BY occurred_ts");

try {
  await shop.S.run('deux caisses le même jour · chacune compte son tiroir, le tableau de bord réunit la journée', async (t) => {
    const a = await shop.till(t, 'tablet', { printer: true }); await open(a, 500);
    const b = await shop.till(t, 'phone', { printer: true }); await open(b, 300);
    await sell(a, 'p_foulard', 'especes');
    const [scarf] = shop.sql("SELECT ref FROM sales WHERE amount_cents = 14950");

    /* la seconde caisse, chargée avant la vente, la retrouve par son numéro sans être rechargée */
    await sleep(15000);
    await menu(b, 'echanges', true); await sleep(1500);
    const shown = () => b.page.evaluate(() => document.querySelector('[data-bq-panel="echanges"]')?.innerText || '');
    assert.ok(!(await shown()).includes(scarf.ref), 'la vente de la caisse voisine n’est pas dans la liste de celle-ci (règle du 30 déc.)');
    await b.page.click('#bq-ret-q'); await b.type(String(scarf.ref));
    assert.ok(await b.until((ref) => !!document.querySelector(`[data-bq-pick^="${ref}:"]`), String(scarf.ref), 9000), `son numéro exact, ${scarf.ref}, la retrouve : l’article peut se rapporter à n’importe quelle caisse`);
    await menu(b, 'vente', true); await sell(b, 'p_ceinture', 'especes', true);

    /* le téléphone ferme sans compter */
    const second = await closing(b, true);
    assert.deepEqual([second.opening, second.cashSales], [300, 120], 'le tiroir du téléphone n’attend que sa vente');
    await b.hit('^Clôturer sans compter$'); let sheet = await z(b);
    assert.match(sheet, /Espèces 120,00 MAD Total 120,00 MAD/, 'le Z est celui de cette caisse, le tableau de bord réunit les deux : ' + sheet);
    assert.match(sheet, /Ventes en espèces \+ 120,00 MAD Attendu 420,00 MAD Compté Non compté/, 'et le tiroir n’attend que cela : ' + sheet); assert.doesNotMatch(sheet, /149,50/);
    await b.hit('^Imprimer le rapport Z$'); let out = await paper(b, 0);
    assert.doesNotMatch(out, /149,50/, 'le papier ne parle pas de la caisse voisine'); assert.match(out, /ATTENDU EN CAISSE 420 MAD Compté non compté/, 'le papier ne promet pas un comptage : ' + out);
    assert.doesNotMatch(out, /RAPPROCHEMENT CARTE/, 'aucune vente par carte : rien à rapprocher');
    await b.hit('^Terminé$');

    /* la tablette compte 600 au lieu de 649,50 */
    const first = await closing(a);
    assert.deepEqual([first.opening, first.cashSales], [500, 149.5]);
    const before = await spots(a); await a.keys('600'); await sleep(300);
    assert.deepEqual(await spots(a), before, 'rien ne bouge sous le doigt du premier au dernier chiffre');
    await a.hit('.', { sel: '[data-chip=change]' }); await a.hit('^Clôturer la caisse$'); sheet = await z(a);
    assert.match(sheet, /Attendu 649,50 MAD Compté 600,00 MAD Écart [−-]49,50 MAD/, sheet);
    await a.hit('^Imprimer le rapport Z$'); out = await paper(a, 0); assert.match(out, /Compté 600 MAD ÉCART - 49,50 MAD/, out); assert.doesNotMatch(out, /DUPLICATA/);
    await sleep(600); await a.hit('^Imprimer le rapport Z$'); assert.match(await paper(a, 1), /DUPLICATA/, 'la seconde copie se dit copie');
    await a.hit('^Terminé$');

    assert.deepEqual(closings().map((x) => ({ ...x })), [{ e: 42000, c: null, g: null, r: null }, { e: 64950, c: 60000, g: -4950, r: 'change' }], 'le registre garde ce qui a été fait');
    const [day] = shop.sql('SELECT data FROM day_reports ORDER BY updated_ts DESC LIMIT 1'), kept = JSON.parse(day.data);
    assert.deepEqual([kept.net, kept.txns], [269.5, 2], 'la journée n’est comptée qu’une fois');

    const line = '.kiwi-drawer [data-notif-kind="close-gap"]', read = async (d) => { assert.ok(await d.until(() => document.querySelector('.kiwi-drawer [data-notif-feed]') && !document.querySelector('.kiwi-drawer [aria-busy]')), 'la cloche a fini de lire'); return flat(await d.text(line)); };
    const o = await shop.dashboard(t, 'phone'); await o.tap('[data-mobile-notifications]');
    assert.match(await read(o), /Il manque 49,50 MAD à la clôture Attendu 649,50 MAD, compté 600 MAD\. Clôture faite par Nadia Test\. Motif : erreur de monnaie rendue\. /, 'une seule ligne : le patron qui ferme sans compter n’est pas dérangé');
    await o.tap(`${line} [data-notif-go]`);
    assert.ok(await o.until(() => window.Kiwi.activePage === 'rapport' && /49,50/.test(document.querySelector('.dash-genpage')?.innerText || '')), '« Voir le rapport » ouvre la journée de cette clôture');
    await o.tap('[data-mobile-notifications]'); await read(o); await o.tap(`${line} [data-notif-ok]`);
    assert.ok(await o.until((s) => !document.querySelector(s), line), '« C’est vérifié » : la ligne s’en va');
    const desk = await shop.dashboard(t, 'desktop'); await desk.tap('.topbar button.icon-btn[aria-label^="Notifications"]');
    assert.equal(await read(desk), '', 'et elle ne revient pas sur un autre appareil');
    assert.deepEqual([...real(o), ...real(desk)], []);
    assert.deepEqual([...real(a), ...real(b)], []);
  });

  await shop.S.run('une robe d’hier échangée aujourd’hui · la clôture le dit, à l’écran, au détail et sur le papier', async (t) => {
    const a = await shop.till(t, 'tablet', { printer: true }); await open(a, 200); await sell(a, 'p_lina', 'carte');
    const [dress] = shop.sql('SELECT id, ref FROM sales WHERE amount_cents = 42000');
    shop.db.prepare('UPDATE sales SET ts = ts - 86400000 WHERE id = ?').run(dress.id);

    const b = await shop.till(t, 'tablet', { printer: true }); await open(b, 100);
    await b.hit('.', { sel: '[data-id=echanges]' }); await b.hit('^Hier$');
    await b.hit('.', { sel: `[data-bq-pick="${dress.ref}:0"]`, wait: 12000 }); await b.hit('.', { sel: '[data-bq-motif="Taille"]' }); await b.hit('.', { sel: '[data-bq-do-exch]' });
    await b.hit('.', { sel: '[data-bq-size="40"]' }); await b.hit('.', { sel: '#bq-sheet-add' }); await b.hit('.', { sel: '#bq-exch-go' }); await sleep(1500);

    const c = await closing(b); assert.equal(c.opening, 100);
    /* le montant déjà tapé suit dans le détail de la journée, et y revient */
    await b.keys('100'); await b.hit('^Voir le détail de la journée$');
    assert.ok(await b.until(() => document.querySelector('#bq-cloture.is-open #bqclo-count')?.value === '100'), 'le montant tapé suit');
    assert.match(flat(await b.text('#bq-cloture')), /Articles rendus ou échangés 1\b/, 'le détail de la journée dit la pièce échangée');
    await b.hit('^Fermer la caisse$'); const sheet = await z(b);
    assert.match(sheet, /Pièces rendues ou échangées 1\b/i, sheet); assert.match(sheet, /Compté 100,00 MAD Écart 0,00 MAD/, 'un vrai comptage juste reste un vrai zéro : ' + sheet);
    await b.hit('^Imprimer le rapport Z$'); assert.match(await paper(b, 0), /Pièces rendues ou échangées 1\b/);
    assert.equal(closings().at(-1).g, 0);
    assert.deepEqual([...real(a), ...real(b)], []);
  });
} finally { await shop.stop(); }
await shop.S.finish();
