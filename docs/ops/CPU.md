# Pages Functions CPU budget

2026-10-25. Billing baseline supplied by the owner: 31.98 million CPU ms,
4.15 million standard requests, 3.2 billion D1 rows read. That is about
7.71 CPU ms and 771 rows read per request, aggregated across unlike routes.
These totals cannot identify a specific query or prove a tenfold saving.

## Static requests

Before this change there was no checked-in `_routes.json`. The root middleware
ran for assets as well as API calls. Its sequence is:

1. Start old-origin telemetry (`recordOldOrigin`). On the old hostname this can
   resolve employee/till/account identity and touch D1, even for an asset.
2. Evaluate the cookie-aware pages.dev visitor move and canonical host/root
   redirect. The visitor move is document-only; www canonicalization also
   applies to assets. Root/index goes to `/fr/` on the canonical host.
3. Parse URL, app CORS origin and method; reject `/app`; evaluate public paths.
   Assets under `/assets/`, `/_next/`, `/images/`, `/model/`, `/draco/` and named
   public files return `next()` before account authentication. Other shells
   still undergo account revocation, named operator or till checks. `/order`
   rewrites to OrderPro and may inject its per-store skin.
4. After `next()`, copy the response to attach nosniff, SAMEORIGIN, referrer
   policy and HSTS; inspect staff-shell skin and landing-language/CORS needs.
   Static assets get no language cookie or skin. Middleware sets no asset
   cache policy; existing `_headers` supplies it.

`_routes.json` now includes `/*` and excludes 16 already-public static paths
or prefixes (17 combined rules). All HTML, locale trees, extensionless shell
URLs, `/api/*`, `/auth/*`, discovery, unlock and `/app` remain included.
This retains account gates, HTML origin moves, language cookies and rewrites.
Fonts/icons inherit the `/assets/*` exclusion. No generic extension wildcard
can accidentally exclude a future API or HTML shell.

`_headers` already existed. It now supplies the same four security headers for
static responses. Existing mutable asset, font/icon, fingerprinted Next bundle
and service-worker cache policies remain. `_redirects` was absent and stays
absent: Pages does not support domain-level redirects in that file. HTML keeps
its middleware www/apex redirect, including conditional old-origin behavior.
Excluded static files now serve directly on www as on the apex, with identical
bytes; HTML navigation still canonicalizes before loading them. An owner wanting
canonical-host redirects on static requests too must configure a Cloudflare
zone redirect rule (and HTTPS enforcement), not an unsupported `_redirects`
entry. No static pages.dev move is added: assets previously stayed on that host. Static origin-device telemetry
is intentionally eliminated; included HTML/API calls still record activity.

