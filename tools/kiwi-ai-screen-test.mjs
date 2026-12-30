/* Kiwi AI · l'écran, dans un vrai navigateur : ce qui ne doit jamais se mélanger, ni partir, ni rester.
 *
 *   node tools/kiwi-ai-screen-test.mjs
 *
 * Changer de boutique, une réponse qui arrive trop tard, la permission d'envoyer à l'IA, ce qui part,
 * ce qui reste sur l'appareil, le clavier, et l'accessibilité (axe-core) en clair, en sombre et en arabe. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { openPreview } from './kiwi-ai/preview.mjs';

const V = await openPreview(), atlas = V.L.shops.atlas.merchant, nour = V.L.shops.nour.merchant, nap = (ms) => new Promise((r) => setTimeout(r, ms)), HARD = 'Ça vaut le coup d’ouvrir le lundi matin, tu en penses quoi ?', AXE = fs.readFileSync(new URL('../app/node_modules/axe-core/axe.min.js', import.meta.url), 'utf8');
const text = (p) => p.in((root) => root.querySelector('.view').innerText.replace(/[\u202f\u00a0]/g, ' ')), past = (p) => p.in((root) => [...root.querySelectorAll('.past .pt button:first-child')].map((b) => b.textContent)), stored = (p) => p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('kiwi:ai:')).map((k) => [k, localStorage.getItem(k)]));
const swap = async (p, o) => { await p.evaluate((x) => { window.KiwiAI.open(x); }, o); await p.settle(500); };
/* Les réponses du serveur attendent : on change d'écran pendant ce temps. */
const slow = (p, ms) => p.evaluate((d) => { const f = window.__f || (window.__f = window.fetch); window.fetch = async (u, o) => { const r = await f(u, o); if (d && String(u).endsWith('/api/agent/tool')) await new Promise((k) => setTimeout(k, d)); return r; }; }, ms);
const sentBy = (tag) => V.sent.filter((b) => b.q.includes(tag));
const people = await (async () => { const { openShop } = await import('../functions/api/agent/_shop-data.js'), { NOW } = await import('./kiwi-ai/world.mjs'), s = await openShop(V.L.env, atlas, { now: NOW }); return [...(await s.clients()).map((c) => c.name), ...(await s.team()).members.map((m) => m.name)].filter(Boolean); })();
let n = 0, bad = 0; const jobs = [], test = (name, fn) => jobs.push([name, fn]);

