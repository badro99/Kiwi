#!/usr/bin/env node
/* Confirmer l'adresse e-mail du propriétaire (functions/auth/_email-verify.js,
 * functions/auth/verify-email.js), noté 3/3 par Fable le 1er déc. 2026 : une
 * adresse mal saisie passait inaperçue jusqu'au mot de passe oublié.
 * Sur la vraie base locale (schema.sql) et les vraies routes :
 *   - l'inscription envoie la bienvenue : lien de confirmation, trois premiers
 *     pas, WhatsApp du support ; l'adresse n'est jamais dans le lien ;
 *   - /api/me dit « non confirmée », puis « confirmée » une fois le lien ouvert ;
 *   - un lien falsifié, périmé, ou visant une ancienne adresse ne confirme rien
 *     et répond comme les autres (aucun oracle) ;
 *   - « Renvoyer le lien » : session exigée, un renvoi puis un délai, rien de
 *     plus si l'adresse est déjà confirmée ;
 *   - sans sortie e-mail, rien ne part et la page le sait.
 * Local fixtures only: never print generated credentials. */
import assert from 'node:assert/strict';
import path from 'node:path';
import { fixture } from './server-money-fixture.mjs';
import * as auth from '../functions/auth/_lib.js';
import { onRequestPost as signup } from '../functions/auth/signup.js';
import { onRequestGet as verifyGet, onRequestPost as verifyPost } from '../functions/auth/verify-email.js';
import { onRequestGet as me } from '../functions/api/me.js';
import { makeVerifyToken, VERIFY_TTL_MS } from '../functions/auth/_email-verify.js';

const ROOT = path.resolve(import.meta.dirname, '..');
let passed = 0;
const ok = (c, m) => { assert.ok(c, m); passed += 1; console.log('  ✓ ' + m); };

const mails = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  if (String(url).startsWith('https://mail.test/')) { mails.push(JSON.parse(init.body)); return new Response('{}', { status: 200 }); }
  return new Response('{}', { status: 404 });
};
let ip = 1;
const req = (url, { body, cookie = '' } = {}) => new Request('https://kiwi.test' + url, {
  method: body === undefined ? 'GET' : 'POST',
  headers: { 'Content-Type': 'application/json', Cookie: cookie, 'CF-Connecting-IP': '198.51.100.' + (ip++ % 200) },
  body: body === undefined ? undefined : JSON.stringify(body),
});
async function call(route, env, url, opts) {
  const jobs = [];
  const r = await route({ env, request: req(url, opts), waitUntil: (p) => jobs.push(p) });
  await Promise.all(jobs);
  return r;
}
const cookieOf = (r) => (r.headers.get('Set-Cookie') || '').split(';')[0];
const loc = (r) => new URL(r.headers.get('Location')).search;

const f = await fixture(ROOT);
f.env.AUTH_SECRET = crypto.randomUUID();
f.env.MAIL_WEBHOOK = 'https://mail.test/hook';
const password = crypto.randomUUID() + 'Aa1!';

/* 1 · signup → welcome mail with the link */
let r = await call(signup, f.env, '/auth/signup', { body: { email: 'Owner@Example.test', name: 'Samira', business: 'Café Verify', phone: '06 12 34 56 78', password } });
ok(r.status === 200, 'signup succeeds');
const cookie = cookieOf(r);
ok(mails.length === 1 && mails[0].to === 'owner@example.test', 'signup sends one mail to the new owner');
const m = mails[0];
ok(/Bienvenue/.test(m.subject) && /^Bonjour,\n/.test(m.text), 'a welcome with a plain greeting');
ok(/1\. .*produits[\s\S]*2\. .*caisse[\s\S]*3\. .*vente/.test(m.text) && /WhatsApp au \+212 6 24 49 51 59/.test(m.text), 'with three first steps and the WhatsApp support number');
const link = (m.text.match(/https:\/\/kiwi\.test\/auth\/verify-email\?t=\S+/) || [])[0];
ok(!!link && !/owner|example/i.test(decodeURIComponent(link)), 'the link carries no e-mail address');
ok(!/[—]/.test(m.text), 'no em dash in the mail');

/* 2 · /api/me says not confirmed, then confirmed */
const meOf = async () => (await (await call(me, f.env, '/api/me', { cookie })).json());
ok((await meOf()).emailVerified === false, '/api/me reports the address as not confirmed');
const t = new URL(link).search;
r = await call(verifyGet, f.env, '/auth/verify-email' + t);
ok(r.status === 302 && loc(r) === '?email=verified', 'opening the link confirms and sends the owner to the dashboard');
ok((await meOf()).emailVerified === true, '/api/me reports the address as confirmed');
r = await call(verifyGet, f.env, '/auth/verify-email' + t);
ok(loc(r) === '?email=verified', 'opening it again is harmless');

