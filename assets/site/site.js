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
  var stage = document.querySelector('.hero-visual[data-tilt]');
  var ticking = false;
  function onScroll() {
    ticking = false;
    var max = Math.max(1, root.scrollHeight - window.innerHeight);
    root.style.setProperty('--scroll', (Math.min(1, window.scrollY / max)).toFixed(4));
    if (stage) {
      var top = stage.getBoundingClientRect().top;
      var t = Math.max(0, Math.min(1, top / (window.innerHeight * 0.7)));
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

  /* ── Sélecteur de métier ────────────────────────────────────────────── */
  var picker = document.querySelector('[data-switch]');
  var till = document.getElementById('hero-till');
  if (picker && till) {
    var buttons = Array.prototype.slice.call(picker.querySelectorAll('button'));
    var img = till.querySelector('img');
    var tag = till.querySelector('.till-tag');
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
      var swap = function () {
        if (mine !== token) return;
        img.src = next.src;
        img.alt = b.getAttribute('data-alt');
        if (tag) {
          tag.href = b.getAttribute('data-href');
          tag.querySelector('span').textContent = b.getAttribute('data-name');
          tag.querySelector('.ms').style.setProperty('--ms', 'url(/assets/icons/material/' + b.getAttribute('data-icon') + '.svg)');
        }
        till.classList.remove('is-swapping');
        /* Le dôme s'éclaire au moment où la nouvelle caisse se pose. */
        if (heroVisual && !reduce) {
          heroVisual.classList.add('is-flare');
          setTimeout(function () { heroVisual.classList.remove('is-flare'); }, 310);
        }
      };
      if (reduce) { swap(); return; }
      till.classList.add('is-swapping');
      var ready = next.decode ? next.decode() : Promise.resolve();
      Promise.all([ready.catch(function () {}), new Promise(function (r) { setTimeout(r, 280); })]).then(swap);
    };
    var tick = function () { if (!held && !chosen && !document.hidden) show((current + 1) % buttons.length); };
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
      var preload = function () { buttons.forEach(function (b) { var p = new Image(); p.src = b.getAttribute('data-src'); }); };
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
