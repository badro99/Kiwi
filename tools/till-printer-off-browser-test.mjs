#!/usr/bin/env node
/* Une imprimante éteinte, ou qui ne répond pas, vue par la personne à la caisse. Vraies caisses, pont
 * d'impression sur l'appareil, comme sur le PC du comptoir.
 *
 *   node tools/till-printer-off-browser-test.mjs
 *
 * Les défauts du 24 décembre 2026 :
 *   · « ticket imprimé à la caisse » s'affichait avant de savoir, à chaque commande, même si rien ne sortait ;
 *   · un papier envoyé sans réponse s'arrêtait dans la file sans que rien ne le demande : aucun bouton
 *     n'appelait la reprise, et une demi-heure plus tard la caisse le disait perdu ;
 *   · la boutique parlait de « ticket cuisine », et « Voir les tickets non imprimés » ouvrait les réglages
 *     Bluetooth sur une liste vide pendant que le reçu attendait simplement l'imprimante. */
import assert from 'node:assert/strict';
import { openShop, sleep } from './shop-world.mjs';

const KITCHEN = '192.168.1.100', COUNTER = '192.168.1.199', ALERT = '#caisse-print-recovery';
const [resto, boutique] = await Promise.all([openShop({ type: 'restaurant', name: 'printer-off' }), openShop({ type: 'boutique', name: 'printer-off-boutique' })]);
const open = async (d) => { await d.hit('^Ouvrir la caisse$'); await d.keys('500'); await d.hit('^Ouvrir la caisse$', { sel: '[data-w=commit]' }); await sleep(700); };
const papers = async (d, ip, re) => (await d.papers()).filter((p) => p.ip === ip && re.test(p.text));
const waits = (d, re) => d.until(([s, x]) => new RegExp(x).test(document.querySelector(s)?.innerText || ''), [ALERT, re.source], 9000);
const toasts = (d) => d.text('#toast-stack .toast, .toast');
const order = async (d, dish) => { await d.hit('^À emporter'); await d.hit('Nouvelle commande', { wait: 2500 }).catch(() => {}); await d.hit('.', { sel: `[data-item=${dish}]` }); await d.hit('^Envoyer en cuisine'); };

try {
  await resto.S.run('restaurant · la cuisine ne répond pas : le bon sort au comptoir, et la caisse ne le dit qu’après', async (t) => {
    const d = await resto.till(t, 'tablet', { printer: true }); await open(d);
    await d.printer(KITCHEN, 'off');
    await order(d, 'p_tajine');
    assert.ok(await d.until(() => /Bon sorti à la caisse/.test(document.body.innerText), null, 9000), 'la caisse dit où est le bon');
    assert.equal((await papers(d, COUNTER, /TAJINE/i)).length, 1, 'il est vraiment sorti au comptoir, une fois');
    assert.match(await toasts(d), /imprimante injoignable, apportez-y le bon/);
    await sleep(3500);
    assert.match(await toasts(d), /Bon sorti à la caisse/, 'le temps de le lire');
    await d.printer(COUNTER, 'off'); await sleep(3500);
    await order(d, 'e_harira');
    assert.ok(await waits(d, /Bon de cuisine en attente/), 'le papier est dit en attente');
    assert.doesNotMatch(await toasts(d), /Bon sorti à la caisse/, 'rien n’est sorti : rien n’est annoncé');
  });
  await resto.S.run('restaurant · l’imprimante se tait : la caisse demande si le papier est sorti, et obéit', async (t) => {
    const d = await resto.till(t, 'tablet', { printer: true }); await open(d);
    await d.printer(KITCHEN, 'mute');
    await order(d, 'p_tajine');
    assert.ok(await d.until((s) => /Le papier est-il sorti/.test(document.querySelector(s)?.innerText || ''), ALERT, 16000), 'la question est posée');
    assert.match(await d.text(ALERT), /#\d+.*L’imprimante n’a pas répondu\..*Oui, il est sorti.*Non, réimprimer/);
    const low = await d.page.$$eval(ALERT + ' button', (all) => all.filter((b) => b.offsetWidth).map((b) => b.getBoundingClientRect().height).filter((h) => h < 44));
    assert.deepEqual(low, [], 'des boutons à la taille d’un pouce');
    assert.equal((await papers(d, KITCHEN, /TAJINE/i)).length, 1, 'rien n’est réimprimé sans réponse');
    await sleep(600);   // le temps de lire : l'alerte ignore un doigt parti avant qu'elle n'arrive
    await d.hit('^Non, réimprimer$');
    assert.ok(await d.until((ip) => window.__printer.sent.filter((x) => x.ip === ip && x.b64.length > 200).length === 2, KITCHEN, 6000), '« Non » le renvoie, une fois');
    assert.ok(await d.until((s) => /Le papier est-il sorti/.test(document.querySelector(s)?.innerText || ''), ALERT, 16000), 'toujours muette : la question revient');
    await sleep(600); await d.hit('^Oui, il est sorti$');
    assert.equal(await d.until((s) => !document.querySelector(s) && window.KiwiKitchenPrint.status().pending === 0, ALERT, 4000), true, '« Oui » règle l’affaire');
    await sleep(1500);
    assert.equal((await papers(d, KITCHEN, /TAJINE/i)).length, 2, 'et rien d’autre ne part');
  });
  await boutique.S.run('boutique · le reçu ne sort pas : la caisse parle d’un reçu, jamais de cuisine', async (t) => {
    const d = await boutique.till(t, 'tablet', { printer: true }); await open(d);
    await d.printer(COUNTER, 'off');
    await d.tap('[data-bq-item=p_sac]'); await d.tap('#bq-sheet-add', { wait: 2500 }).catch(() => {});
    await d.hit('^Encaisser'); await d.tap('[data-bq-m=especes]'); await d.tap('#bq-cash-ok', { wait: 3000 }).catch(() => {});
    assert.ok(await waits(d, /Reçu en attente/), 'le reçu est dit en attente');
    await sleep(700);
    const said = await toasts(d);
    assert.doesNotMatch(said, /cuisine|non imprimé/i, 'une seule phrase pour un seul papier : ' + said);
    assert.match(said, /Vérifiez qu’elle est allumée et qu’il reste du papier\./);
    await d.hit('^Réessayer$'); await sleep(1500);
    assert.match(await d.text(ALERT), /Reçu en attente.*Réessayer/, 'toujours éteinte : l’alerte reste');
    /* Dite, elle se range : une étiquette au-dessus de la vente, qui ne prend plus la place des articles. */
    assert.ok(await d.until((s) => document.querySelector(s + '.is-folded')?.getBoundingClientRect().height < 60, ALERT, 12000), 'elle se range en une étiquette');
    assert.equal(await d.page.evaluate((s) => { const e = document.querySelector(s), r = e.getBoundingClientRect(); return e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); }, ALERT), true, 'visible par-dessus la caisse');
    await d.tap(ALERT); assert.ok(await d.until((s) => /Réessayer/.test(document.querySelector(s + ':not(.is-folded)')?.innerText || ''), ALERT, 2000), 'touchée, elle se rouvre');
    await sleep(600);
    await d.printer(COUNTER, 'ok'); const before = (await d.papers()).length;
    await d.hit('^Réessayer$');
    assert.equal(await d.until((s) => !document.querySelector(s), ALERT, 6000), true, 'imprimé : l’alerte s’en va');
    const out = (await d.papers()).slice(before).filter((p) => /890/.test(p.text));
    assert.equal(out.length, 1, 'un reçu, un seul');
  });
} finally { await boutique.stop(); resto.S.finish({ exit: false }); await resto.stop(); boutique.S.finish(); }
