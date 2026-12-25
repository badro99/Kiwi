#!/usr/bin/env node
/* La première visite : un téléphone neuf ouvre chaque page du tableau de bord.
 *
 * Une page se dessine avec ce que l'appareil connaît déjà ; la copie du serveur arrive une
 * seconde après. Sur un téléphone qui n'a jamais vu le commerce, « Affectation des tables »
 * disait « 0 table · Aucune table sur le plan » (12 en vrai) et le disait encore une minute
 * plus tard : seule la page de l'ordinateur se redessinait à la réponse.
 *
 * Vu dans le même balayage, page par page, au doigt :
 *   la barre du bas éclairait « Accueil » sur toutes les pages du menu, avec une bulle « 0 » ;
 *   « Vendus » s'ouvrait avec « 25 déc. » allumé à côté d'« Aujourd'hui » éteint ;
 *   deux cartes se touchaient sur « Retours & échanges » ;
 *   « Tout voir » et ses voisins faisaient 15 à 20 px sous le doigt. */
import assert from 'node:assert/strict';
import { openShop, sleep } from './shop-world.mjs';

const LOOK = () => {
  const seen = (e) => { const r = e.getBoundingClientRect(); return r.width > 2 && r.height > 2 && getComputedStyle(e).visibility !== 'hidden'; };
  const cards = [...document.querySelectorAll('.dash-genpage :is(.kpg-card, .kx-empty, .kx-kpi-strip)')].filter((e) => seen(e) && !e.parentElement.closest('.kpg-card'));
  const touching = cards.slice(1).filter((e, i) => { const a = cards[i].getBoundingClientRect(), b = e.getBoundingClientRect(); return b.top >= a.bottom - 1 && b.top - a.bottom < 8 && b.left < a.right && a.left < b.right; })
    .map((e) => (e.querySelector('h2,h3')?.innerText || e.innerText).replace(/\s+/g, ' ').slice(0, 40));
  const badge = document.querySelector('[data-kw-badge]');
  return {
    wide: document.documentElement.scrollWidth > innerWidth + 1, touching,
    lit: [...document.querySelectorAll('.kw-tab.on')].map((e) => e.dataset.kwTab).join('+'),
    said: [...document.querySelectorAll('.kw-tab[aria-current=page]')].map((e) => e.dataset.kwTab).join('+'),
    zero: !!badge && seen(badge) && badge.textContent.trim() === '0',
  };
};

async function everyPage(w, type) {
  await w.S.run('every page of the menu, opened on a new phone · ' + type, async (t) => {
    const d = await w.dashboard(t, 'phone');
    const pages = await d.page.evaluate(() => [...new Set([...document.querySelectorAll('.sidebar nav a[data-nav]')].filter((a) => !a.hidden && a.style.display !== 'none').map((a) => a.dataset.nav))]);
    assert.ok(pages.length >= 12, 'le menu entier est lu : ' + pages.join(', '));
    const wrong = [];
    for (const p of pages) {
      await d.nav(p); await sleep(400);
      const s = await d.page.evaluate(LOOK), want = p === 'accueil' ? 'accueil' : p === 'transactions' ? 'commandes' : 'menu';
      if (s.wide) wrong.push(`${p} : plus large que l’écran`);
      for (const c of s.touching) wrong.push(`${p} : « ${c} » touche la carte du dessus`);
      if (s.lit !== want || s.said !== want) wrong.push(`${p} : la barre du bas dit « ${s.lit} », le lecteur d’écran « ${s.said} », au lieu de « ${want} »`);
      if (s.zero) wrong.push(`${p} : une bulle « 0 » sur Commandes`);
    }
    assert.deepEqual(wrong, []);
    assert.deepEqual(d.errors, []);
  });
}

