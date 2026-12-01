/* Hardware keyboard affordances and shortcuts for the shared till controls. */
(function () {
  'use strict';
  var html = document.documentElement;
  var style = document.createElement('style');
  style.textContent = '.kiwi-key-hint{display:none}html.kiwi-hw-keys .kiwi-key-hint{display:inline-block;position:absolute;inset-inline-end:4px;top:4px;font:normal 600 10px/1.2 sans-serif;color:inherit;border:1px solid currentColor;border-radius:3px;padding:2px;opacity:.75;pointer-events:none}html.kiwi-hw-keys .kiwi-key-parent{position:relative}@media print,(max-width:599px){html.kiwi-hw-keys .kiwi-key-hint{display:none}}';
  document.head.appendChild(style);
  function hints() {
    [['#pay-charge','F2'],['#pay-card','F3'],['#pay-split','F4'],['#cash-confirm','↵'],['#card-confirm','↵'],['#cash-modal-close','Esc'],['#card-modal-close','Esc']].forEach(function (pair) {
      var b = document.querySelector(pair[0]); if (!b || b.querySelector('.kiwi-key-hint')) return;
      b.classList.add('kiwi-key-parent'); var k = document.createElement('kbd'); k.className = 'kiwi-key-hint'; k.setAttribute('aria-hidden','true'); k.textContent = pair[1]; b.appendChild(k);
    });
  }
  document.addEventListener('DOMContentLoaded', hints);
  if (document.readyState !== 'loading') hints();
  document.addEventListener('keydown', function (e) {
    var target = e.composedPath()[0];
    var typing = !!(target && (target.matches && target.matches('input,textarea,select') || target.isContentEditable));
    /* A phone's on-screen keyboard fires trusted keydowns too: typing a dish
       comment lit « F4 » on Diviser. Only keys outside a field, or any key on
       a fine pointer, mean a desk keyboard (audit 2026-12-01). */
    if (e.isTrusted && (!typing || !(window.matchMedia && matchMedia('(pointer: coarse)').matches))) html.classList.add('kiwi-hw-keys');
    if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
    if (typing) return;
    var modal = document.querySelector('.modal-veil.is-open,.drawer-veil.is-open,.cloture-veil.is-open,.drawer.is-open,[role="dialog"][open],k-sheet[open],k-pin[open]');
    if (modal) return;
    if (e.key === '/') {
      var search = document.querySelector('#ep-search-q, #bq-sell-ean, #lb-q, #ph-q, [data-product-search]');
      if (search && search.offsetParent !== null) { e.preventDefault(); search.focus(); }
      return;
    }
    var frame = window.KiwiTillFrame;
    if (!frame || !document.body.classList.contains('is-unlocked')) return;
    var pay = frame.pane('pay'), bill = document.querySelector('k-bill');
    if (!bill || !bill.isConnected) return;
    var paying = pay && !pay.hidden;
    if (frame.busy() && !paying) return;
    if (paying && pay.__tipEntry) return;
    var button = null;
    if (paying) {
      if (e.key === 'F2' || e.key === 'F3') button = pay.shadowRoot.querySelector('[data-method="' + (e.key === 'F2' ? 'cash' : 'card') + '"]');
      else if (e.key === 'Enter' && !pay.__tipEntry) button = pay.shadowRoot.querySelector('[data-w="confirm"]');
      else if (e.key === 'Escape') button = pay.shadowRoot.querySelector('[data-w="leave"]');
      else if (e.key === 'F4' && !pay.__tipEntry) { var leave = pay.shadowRoot.querySelector('[data-w="leave"]'); if (leave && !leave.disabled) { leave.click(); button = bill.shadowRoot.querySelector('[data-w="split"]'); } }
    } else if (e.key === 'F4') button = bill.shadowRoot.querySelector('[data-w="split"]');
    else if (e.key === 'F2' || e.key === 'F3') {
      var open = bill.shadowRoot.querySelector('[data-w="pay"]');
      if (open && !open.disabled) { open.click(); pay = frame.pane('pay'); if (pay && !pay.hidden) button = pay.shadowRoot.querySelector('[data-method="' + (e.key === 'F2' ? 'cash' : 'card') + '"]'); }
    }
    if (['F2','F3','F4'].includes(e.key) || (paying && ['Enter','Escape'].includes(e.key))) { e.preventDefault(); e.stopImmediatePropagation(); }
    if (button && !button.disabled && button.getAttribute('aria-disabled') !== 'true') { e.preventDefault(); e.stopImmediatePropagation(); button.click(); }
  }, true);
})();
