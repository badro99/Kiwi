# Kiwi vs the world · US, Europe, MENA and Asia

> Internal document. Not for the landing or any external material (CLAUDE.md §7).

Written 6 December 2026, after the Moroccan scan
(`2026-12-06-morocco-competitor-gaps.md`). Same question, wider net: who sets
the bar for small-merchant POS software in each region, what they ship that
Kiwi does not, and what Kiwi ships that they do not. Kiwi's side is from the
repo on 6 December 2026. Competitor facts come from their own pages, press
releases and reviews, listed in §8; where sources disagreed, the doc says so.

Owner rules that shape the build list: zero-cost features only (no paid APIs,
no paid AI tokens, Workers AI `@cf/` models only), and Kiwi Pay / banking stays
Phase 2.

---

## 1. The short version

- **Nobody in the world sells one product across 20+ trades.** Toast is
  restaurants, Shopify and Lightspeed Retail are shops, Foodics is food,
  Rewaa is retail, OkCredit is only a credit book. Kiwi's breadth (épicerie,
  boutique, pharmacy, hotel, pressing, gym, restaurant, bakery…) in one
  account is rare at any price. Square comes closest and still splits it
  into separate apps.
- **Kiwi's credit book is better than the global specialists' in one way and
  behind in one.** Better: it lives inside the till, with a per-customer limit
  and a manager code, payment schedules, and now a WhatsApp statement in four
  languages from the owner's page and the épicerie till. Square, Toast,
  Shopify and Lightspeed have no credit book at all. Behind: India's OkCredit
  and Khatabook send reminders automatically and put a pay link in them (UPI).
  Kiwi's reminders are one tap but manual, and Morocco has no UPI equivalent
  to link to yet.
- **The world's leaders all moved to AI that acts, with confirmation.**
  ToastIQ edits menus, shifts and kitchen routing after the owner confirms;
  Square's Managerbot flags problems and runs tasks; Lightspeed AI answers in
  plain language inside the POS; Toss gives its AI analysis away free to
  Korean cafés. Kiwi is already in this race: Kiwi IQ, the darija voice
  agent and the Action Center (`assets/agent-action-center.js`: every action
  waits for a decision, keeps its history, and the reversible ones can be
  undone). That matches ToastIQ on design; the gap is in how many actions
  it covers and in proactive alerts.
- **Two hardware-free features everyone else has and Kiwi lacks:** a
  customer-facing display at the till (Shopify, Loyverse, Odoo, Square) and a
  self-order kiosk mode on a tablet (Square, Toast, Odoo, Eats365, Toss POS,
  Lightspeed). Kiwi has QR ordering (`kiwi-order.html`) and an order-ready TV
  (`order-tv.html`), so both are short builds on what exists.
- **Payments are where the leaders make their money, and where Kiwi is
  absent by design.** Square, Toast, Clover, SumUp, Zettle, Foodics Pay
  (licensed by the Saudi central bank), Toss and Majoo Pay all bundle card or
  QR acceptance. Kiwi drives an external terminal. That stays a Phase 2
  decision; it is also why Kiwi can honestly say "no commission on sales",
  which none of the payment-led products can.
- **E-invoicing is becoming national law everywhere, one country at a time.**
  Saudi Arabia (ZATCA phase 2), Malaysia (LHDN), Egypt (ETA e-receipts),
  France (reception of e-invoices from 1 September 2026), UAE (Peppol
  PINT AE, mandatory from January 2027), Spain (Verifactu, pushed to October
  2028), Germany (TSE rules amended January 2026). The products that win
  locally ship the national connector. Kiwi's new UBL 2.1 export is the right
  base: ZATCA and PINT AE are both UBL-based.
- **Free tiers are normal abroad.** Loyverse, AirREGI (Japan), Square, SumUp,
  Clover's payment-only plan and Toss's app are free at the entry level; they
  earn on payments or add-ons. Kiwi has a 15-day trial and no free tier. That
  is a pricing decision for the owner, not a build; §6 lays out the trade.

---

## 2. Region by region

### United States

