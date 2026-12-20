/* kiwi-os.com · accueil et pages métier (tools/build-site.mjs).
 * Sans script, tout est visible, les prix mensuels s'affichent et la caisse
 * restaurant reste posée devant le tableau de bord. Avec :
 *   · l'apparition unique des blocs [data-reveal], carte par carte (--i) ;
 *   · la scène du héros se redresse au défilement (--tilt, de 1 à 0) ;
 *   · le sélecteur de métier change la caisse, avance seul toutes les 9 s,
 *     s'arrête au survol ou au focus, et pour de bon après un choix ; les
 *     onglets d'une page métier font de même avec les écrans du métier ;
 *   · le fond de l'appel final suit le pointeur de quelques pixels ;
 *   · les figures dessinées battent sur l'horloge de 9 s tant qu'elles sont
 *     à l'écran, et le ticket des langues change de langue au choix ;
 *   · la navigation suit la section lue ; le choix mensuel / annuel compte
 *     les prix jusqu'à leur nouvelle valeur. */
(function () {
  'use strict';
  /* Les scènes quittent le défilement dès qu'elles quittent la fenêtre.
   * Au retour, une seule image recale chacune sur la position de lecture. */
  function watchScroll(el, paint) {
    var visible = !window.IntersectionObserver, frame = 0;
    function ask() {
      if (!frame && visible && !document.hidden) {
        frame = requestAnimationFrame(function () {
          frame = 0;
          if (visible && !document.hidden) paint();
        });
      }
    }
    function sync() {
      if (visible && !document.hidden) {
        window.addEventListener('scroll', ask, { passive: true });
        window.addEventListener('resize', ask, { passive: true });
        ask();
      } else {
        window.removeEventListener('scroll', ask);
        window.removeEventListener('resize', ask);
        cancelAnimationFrame(frame);
        frame = 0;
      }
    }
    if (!visible) {
      new IntersectionObserver(function (entries) {
        visible = entries[entries.length - 1].isIntersecting;
        sync();
      }).observe(el);
    } else sync();
    document.addEventListener('visibilitychange', sync);
    return ask;
  }

(function () {
  var root = document.documentElement;
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ── Indication courte au téléphone ─────────────────────────────────
   * Un champ qui porte data-placeholder-short (la recherche des guides)
   * prend l'indication courte sous 600 px : la longue y était coupée. */
  var narrow = window.matchMedia && window.matchMedia('(max-width: 600px)');
  var shortFields = Array.prototype.slice.call(document.querySelectorAll('[data-placeholder-short]'));
  if (narrow && shortFields.length) {
    shortFields.forEach(function (f) { f.setAttribute('data-placeholder-long', f.getAttribute('placeholder') || ''); });
    var fitHint = function () {
      shortFields.forEach(function (f) { f.setAttribute('placeholder', f.getAttribute(narrow.matches ? 'data-placeholder-short' : 'data-placeholder-long')); });
    };
    fitHint();
    if (narrow.addEventListener) narrow.addEventListener('change', fitHint);
  }

  /* ── Apparition ─────────────────────────────────────────────────────── */
  var blocks = document.querySelectorAll('[data-reveal]');
  blocks.forEach(function (el) {
    Array.prototype.forEach.call(el.children, function (child, i) { child.style.setProperty('--i', String(i)); });
    el.querySelectorAll('.points').forEach(function (list) {
      Array.prototype.forEach.call(list.children, function (li, i) { li.style.setProperty('--i', String(i)); });
    });
  });
  if (!reduce && 'IntersectionObserver' in window) {
    var seen = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-in');
        seen.unobserve(entry.target);
      });
    }, { rootMargin: window.innerWidth <= 720 ? '0px 0px 15% 0px' : '0px 0px -12% 0px' });
    blocks.forEach(function (el) { seen.observe(el); });
  } else {
    blocks.forEach(function (el) { el.classList.add('is-in'); });
  }

  /* ── Défilement : en-tête et scène du héros ────────────────────────────── */
  // L'en-tête reste clair en haut de page et prend son verre dès que la page défile.
  var header = document.querySelector('.site-header');
  if (header) {
    var stick = function () { header.classList.toggle('is-stuck', window.scrollY > 8); };
    stick();
    window.addEventListener('scroll', stick, { passive: true });

    /* Les menus de l'en-tête (langue, menu du téléphone) sont des <details> :
     * un seul ouvert à la fois, et il se ferme d'un toucher à côté, sur Échap,
     * ou quand on choisit un lien (une ancre de l'accueil ne laisse plus la
     * feuille ouverte par-dessus la section). */
    var menus = Array.prototype.slice.call(header.querySelectorAll('details'));
    var closeAll = function (except) { menus.forEach(function (d) { if (d !== except && d.open) d.open = false; }); };
    menus.forEach(function (d) {
      d.addEventListener('toggle', function () {
        if (d.open) closeAll(d);
        root.classList.toggle('menu-open', menus.some(function (m) { return m.open && m.classList.contains('nav-menu'); }));
      });
      d.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('a[href]')) d.open = false; });
    });
    document.addEventListener('click', function (e) { if (!header.contains(e.target)) closeAll(); });
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      var open = menus.filter(function (d) { return d.open; })[0];
      if (!open) return;
      open.open = false;
      var s = open.querySelector('summary');
      if (s) s.focus();
    });
  }

  var stage = document.querySelector('.hero-visual[data-tilt]');
  if (stage && !reduce) watchScroll(stage, function () {
    var top = stage.getBoundingClientRect().top;
    var t = Math.max(0, Math.min(1, top / (window.innerHeight * 0.62)));
    stage.style.setProperty('--tilt', t.toFixed(3));
  });

  /* ── Le fond final suit le pointeur (souris seulement) ───────────────── */
  var cta = document.querySelector('.cta');
  if (cta && !reduce && window.matchMedia && window.matchMedia('(pointer: fine)').matches) {
    cta.addEventListener('pointermove', function (e) {
      var r = cta.getBoundingClientRect();
      cta.style.setProperty('--px', (((e.clientX - r.left) / r.width) * 2 - 1).toFixed(3));
      cta.style.setProperty('--py', (((e.clientY - r.top) / r.height) * 2 - 1).toFixed(3));
    }, { passive: true });
    cta.addEventListener('pointerleave', function () { cta.style.setProperty('--px', '0'); cta.style.setProperty('--py', '0'); });
  }

  /* ── Bords du sélecteur qui défile (téléphone) ───────────────────────
   * Quand les libellés débordent, data-scroll dit quel bord cache encore
   * quelque chose (site.css efface ce bord) : start, mid, end, ou fit quand
   * tout tient. En arabe, scrollLeft va de 0 à -max : on compare sa valeur
   * absolue. `bring` ramène un bouton choisi (ou passé par le tour
   * automatique) au milieu du sélecteur, sans faire défiler la page. */
  var switches = Array.prototype.slice.call(document.querySelectorAll('.switch'));
  var edge = function (el) {
    var max = el.scrollWidth - el.clientWidth;
    var x = Math.abs(el.scrollLeft);
    el.setAttribute('data-scroll', max <= 1 ? 'fit' : x <= 1 ? 'start' : x >= max - 1 ? 'end' : 'mid');
  };
  switches.forEach(function (el) {
    edge(el);
    el.addEventListener('scroll', function () { edge(el); }, { passive: true });
  });
  window.addEventListener('resize', function () { switches.forEach(edge); }, { passive: true });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { switches.forEach(edge); });
  var bring = function (el, b) {
    if (!el || el.scrollWidth - el.clientWidth <= 1) return;
    var box = el.getBoundingClientRect();
    var r = b.getBoundingClientRect();
    if (r.left >= box.left + 44 && r.right <= box.right - 44) return;
    el.scrollBy({ left: (r.left + r.width / 2) - (box.left + box.width / 2), behavior: reduce ? 'auto' : 'smooth' });
  };

  /* ── Sélecteur de métier ────────────────────────────────────────────── */
  function setTrade(trade, plan) {
    if (!['restaurant', 'boutique', 'epicerie', 'maison', 'hotel', 'pressing'].includes(trade)) return;
    document.body.dataset.trade = trade;
    if (document.getElementById('pricing')) updateLanguages();
    document.querySelectorAll('a[href*="dashboard.html?plan="]').forEach(function (a) {
      var u = new URL(a.href);
      u.searchParams.set('trade', trade);
      if (plan && !a.closest('.tier')) u.searchParams.set('plan', plan);
      a.href = u.pathname + u.search;
    });
  }
  setTrade(document.body.dataset.trade || new URLSearchParams(location.search).get('trade'));
  var picker = document.querySelector('[data-switch]');
  var till = document.getElementById('hero-till');
  if (picker && till) {
    var buttons = Array.prototype.slice.call(picker.querySelectorAll('button'));
    var img = till.querySelector('img');
    var tag = till.querySelector('.till-tag');
    /* Le tableau de bord derrière la caisse est celui du même métier. */
    var backImg = document.querySelector('#hero-desk img');
    var current = 0;
    var heroVisual = till.closest('.hero-visual');
    var swapDesk = function (button) {
      if (!backImg) return;
      var next = backImg.pending = new Image();
      next.sizes = button.dataset.deskSizes;
      next.srcset = button.dataset.deskSrcset;
      next.src = button.dataset.deskSrc;
      next.onload = function () {
        if (backImg.pending !== next) return;
        backImg.sizes = next.sizes;
        backImg.srcset = next.srcset;
        backImg.src = next.src;
        backImg.alt = button.dataset.deskAlt;
      };
    };
    var lean = function (index) {
      if (!heroVisual) return;
      var b = buttons[index];
      var box = heroVisual.getBoundingClientRect();
      var r = b.getBoundingClientRect();
      var x = (r.left + r.width / 2 - box.left) / Math.max(1, box.width) * 2 - 1;
      heroVisual.style.setProperty('--dome-x', Math.max(-1, Math.min(1, x * 1.6)).toFixed(3));
      heroVisual.style.setProperty('--light-x', Math.round(r.left + r.width / 2 - box.left) + 'px');
    };
    /* La page s'ouvre déjà penchée vers le premier métier : le retour sur
     * lui ne décale plus rien. */
    lean(0);
    window.addEventListener('resize', function () { lean(current); }, { passive: true });
    buttons.forEach(function (button, index) {
      button.addEventListener('click', function () {
        changeShot(picker, buttons, index, img, function () {
          setTrade(button.dataset.intent, button.dataset.plan);
          document.querySelector('.hero-actions a[href^="https://wa.me"]').href = button.dataset.chat;
          history.replaceState(Object.assign({}, history.state, { trade: button.dataset.intent }), '');
          current = index;
          lean(index);
          swapDesk(button);
          tag.href = button.dataset.href;
          tag.querySelector('span').textContent = button.dataset.name;
          var ms = tag.querySelector('.ms');
          ms.className = ms.className.replace(/\bms--[a-z0-9_]+/, 'ms--' + button.dataset.iconKey);
        });
      });
      if ((history.state?.trade || document.body.dataset.trade) === button.dataset.intent) button.click();
    });
  }
  function changeShot(group, choices, index, image, commit) {
    var b = choices[index], next = new Image();
    var pending = group.pending = next;
    next.sizes = b.dataset.sizes;
    next.srcset = b.dataset.srcset;
    next.src = b.dataset.src;
    var ready = next.decode ? next.decode() : new Promise(function (resolve, reject) {
      next.onload = resolve;
      next.onerror = reject;
    });
    ready.then(function () {
      if (group.pending !== pending || !next.naturalWidth) return;
      image.sizes = next.sizes;
      image.srcset = next.srcset;
      image.src = next.src;
      image.alt = b.dataset.alt;
      bring(group, b);
      choices.forEach(function (other, i) {
        other.classList.toggle('on', i === index);
        other.setAttribute('aria-pressed', String(i === index));
      });
      if (commit) commit();
    }, function () { /* Keep the last complete example. */ });
  }
  var tabs = document.querySelector('[data-tabs]');
  if (tabs) {
    var tabButtons = tabs.querySelectorAll('button');
    tabButtons.forEach(function (b, i) {
      b.addEventListener('click', function () {
        changeShot(tabs, tabButtons, i, document.querySelector('#hero-desk img'));
      });
    });
  }

  /* ── Les langues : chaque ligne imprime le même ticket dans sa langue ── */
  var langs = document.querySelector('[data-langs]');
  var langTill = document.getElementById('lang-till');
  if (langs && langTill) {
    var langButtons = Array.prototype.slice.call(langs.querySelectorAll('button'));
    var tickets = Array.prototype.slice.call(langTill.querySelectorAll('.fx-ticket'));
    langButtons.forEach(function (b) {
      b.addEventListener('click', function () {
        if (b.classList.contains('on')) return;
        langButtons.forEach(function (o) { o.classList.toggle('on', o === b); o.setAttribute('aria-pressed', String(o === b)); });
        var lang = b.getAttribute('data-lang');
        var next = tickets.filter(function (tk) { return tk.getAttribute('data-lang') === lang; })[0];
        if (!next) return;
        tickets.forEach(function (tk) { tk.classList.remove('is-top'); });
        next.classList.add('is-on', 'is-top');
        var done = function () { tickets.forEach(function (tk) { if (tk !== next) tk.classList.remove('is-on'); }); };
        if (reduce || !next.animate) { done(); return; }
        /* Le nouveau ticket sort de l'imprimante dans le sens de sa lecture :
         * de gauche à droite en français et en anglais, de droite à gauche en arabe. */
        var rtl = lang === 'ar';
        next.animate([
          { clipPath: rtl ? 'inset(0 0 0 100%)' : 'inset(0 100% 0 0)' },
          { clipPath: 'inset(0 0 0 0)' },
        ], { duration: 520, easing: 'cubic-bezier(0.34, 1.45, 0.5, 1)' }).onfinish = done;
      });
    });
  }

  /* ── Le ticket se réimprime avec le montant tapé, au format de chaque langue ── */
  var amountIn = document.querySelector('[data-amount]');
  if (amountIn && langTill) {
    var group = { fr: '\u00A0', en: ',', ar: '\u202f' };
    var fmt = function (n, lang) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, group[lang] || ' '); };
    var reprint = null;
    amountIn.addEventListener('input', function () {
      var digits = amountIn.value.replace(/[٠-٩۰-۹]/g, function(d){return d.charCodeAt(0)&15;}).replace(/\D/g, '').replace(/^0+/, '').slice(0, 6);
      if (amountIn.value !== digits) amountIn.value = digits;
      var n = digits ? Number(digits) : 0;
      langTill.querySelectorAll('.fx-ticket').forEach(function (tk) {
        var lang = tk.getAttribute('data-lang');
        tk.querySelectorAll('.fx-mad').forEach(function (m) { if (m.firstChild) m.firstChild.nodeValue = fmt(n, lang); });
      });
      if (langs) langs.querySelectorAll('button').forEach(function (bt) {
        var bd = bt.querySelector('.sample bdi');
        if (bd) bd.textContent = bd.textContent.replace(/^[\d\s.,\u00a0\u202f]+/, fmt(n, bt.getAttribute('data-lang')) + ' '); /* the unit stays as the page wrote it */
      });
      clearTimeout(reprint);
      reprint = setTimeout(function () {
        var on = langTill.querySelector('.fx-ticket.is-top') || langTill.querySelector('.fx-ticket.is-on');
        if (!on || reduce || !on.animate) return;
        on.animate([{ clipPath: 'inset(0 0 100% 0)' }, { clipPath: 'inset(0 0 0 0)' }], { duration: 560, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' });
      }, 380);
    });
  }

  /* ── Les figures dessinées ne bougent qu'à l'écran ──────────────────── */
  if ('IntersectionObserver' in window) {
    var active = new Set();
    var moving = matchMedia('(prefers-reduced-motion: no-preference)');
    function wake(el) { el.classList.toggle('is-live', !document.hidden && moving.matches); }
    function syncMotion() { active.forEach(wake); }
    var live = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        var el = entry.target;
        if (entry.isIntersecting) { active.add(el); wake(el); }
        else { active.delete(el); el.classList.remove('is-live'); }
      });
    });
    document.querySelectorAll('.fx, .home-dir-fig, .shop, .cta-receipt, .proof-list, .tier, .status-hero').forEach(function (el) { live.observe(el); });
    document.addEventListener('visibilitychange', syncMotion);
    moving.addEventListener('change', syncMotion);
  }

  /* ── La navigation suit la section lue (accueil) ────────────────────── */
  var nav = document.querySelector('.nav-center');
  if (nav && 'IntersectionObserver' in window) {
    var links = Array.prototype.slice.call(nav.querySelectorAll('a[href*="#"]'));
    var targets = links.map(function (a) { return document.getElementById(a.getAttribute('href').split('#')[1]); });
    if (targets.every(Boolean)) {
      var spy = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          var i = targets.indexOf(entry.target);
          if (entry.isIntersecting) {
            nav.querySelectorAll('a').forEach(function (a) { a.classList.toggle('on', a === links[i]); });
          } else if (links[i].classList.contains('on')) {
            links[i].classList.remove('on');
          }
        });
      }, { rootMargin: '-45% 0px -45% 0px' });
      targets.forEach(function (t) { spy.observe(t); });
    }
  }

  /* ── Tarifs : mensuel ou annuel ─────────────────────────────────────── */
  var pricing = document.getElementById('pricing');
  if (!pricing) return;
  var billing = pricing.querySelector('.billing');
  function updateLanguages() {
    var offer = document.getElementById('pricing');
    var trade = document.body.dataset.trade;
    document.querySelectorAll('.language-menu a[hreflang]').forEach(function (link) {
      if (!['fr', 'ar', 'en'].includes(link.hreflang)) return;
      var to = new URL(link.href);
      if (trade) to.searchParams.set('trade', trade);
      if (offer.dataset.period === 'annuel') to.searchParams.set('period', 'annual');
      else to.searchParams.delete('period');
      if (/^#(basic|plus|pro|ultra|ultimate|pricing)$/.test(location.hash)) to.hash = location.hash;
      link.href = to.pathname + to.search + to.hash;
    });
  }
  function choosePeriod(period) {
    var annual = period === 'annuel';
    pricing.setAttribute('data-period', period);
    billing.querySelectorAll('button').forEach(function (button) {
      var on = button.dataset.period === period;
      button.classList.toggle('on', on);
      button.setAttribute('aria-pressed', String(on));
      if (on) pricing.querySelector('[data-billing-status]').textContent = button.textContent;
    });
    pricing.querySelectorAll('.is-monthly, .is-yearly').forEach(function (block) {
      block.hidden = block.classList.contains('is-monthly') === annual;
    });
    updateLanguages();
    document.querySelectorAll('a[href*="dashboard.html?plan="]').forEach(function (link) {
      var url = new URL(link.href);
      if (!['basic', 'plus', 'pro'].includes(url.searchParams.get('plan'))) return;
      url.searchParams.set('period', annual ? 'annual' : 'monthly');
      link.href = url.pathname + url.search + url.hash;
    });
  }
  billing.querySelectorAll('button').forEach(function (button) {
    button.addEventListener('click', function () {
      choosePeriod(button.dataset.period);
      var page = new URL(location.href);
      if (button.dataset.period === 'annuel') page.searchParams.set('period', 'annual');
      else page.searchParams.delete('period');
      history.replaceState(Object.assign({}, history.state, { billing: button.dataset.period }), '', page);
    });
  });

  /* Un plan choisi ailleurs (les cartes de Fonctionnalités, ?plan=pro) : sa
   * carte s'allume, et s'éteint au premier geste : souris, doigt ou clavier. */
  var picked = (location.search.match(/[?&]plan=(basic|plus|pro|ultra)(?:&|$)/) || [])[1];
  var pick = picked && pricing.querySelector('.tier[data-plan="' + picked + '"]');
  if (pick) {
    pick.classList.add('is-picked');
    /* Le navigateur saute d'abord à #pricing ; quand la page est posée, la carte
     * choisie vient au centre si elle est hors de l'écran (plans empilés). */
    var center = function () {
      setTimeout(function () {
        var r = pick.getBoundingClientRect();
        if (r.top < 0 || r.bottom > window.innerHeight) pick.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
      }, 250);
    };
    if (document.readyState === 'complete') center(); else window.addEventListener('load', center, { once: true });
    var since = performance.now();
    var gestures = ['pointermove', 'pointerdown', 'touchstart', 'keydown'];
    var drop = function () {
      if (performance.now() - since < 700) return;
      pick.classList.remove('is-picked');
      gestures.forEach(function (name) { window.removeEventListener(name, drop); });
    };
    gestures.forEach(function (name) { window.addEventListener(name, drop, { passive: true }); });
  }
  function restorePeriod() {
    var choice = history.state && history.state.billing;
    choosePeriod(choice === 'annuel' || (!choice && new URLSearchParams(location.search).get('period') === 'annual') ? 'annuel' : 'mensuel');
  }
  restorePeriod();
  billing.hidden = false;
  function alignPlan() {
    var card = document.getElementById(location.hash.slice(1));
    if (card && pricing.contains(card) && card.matches('.tier, .ultimate')) card.scrollIntoView({behavior:'instant', block:'start'});
  }
  window.addEventListener('load',alignPlan,{once:true});
  window.addEventListener('pageshow', restorePeriod);
  window.addEventListener('popstate', restorePeriod);
  window.addEventListener('hashchange', updateLanguages);
  pricing.querySelectorAll('.comparison a').forEach(function (a) {
    a.addEventListener('click', function () { document.getElementById(a.hash.slice(1)).focus({preventScroll:true}); });
  });
})();

