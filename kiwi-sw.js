/* Kiwi · shared service worker for both installable apps (owner "Kiwi" and
 * "Kiwi Caisse"). Served from the repo root so its scope is "/", which is the
 * only way two root-level app pages both load offline: one SW owns the scope
 * and serves whichever shell the navigation asks for.
 *
 * Update strategy · split by request type:
 *  • NAVIGATIONS (HTML documents) are NETWORK-FIRST: always fetch the live page,
 *    fall back to the cached shell only when the network fails. A cached HTML doc
 *    must never be replayed to a navigation while online · a redirected/opaque
 *    cached response is rejected by the browser and hard-fails the page
 *    (ERR_FAILED). Documents change on deploy anyway, so fresh is also correct.
 *  • ASSETS (JS, CSS, images, fonts, icons, manifests) are STALE-WHILE-REVALIDATE:
 *    served from cache instantly (fast + offline), refreshed in the background so
 *    a deploy still lands on the next load with no manual refresh.
 * The worker skipWaiting()s so a new version takes over promptly instead of
 * waiting for every tab to close; it does NOT force a reload, so a caisse sale in
 * progress is never interrupted · fresh assets are simply served on the next load. */
'use strict';
var CACHE = 'kiwi-app-v740';
var SHELL = [
  '/assets/printer/setup-guide-words.js?v=2',
  '/assets/printer/setup-guide.js?v=5',
  '/assets/market-icons.js?v=10',
  '/assets/big-body.mjs?v=1',
  '/assets/market-shelf.js?v=15',
  '/assets/till-paid.js?v=2',
  '/assets/pos-boutique/scan-guard.js?v=46',
  '/assets/pos-boutique/market-refund.js?v=98',
  '/assets/pos-boutique/market-inv.js?v=131',
  '/assets/market-dash.js?v=171',
  '/assets/market-stock.js?v=36',
  '/assets/market-form.js?v=120',
  '/assets/pos-boutique/market.js?v=66',
  '/assets/pos-boutique/by-weight.js?v=8',
  '/assets/qrcode.js?v=3',
  '/assets/fonts/plex-arabic-700.css?v=4',
  '/assets/employee-pwa.js?v=7',
  '/assets/kds-reminder.js?v=4',
  '/assets/cuisine-courses.js?v=2',
  '/assets/caisse-pairs.js?v=5',
  '/assets/caisse-menu-availability.js?v=15',
  '/assets/procurement.js?v=11',
  '/assets/inventory-consumption.js?v=32',
  '/assets/image-proof.js?v=3',
  '/assets/vertical-state.js?v=16',
  '/assets/kiwi-select.css?v=4',
  '/assets/caisse/till-lock.js?v=6',
  '/assets/caisse/blind-count.js?v=2',
  '/assets/stock/orders.js?v=4',
  '/assets/stock/loss-form.js?v=6',
  '/assets/caisse-lang-words.js?v=102',
  '/assets/team/leaving.js?v=4',
  '/assets/team/former.js?v=2',
  '/assets/team/pay-rule.js?v=5',
  '/assets/keep-typing.js?v=2',
  '/assets/dashboard-live.js?v=2',
  '/assets/live-stock.js?v=2',

  '/assets/live-link/kept-ledger.js?v=7',
  '/assets/whats-new.js?v=7',
  '/assets/recipe-import/engine.mjs?v=1',
  '/assets/recipe-import/ui.mjs?v=1',
  '/assets/pos-boutique/pack-out.js?v=2',
  '/assets/till-repair.js?v=4',
  /* L'écran client : une fenêtre du même ordinateur, qui se rouvre sans réseau. */
  '/kiwi-ecran-client.html',
  '/images/kiwi-logo.svg',
  '/assets/client-screen/till.js?v=6',
  '/assets/client-screen/screen.js?v=4',
  '/assets/client-screen/screen.css?v=3',
  '/assets/icons/material/check.svg',
  '/assets/kiwi-chime.js?v=4',
  '/assets/search-records.js?v=3',
  '/assets/notifications-feed.js?v=25',
  '/assets/pos-boutique/register.js?v=40',
  '/assets/pos-maison/register.js?v=8',
  '/assets/retail-cam-scan.js?v=2',
  '/assets/serveur/open-table-follow.mjs?v=4',
  '/assets/serveur/sale-post.mjs?v=4',
  '/assets/caisse/deals.js?v=10',
  '/assets/menu-promos-studio.js?v=7',
  '/assets/hotel/stay-invoice.mjs?v=2',
  '/assets/employee-push.js?v=3',
  '/assets/channel-activity.js?v=10',
  '/assets/pos-boutique/method-fix.js?v=2',
  '/assets/hotel/review-proof.mjs?v=1',
  '/assets/hotel/group-settle.mjs?v=1',
  '/assets/hotel/checkout-proof.mjs?v=1',
  '/assets/hotel/request.mjs?v=1',
  '/assets/pos-boutique/relances.js?v=20',
  '/assets/pos-boutique/stock-move.js?v=326',
  '/assets/pos-boutique/odd-box.js?v=94',
  '/assets/pos-boutique/exch-cut.js?v=7',
  '/assets/boutique-drafts.js?v=4',
  '/assets/pos-maison/inv-ux.js?v=4',
  '/assets/field-error.js?v=2',
  '/assets/pos-maison/new-sizes.js?v=4',
  '/assets/receipt-prebill.js?v=4', '/assets/receipt-whatsapp.js?v=2',
  '/assets/stock/sourcing.js?v=11',
  '/assets/till-categories.js?v=14',
  '/assets/till-newcomers.js?v=5',
  '/assets/shortcuts-goto.js?v=4',
  '/assets/kitchen-live.js?v=6',
  '/assets/day-report-share.js?v=2',
  '/assets/kpi-drill.js?v=2',
  '/assets/retail-bestsellers.js?v=3',
  '/assets/pos-maison/avance-restock.js?v=245',
  '/assets/pos-boutique/avance-restock.js?v=412',
  '/assets/retail-avance.js?v=35', '/assets/retail-reward.js?v=4',
  '/assets/retail-open-tickets.js?v=9',
  '/assets/request-deadline.mjs?v=1',
  '/assets/pos-maison/cash-moves.js?v=30',
  '/assets/pos-maison/drawer.js?v=5',
  '/assets/pos-maison/avoir-sheet.js?v=11', '/assets/pos-maison/gift-exchange.js?v=220', '/assets/pos-maison/gift-exchange-entry.js?v=220', '/assets/pos-maison/gift-exchange-core.js?v=2',
  '/assets/pos-maison/grid-pager.js?v=1',
  '/assets/pos-maison/catalog-settle.js?v=1',
  '/assets/pos-maison/client-fiche.js?v=38',
  '/assets/pos-maison/sale-discount.js?v=3',
  '/assets/pos-boutique/oversell.js?v=5',
  '/assets/pos-boutique/transfers.js?v=10',
  '/assets/pos-boutique/bargain-ui.js?v=4',
  '/assets/pos-boutique/bargain.js?v=3',
  '/assets/pos-boutique/me-menu.js?v=8',
  '/assets/hotel-economat-api.js?v=10',
  '/assets/hotel-economat-store.js?v=2',
  '/assets/day-report-refused.js?v=2',
  '/assets/pos-boutique/ret-window.js?v=2',
  '/assets/pos-boutique/return-window.js?v=30',
  '/assets/hotel-economat-requests.js?v=52',
  '/assets/hotel-economat-outbox.js?v=25',
  '/assets/tickets-recovery.js?v=5',
  '/assets/clients-audit.js?v=10',
  '/assets/caisse-print-recovery.js?v=15',
  '/assets/printer-health.js?v=5',
  '/assets/printer/station-backup.js?v=7',
  '/assets/printer/print-diag.js?v=5',
  '/assets/printer/storage-relief.js?v=2',
  '/assets/loyalty-rules.js?v=19',
  '/assets/clients-store-vault.js?v=40',
  '/assets/caisse-strings.js?v=8',
  '/assets/pos-boutique/ozon.js?v=17',
  '/assets/lock-till.js?v=4',
  '/assets/directory-optin.js?v=2',
  '/assets/boutique-sizes.js?v=153',
  '/assets/boutique-size-split.js?v=5',
  '/assets/boutique-size-codes.js?v=4',
  '/assets/boutique-size-colors.js?v=8',
  '/assets/team/styles.js?v=14',
  '/assets/team/access-rules.js?v=14',
  '/assets/hotel-economat-transport.js?v=30',
  '/assets/pos-boutique/drawer.js?v=570',
  '/assets/till-inventory-access.js?v=22',
  '/assets/credit-history-page.js?v=3',
  '/assets/librairie-loyalty.js?v=27',
  '/assets/money-cents.js?v=8',
  '/assets/cam-decoder.js?v=1',
  '/assets/pages-pro/boutique-promos-returns.js?v=44',
  '/assets/pages-pro/returns-policy.js?v=5',
  '/assets/day-report-conflicts.js?v=3',
  '/assets/cash-gaps.js?v=6',
  '/assets/printer/pairing-lang.js?v=41',
  '/assets/planning/shift-editor.js?v=8',
  '/assets/planning/clear-undo.js?v=2',
  '/assets/planning/csv-import.js?v=8',
  '/assets/sheet-file.mjs?v=2',
  '/assets/planning/optimiser.js?v=16',
  '/assets/planning/payroll-view.js?v=32',
  '/assets/planning/seller-commissions.js?v=5',
  '/assets/planning/pay-statement.js?v=45',
  '/assets/planning/pay-statement-archive.js?v=8',
  '/assets/planning/corrections.js?v=4',
  '/assets/orderpro/draft.js?v=9',
  '/assets/orderpro/transport.js?v=18',
  '/assets/orderpro-page.js?v=74',
  '/assets/orderpro/money.js?v=4',
  '/assets/orderpro/payment.js?v=26',
  '/assets/orderpro/cart.js?v=8',
  '/assets/orderpro/menu.js?v=20',
  '/assets/orderpro/table.js?v=8',
  '/assets/orderpro/session.js?v=6',
  '/assets/daterange/presentation.js?v=8',
  '/assets/daterange/ledger.js?v=13',
  '/assets/daterange/cards.js?v=17',
  '/assets/daterange/date-picker.js?v=7',
  '/assets/daterange/activity.js?v=12',
  '/assets/daterange/revenue.js?v=10',
  '/assets/daterange/kpi.js?v=36',
  '/assets/daterange/hero.js?v=19',
  '/assets/team/roster-list.js?v=11',
  '/assets/team/invitations.js?v=9',
  '/assets/team/venue-scope.js?v=7',
  '/assets/team/member-state.js?v=24',
  '/assets/stock/movements.js?v=8',
  '/assets/stock/alerts.js?v=14',
  '/assets/stock/overview.js?v=7',
  '/assets/stock/state.js?v=19',
  '/assets/menu-catalog/availability.js?v=3',
  '/assets/menu-catalog/media.js?v=3',
  '/assets/menu-catalog/item-editor.js?v=11',
  '/assets/menu-catalog/formulas.js?v=3',
  '/assets/menu-catalog/modifiers.js?v=8',
  '/assets/menu-catalog/state.js?v=37',
  '/assets/pressing/custody.js?v=65',
  '/assets/pressing/rack.js?v=64',
  '/assets/pressing/pickup.js?v=64',
  '/assets/pressing/workshop.js?v=64',
  '/assets/pressing/deposit.js?v=64',
  '/assets/pressing/manager-approval.js?v=5',
  '/assets/pressing/code39-scan.js?v=1',
  '/assets/hotel/rate-actions.js?v=6',
  '/assets/hotel/folio-actions.js?v=4',
  '/assets/hotel/room-board.js?v=6',
  '/assets/hotel/rack-sheet.js?v=2',
  '/assets/hotel/journal-list.js?v=2',
  '/assets/hotel-paper.js?v=4',
  '/assets/hotel/arrivals.js?v=14',
  '/assets/tickets-data.js?v=19',
  '/assets/tickets-board.js?v=10',
  '/assets/tickets-composer.js?v=5',
  '/assets/tickets-thread.js?v=3',
  '/assets/invoicing/print.js?v=9',
  '/assets/invoicing/ubl-ui.js?v=2',
  '/assets/invoicing/ubl.mjs?v=1',
  '/assets/invoicing/history.js?v=19',
  '/assets/invoicing/composer.js?v=11',
  '/assets/invoicing/transport.js?v=16',
  '/assets/booking-view.js?v=13',
  '/assets/booking-manage.js?v=15',
  '/assets/booking-submission.js?v=27',
  '/assets/booking-hotel.js?v=5',
  '/assets/booking-service.js?v=5',
  '/assets/onboarding-data.js?v=20',
  // First-use dashboard owners must also open before the first offline visit.
  '/assets/ramadan.js?v=3',
  '/assets/growth-kit.js?v=3',
  '/assets/channel-health.js?v=12',
  '/assets/channel-link.js?v=202608272341',
  '/assets/channel-glovo.js?v=1',
  '/assets/marketing-suite-tease.js?v=2',
  '/assets/reception-view.js?v=4',
  '/assets/pages-pro.js?v=2374',
  '/assets/pages-pro-spa-starter.js?v=30',
  '/assets/sale-method-fix.js?v=2',
  '/assets/sale-sheet.js?v=10',
  '/assets/cash-sessions.js?v=19',
  '/assets/simple-food-cost.js?v=33',
  '/assets/finance.js?v=32',
  '/dashboard.html',
  '/assets/dashboard-shell.css?v=31', '/assets/dashboard-shell-lock.css?v=3', '/assets/dashboard-shell-ultra.css?v=1', '/assets/dashboard-shell-fusion.css?v=1', '/assets/dashboard-shell-melt.css?v=1', '/assets/dashboard-shell-pages.css?v=3', '/assets/dashboard-shell-stock.css?v=8',
  '/kiwi-caisse.html',
  '/assets/caisse/table-settlement.js?v=6',
  '/assets/caisse-accounting.js?v=140',
  '/assets/caisse-floor.js?v=62', '/assets/caisse-reservations.js?v=5', '/assets/caisse-waitlist-sync.js?v=2',
  '/assets/caisse-kitchen.js?v=98',
  '/assets/caisse/receipts.js?v=14',
  '/assets/caisse/closing.js?v=9',
  '/assets/caisse/delivery.js?v=37', '/assets/caisse/counter-flow.js?v=15', '/assets/kds-pair.js?v=5', '/assets/caisse/courses.js?v=8', '/assets/caisse/packs.js?v=1', '/assets/caisse/combos.js?v=2', '/assets/caisse-takeaway-more.js?v=9', '/assets/kitchen-table-void.js?v=8', '/assets/caisse/paid-stay.js?v=9', '/assets/caisse-cash-recovery.js?v=1', '/assets/caisse-cash-refund.js?v=4',
  '/assets/caisse/workflows-loader.js?v=6',
  '/assets/caisse/dish-words.js?v=1',
  '/assets/caisse/catalogue.js?v=70',
  '/assets/staff-perms-till.js?v=22',
  '/assets/owner-approval.js?v=1',
  '/assets/caisse/till-frame.js?v=88',
  '/assets/caisse/orders.js?v=4',
  '/assets/caisse/payment.js?v=23',
  '/assets/caisse/split-tender.js?v=22',
  '/assets/caisse/shift.js?v=8',
  '/assets/caisse/settings.js?v=11',
  '/assets/caisse/held-sales.js?v=10',
  '/assets/caisse/two-tills.js?v=8',
  '/assets/caisse/discounts.js?v=20',
  '/assets/caisse/returns.js?v=11',
  '/assets/caisse/handover.js?v=16',
  '/assets/caisse/inventory.js?v=16',
  '/assets/caisse/offline.js?v=27',
  '/assets/caisse-app.js?v=105',
  '/assets/caisse-keys.js?v=5',
  '/assets/caisse-loyalty-reward.js?v=13',
  '/assets/card-scan.js?v=4',
  '/assets/caisse/stock-pictures.js?v=8', '/assets/stock-pics.js?v=15',
  '/assets/caisse-refresh.js?v=18',
  '/assets/till-auto-update.js?v=4', '/assets/till-fullscreen-resume.js?v=1',
  /* SANS le .html. Pages sert /kiwi-serveur.html en 308 vers /kiwi-serveur :
     c.add() sur une réponse redirigée jette, la salle n'entrait donc JAMAIS
     dans la coquille · en silence, puisque install() avale l'échec. Et c'est
     bien /kiwi-serveur que l'application ouvre partout ailleurs. */
  '/kiwi-serveur',
  '/assets/serveur-shell.css?v=23', '/assets/serveur-shell-entry.css?v=3', '/assets/serveur-shell-table.css?v=6', '/assets/serveur-shell-account.css?v=2', '/assets/serveur-shell-payment.css?v=2', '/assets/serveur-shell-motion.css?v=4',
  '/assets/serveur-2027.css?v=4',
  /* Bundle serveur : service-runtime.js, payments.js et shift-report.js. */
  '/assets/serveur/app.js?v=21',
  '/assets/serveur/service.js?v=115',
  '/assets/serveur-app.js?v=64',
  /* L'écran cuisine. Dans la coquille hors-ligne parce qu'une cuisine est
     l'endroit du commerce où le wifi est le plus mauvais · mur porteur, four,
     sous-sol. La tablette doit au minimum se rouvrir sur son dernier tableau
     quand le réseau tousse, au lieu d'une page blanche au milieu du service. */
  '/kiwi-cuisine.html',
  /* Ses styles et son code, sortis de la page tels quels : sans eux, la page
     rouverte hors ligne serait nue et morte. */
  '/assets/cuisine/screen.css?v=6',
  '/assets/cuisine/screen.js?v=15',
  /* La page publique de réservation. Elle vit sur le même domaine, donc CE
     service worker la sert : sans elle dans la coquille, une cliente hors
     ligne recevait le tableau de bord du patron. Elle est légère (une page,
     un script, deux feuilles) et n'a pas de session à protéger. */
  '/booking.html',
  '/assets/booking.js?v=81',
  '/assets/booking-recover.js?v=9',
  '/assets/icons/material/event_busy.svg',
  '/assets/booking.css?v=27',
  '/assets/phone.js?v=1',
  '/assets/err-reporter.js?v=2',
  '/assets/kiwi-env.js?v=22',
  '/dashboard.webmanifest',
  '/manifest.webmanifest',
  '/cuisine.webmanifest',
  '/serveur.webmanifest',
  '/assets/tokens.css?v=2055',
  '/assets/caisse-shell.css?v=50', '/assets/caisse-shell-floor.css?v=4', '/assets/caisse-shell-menu.css?v=3', '/assets/caisse-shell-cart.css?v=10', '/assets/caisse-shell-payment.css?v=3', '/assets/caisse-shell-close.css?v=12', '/assets/caisse-shell-gate.css?v=7', '/assets/caisse-shell-handover.css?v=7', '/assets/caisse-shell-floor-live.css?v=2', '/assets/caisse/offer-line.css?v=2',
  '/assets/theme.css?v=5',
  '/assets/print-paper.css?v=3',
  '/assets/polish.css?v=2',
  '/assets/simple.css?v=3',
  '/assets/ux.css?v=3',
  '/assets/pages-pro.css?v=13', '/assets/pages-pro-menu.css?v=1', '/assets/pages-pro-spa.css?v=1',
  '/assets/catalog-workspace.css?v=32',
  '/assets/catalog-workspace.js?v=9',
  '/assets/help-centre.css?v=9',
  '/assets/polish-dashboard.css?v=5',
  '/assets/pressing-catalog.css?v=8',
  '/assets/pressing-dashboard.css?v=16',
  '/assets/trade-workspaces.css?v=10',
  '/assets/reservations.css?v=15',
  '/assets/hotel.css?v=54',
  '/assets/hotel-language.js?v=28',
  '/assets/hotel-rates.js?v=2',
  '/assets/hotel-housekeeping.js?v=3',
  '/assets/hotel-folio.js?v=15',
  '/assets/hotel-channels.js?v=11',
  '/assets/pages-pro-office.js?v=61',
  '/assets/inventory-rows.js?v=1',
  '/assets/light-mode.js?v=1',
  '/assets/pages-pro-boutique.js?v=322',
  '/assets/boutique-sourcing.js?v=3',
  '/assets/inventory-scan.js?v=1',
  '/assets/boutique-stock-correct.js?v=5',
  '/assets/boutique-categories-view.js?v=18',
  '/assets/menu-nutrition.js?v=4',
  '/assets/kiwi-select.js?v=5',
  '/assets/food-trade-settings.js?v=4',
  '/assets/z-reconciliation.js?v=48',
  '/assets/design-2026.js?v=2',
  '/assets/design-vexel-layout.js?v=2117',
  '/assets/kpi-picker.js?v=4',
  '/assets/pages/dashboard-startup.js?v=1029',
  '/assets/pages/dashboard-loader.js?v=311',
  '/assets/hotel/model.js?v=13',
  '/assets/hotel/views.js?v=19',
  '/assets/hotel/reception-shift.js?v=4',
  '/assets/hotel/reception-shift-mount.js?v=4',
  '/assets/hotel/tourist-tax-mount.js?v=2',
  '/assets/hotel/tourist-tax-card.js?v=2',
  '/assets/hotel/groups.js?v=12',
  '/assets/hotel/forecast.js?v=2',
  '/assets/hotel/editors.js?v=28',
  '/assets/hotel.js?v=125',
  '/assets/hotel-economat.js?v=70',
  '/assets/genpage.css?v=14',
  '/assets/page-template.css?v=18',
  '/assets/mobile.css?v=20',
  '/assets/sold-insights.js?v=52',
  '/assets/design-2026.css?v=6',
  '/assets/design-ios27.css?v=5',
  '/assets/design-vitrine.css?v=1',
  '/assets/design-vitrine.js?v=1',
  '/assets/liquid-glass.css?v=1',
  '/assets/liquid-glass.js?v=2',
  '/assets/agent-skin.css?v=17',
  '/assets/dashboard-native.css?v=4',
  '/assets/cloud-doc.js?v=34',
  '/assets/agent-action-center.js?v=4',
  '/assets/owner-approvals.js?v=6',
  '/assets/cancellation-history.js?v=4',
  '/assets/weather.js?v=1',
  '/assets/briefing-rules.js?v=11',
  '/assets/briefing-persistence.js?v=27',
  '/assets/briefing.js?v=59',
  '/assets/ai-telemetry.js?v=1',
  '/assets/agent-data.js?v=33',
  '/assets/agent-features.js?v=12',
  '/assets/agent-truth.js?v=12',
  '/assets/agent-voice.js?v=22',
  '/assets/agent-doc-followup.js?v=2',
  '/assets/kiwi-ai/host.js?v=73',
  '/assets/i18n.js?v=104',
  /* Les milliers en arabe. Dans la coquille avec i18n : hors ligne, un
     commerçant arabophone lirait sinon son objectif du jour à l'envers. */
  '/assets/rtl-numbers.js?v=1',
  /* Les métiers. Dans la coquille parce que venues.js et les assistants
     d'inscription la lisent à l'évaluation : sans elle hors ligne, un
     établissement retombe sur la famille par défaut. */
  '/assets/trades.js?v=20',
  '/assets/plan-catalog.js?v=5',
  '/assets/interactive/helpers.js?v=6', '/assets/native-push.js?v=1',
  '/assets/interactive/handlers.js?v=46',
  '/assets/interactive.js?v=92',
  '/assets/view-link.js?v=2',
  '/assets/loyalty-product-links.js?v=18',
  '/assets/features.js?v=38',
  '/assets/invoicing.css?v=27',
  '/assets/invoicing.js?v=83',
  '/assets/order-qr.js?v=6',
  /* Ces deux-là sont estampillées ?v= dans dashboard.html. La chaîne doit être
     RIGOUREUSEMENT identique : c'est l'URL qui sert de clé de cache, et une
     entrée pré-cachée sans estampille ne répondrait jamais à la requête de la
     page (donc pas de hors-ligne), tandis qu'une estampille périmée ici
     re-servirait l'ancien fichier. Voir le commentaire dans dashboard.html. */
  '/assets/venues/data.js?v=40',
  '/assets/venues/helpers.js?v=14',
  '/assets/venues.js?v=94',
  '/assets/phone.js?v=1',
  '/assets/trade-workspace-schema.js?v=17',
  '/assets/trade-workspaces.js?v=55',
  '/assets/delivery-receivables.js?v=5',
  '/assets/reservations.js?v=57',
  '/assets/reservations-deposit.js?v=7',
  '/assets/hotel-live.js?v=6',
  '/assets/pressing-numbering.js?v=12',
  '/assets/persistence-notices.js?v=3',
  '/assets/pressing-ops.js?v=46',
  '/assets/pressing-b2b-card.js?v=5',
  '/assets/pressing-rounds.js?v=3',
  '/assets/pressing-catalog.js?v=11',
  '/assets/pressing-dashboard.js?v=42',
  '/assets/pressing-products/chemise.webp?v=1',
  '/assets/pressing-products/tshirt.webp?v=1',
  '/assets/pressing-products/pull.webp?v=1',
  '/assets/pressing-products/veste.webp?v=1',
  '/assets/pressing-products/costume-2p.webp?v=1',
  '/assets/pressing-products/costume-3p.webp?v=1',
  '/assets/pressing-products/manteau.webp?v=1',
  '/assets/pressing-products/pantalon.webp?v=1',
  '/assets/pressing-products/jean.webp?v=1',
  '/assets/pressing-products/jupe.webp?v=1',
  '/assets/pressing-products/short.webp?v=1',
  '/assets/pressing-products/robe.webp?v=1',
  '/assets/pressing-products/robe-soiree.webp?v=1',
  '/assets/pressing-products/caftan.webp?v=1',
  '/assets/pressing-products/drap.webp?v=1',
  '/assets/pressing-products/housse.webp?v=1',
  '/assets/pressing-products/couverture.webp?v=1',
  '/assets/pressing-products/nappe.webp?v=1',
  '/assets/pressing-products/rideaux.webp?v=1',
  '/assets/pressing-products/tapis-s.webp?v=1',
  '/assets/pressing-products/tapis-m.webp?v=1',
  '/assets/pressing-products/tapis-l.webp?v=1',
  '/assets/pressing-products/veste-cuir.webp?v=1',
  '/assets/pressing-products/daim.webp?v=1',
  '/assets/pressing-products/doudoune.webp?v=1',
  '/assets/pressing-products/chaussures.webp?v=1',
  '/assets/pressing-products/baskets.webp?v=1',
  '/assets/pressing-products/babouches.webp?v=1',
  '/assets/demoClock.js?v=5',
  '/assets/sales-history.js?v=27',
  '/assets/dateRange.js?v=191',
  '/assets/daterange/renderers.js?v=80',
  '/assets/agent/ui.js?v=29',
  '/assets/mobile-nav.js?v=14',
  '/assets/kit/motion.js?v=1',
  '/assets/kit/lens.js?v=2',
  '/assets/liquid-lens.js?v=16',
  '/assets/pages/tables.js?v=11',
  '/assets/pages/tables-data.js?v=7',
  '/assets/pages/tables-drawing.js?v=7',
  '/assets/pages/tables-operations.js?v=8',
  '/assets/pages.js?v=21',
  '/assets/help-centre.js?v=9',
  '/assets/account-plan.js?v=7',
  '/assets/account.js?v=49',
  '/assets/account-actions.js?v=6',
  '/assets/data-export.js?v=1',
  '/assets/booking-share.js?v=4',
  '/assets/production-action-guard.js?v=13',
  // Shared floor-plan vocabulary · the dashboard designer AND the caisse both
  // read it, so leaving it out of the shell meant the till could come up
  // offline with no table geometry at all.
  '/assets/floorplan-core.js?v=2062',
  // The Plan de salle's live-room poller (fail-soft without network).
  '/assets/floorplan-live.js?v=28',
  '/assets/oppo-cards.js?v=22',
  '/assets/home-top-sellers.js?v=5',
  '/assets/prep-forecast.js?v=2',
  '/assets/merchant-health.js?v=6',
  '/assets/merchant-health.css?v=5',
  '/assets/dashboard-pwa.js?v=690',
  '/assets/dashboard-native.js?v=5',
  '/assets/pwa-update.js?v=370',
  '/assets/caisse-skin.css?v=12',
  '/assets/caisse-screens.css?v=10',
  /* Les puces de catégorie du menu, sorties de kiwi-caisse.html telles quelles. */
  '/assets/caisse/menu-pills.css?v=2',
  '/assets/pos-mobile.css?v=20',
  '/assets/caisse-motion.js?v=9',
  '/assets/caisse-pwa.js?v=717',
  '/assets/vendor/dexie.min.js?v=1',
  '/assets/offline-db.js?v=15',
  '/assets/platform-kernel.js?v=7',
  '/assets/platform-ops.js?v=6',
  '/assets/platform-ops.css?v=4',
  '/assets/operations.js?v=21',
  '/assets/operations-ui.js?v=43',
  '/assets/live-link/queue-store.js?v=39',
  '/assets/live-link/sale-identity.js?v=4',
  '/assets/live-link/recovery-loader.js?v=3',
  '/assets/live-link.js?v=172',
  '/assets/expenses/index.js?v=55',
  '/assets/expenses/engine.js?v=19',
  '/assets/expenses/strings.js?v=12',
  '/assets/expenses/view.js?v=21',
  '/assets/expenses/sheet.js?v=34',
  '/assets/expenses/style.js?v=8',
  '/assets/queue-recovery.js?v=18',
  '/assets/channel-sales.js?v=17',
  '/assets/first-sale.js?v=1',
  /* Le rapport journalier. Dans la coquille hors-ligne parce qu'une clôture ne
     peut pas dépendre du réseau : un commerçant ferme sa caisse le soir, parfois
     dans un sous-sol sans wifi, et c'est précisément le moment où le Z doit
     s'écrire et s'imprimer. La remontée serveur, elle, retentera plus tard. */
  '/assets/day-report.js?v=113', '/assets/day-report-archive.js?v=7', '/assets/plan-request.js?v=2',
  '/assets/report.js?v=12',
  '/assets/day-report-dash.js?v=104',
  '/assets/day-report-export.js?v=37',
  '/assets/month-report.js?v=20',
  /* Les horaires d'ouverture. Dans la coquille hors-ligne parce que la caisse
     s'en sert au moment le plus hors-ligne qui soit : l'ouverture du service.
     Sans eux le contrôle « ouvre-t-on maintenant ? » ne peut pas se faire, et
     un contrôle qui ne peut pas se faire doit laisser passer · donc autant
     qu'il puisse se faire. */
  '/assets/hours.js?v=10',
  '/assets/hours-ui.js?v=7',
  /* Le reçu de caisse. Dans la coquille hors-ligne pour la même raison que le
     rapport journalier : un ticket s'imprime au comptoir, parfois sans réseau,
     et un client qui repart sans reçu ne revient pas le chercher. */
  '/assets/receipt.js?v=73', '/assets/receipt-social.js?v=7', '/assets/close-hours.js?v=3', '/assets/receipt-country.js?v=7', '/assets/receipt-gift.js?v=4',
  '/assets/receipt-ui.js?v=7',
  '/assets/invoice.js?v=32',
  '/assets/merchant-config.js?v=323', '/assets/kiwi-country.js?v=10',
  '/assets/entitlements.css?v=10',
  '/assets/entitlements-v2.js?v=9',
  '/assets/staff-roles.js?v=8',
  /* Ce qui appartient à un commerçant. Dans la coquille parce que la purge se
     déclenche au ré-appairage, et qu'un ré-appairage se fait souvent dans un
     réseau douteux : absente, la caisse s'ouvrirait chez B avec les ventes de A. */
  '/assets/tenant-purge.js?v=22',
  /* La porte du dashboard hors ligne : des lignes salées que le serveur a prouvées,
     jamais un code. Absent de la coquille, un patron hors ligne ne rentrerait plus. */
  '/assets/dashboard-pin-vault.js?v=7',
  /* Le geste qui pose un appairage · et qui déclenche la purge ci-dessus. La
     caisse ET l'écran cuisine passent par lui : absent, l'un des deux lierait un
     nouveau commerçant par-dessus les données de l'ancien. */
  '/assets/pairing-commit.js?v=15',
  /* Le verrou d'une caisse dépairée ou réappairée en plein service. Sans lui
     hors ligne, rien ne retiendrait le service d'origine au retour du réseau. */
  '/assets/till-tenant.js?v=18',
  '/assets/identity.js?v=18',
  '/assets/caisse-link.js?v=32',
  '/assets/device-access.js?v=4',
  '/assets/operator-access.js?v=5',
  '/assets/auth-guard.js?v=3',
  '/assets/serveur/lang.js?v=10',
  '/assets/idle-lock.js?v=2',
  '/assets/caisse-hardware.js?v=23',
  '/assets/live-socket.js?v=12',
  '/assets/escpos.js?v=42',
  '/assets/printer/transports.js?v=26',
  '/assets/printer-bridge.js?v=141',
  '/assets/printer/pairing-ui.js?v=22',
  '/assets/barcode.js?v=7',
  '/assets/scan-wedge.js?v=1',
  '/assets/color-palette.js?v=10',
  '/assets/boutique-catalog-till.js?v=57',
  '/assets/boutique-catalog.js?v=99',
  '/assets/store-templates.js?v=4',
  /* Les promotions. Dans la coquille avec le catalogue : hors ligne, une caisse
     qui a perdu ses promotions vend au prix plein pendant que la vitrine
     annonce −30 % · et c'est la caissière qui doit s'en expliquer. */
  '/assets/promo-rules.js?v=27',
  '/assets/promos.js?v=47',
  '/assets/boutique-promos-dashboard.css?v=12',
  '/assets/boutique-promos-dashboard.js?v=73',
  /* La langue du comptoir. Dans la coquille : une caissière arabophone hors
     ligne ne doit pas retrouver son écran en français au premier creux réseau. */
  '/assets/caisse-lang.js?v=448',
  '/assets/venue-store.js?v=11',
  '/assets/discount-policy.js?v=7',
  '/assets/till-policy-settings.js?v=3',
  '/assets/merchant-policies.js?v=4',
  '/assets/menu-promos.js?v=32',
  '/assets/retail-balances.js?v=37',
  '/assets/retail-settle.js?v=3',
  '/assets/credit-book/till-credit.js?v=36',
  '/assets/credit-book/statement.js?v=2',
  '/assets/retail-sale-hold.js?v=10',
  '/assets/repeat-sale-guard.js?v=7',
  '/assets/delivery-collect.js?v=4',
  /* One stock across owner dashboard and till. Catalog metadata is a cloud
     document; quantities are append-only movements, both usable offline. */
  '/assets/inventory-ledger.js?v=31',
  '/assets/maison-stock-movements.js?v=47',
  '/assets/caisse-stock-sync.js?v=11',
  '/assets/pos-inventory-count.js?v=65',
  '/assets/stock/strings.js?v=40',
  '/assets/stock.js?v=243',
  '/assets/stock/loss.js?v=9',
  '/assets/stock/counts.js?v=17',
  '/assets/stock/purchasing.js?v=36',
  '/assets/stock/intake.js?v=25',
  '/assets/stock/photo.js?v=2',
  '/assets/stock/catalog.js?v=19',
  '/assets/stock/import.js?v=5',
  '/assets/stock/suppliers.js?v=8',
  '/assets/stock/forecast.js?v=3',
  /* Le coût de revient. Dans la coquille parce que les tuiles Marge brute,
     Bénéfice brut et Coût matière du tableau de bord passent toutes par lui :
     sans lui hors ligne, elles retomberaient sur un tiret alors que le
     commerçant a bel et bien saisi ses coûts. */
  '/assets/cost.js?v=29',
  '/assets/delivery.js?v=30',
  '/assets/find-bar.mjs?v=2',
  '/assets/charges-engine.js?v=12',
  '/assets/charges.js?v=23',
  '/assets/packaging-setup.js?v=29',
  '/assets/margin-steps-view.js?v=10',
  '/assets/clients-store.js?v=80',
  '/assets/clients-book.js?v=107',
  '/assets/clients-book/whatsapp-tab.js?v=10',
  '/assets/loyalty-gift-steps.js?v=1',
  '/assets/clients-directory.js?v=74',
  '/assets/client-filters.js?v=6',
  '/assets/client-merge.js?v=1',
  '/assets/customer-retention.js?v=28',
  '/assets/price-lists.js?v=6',
  '/assets/client-cheques.js?v=1',
  '/assets/menu-catalog.js?v=54',
  '/assets/stock-identity.js?v=4',
  '/assets/restaurant-recipes.js?v=36',
  '/assets/menu-option-stock.js?v=4',
  '/assets/restaurant-units.js?v=2',
  '/assets/employee-live.js?v=727',
  '/assets/serveur/my-commission.js?v=1',
  '/assets/employee-planning.js?v=39',
  '/assets/employee-trade-shell.css?v=4',
  '/assets/employee-trade-shell.js?v=11',
  '/assets/planning-core.js?v=17',
  '/assets/planning-ui.css?v=30',
  '/assets/briefing-items.css?v=1',
  '/assets/team/catalog.js?v=2',
  '/assets/team/job-labels.js?v=5',
  '/assets/team/merge.js?v=5',
  '/assets/team/advances.js?v=2',
  '/assets/field-merge.js?v=15',
  '/assets/team.js?v=394',
  '/assets/team/profile-ui.js?v=69',
  '/assets/team-hours.js?v=70',
  '/assets/menu-i18n.js?v=12',
  '/assets/restaurant-menu/strings.js?v=46',
  '/assets/restaurant-menu/recipes.js?v=29',
  '/assets/restaurant-menu/styles.js?v=30',
  '/assets/restaurant-menu/fiche.js?v=5',
  '/assets/restaurant-menu/packs.js?v=2',
  '/assets/restaurant-menu-workspace.js?v=174',
  '/assets/menu-promos-dashboard.js?v=14',
  // Reprise du fichier d'articles de l'ancienne caisse (inventaire + carte).
  '/assets/catalog-import.js?v=77',
  '/assets/past-sales.js?v=5',
  // Scanner un menu · photo / PDF / lien → Kiwi AI → revue d'import.
  '/assets/ai-image-import.js?v=10',
  '/assets/menu-scan-reader.js?v=9',
  '/assets/menu-scan.js?v=22',
  '/assets/salle-scan.js?v=16',
  // OrderPro · publisher + NFC panel (dashboard), inbox (caisse).
  '/assets/orderpro-publish.js?v=11',
  '/assets/orderpro-panel.js?v=8',
  '/assets/orderpro-inbox.js?v=64',
  '/assets/service-requests.js?v=8',
  '/assets/owner-ask.js?v=4',
  /* Le relais cuisine · la caisse pose ses bons, la tablette du passe les lit.
     Dans la coquille pour les deux pages : c'est lui qui porte la file de
     secours hors ligne, donc il doit exister QUAND le réseau n'existe pas. */
  '/assets/kitchen-relay.js?v=29',
  /* File locale durable et dédupliquée des bons cuisine. Sans ce module hors
     ligne, une commande prise pendant une coupure pourrait atteindre la
     cuisine à l'écran sans jamais sortir sur la thermique. */
  '/assets/kitchen-print-queue.js?v=62',
  '/assets/food-production-print.js?v=3',
  '/assets/pos-sale.js?v=49',
  '/assets/pos-dispatch.js?v=956',
  '/assets/retail-scan.css?v=14',
  '/assets/retail-balances.css?v=9',
  '/assets/vendor/zxing-browser.min.js?v=1',
  '/assets/kit/haptics.js?v=20',
  '/assets/kit/calm-repaint.js?v=7',
  /* Design 2027, stage 3a: the till's code doors on the kit's pad, loaded
     only when kiwiSkin2027:till is on; precached so that till works offline. */
  '/assets/icons/material/sprite.till.svg?v=22',
  '/assets/kit/tokens-2027.css?v=5',
  '/assets/kit/kit.css?v=83',
  '/assets/pos-boutique-2027.css?v=48',
  '/assets/pos-maison-2027.css?v=34',
  '/assets/pos-epicerie-2027.css?v=3',
  '/assets/caisse-more-2027.css?v=8',
  '/assets/caisse-options-2027.css?v=5',
  '/assets/caisse-phone.css?v=34',
  '/assets/caisse-phone.js?v=21',
  '/assets/pos-maison/kit-2027.js?v=28',
  '/assets/kit/strings/kit.fr.js?v=6',
  '/assets/kit/strings/kit.en.js?v=6',
  '/assets/kit/strings/kit.ar.js?v=7',
  '/assets/kit/strings/till.fr.js?v=41',
  '/assets/kit/strings/till.en.js?v=39',
  '/assets/kit/strings/till.ar.js?v=39',
  '/assets/kit/strings.js?v=2',
  '/assets/kit/format.js?v=3',
  '/assets/kit/business-day.js?v=4',
  '/assets/kit/core.js?v=7',
  '/assets/kit/overlays.js?v=10',
  '/assets/kit/pin.js?v=8',
  '/assets/kit/pin-flow.js?v=15',
  '/assets/kit/till-pin.js?v=12',
  /* and forgot and reset password, behind kiwiSkin2027:access. */
  '/assets/icons/material/sprite.access.svg?v=1',
  '/assets/kit/strings/onboarding.fr.js?v=1',
  '/assets/kit/strings/onboarding.en.js?v=1',
  '/assets/kit/strings/onboarding.ar.js?v=1',
  '/assets/kit/access-reset.js?v=1',
  /* and the team app's sign-in and clock-in, behind kiwiSkin2027:team. */
  '/assets/icons/material/sprite.team.svg?v=1',
  '/assets/kit/strings/team.fr.js?v=2',
  '/assets/kit/strings/team.en.js?v=2',
  '/assets/kit/strings/team.ar.js?v=2',
  '/assets/kit/team-pin.js?v=5',
  '/assets/kit/team-split.js?v=2',
  /* and the kitchen board's lanes, behind kiwiSkin2027:kds. */
  '/assets/icons/material/sprite.kds.svg?v=2',
  '/assets/kit/strings/kds.fr.js?v=4',
  '/assets/kit/strings/kds.en.js?v=4',
  '/assets/kit/strings/kds.ar.js?v=4',
  '/assets/kit/controls/button.js?v=2',
  '/assets/kit/kds.js?v=17',
  '/assets/kit/kds-board.js?v=3',
  /* and the till's menu and bill on the kit, behind kiwiSkin2027:till (stage 4). */
  '/assets/kit/controls/chip.js?v=1',
  '/assets/kit/controls/keypad.js?v=7',
  '/assets/kit/controls/stepper.js?v=1',
  '/assets/kit/controls/switch.js?v=1',
  '/assets/kit/elements.js?v=4',
  '/assets/kit/layout.js?v=2',
  '/assets/kit/nav.js?v=14',
  '/assets/kit/till.js?v=88',
  '/assets/kit/till-frame.js?v=24',
  '/assets/kit/till-attendance.js?v=2',
  '/assets/kit/till-online.js?v=9',
  '/assets/kit/till-z.js?v=10',
  '/assets/retail-scan.js?v=15',
  '/assets/caisse-dna.css?v=11',
  '/assets/caisse-dna.js?v=3',
  '/assets/pos-mobile.js?v=11',
  '/assets/pos-workspaces.css?v=10',
  '/assets/pos-workspaces.js?v=12',
  /* La boutique est chargée après le code employé. La garder dans la coquille
     versionnée évite qu'une ancienne mise en page reste centrée/coupée après
     une mise à jour de la caisse. */
  '/assets/pos-boutique.css?v=764',
  '/assets/pos-boutique/sales.js?v=653',
  '/assets/retail-photos.js?v=8',
  '/assets/retail-pages.js?v=1',
  '/assets/retail-icon-picker.js?v=13', '/assets/smart-inventory.js?v=2',
  '/assets/pos-boutique/ticket-owner.js?v=10', '/assets/pos-boutique/line-gestures.js?v=91', '/assets/pos-boutique/wholesale.js?v=324',
  '/assets/pos-boutique/ticket-scan.js?v=3',
  '/assets/pos-boutique/avoir-edit.js?v=3',
  '/assets/pos-boutique/gift-card.js?v=12',
  '/assets/wallet-link.js?v=1',
  '/assets/wallet-till.js?v=8',
  '/assets/wallet-dashboard.js?v=17',
  '/assets/loyalty-performance.js?v=1',
  '/assets/pos-boutique/till-clock.js?v=2',
  '/assets/pos-boutique/avoir-undo.js?v=35',
  '/assets/pos-boutique/old-sales.js?v=2',
  '/assets/pos-boutique/paid-share.js?v=2',
  '/assets/pos-boutique/exch-combined.js?v=415',
  '/assets/exchange-queue.js?v=2',
  '/assets/pos-boutique/ticket-number.js?v=9',
  '/assets/pos-boutique/receipt-doc.js?v=18',
  '/assets/pos-boutique/price-list.js?v=7',
  '/assets/pos-boutique/cheque-sheet.js?v=2',
  '/assets/pos-boutique/z-split.js?v=13',
  '/assets/pos-boutique/livraisons.js?v=31',
  '/assets/pos-boutique/web-orders.js?v=4',
  '/assets/pos-boutique/exchange.js?v=10',
  '/assets/pos-boutique/label-picker.js?v=130',
  '/assets/pos-boutique/delivery-card.js?v=13',
  '/assets/pos-boutique/ticket-remise.js?v=91', '/assets/pos-boutique/offered.js?v=2',
  '/assets/pos-boutique/search.js?v=132',
  '/assets/pos-boutique/inv-tools.js?v=138',
  '/assets/pos-boutique/inv-moves.js?v=62',
  '/assets/pos-maison/inv-moves.js?v=5',
  '/assets/pos-boutique/kit-2027.js?v=43',
  '/assets/pos-boutique/seller-day.js?v=4',
  '/assets/pos-boutique/card-check.js?v=2',
  '/assets/pos-boutique/seller-pick.js?v=2', '/assets/pos-boutique/gift-ticket.js?v=6',
  '/assets/pos-boutique/calm-typing.js?v=1',
  '/assets/pos-boutique/checkout.js?v=653',
  '/assets/pos-boutique/inventory.js?v=653',
  '/assets/pos-boutique/sister-stock.js?v=2',
  '/assets/pos-boutique.js?v=764',
  /* pos-dispatch lazy-loads these verticals only after a PIN is entered. If
     they are not pre-cached, an installed till that loses Wi-Fi before a
     particular métier has ever been opened cannot unlock that métier at all. */
  '/assets/pos-spa.css?v=23',
  '/assets/pos-spa.js?v=23',
  '/assets/pos-spa-cure-expiry.js?v=3',
  '/assets/pos-hotel.css?v=55',
  '/assets/pos-hotel.js?v=55',
  '/assets/pos-hotel/stays-board.js?v=11',
  '/assets/pos-fastfood.css?v=20',
  '/assets/pos-fastfood.js?v=20',
  '/assets/pos-boulangerie.css?v=16',
  '/assets/pos-boulangerie.js?v=16',
  '/assets/pos-pizzeria.css?v=12',
  '/assets/pos-pizzeria.js?v=12',
  '/assets/pos-traiteur.css?v=21',
  '/assets/pos-traiteur.js?v=21',
  '/assets/pos-foodtruck.css?v=14',
  '/assets/pos-foodtruck.js?v=14',
  '/assets/pos-epicerie.css?v=69',
  '/assets/pos-epicerie.js?v=69',
  '/assets/pos-epicerie/carnet.js?v=62',
  '/assets/pos-epicerie/kit-2027.js?v=1',
  '/assets/till-price-list.js?v=8',
  '/assets/pos-pharmacie.css?v=14',
  '/assets/pos-pharmacie.js?v=14',
  '/assets/pos-librairie.css?v=23',
  '/assets/pos-librairie.js?v=23',
  '/assets/pos-fleuriste.css?v=20',
  '/assets/pos-fleuriste.js?v=20',
  '/assets/pos-coiffure.css?v=15',
  '/assets/pos-coiffure.js?v=15',
  '/assets/pos-gym.css?v=16',
  '/assets/pos-gym.js?v=16',
  '/assets/pos-autre.css?v=19',
  '/assets/pos-autre.js?v=19',
  '/assets/pos-maison.css?v=479',
  '/assets/pos-maison/sales.js?v=389',
  '/assets/pos-maison/ticket-remise.js?v=11',
  '/assets/pos-maison/client-view.js?v=6',
  '/assets/pos-maison/checkout.js?v=389',
  '/assets/pos-maison/delivery.js?v=38',
  '/assets/refund-split.js?v=2',
  '/assets/pos-maison/inventory.js?v=389',
  '/assets/pos-maison.js?v=479',
  '/assets/caisse-pairing.js?v=130',
  '/assets/caisse-doctor.js?v=3',
  /* Réimprimer un ticket. Dans la coquille hors-ligne parce que c'est un geste
     de panne : le rouleau bourre, le réseau est tombé, et c'est précisément là
     qu'il faut pouvoir ressortir le ticket. Un bouton de secours qui a besoin du
     réseau n'est pas un secours. */
  '/assets/pos-reprint.js?v=54',
  '/assets/pressing-caisse.js?v=145',
  '/assets/pressing-caisse.css?v=145',
  '/assets/material-icons.js?v=10',
  /* La déclaration de l'arabe de la caisse et du tableau de bord : IBM Plex Sans
     Arabic en auto-hébergé (étape 1 du design 2027, §6.1). Les trois fichiers
     arabes qu'elle nomme ne sont pas listés ici : un fichier à ?v= du SHELL doit
     figurer dans une coquille (pwa-shell-test), et aucune ne le précharge ; ils
     se mettent en cache à la première utilisation (URL estampillée, donc
     immuable, voir le gestionnaire fetch). */
  '/assets/fonts/legacy-faces.css?v=5',
  '/assets/fonts/inter-tight-latin.woff2?v=3',   // l'écriture de tous les écrans, préchargée par les coquilles : là aussi sans réseau
  '/assets/kiwi-favicon-new.svg',
  '/assets/kiwi-newlogo.svg',
  '/assets/kiwi-newlogo.svg?v=2',
  '/assets/kiwi-newlogo-dark.svg',
  '/assets/kiwi-newlogo-inverse.svg',
  '/assets/landing/kiwi-mark-app-icon.png',
  '/assets/icons/kiwi-new-k.svg',
  '/assets/icons/kiwi-employee-192.png',
  '/assets/icons/kiwi-employee-512.png',
  '/assets/icons/kiwi-employee-180.png'
];

