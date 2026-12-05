# Kiwi vs the Moroccan POS market · feature gaps and build list

> The world scan (US, Europe, MENA, Asia) is in `2026-12-06-world-competitor-scan.md`.

> Internal document, 6 December 2026. Not for the landing or any external material
> (CLAUDE.md §7). Research done 5 December 2026 from the vendors' own sites and
> pricing pages, three Moroccan comparison pages written by competitors
> (befast.ma, posswift.com, blog.bellocommerce.com, caissa.ma), press on the DGI
> e-invoicing reform, and public review threads (Reddit r/restaurantowners,
> r/ToastPOS, r/smallbusiness; Trustpilot, Capterra, ConsumerAffairs). No account
> or trial was created anywhere.
>
> **How to read it.** Every competitor fact carries its source. A comparison page
> written by a rival is marked as such: they are useful because each one lists
> what the market argues about, but each one is selling. Where a vendor's own page
> contradicts a comparison page, the vendor's page wins and the conflict is noted.
> Prices are as displayed on 5 December 2026 (HT means the vendor shows it before
> VAT).

---

## 1. The short version

1. **The Moroccan market argues about six things**, in this order: works without
   internet, ICE/TVA-compliant tickets and invoices, the customer credit book
   (kridi, kounnach), support in darija on WhatsApp, the total cost over two to
   five years, and (for restaurants) delivery-app orders landing in the till.
   Every local comparison page uses some subset of these as its columns.
2. **Kiwi already ships most of the substance** (offline outbox, ICE with checksum,
   gapless invoice series, TVA by rate in the Z, credit book with WhatsApp
   reminders, floor plan, KDS, waiter app, payroll, 20+ trade tills, real Arabic
   RTL). **It does not say so where buyers look.** The landing's Basic card says
   "Caisse utilisable hors ligne" and "Carnet de crédit client" in a bullet list;
   competitors build whole pages, tests and calculators around the same claims.
3. **The real product gaps are narrower than they look:** cheque tracking with
   due dates, delivery-app orders arriving by themselves (Glovo, Yassir, Kooul),
   an Android app on the Play Store and a Windows install story, a structured
   e-invoice export, and a queue / customer display screen.
4. **The real pricing threat is "free"**: inyad gives the software away while the
   merchant processes card payments with it (1.68 % national cards), Caisse
   Manager has a free single-counter plan, BelloPOS Lite and Loyverse are free.
   Kiwi's counter-argument ("un abonnement, pas une commission") is already on
   the landing and is the right one; it needs a cost-over-time number next to it.

---

## 2. The competitors, one by one

### Moroccan players

