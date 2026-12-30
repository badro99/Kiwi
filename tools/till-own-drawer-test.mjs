#!/usr/bin/env node
/* tools/till-own-drawer-test.mjs · deux caisses, deux tiroirs : chacune compte le sien.
 *
 *   node tools/till-own-drawer-test.mjs
 *
 * Nuits simulées 5 à 9 (6 et 7 déc.) : deux caisses ouvrent chacune leur
 * service, chacune avec son fond. Le journal d'une caisse reçoit toutes les
 * ventes du magasin par /api/feed (le rapport du jour reste celui du magasin),
 * et son « espèces attendues » (drawerExpected, au Z, à la passation, aux
 * mouvements) comptait aussi l'argent que l'AUTRE caisse avait rangé dans
 * l'autre tiroir : chaque Z attendait le fond plus toutes les espèces du
 * magasin, et le caissier honnête voyait un manquant de la taille des ventes
 * de sa voisine.
 *
 * Le serveur sait qui a écrit chaque vente (sales.written_by, sale.js). Le flux
 * dit à une caisse quelles ventes une AUTRE caisse a encaissées (`otherTill`),
 * service ouvert ou non, sans livrer l'identifiant d'un appareil. Depuis le
 * 30 décembre 2026 la caisse ne les montre et ne les compte nulle part : liste,
 * total, tiroir et Z sont les siens, le tableau de bord seul réunit tout. L'app serveur et OrderPro, sans tiroir à
 * eux, restent comptés partout, comme avant. */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import caisseTestSource from './caisse-test-source.cjs';
import { TILL_COOKIE, tillDeviceToken, makeSession, SESS_COOKIE } from '../functions/auth/_lib.js';
import { onRequestGet } from '../functions/api/feed.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let failures = 0, checks = 0;
const check = (label, cond, detail) => { checks++; if (cond) console.log('  ✓ ' + label); else { failures++; console.log('  ✗ ' + label + (detail ? '\n      ' + detail : '')); } };

