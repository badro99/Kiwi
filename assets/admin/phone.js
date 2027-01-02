/* Move the original controls, including their permissions, translations and counters. */
(function () {
  'use strict';
  const phone = matchMedia('(max-width:720px)');
  const nav = document.querySelector('.op-navigation');
  const menu = document.getElementById('op-more-links');
  const more = document.getElementById('op-more');
  const demos = nav.querySelector('[data-op-route="demos"]');
  const directory = nav.querySelector('[data-op-route="directory"]');
  const clients = nav.querySelector('[data-op-route="clients"]');
  const originalNext = directory.nextElementSibling;
  const shade = document.createElement('div');
  shade.className = 'op-shade';
  shade.setAttribute('aria-hidden', 'true');
  nav.before(shade);
  function open() { return more.getAttribute('aria-expanded') === 'true'; }
  function layout() {
    if (open()) more.click();
    if (phone.matches) {
      menu.prepend(demos);
      more.before(directory);
    } else {
      clients.before(demos);
      originalNext.before(directory);
    }
    more.classList.toggle('waiting', !!menu.querySelector('.op-n:not([hidden])'));
  }
  layout();
  phone.addEventListener('change', layout);
  // Keep the existing menu controller and its Escape / outside-click handling.
  more.addEventListener('click', function () {
    if (open()) {
      menu.scrollTop = 0;
      (menu.querySelector('[aria-current="page"]') || menu.querySelector('a')).focus();
    }
  });
  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && open()) more.focus();
  }, true);
  window.addEventListener('hashchange', function () {
    if (open()) more.click();
  });
})();
