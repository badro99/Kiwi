/* La cloche, pour un vrai commerce : ce qui s'est passé ces dernières 24 heures
 * et qui demande un regard (GET /api/notifications). Tickets non imprimés,
 * commandes en ligne à confirmer, commandes en attente, nouvelles réservations,
 * ventes annulées, remboursements. Des nombres seulement : aucun nom de client,
 * aucun code.
 *   · fill(el) remplit le tiroir ouvert (interactive/handlers.js › notifications) ;
 *   · la pastille de la cloche suit le nombre, relu toutes les 5 minutes, sans
 *     jamais reconstruire la page (seul le texte de la pastille change).
 * Chargé après le déverrouillage du tableau de bord, et seulement pour un vrai
 * commerce : la démo garde sa liste. */
(function () {
  'use strict';
  const T = {
    fr: {
      'print-failed': ['{n} ticket non imprimé', '{n} tickets non imprimés', 'L’imprimante n’a pas répondu. Vérifiez le pont d’impression.'],
      'web-orders': ['{n} commande en ligne à confirmer', '{n} commandes en ligne à confirmer', 'La cliente attend votre réponse.'],
      'orders-pending': ['{n} commande en attente', '{n} commandes en attente', 'Passées par QR ou en livraison, pas encore acceptées.'],
      bookings: ['{n} nouvelle réservation', '{n} nouvelles réservations', 'Arrivées ces dernières 24 heures.'],
      voids: ['{n} vente annulée', '{n} ventes annulées', '{amount} au total, sur 24 heures.'],
      refunds: ['{n} remboursement', '{n} remboursements', '{amount} rendus, sur 24 heures.'],
      contracts: ['{n} contrat à suivre', '{n} contrats à suivre', 'Le plus proche se termine dans {days} jours (CDD ou stage) : renouvelez ou préparez le départ.', 'Un contrat est terminé depuis {days} jours et la personne est encore dans l’équipe.', 'Le plus proche se termine aujourd’hui (CDD ou stage).'],
      open: 'Voir', since: 'il y a {t}', min: '{n} min', h: '{n} h',
    },
    en: {
      'print-failed': ['{n} ticket not printed', '{n} tickets not printed', 'The printer did not answer. Check the print bridge.'],
      'web-orders': ['{n} online order to confirm', '{n} online orders to confirm', 'The customer is waiting for your answer.'],
      'orders-pending': ['{n} order waiting', '{n} orders waiting', 'Placed by QR or for delivery, not accepted yet.'],
      bookings: ['{n} new booking', '{n} new bookings', 'Received in the last 24 hours.'],
      voids: ['{n} sale cancelled', '{n} sales cancelled', '{amount} in total, over 24 hours.'],
      refunds: ['{n} refund', '{n} refunds', '{amount} returned, over 24 hours.'],
      contracts: ['{n} contract to follow up', '{n} contracts to follow up', 'The nearest ends in {days} days (fixed-term or internship): renew it or plan the departure.', 'A contract ended {days} days ago and the person is still on the team.', 'The nearest ends today (fixed-term or internship).'],
      open: 'View', since: '{t} ago', min: '{n} min', h: '{n} h',
    },
    ar: {
      'print-failed': ['{n} تذكرة لم تُطبع', '{n} تذاكر لم تُطبع', 'الطابعة لم تستجب. تحقق من جسر الطباعة.'],
      'web-orders': ['{n} طلب عبر الإنترنت ينتظر التأكيد', '{n} طلبات عبر الإنترنت تنتظر التأكيد', 'الزبون ينتظر جوابكم.'],
      'orders-pending': ['{n} طلب في الانتظار', '{n} طلبات في الانتظار', 'عبر QR أو التوصيل، لم يُقبل بعد.'],
      bookings: ['{n} حجز جديد', '{n} حجوزات جديدة', 'وصلت خلال آخر 24 ساعة.'],
      voids: ['{n} عملية بيع ملغاة', '{n} عمليات بيع ملغاة', 'المجموع {amount} خلال 24 ساعة.'],
      refunds: ['{n} استرجاع', '{n} استرجاعات', 'تم إرجاع {amount} خلال 24 ساعة.'],
      contracts: ['{n} عقد للمتابعة', '{n} عقود للمتابعة', 'أقرب عقد ينتهي قريبا، الأيام المتبقية: {days} (عقد محدد المدة أو تدريب). جدّده أو حضّر المغادرة.', 'انتهى عقد، والأيام التي مرّت على نهايته: {days}، وما زال الشخص ضمن الفريق.', 'أقرب عقد ينتهي اليوم (عقد محدد المدة أو تدريب).'],
      open: 'عرض', since: 'منذ {t}', min: '{n} د', h: '{n} س',
    },
  };
  const ICON = { 'print-failed': 'print', 'web-orders': 'shopping_bag', 'orders-pending': 'receipt_long', bookings: 'event_available', voids: 'block', refunds: 'undo', contracts: 'assignment' };
  const lang = () => { try { return (window.KiwiI18n && window.KiwiI18n.getLang && window.KiwiI18n.getLang()) || 'fr'; } catch (_) { return 'fr'; } };
  const S = () => T[lang()] || T.fr;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  const fill = (s, v) => String(s).replace(/\{(\w+)\}/g, (_, k) => (v[k] == null ? '' : v[k]));
  const slug = () => { try { return (window.KiwiClients && window.KiwiClients.bookId && window.KiwiClients.bookId()) || ''; } catch (_) { return ''; } };
  const money = (cents) => { try { return (window.KiwiNumber && window.KiwiNumber.money(cents / 100)) || Math.round(cents / 100) + ' MAD'; } catch (_) { return Math.round(cents / 100) + ' MAD'; } };
  const icon = (n) => (window.KiwiIcon && window.KiwiIcon.svg ? window.KiwiIcon.svg(n, 20) : '');
  function ago(at, now) {
    if (!at) return '';
    const m = Math.max(1, Math.round((now - at) / 60000)), s = S();
    return fill(s.since, { t: m < 60 ? fill(s.min, { n: m }) : fill(s.h, { n: Math.round(m / 60) }) });
  }
  function itemHtml(it, now) {
    const w = S()[it.kind];
    if (!w) return '';
    const title = fill(it.n === 1 ? w[0] : w[1], { n: it.n });
    const dd = Number(it.days), row = it.kind === 'contracts' ? (dd < 0 ? w[3] : dd === 0 ? w[4] : w[2]) : w[2];
    const desc = fill(row, { amount: money(it.cents || 0), days: Number.isFinite(dd) ? Math.abs(dd) : '' });
    const when = ago(it.at, now);
    const go = it.nav && it.nav.action ? `<button type="button" class="kb ghost" style="margin-top:10px;min-height:44px" data-action="${esc(it.nav.action)}" data-notif-go="${esc(it.kind)}">${esc(S().open)}</button>` : '';
    return `<div class="notif unread" data-notif-kind="${esc(it.kind)}"><div class="n-ico" aria-hidden="true">${icon(ICON[it.kind] || 'notifications')}</div>`
      + `<div class="n-body"><div class="n-title">${esc(title)}</div><div class="n-desc">${esc(desc)}${when ? ' · ' + esc(when) : ''}</div>${go}</div></div>`;
  }

  let last = null, lastAt = 0;
  async function read(force) {
    const m = slug();
    if (!m) return null;
    if (!force && last && Date.now() - lastAt < 60000) return last;
    try {
      const r = await fetch('/api/notifications?merchant=' + encodeURIComponent(m), { credentials: 'same-origin', cache: 'no-store' });
      const b = r.ok ? await r.json() : null;
      if (b && b.ok && Array.isArray(b.items)) { last = b.items; lastAt = Date.now(); }
    } catch (_) {}
    return last;
  }
  function badge(n) {
    const bell = document.querySelector('button[data-mobile-notifications], button[aria-label="Notifications"]');
    if (!bell) return;
    let b = bell.querySelector('[data-notif-badge]');
    if (!n || bell.querySelector('[data-z-badge]')) { if (b) b.remove(); return; }   /* l'écart de clôture a sa propre pastille */
    if (!b) { b = document.createElement('span'); b.className = 'badge'; b.setAttribute('data-notif-badge', ''); bell.appendChild(b); }
    const text = n > 9 ? '9+' : String(n);
    if (b.textContent !== text) b.textContent = text;
  }
  async function fillDrawer(el) {
    if (!el) return;
    const items = await read(true);
    if (!items || !items.length) return;
    const now = Date.now();
    el.innerHTML = items.map((it) => itemHtml(it, now)).join('');
    const empty = el.parentNode && el.parentNode.querySelector('[data-notif-empty]');
    if (empty) empty.remove();
    badge(0);
  }
  const real = () => { try { return !!(window.KiwiEnv && window.KiwiEnv.isReal && window.KiwiEnv.isReal()); } catch (_) { return false; } };
  async function tick() { if (!real()) return; const items = await read(false); badge(items ? items.length : 0); }
  if (!window.__kiwiNotifTick) { window.__kiwiNotifTick = setInterval(() => { if (!document.hidden) tick(); }, 300000); tick(); }
  window.KiwiNotifFeed = Object.freeze({ fill: fillDrawer, itemHtml, read });
  /* interactive/handlers.js › notifications calls this once the drawer is open */
  /* Lu, jamais créé : window.Kiwi appartient à interactive.js (tools/ownership-test.mjs). */
  const K = window.Kiwi;
  if (K && K.handlers) K.handlers['notif-feed-fill'] = (el) => (el && el.nodeType === 1 && real() ? fillDrawer(el) : null);
})();