/* Kiwi Commerce, au téléphone : la barre du devis WhatsApp monte quand les
 * boutons du héros sortent de l'écran, et redescend sur le devis final. */
(function () {
  var bar = document.querySelector('[data-commerce-bar]');
  var hero = document.querySelector('.hero--commerce .hero-actions');
  var end = document.querySelector('#cta-title');
  if (!bar || !hero || !('IntersectionObserver' in window)) return;
  /* Montée entre le héros et le devis final : ni avant, ni après. */
  var seen = { hero: true, end: false };
  /* Ni à côté d'un bouton de devis déjà à l'écran (l'offre, la FAQ) : la
   * barre ne répète jamais un bouton qu'on voit. */
  var shown = [];
  var sync = function () { bar.classList.toggle('is-on', !seen.hero && !seen.end && !shown.length); };
  var twins = new IntersectionObserver(function (entries) {
    entries.forEach(function (en) {
      var i = shown.indexOf(en.target);
      if (en.isIntersecting && i < 0) shown.push(en.target);
      if (!en.isIntersecting && i >= 0) shown.splice(i, 1);
    });
    sync();
  }, { threshold: 0.5 });
  Array.prototype.forEach.call(document.querySelectorAll('main a[href^="https://wa.me/"]'), function (link) { twins.observe(link); });
  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (en) {
      if (en.target === hero) seen.hero = en.isIntersecting;
      else seen.end = en.isIntersecting || en.boundingClientRect.top < 0;
    });
    sync();
  });
  io.observe(hero);
  if (end) io.observe(end.closest('.cta') || end);
})();

