#!/usr/bin/env node
/* L'essai gratuit de 15 jours (functions/api/_trial.js), de l'inscription à la fin.
 *
 * Avant, un nouvel établissement naissait « en attente » et restait bloqué tant
 * qu'un opérateur n'avait pas tapé des dates d'essai à la main. Tenu ici, sur les
 * vraies routes et une vraie base SQLite (schema.sql) :
 *   1 · la fenêtre : 15 jours, le quinzième compris, jour du Maroc ;
 *   2 · un établissement qui naît reçoit son essai, une fiche existante jamais ;
 *   3 · /api/config dit « trial » (actif) puis « expired » (inactif → le tableau
 *       de bord passe en lecture seule) ; un essai posé à la main sur un magasin
 *       actif montre son compte à rebours mais ne verrouille rien ;
 *   4 · la caisse vend toujours, essai couru ou échu ; une fiche en attente sans
 *       essai garde l'ancien refus ;
 *   5 · /api/me : la boutique d'essai compte comme active, puis plus après la fin ;
 *   6 · les e-mails J-3 et dernier jour partent une fois, sans texte saisi à
 *       l'inscription, avec le lien des formules et le WhatsApp de Kiwi, même
 *       sans passerelle de notifications iOS. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const imp = (p) => import(pathToFileURL(path.join(ROOT, p)).href);
const T = await imp('functions/api/_trial.js');
const { onRequestGet: configGet, onRequestPost: configPost } = await imp('functions/api/config.js');
const { onRequestGet: meGet } = await imp('functions/api/me.js');
const { storeSubscriptionPending, storeOperationalState } = await imp('functions/api/_private.js');
const { onRequestPost: morningPost } = await imp('functions/api/push/morning.js');
const { runTrialReminders, trialReminder } = await imp('functions/api/_trial-reminders.js');
const { makeSession, sessionCookie } = await imp('functions/auth/_lib.js');

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };

/* 1 · la fenêtre */
const NOON = Date.UTC(2026, 11, 1, 12);
eq(T.trialWindow(NOON), { start: '2026-12-01', end: '2026-12-15', days: 15 }, '15 days, the 15th included');
eq(T.moroccoDay(Date.UTC(2026, 10, 30, 23, 30)), '2026-11-30', 'Morocco is UTC+0 since Sept 2026: 23:30 UTC is still the 30th');
const row = { subscription_kind: 'trial', trial_end: '2026-12-15', status: 'pending' };
eq(T.trialOf(row, '2026-12-01').daysLeft, 15, 'first day: 15 days left');
eq(T.trialOf(row, '2026-12-13').daysLeft, 3, 'J-3');
eq(T.trialOf(row, '2026-12-15'), { end: '2026-12-15', daysLeft: 1, expired: false, auto: true }, 'last day counts');
eq(T.trialOf(row, '2026-12-16').expired, true, 'the day after: over');
eq(T.trialOf({ ...row, subscription_kind: 'paid' }, '2026-12-01'), null, 'a paid contract is no trial');

