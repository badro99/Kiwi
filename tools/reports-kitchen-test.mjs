#!/usr/bin/env node
/* Rapports › Cuisine · report=kitchen (functions/api/_reports-kitchen.js,
 * _rules-kitchen-report.js, assets/pages-pro/reports-kitchen.js).
 *
 *   node tools/reports-kitchen-test.mjs
 *
 * Tenu ici, sur schema.sql et par la vraie route : le temps de préparation par
 * heure locale ; l'attente par canal, avec l'heure du coursier Glovo quand
 * Glovo la donne, sinon celle de la caisse ; la plateforme saisie au comptoir ;
 * une commande annulée, non prête, oubliée plus de deux heures ou d'un autre
 * commerçant n'entre dans aucune moyenne ; la couverture est dite ; personne
 * d'autre que le patron ou un gérant ne lit ; le CSV ; l'écran. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { makeSession, sessionCookie, tillToken } from '../functions/auth/_lib.js';
import * as route from '../functions/api/reports.js';
import { kitchenTime, kitchenQuantile, kitchenOnTime, buildKitchen } from '../functions/api/_rules-kitchen-report.js';
import { kitchenBase, KQ } from '../functions/api/_reports-kitchen.js';
import { MINIMUM_SCHEMA_VERSION } from '../functions/_schema-version.js';
import { listMigrations, MIGRATIONS_DIR } from './d1-migrations.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let n = 0;
const check = (ok, label, detail) => { assert.ok(ok, label + (detail !== undefined ? ' · ' + JSON.stringify(detail) : '')); n++; console.log('  ✓ ' + label); };
console.log('■ Rapports · cuisine (tools/reports-kitchen-test.mjs)');

const sql = new DatabaseSync(':memory:');
sql.exec(fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8'));
const DB = {
  prepare(q) {
    let a = [];
    const st = { bind(...v) { a = v.map((x) => (x === undefined ? null : x)); assert.ok(a.length <= 100); return st; },
      async first() { return sql.prepare(q).get(...a) ?? null; },
      async all() { return { results: sql.prepare(q).all(...a) }; },
      async run() { const r = sql.prepare(q).run(...a); return { success: true, meta: { changes: Number(r.changes) } }; } };
    return st;
  },
  async batch(list) { const out = []; for (const s of list) out.push(await s.all()); return out; },
};
const SECRET = 'reports-kitchen-secret-0123456789';
const env = { AUTH_SECRET: SECRET, DB };
const now = Date.now();
for (const [id, b] of [['acc-tacos', 'Tacos'], ['acc-rival', 'Rival']]) sql.prepare('INSERT INTO accounts (id, email, business, salt, hash, created_ts, status, session_epoch) VALUES (?, ?, ?, ?, ?, ?, ?, 0)').run(id, id + '@x.ma', b, 's', 'h', now, 'active');
for (const [m, a] of [['tacos', 'acc-tacos'], ['tacos-2', 'acc-tacos'], ['rival', 'acc-rival']]) sql.prepare('INSERT INTO merchant_config (merchant, features, status, account_id, name, type, updated_ts, timezone, business_cutoff) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
  .run(m, '{}', 'active', a, m, 'restaurant', now, 'Africa/Casablanca', 5);

const D = '2026-10-12', P = '2026-10-11';                                      // lundi, Maroc en UTC+0
const at = (day, h, m = 0) => Date.parse(day + 'T00:00:00Z') + h * 3600000 + m * 60000;
const MIN = 60000;
let seq = 0;
function order(o) {
  const id = 'ord-' + (++seq), sent = o.sent;
  sql.prepare('INSERT INTO orders (id, merchant, number, mode, table_no, total, lines, status, created_ts, updated_ts, channel, customer) VALUES (?, ?, ?, ?, ?, 50, ?, ?, ?, ?, ?, ?)')
    .run(id, o.m || 'tacos', seq, o.mode || 'takeout', o.table || '', JSON.stringify((o.items || ['Taco']).map((name) => ({ name, qty: 1 }))), o.status || 'served', sent, sent, o.channel || null, o.customer || null);
  sql.prepare('INSERT INTO order_course (merchant, order_id, order_number, sent_ts, ready_ts, served_ts, created_ts, updated_ts) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(o.m || 'tacos', id, seq, sent, o.prep == null ? null : sent + o.prep * MIN, o.out == null ? null : sent + o.out * MIN, sent, sent);
  if (o.courier != null) sql.prepare('INSERT INTO glovo_orders (order_id, store_id, merchant, kiwi_order_id, created_ts, picked_up_ts) VALUES (?, ?, ?, ?, ?, ?)').run('g' + id, 'st', o.m || 'tacos', id, sent, sent + o.courier * MIN);
  return id;
}
/* 13 h : lente. 20 h : rapide. 02:00 le 13 : encore la journée du 12. */
for (let i = 0; i < 4; i++) order({ sent: at(D, 13, i * 5), prep: 20, out: 25, mode: 'table', table: '7', items: ['Burger géant', 'Frites', 'Frites'] });
for (let i = 0; i < 6; i++) order({ sent: at(D, 20, i * 5), prep: 8, out: 10, items: ['Frites'] });
order({ sent: at(D, 26), prep: 8, out: 10, items: ['Frites'] });
/* Glovo : le coursier passe 12 min après « prêt » ; la caisse a touché « remis » bien avant. */
order({ sent: at(D, 20, 40), prep: 8, out: 9, courier: 20, channel: 'glovo' });
/* Yassir saisi au comptoir : le canal reste « caisse », la plateforme est dans customer. */
order({ sent: at(D, 20, 45), prep: 8, out: 14, channel: 'caisse', customer: JSON.stringify({ delivery: { id: 'yassir', ref: 'Y1', name: 'Yassir' } }) });
order({ sent: at(D, 20, 50), prep: 8, out: 14, channel: 'caisse', customer: JSON.stringify({ delivery: { id: 'livraison' } }) });
/* Ce qui ne doit entrer dans aucune moyenne. */
order({ sent: at(D, 20, 55), prep: 90, out: 95, status: 'rejected' });
order({ sent: at(D, 20, 56), prep: null, out: 12 });
order({ sent: at(D, 20, 57), prep: 300, out: 301 });
order({ sent: at(D, 13), prep: 60, out: 70, m: 'rival', items: ['Secret'] });
order({ sent: at(D, 13), prep: 30, out: 40, m: 'tacos-2' });
/* La veille, pour la comparaison. */
for (let i = 0; i < 6; i++) order({ sent: at(P, 13, i), prep: 10, out: 12 });