/* ══ UN FICHIER ESTAMPILLÉ N'ENTRE AU CACHE QUE VÉRIFIÉ (15 déc. 2026) ══════
 * Santos Rabat, caisse vide deux heures : juste après un déploiement,
 * Cloudflare a servi l'ANCIEN pos-boutique/checkout.js sous la NOUVELLE
 * adresse (?v=418). La caisse l'a gardé (une URL estampillée est servie du
 * cache sans jamais revalider, voir plus bas), a chargé deux versions
 * d'elle-même et s'est ouverte sans produits ni rail.
 * SUMS (fin du fichier, écrit par tools/bump-stamp.js) donne pour chaque asset
 * l'estampille en cours et le sha256 de son contenu. Un fichier dont les
 * octets ne donnent pas ce sha n'est jamais mis en cache : on le redemande
 * hors du cache de Cloudflare (&_kiwi=…, Pages ignore la requête mais le cache
 * de bord non), et l'installation d'une version neuve attend jusqu'à ~1 min
 * que le déploiement soit cohérent avant de la déclarer prête (la caisse ne
 * se recharge seule sur la nouvelle version qu'une fois l'installation finie,
 * till-auto-update.js). Un fichier sans empreinte connue garde l'ancien
 * comportement. */
var INSTALL_WAIT = [2000, 5000, 10000, 20000, 30000];   // ~67 s au plus, seulement pour un fichier faux
var PAGE_WAIT = 4000;                                   // ouvrir la caisse, la cuisine ou la page serveur : internet a 4 s
var FETCH_WAIT = [800, 2500];                           // en cours d'utilisation : ~3 s au plus
function sumFor(url) {
  var m = /[?&]v=([0-9]+)/.exec(url.search);
  var e = m && SUMS[url.pathname.slice(1)];
  if (!e) return null;
  var sp = e.indexOf(' ');
  return e.slice(0, sp) === m[1] ? e.slice(sp + 1) : null;
}
function shaOf(res) {
  return res.clone().arrayBuffer().then(function (b) { return crypto.subtle.digest('SHA-256', b); }).then(function (d) {
    var a = new Uint8Array(d), h = '';
    for (var i = 0; i < 8; i++) h += (a[i] < 16 ? '0' : '') + a[i].toString(16);
    return h;
  });
}
function bust(href) { return href + (href.indexOf('?') < 0 ? '?' : '&') + '_kiwi=' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
/* Une réponse neuve sans l'adresse « &_kiwi= » : un module garde la sienne
   (import.meta.url, les imports relatifs) et le cache la range sous la vraie. */
function plain(res) {
  return res.blob().then(function (b) { return new Response(b, { status: res.status, statusText: res.statusText, headers: res.headers }); });
}
/* Demande le fichier jusqu'à ce que ses octets donnent `want`.
   → { res, ok } ; ok faux = la dernière réponse reçue, à servir sans la garder. */
function fetchSure(req, want, delays) {
  var href = typeof req === 'string' ? new URL(req, self.location.origin).href : req.url;
  var last = null;
  function attempt(i) {
    var p = i === 0 ? fetch(req) : fetch(bust(href), { cache: 'no-store', credentials: 'same-origin' }).then(plain);
    return p.then(function (res) {
      if (res.status !== 200) return { res: res, ok: false, stale: false };   // une 404 n'est pas une vieille copie
      return shaOf(res).then(function (h) { return { res: res, ok: h === want, stale: h !== want }; });
    }).then(function (r) {
      if (r.ok || !r.stale || i >= delays.length) return r;
      last = r;
      return wait(delays[i]).then(function () { return attempt(i + 1); });
    }, function (err) {
      if (last) return last;
      throw err;
    });
  }
  return attempt(0);
}
/* Une page vient de s'ouvrir sur sa copie parce qu'internet ne répond plus. Un fichier absent de la copie retiendrait
   toute la page : pendant une minute, il a PAGE_WAIT pour arriver, puis la page continue sans lui. */
var deadAt = 0;
function inTime(p) {
  if (Date.now() - deadAt > 60000) return p;
  return Promise.race([p, wait(PAGE_WAIT).then(function () { throw new TypeError('offline'); })]);
}
function keep(req, res) {
  return caches.open(CACHE).then(function (c) { return c.put(req, res); }).catch(function () {});
}
/* Une réponse qu'on ne garde pas se jette, elle ne s'oublie pas. Chrome laisse trois téléchargements à la
   fois à un service worker, et une réponse jamais lue garde sa place : sans compte (le téléphone d'un
   serveur), les pages à 401 prenaient les trois, et la copie hors ligne s'arrêtait à 2 fichiers sur 794
   (25 déc. 2026). C'est ce que fait cache.add() d'un refus ; d'où fetch + put plus bas. */
function drop(res) {
  if (res && res.body && !res.bodyUsed) res.body.cancel().catch(function () {});
}
/* Une tablette pas encore appairée reçoit 401 sur la caisse et la cuisine ; la même page, à l'adresse d'appairage, est
   ouverte à tous. Sans cela l'installation se terminait sans aucune copie de la caisse. */
function fetchPage(u) {
  return fetch(u).then(function (res) {
    if (res.status !== 401 || !/^\/kiwi-(caisse|cuisine)\.html$/.test(u)) return res;
    drop(res);
    return fetch(u + '?pair=1');
  });
}
function precacheOne(c, u) {
  var want = sumFor(new URL(u, self.location.origin));
  if (!want) return fetchPage(u).then(function (res) {
    if (!res.ok) return drop(res);
    /* Cloudflare Pages répond à « /kiwi-caisse.html » par un 308 vers « /kiwi-caisse ». La réponse suivie porte la marque
       « redirigée », et un navigateur refuse d'ouvrir une page avec (ERR_FAILED) : la copie était là, et la caisse rouverte
       sans internet montrait « Ce site est inaccessible » (Sweet Browse, 28 et 29 déc. 2026). On range une réponse neuve. */
    return res.redirected ? plain(res).then(function (own) { return c.put(u, own); }) : c.put(u, res);
  }).catch(function () { /* skip missing */ });
  /* Une version neuve ne retélécharge que ce qui a changé : la génération d'avant est encore là
     pendant l'installation, et un fichier dont les octets donnent l'empreinte attendue passe d'un
     cache à l'autre. (Chaque mise à jour refaisait descendre les ~360 fichiers sur chaque appareil.) */
  return Promise.resolve().then(function () { return c.match(u); }).then(function (hit) {
    if (hit) return shaOf(hit).then(function (h) { return h === want; });
    return caches.match(u).then(function (old) {
      return !!old && shaOf(old).then(function (h) { return h === want && c.put(u, old).then(function () { return true; }); });
    });
  }).then(function (good) {
    if (good) return;   // déjà là et juste : rien à retélécharger
    return fetchSure(u, want, INSTALL_WAIT).then(function (r) {
      if (r.ok) return c.put(u, r.res);
      drop(r.res);
      return c.delete(u);   // une copie fausse ne reste pas ; la page la redemandera
    });
  }).catch(function () { /* hors ligne, fichier absent : la page le demandera */ });
}

self.addEventListener('install', function (e) {
  // Take over as soon as installed · updates stop waiting for every tab to
  // close. Safe here because we never force a reload (see the note at top).
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(function (c) {
    // Cache each asset individually so one missing file doesn't fail install.
    return Promise.all(SHELL.map(function (u) { return precacheOne(c, u); }));
  }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.map(function (k) { return k === CACHE ? null : caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

// Kept for compatibility with any lingering "Rafraîchir" nudge that still posts
// this · harmless now that install() already skipWaiting()s.
self.addEventListener('message', function (e) {
  if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting();
});

// Store a fresh copy in the cache without blocking the response. Only good,
// same-origin (non-opaque), NON-redirected 200s are cached · a redirected
// response cannot be replayed to a navigation (the browser hard-fails it with
// ERR_FAILED), and we never want to cache an error page or a redirect.
function put(req, res) {
  if (res && res.status === 200 && res.type === 'basic' && !res.redirected) {
    var copy = res.clone();
    caches.open(CACHE).then(function (c) { c.put(req, copy); });
  }
  return res;
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // Live Link API is dynamic · never cache it, or the dashboard poll would read
  // stale sales. Let /api/* fall straight through to the network.
  if (url.pathname.indexOf('/api/') === 0) return;
  // …et RIEN sous /auth/ non plus. Ce sont des décisions d'authentification, pas
  // des ressources : la validité d'un lien de réinitialisation change entre deux
  // requêtes identiques. Servie depuis le cache, la vérification de
  // /auth/reset?token=… répondait « ce lien est bon » à un lien déjà consommé ·
  // le client voyait le formulaire, saisissait son mot de passe, et se faisait
  // refuser à l'envoi. Observé pendant la recette de la console opérateur.
  if (url.pathname.indexOf('/auth/') === 0) return;
  // Les vidéos « Nouveautés » (assets/whats-new.js) : 3 à 4 Mo vus une fois ou deux,
  // jamais gardés ici ni relus en arrière-plan.
  if (url.pathname.indexOf('/assets/media/nouveautes/') === 0) return;
  // Les applications à installer : toujours celles du site, jamais une copie gardée par la caisse.
  if (url.pathname.indexOf('/downloads/') === 0) return;

  // NAVIGATIONS: NETWORK-FIRST. Always fetch the live document; fall back to the
  // cached shell only when the network fails. A cached HTML document must never be
  // served to a navigation while online · a redirected/opaque cached response is
  // rejected by the browser for navigations and hard-fails the page (ERR_FAILED),
  // which is exactly what a cache-first strategy here caused. Documents change on
  // deploy anyway, so fetching fresh is also the correct freshness behaviour.
  /* Une page hors ligne, en trois langues, sans dépendance : elle doit
     s'afficher quand rien d'autre n'est joignable. Elle ne prétend rien
     savoir — elle dit ce qui se passe et propose de réessayer. */
  function offlineNotice(url) {
    var lang = (url && url.searchParams && url.searchParams.get('lang')) || 'fr';
    var copy = {
      fr: { t: 'Vous êtes hors ligne', p: 'Cette page a besoin d\'une connexion pour s\'afficher. Reconnectez-vous, puis réessayez.', b: 'Réessayer' },
      en: { t: 'You are offline', p: 'This page needs a connection to load. Reconnect, then try again.', b: 'Try again' },
      ar: { t: 'أنت غير متصل', p: 'تحتاج هذه الصفحة إلى اتصال لعرضها. أعد الاتصال ثم حاول مجدداً.', b: 'إعادة المحاولة' },
    };
    /* Only a known language reaches the page: ?lang= was written raw into
       <html lang="…">, a reflected XSS on a crafted link opened offline
       (CodeRabbit #147). */
    if (!Object.prototype.hasOwnProperty.call(copy, lang)) lang = 'fr';
    var c = copy[lang];
    var rtl = lang === 'ar';
    var html = '<!doctype html><html lang="' + lang + '" dir="' + (rtl ? 'rtl' : 'ltr') + '"><meta charset="utf-8">'
      + '<meta name="viewport" content="width=device-width,initial-scale=1"><title>' + c.t + '</title>'
      + '<style>:root{color-scheme:light dark}body{margin:0;min-height:100vh;display:grid;place-items:center;'
      + 'background:#F7F5F0;color:#0A0F0D;font:400 16px/1.6 system-ui,-apple-system,"Segoe UI",sans-serif;padding:24px}'
      + '@media(prefers-color-scheme:dark){body{background:#0A0F0D;color:#F7F5F0}}'
      + 'main{max-width:30rem;text-align:center}h1{font-size:1.5rem;letter-spacing:-.02em;margin:0 0 .5rem}'
      + 'p{margin:0 0 1.5rem;opacity:.72}button{min-height:48px;padding:0 22px;border:0;border-radius:12px;'
      + 'background:#0B6E4F;color:#fff;font:600 15px system-ui,sans-serif;cursor:pointer}</style>'
      + '<main><h1>' + c.t + '</h1><p>' + c.p + '</p>'
      + '<button onclick="location.reload()">' + c.b + '</button></main></html>';
    return new Response(html, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
  }

  if (req.mode === 'navigate') {
    var p = url.pathname;
    /* La copie de CETTE page, ou rien. */
    var saved = function () {
      return caches.match(req).then(function (hit) {
        if (hit) return hit;
        /* Le repli doit rendre LA MÊME application, pas une autre. Un écran
           cuisine hors ligne qui se rouvre sur le tableau de bord du patron
           n'est pas un repli, c'est une panne déguisée · et sur une tablette
           murale sans clavier, personne ne s'en sortira. */
        if (p.indexOf('/kiwi-cuisine') === 0) return caches.match('/kiwi-cuisine.html');
        if (p.indexOf('/kiwi-caisse') === 0) return caches.match('/kiwi-caisse.html');
        if (p.indexOf('/kiwi-serveur') === 0) return caches.match('/kiwi-serveur');
        /* La page publique de réservation. Elle n'est pas « une page de
           l'application » : elle est ouverte par une cliente, et le repli
           lui servait la coquille du tableau de bord du PATRON — un écran
           d'authentification qu'elle ne peut ni comprendre ni franchir. */
        if (p.indexOf('/booking') === 0) return caches.match('/booking.html');
        /* Et le repli par défaut cesse d'être le tableau de bord pour
           N'IMPORTE QUELLE adresse. Une page publique inconnue, hors ligne,
           doit dire qu'elle est hors ligne — pas ouvrir la porte de service
           du commerçant devant un visiteur. */
        if (p === '/' || p.indexOf('/dashboard') === 0 || p.indexOf('/app') === 0) return caches.match('/dashboard.html');
        return undefined;
      });
    };
    var service = /^\/kiwi-(caisse|cuisine|serveur)/.test(p);
    e.respondWith(new Promise(function (resolve) {
      var shown = false;
      function show(res) { if (res && !shown) { shown = true; resolve(res); } }
      fetch(req).then(function (res) {
        put(req, res);
        if (shown) return drop(res);   // arrivée après la copie : rangée pour la prochaine fois
        /* Le serveur est en panne (5xx) : pour une caisse, la copie vaut mieux qu'une page d'attente. Un refus (401) reste un refus. */
        if (service && res.status >= 500) return saved().then(function (page) { if (page) drop(res); show(page || res); }, function () { show(res); });
        show(res);
      }).catch(function () {
        return saved().then(function (page) { show(page || offlineNotice(url)); }, function () { show(offlineNotice(url)); });
      });
      /* Le Wi-Fi est là, internet est mort : la demande ne tombe pas, elle ne revient jamais, et la caisse restait blanche
         tant que la panne durait. Les écrans du service n'attendent que PAGE_WAIT, puis s'ouvrent sur leur copie. Les autres
         pages gardent le réseau seul : une page de compte se lit en direct. */
      if (service) wait(PAGE_WAIT).then(function () { return shown ? null : saved(); }).then(function (page) {
        if (page && !shown) deadAt = Date.now();
        show(page);
      }, function () {});
    }));
    return;
  }

  // ASSETS (JS, CSS, images, fonts, icons, manifests): STALE-WHILE-REVALIDATE ·
  // serve the cached copy instantly (fast + offline), and refresh it in the
  // background so a deploy still lands on the next load with no manual refresh.
  //
  // …sauf pour une URL estampillée (`?v=NNNN`), qui est immuable par contrat :
  // le jour où le fichier change, `tools/bump-stamp.js` déplace l'estampille,
  // l'URL change, et c'est un défaut de cache qui va chercher la version neuve.
  // Revalider une URL estampillée ne peut donc rien rapporter, et ça coûtait
  // cher : `fetch()` partait même quand le cache répondait, si bien que chaque
  // ouverture du tableau de bord rejouait ~130 requêtes et réécrivait ~7 Mo
  // dans le Cache Storage pour des octets identiques. Deux onglets ouverts
  // (caisse + tableau de bord) doublaient la note.
  //
  // Les fichiers NON estampillés gardent le comportement d'avant : eux peuvent
  // changer sans que leur URL bouge, donc il faut continuer à les revalider.
  var stamped = /[?&]v=/.test(url.search);
  var want = stamped ? sumFor(url) : null;
  var answer = caches.match(req).then(function (hit) {
    if (hit && stamped) return hit;
    if (want) return inTime(fetchSure(req, want, FETCH_WAIT)).then(function (r) {
      if (r.ok) keep(req, r.res.clone());
      return r.res;   // faux après les essais : servi pour cette fois, jamais gardé
    }, function () { return hit; });
    var net = fetch(req).then(function (res) { put(req, res); if (hit) drop(res); return res; }).catch(function () { return hit; });
    return hit || inTime(net);
  });
  // L'événement reste ouvert jusqu'à la réponse. Sans cela, au rechargement du
  // tableau de bord (~260 scripts servis d'un coup depuis le cache), Chrome
  // annulait au hasard une partie des scripts (net::ERR_ABORTED, aucune
  // nouvelle tentative) : 6 rechargements sur 8 perdaient venues.js,
  // channel-link.js, les modules pressing… et la page s'ouvrait à moitié
  // (9 déc. 2026, tools/kiwi-ui-qa-mcp-test.mjs ; 0 sur 8 avec cette ligne).
  e.waitUntil(answer.then(function () {}, function () {}));
  e.respondWith(answer);
});

/* SUMS:begin · généré par tools/bump-stamp.js depuis tools/asset-stamps.json, ne pas éditer à la main */
var SUMS = {
  "assets/printer/setup-guide-words.js": "2 8c4d99673ba846b7",
  "assets/printer/setup-guide.js": "5 917e04c989abfd7b",
  "assets/market-icons.js": "10 59025cc91fe6f0a0",
  "assets/big-body.mjs": "1 9b6d3027557788b8",
  "assets/market-shelf.js": "15 0216bfe8a936ecf1",
  "assets/till-paid.js": "2 a1b201f167c9b9fe",
  "assets/pos-boutique/scan-guard.js": "46 7af888bb422946f8",
  "assets/pos-boutique/market-refund.js": "98 2975ee4756f6e1f8",
  "assets/pos-boutique/market-inv.js": "131 0b821e749eb7b12c",
  "assets/market-dash.js": "171 9e4b420ce49d2e60",
  "assets/market-stock.js": "36 1e7ed6bcf29b6a37",
  "assets/market-form.js": "120 5c2d912db8992019",
  "assets/pos-boutique/market.js": "66 6bafe8d1c3701bf1",
  "assets/pos-boutique/by-weight.js": "8 fbb8fa22ec6d2e29",
  "assets/qrcode.js": "3 afef51e355342e0e",
  "assets/fonts/plex-arabic-700.css": "4 ad2d220057b06190",
  "assets/employee-pwa.js": "7 46a70d543488e721",
  "assets/kds-reminder.js": "4 ffa53b971a2d0346",
  "assets/cuisine-courses.js": "2 1f0f711b328b2cce",
  "assets/caisse-pairs.js": "5 2b16f407897e2e9e",
  "assets/caisse-menu-availability.js": "15 eb0f5e0500201a1e",
  "assets/procurement.js": "11 813031400c9cf205",
  "assets/inventory-consumption.js": "32 2ee427df3fd5fd4b",
  "assets/image-proof.js": "3 e9876fe9bc352dcb",
  "assets/vertical-state.js": "16 684cbd669a2a457b",
  "assets/kiwi-select.css": "4 82aa2acf017f2881",
  "assets/caisse/till-lock.js": "6 a52e7c9205f93fac",
  "assets/caisse/blind-count.js": "2 8f0f1ee347082c0a",
  "assets/stock/orders.js": "4 8e092da1534f2ffd",
  "assets/stock/loss-form.js": "6 d486449bcb943fd9",
  "assets/caisse-lang-words.js": "102 86f41af90d2a760b",
  "assets/team/leaving.js": "4 d8b13460105309ef",
  "assets/team/former.js": "2 2a45194bf4efb280",
  "assets/team/pay-rule.js": "5 ca6738687c158ad2",
  "assets/keep-typing.js": "2 643d74b3179ee35e",
  "assets/dashboard-live.js": "2 3bc0070529da19a7",
  "assets/live-stock.js": "2 9cd69d3c72c6b3ca",
  "assets/live-link/kept-ledger.js": "7 b18a48597e50dd60",
  "assets/whats-new.js": "7 6a9ea58471b088ee",
  "assets/recipe-import/engine.mjs": "1 199089377e75dff5",
  "assets/recipe-import/ui.mjs": "1 04ec14e347368fb1",
  "assets/pos-boutique/pack-out.js": "2 3fc59bfa9e7b4951",
  "assets/till-repair.js": "4 347dcc4e43cc34ff",
  "assets/client-screen/till.js": "6 b42f481f2e014ce2",
  "assets/client-screen/screen.js": "4 a7a4d9a573a4dd66",
  "assets/client-screen/screen.css": "3 f8ad81e86eb8e83d",
  "assets/kiwi-chime.js": "4 cfe2d3bdfe0d0b53",
  "assets/search-records.js": "3 6d844b117c6d7062",
  "assets/notifications-feed.js": "25 8e38be53bc742a95",
  "assets/pos-boutique/register.js": "40 3bf4f608352b147c",
  "assets/pos-maison/register.js": "8 7f70ad222e227407",
  "assets/retail-cam-scan.js": "2 8ba9150f530112c6",
  "assets/serveur/open-table-follow.mjs": "4 4459adb7df47ed82",
  "assets/serveur/sale-post.mjs": "4 8b9d4169cbf65676",
  "assets/caisse/deals.js": "10 82efa04bc1115927",
  "assets/menu-promos-studio.js": "7 5d89df746045f470",
  "assets/hotel/stay-invoice.mjs": "2 0846ae84fd232caa",
  "assets/employee-push.js": "3 b86d2a2d563a8037",
  "assets/channel-activity.js": "10 c6f34430823b9c01",
  "assets/pos-boutique/method-fix.js": "2 ea7ee1cec22bb473",
  "assets/hotel/review-proof.mjs": "1 3312533ae1967b26",
  "assets/hotel/group-settle.mjs": "1 c76df6fd7f4d73fc",
  "assets/hotel/checkout-proof.mjs": "1 8f3a68af5b8a12e1",
  "assets/hotel/request.mjs": "1 9258f7d85d2e7b8d",
  "assets/pos-boutique/relances.js": "20 83732b81de36d7f5",
  "assets/pos-boutique/stock-move.js": "326 6f20609b6664c07a",
  "assets/pos-boutique/odd-box.js": "94 2987717e65b5a214",
  "assets/pos-boutique/exch-cut.js": "7 93c0e3585fd4e90c",
  "assets/boutique-drafts.js": "4 88acaafa111203e0",
  "assets/pos-maison/inv-ux.js": "4 f824a4017ddc2f23",
  "assets/field-error.js": "2 7b33cf838d68d36b",
  "assets/pos-maison/new-sizes.js": "4 99e0f4789b6b145d",
  "assets/receipt-prebill.js": "4 9d18d4f1b6dd631d",
  "assets/receipt-whatsapp.js": "2 f09a64ecf98506ec",
  "assets/stock/sourcing.js": "11 8f329622d15cac95",
  "assets/till-categories.js": "14 f90991107c80d0dc",
  "assets/till-newcomers.js": "5 d2ff6ee6a8f2ed8c",
  "assets/shortcuts-goto.js": "4 f037b19ca620314c",
  "assets/kitchen-live.js": "6 2fa3f8d70f03497d",
  "assets/day-report-share.js": "2 a2109aa389e653f3",
  "assets/kpi-drill.js": "2 eac13dbddad0d4f6",
  "assets/retail-bestsellers.js": "3 880e48ed09a29d1b",
  "assets/pos-maison/avance-restock.js": "245 83d7b5168db2415e",
  "assets/pos-boutique/avance-restock.js": "412 3bd180687c557eec",
  "assets/retail-avance.js": "35 d41b81229807c2ce",
  "assets/retail-reward.js": "4 23d7de0ebc51e9e7",
  "assets/retail-open-tickets.js": "9 e5dcf29e6b323d3b",
  "assets/request-deadline.mjs": "1 d2157a1d393c41bc",
  "assets/pos-maison/cash-moves.js": "30 56ef058803abd82e",
  "assets/pos-maison/drawer.js": "5 a3651d01268261ab",
  "assets/pos-maison/avoir-sheet.js": "11 31aa97ff32c4cc6b",
  "assets/pos-maison/gift-exchange.js": "220 33ca5cffa072726a",
  "assets/pos-maison/gift-exchange-entry.js": "220 80ab4148239f21ed",
  "assets/pos-maison/gift-exchange-core.js": "2 af6c63e77deac006",
  "assets/pos-maison/grid-pager.js": "1 f5b6f30876456086",
  "assets/pos-maison/catalog-settle.js": "1 64bf43e6710c5268",
  "assets/pos-maison/client-fiche.js": "38 7bdb7b4693ce7735",
  "assets/pos-maison/sale-discount.js": "3 9ccf45390deb53bb",
  "assets/pos-boutique/oversell.js": "5 4fccd7491602403a",
  "assets/pos-boutique/transfers.js": "10 f861d35c8e9a0508",
  "assets/pos-boutique/bargain-ui.js": "4 fa8f271a888667c4",
  "assets/pos-boutique/bargain.js": "3 7234a8ebd42e4f26",
  "assets/pos-boutique/me-menu.js": "8 06d122c02d7413b5",
  "assets/hotel-economat-api.js": "10 06d4c26d91553141",
  "assets/hotel-economat-store.js": "2 702d8237f7aeba6a",
  "assets/day-report-refused.js": "2 8e57c57850d5aadf",
  "assets/pos-boutique/ret-window.js": "2 6fc48287ee2e587f",
  "assets/pos-boutique/return-window.js": "30 d63f2bea7b5307f0",
  "assets/hotel-economat-requests.js": "52 f4d872511a105f8f",
  "assets/hotel-economat-outbox.js": "25 622be1c0d3aa8993",
  "assets/tickets-recovery.js": "5 a4b0aa69bc16babe",
  "assets/clients-audit.js": "10 b9d2793d51d49420",
  "assets/caisse-print-recovery.js": "15 9a026843c2f56b01",
  "assets/printer-health.js": "5 a70226c28443f990",
  "assets/printer/station-backup.js": "7 80f2a98641e24154",
  "assets/printer/print-diag.js": "5 ea7814fcba502944",
  "assets/printer/storage-relief.js": "2 cf81f15ad3011a8f",
  "assets/loyalty-rules.js": "19 8c22efe956d593b8",
  "assets/clients-store-vault.js": "40 95d3a8a2cecc9345",
  "assets/caisse-strings.js": "8 08f5200e68f23b0c",
  "assets/pos-boutique/ozon.js": "17 377e7b5aad6e0cb4",
  "assets/lock-till.js": "4 23fc23c2b5411e9a",
  "assets/directory-optin.js": "2 13f86c2a92de3f2b",
  "assets/boutique-sizes.js": "153 3043787918c6b66f",
  "assets/boutique-size-split.js": "5 deacaedc2f4f3a90",
  "assets/boutique-size-codes.js": "4 012e20e5b44ae0af",
  "assets/boutique-size-colors.js": "8 cec206cdc1dd52c2",
  "assets/team/styles.js": "14 aa2b60df012da3ec",
  "assets/team/access-rules.js": "14 4db43919803cf9a9",
  "assets/hotel-economat-transport.js": "30 c757432ab62b1f2c",
  "assets/pos-boutique/drawer.js": "570 22faedbfe2fdae64",
  "assets/till-inventory-access.js": "22 0b66803d5c7ddb47",
  "assets/credit-history-page.js": "3 2d7b6732612470e0",
  "assets/librairie-loyalty.js": "27 bc3d41f66c7a202d",
  "assets/money-cents.js": "8 cb6a33db2c745ed9",
  "assets/cam-decoder.js": "1 38c72cae13fe82d6",
  "assets/pages-pro/boutique-promos-returns.js": "44 6ecd5d4d93487f4d",
  "assets/pages-pro/returns-policy.js": "5 02a2377e6f3162fb",
  "assets/day-report-conflicts.js": "3 369adfbcbcca32c1",
  "assets/cash-gaps.js": "6 6db970ed0a81f995",
  "assets/printer/pairing-lang.js": "41 d41b2a5fb2d28848",
  "assets/planning/shift-editor.js": "8 898993b4cac0c4ba",
  "assets/planning/clear-undo.js": "2 825ef39c82bc477b",
  "assets/planning/csv-import.js": "8 94e61965335bbbd1",
  "assets/sheet-file.mjs": "2 dae32a07ea8ed9c2",
  "assets/planning/optimiser.js": "16 27fff3781482d5cc",
  "assets/planning/payroll-view.js": "32 b488653931d9698e",
  "assets/planning/seller-commissions.js": "5 4791360dcf8c90ff",
  "assets/planning/pay-statement.js": "45 6a47eab574d1502b",
  "assets/planning/pay-statement-archive.js": "8 feacf32cd635cf1b",
  "assets/planning/corrections.js": "4 422650e8ad3810b9",
  "assets/orderpro/draft.js": "9 b2478c0fa32393b5",
  "assets/orderpro/transport.js": "18 10e56942d00e8191",
  "assets/orderpro-page.js": "74 957ef72a71c2e44b",
  "assets/orderpro/money.js": "4 7c7d440282cde43e",
  "assets/orderpro/payment.js": "26 cbdf24315008079a",
  "assets/orderpro/cart.js": "8 0a193468ac800965",
  "assets/orderpro/menu.js": "20 0ef06f6365241ee7",
  "assets/orderpro/table.js": "8 cbda080279c1b52c",
  "assets/orderpro/session.js": "6 8abc93451040b24a",
  "assets/daterange/presentation.js": "8 7ba1f364112ef475",
  "assets/daterange/ledger.js": "13 0e05479294d16a33",
  "assets/daterange/cards.js": "17 4ee95b6925479727",
  "assets/daterange/date-picker.js": "7 c2acaf2c6ec11675",
  "assets/daterange/activity.js": "12 d42a6d339b9a4dd0",
  "assets/daterange/revenue.js": "10 f8a6d72f11ad0ec2",
  "assets/daterange/kpi.js": "36 69291123711189bd",
  "assets/daterange/hero.js": "19 b2363f4809f39b3d",
  "assets/team/roster-list.js": "11 10c7e1982304a3e2",
  "assets/team/invitations.js": "9 8d76057433b0d907",
  "assets/team/venue-scope.js": "7 64e97f7f87c61f5f",
  "assets/team/member-state.js": "24 17b78c59aee1e9d7",
  "assets/stock/movements.js": "8 02eefea495c12b61",
  "assets/stock/alerts.js": "14 c6dcafa97ffcdfa5",
  "assets/stock/overview.js": "7 abd38749eda0557d",
  "assets/stock/state.js": "19 81b5f941ae12a37d",
  "assets/menu-catalog/availability.js": "3 34d46cf3209be5ac",
  "assets/menu-catalog/media.js": "3 d736f082c2b50fe3",
  "assets/menu-catalog/item-editor.js": "11 137a72b95e4808c8",
  "assets/menu-catalog/formulas.js": "3 b8a694a0ddd35743",
  "assets/menu-catalog/modifiers.js": "8 a70a473410d79415",
  "assets/menu-catalog/state.js": "37 dee13ea85643d84a",
  "assets/pressing/custody.js": "65 23134cb9cccef90e",
  "assets/pressing/rack.js": "64 fc51b0838668481e",
  "assets/pressing/pickup.js": "64 323c212a363c2450",
  "assets/pressing/workshop.js": "64 7363f80be7c362e5",
  "assets/pressing/deposit.js": "64 7ebc6288d64561ae",
  "assets/pressing/manager-approval.js": "5 59efae8c97be6f27",
  "assets/pressing/code39-scan.js": "1 6562742da5d863d1",
  "assets/hotel/rate-actions.js": "6 60f92ce20360e8ca",
  "assets/hotel/folio-actions.js": "4 a4323bb95802d658",
  "assets/hotel/room-board.js": "6 0cb4fcbbdb2035d8",
  "assets/hotel/rack-sheet.js": "2 69b9bd92bf0a3982",
  "assets/hotel/journal-list.js": "2 50cb5b53fabc63a0",
  "assets/hotel-paper.js": "4 4449f4396e63318f",
  "assets/hotel/arrivals.js": "14 059c639c25299f04",
  "assets/tickets-data.js": "19 cf5462bd7dd3dae2",
  "assets/tickets-board.js": "10 d4265c8c97e8e63f",
  "assets/tickets-composer.js": "5 d2b7eab24e47865b",
  "assets/tickets-thread.js": "3 2f6270cc444c06bd",
  "assets/invoicing/print.js": "9 b4a7d5115c9b5eaa",
  "assets/invoicing/ubl-ui.js": "2 2e90cb7abed9c32d",
  "assets/invoicing/ubl.mjs": "1 f5e3211a7d3b8655",
  "assets/invoicing/history.js": "19 773f2bd4ad56326a",
  "assets/invoicing/composer.js": "11 91d1ae34ba6dd677",
  "assets/invoicing/transport.js": "16 45e58f2003965abb",
  "assets/booking-view.js": "13 ef7f9738cff68b70",
  "assets/booking-manage.js": "15 09aa112dc7945062",
  "assets/booking-submission.js": "27 b243ab0b080b8914",
  "assets/booking-hotel.js": "5 30c6e1e92bd5908f",
  "assets/booking-service.js": "5 21f83d45179fc413",
  "assets/onboarding-data.js": "20 3bfdcedcb75bb42d",
  "assets/ramadan.js": "3 e1f2ebd01eace9fc",
  "assets/growth-kit.js": "3 ccd1cc9f0a1bafa2",
  "assets/channel-health.js": "12 5d0ac3b27d347a62",
  "assets/channel-link.js": "202608272341 ff7ca2ff3938df46",
  "assets/channel-glovo.js": "1 3100c8611fdcc881",
  "assets/marketing-suite-tease.js": "2 e5469729d5681bd6",
  "assets/reception-view.js": "4 db8fadb1911e1052",
  "assets/pages-pro.js": "2374 74f3c8c9e8ed536f",
  "assets/pages-pro-spa-starter.js": "30 94b081224c3d86b2",
  "assets/sale-method-fix.js": "2 bf11ff10f087fc7e",
  "assets/sale-sheet.js": "10 d1b1508413d8a7f4",
  "assets/cash-sessions.js": "19 f4c864bf85b0fe5c",
  "assets/simple-food-cost.js": "33 ee988f7dc52fa8bc",
  "assets/finance.js": "32 50961fc3a32e7657",
  "assets/dashboard-shell.css": "31 dfd45082c6057163",
  "assets/dashboard-shell-lock.css": "3 6a5d58ededa01eae",
  "assets/dashboard-shell-ultra.css": "1 68fd00760827fefb",
  "assets/dashboard-shell-fusion.css": "1 54dc11a643d47dd5",
  "assets/dashboard-shell-melt.css": "1 2b792f40a4562e35",
  "assets/dashboard-shell-pages.css": "3 19b9b4167e37956b",
  "assets/dashboard-shell-stock.css": "8 8ad0a6a56571832e",
  "assets/caisse/table-settlement.js": "6 4e87a6fa79ae9f90",
  "assets/caisse-accounting.js": "140 9dbc48a181626b68",
  "assets/caisse-floor.js": "62 faedd599fb83672c",
  "assets/caisse-reservations.js": "5 dc6593e6e05641aa",
  "assets/caisse-waitlist-sync.js": "2 d8f34ecf01121e62",
  "assets/caisse-kitchen.js": "98 52bf31cbf151393b",
  "assets/caisse/receipts.js": "14 bca4ce00ba50da6e",
  "assets/caisse/closing.js": "9 819cd3a2325fe64f",
  "assets/caisse/delivery.js": "37 e92fa71a4c8aa487",
  "assets/caisse/counter-flow.js": "15 ff670a5a0eaf1081",
  "assets/kds-pair.js": "5 bb5fdd5734679991",
  "assets/caisse/courses.js": "8 4ff162e75e2a0bcf",
  "assets/caisse/packs.js": "1 735dbbe6a1bd2c36",
  "assets/caisse/combos.js": "2 0170e4cbcd1d33db",
  "assets/caisse-takeaway-more.js": "9 bd51f5369596f62a",
  "assets/kitchen-table-void.js": "8 9eb78d1b03733361",
  "assets/caisse/paid-stay.js": "9 74b46cc2c5d29b23",
  "assets/caisse-cash-recovery.js": "1 ad9f4d5ffc04a3f7",
  "assets/caisse-cash-refund.js": "4 f1e61a3004fddd66",
  "assets/caisse/workflows-loader.js": "6 f8519290ec933ad9",
  "assets/caisse/dish-words.js": "1 4b4eb898d4ed76f1",
  "assets/caisse/catalogue.js": "70 ca9f1d16345b6fd7",
  "assets/staff-perms-till.js": "22 3804a23f0873bc2b",
  "assets/owner-approval.js": "1 932c8200ffce19f4",
  "assets/caisse/till-frame.js": "88 3e61c9cabf88e92b",
  "assets/caisse/orders.js": "4 f6a1156df7beff20",
  "assets/caisse/payment.js": "23 5b8fa0458aae5fdb",
  "assets/caisse/split-tender.js": "22 921722d41cab8236",
  "assets/caisse/shift.js": "8 a48b358e89445541",
  "assets/caisse/settings.js": "11 3b552f0662aa8a2e",
  "assets/caisse/held-sales.js": "10 2f149c62a761bc90",
  "assets/caisse/two-tills.js": "8 a364db550a82383e",
  "assets/caisse/discounts.js": "20 d4180e1ee07d12af",
  "assets/caisse/returns.js": "11 0c3584c853940328",
  "assets/caisse/handover.js": "16 c6cc027f5eb2e874",
  "assets/caisse/inventory.js": "16 1230097beec2ccc8",
  "assets/caisse/offline.js": "27 40bad239d8eac0d6",
  "assets/caisse-app.js": "105 0c1503e87c1dd7c6",
  "assets/caisse-keys.js": "5 833b9fcb328b1d2a",
  "assets/caisse-loyalty-reward.js": "13 26851082ad28b525",
  "assets/card-scan.js": "4 898ac0a5daeca143",
  "assets/caisse/stock-pictures.js": "8 ad983380c6b053b3",
  "assets/stock-pics.js": "15 e8a604c454a6bee4",
  "assets/caisse-refresh.js": "18 9fa3366d63856454",
  "assets/till-auto-update.js": "4 cb084b0eed3c3512",
  "assets/till-fullscreen-resume.js": "1 cb6f3966ec3be9ef",
  "assets/serveur-shell.css": "23 fc10f17e35f86f98",
  "assets/serveur-shell-entry.css": "3 4308d27e0d73528d",
  "assets/serveur-shell-table.css": "6 200f5fdfe95ea126",
  "assets/serveur-shell-account.css": "2 e668debc5ac2ab05",
  "assets/serveur-shell-payment.css": "2 2d7214110baf348c",
  "assets/serveur-shell-motion.css": "4 33f69c1888c92cb7",
  "assets/serveur-2027.css": "4 59b59af5d960e460",
  "assets/serveur/app.js": "21 8ff6717ff90041c8",
  "assets/serveur/service.js": "115 904e454983409b8a",
  "assets/serveur-app.js": "64 da870bd307bb1c6f",
  "assets/cuisine/screen.css": "6 51942d5ddf216898",
  "assets/cuisine/screen.js": "15 faa212dd18342614",
  "assets/booking.js": "81 a9d8cec7b8694178",
  "assets/booking-recover.js": "9 79ad791c7589ab7c",
  "assets/booking.css": "27 15c4bac330950f1a",
  "assets/phone.js": "1 b26dcc02bc865757",
  "assets/err-reporter.js": "2 43d0c87422fc61c2",
  "assets/kiwi-env.js": "22 ae401f729fe225f7",
  "assets/tokens.css": "2055 1f54b69303f63c6a",
  "assets/caisse-shell.css": "50 3f1c7cc8ceb0a66a",
  "assets/caisse-shell-floor.css": "4 aad82b4ff00e8659",
  "assets/caisse-shell-menu.css": "3 0ed94b600b85bca6",
  "assets/caisse-shell-cart.css": "10 037f44c2d3e8403a",
  "assets/caisse-shell-payment.css": "3 05384df93d6b0f9c",
  "assets/caisse-shell-close.css": "12 9b2b0d74db235f65",
  "assets/caisse-shell-gate.css": "7 1583be1f5ec79f69",
  "assets/caisse-shell-handover.css": "7 ae3c7224ec520aac",
  "assets/caisse-shell-floor-live.css": "2 2e72bcc4b8255f8e",
  "assets/caisse/offer-line.css": "2 97b41259d40f6ea2",
  "assets/theme.css": "5 8ebe52ea5171caa8",
  "assets/print-paper.css": "3 7a261ea17ba2f9c2",
  "assets/polish.css": "2 fe5452eb58aa9705",
  "assets/simple.css": "3 c62ebfec5cdad83e",
  "assets/ux.css": "3 10a918946eda79c3",
  "assets/pages-pro.css": "13 376785e1aec4822f",
  "assets/pages-pro-menu.css": "1 3249e19ad7af7617",
  "assets/pages-pro-spa.css": "1 41fdf121dc8fa3c0",
  "assets/catalog-workspace.css": "32 928db413315838eb",
  "assets/catalog-workspace.js": "9 cb8fe0baf866fb25",
  "assets/help-centre.css": "9 347d5b4d1887f4f4",
  "assets/polish-dashboard.css": "5 748ac6bae0831a4c",
  "assets/pressing-catalog.css": "8 816f4be60cbbedb4",
  "assets/pressing-dashboard.css": "16 b56440df82e0c58e",
  "assets/trade-workspaces.css": "10 967c57416825fa54",
  "assets/reservations.css": "15 3bdcd6722b75d502",
  "assets/hotel.css": "54 2585c3cafb496cca",
  "assets/hotel-language.js": "28 d0f94cb11e9f8bc0",
  "assets/hotel-rates.js": "2 e7b10daaf2eda8e6",
  "assets/hotel-housekeeping.js": "3 4582e9ae0b30bb61",
  "assets/hotel-folio.js": "15 33ef0cbd0db8bf5c",
  "assets/hotel-channels.js": "11 8da8ca00b35451a1",
  "assets/pages-pro-office.js": "61 7f5ed926c063afc9",
  "assets/inventory-rows.js": "1 01ea7cae07da18d1",
  "assets/light-mode.js": "1 e3226b69e0a52b86",
  "assets/pages-pro-boutique.js": "322 8d91c64e726bad91",
  "assets/boutique-sourcing.js": "3 100c10883de248a6",
  "assets/inventory-scan.js": "1 c1cc956607940807",
  "assets/boutique-stock-correct.js": "5 9ddc209fe52d28f1",
  "assets/boutique-categories-view.js": "18 0cb6cac4dd2c9d21",
  "assets/menu-nutrition.js": "4 4bef6c0bce3d1800",
  "assets/kiwi-select.js": "5 b567ea17a73141f5",
  "assets/food-trade-settings.js": "4 b0e7001dd429eea0",
  "assets/z-reconciliation.js": "48 a276fcac74e2b595",
  "assets/design-2026.js": "2 4600d76604d8462a",
  "assets/design-vexel-layout.js": "2117 24c79fafa0e5ffd3",
  "assets/kpi-picker.js": "4 3526aad59b84a6de",
  "assets/pages/dashboard-startup.js": "1029 00371aaa6878fc75",
  "assets/pages/dashboard-loader.js": "311 44f801b8a013a7e1",
  "assets/hotel/model.js": "13 4d4e008b2fa8fd19",
  "assets/hotel/views.js": "19 6af451ee2d63076b",
  "assets/hotel/reception-shift.js": "4 53c8cbe7ff234935",
  "assets/hotel/reception-shift-mount.js": "4 620bc91b6db5baab",
  "assets/hotel/tourist-tax-mount.js": "2 bdb7f8005c6d4846",
  "assets/hotel/tourist-tax-card.js": "2 0ce209749cc2d227",
  "assets/hotel/groups.js": "12 71fe210a80df1d84",
  "assets/hotel/forecast.js": "2 4f2204e6116cf542",
  "assets/hotel/editors.js": "28 11bc1db25ea03fdf",
  "assets/hotel.js": "125 e9bd6e45f2e57c3a",
  "assets/hotel-economat.js": "70 e29f2c9f818a1c44",
  "assets/genpage.css": "14 a43868381199c056",
  "assets/page-template.css": "18 977c96c1585c1e94",
  "assets/mobile.css": "20 25b29f3fc18c19c0",
  "assets/sold-insights.js": "52 2a8380c585d88f2f",
  "assets/design-2026.css": "6 4965ff940833bcc9",
  "assets/design-ios27.css": "5 157467c16fcf6f6a",
  "assets/design-vitrine.css": "1 a3353ecbccd5da99",
  "assets/design-vitrine.js": "1 5d6507bf65311b04",
  "assets/liquid-glass.css": "1 bf8ffe7c2c0e4e6c",
  "assets/liquid-glass.js": "2 33e3da07e566884e",
  "assets/agent-skin.css": "17 66d4d795df4a580d",
  "assets/dashboard-native.css": "4 72e4b276c1a55154",
  "assets/cloud-doc.js": "34 e2c5d2bf25c1be13",
  "assets/agent-action-center.js": "4 9f2e1a16520debe9",
  "assets/owner-approvals.js": "6 7f930c23a234d11c",
  "assets/cancellation-history.js": "4 466737e11877870a",
  "assets/weather.js": "1 e586c803c9e3e1e2",
  "assets/briefing-rules.js": "11 ef3c5a0e98cd729a",
  "assets/briefing-persistence.js": "27 14cfafe92120a005",
  "assets/briefing.js": "59 8c1728d96dcb2ec8",
  "assets/ai-telemetry.js": "1 ef69bf89a691a261",
  "assets/agent-data.js": "33 ad824659cbf9ad61",
  "assets/agent-features.js": "12 347804bb2b8da536",
  "assets/agent-truth.js": "12 fa682925c6280c1f",
  "assets/agent-voice.js": "22 30c8de89f6b2d25b",
  "assets/agent-doc-followup.js": "2 24cd3d07c8a854ef",
  "assets/kiwi-ai/host.js": "73 bbf92237a6ba2df7",
  "assets/i18n.js": "104 0c235612575fe400",
  "assets/rtl-numbers.js": "1 8abf8684b022329c",
  "assets/trades.js": "20 3dadf34a533994e3",
  "assets/plan-catalog.js": "5 b5453b4bf8b75ec8",
  "assets/interactive/helpers.js": "6 f71eb8f858e39b57",
  "assets/native-push.js": "1 b1f3397513b77a93",
  "assets/interactive/handlers.js": "46 a8a02064f165b8b7",
  "assets/interactive.js": "92 52c133f4b1d3c303",
  "assets/view-link.js": "2 a4a72617d62b67fe",
  "assets/loyalty-product-links.js": "18 f5c85026c3cc562b",
  "assets/features.js": "38 97710c698906ee2f",
  "assets/invoicing.css": "27 ef7a668abd75aa55",
  "assets/invoicing.js": "83 543d1ffdd9aeeb3a",
  "assets/order-qr.js": "6 89762c7aa7463e3d",
  "assets/venues/data.js": "40 8ab85cbe1c8c62b3",
  "assets/venues/helpers.js": "14 c930052129f85c98",
  "assets/venues.js": "94 a087d6cc97288d4f",
  "assets/trade-workspace-schema.js": "17 1a3ec801b9f2b03e",
  "assets/trade-workspaces.js": "55 36db1f7166506af1",
  "assets/delivery-receivables.js": "5 588f776036317544",
  "assets/reservations.js": "57 63905970bd939505",
  "assets/reservations-deposit.js": "7 e481d63500d87bd6",
  "assets/hotel-live.js": "6 f5da7db3e0bb2219",
  "assets/pressing-numbering.js": "12 7d93b0de0585dd90",
  "assets/persistence-notices.js": "3 c77dd9c077691119",
  "assets/pressing-ops.js": "46 1dc8f77d379e838f",
  "assets/pressing-b2b-card.js": "5 461a1da33107da52",
  "assets/pressing-rounds.js": "3 bc0e3c5e183c6a55",
  "assets/pressing-catalog.js": "11 a2cdf7856d1097da",
  "assets/pressing-dashboard.js": "42 bb0e6ba873b965d2",
  "assets/pressing-products/chemise.webp": "1 3475c76b01e2fc6a",
  "assets/pressing-products/tshirt.webp": "1 4b7c2ddad8f88baf",
  "assets/pressing-products/pull.webp": "1 77eec7d471a2bbf5",
  "assets/pressing-products/veste.webp": "1 0f812cb221068073",
  "assets/pressing-products/costume-2p.webp": "1 60984dd3d07ab6a3",
  "assets/pressing-products/costume-3p.webp": "1 21f5e66282249821",
  "assets/pressing-products/manteau.webp": "1 7957b57d48093246",
  "assets/pressing-products/pantalon.webp": "1 aa9f758b9527ca89",
  "assets/pressing-products/jean.webp": "1 36c3023d07b391f2",
  "assets/pressing-products/jupe.webp": "1 8f43a6cd9fade9ad",
  "assets/pressing-products/short.webp": "1 4cd2cb78d662f8ab",
  "assets/pressing-products/robe.webp": "1 40b653458cac3201",
  "assets/pressing-products/robe-soiree.webp": "1 d776fcedc84fa1f5",
  "assets/pressing-products/caftan.webp": "1 a9c9583ff71e5bca",
  "assets/pressing-products/drap.webp": "1 87f60baeb82d653b",
  "assets/pressing-products/housse.webp": "1 483234a98cdbf11d",
  "assets/pressing-products/couverture.webp": "1 f89be4b6c743f17c",
  "assets/pressing-products/nappe.webp": "1 de9b438495935a18",
  "assets/pressing-products/rideaux.webp": "1 d7bdb873a7272856",
  "assets/pressing-products/tapis-s.webp": "1 f0949eb01b3c736c",
  "assets/pressing-products/tapis-m.webp": "1 e0f1cc24f44ccd80",
  "assets/pressing-products/tapis-l.webp": "1 e143a5ef7c316534",
  "assets/pressing-products/veste-cuir.webp": "1 ea4bf054d95df32f",
  "assets/pressing-products/daim.webp": "1 764951ee671b9a30",
  "assets/pressing-products/doudoune.webp": "1 a43d3829d0b1ebfb",
  "assets/pressing-products/chaussures.webp": "1 b89362d547be7b52",
  "assets/pressing-products/baskets.webp": "1 c2304176d93d50e1",
  "assets/pressing-products/babouches.webp": "1 1156e34e61ef0127",
  "assets/demoClock.js": "5 6f6a62523512b527",
  "assets/sales-history.js": "27 5cf8e79dd21d957c",
  "assets/dateRange.js": "191 c3d5289bc35174b6",
  "assets/daterange/renderers.js": "80 7d690f169c352c98",
  "assets/agent/ui.js": "29 224304eb198ee07b",
  "assets/mobile-nav.js": "14 879bcb3ff6a9eddf",
  "assets/kit/motion.js": "1 950320329471314e",
  "assets/kit/lens.js": "2 11e775cb5abea0ad",
  "assets/liquid-lens.js": "16 d35ec858c772f626",
  "assets/pages/tables.js": "11 67edc6dc5c44bb66",
  "assets/pages/tables-data.js": "7 bff742e3c5ac316b",
  "assets/pages/tables-drawing.js": "7 16a75556b8c77d8e",
  "assets/pages/tables-operations.js": "8 a06b711ace18518d",
  "assets/pages.js": "21 05ea086287b95af9",
  "assets/help-centre.js": "9 94d6d9a75d80776a",
  "assets/account-plan.js": "7 20868d0bd4608e83",
  "assets/account.js": "49 c1396df14ba6228a",
  "assets/account-actions.js": "6 568e170c1b329796",
  "assets/data-export.js": "1 66ffc0473aec4d93",
  "assets/booking-share.js": "4 b734ce5e923a8cad",
  "assets/production-action-guard.js": "13 7a54b8dab14497c4",
  "assets/floorplan-core.js": "2062 eb7a2a009fe0f8a2",
  "assets/floorplan-live.js": "28 3f16afa344f7dcab",
  "assets/oppo-cards.js": "22 275bbe61fb58757c",
  "assets/home-top-sellers.js": "5 997e02875a89fa65",
  "assets/prep-forecast.js": "2 3b22505619fca12c",
  "assets/merchant-health.js": "6 2309729ecdbb3eae",
  "assets/merchant-health.css": "5 9f00058a9dddf78f",
  "assets/dashboard-pwa.js": "690 96893f0c7695ea54",
  "assets/dashboard-native.js": "5 52cdd8ad3877070e",
  "assets/pwa-update.js": "370 ffdf577cb9ef546f",
  "assets/caisse-skin.css": "12 a6298238843f7298",
  "assets/caisse-screens.css": "10 b189fcf94f823d60",
  "assets/caisse/menu-pills.css": "2 6fcbea938a34ec02",
  "assets/pos-mobile.css": "20 5052aa0cb5ea1863",
  "assets/caisse-motion.js": "9 bc4e39b2ec83412d",
  "assets/caisse-pwa.js": "717 45f49438b117d592",
  "assets/vendor/dexie.min.js": "1 2694f0f0758f6871",
  "assets/offline-db.js": "15 3455560cb7ec77b7",
  "assets/platform-kernel.js": "7 6cd6f61c374d9efd",
  "assets/platform-ops.js": "6 d27c66e4f9572aa9",
  "assets/platform-ops.css": "4 e5be035fc8ce664e",
  "assets/operations.js": "21 a72488c0da92a4d7",
  "assets/operations-ui.js": "43 877cdf1fbee7e6de",
  "assets/live-link/queue-store.js": "39 aebc66a934050f71",
  "assets/live-link/sale-identity.js": "4 7bf93e8c87e3b057",
  "assets/live-link/recovery-loader.js": "3 13213346c72931d9",
  "assets/live-link.js": "172 897d76d091b38842",
  "assets/expenses/index.js": "55 697a9366c7ee1686",
  "assets/expenses/engine.js": "19 57f6aaa58f5a5d7c",
  "assets/expenses/strings.js": "12 dd5b9cd2864c56b6",
  "assets/expenses/view.js": "21 fa3d1938b8e9b1f5",
  "assets/expenses/sheet.js": "34 b1036eba6f8baf6a",
  "assets/expenses/style.js": "8 d31952fabb27f19d",
  "assets/queue-recovery.js": "18 bf6debaf64b7316f",
  "assets/channel-sales.js": "17 c5500152805156c9",
  "assets/first-sale.js": "1 fb84d8e47bd3a410",
  "assets/day-report.js": "113 aa487ce2b795e053",
  "assets/day-report-archive.js": "7 eb02342d012f22ad",
  "assets/plan-request.js": "2 041bf2aefcbbf098",
  "assets/report.js": "12 ce1770ce42b19e16",
  "assets/day-report-dash.js": "104 cb7b7d2a371e6236",
  "assets/day-report-export.js": "37 f7e5a14a2a9c0248",
  "assets/month-report.js": "20 b4761cfd05a668a1",
  "assets/hours.js": "10 dce2ea88447e5c0c",
  "assets/hours-ui.js": "7 abcce28702f199ac",
  "assets/receipt.js": "73 7dbb30110c7d8dba",
  "assets/receipt-social.js": "7 3f7b74a8ab2e1c45",
  "assets/close-hours.js": "3 b6fd4d327285406d",
  "assets/receipt-country.js": "7 fe24f6e28821e01e",
  "assets/receipt-gift.js": "4 3015d6f6bde9153c",
  "assets/receipt-ui.js": "7 f766fadc700734b9",
  "assets/invoice.js": "32 74f5d4b54003a534",
  "assets/merchant-config.js": "323 1c7c34c004f709b7",
  "assets/kiwi-country.js": "10 7b8842ec5fa59ecf",
  "assets/entitlements.css": "10 c0d4054937ed9ba4",
  "assets/entitlements-v2.js": "9 4c41948240d2d79c",
  "assets/staff-roles.js": "8 fb5376cc8841e803",
  "assets/tenant-purge.js": "22 52a95a3b31afd312",
  "assets/dashboard-pin-vault.js": "7 c65ff3684a189b46",
  "assets/pairing-commit.js": "15 6de061c7ee12b006",
  "assets/till-tenant.js": "18 749f227e2d442915",
  "assets/identity.js": "18 35c57f90a8c68acb",
  "assets/caisse-link.js": "32 2292c71231df7155",
  "assets/device-access.js": "4 89fd20f5cab73203",
  "assets/operator-access.js": "5 1f4bd976116639a0",
  "assets/auth-guard.js": "3 b6a202bb800986aa",
  "assets/serveur/lang.js": "10 580c9e618d0d93fb",
  "assets/idle-lock.js": "2 2bf00e5cd40cdf5c",
  "assets/caisse-hardware.js": "23 6793b6f090e700b1",
  "assets/live-socket.js": "12 cad799d3fce07bd7",
  "assets/escpos.js": "42 6142dcf3e251dd9c",
  "assets/printer/transports.js": "26 d5438c242bf255e1",
  "assets/printer-bridge.js": "141 873c0cb1b36d2afb",
  "assets/printer/pairing-ui.js": "22 c1622f39d07b1a21",
  "assets/barcode.js": "7 00fd19c289e9af2b",
  "assets/scan-wedge.js": "1 f5b140fee5f04dc7",
  "assets/color-palette.js": "10 0f8666e7f8025517",
  "assets/boutique-catalog-till.js": "57 7782e8e1c96dc91f",
  "assets/boutique-catalog.js": "99 72289115c1fe2089",
  "assets/store-templates.js": "4 3cb977732d0c9fb3",
  "assets/promo-rules.js": "27 9851fb27796853f8",
  "assets/promos.js": "47 36394f0c8c97eb80",
  "assets/boutique-promos-dashboard.css": "12 bccf3e7011bee958",
  "assets/boutique-promos-dashboard.js": "73 5ee1ab831f52238c",
  "assets/caisse-lang.js": "448 3a0fe68af29417bc",
  "assets/venue-store.js": "11 55725ec97c6cb4c3",
  "assets/discount-policy.js": "7 66740f6f271e92d8",
  "assets/till-policy-settings.js": "3 8bc7fcb6124f88dd",
  "assets/merchant-policies.js": "4 0aa5b16f7d983365",
  "assets/menu-promos.js": "32 e6cefaf240ae54fc",
  "assets/retail-balances.js": "37 948c6c9ddaddeb87",
  "assets/retail-settle.js": "3 fa34d9dcf9981596",
  "assets/credit-book/till-credit.js": "36 92bffa58df9fec4e",
  "assets/credit-book/statement.js": "2 5ab621957b9facf3",
  "assets/retail-sale-hold.js": "10 ef8972d9dbfdf980",
  "assets/repeat-sale-guard.js": "7 f18a8b2aec3f3f83",
  "assets/delivery-collect.js": "4 c7482a21636851d6",
  "assets/inventory-ledger.js": "31 d2d1935fd6db7b73",
  "assets/maison-stock-movements.js": "47 3af95dfe98aaf3f8",
  "assets/caisse-stock-sync.js": "11 f068f6cc93307987",
  "assets/pos-inventory-count.js": "65 6b7c48a9cbfce14b",
  "assets/stock/strings.js": "40 0ef38f10d796e657",
  "assets/stock.js": "243 8db0084cd724a68a",
  "assets/stock/loss.js": "9 f2658f1a26d4c4ec",
  "assets/stock/counts.js": "17 5984dec51fa28ac7",
  "assets/stock/purchasing.js": "36 07a5fb47bc135360",
  "assets/stock/intake.js": "25 e91bf6137db8ab0d",
  "assets/stock/photo.js": "2 ac383672fe16c958",
  "assets/stock/catalog.js": "19 fd040d2f8fe2433f",
  "assets/stock/import.js": "5 0c84fc4bbff04cf3",
  "assets/stock/suppliers.js": "8 908c3a1180101e4c",
  "assets/stock/forecast.js": "3 cd91f5e0aaca5242",
  "assets/cost.js": "29 c2c4663b1b658d43",
  "assets/delivery.js": "30 8d1d6a78fe8fec8b",
  "assets/find-bar.mjs": "2 10383d3bd066575a",
  "assets/charges-engine.js": "12 c5cf05d454163944",
  "assets/charges.js": "23 36e5a9e06e669dff",
  "assets/packaging-setup.js": "29 a1b18500e619eb36",
  "assets/margin-steps-view.js": "10 68351368dc527bd2",
  "assets/clients-store.js": "80 948ed4510ead2bbb",
  "assets/clients-book.js": "107 4ad2fb24d2f8edd0",
  "assets/clients-book/whatsapp-tab.js": "10 37a2aef46e6a64d5",
  "assets/loyalty-gift-steps.js": "1 39189a62efe14ac0",
  "assets/clients-directory.js": "74 2cf079ac4406e064",
  "assets/client-filters.js": "6 35d6d0f189b60695",
  "assets/client-merge.js": "1 6341e5b913c4a394",
  "assets/customer-retention.js": "28 eeb808a728a5c888",
  "assets/price-lists.js": "6 852af4010004785b",
  "assets/client-cheques.js": "1 5d63378ea0a74007",
  "assets/menu-catalog.js": "54 021dc2a4a4960949",
  "assets/stock-identity.js": "4 59ef0045dad2ecd9",
  "assets/restaurant-recipes.js": "36 bac4471adee44aea",
  "assets/menu-option-stock.js": "4 6501135912e67931",
  "assets/restaurant-units.js": "2 03a4739910a8c154",
  "assets/employee-live.js": "727 0e4fee3110638457",
  "assets/serveur/my-commission.js": "1 d8e9cb7fea38589b",
  "assets/employee-planning.js": "39 e1b72ae2e8a598aa",
  "assets/employee-trade-shell.css": "4 6bd542196b531d17",
  "assets/employee-trade-shell.js": "11 47808eece5733ef1",
  "assets/planning-core.js": "17 13e2bd1be2b1d982",
  "assets/planning-ui.css": "30 b8960df6fa4bef45",
  "assets/briefing-items.css": "1 a9dd6430cb936adf",
  "assets/team/catalog.js": "2 350f4bd66643179f",
  "assets/team/job-labels.js": "5 f3b1cfe419a2e92c",
  "assets/team/merge.js": "5 18d548444d4e4fb1",
  "assets/team/advances.js": "2 f76e94faf3b7e159",
  "assets/field-merge.js": "15 08f60210aa6e6438",
  "assets/team.js": "394 afbe4c84368d3a42",
  "assets/team/profile-ui.js": "69 62d60b4103165adc",
  "assets/team-hours.js": "70 b0d1a0f6143148a9",
  "assets/menu-i18n.js": "12 ca615d8e2dc946ce",
  "assets/restaurant-menu/strings.js": "46 867fc383383998f7",
  "assets/restaurant-menu/recipes.js": "29 5d0015c81f24e98a",
  "assets/restaurant-menu/styles.js": "30 d65ff555ba7f32b6",
  "assets/restaurant-menu/fiche.js": "5 ac6e0981f20a4b25",
  "assets/restaurant-menu/packs.js": "2 d2313bb496b04837",
  "assets/restaurant-menu-workspace.js": "174 4a28dfd1d425e8b1",
  "assets/menu-promos-dashboard.js": "14 3e2bd35d81fb7832",
  "assets/catalog-import.js": "77 ab1522c6ecb61d2d",
  "assets/past-sales.js": "5 5ff49a481bab04df",
  "assets/ai-image-import.js": "10 42b1dad2803d741c",
  "assets/menu-scan-reader.js": "9 f994e650eaba8d66",
  "assets/menu-scan.js": "22 d12fc5b0bbe6227e",
  "assets/salle-scan.js": "16 74215e34d2696249",
  "assets/orderpro-publish.js": "11 b472497f74d2f956",
  "assets/orderpro-panel.js": "8 d34d08e6559ddeda",
  "assets/orderpro-inbox.js": "64 437872100049c39e",
  "assets/service-requests.js": "8 21b48f502453846b",
  "assets/owner-ask.js": "4 7dc486a08291a1a5",
  "assets/kitchen-relay.js": "29 eac561dacb2308b5",
  "assets/kitchen-print-queue.js": "62 8cf30b4c455814bc",
  "assets/food-production-print.js": "3 f427faa4d28e0940",
  "assets/pos-sale.js": "49 61bd30083d75b435",
  "assets/pos-dispatch.js": "956 b0f779834c78e332",
  "assets/retail-scan.css": "14 32d5bb221c8c0c2a",
  "assets/retail-balances.css": "9 550034a9c2387e8b",
  "assets/vendor/zxing-browser.min.js": "1 066bc34edfcdd4a3",
  "assets/kit/haptics.js": "20 8f669544b5ef5131",
  "assets/kit/calm-repaint.js": "7 78dd9f059b54a321",
  "assets/icons/material/sprite.till.svg": "22 9b0aebe77c285a14",
  "assets/kit/tokens-2027.css": "5 4d4a22591ce0ae54",
  "assets/kit/kit.css": "83 823f64e5f8f41c93",
  "assets/pos-boutique-2027.css": "48 2adeb4d40864f195",
  "assets/pos-maison-2027.css": "34 9326b26604bc8f06",
  "assets/pos-epicerie-2027.css": "3 ae88fd118a67f29a",
  "assets/caisse-more-2027.css": "8 a04a530a34668e73",
  "assets/caisse-options-2027.css": "5 3f24c516f4da8f88",
  "assets/caisse-phone.css": "34 863ee85f3d359098",
  "assets/caisse-phone.js": "21 26cca975542cd156",
  "assets/pos-maison/kit-2027.js": "28 236e7bf03da39ec3",
  "assets/kit/strings/kit.fr.js": "6 6da226d1f3ba9962",
  "assets/kit/strings/kit.en.js": "6 2737db40f9a43250",
  "assets/kit/strings/kit.ar.js": "7 b01f71140657b965",
  "assets/kit/strings/till.fr.js": "41 22d70c92bca49a6b",
  "assets/kit/strings/till.en.js": "39 9f188f4fb8c42e5f",
  "assets/kit/strings/till.ar.js": "39 b7fb2cc172781100",
  "assets/kit/strings.js": "2 3d152ebec64732e2",
  "assets/kit/format.js": "3 4355e280bf7ef751",
  "assets/kit/business-day.js": "4 0d62b1ddf899cd27",
  "assets/kit/core.js": "7 dd8d71a4b186be1a",
  "assets/kit/overlays.js": "10 3a325c0bc76456c7",
  "assets/kit/pin.js": "8 7623c76aeb9ccbf4",
  "assets/kit/pin-flow.js": "15 dc2984660b200f0f",
  "assets/kit/till-pin.js": "12 e3f0a74e29fff1c1",
  "assets/icons/material/sprite.access.svg": "1 9d905440a18ad956",
  "assets/kit/strings/onboarding.fr.js": "1 cdcb4e3ecf40f18f",
  "assets/kit/strings/onboarding.en.js": "1 33578fed2da3d81a",
  "assets/kit/strings/onboarding.ar.js": "1 53d27a1f3e2be6fa",
  "assets/kit/access-reset.js": "1 52af274db2ec907a",
  "assets/icons/material/sprite.team.svg": "1 f4c4fc4f275af9c7",
  "assets/kit/strings/team.fr.js": "2 a68d039544744c02",
  "assets/kit/strings/team.en.js": "2 af19f28e0f38d113",
  "assets/kit/strings/team.ar.js": "2 24d207d4cfda76cb",
  "assets/kit/team-pin.js": "5 35326c1ec13bd467",
  "assets/kit/team-split.js": "2 31f1839425f6f47f",
  "assets/icons/material/sprite.kds.svg": "2 34c777e2aa5a3716",
  "assets/kit/strings/kds.fr.js": "4 67975d6a33747aa9",
  "assets/kit/strings/kds.en.js": "4 ba0cce49fc7a8478",
  "assets/kit/strings/kds.ar.js": "4 0b83db084462d982",
  "assets/kit/controls/button.js": "2 b854302c55e9fcae",
  "assets/kit/kds.js": "17 ec33fe5f2f881340",
  "assets/kit/kds-board.js": "3 73ec5642956f4380",
  "assets/kit/controls/chip.js": "1 fa40e74fbdd7dcf6",
  "assets/kit/controls/keypad.js": "7 07d7feec8fdca435",
  "assets/kit/controls/stepper.js": "1 6ae09dff8ef1c2c7",
  "assets/kit/controls/switch.js": "1 c871f522a8ee8d39",
  "assets/kit/elements.js": "4 abe1d32fee937a33",
  "assets/kit/layout.js": "2 660f181c4c4659d1",
  "assets/kit/nav.js": "14 fe643fb1cfdbeafc",
  "assets/kit/till.js": "88 08bde3adbb22a940",
  "assets/kit/till-frame.js": "24 4f2d736d730819b1",
  "assets/kit/till-attendance.js": "2 eed4fd6997e6fcd8",
  "assets/kit/till-online.js": "9 2a394065f22bff8e",
  "assets/kit/till-z.js": "10 ed4025e4be0c0546",
  "assets/retail-scan.js": "15 6713a7d88e12562b",
  "assets/caisse-dna.css": "11 aa97e70260a780cc",
  "assets/caisse-dna.js": "3 86ee913757e17c16",
  "assets/pos-mobile.js": "11 74cd86f628ef1e4c",
  "assets/pos-workspaces.css": "10 e15601695544de7e",
  "assets/pos-workspaces.js": "12 8435d121c093a074",
  "assets/pos-boutique.css": "764 cda34fa8ebdf55a4",
  "assets/pos-boutique/sales.js": "653 0ece9618b0ab68dd",
  "assets/retail-photos.js": "8 7aff6baa82e72d8d",
  "assets/retail-pages.js": "1 1698f36dc0646314",
  "assets/retail-icon-picker.js": "13 a5f0655b36031908",
  "assets/smart-inventory.js": "2 7b5edd7735f50156",
  "assets/pos-boutique/ticket-owner.js": "10 1e5282846ec5b624",
  "assets/pos-boutique/line-gestures.js": "91 d3944894b614b23e",
  "assets/pos-boutique/wholesale.js": "324 c8c1552c197a0cb3",
  "assets/pos-boutique/ticket-scan.js": "3 ddf5614086a87827",
  "assets/pos-boutique/avoir-edit.js": "3 af87d450e4d4ee9d",
  "assets/pos-boutique/gift-card.js": "12 9c57b2330647d881",
  "assets/wallet-link.js": "1 e1852673a2c8ac31",
  "assets/wallet-till.js": "8 31f54f49eb767c70",
  "assets/wallet-dashboard.js": "17 9de6a4276b2ae16a",
  "assets/loyalty-performance.js": "1 9c7c60768a223206",
  "assets/pos-boutique/till-clock.js": "2 49703036f82b6427",
  "assets/pos-boutique/avoir-undo.js": "35 48c7c1cd967fe631",
  "assets/pos-boutique/old-sales.js": "2 ba7fcb3c7aa34a16",
  "assets/pos-boutique/paid-share.js": "2 30ec6df3ff7d4a9a",
  "assets/pos-boutique/exch-combined.js": "415 3beee54d57c78d62",
  "assets/exchange-queue.js": "2 4b7585f3d725454b",
  "assets/pos-boutique/ticket-number.js": "9 4d6671ea87992447",
  "assets/pos-boutique/receipt-doc.js": "18 25711c8db28ad5ae",
  "assets/pos-boutique/price-list.js": "7 40cd3ebcd391655a",
  "assets/pos-boutique/cheque-sheet.js": "2 10005dea3d38e1f0",
  "assets/pos-boutique/z-split.js": "13 d1bcd2e451357313",
  "assets/pos-boutique/livraisons.js": "31 f2c1e8b85cbaa31f",
  "assets/pos-boutique/web-orders.js": "4 97dea3bb832ad338",
  "assets/pos-boutique/exchange.js": "10 c4c6f5a54cebf3ec",
  "assets/pos-boutique/label-picker.js": "130 199eb7619f62d1e4",
  "assets/pos-boutique/delivery-card.js": "13 e4519e9cf8aa5ae9",
  "assets/pos-boutique/ticket-remise.js": "91 51a6844df0707d92",
  "assets/pos-boutique/offered.js": "2 6979f4ed2a114030",
  "assets/pos-boutique/search.js": "132 7f8cdc68e584b65c",
  "assets/pos-boutique/inv-tools.js": "138 f714f873b8040bad",
  "assets/pos-boutique/inv-moves.js": "62 c3fd40beaac9bb88",
  "assets/pos-maison/inv-moves.js": "5 8e477160647ad9ca",
  "assets/pos-boutique/kit-2027.js": "43 a3c21c9147ebc8ec",
  "assets/pos-boutique/seller-day.js": "4 17cd1c3b3e667726",
  "assets/pos-boutique/card-check.js": "2 93437a9d9afb508c",
  "assets/pos-boutique/seller-pick.js": "2 f35ed167f53ecabc",
  "assets/pos-boutique/gift-ticket.js": "6 a65af40462a90513",
  "assets/pos-boutique/calm-typing.js": "1 5535ae9593814503",
  "assets/pos-boutique/checkout.js": "653 1defd41b0b5ab010",
  "assets/pos-boutique/inventory.js": "653 7a3f148250709f44",
  "assets/pos-boutique/sister-stock.js": "2 13ee8e72091c7ecd",
  "assets/pos-boutique.js": "764 de03e367666b6df4",
  "assets/pos-spa.css": "23 a6e57b450ef845a5",
  "assets/pos-spa.js": "23 f1ad796e49d5c590",
  "assets/pos-spa-cure-expiry.js": "3 3ddc70640a36cc54",
  "assets/pos-hotel.css": "55 f2e5368eeb318a6d",
  "assets/pos-hotel.js": "55 53f4af962e54f9c0",
  "assets/pos-hotel/stays-board.js": "11 2e9bde37a814730e",
  "assets/pos-fastfood.css": "20 e1526f142597c015",
  "assets/pos-fastfood.js": "20 d0d05e37d04855a5",
  "assets/pos-boulangerie.css": "16 d48c63cf718c896d",
  "assets/pos-boulangerie.js": "16 2e32d228af17aab1",
  "assets/pos-pizzeria.css": "12 2d1b72e9de0f6158",
  "assets/pos-pizzeria.js": "12 a7877ba4bd1f2f12",
  "assets/pos-traiteur.css": "21 0ee1a9144b7c1bcf",
  "assets/pos-traiteur.js": "21 f5cb201eeed54c0a",
  "assets/pos-foodtruck.css": "14 c089d192f7a59e64",
  "assets/pos-foodtruck.js": "14 32877d0d1d632d46",
  "assets/pos-epicerie.css": "69 6b42a0ea190c48bf",
  "assets/pos-epicerie.js": "69 96a985a4543b061a",
  "assets/pos-epicerie/carnet.js": "62 637b5f6d237af948",
  "assets/pos-epicerie/kit-2027.js": "1 676f4962d6f0bc75",
  "assets/till-price-list.js": "8 eca2ed9b2ea99d60",
  "assets/pos-pharmacie.css": "14 404a6c8de0ddfb51",
  "assets/pos-pharmacie.js": "14 cb162b68db09d655",
  "assets/pos-librairie.css": "23 aeba82adca327976",
  "assets/pos-librairie.js": "23 f72aae3a34c262db",
  "assets/pos-fleuriste.css": "20 4518f4ede7a8d60e",
  "assets/pos-fleuriste.js": "20 e433a7626141719b",
  "assets/pos-coiffure.css": "15 f9197cfd2564c46b",
  "assets/pos-coiffure.js": "15 db380d7c160b27c8",
  "assets/pos-gym.css": "16 e7ae39985ae477db",
  "assets/pos-gym.js": "16 29ab2a2f2c0a2dfb",
  "assets/pos-autre.css": "19 3eba812279e0f1a8",
  "assets/pos-autre.js": "19 dddbc15e5f1077c5",
  "assets/pos-maison.css": "479 73dd4321b68022a6",
  "assets/pos-maison/sales.js": "389 c056308c6bb7a64e",
  "assets/pos-maison/ticket-remise.js": "11 40b6bf7d39f58652",
  "assets/pos-maison/client-view.js": "6 f7b7ff48a118dd8d",
  "assets/pos-maison/checkout.js": "389 44056edaf619c5c2",
  "assets/pos-maison/delivery.js": "38 7fc5b1e2eabb8f5c",
  "assets/refund-split.js": "2 422d6def67a58025",
  "assets/pos-maison/inventory.js": "389 11c6fc5df928a2e6",
  "assets/pos-maison.js": "479 b73536377f26a991",
  "assets/caisse-pairing.js": "130 6dc29ec359b2e500",
  "assets/caisse-doctor.js": "3 7a0f2fc17092e0fd",
  "assets/pos-reprint.js": "54 4c5e0fa3b7ac5d3c",
  "assets/pressing-caisse.js": "145 449cd96a89045752",
  "assets/pressing-caisse.css": "145 d7e0afd81039930b",
  "assets/material-icons.js": "10 b4c88aaa8a822914",
  "assets/fonts/legacy-faces.css": "5 34cc00af8a47afcc",
  "assets/fonts/inter-tight-latin.woff2": "3 ef838c62f348e7f9",
  "assets/kiwi-newlogo.svg": "2 2c2f0964e9256f2b"
};
/* SUMS:end */
