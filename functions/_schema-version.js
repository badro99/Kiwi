// Production minimum: migration 0044 (session_locks: the dashboard code screen
// held on the server; prod ledger checked 6 Dec 2026: 0044_session_locks.sql
// applied, session_locks present).
// Before it: migration 0043 (day_reports: every Z kept whole on the
// server), with 0042 (account_totp: the owner's second factor); prod ledger
// checked 4 Dec 2026 (d1_migrations ends at 0043_day_reports.sql, both tables
// present).
// Before it: migration 0041 (pairings.role: a device code that opens
// only the kitchen screen or the waiter app; prod ledger checked 30 Nov 2026:
// 0041_pairing_role.sql applied, pairings.role present).
// Before it: migration 0040 (wallet_cards, wallet_devices,
// wallet_claims, wallet_tokens: the customer's Wallet loyalty card; prod ledger
// checked 27 Nov 2026: 0040_wallet_cards.sql applied, the four tables present).
// Before it: migration 0039 (print_jobs.connect_ms, write_ms, reused:
// the bridge's timings at the acknowledgement), with 0038 (owner_approvals,
// owner_approval_settings, owner_approval_devices); prod ledger checked
// 26 Nov 2026 (wrangler d1 migrations list --remote: nothing left to apply).
// Before it: migration 0037 (merchant_config.country, the operating
// country; prod ledger checked 24 Nov 2026: 0037_merchant_country.sql applied).
// Before that: migration 0036 (cash_session_events.movement_category,
// the category of a till sortie; prod ledger checked 23 Nov 2026: 0029 to 0036
// applied 22 and 23 Nov). Before it: migration 0028 (avances: kind, expiry,
// held pieces and closure on retail_balances), 0027 (catalog parts). 0020 to 0023 (client
// spend in centimes, sale client_id, pay statements, trusted clock) and 0024 to
// 0027 (directory, session tiers, Glovo, catalog parts; prod ledger checked
// 20 Nov 2026, 0027_catalog_parts.sql applied) must be
// applied by the owner before this code deploys; below it every route answers 503.
export const MINIMUM_SCHEMA_VERSION = 44;
// The migrations whose columns and tables this code reads. Several were applied
// by hand, so the highest number alone proves nothing: a ledger that holds 0023
// but lacks 0021 still lacks sales.client_id, and one that holds 0043 but lacks
// 0024 to 0042 lacks everything they add (rating 22, schema#A0/B0). Every one
// from 0020 to the minimum must be recorded (migrations/ has no gap there).
export const REQUIRED_MIGRATIONS = Array.from({length: MINIMUM_SCHEMA_VERSION - 19}, (_, i) => 20 + i);
const RECHECK_OK_MS = 10 * 60000;
const RECHECK_REFUSED_MS = 60000;
const RECHECK_BLIP_MS = 5000;
// A ledger that cannot be read this many times in a row, with no good read ever
// seen on this binding, is an unknown state, not a blip.
const COLD_FAULT_LIMIT = 3;
// The physical shape the critical routes read, one zero-row SELECT per table
// (it fails to prepare on a missing table or column, exactly what a
// PRAGMA table_info would report): 0020 clients.spend_cents, 0021
// sales.client_id, 0022 pay_statements, 0023 sales.received_ts, 0041
// pairings.role, 0042 account_totp, 0043 day_reports, 0044 session_locks. The ledger is a claim;
// this is the proof.
export const SHAPE_PROBES = [
  'SELECT spend_cents FROM clients LIMIT 0',
  'SELECT client_id, received_ts FROM sales LIMIT 0',
  'SELECT id, merchant, number, member_id, issued_ts, issued_by FROM pay_statements LIMIT 0',
  'SELECT role FROM pairings LIMIT 0',
  'SELECT account_id, secret, enabled_ts, last_step, recovery FROM account_totp LIMIT 0',
  'SELECT merchant, day, data, closed_count, updated_ts FROM day_reports LIMIT 0',
  'SELECT sid, account_id, locked_ts FROM session_locks LIMIT 0',
];
// One check per D1 binding per isolate, and only its VERDICT is shared.
// 17 Dec 2026: this used to share the in-flight promise between requests. With
// workerd's handle_cross_request_promise_resolution, a promise settles only in
// the request that created it: when that request ended first (a bridge poll
// dropping its connection, a client giving up), every other request awaiting it
// threw « This promise was created by a request that has since ended » and
// answered 500, on every route (print relay, menu, store, team live: ~7 % of
// requests in a 90 s tail). Now a request never awaits another request's
// promise: during a recheck the last verdict stands, and a cold isolate's
// concurrent requests wait on their own short timer for the first verdict (one
// ledger read), taking over after WAIT_MAX_MS if the checking request vanished.
// - ledger readable, complete and the physical shape present: let requests through, look again in ten minutes;
// - ledger absent ("no such table"), readable but incomplete, or complete but a
//   required table/column physically missing: refuse (503), rechecked after a
//   minute so a migration can recover a warm isolate;
// - any other failed ledger read (a D1 blip, a timeout) is not proof of an old
//   schema, so requests go through and the ledger is read again in a few seconds,
//   UNLESS this binding was last seen refused (a fault is no evidence that the
//   migration landed) or has never once been read successfully and keeps faulting
//   (COLD_FAULT_LIMIT reads in a row): then the schema is unknown and we refuse.
const checks = new WeakMap(); // db -> {known, failure, until, runningSince}
const verdicts = new WeakMap(); // db -> {state: 'ok' | 'refused', faults: n}
const WAIT_STEP_MS = 15;
const WAIT_MAX_MS = 3000;
const absentLedger = (err) => /no\s+such\s+table/i.test(String((err && err.message) || err || ''));
const absentShape = (err) => /no\s+such\s+(?:table|column)|has\s+no\s+column/i.test(String((err && err.message) || err || ''));
/* 'present' only when every probe answered; 'absent' as soon as one reports a
   missing table or column; 'unknown' when a probe faulted (a fault is no proof
   of absence, and no proof of presence either: rating 22, schema#A1). */
