#!/usr/bin/env node
/* Le registre gardé (assets/live-link/kept-ledger.js + functions/api/feed.js).
 *
 * Le tableau de bord ne retélécharge plus toute l'histoire du commerce à chaque
 * ouverture : une requête apporte les nouvelles ventes et la preuve que les
 * anciennes sont déjà là. Ce qui doit rester vrai : le registre obtenu est
 * EXACTEMENT celui d'une relecture complète, quoi qu'il soit arrivé entre deux
 * ouvertures. On le vérifie en rouvrant deux copies du même appareil, l'une avec
 * son repère, l'autre sans.
 *
 * La route réelle sur le schéma réel, le pont réel et le magasin de ventes réel. */
import coreTestSource from './core-test-source.cjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { DatabaseSync } from 'node:sqlite';
import { makeSession, SESS_COOKIE, tillToken, TILL_COOKIE } from '../functions/auth/_lib.js';
import { onRequestGet as feed } from '../functions/api/feed.js';

const read = (file) => coreTestSource.readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const secret = 'kept-ledger-fixture-only', M = 'riad-kept', OTHER = 'autre-kept', NOW = Date.now(), DAY = 86400000;
const plain = (value) => JSON.parse(JSON.stringify(value));

/* ── La base ─────────────────────────────────────────────────────────────── */
function base({ without = [] } = {}) {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(fs.readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
  for (const column of without) {
    for (const { name } of sqlite.prepare("SELECT name FROM sqlite_master WHERE type='index' AND tbl_name='sales' AND sql LIKE ?").all('%' + column + '%')) sqlite.exec('DROP INDEX ' + name);
    sqlite.exec('ALTER TABLE sales DROP COLUMN ' + column);
  }
  let queries = 0;
  const env = { AUTH_SECRET: secret, DB: { prepare(sql) { let args = []; return {
    bind(...values) { assert.ok(values.length <= 100, 'budget de paramètres D1'); args = values; return this; },
    async first() { queries++; return sqlite.prepare(sql).get(...args) || null; },
    async all() { queries++; return { results: sqlite.prepare(sql).all(...args) }; },
    async run() { queries++; return { success: true, meta: { changes: sqlite.prepare(sql).run(...args).changes } }; },
  }; } } };
  sqlite.prepare("INSERT INTO accounts (id, email, business, salt, hash, created_ts, status) VALUES ('owner-kept', 'o@example.test', 'Compte', 'x', 'y', ?, 'active')").run(NOW);
  for (const [slug, owner] of [[M, 'owner-kept'], [OTHER, 'owner-kept']]) {
    sqlite.prepare("INSERT INTO merchant_config (merchant, account_id, features, status, updated_ts) VALUES (?, ?, '{}', 'active', ?)").run(slug, owner, NOW);
  }
  const insert = sqlite.prepare("INSERT INTO sales (id, merchant, amount, amount_cents, method, label, ref, ts, lines) VALUES (?, ?, ?, ?, ?, 'Table 4', ?, ?, ?)");
  return {
    env, sqlite,
    sell: (id, { cents = 4550, method = 'cash', ts = NOW - 5 * DAY, merchant = M } = {}) =>
      insert.run(id, merchant, cents / 100, cents, method, 'R-' + id, ts, JSON.stringify([{ n: 'Tajine', q: 1, t: cents / 100 }])),
    run: (sql, ...args) => sqlite.prepare(sql).run(...args),
    count: () => { const n = queries; queries = 0; return n; },
  };
}
const owner = `${SESS_COOKIE}=${await makeSession('owner-kept', secret)}`;
const till = `${TILL_COOKIE}=${await tillToken(secret, M)}`;
async function ask(db, url, cookie = owner) {
  const response = await feed({ env: db.env, request: new Request('https://kiwi.test' + url, { headers: { Cookie: cookie } }) });
  return { status: response.status, data: await response.json() };
}

/* ── L'appareil ──────────────────────────────────────────────────────────── */
const bridge = read('assets/live-link.js');
const venues = read('assets/venues.js');
const cut = (from, to) => { const a = venues.indexOf(from), b = venues.indexOf(to, a); assert.ok(a >= 0 && b > a, from); return venues.slice(a, b); };
const store = "const TRANSIENT_IDS = ['own', 'scoped']; let currentVenue = null; const slugOf = () => window.KiwiVenue.getCurrentVenueData().slug;\n"
  + cut('  const salesSubs = new Set();', '  // Keep the sidebar "Commandes" badge');

/* Une ouverture du tableau de bord : une page neuve sur le stockage de l'appareil. */
async function openDashboard(db, storage, { venue = 'custom-riad', slug = M, now = NOW, answer = (data) => data, door } = {}) {
  const timers = [], requests = [], events = []; let inflight = 0;
  const target = () => { const on = new Map(); return {
    addEventListener: (type, fn) => on.set(type, (on.get(type) || []).concat(fn)),
    removeEventListener: (type, fn) => on.set(type, (on.get(type) || []).filter((x) => x !== fn)),
    dispatchEvent: (event) => { events.push(event.type); (on.get(event.type) || []).slice().forEach((fn) => fn(event)); return true; },
  }; };
  const node = () => ({ style: {}, setAttribute() {}, appendChild() {} });
  const localStorage = {
    getItem: (k) => (storage.has(k) ? storage.get(k) : null), setItem: (k, v) => { storage.set(k, String(v)); }, removeItem: (k) => { storage.delete(k); },
    key: (i) => [...storage.keys()][i] ?? null, get length() { return storage.size; },
  };
  let shown = { id: venue, slug }, subscribers = [];
  const window = Object.assign(target(), {
    localStorage, KiwiEnv: { isReal: () => true }, KiwiMe: { business: 'Riad' },
    KiwiVenue: { getVenue: () => shown.id, getCurrentVenueData: () => ({ name: 'Riad', slug: shown.slug }), slugOf: () => shown.slug, isCustom: () => true, subscribe: (fn) => { subscribers.push(fn); } },
  });
  const document = Object.assign(target(), {
    hidden: false, readyState: 'loading', documentElement: { lang: 'fr' }, body: node(), createElement: node, createTextNode: node,
    getElementById: () => null, querySelector: () => null, querySelectorAll: () => [],
  });
  class Clock extends Date { constructor(...args) { super(...(args.length ? args : [now])); } static now() { return now; } }
  const context = vm.createContext({
    window, document, localStorage, URLSearchParams, console, Date: Clock, structuredClone, queueMicrotask,
    location: { search: '', hostname: 'kiwi-os.com' }, getComputedStyle: () => ({}),
    CustomEvent: function (type, init) { this.type = type; this.detail = init?.detail; },
    fetch: async (url) => {
      requests.push(url); inflight++;
      try {
        const { status, data } = await ask(db, url);
        return { ok: status === 200, status, json: async () => plain(answer(data, url, (id = shown.id) => plain(window.KiwiSales.list(id)))) };
      } finally { inflight--; }
    },
    setTimeout: (fn, ms) => { const timer = { fn, ms: ms || 0 }; timers.push(timer); return timer; },
    clearTimeout: (timer) => { const i = timers.indexOf(timer); if (i >= 0) timers.splice(i, 1); },
  });
  vm.runInContext('(function () {\n' + store + '\n})();', context, { filename: 'assets/venues.js (magasin de ventes)' });
  if (!door) vm.runInContext(bridge, context, { filename: 'assets/live-link.js' });
  /* Calme : plus aucune requête en vol depuis dix tours de boucle. */
  const settle = async () => { for (let calm = 0; calm < 10; calm = inflight ? 0 : calm + 1) await new Promise((resolve) => setImmediate(resolve)); };
  const next = async () => {
    timers.sort((a, b) => a.ms - b.ms);
    const timer = timers.shift(); if (timer) timer.fn();
    await settle();
  };
  const drain = async () => { let guard = 0; do { await settle(); if (!timers.some((t) => t.ms === 0)) break; await next(); } while (++guard < 60); };
  if (door) {                                            // la page attend encore son code : le tableau de bord n'a rien démarré
    const held = []; window.KiwiDashboardBoot = { whenUnlocked: (fn) => held.push(fn) };
    vm.runInContext(bridge, context, { filename: 'assets/live-link.js' });
    await door({ served: async () => { window.dispatchEvent({ type: 'kiwi:shop-open' }); await drain(); }, requests, ledger: () => plain(window.KiwiSales.list(shown.id)) });
    held.forEach((fn) => fn());
  }
  document.dispatchEvent({ type: 'DOMContentLoaded' });
  await drain();
  const page = {
    requests, events, storage,
    status: () => window.KiwiLive.status(),
    ledger: (id = shown.id) => plain({ sales: window.KiwiSales.list(id), refunds: window.KiwiRefunds.list(id) }),
    poll: async () => { document.dispatchEvent({ type: 'kiwi:request-wake' }); await drain(); },
    show: async (id, slug = shown.slug) => { shown = { id, slug }; subscribers.forEach((fn) => fn(id)); await drain(); },
  };
  return page;
}
const byCursor = ({ sales, refunds }) => ({
  sales: sales.slice().sort((a, b) => a.cursor - b.cursor), refunds: refunds.map(({ id, ...row }) => row).sort((a, b) => a.cursor - b.cursor),
});
const MARK = 'kiwiFeedMark:custom-riad';

/* Rouvrir l'appareil avec son repère, et sa copie sans : même registre. */
async function reopen(db, storage, options) {
  const copy = new Map(storage); copy.delete(MARK);
  const kept = await openDashboard(db, storage, options), full = await openDashboard(db, copy, options);
  assert.deepEqual(byCursor(kept.ledger()), byCursor(full.ledger()), 'le registre gardé est celui d’une relecture complète');
  assert.equal(kept.status().backfillComplete, true);
  assert.equal(kept.status().bridged, full.status().bridged);
  const live = db.sqlite.prepare('SELECT COUNT(*) AS n FROM sales WHERE merchant = ? AND void_ts IS NULL').get(M).n;
  assert.equal(kept.ledger().sales.length + kept.ledger().refunds.length, live, 'autant de lignes que dans les livres');
  return kept;
}

let checks = 0;
const passed = (label) => { checks++; console.log('  ✓ ' + label); };

/* ── Une histoire de 4 300 ventes, ouverture après ouverture ─────────────── */
const db = base(), device = new Map([['kiwiLive', '1']]);
for (let i = 1; i <= 4300; i++) db.sell('s' + i, { cents: 1000 + (i % 97) * 25, method: i % 3 ? 'cash' : 'card', ts: NOW - 30 * DAY + i * 60000 });
db.sell('chez-un-autre', { merchant: OTHER, cents: 999900 });
db.sqlite.prepare("INSERT INTO sales (id, merchant, amount, method, label, ts) VALUES ('sans-centimes', ?, 12.35, 'cash', 'Ancienne caisse', ?)").run(M, NOW - 20 * DAY);

const first = await openDashboard(db, device);
assert.match(first.requests[0], /&from=\d+&cf=1$/, 'les derniers jours passent devant');
assert.equal(first.requests.length, 4, 'puis trois pages de 2 000 pour 4 301 ventes');
assert.ok(first.requests.slice(1).every((url) => /&limit=2000(&|$)/.test(url) && !url.includes('have=')));
assert.equal(first.ledger().sales.length, 4301);
assert.ok(device.has(MARK), 'une lecture complète laisse un repère');
assert.equal(first.events.filter((type) => type === 'kiwi:live-backfill-complete').length, 1);
passed('première ouverture : toute l’histoire, par pages de 2 000, puis un repère');

const second = await reopen(db, device);
assert.equal(second.requests.length, 1, 'une seule requête');
assert.match(second.requests[0], /&since=\d+&limit=2000&cf=1&have=\d+$/);
assert.equal(second.events.filter((type) => type === 'kiwi:live-backfill-complete').length, 1, 'l’historique est annoncé complet');
passed('deuxième ouverture : une requête, le même registre au centime près');

/* ── Un appareil neuf : la semaine d'abord ───────────────────────────────── */
{
  const shop = base(), fresh = () => new Map([['kiwiLive', '1']]), early = (url) => url.includes('&from=');
  for (let i = 1; i <= 4300; i++) shop.sell('h' + i, { cents: 1000 + i, ts: NOW - 90 * DAY + i * 60000 });
  for (let i = 1; i <= 40; i++) shop.sell('j' + i, { cents: 2000 + i, ts: NOW - i * 5 * 3600000, method: i % 2 ? 'cash' : 'card' });
  const week = shop.sqlite.prepare('SELECT id FROM sales WHERE ts >= ? ORDER BY id').all(NOW - 8.5 * DAY).map((row) => row.id);
  const rows = (page) => { const { sales, refunds } = byCursor(page.ledger()); return { sales: sales.map(({ id, ...row }) => row), refunds }; };
  let before = null;
  const page = await openDashboard(shop, fresh(), { answer: (data, url, ledger) => {
    if (url.includes('&since=0&')) before = ledger().map((row) => row.saleId).sort();
    if (early(url)) {                                    // tout ce qui peut arriver juste après cette lecture
      shop.run("UPDATE sales SET method = 'transfer', tip_cents = 700 WHERE id = 'j3'"); shop.run("UPDATE sales SET void_ts = ? WHERE id = 'j4'", NOW);
      shop.sell('j-remb', { cents: -2003, ts: NOW - 1000 }); shop.sell('j-neuve', { ts: NOW - 500 }); shop.run("UPDATE sales SET tip_cents = 300 WHERE id = 'h9'");
    }
    return data;
  } });
  assert.deepEqual(before, week, 'la semaine est dans le registre avant la première page de l’histoire');
  const without = await openDashboard(shop, fresh(), { answer: (data, url) => (early(url) ? { error: 'db' } : data) });
  const log = page.requests.filter((url) => url.includes('changes=1'));
  assert.equal(log.length, 1, 'ce qui a changé depuis la lecture de la semaine se relit, en une demande');
  assert.equal(without.requests.length, page.requests.length - 1); assert.equal(without.status().backfillComplete, true);
  assert.deepEqual(rows(page), rows(without), 'le registre final est celui d’un appareil sans cette avance');
  assert.equal(page.ledger().sales.find((row) => row.saleId === 'j3').method, 'transfer'); assert.equal(page.ledger().sales.some((row) => row.saleId === 'j4'), false);
  assert.deepEqual(rows(await openDashboard(shop, page.storage)), rows(page), 'et la preuve de l’ouverture suivante tient');
  passed('appareil neuf : la semaine d’abord, puis toute l’histoire ; corrigée, annulée ou remboursée entre les deux, rien ne se perd ni ne double');

  let ahead = null;
  const early2 = await openDashboard(shop, fresh(), { door: async ({ served, requests, ledger }) => {
    assert.equal(requests.length, 0, 'code pas encore accepté : rien ne part'); await served(); await served();
    ahead = [requests.length, ledger().length];
  } });
  assert.deepEqual(ahead, [1, shop.sqlite.prepare('SELECT COUNT(*) AS n FROM sales WHERE ts >= ? AND void_ts IS NULL AND amount >= 0').get(NOW - 8.5 * DAY).n], 'code accepté : la semaine part, une fois');
  assert.equal(early2.requests.filter(early).length, 1); assert.deepEqual(rows(early2), rows(page));
  passed('elle part dès que le serveur a accepté le code, avant que la page soit ouverte');

  const switched = await openDashboard(shop, fresh(), { door: async ({ served }) => { await served(); } });
  shop.sell('autre-1', { merchant: OTHER }); await switched.show('custom-autre', OTHER); await switched.poll();
  assert.deepEqual(switched.ledger('custom-autre').sales.map((row) => row.saleId), ['autre-1']);
  passed('un autre magasin : sa semaine à lui, sans mélange');
}

/* ── Tout ce qui peut arriver entre deux ouvertures ──────────────────────── */
const between = [
  ['trois ventes de plus', () => { for (const id of ['n1', 'n2', 'n3']) db.sell(id, { ts: NOW - 60000 }); }, 1],
  ['un pourboire et un paiement corrigé sur d’anciennes ventes', () => {
    db.run("UPDATE sales SET tip_cents = 500 WHERE id = 's12'"); db.run("UPDATE sales SET method = 'transfer' WHERE id = 's40'");
  }, 1],
  ['un paiement partagé posé après coup', () => db.run('UPDATE sales SET payment_parts = ? WHERE id = ?', JSON.stringify([{ method: 'cash', amountCents: 500 }, { method: 'card', amountCents: 650 }]), 's100'), 1],
  ['une ancienne vente annulée', () => db.run("UPDATE sales SET void_ts = ? WHERE id = 's77'", NOW - 1000), 1],
  ['la même vente remise dans les livres', () => db.run("UPDATE sales SET void_ts = NULL WHERE id = 's77'"), 1],
  ['un remboursement', () => db.sell('remb-1', { cents: -4550, ts: NOW - 30000 }), 1],
  ['une vente effacée des livres', () => db.run("DELETE FROM sales WHERE id = 's200'"), 4],
  ['une vente hors ligne d’hier, arrivée aujourd’hui', () => db.sell('tardive', { ts: NOW - DAY }), 1],
  ['une vente chez un autre commerce du même compte', () => db.sell('ailleurs', { merchant: OTHER }), 1],
  ['rien', () => {}, 1],
];
for (const [label, change, requests] of between) {
  change();
  const page = await reopen(db, device);
  assert.equal(page.requests.length, requests, label + ' : ' + requests + ' requête(s)');
  passed('entre deux ouvertures, ' + label);
}
assert.equal(first.ledger().sales.some((row) => row.saleId === 'chez-un-autre'), false);

/* ── La preuve se refuse au moindre doute, et l'appareil se répare ───────── */
const KEY = 'kiwiSales:custom-riad';
const refused = [
  ['une vente manque sur l’appareil', () => device.set(KEY, JSON.stringify(JSON.parse(device.get(KEY)).slice(1)))],
  ['un montant diffère sur l’appareil', () => { const rows = JSON.parse(device.get(KEY)); rows[5].amount += 1; rows[5].amountCents += 100; device.set(KEY, JSON.stringify(rows)); }, true],
  ['un repère d’une autre base (journal plus court)', () => device.set(MARK, JSON.stringify({ ...JSON.parse(device.get(MARK)), fence: 99999999 }))],
];
for (const [label, damage, alone] of refused) {
  damage();
  const page = alone ? await openDashboard(db, device) : await reopen(db, device);
  assert.match(page.requests[0], /&have=/); assert.match(page.requests[1], /&since=0&/, label);
  assert.equal(page.status().backfillComplete, true);
  passed('preuve refusée, tout est relu : ' + label);
}
/* Un montant faux n'est jamais corrigé par une relecture (le pont n'écrase pas un
   montant) : c'est l'état d'avant. On repart d'un registre sain. */
device.delete(KEY); device.delete('kiwiRefunds:custom-riad'); device.delete(MARK);
await openDashboard(db, device);
for (const [label, mark] of [
  ['un repère de plus d’une semaine', { at: NOW - 8 * DAY }], ['un repère d’un autre commerce', { tenant: OTHER }],
  ['un repère d’une autre forme de registre', { v: 0 }], ['un repère daté du futur', { at: NOW + DAY }],
]) {
  device.set(MARK, JSON.stringify({ ...JSON.parse(device.get(MARK)), ...mark }));
  const page = await reopen(db, device);
  assert.ok(page.requests.every((url) => !url.includes('have=')) && page.requests.length === 4, label);
  passed('relecture complète : ' + label);
}
const weekly = JSON.parse(device.get(MARK)).at;
await openDashboard(db, device, { now: NOW + 3 * DAY });
assert.equal(JSON.parse(device.get(MARK)).at, weekly, 'une ouverture prouvée ne repousse pas la relecture de la semaine');
passed('la relecture complète revient chaque semaine, même si l’on ouvre tous les jours');

/* ── Pendant que le tableau de bord est ouvert ───────────────────────────── */
{
  const page = await openDashboard(db, device);
  const sale = (id) => page.ledger().sales.find((row) => row.saleId === id);
  db.run("UPDATE sales SET method = 'card' WHERE id = 's40'"); db.run("UPDATE sales SET tip_cents = 900 WHERE id = 's12'");
  await page.poll();
  assert.equal(sale('s40').method, 'card'); assert.equal(sale('s12').tipCents, 900);
  passed('une ancienne vente corrigée à la caisse change à l’écran, sans relire l’histoire');
  db.run("UPDATE sales SET void_ts = ? WHERE id = 's300'", NOW); await page.poll();
  assert.equal(sale('s300'), undefined);
  db.run("UPDATE sales SET void_ts = NULL WHERE id = 's300'"); await page.poll();
  assert.ok(sale('s300'), 'remise dans les livres, elle revient');
  db.sell('en-direct', { ts: NOW }); await page.poll();
  assert.ok(sale('en-direct'));
  const fresh = await openDashboard(db, new Map([['kiwiLive', '1']]));
  assert.deepEqual(byCursor(page.ledger()).sales.map((row) => [row.cursor, row.amountCents, row.method]), byCursor(fresh.ledger()).sales.map((row) => [row.cursor, row.amountCents, row.method]));
  passed('annulée, remise, encaissée : le registre ouvert reste celui d’un appareil neuf');
}

/* ── Première visite : l'établissement reçoit son vrai identifiant en route ── */
{
  const phone = new Map([['kiwiLive', '1']]);
  const visit = await openDashboard(db, phone, { venue: 'own' });
  await visit.show('v-riad');
  const again = await openDashboard(db, phone, { venue: 'v-riad' });
  assert.equal(again.requests.length, 1, 'le repère a suivi le registre');
  assert.deepEqual(byCursor(again.ledger()), byCursor((await openDashboard(db, new Map([['kiwiLive', '1']]), { venue: 'v-riad' })).ledger()));
  passed('dès la deuxième visite, même si l’identifiant du magasin a changé pendant la première');
}

/* ── L'établissement affiché change de registre ──────────────────────────── */
{
  const page = await openDashboard(db, device);
  assert.equal(page.requests.length, 1);
  await page.show('custom-riad-bis');
  assert.ok(page.requests.some((url) => /&since=0&/.test(url)), 'la preuve portait sur l’autre registre');
  assert.deepEqual(byCursor(page.ledger('custom-riad-bis')).sales.map((row) => row.cursor), byCursor(page.ledger('custom-riad')).sales.map((row) => row.cursor));
  await page.show('custom-autre', OTHER); await page.poll();
  assert.deepEqual(page.ledger('custom-autre').sales.map((row) => row.saleId).sort(), ['ailleurs', 'chez-un-autre'], 'chaque magasin ses ventes');
  passed('changer d’établissement relit tout dans le nouveau registre, sans mélange');
}

/* ── Un serveur d'avant, une base d'avant ────────────────────────────────── */
{
  const page = await openDashboard(db, device, { answer: ({ kept, ...data }) => data });
  assert.equal(page.requests.length, 4); assert.equal(page.status().backfillComplete, true);
  passed('un serveur qui ne sait pas prouver : relecture complète');
  const today = base(), before = base({ without: ['seller_name'] });
  for (const each of [today, before]) {
    for (let i = 0; i < 160; i++) each.sell('o' + i, { cents: i % 9 ? 1500 : -1500, ts: NOW - i * 1000 });
    each.run("UPDATE sales SET tip_cents = 200, payment_parts = ? WHERE id = 'o7'", JSON.stringify([{ method: 'cash', amountCents: 1500 }]));
    each.run("UPDATE sales SET client_id = 'c-1' WHERE id = 'o8'");
  }
  for (const query of ['&since=0&limit=500&cf=1', '&since=0&limit=2000', '&from=' + (NOW - DAY), '&window=1&from=' + (NOW - DAY) + '&to=' + NOW + '&limit=500', '&changes=1&afterChange=0&limit=500']) {
    const [a, b] = [await ask(today, '/api/feed?merchant=' + M + query), await ask(before, '/api/feed?merchant=' + M + query)];
    assert.equal(a.status, 200); assert.equal(b.status, 200);
    const rows = ({ data }) => (data.sales || data.changes);
    assert.ok(rows(a).length >= 150, query); assert.deepEqual(rows(a), rows(b), 'base sans vendeur, mêmes lignes : ' + query);
  }
  assert.equal((await ask(before, '/api/feed?merchant=' + M + '&since=5&cf=1&have=1')).data.kept, undefined, 'rien à prouver sur une base d’avant');
  passed('une base sans la colonne du vendeur sert exactement les mêmes lignes');
}

/* ── La route : pages, départ daté, coût ─────────────────────────────────── */
{
  const url = '/api/feed?merchant=' + M;
  db.count(); await ask(db, url + '&since=0&limit=50'); const small = db.count();
  await ask(db, url + '&since=0&limit=2000'); const large = db.count();
  assert.equal(large, small, 'une page de 2 000 coûte autant d’allers-retours à la base qu’une page de 50');
  assert.ok(small <= 16, small + ' requêtes par page');
  assert.equal((await ask(db, url + '&since=0&limit=99999')).data.sales.length, 2000);
  for (const signed of ['&window=1&from=' + (NOW - 60 * DAY) + '&to=' + (NOW + DAY), '&changes=1&afterChange=0']) {
    const { data } = await ask(db, url + signed + '&limit=2000');
    assert.equal((data.sales || data.changes).length, 500, 'les lectures signées restent à 500');
  }
  passed('une page coûte le même nombre de requêtes quelle que soit sa taille');

  const from = NOW - 2 * DAY;
  const recent = (await ask(db, url + '&since=0&limit=2000&sinceTs=' + from, till)).data;
  const expected = db.sqlite.prepare('SELECT id FROM sales WHERE merchant = ? AND void_ts IS NULL AND ts >= ?').all(M, from).map((row) => row.id);
  assert.ok(expected.length > 0 && expected.every((id) => recent.sales.some((row) => row.id === id)), 'aucune vente récente ne manque');
  assert.ok(recent.sales.length < 20, 'la caisse ne reçoit plus toute l’histoire');
  const last = db.sqlite.prepare('SELECT MAX(rowid) AS c FROM sales WHERE merchant = ?').get(M).c;
  const quiet = (await ask(db, url + '&since=0&limit=2000&sinceTs=' + (NOW + DAY), till)).data;
  assert.deepEqual([quiet.sales, quiet.cursor], [[], last], 'rien depuis : on part de la dernière vente');
  assert.equal((await ask(db, url + '&since=0&limit=2000&sinceTs=abc', till)).data.sales.length, 2000);
  passed('la caisse part de son service, même après un week-end sans vente');
}

console.log(`✓ feed-kept-ledger-test : ${checks} situations, le registre gardé vaut une relecture complète`);
