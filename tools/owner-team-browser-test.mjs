#!/usr/bin/env node
/* L'équipe et la facture du patron, jouées sur les vrais écrans d'un vrai restaurant fictif.
 *
 *   node tools/owner-team-browser-test.mjs
 *
 * Les défauts du 24 décembre 2026, tous cachés derrière un test qui dessinait sa propre page :
 *   · « Ajouter Karim ? » (une personne payée à la caisse sans être dans l'équipe) appelait un formulaire
 *     qui n'existe plus : le bouton ne faisait rien ;
 *   · l'avis « Avances de caisse » de la page Équipe et « Appliquer le modèle » du planning cherchaient un
 *     bloc retiré par le gabarit de page du 18 décembre : l'un ne s'affichait plus, l'autre ne répondait plus ;
 *   · après une semaine remplie, les chiffres du planning annonçaient toujours « Rien de planifié » ;
 *   · « Renseigner l'ICE » sur une facture cherchait une fiche « primary » qu'un vrai commerce n'a pas. */
import assert from 'node:assert/strict';
import { openShop, sleep } from './shop-world.mjs';

const shop = await openShop({ type: 'restaurant', name: 'owner-team' });
const flat = (t) => String(t || '').replace(/[\s\u00a0\u202f]+/g, ' ').trim();
const toasts = (d) => d.page.evaluate(() => [...document.querySelectorAll('.kiwi-toast')].map((t) => t.innerText.replace(/\s+/g, ' ').trim()).join(' | '));
const said = (d, re) => d.until((x) => new RegExp(x).test([...document.querySelectorAll('.kiwi-toast')].map((t) => t.innerText.replace(/\s+/g, ' ')).join(' | ')), re.source, 9000);
const put = async (d, sel, text) => { await d.page.focus(sel); await d.page.evaluate(() => document.activeElement.select?.()); await d.type(text); };

