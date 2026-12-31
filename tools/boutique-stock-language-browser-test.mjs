#!/usr/bin/env node
/* Caisse boutique en arabe et en anglais · les fenêtres du stock (31 déc. 2026).
 *
 * La page Inventaire suivait la langue, mais pas ce qu'elle ouvre : « Reprise de
 * stock », la fiche d'un article nouveau, un code à rattacher, une réception,
 * une correction, un prix qui change. 94 phrases restaient en français sous les
 * yeux d'une vendeuse qui a choisi l'arabe. La suite joue ce chemin à l'écran
 * et n'accepte plus un mot français, hors les données de la boutique.
 *   node tools/boutique-stock-language-browser-test.mjs */
import assert from 'node:assert/strict';
import { openShop, sleep } from './shop-world.mjs';

const shop = await openShop({ type: 'boutique', name: 'stock-langue', plan: 'pro' });
/* Les données de la boutique, et ce qui s'écrit pareil partout. */
const DATA = /Abayas?|Robes?|Accessoires|Nour|Lina|Foulard|soie|Sac|cabas|cuir|Ceinture|tressée|Nadia|Test|Noir|Beige|Bleu|Marron|Camel|Sans couleur|Divers|Veste|Karim|MAD|Kiwi|EAN|UPC|XXS|XXL|Code ?128|Code ?39|Entrée|TU|Enter/g;
/* Ce qui est affiché et n'a aucune lettre arabe (en arabe), ou porte un mot que seul le français écrit (en anglais). */
const left = (d, lang) => d.page.evaluate((l) => {
  const out = [], shown = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const veil = document.querySelector('.modal-veil.is-open') || document.body;
  const say = (s) => { s = String(s || '').replace(/\s+/g, ' ').trim(); if (/[A-Za-zÀ-ÿ]{3}/.test(s) && (l === 'ar' ? !/[\u0600-\u06FF]/.test(s) : /[àâçéèêëîïôûùœ]|\b(?:le|la|les|un|une|des|du|de|pas|sans|avec|code-barres|scannez|tapez|ajouter|prix|suivant|coût)\b/i.test(s))) out.push(s); };
  const walk = document.createTreeWalker(veil, NodeFilter.SHOW_TEXT);
  for (let n; (n = walk.nextNode());) if (!/^(SCRIPT|STYLE|OPTION)$/.test(n.parentElement.tagName) && shown(n.parentElement)) say(n.data);
  veil.querySelectorAll('[placeholder],[title]').forEach((e) => { if (shown(e)) { say(e.placeholder); say(e.title); } });
  veil.querySelectorAll('option').forEach((o) => say(o.textContent));
  return out;
}, lang).then((all) => [...new Set(all)].filter((s) => /[A-Za-zÀ-ÿ]{3}/.test(s.replace(DATA, ''))));

const START = { ar: 'فتح الصندوق', en: 'Open (?:the )?till' };
for (const lang of ['ar', 'en']) {
  await shop.S.run(`reprise de stock, du premier code au dernier : tout suit la langue (${lang})`, async (t) => {
    const d = await shop.till(t, 'tablet', { lang });
    await d.until((re) => [...document.querySelectorAll('button')].some((b) => b.offsetParent && new RegExp(re, 'i').test(b.textContent)), START[lang]);
    await d.page.evaluate((re) => [...document.querySelectorAll('button')].filter((b) => b.offsetParent && new RegExp(re, 'i').test(b.textContent)).pop().click(), START[lang]);
    await sleep(700); await d.keys('500'); await d.hit('.', { sel: '[data-w=commit]' }); await sleep(900);
    await d.page.evaluate(() => document.querySelector('[data-bq-view=inventaire]').click());
    await d.until(() => !!document.querySelector('#bqi-intake'));
    const faults = [];
    const check = async (where) => { await sleep(350); if (process.env.KIWI_SHOTS) await d.page.screenshot({ path: `${process.env.KIWI_SHOTS}/${lang}-${where.replace(/[^a-zà-ÿ0-9]+/gi, '-')}.png` }); for (const s of await left(d, lang)) faults.push(where + ' : ' + s); };
    const scan = async (code) => { await d.page.evaluate((c) => { const i = document.querySelector('#bqx-code'); i.value = c; document.querySelector('#bqx-go').click(); }, code); await sleep(350); };
    const set = (sel, v) => d.page.evaluate((s, x) => { const e = document.querySelector(s); e.value = x; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }, sel, v);
    const tap = (sel) => d.page.evaluate((s) => document.querySelector(s).click(), sel);

    await tap('#bqi-intake'); await d.until(() => !!document.querySelector('#bqx-code'));
    await check('attente du premier code');
    await scan('12'); await check('code trop court');
    await scan('9' + '1'.repeat(60)); await check('code trop long');
    const base = lang === 'ar' ? '61112345678' : '61112345679';
    await scan(base + '00'); await check('code nouveau');
    await set('#bqx-name', 'Veste Karim ' + lang); await set('#bqx-price', '349'); await set('#bqx-cost', '120'); await set('#bqx-size', 'M'); await set('#bqx-qty', '3');
    await tap('#bqx-save'); await d.until(() => !!document.querySelector('.bqx-log-row')); await check('article créé');
    await scan(base + '17'); await check('code nouveau, après un premier article');
    await tap('#bqx-chain'); await check('autre taille du même article');
    await set('#bqx-size', 'L'); await set('#bqx-qty', '1'); await tap('#bqx-save'); await d.until(() => document.querySelectorAll('.bqx-log-row').length > 1); await check('déclinaison créée');
    await scan(base + '00'); await check('article déjà connu');
    await tap('#bqx-addvar'); await check('déclinaison manquante');
    await set('#bqx-vcode', base + '24'); await check('code de la déclinaison lu'); await tap('[data-inv-x]'); await sleep(300);
    if (!(await d.page.evaluate(() => !!document.querySelector('.modal-veil.is-open #bqx-code')))) { await tap('#bqi-intake'); await d.until(() => !!document.querySelector('#bqx-code')); }
    await scan(base + '00'); await set('#bqx-rqty', '4'); await tap('#bqx-receive'); await d.until(() => !!document.querySelector('#bqx-code')); await check('quatre pièces reçues');
    await scan(base + '00'); await tap('#bqx-fix'); await check('fiche à corriger');
    const price = await d.page.evaluate(() => [...document.querySelectorAll('.modal-veil.is-open input')].find((i) => i.value === '349')?.id); assert.ok(price, 'le prix se corrige ici');
    await set('#' + price, '399'); await d.page.evaluate(() => [...document.querySelectorAll('.modal-veil.is-open .bq-btn.primary')].pop().click()); await d.until(() => !!document.querySelector('#bqx-pyes')); await check('prix à confirmer');
    await tap('#bqx-pyes'); await d.until(() => !!document.querySelector('#bqx-code')); await check('fiche corrigée');
    assert.deepEqual([...new Set(faults)], []);
  });
}
await shop.stop();
process.exit(await shop.S.finish({ exit: false }));
