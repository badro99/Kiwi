// Le numéro WhatsApp est obligatoire à l'inscription (owner, 11 déc. 2026).
// Pourquoi : Taplink s'est inscrit le 4 déc., l'e-mail d'essai est parti, personne n'a
// répondu, et nous n'avions aucun autre moyen de le joindre.
//
// Ce que ce test tient :
//   · le serveur refuse une inscription sans numéro, ou avec autre chose qu'un numéro,
//     et ne crée alors AUCUN compte ;
//   · les formats habituels sont acceptés et rangés sous la même forme (celle du
//     formulaire de démo et de l'annuaire : functions/api/_phone.js) ;
//   · le numéro est écrit avec le compte, dans la même transaction, sous une ligne
//     « signup-contact » qu'aucune route /api/store ne sert ;
//   · la console opérateur le reçoit avec de quoi ouvrir WhatsApp, un compte d'avant
//     (sans numéro) reste sans numéro, et le lien ne s'ouvre qu'avec les chiffres ;
//   · le formulaire demande le champ dans les trois langues, avec son message d'erreur ;
//   · la feuille des prospects reçoit le numéro.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import adminConsoleSource from './admin-console-test-source.cjs'; // kiwi-admin.html avec son code assets/admin/
import { fixture } from './server-money-fixture.mjs';
import { onRequestPost as signup } from '../functions/auth/signup.js';
import { onRequestGet as clients } from '../functions/api/admin/clients.js';
import { operatorToken, operatorIdToken } from '../functions/auth/_lib.js';

const root = new URL('..', import.meta.url).pathname;
const PASS = 'Zr9!vq-Lm27#xTpa';
let checks = 0;
const ok = (cond, label) => { assert.ok(cond, label); checks++; console.log('  ✓ ' + label); };

let n = 0;
const body = (extra = {}) => ({ email: `p${++n}@example.test`, name: 'Salma', business: `Boutique Phone ${n}`, password: PASS, ...extra });
async function join(f, payload, jobs = []) {
  return signup({ env: f.env, waitUntil: (p) => jobs.push(p), request: new Request('https://kiwi.test/auth/signup', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }) });
}
const docOf = (f, email) => {
  const acc = f.sql.prepare('SELECT id FROM accounts WHERE email = ?').get(email);
  return acc ? { id: acc.id, doc: f.sql.prepare("SELECT data FROM store_docs WHERE merchant = ? AND feature = 'signup-contact'").get(acc.id) } : null;
};

