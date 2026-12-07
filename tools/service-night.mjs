#!/usr/bin/env node
/* Kiwi · service night — a whole restaurant Saturday, with things going wrong.
 *
 *   npm run sim:saturday                    # the full night (~15 min)
 *   node tools/service-night.mjs --minutes 4 --seed 7
 *   KIWI_SIM_VERBOSE=1 node tools/service-night.mjs
 *
 * Plays one synthetic restaurant end to end on the real local stack
 * (tools/kiwi-local-stack.mjs, every Pages Function + sqlite D1) and the
 * shipped pages:
 *   · two Design 2027 tills (kiwi-caisse.html): the counter, which is the print
 *     hub, and a second register whose clock runs 4 minutes fast and which
 *     runs the real service worker;
 *   · two waiter phones (kiwi-serveur.html), one 3 minutes slow;
 *   · QR guests ordering from their table (public /api/order relay);
 *   · two print bridges on the /api/print/jobs protocol, recording each ticket;
 *   · the dashboard's own API, read at the end.
 * Traffic follows tools/service-night/profile.json (read from production,
 * aggregates only), sped up. The chaos timeline: an answer lost mid-payment,
 * both bridges unplugged then flooding back, two waiters on one table, a carte
 * edit, a deploy (stamps + service-worker generation) mid-rush, a waiter's
 * « Lancer » answer lost, a till offline, the 05:00 business-day turn crossed
 * during the rush, device clock skew, and a live socket that never connects
 * (the stack has no Durable Object: every device holds the night on polling).
 *
 * Then the invariants (tools/service-night/invariants.mjs) and a report:
 * .kiwi/service-night/report.md. Exit 1 when one fails.
 *
 * Synthetic data only. Never production: the stack serves localhost only. */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { startNight, ROOT, MENU, PRICE_CENTS } from './service-night/stack.mjs';
import * as D from './service-night/devices.mjs';
import { checkNight } from './service-night/invariants.mjs';

const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf('--' + name); return i >= 0 ? args[i + 1] : dflt; };
const MINUTES = Number(opt('minutes', process.env.KIWI_SIM_MINUTES || 10));
const SEED = Number(opt('seed', process.env.KIWI_SIM_SEED || 20261205));
const VERBOSE = !!process.env.KIWI_SIM_VERBOSE;
const NO_CHAOS = args.includes('--calm');
const START = opt('start', process.env.KIWI_SIM_START || '04:56');   // Casablanca; the 05:00 turn lands early in the rush
const profile = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/service-night/profile.json'), 'utf8')).simulated;

let puppeteer;
try { puppeteer = createRequire(path.join(ROOT, 'app/package.json'))('puppeteer-core'); }
catch { console.log('○ service night not run: puppeteer-core unavailable (npm --prefix app ci, or symlink app/node_modules)'); process.exit(2); }
const CHROME = process.env.KIWI_CHROMIUM_BIN || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(fs.existsSync);
if (!CHROME) { console.log('○ service night not run: Chromium unavailable'); process.exit(2); }

const OUT_DIR = path.join(ROOT, '.kiwi/service-night');
fs.rmSync(OUT_DIR, { recursive: true, force: true });
fs.mkdirSync(OUT_DIR, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const t0 = Date.now();
const stamp = () => ((Date.now() - t0) / 1000).toFixed(0).padStart(4) + 's';
const timeline = [];
const log = (...a) => { const line = stamp() + ' ' + a.join(' '); timeline.push(line); if (VERBOSE) console.log(line); };
const say = (...a) => { const line = stamp() + ' ' + a.join(' '); timeline.push(line); console.log(line); };

/* A seeded generator: the same seed plays the same night. */
let rs = SEED >>> 0;
const rnd = () => { rs = (rs + 0x6D2B79F5) >>> 0; let t = rs; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = (list) => list[Math.floor(rnd() * list.length)];
const chance = (p) => rnd() < p;
function dishes(n) {
  const mains = MENU.items.filter((i) => i.station === 'cuisine').map((i) => i.id);
  const drinks = MENU.items.filter((i) => i.station === 'bar').map((i) => i.id);
  const out = [];
  for (let i = 0; i < n; i++) out.push(i % 2 === 0 ? pick(mains) : pick(drinks));
  if (chance(0.1)) out.push(out[0]);    // « the same again »: a quantity of 2
  return out;
}
const linesFor = () => Math.max(1, Math.round(profile.linesPerOrder + (rnd() - 0.5) * 2));
const methodFor = () => (chance(profile.cashShare) ? 'cash' : 'card');

/* The night's hour: START today in Casablanca (UTC+0 since 20 Sept 2026). */
function offsetFor(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  const now = new Date();
  const target = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), h, m, 0);
  let off = target - Date.now();
  if (off > 12 * 3600e3) off -= 24 * 3600e3;
  if (off < -12 * 3600e3) off += 24 * 3600e3;
  return off;
}
const clockOffsetMs = offsetFor(START);

/* ── the restaurant opens ─────────────────────────────────────────────── */
say(`service night · seed ${SEED} · ${MINUTES} min of rush from ${START} (Casablanca) · ${NO_CHAOS ? 'calm' : 'with chaos'}`);
const night = await startNight({ tables: profile.tables, verbose: VERBOSE, clockOffsetMs });
say(`stack ${night.base} · store ${night.merchant}`);
const printed = [];
const bridges = night.bridges.map((b) => D.bridge(night, b, { onPrint: (r) => { printed.push(r); log(`print ${r.bridge} → ${r.target && (r.target.ip || r.target.osPrinter)} ${r.kind} ${r.bytes.length}B`); }, log }));

