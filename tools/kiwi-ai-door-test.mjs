/* Kiwi AI · la porte : ce qu'un gérant peut demander, et ce qui ne sort jamais pour lui.
 *
 *   node tools/kiwi-ai-door-test.mjs
 *
 * Chaque outil est lancé sur les deux commerces d'essai, une fois par le patron et une fois par un
 * gérant, à travers la vraie recherche (functions/api/agent/_door.js). */
import assert from 'node:assert/strict';
import { localShops } from './kiwi-ai/shop-local.mjs';
import { NOW, at } from './kiwi-ai/world.mjs';
import { openShop } from '../functions/api/agent/_shop-data.js';
import { lookup } from '../functions/api/agent/_door.js';
import { TOOLS } from '../assets/kiwi-ai/core/tools.mjs';
import { say } from '../assets/kiwi-ai/core/say.mjs';
import { onRequestPost } from '../functions/api/agent/tool.js';
import { makeSession, tillToken, employeeToken, SESS_COOKIE, TILL_COOKIE, EMPLOYEE_COOKIE } from '../functions/auth/_lib.js';

const L = await localShops(), S = {}; for (const k of ['atlas', 'nour']) S[k] = await openShop(L.env, L.shops[k].merchant, { now: NOW });
const OWNER = { owner: true }, MANAGER = { owner: false, may: async () => true }, asked = []; const only = (...ok) => ({ owner: false, may: async (p) => { asked.push(p); return ok.includes(p); } });
const CASES = {
  sales: [{ period: '2026-11' }, { period: '2026-11', by: 'item', order: 'best' }, { period: '2026-11', by: 'category' }, { period: '2026-11', item: 'tajine poulet citron' }, { period: '2026-11', item: 'abaya nour' }, { period: '2026-11', per: 'day' }, { period: '2026-11', per: 'week' }, { period: '2026-11', by: 'weekday' }, { period: '2026-11', by: 'hour' }, { period: '2026-11', by: 'method' }, { period: '2026-11', by: 'seller' }, { period: '2026-11', by: 'ticket' }], why_changed: [{ period: '2026-11' }, { period: 'yesterday' }],
  stock: [{ what: 'order' }, { what: 'low' }, { item: 'poulet' }, { item: 'abaya nour' }], cancellations: [{ period: '2026-12' }], customers: [{ what: 'best' }, { what: 'lost' }, { what: 'debts' }, { what: 'count' }, { what: 'today' }], shop_info: [{ what: 'staff' }, { what: 'on_shift' }, { what: 'menu' }, { what: 'hours' }, { what: 'drawer' }], forecast: [{ period: 'tomorrow' }, { period: '2027-01' }], goal: [{ month: '2027-01' }],
  today_list: [{}], home: [{}], change: [{ kind: 'price', items: ['tajine poulet citron'], new_price: 85 }, { kind: 'promo', items: ['abaya perle'], percent: 20 }, { kind: 'hide', items: ['soda'] }, { kind: 'show', items: ['soda'] }, { kind: 'price', items: ['tajine poulet citron'], percent: 5 }, { kind: 'price', category: 'boissons', add: 2 }, { kind: 'price', items: ['abaya nour'], add: 10 }], message: [{ kind: 'supplier_order' }, { kind: 'debt' }, { kind: 'win_back' }], how_to: [{ topic: 'price' }, { topic: 'drop_expense' }, { topic: 'count_stock' }, { topic: 'tables' }], calc: [{ expression: '1+1' }], tax_rule: [{ topics: ['receipt'] }],
};
/* Les noms de champs qui disent un coût, une marge, une paie, un impôt ou la valeur du stock. */
const SECRET = /cost|margin|profit|payroll|salar|stock_value|money|retail|unit_price|clearance|sleeping|^(due|regime|dead|before|after|left|left_per_unit_after|goods_to_buy|used_pct|cap|effect_per_month_if_same_quantity)$/;
const OK = { home: ['before'], today_list: ['before'], sales: ['before'], goal: ['left'] };   // « before » : le mois d'avant ; « left » : ce qui reste avant l'objectif. « after » ne passe qu'en mots (« hors de la carte »).
const walk = (v, path, out) => { if (Array.isArray(v)) v.forEach((x) => walk(x, path, out)); else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { out.push([k, x]); walk(x, path + '.' + k, out); } return out; };
let n = 0; const test = async (name, fn) => { await fn(); n++; console.log('✓', name); };

