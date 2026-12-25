/* Le stock suit la vente, sur tous les écrans du magasin.
 *
 * Le serveur annonce chaque écriture du catalogue (« catalog ») et du registre
 * de stock (« movements ») ; la ligne directe (assets/live-socket.js) le redit
 * ici par `kiwi:request-wake`. Les autres écrans attendaient leur tour : jusqu'à
 * 39 s dans l'inventaire du patron et 36 s sur une seconde caisse, mesurées le
 * 24 déc. 2026.
 *
 * Une relecture à la fois, et espacées : une rafale de ventes n'en demande pas
 * dix. Pour le catalogue, l'écart suit ce qu'a coûté la dernière lecture : deux
 * secondes d'habitude, dix ou vingt pour 2,8 Mo sur un vieil iPad (Vogue).
 * L'appareil qui vient d'écrire reçoit « same », quelques octets.
 *
 * Sans ligne directe rien ne change : les relectures régulières de
 * assets/inventory-ledger.js et assets/boutique-catalog.js restent là. */
(function () {
  'use strict';
  var LEDGER_GAP = 1000, SHELF_GAP = 2000, SHELF_GAP_MAX = 20000;
  var timers = {}, last = {}, shelfGap = SHELF_GAP;

  function soon(key, gap, read) {
    if (timers[key]) return;
    timers[key] = setTimeout(function () {
      timers[key] = null;
      last[key] = Date.now();
      if (!document.hidden) read();   // cachée, la page relira à son retour : la ligne se rouvre et réveille tout le monde
    }, Math.max(0, (last[key] || 0) + gap - Date.now()));
  }

  function readLedger(again) {
    soon('ledger', LEDGER_GAP, function () {
      Promise.resolve(window.KiwiInventory.sync()).then(function (done) {
        if (!done && !again) readLedger(true);   // un tour était en route : un second prend ce qu'il a manqué
      });
    });
  }

  function readShelf() {
    soon('shelf', shelfGap, function () {
      var at = Date.now(), reading = window.KiwiBoutiqueCatalog.freshen();
      if (!reading) { last.shelf = 0; setTimeout(readShelf, 600); return; }   // un envoi part : on relit après lui
      reading.then(function () { shelfGap = Math.min(SHELF_GAP_MAX, Math.max(SHELF_GAP, (Date.now() - at) * 8)); });
    });
  }

  /* Tant que la ligne annonce les mouvements, ou page cachée, le tour régulier du
   * registre n'est qu'un filet de deux minutes. Un mouvement qui attend de
   * partir garde les vingt secondes. */
  function keepPace() {
    var poll = window.KiwiPoll, ledger = window.KiwiInventory;
    if (!ledger || !ledger.pace) return;
    var told = !!(poll && poll.pushed && poll.pushed());
    ledger.pace((told || document.hidden) && !ledger.pending() ? 120000 : 20000);
  }

  function wake(e) {
    var said = e && e.detail;
    if (!said || said.source !== 'socket') return;   // un geste local ne dit rien du stock
    var about = function (name) { return !said.features || said.features.indexOf(name) >= 0; };
    if (window.KiwiInventory && window.KiwiInventory.sync && about('movements')) readLedger();
    if (window.KiwiBoutiqueCatalog && window.KiwiBoutiqueCatalog.freshen && about('catalog')) readShelf();
    keepPace();
  }
  document.addEventListener('kiwi:request-wake', wake);
  setInterval(keepPace, 20000);
  wake({ detail: { source: 'socket' } });   // chargé quand la ligne vient de s'ouvrir : ce qui a bougé avant elle se relit ici
})();
