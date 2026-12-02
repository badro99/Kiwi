# Restaurant promotions Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Combos, "X achetés / Y offerts" and slashed promo prices on OrderPro, the caisse and the Serveur app. Created only from the dashboard and priced identically by the server.

**Architecture:** `assets/menu-promos.js` stays the one rule file loaded by every runtime (caisse, Serveur, guest page, server). It gains a deals API: "buy X get Y" rules live in `menu.deals[]`, a new list, because `sanitize()` rewrites unknown kinds in `menu.promos[]` into percent discounts. A combo is a menu item with a `formula` and `combo: true`. Its struck price is computed. Deals are priced per order by `applyDeals`, which splits discounted units into their own stamped lines. The existing `promo: {id, name, badge, before}` stamp then carries the receipt, report and kitchen display unchanged.

**Tech Stack:** Classic browser scripts plus Cloudflare Pages Functions (ES modules), D1, node:test-style scripts in `tools/`, puppeteer browser suites via `tools/browser-trace.mjs`.

**Spec:** `docs/superpowers/specs/2026-12-02-restaurant-promotions-design.md`

## Global Constraints

- Prices in MAD with centimes, never below zero. Casablanca time, 05:00 business day (`businessMoment`).
- A unit carries at most one promotion. When both apply, the cheaper cart total for the customer wins.
- Formules and their parts are never discounted by rules or deals. A combo's price is its own.
- The server reprices every order (`priceOrder`). Device totals are previews.
- Only `POST /api/menu` (owner session or operator) writes promos, deals and combos. No editor on the caisse or Serveur.
- Brand: Inter Tight, roman, Material Symbols only, `--atlas`/`--mint`/`--paper`/`--ink` tokens (2027 kit `--k-*` on the caisse), liquid lens for new pill groups, no em dashes, FR, EN and AR (Arabic native).
- Ratchets: +50 lines per pinned file, new files under 2 500 lines, at most 12 foreign globals per new file, no new `<script src>` on `kiwi-caisse.html` (it's at its cap; load lazily or extend existing files), stamps via `node tools/bump-stamp.js`.
- Owner rules: no full gate unless asked (run the touched suites, say no gate ran). Push `main` to both mirrors by URL. Never touch the floor plan or the dashboard skin outside Menu › Promotions.

## Review Focus

1. A deal and a per-unit promo on the same dish: the cart total is the lower of the two, never both. (Task 1 test `best of deal or promo`.)
2. A cart edited after a deal applied (qty 2 → 1, line removed): the free line disappears and nothing stays free. (Task 1 test `deal recomputes from scratch`; Task 5 browser case `remove one tiramisu`.)
3. An order sent while a deal window closes (18:59 → 19:01): the server prices at its own moment and the guest sees the server total on the confirmation. (Task 2 test `window closed at the server`.)
4. Older caisse code that doesn't know `deals`: it must not misread them. They live in their own list, which old code ignores. (Task 2 test `deals never land in promos`.)
5. A combo whose components change price: `compareAt` follows the live menu and disappears when it is not above the combo price. (Task 1 test `compareAt hides when not a saving`.)

---

### Task 1: Deals engine in `assets/menu-promos.js`

**Files:**
- Modify: `assets/menu-promos.js` (add the deals API; keep the existing exports)
- Test: `tools/menu-deals-test.mjs` (new, wired in `tools/check.js` next to the existing menu-promos suite)

**Interfaces:**
- Produces, on `KiwiMenuPromos`:
  - `sanitizeDeals(list, menu) -> Deal[]`. `Deal = {id, name, buy:1..9, get:1..9, off:1..100, all, cats[], items[], from, to, days[], start, end, paused, code, createdAt}`, capped at 20. Unknown items and categories are dropped, and a deal that targets nothing is dropped. The window is normalised exactly like promos (`rules.normalize` minus kind and value).
  - `dealStatus(deal, now) -> 'active'|'waiting'|'scheduled'|'paused'|'ended'`.
  - `dealBadge(deal, locale) -> string`: "2 pour 1" (buy 1, get 1, off 100), "3 pour 2" (buy 2, get 1, off 100), "2e à −50 %" (buy 1, get 1, off 50), otherwise "{buy+get} achetés, {get} à −{off} %". EN: "2 for 1", "3 for 2", "2nd at −50%". AR native: "2 بثمن 1", "3 بثمن 2", "الثاني بـ −50%".
  - `applyDeals(lines, deals, moment, locale) -> {lines, saved}`. Input lines are `{itemId, catId, qty, unitPrice, kind?, promo?, lineId?, ...rest}`. Output: the same lines, with deal units moved into new lines `{...source, qty: n, unitPrice: dealUnit, promo: {id, name, badge, before: regularUnit, deal: true}, dealOf: source.lineId || source.itemId}`. `saved` is in MAD, rounded to centimes. It's pure: same input gives the same output, and it never mutates its input.
  - `comboCompareAt(item, menu) -> number`: the sum over required steps (min ≥ 1) of min × the cheapest choice's regular price. Returns 0 when it is not above `item.price`.
  - `comboLive(item, moment) -> boolean`: the combo's own window (`comboDays`, `comboStart`, `comboEnd`, `comboFrom`, `comboTo`), true when none.
  - `cardDeal(item, {promos, deals, menu, moment, locale}) -> null | {price, before, badge, kind: 'promo'|'deal'|'combo', until?}`. Display only, for tiles and guest cards. The deal case keeps `price === before` and only carries the badge.
- Algorithm for `applyDeals` (the signature doesn't determine it):
  - Start from scratch on every call. Drop any input line with `promo.deal` and merge it back into its source.
  - For each active deal, oldest `createdAt` first, collect the eligible units that are not formula and not yet in a deal. Their regular unit is `promo.before ?? unitPrice`.
  - Sort them by regular unit, highest first, and walk them in chunks of `buy + get`. In each full chunk, the last `get` units (the cheapest) become deal units at `round2(regular × (100 − off) / 100)`. Paid units in the chunk keep their regular price and lose any per-unit promo.
  - Compute the chunk's total with the deal against its total with each unit's own per-unit promo. Apply the deal only if it is strictly lower. The customer gets the better of the two.
  - Group the output units back into lines per (source line, price, stamp).

- [ ] **Step 1: Write `tools/menu-deals-test.mjs`** with these cases, using the real file through `globalThis`, the same way `tools/menu-promos-test.mjs` loads it:
  - `2 pour 1`: lines `[{itemId:'tira', catId:'des', qty:2, unitPrice:45}]`, deal `{buy:1, get:1, off:100, items:['tira']}` → total 45, one line qty 1 at 45, one deal line qty 1 at 0 with `promo.badge === '2 pour 1'` and `promo.before === 45`. `saved === 45`.
  - `3 pour 2 gives the cheapest free`: pizzas 90, 80 and 70, deal buy 2, get 1, cats `['pizza']` → the 70 is free, total 170.
  - `2e à −50 %`: qty 3 at 60 → one pair (60 + 30), one unit at 60, total 150.
  - `odd unit stays full price`: qty 1 → unchanged, `saved === 0`.
  - `best of deal or promo`: dish at 100 with an active −60 % promo (unit 40, `promo.before` 100), qty 2, 2 pour 1 → without the deal 80, with it 100, so the promo is kept (total 80).
  - `deal recomputes from scratch`: apply on qty 2, then change the source qty to 1 and apply again on the output → no deal line, total full.
  - `formula never in a deal`: a line with `kind: 'formula'` is untouched.
  - `window`: a deal with `start: '17:00'`, `end: '19:00'` at 18:30 applies, and at 19:30 doesn't.
  - `compareAt hides when not a saving`: a combo at 79 with steps burger (choices 50 or 60, min 1), fries (25, min 1) and drink (15 or 20, min 1) → `comboCompareAt === 90`. With the price at 95 → 0.
  - `sanitizeDeals drops an empty target, clamps buy, get and off, caps at 20`.
  - `cardDeal` for a promo dish (price, before, badge), a deal dish (badge "2 pour 1", price equals before) and a combo (kind 'combo', `before` = compareAt).
- [ ] **Step 2: Run `/usr/local/bin/node tools/menu-deals-test.mjs`.** Expected: FAIL (`sanitizeDeals is not a function`).
- [ ] **Step 3: Implement the API in `assets/menu-promos.js`** (classic script with no imports. It reuses `rules.normalize`, `rules.status`, `businessMoment` and `money`, already in scope).
- [ ] **Step 4: Run the test, plus `tools/menu-promos-test.mjs` and `tools/menu-properties-test.mjs`.** Expected: all PASS.
- [ ] **Step 5: Commit.** `node tools/bump-stamp.js assets/menu-promos.js`, then commit with the message `promotions restaurant · moteur des offres (X achetés / Y offerts, combos, prix barré)`.

### Task 2: Server: publish, public menu, order pricing, dashboard-only

**Files:**
- Modify: `functions/api/menu.js` (`sanitizeMenu` keeps `deals` and combo fields, `promoOverflow` caps deals, and the public GET answers `deals` and each combo's `compareAt`)
- Modify: `functions/api/order/_guest-pricing.js` (after the line loop, `applyDeals` over the priced lines, and the total recomputed from its output)
- Test: `tools/menu-deals-server-test.mjs` (new)

**Interfaces:**
- Consumes the Task 1 API through `globalThis.KiwiMenuPromos` (already imported by both files).
- Produces:
  - Published menu shape `{..., promos[], deals[], items[{..., formula?, combo?: true, comboBadge?, comboDays?, comboStart?, comboEnd?, comboFrom?, comboTo?}]}`.
  - Public GET items carry `compareAt` (a number, or absent) and `comboLive` (a boolean).
  - `priceOrder` returns lines that may include deal lines (`promo.deal === true`), and `total` is the sum of the output.

- [ ] **Step 1: Write `tools/menu-deals-server-test.mjs`**, using the D1 shim (`tools/wallet-d1-shim.mjs` loads `schema.sql`):
  - `deals never land in promos`: POST a menu with `deals:[2 pour 1]` → the stored row has `deals.length === 1`, `promos.length === 0`, and `KiwiMenuPromos.sanitize(stored.promos)` is empty.
  - `combo fields survive publish` and `compareAt on the public GET`.
  - `priceOrder applies 2 pour 1`: 2 tiramisu → total 45, with a deal line at 0.
  - `window closed at the server`: a deal window of 17:00 to 19:00, priced with `now` at 19:01 → total 90.
  - `a paired till cannot publish`: POST /api/menu with only a till cookie → 401, and the stored menu is unchanged.
  - `codes stay private on the public GET`: a deal with `code` is absent unless `?code=` matches, mirroring how promos are handled today. Read that path in `menu.js` first and copy its rule.
- [ ] **Step 2: Run it.** Expected: FAIL.
- [ ] **Step 3: Implement it in `menu.js` and `_guest-pricing.js`.**
- [ ] **Step 4: Run it, plus `tools/menu-properties-test.mjs`, the order pricing suites (`grep -l priceOrder tools/*test*`) and `tools/d1-migrations-test.mjs` (no schema change expected).** Expected: PASS.
- [ ] **Step 5: Commit.**

### Task 3: Dashboard: Promotions studio (Menu › Promotions)

**Files:**
- Create: `assets/menu-promos-studio.js` (gallery, three-step creator, live phone preview), plus the `.css` file beside it.
- Modify: `assets/menu-promos-dashboard.js` (it mounts the studio. Keep its exports for the existing tests, or move them with a ruling in the ledger.)
- Modify: `assets/menu-catalog/state.js` (`saveDeal`, `deleteDeal` and `setDealPaused` beside the existing `savePromo`; combos are saved as items through the existing item and formula ops with `combo: true`)
- Modify: `dashboard.html` (load the studio where `menu-promos-dashboard.js` loads; one tag within the +3 slack, or chain-load it from that file)
- Test: `tools/promos-studio-browser-test.mjs` (new, via `browser-trace.mjs`, FR)

**Interfaces:**
- Consumes `KiwiMenuPromos.{sanitize, sanitizeDeals, status, dealStatus, dealBadge, cardDeal, comboCompareAt}` and `KiwiMenuStore`.
- UI contract (the test drives it):
  - `[data-promo-kind="reduction|deal|combo"]` tiles.
  - `[data-promo-preview]` phone card.
  - `[data-promo-save]`.
  - Gallery cards `[data-promo-card]` with `[data-promo-status]`.

- [ ] **Step 1: Write the browser test** on the demo restaurant dashboard:
  - Create a 2 pour 1 on Tiramisù → a gallery card shows "2 pour 1".
  - Create a combo (Burger + Frites + Boisson at 79) → the preview shows 79 with the computed struck price.
  - Create −20 % on Boissons from 17:00 to 19:00 → the status reads "En cours" or "Hors horaires" depending on the pinned clock.
  - Pause and resume.
  - Each case takes screenshots at 1440, 768 and 390 px (owner rule: check three widths), with no console errors.
- [ ] **Step 2: Run it.** Expected: FAIL.
- [ ] **Step 3: Build the studio.** Kind tiles carry one example line each. The picker shows dish photos and category chips. Deal presets: 2 pour 1, 3 pour 2, 2e à −50 %, Autre. The "when" step offers Toujours, or day chips with hours and optional dates. The preview card renders exactly as the guest card in Task 4: share a small `cardHTML(item, deal)` in the studio file, with the guest using its own copy styled by `orderpro-page.css`. Liquid lens on the kind and status pills, and copy in FR, EN and AR.
- [ ] **Step 4: Run it and look at the screenshots** (polish rule: no cramped, form-like screen, 32 px rhythm).
- [ ] **Step 5: Commit**, with stamps bumped.

### Task 4: OrderPro guest: slashed prices, badges, strip, cart savings, nudge

**Files:**
- Modify: `assets/orderpro/menu.js` (`renderMenu` cards: price, struck `before`, badge; a promotions strip above the feed; the menu build keeps `deals`, `compareAt` and `comboLive`)
- Modify: `assets/orderpro/cart.js` and whichever file renders the cart total (find it with `grep -n "cart-total\|subtotal" assets/orderpro*.js assets/orderpro/*.js`): `applyDeals` on the cart, a savings row and a nudge
- Modify: the guest page HTML (`kiwi-order.html` / `OrderPro.html`, whichever loads `assets/orderpro/menu.js`): load `assets/menu-promos.js` and `assets/promo-rules.js` (its dependency, already used by the caisse)
- Modify: `assets/orderpro-page.css` (styles)
- Test: `tools/orderpro-deals-browser-test.mjs` (new)

**Interfaces:**
- Consumes `cardDeal` and `applyDeals`, and the Task 2 public GET fields.
- The confirmation shows the server's `total` (`priceOrder`), not the local one.

- [ ] **Step 1: Write the browser test** on the demo guest page, with the menu stubbed to include one promo (−20 % Boissons), one deal (2 pour 1 Tiramisù) and one combo:
  - The promo card shows the old price inside `s.dish-was` and the new price in `.dish-price`.
  - Adding 1 Tiramisù shows the nudge "Ajoutez un 2e Tiramisù, il est offert". One tap on it gives qty 2, a line "Offert · 2 pour 1" and a row "Vous économisez 45 MAD".
  - Removing one takes away both the free line and the savings row.
  - The combo card shows "Combo" and the struck compareAt.
  - The strip is hidden when nothing is running.
  - Screenshots at 390 and 768 px.
- [ ] **Step 2: Run it.** Expected: FAIL.
- [ ] **Step 3: Implement it.**
- [ ] **Step 4: Run it, plus the existing guest suites** (`ls tools | grep -i "orderpro\|guest"`, the touched ones only). Expected: PASS.
- [ ] **Step 5: Commit**, with stamps bumped.

### Task 5: Caisse (2027 kit): tiles, combos chip, deals on the ticket, receipt

**Files:**
- Modify: `assets/caisse/catalogue.js` (tile price, struck before and badge via `cardDeal`; a "Combos" chip first when any live combo exists)
- Modify: the caisse cart total path (find it from `promoPrice` in `catalogue.js` and the ticket render. Apply `applyDeals` to lines not yet sent to the kitchen only, because sent lines are frozen).
- Modify: the receipt builder (struck `before` per line already exists for promos. Add the "Vous avez économisé {n} MAD" footer.)
- Test: `tools/caisse-deals-browser-test.mjs` (new, `&skin=2027`, real taps)

**Interfaces:**
- Consumes `cardDeal` and `applyDeals`. Deal lines keep `promo` stamps, so `record-sale.js` saves `promo.full` with no change. Verify that in the test by reading the recorded sale lines.

- [ ] **Step 1: Write the browser test** on the demo till (Amira Cafe demo menu):
  - The tile for a promo dish shows the struck price.
  - Tapping Tiramisù twice gives a ticket line "Offert · 2 pour 1" at 0, and the ticket footer shows "Promotions −45 MAD".
  - Removing one removes the free line.
  - Paying records sale lines whose deal line has `promo.full === 45`.
  - The receipt shows "Vous avez économisé 45 MAD".
  - The combos chip lists the combo.
- [ ] **Step 2: Run it.** Expected: FAIL.
- [ ] **Step 3: Implement it.**
- [ ] **Step 4: Run it, plus the touched caisse suites** (`grep -l "catalogue.js\|promoPrice" tools/*test*`). Expected: PASS.
- [ ] **Step 5: Commit**, with stamps bumped.

### Task 6: Serveur app: tiles and deals per round

**Files:**
- Modify: `assets/serveur-app.js` (tile badge and struck price via `cardDeal`; `applyDeals` on the round before sending)
- Test: extend `tools/serveur-menu-live-test.mjs` with a deal case, or create `tools/serveur-deals-test.mjs`

- [ ] **Step 1: Write the test:** 2 Tiramisù in one round are sent with a deal line, and the server repricing (Task 2) agrees.
- [ ] **Step 2: Run it.** Expected: FAIL.
- [ ] **Step 3: Implement it.**
- [ ] **Step 4: Run it.** Expected: PASS.
- [ ] **Step 5: Commit**, with stamps bumped.

### Task 7: Land

- [ ] Run every suite touched in Tasks 1 to 6, plus `file-size-ratchet`, `coupling-ratchet`, `stamp-drift`, `pwa-shell` and the i18n keys check (`node tools/check.js --changed --no-browsers` is a check.js run and the owner said no gate unless asked, so run the files directly).
- [ ] Fetch, rebase onto origin main, push to both mirrors by URL, and verify with `ls-remote`.
- [ ] Report to the owner with screenshots (guest, caisse, studio) and say that no full gate ran.