Cloudflare documents [routing](https://developers.cloudflare.com/pages/functions/routing/)
with 100 combined rules and 100 characters per rule;
[headers](https://developers.cloudflare.com/pages/configuration/headers/)
permit 100 rules and 2,000 characters per line;
[redirects](https://developers.cloudflare.com/pages/configuration/redirects/)
permit 2,000 static plus 100 dynamic entries. These files remain below limits.
Function responses keep middleware hardening because `_headers` does not apply
to Functions responses. Deploy the root `_routes.json` with the static output.

## API CPU and D1

- `auth/_lib.js` previously imported the same HMAC key for every token check.
  `auth/_crypto.js` now shares a promise across concurrent calls, bounded to
  four secrets per isolate, evicts failed imports and distinguishes rotation.
  Feed cursor signing/verification and the middleware staff token share it.
  Signatures, token expiry and live revocation checks are unchanged. No password,
  session entitlement or merchant document is cached.
- PBKDF2 remains at 100,000 rounds for credential creation/checks. Polling GET
  handlers use HMAC verification, not password stretching. The fast CPU test
  follows named calls/import aliases from 14 polling handlers and rejects
  indirect password derivation; middleware GET branches are exercised with
  anonymous and synthetic signed sessions while derivation is forbidden.
  POST employee/operator sign-ins and manager code checks remain allowed.
- `_cached-clock.js` caches up to 64 locale/options formatter combinations for
  the shared order helpers and booking route. The byte-exact zone-law twin stays
  unchanged.
  Queue/order/booking callers no longer construct equivalent Intl formatters
  repeatedly. Correction still selects the effective timezone per instant,
  including reports crossing the existing zone-law boundary.
- Print polling had only `(merchant,status,created_ts)`: its recent-job probe
  omitted status, and expiry/claim cleanup ranged on different columns. New
  indexes make those three probes range searches on their actual predicates.
- Feed's legacy latest-500 void list still uses `void_ts IS NOT NULL`, which
  cannot use the existing partial index restricted to `void_ts >= 0`. Adding
  an index here changed equal-timestamp ordering and could change which receipts
  fall inside the latest-500 cutoff. The byte-exact legacy fixture caught this;
  the proposed index was removed. New clients' paginated void stream already
  uses the nonnegative index. Migrating legacy pollers remains a separate task.
- Feed performs linked-test-refund reconciliation on every read. The partial
  negative/unvoided-sales index limits its candidates; a partial refund-audit
  index supports the correlated merchant/note lookup. Reconciliation still runs
  every time, preserving immediate repair behavior and financial results.
- `/api/config` reads narrow roster projections and indexed merchant keys;
  `/api/store` uses its `(merchant,feature)` primary key. It still parses and
  serializes documents for redaction, briefing scoping and malformed-data
  handling. Skipping these operations or caching across requests could expose
  credentials or stale data. No such shortcut was introduced. (Since
  2026-10-26 an unchanged document that reads the same for every caller
  answers 304 instead: see "Store revalidation".)
- `/api/me` normally uses indexed account/merchant lookups. Its legacy operator
  fallback still reads the account roster when no registry mapping exists;
  removing that compatibility path needs a separate data migration.
- `/api/sale*` continues real authorization and manager code checks. Hot-path
  regexes inspected in feed/config/store/me/auth are literals; none constructed
  a dynamic `RegExp` per poll. Credential work remains confined to writes or
  explicit sign-ins/code verification.

## Route dispatch (2026-10-26)

The router Pages generates from `functions/` (wrangler's
`pages-template-worker`) compiles a path-to-regexp pattern for every route it
walks, on every request, and never caches them. With about 250 routes that was
the largest single cost per call: profiled on the real bundle, GET /api/menu
spent 1.16 ms of CPU against 0.31 ms in its own handler, and production runs
roughly 7 times slower than a laptop. The router is a lazy generator: it stops
after yielding the root middleware and only walks the rest of the table when
that middleware calls `next()`. Requests the middleware answers itself (a 401,
a redirect) never paid it; every request that reached a handler did.

`functions/_fast-next.js` replaces `next()` for the root middleware. When the
path is an exact static route listed in `functions/_fast-routes.js`, it runs
the nested `/api` middleware and the handler itself, with the same context
Pages builds (a fresh copy of the request per step, `params`, shared `data`,
`env`, `waitUntil`, `passThroughOnException`, `functionPath`), the same
response copy and the same "must return a Response" error. Anything else goes
to the Pages router unchanged: a path not in the table (dynamic routes and
anything they could claim, a trailing slash, other casing), a method the file
does not export, `next()` called with arguments, or a request body already
read. A missing entry is only slower, never wrong.

Measured on the wrangler-built bundle (same responses, byte for byte, across
62 request cases including signed-in till polling and writes):

| Request | Before | After |
|---|---|---|
| GET /api/feed (till) | 0.92 ms | 0.30 ms |
| GET /api/store (till) | 0.84 ms | 0.18 ms |
| GET /api/config (till) | 0.77 ms | 0.18 ms |
| GET /api/pair/state (till) | 0.67 ms | 0.20 ms |
| GET /api/menu (public) | 1.16 ms | 0.44 ms |

The table is generated: run `node tools/build-fast-routes.mjs` after adding,
moving or removing a route file. It imports every listed file, so a deleted
route left in it fails the Pages build. `tools/fast-routes-test.mjs` (gate)
and the pre-commit hook both refuse a stale table. The fast path only switches
on inside the Pages runtime (its context carries `functionPath`); middleware
tests that stub `next()` keep their stub and never load the table.

## Store revalidation (2026-10-26)

Receipt and business documents carry the logo as base64 (up to 248 KB in
production), and dayreports holds the whole history (up to 210 KB). Every
till poll used to read, parse and re-encode them, about 0.6 ms more than a
small document on a laptop.

GET /api/store now gives a weak ETag to a document whose answer does not
depend on the caller: `W/"s1.<store>.<feature>.<rev>.<updated_ts>.<length>"`,
with `Cache-Control: private, no-cache`. The browser keeps the answer and
sends the tag back on the next poll by itself (assets/cloud-doc.js reads with
the default cache mode, so no client change). When rev, time and length all
still match, the row comes back without its data and the answer is a 304.

What does not change: authorisation runs first, so a tag never opens a
document to someone who may not read it. Documents in `REDACT` or `PARTIAL`
(team roster, briefing, retention, charges, recipes, agent actions,
workspaces) depend on who asks, so they get no tag and stay `no-store`: an
owner signing in on a till must not keep a redacted copy and write it back.
A tag naming another store or document, a list of tags, or `*` gets a full
answer. Writes stay `no-store`. `tools/store-revalidation-test.mjs` holds
these rules.

## Menu revalidation (2026-12-05)

Measured on prod (zone analytics + a live tail, Saturday 5 Dec, 21:00):
public `GET /api/menu` was the largest CPU line of the fleet, about 12.8 of
60 thousand CPU-ms per hour, 7.7 ms a call. Every till polls the carte
(`assets/caisse/catalogue.js` fetchCarte, every 6 s, ~500 calls an hour per
till), and each call read, parsed, sanitised and re-encoded a 100-200 KB row.
A boutique till (Santos) polled it too and threw the answer away.

The public answer now carries a weak ETag,
`W/"m1.<seal>.<store>.<updated_ts>.<bytes>.<switches>.<next>"`, with
`Cache-Control: private, no-cache`. The till's fetch keeps the default cache
mode, so the browser sends the tag back by itself. When the row's
`updated_ts` and length still match, the single query returns the row
without its text, and the answer is a 304 once the store's switches
(Order Pro, menu languages, nutrition), its zone and the clock agree. The clock
enters through one field only: a dish 86'd until a time (`availUntil`). `<next>`
is the next instant that changes the answer by itself (the return time, or the
dish entering the seven-day window), and past it the tag is stale.
`<seal>` is a digest of the files that shape the answer
(`functions/api/_menu-etag-seal.js`, generated). Editing `menu.js`, a menu
helper or a promo rule fails `tools/menu-revalidation-test.mjs` until
`node tools/menu-revalidation-test.mjs --seal` runs, so a deploy that changes the
projection never leaves tills on the old one. `?code=`, suspended stores, errors
and absent rows stay untagged and `no-store`. Bodies are byte for byte what they
were (checked against the previous handler on 18 cases).

The request count does not change; the CPU of an unchanged poll drops to the
middleware, five small `merchant_config` reads and one row probe.

## Fewer D1 calls per poll (2026-12-14)

Measured on prod (zone analytics plus a five-minute tail, 14 Dec): the account
was at 11.7 of the 30 million included CPU-ms for the month. Most of it is
polling, and most of a poll's Worker CPU is not SQL (SQLite runs inside D1):
it is the fixed cost of each D1 call, plus auth and JSON. Calls per day and
average CPU per call:

| Route | Calls/day | CPU ms | Change |
|---|---|---|---|
| `GET /api/store` | 81 000 | 5.3 | owner session in one read (below) |
| `GET /api/print/jobs` (bridge) | 58 000 | 5.6 | idle poll: 6 statements in 4 calls → 1 call |
| `GET /api/order/queue` | 40 000 | 10.1 | till poll: 10 calls → 4 (two batches) |
| `GET /api/team/live` | 39 000 | 6.9 | one read for 4 docs; till gets 204 when unchanged |
| `GET /api/service/events` | 31 000 | 5.6 | two reads only when they can change the answer |
| `GET /api/menu` | 29 000 | 3.3 | pollers stop forcing `no-store`, so 304s |

- **Print bridge** (`functions/api/print/_poll.js`). One `UPDATE … RETURNING`
  on the authenticated bridge refreshes `last_seen_ts` and asks four `EXISTS`
  questions about the queue (expired, lease lapsed, pending, recent). The
  cleanup writes run only when something is due, and the claim only when a
  ticket waits. `tools/print-poll-parity-test.mjs` replays the previous handler
  on 85 cases (answers and database afterwards).
- **Order queue** (`functions/api/order/_queue-poll.js`). Two `db.batch` calls:
  zone, table presence and empty-visit scan; then pending expiry, the queue
  itself (served time and dishes to follow as subqueries), open and closed
  visits and recent refusals. A refused batch (missing table or column) falls
  back to the previous call-by-call path with its own fallbacks.
  `tools/queue-poll-parity-test.mjs`, 65 cases. The split contract of
  `_queue-poll.js` gained its new imports and `merchant_config`.
- **Team live** (`functions/api/team/_live-docs.js`). The paired till sends back
  the `X-Kiwi-Presence` revision it last received (rev, time and length of the
  team, access, attendance and corrections documents). If none moved, the
  answer is 204 and the till repaints its last full answer: members and recent
  attendance depend on those documents only. Owners, operators and other
  callers always get the full answer. `tools/team-live-parity-test.mjs`.
- **Service events**. Open visits are read only when a guest call is pending;
  the waiter's attendance only when covering for a colleague on a break can
  change what the phone sees. `tools/service-events-parity-test.mjs`, 65 cases.
- **Owner session** (`activeAccountSession`). Account status, session epoch and
  revocation in one query instead of two; on any error the previous two-query
  path decides. `tools/account-session-one-read-test.mjs`.
- **Browser pollers**. Reads of `/api/menu` and `/api/store` that the server
  already tags (`private, no-cache` + ETag) no longer force `cache: 'no-store'`,
  so the browser revalidates and gets a 304 instead of the whole document.

Not taken: a window marker written inside the shared `service-events`
document (other routes rewrite it), and per-session HMAC tags for redacted
store documents (more auth surface than the volume justifies).

To compare after deploy, rerun the tail recipe in memory
`workers-cpu-measuring` and the per-route table above.

## Expected effect and rollout

An asset request excluded here incurs **zero Pages Function invocations and
zero Function CPU**. For a cold shell with 162 script tags (before CSS/fonts),
this changes up to 163 invocations to one HTML invocation, approximately
99.4% fewer for that resource set. Browser caches reduce the baseline benefit.
For whole-period traffic, if excluded assets were 90% of requests, 4.15M becomes
0.415M; if 50%, it becomes 2.075M. CPU follows its measured static share, not
necessarily the request share. A hypothetical equal CPU mix at 90% gives
31.98M → 3.198M ms, but this is an estimate, not production evidence.

HMAC imports fall from one per verification to one per distinct secret per
warm isolate (subject to bounded eviction). Intl construction similarly falls
to one per options combination. Print history probes change from potentially
all merchant history to matching recent/expired/leased ranges. For a merchant
with 50,000 historic jobs and no recent work, 10,000 idle probes could otherwise
visit roughly 500M index entries; the new recent-job range has no matching rows.
Actual D1 billing savings depend on planner choice and production distributions.

Owner must apply **0016_cpu_polling_indexes.sql** through the normal D1 migration
process before expecting query savings. It only creates indexes; no rows change.
Agents have not applied it remotely. No stamped assets changed; no restamp needed.

Compare equal traffic windows after deployment: Function invocations by path,
CPU total and p50/p95 per API, D1 rows read/written, errors and shell auth behavior.
Confirm static response headers and www redirect at the edge. Keep cold-shell,
steady polling and old-origin cohorts separate. A global tenfold reduction is
a target still requiring production measurement, especially after the existing
quiet-mode request work documented in REQUESTS.md.

## Local evidence

`tools/worker-cpu-test.mjs` is wired into the fast tier of `tools/check.js`.
It pins routing/header behavior, follows poll-handler call graphs (including
an injected indirect-PBKDF2 regression), exercises middleware, proves concurrent
HMAC reuse/rotation and timezone correction, and checks SQLite query plans for
all five new indexes. `tools/d1-migrations-test.mjs` proves schema/migration parity.
No paid API or production merchant request is used.

Final verification: `KIWI_CHECK_JOBS=4 node tools/check.js --changed --no-browsers`
passed all 726 selected suites, including the CPU ratchet (no pins raised).
The warning is the unavailable iOS simulator. Earlier eight-job runs exceeded
one queue property's CPU budget; its 25 properties passed independently and the
four-job run passed the budget. Typecheck, schema repair, migration parity,
byte-exact void feed, 692 size checks and 811 PWA checks passed. The access-gate
browser suite ran through the shared browser-slot wrapper and passed 43 checks.
An initial default `--changed` attempt selected browser suites without the
shared slot and was stopped; subsequent changed runs explicitly excluded
browsers. Remaining browser coverage belongs to the lead. No full gate, commit
or push was made.
