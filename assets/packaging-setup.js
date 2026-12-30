/* Kiwi · EMBALLAGES AU STOCK (le réglage) · Kiwi.handlers['packaging-setup']
 * ---------------------------------------------------------------------------
 * Le patron dit ce qui part avec une commande qui sort (à emporter, Glovo,
 * livraison) : par commande et par canal, par catégorie de la carte, par plat
 * en exception, et s'il veut le comptage intelligent (un sac pour 4 articles).
 * Les emballages sont des articles du Stock, achetés chez un fournisseur :
 * leur prix d'achat fait le coût, la caisse les sort du stock à chaque vente
 * (inventory-consumption.js) et la marge les compte au même prix
 * (charges.js › packStock). Le calcul est KiwiCost.packaging (cost.js),
 * le document est `costs.packaging`, lu par la caisse.
 *
 * Ce fichier compile aussi les règles quand la carte ou le stock bougent :
 * un plat ajouté à une catégorie prend son emballage, un nouveau prix
 * d'achat entre dans le coût, sans que le patron rouvre ce réglage. */
(function () {
  'use strict';

  const STR = {
    fr: {
      title: 'Emballages au stock', sub: 'Ce qui part avec une commande qui sort du restaurant',
      on: 'Sortir les emballages du stock à chaque commande', onHelp: 'À emporter et livraisons seulement. Sur place, en terrasse ou au serveur : rien.',
      smart: 'Comptage intelligent', smartHelp: 'Un sac pour 4 articles : une commande de 9 articles prend 3 sacs.',
      noArts: 'Aucun article au stock. Créez vos emballages dans Stock (sac kraft, barquette, gobelet…) avec leur prix d’achat, puis revenez ici.',
      openStock: 'Ouvrir le Stock',
      perOrder: 'Par commande', perOrderHelp: 'Le sac, les couverts, les serviettes : une fois par commande, selon le canal.',
      perCat: 'Par catégorie de la carte', perCatHelp: 'Pour chaque plat vendu de la catégorie : la boîte à pizza, la barquette, le gobelet.',
      perItem: 'Exceptions par plat', perItemHelp: 'Prime sur la catégorie. Une exception sans emballage : le plat n’en prend aucun (une canette).',
      addItem: 'Ajouter une exception', pickDish: 'Choisir un plat', none: 'Aucun emballage',
      add: 'Ajouter un emballage', remove: 'Retirer', article: 'Article', qty: 'Quantité', perN: '1 pour', perUnit: 'articles',
      every: 'Tout canal qui sort', takeaway: 'À emporter', livraison: 'Livraison maison', delivery: 'Livraison',
      preview: 'Ce que coûte l’emballage', previewHelp: 'Moyenne par commande sur vos 30 derniers jours, avec les réglages ci-dessus.',
      perOrderAvg: (n) => `${n} commande${n > 1 ? 's' : ''}`, noSales: 'Pas encore de commande à emporter ou en livraison sur 30 jours.',
      noPrice: (n) => `${n} emballage${n > 1 ? 's' : ''} sans prix d’achat : compté${n > 1 ? 's' : ''} au stock, pas dans la marge.`,
      save: 'Enregistrer', cancel: 'Annuler', saved: 'Emballages enregistrés', savedDesc: 'La caisse les sortira du stock à la prochaine vente.',
      errQty: 'Une quantité entre 0,001 et 1 000.', unit: (u) => u || 'unité',
    },
    en: {
      title: 'Packaging in stock', sub: 'What leaves with an order that leaves the restaurant',
      on: 'Take packaging out of stock with every order', onHelp: 'Takeaway and delivery only. Dine-in, terrace or waiter orders: nothing.',
      smart: 'Smart count', smartHelp: 'One bag per 4 items: an order of 9 items takes 3 bags.',
      noArts: 'No stock items yet. Create your packaging in Stock (kraft bag, box, cup…) with its purchase price, then come back here.',
      openStock: 'Open Stock',
      perOrder: 'Per order', perOrderHelp: 'The bag, cutlery, napkins: once per order, by channel.',
      perCat: 'Per menu category', perCatHelp: 'For every dish sold in the category: the pizza box, the tray, the cup.',
      perItem: 'Exceptions per dish', perItemHelp: 'Overrides the category. An exception with no packaging: the dish takes none (a can).',
      addItem: 'Add an exception', pickDish: 'Choose a dish', none: 'No packaging',
      add: 'Add packaging', remove: 'Remove', article: 'Item', qty: 'Quantity', perN: '1 per', perUnit: 'items',
      every: 'Any channel that leaves', takeaway: 'Takeaway', livraison: 'Own delivery', delivery: 'Delivery',
      preview: 'What packaging costs', previewHelp: 'Average per order over your last 30 days, with the settings above.',
      perOrderAvg: (n) => `${n} order${n > 1 ? 's' : ''}`, noSales: 'No takeaway or delivery order in the last 30 days yet.',
      noPrice: (n) => `${n} packaging item${n > 1 ? 's' : ''} without a purchase price: counted in stock, not in the margin.`,
      save: 'Save', cancel: 'Cancel', saved: 'Packaging saved', savedDesc: 'The till will take it out of stock from the next sale.',
      errQty: 'A quantity between 0.001 and 1,000.', unit: (u) => u || 'unit',
    },
    ar: {
      title: 'التغليف في المخزون', sub: 'ما يخرج مع كل طلب يغادر المطعم',
      on: 'سحب مواد التغليف من المخزون مع كل طلب', onHelp: 'للأخذ والتوصيل فقط. في المطعم أو التراس أو عبر النادل: لا شيء.',
      smart: 'العدّ الذكي', smartHelp: 'كيس لكل 4 منتجات: طلب من 9 منتجات يأخذ 3 أكياس.',
      noArts: 'لا توجد مواد في المخزون. أنشئ مواد التغليف في المخزون (كيس، علبة، كوب…) مع سعر شرائها ثم عد إلى هنا.',
      openStock: 'فتح المخزون',
      perOrder: 'لكل طلب', perOrderHelp: 'الكيس والأدوات والمناديل: مرة لكل طلب حسب القناة.',
      perCat: 'لكل فئة من القائمة', perCatHelp: 'لكل طبق يباع من الفئة: علبة البيتزا، العلبة، الكوب.',
      perItem: 'استثناءات لكل طبق', perItemHelp: 'تتقدم على الفئة. استثناء بلا تغليف: الطبق لا يأخذ شيئا (علبة مشروب).',
      addItem: 'إضافة استثناء', pickDish: 'اختر طبقا', none: 'بلا تغليف',
      add: 'إضافة مادة تغليف', remove: 'حذف', article: 'المادة', qty: 'الكمية', perN: '1 لكل', perUnit: 'منتجات',
      every: 'كل قناة تخرج', takeaway: 'للأخذ', livraison: 'توصيل المطعم', delivery: 'توصيل',
      preview: 'تكلفة التغليف', previewHelp: 'المتوسط لكل طلب خلال آخر 30 يوما بهذه الإعدادات.',
      perOrderAvg: (n) => `${n} طلب`, noSales: 'لا يوجد بعد طلب للأخذ أو للتوصيل خلال 30 يوما.',
      noPrice: (n) => `${n} من مواد التغليف بلا سعر شراء: تُحسب في المخزون لا في الهامش.`,
      save: 'حفظ', cancel: 'إلغاء', saved: 'تم حفظ التغليف', savedDesc: 'ستسحبه الصندوق من المخزون من البيع القادم.',
      errQty: 'كمية بين 0.001 و1000.', unit: (u) => u || 'وحدة',
    },
  };
  /* La boutique : chaque vente part dans un sac, au comptoir comme en
   * livraison. Les emballages sont des produits du catalogue (Inventaire),
   * leur prix d'achat fait le coût ; la caisse boutique les sort du stock
   * (pos-boutique.js › packOut). Seuls les mots qui changent sont ici. */
  const SHOP = {
    fr: {
      sub: 'Ce qui part avec chaque vente : en boutique, en livraison, en ligne',
      on: 'Sortir les emballages du stock à chaque vente', onHelp: 'Chaque vente prend son emballage : le sac en boutique, le sachet et la carte en livraison.',
      noArts: 'Aucun produit au catalogue. Créez vos emballages comme produits dans Inventaire (sac, sachet d’expédition, papier de soie, boîte…) avec leur prix d’achat, puis revenez ici.',
      openStock: 'Ouvrir l’Inventaire',
      perOrder: 'Par vente', perOrderHelp: 'Le sac, le papier de soie, la carte de remerciement : une fois par vente, selon le canal.',
      perCat: 'Par catégorie', perCatHelp: 'Pour chaque article vendu de la catégorie : la boîte à chaussures, la housse, le coffret.',
      perItem: 'Exceptions par produit', perItemHelp: 'Prime sur la catégorie. Une exception sans emballage : le produit n’en prend aucun.',
      addItem: 'Ajouter une exception', pickDish: 'Choisir un produit',
      magasin: 'En boutique', delivery: 'Livraison', livraison: 'Livraison', every: 'Toute vente',
      previewHelp: 'Moyenne par vente sur vos 30 derniers jours, avec les réglages ci-dessus.',
      perOrderAvg: (n) => `${n} vente${n > 1 ? 's' : ''}`, noSales: 'Pas encore de vente sur 30 jours.',
      savedDesc: 'La caisse les sortira du stock à la prochaine vente.', unit: (u) => u || 'pièce',
    },
    en: {
      sub: 'What leaves with every sale: in store, by delivery, online',
      on: 'Take packaging out of stock with every sale', onHelp: 'Every sale takes its packaging: the bag in store, the mailer and card for a delivery.',
      noArts: 'No products in the catalogue yet. Create your packaging as products in Inventory (bag, mailer, tissue paper, box…) with its purchase price, then come back here.',
      openStock: 'Open Inventory',
      perOrder: 'Per sale', perOrderHelp: 'The bag, tissue paper, thank-you card: once per sale, by channel.',
      perCat: 'Per category', perCatHelp: 'For every item sold in the category: the shoe box, the garment bag, the gift box.',
      perItem: 'Exceptions per product', perItemHelp: 'Overrides the category. An exception with no packaging: the product takes none.',
      addItem: 'Add an exception', pickDish: 'Choose a product',
      magasin: 'In store', delivery: 'Delivery', livraison: 'Delivery', every: 'Any sale',
      previewHelp: 'Average per sale over your last 30 days, with the settings above.',
      perOrderAvg: (n) => `${n} sale${n > 1 ? 's' : ''}`, noSales: 'No sale in the last 30 days yet.',
      savedDesc: 'The till will take it out of stock from the next sale.', unit: (u) => u || 'piece',
    },
    ar: {
      sub: 'ما يخرج مع كل بيع: في المتجر، بالتوصيل، عبر الإنترنت',
      on: 'سحب مواد التغليف من المخزون مع كل بيع', onHelp: 'كل بيع يأخذ تغليفه: الكيس في المتجر، والظرف والبطاقة في التوصيل.',
      noArts: 'لا توجد منتجات في الكتالوج. أنشئ مواد التغليف كمنتجات في المخزون (كيس، ظرف شحن، ورق حرير، علبة…) مع سعر شرائها ثم عد إلى هنا.',
      openStock: 'فتح المخزون',
      perOrder: 'لكل بيع', perOrderHelp: 'الكيس وورق الحرير وبطاقة الشكر: مرة لكل بيع حسب القناة.',
      perCat: 'لكل فئة', perCatHelp: 'لكل منتج يباع من الفئة: علبة الحذاء، كيس الملابس، علبة الهدية.',
      perItem: 'استثناءات لكل منتج', perItemHelp: 'تتقدم على الفئة. استثناء بلا تغليف: المنتج لا يأخذ شيئا.',
      addItem: 'إضافة استثناء', pickDish: 'اختر منتجا',
      magasin: 'في المتجر', delivery: 'توصيل', livraison: 'توصيل', every: 'كل بيع',
      previewHelp: 'المتوسط لكل بيع خلال آخر 30 يوما بهذه الإعدادات.',
      perOrderAvg: (n) => `${n} بيع`, noSales: 'لا يوجد بيع خلال 30 يوما بعد.',
      savedDesc: 'ستسحبه الصندوق من المخزون من البيع القادم.', unit: (u) => u || 'قطعة',
    },
  };
  const lang = () => { try { const l = window.KiwiI18n && window.KiwiI18n.getLang && window.KiwiI18n.getLang(); return STR[l] ? l : 'fr'; } catch (_) { return 'fr'; } };
  /* Une boutique (pas une maison : pos-maison ne sort pas encore ces emballages). */
  const shop = () => {
    let tr = '';
    try { tr = String((window.KiwiStoreTemplates && window.KiwiStoreTemplates.currentTrade && window.KiwiStoreTemplates.currentTrade()) || (window.KiwiConfig && window.KiwiConfig.type) || '').toLowerCase(); } catch (_) {}
    return (tr === 'boutique' || tr === 'epicerie') && !!window.KiwiBoutiqueCatalog;
  };
  const T = () => (shop() ? Object.assign({}, STR[lang()], SHOP[lang()]) : STR[lang()]);
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const icon = (name, size) => { try { return window.KiwiIcon && window.KiwiIcon.svg ? window.KiwiIcon.svg(name, size || 18) : ''; } catch (_) { return ''; } };
  const cash = (n) => { const v = Math.round((+n || 0) * 100) / 100; try { return `${new Intl.NumberFormat(lang() === 'en' ? 'en-GB' : 'fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v)} MAD`; } catch (_) { return `${v.toFixed(2)} MAD`; } };
  const numIn = (v) => { const s = String(v == null ? '' : v).trim().replace(/\s/g, '').replace(',', '.'); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : NaN; };
  const P = () => window.KiwiCost && window.KiwiCost.packaging;
  const vid = () => { try { return String((window.KiwiStore.currentVenue && window.KiwiStore.currentVenue()) || ''); } catch (_) { return ''; } };
  /* Le catalogue de la boutique ouverte, comme stock.js › retailCatalog. */
  const bcat = () => { const C = window.KiwiBoutiqueCatalog; try { const k = window.KiwiBoutiqueVenueKey && window.KiwiBoutiqueVenueKey(); if (C && k && C.currentVenue && C.currentVenue() !== k) C.use(k); } catch (_) {} return C; };
  const products = () => { try { return (bcat().listProducts() || []).filter((p) => p && p.id && !p.archived); } catch (_) { return []; } };
  const menuItems = () => {
    if (shop()) return products().map((p) => ({ id: String(p.id), name: p.name, cat: p.categoryId }));
    try { return (window.KiwiMenuStore.items(vid()) || []).filter((i) => i && i.id && !i.archived); } catch (_) { return []; }
  };
  const menuCats = () => {
    if (shop()) { try { return (bcat().listCategories() || []).map((c) => ({ id: c.id, name: c.name })); } catch (_) { return []; } }
    try { return window.KiwiMenuStore.categories(vid()) || []; } catch (_) { return []; }
  };
  /* Boutique : un article d'emballage est une déclinaison du catalogue (son
   * stock), au prix d'achat de son produit. */
  const articles = () => {
    if (shop()) {
      try {
        const C = bcat(), cats = new Map((C.listCategories() || []).map((c) => [String(c.id), c.name]));
        const out = [];
        products().forEach((p) => {
          const vs = C.listVariants(p.id) || [];
          vs.forEach((v) => {
            const tag = vs.length > 1 ? [v.size, v.colorLabel && v.colorLabel !== 'Sans couleur' ? v.colorLabel : ''].filter(Boolean).join(' ') : '';
            out.push({ id: String(v.id), name: p.name + (tag ? ' · ' + tag : ''), unit: '', costPerUnit: +p.cost || 0, category: cats.get(String(p.categoryId)) || '' });
          });
        });
        return out;
      } catch (_) { return []; }
    }
    try { return (window.KiwiRestaurantStock && window.KiwiRestaurantStock.rows && window.KiwiRestaurantStock.rows()) || []; } catch (_) { return []; }
  };
  /* Les emballages d'abord dans la liste des articles. */
  const PACKISH = /emball|packag|sac\b|sachet|kraft|barquette|gobelet|carton|bo[iî]te|couvercle|couvert|serviette|paille|pot\b|box|cup|bag|lid|pochette|papier de soie|tissue|mailer|enveloppe|housse|coffret/i;
  const CHANNELS = { glovo: 'Glovo', yassir: 'Yassir', kooul: 'Kooul', jumia: 'Jumia Food', uber: 'Uber Eats', deliveroo: 'Deliveroo', kaalix: 'Kaalix', whatsapp: 'WhatsApp' };
  const chanName = (k) => (k === '*' ? T().every : k === 'magasin' ? T().magasin : k === 'takeaway' || k === 'emporter' ? T().takeaway : k === 'livraison' ? T().livraison : k === 'delivery' ? T().delivery
    : CHANNELS[k] || (/^pf[a-z]+$/.test(k) ? k.charAt(2).toUpperCase() + k.slice(3) : k.charAt(0).toUpperCase() + k.slice(1)));
  const raw = () => { try { return (window.KiwiCost.doc() || {}).packaging || null; } catch (_) { return null; } };
  /* Les ventes des 30 derniers jours, au registre de KiwiCost. */
  function recent() {
    try {
      const sales = (window.KiwiSales && window.KiwiSales.list && window.KiwiSales.list(vid())) || [];
      const since = Date.now() - 30 * 864e5;
      return window.KiwiCost.ledger(sales.filter((s) => { const t = +new Date(s && (s.ts || s.time || s.date)); return !(t > 0) || t >= since; }), {});
    } catch (_) { return { sales: [], lines: [] }; }
  }

  function css() {
    if (document.getElementById('kiwi-pack-css')) return;
    const st = document.createElement('style');
    st.id = 'kiwi-pack-css';
    st.textContent = [
      '.pk-ed{display:grid;gap:14px;align-content:start;font-variant-numeric:tabular-nums;}',
      '.pk-ed *{font-style:normal;}',
      '.pk-sec{border:1px solid var(--n-200);border-radius:16px;padding:14px 16px;display:grid;gap:10px;background:var(--paper,#F7F5F0);}',
      '.pk-sec h4{margin:0;font-size:14px;font-weight:600;letter-spacing:-.01em;color:var(--ink);display:flex;align-items:center;gap:8px;}',
      '.pk-sec h4 svg{color:var(--atlas);}',
      '.pk-sw{display:flex;gap:10px;align-items:flex-start;font-size:13.5px;color:var(--ink);font-weight:520;cursor:pointer;}',
      '.pk-sw input{width:18px;height:18px;margin-top:1px;accent-color:var(--atlas);flex:none;}',
      '.pk-grp{display:grid;gap:6px;padding-top:8px;border-top:1px solid var(--n-200);}',
      '.pk-grp:first-of-type{border-top:0;padding-top:0;}',
      '.pk-grp-h{display:flex;align-items:center;gap:6px;font-size:13px;font-weight:560;color:var(--ink);}',
      '.pk-grp-h svg{color:var(--n-600);flex:none;}',
      '.pk-row{display:grid;grid-template-columns:minmax(0,1fr) 76px auto 36px;gap:6px;align-items:center;}',
      '.pk-row.smart{grid-template-columns:minmax(0,1fr) 64px auto auto 36px;}',
      '.pk-row select,.pk-row input{min-width:0;}',
      '.pk-u{font-size:12px;color:var(--n-600);white-space:nowrap;}',
      '.pk-per{display:flex;align-items:center;gap:4px;font-size:12px;color:var(--n-600);white-space:nowrap;}',
      '.pk-per input{width:52px;padding-inline:6px;text-align:center;}',
      '.pk-x{width:36px;height:36px;border-radius:10px;border:1px solid var(--n-200);background:transparent;color:var(--n-600);display:grid;place-items:center;cursor:pointer;}',
      '.pk-add{justify-self:start;display:inline-flex;align-items:center;gap:6px;border:1px dashed var(--n-300,var(--n-200));border-radius:999px;background:transparent;color:var(--atlas);font-size:12.5px;font-weight:560;padding:6px 12px;cursor:pointer;}',
      '.pk-none{font-size:12.5px;color:var(--n-600);}',
      '.pk-prev{display:grid;gap:6px;}',
      '.pk-prev-row{display:flex;justify-content:space-between;gap:12px;font-size:13px;padding:7px 0;border-top:1px solid var(--n-200);}',
      '.pk-prev-row:first-child{border-top:0;}',
      '.pk-prev-row b{font-weight:560;color:var(--ink);}',
      '.pk-prev-row span{color:var(--n-600);}',
      '.pk-err{font-size:12.5px;color:var(--ink);font-weight:560;}',
      '@media (max-width:520px){.pk-row,.pk-row.smart{grid-template-columns:minmax(0,1fr) 70px 36px;}.pk-row .pk-u{display:none;}.pk-row .pk-per{grid-column:1/-1;order:5;}}',
    ].join('');
    document.head.appendChild(st);
  }

  function open() {
    const E = P();
    if (!E || !window.Kiwi || !window.Kiwi.drawer) return null;
    css();
    const t = T();
    const cur = E.normalize(raw());
    const st = { on: cur.on, smart: cur.smart, channels: clone(cur.channels), cats: clone(cur.cats), items: clone(cur.items) };
    const arts = articles().slice().sort((a, b) => (PACKISH.test(b.name + ' ' + b.category) ? 1 : 0) - (PACKISH.test(a.name + ' ' + a.category) ? 1 : 0) || String(a.name).localeCompare(String(b.name)));
    const artById = new Map(arts.map((a) => [String(a.id), a]));
    const items = menuItems(), cats = menuCats();
    const itemName = (id) => { const m = items.find((i) => String(i.id) === id); return m ? m.name : id; };
    const L = recent();
    const isShop = shop(), mode = { all: isShop };
    const seen = Array.from(new Set(L.sales.map((s) => E.chanOf(mode, s.channel)).filter((k) => k != null)));
    const chans = Array.from(new Set((isShop ? ['magasin', 'delivery'] : ['takeaway']).concat(seen, Object.keys(st.channels)).filter((k) => k !== 'emporter' || !seen.includes('takeaway'))));
    const catIco = isShop ? 'checkroom' : 'lunch_dining';

    const artOptions = (sel) => {
      const known = artById.has(sel) || !sel ? '' : `<option value="${esc(sel)}" selected>${esc((cur.art[sel] && cur.art[sel].n) || sel)}</option>`;
      return `<option value="">${esc(t.article)}</option>${known}${arts.map((a) => `<option value="${esc(a.id)}"${String(a.id) === sel ? ' selected' : ''}>${esc(a.name)}</option>`).join('')}`;
    };
    const unitOf = (a) => { const x = artById.get(a); return t.unit(x ? x.unit : (cur.art[a] && cur.art[a].u)); };
    const row = (sec, key, e, i) => {
      const smart = sec === 'channels' && st.smart;
      return `<div class="pk-row${smart ? ' smart' : ''}" data-sec="${sec}" data-key="${esc(key)}" data-i="${i}">
        <select class="kf-input" data-f="a" aria-label="${esc(t.article)}" data-kiwi-native-select>${artOptions(e.a)}</select>
        <input class="kf-input" data-f="q" inputmode="decimal" aria-label="${esc(t.qty)}" value="${esc(e.q == null ? '' : String(e.q).replace('.', lang() === 'en' ? '.' : ','))}" placeholder="1">
        <span class="pk-u" data-u>${esc(e.a ? unitOf(e.a) : '')}</span>
        ${smart ? `<label class="pk-per">${esc(t.perN)} <input class="kf-input" data-f="per" inputmode="numeric" value="${esc(e.per || '')}"> ${esc(t.perUnit)}</label>` : ''}
        <button type="button" class="pk-x" data-pk="rm" aria-label="${esc(t.remove)}" title="${esc(t.remove)}">${icon('delete', 18)}</button>
      </div>`;
    };
    const group = (sec, key, label, ico) => {
      const k = st[sec][key] || [];
      return `<div class="pk-grp" data-grp="${sec}:${esc(key)}"><div class="pk-grp-h">${icon(ico, 16)}<span>${esc(label)}</span></div>
        ${k.map((e, i) => row(sec, key, e, i)).join('')}
        ${sec === 'items' && !k.length ? `<div class="pk-none">${esc(t.none)}</div>` : ''}
        <button type="button" class="pk-add" data-pk="add" data-sec="${sec}" data-key="${esc(key)}">${icon('add', 16)}${esc(t.add)}</button></div>`;
    };
    const exceptions = () => Object.keys(st.items);
    const sections = () => `
      <section class="pk-sec">
        <h4>${icon(isShop ? 'shopping_bag' : 'local_shipping', 18)}${esc(t.perOrder)}</h4><div class="kf-help">${esc(t.perOrderHelp)}</div>
        ${chans.map((k) => group('channels', k, chanName(k), k === 'magasin' ? 'storefront' : 'shopping_bag')).join('')}
      </section>
      <section class="pk-sec">
        <h4>${icon('category', 18)}${esc(t.perCat)}</h4><div class="kf-help">${esc(t.perCatHelp)}</div>
        ${cats.map((c) => group('cats', String(c.id), c.name || c.label || c.id, catIco)).join('')}
      </section>
      <section class="pk-sec">
        <h4>${icon(catIco, 18)}${esc(t.perItem)}</h4><div class="kf-help">${esc(t.perItemHelp)}</div>
        ${exceptions().map((id) => group('items', id, itemName(id), catIco)).join('')}
        <select class="kf-input" data-pk-dish aria-label="${esc(t.addItem)}" data-kiwi-native-select><option value="">${esc(t.addItem)}</option>${items.filter((i) => !Object.prototype.hasOwnProperty.call(st.items, String(i.id))).map((i) => `<option value="${esc(i.id)}">${esc(i.name)}</option>`).join('')}</select>
      </section>`;
    const body = `<div class="pk-ed" data-pack-editor>
      <section class="pk-sec">
        <label class="pk-sw"><input type="checkbox" data-pk-on${st.on ? ' checked' : ''}><span>${esc(t.on)}<div class="kf-help">${esc(t.onHelp)}</div></span></label>
        <label class="pk-sw"><input type="checkbox" data-pk-smart${st.smart ? ' checked' : ''}><span>${esc(t.smart)}<div class="kf-help">${esc(t.smartHelp)}</div></span></label>
        ${arts.length ? '' : `<div class="kf-help">${icon('info', 16)} ${esc(t.noArts)}</div><button type="button" class="pk-add" data-action="nav-stock">${icon('inventory_2', 16)}${esc(t.openStock)}</button>`}
      </section>
      <div data-pk-rules>${sections()}</div>
      <section class="pk-sec" aria-live="polite"><h4>${icon('calculate', 18)}${esc(t.preview)}</h4><div class="kf-help">${esc(t.previewHelp)}</div><div class="pk-prev" data-pk-prev></div></section>
      <div class="pk-err" data-pk-err hidden></div>
    </div>`;
    const foot = `<button class="kb ghost" type="button" data-dismiss>${esc(t.cancel)}</button><button data-activation=write class="kb atlas" type="button" data-pk="save">${esc(t.save)}</button>`;
    const dr = window.Kiwi.drawer({ title: t.title, subtitle: t.sub, body, foot, width: 560 });
    const root = dr.el;
    const rulesHost = root.querySelector('[data-pk-rules]');

    /* Le brouillon compilé : le coût du jour de chaque article, la carte. */
    const draft = () => E.compile(Object.assign({}, st, { on: true, all: isShop }), items.map((i) => ({ id: i.id, cat: i.cat })), arts);
    function preview() {
      const r = draft(), by = new Map(), missing = new Set();
      L.sales.forEach((s) => {
        const k = E.chanOf(r, s.channel);
        if (k == null) return;
        const f = E.forSale(r, { channel: s.channel, orders: s.orders, lines: L.lines.slice(s.l0, s.l0 + s.ln) });
        const list = f.order.concat(f.items);
        list.forEach((x) => { if (!(r.art[x.a] && r.art[x.a].c > 0)) missing.add(x.a); });
        const m = by.get(k) || { n: 0, cost: 0 };
        m.n += 1; m.cost += E.costOf(r, list).total; by.set(k, m);
      });
      const host = root.querySelector('[data-pk-prev]');
      const rows = Array.from(by, ([k, m]) => `<div class="pk-prev-row"><b>${esc(chanName(k))}</b><span>${esc(cash(m.n ? m.cost / m.n : 0))} · ${esc(t.perOrderAvg(m.n))}</span></div>`);
      host.innerHTML = (rows.length ? rows.join('') : `<div class="kf-help">${esc(t.noSales)}</div>`) + (missing.size ? `<div class="kf-help">${icon('warning', 16)} ${esc(t.noPrice(missing.size))}</div>` : '');
    }
    const redraw = () => { rulesHost.innerHTML = sections(); preview(); };
    /* Ce qui est tapé entre dans le brouillon sans redessiner la ligne. */
    function read(el) {
      const w = el.closest('.pk-row'); if (!w) return;
      const sec = w.getAttribute('data-sec'), key = w.getAttribute('data-key'), i = +w.getAttribute('data-i');
      const e = (st[sec][key] || [])[i]; if (!e) return;
      const f = el.getAttribute('data-f');
      if (f === 'a') { e.a = el.value; const u = w.querySelector('[data-u]'); if (u) u.textContent = e.a ? unitOf(e.a) : ''; }
      else if (f === 'q') { const v = numIn(el.value); e.q = v; el.toggleAttribute('aria-invalid', v != null && !(v > 0 && v <= 1000)); }
      else if (f === 'per') { const v = numIn(el.value); e.per = v > 0 ? Math.min(99, Math.round(v)) : undefined; }
      preview();
    }
    root.addEventListener('input', (ev) => { if (ev.target.matches('[data-f]')) read(ev.target); });
    root.addEventListener('change', (ev) => {
      const el = ev.target;
      if (el.matches('[data-f]')) read(el);
      else if (el.matches('[data-pk-on]')) st.on = el.checked;
      else if (el.matches('[data-pk-smart]')) { st.smart = el.checked; redraw(); }
      else if (el.matches('[data-pk-dish]') && el.value) { st.items[el.value] = []; redraw(); }
    });
    root.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-pk]'); if (!b) return;
      const what = b.getAttribute('data-pk');
      if (what === 'add') { const sec = b.getAttribute('data-sec'), key = b.getAttribute('data-key'); (st[sec][key] = st[sec][key] || []).push({ a: arts[0] ? String(arts[0].id) : '', q: 1 }); redraw(); }
      else if (what === 'rm') {
        const w = b.closest('.pk-row'), sec = w.getAttribute('data-sec'), key = w.getAttribute('data-key');
        st[sec][key].splice(+w.getAttribute('data-i'), 1);
        if (!st[sec][key].length && sec !== 'items') delete st[sec][key];
        redraw();
      } else if (what === 'save') save();
    });
    function save() {
      const err = root.querySelector('[data-pk-err]');
      const bad = root.querySelector('[aria-invalid]');
      if (bad) { err.textContent = t.errQty; err.hidden = false; bad.focus(); return; }
      const clean = (m, keepEmpty) => { const out = {}; Object.keys(m).forEach((k) => { const v = (m[k] || []).filter((e) => e.a && e.q > 0); if (v.length || keepEmpty) out[k] = v; }); return out; };
      const next = E.compile({ on: st.on, smart: st.smart, all: isShop, channels: clean(st.channels), cats: clean(st.cats), items: clean(st.items, true) },
        items.map((i) => ({ id: i.id, cat: i.cat })), arts);
      next.at = Date.now();
      window.KiwiCost.store.update((d) => { d.packaging = next; return d; });
      dr.close();
      try { window.Kiwi.toast(t.saved, { type: 'success', desc: st.on ? t.savedDesc : '' }); } catch (_) {}
    }
    preview();
    return dr;
  }
  function clone(m) { const o = {}; Object.keys(m || {}).forEach((k) => { o[k] = (m[k] || []).map((e) => Object.assign({}, e)); }); return o; }

  /* La carte ou le stock bougent : la liste par plat et les prix figés se
   * refont, sans rien écrire quand rien ne change, et jamais depuis une carte
   * ou un stock pas encore chargés (une carte vide effacerait tout). */
  let timer = 0;
  function recompile() {
    clearTimeout(timer);
    timer = setTimeout(() => {
      try {
        const E = P(), cur = raw();
        if (!E || !cur || cur.on !== true) return;
        const items = menuItems(), arts = articles();
        if (!items.length || !arts.length) return;
        const next = E.compile(cur, items.map((i) => ({ id: i.id, cat: i.cat })), arts);
        const was = E.normalize(cur);
        if (JSON.stringify([next.byItem, next.art]) === JSON.stringify([was.byItem, was.art])) return;
        next.at = Math.max(Date.now(), (+cur.at || 0) + 1);
        window.KiwiCost.store.update((d) => { d.packaging = next; return d; });
      } catch (_) {}
    }, 1500);
  }
  function bind() {
    const K = window.Kiwi;
    if (!K || !K.handlers) return false;
    K.handlers['packaging-setup'] = () => open();
    try { window.KiwiMenuStore && window.KiwiMenuStore.subscribe && window.KiwiMenuStore.subscribe(recompile); } catch (_) {}
    try { window.KiwiBoutiqueCatalog && window.KiwiBoutiqueCatalog.subscribe && window.KiwiBoutiqueCatalog.subscribe(recompile); } catch (_) {}
    window.addEventListener('kiwi-stock-changed', recompile);
    window.addEventListener('kiwi-article-cost', recompile);
    window.addEventListener('kiwi-stock-ready', recompile);
    setTimeout(recompile, 4000);
    return true;
  }
  if (!bind()) document.addEventListener('DOMContentLoaded', bind, { once: true });
})();
