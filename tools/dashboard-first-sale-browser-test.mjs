#!/usr/bin/env node
/* Neuf heures du matin, une seule vente encaissée : ce que le patron lit sur son téléphone et son ordinateur.
 *
 * Vu en ligne le 24 décembre 2026, avec une vente de 52 MAD et des salariés au mois :
 * « Prime cost 1 269 % » (juste, et illisible), la phrase « No customers seen in this
 * period » coupée sur l'accueil en anglais, et le bouton de la caisse posé sur le texte
 * qu'on lit, sur un téléphone.
 *
 * Trouvé en l'écrivant : depuis le 22 décembre, sur un appareil neuf, l'équipe lue avant le
 * code (sans salaires, exprès) n'était plus relue après : Équipe, la paie et la marge
 * restaient « non renseigné » jusqu'à la première modification.
 *
 * Tenu ici, sur un vrai tableau de bord et son serveur :
 *   1 · un coût au-dessus des ventes se dit en mots, jamais en milliers de pour cent ;
 *   2 · les salaires sont là dès le code tapé, sur un appareil qui ne les a jamais vus ;
 *   3 · la carte des clients dit sa phrase entière, dans les trois langues ;
 *   4 · le bouton de la caisse s'efface quand on descend, revient quand on remonte. */
import assert from 'node:assert/strict';
import { openShop, sleep } from './shop-world.mjs';

const w = await openShop({ type: 'restaurant', name: 'dashboard-first-sale' });
const team = w.docOf('team');
const salary = (mad) => { for (const m of team.members) if (m.id === 'st_cashier') Object.assign(m, { baseSalary: mad, status: 'active' }); w.doc('team', team); };
/* La paie du jour se compte à mesure que la journée passe (05:00 à 05:00, heure du magasin). Avec 9 000 MAD
 * par mois, une vente de 25 MAD la couvrait encore à 06:30 et le résultat ne passait sous −1 000 % qu'après
 * 03:00 : l'essai changeait de réponse avec l'heure. Une grosse paie dit la même chose à toute heure. */
salary(900000);
w.doc('costs', { items: { e_harira: { cost: 6, at: Date.now() } }, ingredients: [], recipes: {}, charges: [], targets: {}, seq: 0, removed: { items: {}, recipes: {} } });

try {
  await w.S.run('one sale at the till, then the margin page', async (t) => {
    const c = await w.till(t, 'tablet', { printer: true });
    await c.hit('^Ouvrir la caisse$'); await c.keys('500'); await c.hit('.', { sel: '[data-w=commit]', after: 900 });
    await c.hit('.', { sel: '[data-id=takeaway]', after: 700 }); if (await c.see('#vrap-new-order')) await c.tap('#vrap-new-order');
    await c.hit('.', { sel: '.tile[data-item="e_harira"]' }); await c.hit('.', { sel: '#pri' });
    await c.hit('.', { sel: '[data-method=cash]' }); await c.hit('^Exact$'); await c.hit('.', { sel: '[data-w=confirm]', after: 1800 });
    assert.equal(w.sql('SELECT COUNT(*) AS n FROM sales WHERE merchant = ?', w.merchant)[0].n, 1);
    await c.ctx.close();

    t.step('Marge réelle, on the owner’s computer');
    const d = await w.dashboard(t, 'desktop', { nav: 'marge' });
    await d.until(() => /Prime cost/i.test(document.querySelector('.kx-kpi-strip')?.innerText || ''));
    const tile = await d.page.evaluate(() => [...document.querySelectorAll('.kx-kpi')].map((e) => e.innerText.replace(/\s+/g, ' ')).find((x) => /Prime cost/i.test(x)));
    assert.match(tile, /> 100 ?% les ventes ne couvrent pas encore la matière et le personnel/);
    const page = await d.page.evaluate(() => document.querySelector('.dash-genpage').innerText.replace(/[\s\u00a0\u202f]+/g, ' '));
    assert.doesNotMatch(page, /\d \d{3}(,\d)? ?%/, 'no figure in thousands of per cent anywhere on the page');
    assert.match(page, /Résultat net −[\d ,]+ MAD < −100 ?%/, 'the net result says it in words too');
  });
  salary(9000);

  await w.S.run('a new computer has the salaries right after the code, without touching anything', async (t) => {
    const d = await w.dashboard(t, 'desktop', { nav: 'equipe' });
    const page = () => d.page.evaluate(() => document.body.innerText.replace(/[\s\u00a0\u202f]+/g, ' '));
    await d.until(() => /9.000/.test(document.body.innerText), null, 6000);
    assert.match(await page(), /9 000 ?MAD/, 'Équipe : la masse salariale du mois');
    await d.nav('marge'); await d.until(() => /Main d.oeuvre/.test(document.body.innerText));
    assert.match(await page(), /Main d.oeuvre − ?\d/, 'Marge réelle : le personnel est compté');
    assert.equal(w.docOf('team').members.find((m) => m.id === 'st_cashier').baseSalary, 9000, 'la copie du serveur garde le salaire');
  });

  for (const lang of ['fr', 'en', 'ar']) {
    await w.S.run('the customers card says its whole sentence · ' + lang, async (t) => {
      const d = await w.dashboard(t, 'desktop', { lang });
      const said = await d.until(() => { const e = document.querySelector('[data-vexel-client-caption]'); return e && e.textContent.trim() && e.offsetWidth ? e.textContent.trim() : ''; });
      assert.ok(said, 'the card has its sentence');
      const cut = await d.page.evaluate(() => {
        const e = document.querySelector('[data-vexel-client-caption]'), r = document.createRange(); r.selectNodeContents(e);
        const t = r.getBoundingClientRect(), c = e.closest('.vexel-rail-card').getBoundingClientRect();
        return [e.scrollWidth - e.clientWidth, Math.round(Math.max(0, t.right - c.right, c.left - t.left)), Math.round(Math.max(0, t.bottom - c.bottom))];
      });
      assert.deepEqual(cut, [0, 0, 0], said);
    });
  }

  await w.S.run('on a phone the till button steps aside while reading down', async (t) => {
    const d = await w.dashboard(t, 'phone');
    const where = () => d.page.evaluate(() => { const b = document.getElementById('kcl-chip').getBoundingClientRect(); return b.right > 0 ? 'here' : 'aside'; });
    assert.ok(await d.until(() => !!document.getElementById('kcl-chip'))); assert.equal(await where(), 'here');
    const scroll = async (by) => { await d.page.mouse.move(190, 400); await d.page.mouse.wheel({ deltaY: by }); await sleep(700); };
    await scroll(400); assert.equal(await where(), 'aside');
    await scroll(-120); assert.equal(await where(), 'here', 'back as soon as the owner scrolls up');
  });
} finally { await w.stop(); await w.S.finish(); }
