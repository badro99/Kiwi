/* Kiwi Caisse · Clients et WhatsApp, un seul écran (propriétaire, 29 nov. 2026 :
 * « combine the wtsp and clients tab, do it nicely and add it to restaurants »).
 *
 * Script classique, chargé après clients-book.js. Le carnet clients (#kcb-root)
 * annonce chaque ouverture par l'évènement `kcb:open` ; on pose alors, dans sa
 * tête, un sélecteur à deux options, Clients et WhatsApp, avec la lentille du
 * kit (k-segmented). WhatsApp cache la bande de chiffres, la recherche et la
 * liste, et dessine à leur place les relances de pos-boutique/relances.js.
 *
 * Qui fournit les données. La caisse boutique écoute `kiwi:relances` et
 * dessine avec SES clients et SES avoirs (pos-boutique.js) ; ailleurs (le
 * restaurant), personne ne répond et l'écran importe relances.js lui-même,
 * avec le carnet partagé KiwiClients et sans avoirs : un restaurant n'en émet
 * pas. Même URL que l'import de pos-boutique.js, donc un seul module et un
 * seul état ; tools/clients-whatsapp-tab-test.mjs tient les deux tampons
 * ensemble (bump-stamp ne voit pas un import() dans un script classique).
 *
 * Un seul client (1er déc. 2026). La fiche client annonce `kcb:detail` ; on y
 * pose un bouton WhatsApp. Il ferme la fiche, ouvre l'onglet WhatsApp sur CE
 * client (relances.js › openOne, même module, même journal) et « Retour » ou
 * l'envoi rouvrent sa fiche.
 *
 * Fidélité. Le 29 nov. 2026 la carte de fidélité était entrée ici en troisième
 * option ; le propriétaire l'a renvoyée au tableau de bord le 30 nov. (« this
 * needs to be in dashboard instead ») : la carte se règle dans le tableau de
 * bord (features.js, éditeur assets/loyalty-gifts.js), la caisse ne garde que
 * Clients et WhatsApp. */
