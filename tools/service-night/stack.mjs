/* Service night · the restaurant the night is played in.
 *
 * The real local stack (tools/kiwi-local-stack.mjs: every Pages Function and
 * the real middleware over a node:sqlite D1), on a fresh database file per
 * run, and one synthetic restaurant seeded into it: account, store, carte
 * with two prep stations, a floor plan, two waiters and a manager on shift,
 * the printer routing, and two paired print bridges. Device cookies are signed
 * with the stack's own secret by the production helpers (functions/auth/_lib.js),
 * exactly what pairing would have handed each device.
 *
 * Nothing here can reach production: the stack refuses any Host but
 * localhost, binds no real D1 and holds no provider secret. Every name is
 * invented (« TEST KIWI … »), every code is random per run and never printed. */
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

export const ROOT = process.env.KIWI_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const lib = await import(path.join(ROOT, 'functions/auth/_lib.js'));

async function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}

/* The carte: two prep stations, as a real restaurant routes them. Prices in
   whole and half dirhams, so a centime error shows. */
export const STATIONS = [{ id: 'cuisine', name: 'Cuisine' }, { id: 'bar', name: 'Bar' }];
export const MENU = {
  stations: STATIONS,
  cats: [
    { id: 'c_plats', name: 'Plats', station: 'cuisine' },
    { id: 'c_entrees', name: 'Entrées', station: 'cuisine' },
    { id: 'c_boissons', name: 'Boissons', station: 'bar' },
  ],
  items: [
    { id: 'p_tajine', name: 'Tajine poulet', price: 72.5, catId: 'c_plats', station: 'cuisine', avail: true },
    { id: 'p_couscous', name: 'Couscous royal', price: 95, catId: 'c_plats', station: 'cuisine', avail: true },
    { id: 'p_kefta', name: 'Kefta grillée', price: 68, catId: 'c_plats', station: 'cuisine', avail: true },
    { id: 'p_pastilla', name: 'Pastilla', price: 85.5, catId: 'c_plats', station: 'cuisine', avail: true },
    { id: 'e_harira', name: 'Harira', price: 25, catId: 'c_entrees', station: 'cuisine', avail: true },
    { id: 'e_salade', name: 'Salade marocaine', price: 32.5, catId: 'c_entrees', station: 'cuisine', avail: true },
    { id: 'b_the', name: 'Thé menthe', price: 15, catId: 'c_boissons', station: 'bar', avail: true },
    { id: 'b_jus', name: 'Jus orange', price: 22.5, catId: 'c_boissons', station: 'bar', avail: true },
    { id: 'b_cafe', name: 'Café noir', price: 14, catId: 'c_boissons', station: 'bar', avail: true },
    { id: 'b_eau', name: 'Eau minérale', price: 10, catId: 'c_boissons', station: 'bar', avail: true },
  ],
};
export const PRICE_CENTS = Object.fromEntries(MENU.items.map((i) => [i.id, Math.round(i.price * 100)]));
export const STATION_OF = Object.fromEntries(MENU.items.map((i) => [i.id, i.station]));

/* Printers on the store's LAN; the fake bridges answer for them. */
export const PRINTERS = { cuisine: '192.168.1.100', bar: '192.168.1.101', caisse: '192.168.1.199' };

export function floorPlan(tables, waiters) {
  const list = [];
  for (let i = 1; i <= tables; i++) {
    const w = waiters[(i - 1) % waiters.length];
    list.push({ id: 't' + i, num: String(i), zone: i <= tables / 2 ? 'z1' : 'z2', seats: 4, shape: i % 2 ? 'round' : 'square',
      x: 40 + ((i - 1) % 6) * 120, y: 40 + Math.floor((i - 1) / 6) * 120, w: 90, h: 90, status: 'free', server: w.id, servers: waiters.map((x) => x.id) });
  }
  return { zones: [{ id: 'z1', name: 'Salle' }, { id: 'z2', name: 'Terrasse' }], tables: list, staff: [] };
}

