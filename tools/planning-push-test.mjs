#!/usr/bin/env node
/* Planning · les employés sont prévenus sur leur téléphone (owner, 1er déc. 2026 :
 * « No push notifications for planning events », noté 4.5).
 *
 * Le planning écrit déjà une notice par employé concerné (planning-core.js :
 * planning publié, créneau ouvert accordé, échange accepté). Le serveur pousse
 * exactement ces notices-là, à l'appareil que l'employé a lui-même activé, et
 * un créneau ouvert nouvellement proposé à toute l'équipe. Sur une vraie base
 * SQLite au schéma réel, fetch remplacé : aucun appel réseau, aucune vraie clé.
 *   node tools/planning-push-test.mjs */
import { migrated } from './fixtures/migrated-tables.cjs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const P = await import(pathToFileURL(path.join(ROOT, 'functions/api/push/_planning.js')).href);
const E = await import(pathToFileURL(path.join(ROOT, 'functions/api/employee/_push.js')).href);

let passed = 0, failed = 0;
const ok = (label, cond, detail) => { if (cond) { passed++; console.log('  ✓ ' + label); } else { failed++; console.log('  ✗ ' + label + (detail ? '\n      ' + detail : '')); } };

const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const pkcs8 = Buffer.from(await crypto.subtle.exportKey('pkcs8', pair.privateKey)).toString('base64');
const APNS = { APNS_KEY_ID: 'KEYID12345', APNS_TEAM_ID: 'TEAMID6789', APNS_PRIVATE_KEY: `-----BEGIN PRIVATE KEY-----\n${pkcs8.match(/.{1,64}/g).join('\n')}\n-----END PRIVATE KEY-----` };
const hex = (c) => c.repeat(64);
const NOW = Date.parse('2026-12-01T09:00:00Z');

function database() {
  const db = new DatabaseSync(':memory:');
  migrated(db);
  const env = { DB: { prepare(q) { const st = db.prepare(q); const bound = (p) => ({
    async first() { const r = st.get(...p); return r === undefined ? null : r; },
    async all() { return { results: st.all(...p) }; },
    async run() { const r = st.run(...p); return { meta: { changes: Number(r.changes) }, success: true }; },
  }); return Object.assign(bound([]), { bind: (...p) => bound(p) }); } } };
  return { db, env };
}
const sent = [];
globalThis.fetch = async (url, init) => { sent.push({ token: String(url).split('/').pop(), body: JSON.parse(init.body) }); return new Response('', { status: 200 }); };

const notice = (id, memberId, type, extra = {}) => ({ id, memberId, type, day: '2026-12-03', createdAt: new Date(NOW - 60000).toISOString(), readAt: '', ...extra });
const before = { members: [{ id: 'm-sara' }, { id: 'm-omar' }, { id: 'm-left' }], planning: { notices: [notice('n-old', 'm-sara', 'schedule-published')], openShifts: [{ id: 'open-1', status: 'open', day: '2026-12-04', start: '09:00', end: '13:00' }] } };
const after = { members: [{ id: 'm-sara' }, { id: 'm-omar' }], planning: {
  notices: [notice('n-old', 'm-sara', 'schedule-published'), notice('n-1', 'm-sara', 'schedule-published', { periodKey: '2026-W49' }), notice('n-2', 'm-omar', 'swap-approved', { otherDay: '2026-12-05' }),
    notice('n-stale', 'm-omar', 'open-shift-approved', { createdAt: new Date(NOW - 3 * 86400000).toISOString() })],
  openShifts: [{ id: 'open-1', status: 'open', day: '2026-12-04', start: '09:00', end: '13:00' }, { id: 'open-2', status: 'open', day: '2026-12-06', start: '14:00', end: '18:00' }, { id: 'open-3', status: 'filled', day: '2026-12-07', start: '09:00', end: '12:00' }],
} };

