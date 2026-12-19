// La console opérateur demande le code à chaque entrée (19 déc. 2026) : functions/auth/_console-pass.js.
// Le vrai middleware devant la vraie route, sur une base locale.
import assert from 'node:assert/strict';
import { fixture } from './server-money-fixture.mjs';
import { onRequest as middleware } from '../functions/_middleware.js';
import { onRequestGet as clients } from '../functions/api/admin/clients.js';
import { onRequestPost as signIn } from '../functions/auth/operator.js';
import { CONSOLE_PASS_HEADER, CONSOLE_PASS_MS, consolePassValid, mintConsolePass } from '../functions/auth/_console-pass.js';
import { hashPassword, hmacHex, makeSession, operatorIdToken, operatorToken, SESS_COOKIE } from '../functions/auth/_lib.js';

const f = await fixture(new URL('..', import.meta.url).pathname), secret = f.env.AUTH_SECRET;
const cookie = async (id) => `kiwi_op=${await operatorToken(secret)}; kiwi_op_id=${await operatorIdToken(secret, id)}`;
const operator = await cookie('money-operator'), owner = `${SESS_COOKIE}=${await makeSession('money-owner', secret)}`;
const ask = async (path, { Cookie = '', pass = '', method = 'GET' } = {}) => {
  const page = !path.startsWith('/api/');
  const request = new Request('https://kiwi-os.com' + path, { method, headers: { Cookie, ...(pass ? { [CONSOLE_PASS_HEADER]: pass } : {}), ...(page ? { Accept: 'text/html', 'Sec-Fetch-Dest': 'document', 'Sec-Fetch-Mode': 'navigate' } : {}) } });
  const context = { request, env: f.env, params: {}, data: {}, waitUntil() {}, next: async (r) => path.startsWith('/api/admin/clients') ? clients({ request: r || request, env: f.env }) : new Response('SERVED', { status: 200 }) };
  const r = await middleware(context); return { status: r.status, text: await r.text() };
};
const pass = await mintConsolePass(secret, 'money-operator');

for (const page of ['/kiwi-admin', '/kiwi-admin.html', '/kiwi-admin-followups', '/kiwi-health.html']) {
  for (const Cookie of ['', owner]) {
    const r = await ask(page, { Cookie });
    assert.equal(r.status, 401, page); assert.match(r.text, /data-operator-door/); assert.doesNotMatch(r.text, /SERVED|form-login/);
  }
  assert.equal((await ask(page, { Cookie: operator })).text, 'SERVED', page + ' : la coquille, sans données');
}
const roster = '/api/admin/clients?period=week';
assert.match((await ask(roster, { Cookie: operator, pass })).text, /server-money-shop/, 'cookie et laissez-passer : la liste');
const refused = { 'cookie seul': { Cookie: operator }, 'cookie et session commerçant': { Cookie: operator + '; ' + owner },
  'laissez-passer sans cookie': { pass }, 'laissez-passer et session commerçant': { Cookie: owner, pass },
  'laissez-passer retouché': { Cookie: operator, pass: pass.slice(0, -1) + (pass.endsWith('0') ? '1' : '0') },
  'échéance repoussée': { Cookie: operator, pass: pass.replace(/\.\d{13}\./, (m) => `.${Number(m.slice(1, -1)) + 9e9}.`) },
  'laissez-passer périmé': { Cookie: operator, pass: await mintConsolePass(secret, 'money-operator', Date.now() - CONSOLE_PASS_MS - 1) },
  'laissez-passer d’un collègue': { Cookie: operator, pass: await mintConsolePass(secret, 'autre') } };
/* Le cookie seul ouvre le tableau de bord d'un commerce par son lien : il vit 12 h, et un jeton de 30 jours d'avant est refusé. */
const aged = async (ms) => { const body = 'money-operator.' + (Date.now() + ms); return 'kiwi_op=' + await operatorToken(secret) + '; kiwi_op_id=' + body + '.' + await hmacHex(secret, 'kiwi-operator-id-v2:' + body); };
assert.equal((await ask('/dashboard.html', { Cookie: await aged(11 * 3600e3) })).text, 'SERVED', 'opérateur du jour : le tableau de bord du commerce');
for (const ms of [-1000, 29 * 86400e3]) assert.equal((await ask('/dashboard.html', { Cookie: await aged(ms) })).status, 401, 'jeton de ' + ms + ' ms');
for (const [why, how] of Object.entries(refused)) {
  const r = await ask(roster, how);
  assert.ok(r.status === 401 || r.status === 403, why + ' : ' + r.status); assert.doesNotMatch(r.text, /server-money-shop/, why);
}
for (const path of ['/api/admin', '/api/admin/', '/API/admin/clients', '/api/%61dmin/clients', '/api/admin/overview', '/api/admin/pins?merchant=x', '/api/admin/sales']) assert.notEqual((await ask(path, { Cookie: operator })).text, 'SERVED', path);
assert.equal((await ask('/api/admin/roster', { Cookie: operator, method: 'POST' })).text, 'SERVED', 'l’équipe depuis le tableau de bord en vue opérateur');
assert.equal((await ask('/dashboard.html', { Cookie: owner })).text, 'SERVED', 'le tableau de bord du commerçant ne change pas');

const code = 'essai-' + Date.now(), made = await hashPassword(code);
f.sql.prepare("INSERT INTO operators(id,label,salt,hash,created_ts) VALUES('op-essai','Essai',?,?,1)").run(made.salt, made.hash);
const login = async (value) => signIn({ env: f.env, request: new Request('https://kiwi-os.com/auth/operator', { method: 'POST', body: JSON.stringify({ code: value }) }) });
const good = await (await login(code)).json();
assert.ok(await consolePassValid(secret, 'op-essai', good.pass), 'le bon code donne un laissez-passer');
assert.match((await ask(roster, { Cookie: await cookie('op-essai'), pass: good.pass })).text, /server-money-shop/);
const bad = await login('faux-code'); assert.equal(bad.status, 401); assert.equal((await bad.json()).pass, undefined);
console.log('✓ console-pass : le code à chaque entrée, tenu par le serveur');