| Product | Price (software) | What stands out in 2026 |
|---|---|---|
| **Square** | Free plan; Plus $49 and Premium $149 per location a month | Square AI (2025) grew into Managerbot (2026): flags operational issues, carries out supported tasks, reads local weather, events, news and reviews, pins charts to the dashboard, answers by voice on mobile. Phone voice ordering (beta). Square Kiosk (14 Oct 2026): 21.5-inch screen with voice AI ordering, $1,999 plus $99 a month per device. |
| **Toast** | $0 starter or $69 a month, plus 2.49% + $0.15 per card payment; a software rate rise from 20 March 2026 | ToastIQ (May 2025): menu upsells, shift summaries, AI marketing assistant; since October 2025 a conversational assistant that edits menus, shifts and KDS routing after the owner confirms. Retail capabilities added to ToastIQ in early 2026. |
| **Shopify POS** | POS Pro add-on per location | Winter '26: POS Hub (wired peripherals to an iPad, with its own processor), subscriptions sold at the register, quick stock count by scanning, transfer receiving at the register, per-location pricing (Markets for retail), QR payments with local wallets, one editor for receipts, customer display and lock screen. |
| **Clover** | $0 to $129.85 a month by plan, proprietary hardware ($749 to $1,899) | Hardware polish and an app marketplace; contracts and termination fees are the usual complaint. |
| **Lightspeed** | quote | Lightspeed AI (January 2026, NRF): conversational assistant in Retail and Restaurant; product photo clean-up and background removal; AI menu import; November 2026 floor plan refresh. |

What the US says about where POS is going: **the POS is becoming an agent**
(answers, then proposes, then acts with a confirm), **voice at the counter**,
and **hardware that does not drop Bluetooth at rush hour**.

### Europe

| Product | Price | What stands out |
|---|---|---|
| **SumUp** | Free POS; POS Plus £39; POS Pro £49 a month (UK) | Pay-as-you-go card rates 1.39% to 1.9% by country, no contract. In France it added reception of structured e-invoices (Factur-X, UBL 2.1, CII) through a partner platform, announced 17 September 2026. |
| **Zettle (PayPal)** | no monthly fee, 1.75% per card payment (UK) | Simple card reader plus light POS. |
| **Lightspeed EU, ready2order, orderbird, L'Addition, Zelty, Revo** | €40 to €120+ a month typical | Their edge is **fiscal certification**: TSE in Germany, NF525 in France, Verifactu in Spain. Without it a POS cannot legally be sold there. |

Rules that decide who can sell a POS in Europe (none apply to Morocco today,
all apply the day Kiwi crosses the strait):

- **France:** every VAT-registered business must be able to **receive**
  e-invoices from 1 September 2026, through an approved platform; small firms
  **issue** from 1 September 2027. NF525 till certification is a separate,
  older duty.
- **Spain:** Verifactu billing systems are now due by 6 October 2028
  (the deadline was pushed back).
- **Germany:** the second amendment of the KassenSichV was published on
  19 January 2026; sources disagree on whether it applies from February 2026
  or January 2027. A TSE (signing module) is mandatory for any till.

### MENA

| Product | Market | What stands out |
|---|---|---|
| **Foodics** | Saudi Arabia, Gulf, Egypt | Restaurant POS with its own payments (Foodics Pay, licensed by the Saudi central bank), ZATCA-compatible receipts included, a new loyalty product, and Foodics Black for full-service dine-in. Prices only through sales. |
| **Rewaa** | Saudi Arabia | Retail POS with a free ZATCA phase 2 connection, offline selling that stays compliant, multi-branch inventory. |
| **Odoo 19 POS** | everywhere, through integrators | Self-ordering from the customer's phone or a kiosk, paid at the screen or at the counter; Saudi ZATCA modules. |
| **Loyverse** | global, strong in MENA and Morocco | Free core (POS, 31 days of analytics, kitchen display, loyalty, multi-store); add-ons at about $5 a month (history, staff) and $25 (advanced inventory). |

Rules shaping the region: Saudi ZATCA phase 2 (live, rolling by waves),
Egypt's ETA e-receipt for B2C sales (expanded from 15 September 2025; each
receipt carries the POS serial and branch), UAE e-invoicing on Peppol PINT AE
(voluntary pilot from 1 July 2026, mandatory from 1 January 2027 for large
firms, July 2027 for smaller ones).

