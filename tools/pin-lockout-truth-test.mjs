#!/usr/bin/env node
/* Locks · a lockout says « wait », never « offline » or « wrong code ».
 *
 * 2026-10-12. After a few attempts POST /api/pin/verify answers 429 with
 * { retry_after }. The dashboard lock folded every non-2xx into « on ne sait
 * pas » and told an operator on working Wi-Fi « Connexion requise pour
 * vérifier le code · appareil hors ligne ». The till pad said « Code incorrect
 * ou impossible à vérifier » to someone typing the right code. A server error
 * read « hors ligne » too.
 *   node tools/pin-lockout-truth-test.mjs
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
const { declaration } = createRequire(import.meta.url)('./js-declarations.cjs');

const ROOT = process.env.KIWI_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dash = readFileSync(path.join(ROOT, 'dashboard.html'), 'utf8');
const padSource = readFileSync(path.join(ROOT, 'assets/caisse-pairing.js'), 'utf8');

let passed = 0, failed = 0;
/* Chaque garde ci-dessous EXÉCUTE le code livré : le vrai limiteur sur un
 * SQLite en mémoire, le vrai pavé de la caisse, la vraie porte du tableau de
 * bord. On juge ce que voit l'opérateur, pas les lignes du fichier. */
async function okAsync(label, fn) {
  try { await fn(); passed++; console.log(`  ✓ ${label}`); }
  catch (e) { failed++; console.log(`  ✗ ${label}\n      ${String(e.message).split('\n')[0]}`); }
}
const fromLive = (src, name) => declaration(src.slice(src.indexOf('function ' + name + '(')), name);

console.log('server · what a lockout looks like');
const limiter = await import(pathToFileURL(path.join(ROOT, 'functions/auth/_limiter.js')).href);
function d1() {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE pair_attempts (ip TEXT PRIMARY KEY, fails INTEGER NOT NULL DEFAULT 0, first_ts INTEGER NOT NULL, blocked_until INTEGER)');
  return { raw: db, prepare: (sql) => { const st = db.prepare(sql); const bound = (args) => ({
    first: async () => st.get(...args) || null, run: async () => st.run(...args), all: async () => ({ results: st.all(...args) }) });
    return { ...bound([]), bind: (...args) => bound(args) }; } };
}
const req = new Request('https://kiwi.test/api/pin/verify', { method: 'POST', headers: { 'CF-Connecting-IP': '203.0.113.9' } });
await okAsync('the limiter answers 429 with retry_after in seconds (the contract both locks read)', async () => {
  const env = { DB: d1() };
  const t0 = Date.now();
  env.DB.raw.prepare('INSERT INTO pair_attempts (ip, fails, first_ts, blocked_until) VALUES (?, 8, ?, ?)').run('pin|203.0.113.9', t0, t0 + 120000);
  const res = await limiter.limitCheck(req, env, 'pin');
  assert.equal(res.status, 429);
  const body = await res.json();
  assert.equal(body.error, 'too_many_attempts');
  assert.ok(body.retry_after > 115 && body.retry_after <= 120, 'seconds left, rounded up: ' + body.retry_after);
  assert.equal(await limiter.limitCheck(new Request(req.url, { headers: { 'CF-Connecting-IP': '198.51.100.4' } }), env, 'pin'), null, 'another device is not blocked');
});
await okAsync('a reserved attempt during a pause is refused with the same 429 contract', async () => {
  const env = { DB: d1() };
  const ladder = [40000];
  let last;
  for (let i = 0; i < 3; i++) last = await limiter.limitReserve(req, env, 'pin', '', 3, ladder);
  assert.equal(last.ok, true, 'the third fault is still judged');
  assert.ok(last.until > Date.now(), 'and it starts the pause');
  const refused = await limiter.limitReserve(req, env, 'pin', '', 3, ladder);
  assert.equal(refused.ok, false);
  assert.equal(refused.response.status, 429);
  const body = await refused.response.json();
  assert.equal(body.error, 'too_many_attempts');
  assert.ok(body.retry_after >= 39 && body.retry_after <= 40, 'the ladder step, in seconds: ' + body.retry_after);
});

console.log('dashboard lock');
/* La porte du tableau de bord, telle que livrée : paintCells (la décision) et
 * rejectPin (ce qui s'affiche), sur une réponse du serveur au choix. */
