/* kiwi-os.com · accueil et pages métier (tools/build-site.mjs).
 * Deux choses seulement : l'apparition unique des blocs [data-reveal] au
 * centre de l'écran, et le choix mensuel / annuel des tarifs. Sans script,
 * tout est visible et les prix mensuels s'affichent. */
(function () {
  'use strict';
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var blocks = document.querySelectorAll('[data-reveal]');
  if (!reduce && 'IntersectionObserver' in window) {
    var seen = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-in');
        seen.unobserve(entry.target);
      });
    }, { rootMargin: '0px 0px -40% 0px' });
    blocks.forEach(function (el) { seen.observe(el); });
  } else {
    blocks.forEach(function (el) { el.classList.add('is-in'); });
  }

  var pricing = document.getElementById('pricing');
  if (!pricing) return;
  pricing.querySelectorAll('.billing button').forEach(function (button) {
    button.addEventListener('click', function () {
      pricing.setAttribute('data-period', button.getAttribute('data-period'));
      pricing.querySelectorAll('.billing button').forEach(function (other) {
        var on = other === button;
        other.classList.toggle('on', on);
        other.setAttribute('aria-pressed', String(on));
      });
    });
  });
})();
