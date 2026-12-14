// Ce que le nouveau commerçant dit à l'inscription et à l'installation, et où ça va
// (porte et installation de déc. 2026 : functions/_auth-page.js, assets/setup/).
//
// Ce que ce test tient :
//   · l'inscription range le métier (s'il est connu) et la ville avec le numéro,
//     dans la ligne « signup-contact » ; un métier inventé n'est pas gardé ;
//   · /api/account/signup-profile n'écrit que pour le compte connecté, refuse une
//     autre origine et un corps trop gros, et ne garde que les champs prévus :
//     ni nom, ni code, ni champ inconnu ;
//   · la console opérateur lit une ligne lisible (métier, tables, équipe,
//     ancienne caisse, demande d'aide) ;
//   · aucune route /api/store ne sert ce profil.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fixture } from './server-money-fixture.mjs';
import { onRequestPost as signup } from '../functions/auth/signup.js';
import { onRequest as profileRoute, cleanProfile } from '../functions/api/account/signup-profile.js';
import { onRequestGet as clients } from '../functions/api/admin/clients.js';
import { makeSession, SESS_COOKIE, operatorToken, operatorIdToken } from '../functions/auth/_lib.js';

const root = new URL('..', import.meta.url).pathname;
const PASS = 'Zr9!vq-Lm27#xTpa';
let checks = 0;
const ok = (cond, label) => { assert.ok(cond, label); checks++; console.log('  ✓ ' + label); };
const join = (f, payload) => signup({ env: f.env, waitUntil: () => {}, request: new Request('https://kiwi.test/auth/signup', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }) });
const account = (f, email) => f.sql.prepare('SELECT id FROM accounts WHERE email = ?').get(email).id;
const contact = (f, id) => JSON.parse(f.sql.prepare("SELECT data FROM store_docs WHERE merchant = ? AND feature = 'signup-contact'").get(id).data);

const f = await fixture(root);
try {
  console.log('■ L\'inscription garde le métier et la ville');
  let r = await join(f, { email: 'cafe@example.test', name: 'Salma', business: 'Café Atlas', password: PASS, phone: '06 12 34 56 78', trade: 'cafe', city: '  Tanger <b>' });
  ok(r.status === 200, 'inscription acceptée');
  const aid = account(f, 'cafe@example.test');
  const c = contact(f, aid);
  ok(c.trade === 'cafe' && c.city === 'Tanger b' && c.phone, 'métier, ville (sans balise) et numéro rangés ensemble');
  r = await join(f, { email: 'odd@example.test', name: 'Omar', business: 'Odd Shop', password: PASS, phone: '06 12 34 56 79', trade: 'casino', city: '' });
  ok(r.status === 200 && !('trade' in contact(f, account(f, 'odd@example.test'))) && !('city' in contact(f, account(f, 'odd@example.test'))), 'un métier inconnu et une ville vide ne sont pas gardés');

  console.log('\n■ Le profil d\'installation');
  const cookie = `${SESS_COOKIE}=${await makeSession(aid, f.env.AUTH_SECRET)}`;
  const post = (payload, headers = {}) => profileRoute({ env: f.env, request: new Request('https://kiwi.test/api/account/signup-profile', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie, ...headers }, body: typeof payload === 'string' ? payload : JSON.stringify(payload) }) });
  r = await profileRoute({ env: f.env, request: new Request('https://kiwi.test/api/account/signup-profile', { method: 'POST', body: '{}' }) });
  ok(r.status === 401, 'sans session : refusé');
  r = await post({ trade: 'cafe' }, { Origin: 'https://evil.example' });
  ok(r.status === 403, 'autre origine : refusé');
  r = await post('x'.repeat(9000));
  ok(r.status === 413, 'corps trop gros : refusé');
  r = await post('[1,2]');
  ok(r.status === 400, 'un tableau n\'est pas un profil');
  r = await post({
    trade: 'cafe', city: 'Tanger', venueCount: 1, teamSize: 4, roles: ['Serveur', 'Barista', 'Cuisinier'],
    goals: ['sales', 'stock'], dailyGoal: 5000, answers: { tables: 12, service: ['place', 'livraison'], kitchen: 'imprime', 'bad key!': 1 },
    before: 'caisse', tillName: 'Ancienne caisse', importHelp: true, heard: 'instagram', files: { catalog: 'articles.csv', history: 2 }, lang: 'fr',
    pins: [{ name: 'Youssef', code: '5732' }], ownerName: 'Salma', password: 'x', extra: 'nope',
  });
  ok(r.status === 200, 'profil accepté');
  const row = f.sql.prepare("SELECT data FROM store_docs WHERE merchant = ? AND feature = 'signup-profile'").get('account:' + aid);
  const saved = JSON.parse(row.data);
  ok(saved.answers.tables === 12 && saved.answers.service.join() === 'place,livraison' && saved.importHelp === true && saved.before === 'caisse', 'les réponses du métier sont gardées');
  ok(!('bad key!' in saved.answers), 'une clé de réponse hors format est jetée');
  const text = JSON.stringify(saved);
  ok(!/5732|Youssef|Salma|password|extra|pins/.test(text), 'ni code, ni nom, ni mot de passe, ni champ inconnu');
  r = await profileRoute({ env: f.env, request: new Request('https://kiwi.test/api/account/signup-profile', { headers: { Cookie: cookie } }) });
  ok(r.status === 200 && (await r.json()).profile.trade === 'cafe', 'le compte relit son profil');
  ok(cleanProfile({ before: 'autre chose', lang: 'de', dailyGoal: -5 }).before === '' && cleanProfile({ lang: 'de' }).lang === 'fr' && cleanProfile({ dailyGoal: -5 }).dailyGoal === 0, 'valeurs hors liste ramenées au neutre');

  console.log('\n■ La console opérateur');
  const op = 'kiwi_op=' + await operatorToken(f.env.AUTH_SECRET) + '; kiwi_op_id=' + await operatorIdToken(f.env.AUTH_SECRET, 'money-operator');
  const roster = await clients({ env: f.env, request: new Request('https://kiwi.test/api/admin/clients', { headers: { Cookie: op } }) });
  const list = (await roster.json()).clients || [];
  const mine = list.find((x) => x.owner === 'cafe@example.test');
  ok(mine && /cafe/.test(mine.signup_summary) && /12 tables/.test(mine.signup_summary) && /autre caisse \(Ancienne caisse\)/.test(mine.signup_summary) && /AIDE/.test(mine.signup_summary), 'la fiche client résume l\'installation : ' + (mine && mine.signup_summary));
  const other = list.find((x) => x.owner === 'odd@example.test');
  ok(other && other.signup_summary === '', 'un compte sans installation n\'a pas de résumé inventé');

  const store = fs.readFileSync(root + 'functions/api/store.js', 'utf8');
  ok(!/signup-profile/.test(store), 'aucune route /api/store ne sert le profil');
} finally { f.close(); }
console.log(`\nsignup-profile: ${checks} checks passed`);