/* ── Mouvement de studio (docs/research/awwwards-2026-12) ─────────────────
 *   · la molette glisse vers sa cible au lieu de sauter (souris seulement ;
 *     clavier, tactile, ancres et zones qui défilent seules restent natifs) ;
 *   · les titres montent ligne par ligne dans leur fente, une seule fois ;
 *   · la phrase « une journée » s'allume mot à mot pendant que la page se
 *     tient. Rien de tout cela sous « réduire les animations ». */
(function () {
  'use strict';
  var mq = function (q) { return !!(window.matchMedia && window.matchMedia(q).matches); };
  if (mq('(prefers-reduced-motion: reduce)')) return;
  var root = document.documentElement;

  /* Chaque mot d'un texte passe dans son élément ; les balises internes
   * (accent, bdi) gardent les leurs. Seules les vraies espaces coupent :
   * l'espace insécable française reste dans le mot. */
  /* En arabe, une suite de mots latins (« Kiwi Pro ») reste un seul bloc
   * isolé dans un bdi : coupée en blocs, elle se lirait à l'envers. */
  var rtl = root.getAttribute('dir') === 'rtl';
  var arabic = /[\u0600-\u06FF]/;
  function words(el, make) {
    var out = [];
    var keep = function (node, text) {
      var w = make(text);
      var host = w.inner || w.outer;
      host.textContent = '';
      host.appendChild(node);
      out.push(w);
      return w.outer;
    };
    var walk = function (node) {
      Array.prototype.slice.call(node.childNodes).forEach(function (n) {
        if (n.nodeType === 1 && rtl && n.nodeName === 'BDI') {
          var spot = document.createComment('');
          n.parentNode.replaceChild(spot, n);
          var after = spot.nextSibling, tail = after && after.nodeType === 3 && after.nodeValue.match(/^[\u060C\u061B\u061F.,:;!?]+/);
          var box = keep(n, n.textContent);
          spot.parentNode.replaceChild(box, spot);
          /* La virgule qui suit le nom reste sur sa ligne. */
          if (tail) { after.nodeValue = after.nodeValue.slice(tail[0].length); (box.firstChild && box.firstChild.nodeType === 1 && box.firstChild !== n ? box.firstChild : box).appendChild(document.createTextNode(tail[0])); }
          return;
        }
        if (n.nodeType === 1) { walk(n); return; }
        if (n.nodeType !== 3 || !/\S/.test(n.nodeValue)) return;
        var frag = document.createDocumentFragment();
        var parts = n.nodeValue.split(/([ \t\n\r]+)/).filter(Boolean);
        for (var i = 0; i < parts.length; i++) {
          var part = parts[i];
          if (/^[ \t\n\r]+$/.test(part)) { frag.appendChild(document.createTextNode(part)); continue; }
          if (rtl && !arabic.test(part)) {
            var run = part;
            while (i + 2 < parts.length && !arabic.test(parts[i + 2])) { run += parts[i + 1] + parts[i + 2]; i += 2; }
            if (run !== part) {
              var b = document.createElement('bdi'); b.textContent = run;
              frag.appendChild(keep(b, run));
              continue;
            }
          }
          var w = make(part);
          frag.appendChild(w.outer);
          out.push(w);
        }
        n.parentNode.replaceChild(frag, n);
      });
    };
    walk(el);
    return out;
  }

  /* ── Titres en fente ──────────────────────────────────────────────── */
  var titles = Array.prototype.slice.call(document.querySelectorAll('.display, main .title'));
  if (titles.length && 'IntersectionObserver' in window) {
    var cut = titles.map(function (el) {
      var list = words(el, function (t) {
        var outer = document.createElement('span'); outer.className = 'wd';
        var inner = document.createElement('span'); inner.className = 'wi'; inner.textContent = t;
        outer.appendChild(inner);
        return { outer: outer, inner: inner };
      });
      el.classList.add('is-lined');
      return list;
    });
    /* Les lignes se comptent une fois la police posée : la cascade suit la
     * ligne lue, pas le mot. */
    var count = function () {
      cut.forEach(function (list) {
        var top = null, line = -1;
        list.forEach(function (w) {
          var y = w.outer.offsetTop;
          if (top === null || Math.abs(y - top) > 4) { top = y; line++; }
          w.inner.style.setProperty('--l', String(line));
        });
      });
    };
    count();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(count);
    /* Une rotation ou une fenêtre redimensionnée recoupe les lignes. */
    var recount = 0;
    window.addEventListener('resize', function () { clearTimeout(recount); recount = setTimeout(count, 160); }, { passive: true });
    var up = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        en.target.classList.add('is-up');
        up.unobserve(en.target);
      });
    }, { rootMargin: '0px 0px -8% 0px' });
    titles.forEach(function (el) { up.observe(el); });
  }

})();