### Asia

| Product | Market | What stands out |
|---|---|---|
| **Toss Place** | Korea | POS app free; 500,000+ merchants with its terminal (September 2025); "Toss POS AI" sales analysis free for cafés and restaurants (launched 30 November); terminal given free in a telecom bundle with SK Broadband (June 2026). Outages at lunch and dinner in June 2026 show the cost of a cloud-only till. |
| **AirREGI (Recruit)** | Japan | Core register free on iPad/iPhone, no setup or monthly fee; links to cloud accounting; ranked the most-chosen POS app in a January 2026 survey the vendor paid for. |
| **StoreHub** | Malaysia, SEA | From about RM102 a month; first POS fully integrated with Malaysia's LHDN e-invoicing. |
| **Eats365, Qashier, iChef** | Hong Kong, Singapore, Taiwan | Kiosk and QR self-ordering as a standard module, AI upsell in the ordering flow (vendor claim). |
| **Moka (GoTo), Majoo** | Indonesia | QRIS at the counter; GoFood orders inside the POS (Moka); Majoo Pay with e-wallets, QRIS and paylater, 0.7% fee from 1 October 2026. Majoo from about IDR 149,000 a month. |
| **Petpooja** | India | Restaurant POS with Zomato and Swiggy orders on one screen, AI upselling (vendor claim), about ₹3,000 to ₹12,000 a month (unofficial). |
| **OkCredit, Khatabook** | India | The world's biggest credit-book apps: automatic SMS reminder on every balance, one-tap WhatsApp reminder with a UPI pay link, 11 languages; tens of millions of users by their own count. |

What Asia shows: **free software paid for by payments or bundles**,
**national QR payment rails inside the POS**, and **the credit book as a mass
product** (India).

---

## 3. Feature matrix, world leaders

Legend: **Y** yes · **P** partial or paid add-on · **N** no · **?** not public.

| Feature | Kiwi | Square | Toast | Shopify POS | Lightspeed | SumUp | Foodics | Loyverse | Toss | OkCredit |
|---|---|---|---|---|---|---|---|---|---|---|
| Free tier | N | Y | Y | N | N | Y | N | Y | Y (app) | Y |
| Integrated card / QR payments | N (external TPE) | Y | Y | Y | Y | Y | Y | P | Y | P (UPI link) |
| No share of sales | Y | N | N | N | N | N | N | Y | N | Y |
| Many trades in one product | Y (20+) | P (separate apps) | N | N | N (two products) | P | N | P | P | N |
| Offline selling | Y | Y | Y | Y | Y | ? | Y | Y | ? | Y |
| Credit book in the till, with limit | Y | N | N | N | N | N | N | N | N | Y (separate app) |
| Credit statement / reminder on WhatsApp | Y (manual, 4 languages) | N | N | N | N | N | N | N | N | Y (automatic, pay link) |
| AI assistant on the business data | Y (Kiwi IQ, darija voice) | Y | Y | P (Sidekick) | Y | N | ? | N | Y (free) | N |
| AI actions with confirm and undo | Y (Action Center) | Y (Managerbot) | Y (ToastIQ) | ? | N | N | ? | N | N | N |
| Voice ordering | N | Y (kiosk, phone beta) | P | N | N | N | N | N | N | N |
| Self-order kiosk on a tablet | P (QR ordering only) | Y | Y | N | Y | N | Y | N | Y | N |
| Customer-facing display at the till | N | Y | Y | Y | Y | P | Y | Y | ? | N |
| Order-ready screen | Y (`order-tv.html`) | Y | Y | N | Y | N | Y | N | ? | N |
| Kitchen display | Y | Y | Y | N | Y | P | Y | Y | ? | N |
| Floor plan, waiter app | Y | Y | Y | N | Y | P | Y | P | ? | N |
| Subscriptions sold at the register | P (gym memberships) | Y | N | Y | N | N | N | N | N | N |
| Delivery-app orders in the till | P (webhook, no partner deal) | Y | Y | N | Y | N | Y | N | ? | N |
| Structured e-invoice export | Y (UBL 2.1, new) | N | N | N | P | P (reception, FR) | Y (ZATCA) | N | ? | N |
| National e-invoicing connector | N (DGI has none yet) | n/a | n/a | P | Y (EU fiscal) | Y (FR, DE) | Y (ZATCA) | N | Y | P (GST bills) |
| Arabic RTL interface | Y | N | N | P | N | N | Y | Y | N | N |
| Pharmacy, hotel, pressing, gym tills | Y | P | N | N | N | N | N | N | N | N |
| Staff schedule, time clock, payroll | Y | Y (paid) | Y | P | Y | N | Y | P (paid) | ? | N |
| Owner approves cash-outs on the phone | Y (Browse) | ? | ? | N | ? | N | ? | N | ? | N |

