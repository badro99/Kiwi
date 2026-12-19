/* kiwi-os.com · accueil et pages métier (tools/build-site.mjs).
 * Sans script, tout est visible, les prix mensuels s'affichent et la caisse
 * restaurant reste posée devant le tableau de bord. Avec :
 *   · l'apparition unique des blocs [data-reveal], carte par carte (--i) ;
 *   · l'aura fixe : --scroll (0 à 1) fait glisser les lueurs, un champ de
 *     points dérive sur un canvas (arrêté hors de l'écran et sous
 *     « réduire les animations ») ;
 *   · la scène du héros se redresse au défilement (--tilt, de 1 à 0) ;
 *   · le sélecteur de métier change la caisse, avance seul toutes les 9 s,
 *     s'arrête au survol ou au focus, et pour de bon après un choix ; les
 *     onglets d'une page métier font de même avec les écrans du métier ;
 *   · le dôme de l'appel final suit le pointeur de quelques pixels ;
 *   · les figures dessinées battent sur l'horloge de 9 s tant qu'elles sont
 *     à l'écran, et le ticket des langues change de langue au choix ;
 *   · la navigation suit la section lue ; le choix mensuel / annuel compte
 *     les prix jusqu'à leur nouvelle valeur. */
(function () {
  'use strict';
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

  /* ── Défilement : aura et scène du héros ────────────────────────────── */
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
  var ticking = false;
  function onScroll() {
    ticking = false;
    var max = Math.max(1, root.scrollHeight - window.innerHeight);
    root.style.setProperty('--scroll', (Math.min(1, window.scrollY / max)).toFixed(4));
    if (stage) {
      var top = stage.getBoundingClientRect().top;
      var t = Math.max(0, Math.min(1, top / (window.innerHeight * 0.62)));
      stage.style.setProperty('--tilt', t.toFixed(3));
    }
  }
  if (!reduce) {
    window.addEventListener('scroll', function () { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    onScroll();
  }

  /* ── Champ de points ────────────────────────────────────────────────── */
  var canvas = document.querySelector('.aura-dots');
  if (canvas && canvas.getContext && !reduce) {
    var ctx = canvas.getContext('2d');
    var dots = [];
    var w = 0, h = 0, ratio = Math.min(window.devicePixelRatio || 1, 2);
    var running = false, last = 0;
    var size = function () {
      w = canvas.clientWidth; h = canvas.clientHeight;
      canvas.width = Math.round(w * ratio); canvas.height = Math.round(h * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      var count = w < 700 ? 18 : 36;
      dots = [];
      for (var i = 0; i < count; i++) {
        dots.push({ x: Math.random() * w, y: Math.random() * h, r: 0.5 + Math.pow(Math.random(), 2) * 2.2, vx: (Math.random() - 0.5) * 0.12, vy: -0.05 - Math.random() * 0.16, p: Math.random() * Math.PI * 2 });
      }
    };
    var frame = function (now) {
      if (!running) return;
      requestAnimationFrame(frame);
      if (now - last < 33) return; /* 30 images par seconde suffisent */
      last = now;
      var shift = (parseFloat(root.style.getPropertyValue('--scroll')) || 0) * h * 0.15;
      ctx.clearRect(0, 0, w, h);
      for (var i = 0; i < dots.length; i++) {
        var d = dots[i];
        d.x += d.vx; d.y += d.vy;
        if (d.y < -10) { d.y = h + 10; d.x = Math.random() * w; }
        if (d.x < -10) d.x = w + 10; else if (d.x > w + 10) d.x = -10;
        /* Le scintillement tourne sur l'horloge de 9 s de la marque. */
        var a = 0.18 + 0.32 * (0.5 + 0.5 * Math.sin(now / 9000 * Math.PI * 2 + d.p));
        var y = ((d.y - shift) % (h + 20) + h + 20) % (h + 20) - 10;
        ctx.beginPath();
        ctx.arc(d.x, y, d.r, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(125, 242, 176, ' + a.toFixed(3) + ')';
        ctx.fill();
      }
    };
    var start = function () { if (running || document.hidden) return; running = true; requestAnimationFrame(frame); };
    var stop = function () { running = false; };
    size();
    start();
    window.addEventListener('resize', function () { size(); }, { passive: true });
    document.addEventListener('visibilitychange', function () { if (document.hidden) stop(); else start(); });
  }

  /* ── Le dôme final suit le pointeur (souris seulement) ───────────────── */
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
  var picker = document.querySelector('[data-switch]');
  var till = document.getElementById('hero-till');
  if (picker && till) {
    var buttons = Array.prototype.slice.call(picker.querySelectorAll('button'));
    var img = till.querySelector('img');
    var tag = till.querySelector('.till-tag');
    /* Le tableau de bord derrière la caisse est celui du même métier. */
    var back = document.getElementById('hero-desk');
    var backImg = back && back.querySelector('img');
    var current = 0, held = false, chosen = false, timer = null, token = 0;
    var heroVisual = till.closest('.hero-visual');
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
    var show = function (index) {
      if (index === current) return;
      current = index;
      var b = buttons[index];
      bring(picker, b);
      buttons.forEach(function (other, i) {
        other.classList.toggle('on', i === index);
        other.setAttribute('aria-pressed', String(i === index));
      });
      /* Le dôme se penche vers le métier choisi, s'éclaire un instant, et
       * la lueur glisse au-dessus du bouton. */
      lean(index);
      var mine = ++token;
      var next = new Image();
      next.src = b.getAttribute('data-src');
      var nextBack = new Image();
      if (backImg) nextBack.src = b.getAttribute('data-desk');
      var swap = function () {
        if (mine !== token) return;
        if (backImg) { backImg.src = nextBack.src; backImg.alt = b.getAttribute('data-desk-alt'); back.classList.remove('is-swapping'); }
        img.src = next.src;
        img.alt = b.getAttribute('data-alt');
        if (tag) {
          tag.href = b.getAttribute('data-href');
          tag.querySelector('span').textContent = b.getAttribute('data-name');
          /* L'icône est une classe (.ms--<nom>, assets/site/icons.css), jamais un style en ligne. */
          var ms = tag.querySelector('.ms');
          ms.className = ms.className.replace(/\bms--[a-z0-9_]+/, 'ms--' + b.getAttribute('data-icon-key'));
        }
        till.classList.remove('is-swapping');
        /* Le dôme s'éclaire au moment où la nouvelle caisse se pose. */
        if (heroVisual && !reduce) {
          heroVisual.classList.add('is-flare');
          setTimeout(function () { heroVisual.classList.remove('is-flare'); }, 310);
        }
      };
      if (reduce) { swap(); return; }
      /* L'image suivante est décodée avant que l'écran ne s'éteigne : la
       * tablette n'est jamais vide plus que le temps du fondu. */
      var ready = [next, nextBack].map(function (p) { return p.src && p.decode ? p.decode().catch(function () {}) : null; });
      Promise.all(ready).then(function () {
        if (mine !== token) return;
        till.classList.add('is-swapping');
        if (back) back.classList.add('is-swapping');
        setTimeout(swap, 280);
      });
    };
    /* Le tour des métiers ne tourne que quand le héros est à l'écran. */
    var inView = true;
    if ('IntersectionObserver' in window && heroVisual) {
      new IntersectionObserver(function (e) { inView = e[0].isIntersecting; }, { threshold: 0.35 }).observe(heroVisual);
    }
    var tick = function () { if (inView && !held && !chosen && !document.hidden) show((current + 1) % buttons.length); };
    buttons.forEach(function (b, i) {
      b.addEventListener('click', function () { chosen = true; clearInterval(timer); show(i); });
    });
    var hold = function () { held = true; };
    var release = function () { held = false; };
    [picker, till].forEach(function (el) {
      el.addEventListener('pointerenter', hold);
      el.addEventListener('pointerleave', release);
      el.addEventListener('focusin', hold);
      el.addEventListener('focusout', release);
    });
    if (!reduce) {
      /* Les autres captures se chargent quand la page est au calme. */
      var preload = function () { buttons.forEach(function (b) { ['data-src', 'data-desk'].forEach(function (k) { new Image().src = b.getAttribute(k); }); }); };
      if ('requestIdleCallback' in window) requestIdleCallback(preload, { timeout: 4000 }); else setTimeout(preload, 2500);
      timer = setInterval(tick, 9000);
    }
  }

  /* ── Onglets du héros d'une page métier : chaque écran du métier passe
   *    sur la tablette, à son tour toutes les 9 s, jusqu'au premier choix. ── */
  var tabs = document.querySelector('[data-tabs]');
  var desk = document.getElementById('hero-desk');
  if (tabs && desk) {
    var deskImg = desk.querySelector('img');
    var tabButtons = Array.prototype.slice.call(tabs.querySelectorAll('button'));
    var at = 0, tabHeld = false, tabChosen = false, tabTimer = null, tabToken = 0;
    var showTab = function (index) {
      if (index === at) return;
      at = index;
      var b = tabButtons[index];
      bring(tabs, b);
      tabButtons.forEach(function (o, i) { o.classList.toggle('on', i === index); o.setAttribute('aria-pressed', String(i === index)); });
      var mine = ++tabToken;
      var next = new Image();
      next.src = b.getAttribute('data-src');
      var put = function () { if (mine !== tabToken) return; deskImg.src = next.src; deskImg.alt = b.getAttribute('data-alt'); desk.classList.remove('is-swapping'); };
      if (reduce) { put(); return; }
      desk.classList.add('is-swapping');
      Promise.all([(next.decode ? next.decode() : Promise.resolve()).catch(function () {}), new Promise(function (r) { setTimeout(r, 280); })]).then(put);
    };
    tabButtons.forEach(function (b, i) { b.addEventListener('click', function () { tabChosen = true; clearInterval(tabTimer); showTab(i); }); });
    [tabs, desk].forEach(function (el) {
      el.addEventListener('pointerenter', function () { tabHeld = true; });
      el.addEventListener('pointerleave', function () { tabHeld = false; });
      el.addEventListener('focusin', function () { tabHeld = true; });
      el.addEventListener('focusout', function () { tabHeld = false; });
    });
    if (!reduce) {
      var preTabs = function () { tabButtons.forEach(function (b) { var p = new Image(); p.src = b.getAttribute('data-src'); }); };
      if ('requestIdleCallback' in window) requestIdleCallback(preTabs, { timeout: 4000 }); else setTimeout(preTabs, 2500);
      tabTimer = setInterval(function () { if (!tabHeld && !tabChosen && !document.hidden) showTab((at + 1) % tabButtons.length); }, 9000);
    }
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
    var group = { fr: '\u00A0', en: ',', ar: '.' };
    var fmt = function (n, lang) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, group[lang] || ' '); };
    var reprint = null;
    amountIn.addEventListener('input', function () {
      var digits = amountIn.value.replace(/\D/g, '').replace(/^0+/, '').slice(0, 6);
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
  var figures = document.querySelectorAll('.fx');
  if (!reduce && 'IntersectionObserver' in window) {
    var live = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) { entry.target.classList.toggle('is-live', entry.isIntersecting); });
    }, { rootMargin: '0px 0px -8% 0px' });
    figures.forEach(function (el) { live.observe(el); });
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
  var digits = function (text) { return parseInt(String(text).replace(/[^0-9]/g, ''), 10); };
  var count = function (b, from) {
    var final = b.textContent;
    var to = digits(final);
    if (reduce || !isFinite(from) || !isFinite(to) || from === to) return;
    var sep = (final.match(/[^0-9]/) || [''])[0];
    var t0 = performance.now();
    var step = function (now) {
      var k = Math.min(1, (now - t0) / 420);
      var e = 1 - Math.pow(1 - k, 3);
      var v = Math.round(from + (to - from) * e);
      b.textContent = k < 1 ? (sep ? String(v).replace(/\B(?=(\d{3})+(?!\d))/g, sep) : String(v)) : final;
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };
  pricing.querySelectorAll('.billing button').forEach(function (button) {
    button.addEventListener('click', function () {
      var period = button.getAttribute('data-period');
      if (pricing.getAttribute('data-period') === period) return;
      pricing.setAttribute('data-period', period);
      pricing.querySelectorAll('.billing button').forEach(function (other) {
        var on = other === button;
        other.classList.toggle('on', on);
        other.setAttribute('aria-pressed', String(on));
      });
      var showing = period === 'annuel' ? '.is-yearly' : '.is-monthly';
      var hiding = period === 'annuel' ? '.is-monthly' : '.is-yearly';
      pricing.querySelectorAll('.amounts').forEach(function (box) {
        var b = box.querySelector('.amount' + showing + ' b');
        var old = box.querySelector('.amount' + hiding + ' b');
        if (b && old) count(b, digits(old.textContent));
      });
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
    var bring = function () {
      setTimeout(function () {
        var r = pick.getBoundingClientRect();
        if (r.top < 0 || r.bottom > window.innerHeight) pick.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
      }, 250);
    };
    if (document.readyState === 'complete') bring(); else window.addEventListener('load', bring, { once: true });
    var since = performance.now();
    var gestures = ['pointermove', 'pointerdown', 'touchstart', 'keydown'];
    var drop = function () {
      if (performance.now() - since < 700) return;
      pick.classList.remove('is-picked');
      gestures.forEach(function (name) { window.removeEventListener(name, drop); });
    };
    gestures.forEach(function (name) { window.addEventListener(name, drop, { passive: true }); });
  }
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

  /* ── La phrase qui s'allume ──────────────────────────────────────── */
  var st = document.querySelector('.statement');
  var stText = st && st.querySelector('[data-words]');
  if (st && stText) {
    var lit = words(stText, function (t) {
      var s = document.createElement('span');
      s.className = /^Kiwi/.test(t) ? 'sw is-brand' : 'sw';
      s.textContent = t;
      return { outer: s };
    });
    st.classList.add('is-live');
    var track = st.querySelector('.statement-track');
    var last = -1, queued = false;
    var shots = st.querySelectorAll('[data-dev]'), names = st.querySelectorAll('.devices-name span'), shotOn = 0;
    if (!shots.length) shots = [{ classList: { add: function () {}, remove: function () {} }, getAttribute: function () { return '0'; } }];
    var paint = function () {
      queued = false;
      var r = track.getBoundingClientRect();
      var lead = window.innerHeight * 0.4;
      var span = r.height - window.innerHeight + lead;
      var p = span > 0 ? Math.min(1, Math.max(0, (lead - r.top) / span)) : 1;
      var n = Math.min(lit.length, p * 1.25 * lit.length);
      if (Math.abs(p - last) < 0.001) return;
      last = p;
      for (var i = 0; i < lit.length; i++) lit[i].outer.style.setProperty('--on', Math.max(0, Math.min(1, n - i)).toFixed(2));
      /* L'appareil suit la phrase : le dernier dont le mot est allumé. */
      var frac = n / lit.length, on = 0;
      for (var k = 0; k < shots.length; k++) if (frac >= Number(shots[k].getAttribute('data-at'))) on = k;
      if (on !== shotOn) {
        shots[shotOn].classList.remove('is-on'); shots[on].classList.add('is-on');
        /* Le nom de l'appareil suit son cadre. */
        if (names[shotOn]) names[shotOn].classList.remove('is-on');
        if (names[on]) names[on].classList.add('is-on');
        shotOn = on;
      }
      st.style.setProperty('--glow', (0.45 + 0.55 * Math.sin(Math.PI * p)).toFixed(3));
      /* La bande riad monte avec la phrase et redescend avant la sortie. */
      st.style.setProperty('--band', Math.min(1, 1.7 * Math.sin(Math.PI * p)).toFixed(3));
    };
    var ask = function () { if (!queued) { queued = true; requestAnimationFrame(paint); } };
    window.addEventListener('scroll', ask, { passive: true });
    window.addEventListener('resize', ask, { passive: true });
    paint();
  }

  /* ── Molette amortie ──────────────────────────────────────────────── */
  if (!mq('(pointer: fine)') || !mq('(hover: hover)')) return;
  var target = window.scrollY, cur = target, raf = 0, moving = false, then = 0;
  var maxY = function () { return Math.max(0, root.scrollHeight - window.innerHeight); };
  var ownScroller = function (n) {
    for (; n && n.nodeType === 1 && n !== document.body; n = n.parentElement) {
      var oy = getComputedStyle(n).overflowY;
      if ((oy === 'auto' || oy === 'scroll') && n.scrollHeight > n.clientHeight + 1) return true;
    }
    return false;
  };
  var halt = function () { if (raf) cancelAnimationFrame(raf); raf = 0; moving = false; then = 0; };
  var step = function (now) {
    var dt = then ? Math.min(64, now - then) : 16.7;
    then = now;
    cur += (target - cur) * (1 - Math.pow(0.9, dt / 16.7));
    if (Math.abs(target - cur) < 0.4) cur = target;
    window.scrollTo({ top: cur, behavior: 'instant' });
    if (cur !== target) raf = requestAnimationFrame(step); else halt();
  };
  window.addEventListener('wheel', function (e) {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey) return;
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    if (ownScroller(e.target)) return;
    if (getComputedStyle(document.body).overflowY === 'hidden') return;
    e.preventDefault();
    if (!moving) { target = cur = window.scrollY; moving = true; }
    var d = e.deltaY * (e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? window.innerHeight : 1);
    target = Math.max(0, Math.min(maxY(), target + d));
    if (!raf) raf = requestAnimationFrame(step);
  }, { passive: false });
  /* Le clavier, un clic sur une ancre ou la barre de défilement reprennent la main. */
  ['keydown', 'pointerdown'].forEach(function (type) { window.addEventListener(type, halt, { passive: true }); });
  window.addEventListener('scroll', function () { if (!moving) target = cur = window.scrollY; }, { passive: true });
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

/* Les cinq essais : la ligne se remplit avec le défilement et chaque essai
 * s'allume quand on l'atteint (de gauche à droite sur une rangée, de haut en
 * bas quand ils s'empilent). Sans mouvement, tout est allumé d'emblée. */
(function () {
  var list = document.querySelector('.proof-list');
  if (!list || !('requestAnimationFrame' in window)) return;
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  var items = Array.prototype.slice.call(list.children);
  list.classList.add('is-scrub');
  var queued = false;
  var proofPin = list.closest('[data-proof-pin]');
  function paint() {
    queued = false;
    if (proofPin && proofPin.classList.contains('is-pinned')) return;
    var vh = window.innerHeight;
    var r = list.getBoundingClientRect();
    var p = Math.max(0, Math.min(1, (vh * 0.85 - r.top) / (vh * 0.55)));
    list.style.setProperty('--p', p.toFixed(3));
    var rowTop = null, k = 0;
    items.forEach(function (li) {
      var t = li.getBoundingClientRect().top;
      if (rowTop === null || Math.abs(t - rowTop) > 4) { rowTop = t; k = 0; } else { k += 1; }
      li.classList.toggle('is-lit', t < vh * 0.78 - k * vh * 0.09);
    });
  }
  function ask() { if (!queued) { queued = true; requestAnimationFrame(paint); } }
  window.addEventListener('scroll', ask, { passive: true });
  window.addEventListener('resize', ask, { passive: true });
  paint();
})();

/* Les trois piliers dessinés : sur grand écran, une scène épinglée que le
 * défilement fait passer d'un pilier à l'autre ; le rail se remplit. */
(function () {
  var pin = document.querySelector('[data-feat-pin]');
  if (!pin || !window.matchMedia) return;
  /* Sous 600 px, pas de scène tenue : les trois dessins s'empilent en cartes (site.css). */
  var mq = window.matchMedia('(prefers-reduced-motion: no-preference) and (min-width: 601px)');
  var feats = pin.querySelectorAll('.feat');
  var ticks = pin.querySelectorAll('.feat-tick');
  if (feats.length < 2) return;
  var on = -1, queued = false;
  function paint() {
    queued = false;
    if (!pin.classList.contains('is-pinned')) return;
    var r = pin.getBoundingClientRect();
    var span = r.height - window.innerHeight;
    var p = span > 0 ? Math.max(0, Math.min(0.9999, -r.top / span)) : 0;
    var x = p * feats.length, i = Math.floor(x);
    ticks.forEach(function (t, k) { t.querySelector('.feat-bar').style.setProperty('--fill', String(k < i ? 1 : k > i ? 0 : (x - i).toFixed(3))); t.classList.toggle('is-on', k === i); });
    if (i !== on) { feats.forEach(function (f, k) { f.classList.toggle('is-on', k === i); }); on = i; }
  }
  function ask() { if (!queued) { queued = true; requestAnimationFrame(paint); } }
  function apply() {
    pin.classList.toggle('is-pinned', mq.matches);
    if (!mq.matches) feats.forEach(function (f) { f.classList.remove('is-on'); });
    on = -1; ask();
  }
  if (mq.addEventListener) mq.addEventListener('change', apply);
  window.addEventListener('scroll', ask, { passive: true });
  window.addEventListener('resize', ask, { passive: true });
  apply();
})();

/* Les bandes s'ouvrent : tant qu'une bande riad ou bone entre à l'écran, elle
 * reste un panneau en retrait ; elle atteint le plein écran aux deux tiers. */
(function () {
  if (!window.matchMedia) return;
  var mq = window.matchMedia('(min-width: 993px) and (prefers-reduced-motion: no-preference)');
  var bands = document.querySelectorAll('.section--band');
  if (!bands.length) return;
  var queued = false;
  function paint() {
    queued = false;
    var vh = window.innerHeight;
    bands.forEach(function (b) {
      if (!mq.matches) { b.classList.remove('is-wipe'); return; }
      b.classList.add('is-wipe');
      var top = b.getBoundingClientRect().top;
      var p = Math.max(0, Math.min(1, (vh - top) / (vh * 0.66)));
      b.style.setProperty('--wipe', (1 - p).toFixed(3));
    });
  }
  function ask() { if (!queued) { queued = true; requestAnimationFrame(paint); } }
  window.addEventListener('scroll', ask, { passive: true });
  window.addEventListener('resize', ask, { passive: true });
  if (mq.addEventListener) mq.addEventListener('change', ask);
  paint();
})();

/* Les cinq essais : sur grand écran, une scène épinglée. Un essai à la fois,
 * son numéro en très grand ; sa pastille bascule pendant qu'il reste à l'écran. */
(function () {
  var pin = document.querySelector('[data-proof-pin]');
  if (!pin || !window.matchMedia) return;
  var mq = window.matchMedia('(prefers-reduced-motion: no-preference)');
  var list = pin.querySelector('.proof-list');
  var items = list ? list.children : [];
  if (items.length < 2) return;
  var queued = false;
  function paint() {
    queued = false;
    if (!pin.classList.contains('is-pinned')) return;
    var r = pin.getBoundingClientRect();
    var span = r.height - window.innerHeight;
    var p = span > 0 ? Math.max(0, Math.min(0.9999, -r.top / span)) : 0;
    var x = p * items.length, i = Math.floor(x), f = x - i;
    list.style.setProperty('--p', p.toFixed(3));
    for (var k = 0; k < items.length; k++) {
      items[k].classList.toggle('is-on', k === i);
      items[k].classList.toggle('is-lit', k < i || (k === i && f > 0.12));
      items[k].classList.toggle('is-past', k < i);
    }
  }
  function ask() { if (!queued) { queued = true; requestAnimationFrame(paint); } }
  function apply() {
    pin.classList.toggle('is-pinned', mq.matches);
    if (!mq.matches) for (var k = 0; k < items.length; k++) items[k].classList.remove('is-on');
    ask();
    window.dispatchEvent(new Event('scroll'));
  }
  if (mq.addEventListener) mq.addEventListener('change', apply);
  window.addEventListener('scroll', ask, { passive: true });
  window.addEventListener('resize', ask, { passive: true });
  apply();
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
  if (q) q.classList.add('is-scrub');
  var queued = false;
  function paint() {
    queued = false;
    var vh = window.innerHeight;
    if (rec) {
      var t = rec.getBoundingClientRect().top;
      rec.style.setProperty('--print', Math.max(0, Math.min(1, (vh * 0.95 - t) / (vh * 0.5))).toFixed(3));
    }
    if (words.length) {
      var r = q.getBoundingClientRect();
      var p = Math.max(0, Math.min(1, (vh * 0.8 - r.top) / (r.height + vh * 0.3)));
      var n = Math.round(p * words.length);
      for (var k = 0; k < words.length; k++) words[k].classList.toggle('is-lit', k < n);
    }
  }
  function ask() { if (!queued) { queued = true; requestAnimationFrame(paint); } }
  window.addEventListener('scroll', ask, { passive: true });
  window.addEventListener('resize', ask, { passive: true });
  paint();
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