console.log('■ what changed');
{
  const ev = P.planningEvents(before, after, NOW);
  const key = ev.map((e) => (e.memberId || '*') + ':' + e.type).sort().join(' ');
  ok('only the new notices and the newly opened shift', key === '*:open-shift m-omar:swap-approved m-sara:schedule-published', key);
  ok('a notice already there is not sent again', !ev.some((e) => e.id === 'n-old'));
  ok('a notice older than a day (a restored backup) is not sent', !ev.some((e) => e.id === 'n-stale'));
  ok('a shift already filled is not announced', !ev.some((e) => e.id === 'open-3'));
  ok('no previous document: nothing is sent (a first save is not an event)', P.planningEvents(null, after, NOW).length === 0);
  ok('the same document twice: nothing', P.planningEvents(after, after, NOW).length === 0);
}

console.log('■ in the employee\'s language, never a name or a code');
{
  const fr = P.planningMessage({ type: 'schedule-published', day: '2026-12-03' }, 'fr');
  const ar = P.planningMessage({ type: 'swap-approved', day: '2026-12-03', otherDay: '2026-12-05' }, 'ar');
  const en = P.planningMessage({ type: 'open-shift', day: '2026-12-06', start: '14:00', end: '18:00' }, 'en');
  ok('French', /planning/i.test(fr.title + fr.body) && !/—/.test(fr.title + fr.body), JSON.stringify(fr));
  ok('Arabic', /[؀-ۿ]/.test(ar.title + ar.body), JSON.stringify(ar));
  ok('English, with the hours of the open shift', /14:00/.test(en.body) && /18:00/.test(en.body), JSON.stringify(en));
  ok('an unknown language falls back to French', P.planningMessage({ type: 'schedule-published' }, 'xx').title === fr.title);
}

console.log('■ who receives it');
{
  const { db, env } = database();
  const add = (token, role, emp, lang = 'fr', merchant = 'amira-cafe') => db.prepare('INSERT INTO push_tokens (merchant, token, role, employee_id, platform, device_id, created_at, updated_at, lang) VALUES (?,?,?,?,?,?,?,?,?)').run(merchant, token, role, emp, 'ios', null, 1, 1, lang);
  add(hex('a'), 'equipe', 'm-sara', 'fr'); add(hex('b'), 'equipe', 'm-omar', 'ar'); add(hex('c'), 'caisse', null);
  add(hex('d'), 'dashboard', null); add(hex('e'), 'equipe', 'm-sara', 'fr', 'autre-cafe');
  sent.length = 0;
  const r = await P.planningPushes({ ...env, ...APNS }, 'amira-cafe', before, after, NOW);
  const to = (t) => sent.filter((s) => s.token === hex(t)).length;
  ok('Sara gets her new schedule, plus the open shift', to('a') === 2, JSON.stringify(r));
  ok('Omar gets his swap, plus the open shift, in Arabic', to('b') === 2 && sent.filter((s) => s.token === hex('b')).every((s) => /[؀-ۿ]/.test(s.body.aps.alert.title + s.body.aps.alert.body)));
  ok('the till and the owner\'s phone get nothing', to('c') === 0 && to('d') === 0);
  ok('another store\'s device never', to('e') === 0);
  add(hex('9'), 'equipe', 'm-left', 'fr');
  sent.length = 0;
  await P.planningPushes({ ...env, ...APNS }, 'amira-cafe', before, after, NOW);
  ok('someone no longer on the team gets nothing, not even an open shift', sent.length > 0 && sent.every((s) => s.token !== hex('9')));
  ok('and their phone is forgotten', !db.prepare('SELECT 1 FROM push_tokens WHERE token = ?').get(hex('9')));
  add(hex('8'), 'equipe', 'm-omar', 'fr');
  sent.length = 0;
  const { members: _drop, ...noRoster } = after;
  await P.planningPushes({ ...env, ...APNS }, 'amira-cafe', before, noRoster, NOW);
  ok('a save without a team list forgets no one and still sends', !!db.prepare('SELECT 1 FROM push_tokens WHERE token = ?').get(hex('8')) && sent.some((s) => s.token === hex('8')));
  ok('the payload names no one', sent.every((s) => !/Sara|Omar/.test(JSON.stringify(s.body))));
  sent.length = 0;
  const off = await P.planningPushes(env, 'amira-cafe', before, after, NOW);
  ok('APNs not configured: nothing sent, nothing thrown', sent.length === 0 && off && off.skipped === 'gateway-unconfigured', JSON.stringify(off));
  const broken = await P.planningPushes({ DB: { prepare() { throw new Error('d1 down'); } }, ...APNS }, 'amira-cafe', before, after, NOW);
  ok('a database error never reaches the save', broken && broken.ok === false);
}

