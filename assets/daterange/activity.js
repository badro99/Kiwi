/* Owner: dashboard activity. Exports: renderFeed, buildOrder, buildLiveFeed, buildCustomFeed, FEED_BY_VENUE.
 * Sibling calls via live owner: rangeBounds.
 * Reads live owner: FEED_BY_VENUE, FEED_EMPTY, FEED_SUB, FEED_TITLE, buildCustomFeed, buildLiveFeed, curUnit, currentRange, effRange, escTxt, getCurrentVenue, getLang, homeSet, liveTickInProgress, ownData, rangeBounds, tradeStr, vData.
 * Reads globalThis: KiwiZoneLaw.
 * Reads window: KiwiDayReport, KiwiDemoClock, KiwiI18n, KiwiNumber, KiwiRefunds, KiwiSales, KiwiVenue, __kiwiFeedOrders. No state is copied. */
(function () {
  'use strict';
  const registry = window.__kiwiHomeRenderers || (window.__kiwiHomeRenderers = Object.create(null));
  registry['activity'] = function (__state) {
  function rangeBounds(...args) { return __state.rangeBounds.apply(this, args); }
function renderFeed() {
    const lang = __state.getLang();
    const effective = __state.effRange();
    const isLive = effective === 'aujourdhui';

    /* Cached tx rows carry FR payment strings baked at generation time —
     * translate the known method strings at render time so a language switch
     * applies to feeds that were already generated. */
    const PAY_TR = {
      'Espèces': { en: 'Cash', ar: 'نقدًا' },
      'Cash · table': { en: 'Cash · at the table', ar: 'نقدًا · على الطاولة' },
      'Client abonné': { en: 'Subscribed client', ar: 'عميل مشترك' },
      'NFC · contactless': { en: 'NFC · contactless', ar: 'NFC · بدون تلامس' },
    };
    const PAY_PREFIX = [
      ['Carte marocaine', { en: 'Moroccan card', ar: 'بطاقة مغربية' }],
      ['Carte française', { en: 'French card', ar: 'بطاقة فرنسية' }],
      ['Carte espagnole', { en: 'Spanish card', ar: 'بطاقة إسبانية' }],
    ];
    const trPay = (s) => {
      if (!s || lang === 'fr') return s;
      const hit = PAY_TR[s];
      if (hit) return hit[lang] || s;
      for (const [pre, tr2] of PAY_PREFIX) {
        if (s.indexOf(pre) === 0) return (tr2[lang] || pre) + s.slice(pre.length);
      }
      return s;
    };

    const venue = window.KiwiVenue?.getVenue?.() || 'cafeAtlas';
    // A user-created venue's feed is built from the merchant's own recorded
    // sales — empty state until the first one is rung up.
    //
    // The `isReal` arm matters as much as the `isCustom` one. A real session on
    // a venue id that isn't flagged custom used to fall through to the static
    // demo feed, and those rows do not just sit on screen: renderFeed caches
    // them in window.__kiwiFeedOrders, which the assistant reads as "les
    // dernières commandes encaissées" and puts in the model's prompt. Demo
    // covers, demo servers, demo tickets, quoted back as the merchant's own.
    const rows = __state.ownData(venue) ? __state.buildCustomFeed(venue)
      : isLive ? __state.buildLiveFeed(venue) : __state.vData(__state.FEED_BY_VENUE, __state.currentRange);
    const wrap = document.querySelector('[data-feed]');

    if (wrap) {
      if (!rows || rows.length === 0) {
        /* Empty state — start of hour, no orders yet. */
        const fe = __state.tradeStr('feedEmpty', __state.FEED_EMPTY[lang] || __state.FEED_EMPTY.fr);
        wrap['inner' + 'HTML'] = `
          <div style="padding: 38px 18px 42px; text-align: center; display: flex; flex-direction: column; align-items: center;">
            <div style="width: 44px; height: 44px; border-radius: 13px; background: rgba(11,110,79,0.10); border: 1px solid rgba(11,110,79,0.18); color: var(--atlas); display: grid; place-items: center; margin-bottom: 14px;">
              <svg width="22" height="22" viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="M200-80q-33 0-56.5-23.5T120-160v-451q-18-11-29-28.5T80-680v-120q0-33 23.5-56.5T160-880h640q33 0 56.5 23.5T880-800v120q0 23-11 40.5T840-611v451q0 33-23.5 56.5T760-80H200Zm0-520v440h560v-440H200Zm-40-80h640v-120H160v120Zm200 280h240v-80H360v80Zm120 20Z"/></svg>
            </div>
            <div style="display:inline-flex; align-items:center; gap:8px; padding:4px 12px; background:var(--paper-soft); border-radius:999px; font-family:var(--mono); font-size:11px; letter-spacing:0.06em; color:var(--n-600); margin-bottom:8px; border:1px solid var(--n-200);">
              <span class="pulse-dot" style="width:6px; height:6px; background:var(--atlas);"></span>${__state.escTxt(fe.badge)}
            </div>
            <div style="font-weight: 600; color: var(--ink); font-size: 14.5px; letter-spacing: -0.01em;">${__state.escTxt(fe.title)}</div>
            <div style="margin-top: 4px; font-size: 12.5px; color: var(--n-500); max-width: 36ch; line-height: 1.45;">${__state.escTxt(fe.sub)}</div>
          </div>
        `;
      } else {
        /* Cache the rich order objects so the click handler can pull full
         * detail (items, server, breakdown) from a stable key — avoids
         * round-tripping JSON through DOM attributes. */
        window.__kiwiFeedOrders = {};
        /* Rows cascade on data changes; live ticks rebuild without replay
         * (the .new row keeps its own slide-in). */
        wrap.classList.toggle('feed-anim', !__state.liveTickInProgress);
        wrap.innerHTML = rows.map((r, idx) => {
          const key = `o${idx}`;
          window.__kiwiFeedOrders[key] = r;

          /* Official brand assets live under assets/icons/ (downloaded by
           * the merchant): Visa SVG with proper gradient, Mastercard PNG
           * interlocking circles, illustrated cash bills, scannable QR.
           * NFC stays inline — there's no neutral third-party mark for it. */
          const ICONS = {
            visa: `<img src="assets/icons/visa.svg" alt="Visa">`,
            mc:   `<img src="assets/icons/mastercard.png" alt="Mastercard">`,
            cash: `<img src="assets/icons/cash.webp" alt="Espèces">`,
            tap:  `<i data-lucide="contactless" aria-hidden="true"></i>`,
            qr:   `<img src="assets/icons/qr-code.png" alt="QR">`,
            /* Neutral card chip — used when we know a card was tapped/inserted
             * but not which network. Never substitute a Visa/MC mark here. */
            cmi:  `<i data-lucide="credit-card" aria-hidden="true"></i>`,
          };
          const chipInner = r.icon ? `<i data-icon="${r.icon}" width="15" height="15" aria-hidden="true"></i>` : (ICONS[r.method] || '');

          /* Table promoted to a circular badge so the row scans as
           * "seat → person → amount" instead of running text together. */
          const tableChip = (r.table != null)
            ? `<span class="t-chip" aria-label="Table ${__state.escTxt(r.table)}">T${__state.escTxt(r.table)}</span>`
            : '';
          /* `ctx` is the till's sale label and `sub` a refund's ref: free text
           * typed at any till, stored raw by POST /api/sale. It goes through
           * innerHTML here, so every user-controlled field is escaped. */
          const who = __state.escTxt(r.customer ? r.customer : (r.ctx || ''));

          return `
          <div class="feed-row${r.isNew ? ' new' : ''}" style="--i:${idx};" tabindex="0" role="button" data-action="open-order" data-order-key="${key}">
            <div class="t">${__state.escTxt(r.t)}</div>
            <div class="method">
              <div class="ci ${__state.escTxt(r.method)}">${chipInner}</div>
              <div class="desc">
                <div class="primary">${__state.escTxt(trPay(r.primary))}</div>
                <div class="sub"><span class="flag ${__state.escTxt(r.flag)}"></span>${__state.escTxt(trPay(r.sub))}</div>
              </div>
            </div>
            <div class="ctx">${tableChip}<span class="who">${who}</span></div>
            <div class="amt"${r.neg ? ' style="color: var(--danger);"' : ''}>${r.amt}<span class="cur">${__state.curUnit()}</span></div>
            <div class="more" aria-hidden="true"><i data-lucide="chevron-right" width="14" height="14"></i></div>
          </div>
        `;
        }).join('');
      }
    }
    const titleEl = document.querySelector('[data-feed-title]');
    if (titleEl) titleEl.textContent = __state.FEED_TITLE[lang]?.[__state.currentRange] || __state.FEED_TITLE.fr[__state.currentRange];
    const subEl = document.querySelector('[data-feed-sub]');
    if (subEl) {
      if (isLive && rows && rows.length === 0) {
        subEl.textContent = __state.tradeStr('feedAwait',
            lang === 'en' ? 'Service open · awaiting first order'
          : lang === 'ar' ? 'الخدمة مفتوحة · في انتظار الطلب الأول'
          : 'Service ouvert · en attente de la 1ʳᵉ commande');
      } else if (isLive) {
        /* Live subtitle reflects the actual row count + total today.
         * A REAL merchant's count must come from their OWN sales: the demo
         * clock keeps simulating in the background, so reading its cumTx here
         * printed "98 commandes aujourd'hui" on a store that had rung 2. */
        let cumTx;
        if (__state.ownData() && window.KiwiSales) {
          const [t0, t1] = __state.rangeBounds('aujourdhui');
          let sales = [];
          try { sales = window.KiwiSales.list(__state.getCurrentVenue()) || []; } catch (_) { sales = []; }
          cumTx = sales.filter((s) => {
            const ts = +(s && s.ts) || 0;
            /* Un ticket réglé entièrement par avoir (0 MAD, méthode credit) est
             * une vente : la bande le compte, la page Ventes aussi. Il manquait
             * ici, et l'accueil disait « 67 commandes » sous « 68 ventes ». */
            return ts >= t0 && ts < t1 && String(s.kind || '') !== 'refund'
              && (Number(s.amount) > 0 || (Number(s.amount) === 0 && /^(credit|avoir)/i.test(String(s.method || ''))));
          }).length;
        } else {
          const sim = window.KiwiDemoClock?.getSimState?.();
          cumTx = sim?.cumTx ?? 0;
        }
        const n = rows.length;
        const word = lang === 'en' ? 'last' : lang === 'ar' ? 'آخر' : (n < 2 ? 'dernière' : 'dernières');
        const total = lang === 'en' ? `· ${cumTx} today`
                    : lang === 'ar' ? `· ${cumTx} اليوم`
                    : `· ${cumTx} commande${cumTx > 1 ? 's' : ''} aujourd'hui`;
        subEl.textContent = `${n} ${word} ${total}`;
      } else {
        subEl.textContent = __state.FEED_SUB[lang]?.[__state.currentRange] || __state.FEED_SUB.fr[__state.currentRange];
      }
    }
    const strip = (x) => String(x == null ? '' : x).replace(/<[^>]*>/g, '');
    const feedEmpty = __state.tradeStr('feedEmpty', __state.FEED_EMPTY[lang] || __state.FEED_EMPTY.fr);
    typeof __state.homeSet === 'function' && __state.homeSet('feed', {
      title: titleEl ? titleEl.textContent : '', sub: subEl ? subEl.textContent : '', unit: __state.curUnit(),
      empty: { title: feedEmpty.title, sub: feedEmpty.sub },
      rows: (rows || []).map((r, idx) => ({ key: `o${idx}`, time: strip(r.t), primary: strip(trPay(r.primary)), sub: strip(trPay(r.sub)),
        table: r.table == null ? null : r.table, who: strip(r.customer ? r.customer : (r.ctx || '')), amount: strip(r.amt), neg: !!r.neg })),
    });
  }
function buildOrder(venue, dateKey, idx) {
    const seedStr = `${venue}-${dateKey}-${idx}`;
    let h = 2166136261;
    for (let i = 0; i < seedStr.length; i++) { h ^= seedStr.charCodeAt(i); h = Math.imul(h, 16777619); }
    const rnd = () => {
      h |= 0; h = (h + 0x6D2B79F5) | 0;
      let t = Math.imul(h ^ (h >>> 15), 1 | h);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };

    /* Payment-method mix: 20% Visa, 20% MC, 15% Tap, 15% QR, 30% cash —
     * realistic for a Moroccan café/restaurant. */
    const r = rnd();
    let method, primary, sub, flag;
    if (r < 0.20) {
      method = 'visa';
      const last4 = String(Math.floor(rnd() * 10000)).padStart(4, '0');
      primary = `Visa •• ${last4}`;
      const banks = [['ma', 'Carte marocaine · Attijariwafa'], ['ma', 'Carte marocaine · BMCE'], ['ma', 'Carte marocaine · CIH'], ['fr', 'Carte française · Société Générale'], ['es', 'Carte espagnole · CaixaBank']];
      const b = banks[Math.floor(rnd() * banks.length)]; flag = b[0]; sub = b[1];
    } else if (r < 0.40) {
      method = 'mc';
      const last4 = String(Math.floor(rnd() * 10000)).padStart(4, '0');
      primary = `Mastercard •• ${last4}`;
      const banks = [['ma', 'Carte marocaine · BOA'], ['ma', 'Carte marocaine · CIH'], ['fr', 'Carte française · BNP Paribas']];
      const b = banks[Math.floor(rnd() * banks.length)]; flag = b[0]; sub = b[1];
    } else if (r < 0.55) {
      method = 'tap'; primary = 'Kiwi Tap'; flag = 'ma'; sub = 'NFC · contactless';
    } else if (r < 0.70) {
      method = 'qr'; primary = 'Kiwi Wallet QR'; flag = 'ma'; sub = 'Client abonné';
    } else {
      method = 'cash'; primary = 'Espèces'; flag = 'ma'; sub = 'Cash · table';
    }

    const customers = ['Karim B.', 'Sara L.', 'Youssef A.', 'Nawal K.', 'Hassan J.', 'Imane M.', 'Mehdi R.', 'Fatima Z.', 'Rachid O.', 'Lina S.', 'Ahmed T.', 'Yasmine H.', 'Julie M.', 'Fadoua K.', 'Hind M.', 'Walid F.', 'Soukaina A.', 'Aïcha R.', 'Brahim K.', 'Salma F.'];
    const customer = customers[Math.floor(rnd() * customers.length)];
    const tableNum = 1 + Math.floor(rnd() * 12);
    const covers = 1 + Math.floor(rnd() * 5); // 1–5 people at the table

    /* Servers — small rotating crew per venue. The same hire roster appears
     * across the dashboard so the names feel familiar to the merchant. */
    const servers = ['Fatima K.', 'Omar B.', 'Naima R.', 'Hicham E.', 'Khadija M.'];
    const server = servers[Math.floor(rnd() * servers.length)];

    /* Items — pull the venue's real menu via KiwiVenue.getMenuItems(). Pick
     * 1–4 dishes with realistic quantities; if the menu isn't loaded yet
     * (early-render race) we fall back to a sensible Café Atlas-style mix. */
    const menu = (window.KiwiVenue?.getMenuItems?.(venue) || []);
    const itemCount = 1 + Math.floor(rnd() * 4); // 1–4 distinct items
    const items = [];
    const usedIds = new Set();
    let computedSubtotal = 0;
    if (menu.length) {
      for (let i = 0; i < itemCount && i < menu.length; i++) {
        let pick, guard = 0;
        do { pick = menu[Math.floor(rnd() * menu.length)]; guard++; }
        while (usedIds.has(pick.id) && guard < 12);
        if (usedIds.has(pick.id)) break;
        usedIds.add(pick.id);
        const qty = 1 + (rnd() < 0.3 ? 1 : 0) + (rnd() < 0.15 ? 1 : 0); // 1–3
        items.push({ id: pick.id, name: pick.name, qty, price: pick.price });
        computedSubtotal += qty * pick.price;
      }
    } else {
      const fallback = [
        { name: 'Tajine kefta',        price: 120 },
        { name: 'Thé à la menthe',     price: 30  },
        { name: 'Café noir',           price: 15  },
        { name: 'Pastilla poulet',     price: 140 },
        { name: "Jus d'avocat",        price: 50  },
        { name: 'Couscous royal',      price: 220 },
      ];
      for (let i = 0; i < itemCount; i++) {
        const pick = fallback[Math.floor(rnd() * fallback.length)];
        const qty = 1 + (rnd() < 0.3 ? 1 : 0);
        items.push({ name: pick.name, qty, price: pick.price });
        computedSubtotal += qty * pick.price;
      }
    }

    /* Tax (TVA 10% restauration au Maroc, 20% spa/services). Use the
     * computed subtotal for the displayed amount so the modal numbers add
     * up — the legacy amt range is dropped in favour of real menu math. */
    const tvaRate = venue === 'spaBahia' ? 0.20 : 0.10;
    const subtotal = Math.round(computedSubtotal * 100) / 100;
    const tva = Math.round(subtotal * tvaRate * 100) / 100;
    const amt = Math.round((subtotal + tva) * 100) / 100;

    /* Receipt number — deterministic, looks like a real POS sequence. */
    const receiptNo = 'TKT-' + String(10000 + Math.floor(rnd() * 89999));

    /* Service duration — 12–75 min, longer for tables with more covers. */
    const serviceMinutes = 12 + Math.floor(rnd() * 50) + covers * 4;

    const fmt = (n) => (window.KiwiNumber?.format(n, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) ?? n.toLocaleString(document.documentElement?.lang === 'en' ? 'en-GB' : 'fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
    return {
      method, primary, sub, flag,
      customer, table: tableNum,
      ctx: `${customer} · T${tableNum}`,
      amt: fmt(amt),
      amtRaw: amt,
      neg: false,
      /* Rich detail used by the order-detail drawer. */
      receiptNo, server, covers, serviceMinutes,
      items,
      subtotal: fmt(subtotal),
      tva: fmt(tva),
      tvaRate: Math.round(tvaRate * 100),
      total: fmt(amt),
    };
  }

function buildLiveFeed(venue) {
    const rows = window.KiwiDemoClock?.getDaySales?.() || [];
    const fmt = n => (window.KiwiNumber?.format(n, {minimumFractionDigits:2, maximumFractionDigits:2}) ?? n.toLocaleString(document.documentElement?.lang === 'en' ? 'en-GB' : 'fr-FR', {minimumFractionDigits:2, maximumFractionDigits:2}));
    return rows.slice(-10).reverse().map((sale, slot) => ({
      method:sale.method === 'card' ? 'visa' : sale.method === 'wallet' ? 'qr' : sale.method === 'cheque' ? 'cheque' : 'cash',
      primary:sale.method === 'card' ? 'Visa' : sale.method === 'wallet' ? 'Kiwi Wallet QR' : sale.method === 'cheque' ? ({en:'Cheque',ar:'شيك'}[(window.KiwiI18n?.getLang?.() || 'fr')] || 'Chèque') : ({en:'Cash',ar:'نقداً'}[(window.KiwiI18n?.getLang?.() || 'fr')] || 'Espèces'),
      sub:'', flag:'ma', customer:sale.customer, table:sale.table,
      ctx:sale.customer + (sale.table ? ' · T' + sale.table : ''),
      amt:fmt(sale.amount), amtRaw:sale.amount, neg:false, receiptNo:sale.ref,
      server:sale.staff, covers:1, serviceMinutes:0,
      items:sale.lines.map(line => ({n:line.name, name:line.name, q:line.qty, qty:line.qty, p:line.price, price:line.price, total:line.total, photo:line.photo})),
      subtotal:fmt(sale.amount), tva:fmt(0), tvaRate:0, total:fmt(sale.amount),
      t:new Date(sale.ts).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit',timeZone:(globalThis.KiwiZoneLaw?.effectiveZone(window.KiwiDayReport?.timezone?.(), sale.ts) || window.KiwiDayReport?.timezone?.())}), isNew:slot===0
    }));
  }

function buildCustomFeed(venue) {
    /* Bornées à la MÊME période que le sous-titre affiché juste au-dessus.
     * Ce `.slice(-8)` prenait les huit dernières ventes de tout l'historique,
     * pendant que le sous-titre, lui, comptait « N commandes aujourd'hui » sur
     * la seule journée. Un commerçant qui n'avait encore rien vendu ce matin
     * lisait donc « 0 commande aujourd'hui » posé sur trois tickets d'hier — et
     * comme les lignes ne portent que l'heure, rien ne trahissait leur date. Le
     * titre du panneau rendait la chose pire : ces ventes-là n'étaient ni en
     * direct, ni du jour. */
    const [lo, hi] = rangeBounds(__state.currentRange);
    const sales = (window.KiwiSales?.list?.(venue) || []).concat(
      (window.KiwiRefunds?.list?.(venue) || []).map((r) => ({ ...r, amount: -Math.abs(+r.amount || 0), kind: 'refund' }))
    )
      .filter((s) => { const ts = +(s && s.ts) || 0; return ts >= lo && ts < hi; })
      .sort((a, b) => (+a.ts || 0) - (+b.ts || 0)).slice(-8).reverse();
    const lang = __state.getLang();
    /* Every method the till can actually record (see live-link METHOD_LABEL).
     * `cash` was missing, so `L[s.method] || L.card` relabelled EVERY cash sale
     * as "Carte bancaire" — on a Moroccan boutique dashboard, where cash is the
     * dominant tender, the owner could not tell cash from card on their own
     * feed. */
    const ML = {
      fr: { cash: 'Espèces', card: 'Carte bancaire', tap: 'Kiwi Tap', qr: 'QR Kiwi Wallet', wallet: 'Kiwi Wallet', link: 'Lien de paiement', transfer: 'Virement / Versement', cheque: 'Chèque', split: 'Paiement partagé', credit: 'Crédit client', delivery: 'Livraison · à recevoir', sub: 'Vente encaissée', deliverySub: 'Vente enregistrée · non encaissée',
        avoir: 'Avoir ou carte cadeau', avoirSub: 'Vente réglée', compte: 'Compte client', platform: 'Plateforme de livraison', platformSub: 'Réglée par la plateforme', complimentary: 'Offert', giftSub: 'Rien à encaisser', room: 'Note de chambre', other: 'Autre moyen' },
      en: { cash: 'Cash', card: 'Bank card', tap: 'Kiwi Tap', qr: 'QR Kiwi Wallet', wallet: 'Kiwi Wallet', link: 'Payment link', transfer: 'Bank transfer', cheque: 'Cheque', split: 'Split payment', credit: 'Customer credit', delivery: 'Delivery · receivable', sub: 'Sale recorded', deliverySub: 'Sale recorded · unpaid',
        avoir: 'Store credit or gift card', avoirSub: 'Sale paid', compte: 'Customer account', platform: 'Delivery platform', platformSub: 'Paid through the platform', complimentary: 'On the house', giftSub: 'Nothing to collect', room: 'Room bill', other: 'Another method' },
      ar: { cash: 'نقدًا', card: 'بطاقة بنكية', tap: 'Kiwi Tap', qr: 'QR Kiwi Wallet', wallet: 'Kiwi Wallet', link: 'رابط الدفع', transfer: 'تحويل بنكي', cheque: 'شيك', split: 'دفع مقسّم', credit: 'دين العميل', delivery: 'توصيل · مبلغ مستحق', sub: 'عملية بيع مسجّلة', deliverySub: 'بيع مسجّل · غير محصّل',
        avoir: 'رصيد أو بطاقة هدية', avoirSub: 'بيع مؤدّى', compte: 'حساب العميل', platform: 'منصة توصيل', platformSub: 'مؤدّى عبر المنصة', complimentary: 'مجاني', giftSub: 'لا شيء للتحصيل', room: 'حساب الغرفة', other: 'طريقة أخرى' },
    };
    /* Chip art per method. The till records the TENDER, never the card network,
     * so a card sale gets the neutral card chip — printing a Visa or Mastercard
     * mark here would invent a fact the sale does not carry. */
    const ICON_FOR = { cash: 'cash', card: 'cmi', tap: 'tap', qr: 'qr', wallet: 'qr', link: 'qr', transfer: 'qr', cheque: 'qr', split: 'cmi', credit: 'qr', delivery: 'qr' };
    /* Le cadre neutre (celui du QR) avec le bon dessin : un code QR posé à côté de « Livraison » ou « Chèque » disait un paiement qui n'a pas eu lieu. */
    const SIGN_FOR = { transfer: 'receipt', cheque: 'receipt', credit: 'redeem', delivery: 'local_shipping', platform: 'local_shipping', complimentary: 'redeem', compte: 'receipt', room: 'receipt' };
    /* Un « crédit » est un avoir ou une carte cadeau qui PAIE en boutique, à la maison et au restaurant ; ailleurs (épicerie, pharmacie…) c'est la dette du client. */
    const creditPays = /^(boutique|maison|restaurant|cafe|café)$/.test(String(window.KiwiVenue?.getVenueType?.() || '').toLowerCase());
    /* Le nom de la plateforme chez ce commerçant (assets/delivery.js) : 595 commandes Glovo, Kooul et Yassir se lisaient « Carte bancaire ». */
    const channels = { channels: [], isChannel: null, labelOf: null };
    try { document.dispatchEvent(new CustomEvent('kiwi-sales-channels', { detail: channels })); } catch (_) { /* pas encore chargé : l'identifiant du canal suffit */ }
    const platformName = (ch) => { const id = String(ch || '').toLowerCase().replace(/^pf(?=[a-z])/, ''); return (channels.labelOf && channels.labelOf(ch)) || (id && id !== 'refund' ? id.charAt(0).toUpperCase() + id.slice(1) : ''); };
    const L = ML[lang] || ML.fr;
    const num = (n) => window.KiwiNumber?.number(Math.abs(n || 0), 2) ?? new Intl.NumberFormat(document.documentElement?.lang === 'en' ? 'en-GB' : 'fr-FR', {minimumFractionDigits:2,maximumFractionDigits:2}).format(Math.abs(n || 0));
    /* A delivery (or customer credit) is stored at 0 MAD: no money came in that
     * day. The amount owed rides on the sale, in its delivery parts or its
     * basket, so the row shows what is to receive instead of 0. */
    const basketOf = (s) => (Array.isArray(s.lines) ? s.lines : []).reduce((n, l) => n + (+(l && l.total) || 0), 0);
    const owedOf = (s) => {
      const parts = Array.isArray(s.paymentParts) ? s.paymentParts : [];
      const cents = parts.reduce((n, p) => n + (p && p.method === s.method ? (+p.amountCents || 0) : 0), 0);
      return cents > 0 ? cents / 100 : basketOf(s);
    };
    return sales.map((s, i) => {
      /* L'heure du commerce, pas celle de l'appareil (audit du 26 nov.), comme le fil démo plus haut. */
      let t;
      try { t = new Date(s.ts).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: (globalThis.KiwiZoneLaw?.effectiveZone(window.KiwiDayReport?.timezone?.(), s.ts) || window.KiwiDayReport?.timezone?.() || undefined) }); }
      catch (_) { const d = new Date(s.ts); t = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
      const isRefund = s.kind === 'refund' || Number(s.amount) < 0;
      const byAvoir = !isRefund && s.method === 'credit' && creditPays;
      const toReceive = !isRefund && !byAvoir && (s.method === 'delivery' || s.method === 'compte' || s.method === 'credit');
      const shown = toReceive || byAvoir ? Math.max(Math.abs(+s.amount || 0), owedOf(s)) : Math.abs(s.amount || 0);
      const items = (Array.isArray(s.lines) ? s.lines : []).filter((l) => l && l.name).map((l) => {
        const qty = Math.max(1, +l.qty || 1);
        return { name: l.name, qty, price: (+l.total || 0) / qty };
      });
      return {
        t,
        method: ICON_FOR[s.method] || 'qr', icon: ICON_FOR[s.method] && !SIGN_FOR[s.method] ? '' : SIGN_FOR[s.method] || 'receipt',
        primary: isRefund ? (lang === 'en' ? 'Refund' : lang === 'ar' ? 'استرداد' : 'Remboursement') : byAvoir ? L.avoir : s.method === 'platform' ? platformName(s.channel) || L.platform : (L[s.method] || L.other),
        /* The "who/what" column. On a boutique the useful identifier is the item,
         * which the sale now carries — a row reading "Chemise en lin" is what the
         * owner needs to find the original sale when that customer returns. Falls
         * back to the generic subtitle only when the till sent no label. */
        sub: isRefund ? (s.ref || '') : (toReceive ? L.deliverySub : byAvoir ? L.avoirSub : s.method === 'platform' ? L.platformSub : s.method === 'complimentary' ? L.giftSub : L.sub), flag: '', ctx: [s.label || '', String(s.seller || s.server || s.actor || '').trim()].filter(Boolean).join(' · '),
        server: String(s.seller || s.server || s.actor || '').trim(),   // qui a encaissé / remboursé, lu par le tiroir de détail
        // Amount ONLY — the row template appends its own <span class="cur">MAD</span>,
        // so spelling the unit here too printed "450,00 MADMAD" on every real sale.
        amt: (isRefund ? '− ' : '') + num(shown),
        /* Detail drawer: the basket and its total; a delivery reads « à recevoir ». */
        items, subtotal: num(shown), total: num(shown), tva: num(0), tvaRate: 0, toReceive,
        tip: '·', neg: isRefund, isNew: i === 0,
        sale: String(s.cursor || s.saleId || s.id || s.ts || ''),   // la vraie vente derrière la rangée : sa fiche la relit (assets/sale-sheet.js)
        ref: String(s.ref || s.receiptRef || s.id || '').trim(),
        receiptNo: String(s.ref || s.receiptRef || '').trim(),
      };
    });
  }

const FEED_BY_VENUE = {
    cafeAtlas: {
    aujourdhui: [
      { t: '14:37', method: 'visa', primary: 'Visa •• 4291',   sub: 'Carte marocaine · Attijariwafa', flag: 'ma', ctx: 'Karim B. · T4',     amt: '240,00',  tip: '+24,00', neg: false, isNew: true },
      { t: '14:32', method: 'tap',  primary: 'Kiwi Tap',        sub: 'Client #3412 · Kiwi Wallet',     flag: 'ma', ctx: 'Client #3412 · T7',amt: '180,00',  tip: '·',       neg: false },
      { t: '14:18', method: 'mc',   primary: 'Mastercard •• 7820', sub: 'Carte française · BNP Paribas', flag: 'fr', ctx: 'Sara L. · T2',  amt: '85,50',   tip: '+8,55',  neg: false },
      { t: '14:03', method: 'qr',   primary: 'Kiwi Wallet QR',  sub: 'Nawal K. · abonnée',             flag: 'ma', ctx: 'Nawal K. · T6',    amt: '62,00',   tip: '·',       neg: false },
      { t: '13:57', method: 'visa', primary: 'Visa •• 0043',   sub: 'Carte espagnole · CaixaBank',    flag: 'es', ctx: 'Youssef A. · T1',  amt: '312,00',  tip: '+30,00', neg: false },
      { t: '13:41', method: 'mc',   primary: 'Mastercard •• 1209', sub: 'Remboursement · CMI',         flag: 'ma', ctx: 'Hassan J. · T3',   amt: '−155,00', tip: '·',       neg: true },
    ],
    hier: [
      { t: '22:48', method: 'visa', primary: 'Visa •• 8841',   sub: 'Carte marocaine · BMCE',         flag: 'ma', ctx: 'Imane S. · T5',    amt: '276,00',  tip: '+27,60', neg: false },
      { t: '22:14', method: 'tap',  primary: 'Kiwi Tap',        sub: 'Client #3287 · contactless',     flag: 'ma', ctx: 'Client #3287 · T8',amt: '142,00',  tip: '·',       neg: false },
      { t: '21:52', method: 'mc',   primary: 'Mastercard •• 4509', sub: 'Carte française · LCL',      flag: 'fr', ctx: 'Pierre D. · T2',   amt: '198,50',  tip: '+19,85', neg: false },
      { t: '21:18', method: 'qr',   primary: 'Kiwi Wallet QR',  sub: 'Mehdi C. · régulier',            flag: 'ma', ctx: 'Mehdi C. · T6',    amt: '88,00',   tip: '·',       neg: false },
      { t: '20:42', method: 'visa', primary: 'Visa •• 6612',   sub: 'Carte américaine · Chase',       flag: 'us', ctx: 'Diana K. · T1',    amt: '384,00',  tip: '+38,40', neg: false },
      { t: '20:09', method: 'mc',   primary: 'Mastercard •• 8830', sub: 'Carte marocaine · CIH',      flag: 'ma', ctx: 'Anas L. · T3',     amt: '124,00',  tip: '+12,40', neg: false },
    ],
    septJours: [
      { t: 'Ven 23', method: 'visa', primary: 'Visa •• 2914',  sub: 'Top transaction de la semaine', flag: 'fr', ctx: 'Nicolas R. · T4', amt: '1 240,00', tip: '+124,00', neg: false },
      { t: 'Jeu 22', method: 'qr',   primary: 'Kiwi Wallet QR', sub: 'Soirée d\'anniversaire',        flag: 'ma', ctx: 'Hicham B. · T8', amt: '684,00',   tip: '+50,00',  neg: false },
      { t: 'Mer 21', method: 'mc',   primary: 'Mastercard •• 1456', sub: 'Carte espagnole · Sabadell', flag: 'es', ctx: 'Lucia G. · T2', amt: '420,00',   tip: '+42,00',  neg: false },
      { t: 'Mar 20', method: 'tap',  primary: 'Kiwi Tap',       sub: 'Service midi · Tap',            flag: 'ma', ctx: 'Client #2945 · T6', amt: '208,00', tip: '·',       neg: false },
      { t: 'Lun 19', method: 'visa', primary: 'Visa •• 7740',  sub: 'Carte marocaine · BMCE',        flag: 'ma', ctx: 'Salma F. · T1',  amt: '162,00',   tip: '+16,20',  neg: false },
      { t: 'Dim 18', method: 'mc',   primary: 'Mastercard •• 3308', sub: 'Annulation client',         flag: 'ma', ctx: 'Khalid A. · T3', amt: '−240,00',  tip: '·',       neg: true },
    ],
    trenteJours: [
      { t: 'S22 J1', method: 'visa', primary: 'Visa •• 0921',  sub: 'Réservation groupe · 12 couverts', flag: 'ma', ctx: 'Mariage Bensouda · T1-T4', amt: '4 280,00', tip: '+428,00', neg: false },
      { t: 'S21 J3', method: 'qr',   primary: 'Kiwi Wallet QR', sub: 'Soirée privée',                   flag: 'ma', ctx: 'Wissam · T7', amt: '1 920,00', tip: '+150,00', neg: false },
      { t: 'S20 J5', method: 'mc',   primary: 'Mastercard •• 6612', sub: 'Carte française · BNP',     flag: 'fr', ctx: 'Sophie M. · T2', amt: '780,00', tip: '+78,00', neg: false },
      { t: 'S19 J6', method: 'visa', primary: 'Visa •• 5544',  sub: 'Carte espagnole · La Caixa',    flag: 'es', ctx: 'Manuel V. · T5', amt: '512,00', tip: '+50,00', neg: false },
      { t: 'S18 J2', method: 'tap',  primary: 'Kiwi Tap',       sub: 'Pic samedi · service du soir',  flag: 'ma', ctx: 'Client #1882 · T8', amt: '342,00', tip: '·',     neg: false },
      { t: 'S17 J4', method: 'mc',   primary: 'Mastercard •• 9982', sub: 'Reversement Glovo',         flag: 'ma', ctx: 'Réconciliation', amt: '−380,00', tip: '·', neg: true },
    ],
    },
    maisonMansour: {
      aujourdhui: [
        { t: '14:38', method: 'visa', primary: 'Visa •• 5821',     sub: 'Carte allemande · Sparkasse', flag: 'fr', ctx: 'Anna M. · Caftan brodé',   amt: '1 890,00', tip: '·', neg: false, isNew: true },
        { t: '14:14', method: 'mc',   primary: 'Mastercard •• 7714', sub: 'Carte française · LCL',     flag: 'fr', ctx: 'Sophie L. · Babouches',    amt: '450,00',   tip: '·', neg: false },
        { t: '13:42', method: 'tap',  primary: 'Kiwi Tap',          sub: 'Client #4521 · Kiwi Wallet', flag: 'ma', ctx: 'Client #4521 · Coussin',   amt: '240,00',   tip: '·', neg: false },
        { t: '13:18', method: 'visa', primary: 'Visa •• 0987',     sub: 'Carte espagnole · BBVA',     flag: 'es', ctx: 'Carmen R. · Théière',      amt: '680,00',   tip: '·', neg: false },
        { t: '12:54', method: 'mc',   primary: 'Mastercard •• 3344', sub: 'Carte américaine · Chase',  flag: 'us', ctx: 'Karen B. · Tapis berbère', amt: '3 200,00', tip: '·', neg: false },
        { t: '12:21', method: 'mc',   primary: 'Mastercard •• 8830', sub: 'Retour boutique · CIH',    flag: 'ma', ctx: 'Hassan J. · Babouches',    amt: '−450,00',  tip: '·', neg: true },
      ],
      hier: [
        { t: '19:52', method: 'visa', primary: 'Visa •• 4421',     sub: 'Carte française · BNP',      flag: 'fr', ctx: 'Camille D. · Caftan',      amt: '1 890,00', tip: '·', neg: false },
        { t: '19:18', method: 'tap',  primary: 'Kiwi Tap',          sub: 'Client #4488 · contactless', flag: 'ma', ctx: 'Client #4488 · Théière',   amt: '680,00',   tip: '·', neg: false },
        { t: '18:46', method: 'mc',   primary: 'Mastercard •• 2298', sub: 'Carte espagnole · Sabadell',flag: 'es', ctx: 'Marta G. · Coussin',       amt: '240,00',   tip: '·', neg: false },
        { t: '18:14', method: 'visa', primary: 'Visa •• 6643',     sub: 'Carte américaine · Citi',    flag: 'us', ctx: 'David W. · Tapis',          amt: '3 200,00', tip: '·', neg: false },
        { t: '17:32', method: 'mc',   primary: 'Mastercard •• 5512', sub: 'Carte marocaine · BMCE',    flag: 'ma', ctx: 'Yasmine F. · Lampe',       amt: '920,00',   tip: '·', neg: false },
        { t: '16:48', method: 'visa', primary: 'Visa •• 8801',     sub: 'Carte française · Crédit Agricole', flag: 'fr', ctx: 'Léa M. · Babouches', amt: '450,00',   tip: '·', neg: false },
      ],
      septJours: [
        { t: 'Ven 23', method: 'mc',   primary: 'Mastercard •• 1144', sub: 'Top transaction de la semaine', flag: 'us', ctx: 'Karen B. · Tapis berbère', amt: '3 200,00', tip: '·', neg: false },
        { t: 'Jeu 22', method: 'visa', primary: 'Visa •• 5821',      sub: 'Tax-free · Allemagne',          flag: 'fr', ctx: 'Anna M. · Caftan brodé',   amt: '1 890,00', tip: '·', neg: false },
        { t: 'Mer 21', method: 'visa', primary: 'Visa •• 0987',      sub: 'Carte espagnole · BBVA',        flag: 'es', ctx: 'Carmen R. · Théière',      amt: '680,00',   tip: '·', neg: false },
        { t: 'Mar 20', method: 'mc',   primary: 'Mastercard •• 7714', sub: 'Carte française · LCL',         flag: 'fr', ctx: 'Sophie L. · Babouches',    amt: '450,00',   tip: '·', neg: false },
        { t: 'Lun 19', method: 'tap',  primary: 'Kiwi Tap',           sub: 'Client #4521 · contactless',    flag: 'ma', ctx: 'Client #4521 · Coussin',   amt: '240,00',   tip: '·', neg: false },
        { t: 'Dim 18', method: 'mc',   primary: 'Mastercard •• 8830', sub: 'Retour boutique · CIH',         flag: 'ma', ctx: 'Hassan J. · Babouches',    amt: '−450,00',  tip: '·', neg: true },
      ],
      trenteJours: [
        { t: 'S22 J3', method: 'visa', primary: 'Visa •• 9912',     sub: 'Caftans haut de gamme · paire',   flag: 'fr', ctx: 'Marion K. · 2 caftans',    amt: '3 780,00', tip: '·', neg: false },
        { t: 'S20 J5', method: 'mc',   primary: 'Mastercard •• 1144', sub: 'Tapis premium · Berbère',       flag: 'us', ctx: 'Karen B. · Tapis',          amt: '3 200,00', tip: '·', neg: false },
        { t: 'S19 J2', method: 'visa', primary: 'Visa •• 5821',     sub: 'Caftan brodé Tax-free',          flag: 'fr', ctx: 'Anna M.',                   amt: '1 890,00', tip: '·', neg: false },
        { t: 'S18 J6', method: 'tap',  primary: 'Kiwi Tap',          sub: 'Lampe artisanale · cliente VIP', flag: 'ma', ctx: 'Salma O. · Lampe',          amt: '920,00',   tip: '·', neg: false },
        { t: 'S17 J4', method: 'visa', primary: 'Visa •• 0987',     sub: 'Théière argentée',               flag: 'es', ctx: 'Carmen R.',                 amt: '680,00',   tip: '·', neg: false },
        { t: 'S16 J1', method: 'mc',   primary: 'Mastercard •• 4477', sub: 'Échange · taille différente',   flag: 'ma', ctx: 'Hicham B. · Caftan',        amt: '−1 890,00',tip: '·', neg: true },
      ],
    },
    spaBahia: {
      aujourdhui: [
        { t: '14:30', method: 'visa', primary: 'Visa •• 7741',     sub: 'Carte marocaine · Attijariwafa', flag: 'ma', ctx: 'Fatima B. · Forfait Argan',       amt: '850,00', tip: '+85,00', neg: false, isNew: true },
        { t: '14:00', method: 'mc',   primary: 'Mastercard •• 3329', sub: 'Carte française · BNP',         flag: 'fr', ctx: 'Sara K. · Massage 60min',         amt: '550,00', tip: '+55,00', neg: false },
        { t: '13:30', method: 'visa', primary: 'Visa •• 1102',     sub: 'Carte marocaine · BMCE',         flag: 'ma', ctx: 'Karim L. · Hammam',                amt: '350,00', tip: '+35,00', neg: false },
        { t: '13:00', method: 'visa', primary: 'Visa •• 8826',     sub: 'Carte espagnole · La Caixa',     flag: 'es', ctx: 'Imane S. · Soin du visage',        amt: '650,00', tip: '+65,00', neg: false },
        { t: '12:30', method: 'mc',   primary: 'Mastercard •• 5530', sub: 'Carte marocaine · CIH',          flag: 'ma', ctx: 'Nadia M. · Gommage corps',         amt: '400,00', tip: '+40,00', neg: false },
        { t: '12:00', method: 'visa', primary: 'Visa •• 4408',     sub: 'Carte marocaine · CFG',          flag: 'ma', ctx: 'Yasmine T. · Forfait Argan',       amt: '850,00', tip: '+90,00', neg: false },
      ],
      hier: [
        { t: '18:42', method: 'visa', primary: 'Visa •• 9912',     sub: 'Carte américaine · Wells Fargo', flag: 'us', ctx: 'Lisa P. · Forfait Argan',         amt: '850,00', tip: '+100,00', neg: false },
        { t: '17:50', method: 'mc',   primary: 'Mastercard •• 6611', sub: 'Carte française · LCL',         flag: 'fr', ctx: 'Camille R. · Massage 60min',       amt: '550,00', tip: '+50,00',  neg: false },
        { t: '16:24', method: 'visa', primary: 'Visa •• 2230',     sub: 'Carte marocaine · BCP',          flag: 'ma', ctx: 'Lina C. · Soin du visage',         amt: '650,00', tip: '+65,00',  neg: false },
        { t: '15:08', method: 'visa', primary: 'Visa •• 7720',     sub: 'Carte marocaine · Attijari',     flag: 'ma', ctx: 'Khadija R. · Hammam',              amt: '350,00', tip: '+35,00',  neg: false },
        { t: '14:32', method: 'mc',   primary: 'Mastercard •• 1145', sub: 'Carte espagnole · Santander',   flag: 'es', ctx: 'Lucia M. · Gommage corps',         amt: '400,00', tip: '+40,00',  neg: false },
        { t: '11:46', method: 'visa', primary: 'Visa •• 9933',     sub: 'Carte marocaine · BMCE',         flag: 'ma', ctx: 'Sofia A. · Modelage pieds',        amt: '280,00', tip: '+30,00',  neg: false },
      ],
      septJours: [
        { t: 'Ven 23', method: 'visa', primary: 'Visa •• 4408',     sub: 'Top forfait de la semaine',       flag: 'ma', ctx: 'Yasmine T. · Forfait Argan',       amt: '850,00', tip: '+100,00', neg: false },
        { t: 'Jeu 22', method: 'mc',   primary: 'Mastercard •• 1145', sub: 'Carte espagnole · Santander',   flag: 'es', ctx: 'Lucia M. · Massage 60min + Hammam', amt: '900,00', tip: '+90,00',  neg: false },
        { t: 'Mer 21', method: 'visa', primary: 'Visa •• 9912',     sub: 'Cliente VIP · 3e visite',         flag: 'us', ctx: 'Lisa P. · Forfait Argan',         amt: '850,00', tip: '+100,00', neg: false },
        { t: 'Mar 20', method: 'visa', primary: 'Visa •• 8826',     sub: 'Soin du visage premium',          flag: 'es', ctx: 'Imane S.',                        amt: '650,00', tip: '+65,00',  neg: false },
        { t: 'Lun 19', method: 'mc',   primary: 'Mastercard •• 5530', sub: 'Gommage corps complet',         flag: 'ma', ctx: 'Nadia M.',                        amt: '400,00', tip: '+40,00',  neg: false },
        { t: 'Dim 18', method: 'visa', primary: 'Visa •• 1102',     sub: 'Hammam traditionnel',             flag: 'ma', ctx: 'Karim L.',                        amt: '350,00', tip: '+35,00',  neg: false },
      ],
      trenteJours: [
        { t: 'S22 J6', method: 'visa', primary: 'Visa •• 9912',     sub: 'Forfait premium · cliente fidèle', flag: 'us', ctx: 'Lisa P. · Forfait Argan x2',     amt: '1 700,00', tip: '+200,00', neg: false },
        { t: 'S21 J3', method: 'mc',   primary: 'Mastercard •• 1145', sub: 'Carte espagnole · Santander',    flag: 'es', ctx: 'Lucia M. · Soirée détente',      amt: '1 200,00', tip: '+120,00', neg: false },
        { t: 'S20 J1', method: 'visa', primary: 'Visa •• 4408',     sub: 'Forfait Argan · cliente VIP',     flag: 'ma', ctx: 'Yasmine T.',                     amt: '850,00',   tip: '+100,00', neg: false },
        { t: 'S19 J5', method: 'mc',   primary: 'Mastercard •• 3329', sub: 'Massage couple',                 flag: 'fr', ctx: 'Camille & Pierre R.',           amt: '1 100,00', tip: '+110,00', neg: false },
        { t: 'S18 J2', method: 'visa', primary: 'Visa •• 8826',     sub: 'Soin visage premium',             flag: 'es', ctx: 'Imane S.',                       amt: '650,00',   tip: '+65,00',  neg: false },
        { t: 'S17 J4', method: 'mc',   primary: 'Mastercard •• 8821', sub: 'Annulation rendez-vous',         flag: 'ma', ctx: 'Anonyme',                        amt: '−550,00',  tip: '·',       neg: true },
      ],
    },
  };
    return Object.freeze({ renderFeed, buildOrder, buildLiveFeed, buildCustomFeed, FEED_BY_VENUE });
  };
})();