const owner = sessionCookie(await makeSession('acc-tacos', SECRET)), rival = sessionCookie(await makeSession('acc-rival', SECRET));
async function get(qs, cookie) {
  const res = await route.onRequestGet({ request: new Request('https://k.invalid/api/reports?report=kitchen&' + qs, { headers: cookie ? { Cookie: cookie } : {} }), env });
  const text = await res.text();
  let body = null; try { body = JSON.parse(text); } catch (_) { /* CSV */ }
  return { status: res.status, body, text };
}
const q = `merchant=tacos&from=${D}&to=${D}`;
const r = await get(q, owner), d = r.body;
check(r.status === 200 && d.totals.cur.orders === 16 && d.totals.cur.measured === 14 && d.totals.cur.coverage === 87.5, '16 commandes (l’annulée ne compte pas), 14 mesurées : la couverture le dit', d.totals);
check(d.totals.cur.stale === 1, 'une commande restée « en cours » cinq heures est comptée à part, hors moyenne');
check(d.totals.cur.avg === Math.round((4 * 20 + 10 * 8) * 60 / 14), 'la moyenne de préparation, en secondes', d.totals.cur.avg);
check(d.totals.prev.avg === 600 && d.totals.prev.measured === 6, 'la veille : 10 minutes sur 6 commandes', d.totals.prev);
const hour = (h) => d.hours.find((x) => x.hour === h);
check(hour(13).avg === 1200 && hour(13).prev === 600 && hour(13).orders === 4 && hour(20).avg === 480 && hour(2).avg === 480, 'par heure : 13 h à 20 min (10 la veille), 20 h à 8 min, 02:00 dans la même journée', d.hours);
check(d.hours[0].hour === 13 && d.hours.at(-1).hour === 2 && d.days === 1, 'les heures vont du premier au dernier service de la journée commerciale');
const c = (k) => d.channels.find((x) => x.channel === k);
check(c('glovo').wait === 12 * 60 && d.channels[0].channel === 'glovo', 'Glovo : l’heure où le coursier est passé, pas celle de la caisse ; le canal qui attend le plus en tête', d.channels);
check(c('yassir').wait === 360 && c('yassir').label.fr === 'Yassir' && c('delivery').wait === 360, 'Yassir et la livraison maison saisis au comptoir gardent leur nom');
check(c('surplace').wait === 300 && c('surplace').prep === 1200 && c('emporter').wait === 120, 'à table et à emporter à part', d.channels);
check(d.items[0].name === 'Burger géant' && d.items[0].orders === 4 && d.items[0].avg === 1200 && d.items[0].over > 400, 'le plat le plus long ; deux lignes du même plat font une commande', d.items);
check(d.items.find((x) => x.name === 'Frites').orders === 11, 'les frites : 11 commandes, pas 15 lignes', d.items);
check(d.slow.length === 8 && d.slow[0].prep === 1200 && d.slow[0].table === '7' && d.slow[0].time === '13:15' && d.slow[0].day === D, 'les commandes les plus longues, avec leur table et leur heure', d.slow[0]);
check(/L’heure la plus lente est 13 h, à 20 min/.test(d.headline.fr) && /slowest hour is 13:00/.test(d.headline.en) && /13/.test(d.headline.ar), 'la phrase nomme l’heure la plus lente', d.headline);
check(d.tips.some((t) => t.kind === 'rush' && /13 h/.test(t.text.fr)) && d.tips.every((t) => t.text.fr && t.text.en && t.text.ar), 'les conseils, dans les trois langues', d.tips);
check(!/Secret|rival/i.test(r.text), 'rien d’un autre commerçant');
check(!('money' in d) && !/amount|cents|"net"/.test(r.text), 'aucun montant dans ce rapport');