try {
  await shop.S.run('Karim, payé 250 MAD à la caisse · ajouté à l’équipe, son avance sur la page Équipe et dans son relevé', async (t) => {
    const c = await shop.till(t, 'tablet');
    await c.hit('^Ouvrir la caisse$'); await c.keys('500'); await c.hit('^Ouvrir la caisse$', { sel: '[data-w=commit]' }); await sleep(700);
    await c.hit('^Plus$'); await c.hit('.', { sel: '[data-id="m:cash_in_out"]' });
    await put(c, '#cm-amount', '250');
    await c.tap('[data-till-cat=staff]'); await c.tap('[data-till-payee-new]');
    await put(c, '[data-till-payee-name]', 'Karim Alaoui');
    await c.tap('#cm-confirm', { after: 1500 });

    const d = await shop.dashboard(t, 'laptop');
    assert.ok(await d.until(() => /Karim Alaoui a reçu 250 MAD à la caisse/.test(document.querySelector('.kw-newcomer')?.innerText.replace(/\s+/g, ' ') || ''), null, 25000), 'le tableau de bord propose de l’ajouter');
    await d.tap('.kw-newcomer [data-nc="add"]');
    assert.ok(await d.until(() => document.querySelector('.kiwi-modal [name="firstName"]')?.value === 'Karim' && document.querySelector('.kiwi-modal [name="lastName"]').value === 'Alaoui'), 'le vrai formulaire s’ouvre avec son nom');
    await put(d, '.kiwi-modal [name="email"]', 'karim.alaoui@example.ma');
    await d.page.evaluate(() => { const s = document.querySelector('.kiwi-modal [name="function"]'); s.value = [...s.options].find((o) => /^serveur/i.test(o.text)).value; s.dispatchEvent(new Event('change', { bubbles: true })); });
    await d.tap('.kiwi-modal [data-action="kt-submit-member"]');
    assert.ok(await said(d, /Karim Alaoui ajouté/), 'il est ajouté : ' + await toasts(d));

    await d.nav('equipe');
    assert.ok(await d.until(() => !!document.querySelector('[data-equipe-root] [data-kt-adv-strip]')), 'l’avis des avances est sur la vraie page');
    assert.match(flat(await d.text('[data-kt-adv-strip]')), /Avances de caisse · .+ · 250 MAD 1 personne · 1 avance/);
    assert.deepEqual(await d.page.$$eval('[data-equipe-root] > *', (all) => all.map((e) => e.className.split(' ')[0]).slice(0, 4)), ['genpage-head', 'kpg-tabs', 'kpg-notice', 'kx-kpi-strip'], 'entre les onglets et les chiffres, comme toutes les pages');
    await d.tap('[data-kt-adv-open]');
    assert.ok(await d.until(() => /Karim Alaoui/.test(document.querySelector('[data-kt-adv-sheet]')?.innerText || '')), 'le détail le nomme');
    await d.page.keyboard.press('Escape'); await sleep(500);

    await d.nav('payroll');
    await d.tap('[data-action="kt-paytab"][data-arg="hours"]');
    await d.tap('.dash-genpage [data-action="page-more"]'); await d.tap('.kiwi-menu-item', { text: 'Relevé de paie PDF', after: 900 });
    assert.ok(await d.until(() => /Avances données à la caisse : 250 MAD · 1 fois/.test(document.querySelector('[data-pay-till]')?.innerText.replace(/[\s\u00a0\u202f]+/g, ' ') || '')), 'le relevé de paie rappelle l’avance');
    await d.tap('[data-pay-till] > button');
    assert.equal(await d.page.evaluate(() => [...document.querySelectorAll('[data-pay-row]')].find((r) => /Karim/.test(r.innerText)).querySelector('input').value), '250.00', 'un toucher la déduit');
    assert.doesNotMatch(await d.text('.kiwi-modal'), /\d{4}-\d{2}-\d{2}/, 'la période se lit comme on la dit');
    assert.deepEqual([...c.errors, ...d.errors], []);
  });

  await shop.S.run('planning · une semaine remplie se voit en haut, s’enregistre et s’applique à la suivante', async (t) => {
    const d = await shop.dashboard(t, 'laptop', { nav: 'payroll' });
    const top = async () => flat(await d.page.evaluate(() => { const h = document.querySelector('.dash-genpage .dash-equipe'); return [h.querySelector('.kx-kpi .v').innerText, h.querySelector('.kt-plan-status b').innerText, h.querySelectorAll('.kt-plan-issue').length].join(' / '); }));
    const week = () => d.page.$$eval('[data-action="kt-shift-edit"]', (all) => all.filter((e) => e.offsetParent).slice(0, 7).map((e) => e.innerText.trim().replace(/\s+/g, ' ')));
    const openTools = () => d.page.$eval('.kt-plan-tools', (e) => e.open);
    await d.tap('[data-action="kt-period-nav"]', { nth: 1, after: 800 });   // la semaine prochaine : vide
    assert.match(await top(), /^0 h \/ Rien de planifié/);
    await d.tap('.kt-plan-tools > summary');
    assert.ok(await d.page.$eval('[data-action="kt-plan-template-apply"]', (b) => b.disabled), 'rien à appliquer tant qu’aucun modèle n’est enregistré');
    await d.tap('[data-action="kt-shift-edit"]');
    await d.page.evaluate(() => { for (const [s, v] of [['[data-sh-start]', '09:00'], ['[data-sh-end]', '17:00']]) { const e = document.querySelector(s); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); } document.querySelector('[data-sh-week]').checked = true; });
    await d.tap('[data-sh-save]', { after: 700 });
    assert.match(await top(), /^56 h \/ Prêt à publier/, 'les chiffres suivent la semaine qu’on vient de remplir');
    await d.tap('[data-action="kt-plan-template-save"]'); await put(d, '[data-kt-template-name]', 'Semaine normale'); await d.tap('[data-action="kt-plan-template-confirm"]', { after: 900 });
    await d.tap('[data-action="kt-period-nav"]', { nth: 1, after: 900 });
    assert.deepEqual(await week(), Array(7).fill('·'), 'la semaine d’après est vide');
    assert.equal(await openTools(), true, 'les outils restent ouverts quand la page se redessine (changement de semaine, pointage)');
    assert.deepEqual(await d.page.$$eval('[data-kt-template-select] option', (all) => all.map((o) => o.text)), ['Semaine normale'], 'le modèle est choisi d’office');
    await d.tap('[data-action="kt-plan-template-apply"]', { after: 900 });
    assert.deepEqual(await week(), Array(7).fill('09:00 17:00'), 'le modèle remplit la semaine : ' + await toasts(d));
    assert.deepEqual(d.errors, []);
  });

  await shop.S.run('facture · sans ICE, « Renseigner l’ICE » ouvre la fiche puis ramène à la facture, qui part avec le numéro', async (t) => {
    const d = await shop.dashboard(t, 'laptop');
    await d.tap('[data-action="invoicing"]', { after: 900 });
    await d.tap('[data-inv-act="new"]', { after: 700 });
    await put(d, '#inv-f-name', 'Hôtel Atlas Test'); await put(d, '[data-l="desc"]', 'Repas de groupe'); await put(d, '[data-l="unit"]', '1500');
    await d.tap('[data-inv-act="issue-composer"]', { after: 700 });
    assert.match(await d.text('[data-sheet-notice]'), /ICE/, 'on le dit avant d’émettre, pas après');
    await d.tap('[data-sheet-ice]', { after: 900 });
    assert.ok(await d.until(() => document.activeElement?.dataset?.f === 'ice'), 'la fiche s’ouvre sur le champ');
    const seed = '0012345670000'; const ice = seed + String(97 - Number(BigInt(seed + '00') % 97n)).padStart(2, '0');
    await put(d, '.kiwi-modal [data-f="ice"]', ice);
    await d.tap('.kiwi-modal [data-save]', { after: 1200 });
    assert.ok(await d.until(() => document.querySelector('#inv-f-name')?.value === 'Hôtel Atlas Test' && !!document.querySelector('#inv-f-name').offsetParent), 'la facture revient, avec ce qui était écrit');
    await d.tap('[data-inv-act="issue-composer"]', { after: 700 });
    assert.equal(await d.see('[data-sheet-ice]'), false, 'plus rien ne manque');
    await d.tap('[data-sheet-ok]', { after: 1800 });
    const issued = () => shop.sql("SELECT number, seller FROM invoice_docs WHERE merchant = ? AND number IS NOT NULL", shop.merchant);
    const t0 = Date.now(); while (!issued().length && Date.now() - t0 < 8000) await sleep(200);
    assert.match(JSON.stringify(issued()), new RegExp(ice), 'la facture émise porte le numéro');
    assert.deepEqual(d.errors, []);
  });
} finally { await shop.stop(); }
await shop.S.finish();