const browserFor = () => puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--lang=fr-FR', '--disable-dev-shm-usage', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost'] });
const counterBrowser = await browserFor();
const floorBrowser = await browserFor();
const pages = [];
const failures = [];   // device steps that threw (each is a defect candidate, reported)
const expected = [];   // steps that failed on a device while chaos was aimed at it

const tillA = await D.openTill(counterBrowser, night, { deviceId: 'term_sim_counter_0001', who: 'caisse comptoir' });
await tillA.evaluate(() => window.KiwiKitchenPrint.setHub(true));
await tillA.waitForFunction(() => window.KiwiKitchenPrint.isHub(), { timeout: 15000 });
const tillB = await D.openTill(counterBrowser, night, { deviceId: 'term_sim_second_0002', who: 'caisse 2', clockSkewMs: 4 * 60e3, sw: true });
const salma = await D.openWaiter(floorBrowser, night, { staffId: 'w_salma', who: 'téléphone Salma' });
const yassine = await D.openWaiter(floorBrowser, night, { staffId: 'w_yassine', who: 'téléphone Yassine', clockSkewMs: -3 * 60e3 });
pages.push(tillA, tillB, salma, yassine);
say('devices up · caisse comptoir (hub d’impression), caisse 2 (+4 min), téléphones Salma et Yassine (−3 min), 2 ponts');

/* What the server held for a table when a step on it failed: its last
   visits (who closed them, when) and the shared floor's state (who wrote it).
   A phone that lost its visit then names the path that closed it. */
function tableFacts(label) {
  const m = /table (\w+)/.exec(label);
  if (!m) return '';
  try {
    const now = Date.now() + clockOffsetMs, ago = (t) => Math.round((now - Number(t || 0)) / 1000) + 's';   // server time
    const sales = (id) => night.db.prepare('SELECT amount_cents, method, written_by, channel, ts, received_ts FROM sales WHERE merchant = ? AND session_id = ? ORDER BY ts')
      .all(night.merchant, id).map((r) => `${r.amount_cents / 100} ${r.method} by ${r.written_by || r.channel || '?'} -${ago(r.received_ts || r.ts)}`);
    const visits = night.db.prepare("SELECT id, status, closed_by, opened_ts, closed_ts FROM table_sessions WHERE merchant = ? AND table_no = ? AND mode = 'table' ORDER BY opened_ts DESC LIMIT 3")
      .all(night.merchant, m[1]).map((v) => `${String(v.id).slice(-5)} ${v.status}${v.closed_by ? ' by ' + v.closed_by : ''} opened -${ago(v.opened_ts)}${v.closed_ts ? ' closed -' + ago(v.closed_ts) : ''} sales {${sales(v.id).join(', ')}}`);
    const doc = night.db.prepare("SELECT data FROM store_docs WHERE merchant = ? AND feature = 'service-events'").get(night.merchant);
    const st = doc && (JSON.parse(doc.data || '{}').states || {})[m[1]];
    return ` · server: [${visits.join('; ')}] floor ${st ? `${st.status} from ${st.source} -${ago(st.ts)}` : 'none'}`;
  } catch (e) { return ' · server: unreadable (' + String(e.message).slice(0, 60) + ')'; }
}

/* ── one queue per device: a person does one thing at a time ─────────── */
function worker(page) {
  let chain = Promise.resolve();
  return (label, fn) => {
    const run = chain.then(async () => {
      const t = Date.now();
      try { return await fn(page); }
      catch (e) {
        const msg = `${page.who} · ${label}: ${String(e && e.message || e).split('\n')[0].slice(0, 900)}` + tableFacts(label);
        /* A step that fails while chaos is aimed at this device is the chaos
           working: logged, not a defect by itself (the invariants judge what
           it left behind). */
        let shot = '';
        try {
          shot = path.join(OUT_DIR, `step-${failures.length + expected.length + 1}.png`);
          await page.screenshot({ path: shot });
          shot = ' [' + path.relative(ROOT, shot) + ']';
        } catch (_) { shot = ''; }
        await (page.who.startsWith('caisse') ? D.tillRecover(page) : D.waiterToFloor(page)).catch(() => {});
        if (page.chaos) { expected.push(msg + ' (during « ' + page.chaos + ' »)' + shot); say('~ ' + msg); }
        else { failures.push(msg + shot); say('✗ ' + msg); }
        return { failed: true, error: String(e && e.message || e) };
      } finally { log(`${page.who} · ${label} (${((Date.now() - t) / 1000).toFixed(1)} s)`); }
    });
    chain = run.catch(() => {});
    return run;
  };
}
const dev = { A: worker(tillA), B: worker(tillB), S: worker(salma), Y: worker(yassine) };
const waiterOf = { w_salma: dev.S, w_yassine: dev.Y };

/* Tables: 1-10 for the floor, 11-12 for QR guests. */
const busy = new Set();
async function freeTable(range) {
  for (const end = Date.now() + 90000; Date.now() < end;) {
    const choices = range.filter((t) => !busy.has(t));
    if (choices.length) { const t = pick(choices); busy.add(t); return t; }
    await sleep(400);
  }
  return null;   // every table taken (or still owed): this party goes elsewhere
}
const FLOOR = Array.from({ length: Math.min(10, profile.tables) }, (_, i) => String(i + 1));
const QR = Array.from({ length: Math.max(0, profile.tables - 10) }, (_, i) => String(i + 11));