console.log('■ the employee turns it on and off on their own phone');
{
  const { db, env } = database();
  const team = { members: [{ id: 'm-sara', name: 'Sara' }, { id: 'm-omar', name: 'Omar' }] };
  const store = { env, merchant: 'amira-cafe', readDoc: async () => ({ data: team }), memberFor: (t, pin) => t.members.find((m) => m.id === pin.id) || null };
  const actor = { role: 'employee', identity: { pin: { id: 'm-sara' } } };
  const call = async (body, a = actor) => { const r = await E.handleEmployeePush({ actor: a, store, body }); return { status: r.status, j: await r.json() }; };
  let r = await call({ action: 'push-register', token: hex('a'), platform: 'ios', lang: 'ar', employeeId: 'm-omar' });
  const row = db.prepare('SELECT * FROM push_tokens WHERE token = ?').get(hex('a'));
  ok('registered as Sara\'s team device', r.status === 200 && row && row.role === 'equipe' && row.employee_id === 'm-sara' && row.merchant === 'amira-cafe' && row.lang === 'ar', JSON.stringify(row));
  ok('the id in the request is ignored: the session says who it is', row && row.employee_id !== 'm-omar');
  r = await call({ action: 'push-register', token: 'not-a-token', platform: 'ios' });
  ok('a malformed token is refused', r.status === 400);
  r = await call({ action: 'push-register', token: hex('a'), platform: 'ios' }, { role: 'employee', identity: { pin: { id: 'm-gone' } } });
  ok('someone no longer on the team cannot register', r.status === 403);
  db.prepare('INSERT INTO push_tokens (merchant, token, role, employee_id, platform, created_at, updated_at) VALUES (?,?,?,?,?,?,?)').run('amira-cafe', hex('d'), 'dashboard', null, 'ios', 1, 1);
  r = await call({ action: 'push-register', token: hex('d'), platform: 'ios' });
  ok('an owner\'s device is not taken over by an employee session', r.status === 409 && db.prepare('SELECT role FROM push_tokens WHERE token = ?').get(hex('d')).role === 'dashboard');
  r = await call({ action: 'push-unregister', token: hex('a') }, { role: 'employee', identity: { pin: { id: 'm-omar' } } });
  ok('the next employee on a shared phone can turn off the binding left behind', r.status === 200 && !db.prepare('SELECT 1 FROM push_tokens WHERE token = ?').get(hex('a')));
  r = await call({ action: 'push-unregister', token: hex('d') });
  ok('and turning off cannot delete someone else\'s device', !!db.prepare('SELECT 1 FROM push_tokens WHERE token = ?').get(hex('d')));
}