**BeCash** (BEFAST, Agadir) · [becash.befast.ma](https://becash.befast.ma/)
- Price: 149 DH TTC/month or 1 490 DH/year, 14-day trial, one price with "all
  modules of your trade", unlimited cashiers and devices. A "lifetime desktop
  version" on quote is mentioned on befast.ma.
- Hardware: browser on phone, tablet or PC. Printer and scanner optional.
- Offline: **conflict.** befast.ma's comparison says "100 % hors ligne, Windows";
  BeCash's own FAQ says the web till needs a connection and an offline fallback is
  "en préparation". The offline claim belongs to the desktop licence, not the
  149 DH product.
- Fiscal: ICE, RC and logo on the ticket; TVA by rate on ticket and Z.
- Credit book: yes, with a per-customer ceiling, and WhatsApp reminders (per
  befast.ma). Cheques: tracked with due-date alerts (befast.ma).
- 17 trades: café/restaurant (tables, KDS, split bill, QR menu), pharmacy (AMO /
  CNOPS third-party payer, lots and expiry), épicerie (weight sales, barcode),
  boutique (sizes and colours, vouchers, loyalty points), salon (agenda, staff
  commissions, tips).
- Payment of the subscription: transfer, Cash Plus, Wafacash, cash at the office.
- Support: darija and French on WhatsApp, nightly backup. API as a paid option.
- **The closest thing to Kiwi Basic + Plus, at Kiwi Basic's price, with a
  sharper story.**

**inyad** (Casablanca; inyad POS, ex-Mahaal; Konnash) · [inyad.com/fr-ma](https://www.inyad.com/fr-ma), [tarifs](https://www.inyad.com/fr-ma/tarifs)
- Claims 350 000 active businesses a month across 40+ countries.
- Price: POS from 149 DH HT/month (Retail Lite), Retail Pro 249 DH HT, or a
  "Classic" licence at 2 999 DH once (local, one device, no cloud). Free tier on
  POS and Invoicing. 7-day trial.
- **inyad Pay: software included at 0 DH/month as long as the merchant processes
  payments through inyad** (1.68 % national cards, 3 % international, 20 DH bank
  payment). Own card terminal (TPE All-in-One), plus inyad Collect: QR code and
  payment links sent on WhatsApp.
- Offline: "local-first", the till keeps selling and printing, syncs on return.
- Konnash: a free credit-book app, the "first step out of the notebook".
- Also: inyad Invoicing (quotes, invoices), eCommerce store, inyad Staff (time
  clock with face recognition, from 39 DH/month, or a 500 DH offline badge
  reader), a Compte Pro wallet.
- Android and Windows apps; installation team on site.
- **The scale player. Its weapon is "free software if you take our payments".**

**lacaisse.ma / macaisse.ma** (APPLITE SARL, Casablanca and Marrakech) · [lacaisse.ma](https://lacaisse.ma/)
- Price: 199 DH HT/month base, then modules: invoicing +100, stock +100 to 400,
  WhatsApp integration +99, self-order kiosk +199, QR table ordering +99. KDS,
  queue screen, QR menu and QR review: free. caissa.ma (a rival) totals a
  full set at roughly 600 to 800 DH/month.
- iPad first, also Android tablets. Sells hardware (printer, drawer, scale,
  kiosk).
- Channel Manager (delivery platforms into the till), white-label ordering site,
  franchise dashboard, HR module, and since 2025-26 **lacaissePay** (integrated
  payments; partnership with Lana Cash announced in 2025 to push amounts to the
  terminal).
- Claims 2 200 clients (Amorino, Jacadi, Sushi Club, Groupe Rahal).
- Support 7 days a week.

**Caisse Manager** (Caisse Manager SARL) · [caissemanager.com](https://caissemanager.com/)
- Price today on its own site: **Free, forever, on one counter**; Pro 260 MAD HT
  per counter per month (195 on the annual plan); Enterprise 350 MAD HT. The
  older 250 DH + 60 DH waiter app + 100 DH stock bundle (410 DH, per
  bellocommerce's July 2026 article) has been replaced.
- Product: POS ("works offline"), self-order kiosk, customer display, KDS with
  colour urgency, customer queuing screen, mobile POS with card payment at the
  table, back office with multi-store, web ordering and QR menu, attendance app.
- Integrations shown: CMI, **Glovo, Yassir, Kooul**, Odoo, Brehm, Glory (cash
  recyclers), iMin hardware. Wafasalaf financing.
- Claims 3 000+ businesses (per bellocommerce). Support by chat, e-mail and phone,
  7 days a week.
- **The restaurant/fast-food benchmark. Delivery orders arriving by themselves is
  the argument even its rivals concede.**

**BelloPOS** (BelloCommerce; invoices from BelloCloud LLC, USA) · [bellopos.app](https://bellopos.app/fr/pricing/)
- Windows (and Mac, Android tablet per its FAQ), 100 % offline, data stays on
  the merchant's PC. Lite free forever; Go 366 $ for life or 22 $/month; Pro 690 $
  for life or 38 $/month (shown as -50 %). The 9 000 / 40 000 DH figures on
  befast.ma and in its own July blog are older list prices.
- Pro: restaurant module, tables, KDS (web app), waiter web app, several tills on
  the shop LAN, services and repairs for 19 trades, Telegram / e-mail reports.
- Credit book with limits and statements (Go). Invoices numbered, **exported as PDF
  or e-invoice XML "ready for your provider"**. ICE and TVA on the ticket.
- 36 languages including Arabic RTL. **AI assistant "Ares"** on the till and on
  Telegram, understands French, Arabic, darija and English by text or voice, reads
  photos of supplier invoices to add products.
- Support: WhatsApp help with installation on paid plans. Says 300+ businesses.
- No delivery-app integration, no integrated card payment (it says so itself).

**Caissa** (Oasis Techno Cloud, Rabat) · [caissa.ma](https://caissa.ma/blog/macaisse-vs-caissa-comparatif-maroc)
- Odoo Community customised per client. Setup 8 000 MAD once, then 149 MAD/month
  pack, or 299 MAD/month hosted; 0 MAD/month self-hosted.
- Claims: "DGI 2026/2027 ready natively" (UBL/CII, e-signature, "xHub"), CMI,
  Glovo + Jumia + Careem + WhatsApp in one kitchen queue, custom development in a
  week, help with the **MOWAKABA** subsidy (Maroc PME, 70 to 90 % of a
  digitalisation project) while stating it is not an accredited partner.
- Two claims do not hold: Jumia closed Jumia Food in Morocco at the end of 2023
  ([TechCrunch](https://techcrunch.com/2023/12/14/jumia-discontinues-food-delivery-across-seven-markets-shifts-focus-to-expanding-physical-goods-business/)),
  and its e-invoicing dates and the "500 DH per invoice" penalty are not in any
  published text (see §3). It is fear-based selling, and it works.

**PosSwift** · [posswift.com/fr/comparatif-logiciel-caisse-maroc](https://posswift.com/fr/comparatif-logiciel-caisse-maroc)
- 199 MAD/month Basic, 449 MAD/month Pro, per till; 14-day Pro trial without a
  card; "founders" offer of 90 days free for the first 200 shops.
- Android 9+ tablets and Windows 10+. Offline up to two weeks, sales stay on the
  device (only the licence check goes to the server; backups manual on Basic).
- Arabic and French on screen and ticket. Credit book.
- **Free tools without sign-up**: credit book, VAT calculator, invoice and quote,
  barcode labels. A lead-generation play.
- Says openly it has no tables, no loyalty, no customer display, no iOS.

**Posio** (per PosSwift's comparison, useposio.com) · licence 1 290 DH per till
once, or 1 900 DH with a year of support; 490 or 990 DH/year support from year
two. Windows, offline after online activation. Not independently verified.

**Others found in the comparison pages**: QuickCom (199 / 299 / 399 DH HT/month,
iPad and Android, offline announced), POSMARKO (hardware + lifetime licence pack
from 5 199 DH, "100 % offline" with cloud sync), Système Maroc (250 / 329 /
750 DH/month), iGoodar (Basic free with 500 products and 10 sales a day,
online only; Pro 167 DH/month), **POS Mobile** ([posmobile.ma](https://posmobile.ma/),
restaurants, cafés, salons; touch till, kitchen tickets, remote dashboard; claims
600+ establishments; no public price, demo on request).

**Not found**: "Aura Caisse" and "TacticsWave" have no public website, store
listing or press mention that a search returns on 5 December 2026. Either they
sell only through resellers and Avito listings (many "logiciel à vie" packs at
2 000 to 5 900 DH sit there) or the names differ. Worth asking the sales team
whether they meet them in the field.

### Global players present in Morocco or used as the bar

- **Odoo POS**: module of the Odoo ERP, sold through integrators; invoicing and
  Moroccan localisation via modules; offline mode exists but needs configuration.
  Price depends on the Odoo plan and the integrator. Strong for shops already on
  Odoo, heavy for a café.
- **Loyverse**: free till on iOS and Android with essential stock and loyalty;
  paid add-ons (full history 5 €/store/month, employees 5 €/employee/month,
  advanced stock 25 €/store/month, per PosSwift). Sales recorded offline. Review
  complaint seen: "pay monthly or lose access to your own sales data".
- **Aronium**: Windows, offline; Lite free, Pro about 10 $/month (befast.ma). No
  local support.
- **Lightspeed**: present through a local partner (Gestion Marka); European
  pricing in euros; not built for ICE.
- **Toast, Square**: not sold in Morocco; used here as the global quality bar.
  What their users complain about is the useful part (§6).

---

## 3. DGI e-invoicing: what is true on 6 December 2026

- **The law**: CGI article 145-IX (finance law 2018) requires taxpayers subject to
  IS, IR on real/simplified net result, and VAT to use a billing system meeting
  technical criteria "set by the administration", with sector-by-sector
  application "by regulation". Auto-entrepreneurs and CPU are outside art. 145
  except §X.
- **What is published**: as of 4 November 2026, no format, platform, threshold
  or calendar on tax.gov.ma ([BILLX, 19 Nov 2026](https://billx.io/fr/blog/facturation-electronique-maroc-2026)).
- **What the press reports**: phased roll-out, B2G first in 2026 for about 1 655
  large companies above 200 M DH revenue, SMEs and mid-caps 2027-2028, very small
  businesses after 2028 with "simplified and subsidised" solutions
  ([Le360 quoting Challenge, 3 June 2026](https://fr.le360.ma/economie/facturation-electronique-le-detail-du-calendrier-de-mise-en-place_2EQSNG2DTVB6PGBBHQ6OCFT6CY/)).
- **What competitors sell**: Caissa claims fixed dates (1 Jan 2026, 1 Jul 2026,
  1 Jan 2027), UBL/CII, "xHub" and a 500 DH per-invoice fine. None of that is in a
  published text. BelloPOS exports "e-invoice XML for your provider".
- **What it means for Kiwi**: Kiwi's merchants (cafés, restaurants, boutiques,
  épiceries) are mostly in the last wave. The risk is not a 2027 deadline; it is
  losing a sale today to a rival who says "prêt DGI 2027" when Kiwi says nothing.
  Kiwi already has the hard part (gapless server-side series, ICE with checksum,
  IF, avoirs linked to the original, VAT by rate). What is missing is a
  structured export and a calm, sourced page that says exactly this. Kiwi's own
  spec (`docs/specs/FISCAL_COMPLIANCE_2026.md`) already notes that tamper-evident
  chaining of sales is not implemented; it becomes worth doing when the DGI
  publishes its criteria, not before.

---

## 4. Feature matrix

Legend: **Y** yes · **P** partial or paid add-on · **N** no · **?** not stated
publicly. Kiwi's column is from the repo on 5 December 2026 (files named in §5).
Correction, same day: the first draft read the credit-book rows from an older
checkout. `main` already had per-customer limits with manager approval,
payment schedules, an aged balance and WhatsApp reminders in the owner's
« Carnet de crédit » page; §5 and §9 now say so.

| Feature | Kiwi | BeCash | inyad | lacaisse | Caisse Mgr | BelloPOS | Caissa | PosSwift | Loyverse | Odoo POS |
|---|---|---|---|---|---|---|---|---|---|---|
| Entry price / month | 150 (99 yearly) | 149 TTC | 0 / 149 HT | 199 HT + modules | 0 / 260 HT | 0 / ~22 $ | 149 + 8 000 setup | 199 | 0 + add-ons | integrator |
| Free tier | N (15-day trial) | N (14 d) | Y | N | Y (1 counter) | Y | N | N (14 d) | Y | N |
| One-time licence | N | quote | Y (2 999) | N | N | Y | setup | N | N | N |
| Runs on | browser, iOS app, PWA | browser | Android, Windows | iPad, Android | tablet, PC | Windows, Mac | browser | Android, Windows | iOS, Android | browser |
| Sells offline | Y (outbox) | N (web) | Y | ? | Y | Y | ? | Y (2 weeks) | Y | P |
| ICE / IF on ticket and invoice | Y (checksum) | Y | Y | ? | ? | Y | Y | ? | N | P (module) |
| TVA by rate in Z | Y | Y | ? | ? | ? | Y | Y | ? | N | Y |
| Invoices, quotes, credit notes | Y | ? | Y (Invoicing) | P (+100) | ? | Y | Y | free tool | N | Y |
| Structured e-invoice export (XML) | N | N | ? | N | ? | Y | claimed | N | N | P |
| Credit book (kridi) | Y | Y | Y (Konnash free) | ? | ? | Y | ? | Y | N | P |
| Credit reminders on WhatsApp | Y (wa.me) | Y | Y (links) | P (+99) | ? | N | Y | ? | N | N |
| Credit limit per customer | Y | Y | ? | ? | ? | Y | ? | ? | N | P |
| Cheques with due dates and alerts | N | Y | ? | ? | ? | N | ? | ? | N | P |
| Card terminal integrated | N (external TPE) | N | Y (own TPE) | Y (lacaissePay) | Y (CMI) | N | Y (CMI) | N | P | P |
| Payment links / QR to pay | P (demo) | N | Y | Y | ? | N | ? | N | N | P |
| Glovo / Yassir orders into the till | P (webhook key, no partner deal) | N | ? | Y (channel mgr) | Y | N | claimed | N | N | P |
| Shopify / e-commerce sync | Y (Shopify) | API (paid) | Y (own store) | Y (ordering site) | Y (web ordering) | N | Y | N | N | Y |
| Floor plan, tables | Y | Y | Y | Y | Y | Y (Pro) | Y | N | N | Y |
| Kitchen display | Y | Y | Y | Y (free) | Y | Y (Pro) | Y | N | P (paid app) | Y |
| Waiter app | Y | ? | Y | ? | Y | Y (Pro) | ? | N | Y | Y |
| Self-order kiosk / QR table ordering | P (QR ordering) | N | ? | Y (+199 / +99) | Y | N | ? | N | N | Y |
| Queue / customer display | N | N | ? | Y | Y | Y | ? | N | Y | Y |
| Loyalty | Y (Loyalty+) | Y | Y | ? | ? | P | Y | N | Y | Y |
| Multi-store dashboard | Y (Ultra) | N | Y | Y | Y | N | Y | Enterprise | P | Y |
| Staff: time clock, schedule, payroll | Y (Pro) | roles | Y (+39/month) | Y (RH) | Y (attendance) | P (salaries) | ? | N | P (paid) | Y |
| Pharmacy AMO / CNOPS, expiry | Y | Y | ? | N | N | N | ? | N | N | P |
| Weight sales / scale | P (weight entry) | Y | ? | Y (scale sold) | ? | ? | ? | ? | ? | Y |
| Arabic RTL interface | Y | ? | Y | ? | ? | Y | Y | Y | Y | Y |
| Darija in product (voice / AI) | Y (voice agent) | N | N | N | N | Y (Ares) | N | N | N | N |
| Support in darija on WhatsApp | Pro only on landing | Y | Y | ? | ? | Y (paid) | Y | Y | N | integrator |
| AI assistant | Y (Kiwi IQ) | N | N | N | "AI" in hero | Y (Ares, Telegram) | N | N | N | N |
| Hotel, pressing, spa, gym trades | Y | N | P (beauty) | P (gym) | N | P (services) | Y (pharmacy, salon) | N | N | P |

Restaurants mostly compare Kiwi to Caisse Manager, lacaisse.ma and inyad; small
shops compare it to BeCash, inyad, PosSwift and BelloPOS Lite.

---

## 5. What Kiwi ships today, with the file that proves it

| Claim | Where |
|---|---|
| Offline sales: durable, tenant-scoped command outbox in IndexedDB, idempotent retries | `assets/offline-db.js` |
| Invoices, quotes and credit notes; numbers given only at issue; gapless series and totals recomputed server-side; VAT 20/14/10/7/0 with exemption mention; payment terms | `assets/invoicing.js`, `functions/api/_invoice-series.js` |
| ICE validated (15 digits and check on the last two); warns when the seller's ICE is missing | `assets/invoicing.js`, `functions/api/_ice.js` |
| VAT by rate for the business day, integer centimes, never guessed | `functions/api/_rules-day-vat.js` |
| Accountant access to the books | `functions/api/comptable/` |
| Credit book: per-customer limit with a manager code past it (épicerie, boutique, maison tills), "paiera le…" promises, payment schedules settled in date order, aged balance, WhatsApp reminders and a WhatsApp statement per customer | `assets/credit-book/till-credit.js`, `assets/credit-book/statement.js`, `assets/pages-pro/credit-book.js`, `functions/api/_credit-accounts.js` |
| WhatsApp outreach tab on the till (consented offers, shared sent log) | `assets/caisse-app.js`, `functions/api/store.js` (outreach log) |
| Cheque accepted as a tender and counted correctly in the split | `assets/pos-sale.js` |
| Delivery receivables: courier pays later, collected in part or in full, written off by the owner | `functions/api/receivables.js` |
| Channel key: any system can POST an order that becomes a printable ticket; Glovo itself needs a Delivery Hero agreement | `assets/channel-link.js`, `functions/api/channel/` |
| Shopify sync | `functions/api/channel/shopify/`, `docs/ops/SHOPIFY_SYNC.md` |
| Ozon Express courier integration (in progress, not yet committed on main) | `assets/pos-boutique/ozon.js`, `functions/api/ozon/` |
| External card terminal flow ("pay on your terminal, then confirm") | `assets/caisse/payment.js` |
| Printing from iPads and tablets through the counter's bridge (cloud relay), plus Web Bluetooth, WebUSB, Android bridge APK | `functions/api/print/`, `assets/printer-bridge.js`, `bridge/android/` |
| 20+ trade tills: boulangerie, boutique, coiffure, épicerie, fast-food, fleuriste, food truck, gym, hôtel, librairie, maison, pharmacie, pizzeria, spa, traiteur, pressing… | `assets/pos-*.js` |
| Pharmacy: AMO / CNOPS, expiry | `assets/pos-pharmacie.js` |
| Floor plan, waiter app, kitchen display, OrderPro, QR ordering | `kiwi-serveur.html`, `assets/caisse-kitchen.js`, `assets/order-qr.js` |
| Staff: roles, time clock, schedule, payroll; staff codes verified server-side only | `assets/team.js`, `functions/auth/_lib.js` |
| Owner approvals on the phone for cash-outs and cancels (shipped for Browse, 25 Nov 2026) | native app and `functions/api/` |
| Z reconciliation that never blocks a close | `assets/z-reconciliation.js` |
| iOS app "Kiwi Pro" on the App Store (approved 13 Nov 2026); Android build exists, Play Store needs a closed test of 12 testers for 14 days | `app/`, `docs/ops/APP_STORE_PARTNER_BRIEF.md` |
| FR / EN / AR with real RTL; landing in 7 languages; darija voice assistant | `assets/i18n.js`, `assets/agent-voice.js`, `content/landing-pricing.json` |
| No commission on sales | landing pricing title |

---

## 6. What users complain about (the openings)

**Moroccan market, as the rivals' own comparison pages frame it**
- "Débranchez le câble internet et essayez de vendre": bellocommerce calls it the
  one test that splits the market in two. Every vendor now claims offline; the
  vendors who can prove it on a video win the argument.
- Modular pricing that grows: lacaisse.ma's 199 DH becomes 600 to 800 DH with the
  modules a restaurant needs (per caissa.ma). Buyers are told to "add up five
  years, not one month".
- Ask for an export of your own data before paying (bellocommerce). Data
  lock-in is a fear rivals plant on purpose.
- Arabic printing on thermal printers "is not a given; check it in one minute".
- "Who answers on Saturday at 20:00, and in which language?"
- Split bill, table transfer and cancelling a dish already sent to the kitchen
  are named as "the worst-made functions on the market".

**Global bar (Toast, Square, Loyverse)**
- Toast: support "two hours minimum each time you call", overseas contractors,
  long contracts that are hard to leave, a menu deleted by the vendor's own menu
  manager ([r/ToastPOS](https://www.reddit.com/r/ToastPOS/comments/1irkwhy/thinking_about_switching_to_toast/),
  [r/restaurantowners](https://www.reddit.com/r/restaurantowners/comments/1aga0we/thoughts_on_toast_pos/)).
- Square: funds held 90 to 120 days and accounts closed without explanation
  (Trustpilot, ConsumerAffairs); offline card payments switched on by default in
  April 2026, with the seller carrying declines (Square community forum). Owners
  told the San Francisco Chronicle that offline modes "don't always work".
- r/smallbusiness advice that recurs: do not pick a POS that locks you into its
  card processor. This is exactly inyad Pay's model.
- Loyverse: a merchant forced to pay monthly to see sales already stored on the
  vendor's servers.

**Takeaway**: reliability you can demonstrate, a human who answers in darija,
no lock-in on payments or data, and a price that does not grow behind your back.
Kiwi can claim all four honestly.

---

## 7. Gaps, ranked

Score = **merchants who would care** (1 to 5) × **how often competitors lead
with it** (1 to 5) ÷ **effort** (1 trivial to 5 large or needs a partner).
Messaging items are scored like builds because they compete for the same
weekend.

| Rank | Gap | Care | Lead | Effort | Score | Kind |
|---|---|---|---|---|---|---|
| 1 | Darija WhatsApp support said on every plan, not only Pro | 5 | 5 | 1 | 25.0 | message + ops |
| 2 | Total cost over 2 and 5 years vs modular and commission-based rivals, "tout inclus, pas de module" | 4 | 4 | 1 | 16.0 | landing section |
| 3 | Offline proven: an "unplug test" demo video, a page, and a check that every trade till sells and prints offline | 5 | 5 | 2 | 12.5 | message + verify |
| 4 | Credit book as a headline: per-customer limit, statement sent on WhatsApp, reminder list "who owes since when" on every till, not only épicerie | 5 | 5 | 2 | 12.5 | small build |
| 5 | Android app on the Play Store; documented Windows install (PWA + kiosk) | 4 | 4 | 2 | 8.0 | ship + docs |
| 6 | Delivery orders without retyping: Glovo / Yassir / Kooul quick entry with the platform's commission, then the real integration when an agreement exists | 4 | 4 | 2 (quick entry) · 5 (API) | 8.0 · 3.2 | build, then partner |
| 7 | Cheques: register a cheque (bank, number, due date), "chèques à encaisser" list, alert the day before, mark cashed or bounced | 4 | 3 | 2 | 6.0 | build |
| 8 | Free lead tools without sign-up (credit book, VAT calculator, ICE checker, invoice) like PosSwift and Konnash | 4 | 3 | 2 | 6.0 | build (marketing) |
| 9 | MOWAKABA-compatible quote and a page explaining the subsidy (verify the programme's current rules first) | 3 | 2 | 1 | 6.0 | sales doc |
| 10 | Queue screen ("en préparation / prêt") and customer-facing display | 3 | 3 | 2 | 4.5 | build |
| 11 | Data export of everything (products, customers, sales, invoices) in one click, said on the landing | 3 | 3 | 2 | 4.5 | build + message |
| 12 | "Prêt pour la facture électronique" page + structured invoice export (UBL 2.1 XML per invoice and per period) | 3 | 4 | 3 | 4.0 | build + page |
| 13 | Daily report pushed to the owner's WhatsApp or Telegram at closing | 4 | 2 | 2 | 4.0 | build |
| 14 | Integrated card payments (own TPE or pushed amount to a partner terminal, payment links) | 4 | 4 | 5 | 3.2 | partner, Phase 2 (not without the owner's go, CLAUDE.md §7) |
| 15 | Tamper-evident chaining of sales and Z | 2 | 1 | 3 | 0.7 | wait for DGI criteria |
| 16 | Free single-counter tier to answer inyad, Caisse Manager, BelloPOS Lite | 5 | 4 | 1 (build) | n/a | owner's pricing decision, not a build |

Notes on the ranking:
- Items 1 to 4 score highest because the product already exists; the market
  simply cannot see it. They are the cheapest wins in this document.
- Item 6: the quick-entry form is the honest first step. `assets/channel-link.js`
  already explains why Glovo cannot be "connected" without Delivery Hero's
  agreement; Caisse Manager and lacaisse.ma show that agreements are obtainable
  in Morocco, so the owner should open that conversation in parallel.
- Item 16 is listed so it is not forgotten: "free" is the loudest price signal in
  this market. The landing's "pas une commission" line is the counter, and it
  works only next to a number (item 2).

---

## 8. What Kiwi does better and should say louder on the landing

1. **One subscription, no commission, no modules.** inyad's free software is paid
   for with 1.68 % of every card sale; lacaisse.ma's 199 DH grows by module.
   Kiwi's plans include the restaurant stack (floor plan, waiter app, KDS,
   OrderPro, booking link, recipes, payroll) in Pro at 399 DH. Show the 2-year
   and 5-year cost next to the plan cards.
2. **Darija and Arabic for real.** A real Arabic RTL interface, a voice assistant
   that understands darija, onboarding in darija. Only BelloPOS matches the AI
   part, and it lives on a single Windows PC.
3. **Offline that is engineered, not promised.** A durable outbox with idempotent
   retries, a close that never blocks, a Z that reconciles. Film the unplug test.
4. **Compliance done properly, without fear-selling.** ICE checked digit by digit,
   gapless invoice numbers assigned only at issue on the server, avoirs tied to
   the original, VAT by rate in the Z, an accountant portal. Say what is in force
   and what the DGI has not published yet; that honesty is itself a contrast with
   rivals quoting fines that exist in no text.
5. **Every trade, one account.** 20+ trade tills including hotel, pressing,
   pharmacy (AMO / CNOPS), gym, spa, florist, bookshop, caterer: BeCash claims
   17 trades; nobody else in this list runs a hotel or a pressing.
6. **Printing that works from an iPad.** The cloud print relay and the Android
   bridge solve the problem rivals tell merchants to "test before signing".
7. **The owner in their pocket.** Approvals for cash-outs and cancels on the
   owner's phone, staff codes never leave the server, a native iOS app on the App
   Store.
8. **15 days of trial**, longer than BeCash, PosSwift and Caisse Manager (14) and
   inyad (7).

Where to put it: the hero and the plan cards already carry the right words;
what is missing is proof. A short "Testez-nous comme vos clients le feront" band
(unplug, print in Arabic, split a bill, cancel a dish sent to the kitchen, export
your data) turns the rivals' own checklist into Kiwi's demo script.

---

## 9. The five builds to do first

**1. Credit book everywhere, as the headline of Basic** (gap 4, with gaps 1 to 3 on the landing)
- One credit-book screen shared by every retail till (épicerie, boutique, maison,
  boulangerie, librairie): balance per customer, "depuis quand", limit, partial
  payments.
- "Relevé" sent on WhatsApp through `wa.me` (statement as text or a PDF link),
  using the existing reminder pattern in `assets/pos-epicerie.js`; never claims a
  message was sent (same rule as `assets/invoicing.js`).
- Done when: a boutique till and an épicerie till show the same balances for the
  same customer, a statement opens in WhatsApp with the right total, and the
  landing's Basic card leads with it.
- Status, 5 December 2026: the limit now guards the boutique's « Compte client »
  as it already did on the épicerie and the maison; the owner's customer card
  sends a WhatsApp statement (recent purchases and payments, the server's
  balance in bold, the next due date; French, Arabic or darija); the Basic card
  leads with the credit book in all seven languages. Not done: one shared
  screen inside every till (the boulangerie and librairie tills have no credit
  book, and the three that do keep their own screens).

**2. Cheques à encaisser** (gap 7)
- When the tender is a cheque: optional bank, number, drawer, due date
  (post-dated cheques are common in B2B and in épiceries with suppliers).
- A list on the dashboard and the till: due today, due this week, bounced;
  mark cashed (with the cash-in date) or bounced (re-opens the customer's
  balance in the credit book).
- Alert the day before through the existing toast and daily-report channels.
- Server-side in D1 (a migration, per CLAUDE.md §3), integer centimes,
  tenant-scoped. Done when: a post-dated cheque taken on Monday appears in "à
  encaisser" for its date, bounces back into the customer's credit, and the Z
  counts it as a cheque, not cash.

**3. Delivery orders without retyping** (gap 6, first step)
- A "Commande Glovo / Yassir / Kooul" entry on the restaurant and fast-food tills:
  pick the platform, enter the platform's order number, the items go to the
  kitchen like any order, the sale is tagged by platform with its commission rate
  (configurable), and the platform's payout becomes a receivable using the
  existing `functions/api/receivables.js` flow.
- Report: revenue and commission by platform per day and month.
- In parallel, the owner contacts Glovo (Delivery Hero POS partner programme) and
  Yassir for API access; the channel key in `assets/channel-link.js` is the
  landing point once a partner calls it.
- Done when: a Glovo order entered at 20:30 prints in the kitchen, shows in the
  day report under Glovo with its commission, and the weekly payout clears it.

**4. Play Store + Windows install** (gap 5)
- Run the Play closed test (12 testers, 14 days) now so the production listing is
  live in January; same listing as the App Store one (`docs/ops/APP_STORE.md` §7).
- A one-page "Installer Kiwi sur un PC Windows" guide: install the PWA from Edge
  or Chrome, kiosk mode from `docs/ops/KIOSK.md`, the printer bridge.
- Done when: "Kiwi Pro" installs from Google Play on an Android tablet and a
  Windows PC boots straight into the till.

**5. Structured invoice export + an honest e-invoicing page** (gap 12)
- Export each issued invoice and credit note, and a whole period, as UBL 2.1 XML
  alongside the PDF, built from the server's issued document (seller and buyer
  ICE / IF, lines, VAT by rate, references between avoir and invoice).
- A help page (FR, AR, EN): what CGI art. 145 requires today, what the DGI has
  not published yet, what Kiwi already does, and that Kiwi will follow the
  official format when it exists. No dates or fines that are not in a text.
- Done when: an issued invoice downloads as XML that validates against the UBL
  2.1 schema, and the page cites its sources.
- Status, 5 December 2026: done. Per document and per period (zip) from the
  invoicing screen, validated with xmllint against the OASIS UBL 2.1 schemas;
  the note « Facture électronique : où en est le Maroc ? » cites the CGI 2026 and the
  DGI pages (`assets/invoicing/ubl.mjs`, `functions/api/invoices/_ubl-export.js`).

Kept out of the five on purpose: integrated card payments (Phase 2, owner's
call), a free tier (pricing decision), the queue display (useful, smaller
audience), and the landing work in §8, which is copy rather than build and
should simply ship alongside build 1.

---

## 10. Sources

Vendor pages: [BeCash](https://becash.befast.ma/) · [inyad](https://www.inyad.com/fr-ma) · [inyad tarifs](https://www.inyad.com/fr-ma/tarifs) · [lacaisse.ma](https://lacaisse.ma/) · [Caisse Manager](https://caissemanager.com/) · [BelloPOS tarifs](https://bellopos.app/fr/pricing/) · [POS Mobile](https://posmobile.ma/)

Comparison pages written by competitors: [befast.ma comparatif](https://befast.ma/comparatif-logiciel-caisse-maroc) (BEFAST, BeCash) · [PosSwift comparatif](https://posswift.com/fr/comparatif-logiciel-caisse-maroc) · [BelloCommerce on Caisse Manager](https://blog.bellocommerce.com/caisse-manager-restaurant/) · [BelloCommerce on lacaisse.ma](https://blog.bellocommerce.com/lacaisse-ma-prix-avis/) · [Caissa vs MaCaisse](https://caissa.ma/blog/macaisse-vs-caissa-comparatif-maroc) · [FactureGo, 7 logiciels de caisse](https://blog.facturego.ma/meilleurs-logiciels-de-caisse/)

E-invoicing: [BILLX, Nov 2026](https://billx.io/fr/blog/facturation-electronique-maroc-2026) · [Le360 / Challenge, June 2026](https://fr.le360.ma/economie/facturation-electronique-le-detail-du-calendrier-de-mise-en-place_2EQSNG2DTVB6PGBBHQ6OCFT6CY/)

Delivery market: [TechCrunch, Jumia ends food delivery, Dec 2023](https://techcrunch.com/2023/12/14/jumia-discontinues-food-delivery-across-seven-markets-shifts-focus-to-expanding-physical-goods-business/)

User complaints: [r/ToastPOS, switching](https://www.reddit.com/r/ToastPOS/comments/1irkwhy/thinking_about_switching_to_toast/) · [r/ToastPOS, contract](https://www.reddit.com/r/ToastPOS/comments/1au48he/need_help_getting_out_of_contract/) · [r/ToastPOS, support](https://www.reddit.com/r/ToastPOS/comments/1snpj6r/do_you_want_to_know_why_toast_support_is_so_bad/) · [r/restaurantowners, Toast](https://www.reddit.com/r/restaurantowners/comments/1aga0we/thoughts_on_toast_pos/) · [r/smallbusiness, café POS](https://www.reddit.com/r/smallbusiness/comments/1msr550/best_cafe_pos_system/) · [Square on Trustpilot](https://www.trustpilot.com/review/squareup.com%2Fus) · [Square on ConsumerAffairs](https://www.consumeraffairs.com/business/square.html) · [Square offline payments forum](https://community.squareup.com/t5/Feedback-Discussions/Offline-Payments-Enable-or-Opt-Out/m-p/838045) · [Loyverse on Software Advice](https://www.softwareadvice.com/retail/loyverse-profile/reviews/)

Not covered: YouTube demos and Facebook / Instagram pages were not reviewed one by
one, and no Play Store reviews were pulled per app; a follow-up pass on the
inyad and Caisse Manager store reviews would sharpen §6.
