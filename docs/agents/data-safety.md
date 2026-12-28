> Full text of CLAUDE.md section 6, moved here on 28 December 2026. CLAUDE.md keeps the rules in short; this file holds the detail and the reasons.

## 6. Tenant and client-data safety

Set a dedicated PIN_PEPPER before the first deploy so no codes seal under AUTH_SECRET.
Rotate with old material in *_PREVIOUS; emergency AUTH_SECRET rotation must preserve
the old value in AUTH_SECRET_PREVIOUS.
Run the staff-code seal route to completion before removing previous keys (docs/ops/STAFF_CODES.md).

Merchant books in this repo can contain **real hosted records**. Santos Store and
other merchants are production data. **Amira Cafe** (the restaurant venue only)
is owner-designated as a testing account as of 2026-09-27: use it for explicitly
requested end-to-end tests, including test orders and register operations.
Its hosted figures are still persistent records, not a disposable local fixture:
label test orders `TEST KIWI`, reverse/cancel test payments and orders through the
product flow, verify cleanup, and never reset or hand-edit its books. Do not
assume the designation extends to Amira's Boutique, Maison, or other venues.

- **Client state is account-scoped** via `kiwiAccountKey`. A cache namespaced per
  tenant (`kiwiSales:scoped@<slug>`) is the safety mechanism — **namespace, don't
  wipe.** Boot code that deletes a bucket "to be safe" silently converts a cache into
  a per-load cold start nobody profiles.
- **A till can change merchant by pairing, without anyone signing in.** Guards keyed
  on the logged-in account miss that path entirely.
- **Demo data leaks live in the real-session / non-custom-venue gap.** Gate on
  `KiwiEnv.isReal()`, not on "is this a demo account".
- **Never log, print, or commit credentials.** Member objects in
  `__kiwiTeamV2.byVenue` carry `password` and `pinCode`, and so do the `team` and
  `employee-access` documents in `store_docs`. `GET /api/config?merchant=…` no
  longer returns codes — its `pins` array is the roster, `{name, role}` — and
  `GET /api/store?feature=team` only returns them to the surface that manages
  them (see below). Treat any four-digit code a surface hands you as a
  credential you must not print.
- **A store doc can be readable by more people than its author.** `tenantFor()`
  accepts a **paired till token**, so every `FEATURES` entry in
  `functions/api/store.js` is readable from the counter device. That is fine for
  a menu and wrong for `team`, whose members carry their personal codes: it is
  redacted for anyone who is not the owner session or a named operator
  (`REDACT` / `editsRoster`). If you add a feature holding anything
  credential-shaped, add it to `REDACT` — and remember the redaction is only
  half of it. **Whoever may not read a secret must not be able to write the
  document that holds it**, or they will read the redacted copy, push it back,
  and erase the real values. `tools/team-doc-redaction-test.mjs` holds both.
- **A four-digit code is compared server-side, nowhere else.** Three verifiers do
  it, and all three live in `functions/auth/_lib.js` — never in a route, never in
  the browser: `verifyStaffPin` (a till code, `{merchant, pin}`), `verifyAccountPin`
  (the account-wide dashboard lock, `{pin}` alone) and `findEmployeeCredential`
  (the employee app's e-mail + code login). `POST /api/pin/verify` fronts the first
  two, `POST /api/employee` (`action:'login'`) the third, and the manager override
  in `POST /api/sale/cancel` calls `verifyStaffPin` rather than comparing anything
  itself. Each is rate-limited and answers with an identity (`{id, name, role}`),
  never with a code. A new surface that needs to check a code calls one of the
  three; it does not write its own comparison. If you find yourself wanting the
  code list in the browser to compare it there, that is the bug this design exists
  to prevent — `tools/config-pin-projection-test.mjs` fails the build for it.
- **Never record or commit merchant PINs, staff PINs, caisse personal codes, or
  pairing codes**, and never bypass the account gate programmatically. For real
  merchants, leave code entry to their staff. **Demo surfaces and the
  owner-designated Amira Cafe testing account are standing exceptions (owner,
  2026-09-28, repeated many times): agents may enter their codes through the
  normal UI for testing without asking again.** Still never print, log or commit
  those codes. Do not infer that permission for any other merchant or venue.

---

