/* L'épicerie sur la caisse 2027 (spec §18.3, « Business-type tills ») : le rail du kit.
 *
 * Même principe que la boutique (pos-boutique/kit-2027.js) : rien de la caisse
 * livrée n'est réécrit. Le rail sombre de l'épicerie reste dans le DOM avec
 * tous ses boutons ; un <k-rail> de 88 px se pose devant lui, et chaque tap
 * clique le bouton LIVRÉ (son écouteur, son switchView, son verrou). Ce que
 * d'autres modules ajoutent au rail livré (Suivi opérationnel, Clients, la
 * langue, Rafraîchir) reste au même endroit : « Plus » ouvre le rail livré en
 * tiroir, sur son fond sombre d'origine, donc rien n'est repeint en blanc sur
 * blanc. La peinture du reste est dans pos-epicerie-2027.css.
 *
 * Kit absent (pas de <k-rail>) ou caisse hors peau 2027 : on rend false et la
 * caisse livrée reste exactement telle quelle. Le téléphone (≤ 860 px) garde
 * son tiroir à burger (pos-mobile.css) : le rail du kit y est éteint. */
(function () {
  'use strict';
  var D = window.KiwiPosDispatch;
  if (!D) return;
  var MAIN = [['caisse', 'barcode_scanner'], ['carnet', 'menu_book'], ['stock', 'inventory_2'], ['journee', 'today']];
  function tr(s) { try { return (window.KiwiCaisseLang && window.KiwiCaisseLang.tr && window.KiwiCaisseLang.tr(s)) || s; } catch (_) { return s; } }
  function on() { return document.documentElement.getAttribute('data-skin-2027') === 'till' && !!window.customElements && !!customElements.get('k-rail'); }

  D.epicerieKit2027 = function (root) {
    if (!root || !on()) return false;
    var shipped = root.querySelector(':scope > .ep-rail');
    if (!shipped) return false;
    var old = root.querySelector(':scope > #ep-kit-rail');
    if (old) old.remove();   // un remontage (changement de marchand) repart de zéro
    root.classList.add('ep-k');
    var box = document.createElement('div');
    box.id = 'ep-kit-rail';
    var rail = document.createElement('k-rail');
    rail.setAttribute('label', tr('Épicerie'));
    box.appendChild(rail);
    root.insertBefore(box, shipped);
    var scrim = document.createElement('div');
    scrim.className = 'ep-k-scrim';
    root.insertBefore(scrim, shipped.nextSibling);

    var sig = '';
    function moreOpen() { return root.classList.contains('ep-k-more'); }
    function setMore(v) { root.classList.toggle('ep-k-more', !!v); paint(); }
    function badge(id) {
      var b = root.querySelector('#ep-badge-' + id);
      var n = b && b.style.display !== 'none' ? parseInt(String(b.textContent).replace(/[^\d]/g, ''), 10) : 0;
      return n > 0 ? n : 0;
    }
    function paint() {
      var items = [];
      MAIN.forEach(function (r) {
        var b = root.querySelector('.ep-nav-it[data-ep-view="' + r[0] + '"]');
        if (!b) return;
        var lab = b.querySelector('span');
        items.push({ id: r[0], icon: r[1], label: ((lab && lab.textContent) || r[0]).trim(), badge: badge(r[0]), badgeTone: r[0] === 'stock' ? 'warning' : undefined });
      });
      var open = moreOpen();
      items.push(open ? { id: 'more', icon: 'close', label: tr('Moins') } : { id: 'more', icon: 'more_horiz', label: tr('Plus') });
      var net = root.querySelector('#ep-net');
      var off = !!(net && net.classList.contains('is-off'));
      var q = net && net.querySelector('.ep-net-queue');
      var queued = q ? parseInt(q.textContent, 10) || 0 : 0;
      var label = net ? ((net.querySelector('.ep-net-label') || {}).textContent || '').trim() : '';
      var vn = root.querySelector('.ep-venue-name');
      var who = (window.KiwiStaff && window.KiwiStaff.name) || ((vn && vn.textContent) || '').trim() || 'Kiwi';
      var footer = { cashier: who };
      if (off || queued) footer.sync = { icon: off ? 'wifi_off' : 'sync_alt', tone: off ? 'danger' : undefined, label: label, badge: queued || 0 };
      var cur = root.querySelector('.ep-nav-it.on');
      var value = (cur && cur.dataset.epView) || 'caisse';
      var s = JSON.stringify([items, footer, value]);
      if (s === sig) return;   // un repeint identique ne reconstruit pas le rail sous le doigt
      sig = s;
      rail.items = items;
      rail.footer = footer;
      rail.setAttribute('value', value);
    }

    rail.addEventListener('kiwi:action', function (e) {
      var d = e.detail || {};
      if (d.action === 'k.rail.cashier') { e.stopPropagation(); var lk = root.querySelector('#ep-lock'); if (lk) lk.click(); return; }
      if (d.action === 'k.rail.sync') { e.stopPropagation(); var nt = root.querySelector('#ep-net'); if (nt) nt.click(); return; }
      if (d.action !== 'k.rail.select') return;
      e.stopPropagation();
      var id = d.id == null ? '' : String(d.id);
      if (id === 'more') { setMore(!moreOpen()); return; }
      var b = root.querySelector('.ep-nav-it[data-ep-view="' + id + '"]');
      if (b) b.click();
      setMore(false);
    });
    scrim.addEventListener('pointerdown', function (e) { e.preventDefault(); setMore(false); });
    /* Un geste dans le tiroir fait son travail puis le referme. */
    shipped.addEventListener('click', function (e) {
      if (moreOpen() && e.target.closest && e.target.closest('button, a, [role="button"]') && !e.target.closest('.kcl, [data-kcl-host]')) setTimeout(function () { setMore(false); }, 0);
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && moreOpen()) setMore(false); });
    /* La vue, les pastilles et l'état du réseau vivent dans le rail livré :
       le kit les relit quand ils bougent, sans toucher au code du métier. */
    if (window.MutationObserver) new MutationObserver(paint).observe(shipped, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'style'] });
    paint();
    return true;
  };
})();
