/* ⌘K, la suite : chaque résultat ouvre SA fiche, et le serveur complète ce que
 * l'appareil n'a pas en mémoire (audit de la recherche du tableau de bord, 9 déc. 2026).
 *
 * interactive.js › commandPalette garde la palette (clavier, sections, surlignage).
 * Ce fichier lui prête deux choses :
 *   · decorate(index, cp) : avant le premier rendu, chaque vente, article, client
 *     ou membre de l'équipe trouvé dans la mémoire de l'appareil ouvre sa fiche
 *     (ticket et lignes, fiche article, fiche client, fiche du membre) au lieu
 *     d'une page de liste ;
 *   · remote(q, index, add, status) : pendant la frappe (après 250 ms de calme),
 *     GET /api/search cherche dans les lignes du commerce lui-même : ventes des
 *     180 derniers jours (ticket, article, montant exact), commandes en ligne et
 *     QR, carnet de clients. Les résultats déjà présents ne sont pas doublés.
 * Un vrai commerce seulement ; la démo garde sa recherche locale. Aucun code,
 * aucun PIN : le serveur n'en renvoie pas. */
(function () {
  'use strict';
  if (window.KiwiSearchRecords) return;
  const T = {
    fr: { sale: 'Vente', ticket: 'Ticket', when: 'Date', amount: 'Montant', method: 'Paiement', seller: 'Vendeur', channel: 'Canal',
      status: 'Statut', recorded: 'Enregistrée', voided: 'Annulée {t}', lines: 'Articles', noLines: 'Le détail des articles n’a pas été transmis par la caisse pour cette vente.',
      day: 'Voir la journée', orders: 'Voir les commandes', web: 'Commande en ligne {n}', qr: 'Commande {n}', delivery: 'Livraison {n}', customer: 'Client', phone: 'Téléphone',
      email: 'E-mail', city: 'Ville', visits: 'Passages', spend: 'Dépensé', lastSeen: 'Dernier passage', book: 'Ouvrir dans l’annuaire', history: 'Recherche dans l’historique…',
      historyOff: 'Historique du serveur indisponible, résultats de cet appareil seulement', fromServer: 'historique',
      st: { pending: 'En attente', accepted: 'Acceptée', ready: 'Prête', served: 'Servie', rejected: 'Refusée', archived: 'Archivée', done: 'Terminée', cancelled: 'Annulée', delivered: 'Livrée' },
      m: { cash: 'Espèces', card: 'Carte', transfer: 'Virement', cheque: 'Chèque', tap: 'Kiwi Tap', qr: 'QR', wallet: 'Kiwi Wallet', split: 'Paiement partagé', delivery: 'Livraison', credit: 'Crédit client' } },
    en: { sale: 'Sale', ticket: 'Ticket', when: 'Date', amount: 'Amount', method: 'Payment', seller: 'Seller', channel: 'Channel',
      status: 'Status', recorded: 'Recorded', voided: 'Cancelled {t}', lines: 'Items', noLines: 'The till did not send the item detail for this sale.',
      day: 'See the day', orders: 'See the orders', web: 'Online order {n}', qr: 'Order {n}', delivery: 'Delivery {n}', customer: 'Customer', phone: 'Phone',
      email: 'Email', city: 'City', visits: 'Visits', spend: 'Spent', lastSeen: 'Last visit', book: 'Open in the directory', history: 'Searching the history…',
      historyOff: 'Server history unavailable, results from this device only', fromServer: 'history',
      st: { pending: 'Waiting', accepted: 'Accepted', ready: 'Ready', served: 'Served', rejected: 'Declined', archived: 'Archived', done: 'Done', cancelled: 'Cancelled', delivered: 'Delivered' },
      m: { cash: 'Cash', card: 'Card', transfer: 'Bank transfer', cheque: 'Cheque', tap: 'Kiwi Tap', qr: 'QR', wallet: 'Kiwi Wallet', split: 'Split payment', delivery: 'Delivery', credit: 'Customer credit' } },
    ar: { sale: 'عملية بيع', ticket: 'التذكرة', when: 'التاريخ', amount: 'المبلغ', method: 'الأداء', seller: 'البائع', channel: 'القناة',
      status: 'الحالة', recorded: 'مسجلة', voided: 'ملغاة {t}', lines: 'المنتجات', noLines: 'لم يرسل الصندوق تفاصيل المنتجات لهذه العملية.',
      day: 'عرض اليوم', orders: 'عرض الطلبات', web: 'طلب عبر الإنترنت {n}', qr: 'طلب {n}', delivery: 'توصيل {n}', customer: 'الزبون', phone: 'الهاتف',
      email: 'البريد الإلكتروني', city: 'المدينة', visits: 'الزيارات', spend: 'المصروف', lastSeen: 'آخر زيارة', book: 'فتح في الدليل', history: 'جارٍ البحث في السجل…',
      historyOff: 'سجل الخادم غير متاح، النتائج من هذا الجهاز فقط', fromServer: 'السجل',
      st: { pending: 'في الانتظار', accepted: 'مقبول', ready: 'جاهز', served: 'تم التقديم', rejected: 'مرفوض', archived: 'مؤرشف', done: 'منتهٍ', cancelled: 'ملغى', delivered: 'تم التوصيل' },
      m: { cash: 'نقدًا', card: 'بطاقة', transfer: 'تحويل', cheque: 'شيك', tap: 'Kiwi Tap', qr: 'QR', wallet: 'Kiwi Wallet', split: 'أداء مقسّم', delivery: 'توصيل', credit: 'دين الزبون' } },
  };
  const lang = () => { try { return (window.KiwiI18n && window.KiwiI18n.getLang && window.KiwiI18n.getLang()) || 'fr'; } catch (_) { return 'fr'; } };
  const S = () => T[lang()] || T.fr;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  const fill = (s, v) => String(s).replace(/\{(\w+)\}/g, (_, k) => (v[k] == null ? '' : v[k]));
  const H = () => (window.Kiwi && window.Kiwi.handlers) || {};
  const money = (mad) => { try { return (window.KiwiNumber && window.KiwiNumber.money(mad)) || Math.round(mad) + ' MAD'; } catch (_) { return Math.round(mad) + ' MAD'; } };
  const tag = () => (lang() === 'en' ? 'en-GB' : lang() === 'ar' ? 'ar-MA' : 'fr-FR');
  const dateTime = (ts) => { try { return new Intl.DateTimeFormat(tag(), { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(ts)); } catch (_) { return ''; } };
  const shortWhen = (ts) => { try { return new Intl.DateTimeFormat(tag(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(ts)); } catch (_) { return ''; } };
  const real = () => { try { return !!(window.KiwiEnv && window.KiwiEnv.isReal && window.KiwiEnv.isReal()); } catch (_) { return false; } };
  const slug = () => {
    try { const m = window.KiwiLive && window.KiwiLive.merchant && window.KiwiLive.merchant(); if (m) return String(m); } catch (_) {}
    try { return (window.KiwiClients && window.KiwiClients.bookId && window.KiwiClients.bookId()) || ''; } catch (_) { return ''; }
  };
  /* La journée de la caisse : coupure à 5 h, comme le reste du tableau de bord. */
  const tillDay = (ts) => { const d = new Date(Number(ts) - 5 * 3600000); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const run = (name, ...args) => { const fn = H()[name]; if (typeof fn !== 'function') return false; try { fn(...args); } catch (_) {} return true; };

  /* ── les fiches ───────────────────────────────────────────────────────── */
  const row = (k, v, tone) => (v === '' || v == null ? '' : `<div style="display:flex;justify-content:space-between;gap:16px;padding:11px 2px;border-bottom:1px solid var(--n-100);font-size:13.5px">`
    + `<span style="color:var(--n-500)">${esc(k)}</span><span style="color:${tone || 'var(--ink)'};font-weight:500;text-align:end;font-variant-numeric:tabular-nums">${esc(v)}</span></div>`);
  function linesHtml(lines) {
    const s = S();
    if (!lines || !lines.length) return `<div style="font-size:12.5px;color:var(--n-500);padding:14px 2px;line-height:1.5">${esc(s.noLines)}</div>`;
    return `<div class="kp-sect" style="padding:16px 2px 4px">${esc(s.lines)}</div>` + lines.map((l) => `<div style="display:flex;justify-content:space-between;gap:16px;padding:9px 2px;border-bottom:1px solid var(--n-100);font-size:13.5px">`
      + `<span><span style="color:var(--ink)">${esc(l.name)}</span>${l.qty > 1 ? `<span style="color:var(--n-500)"> × ${esc(l.qty)}</span>` : ''}${l.opts ? `<div style="font-size:12px;color:var(--n-500);margin-top:2px">${esc(l.opts)}</div>` : ''}</span>`
      + `<span style="font-variant-numeric:tabular-nums;white-space:nowrap">${l.total ? esc(money(l.total)) : ''}</span></div>`).join('');
  }
  function sheet(title, subtitle, body, foot) {
    const K = window.Kiwi;
    if (!K || typeof K.drawer !== 'function') return null;
    const d = K.drawer({ title, subtitle, body, foot: foot ? foot.html : '' });
    if (d && d.el && foot) d.el.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('[data-sr-go]')) { d.close(); setTimeout(foot.go, 0); } });
    return d;
  }
  const button = (label) => `<button type="button" class="kb ghost" style="width:100%;justify-content:center;min-height:44px" data-sr-go>${esc(label)}</button>`;
  /* Une vente, qu'elle vienne de la mémoire de l'appareil (KiwiSales) ou du serveur. */
  function saleOf(raw) {
    const r = raw || {};
    const lines = (Array.isArray(r.lines) ? r.lines : []).map((l) => {
      if (!l || typeof l !== 'object') return null;
      const qty = Number(l.qty ?? l.q ?? 1) || 1;
      const total = l.total != null ? Number(l.total) : l.t != null ? Number(l.t) : (Number(l.price ?? l.u ?? l.unitPrice ?? 0) || 0) * qty;
      const name = String(l.name ?? l.n ?? l.bn ?? '');
      return name ? { name, qty, total, opts: String(l.opts || l.options || '') } : null;
    }).filter(Boolean);
    const cents = r.cents != null ? Number(r.cents) : r.amount_cents != null ? Number(r.amount_cents) : Math.round(Number(r.amount || 0) * 100);
    const voided = Number(r.voided || r.void_ts || r.voidTs || 0) || (r.void || r.voided === true ? Number(r.ts) : 0);
    return { id: String(r.id || ''), ref: String(r.ref || ''), label: String(r.label || ''), ts: Number(r.ts) || 0, cents, method: String(r.method || ''),
      seller: String(r.seller || r.seller_name || r.sellerName || ''), channel: String(r.channel || ''), voided, voidReason: String(r.voidReason || r.void_reason || ''), lines };
  }
  function openSale(raw) {
    const s = S(), x = saleOf(raw);
    const body = row(s.ticket, x.ref) + row(s.when, x.ts ? dateTime(x.ts) : '') + row(s.amount, money(x.cents / 100))
      + row(s.method, s.m[x.method] || x.method) + row(s.seller, x.seller) + row(s.channel, x.channel && x.channel !== 'till' ? x.channel : '')
      + row(s.status, x.voided ? fill(s.voided, { t: dateTime(x.voided) }) + (x.voidReason ? ' · ' + x.voidReason : '') : s.recorded, x.voided ? 'var(--warn-ink)' : '')
      + linesHtml(x.lines);
    const go = H()['nav-transactions-day'] ? () => run('nav-transactions-day', null, tillDay(x.ts)) : () => run('nav-transactions');
    return sheet(x.label || x.ref || s.sale, x.ts ? shortWhen(x.ts) : '', `<div data-sr-sheet="sale">${body}</div>`, x.ts ? { html: button(s.day), go } : null);
  }
  function orderTitle(o) {
    const s = S(), n = o.number ? '#' + o.number : '';
    return o.source === 'web' ? fill(s.web, { n }) : o.mode === 'delivery' ? fill(s.delivery, { n }) : fill(s.qr, { n });
  }
  function openOrder(o) {
    const s = S(), c = o.customer || {};
    const body = row(s.status, s.st[o.status] || o.status) + row(s.when, o.ts ? dateTime(o.ts) : '') + row(s.amount, money((Number(o.cents) || 0) / 100))
      + row(s.customer, c.name) + row(s.phone, c.phone) + linesHtml(saleOf({ lines: o.lines }).lines);
    const target = o.source === 'web' ? 'nav-weborders' : 'nav-transactions';
    return sheet(orderTitle(o), o.ts ? shortWhen(o.ts) : '', `<div data-sr-sheet="order">${body}</div>`, H()[target] ? { html: button(s.orders), go: () => run(target) } : null);
  }
  function openClient(c) {
    const s = S();
    /* La fiche complète vit dans l'annuaire (clients-directory.js) ; s'il ne connaît
       pas encore ce client, la fiche du serveur dit l'essentiel. */
    if (run('clients-directory', null, String(c.id || ''))) {
      const known = (() => { try { return (window.KiwiClients.list() || []).some((x) => String(x.id) === String(c.id)); } catch (_) { return false; } })();
      if (known) return null;
    }
    const body = row(s.phone, c.phone) + row(s.email, c.email) + row(s.city, c.city) + row(s.visits, c.visits ? String(c.visits) : '')
      + row(s.spend, c.cents ? money(c.cents / 100) : '') + row(s.lastSeen, c.lastSeen ? dateTime(c.lastSeen) : '');
    return sheet(c.name || c.phone || s.customer, '', `<div data-sr-sheet="client">${body}</div>`, null);
  }
  function openMember(m) {
    if (!run('nav-equipe')) return;
    if (m && m.id != null) setTimeout(() => run('kt-edit-member', null, String(m.id)), 350);
  }
  function openProduct(p) {
    if (p && ('priceMAD' in p || 'categoryId' in p) && run('bqx-open', null, String(p.id || ''))) return;
    const store = window.KiwiMenuStore;
    if (p && p.id != null && store && typeof store.openItem === 'function') { try { store.openItem(p.id); return; } catch (_) {} }
    run('nav-menu') || run('nav-catalogue') || run('nav-stock');
  }

  /* ── la palette ───────────────────────────────────────────────────────── */
  const KEYS = new WeakMap();
  const keysOf = (index) => { let k = KEYS.get(index); if (!k) { k = new Set(); KEYS.set(index, k); } return k; };
  function decorate(index) {
    const keys = keysOf(index);
    index.forEach((e) => {
      const r = e && e.rec;
      if (!r) return;
      if (e.group === 'sale') {
        if (r.id) keys.add('sale:' + r.id); if (r.ref) keys.add('ref:' + r.ref);
        if (r.ref) e.extra = [e.extra, r.ref].filter(Boolean).join(' ');
        e.run = () => openSale(r);
      } else if (e.group === 'client') { if (r.id) keys.add('client:' + r.id); e.run = () => openClient(r); }
      else if (e.group === 'product') e.run = () => openProduct(r);
      else if (e.group === 'team') e.run = () => openMember(r);
    });
  }
  function entriesFrom(body, index) {
    const s = S(), keys = keysOf(index), out = [];
    (body.sales || []).forEach((x) => {
      if ((x.id && keys.has('sale:' + x.id)) || (x.ref && keys.has('ref:' + x.ref))) return;
      keys.add('sale:' + x.id); if (x.ref) keys.add('ref:' + x.ref);
      out.push({ group: 'sale', title: String(x.label || x.ref || s.sale).slice(0, 80),
        sub: [shortWhen(x.ts), s.m[x.method] || x.method, x.voided ? fill(s.voided, { t: '' }).trim() : '', s.fromServer].filter(Boolean).join(' · '),
        amount: money((Number(x.cents) || 0) / 100), extra: [x.ref, x.id, (x.lines || []).map((l) => l.name).join(' '), body.q].join(' '),
        glyph: '↔', rec: x, run: () => openSale(x) });
    });
    (body.orders || []).forEach((o) => {
      const k = o.source + ':' + o.id;
      if (keys.has(k)) return; keys.add(k);
      out.push({ group: 'sale', title: orderTitle(o), sub: [shortWhen(o.ts), (o.customer && o.customer.name) || '', s.st[o.status] || o.status].filter(Boolean).join(' · '),
        amount: money((Number(o.cents) || 0) / 100), extra: [o.number, o.customer && o.customer.phone, (o.lines || []).map((l) => l.name).join(' '), body.q].join(' '),
        glyph: '↔', rec: o, run: () => openOrder(o) });
    });
    (body.clients || []).forEach((c) => {
      if (keys.has('client:' + c.id)) return; keys.add('client:' + c.id);
      const name = c.name || c.phone || '';
      if (!name) return;
      out.push({ group: 'client', title: name, sub: [c.phone, c.city, s.fromServer].filter(Boolean).join(' · '), extra: [c.email, body.q].join(' '),
        glyph: '·', initial: (name.charAt(0) || '?').toUpperCase(), rec: c, run: () => openClient(c) });
    });
    return out;
  }
  let timer = 0;
  const cache = new Map();
  function remote(q, index, add, status) {
    clearTimeout(timer);
    const query = String(q || '').trim();
    if (query.length < 2 || !real() || !slug() || typeof fetch !== 'function') return;
    const m = slug(), key = m + '\n' + query.toLowerCase();
    if (cache.has(key)) { add(entriesFrom(cache.get(key), index)); return; }
    timer = setTimeout(async () => {
      status(S().history);
      let body = null;
      try {
        const r = await fetch('/api/search?merchant=' + encodeURIComponent(m) + '&q=' + encodeURIComponent(query), { credentials: 'same-origin', cache: 'no-store' });
        body = r.ok ? await r.json() : null;
      } catch (_) {}
      if (!body || !body.ok) { status(S().historyOff); return; }
      if (cache.size > 40) cache.clear();
      cache.set(key, body);
      add(entriesFrom(body, index));   /* même vide : le rendu remet le compte à jour */
    }, 250);
  }

  window.KiwiSearchRecords = Object.freeze({ decorate, remote, openSale, openOrder, openClient, _entriesFrom: entriesFrom, _saleOf: saleOf, _tillDay: tillDay });
  /* La palette (interactive.js) prend ses deux crochets par Kiwi.handlers, sans lire de global. */
  const hooks = Object.freeze({ decorate, remote });
  if (window.Kiwi && window.Kiwi.handlers) window.Kiwi.handlers['kp-records'] = () => hooks;
})();