const parties = [];
let partySeq = 0;
const sessionOf = (table) => {
  const row = night.db.prepare("SELECT session_id FROM orders WHERE merchant = ? AND table_no = ? AND session_id IS NOT NULL ORDER BY created_ts DESC LIMIT 1").get(night.merchant, table);
  return row ? row.session_id : null;
};
async function settledOnServer(party, ms = 20000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const unpaid = night.db.prepare("SELECT COUNT(*) AS n FROM orders WHERE merchant = ? AND session_id = ? AND paid_ts IS NULL AND status <> 'rejected' AND cancel_ts IS NULL").get(night.merchant, party.sessionId).n;
    if (!unpaid) return true;
    await sleep(500);
  }
  return false;
}

/* The till must see the whole bill before it cashes it, as a cashier waits
   for the last round: what the server holds unpaid for the visit, to the
   centime, on the till's own bill. */
async function waitForBill(p, party, ms = 25000) {
  const want = night.db.prepare("SELECT COALESCE(SUM(total),0) AS t FROM orders WHERE merchant = ? AND session_id = ? AND paid_ts IS NULL AND status <> 'rejected' AND cancel_ts IS NULL").get(night.merchant, party.sessionId || '').t;
  const end = Date.now() + ms;
  for (;;) {
    await D.tillSync(p);
    const got = await D.tillTableCents(p, party.table).catch(() => -1);
    if (got === Math.round(Number(want) * 100)) return got;
    if (Date.now() > end) throw new Error(`the till shows ${got / 100} MAD for table ${party.table}, the server holds ${want} MAD unpaid · ${await D.tillTableState(p, party.table).catch((e) => 'state unreadable ' + e.message)}`);
    await sleep(1500);
  }
}

/* A party at a table: seated by a waiter (or the till), one or more rounds,
   then the bill. */
async function tableParty() {
  const table = await freeTable(FLOOR);
  if (!table) return null;
  const party = { id: ++partySeq, kind: 'table', table, rounds: [], tenders: 1, paid: false };
  parties.push(party);
  const waiterId = pick(['w_salma', 'w_yassine']);
  const opener = chance(0.8) ? waiterOf[waiterId] : dev.A;
  const first = dishes(linesFor());
  const r1 = await opener(`table ${party.table} · round 1 (${first.length})`, (p) => p.who.startsWith('téléphone') ? D.waiterOrder(p, party.table, first) : D.tillOrder(p, party.table, first));
  party.rounds.push({ items: first, ok: !(r1 && r1.failed) });
  await sleep(1500 + rnd() * 3000);
  party.sessionId = sessionOf(party.table);
  if (r1 && r1.failed && !night.db.prepare("SELECT COUNT(*) AS n FROM orders WHERE merchant = ? AND session_id = ? AND paid_ts IS NULL").get(night.merchant, party.sessionId || '').n) {
    party.abandoned = true; busy.delete(party.table); return party;   // nothing reached the kitchen: the guests walk out, nothing to cash
  }
  if (chance(profile.reopenedVisitShare)) {
    const more = dishes(Math.max(1, Math.round(linesFor() / 2)));
    const who = chance(0.5) ? dev.A : waiterOf[waiterId];
    if (who === dev.A) await dev.A('sync', D.tillSync);
    const r2 = await who(`table ${party.table} · round 2 (${more.length})`, (p) => p.who.startsWith('téléphone') ? D.waiterOrder(p, party.table, more) : D.tillOrder(p, party.table, more));
    party.rounds.push({ items: more, ok: !(r2 && r2.failed) });
    await sleep(1000 + rnd() * 2000);
  }
  /* The bill. */
  const split = chance(profile.splitShare);
  const how = split ? [methodFor(), methodFor()] : methodFor();
  party.tenders = split ? 2 : 1;
  const payer = split ? dev.B : chance(0.15) ? waiterOf[waiterId] : chance(0.7) ? dev.A : dev.B;
  if (payer === dev.A || payer === dev.B) {
    await payer('sync', async (p) => { await D.tillSync(p); await sleep(1200); });
    /* The till must see the whole bill before it cashes it, as a cashier waits for the last round. */
    await payer(`table ${party.table} · wait for the bill`, (p) => waitForBill(p, party));
  } else {
    await payer('sync', async (p) => { await D.waiterSync(p); await sleep(1500); });
  }
  let r = await payer(`table ${party.table} · pay ${JSON.stringify(how)}`, (p) => p.who.startsWith('téléphone') ? D.waiterPay(p, party.table, how) : D.tillPayTable(p, party.table, how));
  party.payer = payer === dev.A ? 'caisse comptoir' : payer === dev.B ? 'caisse 2' : 'téléphone';
  if (r && r.failed && party.payer === 'téléphone') {
    /* The phone would not take it: the guests pay at the counter, as they would. */
    await dev.A('sync', async (p) => { await D.tillSync(p); await sleep(1200); });
    await dev.A(`table ${party.table} · wait for the bill`, (p) => waitForBill(p, party));
    r = await dev.A(`table ${party.table} · pay ${JSON.stringify(how)} (the phone refused)`, (p) => D.tillPayTable(p, party.table, how));
    party.payer = 'caisse comptoir';
  }
  party.paid = !(r && r.failed) && r !== false;
  if (party.sessionId) {
    const ok = await settledOnServer(party);
    if (!ok && party.paid) failures.push(`table ${party.table} (party ${party.id}): paid on ${party.payer}, still owed on the server 20 s later`);
    /* A table still owed is not seated again: a new party would join the unpaid visit and blur both bills. */
    if (!ok) { party.stuck = true; return party; }
  }
  busy.delete(party.table);
  return party;
}