/* Index des métiers : la ligne active (survol, focus, ou ligne qui passe au
 * centre de l'écran) allume son numéro et montre son dessin sur la scène. */
(function () {
  var root = document.querySelector('[data-tindex]');
  if (!root) return;
  var rows = root.querySelectorAll('.tindex-row');
  var figs = root.querySelectorAll('.tindex-fig');
  var current = 0;
  var hovering = false;
  function show(i) {
    if (i === current) return;
    current = i;
    rows.forEach(function (r, k) { r.classList.toggle('is-on', k === i); });
    figs.forEach(function (f, k) { f.classList.toggle('is-on', k === i); });
  }
  rows.forEach(function (row, i) {
    row.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') { hovering = true; show(i); } });
    row.addEventListener('pointerleave', function () { hovering = false; });
    row.addEventListener('focus', function () { show(i); });
  });
  if (!('IntersectionObserver' in window)) return;
  var io = new IntersectionObserver(function (entries) {
    if (hovering) return;
    entries.forEach(function (e) { if (e.isIntersecting) show(Number(e.target.getAttribute('data-i'))); });
  }, { rootMargin: '-46% 0px -46% 0px' });
  rows.forEach(function (r) { io.observe(r); });
})();

/* Les trois piliers dessinés : sur grand écran, une scène épinglée que le
 * défilement fait passer d'un pilier à l'autre ; le rail se remplit. */
