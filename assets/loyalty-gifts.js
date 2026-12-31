/* Kiwi · LOYALTY GIFTS (no global of its own: it talks through the event below)
 *
 * The « what they get » half of the loyalty sheet (assets/features.js ›
 * handlers.loyalty) for a visit card. The owner asked on 29 Nov 2026 for « un
 * tiramisu à la 3e visite et un plat à la 10e »: a card can now name several
 * gifts, each at its own visit, picked from the menu (one item, any item of a
 * category, or a discount). One gift is the classic card and saves as before
 * (target + reward). Two or more save as `visit.steps`, which the shared rule
 * reads (functions/api/_rules-loyalty.js › giftSteps): nothing is burnt, a gift
 * not taken waits, the card starts again after the last step.
 *
 * The sheet dispatches « kiwi:loyalty-gifts » on its host with detail
 * { visit, lang, groups? }; this file mounts there and sets detail.api = { read, summary }.
 * The till passes its own menu as `groups` (it has no KiwiMenuStore).
 * read() gives the visit block to save: { target, reward, steps }.
 */
(function () {
  'use strict';
  /* The rule itself, same copy as the till's (assets/loyalty-gift-steps.js), so
     the dashboard's client book reads a stepped card the way the till does. */
  /* GENERATED SHARED KiwiLoyaltyGiftRules BEGIN */
  /* Copy of functions/api/_rules-loyalty-gifts.js made by tools/build-shared-rules.mjs. Edit the source, then run the tool. */
  var KiwiLoyaltyGiftRules = (function () {
    // Gift steps (owner, 29 Nov 2026): a visit card can name several gifts, each at its own visit
    // (« tiramisu à la 3e, un plat à la 10e »). Nothing is burnt: a gift taken is a reward event whose
    // ref starts « gift-<visit>- », a gift not taken waits, and the card starts again after the last
    // step. One step is the classic card (target + reward, burnt on redeem). A ref without a step,
    // from a till on the previous version, pays the last step.
    const giftSteps = (cfg) => {
      const raw = cfg && cfg.model === 'visit' && cfg.visit && Array.isArray(cfg.visit.steps) ? cfg.visit.steps : [];
      const seen = {}, out = [];
      raw.forEach((s) => {
        const at = Math.round(Number(s && s.at));
        if (!(at >= 1 && at <= 999) || seen[at]) return;
        seen[at] = 1;
        out.push({ at, kind: ['item', 'category', 'discount'].indexOf(s.kind) >= 0 ? s.kind : 'item',
          label: String(s.label || '').slice(0, 80), value: Math.max(0, Number(s.value) || 0),
          names: (Array.isArray(s.names) ? s.names : []).map(String).slice(0, 200),
          ids: (Array.isArray(s.ids) ? s.ids : []).map(String).slice(0, 200) });
      });
      out.sort((a, b) => a.at - b.at);
      return out.length >= 2 ? out.slice(0, 8) : [];
    }
    const giftAt = (ref) => { const m = /^gift-([1-9]\d{0,2})-/.exec(String(ref || '')); return m ? Number(m[1]) : 0; }
    const giftEarned = (stamps, at, cycle) => { const n = Math.floor(Number(stamps) || 0); return n >= at ? Math.floor((n - at) / cycle) + 1 : 0; }
    const giftState = (cfg, stamps, refs) => {
      const steps = giftSteps(cfg);
      if (!steps.length) return null;
      const cycle = steps[steps.length - 1].at, n = Math.max(0, Math.floor(Number(stamps) || 0)), taken = {};
      (Array.isArray(refs) ? refs : []).forEach((ref) => { const at = giftAt(ref) || cycle; taken[at] = (taken[at] || 0) + 1; });
      const rows = steps.map((s) => { const earned = giftEarned(n, s.at, cycle), t = taken[s.at] || 0; return Object.assign({}, s, { earned, taken: t, pending: Math.max(0, earned - t) }); });
      const pos = n % cycle, nx = rows.filter((s) => s.at > pos)[0];
      return { cycle, pos, steps: rows, pending: rows.filter((s) => s.pending > 0),
        next: nx ? { at: nx.at, label: nx.label, left: nx.at - pos } : null };
    }
    // A client's card on a device: the gifts the server listed (client.giftRefs) plus this
    // device's queued redemptions for that client. null on a classic card.
    const giftsOf = (cfg, client, queue) => {
      if (!client || !giftSteps(cfg).length) return null;
      const refs = (Array.isArray(client.giftRefs) ? client.giftRefs : []).slice();
      (Array.isArray(queue) ? queue : []).forEach((e) => { if (e && e.clientId === client.id && refs.indexOf(e.ref) === -1) refs.push(e.ref); });
      return giftState(cfg, client.stamps, refs);
    }
    // The ref a redemption carries: the oldest gift waiting names its visit.
    const giftRef = (state, ref) => { const first = state && state.pending[0]; return (first ? 'gift-' + first.at + '-' + ref : ref).slice(0, 96); }
    return { giftSteps, giftAt, giftEarned, giftState, giftsOf, giftRef };
  })();
  /* GENERATED SHARED KiwiLoyaltyGiftRules END */
  function attach() { var KC = window.KiwiClients; if (KC && typeof KC.attachGiftSteps === 'function') { KC.attachGiftSteps(KiwiLoyaltyGiftRules); return true; } return false; }
  if (!attach()) document.addEventListener('DOMContentLoaded', attach);
  var MAX_STEPS = 8, GIFT_MAX = 200;   // 200 articles au plus par cadeau : au-delà, refusé et dit, jamais coupé
  var STR = {
    fr: { atField: 'À la {n}e visite', add: 'Ajouter un cadeau', pick: 'Choisir dans le menu', search: 'Chercher dans le menu',
      all: 'Tout', anyOf: 'Au choix dans {c}', anyRow: 'N’importe quel article · {c}', items: '{n} articles', free: '{n} offert',
      discount: 'Autre cadeau : une remise', ok: 'Valider', off: '{v} MAD de remise', del: 'Retirer ce cadeau',
      preview: 'Aperçu de la carte client', reads: 'Votre client lit :', again: 'puis la carte recommence.', at: '{n}e visite',
      wait: 'Un cadeau pas encore pris reste en attente sur la fiche du client. Il ne se perd pas et n’empêche pas d’avancer vers le suivant.',
      empty: 'Aucun article dans le menu. Écrivez le cadeau :', typed: 'Ex. Un café offert', sub: { item: 'Un article', category: 'Toute la catégorie', discount: 'Remise sur l’addition' },
      tooBig: 'Catégorie trop grande : {n} articles, 200 au plus par cadeau. Choisissez un article ou une catégorie plus petite.', dup: 'Deux cadeaux à la {n}e visite : changez le numéro de l’un des deux avant d’enregistrer.', tooMany: 'Le cadeau de la {n}e visite compte plus de 200 articles : choisissez-en moins avant d’enregistrer.' },
    en: { atField: 'At visit {n}', add: 'Add a gift', pick: 'Pick from the menu', search: 'Search the menu',
      all: 'All', anyOf: 'Any item from {c}', anyRow: 'Any item · {c}', items: '{n} items', free: 'Free {n}',
      discount: 'Other gift: a discount', ok: 'Apply', off: '{v} MAD off', del: 'Remove this gift',
      preview: 'Customer card preview', reads: 'Your customer reads:', again: 'then the card starts again.', at: 'Visit {n}',
      wait: 'A gift not taken yet waits on the customer’s profile. It is never lost and never blocks the next one.',
      empty: 'No items on the menu. Type the gift:', typed: 'E.g. A free coffee', sub: { item: 'One item', category: 'Whole category', discount: 'Off the bill' },
      tooBig: 'Category too large: {n} items, 200 at most per gift. Pick one item or a smaller category.', dup: 'Two gifts at visit {n}: change the number of one of them before saving.', tooMany: 'The gift at visit {n} has more than 200 items: pick fewer before saving.' },
    ar: { atField: 'في الزيارة {n}', add: 'أضف هدية', pick: 'اختر من القائمة', search: 'ابحث في القائمة',
      all: 'الكل', anyOf: 'أي صنف من {c}', anyRow: 'أي صنف · {c}', items: '{n} أصناف', free: '{n} هدية',
      discount: 'هدية أخرى: تخفيض', ok: 'تأكيد', off: 'خصم {v} درهم', del: 'احذف هذه الهدية',
      preview: 'معاينة بطاقة الزبون', reads: 'يقرأ زبونك:', again: 'ثم تبدأ البطاقة من جديد.', at: 'الزيارة {n}',
      wait: 'الهدية التي لم تُستلم بعد تبقى في انتظار الزبون. لا تضيع ولا تمنعه من التقدم نحو الهدية التالية.',
      empty: 'لا توجد أصناف في القائمة. اكتب الهدية:', typed: 'مثال: قهوة هدية', sub: { item: 'صنف واحد', category: 'الفئة كاملة', discount: 'من الفاتورة' },
      tooBig: 'الفئة كبيرة جدًا: {n} صنفًا، 200 على الأكثر لكل هدية. اختر صنفًا واحدًا أو فئة أصغر.', dup: 'هديتان في الزيارة {n}: غيّر رقم إحداهما قبل الحفظ.', tooMany: 'هدية الزيارة {n} تضم أكثر من 200 صنف: اختر عددًا أقل قبل الحفظ.' },
  };
  var ICON = {
    redeem: 'M160-280v80h640v-80H160Zm0-440h88q-5-9-6.5-19t-1.5-21q0-50 35-85t85-35q30 0 55.5 15.5T460-826l20 26 20-26q18-24 44-39t56-15q50 0 85 35t35 85q0 11-1.5 21t-6.5 19h88q33 0 56.5 23.5T880-640v440q0 33-23.5 56.5T800-120H160q-33 0-56.5-23.5T80-200v-440q0-33 23.5-56.5T160-720Z',
    restaurant: 'M280-80v-366q-51-14-85.5-56T160-600v-280h80v280h40v-280h80v280h40v-280h80v280q0 56-34.5 98T360-446v366h-80Zm400 0v-320H560v-280q0-83 58.5-141.5T760-880v800h-80Z',
    payments: 'M560-440q-50 0-85-35t-35-85q0-50 35-85t85-35q50 0 85 35t35 85q0 50-35 85t-85 35ZM280-320q-33 0-56.5-23.5T200-400v-320q0-33 23.5-56.5T280-800h560q33 0 56.5 23.5T920-720v320q0 33-23.5 56.5T840-320H280Z',
    expand: 'M480-345 240-585l56-56 184 184 184-184 56 56-240 240Z',
    del: 'M280-120q-33 0-56.5-23.5T200-200v-520h-40v-80h200v-40h240v40h200v80h-40v520q0 33-23.5 56.5T680-120H280Zm400-600H280v520h400v-520ZM360-280h80v-360h-80v360Zm160 0h80v-360h-80v360Z',
    add: 'M440-440H200v-80h240v-240h80v240h240v80H520v240h-80v-240Z',
    search: 'M784-120 532-372q-30 24-69 38t-83 14q-109 0-184.5-75.5T120-580q0-109 75.5-184.5T380-840q109 0 184.5 75.5T640-580q0 44-14 83t-38 69l252 252-56 56ZM380-400q75 0 127.5-52.5T560-580q0-75-52.5-127.5T380-760q-75 0-127.5 52.5T200-580q0 75 52.5 127.5T380-400Z',
    info: 'M440-280h80v-240h-80v240Zm40-320q17 0 28.5-11.5T520-640q0-17-11.5-28.5T480-680q-17 0-28.5 11.5T440-640q0 17 11.5 28.5T480-600Zm0 520q-83 0-156-31.5T197-197q-54-54-85.5-127T80-480q0-83 31.5-156T197-763q54-54 127-85.5T480-880q83 0 156 31.5T763-763q54 54 85.5 127T880-480q0 83-31.5 156T763-197q-54 54-127 85.5T480-80Z',
  };
  var KIND_ICON = { item: 'redeem', category: 'restaurant', discount: 'payments' };
  function icon(name, cls) { return '<svg class="' + (cls || '') + '" viewBox="0 -960 960 960" aria-hidden="true"><path d="' + ICON[name] + '"/></svg>'; }
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
  function fill(t, k, v) { return String(t).replace('{' + k + '}', v); }

  var CSS = '.lg{--lg-mint:#7DF2B0;--lg-deep:#053B2C;--lg-atlas:#0B6E4F;--lg-paper:#F7F5F0;display:flex;flex-direction:column;gap:8px}' +
    '.lg svg{width:18px;height:18px;fill:currentColor;flex:none}' +
    '.lg-row{position:relative;display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:10px;align-items:center;padding:8px 8px 8px 12px;border:1px solid var(--n-200);border-radius:14px;background:var(--surface)}' +
    '.lg-at{display:flex;align-items:center;gap:6px;font-size:13.5px;color:var(--n-600);white-space:nowrap}' +
    '.lg-num{width:48px;height:38px;border-radius:10px;border:1px solid var(--n-200);background:var(--paper-soft,var(--paper));color:var(--ink);font:600 16px/1 inherit;text-align:center;-moz-appearance:textfield}' +
    '.lg-num::-webkit-inner-spin-button{display:none}' +
    '.lg-pick{display:flex;align-items:center;gap:10px;min-width:0;height:44px;padding:0 10px;border:1px solid var(--n-200);border-radius:12px;background:var(--paper-soft,var(--paper));color:var(--ink);font:inherit;text-align:start;cursor:pointer}' +
    '.lg-pick[aria-expanded="true"]{border-color:var(--atlas);box-shadow:0 0 0 3px color-mix(in srgb,var(--atlas) 14%,transparent)}' +
    '.lg-ic{width:28px;height:28px;border-radius:8px;display:grid;place-items:center;background:color-mix(in srgb,var(--atlas) 12%,transparent);color:var(--atlas)}' +
    '.lg-ic svg{width:16px;height:16px}' +
    '.lg-t{flex:1;min-width:0;line-height:1.2}.lg-t b{display:block;font-size:14px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.lg-t small{font-size:11.5px;color:var(--n-500)}' +
    '.lg-t b.lg-ph{color:var(--n-500);font-weight:500}' +
    '.lg-del{width:36px;height:36px;border:0;border-radius:10px;background:transparent;color:var(--n-500);display:grid;place-items:center;cursor:pointer}' +
    '.lg-del:hover{background:var(--n-100);color:var(--ink)}' +
    '.lg-add{display:flex;align-items:center;justify-content:center;gap:8px;height:44px;border:1.5px dashed color-mix(in srgb,var(--atlas) 45%,transparent);border-radius:14px;background:transparent;color:var(--atlas);font:600 14px/1 inherit;cursor:pointer}' +
    '.lg-add[disabled]{opacity:.4;cursor:default}' +
    '.lg-menu{grid-column:1/-1;border:1px solid var(--n-200);border-radius:14px;background:var(--surface);padding:10px;box-shadow:0 18px 40px color-mix(in srgb,var(--riad) 14%,transparent)}' +
    '.lg-search{display:flex;align-items:center;gap:8px;height:40px;padding:0 12px;border-radius:10px;background:var(--paper-soft,var(--paper));color:var(--n-500)}' +
    '.lg .lg-search input[type=search]{flex:1;min-width:0;height:auto;padding:0;border:0;box-shadow:none;background:transparent;font:inherit;font-size:14px;color:var(--ink);outline:none}' +
    '.lg-chips{display:flex;gap:6px;flex-wrap:wrap;margin:10px 0 6px;position:relative}' +
    '.lg-chip{position:relative;z-index:1;border:0;border-radius:999px;padding:6px 11px;font:500 12.5px/1 inherit;background:var(--n-100);color:var(--n-600);cursor:pointer}' +
    '.lg-chip.on{background:var(--atlas);color:var(--paper)}' +
    '.lg-list{max-height:220px;overflow:auto;display:flex;flex-direction:column}' +
    '.lg-opt{display:flex;align-items:center;gap:10px;padding:9px 8px;border:0;border-radius:10px;background:transparent;color:var(--ink);font:inherit;font-size:14px;text-align:start;cursor:pointer}' +
    '.lg-opt:hover,.lg-opt:focus-visible{background:color-mix(in srgb,var(--atlas) 8%,transparent)}' +
    '.lg-opt.any{font-weight:600}.lg-opt .p{margin-inline-start:auto;color:var(--n-500);font-size:13px;font-variant-numeric:tabular-nums}' +
    '.lg-disc{border-top:1px solid var(--n-200);margin-top:6px;padding-top:8px}' +
    '.lg-disc>button{display:flex;align-items:center;gap:8px;border:0;background:transparent;color:var(--atlas);font:600 13.5px/1.3 inherit;padding:6px 8px;cursor:pointer}' +
    '.lg-discf{display:flex;gap:8px;align-items:center;padding:6px 8px}' +
    '.lg-discf input{width:72px;height:38px;border-radius:10px;border:1px solid var(--n-200);background:var(--paper-soft,var(--paper));color:var(--ink);font:600 15px/1 inherit;text-align:center}' +
    '.lg-unit{display:flex;gap:2px;padding:3px;border-radius:11px;background:var(--n-100);position:relative}' +
    '.lg-unit button{position:relative;z-index:1;border:0;border-radius:8px;padding:7px 12px;background:transparent;color:var(--n-600);font:600 13px/1 inherit;cursor:pointer}' +
    '.lg-unit button.on{background:var(--surface);color:var(--ink)}' +
    '.lg-go{margin-inline-start:auto;height:38px;padding:0 14px;border:0;border-radius:10px;background:var(--atlas);color:var(--paper);font:600 13.5px/1 inherit;cursor:pointer}' +
    '.lg-card{margin-top:8px;border-radius:18px;padding:16px 18px;color:var(--lg-paper);background:linear-gradient(135deg,var(--lg-deep),var(--lg-atlas))}' +
    '.lg-card .top{font-size:12px;opacity:.8}' +
    '.lg-dots{display:grid;gap:6px;margin:12px 0 4px}' +
    '.lg-dot{aspect-ratio:1;border-radius:50%;border:1.5px solid color-mix(in srgb,var(--lg-paper) 35%,transparent);display:grid;place-items:center;font-size:10.5px;color:color-mix(in srgb,var(--lg-paper) 70%,transparent);font-variant-numeric:tabular-nums}' +
    '.lg .lg-card i.lg-dot.g{background:var(--lg-mint);border-color:transparent;color:var(--lg-deep)}.lg .lg-card i.lg-dot.g svg{width:60%;height:60%}' +
    '.lg-say{margin-top:10px;font-size:13px;line-height:1.5;padding:9px 11px;border-radius:10px;background:color-mix(in srgb,var(--lg-paper) 10%,transparent)}' +
    '.lg .lg-card .lg-say b{color:var(--lg-mint);font-weight:600}' +
    '.lg-note{display:flex;gap:8px;align-items:flex-start;font-size:12.5px;line-height:1.45;color:var(--n-500);margin-top:4px}.lg-note svg{color:var(--atlas);margin-top:1px}' +
    '@media (max-width:480px){.lg-row{grid-template-columns:minmax(0,1fr) auto}.lg-at{grid-column:1/-1}}';
  function injectCss() {
    if (document.getElementById('kiwi-loyalty-gifts-css')) return;
    var st = document.createElement('style'); st.id = 'kiwi-loyalty-gifts-css'; st.textContent = CSS;
    document.head.appendChild(st);
  }

  /* The venue's menu, grouped: [{ id, name, items: [{ id, name, price }] }]. */
  function catalogue() {
    var groups = [], byId = {};
    try {
      var M = window.KiwiMenuStore, V = window.KiwiVenue, vid = V && V.getVenue && V.getVenue();
      if (M && M.items) {
        (M.categories(vid) || []).forEach(function (c) { if (c && c.id) { byId[c.id] = { id: c.id, name: String(c.name || ''), items: [] }; groups.push(byId[c.id]); } });
        (M.items(vid) || []).forEach(function (it) {
          if (!it || !it.name || it.archived) return;
          var g = byId[it.catId] || byId._ || (byId._ = { id: '_', name: '', items: [] }, groups.push(byId._), byId._);
          g.items.push({ id: String(it.id || ''), name: String(it.name), price: Number(it.price) || 0 });
        });
      }
    } catch (_) {}
    if (!groups.some(function (g) { return g.items.length; })) {
      try {
        var B = window.KiwiBoutiqueCatalog;
        if (B && B.listProducts) {
          (B.listProducts() || []).forEach(function (p) {
            if (!p || !p.name) return;
            var key = String(p.category || p.cat || ''), g = byId['b:' + key] || (byId['b:' + key] = { id: 'b:' + key, name: key, items: [] }, groups.push(byId['b:' + key]), byId['b:' + key]);
            g.items.push({ id: String(p.id || ''), name: String(p.name), price: Number(p.price) || 0 });
          });
        }
      } catch (_) {}
    }
    return groups.filter(function (g) { return g.items.length; });
  }

  function mount(el, visit, lang, given) {
    var T = STR[lang] || STR.fr;
    var atCut = T.atField.split('{n}'), atPre = atCut[0].trim(), atPost = (atCut[1] || '').trim();
    injectCss();
    visit = visit || {};
    var steps = (Array.isArray(visit.steps) && visit.steps.length ? visit.steps : [{ at: Number(visit.target) || 10, kind: 'item', label: String(visit.reward || ''), names: [], ids: [] }])
      .map(function (s) { return { at: Math.round(Number(s.at)) || 1, kind: s.kind || 'item', label: String(s.label || ''), names: (s.names || []).slice(), ids: (s.ids || []).slice(), value: Number(s.value) || 0, unit: s.unit === 'MAD' ? 'MAD' : '%', cat: s.cat || '' }; });
    var open = -1, chip = '', query = '', discOpen = false, discUnit = '%', refused = '';
    var groups = Array.isArray(given) && given.length ? given : catalogue(); // la caisse donne sa propre carte (clients-book/whatsapp-tab.js)

    function subOf(s) {
      if (s.kind === 'category') return T.sub.category + (s.names.length ? ' · ' + fill(T.items, 'n', s.names.length) : '');
      if (s.kind === 'discount') return T.sub.discount;
      var g = null; groups.forEach(function (x) { x.items.forEach(function (it) { if (s.names[0] && it.name === s.names[0]) g = { cat: x.name, price: it.price }; }); });
      return g ? [g.cat, g.price ? g.price + ' MAD' : ''].filter(Boolean).join(' · ') : T.sub.item;
    }
    function rowHtml(s, i) {
      var menu = '';
      if (open === i) {
        var list = '', fold = function (v) { return String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/œ/gi, 'oe').toLowerCase(); }, /* « creme » finds « Crème » */ q = fold(query.trim());
        if (!groups.length) {
          list = '<div class="lg-note" style="margin:4px 0 8px">' + esc(T.empty) + '</div><input class="kf-input" data-gift-typed placeholder="' + esc(T.typed) + '" value="' + esc(s.kind === 'item' && !s.names.length ? s.label : '') + '">';
        } else {
          var shown = groups.filter(function (g) { return !chip || g.id === chip; });
          shown.forEach(function (g) {
            var items = g.items.filter(function (it) { return !q || fold(it.name).indexOf(q) !== -1; });
            if (!items.length) return;
            if (!q && chip && g.name) list += '<button type="button" class="lg-opt any" data-gift-cat="' + esc(g.id) + '"><span class="lg-ic">' + icon('restaurant') + '</span>' + esc(fill(T.anyRow, 'c', g.name)) + '<span class="p">' + esc(fill(T.items, 'n', g.items.length)) + '</span></button>';
            items.forEach(function (it) { list += '<button type="button" class="lg-opt" data-gift-item="' + esc(g.id) + '|' + esc(it.id) + '|' + esc(it.name) + '"><span class="lg-ic">' + icon('redeem') + '</span>' + esc(it.name) + (it.price ? '<span class="p">' + esc(it.price) + ' MAD</span>' : '') + '</button>'; });
          });
        }
        menu = '<div class="lg-menu" role="dialog" aria-label="' + esc(T.pick) + '">' +
          (groups.length ? '<label class="lg-search">' + icon('search') + '<input type="search" data-gift-q aria-label="' + esc(T.search) + '" placeholder="' + esc(T.search) + '" value="' + esc(query) + '"></label>' +
            '<div class="lg-chips" data-lens-demo><button type="button" class="lg-chip' + (chip ? '' : ' on') + '" data-lens-item data-gift-chip="">' + esc(T.all) + '</button>' +
            groups.filter(function (g) { return g.name; }).map(function (g) { return '<button type="button" class="lg-chip' + (chip === g.id ? ' on' : '') + '" data-lens-item data-gift-chip="' + esc(g.id) + '">' + esc(g.name) + '</button>'; }).join('') + '</div>' : '') +
          (refused ? '<p class="lg-note" role="alert" tabindex="-1" data-gift-refused>' + icon('info') + '<span>' + esc(refused) + '</span></p>' : '') +
          '<div class="lg-list">' + list + '</div>' +
          '<div class="lg-disc">' + (discOpen
            ? '<div class="lg-discf"><input type="number" min="1" inputmode="decimal" data-gift-dv aria-label="' + esc(T.discount) + '" value="' + esc(s.kind === 'discount' ? s.value : 10) + '"><div class="lg-unit" data-lens-demo><button type="button" data-lens-item data-gift-unit="%" class="' + (discUnit === '%' ? 'on' : '') + '">%</button><button type="button" data-lens-item data-gift-unit="MAD" class="' + (discUnit === 'MAD' ? 'on' : '') + '">MAD</button></div><button type="button" class="lg-go" data-gift-disc-ok>' + esc(T.ok) + '</button></div>'
            : '<button type="button" data-gift-disc>' + icon('payments') + esc(T.discount) + '</button>') + '</div></div>';
      }
      var named = s.label || '';
      return '<div class="lg-row" data-gift-row="' + i + '">' +
        '<label class="lg-at">' + esc(atPre) + ' <input class="lg-num" type="number" min="1" max="999" inputmode="numeric" data-gift-at aria-label="' + esc((atPre + ' ' + atPost).trim()) + '" value="' + esc(s.at) + '"> ' + esc(atPost) + '</label>' +
        '<button type="button" class="lg-pick" data-gift-pick aria-expanded="' + (open === i) + '"><span class="lg-ic">' + icon(KIND_ICON[s.kind] || 'redeem') + '</span><span class="lg-t">' +
          (named ? '<b>' + esc(named) + '</b>' : '<b class="lg-ph">' + esc(T.pick) + '</b>') + '<small>' + esc(named ? subOf(s) : '') + '</small></span>' + icon('expand') + '</button>' +
        '<button type="button" class="lg-del" data-gift-del aria-label="' + esc(T.del) + '"' + (steps.length < 2 ? ' hidden' : '') + '>' + icon('del') + '</button>' + menu + '</div>';
    }
    function sorted() { return steps.slice().sort(function (a, b) { return a.at - b.at; }); }
    function cardHtml() {
      var list = sorted().filter(function (s) { return s.label; }), cycle = list.length ? list[list.length - 1].at : 0;
      if (!list.length) return '';
      var dots = '';
      if (cycle <= 20) {
        for (var n = 1; n <= cycle; n++) {
          var g = list.filter(function (s) { return s.at === n; })[0];
          dots += g ? '<i class="lg-dot g" title="' + esc(g.label) + '">' + icon(KIND_ICON[g.kind] || 'redeem') + '</i>' : '<i class="lg-dot">' + n + '</i>';
        }
      }
      var say = list.map(function (s) { return '<b>' + esc(fill(T.at, 'n', s.at)) + ', ' + esc(s.label) + '</b>'; }).join(' · ');
      return '<div class="lg-card" data-surface="inverse"><div class="top">' + esc(T.preview) + '</div>' +
        (dots ? '<div class="lg-dots" style="grid-template-columns:repeat(10,1fr)">' + dots + '</div>' : '') +
        '<div class="lg-say">' + esc(T.reads) + ' ' + say + ' · ' + esc(T.again) + '</div></div>';
    }
    /* Ce qui empêche d'enregistrer, dit avant : deux cadeaux au même numéro (le second serait perdu),
       un cadeau de plus de 200 articles (ancienne fiche). */
    function problemOf() {
      var list = steps.filter(function (s) { return s.label; }), by = {}, k;
      for (k = 0; k < list.length; k++) { if (by[list[k].at]) return fill(T.dup, 'n', list[k].at); by[list[k].at] = 1; }
      for (k = 0; k < list.length; k++) if (list[k].names.length > GIFT_MAX || list[k].ids.length > GIFT_MAX) return fill(T.tooMany, 'n', list[k].at);
      return '';
    }
    function problemHtml() { var p = problemOf(); return p ? '<p class="lg-note" role="alert" data-gift-problem>' + icon('info') + '<span>' + esc(p) + '</span></p>' : ''; }
    function paint(focusSel) {
      el.innerHTML = '<div class="lg">' + steps.map(rowHtml).join('') + problemHtml() +
        '<button type="button" class="lg-add" data-gift-add' + (steps.length >= MAX_STEPS ? ' disabled' : '') + '>' + icon('add') + esc(T.add) + '</button>' +
        cardHtml() + '<p class="lg-note">' + icon('info') + '<span>' + esc(T.wait) + '</span></p></div>';
      if (focusSel) { var f = el.querySelector(focusSel); if (f) { f.focus(); try { var v = f.value; f.value = ''; f.value = v; } catch (_) {} } }
      try { if (window.KiwiLens && window.KiwiLens.rescan) window.KiwiLens.rescan(); } catch (_) {}
      try { el.dispatchEvent(new CustomEvent('kiwi:gifts-change', { bubbles: true })); } catch (_) {}
    }
    function rowOf(t) { var r = t.closest('[data-gift-row]'); return r ? Number(r.getAttribute('data-gift-row')) : -1; }
    el.addEventListener('click', function (e) {
      var t = e.target, i = rowOf(t), s = steps[i];
      if (t.closest('[data-gift-add]')) {
        var last = sorted()[steps.length - 1];
        steps.push({ at: (last ? last.at : 0) + 5, kind: 'item', label: '', names: [], ids: [], value: 0, unit: '%' });
        open = steps.length - 1; chip = ''; query = ''; discOpen = false; refused = ''; paint(groups.length ? '[data-gift-q]' : '[data-gift-typed]'); return;
      }
      if (!s) return;
      var pickOf = function (n) { return '[data-gift-row="' + n + '"] [data-gift-pick]'; };   // le focus revient où il était, jamais sur <body>
      if (t.closest('[data-gift-del]')) { steps.splice(i, 1); open = -1; paint(steps.length ? pickOf(Math.min(i, steps.length - 1)) : '[data-gift-add]'); return; }
      if (t.closest('[data-gift-pick]')) { open = open === i ? -1 : i; chip = s.kind === 'category' ? s.cat : ''; query = ''; discOpen = s.kind === 'discount'; discUnit = s.unit || '%'; refused = ''; paint(open === -1 ? pickOf(i) : discOpen ? '[data-gift-dv]' : groups.length ? '[data-gift-q]' : '[data-gift-typed]'); return; }
      var c = t.closest('[data-gift-chip]');
      if (c) { chip = c.getAttribute('data-gift-chip'); refused = ''; paint('[data-gift-chip="' + String(chip).replace(/["\\]/g, '\\$&') + '"]'); return; }
      var cat = t.closest('[data-gift-cat]');
      if (cat) {
        var g = groups.filter(function (x) { return x.id === cat.getAttribute('data-gift-cat'); })[0];
        if (g && g.items.length > GIFT_MAX) { refused = fill(T.tooBig, 'n', g.items.length); paint('[data-gift-refused]'); return; }
        if (g) { steps[i] = Object.assign(s, { kind: 'category', cat: g.id, label: fill(T.anyOf, 'c', g.name), names: g.items.map(function (it) { return it.name; }), ids: g.items.map(function (it) { return it.id; }).filter(Boolean) }); }
        open = -1; refused = ''; paint(pickOf(i)); return;
      }
      var it = t.closest('[data-gift-item]');
      if (it) {
        var parts = it.getAttribute('data-gift-item').split('|'), name = parts.slice(2).join('|');
        steps[i] = Object.assign(s, { kind: 'item', cat: '', label: fill(T.free, 'n', name), names: [name], ids: parts[1] ? [parts[1]] : [] });
        open = -1; refused = ''; paint(pickOf(i)); return;
      }
      if (t.closest('[data-gift-disc]')) { discOpen = true; paint('[data-gift-dv]'); return; }
      var u = t.closest('[data-gift-unit]');
      if (u) { discUnit = u.getAttribute('data-gift-unit'); paint('[data-gift-dv]'); return; }
      if (t.closest('[data-gift-disc-ok]')) {
        var dv = el.querySelector('[data-gift-dv]'), v = Math.max(0, Number(String(dv && dv.value || '').replace(',', '.')) || 0);
        if (!(v > 0)) return;
        if (discUnit === '%') v = Math.min(100, v);
        steps[i] = Object.assign(s, { kind: 'discount', cat: '', value: v, unit: discUnit, names: [], ids: [], label: discUnit === '%' ? '−' + v + ' %' : fill(T.off, 'v', v) });
        open = -1; paint(pickOf(i)); return;
      }
    });
    el.addEventListener('input', function (e) {
      var t = e.target, i = rowOf(t), s = steps[i];
      if (!s) return;
      if (t.matches('[data-gift-at]')) {
        s.at = Math.max(1, Math.min(999, Math.round(Number(t.value)) || 1)); var c = el.querySelector('.lg-card'); if (c) c.outerHTML = cardHtml();
        var pr = el.querySelector('[data-gift-problem]'), html = problemHtml(), add = el.querySelector('[data-gift-add]');
        if (pr) { if (html) pr.outerHTML = html; else pr.remove(); } else if (html && add) add.insertAdjacentHTML('beforebegin', html);
        return;
      }
      if (t.matches('[data-gift-q]')) { query = t.value; paint('[data-gift-q]'); return; }
      if (t.matches('[data-gift-typed]')) { s.kind = 'item'; s.names = []; s.ids = []; s.label = t.value.trim().slice(0, 80); }
    });
    el.addEventListener('change', function (e) { if (e.target.matches('[data-gift-at],[data-gift-typed]')) { var r = rowOf(e.target), k = e.target.matches('[data-gift-at]') ? '[data-gift-at]' : '[data-gift-typed]'; paint(r >= 0 ? '[data-gift-row="' + r + '"] ' + k : ''); } });
    el.addEventListener('keydown', function (e) { if (e.key === 'Escape' && open !== -1) { e.stopPropagation(); var was = open; open = -1; refused = ''; paint('[data-gift-row="' + was + '"] [data-gift-pick]'); } });
    paint();

    return {
      read: function () {
        var seen = {}, out = sorted().filter(function (s) { if (!s.label || seen[s.at]) return false; seen[s.at] = 1; return true; });
        if (!out.length) return { target: 10, reward: '1 offert', steps: [] };
        var last = out[out.length - 1];
        if (out.length === 1) return { target: last.at, reward: last.label, steps: [] };
        return { target: last.at, reward: last.label, steps: out.map(function (s) {
          var row = { at: s.at, kind: s.kind, label: s.label, names: s.names.slice(), ids: s.ids.slice() };   // problem() refuse au-delà de 200 avant l'enregistrement
          if (s.kind === 'discount') { row.value = s.value; row.unit = s.unit; }
          if (s.cat) row.cat = s.cat;
          return row;
        }) };
      },
      problem: problemOf,
      summary: function () { return sorted().filter(function (s) { return s.label; }).map(function (s) { return fill(T.at, 'n', s.at) + ' : ' + s.label; }).join(' · '); },
    };
  }

  /* The loyalty sheet (assets/features.js) asks for the editor with an event on
     its host, so neither file reads the other's globals. */
  document.addEventListener('kiwi:loyalty-gifts', function (e) {
    var d = e.detail;
    if (d && !d.api && e.target && e.target.nodeType === 1) d.api = mount(e.target, d.visit, d.lang, d.groups);
  });
})();
