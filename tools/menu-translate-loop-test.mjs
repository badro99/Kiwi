// La carte est traduite une fois : rouvrir le tableau de bord n'appelle plus Kiwi AI (24 déc. 2026).
//
// Ce jour-là, la page d'un café a rappelé /api/ai/menu-translate toutes les dix
// secondes, trois fois jusqu'au plafond de 120 appels : 6 600 des 10 000 neurones
// gratuits que tous les commerces se partagent. Quatre causes, rejouées ici :
//   · « Espresso » revenait en latin, donc refusé en arabe, donc encore « à traduire » ;
//     la section et le groupe d'options déjà traduits repartaient avec lui, revenaient
//     réécrits, et comptaient comme un progrès : la page se croyait utile et recommençait ;
//   · « déjà demandé » n'était retenu que dans un navigateur ;
//   · la page donnait son identifiant local (v-…) : l'usage se comptait sous un commerce
//     qui n'existe pas, ou sous la boutique du même compte ;
//   · rien, côté serveur, n'arrêtait une liste identique redemandée sans fin.
//
// Le code de la page (assets/restaurant-menu-workspace.js, assets/menu-i18n.js), la route
// de traduction et l'enregistrement de la carte sont les vrais ; seul le modèle est joué.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { fixture } from './server-money-fixture.mjs';
import { makeSession, SESS_COOKIE, operatorToken, operatorIdToken } from '../functions/auth/_lib.js';
import { onRequestPost as translateRoute, translatePrompt, validateTranslation } from '../functions/api/ai/menu-translate.js';
import { onRequestPost as saveRoute } from '../functions/api/menu.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ws = fs.readFileSync(path.join(ROOT, 'assets/restaurant-menu-workspace.js'), 'utf8');
const cut = (from, to) => { const a = ws.indexOf(from), b = ws.indexOf(to, a); assert.ok(a > 0 && b > a, 'found in the page: ' + from.trim()); return ws.slice(a, b); };
const PAGE = /let i18nBusy=false,[^\n]*\n\s*const I18N_BATCH=\d+;/.exec(ws)[0] + '\n'
  + cut('  function i18nChunks(need){', '  function i18nRefreshPanel(){') + cut('  async function ensureTranslations(o){', '  function i18nPanel(){');
const ENGINE = fs.readFileSync(path.join(ROOT, 'assets/menu-i18n.js'), 'utf8');
let checks = 0;
const ok = (v, m, d) => { assert.ok(v, m + (d ? ' · ' + d : '')); checks += 1; };
const copy = (x) => JSON.parse(JSON.stringify(x));

/* Le modèle joué : il laisse ces noms en latin, comme le vrai le 24 décembre, et traduit le reste. */
const KEPT = new Set(['Espresso', 'Flat white', 'Ice Tea']);
const arabic = (name) => (KEPT.has(name) ? name : 'ترجمة ' + name);
function answer(list) {
  return { cats: list.cats.map((c) => ({ id: c.id, name: arabic(c.name), sub: (c.sub || []).map((s) => ({ id: s.id, name: arabic(s.name) })) })),
    items: list.items.map((x) => ({ id: x.id, name: arabic(x.name), desc: x.desc ? 'ترجمة ' + x.desc : '' })),
    opts: list.opts.map((g) => ({ id: g.id, name: arabic(g.name), choices: g.choices.map((c) => ({ id: c.id, name: arabic(c.name) })) })) };
}

