/* Kiwi · la fiche d'une vente au tableau de bord · window.Kiwi.saleSheet
 * ---------------------------------------------------------------------------
 * Toucher une vente (fil de l'accueil, Ventes & activité) ouvre sa fiche : ce
 * qui a été vendu, qui a encaissé, où, et comment elle a été payée. Rien que ce
 * que la vente porte. La fiche de la démo (interactive/handlers.js) déduit une
 * table, des couverts et des heures de cuisine : une boutique les lisait sur sa
 * propre vente (25 déc. 2026).
 *
 * C'est aussi le seul endroit où le propriétaire annule une vente lui-même. Le
 * serveur fait tout en une fois (functions/api/sale/cancel.js, source
 * 'dashboard') : la vente sort des chiffres, le journal le note, un avoir qui
 * payait revient au client, une carte cadeau pas encore utilisée est annulée.
 * Ici on demande une seconde fois, on dit ce qu'il faut faire de l'argent, puis
 * on retire la copie locale pour que les chiffres suivent tout de suite.
 *
 * Seulement sur une vraie vente : les rangées de la démo gardent leur fiche.
 * ─────────────────────────────────────────────────────────────────────────── */
(function () {
  'use strict';
  const K = window.Kiwi;
  if (!K || !K.handlers) return;

  const STR = {
    fr: {
      sale: 'Vente', refund: 'Remboursement', items: 'Articles', payment: 'Paiement', total: 'Total', returned: 'Montant rendu',
      noitems: 'Le détail des articles n’a pas été enregistré.', each: 'pièce',
      paid: 'Encaissée', partly: 'En partie à recevoir', due: 'À recevoir', credited: 'Réglée par avoir', gifted: 'Offerte', byPlatform: 'Réglée par la plateforme', given: 'Rendu au client',
      by: 'Encaissé par', sold: 'Vendu par', byRefund: 'Rendu par', where: 'Passée sur', served: 'Servi par', client: 'Client', kind: 'Commande', on: { caisse: 'Caisse', employee: 'App employé', orderpro: 'OrderPro' },
      gross: 'Avant remise', discount: 'Remise', tip: 'Pourboire',
      m: { cash: 'Espèces', card: 'Carte bancaire', tap: 'Kiwi Tap', qr: 'QR Kiwi Wallet', wallet: 'Kiwi Wallet', link: 'Lien de paiement', transfer: 'Virement / Versement', cheque: 'Chèque', delivery: 'Livraison · à recevoir', compte: 'Compte client · à recevoir', debt: 'Crédit client · à recevoir', credit: 'Avoir ou carte cadeau', platform: 'Plateforme de livraison', complimentary: 'Offert', room: 'Note de chambre', other: 'Autre moyen' },
      fix: 'Corriger le paiement', send: 'Envoyer le reçu', close: 'Fermer', cancel: 'Annuler la vente',
      ask: 'Annuler cette vente ?', keep: 'Garder la vente', yes: 'Oui, annuler', busy: 'Annulation…',
      out: (amount) => `${amount} sortent des chiffres et l’annulation est notée au journal.`, logged: 'L’annulation est notée au journal.', stock: 'Le stock utilisé revient.', stockTill: 'Les articles reviennent en stock dès que la caisse est ouverte.',
      back: { cash: 'Rendez la somme en espèces.', card: 'Rendez la somme sur la carte, depuis le terminal de paiement.', other: 'Rendez la somme au client.', credit: 'L’avoir revient au client.', platform: 'La plateforme a encaissé cette commande : annulez-la aussi chez elle.', none: 'Rien à rendre : rien n’a été encaissé.' },
      giftCard: 'Carte cadeau', cardOff: 'La carte cadeau ne marchera plus.',
      done: 'Vente annulée', sent: 'WhatsApp ouvert avec le reçu', sentDesc: 'Choisissez le client dans WhatsApp, puis envoyez.', gone: 'Cette vente n’est plus dans les livres.',
      cheque: 'Un chèque payait ce ticket', chequeDesc: 'Il est encore en portefeuille. Rendu au client ? Annulez-le aussi.', chequeGo: 'Voir le chèque',
      err: {
        forbidden: 'Votre accès ne permet pas d’annuler une vente. Demandez au propriétaire.',
        owner: 'Le propriétaire doit faire cette annulation lui-même, depuis son tableau de bord.',
        missing: 'Vente introuvable sur le serveur. Elle n’est peut-être pas encore synchronisée.',
        already: 'Cette vente est déjà annulée.',
        refunded: 'Cette vente a déjà été remboursée ou transformée en avoir : elle ne s’annule plus.',
        gift: 'Cette carte cadeau a déjà servi : sa vente ne s’annule plus.', cardFirst: 'Carte cadeau non reconnue. Annulez d’abord la carte dans « Avoirs », puis sa vente.',
        collected: 'Cette livraison a déjà des encaissements. Corrigez d’abord les reçus liés.',
        busy: 'Le service est momentanément indisponible. Réessayez dans un instant.',
        offline: 'Pas de connexion. Réessayez quand le réseau revient.', generic: 'L’annulation n’a pas abouti. Réessayez.',
      },
    },
    en: {
      sale: 'Sale', refund: 'Refund', items: 'Items', payment: 'Payment', total: 'Total', returned: 'Amount returned',
      noitems: 'The items of this sale were not recorded.', each: 'each',
      paid: 'Paid', partly: 'Partly to receive', due: 'To receive', credited: 'Paid with store credit', gifted: 'On the house', byPlatform: 'Paid through the platform', given: 'Returned to the customer',
      by: 'Taken by', sold: 'Sold by', byRefund: 'Returned by', where: 'Rung up on', served: 'Served by', client: 'Customer', kind: 'Order', on: { caisse: 'Till', employee: 'Staff app', orderpro: 'OrderPro' },
      gross: 'Before discount', discount: 'Discount', tip: 'Tip',
      m: { cash: 'Cash', card: 'Bank card', tap: 'Kiwi Tap', qr: 'QR Kiwi Wallet', wallet: 'Kiwi Wallet', link: 'Payment link', transfer: 'Bank transfer', cheque: 'Cheque', delivery: 'Delivery · to receive', compte: 'Customer account · to receive', debt: 'Customer credit · to receive', credit: 'Store credit or gift card', platform: 'Delivery platform', complimentary: 'On the house', room: 'Room bill', other: 'Another method' },
      fix: 'Correct the payment', send: 'Send receipt', close: 'Close', cancel: 'Cancel sale',
      ask: 'Cancel this sale?', keep: 'Keep the sale', yes: 'Yes, cancel it', busy: 'Cancelling…',
      out: (amount) => `${amount} leave your figures and the cancellation is logged.`, logged: 'The cancellation is logged.', stock: 'The stock it used comes back.', stockTill: 'The items go back into stock as soon as the till is open.',
      back: { cash: 'Give the amount back in cash.', card: 'Give the amount back on the card, from the payment terminal.', other: 'Give the amount back to the customer.', credit: 'The store credit goes back to the customer.', platform: 'The platform collected this order: cancel it there too.', none: 'Nothing to give back: nothing was collected.' },
      giftCard: 'Gift card', cardOff: 'The gift card will stop working.',
      done: 'Sale cancelled', sent: 'WhatsApp opened with the receipt', sentDesc: 'Pick the customer in WhatsApp, then send.', gone: 'This sale is no longer in the books.',
      cheque: 'A cheque paid this ticket', chequeDesc: 'It is still in hand. Handed back? Cancel it too.', chequeGo: 'See the cheque',
      err: {
        forbidden: 'Your access does not allow cancelling a sale. Ask the owner.',
        owner: 'The owner has to cancel this sale from their own dashboard.',
        missing: 'Sale not found on the server. It may not be synced yet.',
        already: 'This sale is already cancelled.',
        refunded: 'This sale has already been refunded or turned into a store credit, so it can no longer be cancelled.',
        gift: 'This gift card has already been used, so its sale can no longer be cancelled.', cardFirst: 'Gift card not recognised. Cancel the card first under « Store credits », then its sale.',
        collected: 'This delivery already has collections. Correct the linked receipts first.',
        busy: 'The service is briefly unavailable. Try again in a moment.',
        offline: 'No connection. Try again when the network is back.', generic: 'The cancellation did not go through. Try again.',
      },
    },
    ar: {
      sale: 'بيع', refund: 'استرداد', items: 'الأصناف', payment: 'الأداء', total: 'المجموع', returned: 'المبلغ المعاد',
      noitems: 'لم تُسجَّل أصناف هذه البيعة.', each: 'للوحدة',
      paid: 'محصّلة', partly: 'جزء منها للتحصيل', due: 'للتحصيل', credited: 'مؤداة برصيد', gifted: 'مجانية', byPlatform: 'مؤداة عبر المنصة', given: 'أُعيد إلى العميل',
      by: 'حصّلها', sold: 'باعها', byRefund: 'أعاده', where: 'سُجّلت على', served: 'خدمها', client: 'العميل', kind: 'الطلب', on: { caisse: 'الصندوق', employee: 'تطبيق الموظف', orderpro: 'OrderPro' },
      gross: 'قبل التخفيض', discount: 'التخفيض', tip: 'البقشيش',
      m: { cash: 'نقدًا', card: 'بطاقة بنكية', tap: 'Kiwi Tap', qr: 'QR Kiwi Wallet', wallet: 'Kiwi Wallet', link: 'رابط الدفع', transfer: 'تحويل بنكي', cheque: 'شيك', delivery: 'توصيل · للتحصيل', compte: 'حساب العميل · للتحصيل', debt: 'دين العميل · للتحصيل', credit: 'رصيد أو بطاقة هدية', platform: 'منصة توصيل', complimentary: 'مجاني', room: 'حساب الغرفة', other: 'طريقة أخرى' },
      fix: 'تصحيح طريقة الأداء', send: 'إرسال الإيصال', close: 'إغلاق', cancel: 'إلغاء البيع',
      ask: 'إلغاء هذه البيعة؟', keep: 'الإبقاء على البيعة', yes: 'نعم، إلغاء', busy: 'جارٍ الإلغاء…',
      out: (amount) => `يخرج ${amount} من الأرقام ويُدوَّن الإلغاء في السجل.`, logged: 'يُدوَّن الإلغاء في السجل.', stock: 'يعود المخزون المستعمل.', stockTill: 'تعود الأصناف إلى المخزون بمجرد فتح الصندوق.',
      back: { cash: 'أعد المبلغ نقدًا.', card: 'أعد المبلغ على البطاقة من جهاز الأداء.', other: 'أعد المبلغ إلى العميل.', credit: 'يعود الرصيد إلى العميل.', platform: 'حصّلت المنصة هذا الطلب: ألغِه لديها أيضًا.', none: 'لا شيء يُعاد: لم يُحصَّل أي مبلغ.' },
      giftCard: 'بطاقة هدية', cardOff: 'لن تعمل بطاقة الهدية بعد ذلك.',
      done: 'أُلغيت البيعة', sent: 'فُتح واتساب مع الإيصال', sentDesc: 'اختر العميل في واتساب ثم أرسل.', gone: 'هذه البيعة لم تعد في السجلات.',
      cheque: 'أُديت هذه التذكرة بشيك', chequeDesc: 'ما زال في الحافظة. هل أُعيد إلى العميل؟ ألغِه أيضًا.', chequeGo: 'عرض الشيك',
      err: {
        forbidden: 'صلاحياتك لا تسمح بإلغاء بيعة. اطلب ذلك من صاحب المحل.',
        owner: 'يجب على صاحب المحل أن يلغي هذه البيعة بنفسه من لوحة التحكم.',
        missing: 'البيعة غير موجودة على الخادم. ربما لم تتم مزامنتها بعد.',
        already: 'هذه البيعة ملغاة أصلًا.',
        refunded: 'سبق استرجاع هذه البيعة أو تحويلها إلى رصيد، فلم يعد إلغاؤها ممكنًا.',
        gift: 'سبق استعمال بطاقة الهدية هذه، فلم يعد إلغاء بيعها ممكنًا.', cardFirst: 'لم يُتعرَّف على بطاقة الهدية. ألغِ البطاقة أولًا من «الأرصدة»، ثم ألغِ بيعها.',
        collected: 'لهذا التوصيل تحصيلات مسجلة. صحّح الإيصالات المرتبطة أولًا.',
        busy: 'الخدمة غير متاحة مؤقتًا. حاول بعد لحظة.',
        offline: 'لا يوجد اتصال. حاول عند عودة الشبكة.', generic: 'لم يتم الإلغاء. حاول مرة أخرى.',
      },
    },
  };
  const ERR = {
    'forbidden-dashboard': 'forbidden', 'forbidden-merchant': 'forbidden', 'permission-denied': 'forbidden', 'manager-required': 'forbidden', 'owner-approval-required': 'owner',
    'sale-required': 'missing', 'sale-not-found': 'missing', 'already-cancelled': 'already', 'sale-has-refunds': 'refunded', 'gift-card-used': 'gift', 'gift-card-unresolved': 'cardFirst',
    'sale-has-collections': 'collected', 'permissions-unavailable': 'busy', 'approval-unavailable': 'busy', 'store-credit-unavailable': 'busy',
    'migration-needed': 'busy', 'no-db': 'busy', 'atomic-cancel-unavailable': 'busy', offline: 'offline',
  };
  /* Les refus qui ne changeront pas en réessayant. */
  const FINAL = /^(forbidden|owner|already|refunded|gift|cardFirst|collected)$/;
  /* Ce qui n'est pas encore de l'argent. Un « crédit » est un avoir qui paie en boutique, à la maison et
     au restaurant ; dans les commerces à carnet (épicerie, pharmacie…) c'est une dette du client. */
  const CREDIT_PAYS = /^(boutique|maison|restaurant|cafe|café)$/;
  const CARD_SALE = /^Carte cadeau CC-/;
  /* Le stock d'une boutique ou d'une maison revient par la caisse qui a vendu (reconcileVoids), pas par le serveur. */
  const TILL_STOCK = /^(boutique|maison)$/;

  function lang() { const l = window.KiwiI18n?.getLang?.() || document.documentElement.lang || 'fr'; return STR[l] ? l : 'fr'; }
  function str() { return STR[lang()]; }
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  /* Chiffres latins et devise dans un bloc isolé : « 149,50 MAD » se lit dans le même ordre en arabe. */
  function money(cents) {
    const n = (Math.abs(cents) / 100).toLocaleString(lang() === 'en' ? 'en-GB' : 'fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return (cents < 0 ? '− ' : '') + n;
  }
  const mad = (cents) => `<bdi dir="ltr">${money(cents)} MAD</bdi>`;
  function venue() { try { return window.KiwiVenue?.getVenue?.(); } catch (_) { return undefined; } }
  function trade() { try { return String(window.KiwiVenue?.getVenueType?.() || '').toLowerCase(); } catch (_) { return ''; } }
  function merchant() { try { return String(window.KiwiLive?.merchant?.() || ''); } catch (_) { return ''; } }

  function find(key) {
    const hit = (s) => !!s && [s.cursor, s.saleId, s.id, s.ts].some((v) => v && String(v) === String(key));
    const sale = (window.KiwiSales?.list?.(venue()) || []).find(hit);
    if (sale) return sale;
    const back = (window.KiwiRefunds?.list?.(venue()) || []).find(hit);
    return back ? Object.assign({}, back, { kind: 'refund' }) : null;
  }

  /* Le nom qu'une plateforme a chez ce commerçant (assets/delivery.js), sinon son identifiant lisible. */
  function channelName(channel) {
    const id = String(channel || '').toLowerCase();
    if (!id || id === 'refund') return '';
    const ask = { channels: [], isChannel: null, labelOf: null };
    try { document.dispatchEvent(new CustomEvent('kiwi-sales-channels', { detail: ask })); } catch (_) {}
    const name = ask.labelOf && ask.labelOf(id);
    if (name) return name;
    const bare = /^pf[a-z]+$/.test(id) ? id.slice(2) : id;
    return bare.charAt(0).toUpperCase() + bare.slice(1);
  }

  /* À qui, et quel genre de commande (Browse, 28 déc. 2026 : « plus d'informations sur chaque vente »). La
     cliente vient de sa fiche (sales.client_id) ; une fiche supprimée ou pas encore lue ne se devine pas. */
  function clientName(s) {
    if (!s.clientId) return '';
    try { const c = window.KiwiClients?.get?.(s.clientId); return c && !c.deleted ? String(c.name || c.phone || '').trim().slice(0, 80) : ''; } catch (_) { return ''; }
  }
  function orderKind(s) {
    const id = String(s.channel || '').toLowerCase();
    const known = /^(dining|terrace|counter|takeaway|delivery|pickup)$/.test(id) && window.KiwiTrades?.CHANNELS?.[id];
    if (known) return known[lang()] || known.fr;
    const ask = { channels: [], isChannel: null, labelOf: null };
    try { document.dispatchEvent(new CustomEvent('kiwi-sales-channels', { detail: ask })); } catch (_) {}
    return ask.isChannel && ask.isChannel(id) ? channelName(id) : '';
  }

  /* Les faits d'une vente, en centimes, une seule lecture pour l'écran, le reçu et la question d'annulation. */
  function facts(s) {
    const L = str(), refund = s.kind === 'refund' || Number(s.amount) < 0;
    const amount = s.amountCents != null ? Math.round(Number(s.amountCents)) : Math.round((Number(s.amount) || 0) * 100);
    const items = (Array.isArray(s.lines) ? s.lines : []).filter((l) => l && l.name).map((l) => {
      const qty = Number(l.qty) || 1, cents = Math.round((Number(l.total) || 0) * 100);
      return { name: String(l.name), qty, cents, each: Math.round(cents / qty) };
    });
    const basket = items.reduce((n, l) => n + l.cents, 0);
    const kindOf = (m) => m === 'delivery' || m === 'compte' ? 'due' : m === 'credit' ? (CREDIT_PAYS.test(trade()) ? 'credit' : 'due') : m === 'complimentary' ? 'gift' : m === 'platform' ? 'platform' : 'money';
    const nameOf = (m) => m === 'platform' ? channelName(s.channel) || L.m.platform : m === 'credit' && kindOf(m) === 'due' ? L.m.debt : L.m[m] || L.m.other;
    const method = String(s.method || '').toLowerCase();
    let parts = (Array.isArray(s.paymentParts) ? s.paymentParts : []).filter((p) => p && Number(p.amountCents) > 0)
      .map((p) => ({ method: String(p.method || '').toLowerCase(), cents: Math.round(Number(p.amountCents)) }));
    /* Une livraison ou un compte client vaut 0 encaissé : le montant dû est dans le panier. */
    if (!parts.length) parts = [{ method, cents: Math.abs(amount) || (/^(due|credit)$/.test(kindOf(method)) ? basket : 0) }];
    parts = parts.map((p) => ({ ...p, kind: kindOf(p.method), name: nameOf(p.method) }));
    const only = (k) => parts.every((p) => p.kind === k);
    const said = String(s.label || '').trim(), giftCard = !refund && CARD_SALE.test(said);
    const label = giftCard ? said.replace(/^Carte cadeau/, L.giftCard) : said;
    const status = refund ? 'given' : only('due') ? 'due' : only('credit') ? 'credited' : only('gift') ? 'gifted' : only('platform') ? 'byPlatform' : parts.some((p) => p.kind === 'due') ? 'partly' : 'paid';
    const origin = String(s.origin || '').toLowerCase();
    return {
      refund, items, parts, status, label, ref: String(s.receiptRef || s.ref || '').trim(),
      total: parts.reduce((n, p) => n + p.cents, 0), who: String((refund ? s.actor : s.seller || s.server || s.actor) || '').trim(),
      served: refund || !s.seller || String(s.server || '').trim() === String(s.seller).trim() ? '' : String(s.server || '').trim(), client: clientName(s), kind: refund ? '' : orderKind(s),
      where: refund ? '' : (s.channel && kindOf(method) === 'platform' ? channelName(s.channel) : L.on[origin] || ''),
      gross: Math.round(Number(s.grossAmountCents)) || 0, discount: Math.round(Number(s.discountAmountCents)) || 0, tip: Math.round(Number(s.tipCents)) || 0,
      giftCard, booked: Math.max(0, amount), taken: parts.filter((p) => p.kind === 'money'), credit: parts.some((p) => p.kind === 'credit'), platform: parts.some((p) => p.kind === 'platform'),
    };
  }

  function when(ts) {
    const zone = globalThis.KiwiZoneLaw, own = window.KiwiDayReport?.timezone?.();
    const opts = { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: (zone?.effectiveZone?.(own, ts) || own || undefined) };
    try { return new (zone?.DateTimeFormat || Intl.DateTimeFormat)(lang() === 'ar' ? 'ar-MA-u-nu-latn' : lang() === 'en' ? 'en-GB' : 'fr-FR', opts).format(new Date(ts)); } catch (_) { return ''; }
  }

  /* Ce que le serveur refuserait à coup sûr, on ne le propose pas. */
  function cancellable(s) {
    if (!s || s.kind === 'refund' || Number(s.amount) < 0 || s.voided || s.voidTs || !s.saleId || !s.cursor) return false;
    if (!window.KiwiEnv?.isReal?.() || !merchant() || /^historique$/i.test(String(s.channel || ''))) return false;
    try { return !window.KiwiLive.snapshotStatus?.(); } catch (_) { return false; }   // vue opérateur : lecture seule
  }

  function view(s) {
    const L = str(), f = facts(s), sign = f.refund ? -1 : 1;
    const cells = [[f.refund ? L.byRefund : f.taken.length ? L.by : L.sold, f.who],   // compte client, plateforme, offert : personne n'a rien encaissé
      [L.served, f.served], [L.client, f.client], [L.kind, f.kind === f.where ? '' : f.kind], [L.where, f.where]].filter((c) => c[1]);
    const cols = cells.length > 3 ? 2 : cells.length;
    const lines = f.items.length ? f.items : f.label && !f.refund ? [{ name: f.label, qty: 1, cents: f.total, each: f.total }] : [];
    const rows = [];
    if (f.discount > 0) rows.push([L.gross, mad(f.gross)], [L.discount, mad(-f.discount)]);
    if (f.tip > 0) rows.push([L.tip, mad(f.tip)]);
    const fixable = !f.refund && !!K.saleMethod?.eligible?.(s);
    const title = f.refund ? L.refund : f.label || f.items[0]?.name || L.sale;
    return {
      f, title, subtitle: [title === L.sale || f.refund ? '' : L.sale, f.ref && !title.includes(f.ref) ? f.ref : ''].filter(Boolean).join(' · '),
      body: `
        <div class="ord-hero">
          <div class="row1"><div class="when">${esc(when(s.ts))}</div></div>
          <div class="amt"><bdi dir="ltr">${money(sign * f.total)}<span class="cur">MAD</span></bdi></div>
          <div class="status">${esc(L[f.status])}</div>
        </div>
        ${cells.length ? `<div class="ord-stats${cells.length > 3 ? ' ksh-grid' : ''}" style="grid-template-columns:repeat(${cols},minmax(0,1fr))">${cells.map((c) => `<div class="ord-stat"><div class="lbl">${esc(c[0])}</div><div class="val"><bdi>${esc(c[1])}</bdi></div></div>`).join('')}</div>` : ''}
        <div class="ord-section-lbl">${esc(L.items)}</div>
        ${lines.length ? `<div class="ord-items">${lines.map((l) => `<div class="ord-item"><div class="qty">×${esc(l.qty)}</div><div><div class="nm"><bdi>${esc(l.name)}</bdi></div>${l.qty === 1 ? '' : `<div class="unit">${mad(l.each)} ${esc(L.each)}</div>`}</div><div class="ln">${mad(l.cents)}</div></div>`).join('')}</div>`
          : `<p class="ksh-none">${esc(L.noitems)}</p>`}
        ${!rows.length && lines.length < 2 ? '' : `<div class="ord-totals">${rows.map((r) => `<div class="k">${esc(r[0])}</div><div class="v">${r[1]}</div>`).join('')}<div class="k total">${esc(f.refund ? L.returned : L.total)}</div><div class="v total">${mad(f.total)}</div></div>`}
        <div class="ord-section-lbl">${esc(L.payment)}</div>
        <div class="ksh-pay">${f.parts.map((p) => `<div class="ksh-part"><span>${esc(p.name)}</span><b>${mad(p.cents)}</b></div>`).join('')}${fixable ? `<button class="ksh-fix" type="button" data-ksh-fix>${esc(L.fix)}</button>` : ''}</div>`,
    };
  }

  function receiptText(s, f) {
    const L = str(), mark = (c) => `${money(c)} MAD`;
    let shop = '';
    try { const v = window.KiwiVenue?.getCurrentVenueData?.() || {}; shop = String(v.fullDisplay || v.name || '').trim(); } catch (_) {}
    return [shop, [L.sale, f.ref, when(s.ts)].filter(Boolean).join(' · '),
      ...(f.items.length ? f.items : f.label ? [{ name: f.label, qty: 1, cents: f.total }] : []).map((l) => `${l.qty} × ${l.name} · ${mark(l.cents)}`),
      ...(f.discount > 0 ? [`${L.discount} : ${mark(-f.discount)}`] : []), `${L.total} : ${mark(f.total)}`,
      ...f.parts.map((p) => `${p.name} : ${mark(p.cents)}`)].filter(Boolean).join('\n');
  }

  function post(sale) {
    return fetch('/api/sale/cancel', {
      method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ merchant: merchant(), id: String(sale.saleId), source: 'dashboard' }),
    }).then((r) => r.json().catch(() => ({})).then((j) => {
      if (r.ok && j && j.ok) return j;
      const e = new Error('cancel'); e.code = (j && j.error) || 'cancel-failed'; throw e;
    }), () => { const e = new Error('offline'); e.code = 'offline'; throw e; });
  }

  /* La copie locale sort tout de suite : l'accueil, Ventes et le rapport se redessinent par KiwiSales.
     Le flux apportera la même annulation à son prochain passage, sans effet de plus. */
  function apply(sale) {
    try { window.KiwiSales?.remove?.(venue(), [sale.cursor]); } catch (_) {}
    try { document.dispatchEvent(new CustomEvent('kiwi-sales-voided', { detail: { refs: [String(sale.ref || sale.saleId)], ids: [String(sale.saleId)], merchant: merchant(), source: 'sale-sheet' } })); } catch (_) {}
  }
  function offerCheque(list) {
    const L = str(), id = String(list[0].id);
    setTimeout(() => K.toast(L.cheque, { type: 'warning', duration: 12000, desc: L.chequeDesc, action: { label: L.chequeGo, onClick: () => { const h = K.handlers['nav-cheques']; if (h) h(null, 'cheque:' + id); } } }), 400);
  }

  /* Ce qu'il faut rendre, dit avant de toucher « Oui » : c'est la question de tout commerçant. */
  function tell(f) {
    const L = str();
    const give = [f.taken.length ? (f.taken.length === 1 && L.back[f.taken[0].method]) || L.back.other : '', f.credit ? L.back.credit : '', f.platform ? L.back.platform : ''].filter(Boolean).join(' ') || L.back.none;
    return [f.booked ? L.out(`\u2066${money(f.booked)} MAD\u2069`) : L.logged, f.items.length ? (TILL_STOCK.test(trade()) ? L.stockTill : L.stock) : '', give, f.giftCard ? L.cardOff : ''].filter(Boolean).join(' ');
  }
  /* Une annulation demandée hors du tiroir (assets/sky/orders.js) : même serveur, mêmes refus, mêmes suites. */
  function cancelSale(key) {
    const sale = find(key), L = str();
    if (!sale || !cancellable(sale)) return Promise.reject({ text: L.err.generic, final: false });
    return post(sale).then((done) => { apply(sale); K.toast(L.done, { type: 'success' }); if (Array.isArray(done.cheques) && done.cheques.length) offerCheque(done.cheques); return done; },
      (e) => { const k = ERR[e && e.code] || 'generic'; throw { text: L.err[k], final: FINAL.test(k) }; });
  }
  function sendReceipt(sale) {
    const L = str();
    window.open('https://wa.me/?text=' + encodeURIComponent(receiptText(sale, facts(sale))), '_blank', 'noopener');
    K.toast(L.sent, { type: 'info', desc: L.sentDesc });
  }

  function open(sale) {
    const L = str(), v = view(sale), f = v.f;
    let refused = '';   // un refus définitif du serveur remplace la question : la fiche ne repropose plus d'annuler
    const foot = () => `${refused ? `<p class="ksh-err" role="alert">${esc(refused)}</p>` : ''}<div class="ksh-foot">${!refused && cancellable(sale) ? `<button class="kb ghost danger-text" type="button" data-activation="write" data-ksh-cancel>${esc(L.cancel)}</button>` : ''}
      ${f.refund ? '' : `<button class="kb ghost" type="button" data-activation="write" data-ksh-send>${esc(L.send)}</button>`}
      <button class="kb primary" type="button" data-dismiss>${esc(L.close)}</button></div>`;
    const box = K.drawer({ title: v.title, subtitle: v.subtitle, width: 460, body: `<div data-sale-sheet="${esc(sale.cursor || '')}">${v.body}</div>`, foot: foot() });
    const root = box.el, bar = root.querySelector('.kiwi-drawer-foot');
    let busy = false;
    const told = tell(f);
    const ask = () => {
      bar.innerHTML = `<div class="ksh-ask" role="group" aria-labelledby="ksh-q"><b id="ksh-q">${esc(L.ask)}</b><p>${esc(told)}</p>
        <p class="ksh-err" role="alert" data-ksh-err></p><div class="ksh-two"><button class="kb ghost" type="button" data-ksh-keep>${esc(L.keep)}</button><button class="kb danger" type="button" data-activation="write" data-ksh-yes>${esc(L.yes)}</button></div></div>`;
      bar.querySelector('[data-ksh-keep]').focus();
    };
    const cancel = (yes) => {
      busy = true; yes.disabled = true; yes.textContent = L.busy; bar.querySelector('[data-ksh-err]').textContent = '';
      post(sale).then((done) => {
        box.close();
        apply(sale);
        K.toast(L.done, { type: 'success' });
        if (Array.isArray(done.cheques) && done.cheques.length) offerCheque(done.cheques);
      }).catch((e) => {
        busy = false;
        const key = ERR[e && e.code] || 'generic';
        if (FINAL.test(key)) { refused = L.err[key]; bar.innerHTML = foot(); bar.querySelector('[data-dismiss]').focus(); return; }
        yes.disabled = false; yes.textContent = L.yes;
        bar.querySelector('[data-ksh-err]').textContent = L.err[key];
      });
    };
    root.addEventListener('click', (e) => {
      const at = (sel) => e.target.closest(sel);
      if (busy) return;
      if (at('[data-ksh-cancel]')) ask();
      else if (at('[data-ksh-keep]')) { bar.innerHTML = foot(); bar.querySelector('[data-ksh-cancel]')?.focus(); }
      else if (at('[data-ksh-yes]')) cancel(at('[data-ksh-yes]'));
      else if (at('[data-ksh-fix]')) { box.close(); K.saleMethod.open(sale.cursor); }
      else if (at('[data-ksh-send]')) sendReceipt(sale);
    });
    return box;
  }

  /* Une rangée de la démo n'a pas de vente derrière elle : elle garde la fiche de la démo. */
  const demo = K.handlers['open-order'];
  K.handlers['open-order'] = (el, arg) => {
    const row = (window.__kiwiFeedOrders || {})[el?.dataset?.orderKey];
    const key = el?.dataset?.sale || (row && row.sale) || '';
    if (!key) return demo?.(el, arg);
    const sale = find(key);
    return sale ? open(sale) : K.toast(str().gone, { type: 'info' });
  };

  (function style() {
    if (document.getElementById('ksh-style')) return;
    const css = document.createElement('style');
    css.id = 'ksh-style';
    css.textContent = '.ksh-none{margin:0 0 22px;padding:14px 16px;border:1px solid var(--n-200);border-radius:12px;font-size:13px;color:var(--n-500)}'
      + '.ord-totals>.total:nth-child(-n+2){padding-top:0;border-top:0}'
      + '.ksh-grid{gap:1px;background:var(--n-200)}.ksh-grid .ord-stat{border:0}.ksh-grid .ord-stat:last-child:nth-child(odd){grid-column:1/-1}.ord-stats .val{overflow-wrap:anywhere}'
      + '.ksh-pay{border:1px solid var(--n-200);border-radius:12px;background:var(--surface);overflow:hidden}'
      + '.ksh-part{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 16px;font-size:13.5px;font-weight:500}'
      + '.ksh-part + .ksh-part{border-top:1px solid var(--n-200)}'
      + '.ksh-part b{font-weight:600;font-feature-settings:"tnum" 1}'
      + '.ksh-fix{display:block;width:100%;min-height:44px;padding:0 16px;border:0;border-top:1px solid var(--n-200);background:transparent;color:var(--atlas);font:inherit;font-size:13px;font-weight:600;text-align:start;cursor:pointer}'
      + '.ksh-fix:focus-visible{outline:2px solid var(--atlas);outline-offset:-2px}'
      + '.ksh-foot{display:flex;flex-wrap:wrap;gap:8px}'
      + '.ksh-foot .kb.ghost[data-ksh-cancel]{margin-inline-end:auto;color:var(--danger)}'
      + '@media(max-width:600px){.ksh-foot .kb{flex:1 1 auto;justify-content:center;min-height:44px}}'
      + '.ksh-ask b{font-size:15px;font-weight:600}'
      + '.ksh-ask p{margin:6px 0 14px;font-size:13px;line-height:1.5;color:var(--n-600)}'
      + '.ksh-err{margin:0 0 14px;font-size:13px;line-height:1.5;color:var(--danger)}'
      + '.ksh-ask .ksh-err{margin:0;color:var(--danger)}'
      + '.ksh-ask .ksh-err:not(:empty){margin-bottom:14px}'
      + '.ksh-two{display:flex;flex-wrap:wrap;gap:8px}'
      + '.ksh-two .kb{flex:1 1 150px;justify-content:center;min-height:44px}';
    (document.head || document.documentElement).appendChild(css);
  })();

  K.saleSheet = Object.freeze({ facts, view, clientName, cancellable, words: str, find, tell: (s) => tell(facts(s)), cancel: cancelSale, send: sendReceipt, open: (key) => { const s = find(key); return s ? open(s) : null; } });
})();
