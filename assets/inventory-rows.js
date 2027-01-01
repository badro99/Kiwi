/* Kiwi · assets/inventory-rows.js · l'inventaire du tableau de bord, 80 articles à la fois.
 *
 * Toute la liste d'un coup, c'était 60 000 éléments pour 4 947 articles, refaits à chaque
 * vente de la caisse : un PC de 4 Go n'y arrivait plus (épicerie de Guelmim, 1er janvier
 * 2027). La suite s'ajoute en descendant. Un redessin sur les mêmes filtres garde ce qui
 * est déjà déroulé, donc la place où l'on lit ; un autre filtre repart du début. */
(function () {
  'use strict';
  var STEP = 80, AHEAD = 1500, key = '', shown = STEP, all = [], draw = null;

  function first(products, filters, drawOne) {
    var k = filters.join('|');
    if (k !== key) { key = k; shown = STEP; }
    all = products; draw = drawOne;
    return products.slice(0, shown).map(drawOne).join('');
  }
  document.addEventListener('scroll', function () {
    if (!draw || shown >= all.length) return;
    var box = document.querySelector('#bqx-grid > .bqx-list, #bqx-grid > .bqx-grid');
    if (!box || box.getBoundingClientRect().bottom > window.innerHeight + AHEAD) return;
    box.insertAdjacentHTML('beforeend', all.slice(shown, shown += STEP).map(draw).join(''));
  }, { capture: true, passive: true });

  document.addEventListener('kiwi:inventory-rows', function (e) { var d = e.detail; d.html = first(d.products, d.filters, d.one); });
})();