await test('un gérant ne reçoit ni coût, ni marge, ni impôt, ni valeur de stock, quel que soit l’outil', async () => {
  for (const [tool, list] of Object.entries(CASES)) for (const args of list) for (const k of ['atlas', 'nour']) {
    const own = await lookup(S[k], tool, args, 'fr', OWNER), r = await lookup(S[k], tool, args, 'fr', MANAGER);
    if (own.ask) { assert.equal(r.ask, own.ask); continue; }
    assert.ok(r.facts || r.card, `${tool} répond au gérant`);
    for (const [key, v] of walk({ f: r.facts, c: r.card }, '', [])) if (SECRET.test(key) && !(OK[tool] || []).includes(key) && v != null && !(key === 'after' && typeof v === 'string')) assert.fail(`${tool} ${JSON.stringify(args)} (${k}) montre « ${key} » = ${JSON.stringify(v)}`);
    /* La même chose par la valeur : un chiffre du patron ne sort pas non plus sous un autre nom. */
    const has = walk({ f: own.facts, c: own.card }, '', []).filter(([, v]) => typeof v === 'number' && (Math.abs(v) >= 10 || !Number.isInteger(v))), secret = new Set(has.filter(([key]) => SECRET.test(key) && !(OK[tool] || []).includes(key)).map(([, v]) => v)); for (const [key, v] of has) if (!SECRET.test(key)) secret.delete(v);
    for (const [key, v] of walk({ f: r.facts, c: r.card }, '', [])) if (secret.has(v)) assert.fail(`${tool} ${JSON.stringify(args)} (${k}) montre un chiffre du patron sous « ${key} » : ${v}`);
  }
});
await test('les signaux du patron (factures, impôts, fournisseurs, annulations) ne sont ni dans la fiche ni dans les faits', async () => {
  for (const k of ['atlas', 'nour']) for (const tool of ['today_list', 'home']) {
    const own = await lookup(S[k], tool, {}, 'fr', OWNER), r = await lookup(S[k], tool, {}, 'fr', MANAGER), ids = (x) => [...new Set(walk({ a: x.facts, b: x.card }, '', []).filter(([key]) => key === 'id').map(([, v]) => v))];
    for (const id of ['bills', 'tax', 'ceiling', 'supplier', 'voids', 'menu', 'sleeping']) assert.ok(!ids(r).includes(id), `${tool} montre ${id} au gérant`); assert.ok(ids(own).length > ids(r).length);
  }
});
await test('ce qui est au patron se refuse, et des réglages déguisés en texte ne passent pas', async () => {
  for (const [tool, args] of [['profit', {}], ['item', { item: 'soda' }], ['menu_review', {}], ['margin_trend', {}], ['expenses', {}], ['supplier_prices', {}], ['cash_ahead', {}], ['team', {}], ['salary', { net: 4000 }], ['taxes', { what: 'vat' }], ['file', { kind: 'payroll' }], ['stock', { what: 'value' }], ['stock', { what: 'dead' }], ['stock', '{"what":"value"}'], ['sales', { by: 'item', order: 'margin' }], ['sales', '{"by":"item","order":"margin"}'], ['change', { kind: 'expense', amount: 5 }], ['change', '{"kind":"expense","amount":5}'], ['change', { kind: 'goal', amount: 5 }], ['change', { kind: 'note', text: 'x' }], ['change', { kind: 'reminder', text: 'x', date: 'tomorrow' }], ['change', { kind: 'pay', supplier: 'Distrib Boissons' }], ['change', { kind: 'owe', supplier: 'Distrib Boissons', amount: 500 }], ['change', { kind: 'price', items: ['tajine poulet citron'], target_margin_pct: 70 }], ['change', { kind: 'price', ingredient: 'poulet', percent: 15 }], ['change', '{"kind":"price","items":["soda"],"target_margin_pct":70}'], ['owed', {}], ['cheques', {}], ['memory', {}], ['memory', { about: 'vendredi' }], ['file_data', { kind: 'vat' }], ['change', {}], ['toString', {}], ['__proto__', {}], ['constructor', {}]]) assert.equal((await lookup(S.atlas, tool, args, 'fr', MANAGER)).ask, 'owner-only', `${tool} ${JSON.stringify(args)}`);
  for (const t of Object.keys(TOOLS)) if (!CASES[t]) assert.equal((await lookup(S.atlas, t, { what: 'vat', item: 'soda', kind: 'payroll', net: 1 }, 'fr', MANAGER)).ask, 'owner-only', t + ' est fermé tant que personne ne l’ouvre');
});
await test('relire un prix avant de l’appliquer : le prix et rien du coût, et pas sans le droit', async () => {
  for (const k of ['atlas', 'nour']) {
    const own = await lookup(S[k], 'change', { kind: 'price', items: [k === 'atlas' ? 'tajine poulet citron' : 'abaya nour'], add: 5 }, 'fr', OWNER), ids = own.card.rows.map((r) => r.id); assert.ok(ids.length);
    const r = await lookup(S[k], 'now', { ids }, 'fr', only('catalog.price')); assert.equal(r.card.rows.length, ids.length); for (const [key, v] of walk(r, '', [])) assert.ok(!SECRET.test(key) || v == null, `« ${key} » sort avec le prix`);
    assert.equal((await lookup(S[k], 'now', { ids }, 'fr', only('reports.revenue'))).ask, 'owner-only'); assert.equal((await lookup(S[k], 'now', { ids }, 'fr', null)).ask, 'owner-only');
  }
  asked.length = 0;
});
await test('un droit retiré par le patron ferme la recherche', async () => {
  assert.equal((await lookup(S.atlas, 'sales', { period: 'today' }, 'fr', only())).ask, 'owner-only'); assert.ok((await lookup(S.atlas, 'sales', { period: 'today' }, 'fr', only('reports.revenue'))).facts);
  assert.equal((await lookup(S.atlas, 'change', CASES.change[0], 'fr', only('reports.revenue', 'catalog.edit'))).ask, 'owner-only'); assert.ok((await lookup(S.atlas, 'change', CASES.change[0], 'fr', only('catalog.price'))).facts);
  assert.equal((await lookup(S.atlas, 'message', { kind: 'supplier_order' }, 'fr', only('customers.edit'))).ask, 'owner-only'); assert.equal((await lookup(S.atlas, 'home', {}, 'fr', { owner: false })).ask, 'owner-only'); assert.equal((await lookup(S.atlas, 'sales', {}, 'fr', null)).ask, 'owner-only');
  assert.deepEqual([...new Set(asked)].sort(), ['catalog.price', 'purchases.create', 'reports.revenue']);
});
await test('la vraie route : qui entre, et chez qui (sessions signées, caisse, employé, voisin, palier, droit retiré)', async () => {
  const KEY = 'banc-porte-kiwi-ai-secret-0001', env = { ...L.env, AUTH_SECRET: KEY }, shop = L.shops.atlas.merchant, sid = (c) => c.repeat(32), db = L.db;
  const post = (cookie, calls, merchant = shop) => onRequestPost({ env, request: new Request('https://kiwi.test/api/agent/tool', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify({ merchant, lang: 'fr', calls }) }) });
  const sess = async (acc, s) => `${SESS_COOKIE}=${await makeSession(acc, KEY, 0, s)}`, SALES = [{ name: 'sales', args: { period: 'today' } }], both = [...SALES, { name: 'profit', args: {} }, { name: 'taxes', args: { what: 'vat' } }];
  db.prepare('INSERT INTO staff_pins (id, merchant, pin, name, role, created_ts) VALUES (?,?,?,?,?,?)').run('pin-banc', shop, 'sans-code', 'Sara Banc', 'Manager', NOW);
  for (const [s, tier] of [['a', 'manager'], ['c', 'reception']]) db.prepare('INSERT INTO session_tiers (sid, account_id, tier, staff_id, updated_ts) VALUES (?,?,?,?,?)').run(sid(s), 'acc-atlas', tier, 'pin-banc', NOW);
  db.prepare('INSERT INTO session_locks (sid, account_id, locked_ts) VALUES (?,?,?)').run(sid('d'), 'acc-atlas', NOW);
  for (const [who, cookie] of [['personne', ''], ['une caisse appairée', `${TILL_COOKIE}=${await tillToken(KEY, shop)}`], ['un employé', `${EMPLOYEE_COOKIE}=${await employeeToken(KEY, { merchant: shop, staffId: 'x' })}`], ['le patron d’à côté', await sess('acc-nour', sid('e'))], ['la réception', await sess('acc-atlas', sid('c'))], ['un tableau de bord verrouillé', await sess('acc-atlas', sid('d'))], ['une session mal signée', `${SESS_COOKIE}=${await makeSession('acc-atlas', KEY + 'x', 0, sid('b'))}`]]) {
    const r = await post(cookie, both), b = await r.json(); assert.equal(r.status, 403, who + ' n’entre pas'); assert.ok(!b.results, who + ' ne reçoit rien');
  }
  const own = await (await post(await sess('acc-atlas', sid('b')), both)).json(); assert.ok(own.owner && own.results.every((r) => r.facts), 'le patron a tout');
  const elsewhere = await post(await sess('acc-atlas', sid('b')), SALES, L.shops.nour.merchant); assert.equal(elsewhere.status, 403, 'le patron n’ouvre pas la boutique du voisin');
  const mgr = async () => (await (await post(await sess('acc-atlas', sid('a')), both)).json()); let m = await mgr(); assert.equal(m.owner, false); assert.ok(m.results[0].facts); assert.deepEqual(m.results.slice(1).map((r) => r.ask), ['owner-only', 'owner-only']);
  /* Le patron active les droits et retire « Voir le chiffre d’affaires » à cette personne. */
  db.prepare('INSERT INTO staff_permission_settings (merchant, activated_ts, updated_ts) VALUES (?,?,?)').run(shop, NOW, NOW);
  db.prepare('INSERT INTO staff_permissions (merchant, staff_key, preset, denies, name, updated_ts) VALUES (?,?,?,?,?,?)').run(shop, 'name:sara banc', 'manager', '["reports.revenue"]', 'Sara Banc', NOW);
  m = await mgr(); assert.deepEqual(m.results.map((r) => r.ask), ['owner-only', 'owner-only', 'owner-only'], 'le droit retiré ferme aussi les ventes');
  assert.equal((await post(await sess('acc-atlas', sid('b')), [{ name: 'sales', args: '{"period":"today"}' }])).status, 400, 'des réglages en texte ne passent pas la route');
});
/* Une question par article endormi, c'était 2 691 requêtes pour ouvrir l'accueil d'une boutique de 200 articles ; D1 en refuse plus de mille. */
await test('une boutique de 240 articles ne pose pas plus de questions à la base qu’une boutique de 40', async () => {
  const B = await localShops({ fresh: true }), m = B.shops.nour.merchant, read = B.env.DB.prepare.bind(B.env.DB), D = JSON.parse(B.db.prepare('SELECT data FROM catalogs WHERE merchant = ?').get(m).data); let asks = 0;
  B.env.DB.prepare = (sql) => { asks++; return read(sql); };
  const grow = (to) => { for (let i = D.products.length; i < to; i++) { D.products.push({ ...D.products[0], id: 'g' + i, name: 'Modèle ' + i, cost: 50 }); D.variants.push({ id: 'g' + i + 'm', productId: 'g' + i, size: 'M', stock: 3 }); } B.db.prepare('UPDATE catalogs SET data = ? WHERE merchant = ?').run(JSON.stringify(D), m); };
  const count = async (name, args) => { asks = 0; const r = await lookup(await openShop(B.env, m, { now: NOW }), name, args, 'fr', OWNER); assert.ok(r.card, name + ' répond'); return { r, asks }; }, seen = {};
  for (const size of [40, 240]) { grow(size); for (const [name, args] of [['home', {}], ['today_list', {}], ['stock', { what: 'order' }], ['stock', { what: 'dead' }], ['menu_review', {}]]) (seen[name + (args.what || '')] ||= []).push(await count(name, args)); }
  for (const [name, [few, many]] of Object.entries(seen)) { assert.equal(many.asks, few.asks, `${name} : ${few.asks} requêtes à 40 articles, ${many.asks} à 240`); assert.ok(many.asks < 80, `${name} : ${many.asks} requêtes`); }
  /* La dernière vente dite est la bonne, relue ticket par ticket ; un article jamais vendu le dit. */
  const shop = await openShop(B.env, m, { now: NOW }), sold = new Map(); for (const t of B.db.prepare('SELECT ts, lines FROM sales WHERE merchant = ? AND void_ts IS NULL AND amount > 0 ORDER BY ts').all(m)) for (const l of JSON.parse(t.lines || '[]')) sold.set(l.bn || l.n, shop.businessDay(t.ts));
  const some = [...sold.keys()].slice(0, 12), last = await shop.lastSold([...some, 'Modèle 30']); assert.ok(some.length > 5); for (const k of some) assert.equal(last.get(k), sold.get(k), k); assert.equal(last.has('Modèle 30'), false);
  assert.ok(seen.menu_review[1].r.card.remove.length <= 12, 'la liste à retirer se lit');
});
/* Une boutique ouverte ce matin, une autre qui n'a qu'une vente, et le premier jour de l'an : chaque recherche répond ou dit ce qui manque. */
await test('une boutique vide, une boutique d’un jour et le jour de l’an : rien ne casse, et chaque réponse se dit dans les cinq langues', async () => {
  const B = await localShops({ fresh: true }), cols = B.db.prepare("SELECT name FROM pragma_table_info('sales')").all().map((c) => c.name), one = B.db.prepare('SELECT * FROM sales WHERE merchant = ? ORDER BY ts DESC LIMIT 1').get(B.shops.atlas.merchant), NEW = Date.UTC(2027, 0, 1, 11, 20);
  B.db.prepare(`INSERT INTO sales(${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`).run(...cols.map((k) => ({ merchant: 'premier-jour', id: 'p1', ts: NEW - 36e5 }[k] ?? one[k])));
  const more = [['sales', { period: 'this_month', seller: 'Nadia' }], ['salary', { person: 'Hicham' }], ['salary', { hire: true }], ['salary', { net: 3000 }], ['margin_trend', { months: 6 }], ['item', { item: 'new', cost: 25 }], ['change', { kind: 'promo', items: ['all'], percent: 10 }], ['change', { kind: 'price', category: 'boissons', add: 2 }]]; let said = 0;
  for (const m of ['boutique-vide', 'premier-jour', B.shops.atlas.merchant, B.shops.nour.merchant]) { const shop = await openShop(B.env, m, { now: NEW });
    for (const [name, args] of [...Object.entries(CASES).flatMap(([t, l]) => l.map((a) => [t, a])), ...more]) for (const lang of ['fr', 'en', 'ar', 'dj', 'az']) { const r = await lookup(shop, name, args, lang, OWNER), at = `${m} ${name} ${JSON.stringify(args)} ${lang}`; assert.ok(r.ask || r.facts || r.card, at); if (name === 'home') continue; const t = say(name, r, lang); assert.ok(t || args.item === 'new', at + ' : rien à dire'); assert.doesNotMatch(t, /undefined|NaN|Infinity|\[object/, at); said++; } }
  assert.ok(said > 1000, String(said)); const jan = await openShop(B.env, B.shops.atlas.merchant, { now: NEW }), pay = await lookup(jan, 'salary', { net: 3000 }, 'fr', OWNER); assert.equal(pay.facts.minimum_wage_is_of_year, 2026); assert.match(say('salary', pay, 'fr'), /sous le salaire minimum \(3.423.MAD brut à temps plein, chiffre de 2026\)/);
  assert.equal((await lookup(jan, 'sales', { period: 'today', seller: 'Zoubida' }, 'fr', OWNER)).ask, 'person-unknown'); assert.equal((await lookup(await openShop(B.env, 'boutique-vide', { now: NEW }), 'salary', { person: 'Hicham' }, 'fr', OWNER)).ask, 'person-unknown');
});
/* Vu sur un vrai commerce le 25 décembre : 52,7 % à l'accueil et 47,7 % dans la réponse, « 5 700 % de plus », « 43,90 vendus », « 1 tickets ». */
await test('la veille dit partout le même pourcentage ; un mois presque vide ne donne pas de pourcentage ; un plat remboursé à moitié reste un plat', async () => {
  for (const k of ['atlas', 'nour']) for (let i = 0; i < 8; i++) { const shop = await openShop(L.env, L.shops[k].merchant, { now: NOW - i * 864e5 }), tile = (await lookup(shop, 'home', {}, 'fr', OWNER)).card.tiles.find((t) => t.id === 'yesterday'), why = await lookup(shop, 'why_changed', { period: 'yesterday' }, 'fr', OWNER); if (tile && why.facts) assert.equal(tile.change_pct, why.facts.change_pct, `${k}, ${shop.today}`); }
  const B = await localShops({ fresh: true }), m = 'mois-calme', cols = B.db.prepare("SELECT name FROM pragma_table_info('sales')").all().map((c) => c.name), one = B.db.prepare("SELECT * FROM sales WHERE merchant = ? AND channel <> 'refund' LIMIT 1").get(B.shops.atlas.merchant), day = 864e5;
  const sell = (id, ts, dh, lines, more = {}) => B.db.prepare(`INSERT INTO sales(${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`).run(...cols.map((c) => ({ merchant: m, id, ts, amount: dh, amount_cents: dh * 100, lines: JSON.stringify(lines), payment_parts: null, discount_amount_cents: 0, tip_cents: 0, client_id: null, void_ts: null, ...more }[c] ?? (c in more ? more[c] : one[c]))));
  sell('nov', NOW - 40 * day, 40, [{ n: 'Café', c: 'Boissons', q: 1, t: 40 }]); for (let i = 1; i <= 20; i++) sell('d' + i, NOW - i * day, 300, [{ n: 'Œufs', c: 'Brunch', q: 3, t: 240 }, { n: 'Olives', c: 'Épicerie', q: 0.75, t: 60 }]); sell('d1b', NOW - 7 * day - 36e5, 100, [{ n: 'Œufs', c: 'Brunch', q: 1, t: 100 }]);
  sell('r1', NOW - 2 * day, -100, [], { channel: 'refund' }); B.db.prepare('INSERT INTO sale_audit(merchant,sale_id,action,reason,note,actor,actor_id,amount,amount_cents,method,sale_ts,ts) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').run(m, 'd3', 'refund', 'quality', 'r1', 'A', 'a', 100, 10000, 'cash', NOW - 3 * day, NOW - 2 * day);
  const shop = await openShop(B.env, m, { now: NOW }), ask = (name, args) => lookup(shop, name, args, 'fr', OWNER), month = await ask('sales', { period: 'this_month', by: 'item' }), sold = Object.fromEntries(month.facts.rows.map((r) => [r.name, r.sold]));
  assert.equal(month.card.change, null); assert.doesNotMatch(say('sales', month, 'fr'), /%/); assert.equal((await ask('home', {})).card.tiles.find((t) => t.id === 'month').change_pct ?? null, null); assert.equal(sold['Œufs'], 60, 'un tiers de ticket rendu : des œufs entiers'); assert.equal(sold.Olives, 14.8, 'au poids, la décimale reste');
  const why = await ask('why_changed', { period: 'yesterday' }), few = (lang) => say('why_changed', { facts: { ...why.facts, main_causes: [{ kind: 'fewer_tickets', now: 1, usual: 1.3 }] } }, lang); assert.match(few('fr'), /1 ticket au lieu de 1,3/); assert.match(few('en'), /1 ticket, usually 1\.3/); assert.match(few('ar'), /تذكرة واحدة بدل/);
});
await test('la tuile « Ce mois » donne le chiffre de la réponse, aujourd’hui compris ; le 31, le mois d’avant compte en entier', async () => {
  const cents = (v) => Math.round(v * 100); let seen = 0;
  for (const k of ['atlas', 'nour']) for (const [day, over] of [['2026-05-31', true], ['2026-03-30', true], ['2026-07-31', true], ['2026-10-31', true], ['2026-08-31', false], ['2026-07-15', false], ['2026-11-04', false], ['2026-12-24', false]]) {
    const now = at(day, 14.4), shop = await openShop(L.env, L.shops[k].merchant, { now }), tile = (await lookup(shop, 'home', {}, 'fr', OWNER)).card.tiles.find((t) => t.id === 'month'), a = await lookup(shop, 'sales', { period: 'this_month' }, 'fr', OWNER), prev = day.slice(0, 5) + String(+day.slice(5, 7) - 1).padStart(2, '0');
    assert.equal(cents(tile.total), cents(a.card.hero), `${k}, ${day} : le total`); assert.equal(tile.change_pct, a.card.change, `${k}, ${day} : l’écart`); assert.equal(!a.facts.before.counted_until_same_hour, over, `${k}, ${day}`);
    if (over) { const whole = await lookup(await openShop(L.env, L.shops[k].merchant, { now: NOW }), 'sales', { period: prev }, 'fr', OWNER); assert.equal(cents(a.facts.before.total), cents(whole.facts.total), `${k}, ${day} : ${prev} en entier`); assert.doesNotMatch(say('sales', a, 'fr'), /même heure/); } seen++;
  }
  assert.equal(seen, 16);
});
await test('ce qu’on doit au patron : carnets et factures impayées ensemble, une seule fois par client ; un gérant ne voit pas les factures', async () => {
  const B = await localShops({ fresh: true }), m = B.shops.nour.merchant, ask = async (args, who) => lookup(await openShop(B.env, m, { now: NOW }), 'customers', args, 'fr', who), before = await ask({ what: 'debts' }, OWNER), someone = before.card.rows[0], manager = { owner: false, may: async () => true };
  const doc = (id, name, cents, more = {}) => B.db.prepare('INSERT INTO invoice_docs(id,merchant,type,status,number,issue_date,due_date,customer,lines,totals,ttc_cents,original_id,created_ts,updated_ts) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(id, more.merchant || m, more.type || 'invoice', more.status || 'issued', id, more.day || '2026-12-10', '2026-12-20', JSON.stringify({ name, phone: '', ...more.who }), '[]', '{}', cents, more.of || null, 1, 1);
  const pay = (id, cents) => B.db.prepare('INSERT INTO invoice_payments(id,merchant,doc_id,amount_cents,date,created_ts) VALUES(?,?,?,?,?,?)').run('p' + id + cents, m, id, cents, '2026-12-12', 1);
  const riad = { phone: '+212 600-000000', ice: '002136093000040' }; doc('F1', 'Riad Essai', 500000, { who: riad }); pay('F1', 200000); doc('F2', 'Riad Essai SARL', 100000, { day: '2026-12-01', who: { ice: riad.ice } }); doc('F3', 'Soldé', 90000); pay('F3', 90000); doc('F4', 'Brouillon', 70000, { status: 'draft' }); doc('F5', 'Annulé', 60000, { status: 'cancelled' }); doc('F6', 'Avec avoir', 80000); doc('AV1', 'Avec avoir', 80000, { type: 'credit_note', of: 'F6' }); const D0 = (await (await openShop(B.env, m, { now: NOW })).debtors()).find((d) => d.name === someone.name); assert.ok(D0.phone || D0.source === 'client', 'une dette à qui rattacher une facture'); doc('F7', ` ${someone.name.toUpperCase()} `, 25000, { who: D0.source === 'client' ? { clientId: D0.key } : { phone: D0.phone } }); doc('F8', 'Voisin', 990000, { merchant: 'une-autre' });
  const after = await ask({ what: 'debts' }, OWNER), of = (n) => after.card.rows.filter((x) => x.name.trim().toLowerCase() === n.toLowerCase());
  assert.equal(after.card.total, before.card.total + 3000 + 1000 + 250); assert.equal(after.facts.people, before.facts.people + 1); assert.deepEqual(of('Riad Essai').map((x) => [x.owes, x.since]), [[4000, '2026-12-01']]); assert.deepEqual(of(someone.name).map((x) => x.owes), [someone.owes + 250]);
  /* le même nom ne prouve rien : l'homonyme garde sa dette, son numéro, et son rappel */
  doc('F9', someone.name, 44400, { who: { phone: '0611111111' } }); const two = await ask({ what: 'debts', name: someone.name }, OWNER); assert.deepEqual(two.card.rows.map((x) => x.owes).sort((x, y) => x - y), [someone.owes + 250, 444].sort((x, y) => x - y)); assert.match(say('customers', two, 'fr'), /2 clients/); const told = (await lookup(await openShop(B.env, m, { now: NOW }), 'message', { kind: 'debt', to: someone.name }, 'fr', OWNER)).card.list; assert.deepEqual(told.map((x) => x.phone.replace(/\D/g, '').slice(-9) === '611111111' && x.owes !== 444), told.map(() => false), 'le rappel de l’un ne part pas à l’autre');
  assert.match((await lookup(await openShop(B.env, m, { now: NOW }), 'message', { kind: 'debt', to: 'Riad Essai' }, 'fr', OWNER)).card.list[0].text, /Riad Essai/, 'une société se salue par son nom entier');
  const long = 'Coopérative ' + 'agricole du Souss '.repeat(5) + 'Zineddine'; doc('F10', long, 10000); assert.ok((await (await openShop(B.env, m, { now: NOW })).debtorNames()).includes(long), 'un nom long se cache en entier');
  for (const n of ['Soldé', 'Brouillon', 'Annulé', 'Avec avoir', 'Voisin']) assert.equal(of(n).length, 0, n); assert.equal((await ask({ what: 'debts', name: 'Riad Essai' }, OWNER)).facts.owes, 4000);
  const seen = await ask({ what: 'debts' }, manager); assert.equal(seen.card.total, before.card.total); assert.doesNotMatch(JSON.stringify(seen), /Riad Essai/); const names = await lookup(await openShop(B.env, m, { now: NOW }), 'words', {}, 'fr', manager); assert.doesNotMatch(JSON.stringify(names), /Riad Essai/);
  assert.ok((await (await openShop(B.env, m, { now: NOW })).debtorNames()).includes('Riad Essai'), 'un nom sur une facture se code comme les autres avant de partir');
  B.db.exec('DROP TABLE invoice_docs'); assert.equal((await ask({ what: 'debts' }, OWNER)).card.total, before.card.total, 'sans registre, les carnets répondent');
});
await test('on ne propose un plat à retirer qu’à qui a une cuisine', async () => {
  const shop = await openShop(L.env, L.shops.atlas.merchant, { now: NOW }), kitchen = async (type) => { shop.type = type; return (await lookup(shop, 'home', {}, 'fr', OWNER)).card.kitchen; };
  for (const t of ['restaurant', 'cafe', 'salon de thé', 'hotel', '', 'traiteur']) assert.equal(await kitchen(t), true, t); for (const t of ['spa', 'boutique', 'Salon de coiffure', 'pressing', 'pharmacie']) assert.equal(await kitchen(t), false, t);
});
console.log(`porte : ${n} groupes, tout est juste`);