console.log('■ wired where the planning is saved, and where the employee speaks');
{
  const fs = await import('node:fs');
  const store = fs.readFileSync(path.join(ROOT, 'functions/api/store.js'), 'utf8');
  ok('store.js hands every team save, with the document it replaced, to the planning pushes',
    /feature === 'team'[^\n]*planningPushes\(env, merchant, mine, clean\.value/.test(store));
  const emp = fs.readFileSync(path.join(ROOT, 'functions/api/employee.js'), 'utf8');
  ok('employee.js routes the two push actions to _push.js, behind the live employee check', /EMPLOYEE_PUSH_ACTIONS[^\n]*handleEmployeePush/.test(emp) && emp.indexOf('handleEmployeePush({') > emp.indexOf('const auth = await liveEmployee'));
}

console.log('■ the phone side: one bridge, and the employee switch');
{
  const fs = await import('node:fs');
  const vm = await import('node:vm');
  const src = fs.readFileSync(path.join(ROOT, 'assets/native-push.js'), 'utf8');
  const run = (caps) => {
    const listeners = {};
    const win = { __kiwiHostCaps: caps ? { push: true } : undefined,
      addEventListener: (n, f) => { (listeners[n] ||= []).push(f); }, removeEventListener: (n, f) => { listeners[n] = (listeners[n] || []).filter((g) => g !== f); },
      dispatchEvent: (e) => { (listeners[e.type] || []).slice().forEach((f) => f(e)); return true; } };
    if (caps) win.webkit = { messageHandlers: { kiwiShell: { postMessage: (m) => { if (m.push === 'enable') setTimeout(() => win.KiwiNativePushResult({ kind: 'enable', ok: true, token: hex('f') }), 5); } } } };
    vm.runInNewContext(src, { window: win, CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init && init.detail; } }, setTimeout });
    return win;
  };
  const web = run(false);
  ok('in a browser, the bridge says it cannot', web.KiwiNativePush.supported() === false && (await web.KiwiNativePush.enable()).reason === 'unavailable');
  const app = run(true);
  const res = await app.KiwiNativePush.enable();
  ok('in the iOS app, the shell\'s answer comes back as the token', app.KiwiNativePush.supported() && res.ok && res.token === hex('f'), JSON.stringify(res));
  const writers = ['assets/interactive/helpers.js', 'assets/owner-approvals.js', 'assets/employee-push.js', 'assets/employee-live.js']
    .filter((f) => /window\.KiwiNativePushResult\s*=/.test(fs.readFileSync(path.join(ROOT, f), 'utf8')));
  ok('native-push.js is the only writer of KiwiNativePushResult', writers.length === 0, writers.join(', '));
  for (const page of ['dashboard.html', 'brand.html', 'wallet.html']) {
    const html = fs.readFileSync(path.join(ROOT, page), 'utf8');
    ok(page + ' loads the bridge before the morning briefing', html.indexOf('assets/native-push.js?v=') > 0 && html.indexOf('assets/native-push.js?v=') < html.indexOf('assets/interactive/helpers.js?v='));
  }
  const planningSrc = fs.readFileSync(path.join(ROOT, 'assets/employee-planning.js'), 'utf8');
  ok('the employee app loads the bridge then the switch, only inside the iOS app', /__kiwiHostCaps\.push\) \{ pushLoaded = true; \['assets\/native-push\.js\?v=\d+', 'assets\/employee-push\.js\?v=\d+'\]/.test(planningSrc) && /s\.async = false/.test(planningSrc));
  /* bump-stamp moves the service worker's stamp, not a URL written inside a script:
     the lazy URLs must follow the SHELL entries, or a returning phone runs an old switch. */
  const sw = fs.readFileSync(path.join(ROOT, 'kiwi-sw.js'), 'utf8');
  for (const f of ['native-push.js', 'employee-push.js']) {
    const shell = (sw.match(new RegExp("'/assets/" + f.replace('.', '\\.') + "\\?v=(\\d+)'")) || [])[1];
    const lazy = (planningSrc.match(new RegExp("'assets/" + f.replace('.', '\\.') + "\\?v=(\\d+)'")) || [])[1];
    ok(f + ': the lazy URL carries the service worker\'s stamp (' + lazy + ' / ' + shell + ')', !!shell && shell === lazy);
  }
  const live = fs.readFileSync(path.join(ROOT, 'assets/employee-live.js'), 'utf8');
  ok('the switch talks to /api/employee through the session', /planningPush: function \(on, token, lang\) \{ return call\('POST', \{ action: on \? 'push-register' : 'push-unregister'/.test(live));
  ok('logging out turns the phone off before the session closes, and forgets it only once the server agreed', /push-unregister', token: pushed \}\)\.then\(function \(\) \{ try \{ localStorage\.removeItem\('kiwiEmployeePush'\)[\s\S]{0,160}return unpush\.then/.test(live));
  const switchSrc = fs.readFileSync(path.join(ROOT, 'assets/employee-push.js'), 'utf8');
  ok('the switch remembers whose phone it is and clears another employee\'s binding', /write\(\{ token: res\.token, owner: owner\(\) \}\)/.test(switchSrc) && /v\.owner === me\) return;/.test(switchSrc) && /planningPush\(false, v\.token\)/.test(switchSrc));
  const planning = fs.readFileSync(path.join(ROOT, 'assets/employee-planning.js'), 'utf8');
  ok('the schedule card leaves the switch its place and says when it painted', /data-kep-push/.test(planning) && /kiwi:kep-rendered/.test(planning));
}

globalThis.fetch = undefined;
console.log(failed ? `planning-push: ${failed} failed, ${passed} passed` : `✓ planning-push · ${passed} checks`);
process.exit(failed ? 1 : 0);