/* Un serveur neuf : un compte, un café, un salon de thé, une boutique. */
async function server() {
  const f = await fixture(ROOT), asked = [];
  for (const [slug, type] of [['cafe-atlas', 'cafe'], ['salon-atlas', 'restaurant'], ['boutique-atlas', 'boutique']]) {
    f.sql.prepare("INSERT INTO merchant_config(merchant,account_id,features,name,type,status,till_epoch,updated_ts) VALUES(?,'money-owner','{}',?,?,'active',0,?)").run(slug, slug, type, Date.now());
  }
  const env = f.env, secret = env.AUTH_SECRET;
  const s = { f, asked, reply: answer };
  env.AI = { async run(_model, payload) { const text = payload.messages[1].content, list = JSON.parse(text.slice(text.indexOf('{'))); asked.push(list); return { response: JSON.stringify(s.reply(list)) }; } };
  const cookies = { owner: `${SESS_COOKIE}=${await makeSession('money-owner', secret)}`,
    operator: `kiwi_op=${await operatorToken(secret)}; kiwi_op_id=${await operatorIdToken(secret, 'money-operator')}` };
  const post = (route, url, body, who = 'owner') => route({ env, waitUntil: () => {}, request: new Request('https://kiwi.test' + url, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookies[who] || '' }, body: typeof body === 'string' ? body : JSON.stringify(body) }) });
  s.translate = (body, who) => post(translateRoute, '/api/ai/menu-translate', body, who);
  /* L'enregistrement réel, puis ce qu'un autre navigateur en relit. */
  s.save = async (shop, menu) => {
    const row = f.sql.prepare('SELECT updated_ts FROM menus WHERE merchant=?').get(shop);
    const res = await post(saveRoute, '/api/menu', { merchant: shop, name: shop, type: 'restaurant', data: menu, expectedUpdatedTs: row ? row.updated_ts : 0 });
    assert.equal(res.status, 200, 'the menu is saved');
    return JSON.parse(f.sql.prepare('SELECT data FROM menus WHERE merchant=?').get(shop).data);
  };
  s.booked = () => Object.fromEntries(f.sql.prepare("SELECT merchant, SUM(calls) AS n FROM ai_usage_kind WHERE kind='menutranslate' GROUP BY merchant").all().map((r) => [r.merchant, r.n]));
  s.names = () => f.sql.prepare("SELECT DISTINCT merchant FROM ai_usage_kind").all().map((r) => r.merchant).sort().join();
  return s;
}

/* Un navigateur neuf qui ouvre la carte `menu` d'un commerce : rien en mémoire, rien sur l'appareil. */
function open(s, menu, o = {}) {
  const page = { shop: o.shop || 'cafe-atlas', menu, now: 1_800_000_000_000, timers: [], toasts: [], sent: [] };
  const w = {}, clock = { now: () => page.now }, device = new Map();
  const localStorage = { getItem: (k) => (device.has(k) ? device.get(k) : null), setItem: (k, v) => device.set(k, String(v)) };
  vm.runInNewContext(ENGINE, { window: w, document: { documentElement: { lang: 'fr' } }, localStorage, Date: clock, console });
  const real = w.KiwiMenuI18n;
  const store = { setI18n: (lang, res, opts) => {
    const target = o.unsaved ? copy(page.menu) : page.menu;   // `unsaved` : le magasin refuse l'écriture (tableau de bord verrouillé)
    const n = real.apply(target, lang, res, opts || {}); api.scheduleAutoTranslate(); return n;
  } };
  const deps = {
    window: { KiwiMenuI18n: { ...real, LANGS: ['ar'], langs: () => ['ar'] }, KiwiConfig: { storeSlug: () => page.shop } },
    D: () => page.menu, S: () => store, realSession: () => true, menuLangFeature: () => false, venue: () => 'v-' + page.shop,
    ui: (k) => k, toast: (t) => page.toasts.push(t), i18nRefreshPanel: () => {}, isRestaurant: () => o.restaurant !== false, render: () => {},
    document: { body: { classList: { contains: () => false } } }, Date: clock,
    fetch: async (_url, init) => { page.sent.push(JSON.parse(init.body)); if (page.during) page.during(); return page.server ? page.server() : s.translate(init.body, o.who); },
    setTimeout: (fn) => { page.timers.push(fn); return page.timers.length; }, clearTimeout: () => { page.timers.length = 0; },
  };
  const names = Object.keys(deps);
  const api = new Function(...names, `${PAGE}\nreturn { ensureTranslations, scheduleAutoTranslate };`)(...names.map((n) => deps[n]));
  page.engine = real;
  page.press = () => api.ensureTranslations({ silent: false });
  /* La page reste ouverte : tout ce qui se réarme a le temps de partir, trente fois de suite. */
  page.live = async (rounds = 30) => {
    for (let i = 0; i < rounds && page.timers.length; i++) { page.now += 2600; const fn = page.timers.shift(); const before = page.sent.length; fn(); for (let k = 0; k < 200 && (k < 3 || page.sent.length > before && !page.timers.length); k++) await new Promise((r) => setImmediate(r)); }
    return page;
  };
  page.edit = () => { api.scheduleAutoTranslate(); return page.live(); };
  api.scheduleAutoTranslate();
  return page;
}
const listed = (list) => [...list.cats.flatMap((c) => [c.id, ...(c.sub || []).map((x) => x.id)]), ...list.items.map((x) => x.id), ...list.opts.flatMap((g) => [g.id, ...g.choices.map((x) => x.id)])].join();