const r = await openShop({ type: 'restaurant', name: 'dashboard-first-visit' });
try {
  for (const [lang, all, reading, none] of [['fr', '12 tables 12 sans serveur', 'Lecture du plan de salle…', 'Aucune table sur le plan'], ['en', '12 tables 12 unassigned', 'Reading the floor plan…', 'No tables on the plan yet'], ['ar', '12 طاولة 12 بدون نادل', 'جارٍ قراءة مخطط القاعة…', 'لا توجد طاولات في المخطط بعد']]) {
    await r.S.run('the floor page on a phone that never saw the plan · ' + lang, async (t) => {
      const d = await r.dashboard(t, 'phone', { lang });
      await d.page.evaluate(() => {
        window.__told = new Set();
        new MutationObserver(() => { const p = document.querySelector('.dash-genpage'); if (p) window.__told.add(p.innerText.replace(/[\s\u00a0\u202f]+/g, ' ')); }).observe(document.body, { childList: true, subtree: true, characterData: true });
      });
      await d.nav('tables');
      await d.until((x) => document.querySelector('.dash-genpage')?.innerText.replace(/[\s\u00a0\u202f]+/g, ' ').includes(x), all, 6000);
      const told = await d.page.evaluate(() => [...window.__told]);
      assert.ok(told.at(-1).includes(all), 'le plan du serveur est là, sans revenir sur la page : ' + told.at(-1).slice(0, 160));
      assert.deepEqual(told.filter((x) => x.includes(none)), [], 'jamais « aucune table » pendant la lecture');
      assert.ok(told.some((x) => x.includes(reading)), 'la page dit qu’elle lit');
    });
  }

  await r.S.run('« Tout voir » takes a finger, not a pin', async (t) => {
    const d = await r.dashboard(t, 'phone');
    if (await d.see('.dash-more-toggle')) await d.tap('.dash-more-toggle', { after: 900 });
    const links = await d.page.evaluate(async () => {
      const out = [];
      for (const a of [...document.querySelectorAll('.block-head a')].filter((e) => e.offsetWidth)) {
        a.scrollIntoView({ block: 'center', behavior: 'instant' }); await new Promise((r2) => requestAnimationFrame(() => requestAnimationFrame(r2)));
        const b = a.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2; let n = 0;
        for (let k = -30; k <= 30; k++) if (document.elementFromPoint(x, y + k)?.closest('a') === a) n++;
        out.push([a.innerText.trim(), Math.round(b.height), n]);
      }
      return out;
    });
    assert.ok(links.length >= 4, 'les raccourcis des cartes sont lus : ' + JSON.stringify(links));
    assert.deepEqual(links.filter(([, , zone]) => zone < 38), [], 'chaque raccourci se touche sur 38 px au moins');
  });

  await everyPage(r, 'restaurant');
} finally { await r.stop(); }
const first = await r.S.finish({ exit: false });

const b = await openShop({ type: 'boutique', name: 'dashboard-first-visit-boutique' });
try {
  await b.S.run('« Vendus » opens on the button of its period', async (t) => {
    const d = await b.dashboard(t, 'phone', { nav: 'sold' });
    const lit = () => d.page.evaluate(() => [...document.querySelectorAll('.dash-genpage [data-kpg-item][aria-pressed=true]')].map((e) => e.innerText.trim()));
    assert.deepEqual(await lit(), ['Aujourd\'hui']);
    assert.match(await d.text('.dash-genpage'), /Dates/, 'aucune date du jour à côté');

    t.step('« Hier », choisi sur l’accueil, reste la journée d’hier');
    await d.nav('accueil'); await d.page.evaluate(() => window.KiwiDateRange.setDateRange('hier')); await d.nav('sold');
    const [day, ...more] = await lit(); assert.deepEqual(more, []);
    assert.match(day, /^\d{1,2} \S+/, 'une journée, écrite en toutes lettres : ' + day);
  });

  await everyPage(b, 'boutique');
} finally { await b.stop(); }
process.exit((await b.S.finish({ exit: false })) || first);
