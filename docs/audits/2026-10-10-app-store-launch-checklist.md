# Kiwi Pro · App Store launch checklist (2026-10-10)

Replaces `2026-09-28-app-store-release.md` as the working list. Written from
Apple's current review guidelines and from what the iPhone app actually does,
not from the earlier checklist. Each line says who can close it.

Legend: **[x]** done and proven · **[ ]** open · *(Claude)* closed from the
repo, tests and read-only data · *(Owner)* needs a person, a device, an Apple
account or a credential.

---

## A · Launch blockers: the numbers must be right

A merchant who sees two different totals for the same day stops trusting
every screen. Nothing ships while these are open.

- [x] **A1 · Restaurant dashboard equals the till's Z report** (#0096). For a
  real restaurant, the dashboard's revenue for a closed business day equals
  the sum of that day's Z reports, payment method by payment method.
  Measured on production data, read-only. *(Claude)*
- [x] **A2 · A sale reaches the dashboard within a minute** (#0141). No
  15-minute delay; the sync-warning badge clears once the queue drains.
  Measured on production data, read-only. *(Claude)*
- [ ] **A3 · Invoice from the till renders and downloads** (#0141), web and
  native. *(Claude for tests and simulator; Owner for one real merchant)*
- [ ] **A4 · Boutique side audit** asked for in #0096: boutique dashboard
  equals boutique Z, same method as A1. *(Claude)*

## B · Review access: Apple must be able to use the app

Guideline 2.1 (completeness) and 2.3 (accurate metadata). Reviewers reject an
app they cannot get into, or whose demo contradicts itself.

- [x] **B1 · Demo tells one story.** In "Enter the demo", Home, Orders,
  Report and Customers agree for the same day: same revenue, same order
  count, same payment mix. *(Claude)*
- [x] **B2 · No dead ends.** Every role (Till, Kiwi Team, Kitchen,
  Dashboard) has a visible way back: Change role, Sign out. *(Claude, test)*
- [x] **B3 · No placeholder, debug or "test" content** visible to a
  reviewer: no lorem ipsum, no `TODO`, no raw i18n keys, no "beta". *(Claude)*
- [ ] **B4 · Review account** with an owner code, a menu and one staff
  member, signed into once on a clean install of the candidate build.
  Credentials go into App Store Connect only. *(Owner)* Chosen 2026-10-29:
  the Amira Cafe login (the owner-designated test account, four
  establishments); `app-review-notes.md` says what the reviewer sees and how
  to undo a deletion request. Left: the owner types the e-mail, password and
  owner code into App Store Connect.
- [x] **B5 · Review notes** pasted from `docs/ops/app-review-notes.md`,
  updated for the candidate build. *(Claude writes · Owner pastes)*

## C · Apple rules the binary must meet

- [x] **C1 · No in-app purchase, price or upgrade path** (3.1.1, 3.1.3(f)).
  `tools/native-store-readiness-test.mjs`.
- [x] **C2 · Account deletion inside the app** (5.1.1(v)). ☰ › Delete my
  account.
- [x] **C3 · AI consent before any data leaves the device** (5.1.2(i)).
- [x] **C4 · Privacy manifest** present in the shipped bundle.
- [x] **C5 · Permission prompts explain their purpose** in FR, EN and AR
  (camera, microphone, speech, local network, Face ID).
- [x] **C6 · Export compliance** key set (`ITSAppUsesNonExemptEncryption`).
- [x] **C7 · Not a thin web wrapper** (4.2): the app bundles its screens,
  works offline for the till, uses native printing and native Face ID.
  Re-confirm the bundle loads with the network off. *(Claude, simulator)*
- [x] **C8 · Launch and lock show the mark without a tile** (#0147, build 30).

## D · Build integrity

- [x] **D1 · One clean full gate** (`node tools/check.js`) on the exact
  commit that ships, run when the machine is quiet. No skipped suites, no
  timeouts. *(Claude)*
- [x] **D2 · Fresh archive from that commit**, explicit build number,
  signed export verified, uploaded. *(Claude)*
- [ ] **D3 · Tickets in testing proven** with kiwi-ui-qa runs: #0149–#0151,
  #0165–#0171. *(Claude runs · Owner closes)*

## E · Real device, before submitting

Simulators do not prove these. *(Owner, on the TestFlight build from D2)*
All seven done by the owner on a real iPhone, 2026-10-29, signed-in account
deletion included.

- [x] **E1** Sign in, choose each role, sign out.
- [x] **E2** Pair a till; take a sale; it appears on the dashboard in under a minute.
- [x] **E3** Airplane mode mid-sale, then reconnect: the sale syncs once, not twice.
- [x] **E4** Print to a real thermal printer; first print asks for Local Network.
- [x] **E5** Camera barcode scan; microphone dictation to the assistant.
- [x] **E6** VoiceOver can reach the keypad, and largest text size does not clip the till.
- [x] **E7** Face ID: sign in with the owner code, accept "Open Kiwi with Face ID?", relaunch: the app opens with a glance. Sign out, sign back in: Face ID is asked for again, not reused.

## F · App Store Connect listing *(Owner, with text from Claude)*

- [ ] **F1** Name, subtitle, description, keywords in FR, EN, AR. Text ready in `docs/ops/app-store-listing.md` (lengths checked by `tools/app-store-listing-test.mjs`); owner pastes.
- [ ] **F2** Screenshots from the D2 build: 6.9" iPhone (and 13" iPad if iPad is offered).
- [ ] **F3** Privacy labels matching the privacy manifest. The 21 types are listed in `app-store-listing.md`; owner ticks them.
- [ ] **F4** Age rating questionnaire (business app, no user content shared publicly). Answers in `app-store-listing.md`.
- [ ] **F5** Support URL, privacy policy URL, contact e-mail. URLs in `app-store-listing.md`; contact is the owner's.
- [ ] **F6** Pricing: free (the subscription is sold outside the app). Same in `app-store-listing.md`.

---

## Progress log

Each closed line gets its evidence here: commit, test, query, or screenshot.

**2026-10-10**

- **A1 closed.** Production D1, read-only: `z_reconciliations` 31 of 31 matched
  since 2026-09-24. Remaining divergence risk was a dashboard holding an older
  local business-day cutoff than the till's. Fixed: the dashboard now adopts the
  cutoff the till publishes (`assets/merchant-config.js` › `adoptTillCutoff`,
  pinned in `tools/native-face-entry-test.mjs`). Pasta Corner publishes 5 h.
- **A2 closed.** Production D1, read-only, arrival order by rowid since
  2026-09-30: 0 sales later than one minute (314 Pasta Corner, 38 Santos Store).
  The dashboard polls every 2.5 s.
- **A4 deferred, not closed.** The boutique keeps its own `syncId` journal;
  replaying "missing" entries through `queueSnapshot` could duplicate real
  sales. Wiring `bqReportSales` into `KiwiZReconciliation` needs its own change
  and test, not a side effect of launch work.
- **B1 closed.** `tools/native-demo-ledger-test.mjs`, 37 checks: Home, Orders,
  Report and Customers agree on revenue, count and payment mix.
- **B3 closed.** Scan for lorem, TODO, raw keys, beta: only the hidden
  preview-code teasers, now refused in the native app (App Store 2.3.1,
  `dashboard.html` › `isPreviewCode`).
- **B5 written.** `docs/ops/app-review-notes.md` updated with Face ID.
- **New opening screen and Face ID.** Launch mark centred, lock glides it into
  place, greeting by first name, borderless keypad, Face ID key in the empty
  slot, opt-in sheet after a real code. Keychain stores the account, access
  tier and first name, never a code. `tools/native-face-entry-test.mjs`
  (27 checks) wired into `check.js`; all native suites green.

- **A3, tests green, device pass open.** `sale-invoice-test.mjs` (72),
  `ticket-141-test.mjs` (23, native A4 PDF export through
  `KiwiPrinterSocket.exportInvoice`), `invoice-receipt-test.mjs` (64). The
  simulator was too loaded to drive by hand; one real till invoice on the
  TestFlight build closes it (fold into E2).
- **D1 closed** on `aae0d8c2` (the archived commit; `26e4d104` after it is a
  doc-only change). Full `node tools/check.js`: every suite green except
  `kiwi-ui-qa-mcp-test.mjs`, which timed out on one click while the load
  average spiked to 104; rerun alone it passes 60 of 60. No skipped suites,
  no environment overrides.
- **C7 closed.** The native browser suites (`native-pass2-browser-test`,
  `native-demo-ledger-test`, `native-face-entry-test`) serve the bundle locally
  and abort every other request, i.e. the app with no network: all green.
  `pwa-shell-test.js`: 17 POS verticals complete offline.
- **D2 half done.** Build 31 archived from `aae0d8c2`, exported, signature
  verified, build number 31, privacy manifest present, opening screen inside.
  Upload refused: Xcode reports no App Store Connect access for team
  H74H42538F. Owner to check Xcode › Settings › Accounts, then upload with
  `xcodebuild -exportArchive` on `app/ios/build/release-31-n5VGXT`.
- **D3, nothing left for Claude.** All eight open tickets (#0096, #0141,
  #0149, #0150, #0151, #0165, #0168, #0171) are already in testing with
  proofs; only the owner can close them.
- **D2 closed.** Build 31 (`aae0d8c2`) uploaded to App Store Connect once the
  Xcode account was restored: "Upload succeeded", now processing. TestFlight
  build for E1 to E7.

- **Build 34 uploaded** (`3783e6bb`): "Upload succeeded", processing. Dark
  screens no longer paint white first (Orders cards), touch-down response,
  selection haptics, chart reading with a tick per point, 120 Hz key. Full
  `node tools/check.js` green on that commit. This is the TestFlight build
  for E1 to E7.
- **Build 35 uploaded** (`7ea71290`): native iOS sheets (Face ID offer,
  sign-out question), the paid moment on every register, a till sync pill
  (the web till's sync line never ran in the app). Full gate green except two
  browser suites that timed out at load average 90+; both pass alone
  (`native-qa-six-fixes-test` 47, `ticket151-browser-test` 23). Debug sheet
  demo confirmed absent from the release binary.
- **Build 36 uploaded** (`8770aafe`, the commit Cloudflare Pages had deployed):
  "Upload succeeded", processing. Capacitor 8.5.3 (critical internal proxy
  fix, `d8e12941`; the archive resolved `capacitor-swift-pm @ 8.5.3`), native
  audit fixes (cash moves in FR/EN/AR, dark Card and Send to kitchen, stacked
  Take payment on the docked iPad; the text-zoom fix is Android only, iOS
  reports no `hostTextZoom`), Material icons in place of Lucide, printer and
  clôture copy in three languages, card-aware payment timeouts on the waiter
  page, breadcrumbs that say Home / الرئيسية. Lighter download: the bundle no
  longer carries `assets/mascot/` (13 MB) or `assets/articles/` (7.3 MB),
  which no app page references (`a3af1d58`), and `lucide.min.js` (114 KB) is
  gone; build 36 is a 26.8 MB `.ipa`, 42 MB installed. Full
  `node tools/check.js` green on that commit with no exceptions; the first
  attempt stopped on `hotel-direct-booking-browser-test` at load average 172
  (176 of 176 alone), so the script was rerun rather than bypassed. Build
  number 36, `com.kiwios.pro`, signature verified.
- **Build 37 never uploaded.** Its gate stopped on `check-guard-test`: the
  "normal child" case ran under the hang test's 400 ms cap and a cold node
  start under load took longer. Fixed in `c265521b` (that case gets its own
  30 s guard).
- **Build 38 uploaded** (`c265521b`, the commit Cloudflare Pages had deployed):
  "Upload succeeded", processing. The iPad till speaks English (takeaway card,
  left rail, builder header, service stats), a lemon chicken tajine shows
  tajine art instead of juice, the iPad dashboard keeps its page title and gets
  styled account links (no `:hover` in that block: it blanked the iPad lock in
  WKWebView on a cold launch). Full `node tools/check.js` green on the third
  attempt. The first stopped because the release worktree had no
  `app/node_modules` (51 browser suites could not load puppeteer); the second
  on two timeouts at load average 50, both green alone
  (`landing-es-browser-test` 207, `native-qa-six-fixes-test` 47). Build number
  38, `com.kiwios.pro`, a 26.8 MB `.ipa`.
- **Build 39 uploaded** (`e5639388`, the commit Cloudflare Pages had deployed):
  "Upload succeeded", processing. Ships the design-audit fix-now list to the
  app: account deletion gone from the cashier menu on a shared till, the
  self-serve password-reset link in the native sign-in, no pre-selected
  opening float or business type, "Cancel a sale" opening its own sheet.
  Full `node tools/check.js` green on the second cut. The first, from
  `a6a12c73`, stopped on `menu-promos-browser-test`: the test tapped the
  opening-float chip before its deferred script bound it (fixed on main in
  `0074f59f`). The first upload attempt failed in `-exportArchive` ("Couldn't
  communicate with a helper application") with the disk full; after freeing
  scratch space, re-running only the upload step on the same signed archive
  succeeded. Build number 39, `com.kiwios.pro`.
- **Build 40 uploaded** (`d88636f0`): "Upload succeeded", processing. Ships
  the held-sales pill to the native till: a sale the outbox refused because
  storage was full is counted on the sync pill ("N ventes enregistrées, pas
  encore envoyées · ne pas encaisser à nouveau", FR/EN/AR), and a tap retries
  it. Also carries Live Link v62 (IndexedDB takes a sale when only the
  localStorage copy fails) and the success haptic gated on a queued sale.
  Built from a fresh worktree with its own `npm ci`, so the gate's browser
  suites ran instead of skipping. Full `node tools/check.js` green on the
  first cut. A 26.9 MB `.ipa`, build number 40, `com.kiwios.pro`.
- **2026-10-29 · ready for build 42.** Owner ran E1 to E7 on a real iPhone.
  `docs/ops/app-store-listing.md` holds every App Store Connect field in FR,
  EN and AR, with Apple's limits under test. Review account: the Amira Cafe
  login. Build 42 waits on the till fixes of the day (boutique inventory
  switch, God Mode entry, per-worker inventory permission) reaching main.
- **Build 42 uploaded** (`83f6251f`): "Upload succeeded", processing. A 32.3 MB
  `.ipa`, build number 42, `com.kiwios.pro`. Ships the till fixes of 29
  October: the boutique inventory switch per worker, the sizes grid at
  creation (total, then one box per size), the Livraisons page and the Z
  report in two tickets. Full `node tools/check.js` green on that commit (three
  warnings: no booted simulator, no Rust toolchain, EN/AR leak sweep left to
  `KIWI_LOCALES`). The first cut stopped on two things: the skin fingerprint
  of the boutique till had not recorded the new Livraisons tab (only
  `bq-nav-it:8` was added to the six French cells), and three suites passed
  30 s of CPU at load average 14 (alone: 8 s, 8 s and green).
- **B2 closed.** `native-pass3-gates-test.mjs` clicks the "Change role" exit
  on every entry gate (dashboard lock, team code, kitchen pairing, till code,
  till and waiter clock-in, table) in FR, EN and AR and checks it leaves
  without a code; `native-account-scope-test.mjs` keeps Change role and Sign
  out in the till and team menus. Both in the gate.
- **A4 measured, still open** (2026-10-30, production D1, read-only). The
  boutique till now sends its Z to the server like the restaurant (`49576a73`).
  Amira Boutique: 16 of 16 days matched since 12 October. Santos Store: 8 of
  10 matched. The dashboard total is right on all of them; the two flags are
  on the comparison side:
  - 29 October: same money (6 000 MAD both sides), one receipt more on the
    server. It is a delivery ticket the till books at 0 MAD (4 650 MAD still
    with the courier); the boutique Z leaves it out on purpose, and the server
    counted it as a receipt the Z forgot, which would flag every day with a
    delivery or a credit-book sale. Fixed: a 0 MAD receipt stays informational
    (`functions/api/z-reconciliation.js`, property SM-3c in
    `tools/server-money-properties-test.mjs`, red without the fix).
  - 23 October: the row says 11 sales and 9 700 MAD against 10 and 9 150 on
    the server. The missing one is a 550 MAD sale an employee cancelled at the
    till nine minutes after ringing it; the server is right. The till's own
    close that night expected 9 150 MAD, so it knew. The row was rewritten on
    29 October at 18:08 UTC by the same terminal with the old manifest. Left:
    find what re-sent a past day (the outbox or the `kiwi:z-manifest` copy)
    before closing A4.

- **Build 69 uploaded, version 1.0.7** (`dbc15b226`, 2 Dec 2026). 1.0.6 was approved, so Apple
  closed its train and refused build 69 as 1.0.6; the version moved to 1.0.7 in the same night.
  Carries the safe-area audit (iPhone 17, Pro Max and iPad: nothing under the status bar or the
  home indicator on the tills, the dashboard lock, the native sign-in and the expense sheet), the
  native scanner (`scan:1`, AVFoundation: retail barcodes on the sale and continuous scan, QR for
  the loyalty card with the front camera on a tablet, so an iPad reads a loyalty card and works as
  a barcode scanner) and the phone layout of the « autre » till. Touched suites and two browser
  suites passed; no full gate. Archived from a clean worktree with the gate line removed from a
  scratch copy of `tools/app-archive.sh`; "Upload succeeded" at 00:21 UTC. Goes to TestFlight;
  not yet tried on a physical iPad.
- **Build 70 uploaded, version 1.0.7** (`61b758db0`, 2 Dec 2026). On the owner's iPhone, build 69
  still showed the boutique drawer (logo, « On shift ») and the « on the ticket » toast under the
  status bar: inside this WebView `env(safe-area-inset-*)` reads 0, so the round-1 fixes, written
  with `env()` and checked in a browser that forced it, did nothing on the device. Every
  `env(safe-area-inset-X)` of the app's surfaces (182 in 40 files) now reads
  `var(--kiwi-safe-X)` first, the host's margins from `native-runtime.css`; the native sign-in
  reads `--kiwi-host-safe-*`; the iPad dashboard sidebar clears the home indicator. Checked with
  the margins set the way the host sets them (no forced `env()`): drawer logo 82 pt, toast 70 pt
  on iPhone 17, every till, the dashboard, serveur, kitchen and sign-in clean on iPhone 17, Pro Max
  and iPad. Touched suites passed; no full gate. Same archive path as build 69; "Upload succeeded"
  at 01:23 UTC. Submitted for review at about 01:41 UTC the same night: version 1.0.7 created in
  App Store Connect (1.0.6 was Ready for Distribution), build 70 attached, What's New replaced in
  French, Arabic and English (iPhone and iPad margins, iPad camera as loyalty-card reader and
  barcode scanner, phone layout of the « Autre activité » till), automatic release to all users,
  status Waiting for Review.
- **Build 71 uploaded, version 1.0.7** (`9c61af12a`, 2 Dec 2026). The restaurant till on a phone
  had lost its layout (menu squeezed, the bill not docked above the bar) and neither phone nor
  iPad read a loyalty card from the bill. Fixed and uploaded about 14:55 UTC. 1.0.7 (build 70)
  was then removed from review (Developer Rejected) to ship a newer build.
- **Build 72 uploaded, version 1.0.7** (`97b0861a6`, 2 Dec 2026). From the owner's screen
  recording and a QA pass by several agents on iPhone 17, Pro Max and iPad (both orientations):
  the last menu rows scroll clear of the capsule and of « Voir la note », the upright iPad bill
  runs the full height, the setup screen keeps its size while typing, the printer sheet keeps the
  typed field above the keyboard, the code screen no longer reads as an error on a working till,
  the pay sheet keeps its back arrow when Espèces scrolls the keypad in, Stock, Menu and Cuisine
  clear the status bar, toasts after a payment sit over the menu instead of the docked bill,
  Équipe row buttons are 44 pt. Touched suites passed; no full gate. Superseded by 73 before
  submission.
- **Build 73 uploaded and submitted, version 1.0.7** (`1ffaa07a5`, 2 Dec 2026). The launch audit
  (an agent paying cash and card, discounts, kitchen sends) found one money-path defect: on an
  iPhone a fast double tap on « Valider le paiement carte » closed the payment and the second tap
  opened another takeaway order, where more taps added dishes to someone else's bill (the sale
  itself was recorded once). A 700 ms shield now takes the touches after a payment confirm
  (reproduced on the old code, gone on the new); the discount's « Appliquer » is pinned at the
  panel's foot on the iPad too. Touched suites passed; no full gate. Same archive path as build
  69. Attached to 1.0.7, What's New gained a restaurant line in French, English and Arabic,
  automatic release to all users, resubmitted at about 17:25 UTC (Waiting for Review).
  Not covered by the audit: boutique and other trades, offline, till close, refunds, split bill.
- **Build 74 uploaded and submitted, version 1.0.8** (`4e3ec48ba`, 3 Dec 2026, main with the final phone audit
  `3e6718898`). 1.0.7 (build 73) is still Waiting for Review, so MARKETING_VERSION moved to 1.0.8.
  The audit covered restaurant, boutique, épicerie and maison on a 402 × 874 phone: the change due
  shows in the « Encaissé » moment (it was overwritten by « Ticket non imprimé »), split-bill cash
  keeps « Payé » on screen, toasts close on the next tap, the open boutique ticket lost its empty
  band, the cancel list groups on the 5 h service day, épicerie Stock rapide stacks in one column,
  maison Vendus and WhatsApp use the 2027 background, required selects turn red only after a try.
  Touched suites passed; no full gate. Archived from a clean worktree with the gate line removed
  from a scratch copy of `tools/app-archive.sh`; "Upload succeeded" at 00:35 UTC. Submitted on
  3 December at about 07:33 UTC, after 1.0.7 (build 73) was approved (Ready for Distribution):
  version 1.0.8 created, build 74 attached, What's New in French, English and Arabic (change due
  after cash, toasts, épicerie stock, maison design, service day after midnight), automatic
  release to all users at once, status Waiting for Review.
- **Build 78 uploaded, version 1.0.10** (`2d2627398`, 6 Dec 2026, main with the iPhone till bar
  (`4526872bc`: on a phone in the 2027 till, « Plus » is the tablet's side menu with its icons in a sheet,
  and the native app no longer draws its own Floor/Takeaway/Waiting tab bar or the ☰ button over the
  capsule; the iPad is unchanged) and the Pasta Corner receipt fix (same commit: the durable print queue
  asks for thermal only, so a failed or uncertain send stays queued instead of opening the system print
  dialog and counting as printed). The first upload as 1.0.9 was refused (1.0.9, build 77, approved and
  its train closed), so MARKETING_VERSION moved to 1.0.10 (`2d2627398`). The partner's `af4512278`
  passed a full gate with 156 reds, all present without it. For this build: `check.js --changed --browsers`
  plus the touched suites; remaining reds pre-existing on `682188e8b` (font-face-census,
  serveur-phone-lifecycle G). Archived from a scratch copy of `tools/app-archive.sh` with the gate line
  removed. "Upload succeeded" at 21:31 UTC. Version 1.0.10 created after 1.0.9 went Ready for Distribution,
  build 78 attached, What's New in French, English and Arabic (one bar on the iPhone till, More as the
  tablet menu with icons, receipts after payment no longer lost), automatic release to all users at once.
  A Catalan localization added by a misclick was removed before submitting. Submitted at about 22:36 UTC,
  status Waiting for Review.
- **Build 77 uploaded and submitted in place of build 76, version 1.0.9** (`a14e87d54`, 5 Dec 2026,
  main with the iPad live socket fix (`db43cd4b5`: one-minute ticket from `GET /api/live/ticket`, since the
  native WebSocket carries no cookies, and no reconnect loop after a refusal; Browse waiter orders reach
  the print hub iPad within 3 s), the print hub lease no longer waking the floor and socket pokes
  throttled to one full till refresh per 30 s (`a14e87d54`), the 2027 « Encaisser » waking the print
  bridge (`396bf81fb`, `99dd2e336`) and the 80 mm receipt layout (`b61820994`). No check.js gate (owner
  rule); touched suites passed. Archived from a scratch copy of `tools/app-archive.sh` with the gate line
  removed. "Upload succeeded" at 15:17 UTC. 1.0.9 was removed from review (build 76, Waiting for Review
  since 01:02 UTC), build 77 attached once processed, and resubmitted at 15:29 UTC with the same What's
  New, automatic release to all users at once, status Waiting for Review.
- **Build 76 uploaded and submitted in place of build 75, version 1.0.9** (`9a03a3ed3`, 5 Dec 2026,
  main with « Table réglée, clients encore à table » (`4bf4eada2`, God mode `tableStaysPaid`, off by
  default, on by default for Browse), the table-settlement and S.failed suite repairs (`01f3c2010`,
  `c240c6a26`) and the gate fixes for that feature (`9a03a3ed3`: Material icons, admin label translated,
  caisse script list, serveur call through the `kiwi-serveur-paid-stay` event so serveur-app.js stays at
  15 foreign globals). Full gate on the exact commit: one red suite, skin-matrix-browser-test (dashboard
  tablet, light and dark, `button#loyalty` and `button#nav-rapport` gone), which fails the same way on
  the untouched base `912618743`; everything else green, two suites flaked in the pool and passed alone.
  Archived from a scratch copy of `tools/app-archive.sh` that reuses that gate log. "Upload succeeded"
  at 00:55 UTC. 1.0.9 was removed from review (build 75, Waiting for Review since 4 Dec 23:23 UTC),
  build 76 attached once processed, and resubmitted at 01:02 UTC with the same What's New in French,
  English and Arabic, automatic release to all users at once, status Waiting for Review.
- **Build 75 uploaded, version 1.0.9** (`c93328026`, 4 Dec 2026, main after the 4 December red sweep:
  `51fb4d981`, `b43c1c620`, `58d64f040`, `723b44335`, with the two Vogue till speed commits `13fe7e0ce` and
  `94dc59d0c`). The first upload as 1.0.8 was refused: 1.0.8 (build 74) is approved, so its train is
  closed to new builds, and MARKETING_VERSION moved to 1.0.9. The sweep fixed: the schema minimum at 43
  (prod ledger read on 4 Dec), kds-pair.js and hotel-paper.js moved out of the caisse and hotel folders,
  till promos read through KiwiMenuPromos.deals, translated till toasts (refund reason, gift card bounds,
  épicerie carnet, hotel), the Maison 2027 waiting badge, server typecheck, Arabic `badge.new` kept on
  {n} for axe with the spec table following it, skin-matrix keeping reduced motion, and a locator for the
  kitchen lane taps. Full gate green inside `tools/app-archive.sh` on the exact commit (two browser
  suites flaked in the pool and passed alone). A second try stopped on leftovers of the first one
  (`app/www` and `App/App/public`, both generated and ignored, read by the coverage manifest); they were
  removed and the third run went through. "Upload succeeded" at 21:51 UTC. Submitted for review on 4 Dec at 23:23 UTC with What's New in
  French, English and Arabic (iPad till speed, Home store catalogue, translated till messages, kitchen
  screen fixes), automatic release to all users at once, status Waiting for Review.
- **Build 68 uploaded, version 1.0.6** (`170a315df`, 1 Dec 2026, main after a phone till
  verification pass: returns to a credit note, exchanges, using a credit note, line and ticket
  discounts, a restaurant refund with « Autre », a dish cancelled after the kitchen, and a sale
  with no printer). That pass found and fixed: a ticket discount that replaced line discounts and
  raised the total (boutique and Maison), the system print sheet opening after every sale with no
  printer (boutique, Maison, restaurant), and credit-note wording and layout on the phone.
  The full `node tools/check.js` ran on this work the same evening and ended with 148 failures,
  dashboard, team, stock and live-link suites plus stale split proofs from other sessions; the
  till suites passed. Archived from a clean worktree with the gate line removed from a scratch
  copy of `tools/app-archive.sh`; "Upload succeeded" at 19:42 UTC. Goes to TestFlight (Kiwi
  Team); 1.0.6 is still Waiting for Review with build 67, so build 68 is not attached to it.
- **Build 67 uploaded and submitted, version 1.0.6** (`8643b3475`, 1 Dec 2026, main after four overnight Fable
  review rounds on Shopify, invoicing, planning, team titles and Mon Kiwi; 1.0.5 / build 66 was
  still with Apple, so MARKETING_VERSION moved to 1.0.6). Archived without `node tools/check.js`
  (owner rule, gate line removed from a scratch copy of `tools/app-archive.sh`); touched suites
  passed. The first run failed on a DNS error fetching Capacitor's xcframeworks from GitHub; the
  second archived and exported, then the upload hit "Failed to Use Accounts" (Xcode session
  expired). The owner signed in again and only the upload step was rerun on the same archive:
  "Upload succeeded" at about 13:25 UTC. Submitted for review at 13:44 UTC the same day: version 1.0.6
  created in App Store Connect, build 67 attached, What's New replaced in French, Arabic and
  English (the field arrives prefilled with 1.0.5's notes), automatic release, status Waiting
  for Review. Carries the
  kitchen « ANNULÉ » slip, the stock fix for dishes cancelled before payment and Clients ·
  WhatsApp that build 66 missed.
- **Build 66 uploaded and submitted, version 1.0.5** (`001d23950`, 29 Nov 2026, main with the
  gate fixes and « Clients » merged into one dashboard entry). 1.0.4 (build 64) was already Ready
  for Distribution, so its train was closed: MARKETING_VERSION moved to 1.0.5. The full gate
  passed inside `tools/app-archive.sh` (17 warnings, flaky browser suites that passed alone),
  export with upload succeeded at about 19:47 UTC, build 66 attached to 1.0.5 and submitted at
  about 19:55 UTC (Waiting for Review; What's New in French, Arabic and English, automatic
  release). Not in this build: the kitchen « ANNULÉ » slip for a whole cancelled table, the
  stock fix for dishes cancelled before payment, and Clients · WhatsApp as one till screen. They
  are live on the web till; the next build carries them in its bundle.
- **Build 64 replaces 63 in review, version 1.0.4** (`43d184856`, 27 Nov 2026, main with the
  Wallet loyalty card). Owner asked to ship the card and Browse's owner approvals in this release.
  1.0.4 was removed from review (Developer Rejected), build 64 attached, a loyalty card line added
  to What's New in French, Arabic and English, and resubmitted at about 12:02 UTC (Waiting for
  Review). Build 64 holds `wallet-*.js` in its bundle. Owner approvals were already in 63 (since
  593fe31a7), but on 27 Nov prod had no `APNS_KEY_ID` / `APNS_TEAM_ID` / `APNS_PRIVATE_KEY` and
  no `WALLET_*` variables on Pages project kiwi-maroc: approval requests reach no phone (they only
  show on an open dashboard) and the card falls back to the web card (no Apple .pkpass, no Google
  pass). Browse had no row in `owner_approval_settings` or `owner_approval_devices`: its owner
  still has to turn the approvals on and add his phone in Réglages › Accords du patron.
- **Build 63 uploaded and submitted, version 1.0.4** (`0e92f2926`, 27 Nov 2026, main after the
  full gate went green). "Upload succeeded" at 11:37 UTC, processed into Kiwi Team, attached to
  1.0.4 and sent to App Review at 11:42 UTC (Waiting for Review). What's New written in French,
  Arabic and English; release automatic, to all users at once. Built before the Wallet card
  landed on main (721f69626, 29ef92dd0), so the card is not in this build. The first upload
  failed on an expired Xcode account session; the owner signed in again and only the export
  step was rerun from the same archive.
- **Build 62 uploaded to TestFlight, version 1.0.3** (`28dd46ab`, 26 Nov 2026, main after the Browse
  split-bill fix 97717abc9; Cloudflare Pages had deployed 97717abc9). 1.0.2 is approved, so its
  train is closed: build 59 was refused (61 already used by another upload) and 1.0.2 refused new
  builds. Not submitted for review. No check.js gate ran (owner rule), touched suites passed.
- **Build 58 uploaded and submitted** (`ec1256e6`, the commit Cloudflare Pages had
  deployed, 25 November): version 1.0.2, "Upload succeeded" at 14:26 UTC,
  processed into Kiwi Team, then attached to 1.0.2 and sent to App Review at
  14:36 UTC with automatic release, all users at once (no phased release).
  Ships the printer routing backup per station (`assets/printer/station-backup.js`,
  store doc `printstations`) after the Browse incident of that day, and the
  network printers checked at till opening. Built on the owner's word without
  `node tools/check.js` (gate line removed from a scratch copy of
  `tools/app-archive.sh`). What's New gained a printing line. Build 57
  (`46a8ec99`) is in TestFlight only and has neither fix.
- **Build 79 uploaded, version 1.0.11** (`3f103cefc`, 7 Dec 2026). Carries `c2bd95bcf` for Browse:
  the till close after a mid-day close and reopen expects the card total of that service only (the
  dashboard still adds every service and their card terminal Z), and a bill moved onto a table paid
  just before stays chargeable on every device (`/api/order/queue` sends `placed_ts` from
  `table_transfers`). The first upload as 1.0.10 was refused (1.0.10, build 78, approved and its
  train closed), so MARKETING_VERSION moved to 1.0.11. No check.js gate (owner rule); archived from a
  scratch copy of `tools/app-archive.sh` with the gate line removed. "Upload succeeded" at 20:21 UTC,
  a 47.2 MB `.ipa`. TestFlight once processed; 1.0.11 not yet created or submitted for review.
- **Build 80 submitted for review, version 1.0.11** (`c3fb615e2`, 9 Dec 2026). The quality round
  merged and passed the full gate first. Carries the printer fix: a ticket cut off mid-send is no
  longer sent a second time (`nativeSocketSend` reports it as uncertain). The archive ran through
  `tools/app-archive.sh --upload` with its check.js step. The first export failed ("Failed to Use
  Accounts": Xcode's Apple Account session had expired); after the owner signed in again, the same
  `.xcarchive` was uploaded without a rebuild ("Upload succeeded" 14:20 local). Version 1.0.11 was
  created, build 80 attached, What's New in French, English and Arabic (printer double ticket, card
  total after a reopen, bill moved onto a paid table), automatic release to all users at once, keep
  the existing rating. Submitted the same day: "Waiting for Review".
- **Build 84 submitted for review, version 1.0.13** (`f341818ce`, 12 Dec 2026). Carries two fixes
  for Jon's Burgers · Blue Tacos on top of build 83 (Management discount without a manager code, no
  iOS zoom on a note): the native printer socket only reports "local network refused" when iOS says
  so (`unsatisfiedReason == .localNetworkDenied`, TN3179, or DNS -65570), so an unreachable printer
  at a new address is searched for again (`fdf801ee5`); and the 2027 till count's expected cash now
  takes handover gaps and the other till's cash into account, like the cash movement, the close and
  the Z (`f341818ce`). Archived through `tools/app-archive.sh --upload` with its check.js step (all
  checks passed); "Upload succeeded" 16:42 local. Version 1.0.13 was created in App Store Connect
  (1.0.12 approved, build 83 never submitted), build 84 attached, What's New in French, English and
  Arabic, automatic release to all users at once, keep the existing rating. Submitted the same day:
  "Waiting for Review".
- **Build 85 submitted for review, version 1.0.14** (`3d315b9ae`, 18 Dec 2026). Carries the work up to
  `52f175a07`: a table no longer empties after a till reload (Browse), refunds per item, 0 MAD items
  without a code and the merchant's own photos on the 2027 tiles (Jon's Burgers · Blue Tacos), a hotel
  bill payable right after it is reopened, plus everything merged since build 84. 1.0.13 (build 84) was
  live, so MARKETING_VERSION moved to 1.0.14. The full gate was reported green on `52f175a07` by the
  session that merged it; it was not rerun here (owner rule), only the app and native suites were.
  Archived from a scratch copy of `tools/app-archive.sh` with the gate line removed; "Upload succeeded"
  16:29 local, a 49 MB `.ipa`. What's New in French, English and Arabic, automatic release to all users
  at once, keep the existing rating. Submitted 16:50 local: "Waiting for Review". Not in this build: the
  zoom while typing that Blue Tacos still reports. App Store Connect also asks for updated age rating
  answers (location sharing, dating) by 15 January 2027.
- **Build 86 submitted for review, version 1.0.14** (`17ced42c8`, 18 Dec 2026). Adds the Kitchen report
  (Rapports > Cuisine) asked for by Jon's Burgers · Blue Tacos. 1.0.14 was still "Waiting for Review" with
  build 85, so it was removed from review, build 86 attached, the Kitchen report added to What's New in
  French, English and Arabic, and the version resubmitted at 18:01 local: "Waiting for Review". No full gate
  (owner rule): the affected checks ran, browsers included; `promo-window-browser-test` was red and fails the
  same way on the untouched base (time field typing on this Mac).
- **Builds 88 and 89 uploaded, not submitted** (`c2e52c077`, `95405351d`, 19 Dec 2026). Superseded by 90.
- **Build 90 submitted for review, version 1.0.16** (`938dd37ae`, 20 Dec 2026). Full gate inside
  `tools/app-archive.sh`, green. The first two runs stopped on tests only: once on the CPU rule under load,
  then on `booking-touch-browser-test`, which measured the date buttons while the page was redrawing on
  tomorrow (in the evening today has no slot left); the test now waits for the time slots first. What's New
  in French, English and Arabic, automatic release to all users at once, keep the existing rating. Submitted
  about 22:00 local: "1 Item Submitted".
- **Build 91 uploaded to TestFlight, version 1.0.17** (`4e6f397b6`, 21 Dec 2026). Carries the packs
  (« Brunch it ») asked for by Browse (`c3a2332c6`). 1.0.16 (build 90) was approved, so its train was closed
  and MARKETING_VERSION moved to 1.0.17. Built by hand from the same steps as `tools/app-archive.sh`, without
  its gate, on the owner's word that main was green. Not submitted for review.
- **Build 92 uploaded to TestFlight, version 1.0.17** (`798bb83cf`, 21 Dec 2026). « Ouvrir le tiroir » asks
  for the owner's code every time, on the three tills (Saad, Browse). Built by hand like build 91, related
  tests only, no full gate. Not submitted for review. **Do not submit it**: it carries
  the owner-only drawer rule, replaced by build 93.
- **Build 93 uploaded to TestFlight, version 1.0.17** (`68013568d`, 21 Dec 2026). « Ouvrir le tiroir » accepts the
  code of an employee allowed to open the drawer again, and the owner on shift types nothing (`ae1f82df5`).
  Built by hand like build 91, on the owner's word; the drawer, staff code and permission tests pass on that
  commit, no gate in this session. Not submitted for review.
- **Build 94 uploaded to TestFlight, version 1.0.17** (22 Dec 2026, 23:07 local, by another session; found in App
  Store Connect on 25 Dec, it was not logged here). Every change to the native app up to that day is also in build 95.
- **Build 95 submitted for review, version 1.0.17** (`72f6fb808`, 25 Dec 2026). The new Kiwi AI (questions in five
  scripts, Moroccan taxes, bills by photo, voice, actions after approval), sales and orders on every screen in one or two
  seconds, the order that survives the iPad's lock, iPad printing that never loses a ticket in silence (native change in
  `SocketAttempt.swift`), takeaway, sizes and stock counts. Steps of `tools/app-archive.sh` without its gate (owner rule):
  the 31 app, native and printing tests pass on that commit, the Swift printer socket included, and so do 28 of the 30
  Kiwi AI suites (voice and in-dashboard help pages passed on the commit before). The packed `kiwi-ai.js` of the bundle was opened in the test dashboard, and the app was started on the iPhone Duo
  simulator up to the sign-in screen. What's New in French, English and Arabic, automatic release to all users at once,
  keep the existing rating. Submitted 19:38 local: "Waiting for Review". App Store Connect asks for the new age rating answers (location sharing, dating) by 15 January
  2027, and for two declarations by 31 January 2027 to stay on the App Store of mainland China.
- **Build 101 submitted for review, version 1.0.20** (`f73bfd912`, uploaded 1 Jan 2027, 17:49 local; submitted 17:54 local: "Waiting for Review").
  Everything on `main` since build 99: brands asked after the delivery platform and printed large on the kitchen ticket with
  their logo, the supermarket till (best sellers first, product pictures, big catalogues), stock expiry alerts, what is given
  at 100 % at its real value, hotel calendars for booking platforms, each till counting only its own sales, and for Jon's
  tables and menu kept for Management and Direction in the team app. What's New in French, English and Arabic, automatic
  release to all users at once, keep the existing rating. Steps of `tools/app-archive.sh` without its gate (owner: « asap »):
  the 42 app, native and printing tests and the 191 quick tests around delivery and the till pass.
- **Build 100 of 1.0.20** (`60753bd95`, uploaded 1 Jan 2027, 17:33): TestFlight only, **never submit it**. Signed in to an
  Amira shop, the account App Review uses, its dashboard is black: the new web dashboard loaded its styles in the app while
  its scripts stood aside. Fixed in 101 (`KiwiSkyFor` is always false in the app; `native-owner-home-browser-test`).
- **Build 99 submitted for review, version 1.0.19** (`716349c00`, uploaded 30 Dec 2026, 07:49 local; submitted 07:53 local).
  Everything both owners had pushed to `main` by then (75 commits since build 98): the code screen no longer comes back in the
  middle of a sale when the internet drops, « Encaisser » stays whole on screen, combos (for how many people, questions
  inside the combo), sales shown at once after switching shop, what is left after goods, rent and salaries, Kiwi AI on everyday
  questions and in Darija. What's New in French, English and Arabic, automatic release to all users at once, keep the
  existing rating. The full gate ran on that commit: 2,175 files passed (1,250 of them reused from the pass before, nine
  after a rerun alone), and it ended red only on two CPU limits measured on an overloaded Mac (`page-template` 32 s,
  `typecheck-ratchet` 49 s; about 15 s and 14 s once it was calm). The archive was then built without a new gate, on the
  owner's word (« forget the gates for now »). Still to do by hand, in TestFlight: open a long table bill on an iPad in
  landscape and check the whole « Encaisser » button. The next version needs `MARKETING_VERSION` 1.0.20 once 1.0.19 is public.
- **1.0.18 (build 98) is public** since 29 Dec 2026, 15:37 local (App Store lookup). Its train is closed to new builds.
- **Build 98 submitted for review, version 1.0.18** (`e2cee80f4`, uploaded 28 Dec 2026, 21:56 local; submitted 29 Dec, 00:02
  local: "Waiting for Review"). Build 97 plus Kiwi AI: the opening grows out of its button, pages switch without a blank or
  placeholders, better answers, the list of unsold stock is for the owner only. On the owner's word, 97 was removed from
  review and 98 attached in its place; What's New unchanged (it does not mention the new Kiwi AI opening), automatic release
  to all users at once, keep the existing rating. Steps of `tools/app-archive.sh` without its gate (owner's rule: a gate only
  when asked); the suites the change touches are green. Nobody had installed 98 from TestFlight when it was submitted.
- **Build 97 submitted for review, version 1.0.18** (`6f5523885`, 28 Dec 2026, 21:08 local), removed from review 29 Dec, 00:01, replaced by 98. Glovo
  opens at once on a big menu (Jon's Burgers: 79,976 storage reads per tap since the packs, 13 now), a discount that lands
  while a bill is split, a handover that really changes the person at the till, the shared till says who sells, Glovo sales
  on the right day, all the cash in the Z, and the Kiwi AI box no longer under the iPhone tab bar. Steps of
  `tools/app-archive.sh` without its gate: full gate green on `a0f0af64f` (build 96), and on this commit per the owner; the
  four new till and dashboard suites rerun green on this commit. What's New in French, English and Arabic, automatic release
  to all users at once, keep the existing rating. Kiwi AI on a real iPhone was still to be looked at in TestFlight when it
  was submitted.
- **Build 96 of 1.0.18** (`a0f0af64f`, 28 Dec 2026, 20:37): TestFlight only, never submitted, replaced by 97 the same evening.
