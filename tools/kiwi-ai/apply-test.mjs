/* Kiwi AI · appliquer, dans un vrai navigateur : un doigt sur le bouton, la caisse d'essai, et retour.
 *
 *   node tools/kiwi-ai/apply-test.mjs
 *
 * Les vraies recherches, la vraie route d'écriture, une caisse d'essai qui reçoit les prix (preview.mjs).
 * Ce qui compte : rien ne part avant le geste, rien ne part deux fois, un prix changé entre-temps n'est
 * pas écrasé, et l'écran ne dit « c'est fait » que si le serveur a relu le nouveau prix. */
import assert from 'node:assert/strict';
import { openPreview, writeTill } from './preview.mjs';

const V = await openPreview(), db = V.L.db, atlas = V.L.shops.atlas.merchant, nour = V.L.shops.nour.merchant, nap = (ms) => new Promise((r) => setTimeout(r, ms));
const menu = () => JSON.parse(db.prepare('SELECT data FROM menus WHERE merchant = ?').get(atlas).data).items, priceOf = (name) => menu().find((i) => i.name === name).price, onSale = (name) => menu().find((i) => i.name === name).avail !== false;
const book = () => JSON.parse(db.prepare("SELECT data FROM store_docs WHERE merchant = ? AND feature = 'expenses'").get(atlas).data).list, memo = () => JSON.parse(db.prepare("SELECT data FROM store_docs WHERE merchant = ? AND feature = 'kiwiai'").get(atlas).data);
const sent = (id) => V.till.got.filter((g) => g.rows.some((r) => r.name === id)).length;
const kit = (p) => ({
  text: () => p.in((root) => (root.querySelector('.talk .it:last-child') || root).innerText.replace(/[\u202f\u00a0]/g, ' ')), press: (label) => p.in((root, app, l) => { const b = [...root.querySelectorAll('.it:last-child .card button')].filter((x) => x.innerText.trim().startsWith(l) && x.offsetWidth); if (!b.length) throw new Error('pas de bouton « ' + l + ' » : ' + [...root.querySelectorAll('.it:last-child .card button')].map((x) => x.innerText).join(' | ')); b[b.length - 1].click(); }, label),
  until: async (re, ms = 9000) => { const t0 = Date.now(); let t = ''; while (Date.now() - t0 < ms) { t = await kit(p).text(); if (re.test(t)) return t; await nap(60); } throw new Error(`« ${re} » n'arrive pas. À l'écran : ${t.slice(0, 500)}`); }, clean: () => assert.deepEqual(p.errors, []),
});
let n = 0, bad = 0; const jobs = [], test = (name, fn) => jobs.push([name, fn]);