(function () {
  var pin = document.querySelector('[data-feat-pin]');
  if (!pin || !window.matchMedia) return;
  /* Sous 600 px, pas de scène tenue : les trois dessins s'empilent en cartes (site.css). */
  var mq = window.matchMedia('(prefers-reduced-motion: no-preference) and (min-width: 601px) and (min-height: 570px)');
  var feats = pin.querySelectorAll('.feat');
  var ticks = pin.querySelectorAll('.feat-tick');
  if (feats.length < 2) return;
  var on = -1;
  function paint() {
    if (!pin.classList.contains('is-pinned')) return;
    var r = pin.getBoundingClientRect();
    if (document.hidden || r.bottom < 0 || r.top > innerHeight) return;
    var span = r.height - window.innerHeight;
    var p = span > 0 ? Math.max(0, Math.min(0.9999, -r.top / span)) : 0;
    var x = p * feats.length, i = Math.floor(x);
    ticks.forEach(function (t, k) { t.querySelector('.feat-bar').style.setProperty('--fill', String(k < i ? 1 : k > i ? 0 : (x - i).toFixed(3))); t.classList.toggle('is-on', k === i); });
    if (i !== on) { feats.forEach(function (f, k) { f.classList.toggle('is-on', k === i); }); on = i; }
  }
  var ask = watchScroll(pin, paint);
  function apply() {
    pin.classList.toggle('is-pinned', mq.matches);
    if (!mq.matches) feats.forEach(function (f) { f.classList.remove('is-on'); });
    on = -1; ask();
  }
  if (mq.addEventListener) mq.addEventListener('change', apply);
  apply();
})();