/* La carte du café : des noms que le modèle traduit et d'autres qu'il laisse, à chaque étage. */
const cafe = () => ({ seq: 9, stations: [], kitchenId: '',
  cats: [{ id: 'c1', name: 'Cafés', sub: [{ id: 's1', name: 'Flat white' }] }],
  items: [{ id: 'esp', name: 'Espresso', price: 12, catId: 'c1', desc: '' }, { id: 'the', name: 'Thé vert', price: 15, catId: 'c1', desc: 'Menthe fraîche' }],
  opts: [{ id: 'g1', name: 'Boisson froide', choices: [{ id: 'x1', name: 'Ice Tea', price: 0 }, { id: 'x2', name: 'Jus', price: 0 }] }] });

/* 1. La boucle du 24 décembre. */
{
  const s = await server(), page = open(s, cafe());
  await page.live();
  ok(s.asked.length === 1, 'an open dashboard asks once, even when names come back in Latin next to translated sections', `${s.asked.length} calls`);
  ok(page.menu.items[1].i18n.ar.name === 'ترجمة Thé vert' && page.menu.items[1].i18n.ar.desc === 'ترجمة Menthe fraîche' && page.menu.cats[0].i18n.ar.name === 'ترجمة Cafés', 'what came back in Arabic is kept');
  ok(page.engine.status(page.menu.items[0], 'ar') === 'missing' && page.engine.name(page.menu.items[0], 'ar') === 'Espresso', 'the name left in Latin still shows as to translate, and keeps the owner\'s wording on screen');

  /* 2. Rouvrir : le même navigateur, un autre appareil, un an plus tard. */
  const saved = await s.save('cafe-atlas', page.menu);
  for (let i = 0; i < 5; i++) await open(s, copy(saved)).live();
  ok(s.asked.length === 1, 'opening the saved menu in five fresh browsers asks nothing', `${s.asked.length} calls`);
  const again = await s.save('cafe-atlas', { ...saved, langs: ['fr', 'ar', 'en'] });
  await open(s, copy(again)).live();
  ok(s.asked.length === 1, 'and saving the menu again loses none of that memory', `${s.asked.length} calls`);

  /* 3. Un plat ajouté, un plat renommé : une fois chacun, et eux seuls. */
  const edited = open(s, copy(saved));
  edited.menu.items.push({ id: 'jus', name: 'Jus d’orange', price: 20, catId: 'c1', desc: '' });
  await edited.edit();
  ok(s.asked.length === 2 && listed(s.asked[1]) === 'jus', 'a new dish is translated at once, alone', s.asked.slice(1).map(listed).join(' | '));
  edited.menu.items[0].name = 'Espresso double';
  await edited.edit();
  ok(s.asked.length === 3 && listed(s.asked[2]) === 'esp' && edited.menu.items[0].i18n.ar.name === 'ترجمة Espresso double', 'a renamed dish is translated again, alone', s.asked.slice(2).map(listed).join(' | '));
  edited.menu.items[1].name = 'Ice Tea';
  await edited.edit();
  ok(s.asked.length === 4 && edited.engine.status(edited.menu.items[1], 'ar') === 'stale', 'a dish renamed to a name the model keeps is asked once too', `${s.asked.length} calls`);
  await open(s, await s.save('cafe-atlas', edited.menu)).live();
  ok(s.asked.length === 4, 'and none of them comes back at the next opening', `${s.asked.length} calls`);

  /* 4. Le bouton du patron passe toujours, et redemande aussi ce que le modèle avait laissé. */
  const owner = open(s, copy(saved));
  await owner.live();
  await owner.press(); await owner.press(); await owner.press();
  ok(s.asked.length === 7 && s.asked.slice(4).every((l) => listed(l).includes('esp')), 'the owner\'s own button asks every time, for the names left in Latin too', `${s.asked.length} calls`);
  await owner.live();
  ok(s.asked.length === 7, 'and does not start anything behind the owner\'s back', `${s.asked.length} calls`);
}

/* 5. Une section déjà traduite ne sert qu'à porter ce qui manque dedans : sa traduction ne bouge pas. */
{
  const s = await server(), menu = cafe(), page = open(s, menu);
  await page.live();
  const before = JSON.stringify(menu.cats[0].i18n);
  menu.cats[0].sub.push({ id: 's2', name: 'Thés' });
  s.reply = (list) => { const r = answer(list); r.cats.forEach((c) => { c.name = 'صياغة أخرى'; }); return r; };
  await page.edit();
  ok(JSON.stringify(menu.cats[0].i18n) === before && menu.cats[0].sub[1].i18n.ar.name === 'ترجمة Thés', 'translating a new sub-section leaves its section\'s translation as it was');
}