async function takeawayParty() {
  const items = dishes(Math.max(1, Math.round(linesFor() * 0.7)));
  const party = { id: ++partySeq, kind: 'takeaway', items, cents: items.reduce((s, id) => s + PRICE_CENTS[id], 0), paid: false };
  parties.push(party);
  const r = await dev.B(`à emporter (${items.length})`, (p) => D.tillTakeaway(p, items, methodFor()));
  party.paid = !(r && r.failed);
  return party;
}

/* A QR guest: sits, orders from the phone; the counter accepts; the counter cashes. */
async function qrParty() {
  if (!QR.length) return null;
  const qrTable = await freeTable(QR);
  if (!qrTable) return null;
  const party = { id: ++partySeq, kind: 'qr', table: qrTable, rounds: [], tenders: 1, paid: false };
  parties.push(party);
  const guest = await D.guestOrder(night);
  const seat = await guest.call('POST', '/api/order/session', { merchant: night.merchant, mode: 'table', table: party.table });
  if (seat.status !== 200 || !seat.body || !seat.body.session) { failures.push(`QR table ${party.table}: the guest could not sit (${seat.status} ${JSON.stringify(seat.body).slice(0, 120)})`); busy.delete(party.table); return party; }
  party.sessionId = seat.body.session;
  const items = dishes(linesFor());
  const lines = Object.entries(items.reduce((m, id) => ((m[id] = (m[id] || 0) + 1), m), {})).map(([id, qty]) => ({ id, qty }));
  const ord = await guest.call('POST', '/api/order', { merchant: night.merchant, mode: 'table', table: party.table, session: party.sessionId, ref: 'qr-' + party.id + '-' + SEED, lines });
  if (ord.status !== 200 || !ord.body || !ord.body.id) { failures.push(`QR table ${party.table}: order refused (${ord.status} ${JSON.stringify(ord.body).slice(0, 160)})`); busy.delete(party.table); return party; }
  party.rounds.push({ items, ok: true, orderId: ord.body.id });
  await dev.A(`QR table ${party.table} · accept #${ord.body.number}`, async (p) => {
    const end = Date.now() + 20000;
    for (;;) {
      await D.tillSync(p);
      const seen = await p.evaluate((id) => !!(window.KiwiOrderInbox.orders() || {})[id], ord.body.id);
      if (seen) break;
      if (Date.now() > end) throw new Error('the counter never saw the QR order');
      await sleep(1000);
    }
    await p.evaluate((id) => window.KiwiOrderInbox.setStatus(id, 'accepted'), ord.body.id);
  });
  await sleep(2000 + rnd() * 2000);
  await dev.A(`QR table ${party.table} · wait for the bill`, (p) => waitForBill(p, party));
  const how = methodFor();
  const r = await dev.A(`QR table ${party.table} · pay ${how}`, (p) => D.tillPayTable(p, party.table, how));
  party.paid = !(r && r.failed);
  if (!(await settledOnServer(party))) { party.stuck = true; return party; }   // still owed: never seated again
  busy.delete(party.table);
  return party;
}