/* Les bandes s'ouvrent : tant qu'une bande riad ou bone entre à l'écran, elle
 * reste un panneau en retrait ; elle atteint le plein écran aux deux tiers. */
(function () {
  if (!window.matchMedia) return;
  var mq = window.matchMedia('(min-width: 993px) and (prefers-reduced-motion: no-preference)');
  var bands = document.querySelectorAll('.section--band');
  bands.forEach(function (b) {
    var ask = watchScroll(b, function () {
      if (!mq.matches) return;
      var top = b.getBoundingClientRect().top, vh = window.innerHeight;
      var p = Math.max(0, Math.min(1, (vh - top) / (vh * 0.66)));
      b.style.setProperty('--wipe', (1 - p).toFixed(3));
    });
    function apply() {
      b.classList.toggle('is-wipe', mq.matches);
      ask();
    }
    if (mq.addEventListener) mq.addEventListener('change', apply);
    apply();
  });
})();

/* Le ticket de l'essai sort de l'imprimante pendant qu'on arrive sur la fin
 * de page ; la citation d'un client s'allume mot à mot au défilement. */
(function () {
  var rec = document.querySelector('[data-cta-receipt]');
  var q = document.querySelector('[data-qwords]');
  var words = q ? q.querySelectorAll('.qw') : [];
  if (!rec && !words.length) return;
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce) { if (rec) rec.style.setProperty('--print', '1'); return; }
  if (rec) watchScroll(rec, function () {
    var t = rec.getBoundingClientRect().top, vh = window.innerHeight;
    rec.style.setProperty('--print', Math.max(0, Math.min(1, (vh * 0.95 - t) / (vh * 0.5))).toFixed(3));
  });
  if (words.length) {
    q.classList.add('is-scrub');
    var lit = -1;
    watchScroll(q, function () {
      var r = q.getBoundingClientRect(), vh = window.innerHeight;
      var p = Math.max(0, Math.min(1, (vh * 0.8 - r.top) / (r.height + vh * 0.3)));
      var n = Math.round(p * words.length);
      if (lit === n) return;
      lit = n;
      for (var k = 0; k < words.length; k++) words[k].classList.toggle('is-lit', k < n);
    });
  }
})();