/* 6. Un commerce qui n'est pas un restaurant. */
{
  const s = await server();
  await open(s, cafe(), { shop: 'boutique-atlas', restaurant: false }).live();
  ok(s.asked.length === 0, 'the page of a boutique asks nothing');
  const res = await s.translate({ merchant: 'boutique-atlas', targetLang: 'ar', ...cafe() });
  ok(res.status === 403 && (await res.json()).error === 'not-a-restaurant' && s.asked.length === 0 && s.names() === '', 'the server refuses a boutique before the model, and books nothing', `${res.status} ${s.names()}`);
}

/* 7. L'usage se compte sous le nom du commerce, jamais sous un identifiant de page ni chez le voisin. */
{
  const s = await server(), page = open(s, cafe());
  await page.live();
  ok(page.sent[0].merchant === 'cafe-atlas' && s.names() === '*global*,cafe-atlas' && s.booked()['cafe-atlas'] === 1, 'the page names its shop, and the call is booked there', s.names());
  const dish = (name) => ({ targetLang: 'ar', cats: [], opts: [], items: [{ id: 'p', name }] });
  const owner = await s.translate({ merchant: 'v-cafe-atlas', ...dish('Pain') });
  const operator = await s.translate({ merchant: 'v-salon-atlas', ...dish('Pain') }, 'operator');
  ok(owner.status === 200 && operator.status === 200 && s.names() === '*global*,cafe-atlas,salon-atlas', 'a page opened before this fix (v-…) is booked under the right shop, for the owner and for the operator', s.names());
  const before = s.asked.length;
  ok((await s.translate({ merchant: 'cafe-atlas', ...dish('Sel') }, 'visitor')).status === 401 && s.asked.length === before, 'someone who is not signed in is refused');
  for (const who of ['owner', 'operator']) {
    const res = await s.translate({ merchant: 'v1700000000000', ...dish('Sel') }, who);
    ok(res.status === 401 && s.asked.length === before && s.names() === '*global*,cafe-atlas,salon-atlas', `an unknown shop is refused to the ${who}, not booked under the account's other shop`, `${res.status} ${s.names()}`);
  }
}

/* 8. Le filet du serveur : une vieille page ouverte, ou une liste que le modèle rate toujours. */
{
  const s = await server(), body = { merchant: 'v-cafe-atlas', targetLang: 'ar', ...cafe() };
  const got = [];
  for (let i = 0; i < 12; i++) got.push((await s.translate(body)).status);
  ok(got.join() === '200,200,429,429,429,429,429,429,429,429,429,429' && s.asked.length === 2, 'the same list, sent again and again by an old page, reaches the model twice a day at most', got.join());
  ok(s.booked()['cafe-atlas'] === 2, 'and a refused repeat is not counted as a use', JSON.stringify(s.booked()));
  const other = await s.translate({ ...body, items: [{ id: 'n', name: 'Nouveau' }] });
  const english = await s.translate({ ...body, targetLang: 'en' });
  const neighbour = await s.translate({ ...body, merchant: 'salon-atlas' });
  ok([other, english, neighbour].every((r) => r.status === 200), 'another list, another language and another shop are not held back');
  ok((await s.translate({ ...body, manual: true })).status === 200, 'a person\'s own request goes through');
  /* Une liste que le modèle rend illisible n'empêche pas les suivantes. */
  const t = await server(), menu = cafe();
  menu.items = Array.from({ length: 60 }, (_, i) => ({ id: 'i' + i, name: 'Plat ' + i, price: 1, catId: 'c1', desc: '' }));
  t.reply = (list) => (list.items.some((x) => x.id === 'i0') ? 'illisible' : answer(list));
  for (let i = 0; i < 6; i++) { const p = open(t, menu); await p.live(); }
  const bad = t.asked.filter((l) => l.items.some((x) => x.id === 'i0')).length;
  ok(bad === 2 && menu.items[59].i18n && menu.items[59].i18n.ar.name === 'ترجمة Plat 59' && !menu.items[0].i18n, 'a batch the model always garbles is tried twice, and the rest of the menu still gets translated', `${bad} tries, ${t.asked.length} calls`);
}