/* ── chaos ───────────────────────────────────────────────────────────── */
const chaos = [];
const at = (frac, name, fn) => chaos.push({ frac, name, fn });
if (!NO_CHAOS) {
  at(0.12, 'wifi drops on the counter till mid-payment (the server writes, the answer is lost)', async () => {
    const a = await tillA.dropNext('/api/sale', 5000);
    tillA.chaos = 'answer lost mid-payment';
    const r = await Promise.race([a.finished.then(() => 'hit'), sleep(90000).then(() => 'no payment in 90 s')]);
    await sleep(3000); tillA.chaos = null;
    return r === 'hit' ? `answer lost for ${a.hits[0] && a.hits[0].status} /api/sale, back online after 5 s` : r;
  });
  at(0.22, 'both print bridges unplugged for 60 s, then they flood back', async () => {
    bridges.forEach((b) => { b.online = false; });
    await sleep(60000);
    const queued = night.db.prepare("SELECT COUNT(*) AS n FROM print_jobs WHERE merchant = ? AND status = 'queued'").get(night.merchant).n;
    bridges.forEach((b) => { b.online = true; });
    return `${queued} jobs waiting when the bridges came back`;
  });
  at(0.32, 'two waiters send to the same table at the same moment', async () => {
    const table = await freeTable(FLOOR);
    const party = { id: ++partySeq, kind: 'table', table, rounds: [], tenders: 1, paid: false, chaos: 'two waiters' };
    parties.push(party);
    const a = dishes(2), b = dishes(2);
    const [ra, rb] = await Promise.all([
      dev.S(`table ${table} · same-table race`, (p) => D.waiterOrder(p, table, a)),
      dev.Y(`table ${table} · same-table race`, (p) => D.waiterOrder(p, table, b)),
    ]);
    party.rounds.push({ items: a, ok: !(ra && ra.failed) }, { items: b, ok: !(rb && rb.failed) });
    await sleep(2500);
    party.sessionId = sessionOf(table);
    const sessionsOpen = night.db.prepare("SELECT COUNT(DISTINCT session_id) AS n FROM orders WHERE merchant = ? AND table_no = ? AND paid_ts IS NULL AND status <> 'rejected'").get(night.merchant, table).n;
    if (sessionsOpen > 1) failures.push(`table ${table}: two waiters at once opened ${sessionsOpen} separate visits`);
    await dev.A('sync', async (p) => { await D.tillSync(p); await sleep(1500); });
    const r = await dev.A(`table ${table} · pay the raced bill`, (p) => D.tillPayTable(p, table, 'cash'));
    party.paid = !(r && r.failed);
    await settledOnServer(party);
    busy.delete(table);
    return `${sessionsOpen} visit(s) for one table`;
  });
  at(0.42, 'the owner edits the carte mid-service (a price moves, a dish is added)', async () => {
    const menu = JSON.parse(JSON.stringify(MENU));
    menu.items.find((i) => i.id === 'b_the').price = 16;
    menu.items.push({ id: 'p_rfissa', name: 'Rfissa', price: 79.5, catId: 'c_plats', station: 'cuisine', avail: true });
    const r = await fetch(night.base + '/api/menu', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: night.cookies.owner, Origin: night.base }, body: JSON.stringify({ merchant: night.merchant, type: 'restaurant', data: menu,
      expectedUpdatedTs: (night.db.prepare('SELECT updated_ts FROM menus WHERE merchant = ?').get(night.merchant) || {}).updated_ts || 0 }) });   /* the lock the dashboard sends */
    if (r.status === 200) { PRICE_CENTS.b_the = 1600; PRICE_CENTS.p_rfissa = 7950; MENU.items.find((i) => i.id === 'b_the').price = 16; }
    return `POST /api/menu ${r.status}`;
  });
  at(0.52, 'a deploy lands mid-rush: stamps and the service-worker generation move, two devices reload', async () => {
    const files = ['assets/caisse/till-frame.js', 'assets/orderpro-inbox.js'];
    for (const f of files) fs.appendFileSync(path.join(night.site, f), '\n/* deploy ' + Date.now() + ' */\n');
    let out = '';
    try {
      out += execFileSync(process.execPath, ['tools/bump-stamp.js', ...files], { cwd: night.site, stdio: 'pipe' }).toString().split('\n').filter(Boolean).slice(-1)[0] || '';
      out += ' · ' + (execFileSync(process.execPath, ['tools/bump-stamp.js', '--sw'], { cwd: night.site, stdio: 'pipe' }).toString().split('\n').filter(Boolean).slice(-1)[0] || '');
    } catch (e) { return 'bump-stamp failed: ' + String(e.stderr || e.message).slice(0, 200); }
    await dev.B('reload after deploy', async (p) => { await p.reload({ waitUntil: 'load' }); await p.waitForFunction(() => window.__kiwiCaisseBootedAsDemo === false, { timeout: 30000 }); await sleep(2500); await D.toFloor(p).catch(() => {}); });
    await dev.Y('reload after deploy', async (p) => { await p.reload({ waitUntil: 'load' }); await p.waitForFunction(() => document.getElementById('screen-main')?.classList.contains('is-active'), { timeout: 30000 }); });
    return out;
  });
  at(0.62, 'a waiter’s « Lancer » reaches the kitchen but the answer is lost', async () => {
    const a = await salma.dropNext('/api/order/queue', 4000, '"create":true');
    salma.chaos = '« Lancer » answer lost';
    const r = await Promise.race([a.finished.then(() => 'hit'), sleep(90000).then(() => 'no send in 90 s')]);
    await sleep(3000); salma.chaos = null;
    return r === 'hit' ? `answer lost for ${a.hits[0] && a.hits[0].status} /api/order/queue` : r;
  });
  at(0.72, 'the second till loses the network for 25 s during takeaway sales', async () => {
    await tillB.setOfflineMode(true); tillB.chaos = 'till offline';
    await sleep(25000);
    await tillB.setOfflineMode(false); setTimeout(() => { tillB.chaos = null; }, 15000);
    await tillB.evaluate(() => window.dispatchEvent(new Event('online'))).catch(() => {});
    return 'back online';
  });
}

/* ── the rush ────────────────────────────────────────────────────────── */
const RUSH_MS = MINUTES * 60e3;
const running = new Set();
const track = (p) => { running.add(p); p.finally(() => running.delete(p)); return p; };
const chaosRuns = chaos.map((c) => track(sleep(c.frac * RUSH_MS).then(async () => {
  say('⚡ ' + c.name);
  try { c.result = await c.fn(); } catch (e) { c.result = 'chaos step failed: ' + String(e && e.message || e).slice(0, 200); }
  say('  → ' + c.result);
})));
const rushEnd = Date.now() + RUSH_MS;
let lastPrint = 0;
while (Date.now() < rushEnd) {
  const r = rnd();
  if (r < profile.tableShare) track(tableParty());
  else if (r < profile.tableShare + profile.orderProShare) track(qrParty());
  else track(takeawayParty());
  /* Enough parties in flight to keep every device busy, not so many they queue for minutes. */
  while (running.size >= 9 && Date.now() < rushEnd) await sleep(300);
  await sleep(1500 + rnd() * 2500);
  if (Date.now() - lastPrint > 60000) { lastPrint = Date.now(); say(`… ${parties.length} parties, ${parties.filter((p) => p.paid).length} paid, ${printed.length} tickets printed`); }
}
say('rush over · waiting for the last bills');
await Promise.race([Promise.allSettled([...running]), sleep(6 * 60e3)]);
await Promise.allSettled(chaosRuns);
await sleep(8000);   // the bridges drain

/* ── closing: each till's own report, then its Z, the dashboard, then 31 minutes later ── */
const TILLS = [[tillA, dev.A, 'term_sim_counter_0001'], [tillB, dev.B, 'term_sim_second_0002']];
const FLOAT_CENTS = 30000;   // openServiceFloat(page, 300)
/* The product's rule (assets/caisse-accounting/cloud-sales.js): a till's
   journal is the STORE's settled sales since its service opened, whichever
   device took them (/api/feed), and its « Rapport du jour » keeps the
   business day of the service's last activity (closing.js · currentBusinessDay),
   reaching back to the service's opening when that came before 05:00
   (day-report.js · shiftFrom, 6 Dec 2026). So each till is judged against the
   server's ledger over that same window. */