check((await get(q)).status === 403 && (await get(q, rival)).status === 403 && (await get(q, `kiwi_till=${await tillToken(SECRET, 'tacos')}`)).status === 403, 'ni anonyme, ni autre commerçant, ni caisse');
const all = (await get(q + '&site=all', owner)).body;
check(all.totals.cur.orders === 17 && all.scope === 'all', 'tous les établissements du compte, ensemble', all.totals.cur.orders);
const empty = (await get('merchant=tacos&from=2026-09-01&to=2026-09-01', owner)).body;
check(empty.totals.cur.orders === 0 && empty.hours.length === 0 && /Aucune commande/.test(empty.headline.fr), 'période vide : une phrase, pas de faux zéro');
const csv = await get(q + '&format=csv&lang=fr', owner);
check(csv.text.includes('"Heure";"13:00";"4";"4";"20,0";"10,0"') && csv.text.includes('"Canal";"Glovo";"1";"1";"8,0"') && /"12,0"/.test(csv.text), 'le CSV : minutes à virgule, une ligne par heure et par canal', csv.text.slice(0, 600));

check(kitchenTime(45, 'fr') === '45 s' && kitchenTime(270, 'fr') === '4,5 min' && kitchenTime(270, 'en') === '4.5 min' && kitchenTime(600, 'fr') === '10 min' && kitchenTime(590, 'fr') === '10 min' && kitchenTime(851, 'ar') === '14 دقيقة', 'les durées se lisent : 45 s, 4,5 min, 14 min');
const hist = Array(120).fill(0); hist[9] = 5; hist[19] = 5;
check(kitchenQuantile(hist, 0.5) === 600 && kitchenOnTime(hist, 10) === 50 && kitchenOnTime(hist, 20) === 100 && kitchenQuantile(Array(120).fill(0), 0.5) === null, 'médiane et part dans l’objectif');
const few = buildKitchen({ hours: [{ pd: 'c', site: 0, h: 0, n: 2, np: 2, sp: 2400000 }] }, () => ({ day: D, hour: 12, weekday: 0 }), (x) => ({ fr: x, en: x, ar: x }), 5);
check(few.tips.length === 0 && !/plus lente/.test(few.headline.fr), 'deux commandes ne font ni pic ni conseil', few.headline);

