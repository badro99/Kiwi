
  /* Le toast d'une vente, dans la langue du patron et au centime près : une
   * vente de 12,50 MAD s'annonçait « 13 MAD », en français pour tout le monde. */
  var SALE_COPY = {
    fr: { sale: 'Vente encaissée', refund: 'Remboursement enregistré', live: 'en direct', other: 'Vente',
      methods: { cash: 'Espèces', card: 'Carte', acompte: 'Acompte réservation', tap: 'Kiwi Tap', qr: 'QR', wallet: 'Kiwi Wallet', split: 'Partagée', credit: 'Crédit client', delivery: 'Livraison · à recevoir' } },
    en: { sale: 'Sale received', refund: 'Refund recorded', live: 'live', other: 'Sale',
      methods: { cash: 'Cash', card: 'Card', acompte: 'Booking deposit', tap: 'Kiwi Tap', qr: 'QR', wallet: 'Kiwi Wallet', split: 'Split', credit: 'Customer credit', delivery: 'Delivery · to collect' } },
    ar: { sale: 'تم تحصيل بيع', refund: 'تم تسجيل استرداد', live: 'مباشر', other: 'بيع',
      methods: { cash: 'نقدا', card: 'بطاقة', acompte: 'عربون الحجز', tap: 'Kiwi Tap', qr: 'QR', wallet: 'Kiwi Wallet', split: 'دفع مقسم', credit: 'رصيد الزبون', delivery: 'توصيل · للتحصيل' } }
  };
  function fmtMAD(n) {
    try { if (window.KiwiNumber && window.KiwiNumber.amount) return window.KiwiNumber.amount(n); } catch (_) { console.warn("[live-link] fmtMAD failed"); }
    var c = Math.round(Number(n) * 100) || 0;
    return (c / 100).toFixed(c % 100 ? 2 : 0);
  }

  // Tiny DOM helper — no innerHTML anywhere (safe by construction).
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  /* ─── the instant local channel (same browser, cross-tab) ───
   * A till and a dashboard open in the SAME browser must not wait for a poll. The
   * client book already felt instant because KiwiStore fires a `storage` event on
   * every write; a sale only ever travelled through the timed poll, which is
   * exactly why a new client appeared at once and the sale that created it did
   * not. So ringing a sale now also drops a ping every other tab hears
   * immediately — BroadcastChannel where it exists, a localStorage key everywhere
   * else — and the receiving dashboard polls AT ONCE.
   *
   * The ping carries NO sale data on purpose: the server stays the single source
   * of truth, the ping only says "look now". So a tab can never inject a sale
   * into another tab's totals, and nothing can be double-counted. */
  var PING_KEY = 'kiwiSalePing';
  var chan = null;
  try { if (window.BroadcastChannel) chan = new BroadcastChannel('kiwi-live'); } catch (_) { console.warn("[live-link] el failed"); }
  function requestWake() {
    try { document.dispatchEvent(new CustomEvent('kiwi:request-wake')); } catch (_) { console.warn("[live-link] requestWake failed"); }
  }
  try {
    if (chan) chan.addEventListener('message', requestWake);
    window.addEventListener('storage', function (e) { if (e && e.key === PING_KEY) requestWake(); });
  } catch (_) { console.warn("[live-link] requestWake failed"); }
  function pingLocal() {
    try { localStorage.setItem(PING_KEY, Date.now() + ':' + Math.random().toString(36).slice(2)); } catch (_) { console.warn("[live-link] pingLocal failed"); }
    try { if (chan) chan.postMessage('sale'); } catch (_) { console.warn("[live-link] pingLocal failed"); }
  }
  function canonicalSaleId(merchantId, requested) {
    try { return saleAliases.get(merchantId, requested); }
    catch (_) { return requested; }
  }
  function moneySignal(body, state, status, serverId) {
    if (!body || !body.id) return;
    if (state === 'accepted' && body.kind !== 'refund' && body.merchant) {
      try { localStorage.setItem('kiwi:sale-ack:' + body.merchant, String(Date.now())); } catch (_) { console.warn("[live-link] moneySignal failed"); }
    }
    if (state === 'accepted' && body.kind !== 'refund' && serverId && serverId !== body.id) {
      try { saleAliases.set(body.merchant, body.id, serverId); } catch (_) { console.warn("[live-link] moneySignal failed"); }
    }
    try {
      window.dispatchEvent(new CustomEvent('kiwi:money-sync', { detail: {
        id: String(body.id), kind: body.kind === 'refund' ? 'refund' : 'sale',
        state: String(state || ''), status: Number(status) || 0,
        serverId: String(serverId || body.id),
      } }));
    } catch (_) { console.warn("[live-link] moneySignal failed"); }
  }