async function shapeState(db) {
  let unknown = false;
  for (const sql of SHAPE_PROBES) {
    try { await db.prepare(sql).all(); }
    catch (err) { if (absentShape(err)) return 'absent'; unknown = true; }
  }
  return unknown ? 'unknown' : 'present';
}
const REFUSAL = {code: 'incompatible_schema', error: 'incompatible_schema'};
async function readVerdict(db) {
  const seen = verdicts.get(db) || {state: '', faults: 0};
  try {
    const out = await db.prepare('SELECT name FROM d1_migrations').all();
    const have = new Set((out.results || []).map(r => Number(/^(\d+)_/.exec(r.name || '')?.[1]) || 0));
    const version = Math.max(0, ...have);
    if (version >= MINIMUM_SCHEMA_VERSION && REQUIRED_MIGRATIONS.every(n => have.has(n))) {
      const shape = await shapeState(db);
      /* An unproven shape is a fault, handled like a ledger fault below:
         a blip on a known-good binding, refused when the state is unknown. */
      if (shape === 'unknown') throw new Error('shape probe fault');
      if (shape === 'present') {
        verdicts.set(db, {state: 'ok', faults: 0});
        return {failure: null, until: Date.now() + RECHECK_OK_MS};
      }
    }
  } catch (err) {
    if (!absentLedger(err)) {
      const faults = seen.faults + 1;
      const unknown = seen.state === 'refused' || (seen.state !== 'ok' && faults >= COLD_FAULT_LIMIT);
      if (!unknown) {
        verdicts.set(db, {state: seen.state, faults});
        return {failure: null, until: Date.now() + RECHECK_BLIP_MS};
      }
      verdicts.set(db, {state: 'refused', faults});
      return {failure: REFUSAL, until: Date.now() + RECHECK_BLIP_MS};
    }
    /* The ledger table itself is missing: an untracked or very old database. */
  }
  verdicts.set(db, {state: 'refused', faults: 0});
  return {failure: REFUSAL, until: Date.now() + RECHECK_REFUSED_MS};
}
const answer = (failure) => failure ? Response.json(failure, {status: 503, headers: {'Cache-Control':'no-store','Retry-After':'60'}}) : null;
export async function schemaCompatibility(db) {
  if (!db) return null; // local static development has no D1 binding
  for (;;) {
    const entry = checks.get(db);
    if (entry && entry.known && entry.until >= Date.now()) return answer(entry.failure);
    if (!entry || !entry.runningSince || Date.now() - entry.runningSince >= WAIT_MAX_MS) break;
    if (entry.known) return answer(entry.failure); // a recheck is under way: the last verdict stands
    await new Promise((resolve) => setTimeout(resolve, WAIT_STEP_MS)); // cold: this request's own timer
  }
  const prior = checks.get(db);
  checks.set(db, {known: !!(prior && prior.known), failure: prior ? prior.failure : null, until: prior ? prior.until : 0, runningSince: Date.now()});
  const out = await readVerdict(db);
  checks.set(db, {known: true, failure: out.failure, until: out.until, runningSince: 0});
  return answer(out.failure);
}