/* 9. Une page qui n'arrive pas à garder la réponse ne la redemande pas en boucle. */
{
  const s = await server(), page = open(s, cafe(), { unsaved: true });
  await page.live();
  ok(s.asked.length === 1, 'an answer the page cannot keep is not asked for again while it stays open', `${s.asked.length} calls`);
}

/* 10. Plus de place aujourd'hui, ou une panne : la page attend, puis reprend toute seule. */
for (const [status, body, hours, what] of [[429, { ok: false, error: 'quota' }, 6, 'a spent day'], [500, { ok: false, error: 'server' }, 1 / 6, 'a broken server'], [200, 'illisible', 1 / 6, 'an answer cut short']]) {
  const s = await server(), page = open(s, cafe());
  page.server = () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
  for (let i = 0; i < 20; i++) await page.edit();
  const tries = page.sent.length;
  page.server = null; page.now += hours * 3600e3;
  await page.edit();
  ok(tries === 1 && page.sent.length === 2 && page.menu.items[1].i18n.ar.name === 'ترجمة Thé vert', `after ${what}, the page waits instead of insisting, then finishes the work`, `${tries} tries, ${page.sent.length} in all`);
}

/* 11. Le patron passe à son autre commerce pendant que Kiwi AI répond : les deux cartes ont les mêmes identifiants. */
{
  const s = await server(), first = cafe(), second = cafe(), page = open(s, first);
  page.during = () => { page.during = null; page.shop = 'salon-atlas'; page.menu = second; };
  await page.live(1);
  ok(!second.items[1].i18n && !first.items[1].i18n, 'an answer asked for one shop is never written into the shop opened meanwhile');
  await page.live();
  ok(page.sent.map((b) => b.merchant).join() === 'cafe-atlas,salon-atlas' && second.items[1].i18n.ar.name === 'ترجمة Thé vert', 'the shop now open gets its own translation', page.sent.map((b) => b.merchant).join());
}

/* 12. Le patron renomme un plat pendant que Kiwi AI répond : la réponse portait sur l'ancien nom. */
{
  const s = await server(), page = open(s, cafe());
  page.during = () => { page.during = null; page.menu.items[1].name = 'Café noir'; page.menu.cats[0].sub[0].name = 'Thés'; };
  await page.live();
  ok(page.menu.items[1].i18n.ar.name === 'ترجمة Café noir' && page.menu.cats[0].sub[0].i18n.ar.name === 'ترجمة Thés' && s.asked.length === 2 && listed(s.asked[1]) === 'c1,s1,the', 'a dish renamed during the call does not take the translation of its old name: it is asked again, once', s.asked.slice(1).map(listed).join(' | '));
}

/* 13. Ce qu'on demande au modèle : en arabe, chaque nom s'écrit en arabe. C'est ce qui manquait à « Espresso ». */
{
  const ar = translatePrompt('ar'), es = translatePrompt('es');
  ok(/إسبريسو/.test(ar) && /aucun "name" ne reste en lettres latines/i.test(ar) && !/Conserve les termes culinaires universels/.test(ar), 'the Arabic request asks for every name in Arabic letters, coffee names included');
  ok(/Conserve les termes culinaires universels/.test(es) && !/lettres latines/.test(es) && translatePrompt('ru') !== es, 'a language in Latin letters keeps « Espresso » as it is');
  /* Le 24 décembre, 21 plats sans description en ont reçu une, inventée. Une description traduite s'affiche aux clients. */
  const out = validateTranslation({ items: [{ id: 'a', name: 'كعكة', desc: 'كعكة لذيذة' }, { id: 'b', name: 'شاي', desc: 'نعناع' }] }, { items: [{ id: 'a', name: 'Cake', desc: '' }, { id: 'b', name: 'Thé', desc: 'Menthe' }] });
  ok(out.items[0].desc === '' && out.items[1].desc === 'نعناع', 'a dish without a description never gets one from the model');
  const s = await server(), menu = cafe();
  menu.items.forEach((x) => { x.i18n = { en: { name: x.name, desc: 'Freshly made', h: open(s, cafe()).engine.hash(x.name, x.desc) } }; });
  const kept = (await s.save('cafe-atlas', menu)).items;
  ok(!kept[0].i18n.en.desc && kept[1].i18n.en.desc === 'Freshly made', 'one invented before today no longer reaches the customers, a real one still does');
}
console.log(`✓ menu-translate-loop-test : ${checks} contrôles (une carte traduite ne se redemande pas, ni en boucle, ni à l'ouverture, ni dans un autre navigateur)`);