/* 3 · tampered, expired, old address: same answer, nothing confirmed */
const acc = f.sql.prepare("SELECT id FROM accounts WHERE email = 'owner@example.test'").get();
f.sql.prepare("INSERT INTO accounts(id,email,business,salt,hash,created_ts,status) VALUES('acc-two','two@example.test','Two','s','h',1,'active')").run();
const two = (x) => `${auth.SESS_COOKIE}=${x}`;
const twoCookie = two(await auth.makeSession('acc-two', f.env.AUTH_SECRET));
const meTwo = async () => (await (await call(me, f.env, '/api/me', { cookie: twoCookie })).json()).emailVerified;
const good = await makeVerifyToken(f.env.AUTH_SECRET, 'acc-two', 'two@example.test');
const bad = [
  good.slice(0, -2) + (good.endsWith('aa') ? 'bb' : 'aa'),
  await makeVerifyToken(f.env.AUTH_SECRET, 'acc-two', 'two@example.test', Date.now() - VERIFY_TTL_MS - 1000),
  await makeVerifyToken(f.env.AUTH_SECRET, 'acc-two', 'old-address@example.test'),
  await makeVerifyToken('another-secret', 'acc-two', 'two@example.test'),
  await makeVerifyToken(f.env.AUTH_SECRET, acc.id, 'two@example.test'),
  'not-a-token',
];
for (const b of bad) {
  r = await call(verifyGet, f.env, '/auth/verify-email?t=' + encodeURIComponent(b));
  assert.equal(loc(r), '?email=expired');
}
ok(await meTwo() === false, 'tampered, expired, old-address, wrong-secret, wrong-account and malformed links all answer « expired » and confirm nothing');

/* 4 · resend */
r = await call(verifyPost, f.env, '/auth/verify-email', { body: {} });
ok(r.status === 401, 'resend needs the owner session');
const before = mails.length;
let j = await (await call(verifyPost, f.env, '/auth/verify-email', { body: {}, cookie: twoCookie })).json();
ok(j.ok && j.sent && j.mail && mails.length === before + 1 && mails.at(-1).to === 'two@example.test' && !/Bienvenue/.test(mails.at(-1).subject), 'resend sends a plain confirmation link to the current address');
j = await (await call(verifyPost, f.env, '/auth/verify-email', { body: {}, cookie: twoCookie })).json();
ok(j.ok && !j.sent && j.wait && mails.length === before + 1, 'a second resend within two minutes waits');
j = await (await call(verifyPost, f.env, '/auth/verify-email', { body: {}, cookie })).json();
ok(j.ok && j.verified, 'resend on a confirmed address says so and sends nothing');
/* Une nouvelle adresse redevient « non confirmée ». */
f.sql.prepare("UPDATE accounts SET email = 'new-two@example.test' WHERE id = 'acc-two'").run();
r = await call(verifyGet, f.env, '/auth/verify-email?t=' + encodeURIComponent(good));
ok(loc(r) === '?email=expired' && await meTwo() === false, 'a link sent to the previous address stops working once the address changes');

/* 4b · a stranger's address cannot carry the signer's text */
{
  const k = mails.length;
  const evil = [['Cliquez http://evil.test/x', 'Banque Atlas'], ['Bob\nVotre compte est bloqué', 'Shop www.evil.test'], ['Ali', 'Paiement evil.ma maintenant'], ['x'.repeat(41), 'Ok Shop Two'], ['contact@evil.test', 'Shop Three'], ['Votre compte est suspendu', 'Appelez le service client'], ['evil\u2024ma', 'evil\uff0ema']];
  for (const [i, [name, business]] of evil.entries()) await call(signup, f.env, '/auth/signup', { body: { email: `victim${i}@example.test`, name, business, phone: '06 12 34 56 78', password } });
  const sent = mails.slice(k);
  const typed = evil.flat().concat(['Samira', 'Café Verify']);
  ok(sent.length === evil.length && [m, ...sent].every((x) => typed.every((t) => !x.text.includes(t.trim()) && !x.subject.includes(t.trim())) && !/evil|bloqué|suspendu|x{41}/i.test(x.text.replace(/https:\/\/kiwi\.test\/auth\/verify-email\?t=\S+/g, ''))), 'nothing typed at signup (name, business, link, lookalike dots, a fake alert) ever reaches a mail sent to an unconfirmed address');
  ok(sent.every((x) => /^Bonjour,\n/.test(x.text)), 'every greeting is a plain « Bonjour, »');
}

/* 5 · no mail output: nothing leaves */
const quiet = { ...f.env, MAIL_WEBHOOK: '' };
const n = mails.length;
r = await call(signup, quiet, '/auth/signup', { body: { email: 'quiet@example.test', name: 'Q', business: 'Quiet Shop', phone: '06 12 34 56 78', password } });
j = await (await call(verifyPost, quiet, '/auth/verify-email', { body: {}, cookie: cookieOf(r) })).json();
ok(r.status === 200 && mails.length === n && j.ok && !j.sent && j.mail === false, 'without a mail output signup still works, nothing is sent and the page is told');

globalThis.fetch = realFetch;
console.log(`\nemail-verify: ${passed} passed`);