test('un prix : rien avant le bouton, puis en caisse, puis comme avant', async () => {
  const p = await V.page({ pace: 0.2 }), k = kit(p), name = 'Tajine poulet citron'; await p.ask('mets le tajine poulet citron à 78', true); assert.equal(sent(name), 0); assert.equal(priceOf(name), 72);
  await p.ask('ok merci'); assert.match(await k.text(), /Rien n’est encore changé/); assert.equal(sent(name), 0, '« ok merci » ne change rien');
  await p.ask('mets le tajine poulet citron à 78'); await k.press('Mettre ce prix'); await k.until(/C’est fait/); assert.equal(priceOf(name), 78); assert.equal(sent(name), 1);
  await k.press('Annuler'); await k.until(/Tout est comme avant/); assert.equal(priceOf(name), 72); await k.press('Remettre'); await k.until(/C’est fait/); assert.equal(priceOf(name), 78); k.clean();
});
test('« applique » et « annule » tapés valent le bouton', async () => {
  const p = await V.page({ pace: 0.2 }), k = kit(p), name = 'Kefta grillée', was = priceOf(name); await p.ask(`mets la kefta grillée à ${was + 5}`); await p.ask('oui, applique', false); await k.until(/C’est fait/); assert.equal(priceOf(name), was + 5);
  await p.ask('annule', false); await k.until(/Tout est comme avant/); assert.equal(priceOf(name), was); assert.equal(sent(name), 2); k.clean();
});
test('deux doigts sur le bouton : une seule écriture', async () => {
  const p = await V.page({ pace: 0.2 }), k = kit(p), name = 'Pastilla au poisson', was = priceOf(name); await p.ask(`mets la pastilla au poisson à ${was + 4}`); await p.in((root) => { const b = [...root.querySelectorAll('.it:last-child .act .btn')].pop(); b.click(); b.click(); }); await k.until(/C’est fait/); assert.equal(sent(name), 1); assert.equal(priceOf(name), was + 4); k.clean();
});
test('le prix a bougé pendant ce temps : Kiwi n’y touche pas et le dit', async () => {
  const p = await V.page({ pace: 0.2 }), k = kit(p), name = 'Omelette fromage', it = menu().find((i) => i.name === name); await p.ask(`mets l’omelette fromage à ${it.price + 3}`); writeTill(db, atlas, 'price', [{ id: it.id, to: it.price + 1 }]);
  await k.press('Mettre ce prix'); const t = await k.until(/Rien n’a changé/); assert.match(t, new RegExp(`${it.price + 1} MAD`)); assert.equal(sent(name), 0); assert.equal(priceOf(name), it.price + 1); await k.press('Recalculer'); await k.until(new RegExp(`passe de ${it.price + 1} à`)); k.clean();
});
test('plusieurs prix : seuls ceux qui restent cochés partent', async () => {
  const p = await V.page({ pace: 0.2 }), k = kit(p), drinks = () => Object.fromEntries(menu().filter((i) => /Thé|Café|Nous|Jus|Eau|Soda/.test(i.name)).map((i) => [i.name, i.price])), was = drinks(); await p.ask('augmente toutes les boissons de 10 %'); const tot = () => p.in((root) => root.querySelector('.it:last-child .big').innerText); const before = await tot();
  await p.in((root) => [...root.querySelectorAll('.it:last-child .picks button.row')].find((b) => /Café noir/.test(b.innerText)).click()); assert.notEqual(await tot(), before, 'le total suit ce qui est coché'); await k.press('Mettre ces'); await k.until(/C’est fait/);
  assert.equal(priceOf('Café noir'), was['Café noir'], 'décoché : intact'); assert.ok(priceOf('Thé à la menthe') > was['Thé à la menthe']); await k.press('Annuler'); await k.until(/Tout est comme avant/); assert.deepEqual(drinks(), was, 'tout revient'); k.clean();
});
test('la caisse n’a rien reçu : « enregistré ici », pas « c’est fait »', async () => {
  const p = await V.page({ pace: 0.03 }), k = kit(p), name = 'Brochettes de poulet', was = priceOf(name); await p.ask(`mets les brochettes de poulet à ${was + 6}`); await p.evaluate(() => { const f = window.fetch; window.fetch = (u, o) => (String(u).endsWith('/__till') ? Promise.resolve(new Response('{}')) : f(u, o)); });
  await k.press('Mettre ce prix'); const t = await k.until(/Enregistré ici/); assert.ok(!/C’est fait/.test(t)); assert.equal(priceOf(name), was); k.clean();
});
test('refus, droit manquant, pas de tableau de bord : une phrase claire, et rien n’est écrit', async () => {
  const name = 'Burger Atlas', was = priceOf(name), q = `mets le burger atlas à ${was + 2}`;
  const a = await V.page({ pace: 0.03 }); await a.evaluate(() => { const f = window.fetch; window.fetch = (u, o) => (String(u).endsWith('/__till') ? Promise.resolve(new Response('{}', { status: 500 })) : f(u, o)); }); await a.ask(q); await kit(a).press('Mettre ce prix'); await kit(a).until(/l’enregistrement n’est pas passé/); assert.ok(await a.in((root) => !!root.querySelector('.it:last-child .act .btn.solid')), 'on peut réessayer');
  const b = await V.page({ pace: 0.03 }); await b.evaluate(() => { window.__stop = 'right'; const f = window.fetch; window.fetch = (u, o) => (String(u).endsWith('/__till') ? Promise.resolve(new Response('{}')) : f(u, o)); }); await b.ask(q); await kit(b).press('Mettre ce prix'); await kit(b).until(/pas le droit/);
  const c = await V.page({ host: false }); await c.ask(q); await kit(c).press('Mettre ce prix'); await kit(c).until(/pas changer les prix d’ici/); assert.equal(priceOf(name), was);
});
test('retirer un article, puis le remettre', async () => {
  const p = await V.page({ pace: 0.2 }), k = kit(p); await p.ask('retire le soda de la carte'); await k.press('Retirer de la vente'); await k.until(/ne le propose plus/); assert.equal(onSale('Soda'), false); await k.press('Annuler'); await k.until(/Tout est comme avant/); assert.equal(onSale('Soda'), true); k.clean();
});
test('la boutique : la même chose sur le catalogue', async () => {
  const p = await V.page({ shop: 'nour', pace: 0.2 }), k = kit(p), cat = () => JSON.parse(db.prepare('SELECT data FROM catalogs WHERE merchant = ?').get(nour).data).products.filter((x) => /^Abaya/.test(x.name)).map((x) => x.priceMAD), was = cat(); await p.ask('fais une promo de 20 % sur les abayas'); await k.press('Mettre ces 3 prix'); await k.until(/C’est fait/);
  assert.deepEqual(cat(), was.map((v) => Math.round(v * 0.8 * 2) / 2)); await k.press('Remettre les anciens prix'); await k.until(/Tout est comme avant/); assert.deepEqual(cat(), was); k.clean();
});
test('une dépense se corrige avant d’être enregistrée, une seule fois', async () => {
  const p = await V.page(), k = kit(p); await p.ask('j’ai payé 480 dh au plombier hier'); await p.in((root) => { const i = root.querySelector('.it:last-child .spend input'); i.value = '495,50'; i.dispatchEvent(new Event('input', { bubbles: true })); }); await k.press('Enregistrer la dépense'); await k.until(/Elle est dans vos dépenses/);
  const L = book().filter((x) => x.amountCents === 49550); assert.equal(L.length, 1, 'une seule ligne'); const r = L[0]; assert.deepEqual([r.amountCents, r.category, r.method, r.date, r.note], [49550, 'repairs', 'cash', '2026-12-23', 'Plombier']); await k.press('Annuler'); await k.until(/Tout est comme avant/); assert.equal(book().find((x) => x.id === r.id).deleted, true); k.clean();
});
test('au-delà de 5 000 MAD, Kiwi demande comment c’est payé', async () => {
  const p = await V.page(), k = kit(p); await p.ask('j’ai payé 5200 dh de loyer'); assert.match(await k.text(), /Choisissez comment vous avez payé/); assert.equal(await p.in((root) => [...root.querySelectorAll('.it:last-child .act .btn')].some((b) => b.offsetWidth)), false, 'pas de bouton tant que ce n’est pas dit');
  await p.in((root) => { const s = [...root.querySelectorAll('.it:last-child .spend select')][1]; s.value = 'transfer'; s.dispatchEvent(new Event('input', { bubbles: true })); }); await k.press('Enregistrer la dépense'); await k.until(/Elle est dans vos dépenses/); const r = book().find((x) => x.note === 'Loyer' && x.amountCents === 520000 && String(x.id).startsWith('kai')); assert.deepEqual([r.method, r.category], ['transfer', 'rent']); k.clean();
});
test('un rappel, puis « fait » depuis l’accueil ; un objectif gardé', async () => {
  const p = await V.page(), k = kit(p); await p.ask('rappelle-moi aujourd’hui de rappeler le comptable'); await k.press('Me le rappeler'); await k.until(/C’est noté/); assert.equal(memo().reminders.filter((r) => /comptable/.test(r.text)).length, 1);
  await p.ask('fixe un objectif de 260 000 pour janvier'); await k.press('Garder cet objectif'); await k.until(/C’est votre objectif/); assert.equal(memo().goals['2027-01'].amount, 260000);
  const q = await V.page(); await q.in((root) => { const s = [...root.querySelectorAll('.sig')].find((x) => /comptable/.test(x.innerText)); if (!s) throw new Error('le rappel n’est pas à l’accueil : ' + [...root.querySelectorAll('.sig')].map((x) => x.innerText).join(' | ')); const b = [...s.parentNode.querySelectorAll('button')].concat(s).find((x) => x.tagName === 'BUTTON'); b.click(); });
  for (let i = 0; i < 60 && !memo().reminders.find((r) => /comptable/.test(r.text)).done; i++) await nap(50); assert.equal(memo().reminders.find((r) => /comptable/.test(r.text)).done, true); k.clean(); kit(q).clean();
});
test('demain, la conversation rouverte dit « c’est fait », sans second bouton', async () => {
  const p = await V.page({ pace: 0.2 }), k = kit(p), name = 'Couscous du vendredi', was = priceOf(name); await p.ask(`mets le couscous du vendredi à ${was + 2}`); await k.press('Mettre ce prix'); await k.until(/C’est fait/); await p.settle(400); const at = sent(name);
  await p.in((root, app) => { const T = app.mem.talk; app.go('home'); app.mem.talk = null; const id = T.id; app.menu(true); const b = [...root.querySelectorAll('.past button, .menu button')].find((x) => /couscous/i.test(x.innerText)); if (!b) throw new Error('conversation introuvable'); b.click(); }); await p.settle(700);
  assert.match(await k.text(), /C’est fait/); assert.equal(await p.in((root) => [...root.querySelectorAll('.it:last-child .act .btn.solid')].length), 0); assert.equal(sent(name), at); k.clean();
});
test('une facture complétée : la TVA se recalcule sur place', async () => {
  const p = await V.page(), k = kit(p); await p.ask('quelle TVA je dois payer pour novembre ?'); const due = () => p.in((root) => root.querySelector('.it:last-child .card .big').innerText.replace(/\D/g, '')), a = Number(await due());
  await p.in((root) => { const b = [...root.querySelectorAll('.it:last-child .fix, .it:last-child .bill')]; if (!b.length) throw new Error('pas de facture à compléter : ' + root.querySelector('.it:last-child').innerText.slice(0, 600)); const f = b[0], open = f.querySelector('button'); if (!f.querySelector('input') && open) open.click(); });
  await nap(400); await p.in((root) => { const i = root.querySelector('.it:last-child .fixin input'); if (!i) throw new Error('pas de champ : ' + root.querySelector('.it:last-child').innerText.slice(0, 700)); i.value = /ICE/i.test((i.placeholder || '') + (i.getAttribute('aria-label') || '')) ? '001523456000078' : 'DB-2231'; i.dispatchEvent(new Event('input', { bubbles: true })); const b = i.parentNode.querySelector('button'); b.click(); });
  await k.until(/de TVA en plus à récupérer/); assert.ok(Number(await due()) < a, 'à payer baisse'); k.clean();
});

/* Quatre pages à la fois : les essais touchent des articles différents. */
const run = async () => { for (let j; (j = jobs.shift());) { try { await j[1](); n++; console.log('✓', j[0]); } catch (e) { bad++; console.error('✗', j[0], '\n  ', String(e && e.message).slice(0, 900)); } } };
await Promise.all([run(), run(), run(), run()]); await V.stop(); console.log(bad ? `\n${bad} essai(s) en échec sur ${n + bad}.` : `\n${n} essais, tout est juste.`); process.exit(bad ? 1 : 0);
