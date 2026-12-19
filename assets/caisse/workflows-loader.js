/* Owner: caisse workflow loading, before caisse-app.js startup.
 * Exposes stock and order-review entry points until their owners replace them.
 * Requires kiwi-caisse.html's data-caisse-script/data-caisse-lazy registry.
 * Eager declarations keep the classic global scope and parser order; the
 * inventory and order-review drawers load once on first use, with retry after a load failure.
 */
(function () {
  var loading = Object.create(null);
  function load(owner) {
    if (!loading[owner]) {
      loading[owner] = new Promise(function (resolve, reject) {
        var script = document.createElement('script');
        script.src = document.querySelector('[data-caisse-lazy="' + owner + '"]').getAttribute('href');
        script.onload = function () { if (owner === 'inventory') keepStockRouter(); resolve(); };
        script.onerror = function () { script.remove(); delete loading[owner]; reject(new Error('Caisse ' + owner + ' load failed')); };
        document.head.appendChild(script);
      });
    }
    return loading[owner];
  }
  function openWorkflow(owner, name, receiver, args) {
    return load(owner).then(function () { return window[name].apply(receiver, args); });
  }
  /* Stock en photos (features.stockPictures, God mode, restaurant) : le bouton Stock et la
     réception ouvrent l'écran en photos, qui remplace l'ancien tout entier. */
  /* L'interrupteur arrive avec la configuration (merchant-config.js annonce `kiwi-config`
     sur document, à chaque chargement et changement d'établissement). Gardé sur l'appareil
     pour qu'un démarrage hors ligne ouvre le même écran. */
  var STOCK_PICS_KEY = 'kiwiStockPictures';
  var stockPicturesOn = false;
  try { stockPicturesOn = localStorage.getItem(STOCK_PICS_KEY) === '1'; } catch (_) {}
  document.addEventListener('kiwi-config', function (e) {
    var f = e && e.detail && e.detail.features;
    stockPicturesOn = !!f && f.stockPictures === true;
    try { if (stockPicturesOn) localStorage.setItem(STOCK_PICS_KEY, '1'); else localStorage.removeItem(STOCK_PICS_KEY); } catch (_) {}
  });
  function stockPictures() { return stockPicturesOn; }
  /* inventory.js déclare openStock au niveau global : une fois chargé, il remplacerait ce
     routeur. On garde sa fonction à part et le routeur reste window.openStock. */
  var classicOpen = null;
  function keepStockRouter() {
    if (window.openStock !== routeStock) { classicOpen = window.openStock; window.openStock = routeStock; }
  }
  function openClassic(receiver, args) {
    if (classicOpen) return Promise.resolve(classicOpen.apply(receiver, args));
    return load('inventory').then(function () { return classicOpen.apply(receiver, args); });
  }
  function routeStock() {
    if (stockPictures()) return openWorkflow('stock-pictures', 'openStockPictures', this, arguments);
    return openClassic(this, arguments);
  }
  window.__openStockClassic = function () { return openClassic(this, arguments); };
  window.openStock = routeStock;
  window.closeStock = function () { return openWorkflow('inventory', 'closeStock', this, arguments); };
  window.openRecept = function () { return stockPictures() ? openWorkflow('stock-pictures', 'openStockPictures', this, [{ step: 'receive' }]) : openWorkflow('inventory', 'openRecept', this, arguments); };
  window.openOrderReviewModal = function () { return openWorkflow('orders', 'openOrderReviewModal', this, arguments); };
  window.closeOrderReviewModal = function () { return openWorkflow('orders', 'closeOrderReviewModal', this, arguments); };
  window.renderOrderReviewContent = function () { return openWorkflow('orders', 'renderOrderReviewContent', this, arguments); };
  /* Parser insertion preserves the old blocking scripts' global declarations,
     including bindings referenced synchronously by restored shifts. Keep this
     loader parser-inserted, never async/defer or invoked after page load. */
  document.querySelectorAll('[data-caisse-script]').forEach(function (link) {
    document.write('<scr' + 'ipt src="' + link.getAttribute('href') + '"></scr' + 'ipt>');
  });
})();