/* Emporter payé d'avance : remis au paiement, prêt ensuite. */
const PF = '2026-10-20';
order({ sent: at(PF, 13), prep: 9, out: 0.01 });
order({ sent: at(PF, 13, 5), prep: null, out: 0.01 });
const paidFirst = (await get(`merchant=tacos&from=${PF}&to=${PF}`, owner)).body.channels.find((x) => x.channel === 'emporter');
check(paidFirst.prep === 540 && paidFirst.waitN === 0 && paidFirst.total === 540 && paidFirst.totalN === 1, 'payé d’avance : préparation 9 min, aucune attente, et le paiement n’est pas pris pour la fin de la commande', paidFirst);

/* La base de production, au schéma minimum. */
const prod = new DatabaseSync(':memory:');
for (const f of listMigrations().filter((x) => Number(x.slice(0, 4)) <= MINIMUM_SCHEMA_VERSION)) prod.exec(fs.readFileSync(path.join(MIGRATIONS_DIR, f), 'utf8'));
const base = kitchenBase([{ merchant: 'a', cur: { from: 5, to: 9 }, prev: { from: 1, to: 5 } }]);
for (const k of Object.keys(KQ)) prod.prepare(base.sql + '\n' + KQ[k]());
const plan = sql.prepare('EXPLAIN QUERY PLAN ' + base.sql + '\n' + KQ.hours()).all(...base.args).map((x) => x.detail).join(' | ');
check(/order_course_merchant_sent|USING INDEX/.test(plan) && !/SCAN (o|g)\b/.test(plan), 'les requêtes passent par les index, sur le schéma minimum de production', plan);

/* L'écran. */
function screen(l) {
  const window = { KiwiI18n: { getLang: () => l } };
  const box = { window, URL, document: { baseURI: 'https://k.invalid/' } };
  vm.createContext(box);
  for (const f of ['reports-views.js', 'reports-kitchen.js', 'reports-demo.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, 'assets/pages-pro', f), 'utf8'), box);
  return window;
}
const strip = (h) => h.replace(/<style>[\s\S]*?<\/style>/, '');
for (const l of ['fr', 'en', 'ar']) {
  const K = screen(l).KiwiReportKitchen, html = strip(K.render(d));
  check(!/undefined|NaN|\[object|null|—/.test(html) && (html.match(/class="kt-col over"/g) || []).length === 1, `écran (${l}) : une seule heure au-dessus de 15 min, rien de cassé`, html.match(/undefined|NaN|null|—/));
}
const W = screen('fr'), K = W.KiwiReportKitchen;
K.setTarget(30); check(!/kt-col over/.test(K.render(d)) && /Prêtes en 30 min/.test(K.render(d)), 'l’objectif passe à 30 minutes sans relire le serveur');
K.setTarget(7); check(/Prêtes en 30 min/.test(K.render(d)), 'un objectif hors liste est ignoré');
const xss = structuredClone(d); xss.items[0].name = '<img src=x>'; xss.slow[0].items[0].name = '<img src=x>';
check(!/<img/.test(K.render(xss)), 'un nom de plat ne devient jamais du HTML');
check(/Rien à mesurer/.test(K.render(empty)) && !/font-style:\s*italic|!important/.test(K.render(d)), 'période vide : une explication ; ni italique ni !important');
const none = structuredClone(d); none.totals.cur.measured = 0;
check(/aucune marquée prête/.test(K.render(none)) && /Marquer prêt/.test(K.render(none)), 'cuisine qui ne touche jamais « Marquer prêt » : l’écran dit quoi faire');
const at0 = Date.parse('2026-12-18T19:00:00Z');
const demo = W.KiwiReportDemo.build({ report: 'kitchen', preset: 'septJours', site: 'cafeAtlas', anchor: 'cafeAtlas' }, at0);
check(demo.totals.cur.orders > 300 && demo.channels.length === 4 && demo.tips.length >= 2 && demo.slow.length === 8, 'démo : le même calcul, sur les heures de la démo', [demo.totals.cur.orders, demo.tips.length]);
check(W.KiwiReportDemo.csv(demo, 'fr').includes('"Canal";"Glovo"'), 'démo : le CSV se fait sur place');
check(W.KiwiReportDemo.build({ report: 'kitchen', preset: 'septJours', site: 'spaBahia', anchor: 'spaBahia' }, at0).totals.cur.orders === 0, 'démo : un spa n’a pas de cuisine');
console.log(`✓ reports-kitchen · ${n} checks`);
