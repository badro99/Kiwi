/* Une caisse au repos ne réécrit rien.
 *
 * Une horloge qui repose le même « 19:44 » chaque seconde, une pastille réseau qui repose le même
 * « En ligne », un bouton de langue qui repose le même aria-pressed : rien ne se voit, mais chaque
 * écriture réveille les observateurs de la page et lui fait recalculer 490 styles, toute la journée.
 * Ici, sur de vraies caisses (démo, Chromium) laissées tranquilles, aucune écriture ne doit remettre
 * la valeur qui était déjà là. Et sur les rayons, la vignette rétrécie des cartes à étiquette
 * (« stock bas », « épuisé ») vient d'une classe de la carte : une règle `.carte:has(.étiquette)`
 * refaisait le style de toutes les cartes au moindre changement de la page. */
import assert from 'node:assert/strict';
import { harness, demoPage, sleep } from './surface-matrix-lib.mjs';

const QUIET_MS = 7000;
const h = await harness('till-rest');
const check = (yes, msg) => { assert.ok(yes, msg); console.log('  ✓ ' + msg); };

/** Les écritures qui n'ont rien changé pendant `ms`. */
const idle = (page, ms) => page.evaluate(async (ms) => {
  const empty = new Map(), name = (el) => { const p = []; for (let e = el.nodeType === 1 ? el : el.parentNode; e && e.nodeType === 1 && p.length < 3; e = e.parentNode) p.unshift(e.localName + (e.id ? '#' + e.id : '') + (e.classList.length ? '.' + e.classList[0] : '')); return p.join(' > '); };
  const say = (nodes) => [...nodes].map((n) => (n.nodeType === 3 ? n.data : n.outerHTML || '')).join('');
  const seen = new MutationObserver((list) => list.forEach((m) => {
    const same = m.type === 'attributes' ? m.oldValue === m.target.getAttribute(m.attributeName)
      : m.type === 'characterData' ? m.oldValue === m.target.data
        : m.addedNodes.length > 0 && m.removedNodes.length > 0 && say(m.addedNodes) === say(m.removedNodes);
    if (!same) return;
    const key = `${m.type} ${m.attributeName || ''} ${name(m.target)}`; empty.set(key, (empty.get(key) || 0) + 1);
  }));
  seen.observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeOldValue: true, characterData: true, characterDataOldValue: true });
  await new Promise((r) => setTimeout(r, ms)); seen.disconnect();
  return [...empty].map(([k, n]) => `${n} × ${k}`);
}, ms);

for (const [trade, root, card] of [['restaurant', '.shell', ''], ['boutique', '#pos-boutique.is-on', 'bq'], ['maison', '#pos-maison.is-on', 'mz']]) {
  await h.S.run(`${trade} · au repos, rien n'est réécrit`, async (t) => {
    const { ctx, page } = await demoPage(h, 'fr', 'tablet');
    t.defer(() => ctx.close()); t.watch(page);
    // coverage: surface=caisse-boutique locale=fr viewport=tablet
    await page.goto(h.base + '/kiwi-caisse.html', { waitUntil: 'load', timeout: 60000 });
    await page.waitForFunction(() => window.KiwiPosDispatch && window.KiwiCaisseLang, { timeout: 30000 });
    if (card) { await page.evaluate((id) => window.KiwiPosDispatch.unlockById(id), trade); await page.waitForSelector(root, { visible: true, timeout: 20000 }); }
    await sleep(3500);
    const wrote = await idle(page, QUIET_MS);
    check(wrote.length === 0, `${QUIET_MS / 1000} s sans une écriture vide` + (wrote.length ? ' : ' + wrote.join(' | ') : ''));
    if (!card) return;
    /* Le même geste que la fiche article de la caisse : une étiquette « Nouveau » sur deux articles. */
    await page.evaluate((sel) => { const cat = window.KiwiBoutiqueCatalog; [...document.querySelectorAll(sel)].slice(0, 2).forEach((c) => cat.updateProduct(Object.values(c.dataset)[0], { flag: 'Nouveau' })); }, `.${card}-card`);
    await page.waitForFunction((p) => document.querySelectorAll(`.${p}-card .${p}-card-flag`).length >= 2, { timeout: 8000 }, card);
    const cards = await page.evaluate((p) => [...document.querySelectorAll(`.${p}-card`)].map((c) => ({ marked: c.classList.contains('has-flag'), flag: !!c.querySelector(`.${p}-card-flag`), art: Math.round(c.querySelector(`.${p}-card-art`)?.getBoundingClientRect().width || 0) })), card);
    const flagged = cards.filter((c) => c.flag);
    check(cards.length > 5 && flagged.length > 0, `${cards.length} cartes, dont ${flagged.length} à étiquette`);
    check(cards.every((c) => c.marked === c.flag), 'la carte porte la marque si et seulement si elle porte une étiquette');
    check(flagged.every((c) => c.art === 52), 'la vignette d’une carte à étiquette fait 52 px, comme avant');
  });
}

await h.close();
await h.S.finish();