/* The site the stack serves: a copy of the tracked files, so the night can
   deploy into it (stamps and service-worker generation moved mid-rush)
   without touching the checkout. ~140 MB in the temp dir, removed at stop. */
function copySite(dest) {
  const { execFileSync } = require_('node:child_process');
  const files = execFileSync('git', ['ls-files', '-z'], { cwd: ROOT, maxBuffer: 64 << 20 }).toString('utf8').split('\0')
    .filter((f) => f && !/^(app|ios|android|bridge|docs|tests|media|video)\//.test(f) && !f.startsWith('tools/__screenshots__/'));
  const list = path.join(path.dirname(dest), 'files.txt');
  fs.writeFileSync(list, files.join('\n'));
  execFileSync('rsync', ['-a', '--files-from=' + list, ROOT + '/', dest + '/']);
  /* Working-tree edits not yet in git (this run's own fixes) are served too. */
  return dest;
}
import { createRequire } from 'node:module';
const require_ = createRequire(import.meta.url);

export async function startNight({ tables = 12, verbose = false, clockOffsetMs = 0, copy = true, port: wanted = 0 } = {}) {
  const port = wanted || await freePort();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kiwi-service-night-'));
  const dbFile = path.join(dir, 'd1.sqlite');
  const site = copy ? copySite(path.join(dir, 'site')) : ROOT;
  const stackLog = [];
  const child = spawn(process.execPath, ['--no-warnings', '--import', path.join(ROOT, 'tools/service-night/clock-preload.mjs'), path.join(site, 'tools/kiwi-local-stack.mjs'), '--reset'], {
    cwd: site, env: { ...process.env, KIWI_STACK_PORT: String(port), KIWI_STACK_DB: dbFile, KIWI_STACK_WAL: '1', KIWI_SIM_CLOCK_OFFSET_MS: String(clockOffsetMs) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  /* Whatever ends the night (a crash, Ctrl-C, process.exit), the stack and its
     ~140 MB copy go with it: an orphaned stack kept its port and its folder. */
  const cleanup = () => {
    try { child.kill('SIGKILL'); } catch (_) {}
    if (!process.env.KIWI_SIM_KEEP) { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) {} }
  };
  process.once('exit', cleanup);
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.once(sig, () => { cleanup(); process.exit(130); });
  child.stderr.on('data', (d) => { const s = String(d); stackLog.push(s); if (verbose) process.stderr.write('[stack] ' + s); });
  child.stdout.on('data', (d) => { if (verbose) process.stdout.write('[stack] ' + d); });
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('local stack did not start in 30 s')), 30000);
    child.stdout.on('data', (d) => { if (/Kiwi local stack/.test(String(d))) { clearTimeout(t); resolve(); } });
    child.on('exit', (code) => { clearTimeout(t); reject(new Error('local stack exited ' + code + ': ' + stackLog.join('').slice(-400))); });
  });
  const secret = fs.readFileSync(dbFile + '.secret', 'utf8').trim();
  const db = new DatabaseSync(dbFile, { timeout: 10000 });
  db.exec('PRAGMA busy_timeout = 10000');

  /* ── the restaurant ───────────────────────────────────────────────── */
  const now = Date.now() + clockOffsetMs;
  const tag = crypto.randomBytes(3).toString('hex');
  const merchant = 'test-kiwi-nuit-' + tag;
  const accountId = 'acc-nuit-' + tag;
  db.prepare("INSERT INTO accounts(id,email,business,salt,hash,created_ts,status) VALUES(?,?,?,?,?,?,'active')")
    .run(accountId, `nuit.${tag}@service-night.test`, 'TEST KIWI Nuit de service', 's', 'h', now);
  db.prepare("INSERT INTO merchant_config(merchant,account_id,features,name,type,status,plan,till_epoch,updated_ts) VALUES(?,?,?,?,?,'active','pro',0,?)")
    .run(merchant, accountId, JSON.stringify({ orderpro: true, tableStaysPaid: true }), 'TEST KIWI Nuit de service', 'restaurant', now);
  try { db.prepare('UPDATE accounts SET merchant = ? WHERE id = ?').run(merchant, accountId); } catch (_) {}
  db.prepare('INSERT INTO menus (merchant, name, type, data, updated_ts) VALUES (?, ?, ?, ?, ?)')
    .run(merchant, 'TEST KIWI Nuit de service', 'restaurant', JSON.stringify(MENU), now);
  db.prepare('INSERT OR REPLACE INTO order_desk(merchant, seen_ts) VALUES(?, ?)').run(merchant, now);

  const waiters = [
    { id: 'w_salma', firstName: 'Salma', lastName: 'Test', function: 'serveur', department: 'salle' },
    { id: 'w_yassine', firstName: 'Yassine', lastName: 'Test', function: 'serveur', department: 'salle' },
  ];
  const plan = floorPlan(tables, waiters);
  const doc = (feature, data) => db.prepare('INSERT OR REPLACE INTO store_docs (merchant, feature, data, rev, updated_ts) VALUES (?, ?, ?, 1, ?)')
    .run(merchant, feature, JSON.stringify(data), now);
  doc('team', { members: waiters });
  doc('floorplan', plan);
  doc('attendance', { entries: waiters.map((w, i) => ({ id: 'att-' + i, staffId: w.id, memberId: w.id, name: w.firstName + ' ' + w.lastName, role: 'serveur', inTs: now - 3600e3, outTs: 0 })) });
  const stationDoc = {
    profiles: [
      { id: 'pr_cuisine', name: 'Cuisine', type: 'ip', ip: PRINTERS.cuisine, port: 9100 },
      { id: 'pr_bar', name: 'Bar', type: 'ip', ip: PRINTERS.bar, port: 9100 },
      { id: 'pr_caisse', name: 'Caisse', type: 'ip', ip: PRINTERS.caisse, port: 9100 },
    ],
    bindings: { cuisine: 'pr_cuisine', bar: 'pr_bar', caisse: 'pr_caisse' },
  };
  doc('printstations', stationDoc);

  /* Two bridges on the counter, as a store with a hub and a backup has: the
     relay must hand each ticket to exactly one of them. Tokens stay in memory. */
  const bridges = [];
  for (const name of ['hub-comptoir', 'hub-secours']) {
    const token = 'kpb_' + crypto.randomBytes(32).toString('hex');   // the shape the gate lets through (functions/_middleware.js)
    const id = 'br_' + crypto.randomBytes(6).toString('hex');
    const hash = crypto.createHash('sha256').update(token).digest('hex');
    db.prepare('INSERT INTO print_bridges(id,merchant,name,platform,version,token_hash,created_ts,last_seen_ts) VALUES(?,?,?,?,?,?,?,?)')
      .run(id, merchant, name, 'sim', '1.4.0', hash, now, now);
    bridges.push({ id, name, token });
  }

  const base = `http://localhost:${port}`;
  const cookies = {
    owner: `${lib.SESS_COOKIE}=${await lib.makeSession(accountId, secret)}`,
    /* A paired counter carries three cookies: its signed device token, the
       store it belongs to (the gate reads the store from it before checking
       the token) and its terminal proof. Returned as name/value pairs. */
    till: async (deviceId) => [
      { name: lib.TILL_COOKIE, value: await lib.tillDeviceToken(secret, merchant, 0, deviceId) },
      { name: lib.TILL_STORE_COOKIE, value: merchant },
      { name: lib.TERMINAL_COOKIE, value: await lib.terminalToken(secret, merchant, deviceId, 0) },
    ],
    waiter: async (staffId) => lib.employeeCookie(await lib.employeeToken(secret, { merchant, staffId, authVersion: 0 })).split(';')[0],
  };
  return {
    site, clockOffsetMs, jumpClock() { child.kill('SIGUSR2'); },
    base, port, db, dbFile, dir, merchant, accountId, waiters, plan, stationDoc, bridges, cookies, stackLog, child, secret,
    stop() {
      try { db.close(); } catch (_) {}
      cleanup();
    },
  };
}