test('changer de boutique : rien de la première ne reste à l’écran, et ses conversations l’attendent', async () => {
  const p = await V.page(); await p.ask('mes meilleures ventes ce mois ?'); assert.match(await text(p), /Tajine|Café|Couscous/); assert.equal((await past(p)).length, 1);
  await swap(p, { merchant: nour, view: 'home' }); assert.deepEqual(await past(p), [], 'pas les conversations d’à côté'); assert.ok(!/Tajine|Couscous|Café noir/.test(await text(p))); await p.ask('mes meilleures ventes ce mois ?'); const t = await text(p); assert.match(t, /Abaya|Caftan|Foulard|Hijab|Robe|Djellaba/); assert.ok(!/Tajine|Couscous/.test(t));
  await swap(p, { merchant: atlas, view: 'home' }); assert.equal((await past(p)).length, 1); assert.equal((await stored(p)).length, 2, 'une étagère par boutique'); assert.deepEqual(p.errors, []);
});
test('une réponse en retard n’atterrit pas dans la boutique d’après', async () => {
  const p = await V.page(); await slow(p, 900); await p.ask('mes meilleures ventes ce mois ?', false); await nap(250); await p.evaluate((m) => { window.KiwiAI.open({ merchant: m, view: 'home' }); }, nour); await nap(1500); await p.settle(400);
  assert.ok(!/Tajine|Couscous|Café noir/.test(await text(p))); assert.equal((await stored(p)).length, 0, 'une réponse coupée n’est pas rangée'); await p.in((root, app) => app.go('talk')); assert.ok(!/Tajine|Couscous/.test(await text(p))); assert.deepEqual(p.errors, []);
});
test('l’accueil en retard non plus', async () => {
  const p = await V.page(); await slow(p, 700); await p.in((root, app) => { app.homeEl = app.homeAsk = null; app.home(); }); await p.evaluate((m) => { window.KiwiAI.open({ merchant: m, view: 'home' }); }, nour); await nap(1700); const t = await text(p); assert.ok(!/Tajine|Couscous|Distrib Boissons/.test(t), t.slice(0, 300)); assert.deepEqual(p.errors, []);
});
test('rouvrir l’accueil ne le recalcule pas à chaque fois ; un enregistrement ou une autre boutique, si', async () => {
  const p = await V.page(); await p.evaluate(() => { window.__homes = []; const f = window.fetch; window.fetch = (u, o) => { if (String(u).endsWith('/api/agent/tool') && /"home"/.test(o.body)) window.__homes.push(JSON.parse(o.body).merchant); return f(u, o); }; });
  const homes = () => p.evaluate(() => window.__homes.length), again = async () => { await p.evaluate(() => { window.__k = document.querySelector('kiwi-ai'); window.KiwiAI.close(); }); await nap(700); await p.evaluate(() => { const k = window.__k; if (k.homeAsk && k.homeAsk.done) k.homeAsk.done = Date.now(); window.KiwiAI.open({ view: 'home' }); }); await p.settle(400); };
  await p.in((root, app) => { app.homeAsk = null; app.home(); }); await p.settle(300); assert.equal(await homes(), 1); await again(); await again(); assert.equal(await homes(), 1, 'rouvert deux fois : la même réponse'); assert.match(await text(p), /1 188/);
  /* Encore en route : on ferme, on rouvre, et c'est la même demande qui répond, avec les droits du patron. */
  await slow(p, 1500); await p.in((root, app) => { app.homeAsk = null; app.home(); }); await nap(100); await again(); assert.equal(await homes(), 2, 'la demande en route sert deux fois'); await nap(1200); assert.equal(await p.in((root, app) => app.x.owner() && !root.querySelector('.k.staff')), true); await slow(p, 0);
  await p.in((root, app) => { app.saved_ = Date.now(); app.home(); }); await p.settle(400); assert.equal(await homes(), 3, 'quelque chose a été enregistré'); await p.in((root, app) => { app.homeAsk.done -= 16e3; app.home(); }); await p.settle(400); assert.equal(await homes(), 4, 'plus de quinze secondes');
  await swap(p, { merchant: nour, view: 'home' }); assert.equal(await p.evaluate(() => window.__homes.at(-1)), nour); assert.equal(await homes(), 5); assert.ok(!/1 188/.test(await text(p))); assert.deepEqual(p.errors, []);
});
test('une réponse coupée par une autre question laisse la place, sans se mélanger', async () => {
  const p = await V.page(); await slow(p, 700); await p.ask('mes meilleures ventes ce mois ?', false); await nap(150); await p.ask('quelle TVA pour novembre ?', false); await nap(2600); const its = await p.in((root) => [...root.querySelectorAll('.it')].map((i) => i.innerText)); assert.equal(its.length, 2); assert.ok(!/14 720/.test(its[0].replace(/[\u202f\u00a0]/g, ' '))); assert.match(its[1].replace(/[\u202f\u00a0]/g, ' '), /14 720/); assert.deepEqual(p.errors, []);
});
test('l’IA : rien ne part avant un oui ; un non est respecté ; rouvrir repasse par le texte', async () => {
  const p = await V.page({ account: 'un@essai.ma' }), q = HARD + ' (permission)'; await p.ask(q); assert.match(await text(p), /Cloudflare|serveurs|envoy/i); assert.equal(sentBy('(permission)').length, 0);
  await p.in((root) => [...root.querySelectorAll('.agree .acts button')][1].click()); await p.settle(600); assert.equal(sentBy('(permission)').length, 0); assert.equal(await p.evaluate(() => localStorage.getItem('kiwiAiCloud:un@essai.ma')), 'off'); await p.ask(HARD + ' (encore)'); assert.equal(await p.in((root) => !!root.querySelector('.agree')), false, 'on ne redemande pas à chaque question'); assert.equal(sentBy('(encore)').length, 0);
  await p.in((root) => [...root.querySelectorAll('.it:last-child button')].find((b) => /Activer l’IA/.test(b.innerText)).click()); await p.settle(600); assert.ok(await p.in((root) => !!root.querySelector('.agree')), 'le texte revient avant tout envoi'); assert.equal(sentBy('(encore)').length, 0); await p.in((root) => [...root.querySelectorAll('.agree .acts button')][0].click()); await p.settle(900); assert.equal(sentBy('(encore)').length, 1);
  /* Un autre compte sur le même appareil : sa propre réponse. */
  await swap(p, { account: 'deux@essai.ma', view: 'home' }); await p.ask(HARD + ' (deux)'); assert.ok(await p.in((root) => !!root.querySelector('.agree'))); assert.equal(sentBy('(deux)').length, 0); assert.deepEqual(p.errors, []);
});
test('ce qui part à l’IA : la question et les phrases, jamais le nom d’un client ou d’un employé', async () => {
  const p = await V.page({ ai: 'on' }); await p.ask('qui me doit de l’argent ?'); await p.ask('mes meilleurs clients ce mois ?'); await p.ask('qui a travaillé hier ?'); await p.ask(HARD + ' (noms) et Samira Chraibi, elle vient encore ?'); const [b] = sentBy('(noms)'), M = V.model.filter((m) => m.q.includes('(noms)')); assert.ok(b && M.length); assert.ok((b.history || []).length >= 2, 'l’IA connaît la conversation');
  const s = M.map((m) => m.body).join('\n'), low = s.toLowerCase(); assert.ok(people.some((name) => JSON.stringify(b).includes(name)), 'le serveur de Kiwi, lui, a reçu des noms : il y a bien quelque chose à cacher'); const leaks = people.flatMap((name) => [name, ...name.split(' ').filter((w) => w.length > 3)]).filter((w) => new RegExp('(?<![\\p{L}])' + w.toLowerCase() + '(?![\\p{L}])', 'u').test(low)); assert.deepEqual(leaks, []); assert.ok(!/\+?212\d{9}|0[67]\d{8}/.test(s), 'ni téléphone'); assert.deepEqual(p.errors, []);
});
test('ce qui reste sur l’appareil : pas de fiche de personnes, rien après une purge, et le gérant a son étagère', async () => {
  const p = await V.page(); await p.ask('qui me doit de l’argent ?'); await p.ask('combien hier ?'); const [[key, raw]] = await stored(p), T = JSON.parse(raw)[0]; assert.ok(key.endsWith(':o')); assert.ok(!/"phone"|\+212/.test(raw)); assert.deepEqual(T.turns[0].cards, []); assert.equal(T.turns[1].cards.length, 1); assert.equal(T.turns[0].again, true);
  await p.evaluate(() => { window.__kiwiTenantPurging = true; localStorage.clear(); }); await p.ask('et avant-hier ?'); assert.deepEqual(await stored(p), [], 'un appareil qui change de commerçant ne réécrit rien'); assert.deepEqual(p.errors, []);
});
test('le clavier : Échap ferme, Entrée envoie, Maj+Entrée va à la ligne, et la page derrière redevient libre', async () => {
  const p = await V.page(); await p.in((root, app) => app.input.focus()); await p.keyboard.type('combien'); await p.keyboard.down('Shift'); await p.keyboard.press('Enter'); await p.keyboard.up('Shift'); await p.keyboard.type('hier ?'); assert.equal(await p.in((root, app) => app.input.value), 'combien\nhier ?'); await p.keyboard.press('Enter'); await p.settle(500); assert.equal(await p.in((root) => root.querySelectorAll('.it').length), 1);
  assert.equal(await p.evaluate(() => document.documentElement.classList.contains('kiwi-ai-open')), true); await p.in((root, app) => app.menu(true)); await p.keyboard.press('Escape'); assert.equal(await p.evaluate(() => !!document.querySelector('kiwi-ai')), true, 'Échap ferme d’abord le volet'); await p.in((root, app) => app.input.focus()); await p.keyboard.press('Escape'); assert.equal(await p.evaluate(() => document.documentElement.classList.contains('kiwi-ai-open')), false, 'la page derrière est libre tout de suite'); await p.waitForFunction(() => !document.querySelector('kiwi-ai'), { timeout: 5000, polling: 50 }); assert.deepEqual(p.errors, []);
});
/* « Quels prix augmenter ? » : la fiche s'ouvre sur les prix, la pastille est dessous, et les autres onglets se touchent toujours. */
test('la fiche de la carte s’ouvre sur l’onglet demandé, au téléphone, à l’ordinateur et en arabe', async () => {
  const seen = (p) => p.in((root) => { const C = [...root.querySelectorAll('.seg[role=tablist]')].filter((s) => s.closest('.view')).pop(), B = [...C.querySelectorAll('[role=tab]')], on = B.filter((b) => b.getAttribute('aria-selected') === 'true'), l = C.querySelector('.lens').getBoundingClientRect(), b = on[0].getBoundingClientRect(), rows = C.parentElement.querySelector('.rows'), c = C.getBoundingClientRect(); return { cut: Math.max(0, c.left - b.left, b.right - c.right), n: on.length, at: B.indexOf(on[0]), off: Math.abs((l.left + l.right) / 2 - (b.left + b.right) / 2), chg: rows.querySelectorAll('.chg').length, rows: rows.children.length }; });
  for (const [o, q, next] of [[{}, 'quels prix je dois augmenter ?', 'et ça me rapporte combien ?'], [{ view: { width: 1280, height: 860, deviceScaleFactor: 1 } }, 'quels prix je dois augmenter ?', 'et je perds combien ?'], [{ lang: 'ar' }, 'ما الأسعار التي يجب أن أرفعها', 'وكم سأربح؟']]) {
    const p = await V.page(o); for (const say of [q, next]) { await p.ask(say); await p.settle(900); const t = await seen(p); assert.deepEqual([t.n, t.at, t.chg], [1, 1, t.rows], `${say} · ${JSON.stringify(t)}`); assert.ok(t.off < 2, `${say} · la pastille est à ${t.off} px`); }
    await p.in((root) => [...root.querySelectorAll('.seg[role=tablist]')].filter((s) => s.closest('.view')).pop().querySelectorAll('[role=tab]')[0].click()); await p.settle(700); const t = await seen(p); assert.deepEqual([t.n, t.at, t.chg], [1, 0, 0], JSON.stringify(t)); assert.deepEqual(p.errors, []);
  }
  /* Le plus petit téléphone : le troisième onglet dépassait de la rangée. Ouvert ou touché, il se voit en entier. */
  const s = await V.page({ view: { width: 320, height: 640, deviceScaleFactor: 1, isMobile: true, hasTouch: true } }); await s.ask('quoi mettre en avant ?'); await s.settle(900); let t = await seen(s); assert.equal(t.at, 2); assert.ok(t.cut < 1 && t.off < 2, JSON.stringify(t));
  for (const i of [3, 0]) { await s.in((root, app, k) => [...root.querySelectorAll('.seg[role=tablist]')].filter((x) => x.closest('.view')).pop().querySelectorAll('[role=tab]')[k].click(), i); await s.settle(1000); t = await seen(s); assert.equal(t.at, i); assert.ok(t.cut < 1 && t.off < 2, JSON.stringify(t)); }
  const p = await V.page(); await p.ask('analyse ma carte'); await p.settle(900); assert.equal((await seen(p)).at, 0, 'toute la carte : le premier onglet, comme avant');
});
test('rien ne dépasse de l’écran, du petit téléphone à l’ordinateur, en français et en arabe', async () => {
  for (const lang of ['fr', 'ar']) { const p = await V.page({ lang, view: { width: 320, height: 640, deviceScaleFactor: 1, isMobile: true, hasTouch: true } }); for (const q of lang === 'fr' ? ['mets toutes les boissons à +5 %', 'quelle TVA pour novembre ?', 'ajoute une dépense de 1200 dh chez Distrib Boissons', 'combien il me reste en novembre ?', 'et si le poulet augmente de 15 % ?'] : ['ارفع أثمنة المشروبات بـ 5%', 'شحال الضريبة على القيمة المضافة ديال نونبر؟', 'أضف مصروف 350 درهم كهرباء']) await p.ask(q);
    for (const w of [320, 375, 768, 1280]) { await p.setViewport({ width: w, height: 800, deviceScaleFactor: 1, isMobile: true, hasTouch: true }); await nap(180); const over = await p.in((root) => { const W = root.querySelector('.stage').getBoundingClientRect(), out = []; for (const e of root.querySelectorAll('.view *')) { const r = e.getBoundingClientRect(); if (r.width && r.height && (r.right > W.right + 1.5 || r.left < W.left - 1.5) && !e.closest('.sr,.glow,.chart,svg,.scroll,.chips,.sk')) out.push(e.className + ' « ' + e.innerText.slice(0, 40) + ' » ' + Math.round(r.left) + '→' + Math.round(r.right)); } return out.slice(0, 4); }); assert.deepEqual(over, [], `${lang} à ${w} px`); }
    assert.deepEqual(p.errors, []); }
});
/* L'accessibilité, mesurée : contraste, noms des boutons, listes, champs. */
for (const [name, o, steps] of [['clair', {}, 1], ['sombre', { dark: true }, 1], ['arabe', { lang: 'ar' }, 0]]) test(`accessibilité · ${name}`, async () => {
  const p = await V.page(o), all = []; await p.evaluate(AXE); const look = async (where) => { await p.settle(700); const r = await p.evaluate(async () => { const r = await window.axe.run(document.querySelector('kiwi-ai'), { resultTypes: ['violations'], runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] }); return r.violations.filter((v) => ['serious', 'critical'].includes(v.impact)).map((v) => v.id + ' × ' + v.nodes.length + ' · ' + v.nodes.slice(0, 3).map((k) => k.target.flat().join(' ') + (v.id === 'color-contrast' ? ' ' + ((k.any[0] || {}).data || {}).contrastRatio + ' ' + ((k.any[0] || {}).data || {}).fgColor + '/' + ((k.any[0] || {}).data || {}).bgColor : '')).join(' ; ')); }); all.push(...r.map((v) => where + ' : ' + v)); };
  await look('accueil'); if (steps) { await p.ask('augmente toutes les boissons de 5 %'); await look('des prix'); await p.ask('ajoute une dépense de 1200 dh chez Distrib Boissons'); await look('une dépense'); await p.ask('quelle TVA pour novembre ?'); await look('la TVA'); await p.in((root, app) => app.menu(true)); await look('le volet'); await p.in((root, app) => app.menu(false)); } await p.in((root, app) => app.go('tax')); await look('impôts'); assert.deepEqual(all, []); assert.deepEqual(p.errors, []);
});

const run = async () => { for (let j; (j = jobs.shift());) { try { await j[1](); n++; console.log('✓', j[0]); } catch (e) { bad++; console.error('✗', j[0], '\n  ', String(e && e.message).slice(0, 2600)); } } };
await Promise.all([run(), run(), run(), run()]); await V.stop(); console.log(bad ? `\n${bad} essai(s) en échec sur ${n + bad}.` : `\n${n} essais, tout est juste.`); process.exit(bad ? 1 : 0);