const reportFrom = (win) => (win.opened > 0 ? win.opened : win.from);
/* drawerCash: the cash in ONE till's drawer, its own sales plus the cash no till device took
   (waiter app, OrderPro). Each till runs its own service and float (two-tills.js otherTillCashCents). */
const storeLedger = (from, to, device = '') => night.db.prepare(`SELECT COALESCE(SUM(amount_cents),0) AS net,
  COALESCE(SUM(CASE WHEN method = 'cash' THEN amount_cents ELSE 0 END),0) AS cash,
  COALESCE(SUM(CASE WHEN method = 'cash' AND ((COALESCE(written_by, '') NOT GLOB 'till:*' AND COALESCE(written_by, '') NOT GLOB 'shared:*')
    OR written_by IN ('till:' || ?, 'shared:' || ?)) THEN amount_cents ELSE 0 END),0) AS drawerCash,
  COALESCE(SUM(CASE WHEN method = 'card' THEN amount_cents ELSE 0 END),0) AS card, COUNT(*) AS n
  FROM sales WHERE merchant = ? AND void_ts IS NULL AND ts >= ? AND ts < ?`).get(device, device, night.merchant, from, to);
const tillWindow = (page) => page.evaluate(() => {
  const day = currentBusinessDay();
  const b = window.KiwiDayReport.dayBounds(day);
  return { day, from: b.from, to: b.to, opened: shiftOpenedAt ? shiftOpenedAt.getTime() : 0 };
});
/* What each till still holds back from the server: the sale outbox. A sale
   rung on a till and absent from the ledger shows up here, not as a guess. */
