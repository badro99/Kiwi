> Full text of CLAUDE.md section 7, moved here on 28 December 2026. CLAUDE.md keeps the rules in short; this file holds the detail and the reasons.

## 7. Phase 1 focus

The pitch deck and dashboard story revolve around **Kiwi POS SaaS** — a five-offer
model. The landing page shows four plan cards (Basic, Plus, Pro, Ultra) and a
quote-only Ultimate strip under them (owner, 2026-10-16):
- **Kiwi Basic · 150 MAD/month, 99 on the annual plan** (99 is a monthly
  equivalent, one payment of 1 188 MAD a year) — a simple caisse for small shops
  and épiceries: barcode scanning, stock tracking, receipts, customer credit
  book, daily report, offline till, one établissement.
- **Kiwi Plus · 300 MAD/month, 249 on the annual plan** (one payment of
  2 988 MAD a year) — everything in Basic + boutique management: size and colour
  catalogue, returns/exchanges/credit notes, promotions, Loyalty+, customer
  records, sales and margin tracking. OrderPro and employee management are NOT
  in Plus. The backend knows `plus`: `functions/api/config.js` accepts it as an
  explicit plan and the operator console bills it at 300 MAD
  (`tools/plan-catalog-test.mjs` holds both). Signup does not take a plan from
  the landing, so a new account starts on `basic` until an operator sets it.
- **Kiwi Pro · 399 MAD/month, 349 on the annual plan** (billed 4 188 MAD a
  year) — everything in Plus + restaurant operations: interactive floor plan,
  waiter ordering, kitchen display, OrderPro Restaurant, multilingual menu,
  booking link, recipes and food cost, employee access with permissions,
  scheduling/time clock/payroll, advanced Kiwi IQ, priority WhatsApp support.
- **Kiwi Ultra · 1 499 MAD/month** (no annual plan) — everything in Pro +
  unlimited établissements, multi-establishment control, multi-country, API
  enterprise, dedicated account manager.
- **Kiwi Ultimate · sur devis** — bespoke scope, device/cashier count and price
  agreed with the client.

The plan copy lives in `content/landing-pricing.json` (all seven locales). Since
5 Dec 2026 `/fr/`, `/en/`, `/ar/` (and the root copy of `/fr/`) plus one page per
trade are the static site from `tools/build-site.mjs` (`content/site/`, held by
`tools/site-pages-test.mjs`): rerun `node tools/build-site.mjs --out .` after a
copy or price change. `tools/rebuild-landing-locales.mjs` now rebuilds only de,
es, it and nl, from the English Next export kept in `content/landing-next/en/`.

Kiwi Pay / Banking / Investing are Phase 2-3 optionality.

Don't add Pay/Banking/Investing surfaces unless explicitly asked. Don't surface
internal financials, asks, or projections in any external-facing material — public
macro market data only (tourists, interchange cap, SME count).

---