/* La base */
const SECRET = 'trial-lifecycle-secret-0123456789';
const now = Date.now();
const today = T.moroccoDay(now);
const day = (n) => new Date(Date.parse(today + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const db = new DatabaseSync(':memory:');
db.exec(fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8'));
const acct = (id, email, created) => db.prepare(`INSERT INTO accounts (id,email,name,business,salt,hash,created_ts,status) VALUES (?,?,?,?,'s','h',?,'active')`)
  .run(id, email, 'Nom Saisi', 'Commerce Saisi', created);
acct('acc-new', 'nouveau@trial.test', now);
acct('acc-old', 'ancien@trial.test', now);
acct('acc-hand', 'main@trial.test', now);
const store = (merchant, account, status, extra = {}) => db.prepare(
  `INSERT INTO merchant_config (merchant,features,type,account_id,name,status,subscription_kind,trial_start,trial_end,trial_days,updated_ts)
   VALUES (?,'{}','boutique',?,?,?,?,?,?,?,?)`).run(merchant, account, merchant, status,
  extra.kind ?? null, extra.start ?? null, extra.end ?? null, extra.days ?? null, now);
store('old-pending', 'acc-old', 'pending');
store('hand-trial', 'acc-hand', 'active', { kind: 'trial', start: day(-10), end: day(4), days: 15 });
store('hand-trial-past', 'acc-hand', 'active', { kind: 'trial', start: day(-30), end: day(-2), days: 15 });

const env = { AUTH_SECRET: SECRET, DB: {
  prepare(q) {
    const st = db.prepare(q);
    return { bind(...p) { return {
      async first() { const r = st.get(...p); return r === undefined ? null : r; },
      async all() { return { results: st.all(...p) }; },
      async run() { const r = st.run(...p); return { meta: { changes: Number(r.changes) }, success: true }; },
    }; } };
  },
  async batch(stmts) { const out = []; for (const s of stmts) out.push(await s.run()); return out; },
} };
const cookieFor = async (aid) => sessionCookie(await makeSession(aid, SECRET)).split(';')[0];
const post = async (aid, body) => configPost({ env, request: new Request('https://kiwi.test/api/config', {
  method: 'POST', headers: { Cookie: await cookieFor(aid), 'Content-Type': 'application/json', 'CF-Connecting-IP': '10.1.1.1' }, body: JSON.stringify(body) }) });
const getCfg = async (aid, merchant) => (await configGet({ env, request: new Request(`https://kiwi.test/api/config?merchant=${merchant}`, {
  headers: { Cookie: await cookieFor(aid), 'CF-Connecting-IP': '10.1.1.1' } }) })).json();
const cfgRow = (m) => db.prepare('SELECT status, subscription_kind, trial_start, trial_end, trial_days FROM merchant_config WHERE merchant = ?').get(m);

/* 2 · l'inscription démarre l'essai */
let r = await post('acc-new', { fresh: true, merchant: 'neuve', name: 'Neuve', type: 'boutique' });
eq(r.status, 200, 'the new store is created');
eq({ ...cfgRow('neuve') }, { status: 'pending', subscription_kind: 'trial', trial_start: today, trial_end: day(14), trial_days: 15 },
  'a store born at signup carries a 15-day trial');
r = await post('acc-old', { fresh: true, merchant: 'old-pending', name: 'Old', type: 'boutique' });
eq(cfgRow('old-pending').subscription_kind, null, 'an existing pending store does not get a trial on its next sync');
r = await post('acc-new', { fresh: true, merchant: 'neuve', name: 'Neuve', type: 'boutique' });
eq(cfgRow('neuve').trial_start, today, 'a second sync does not restart the trial');

/* 3 · ce que le tableau de bord lit */
let c = await getCfg('acc-new', 'neuve');
eq(c.subscription.state, 'trial', 'running trial: state trial');
eq(c.subscription.active, true, 'running trial: everything works');
eq(c.subscription.trial, { end: day(14), daysLeft: 15, expired: false }, 'the countdown travels with the config');
{
  const anon = await (await configGet({ env, request: new Request('https://kiwi.test/api/config?merchant=neuve', { headers: { 'CF-Connecting-IP': '10.1.1.2' } }) })).json();
  eq(anon.subscription && anon.subscription.trial, undefined, 'the trial dates go to the owner only, like the contract');
  const other = await getCfg('acc-old', 'neuve');
  eq(other.subscription && other.subscription.trial, undefined, 'never to another account');
}
db.prepare('UPDATE merchant_config SET trial_end = ? WHERE merchant = ?').run(day(-1), 'neuve');
c = await getCfg('acc-new', 'neuve');
eq([c.subscription.state, c.subscription.active], ['expired', false], 'trial over: inactive, the back office goes read-only');
eq(c.subscription.trial.expired, true);
c = await getCfg('acc-old', 'old-pending');
eq([c.subscription.state, c.subscription.active, c.subscription.trial], ['pending', false, undefined], 'pending without trial: unchanged');
c = await getCfg('acc-hand', 'hand-trial');
eq([c.subscription.state, c.subscription.active, c.subscription.trial.daysLeft], ['active', true, 5], 'hand-set trial on an active store: countdown shown');
c = await getCfg('acc-hand', 'hand-trial-past');
eq([c.subscription.state, c.subscription.active, c.subscription.trial], ['active', true, undefined], 'hand-set trial past its end never locks an active store');

/* 4 · la caisse vend toujours */
eq(await storeSubscriptionPending(env, 'neuve'), false, 'expired trial: the till still sells');
eq((await storeOperationalState(env, 'neuve')).pending, false, 'expired trial: the till still closes and writes');
db.prepare('UPDATE merchant_config SET trial_end = ? WHERE merchant = ?').run(day(14), 'neuve');
eq(await storeSubscriptionPending(env, 'neuve'), false, 'running trial: sells');
eq(await storeSubscriptionPending(env, 'old-pending'), true, 'pending without trial: still refused, as before');
eq((await storeOperationalState(env, 'old-pending')).pending, true);

/* 5 · /api/me */
const me = async (aid) => (await meGet({ env, request: new Request('https://kiwi.test/api/me', { headers: { Cookie: await cookieFor(aid), 'CF-Connecting-IP': '10.1.1.1' } }) })).json();
let m = await me('acc-new');
eq(m.stores.find((s) => s.merchant === 'neuve').pending, false, 'a running trial store counts as active');
db.prepare('UPDATE merchant_config SET trial_end = ? WHERE merchant = ?').run(day(-1), 'neuve');
m = await me('acc-new');
eq(m.stores.find((s) => s.merchant === 'neuve').pending, true, 'an expired trial store is pending again for the dashboard');

/* 6 · les rappels */
const mails = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => { mails.push(JSON.parse(init.body)); return new Response('{}', { status: 200 }); };
const mailEnv = { ...env, MAIL_WEBHOOK: 'https://mail.test/hook' };
db.prepare('UPDATE merchant_config SET trial_end = ? WHERE merchant = ?').run(day(2), 'neuve');   // J-3
db.prepare("UPDATE accounts SET contact_email = 'contact@trial.test' WHERE id = 'acc-new'").run();
let out = await runTrialReminders(mailEnv, now);
eq(mails.length, 1, 'J-3: one e-mail');
eq(mails[0].to, 'contact@trial.test', 'to the contact address when the owner set one');
ok(/3 jours/.test(mails[0].subject + mails[0].text), 'it says three days');
ok(!/Nom Saisi|Commerce Saisi|Neuve/.test(mails[0].subject + mails[0].text), 'no text typed at signup');
ok(/https:\/\/kiwi-os\.com\/fr\/#pricing/.test(mails[0].text) && /wa\.me\/212624495159/.test(mails[0].text), 'plan link and Kiwi WhatsApp');
ok(!/—/.test(mails[0].subject + mails[0].text), 'no em dash');
ok(/caisse/.test(mails[0].text), 'it says the till keeps selling');
eq(out.sent, 1);
await runTrialReminders(mailEnv, now);
eq(mails.length, 1, 'never twice');
db.prepare('UPDATE merchant_config SET trial_end = ? WHERE merchant = ?').run(day(0), 'neuve');   // dernier jour
await runTrialReminders(mailEnv, now);
eq(mails.length, 2, 'last day: one more e-mail');
ok(/dernier jour/i.test(mails[1].subject), 'the last-day subject');
db.prepare('UPDATE merchant_config SET trial_end = ? WHERE merchant = ?').run(day(5), 'neuve');
db.prepare("UPDATE merchant_config SET trial_end = ? WHERE merchant = 'hand-trial'").run(day(2));
await runTrialReminders(mailEnv, now);
eq(mails.length, 2, 'nothing on other days, nothing for an operator-managed active store');
/* La langue choisie à l'inscription, le français sinon. */
const profile = (data) => db.prepare("INSERT OR REPLACE INTO store_docs (merchant, feature, data, rev, updated_ts) VALUES ('account:acc-new', 'signup-profile', ?, 1, ?)").run(data, now);
const reminderIn = async (data, when) => {
  if (data) profile(data);
  db.prepare("DELETE FROM push_morning_sent").run();
  db.prepare('UPDATE merchant_config SET trial_end = ? WHERE merchant = ?').run(day(when), 'neuve');
  const before = mails.length;
  await runTrialReminders(mailEnv, now);
  return mails.splice(before)[0];
};
ok(/3 days/.test((await reminderIn('{"lang":"en"}', 2)).subject), 'English signup: English reminder');
const arabic = await reminderIn('{"lang":"ar"}', 0);
ok(/آخر يوم/.test(arabic.subject) && /\/ar\/#pricing/.test(arabic.text), 'Arabic signup: Arabic reminder and Arabic prices');
ok(/dernier jour/i.test((await reminderIn('not json', 0)).subject), 'an unreadable profile still gets its reminder, in French');
db.prepare("DELETE FROM store_docs WHERE merchant = 'account:acc-new'").run();
for (const lang of ['fr', 'en', 'ar']) for (const kind of ['j3', 'j0']) {
  const m = trialReminder(kind, '2026-12-01', lang);
  ok(m.subject && m.text.includes(`kiwi-os.com/${lang}/#pricing`) && m.text.includes('wa.me/212624495159') && !/—|undefined/.test(m.subject + m.text), `${lang} ${kind}: complete`);
}
/* le cron du matin les envoie même sans passerelle iOS */
db.prepare('UPDATE merchant_config SET trial_end = ? WHERE merchant = ?').run(day(2), 'neuve');
db.prepare("DELETE FROM push_morning_sent").run();
const res = await morningPost({ request: new Request('https://kiwi.test/api/push/morning', { method: 'POST', headers: { 'x-kiwi-morning-secret': 'cron-secret' } }),
  env: { ...mailEnv, MORNING_PUSH_SECRET: 'cron-secret' } });
const body = await res.json();
eq(mails.length, 3, 'the morning cron sends the trial reminder without APNs');
eq(body.trial && body.trial.sent, 1, 'and reports it');
globalThis.fetch = realFetch;

console.log(`✓ trial lifecycle · ${checks} checks`);
