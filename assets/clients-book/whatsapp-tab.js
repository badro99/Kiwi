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
 * Fidélité (propriétaire, 29 nov. 2026 : « it should be merged here as well »).
 * Le tableau de bord range la carte de fidélité avec les clients ; la caisse
 * aussi, en troisième option. On y règle la carte de visites et ses cadeaux
 * (un tiramisu à la 3e visite, un plat à la 10e) avec l'éditeur du tableau de
 * bord, assets/loyalty-gifts.js, chargé à la demande à la même URL que
 * features.js (le test tient les deux tampons ensemble). Enregistrer demande
 * un code manager ou propriétaire (window.requireManager de caisse-app.js) :
 * un caissier ne change pas seul ce que la maison offre. */
(function () {
  'use strict';

  var RELANCES = 'assets/pos-boutique/relances.js?v=16';
  var GIFTS = 'assets/loyalty-gifts.js?v=2';
  var TABS = { clients: 'clients', fidelite: 'fidelite', whatsapp: 'whatsapp' };
  /* Textes de l'onglet : le dictionnaire de la caisse (caisse-lang.js) est à
     sa taille maximale, l'onglet porte donc les siens, comme l'éditeur. */
  var STR = {
    fr: { tab: 'Fidélité', title: 'Votre carte de fidélité', lead: 'Choisissez ce que vos clients gagnent, visite après visite. Plusieurs cadeaux possibles : un dessert à la 3e visite, un plat à la 10e.',
      other: 'Votre programme actuel compte des points ou les achats d’un produit. Enregistrer cette carte le remplace par une carte de visites.',
      save: 'Enregistrer la carte', hint: 'Un code manager ou propriétaire est demandé.', auth: 'Modifier la carte de fidélité',
      saved: 'Carte de fidélité enregistrée', failed: 'La carte n’a pas pu être enregistrée', offline: 'L’éditeur n’a pas pu se charger. Vérifiez la connexion, puis rouvrez l’onglet.' },
    en: { tab: 'Loyalty', title: 'Your loyalty card', lead: 'Choose what your customers earn, visit after visit. You can offer several gifts: a dessert on the 3rd visit, a dish on the 10th.',
      other: 'Your current programme counts points or purchases of one product. Saving this card replaces it with a visit card.',
      save: 'Save the card', hint: 'A manager or owner code is required.', auth: 'Change the loyalty card',
      saved: 'Loyalty card saved', failed: 'The card could not be saved', offline: 'The editor could not load. Check the connection, then open the tab again.' },
    ar: { tab: 'الوفاء', title: 'بطاقة الوفاء', lead: 'اختر ما يربحه زبناؤك مع كل زيارة. يمكنك تقديم أكثر من هدية: حلوى في الزيارة الثالثة وطبق في العاشرة.',
      other: 'برنامجك الحالي يحسب النقاط أو مشتريات منتج واحد. حفظ هذه البطاقة يعوّضه ببطاقة زيارات.',
      save: 'حفظ البطاقة', hint: 'يلزم رمز المسيّر أو المالك.', auth: 'تعديل بطاقة الوفاء',
      saved: 'تم حفظ بطاقة الوفاء', failed: 'تعذّر حفظ البطاقة', offline: 'تعذّر تحميل المحرّر. تحقّق من الاتصال ثم افتح التبويب من جديد.' },
  };
  function lang() { var L = window.KiwiCaisseLang, l = L && typeof L.get === 'function' ? L.get() : 'fr'; return STR[l] ? l : 'fr'; }

  function tr(s) { return window.KiwiCaisseLang ? window.KiwiCaisseLang.tr(s) : s; }
  function esc(x) { return String(x == null ? '' : x).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }

  function css() {
    if (document.getElementById('kcb-wa-css')) return;
    var s = document.createElement('style'); s.id = 'kcb-wa-css';
    s.textContent = ''
      + '#kcb-root .kcb-tabs{margin-inline-start:auto;align-self:flex-end;min-width:340px}'
      + '#kcb-root .kcb-tabs .kx-tabs{display:inline-flex}'
      + '#kcb-root .kcb-wa{display:none}'
      + '#kcb-root .kcb-loy{display:none}'
      + '#kcb-root:is([data-kcb-tab="whatsapp"],[data-kcb-tab="fidelite"]) :is(#kcb-add,#kcb-strip,.kcb-tools,#kcb-list){display:none}'
      + '#kcb-root[data-kcb-tab="whatsapp"] .kcb-wa{display:block}'
      + '#kcb-root[data-kcb-tab="fidelite"] .kcb-loy{display:block;max-width:820px;padding-top:8px}'
      + '#kcb-root .kcb-loy-head h3{margin:0 0 6px;font-size:20px;font-weight:600;letter-spacing:-.01em}'
      + '#kcb-root .kcb-loy-head p{margin:0 0 24px;color:var(--n-500,#6f6c65);font-size:15px;line-height:1.5;max-width:60ch}'
      + '#kcb-root .kcb-loy-note{margin:0 0 20px;padding:12px 16px;border-radius:12px;background:rgba(11,110,79,.07);font-size:14px;line-height:1.45}'
      + '#kcb-root .kcb-loy-foot{display:flex;align-items:center;gap:16px;flex-wrap:wrap;margin-top:28px}'
      + '#kcb-root .kcb-loy-foot .kcb-btn{flex:none;padding:14px 24px}'
      + '#kcb-root .kcb-loy-hint{font-size:13px;color:var(--n-500,#6f6c65)}'
      + ':is(html[data-theme="dark"],html[data-caisse-theme="dark"]) #kcb-root :is(.kcb-loy-head p,.kcb-loy-hint){color:#a3b8ad}'
      + ':is(html[data-theme="dark"],html[data-caisse-theme="dark"]) #kcb-root .kcb-loy-note{background:rgba(125,242,176,.08)}'
      /* L'écran des relances porte sa propre tête ; dans le carnet, le titre
         est déjà « Clients » et l'onglet dit WhatsApp. */
      + '#kcb-root .kcb-wa .wr{padding:0;max-width:none}'
      + '#kcb-root .kcb-wa .wr-head,#kcb-root .kcb-wa .wr-intro h2{display:none}'
      + '#kcb-root .kcb-wa .wr-intro p{margin-top:0}'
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
    var ask = new CustomEvent('kiwi:relances', { detail: { el: el, handled: false } });
    document.dispatchEvent(ask);
    if (ask.detail.handled) return;
    /* Hors ligne sans copie du module : on rend la liste plutôt qu'un vide. */
    import(new URL(RELANCES, document.baseURI).href)
      .then(function (m) { m.relancesView(el, sharedDeps()); })
      .catch(function () { choose(root, TABS.clients); });
  }

  /* L'éditeur des cadeaux, chargé une fois, à la demande. */
  var giftsReady = null;
  function loadGifts() {
    return giftsReady || (giftsReady = new Promise(function (resolve) {
      var s = document.createElement('script');
      s.src = new URL(GIFTS, document.baseURI).href;
      s.onload = function () { resolve(true); };
      s.onerror = function () { giftsReady = null; resolve(false); };
      document.head.appendChild(s);
    }));
  }

  /* La carte du restaurant telle que la caisse la vend, groupée par catégorie
     pour l'éditeur ; vide ailleurs (la boutique), l'éditeur lit alors son catalogue. */
  function tillMenu() {
    var C = window.KiwiCaisseCarte, groups = [], by = {};
    try {
      (C && typeof C.list === 'function' ? C.list() : []).forEach(function (m) {
        if (!m || !m.name) return;
        var g = by[m.cat] || (by[m.cat] = { id: m.cat, name: m.catName || m.cat, items: [] }, groups.push(by[m.cat]), by[m.cat]);
        g.items.push({ id: m.id, name: m.name, price: m.price });
      });
    } catch (_) {}
    return groups;
  }

  function node(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }

  /* Une fois par ouverture du carnet : revenir sur l'onglet garde ce qui est
     en cours de saisie. */
  function mountLoyalty(host) {
    if (host.firstChild) return;
    var S = STR[lang()], KC = window.KiwiClients, cfg = null;
    try { cfg = KC && KC.config ? KC.config() : null; } catch (_) {}
    var head = host.appendChild(node('div', 'kcb-loy-head'));
    head.appendChild(node('h3', '', S.title));
    head.appendChild(node('p', '', S.lead));
    if (cfg && cfg.model && cfg.model !== 'visit' && !cfg.auto) host.appendChild(node('p', 'kcb-loy-note', S.other));
    var ed = host.appendChild(node('div', 'kcb-loy-ed'));
    var foot = host.appendChild(node('div', 'kcb-loy-foot'));
    var btn = foot.appendChild(node('button', 'kcb-btn primary kcb-loy-save', S.save));
    btn.type = 'button'; btn.disabled = true;
    foot.appendChild(node('span', 'kcb-loy-hint', S.hint));
    var api = null;
    loadGifts().then(function (ok) {
      if (!ok) { ed.appendChild(node('p', 'kcb-loy-note', S.offline)); return; }
      var ask = new CustomEvent('kiwi:loyalty-gifts', { bubbles: true, detail: { visit: cfg && cfg.visit, lang: lang(), groups: tillMenu() } });
      ed.dispatchEvent(ask);
      api = ask.detail.api || null;
      btn.disabled = !api;
    });
    btn.addEventListener('click', function () {
      if (!api || !KC || !KC.setConfig) return;
      var visit = api.read();
      var save = function () {
        var next = null;
        try { next = KC.setConfig({ model: 'visit', visit: visit }); } catch (_) {}
        toast(next ? S.saved : S.failed);
      };
      /* Porte fermée : sans le pavé manager, on n'enregistre pas. */
      if (typeof window.requireManager === 'function') window.requireManager(S.auth, save);
      else toast(S.hint);
    });
  }

  function choose(root, tab) {
    root.setAttribute('data-kcb-tab', tab);
    var seg = root.querySelector('.kcb-tabs k-segmented');
    if (seg && seg.getAttribute('value') !== tab) seg.setAttribute('value', tab);
    root.querySelectorAll('.kcb-tabs .kx-tab').forEach(function (b) {
      var on = b.getAttribute('data-kcb-tab') === tab;
      b.classList.toggle('on', on); b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    var wa = root.querySelector('.kcb-wa');
    if (tab === TABS.whatsapp && wa) mountWhatsApp(root, wa);
    var loy = root.querySelector('.kcb-loy');
    if (tab === TABS.fidelite && loy) mountLoyalty(loy);
    var scroll = root.querySelector('.kcb-scroll');
    if (scroll) scroll.scrollTop = 0;
  }

  function tabsHtml() {
    var opts = [[TABS.clients, tr('Clients')], [TABS.fidelite, STR[lang()].tab], [TABS.whatsapp, 'WhatsApp']];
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
      seg.options = [{ value: TABS.clients, label: tr('Clients') }, { value: TABS.fidelite, label: STR[lang()].tab }, { value: TABS.whatsapp, label: 'WhatsApp' }];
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
    var loy = document.createElement('div'); loy.className = 'kcb-loy';
    page.appendChild(loy);
    var wa = document.createElement('div'); wa.className = 'kcb-wa';
    page.appendChild(wa);
    choose(root, TABS.clients);
  }

  document.addEventListener('kcb:open', function (e) {
    var root = e.target;
    if (root && root.id === 'kcb-root') wire(root);
  });
})();