const f = await fixture(root);
try {
  console.log('\n■ Le serveur exige un numéro');
  for (const [label, phone] of [['absent', undefined], ['vide', ''], ['des espaces', '   '], ['des lettres', 'appelez moi'], ['trop court', '123'], ['un numéro étranger sans indicatif', '0612345678912'], ['un objet', { n: 1 }]]) {
    const payload = body(phone === undefined ? {} : { phone });
    const r = await join(f, payload);
    const j = await r.json();
    ok(r.status === 400 && j.error === 'phone', `numéro ${label} : refusé (400 phone)`);
    ok(!docOf(f, payload.email), `numéro ${label} : aucun compte créé`);
  }
  const lost = body({ phone: '06 12 34 56 78' });
  await join(f, lost);
  const dup = await join(f, { ...body({ phone: '06 99 99 99 99' }), email: lost.email });
  ok(dup.status === 409 && !f.sql.prepare("SELECT 1 FROM store_docs WHERE feature = 'signup-contact' AND data LIKE '%99 99 99%'").get(),
    'une inscription refusée (e-mail déjà pris) n\'écrit aucun numéro');

  console.log('\n■ Les formats habituels, rangés sous une seule forme');
  const cases = [
    ['0612345678', '06 12 34 56 78'], ['06 12 34 56 78', '06 12 34 56 78'], ['06.12.34.56.78', '06 12 34 56 78'],
    ['+212 6 12 34 56 78', '06 12 34 56 78'], ['00212612345678', '06 12 34 56 78'], ['+212612345678', '06 12 34 56 78'],
    ['0522 33 44 55', '05 22 33 44 55'], // un fixe passe, comme dans la démo et l'annuaire : un commerce n'a pas toujours un mobile
    ['+33 6 12 34 56 78', '+33612345678'], ['0049 151 12345678', '+4915112345678'],
  ];
  for (const [typed, stored] of cases) {
    const payload = body({ phone: typed });
    const r = await join(f, payload);
    if (stored === null) { ok(r.status === 400, `« ${typed} » : refusé`); continue; }
    const row = docOf(f, payload.email);
    ok(r.status === 200 && row && JSON.parse(row.doc.data).phone === stored, `« ${typed} » → ${stored}`);
  }

  console.log('\n■ Écrit avec le compte, jamais servi aux caisses');
  const mine = body({ phone: '+212 6 11 22 33 44' });
  const jobs = [];
  const sent = [];
  f.env.LEADS_WEBHOOK = 'https://leads.kiwi.invalid/exec';
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => { if (String(url).startsWith('https://leads.kiwi.invalid')) { sent.push(JSON.parse(init.body)); return new Response('{}'); } return realFetch(url, init); };
  try { const r = await join(f, mine, jobs); await Promise.all(jobs); ok(r.status === 200, 'inscription acceptée'); }
  finally { globalThis.fetch = realFetch; delete f.env.LEADS_WEBHOOK; }
  const row = docOf(f, mine.email);
  ok(JSON.parse(row.doc.data).phone === '06 11 22 33 44', 'le numéro est rangé sous la ligne signup-contact du compte');
  ok(sent.length === 1 && sent[0].phone === '06 11 22 33 44' && sent[0].email === mine.email, 'la feuille des prospects reçoit le numéro');
  const store = fs.readFileSync(root + 'functions/api/store.js', 'utf8');
  ok(!/signup-contact/.test(store), 'aucune route /api/store ne sait servir signup-contact (il n\'est pas dans FEATURES)');
  const everywhere = ['functions/api/config.js', 'functions/api/me.js'].filter((p) => fs.existsSync(root + p) && /signup-contact/.test(fs.readFileSync(root + p, 'utf8')));
  ok(everywhere.length === 0, 'ni /api/config ni /api/me ne le relisent');

  console.log('\n■ La console opérateur');
  f.sql.prepare("INSERT INTO accounts (id, email, name, business, salt, hash, created_ts, business_slug) VALUES ('acc-old', 'old@example.test', 'Ancien', 'Vieille Boutique', 'x', 'y', 1, 'vieille-boutique')").run();
  const cookie = 'kiwi_op=' + await operatorToken(f.env.AUTH_SECRET) + '; kiwi_op_id=' + await operatorIdToken(f.env.AUTH_SECRET, 'money-operator');
  const roster = await clients({ env: f.env, request: new Request('https://kiwi.test/api/admin/clients', { headers: { Cookie: cookie } }) });
  const list = (await roster.json()).clients;
  const mineRow = list.find((c) => c.owner === mine.email), oldRow = list.find((c) => c.owner === 'old@example.test');
  ok(mineRow && mineRow.phone === '06 11 22 33 44' && mineRow.phone_key === '212611223344', 'la ligne du client porte son numéro et la clé wa.me (chiffres avec indicatif)');
  ok(oldRow && oldRow.phone === '' && oldRow.phone_key === '', 'un compte d\'avant n\'a pas de numéro (rien d\'inventé)');

  const admin = adminConsoleSource();
  const line = admin.split('\n').findIndex((l) => l.includes("(!inGroup && c.name) ? h('div', { class:'nm'"));
  ok(line > 0, 'la console affiche une ligne contact (nom, e-mail, numéro)');
  // La ligne vit dans h('td', null, …) : on garde l'expression, sans la parenthèse et la virgule de l'appel qui l'entoure.
  const expr = admin.split('\n').slice(line, line + 4).join('\n').trim().replace(/\),?$/, '');
  const h = (tag, props, ...kids) => ({ tag, props: props || {}, kids: kids.flat().filter((x) => x != null) });
  const show = (c) => vm.runInNewContext('(' + expr + ')', { h, inGroup: false, c });
  const tree = show({ name: 'Salma', email: 'a@b.test', phone: '06 11 22 33 44', phone_key: '212611223344' });
  const link = tree.kids.find((k) => k && k.tag === 'a');
  ok(link && link.props.href === 'https://wa.me/212611223344' && link.props.target === '_blank' && /noopener/.test(link.props.rel) && link.kids[0] === '06 11 22 33 44',
    'le numéro est un lien wa.me qui s\'ouvre dans un autre onglet (noopener)');
  const none = show({ name: 'Ancien', email: 'old@example.test', phone: '', phone_key: '' });
  ok(!none.kids.some((k) => k && k.tag === 'a'), 'sans numéro, pas de lien');
} finally { f.close(); }

console.log('\n■ Le formulaire');
// Depuis le 14 déc. 2026 la page vit dans functions/_auth-page.js et son script
// dans assets/gate/gate.js ; le numéro se demande à l'étape 2, avec le prénom.
const mw = fs.readFileSync(root + 'functions/_auth-page.js', 'utf8');
const gate = fs.readFileSync(root + 'assets/gate/gate.js', 'utf8');
ok(/<input id="su-phone" type="tel"[^>]*autocomplete="tel"[^>]* required \/>/.test(mw), 'un champ téléphone obligatoire (type tel, autocomplete tel)');
ok(mw.indexOf('id="su-phone"') > mw.indexOf('id="su-name"') && mw.indexOf('id="su-phone"') < mw.indexOf('id="su-email"'), 'demandé avec le prénom, avant l\'e-mail et le mot de passe');
ok(/phone: val\('su-phone'\)/.test(gate), 'la demande d\'inscription envoie le numéro');
for (const [lang, re] of [['fr', /phone: 'Numéro WhatsApp'/], ['en', /phone: 'WhatsApp number'/], ['ar', /phone: 'رقم الواتساب'/]]) ok(re.test(mw), `${lang} : libellé du champ`);
const errs = mw.match(/errors: \{[^\n]*\}/g) || [];
ok(errs.length >= 3 && errs.filter((l) => /\bphone: '/.test(l)).length === errs.length, 'le message « numéro invalide » existe dans chaque langue');
const ar = errs.find((l) => /[؀-ۿ]/.test(l));
ok(/phone: '[^']*[؀-ۿ]/.test(ar), 'le message arabe est en arabe');
console.log(`\nsignup-phone: ${checks} checks passed`);