async function gate(reply, { lang = 'fr', demo = false, configured = true, online = true, built = true } = {}) {
  const help = { textContent: '', innerHTML: '', classList: { contains: () => false, add() {}, remove() {}, toggle() {} } };
  const unlocked = [];
  const ctx = vm.createContext({
    pinInput: { value: '4821', focus() {} }, cells: [], pinRow: null, helpEl: help, helpHTML: '',
    localStorage: { getItem: () => lang }, navigator: { onLine: online }, document: { addEventListener() {} },
    window: { KiwiConfig: {} }, demosOn: () => demo, serverRosterSize: () => 2, isConfiguredAccount: () => configured,
    askServer: async () => reply, vaultNote() {}, offlineWait: () => 0, localVerify: async () => null,
    finishUnlock: (val, hit, matched) => unlocked.push({ hit, matched }), Math, Number, String, Promise,
    setTimeout, built, whenBuilt: built ? Promise.resolve() : new Promise(() => {}),
  });
  vm.runInContext(fromLive(dash, 'rejectPin') + '\n' + fromLive(dash, 'paintCells'), ctx);
  ctx.paintCells();
  for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
  return { text: help.textContent, html: help.innerHTML, unlocked };
}
await okAsync('a 429 tells the operator to wait, in minutes, in FR, EN and AR', async () => {
  assert.equal((await gate({ busy: 120 })).text, "Trop d'essais. Réessayez dans 2 min.");
  assert.equal((await gate({ busy: 61 }, { lang: 'en' })).text, 'Too many attempts. Try again in 2 min.');
  assert.equal((await gate({ busy: 30 }, { lang: 'ar' })).text, 'محاولات كثيرة. أعد المحاولة بعد 1 دقيقة.');
  assert.equal((await gate({ busy: 0 })).text, "Trop d'essais. Réessayez dans quelques minutes.");
});
await okAsync('a busy reply never opens the dashboard, even one that also carries an identity', async () => {
  const g = await gate({ busy: 60, id: 'owner', name: 'Patron', role: 'owner' });
  assert.equal(g.unlocked.length, 0);
  assert.match(g.text, /Trop d'essais/);
});
await okAsync('« appareil hors ligne » only when the browser is offline; otherwise « Kiwi ne répond pas »', async () => {
  assert.equal((await gate(null)).text, "Kiwi ne répond pas, le code n'a pas pu être vérifié. Réessayez dans un instant.");
  assert.equal((await gate(null, { online: false })).text, 'Connexion requise pour vérifier le code · appareil hors ligne');
  const wrong = await gate('no');
  assert.equal(wrong.text, 'Code incorrect, réessayez.'); assert.equal(wrong.unlocked.length, 0);
});

await okAsync('a code typed before the page is built is judged at once; a demo and a silent server wait for the page', async () => {
  const owner = { id: 'o', name: 'Patron', role: 'owner', access: 'owner' };
  assert.equal((await gate(owner, { built: false })).unlocked.length, 1, 'the right code opens');
  const wrong = await gate('no', { built: false });
  assert.equal(wrong.text, 'Code incorrect, réessayez.'); assert.equal(wrong.unlocked.length, 0);
  assert.equal((await gate(owner, { built: false, demo: true })).unlocked.length, 0, 'four early digits are never taken for a demo');
  const silent = await gate(null, { built: false });
  assert.equal(silent.text, ''); assert.equal(silent.unlocked.length, 0);
});

console.log('till PIN pad');
/* Le vrai pavé de la caisse : verifyCode puis submitPin. */
async function pad(reply, { online = true } = {}) {
  const toasts = [], staff = [];
  const ctx = vm.createContext({
    window: {}, navigator: { onLine: online }, toasts, staff, pinBuf: '4821', pinSubmitting: false,
    lastVerify: { status: 0, wait: 0, offline: false }, lastFailed: false, Object, Number, Math, String, JSON, Promise,
    activeVenue: () => ({ merchant: 'cafe-banc' }), document: { getElementById: () => null }, setTimeout,
    toast: (m) => toasts.push(m), renderPinDots() {}, setStaff: (w) => staff.push(w), askStaff: Object.assign(() => {}, { n: 3 }), bootVertical() {}, firstNameOf: (n) => String(n).split(' ')[0],
    offlineBudget: { check: () => false }, verifyOfflinePin: async () => null, offlinePinRows() {}, rememberOfflinePin() {},
    fetchDeadline: async () => { if (reply === 'network') throw new TypeError('Failed to fetch');
      return { status: reply.status, ok: reply.status >= 200 && reply.status < 300,
        headers: { get: (k) => (reply.headers || {})[k.toLowerCase()] || null }, json: async () => reply.body }; },
  });
  vm.runInContext(fromLive(pad_, 'verifyCode') + '\n' + fromLive(pad_, 'submitPin'), ctx);
  ctx.submitPin();
  for (let i = 0; i < 8; i++) await new Promise((r) => setImmediate(r));
  return { toasts, staff, last: ctx.lastVerify, gate: ctx.askStaff };
}
const pad_ = padSource;
await okAsync('the pad remembers a 429 and its wait, and says so instead of « Code incorrect »', async () => {
  let r = await pad({ status: 429, body: { error: 'too_many_attempts', retry_after: 40 } });
  assert.deepEqual(r.toasts, ['Trop d’essais. Réessayez dans 40 s.']); assert.equal(r.last.status, 429); assert.equal(r.last.wait, 40);
  r = await pad({ status: 429, body: { error: 'too_many_attempts', retry_after: 90 } });
  assert.deepEqual(r.toasts, ['Trop d’essais. Réessayez dans 2 min.']);
  r = await pad({ status: 429, body: null, headers: { 'retry-after': '20' } });
  assert.deepEqual(r.toasts, ['Trop d’essais. Réessayez dans 20 s.'], 'the header alone is enough');
  r = await pad({ status: 429, body: {} });
  assert.deepEqual(r.toasts, ['Trop d’essais. Réessayez dans un instant.']);
  r = await pad({ status: 401, body: { error: 'bad-pin' } });
  assert.deepEqual(r.toasts, ['Code incorrect ou impossible à vérifier.'], 'a real refusal still says so');
});
await okAsync('a lockout never counts as an approval (manager codes still fail closed)', async () => {
  const r = await pad({ status: 429, body: { ok: true, staff: { id: 's1', name: 'Hind', role: 'manager' }, retry_after: 40 } });
  assert.equal(r.staff.length, 0, 'no shift opens on a 429');
  const yes = await pad({ status: 200, body: { ok: true, staff: { id: 's1', name: 'Hind', role: 'manager' } } });
  assert.equal(yes.staff.length, 1, 'the same body on a 200 does open it (the harness is live)');
  assert.deepEqual([yes.gate.open, yes.gate.online], [3, true], 'the server judged this code: the pad does not ask for it again'); assert.equal(r.gate.open, undefined);
});

console.log('dashboard lock · run');
/* Run the shipped askServer against a server that answers each way. */
async function asked(reply, { online = true } = {}) {
  const ctx = {
    navigator: { onLine: online }, ASK_TIMEOUT_MS: 1000, AbortController, setTimeout, clearTimeout, JSON, Number, Math, String, Promise,
    accessTier: (role) => (role === 'cashier' ? 'staff' : 'owner'), built: true, whenBuilt: Promise.resolve(),
    fetch: async () => { if (reply === 'network') throw new TypeError('Failed to fetch');
      const body = reply.body;
      return { status: reply.status, ok: reply.status >= 200 && reply.status < 300,
        headers: { get: (k) => (reply.headers || {})[k.toLowerCase()] || null },
        json: async () => { if (typeof body === 'string') throw new SyntaxError('html'); return body; } }; },
  };
  vm.createContext(ctx);
  const at = dash.indexOf('  function askServer(code) {');
  const end = dash.indexOf('.catch(() => { clearTimeout(timer); return null; });\n  }', at);
  assert.ok(at > 0 && end > at, 'askServer found whole');
  vm.runInContext(dash.slice(at, end) + '.catch(() => { clearTimeout(timer); return null; });\n  }\nthis.ask = askServer;', ctx);
  return ctx.ask('fixture');
}
for (const [label, reply, want] of [
  ['429 with retry_after → busy seconds', { status: 429, body: { error: 'too_many_attempts', retry_after: 120 } }, { busy: 120 }],
  ['429 with only a Retry-After header → busy seconds', { status: 429, body: 'x', headers: { 'retry-after': '90' } }, { busy: 90 }],
  ['401 bad-pin → no', { status: 401, body: { error: 'bad-pin' } }, 'no'],
  ['401 with the sign-in page → signed-out, not « wrong code »', { status: 401, body: '<html>' }, 'signed-out'],
  ['500 → unknown (null), never a refusal', { status: 500, body: {} }, null],
  ['network failure → unknown (null)', 'network', null],
  ['a cashier code does not open the dashboard', { status: 200, body: { ok: true, staff: { id: 's1', name: 'C', role: 'cashier' } } }, 'no'],
]) {
  await (async () => { try { const got = await asked(reply); assert.deepEqual(JSON.parse(JSON.stringify(got)), want); passed++; console.log('  ✓ run: ' + label); }
    catch (e) { failed++; console.log('  ✗ run: ' + label + '\n      ' + String(e.message).split('\n')[0]); } })();
}
await (async () => { try { assert.equal(await asked({ status: 429, body: {} }, { online: false }), null); passed++; console.log('  ✓ run: offline device does not call the server'); }
  catch (e) { failed++; console.log('  ✗ run: offline device does not call the server'); } })();

console.log(`\npin-lockout-truth: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
