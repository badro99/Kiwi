/* Keep the existing recovery list reachable at the point of failure. */
(function () {
  'use strict';
  function tr(text) { return window.KiwiCaisseLang ? window.KiwiCaisseLang.tr(text) : text; }
  var localCount = 0, relayCount = 0, relayIds = [], relayLabels = '', reprintNote = '', reprinting = false;
  /* listed : ce que le panneau « Tickets non imprimés » a trouvé au-delà des bons de cuisine (reçus
     déposés sur le relais). open : le panneau est ouvert, l'alerte se retire pour ne pas le couvrir. */
  var listed = 0, open = false;
  /* A failed receipt is its own entry, not part of the relay count. Failures are tracked by receipt identity
     (meta.ref; '' when unknown): printing the next customer's receipt must not hide this customer's unprinted one,
     and reprinting THIS receipt clears only its own entry. */
  var receiptFailed = new Set();
  /* Parti sans réponse de l'imprimante (kitchen-print-queue.js) : seul quelqu'un devant elle sait s'il est sorti. */
  function settle(printed) { var K = window.KiwiKitchenPrint; if (K && K.settleUnsure) K.settleUnsure(printed); }
  /* Un bon de cuisine qui n'est jamais sorti (Browse, 25 nov. 2026) : l'alerte nomme la table et porte
     « Réimprimer » sur place, sans passer par les réglages en plein service. « Voir » ouvre la liste complète. */
  function reprint() {
    var K = window.KiwiKitchenPrint;
    if (reprinting || !K || typeof K.reprintUnprinted !== 'function' || !relayIds.length) return;
    reprinting = true; reprintNote = ''; paint();
    K.reprintUnprinted(relayIds.slice()).then(function (r) {
      reprinting = false;
      if (r && r.ok) setTimeout(function () { if (!reprinting) { reprintNote = ''; paint(); } }, 8000);
      reprintNote = r && r.ok ? tr('Réimpression envoyée.')
        : r && r.why === 'relay-offline' ? tr('Le pont d’impression est hors ligne : allumez la tablette du pont, puis réessayez.')
        : tr('Réimpression non confirmée. Vérifiez la connexion et le pont, puis réessayez.');
      paint();
    }, function () { reprinting = false; reprintNote = tr('Réimpression non confirmée. Vérifiez la connexion et le pont, puis réessayez.'); paint(); });
  }
  /* Une alerte qui reste : elle se range quand une fenêtre est ouverte, sinon
     elle couvre le bas de la feuille (« À qui ? » d'une sortie, 1er déc. 2026).
     Elle revient à la fermeture ; les autres toasts restent visibles. */
  try {
    var cssHost = document.head || document.documentElement;
    if (cssHost && !document.getElementById('caisse-print-recovery-css')) {
      var hideCss = document.createElement('style');
      hideCss.id = 'caisse-print-recovery-css';
      hideCss.textContent = 'body:has(.modal-veil.is-open) #caisse-print-recovery,body:has(k-sheet[open]) #caisse-print-recovery.is-folded,body:has(.vx-ticket-open) #caisse-print-recovery.is-folded,body.ticket-open #caisse-print-recovery.is-folded{display:none}'
        + '#caisse-print-recovery.is-folded{position:fixed;z-index:120;display:flex;align-items:center;gap:8px;width:auto;max-width:calc(100vw - 24px);min-height:44px;padding:0 16px 0 10px;border-radius:22px;cursor:pointer;inset-inline-start:100px;bottom:calc(12px + var(--kiwi-safe-bottom, env(safe-area-inset-bottom, 0px)))}'
        + '#caisse-print-recovery.is-folded .toast-desc{display:none!important}#caisse-print-recovery.is-folded .toast-title{margin:0;white-space:nowrap}'
        + '@media (max-width:767.98px){#caisse-print-recovery.is-folded{inset-inline-start:auto;inset-inline-end:12px;bottom:calc(84px + var(--kiwi-safe-bottom, env(safe-area-inset-bottom, 0px)))}}';
      cssHost.appendChild(hideCss);
    }
  } catch (_) {}
  /* Une seule alerte à la fois, la plus pressante : « ask » (le papier est-il sorti ?), « wait » (l'imprimante
     est éteinte ou sans papier, la file réessaie), « lost » (il faut le réimprimer). */
  var mode = '', modeAt = 0, trying = false;
  /* Un reçu qui attend n'empêche pas de vendre : dite, l'alerte se range en une étiquette qu'on touche pour la
     rouvrir (sur téléphone elle couvrait le menu et la recherche jusqu'au retour de l'imprimante). Un bon de
     cuisine qui manque, ou une question, reste ouvert : personne ne prépare le plat. */
  var folded = false, foldKey = '', foldTimer = 0, FOLD_MS = 8000;
  function fold(entry, may, key) {
    if (!may || key !== foldKey) { clearFold(); if (folded) place(entry, false); }
    if (may && !folded && !foldTimer) foldTimer = setTimeout(function () { foldTimer = 0; var e = document.getElementById('caisse-print-recovery'); if (e) place(e, true); }, FOLD_MS);
    foldKey = key;
  }
  function clearFold() { if (foldTimer) clearTimeout(foldTimer); foldTimer = 0; }
  function place(entry, small) {
    folded = small;
    entry.className = 'toast is-warn' + (small ? ' is-folded' : '');
    entry.setAttribute('role', small ? 'button' : 'alert');
    entry.setAttribute('tabindex', small ? '0' : '-1');
    ((!small && document.getElementById('toast-stack')) || document.body).appendChild(entry);
  }
  function reopen(entry, event) {
    if (!folded) return false;
    event.preventDefault(); event.stopPropagation();
    modeAt = Date.now(); place(entry, false); foldKey = ''; paint();
    return true;
  }
  function setup(opts) {
    if (!window.KiwiPrinter) return;
    open = true; paint();
    Promise.resolve(window.KiwiPrinter.openSetup(opts)).then(function () {
      if (!document.getElementById('kpr-ov')) { open = false; paint(); }   // le panneau n'a pas pu s'ouvrir
    }, function () { open = false; paint(); });
  }
  function tryAgain() {
    var K = window.KiwiKitchenPrint, from = Date.now();
    if (trying || !K || !K.retryNow) return;
    trying = true; paint();
    var end = function () { setTimeout(function () { trying = false; paint(); }, Math.max(0, 700 - (Date.now() - from))); };
    Promise.resolve(K.retryNow('waiting')).then(end, end);
  }
  /* Le bouton change de sens avec l'alerte : un doigt parti pour l'ancien ne déclenche pas le nouveau. */
  function press(first) {
    if (Date.now() - modeAt < 400) return;
    if (mode === 'ask') settle(first);
    else if (mode === 'wait') { if (first) tryAgain(); else setup(); }
    else if (first) reprint();
    else setup({ kind: 'recovery', receipts: receiptFailed.size });
  }
  function reason(list) {
    var codes = list.map(function (p) { return p.error; });
    if (codes.indexOf('relay-offline') >= 0) return tr('Le pont d’impression est hors ligne : allumez la tablette du pont, puis réessayez.');
    if (codes.every(function (c) { return /not-configured$/.test(c); })) return tr('Aucune imprimante réglée sur cette caisse.');
    return tr('L’imprimante ne répond pas. Vérifiez qu’elle est allumée et qu’il reste du papier.');
  }
  function paint() {
    var K = window.KiwiKitchenPrint, papers = K && K.papers ? K.papers() : [];
    var asks = papers.filter(function (p) { return p.state === 'unsure'; }), waits = papers.filter(function (p) { return p.state === 'waiting'; });
    papers.forEach(function (p) { if (p.type === 'receipt') receiptFailed.delete(p.ref); });   // la file s'en occupe
    var count = localCount + relayCount + receiptFailed.size + listed;
    var now = open ? '' : asks.length ? 'ask' : waits.length ? 'wait' : count || reprintNote ? 'lost' : '';
    if (now !== mode) { mode = now; modeAt = Date.now(); }
    var entry = document.getElementById('caisse-print-recovery');
    if (!mode) { clearFold(); folded = false; foldKey = ''; if (entry) entry.remove(); return; }
    if (!entry) {
      entry = document.createElement('div');
      entry.id = 'caisse-print-recovery'; entry.className = 'toast is-warn'; entry.style.pointerEvents = 'auto';
      entry.setAttribute('role', 'alert');
      var btn = 'font:inherit;font-size:13px;font-weight:650;border-radius:12px;padding:8px 14px;cursor:pointer;min-height:44px;';
      var part = function (tag, attr, cls, css) {
        var n = document.createElement(tag);
        if (attr) n.setAttribute(attr, '');
        if (cls) n.className = cls;
        if (css) n.style.cssText = css;
        if (tag === 'button') n.type = 'button';
        return n;
      };
      var copy = part('div', '', 'toast-copy'), row = part('span', '', 'toast-desc', 'display:flex;flex-wrap:wrap;gap:8px;margin-top:8px');
      row.appendChild(part('button', 'data-reprint', '', btn + 'border:0;background:var(--atlas,#0B6E4F);color:var(--paper,#F7F5F0)'));
      row.appendChild(part('button', 'data-view', '', btn + 'border:1px solid rgba(10,15,13,.18);background:transparent;color:#0A0F0D'));
      copy.appendChild(part('span', 'data-msg', 'toast-title'));
      copy.appendChild(part('span', 'data-note', 'toast-desc'));
      copy.appendChild(row);
      entry.appendChild(copy);
      folded = false;
      entry.addEventListener('click', function (e) { reopen(entry, e); });
      entry.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') reopen(entry, e); });
      entry.querySelector('[data-reprint]').addEventListener('click', function () { press(true); });
      entry.querySelector('[data-view]').addEventListener('click', function () { press(false); });
      (document.getElementById('toast-stack') || document.body).appendChild(entry);
    }
    var some = mode === 'ask' ? asks : waits, names = some.map(function (p) { return p.label; }).filter(Boolean).slice(0, 4).join(', ');
    var msg = relayCount
      ? (relayCount > 1 ? tr(relayCount + ' bons de cuisine non imprimés') : tr('Bon de cuisine non imprimé')) + (relayLabels ? ' · ' + relayLabels : '')
      : count > 1 ? tr('Tickets non imprimés') + ' · ' + count : tr('Ticket non imprimé');
    if (reprintNote) msg = (msg ? msg + ' · ' : '') + reprintNote;
    if (mode === 'ask') msg = tr('Le papier est-il sorti ?');
    if (mode === 'wait') msg = waits.length > 1 ? tr('Papiers en attente') + ' · ' + waits.length : tr(waits[0].type === 'receipt' ? 'Reçu en attente' : 'Bon de cuisine en attente');
    entry.querySelector('[data-msg]').textContent = msg;
    var note = entry.querySelector('[data-note]'), why = mode === 'ask' ? tr('L’imprimante n’a pas répondu.') : mode === 'wait' ? reason(waits) : '';
    note.hidden = !why; note.textContent = why && (names ? names + ' · ' : '') + why;
    var act = entry.querySelector('[data-reprint]'), view = entry.querySelector('[data-view]');
    act.hidden = mode === 'lost' && (!relayIds.length || !(K && K.reprintUnprinted));
    act.disabled = mode === 'lost' ? reprinting : mode === 'wait' && trying;
    act.textContent = tr(mode === 'ask' ? 'Oui, il est sorti' : mode === 'wait' ? (trying ? 'Nouvel essai…' : 'Réessayer') : reprinting ? 'Réimpression…' : 'Réimprimer');
    view.hidden = mode === 'lost' && !count;
    fold(entry, mode !== 'ask' && !localCount && !relayCount && !reprintNote && !trying && waits.every(function (p) { return p.type === 'receipt'; }), mode + ':' + waits.length + ':' + count);
    view.textContent = mode === 'ask' ? tr('Non, réimprimer') : mode === 'wait' ? tr('Régler l’imprimante') : tr('Voir les tickets non imprimés') + ' (' + count + ')';
  }
  if (window.KiwiCaisseLang && window.KiwiCaisseLang.subscribe) window.KiwiCaisseLang.subscribe(paint);
  window.addEventListener('kiwi:kitchen-print-unprinted', function (event) {
    var d = event.detail || {};
    relayCount = Number(d.count) || 0;
    relayIds = Array.isArray(d.ids) ? d.ids.slice(0, 20) : [];
    relayLabels = String(d.labels || '');
    if (!relayCount && reprintNote && !reprinting) reprintNote = '';   // tout est ressorti : l'alerte s'en va
    paint();
  });
  /* Le panneau a montré la liste : elle fait foi. Les reçus comptés ici y sont (déposés sur le relais)
     ou il a dit de les reprendre depuis « Vendus » ; il reste ce qu'elle compte encore. */
  window.addEventListener('kiwi:print-unprinted-reviewed', function (event) {
    var d = event.detail || {};
    if (d.closed) open = false;
    if (typeof d.remaining === 'number') { receiptFailed.clear(); listed = Math.max(0, d.remaining - localCount - relayCount); }
    paint();
  });
  window.addEventListener('kiwi:kitchen-print-status', function (event) {
    var d = event.detail || {};
    if (d.uncertain || d.waiting || mode === 'ask' || mode === 'wait') paint();
  });
  window.addEventListener('kiwi:kitchen-print-recovery', function (event) { localCount = Number(event.detail && event.detail.recoverable) || 0; paint(); });
  /* Le résultat vient de receipt.js en donnée ({ ok }), pas du texte d'un toast : un changement de
     libellé ou de langue ne casse plus l'entrée. */
  window.addEventListener('kiwi:receipt-print', function (event) {
    var ok = !!(event.detail && event.detail.ok), id = String(event.detail && event.detail.id || '');
    if (!ok) receiptFailed.add(id);
    else if (receiptFailed.has(id)) receiptFailed.delete(id);
    else return;
    paint();
  });
})();
