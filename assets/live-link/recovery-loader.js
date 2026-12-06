/* Loads the panel that shows sale copies set aside for review (assets/queue-recovery.js).
 * r22 sync#B0: live-link imported it once and swallowed a failure, so a network hiccup at start-up left blocked
 * money without its panel and without a word. A failed import is cached per URL, so each retry asks a fresh
 * address; after three quick retries it waits for the network to come back, and when sale copies are waiting
 * the merchant is told through the shared persistence notice. */
(function () {
  'use strict';
  if (typeof document === 'undefined' || !document.createElement) return;
  var told = false;
  function copiesWaiting() {
    var live = window.KiwiLive;
    try {
      if (live && live.queueRecoveryCopies && (live.queueRecoveryCopies() || []).length) return true;
      return !!(live && live.queueStatus && (live.queueStatus() || {}).lastError === 'queue-recovery-required');
    } catch (_) { return false; }
  }
  function tell() {
    if (told || !copiesWaiting()) return;
    told = true;
    var send = function () { window.dispatchEvent(new CustomEvent('kiwi:persistence-notice', { detail: { key: 'persist.recoveryPanel' } })); };
    if (document.querySelector('script[src*="persistence-notices.js"]')) return send();
    var script = document.createElement('script');
    script.src = 'assets/persistence-notices.js?v=3';
    script.onload = send;
    document.head.appendChild(script);
  }
  function load(attempt) {
    import('../queue-recovery.js?v=18' + (attempt ? '&retry=' + attempt : '')).catch(function () {
      if (attempt < 3) return void setTimeout(function () { load(attempt + 1); }, 1000 * Math.pow(2, attempt + 1));
      window.addEventListener('online', function () { load(attempt + 1); }, { once: true });
      tell();
    });
  }
  load(0);
})();