const outboxes = [];
for (const [p] of TILLS) {
  const o = await p.evaluate(async () => {
    const st = window.KiwiSaleQueue ? window.KiwiSaleQueue.status() : null;
    /* Reachability, read OUTSIDE /api/: a 401 on any /api read pauses every read
       of the till for thirty minutes (kiwi-env.js), sales feed included. Probing
       /api/zz-none here silenced both tills a minute before their « Rapport du
       jour » was judged (third chaos night, 6 Dec 2026). */
    let probe = 0; try { probe = (await fetch('/kiwi-sw.js?probe=' + Date.now(), { cache: 'no-store' })).status; } catch (_) { probe = -1; }
    return { online: navigator.onLine, probe, pending: st && st.pending, held: st && st.held, blocked: st && st.blocked, sending: st && st.sending,
      total: st && st.total, oldest: st && st.oldestPendingAt, blockedEntries: st && (st.blockedEntries || []).slice(0, 3).map((b) => JSON.stringify(b).slice(0, 160)) };
  }).catch((e) => ({ error: String(e.message || e).slice(0, 160) }));
  outboxes.push(`${p.who}: ${JSON.stringify(o)}`);
  log(`${p.who} · outbox at closing ${JSON.stringify(o)}`);
}
const tillReports = [];
const windows = {};
for (const [p, w, deviceId] of TILLS) {
  const r = await w('« Rapport du jour »', async (page) => {
    const win = windows[deviceId] = await tillWindow(page);
    const net = await D.tillReportNet(page);
    const want = storeLedger(reportFrom(win), win.to).net;
    /* When they disagree, name the receipts: the till's journal against the
       server's rows in the same window, by sale id. */
    let diff = [];
    if (net !== Number(want)) {
      const mine = await page.evaluate(({ from, to }) => (typeof journal !== 'undefined' ? journal : []).filter((e) => e && !e.voided)
        .map((e) => ({ id: String(e.serverSaleId || e.sid || e.id || ''), ts: +new Date(e.time), cents: Math.round(Number(e.amount) * 100), method: e.method, label: e.label || e.ref || '', kind: e.kind || '' }))
        .filter((e) => e.ts >= from && e.ts < to), { from: reportFrom(win), to: win.to });
      const rows = night.db.prepare('SELECT id, amount_cents, method, label, written_by FROM sales WHERE merchant = ? AND void_ts IS NULL AND ts >= ? AND ts < ?').all(night.merchant, reportFrom(win), win.to);
      const byId = new Map(rows.map((r) => [String(r.id), r]));
      for (const e of mine) {
        const r = byId.get(e.id);
        if (!r) diff.push(`till only: ${e.label} ${(e.cents / 100).toFixed(2)} ${e.method}${e.kind ? ' (' + e.kind + ')' : ''}`);
        else if (Number(r.amount_cents) !== e.cents) diff.push(`${e.label}: till ${(e.cents / 100).toFixed(2)}, server ${(r.amount_cents / 100).toFixed(2)}`);
      }
      const ids = new Set(mine.map((e) => e.id));
      for (const r of rows) if (!ids.has(String(r.id))) diff.push(`server only: ${r.label} ${(r.amount_cents / 100).toFixed(2)} ${r.method} (${r.written_by})`);
      /* Is the till's sales feed (/api/feed, live-link.js watchFeed) still alive? */
      const feed = await page.evaluate(() => { const st = window.KiwiLive && window.KiwiLive.status ? window.KiwiLive.status() : null;
        return st ? { lastSyncAgoS: st.lastSync ? Math.round((Date.now() - st.lastSync) / 1000) : null, error: st.feedError || '', bridged: st.bridged, hidden: document.hidden } : null; }).catch(() => null);
      const rel = (t) => '+' + ((t - t0) / 1000).toFixed(0) + 's';
      if (feed) { feed.asked = (page.feedAsked || []).slice(-6).map(rel); feed.answered = page.calls.filter((c) => c.p === '/api/feed').slice(-6).map((c) => rel(c.t) + (c.s === 200 ? '' : ' ' + c.s)); feed.poll = await page.evaluate(() => window.KiwiPoll && window.KiwiPoll.mode()).catch(() => null); }
      diff.unshift('feed ' + JSON.stringify(feed));
    }
    return { who: page.who, net, want, day: win.day, diff: diff.slice(0, 13) };
  });
  tillReports.push(r && r.failed ? { who: p.who, error: r.error } : r);
}
const zReports = [];
for (const [p, w, deviceId] of TILLS) {
  const win = windows[deviceId] || { opened: 0 };
  const led = storeLedger(win.opened, Date.now() + clockOffsetMs + 86400e3, deviceId);   // the whole service; the drawer is this till's own
  const r = await w('Z (clôture)', (page) => D.tillCloseZ(page, { countedCents: FLOAT_CENTS + Number(led.drawerCash), cardCents: Number(led.card) }));
  if (r && r.failed) { zReports.push({ who: p.who, ok: false, detail: 'the close did not run · ' + String(r.error).slice(0, 160) }); continue; }
  await sleep(4000);
  /* The Z travels through the till's outbox after the reload: give it time. */
  let z = null;
  for (let i = 0; i < 20 && !z; i++) {
    z = night.db.prepare('SELECT * FROM z_reconciliations WHERE merchant = ? AND terminal_id = ? ORDER BY updated_ts DESC LIMIT 1').get(night.merchant, deviceId) || null;
    if (z && JSON.parse(z.result_json || '{}').closed === false) z = null;
    if (!z) await sleep(1000);
  }
  const close = night.db.prepare("SELECT * FROM cash_session_events WHERE merchant = ? AND terminal_id = ? AND event_type = 'close' ORDER BY occurred_ts DESC LIMIT 1").get(night.merchant, deviceId);
  const problems = [];
  if (r.openBills && r.openBills.length) problems.push(`closed with open bills on tables ${r.openBills.join(', ')}`);
  if (r.expectedCash !== FLOAT_CENTS + Number(led.drawerCash)) problems.push(`drawer expected ${(r.expectedCash / 100).toFixed(2)} MAD, the server's cash for this drawer since this service opened is ${((FLOAT_CENTS + Number(led.drawerCash)) / 100).toFixed(2)} MAD (float included; store cash ${(Number(led.cash) / 100).toFixed(2)})`);
  if (Number.isFinite(r.expectedCard) && r.expectedCard !== Number(led.card)) problems.push(`card total expected ${(r.expectedCard / 100).toFixed(2)} MAD, server ${(Number(led.card) / 100).toFixed(2)} MAD`);
  if (!close) problems.push('no cash-session close event reached the server');
  else if (Number(close.gap_cents) !== 0) problems.push(`close event gap ${(Number(close.gap_cents) / 100).toFixed(2)} MAD (expected ${(close.expected_cents / 100).toFixed(2)}, counted ${(close.counted_cents / 100).toFixed(2)})`);
  if (!z) problems.push('no closed Z reached /api/z-reconciliation');
  else if (z.status !== 'matched') {
    const res = JSON.parse(z.result_json || '{}');
    problems.push(`Z ${z.status}: reported ${(z.reported_cents / 100).toFixed(2)} MAD / ${z.reported_count}, server ${(z.server_cents / 100).toFixed(2)} MAD / ${z.server_count}; missing ${res.missing?.length || 0}, mismatched ${res.mismatched?.length || 0}, unreported ${res.unreported?.length || 0}, unqueued ${res.unqueuedCount || 0}`);
  }
  zReports.push({ who: p.who, ok: !problems.length, detail: problems.length ? problems.join(' · ') : `Z matched: ${(z.reported_cents / 100).toFixed(2)} MAD over ${z.reported_count} receipts, drawer to the centime` });
}
let dashboard = null;
{
  const from = Date.now() + clockOffsetMs - 2 * 86400e3, to = Date.now() + clockOffsetMs + 86400e3;
  const r = await fetch(`${night.base}/api/sales-summary?merchant=${night.merchant}&from=${from}&to=${to}`, { headers: { Cookie: night.cookies.owner } });
  const j = await r.json().catch(() => null);
  if (r.ok && j && Array.isArray(j.days)) {
    dashboard = j.days.reduce((s, d) => ({ cents: s.cents + d.cents, count: s.count + d.count, refundCents: s.refundCents + (d.refundCents || 0) }), { cents: 0, count: 0, refundCents: 0 });
    dashboard.days = j.days.map((d) => `${d.day}: ${d.count} sales ${(d.cents / 100).toFixed(2)} MAD`);
  } else failures.push(`dashboard /api/sales-summary ${r.status} ${JSON.stringify(j).slice(0, 160)}`);
}

say('31 minutes later (every clock jumps)');
night.jumpClock();
for (const p of pages) await D.jumpPageClock(p, 31 * 60e3);
await sleep(32000);   // the till frees a « Réglée » table on its 30 s sweep (assets/caisse/paid-stay.js)
const floorAfterJump = { server: {}, devices: {} };
{
  const r = await fetch(`${night.base}/api/service/events?merchant=${night.merchant}&since=0`, { headers: { Cookie: night.cookies.owner } });
  const j = await r.json().catch(() => null);
  for (const [t, st] of Object.entries((j && j.states) || {})) floorAfterJump.server[t] = st && st.status;
  for (const [p, sync] of [[tillA, D.tillSync], [salma, D.waiterSync]]) {
    await sync(p); await sleep(3500); await sync(p); await sleep(1500);
    floorAfterJump.devices[p.who] = await p.evaluate(() => Object.fromEntries(Object.entries(typeof tables !== 'undefined' ? tables : {}).map(([k, v]) => [k, v && v.status]))).catch(() => ({}));
  }
}

