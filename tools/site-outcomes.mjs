// Run locally on a read-only operational export. No new tracking, joins to
// customer activity, identifiers, address lists or raw URLs in the output.
import { DateTimeFormat } from '../functions/api/_zone-law.js';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import { cleanPhone, demoSource, DEMO_STATUSES, DEMO_TRADES } from '../functions/api/_demo-requests.js';

const known = (item, allowed) => allowed.includes(item) ? item : 'unknown';
const increment = (group, key) => { group[key] = (group[key] || 0) + 1; };
const exclude = "lower(coalesce(business,'')) NOT LIKE 'test kiwi%' AND lower(coalesce(email,'')) NOT LIKE '%.test'";
export function outcomes(db, until = Date.now(), since = until - 7 * 86400000) {
  const signup = { created: 0, preference: {}, period: {}, currentPlan: {}, confirmedPaidStarts: 0 };
  const demo = { saved: 0, status: {}, kind: {}, source: {}, language: {}, trade: {}, notification: {}, invalidPhone: 0 };
  const backlog = { uncontacted: 0, failedNotification: 0, notificationUnknown: 0 };
  // Collapse multiple stores per owner. Only explicit paid contracts with
  // a recorded start count. Unknown legacy contracts remain outside this count.
  const day = ms => new DateTimeFormat('sv-SE',{timeZone:'Africa/Casablanca'}).format(ms);
  // The actual contract date is only day-precise. Report the calendar
  // window separately from the signups cohort and include existing owners.
  const paidStarts = db.prepare(`SELECT count(DISTINCT a.id) AS owners FROM accounts a
    JOIN merchant_config m ON m.account_id=a.id WHERE m.subscription_kind='paid'
    AND m.subscription_start>=? AND m.subscription_start<=?
    AND NOT EXISTS (SELECT 1 FROM merchant_config WHERE account_id=a.id AND test_account=1)
    AND ${exclude}`).get(day(since),day(until-1));
  const plans = ['basic','plus','pro','ultra','ultimate'];
  for (const row of db.prepare(`SELECT d.data,
      (SELECT group_concat(DISTINCT plan) FROM merchant_config WHERE account_id=a.id) AS actual,
      (SELECT min(subscription_start) FROM merchant_config WHERE account_id=a.id AND subscription_kind='paid') AS paid
    FROM accounts a LEFT JOIN store_docs d ON d.merchant=a.id AND d.feature='signup-plan'
    WHERE a.created_ts>=? AND a.created_ts<? AND NOT EXISTS (SELECT 1 FROM merchant_config WHERE account_id=a.id AND test_account=1) AND ${exclude}`).iterate(since,until)) {
    signup.created++;
    let preference;
    try { preference = JSON.parse(row.data); } catch {}
    increment(signup.preference, known(preference?.plan, plans));
    increment(signup.period, known(preference?.period, ['monthly','annual']));
    increment(signup.currentPlan, row.actual?.includes(',') ? 'multiple' : known(row.actual, plans));
    if (row.paid && row.paid <= day(until)) signup.confirmedPaidStarts++;
  }
  for (const row of db.prepare(`SELECT created_ts, status, trade, lang, page, phone, notified,
      CASE WHEN note LIKE '[Kiwi Ultra]%' OR note LIKE '[Kiwi Ultimate]%' OR note LIKE '[Kiwi Commerce]%' THEN 'quote' ELSE 'demoOrHistorical' END AS kind
      FROM demo_requests WHERE created_ts<? AND status!='spam' AND ${exclude}`).iterate(until)) {
    if (row.status === 'new') {
      backlog.uncontacted++;
      if (row.notified === 'failed') backlog.failedNotification++;
      else if (row.notified !== 'sent') backlog.notificationUnknown++;
    }
    if (row.created_ts < since) continue;
    demo.saved++;
    increment(demo.status, known(row.status, DEMO_STATUSES));
    increment(demo.kind, row.kind);
    increment(demo.source, demoSource(row.page) || 'unknown');
    increment(demo.language, known(row.lang, ['fr','en','ar','de','es','it','nl']));
    increment(demo.trade, known(row.trade, DEMO_TRADES));
    increment(demo.notification, known(row.notified, ['sent','unconfigured','failed']));
    if (!cleanPhone(row.phone)) demo.invalidPhone++;
  }
  return { since, until, signup, demo, backlog, paidStarts: { from:day(since), through:day(until-1), owners:paidStarts.owners } };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.argv[2]) throw Error('Provide a local SQLite export path');
  const db = new DatabaseSync(process.argv[2], {readOnly:true});
  try { console.log(JSON.stringify(outcomes(db), null, 2)); } finally { db.close(); }
}
