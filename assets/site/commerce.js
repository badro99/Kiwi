/* Kiwi Commerce · ce qui bouge et ce qui s'envoie sur la page (et nulle part
 * ailleurs : tools/commerce-page.mjs la charge seule).
 *
 *   · le formulaire : POST /api/demo-request, la demande arrive dans la console
 *     « Démos » ; si l'envoi rate, le même texte part par WhatsApp ;
 *   · le tableau de bord qui glisse pendant que la page se tient ;
 *   · les démonstrations (film, Google, ChatGPT, publicités, offres) : elles
 *     rejouent tant qu'on les regarde et s'arrêtent hors de l'écran.
 *
 * Sous « réduire les animations », seuls le formulaire et le tableau de bord
 * (par sauts) restent actifs : les scènes montrent leur état final. */
(function () {
  'use strict';
  var all = function (q, el) { return Array.prototype.slice.call((el || document).querySelectorAll(q)); };
  var still = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  /* ── Le formulaire ── */
  (function () {
    var form = document.querySelector('[data-form]');
    var done = document.querySelector('[data-done]');
    if (!form || !done) return;
    var WA = '212624495159';
    var button = form.querySelector('button[type="submit"]');
    var label = button.querySelector('[data-label]');
    var idle = label.textContent;
    var fail = form.querySelector('[data-fail]');
    var busy = false;
    var submission = '';

    /* Un envoi garde la même identité : réessayer après une coupure ne crée
     * jamais deux demandes (functions/api/demo-request.js). */
    function uuid() {
      if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
      if (!window.crypto || !crypto.getRandomValues) return '';
      var b = crypto.getRandomValues(new Uint8Array(16));
      b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
      return Array.prototype.map.call(b, function (x) { return ('0' + x.toString(16)).slice(-2); }).join('')
        .replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
    }
    function value(name) { return form.elements[name].value.trim(); }
    function picked(name) { return all('[name="' + name + '"]:checked', form); }
    function shown(input) { return input.nextElementSibling.textContent; }
    function legend(q) { return form.querySelector('[data-q="' + q + '"] legend').textContent.replace(/\s*[?؟]\s*$/, ''); }
    function ask(name) { return form.elements[name].previousElementSibling.textContent; }

    function error(name, on) {
      var input = form.elements[name];
      form.querySelector('[data-err="' + name + '"]').hidden = !on;
      if (on) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid');
    }
    /* La même règle que le serveur : 8 à 15 chiffres, un « + » possible devant. */
    function bad(name) {
      var v = value(name);
      if (name !== 'phone') return !v;
      var digits = v.replace(/\D/g, '').length;
      return !/^[+\d][\d\s().-]*$/.test(v) || digits < 8 || digits > 15;
    }
    var FIELDS = ['firstName', 'business', 'phone'];
    FIELDS.forEach(function (name) {
      form.elements[name].addEventListener('input', function () { if (!bad(name)) error(name, false); });
    });

    function message() {
      var lang = document.documentElement.lang, is = lang === 'fr' ? '\u00a0: ' : ': ', and = lang === 'ar' ? '، ' : ', ';
      var when = picked('day').concat(picked('part')).map(shown).join(and);
      var what = picked('svc').map(shown).join(and);
      return [form.dataset.ask, '',
        ask('firstName') + is + value('firstName'), ask('business') + is + value('business'), ask('phone') + is + value('phone'),
        what ? legend('svc') + is + what : '', when ? legend('when') + is + when : '',
      ].filter(function (line, i) { return line || i === 1; }).join('\n');
    }
    function sending(on) {
      busy = on;
      button.disabled = on;
      button.setAttribute('aria-busy', String(on));
      label.textContent = on ? form.dataset.sending : idle;
    }
    function failed() {
      fail.querySelector('[data-fail-wa]').href = 'https://wa.me/' + WA + '?text=' + encodeURIComponent(message());
      fail.hidden = false;
    }

    /* « Réserver un appel » sous un service coche ce service. */
    document.addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('[data-book]');
      if (a) all('[name="svc"]', form).forEach(function (c) { c.checked = c.value === a.dataset.book; });
    });

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (busy) return;
      fail.hidden = true;
      var wrong = FIELDS.filter(function (name) { var b = bad(name); error(name, b); return b; });
      if (wrong.length) { form.elements[wrong[0]].focus(); return; }
      submission = submission || uuid();
      var day = picked('day')[0], part = picked('part')[0];
      var names = picked('svc').map(function (c) { return c.value; });
      sending(true);
      var stop = window.AbortController ? new AbortController() : null;
      var late = setTimeout(function () { if (stop) stop.abort(); }, 15000);
      fetch(form.getAttribute('action'), {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: stop ? stop.signal : undefined,
        body: JSON.stringify({
          firstName: value('firstName'), business: value('business'), phone: value('phone'),
          day: day ? day.value : '', part: part ? part.value : '',
          note: 'Kiwi Commerce' + (names.length ? ' : ' + names.join(', ') : ''),
          lang: document.documentElement.lang, page: location.pathname, website: value('website'), submission: submission,
        }),
      }).then(function (r) {
        return r.json().then(function (body) { return { ok: r.ok, body: body }; });
      }).then(function (r) {
        sending(false);
        if (r.ok && r.body && r.body.ok) {
          submission = '';
          done.querySelector('[data-done-slot]').hidden = !day && !part;
          done.querySelector('[data-done-soon]').hidden = !!(day || part);
          done.querySelector('[data-done-ref]').textContent = r.body.reference || '';
          done.querySelector('.k-ref').hidden = !r.body.reference;
          form.hidden = true;
          done.hidden = false;
          done.focus();
        } else if (r.body && r.body.error === 'invalid' && FIELDS.indexOf(r.body.field) >= 0) {
          error(r.body.field, true);
          form.elements[r.body.field].focus();
        } else failed();
      }).catch(function () { sending(false); failed(); }).then(function () { clearTimeout(late); });
    });
  })();

  /* ── Le tableau de bord : la page se tient, les quatre écrans glissent ── */
  all('[data-dash]').forEach(function (sec) {
    var pin = sec.querySelector('.d-pin'), stage = sec.querySelector('.d-stage'), track = sec.querySelector('.d-track');
    var items = all('.d-list li', sec), cards = all('.d-card', sec);
    var now = -1, wait = false, last = items.length - 1;
    function draw() {
      wait = false;
      var r = pin.getBoundingClientRect(), run = r.height - stage.offsetHeight;
      var p = Math.min(1, Math.max(0, -r.top / run)) * last, k = Math.min(last, Math.floor(p));
      /* chaque écran reste, puis glisse au milieu du parcours */
      var f = Math.min(1, Math.max(0, (p - k - .3) / .4));
      f = f * f * (3 - 2 * f);
      if (still) f = f >= .5 ? 1 : 0;
      track.style.setProperty('--x', (k + f).toFixed(4));
      var on = Math.round(k + f), settled = Math.abs(k + f - on) < .12;
      if (on !== now) {
        now = on;
        items.forEach(function (x, i) { x.classList.toggle('is-on', i === on); });
      }
      cards.forEach(function (x) { x.classList.toggle('is-on', settled && Number(x.dataset.on) === on && r.top < stage.offsetHeight * .5); });
    }
    function ask() { if (!wait) { wait = true; requestAnimationFrame(draw); } }
    all('[data-dash-go]', sec).forEach(function (b) {
      b.addEventListener('click', function () {
        var r = pin.getBoundingClientRect();
        window.scrollTo({ top: window.scrollY + r.top + (r.height - stage.offsetHeight) * b.dataset.dashGo / last, behavior: still ? 'auto' : 'smooth' });
      });
    });
    window.addEventListener('scroll', ask, { passive: true });
    window.addEventListener('resize', ask);
    draw();
  });

  if (still) return;

  /* Chaque scène sait démarrer et se remettre à zéro. Elle rejoue à chaque retour. */
  var scenes = [];
  function scene(el, start, stop) { scenes.push({ el: el, panel: el.closest('.k-panel'), start: start, stop: stop, on: false }); }

  /* Les films du site ; la commande tombe au moment où la pièce est choisie. */
  all('[data-film]').forEach(function (v) {
    var note = v.dataset.order ? document.querySelector('.k-notif') : null, at = Number(v.dataset.order), last = 0;
    if (note) v.addEventListener('timeupdate', function () {
      if (last < at && v.currentTime >= at) { note.classList.remove('is-in'); void note.offsetWidth; note.classList.add('is-in'); }
      last = v.currentTime;
    });
    scene(v, function () {
      if (v.currentTime) v.currentTime = 0;
      last = 0;
      var p = v.play();
      if (p) p.catch(function () { /* lecture refusée : l'image d'attente reste */ });
    }, function () { v.pause(); });
  });

  /* La recherche Google et la conversation ChatGPT. */
  all('.k-gpt').forEach(function (g) {
    [['.c-me', 150, 0], ['.c-mark', 800, 0], ['.c-say > span', 1100, 55], ['.c-cards > span', 3200, 160], ['.c-src', 3800, 0]].forEach(function (s) {
      all(s[0], g).forEach(function (n, i) { n.style.setProperty('--d', (s[1] + i * s[2]) + 'ms'); });
    });
  });
  all('[data-play]').forEach(function (b) {
    var t = b.querySelector('[data-type]'), full = t && t.textContent, timer = 0, hold = t ? 6800 : 10500;
    function reset() {
      clearTimeout(timer);
      b.classList.remove('is-on', 'is-again');
      if (t) { t.classList.remove('is-typing'); t.textContent = '\u00a0'; }
    }
    function show() { b.classList.add('is-on'); timer = setTimeout(again, hold); }
    function again() {
      if (!t) { reset(); timer = setTimeout(play, 650); return; }
      b.classList.add('is-again');
      t.textContent = '\u00a0';
      timer = setTimeout(play, 500);
    }
    function play() {
      if (!t) { show(); return; }
      var i = 0;
      t.classList.add('is-typing');
      (function key() {
        t.textContent = full.slice(0, ++i);
        timer = i < full.length ? setTimeout(key, 42) : setTimeout(function () {
          t.classList.remove('is-typing');
          b.classList.remove('is-again', 'is-on');
          void b.offsetWidth;
          show();
        }, 260);
      })();
    }
    b.classList.add('is-armed');
    reset();
    scene(b, function () { reset(); void b.offsetWidth; play(); }, reset);
  });

  /* La story : trois publicités qui défilent, un clic passe à la suivante. */
  all('[data-story]').forEach(function (b) {
    var slides = all('.s', b), bars = all('.a-prog span', b), i = 0, timer = 0, run = false;
    function show(n) {
      i = n % slides.length;
      clearTimeout(timer);
      slides.forEach(function (x) { x.classList.remove('is-on'); });
      bars.forEach(function (x, k) { x.classList.remove('is-now'); x.classList.toggle('is-done', k < i); });
      void b.offsetWidth;
      slides[i].classList.add('is-on');
      bars[i].classList.add('is-now');
      if (run) timer = setTimeout(function () { show(i + 1); }, 5500);
    }
    b.addEventListener('click', function () { show(i + 1); });
    scene(b, function () { run = true; show(0); }, function () { run = false; clearTimeout(timer); });
  });

  /* Les offres : code, pack, livraison. Chacune a son rythme. */
  all('[data-offer]').forEach(function (o, n) {
    var timer = 0, hold = [4300, 5000, 4600][n % 3];
    function on() { o.classList.add('is-on'); timer = setTimeout(off, hold); }
    function off() { o.classList.remove('is-on'); timer = setTimeout(on, 550); }
    o.classList.add('is-armed');
    scene(o, on, function () { clearTimeout(timer); o.classList.remove('is-on'); });
  });

  /* Ce qui bouge en continu s'arrête hors de l'écran. */
  all('[data-live]').forEach(function (e) {
    scene(e, function () { e.classList.add('is-live'); }, function () { e.classList.remove('is-live'); });
  });

  /* Les panneaux se recouvrent : on mesure la partie vraiment visible, sans ce
   * que le panneau suivant cache. */
  var panels = all('.k-panel'), asked = false;
  function look() {
    asked = false;
    var vh = window.innerHeight;
    scenes.forEach(function (s) {
      var r = s.el.getBoundingClientRect(), next = s.panel ? panels[panels.indexOf(s.panel) + 1] : null;
      var low = Math.min(r.bottom, vh, next ? next.getBoundingClientRect().top : vh);
      var part = Math.max(0, low - Math.max(r.top, 60)) / Math.min(r.height, vh);
      if (!s.on && part >= .5) { s.on = true; s.start(); } else if (s.on && part < .12) { s.on = false; s.stop(); }
    });
  }
  function ask() { if (!asked) { asked = true; requestAnimationFrame(look); } }
  window.addEventListener('scroll', ask, { passive: true });
  window.addEventListener('resize', ask);
  window.addEventListener('load', ask);
  ask();
})();