/* Kiwi Commerce, les services : une situation choisie allume les services qui
 * l'aident, change la scène et le message WhatsApp. La souris donne un aperçu,
 * le clic retient. Sans choix, toute la liste reste allumée. */
(function () {
  var root = document.querySelector('[data-svc]');
  if (!root) return;
  var picks = Array.prototype.slice.call(root.querySelectorAll('[data-svc-pick]'));
  var items = Array.prototype.slice.call(root.querySelectorAll('[data-svc-item]'));
  var stage = root.querySelector('.svc-stage');
  var cta = root.querySelector('.svc-cta');
  var rail = root.querySelector('.svc-picks');
  var kept = picks[0], shown = picks[0];
  function show(b) {
    if (b === shown) return;
    shown = b;
    var id = b.getAttribute('data-svc-pick');
    var lights = b.getAttribute('data-lights');
    var on = lights ? lights.split(' ') : null;
    picks.forEach(function (p) { p.classList.toggle('on', p === b); });
    var n = 0;
    items.forEach(function (it) {
      var lit = !on || on.indexOf(it.getAttribute('data-svc-item')) >= 0;
      it.style.setProperty('--n', String(lit ? n++ : 0));
      it.classList.toggle('is-lit', lit);
    });
    root.classList.toggle('is-picked', !!on);
    stage.setAttribute('data-scene', id);
    root.querySelectorAll('[data-svc-scene]').forEach(function (s) { s.classList.toggle('is-on', s.getAttribute('data-svc-scene') === id); });
    root.querySelectorAll('[data-svc-answer]').forEach(function (a) { a.classList.toggle('is-on', a.getAttribute('data-svc-answer') === id); });
    if (cta) cta.setAttribute('href', b.getAttribute('data-href'));
  }
  picks.forEach(function (b) {
    b.addEventListener('click', function () {
      kept = b;
      picks.forEach(function (p) { p.setAttribute('aria-pressed', String(p === b)); });
      show(b);
      /* La pastille choisie se range au milieu du rail ; la page ne bouge pas. */
      if (rail.scrollWidth > rail.clientWidth + 1) {
        var r = rail.getBoundingClientRect(), q = b.getBoundingClientRect();
        rail.scrollBy({ left: q.left + q.width / 2 - r.left - r.width / 2, behavior: 'smooth' });
      }
    });
    b.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') show(b); });
  });
  rail.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') show(kept); });
})();