---

## 4. Where Kiwi already leads, worldwide

1. **One account, every trade.** No leader covers épicerie, boutique,
   pharmacy, hotel, pressing, gym and restaurant in one product with one
   dashboard. Square needs separate apps; Toast and Foodics are food only.
2. **The credit book inside the till.** Global POS leaders have none; the
   credit-book specialists have no till. Kiwi has both, with a limit, a
   manager code past it, payment schedules and a statement in French, darija,
   Arabic and English.
3. **No commission on sales.** True of Kiwi, Loyverse and OkCredit only.
   Every payment-led product in the table takes a share of each card sale.
4. **Arabic and darija as first-class languages,** including a voice agent.
   Only Foodics and Loyverse in the table have real Arabic, and neither has
   a darija voice.
5. **AI that acts, with a review queue and undo.** The Action Center is the
   same idea ToastIQ and Square's Managerbot shipped in 2025 and 2026, and
   Kiwi has it on the zero-cost Workers AI models.
6. **Price.** Kiwi Pro at 349 to 399 MAD a month carries floor plan, kitchen,
   waiter app, staff and payroll; Square Plus alone is $49 a location before
   card fees, and Toast's paid plan $69 plus 2.49% of card sales.

Say these louder on the landing and in sales calls: "one Kiwi for every
trade", "the credit book inside the till", "0% of your sales".

---

## 5. Gaps, ranked (zero-cost builds first)

