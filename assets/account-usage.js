/* Kiwi · ce que le commerce affiché contient vraiment, pour « Mon Kiwi » (assets/account.js).
 *
 * Ces nombres se lisaient dans les clés de l'appareil : une fiche de réglages valait « 1 fiche client », les six
 * rubriques d'un agenda vide valaient « 6 réservations », et une carte de dix plats valait zéro. Chacun vient
 * maintenant du magasin qui tient la donnée, pour le commerce à l'écran. Ce qui n'a pas encore été lu vaut null :
 * ni « utilisé », ni « encore muet ».
 * tools/account-usage-test.mjs */
(function () {
  'use strict';
  const count = (read) => { try { const L = read(); return Array.isArray(L) ? L.filter((x) => x && !x.archived && !x.deleted).length : null; } catch (_) { return null; } };
  const trade = () => { try { return String(window.KiwiVenue.getVenueType() || '').toLowerCase(); } catch (_) { return ''; } };
  window.KiwiAccountUsage = {
    /* un commerce vend un catalogue, pas une carte : c'est lui qui se compte */
    menu: () => (/^(boutique|maison|epicerie|pharmacie|librairie|fleuriste|autre)$/.test(trade()) ? count(() => window.KiwiBoutiqueCatalog.listProducts()) : 0) || count(() => window.KiwiMenuStore.items()) || count(() => window.KiwiMenu.items()) || 0,
    /* une boutique tient un inventaire, une cuisine tient un stock */
    stock: () => count(() => { const V = window.KiwiVenue, v = V.getCurrentVenueData() || {}; return V.getInventory(v.id || v.slug || v.key); }) || count(() => window.KiwiStockOperatingDay.catalogue()),
    clients: () => count(() => window.KiwiClients.list()),
    bookings: () => count(() => window.KiwiReservations.get().bookings)
  };
})();