const pageErrors = pages.flatMap((p) => p.errors);
const stackErrors = night.stackLog.join('').split('\n').filter((l) => /\[stack\] 5\d\d|Error|error/.test(l) && !/unbound|ECONNRESET/.test(l)).slice(0, 30);
const results = checkNight({ db: night.db, merchant: night.merchant, printed, parties, tillReports, dashboard, floorAfterJump, zReports, pageErrors, stackErrors });

/* ── the report ──────────────────────────────────────────────────────── */
const counts = {
  parties: parties.length, paid: parties.filter((p) => p.paid).length,
  orders: night.db.prepare('SELECT COUNT(*) AS n FROM orders WHERE merchant = ?').get(night.merchant).n,
  sales: night.db.prepare('SELECT COUNT(*) AS n FROM sales WHERE merchant = ? AND void_ts IS NULL').get(night.merchant).n,
  printed: printed.length, calls: pages.reduce((s, p) => s + p.calls.length, 0),
};
const lines = [];
lines.push(`# Service night · seed ${SEED}`, '', `${new Date().toISOString()} · ${MINUTES} min rush from ${START} Casablanca · ${((Date.now() - t0) / 60000).toFixed(1)} min wall clock`, '');
lines.push(`${counts.parties} parties (${counts.paid} paid) · ${counts.orders} orders · ${counts.sales} live sales · ${counts.printed} print jobs · ${counts.calls} API calls from the devices · ${pages.reduce((s, p) => s + (p.tapMisses || 0), 0)} table taps the till missed (tapped again) · ${pages.reduce((s, p) => s + (p.lancerRetries || 0), 0)} « Lancer » refused as a stale visit (sent again)`, '');
if (dashboard) lines.push('Dashboard days: ' + dashboard.days.join(' · '), '');
lines.push('Sale outbox at closing:', ...outboxes.map((l) => `- ${l}`), '');
{ const taps = pages.flatMap((p) => (p.tapLog || []).map((l) => `${p.who} · ${l}`)); if (taps.length) lines.push('Taps the till missed:', ...taps.slice(0, 20).map((l) => `- ${l}`), ''); }
/* Every refused API call, per device: one 401 on a till read pauses all its reads for thirty minutes (assets/kiwi-env.js). */
/* A server phone answers 401 on reads outside its routes by design (kiwi-env.js staffApp): its 401s are left out. */
{ const refused = pages.flatMap((p) => p.calls.filter((c) => c.s >= 400 && c.s < 500 && !(c.s === 401 && /téléphone/.test(p.who))).slice(-30).map((c) => `${p.who} · +${((c.t - t0) / 1000).toFixed(0)}s · ${c.s} ${c.m} ${c.p}${c.q || ''}`)); if (refused.length) lines.push('Refused API calls (4xx):', ...refused.map((l) => `- ${l}`), ''); }
/* Totals per device and route: the list above keeps only the last 30 of each device. */
{ const tally = {}; pages.forEach((p) => p.calls.filter((c) => c.s >= 400 && c.s < 500 && !(c.s === 401 && /téléphone/.test(p.who))).forEach((c) => { const k = `${p.who} · ${c.s} ${c.m} ${c.p}${/feature=/.test(c.q || '') ? ' ' + c.q.slice(c.q.indexOf('feature=')) : ''}`; tally[k] = (tally[k] || 0) + 1; })); const rows = Object.entries(tally).sort((a, b) => b[1] - a[1]); if (rows.length) lines.push('Refused API calls, totals:', ...rows.map(([k, n]) => `- ${k} × ${n}`), ''); }
lines.push('## Invariants', '');
for (const r of results) {
  lines.push(`- ${r.ok ? 'PASS' : 'FAIL'} · ${r.id} · ${r.title}`);
  for (const d of r.detail.slice(0, 25)) lines.push(`  - ${d}`);
}
lines.push('', '## Device steps that failed', '');
if (!failures.length) lines.push('- none');
for (const f of failures.slice(0, 40)) lines.push('- ' + f);
lines.push('', '## Steps that failed under chaos (expected, judged by the invariants)', '');
if (!expected.length) lines.push('- none');
for (const f of expected.slice(0, 30)) lines.push('- ' + f);
lines.push('', '## Chaos', '');
for (const c of chaos) lines.push(`- ${c.name}: ${c.result || 'not reached'}`);
lines.push('', '## Timeline', '', '```', ...timeline.slice(-3000), '```');
const outDir = OUT_DIR;
fs.writeFileSync(path.join(outDir, 'report.md'), lines.join('\n') + '\n');
fs.writeFileSync(path.join(outDir, 'printed.json'), JSON.stringify(printed.map((p) => ({ at: p.at, bridge: p.bridge, kind: p.kind, target: p.target, text: p.text })), null, 1));

console.log('\n' + lines.slice(0, lines.indexOf('## Timeline')).join('\n'));
console.log(`report: ${path.relative(process.cwd(), path.join(outDir, 'report.md'))}`);

bridges.forEach((b) => { b.stopped = true; });
await counterBrowser.close().catch(() => {});
await floorBrowser.close().catch(() => {});
night.stop();
const bad = results.filter((r) => !r.ok).length + (failures.length ? 1 : 0);
process.exit(bad ? 1 : 0);