/* ── Le flux ─────────────────────────────────────────────────────────────── */
const sql = new DatabaseSync(':memory:');
sql.exec(fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8'));
const SHOP = 'two-drawers', SECRET = 'two-drawers-fixture-only', now = Date.now();
sql.prepare("INSERT INTO accounts (id, email, business, salt, hash, created_ts, status) VALUES ('acc-td', 'owner@drawers.invalid', 'Two Drawers', 'x', 'y', ?, 'active')").run(now);
sql.prepare("INSERT INTO merchant_config (merchant, features, status, account_id, plan, updated_ts) VALUES (?, '{}', 'active', 'acc-td', 'pro', ?)").run(SHOP, now);
const A = 'term_drawerA0000000001', B = 'term_drawerB0000000002';
const sale = sql.prepare('INSERT INTO sales (id, merchant, amount, amount_cents, method, label, ref, ts, written_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
sale.run('s-a', SHOP, 100, 10000, 'cash', 'À emporter #1', '1', now - 5000, 'till:' + A);
sale.run('s-b', SHOP, 40, 4000, 'cash', 'À emporter #2', '2', now - 4000, 'till:' + B);
sale.run('s-b2', SHOP, 15, 1500, 'cash', 'À emporter #3', '3', now - 3500, 'shared:' + B);
sale.run('s-emp', SHOP, 60, 6000, 'cash', 'Table 4', '4', now - 3000, 'employee');
sale.run('s-old', SHOP, 25, 2500, 'cash', 'À emporter #5', '5', now - 2000, 'till');
/* B tient son propre service (ouvert il y a une heure) ; C vend sans jamais ouvrir de service de caisse (Santos Store) : une autre caisse quand même. */
const C = 'term_drawerC0000000003';
const ev = sql.prepare("INSERT INTO cash_session_events (id, merchant, session_id, terminal_id, event_type, expected_cents, actor_id, opened_ts, occurred_ts) VALUES (?, ?, ?, ?, ?, ?, 'x', ?, ?)");
ev.run('ev-b-open', SHOP, 'shift-b', B, 'open', 50000, now - 3600000, now - 3600000);
sale.run('s-c', SHOP, 70, 7000, 'cash', 'À emporter #6', '6', now - 1500, 'till:' + C);
/* B a aussi tenu un service hier, fermé : sa vente d'après la fermeture n'est le tiroir de personne d'autre. */
ev.run('ev-b-open0', SHOP, 'shift-b0', B, 'open', 50000, now - 90000000, now - 90000000);
ev.run('ev-b-close0', SHOP, 'shift-b0', B, 'close', 50000, now - 90000000, now - 86400000);
sale.run('s-b-late', SHOP, 30, 3000, 'cash', 'À emporter #7', '7', now - 80000000, 'till:' + B);
const DB = { prepare(q) { let a = []; return {
  bind(...v) { a = v.map((x) => (x === undefined ? null : x)); return this; },
  async first() { return sql.prepare(q).get(...a) ?? null; },
  async all() { return { results: sql.prepare(q).all(...a) }; },
  async run() { const r = sql.prepare(q).run(...a); return { success: true, meta: { changes: Number(r.changes) } }; },
}; }, async batch(list) { const out = []; for (const s of list) out.push(await s.run()); return out; } };
const env = { DB, AUTH_SECRET: SECRET };
async function feed(cookie, params) {
  const res = await onRequestGet({ request: new Request(`https://k.invalid/api/feed?merchant=${SHOP}${params}`, { headers: { Cookie: cookie, Accept: 'application/json' } }), env });
  const body = await res.json();
  return { status: res.status, sales: body.sales || body.changes || [], raw: JSON.stringify(body) };
}
const tillA = `${TILL_COOKIE}=${await tillDeviceToken(SECRET, SHOP, 0, A)}`;
const owner = `${SESS_COOKIE}=${await makeSession('acc-td', SECRET)}`;
console.log('Le flux dit à une caisse ce que l\'autre caisse a encaissé');
for (const [label, params] of [['la journée (from=)', `&from=${now - 60000}`], ['le curseur (since=)', '&since=0'], ['la fenêtre (window=1)', `&window=1&from=${now - 60000}&to=${now + 60000}`]]) {
  const r = await feed(tillA, params);
  const other = new Set(r.sales.filter((s) => s.otherTill === true).map((s) => s.id));
  check(`${label} : les ventes des autres caisses, et elles seules, sont marquées`, r.status === 200 && other.size === r.sales.filter((s) => /^s-(b|c)/.test(s.id)).length && ['s-b', 's-b2', 's-c'].every((id) => other.has(id)), r.status + ' ' + [...other].join(','));
  check(`${label} : aucun identifiant d'appareil ne sort`, !r.raw.includes(A) && !r.raw.includes(B) && !r.raw.includes('written_by'));
}
/* Une boutique laisse sa caisse ouverte des semaines : son ouverture a 27 jours, ses
   ventes d'aujourd'hui sont toujours dans SON tiroir (24 décembre 2026). */
{
  const D = 'term_drawerD0000000004', E = 'term_drawerE0000000005', day = 86400000;
  ev.run('ev-d-open', SHOP, 'shift-d', D, 'open', 30000, now - 27 * day, now - 27 * day);
  ev.run('ev-e-open', SHOP, 'shift-e', E, 'open', 30000, now - 20 * day, now - 20 * day);
  ev.run('ev-e-close', SHOP, 'shift-e', E, 'close', 30000, now - 20 * day, now - 9 * day);
  sale.run('s-d', SHOP, 90, 9000, 'cash', 'Ticket 8', '8', now - 1200, 'till:' + D);
  sale.run('s-e', SHOP, 35, 3500, 'cash', 'Ticket 9', '9', now - 1100, 'till:' + E);
  const r = await feed(tillA, `&from=${now - 60000}`), mark = (id) => (r.sales.find((s) => s.id === id) || {}).otherTill === true;
  check('une caisse ouverte depuis 27 jours garde son tiroir', r.status === 200 && mark('s-d'), String(mark('s-d')));
  check('une caisse fermée il y a neuf jours et qui vend sans rouvrir reste une autre caisse', mark('s-e'));
  check('la caisse d\'à côté, ouverte ce matin, est toujours reconnue', mark('s-b') && mark('s-b2') && mark('s-c'));
  sql.exec("DELETE FROM sales WHERE id IN ('s-d', 's-e')");
}
/* Un appareil remplacé (navigateur vidé, tablette changée) n'est pas une autre
   caisse : ses jours passés restent au comptoir, jamais ses dernières 24 heures. */
{
  const OLD = 'term_drawerF0000000006', dev = sql.prepare('INSERT INTO till_devices (merchant, device_id, paired_ts, last_seen_ts) VALUES (?, ?, ?, ?)'), day = 86400000;
  dev.run(SHOP, A, now - 2 * day, now); dev.run(SHOP, B, now - 9 * day, now); dev.run(SHOP, OLD, now - 90 * day, now - 2 * day - 1000);
  sale.run('s-f', SHOP, 11, 1100, 'cash', 'Ticket 10', '10', now - 3 * day, 'till:' + OLD); sale.run('s-f2', SHOP, 12, 1200, 'cash', 'Ticket 11', '11', now - 900, 'till:' + OLD);
  sale.run('s-b3', SHOP, 13, 1300, 'cash', 'Ticket 12', '12', now - 3 * day, 'till:' + B);
  const r = await feed(tillA, `&from=${now - 4 * day}`), mark = (id) => (r.sales.find((s) => s.id === id) || {}).otherTill === true;
  check('l\'historique d\'un appareil remplacé reste au comptoir', r.sales.some((s) => s.id === 's-f') && !mark('s-f'));
  check('une vente du jour n\'est jamais reprise d\'un autre appareil', mark('s-f2'));
  check('une caisse toujours en service reste une autre caisse, jours passés compris', mark('s-b3'));
  sql.exec("DELETE FROM sales WHERE id IN ('s-f', 's-f2', 's-b3')");
}
const own = await feed(owner, `&from=${now - 60000}`);
check('le patron voit le magasin sans marque (aucun tiroir n\'est le sien)', own.status === 200 && own.sales.length === 6 && !own.sales.some((s) => 'otherTill' in s), own.status + ' ' + own.sales.length);

/* ── Le tiroir ───────────────────────────────────────────────────────────── */
const code = caisseTestSource.declarations('money', 'minor', 'major', 'rollupLedger', 'journalTotals', 'handoverGapCents', 'drawerExpected', 'cloudSaleJournalEntry', 'ownJournal', 'otherTillCashCents');
function drawer(feedRows, local) {
  const ctx = { window: {}, console, Date, Math, Number, String, Array, Object, Set, Map, Intl, JSON,
    journal: [...local], cashMovements: [], handovers: [], openingFloat: 500 };
  vm.createContext(ctx);
  vm.runInContext(code + '\nglobalThis.__d = drawerExpected; globalThis.__e = cloudSaleJournalEntry;', ctx);
  for (const s of feedRows) ctx.journal.push(ctx.__e(s));
  return ctx.__d();
}
console.log('\nChaque caisse compte son tiroir');
const atA = (await feed(tillA, `&from=${now - 60000}`)).sales;
const mine = [{ id: 's-a', time: new Date(now - 5000), amount: 100, method: 'cash', ref: '1', label: 'À emporter #1' }];
const fromFeed = atA.filter((s) => s.id !== 's-a');
check('la caisse A attend son fond, ses espèces, et celles de l\'app serveur et d\'une caisse sans appareil (685)', drawer(fromFeed, mine) === 500 + 100 + 60 + 25, String(drawer(fromFeed, mine)));
check('sans marque (ancien serveur), rien ne change : tout le magasin (810)', drawer(fromFeed.map(({ otherTill, ...s }) => s), mine) === 810);
const tipped = fromFeed.map((s) => (s.id === 's-b' ? { ...s, tipCents: 500 } : s));
check('le pourboire en espèces de l\'autre caisse reste aussi dans son tiroir', drawer(tipped, mine) === 685, String(drawer(tipped, mine)));
const card = fromFeed.map((s) => (s.id === 's-b' ? { ...s, method: 'card' } : s));
check('une vente carte de l\'autre caisse ne touche pas au tiroir', drawer(card, mine) === 685, String(drawer(card, mine)));


/* ── Le Z ────────────────────────────────────────────────────────────────── */
console.log('\nLe Z de la caisse dit le même tiroir');
{
  const node = () => ({ dataset: {}, style: {}, classList: { add() {}, remove() {}, toggle() {} }, addEventListener() {}, appendChild() {}, setAttribute() {}, querySelector() { return null; }, querySelectorAll() { return []; } });
  const memory = new Map();
  const storage = { getItem: (k) => memory.get(k) || null, setItem: (k, v) => memory.set(k, String(v)), removeItem: (k) => memory.delete(k) };
  const document = { head: node(), body: node(), documentElement: node(), readyState: 'loading', addEventListener() {}, createElement: node, getElementById() { return null; }, querySelector() { return null; }, querySelectorAll() { return []; } };
  const win = { localStorage: storage, KiwiEnv: { isReal: () => true }, addEventListener() {}, KiwiI18n: { getLang: () => 'fr' },
    KiwiVenue: { isCustom: () => true, getCurrentVenue: () => SHOP, getCurrentVenueData: () => ({ slug: SHOP, name: 'Two Drawers' }) } };
  const c = { console, Date, Intl, localStorage: storage, setTimeout() {}, document, window: win };
  vm.createContext(c);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'assets/day-report.js'), 'utf8'), c);
  const ts = (h) => Date.parse('2026-12-06T' + h + ':00Z');
  const sales = [{ id: 'a', amount: 100, ts: ts('19:05'), method: 'cash' }, { id: 'b', amount: 40, ts: ts('19:10'), method: 'cash', tip: 5 }, { id: 'e', amount: 60, ts: ts('19:20'), method: 'cash' }];
  const session = { sessionId: 's1', openedAt: ts('19:00'), openingFloat: 500, countedCash: 660 };
  const z = c.window.KiwiDayReport.build({ day: '2026-12-06', store: { slug: SHOP, name: 'Two Drawers' }, sales, session: { ...session, otherTillCash: 45 } });
  check('attendu au Z : fond + espèces de ce tiroir (+ pourboire de l\'autre caisse retiré avec elle)', Math.round(z.cash.expected * 100) === (500 + 100 + 60) * 100, JSON.stringify(z.cash));
  check('compté 660 : écart nul', z.cash.ecart === 0, String(z.cash.ecart));
  check('le chiffre du jour, lui, reste celui du magasin', Math.round(z.net * 100) === 20000 && Math.round((z.methods.cash || 0) * 100) === 20000, JSON.stringify(z.methods));
  const before = c.window.KiwiDayReport.build({ day: '2026-12-06', store: { slug: SHOP, name: 'Two Drawers' }, sales, session });
  check('sans autre caisse, l\'attendu ne bouge pas', Math.round(before.cash.expected * 100) === (500 + 200 + 5) * 100, String(before.cash.expected));
}
/* ── La boutique et la maison : la même règle (pos-boutique/z-split.js) ───── */
console.log('\nLa boutique compte son tiroir, elle aussi');
{
  const Z = new Function(fs.readFileSync(path.join(ROOT, 'assets/pos-boutique/z-split.js'), 'utf8').replace(/^export \{[^}]*\};?\s*$/m, '') + '\nreturn { zElsewhere, zFloorFrom };')();
  const shift = { openedAt: 1000 };
  check('sa propre vente est dans son tiroir', !Z.zElsewhere({ at: 2000 }, shift) && !Z.zElsewhere({ at: 500 }, shift));
  check('celle d\'une autre caisse n\'y est pas', Z.zElsewhere({ remote: true, otherTill: true, at: 2000 }, shift));
  check('une vente relue du serveur, faite avant l\'ouverture de ce service, est déjà dans le fond', Z.zElsewhere({ remote: true, at: 500 }, shift));
  check('l\'app serveur et un ancien appareil restent comptés ici', !Z.zElsewhere({ remote: true, at: 2000 }, shift));
  check('une autre caisse a clôturé avant : ce service part de cette clôture', Z.zFloorFrom({ sessionId: 's1', closed: true, closedAt: 900 }, shift, 's2') === 900);
  check('les deux ouvertes ensemble : rien à retrancher', Z.zFloorFrom({ sessionId: 's1', closed: true, closedAt: 1500 }, shift, 's2') === 0 && Z.zFloorFrom({ sessionId: 's1', closed: false, closedAt: 0 }, shift, 's2') === 0);
  check('le rapport déjà commencé par ce service garde le même départ', Z.zFloorFrom({ sessionId: 's2', carried: { closedAt: 900 } }, shift, 's2') === 900 && Z.zFloorFrom({ sessionId: 's2' }, shift, 's2') === 0);
}
const closing = fs.readFileSync(path.join(ROOT, 'assets/caisse-accounting/closing.js'), 'utf8');
check('la caisse passe ce montant à son Z (dayReportSession)', /otherTillCash: !ownOnly && typeof otherTillCashCents === 'function' \? otherTillCashCents\(\) \/ 100 : 0/.test(closing));

if (failures) { console.log(`\ntill-own-drawer : ${failures} échec(s) sur ${checks}`); process.exit(1); }
console.log(`✓ till-own-drawer : ${checks} contrôles`);