/* GEO : les trois questions se relaient tant que la conversation est à l'écran. */
(function () {
  var chat = document.querySelector('[data-geo]');
  if (!chat || !('IntersectionObserver' in window)) return;
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  var turns = chat.querySelectorAll('[data-geo-turn]');
  var at = 0, timer = 0;
  function next() {
    turns[at].classList.remove('is-on');
    at = (at + 1) % turns.length;
    turns[at].classList.add('is-on');
  }
  new IntersectionObserver(function (e) {
    var inView = e[0].isIntersecting;
    chat.classList.toggle('is-talking', inView);
    clearInterval(timer);
    if (inView) timer = setInterval(next, 8500);
  }, { threshold: 0.35 }).observe(chat);
})();
})();

(function () {
  'use strict';
  var picker = document.querySelector('[data-device]');
  if (picker) {
    var figure = picker.closest('figure');
    var stage = figure.querySelector('.devices-stage');
    picker.parentElement.hidden = false;
    picker.addEventListener('change', async function () {
      var index = picker.value;
      var next = stage.querySelector('[data-index="' + index + '"]');
      if (!next && index === '0') next = stage.querySelector('.dev');
      if (!next) {
        next = stage.querySelector('template[data-example="' + index + '"]').content.firstElementChild.cloneNode(true);
        next.dataset.index = index;
        next.querySelectorAll('img').forEach(function (img) { img.loading = 'eager'; });
        stage.appendChild(next);
      }
      try {
        await Promise.all(Array.from(next.querySelectorAll('img'), function (img) { return img.decode(); }));
      } catch (_) {
        if (picker.value === index) picker.value = stage.querySelector('.is-on').dataset.index || '0';
        return;
      }
      if (picker.value !== index) return;
      stage.querySelector('.is-on').classList.remove('is-on');
      next.classList.add('is-on');
      figure.querySelectorAll('.devices-name span').forEach(function (el,i) {el.classList.toggle('is-on',i===Number(index));});
    });
  }
  document.querySelectorAll('[data-zoom]').forEach(function (button) {
    button.hidden = false;
    button.addEventListener('click',function () {
      var container = button.closest('.hero-visual');
      var image = container.querySelector('#hero-till img') || container.querySelector('figure img');
      var dialog = document.createElement('dialog'), close = document.createElement('button');
      var full = new Image();
      full.src = image.src;
      full.alt = image.alt;
      close.textContent = button.dataset.closeLabel;
      dialog.className = 'preview-screen';
      dialog.setAttribute('aria-label',image.alt);
      dialog.append(close,full);
      document.body.append(dialog);
      dialog.addEventListener('close',function () { dialog.remove(); button.focus(); });
      close.onclick = function () { dialog.close(); };
      dialog.showModal();
    });
  });
  var bar = document.querySelector('.phone-actions');
  var lead = document.querySelector('main .hero-actions, main .article-hero, main .library-hero');
  var end = document.querySelector('main .cta');
  if (!bar || !lead || !end) return;
  function refresh() {
    var offer = document.querySelector('#pricing');
    var choosing = offer && offer.getBoundingClientRect().top < innerHeight && offer.getBoundingClientRect().bottom > 0;
    var visible = !choosing && innerWidth <= 700 && lead.getBoundingClientRect().bottom < 60 && end.getBoundingClientRect().top > innerHeight;
    bar.hidden = !visible;
    document.body.classList.toggle('has-phone-actions',visible);
  }
  window.addEventListener('scroll',refresh,{passive:true});
  window.addEventListener('resize',refresh,{passive:true});
  refresh();
})();

document.querySelectorAll('[data-print-sheet]').forEach(function (button) {
  button.hidden = false;
  button.addEventListener('click', function () { window.print(); });
});