(function () {
  'use strict';

  var RELANCES = 'assets/pos-boutique/relances.js?v=20';
  var TABS = { clients: 'clients', whatsapp: 'whatsapp' };
  /* GENERATED SHARED KiwiPlanRules BEGIN */
  /* Copy of functions/api/_rules-plans.js made by tools/build-shared-rules.mjs. Edit the source, then run the tool. */
  var KiwiPlanRules = (function () {
    /* What each Kiwi plan offers, where the product has to enforce it.
     *
     * Loyalty+ (scorecard, 2 Dec 2026): the pricing lists it under Plus and the
     * product gated nothing. It is now one sentence, the same on the site, the
     * plan picker and here: the Wallet loyalty card (Apple and Google Wallet) and
     * the WhatsApp relances. The loyalty programme itself, the client records and
     * the credit book stay where the plans already put them.
     *
     * Only a shop whose plan is on file is held to it. A shop with no plan, or an
     * unknown one, keeps everything: the venue limit in functions/api/config.js
     * follows the same rule, and on 2 Dec 2026 six live shops had no plan set.
     * Pure: the server imports it, tools/build-shared-rules.mjs copies it into the
     * dashboard's Wallet section and the till's WhatsApp tab. */
    const PLAN_ORDER = ['basic', 'plus', 'pro', 'ultra', 'ultimate'];
    const OFFER_TIER = { loyaltyPlus: 'plus' };

    function planOffers(plan, explicit, offer) {
      const need = OFFER_TIER[offer];
      if (!need) return true;
      const rank = PLAN_ORDER.indexOf(String(plan || '').trim().toLowerCase());
      if (explicit !== true || rank < 0) return true;
      return rank >= PLAN_ORDER.indexOf(need);
    }
    return { PLAN_ORDER, OFFER_TIER, planOffers };
  })();
  /* GENERATED SHARED KiwiPlanRules END */
  /* Loyalty+ (carte Wallet et relances WhatsApp) vient avec Plus : un Basic déclaré lit pourquoi, la caisse n'a pas de choix de formule. */
  var HELD = 'Les relances WhatsApp font partie de Loyalty+, inclus à partir de la formule Plus. Le propriétaire change de formule depuis son tableau de bord.';
  function heldTill() { var c = window.KiwiConfig || {}; return !KiwiPlanRules.planOffers(c.plan, c.planExplicit === true, 'loyaltyPlus'); }
  var mod = null;   // relances.js, une fois chargé : openOne y vit
  var CHAT = 'M240-400h320v-80H240v80Zm0-120h480v-80H240v80Zm0-120h480v-80H240v80ZM80-80v-720q0-33 23.5-56.5T160-880h640q33 0 56.5 23.5T880-800v480q0 33-23.5 56.5T800-240H240L80-80Zm126-240h594v-480H160v525l46-45Zm-46 0v-480 480Z';   // Material Symbols « chat »

  function tr(s) { return window.KiwiCaisseLang ? window.KiwiCaisseLang.tr(s) : s; }
  function esc(x) { return String(x == null ? '' : x).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }

  function css() {
    if (document.getElementById('kcb-wa-css')) return;
    var s = document.createElement('style'); s.id = 'kcb-wa-css';
    s.textContent = ''
      + '#kcb-root .kcb-tabs{margin-inline-start:auto;align-self:flex-end;min-width:340px}'
      + '#kcb-root .kcb-tabs .kx-tabs{display:inline-flex}'
      + '#kcb-root .kcb-wa{display:none}'
      + '#kcb-root[data-kcb-tab="whatsapp"] :is(#kcb-add,#kcb-strip,.kcb-tools,#kcb-list){display:none}'
      + '#kcb-root[data-kcb-tab="whatsapp"] .kcb-wa{display:block}'
      /* L'écran des relances porte sa propre tête ; dans le carnet, le titre
         est déjà « Clients » et l'onglet dit WhatsApp. */
      + '#kcb-root .kcb-wa .wr{padding:0;max-width:none}'
      + '#kcb-root .kcb-wa .wr-head,#kcb-root .kcb-wa .wr-intro h2{display:none}'
      + '#kcb-root .kcb-wa .wr-intro p{margin-top:0}'
      + '#kcb-root .kcb-wa-held{margin:24px 0;max-width:56ch;line-height:1.5;color:var(--k-ink-2,#3A423E)}'
      + '.kcb-wa-one{display:inline-flex;align-items:center;gap:6px;min-height:40px;padding:0 14px;margin-inline-end:8px;border:0;border-radius:999px;background:var(--k-accent-tint,#E2EFE8);color:var(--k-accent-ink,#0B6E4F);font:inherit;font-size:14px;font-weight:600;cursor:pointer;flex:none}'
      + '.kcb-wa-one svg{width:18px;height:18px}.kcb-wa-one:focus-visible{outline:2px solid var(--k-accent,#0B6E4F);outline-offset:2px}'
      + '@media (max-width:900px){#kcb-root .kcb-tabs{order:3;flex:1 1 100%;margin-inline-start:0;min-width:0}#kcb-root .kcb-top{flex-wrap:wrap}}';
    document.head.appendChild(s);
  }

  function toast(msg, ms) {
    var stack = document.getElementById('toast-stack');
    if (!stack) return;
    var el = document.createElement('div'); el.className = 'toast';
    el.innerHTML = '<div style="font-weight:600">' + esc(msg) + '</div>';
    stack.appendChild(el);
    setTimeout(function () { el.classList.add('fade'); }, Math.max(1200, (ms || 2500) - 300));
    setTimeout(function () { el.remove(); }, ms || 2500);
  }

  function paired() { try { return JSON.parse(localStorage.getItem('kiwiPairedVenue') || 'null'); } catch (_) { return null; } }

  /* Les données du restaurant (et de tout métier qui ne répond pas). */
  function sharedDeps() {
    var env = window.KiwiEnv;
    return {
      esc: esc,
      icons: function () { try { if (window.lucide) window.lucide.createIcons(); } catch (_) {} },
      toast: toast,
      slug: function () { var pv = paired(); try { return String((pv && pv.merchant) || localStorage.getItem('kiwiLiveMerchant') || ''); } catch (_) { return ''; } },
      demo: !(env && typeof env.isReal === 'function' && env.isReal()),
      avoirs: function () { return []; },
      noAvoirs: true,
      clients: function () { return window.KiwiClients && window.KiwiClients.list ? window.KiwiClients.list() : []; },
      shop: function () { var pv = paired(); return (pv && pv.name) || ''; },
    };
  }

  function mountWhatsApp(root, el) {
    if (heldTill()) { el.innerHTML = '<p class="kcb-wa-held">' + esc(tr(HELD)) + '</p>'; return; }
    var ask = new CustomEvent('kiwi:relances', { detail: { el: el, handled: false } });
    document.dispatchEvent(ask);
    if (ask.detail.handled) return;
    /* Hors ligne sans copie du module : on rend la liste plutôt qu'un vide. */
    import(new URL(RELANCES, document.baseURI).href)
      .then(function (m) { mod = m; m.relancesView(el, sharedDeps()); })
      .catch(function () { choose(root, TABS.clients); });
  }

  function choose(root, tab) {
    if (tab === TABS.clients && mod) mod.openOne(null);
    root.setAttribute('data-kcb-tab', tab);
    var seg = root.querySelector('.kcb-tabs k-segmented');
    if (seg && seg.getAttribute('value') !== tab) seg.setAttribute('value', tab);
    root.querySelectorAll('.kcb-tabs .kx-tab').forEach(function (b) {
      var on = b.getAttribute('data-kcb-tab') === tab;
      b.classList.toggle('on', on); b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    var wa = root.querySelector('.kcb-wa');
    if (tab === TABS.whatsapp && wa) mountWhatsApp(root, wa);
    var scroll = root.querySelector('.kcb-scroll');
    if (scroll) scroll.scrollTop = 0;
  }

  function tabsHtml() {
    var opts = [[TABS.clients, tr('Clients')], [TABS.whatsapp, 'WhatsApp']];
    if (window.customElements && window.customElements.get('k-segmented')) return '';
    return '<div class="kx-tabs" role="tablist" aria-label="' + esc(tr('Clients')) + '">'
      + opts.map(function (o) {
        return '<button type="button" class="kx-tab" role="tab" data-kcb-tab="' + o[0] + '">' + esc(o[1]) + '</button>';
      }).join('') + '</div>';
  }

  function wire(root) {
    var top = root.querySelector('.kcb-top'), page = root.querySelector('.kcb-page');
    if (!top || !page || top.querySelector('.kcb-tabs')) return;
    css();
    var holder = document.createElement('div'); holder.className = 'kcb-tabs';
    holder.innerHTML = tabsHtml();
    if (!holder.firstChild) {
      var seg = document.createElement('k-segmented');
      seg.setAttribute('label', tr('Clients'));
      seg.options = [{ value: TABS.clients, label: tr('Clients') }, { value: TABS.whatsapp, label: 'WhatsApp' }];
      seg.setAttribute('value', TABS.clients);
      holder.appendChild(seg);
      seg.addEventListener('kiwi:action', function (e) {
        var d = e.detail || {};
        if (d.action === 'k.segmented.select' && d.value) choose(root, d.value.value);
      });
    } else {
      holder.addEventListener('click', function (e) {
        var b = e.target.closest('[data-kcb-tab]');
        if (b) choose(root, b.getAttribute('data-kcb-tab'));
      });
    }
    var add = top.querySelector('#kcb-add');
    top.insertBefore(holder, add || null);
    var wa = document.createElement('div'); wa.className = 'kcb-wa';
    page.appendChild(wa);
    choose(root, TABS.clients);
  }

  /* Le même module que l'onglet (même URL, donc même état et même journal). */
  function relances() {
    if (mod) return Promise.resolve(mod);
    var url = new URL(RELANCES, document.baseURI).href;
    return import(url).then(function (m) { mod = m; return m; });
  }

  /* La fiche d'un client : « WhatsApp » ouvre l'écran des relances sur lui seul. */
  document.addEventListener('kcb:detail', function (e) {
    var sheet = e.target, c = e.detail && e.detail.client, root = document.getElementById('kcb-root');
    var head = sheet && sheet.querySelector && sheet.querySelector('.kcb-dhead');
    if (!c || !c.id || !String(c.phone || '').trim() || !root || !head || head.querySelector('.kcb-wa-one')) return;
    css();
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'kcb-wa-one'; b.setAttribute('data-kcb-wa-one', '');
    b.innerHTML = '<svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="' + CHAT + '"/></svg><span></span>';
    b.querySelector('span').textContent = tr('WhatsApp');
    head.insertBefore(b, head.querySelector('#kcb-d-close'));
    b.onclick = function () {
      relances().then(function (m) {
        wire(root);
        sheet.style.display = 'none';
        m.openOne(c, function () {
          choose(root, TABS.clients);
          if (window.KiwiClientsBook && window.KiwiClientsBook.detail) window.KiwiClientsBook.detail(c.id);
        });
        choose(root, TABS.whatsapp);
      }).catch(function () { toast(tr('Impossible d’ouvrir WhatsApp sur cet appareil.'), 4000); });
    };
  });

  document.addEventListener('kcb:open', function (e) {
    var root = e.target;
    if (root && root.id === 'kcb-root') wire(root);
  });
})();
