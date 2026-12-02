# Restaurant promotions: combos, "buy X get Y", slashed prices everywhere

Owner request, 2 Dec 2026: promotions for restaurants, integrated on the caisse
and on OrderPro, easy and beautiful. End customers see old prices struck
through. The owner can create combos and "buy one get one" deals. Only the
dashboard creates promotions; the caisse never does. Bar: 10/10. Combos are
**option A**: a combo is its own menu card ("Burger + frites + boisson, 79 MAD,
~~95 MAD~~"), picked on purpose by the customer.

## What exists today (2 Dec)

- `assets/menu-promos.js` is the restaurant promotion rule, loaded by the caisse,
  the Serveur app and the server's canonical pricer
  (`functions/api/order/_guest-pricing.js`, `priceOrder` in `_lib.js`). It
  supports percent, amount and fixed price on the whole menu, on categories or
  on items, with days, hours (overnight), first and last day, pause, and promo
  codes. When two promotions apply, the lowest price wins. The price is frozen on
  the line when the item is ordered.
- The dashboard edits promotions in the Menu page, "Promotions" tab
  (`assets/menu-promos-dashboard.js`), stored on the menu and published with it.
- Formules (`assets/menu-catalog/formulas.js`) are fixed-price composed menus
  with choice steps. They are never discounted.
- Menu publishing (`POST /api/menu`) requires the owner session or an operator.
  A paired till token cannot publish.

## Gaps this design closes

1. **OrderPro customers never see a promotion.** The guest menu
   (`assets/orderpro/menu.js`) shows the full price and the server charges the
   promo price. The customer pays less than they saw, with no badge and no
   strike-through.
2. **No "buy X get Y".** Every rule is a per-item price.
3. **No combo deal.** Formules exist but show no saving and no "Combo" identity.
4. **The caisse and Serveur tiles don't show the deal** before an item is added.
   Only the cart line carries a tag.
5. **The "dashboard only" rule is not pinned by a test.**

## Goals

- One promotion model, three kinds the owner understands:
  **Réduction** (%, MAD off, fixed price), **X achetés, Y offerts** (2 for 1,
  3 for 2, "le 2e à -50 %"), **Combo** (several dishes, one price).
- Every surface shows the same deal at the same price: OrderPro guest menu and
  cart, caisse tiles and ticket, Serveur app, kitchen ticket, receipt, server.
- Customer view: struck old price, a clear badge, a "Promotions" strip at the top
  of the menu, a savings line in the cart and on the receipt.
- Owner view: a guided creator with a live preview of how the customer card will
  look, and a gallery of running, scheduled and paused promotions.
- The server stays the authority. A device can show a deal, never invent one.

## Non-goals

- No coupons sent by SMS or WhatsApp, and no loyalty-linked deals (loyalty
  already has its own rewards).
- No boutique change (`assets/promos.js` stays as it is).
- No promotion editor on the caisse, and no "apply promo" button for cashiers
  (the manager discount gesture already exists).
- No change to the floor plan or to the shipped dashboard skin outside the Menu
  › Promotions tab (owner rules: floor plan and dashboard stay shipped).

## Anti-goals

- A price on the screen that differs from the charged price, anywhere.
- Deals that stack into a price nobody can explain. A unit carries at most one
  promotion.
- A form-like, cramped editor (owner rule: polish is a given).

## Approaches considered

- **Combo**
  - **A. A combo is a promoted formule, picked on purpose** (chosen by the
    owner). It's simple to explain at the till and very visual.
  - B. Automatic bundling of separately added dishes. Rejected: harder to explain
    at the till, and it moves prices under the cashier's cursor.
- **"Buy X get Y"**
  - Per-order evaluation over the lines of one cart or one round (chosen). One
    OrderPro cart, one caisse ticket and one Serveur round each make one order,
    and the server prices each order.
  - Evaluating over the whole table bill across rounds was rejected: the price of
    a dish already sent to the kitchen would change later.

## The design

### Model (stored in `menu.promos[]`, sanitised by `assets/menu-promos.js` on every runtime)

The existing fields stay. `kind` gains `bogo`. A combo is a formule with
`combo: true`.

- `kind: 'percent' | 'amount' | 'fixed'`: unchanged.
- `kind: 'bogo'` with `buy` (1 to 9), `get` (1 to 9) and `off` (percent off the
  "get" units, 1 to 100; 100 means free). The scope is the same as today (all,
  cats, items). The window, pause and code work as today.
  - "2 pour 1" is buy 1, get 1, off 100.
  - "3 pour 2" is buy 2, get 1, off 100.
  - "Le 2e à -50 %" is buy 1, get 1, off 50.
- Combo: a formule gets `combo: true`, an optional `badge` (short text, 18
  characters max, default "Combo"), and an optional window (`days`, `start`,
  `end`, `from`, `to`) outside which it is hidden on OrderPro and greyed on the
  caisse. Its struck price, `compareAt`, is computed and never typed: the sum of
  the regular price of the cheapest choice in each required step. Required steps
  are those with min ≥ 1, counted min times. A combo whose `compareAt` is not
  above its price shows no struck price.

### Pricing rule (one function, three runtimes: `KiwiMenuPromos.priceCart(lines, promos, moment)`)

1. Each line gets its best per-unit promotion, as today (lowest price wins,
   oldest wins a tie).
2. For each running bogo, eligible units are gathered across the cart and sorted
   by regular unit price, highest first. Groups of buy + get are formed, and in
   each group the cheapest get units are discounted by `off` %.
3. Per item, the cheaper total wins: units in a bogo group lose their per-unit
   promotion; units outside groups keep it. The customer always gets the better
   of the two. A unit never carries both.
4. The bogo saving is a line stamp:
   `promo: { id, name, badge: '2 pour 1', before, free: n }`. On the caisse and
   OrderPro, the free unit appears as its own line ("Offert · 2 pour 1") at 0 or
   at the reduced price, so the kitchen ticket and the receipt read naturally.
5. Formules and their parts are never discounted by rules. A combo's price is its
   own.
6. The server runs `priceCart` on every order it prices. The device total is a
   preview only.

### Customer view: OrderPro (`assets/orderpro/menu.js`, guest pricing endpoint)

- The guest menu payload carries `promos` (sanitised, no codes unless the guest
  entered one) and combo `compareAt`. The guest page loads `menu-promos.js` and
  prices locally with the same rule.
- Dish card: promo price in `--atlas`, old price struck in `--ink-3`, a pill
  badge on the photo ("−20 %", "2 pour 1", "Combo"). Hours-limited deals add a
  quiet "jusqu'à 19:00".
- A "Promotions" strip at the top of the feed: horizontal cards, combos first,
  then bogo, then discounted dishes. Shown only while something is running.
- Cart: lines show their deal. A "Vous économisez 32 MAD" row sits above the
  total. A gentle nudge appears when one more unit completes a bogo ("Ajoutez un
  2e Tiramisù, il est offert"), with a one-tap add.
- The order recap and the "order sent" screen repeat the savings.

### Caisse and Serveur

- Tiles: promo price with the old price struck, plus the badge (2027 kit tokens,
  `--k-*`). Combos sit in a "Combos" category chip at the front of the rail when
  any exist.
- Ticket: bogo free units as their own line "Offert · 2 pour 1". The ticket
  footer shows "Promotions −32 MAD". The kitchen ticket shows the deal name, no
  prices.
- Receipt: struck "before" prices per line, plus "Vous avez économisé 32 MAD".
- No creation, pause or edit on the caisse or Serveur. They only read the
  published menu.

### Owner: dashboard, Menu › Promotions (`assets/menu-promos-dashboard.js`, split into new files to respect the size ratchet)

- Gallery: one card per promotion, rendered exactly like the customer will see
  it (photo, badge, struck price), with status (En cours, Programmée, Hors
  horaires, En pause, Terminée), schedule summary, and quick pause or resume.
- Creator: a three-step sheet.
  1. Choose the kind: three large tiles (Réduction, X achetés / Y offerts,
     Combo) with a one-line example each.
  2. What and how much: dish and category picker with photos. Bogo has presets
     (2 pour 1, 3 pour 2, 2e à -50 %) plus custom. Combo has steps built from
     dishes or categories, a price, and an automatic "au lieu de 95 MAD".
  3. When: always, or days and hours chips, plus optional dates.
- A live phone preview beside the form (desktop) or above it (mobile) shows the
  OrderPro card as the customer will see it.
- Liquid lens on the kind and status pills. Material Symbols only. Inter Tight,
  roman, no em dashes.

### Dashboard-only, enforced

- `POST /api/menu` keeps refusing a till token. A test pins it: a paired till
  cookie cannot publish promos, and the owner session can.
- The caisse loads no promotion editor. A test pins the script list.

## Constraints

- Prices in MAD with centimes, never below zero. The till's 05:00 business day
  and Casablanca time apply, as today.
- Size ratchet (+50 lines per pinned file; new files under 2 500 lines),
  coupling ratchet (new files touch at most 12 foreign globals), shell script
  count caps (the caisse is at its ceiling, so new caisse code goes into existing
  bundles or is loaded lazily), stamps through `tools/bump-stamp.js`.
- FR, EN and AR copy; Arabic written natively.
- Zero cost: no new services.

## Left to the builder

File splits, exact CSS, test names, how the caisse lazily loads the combo chip
and the bogo line rendering, and the order of the build steps.

## Review note

There was no builder-check subagent (owner rule of 22 Nov: no subagents). The
author did the self-review.