| # | Gap | Who has it | Why it matters | Cost |
|---|---|---|---|---|
| 1 | **Customer-facing display**: basket, total, loyalty points and a thank-you, on a second screen or an old tablet paired to the till | Square, Toast, Shopify, Lightspeed, Loyverse (free), Odoo | Customers watch the scan at every counter in the world; shows prices are honest, cuts disputes at the épicerie and the boutique, and is the natural place for a loyalty or WhatsApp opt-in QR | zero: pairing and live channel already exist |
| 2 | **Self-order kiosk mode** on a tablet: QR ordering (`kiwi-order.html`) full screen, locked, idle reset, pay at the counter | Square, Toast, Odoo, Eats365, Toss, Lightspeed | Fast-food and cafés are Kiwi Pro's growth; a kiosk costs the merchant a tablet, not a $1,999 machine | zero |
| 3 | **Credit book, the next step**: a "to send today" list (balances past due, statement not sent this month), the statement from the boutique and maison tills too, and a pay-by-transfer line (RIB) in the statement | OkCredit, Khatabook (automatic, with UPI link) | Keeps Kiwi ahead on its signature feature; automatic sending needs the paid WhatsApp Business API, so stay with one-tap wa.me | zero |
| 4 | **Proactive AI alerts** in the Action Center: "3 items will run out before Friday", "Saturday dinner is short-staffed", "this customer passed their limit twice" | Square Managerbot, ToastIQ, Toss POS AI | The world moved from "ask the AI" to "the AI tells you first"; Kiwi already has the queue and the briefing (`assets/briefing.js`) | zero on `@cf/` models; check the neuron budget |
| 5 | **Subscriptions and memberships on any till** (coffee card, monthly bread, pressing pass), not only the gym | Shopify (Winter '26), Square | Recurring revenue for small shops; Kiwi already has gym memberships to generalise | zero |
| 6 | **Supplier e-invoice inbox**: receive UBL, Factur-X or PDF from suppliers and match it to stock receipts | SumUp (France), Odoo | France made reception mandatory in September 2026; Morocco's DGI will follow its own path. The UBL reader is the export in reverse | zero |
| 7 | **Country e-invoicing packs** on the UBL base, only when Kiwi enters a market: UAE PINT AE (2027), Saudi ZATCA phase 2, Egypt ETA e-receipt, France NF525 | Foodics, Rewaa, StoreHub, EU vendors | No sale is possible in those markets without it; pointless before a market is chosen | zero code cost, real certification cost (NF525, TSE are paid audits) |
| 8 | **Voice ordering at the kiosk or by phone**, in darija | Square (Kiosk, phone beta) | Kiwi already speaks darija; a voice kiosk in darija exists nowhere | Workers AI speech; measure cost first |
| 9 | **Delivery-app orders in the till** (Glovo, Yassir) | Toast, Square, Foodics, Petpooja, Moka | Restaurants double-enter orders today; the channel webhook is ready, a partner agreement is the blocker | business deal, not code |
| 10 | **Integrated payments** (Tap to Pay on the iPad app, CMI QR) | Square, Toast, SumUp, Toss, Foodics, Majoo | The leaders' main revenue; also their main complaint (fees, contracts) | Phase 2, needs an acquirer |

Not gaps: hardware hubs (Kiwi's print bridge and the iPad app as print hub
already solve the dropped-Bluetooth problem Shopify built the POS Hub for),
offline selling (parity), AI menu import (Kiwi scans menus), kitchen display,
floor plan (owner rule: leave the shipped plan de salle as it is).

---

## 6. The free-tier question (owner's decision)

Abroad, the entry level is free almost everywhere: Loyverse, AirREGI, Square,
SumUp, Clover's payment-only plan and the Toss app. Each earns on something
else: card fees (Square, SumUp, Clover, Toss), add-ons (Loyverse), or a
group's other businesses (Recruit for AirREGI). Kiwi earns on its software
and takes nothing from sales, so a free tier would be pure cost.

Two ways to compete without giving the till away:

- **A free credit book only** (no till): the épicerie's carnet and WhatsApp
  statement on a phone, free, with "add the till" as the upgrade. This is
  OkCredit's entry, aimed at the shops Kiwi Basic sells to.
- **Keep the trial and say why:** "0% of your sales, ever" against "free,
  then 2.5% of every card payment". At 10,000 MAD of card sales a month, a
  2.5% fee is 250 MAD, more than Kiwi Basic.

---

## 7. Recommended order

1. Customer display (gap 1): every trade, visible in a demo in ten seconds.
2. Kiosk mode (gap 2): sells Kiwi Pro to fast-food and cafés.
3. Credit book next step (gap 3): keeps the lead on the feature the landing
   now leads with.
4. Proactive alerts (gap 4): turns Kiwi IQ from a chat into a colleague.
5. Then subscriptions (5) and the supplier inbox (6).

Gaps 7 to 10 wait for a market choice, a partner deal or Phase 2.

---

## 8. Sources

United States
- Square pricing, Plus $49 per location: https://aistackguides.com/blog/square-pricing-2026
- Square AI and Managerbot: https://squareup.com/us/en/press/square-releases-ai , https://technologyadvice.com/retail/square-ai-guide/
- Square Kiosk with voice AI, 14 October 2026: https://www.pymnts.com/restaurant-technology/2026/square-launches-voice-ai-equipped-kiosk-tackle-qsr-staffing-shortages/ , https://www.digitaltransactions.net/square-injects-ai-and-a-larger-display-into-its-kiosk-pos-device/
- Toast pricing: https://onplattr.com/blog/toast-pos-pricing ; rate change March 2026: https://www.reddit.com/r/ToastPOS/comments/1qptzjq/toast_software_subscription_rate_adjustment/
- ToastIQ: https://pos.toasttab.com/products/toast-iq , https://www.usecarly.com/blog/toast-pos-ai/ , https://getperspective.ai/blog/toast-ai-customer-research-restaurant-platform-conversational-2026
- Shopify Winter '26: https://www.shopify.com/editions/winter2026 , https://askphill.com/blogs/blog/shopify-pos-whitepaper
- Clover pricing: https://www.nerdwallet.com/business/software/reviews/clover-pos
- Lightspeed AI: https://www.prnewswire.com/news-releases/lightspeed-commerce-launches-lightspeed-ai-a-new-ai-powered-intelligence-layer-for-retail-and-hospitality-302656955.html , November 2026 release notes: https://k-series-support.lightspeedhq.com/hc/en-us/articles/57470575339931-What-s-New-November-2026-Lightspeed-AI-POS-KDS-and-more

Europe
- SumUp POS plans (UK): https://www.sumup.com/en-gb/sumup-pos/
- SumUp e-invoice reception (France): https://www.sumup.com/fr-fr/press/sumup-facturation-electronique/ ; approved-platform caveat: https://ma-facture-electronique.org/?p=2575
- European POS costs and card caps: https://www.brandpos.io/blog/best-pos-system-for-small-business-europe
- Zettle UK: https://www.businessexpert.co.uk/payment-processing/zettle-review/
- France e-invoicing calendar: https://www.economie.gouv.fr/node/3241932 , https://entreprendre.service-public.gouv.fr/actualites/A15683 , https://www.impots.gouv.fr/foire-aux-questions-je-decouvre-la-facturation-electronique
- Spain Verifactu postponed to 6 October 2028: https://sede.agenciatributaria.gob.es/Sede/iva/sistemas-informaticos-facturacion-verifactu/nota-informativa-ampliacion-plazo-adaptacion-facturacion.html
- Germany KassenSichV amendment: https://kpmg.com/de/de/themen/2026/01/2-vo-aend-kassensichvo-bgbl.html , https://www.buzer.de/gesetz/17370/index.htm

MENA
- Foodics Pay and Foodics Black: https://foodics.com/pay , https://www.foodics.com/press/foodics-unveils-foodics-black-at-leap/ , pricing by quote: https://www.xpay.sh/saas-pricing/foodics/
- Rewaa and ZATCA: https://intercom.help/rewaa/en/articles/9904020-connecting-rewaa-to-zatca , https://intercom.help/rewaa/en/articles/11426915-how-to-sell-offline-in-compliance-with-zatca
- Odoo 19 self-order: https://www.odoo.com/documentation/19.0/applications/sales/point_of_sale/extra/self_order.html
- Loyverse pricing: https://loyverse.com/pricing , https://loyverse.com/llms.txt
- Egypt e-receipt: https://www.comarch.com/trade-and-services/data-management/legal-regulation-changes/egypt-expands-e-receipt-requirements-for-b2c-transactions-from-september-2025/ , https://invoicedataextraction.com/blog/egypt-e-receipt-requirements
- UAE e-invoicing: https://sovos.com/vat/tax-rules/uae-e-invoicing/ , https://invopop.com/coverage/united-arab-emirates , https://www.banqup.com/en-be/resources/blog/uae-confirms-phased-e-invoicing-mandate-rollout

Asia
- Toss Place: https://www.digitaltoday.co.kr/en/view/132307/toss-place-launches-toss-pos-ai-for-small-merchants-sales-analysis , https://en.sedaily.com/news/2026/06/19/sk-broadband-toss-place-bundle-telecom-and-payments-to-cut , https://en.sedaily.com/finance/2026/06/26/toss-pos-suffers-payment-outages-at-lunch-and-dinner
- AirREGI: https://www.itmedia.co.jp/itselect/pos/ranking/ , https://www.itreview.jp/products/airregi/profile
- StoreHub: https://www.storehub.com/my/retail , https://www.storehub.com/my/blog/storehub-vs-bigpos-best-pos-system-retail-malaysia
- Eats365 and Qashier: https://www.eats365pos.com/switch-to-eats365 , https://www.eats365pos.com/cn/blog/post/eats365-vs-qashier-pos-2025
- Majoo and Moka: https://majoo.id/blog/detail/pembaruansyaratketentuanmajoopaymulai1oktober2026 , https://hitpayapp.com/blog/sistem-aplikasi-pos-gratis-di-indonesia , https://www.take.app/alternatives/moka-pos
- Petpooja: https://www.dineopen.com/blog/petpooja-pricing-plans-2026.html , https://www.thequint.com/brandstudio/petpooja-ai-upselling-restaurant-revenue-captain-app
- OkCredit and Khatabook: https://okcredit.in/en/ , https://okcredit.in/payment-reminder-app , https://www.g2.com/products/khatabook/reviews
