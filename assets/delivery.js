/* ═══════════════════════════════════════════════════════════════════════════
 * Kiwi · assets/delivery.js · window.KiwiDelivery
 * ---------------------------------------------------------------------------
 * LA LIVRAISON D'UN RESTAURANT : les plateformes (Glovo, Kooul, Yassir, ou une
 * autre) et la livraison maison. Spec : docs/specs/2026-11-24-plateformes-de-livraison.md
 *
 * Une plateforme prend une commission, donc le restaurant y affiche d'autres
 * prix. Le caissier lit la commande sur la tablette de la plateforme et la
 * saisit dans Kiwi au prix de CETTE plateforme ; Kiwi l'envoie en cuisine, la
 * compte comme réglée par la plateforme et la range sous son nom (« Glovo :
 * 4 000 MAD ») dans le rapport Z et au tableau de bord. La livraison maison
 * garde les prix de la salle et ajoute des frais fixes.
 *
 * ── OÙ VIVENT CES PRIX, ET POURQUOI PAS SUR L'ARTICLE ──────────────────────
 * Même raison que le coût de revient (assets/cost.js) : GET /api/menu sans
 * ?mine=1 est PUBLIC, c'est ce que lit Order Pro, et sanitizeMenu est une liste
 * blanche fermée. Les prix des plateformes vivent donc dans leur document,
 * `delivery`, par établissement. Order Pro ne les voit jamais : il lit la carte
 * du restaurant et ses prix de salle, rien d'autre
 * (tools/delivery-platforms-test.mjs le tient).
 *
 * La commission et les frais par commande ne sont PAS ici : ils vont dans le
 * document `charges` (commissions.channels / commissions.fees), que le serveur
 * expurge pour la caisse appairée. Le calcul net (assets/charges-engine.js) les
 * lit vente par vente, par canal.
 *
 * ── LE CANAL ─────────────────────────────────────────────────────────────────
 * L'identifiant d'une option EST le canal de la vente : `glovo`, `kooul`,
 * `yassir`, `livraison` (la maison), ou `pf` + lettres pour une autre
 * plateforme. Lettres seulement : functions/api/sale.js ne garde que [a-z] sur
 * 24 caractères.
 *
 * Rien n'apparaît tant que le patron n'a pas allumé UNE option. Éteindre la
 * dernière fait tout disparaître : caisse, carte, rapport Z, tableau de bord.
 * ═══════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  if (typeof window === 'undefined') return;

  const HOUSE = 'livraison';
  const PRESETS = {
    glovo:  { name: 'Glovo',  color: '#FFC244', logo: 'assets/brands/delivery/glovo.png' },
    kooul:  { name: 'Kooul',  color: '#FC3C53', logo: 'assets/brands/delivery/kooul.png' },
    yassir: { name: 'Yassir', color: '#6316DB', logo: 'assets/brands/delivery/yassir.png' },
  };
  /* Les couleurs qu'une « autre plateforme » peut prendre : franches, lisibles
   * sous une lettre blanche, et aucune n'est le vert de Kiwi. */
  const COLORS = ['#E4572E', '#2B7BD6', '#8E44AD', '#D81B60', '#00897B', '#6D4C41'];
  const ICON_DOWN = '<svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="M480-344 240-584l56-56 184 184 184-184 56 56-240 240Z"/></svg>';   /* keyboard_arrow_down */
  const ICON_PHOTO = '<svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="M480-480ZM200-120q-33 0-56.5-23.5T120-200v-560q0-33 23.5-56.5T200-840h320v80H200v560h560v-320h80v320q0 33-23.5 56.5T760-120H200Zm40-160h480L570-480 450-320l-90-120-120 160Zm440-320v-80h-80v-80h80v-80h80v80h80v80h-80v80h-80Z"/></svg>';
  const ICON_MOTO = '<svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true"><path d="M200-160q-66 0-113-47T40-320q0-66 47-113t113-47q51 0 92 29t59 77h75l-60-178h-84q-17 0-28.5-11.5T242-592q0-17 11.5-28.5T282-632h84q26 0 46 14t28 38l66 196 132-130-30-80h-50q-17 0-28.5-11.5T518-634q0-17 11.5-28.5T558-674h52q25 0 45.5 14t28.5 38l38 104h38q66 0 113 47t47 113q0 66-47 113t-113 47q-66 0-113-47t-47-113q0-27 8-51.5t24-44.5l-10-25-122 122q-11 11-25.5 17t-30.5 6h-77q-18 48-59 77t-92 29Zm0-80q38 0 63-25.5t25-54.5h-88q-17 0-28.5-11.5T160-360q0-17 11.5-28.5T200-400h88q0-29-25-54.5T200-480q-33 0-56.5 23.5T120-400q0 33 23.5 56.5T200-320Zm560 0q33 0 56.5-23.5T840-400q0-33-23.5-56.5T760-480q-33 0-56.5 23.5T680-400q0 33 23.5 56.5T760-320Z"/></svg>';

  const num = (v) => {
    if (v == null || (typeof v === 'string' && !v.trim())) return null;
    const n = +String(v).replace(',', '.');
    return Number.isFinite(n) && n >= 0 && n <= 1000000 ? Math.round(n * 100) / 100 : null;
  };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const lang = () => {
    try { const l = (window.KiwiI18n && window.KiwiI18n.getLang && window.KiwiI18n.getLang()) || localStorage.getItem('kiwiLang') || 'fr'; return /^(en|ar)$/.test(l) ? l : 'fr'; } catch (_) { return 'fr'; }
  };
  const tr = (o) => (o == null ? '' : (o[lang()] != null ? o[lang()] : o.fr));
  const stamp = (x) => (x && Number.isFinite(+x.at) ? +x.at : 0);
  const newer = (a, b) => (!a ? b : !b ? a : (stamp(a) >= stamp(b) ? a : b));
  const isId = (id) => typeof id === 'string' && /^[a-z]{2,24}$/.test(id);

  function blank() { return { v: 1, platforms: {}, house: { on: false, fee: null, at: 0 }, prices: {}, choices: {}, brands: null, updatedAt: 0 }; }

  /* Deux appareils qui règlent en même temps : chaque plateforme, chaque prix
   * d'article et chaque prix de supplément garde sa saisie la plus récente. */
  function mergeMap(a, b) {
    const out = {};
    new Set(Object.keys(a || {}).concat(Object.keys(b || {}))).forEach((k) => {
      const w = newer((a || {})[k], (b || {})[k]);
      if (w) out[k] = w;
    });
    return out;
  }
  function merge(mine, theirs) {
    const a = mine || blank(), b = theirs || blank();
    return {
      v: 1,
      platforms: mergeMap(a.platforms, b.platforms),
      house: newer(a.house, b.house) || blank().house,
      prices: mergeMap(a.prices, b.prices),
      choices: mergeMap(a.choices, b.choices),
      brands: newer(a.brands, b.brands) || null,
      updatedAt: Math.max(+a.updatedAt || 0, +b.updatedAt || 0),
    };
  }

  const store = window.KiwiStore && window.KiwiStore.define
    ? window.KiwiStore.define('delivery', {
        cloud: 'delivery', blank,
        isEmpty: (d) => !d || (!Object.keys(d.platforms || {}).length && !(d.house && d.house.at) && !(d.brands && d.brands.at) && !Object.keys(d.prices || {}).length),
        merge: (mine, theirs) => merge(mine, theirs),
      })
    : null;
  /* Hors de la caisse et du tableau de bord (un test, une page sans
   * venue-store.js) : un document en mémoire, pour que l'API réponde pareil. */
  let memo = blank();
  const doc = () => {
    const d = store ? store.get() : memo;
    return d && typeof d === 'object' ? Object.assign(blank(), d) : blank();
  };
  /* La même réponse pour toute une peinture. Une caisse sur Glovo demande le prix de chaque
     supplément de chaque plat : chaque demande relisait et redécodait le document entier, des
     milliers de fois par toucher, et l'iPad de Jon's Burgers restait figé à l'ouverture de Glovo
     et à chaque catégorie (28 déc. 2026). Lue une fois, gardée jusqu'à la fin de la tâche en
     cours, oubliée à la moindre écriture. Pour LIRE seulement : qui modifie passe par doc(). */
  let seen = null;
  const look = () => {
    if (!seen) { seen = doc(); Promise.resolve().then(() => { seen = null; }); }
    return seen;
  };
  const save = (d) => { seen = null; d.updatedAt = Date.now(); if (store) store.set(d); else memo = d; notify(); return d; };

  const subs = new Set();
  function notify() { seen = null; subs.forEach((fn) => { try { fn(); } catch (_) {} }); }
  if (store) store.subscribe(() => notify());

  /* ── les options allumées ── */
  function platformOf(id, d) {
    const all = (d || look()).platforms;
    /* Un id de plateforme, jamais une clé héritée (« constructor ») : la liste des filtres de ventes s'en sert. */
    if (!isId(id) || !all || !Object.prototype.hasOwnProperty.call(all, id)) return null;
    const p = all[id];
    if (!p || p.deleted) return null;
    const pre = PRESETS[id];
    return {
      id, kind: 'platform', on: !!p.on, preset: !!pre,
      name: pre ? pre.name : String(p.name || '').slice(0, 30) || 'Plateforme',
      color: pre ? pre.color : (COLORS.indexOf(p.color) >= 0 ? p.color : COLORS[0]),
      logo: pre ? pre.logo : '',
    };
  }
  function house(d) {
    const h = (d || look()).house || {};
    return { id: HOUSE, kind: 'house', on: !!h.on, name: tr({ fr: 'Livraison maison', en: 'In-house delivery', ar: 'توصيل المطعم' }), fee: num(h.fee) || 0, color: '', logo: '' };
  }
  /* Ordre stable : les trois de série d'abord, puis les autres par nom. */
  function platforms(d) {
    d = d || look();
    const ids = Object.keys(d.platforms || {}).filter(isId);
    const pre = Object.keys(PRESETS).filter((k) => ids.indexOf(k) >= 0);
    const rest = ids.filter((k) => !PRESETS[k]).sort((x, y) => String((d.platforms[x] || {}).name).localeCompare(String((d.platforms[y] || {}).name)));
    return pre.concat(rest).map((id) => platformOf(id, d)).filter(Boolean);
  }
  function options() {
    const d = look();
    const out = platforms(d).filter((p) => p.on);
    const h = house(d);
    if (h.on) out.push(h);
    return out;
  }
  const enabled = () => options().length > 0;
  function option(id) {
    if (id === HOUSE) { const h = house(); return h.on ? h : null; }
    const p = platformOf(id);
    return p && p.on ? p : null;
  }
  /* ── LES MARQUES (Jon's Burgers, 1 janv. 2027) ──
   * Une cuisine qui vend sur Glovo sous plusieurs noms : la caisse demande la marque après la plateforme, et elle sort
   * sur le bon de cuisine. Une liste datée, { at, list } ; aucune : rien n'est demandé. Jon's Burgers a donné ses quatre
   * noms par écrit : ils valent tant que le patron n'a pas enregistré sa propre liste.
   * Chaque marque a SA carte : `cats`, les sections du menu qui sont à elle. Une section que personne n'a prise (boissons,
   * jus, entrées) se vend sous toutes : rien ne disparaît en silence. Sans `cats`, la marque montre toute la carte. */
  const BRANDS_OF = { 'jon-s-burgers-blue-tacos': [{ name: 'Jon’s Burgers', cats: ['cat_20'] }, { name: 'Blue Tacos', cats: ['cat_1'] }, { name: 'Roi de Frite', cats: ['cat_398'] }, { name: 'Smashlab', cats: ['cat_369'] }] };
  const brandName = (v) => String(v == null ? '' : v).replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 24);
  const PIC = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]{40,20000}$/;
  /* { name, pic, ink } : pic, le logo pour les écrans ; ink, le même en points noirs pour le ticket (voir brandMark). */
  function brandBook(d) {
    const b = (d || look()).brands;
    let list = b && b.at && Array.isArray(b.list) ? b.list : null;
    if (!list) { try { list = BRANDS_OF[localStorage.getItem('kiwiLiveMerchant')]; } catch (_) {} }
    const once = new Set();
    return (list || []).map((x) => {
      const o = x && typeof x === 'object' ? x : { name: x }, k = o.ink, out = { name: brandName(o.name) };
      if (PIC.test(o.pic || '')) out.pic = o.pic;
      if (k && k.w > 0 && k.w <= 264 && /^[A-Za-z0-9+/=]{4,8000}$/.test(k.d || '')) out.ink = { w: Math.round(k.w), d: k.d };
      const own = (Array.isArray(o.cats) ? o.cats : []).filter((c) => typeof c === 'string' && c && c.length <= 60).slice(0, 80); if (own.length) out.cats = own;
      return out;
    }).filter((o) => { const k = o.name.toLowerCase(); return k && !once.has(k) && once.add(k); }).slice(0, 12);
  }
  const brands = (d) => brandBook(d).map((o) => o.name);
  let shelf = null, shelfKey = '';   /* le tableau des commandes la demande à chaque carte : relue quand elle change */
  const brandShelf = () => { const b = look().brands, k = ((b && b.at) || 0) + '|' + ((b && b.list && b.list.length) || 0); if (!shelf || k !== shelfKey) { shelf = brandBook(); shelfKey = k; } return shelf; };
  const brandOf = (n) => { const k = brandName(n).toLowerCase(); return (k && brandShelf().find((o) => o.name.toLowerCase() === k)) || {}; };
  /* Ce que le ticket de cuisine imprime au-dessus du nom : { w, d }, ou rien. */
  const brandInk = (n) => brandOf(n).ink || null;
  /* La carte d'une marque : une question par section, posée une fois pour toute la peinture. */
  function brandMenu(n) {
    const own = brandOf(n).cats; if (!own) return null;
    const mine = new Set(own), taken = new Set(brandShelf().flatMap((o) => o.cats || []));
    return (cat) => mine.has(String(cat)) || !taken.has(String(cat));
  }
  function brandLogoHTML(n, px, letter) {
    const o = typeof n === 'string' ? brandOf(n) : n, name = typeof n === 'string' ? n : n.name, st = `width:${px}px;height:${px}px;border-radius:${Math.round(px * 0.26)}px`;
    return o.pic ? `<img class="kdl-tile" src="${o.pic}" width="${px}" height="${px}" style="${st}" alt="">`
      : letter ? `<span class="kdl-tile kdl-mono" style="${st};font-size:${Math.round(px * 0.44)}px">${esc(name.charAt(0).toUpperCase())}</span>` : '';
  }
  /* L'image choisie devient deux choses, une fois pour toutes : un carré de 128 points pour les écrans, et des bandes
   * ESC * 33 (celles du logo des reçus) que l'imprimante reçoit telles quelles. Les marges vides partent ; un logo
   * blanc sur fond transparent se pose sur du noir à l'écran et s'imprime en noir ; un fond sombre s'imprime inversé. */
  async function brandMark(file) {
    const img = new Image(), url = URL.createObjectURL(file);
    try { img.src = url; await img.decode(); } finally { URL.revokeObjectURL(url); }
    const W0 = img.naturalWidth || 512, H0 = img.naturalHeight || 512, k = Math.min(1, 640 / Math.max(W0, H0));
    const sheet = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; return [c, g]; };
    const [c0, g0] = sheet(W0 * k, H0 * k), W = c0.width, H = c0.height;
    g0.drawImage(img, 0, 0, W, H);
    const px = g0.getImageData(0, 0, W, H).data, bg = [px[0], px[1], px[2], px[3]];
    let x0 = W, y0 = H, x1 = -1, y1 = -1, light = 0, full = 0;
    for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i += 4) {
      const same = bg[3] < 20 ? px[i + 3] < 20 : Math.abs(px[i] - bg[0]) + Math.abs(px[i + 1] - bg[1]) + Math.abs(px[i + 2] - bg[2]) + Math.abs(px[i + 3] - bg[3]) < 36;
      if (px[i + 3] > 127) { full++; light += 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]; }
      if (!same) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
    if (!full || x1 < x0) throw new Error('empty');
    const w = x1 - x0 + 1, h = y1 - y0 + 1, clear = bg[3] < 128, pale = clear && light / full > 200;
    const back = pale ? '#0A0F0D' : clear ? '#fff' : `rgb(${bg[0]},${bg[1]},${bg[2]})`;
    /* L'écran : tout le logo, un peu d'air autour, sur sa propre couleur de fond. */
    const [c1, g1] = sheet(128, 128), a = (clear || w / h > 1.1 || h / w > 1.1 || w < W * 0.98 ? 104 : 128) / Math.max(w, h);
    g1.fillStyle = back; g1.fillRect(0, 0, 128, 128); g1.drawImage(c0, x0, y0, w, h, 64 - w * a / 2, 64 - h * a / 2, w * a, h * a);
    let pic = c1.toDataURL('image/webp', 0.9);
    if (!/^data:image\/webp/.test(pic) || pic.length > 20000) { pic = c1.toDataURL('image/png'); for (let v = 0.9; pic.length > 20000 && v > 0.3; v -= 0.15) pic = c1.toDataURL('image/jpeg', v); }
    /* Le papier : 264 × 144 points au plus (33 × 18 mm). */
    const s = Math.min(264 / w, 144 / h), iw = Math.max(1, Math.round(w * s)), ih = Math.max(1, Math.round(h * s)), rows = Math.ceil(ih / 24) * 24, [, g2] = sheet(iw, ih);
    g2.fillStyle = back; g2.fillRect(0, 0, iw, ih); g2.drawImage(c0, x0, y0, w, h, 0, 0, iw, ih);
    const p2 = g2.getImageData(0, 0, iw, ih).data, lum = new Float32Array(iw * ih);
    let sum = 0;
    for (let i = 0; i < lum.length; i++) { lum[i] = 0.299 * p2[i * 4] + 0.587 * p2[i * 4 + 1] + 0.114 * p2[i * 4 + 2]; sum += lum[i]; }
    if (sum / lum.length < 110) for (let i = 0; i < lum.length; i++) lum[i] = 255 - lum[i];
    const order = Float32Array.from(lum).sort(), lo = order[Math.floor(order.length * 0.02)], hi = order[Math.floor(order.length * 0.98)], span = Math.max(1, hi - lo), out = new Uint8Array(iw * rows / 8);
    for (let y = 0; y < ih; y++) for (let x = 0; x < iw; x++) {
      const i = y * iw + x, v = hi - lo < 1 ? lum[i] : (lum[i] < lo ? 0 : lum[i] > hi ? 255 : lum[i]), n = hi - lo < 1 ? v : (v === 0 || v === 255 ? v : Math.max(0, Math.min(255, ((v - lo) / span * 255 - 64) * 2))), black = n < 128, e = n - (black ? 0 : 255);
      if (black) out[Math.floor(y / 24) * iw * 3 + x * 3 + ((y % 24) >> 3)] |= 0x80 >> (y & 7);
      if (x + 1 < iw) lum[i + 1] += e * span / 255 * 7 / 16;
      if (y + 1 < ih) { if (x) lum[i + iw - 1] += e * span / 255 * 3 / 16; lum[i + iw] += e * span / 255 * 5 / 16; if (x + 1 < iw) lum[i + iw + 1] += e * span / 255 / 16; }
    }
    let bin = ''; for (let i = 0; i < out.length; i++) bin += String.fromCharCode(out[i]);
    return { pic, ink: { w: iw, d: btoa(bin) } };
  }
  /* Le nom d'un canal de vente, même éteint (une vente d'hier reste « Glovo »). */
  function labelOf(ch) {
    const id = String(ch || '').toLowerCase();
    if (id === HOUSE) return house().name;
    if (PRESETS[id]) return PRESETS[id].name;
    const p = platformOf(id);
    return p ? p.name : '';
  }
  /* Un canal de livraison : une des trois de série, la maison, ou une
   * plateforme que ce restaurant a déclarée (même éteinte depuis). */
  const isChannel = (ch) => { const id = String(ch || '').toLowerCase(); return id === HOUSE || !!PRESETS[id] || !!platformOf(id); };

  /* ── les prix ── */
  function priceOf(itemId, pid) {
    const e = look().prices[String(itemId)];
    return e && e.by ? num(e.by[pid]) : null;
  }
  /* Cette plateforme vend-elle au moins un plat ? Allumée sans aucun prix, la caisse n'y vend rien. */
  const priced = (pid) => Object.values(look().prices || {}).some((e) => !!e && !!e.by && num(e.by[pid]) != null);
  function choicePriceOf(choiceId, pid) {
    const e = look().choices[String(choiceId)];
    return e && e.by ? num(e.by[pid]) : null;
  }
  /* Le supplément d'un choix de formule (« Prépare ton plat › Sauce › Crema
   * +15 ») : rangé avec les suppléments des options, sous une clé qui nomme la
   * formule, l'étape et le plat choisi. */
  const slotKey = (formulaId, slotId, itemId) => 'f:' + formulaId + ':' + slotId + ':' + itemId;
  const formulaExtraOf = (formulaId, slotId, itemId, pid) => choicePriceOf(slotKey(formulaId, slotId, itemId), pid);
  function setItemPrices(itemId, by) {
    if (!itemId) return;
    const d = doc(), clean = {};
    Object.keys(by || {}).forEach((k) => { const n = num(by[k]); if (isId(k) && n != null) clean[k] = n; });
    d.prices = Object.assign({}, d.prices);
    d.prices[String(itemId)] = { by: clean, at: Date.now() };
    save(d);
  }
  function setChoicePrices(map) {
    const d = doc(), now = Date.now();
    d.choices = Object.assign({}, d.choices);
    Object.keys(map || {}).forEach((cid) => {
      const clean = {};
      Object.keys(map[cid] || {}).forEach((k) => { const n = num(map[cid][k]); if (isId(k) && n != null) clean[k] = n; });
      d.choices[String(cid)] = { by: clean, at: now };
    });
    save(d);
  }
  /* « +25 % sur toute la carte, arrondi au dirham » : ne remplit que les cases
   * vides, sauf si `overwrite`. Un prix déjà réglé à la main n'est pas écrasé. */
  function bulkFill(pid, pct, items, overwrite) {
    const p = +pct;
    if (!isId(pid) || !Number.isFinite(p) || p < -90 || p > 300) return 0;
    const d = doc(), now = Date.now();
    d.prices = Object.assign({}, d.prices);
    let n = 0;
    (items || []).forEach((it) => {
      const base = num(it && it.price);
      if (!it || !it.id || base == null || it.archived) return;
      const cur = d.prices[String(it.id)] || { by: {} };
      if (!overwrite && num(cur.by && cur.by[pid]) != null) return;
      const by = Object.assign({}, cur.by);
      by[pid] = Math.round(base * (1 + p / 100));
      d.prices[String(it.id)] = { by, at: now };
      n++;
    });
    if (n) save(d);
    return n;
  }

  /* ── les badges : logo, nom, numéro ── */
  function logoHTML(id, px) {
    const s = Math.max(14, +px || 22), r = Math.round(s * 0.24);
    const o = id === HOUSE ? house() : (platformOf(id) || (PRESETS[id] ? Object.assign({ id }, PRESETS[id]) : null));
    if (id === HOUSE) return `<span class="kdl-tile kdl-house" style="width:${s}px;height:${s}px;border-radius:${r}px">${ICON_MOTO}</span>`;
    if (o && o.logo) return `<img class="kdl-tile" src="${esc(o.logo)}" width="${s}" height="${s}" style="border-radius:${r}px" alt="">`;
    const name = (o && o.name) || '?';
    return `<span class="kdl-tile kdl-letter" style="width:${s}px;height:${s}px;border-radius:${r}px;background:${esc((o && o.color) || COLORS[0])};font-size:${Math.round(s * 0.55)}px">${esc(name.charAt(0).toUpperCase())}</span>`;
  }
  function badgeHTML(id, ref, px, brand) {
    const name = labelOf(id) || id, mark = brand ? brandLogoHTML(brand, px || 20) : '';
    return `<span class="kdl-badge">${logoHTML(id, px || 20)}<b>${esc(name)}${brand ? (mark ? `</b>${mark}<b>` : ' · ') + esc(brand) : ''}</b>${ref ? `<span class="kdl-ref">${esc(ref)}</span>` : ''}</span>`;
  }
  /* Les styles des badges, une fois par page. Ils ne lisent que des jetons
   * partagés (encre, ligne, surface) : le logo porte sa propre couleur, le
   * reste suit le thème, classique ou 2027, clair ou sombre. */
  function ensureCSS() {
    if (document.getElementById('kdl-css')) return;
    const s = document.createElement('style');
    s.id = 'kdl-css';
    s.textContent = '.kdl-tile{display:inline-grid;place-items:center;flex:none;object-fit:cover;vertical-align:middle}'
      + '.kdl-house{background:var(--k-surface-3,var(--line,#E4E0D6));color:var(--k-ink-1,var(--ink,#0A0F0D))}.kdl-house svg{width:70%;height:70%}'
      + '.kdl-mono{background:var(--k-surface-3,var(--n-100,rgba(10,15,13,.06)));color:inherit;font-weight:600;line-height:1}'
      + '.kdl-letter{color:#fff;font-weight:600;line-height:1}'
      + '.kdl-badge{display:inline-flex;align-items:center;gap:6px;padding:3px 9px 3px 3px;border:1px solid var(--k-line,var(--line,rgba(0,0,0,.12)));border-radius:999px;background:var(--k-surface-1,var(--surface,transparent));color:inherit;font-size:13px;line-height:1.2;white-space:nowrap;vertical-align:middle}'
      + '.kdl-badge b{font-weight:600}.kdl-ref{font-family:"JetBrains Mono",ui-monospace,monospace;font-size:12px;opacity:.75}';
    (document.head || document.documentElement).appendChild(s);
  }
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ensureCSS, { once: true }); else ensureCSS();
  }

  /* ── la commission (document `charges`, tableau de bord seulement) ── */
  function chargesDoc() {
    try { return window.KiwiCharges && window.KiwiCharges.doc ? window.KiwiCharges.doc() : null; } catch (_) { return null; }
  }
  function commissionOf(id) {
    const c = chargesDoc();
    const com = c && c.commissions;
    return { rate: com && com.channels && com.channels[id] != null ? +com.channels[id] : null, fee: com && com.fees && com.fees[id] != null ? +com.fees[id] : null };
  }
  function setCommissions(map) {
    const C = window.KiwiCharges, E = window.KiwiChargesEngine;
    if (!C || !C.store || !E || !E.normalize) return false;
    const cur = E.normalize(C.doc());
    const com = { methods: Object.assign({}, cur.commissions.methods), channels: Object.assign({}, cur.commissions.channels), fees: Object.assign({}, cur.commissions.fees) };
    Object.keys(map || {}).forEach((id) => {
      const r = map[id].rate, f = map[id].fee;
      if (r == null) delete com.channels[id]; else com.channels[id] = r;
      if (f == null) delete com.fees[id]; else com.fees[id] = f;
    });
    C.store.set(E.normalize(Object.assign({}, cur, { commissions: com, updatedAt: Date.now() })));
    return true;
  }

  /* ── Le versement et les espèces d'une plateforme (27 nov. 2026) ──────────
   * Glovo verse l'argent le 1er et le 15 : ces jours disent quand l'argent
   * d'une commande payée par la plateforme arrive, au versement qui suit son
   * jour de caisse. Chaque réglage des jours est daté (payH) : une vente garde
   * la règle de son jour, changer les jours ne déplace pas le passé, et une
   * vente d'avant le premier réglage n'attend rien. La même règle est au
   * serveur (functions/api/_reports-money.js › payoutDay). « Espèces » : le livreur peut aussi payer en liquide ;
   * la caisse demande alors comment la commande est réglée, et le liquide
   * entre au tiroir. Le chiffre d'affaires, lui, est toujours celui du jour de
   * la vente (Browse, 28 déc. 2026 : 9 550 MAD vendus, 4 336 affichés). */
  const SP = {
    pay: { fr: 'Jours de versement', en: 'Payout days', ar: 'أيام التحويل' },
    payP: { fr: 'Les jours du mois où {n} vous verse l\'argent, par exemple 1, 15. Une vente compte au chiffre d\'affaires le jour où elle est faite ; ces dates disent quand l\'argent arrive.', en: 'The days of the month {n} pays you, for example 1, 15. A sale counts in revenue on the day it is made; these dates tell when the money arrives.', ar: 'أيام الشهر التي تحوّل فيها {n} المال، مثلًا 1، 15. تُحسب كل عملية بيع في رقم المعاملات يوم حدوثها؛ هذه التواريخ تبيّن متى يصل المال.' },
    cash: { fr: 'Le livreur paie aussi en espèces', en: 'The rider also pays cash', ar: 'السائق يدفع نقدًا أيضًا' },
    cashP: { fr: 'La caisse demande alors « Payée par {n} » ou « Espèces ». En espèces, l\'argent entre au tiroir.', en: 'The till then asks « Paid by {n} » or « Cash ». In cash, the money goes in the drawer.', ar: 'يسأل الصندوق عندها « دفعت {n} » أو « نقدًا ». نقدًا، يدخل المال الدرج.' },
    errPay: { fr: 'Un jour de versement va de 1 à 31.', en: 'A payout day is between 1 and 31.', ar: 'يوم التحويل بين 1 و31.' },
    due: { fr: 'À recevoir', en: 'To receive', ar: 'للاستلام' },
    on: { fr: 'versement le {d}', en: 'payout on {d}', ar: 'التحويل يوم {d}' },
    from: { fr: 'dont', en: 'incl.', ar: 'منها' },
    partly: { fr: '{v} pas encore versés', en: '{v} not paid out yet', ar: '{v} لم تُحوَّل بعد' },
  };
  const payParse = (raw) => {
    const out = [];
    String(raw || '').split(/[^0-9]+/).forEach((t) => { const n = +t; if (t && n >= 1 && n <= 31 && out.indexOf(n) < 0) out.push(n); });
    return out.sort((a, b) => a - b).slice(0, 6);
  };
  const payBad = (raw) => String(raw || '').split(/[^0-9]+/).some((t) => t && (+t < 1 || +t > 31));
  const payHist = (id, d) => { const p = ((d || look()).platforms || {})[id]; return p && Array.isArray(p.payH) ? p.payH : []; };
  /* Les jours en vigueur aujourd'hui (le réglage), ou à l'heure d'une vente. */
  function payDays(id, ts) {
    let r = null;
    payHist(id).forEach((x) => { if (x && (ts == null || +x.at <= ts)) r = x; });
    return r && Array.isArray(r.days) ? r.days.slice() : [];
  }
  const dayCut = () => { try { const h = window.KiwiDayReport && window.KiwiDayReport.cutoff && window.KiwiDayReport.cutoff(); return typeof h === 'number' && h >= 0 && h <= 12 ? h : 5; } catch (_) { return 5; } };
  /* Le premier jour de versement STRICTEMENT après le jour de caisse de la
   * vente (bascule à 5 h, comme le Z). Un 31 tombe le dernier jour d'un mois
   * court. L'heure rendue est 1 h après la bascule : dans la journée du
   * versement, quel que soit l'écran qui la découpe. null : pas de règle. */
  function payoutOf(id, ts) {
    ts = +ts;
    if (!isId(String(id || '')) || id === HOUSE || !(ts > 0)) return null;
    const days = payDays(id, ts);
    if (!days.length) return null;
    const cut = dayCut(), s = new Date(ts - cut * 3600000), y = s.getFullYear(), m = s.getMonth();
    const inMonth = (mm) => days.map((x) => Math.min(x, new Date(y, mm + 1, 0).getDate()));
    const here = inMonth(m).filter((x) => x > s.getDate());
    return (here.length ? new Date(y, m, Math.min.apply(null, here), cut + 1) : new Date(y, m + 1, Math.min.apply(null, inMonth(m + 1)), cut + 1)).getTime();
  }
  function cashOn(id) { const p = platformOf(id); return !!(p && p.on && look().platforms[id].cash); }
  const fmtDay = (ms) => { const d = new Date(ms); return ('0' + d.getDate()).slice(-2) + '/' + ('0' + (d.getMonth() + 1)).slice(-2); };

  /* ── Le rapport Z : chaque livraison à part ─────────────────────────────
   * Le Z dit d'où vient chaque dirham, puis comment il est payé. Les chiffres
   * sont ceux de la vente, sans commission : le Z dit le chiffre, la page
   * Marges dit le net. zOf() lit les lignes du rapport (day-report.js) et se
   * range dans le rapport ; zView() en fait des lignes pour chaque écran. */
  const FEE_RX = /^(Frais de livraison|Delivery fee|رسوم التوصيل)/i;
  const zChannel = (ch) => { const id = String(ch || '').toLowerCase(); return id === HOUSE || !!PRESETS[id] || /^pf[a-z]{1,22}$/.test(id); };
  function zOf(rows) {
    const by = {}, order = [];
    (rows || []).forEach((s) => {
      if (!s || s.voided || s.kind === 'refund' || !(+s.amount > 0) || !zChannel(s.channel)) return;
      const id = String(s.channel).toLowerCase();
      if (!by[id]) { by[id] = { id, n: 0, c: 0, m: {}, fee: 0, ts: +s.ts || 0 }; order.push(id); }
      const B = by[id], c = Math.round(+s.amount * 100);
      B.n++; B.c += c;
      const parts = Array.isArray(s.parts) && s.parts.length ? s.parts : [{ method: s.method, amountCents: c }];
      parts.forEach((p) => { const k = String((p && p.method) || 'cash').toLowerCase(); B.m[k] = (B.m[k] || 0) + Math.round(+(p && p.amountCents) || 0); });
      (s.lines || []).forEach((l) => { if (l && FEE_RX.test(String(l.name || ''))) B.fee += Math.round(+l.total * 100); });
    });
    if (!order.length) return null;
    const out = { n: 0, total: 0, cash: 0, blocks: [] };
    order.sort((a, b) => (a === HOUSE) - (b === HOUSE) || by[b].c - by[a].c).forEach((id) => {
      const B = by[id], methods = {};
      Object.keys(B.m).forEach((k) => { if (B.m[k]) methods[k] = B.m[k] / 100; });
      out.n += B.n; out.total += B.c; out.cash += B.m.cash || 0;
      out.blocks.push({ id, n: B.n, total: B.c / 100, methods, fees: B.fee / 100, payout: payoutOf(id, B.ts) || 0 });
    });
    out.total /= 100; out.cash /= 100;
    return out;
  }
  const ZT = {
    sales: { fr: 'Ventes', en: 'Sales', ar: 'المبيعات' },
    pays: { fr: 'Paiements', en: 'Payments', ar: 'الأداءات' },
    own: { fr: 'Au restaurant', en: 'At the restaurant', ar: 'في المطعم' },
    online: { fr: 'en ligne (carte)', en: 'online (card)', ar: 'عبر الإنترنت (بطاقة)' },
    onlineAt: { fr: 'En ligne · {n}', en: 'Online · {n}', ar: 'عبر الإنترنت · {n}' },
    payout: { fr: 'versement le {d}', en: 'payout on {d}', ar: 'التحويل يوم {d}' },
    fees: { fr: 'dont frais de livraison', en: 'incl. delivery fees', ar: 'منها رسوم التوصيل' },
    refunds: { fr: 'Remboursements ({n})', en: 'Refunds ({n})', ar: 'المبالغ المستردة ({n})' },
    total: { fr: 'Total des ventes', en: 'Total sales', ar: 'مجموع المبيعات' },
    paid: { fr: 'Total des paiements', en: 'Total payments', ar: 'مجموع الأداءات' },
    due: { fr: 'dont à recevoir', en: 'incl. still owed', ar: 'منها غير مستلم بعد' },
  };
  const ZM = {
    cash: { fr: 'Espèces', en: 'Cash', ar: 'نقدًا' }, card: { fr: 'Carte', en: 'Card', ar: 'بطاقة' }, tap: { fr: 'Kiwi Tap', en: 'Kiwi Tap', ar: 'Kiwi Tap' }, qr: { fr: 'QR', en: 'QR', ar: 'QR' },
    link: { fr: 'Lien', en: 'Link', ar: 'رابط' }, wallet: { fr: 'Virement', en: 'Transfer', ar: 'تحويل' }, transfer: { fr: 'Virement', en: 'Transfer', ar: 'تحويل' }, cheque: { fr: 'Chèque', en: 'Cheque', ar: 'شيك' },
    credit: { fr: 'Crédit', en: 'On account', ar: 'دين' }, compte: { fr: 'En compte', en: 'On account', ar: 'على الحساب' }, acompte: { fr: 'Acompte', en: 'Deposit', ar: 'عربون' }, delivery: { fr: 'Livraison à encaisser', en: 'Delivery to collect', ar: 'توصيل للتحصيل' },
  };
  const zName = (id) => labelOf(id) || (PRESETS[id] ? PRESETS[id].name : id === HOUSE ? house().name : /^pf[a-z]+$/.test(id) ? id.charAt(2).toUpperCase() + id.slice(3) : id);
  /* Le Z d'un restaurant qui livre (Browse, 28 déc. 2026 : « espèces 5 000 dont
   * 380 Glovo, ça ne veut rien dire »). Deux questions, dans l'ordre :
   *   Ventes     d'où vient le chiffre : le restaurant, puis chaque livraison,
   *              avec ce qui est payé en ligne et ce qui est en espèces ;
   *   Paiements  sous quelle forme : TOUTES les espèces, la carte, puis ce que
   *              la plateforme garde jusqu'au versement. Même total des deux côtés.
   * drawer(ventes en espèces du tiroir) partage la ligne du tiroir de la même
   * façon, et ne dit rien quand ce tiroir n'est pas toute la journée.
   * lg : 'fr' pour le ticket imprimé (toujours en français), sinon la langue de
   * l'écran. labels : les noms des moyens de paiement de l'écran appelant. */
  function zView(r, lg, labels) {
    const D = r && r.deliveries;
    if (!D || !Array.isArray(D.blocks) || !D.blocks.length) return null;
    const L = (o, v) => { let s = o[lg || lang()] != null ? o[lg || lang()] : o.fr; Object.keys(v || {}).forEach((k) => { s = s.replace('{' + k + '}', v[k]); }); return s; };
    const C = (n) => Math.round((+n || 0) * 100), online = (k) => k === 'platform' || (k !== HOUSE && zChannel(k));
    const nameOf = (k) => (labels && labels[k]) || (ZM[k] ? L(ZM[k]) : k);
    /* Le nombre de ventes entre parenthèses : « Glovo · 3 commandes » était coupé sur 58 mm. */
    const orders = (name, n) => name + ' (' + n + ')';
    const refunds = (r.refunds && r.refunds.count) ? C(r.refunds.amount) : 0;
    const day = C(r.gross) - refunds, ownTx = Math.max(0, (+r.txns || 0) - D.n), ownC = C(r.gross) - C(D.total);
    /* Ce que chaque livraison a réglé, par moyen de paiement. */
    const share = {};
    const sales = [], pays = [];
    if (ownTx || ownC) sales.push({ l: orders(L(ZT.own), ownTx), v: ownC / 100, b: true });
    D.blocks.forEach((b) => {
      const name = zName(b.id);
      sales.push({ l: orders(name, b.n), v: +b.total || 0, b: true });
      Object.keys(b.methods || {}).sort((x, y) => online(y) - online(x)).forEach((k) => {
        const c = C(b.methods[k]);
        if (!c) return;
        const key = k === 'platform' ? b.id : k;
        (share[key] || (share[key] = [])).push({ name, c, payout: b.payout });
        sales.push({ l: online(k) ? L(ZT.online) : nameOf(k).toLowerCase(), v: c / 100, sub: true });
      });
      if (b.fees) sales.push({ l: L(ZT.fees), v: b.fees, sub: true });
    });
    if (refunds) sales.push({ l: L(ZT.refunds, { n: r.refunds.count }), v: -refunds / 100, b: true });
    const M = {};
    Object.keys(r.methods || {}).forEach((k) => { const key = k === 'platform' && D.blocks.length === 1 ? D.blocks[0].id : k; M[key] = (M[key] || 0) + C(r.methods[k]); });
    const split = (k, whole) => {
      const parts = share[k] || [], rest = whole - parts.reduce((n, x) => n + x.c, 0);
      if (!parts.length || rest < 0) return [];
      return (rest ? [{ l: L(ZT.own), v: rest / 100, sub: true }] : []).concat(parts.map((x) => ({ l: x.name, v: x.c / 100, sub: true })));
    };
    const rank = (k) => (k === 'cash' ? 0 : k === 'card' ? 1 : online(k) ? 3 : 2);
    let paid = 0;
    Object.keys(M).filter((k) => M[k]).sort((a, b) => rank(a) - rank(b) || M[b] - M[a]).forEach((k) => {
      paid += M[k];
      pays.push({ l: online(k) ? L(ZT.onlineAt, { n: k === 'platform' ? nameOf(k) : zName(k) }) : nameOf(k), v: M[k] / 100, b: true });
      if (!online(k)) { split(k, M[k]).forEach((x) => pays.push(x)); return; }
      const at = (share[k] || []).map((x) => +x.payout || 0).filter(Boolean)[0];
      if (at) pays.push({ l: L(ZT.payout, { d: fmtDay(at) }), v: null, sub: true });
    });
    const due = C(r.receivable);
    const after = due > 0 ? [{ l: L(ZT.due), v: -due / 100, sub: true }] : [];
    return {
      sections: [
        { title: L(ZT.sales), lines: sales, total: { l: L(ZT.total), v: day / 100 }, after: [] },
        { title: L(ZT.pays), lines: pays, total: { l: L(ZT.paid), v: paid / 100 }, after },
      ],
      drawer: (cash) => (C(cash) === (M.cash || 0) ? split('cash', M.cash || 0) : []),
    };
  }
  /* Ce qui attend son versement, par plateforme (l'accueil du tableau de bord). */
  function pending(list, now) {
    const by = {};
    (list || []).forEach((x) => {
      if (!x || x.voided || !(+x.amount > 0) || String(x.method || '').toLowerCase() !== 'platform') return;
      const id = String(x.channel || '').toLowerCase(), at = payoutOf(id, +x.ts);
      if (!(at > now)) return;
      const P = by[id] || (by[id] = { id, cents: 0, at });
      P.cents += Math.round(+x.amount * 100); P.at = Math.min(P.at, at);
    });
    return Object.keys(by).map((k) => by[k]).sort((a, b) => a.at - b.at);
  }
  window.KiwiDeliveryPay = { payoutOf, payDays, cashOn, pending };
  /* Les jours changent : le tableau de bord recompte (dateRange.js écoute). */
  subs.add(() => { try { window.dispatchEvent(new CustomEvent('kiwi:deliveries')); } catch (_) {} });
  /* Deux services du même jour (Z rouvert) : leurs livraisons s'additionnent. */
  function zMerge(a, b) {
    if (!a || !b) return a || b || null;
    const by = {}, r2 = (n) => Math.round(n * 100) / 100;
    a.blocks.concat(b.blocks).forEach((x) => {
      const B = by[x.id] || (by[x.id] = { id: x.id, n: 0, total: 0, methods: {}, fees: 0, payout: 0 });
      B.n += +x.n || 0; B.total = r2(B.total + (+x.total || 0)); B.fees = r2(B.fees + (+x.fees || 0)); B.payout = B.payout || +x.payout || 0;
      Object.keys(x.methods || {}).forEach((k) => { B.methods[k] = r2((B.methods[k] || 0) + (+x.methods[k] || 0)); });
    });
    const blocks = Object.keys(by).map((k) => by[k]).sort((x, y) => (x.id === HOUSE) - (y.id === HOUSE) || y.total - x.total);
    return { n: (+a.n || 0) + (+b.n || 0), total: r2((+a.total || 0) + (+b.total || 0)), cash: r2((+a.cash || 0) + (+b.cash || 0)), blocks };
  }
  window.KiwiDeliveryZ = { of: zOf, view: zView, merge: zMerge, isChannel: zChannel };
  /* Le rapport Z, ses écrans et le tableau de bord ne lisent pas ce module (le
   * cliquet de couplage) : ils posent la question par un événement, comme
   * « kiwi-sales-channels », et la réponse revient dans detail.out. Sans ce
   * module chargé, personne ne répond et tout reste comme avant. */
  if (typeof document !== 'undefined') document.addEventListener('kiwi-delivery-z', (e) => {
    const d = e && e.detail;
    if (!d) return;
    try {
      if (d.op === 'of') d.out = zOf(d.rows);
      else if (d.op === 'merge') d.out = zMerge(d.a, d.b);
      else if (d.op === 'view') d.out = zView(d.report, d.lang, d.labels);
    } catch (_) {}
  });

  /* ═════════════════════ LE RÉGLAGE (tableau de bord) ═════════════════════ */
  const S = {
    title: { fr: 'Livraison', en: 'Delivery', ar: 'التوصيل' },
    tab: { fr: 'Livraison', en: 'Delivery', ar: 'التوصيل' },
    dineIn: { fr: 'Salle', en: 'Dine-in', ar: 'القاعة' },
    lede: { fr: 'Allumez les plateformes avec lesquelles vous travaillez. La caisse propose alors «\u00a0Livraison\u00a0», avec les prix de chaque plateforme, et le rapport Z les compte chacune sous son nom.', en: 'Turn on the platforms you work with. The till then offers «\u00a0Delivery\u00a0» with each platform\'s prices, and the Z report counts each one under its own name.', ar: 'فعّل المنصات التي تعمل معها. يعرض الصندوق عندها «\u00a0التوصيل\u00a0» بأسعار كل منصة، ويحسب تقرير Z كل منصة باسمها.' },
    platforms: { fr: 'Plateformes', en: 'Platforms', ar: 'المنصات' },
    brands: { fr: 'Marques', en: 'Brands', ar: 'العلامات' },
    brandsP: { fr: 'Votre cuisine vend sous plusieurs noms ? Ajoutez-les. La caisse demande la marque après la plateforme, et elle s’imprime en grand sur le ticket de cuisine. Touchez sa lettre pour mettre son logo, et la ligne sous son nom pour choisir sa carte.', en: 'Does your kitchen sell under several names? Add them. The till asks for the brand after the platform, and prints it large on the kitchen ticket. Press its letter to add its logo, and the line under its name to choose its menu.', ar: 'هل يبيع مطبخك بعدة أسماء؟ أضفها. يسأل الصندوق عن العلامة بعد المنصة، وتُطبع بخط كبير على تذكرة المطبخ. اضغط على حرفها لإضافة شعارها، وعلى السطر تحت اسمها لاختيار قائمتها.' },
    brandNew: { fr: 'Nom de la marque', en: 'Brand name', ar: 'اسم العلامة' },
    brandPic: { fr: 'Choisir le logo de {n}', en: 'Choose the logo of {n}', ar: 'اختيار شعار {n}' },
    brandAll: { fr: 'Toute la carte', en: 'The whole menu', ar: 'القائمة كاملة' },
    brandShared: { fr: '{s} et le commun', en: '{s}, and what is shared', ar: '{s}، وما هو مشترك' },
    brandCats: { fr: 'La carte de {n}', en: 'The menu of {n}', ar: 'قائمة {n}' },
    brandCatsP: { fr: 'Touchez les sections qui sont à cette marque. Une section qu’aucune marque n’a prise se vend sous toutes.', en: 'Press the sections that belong to this brand. A section no brand has taken is sold under all of them.', ar: 'اضغط على الأقسام الخاصة بهذه العلامة. القسم الذي لم تأخذه أي علامة يُباع تحت كل العلامات.' },
    brandBare: { fr: 'Sans logo', en: 'No logo', ar: 'بدون شعار' },
    brandBad: { fr: 'Cette image ne s’ouvre pas. Essayez en PNG ou en JPEG.', en: 'This image cannot be opened. Try a PNG or a JPEG.', ar: 'تعذر فتح هذه الصورة. جرّب PNG أو JPEG.' },
    brandOff: { fr: 'Retirer {n}', en: 'Remove {n}', ar: 'إزالة {n}' },
    rate: { fr: 'Commission %', en: 'Commission %', ar: 'العمولة %' },
    fee: { fr: 'Frais par commande (MAD)', en: 'Fee per order (MAD)', ar: 'رسوم لكل طلب (درهم)' },
    fillLbl: { fr: 'Prix livraison depuis la salle', en: 'Delivery prices from dine-in', ar: 'أسعار التوصيل من أسعار القاعة' },
    otherAdd: { fr: 'Ajouter une autre plateforme', en: 'Add another platform', ar: 'إضافة منصة أخرى' },
    other: { fr: 'Autre plateforme', en: 'Other platform', ar: 'منصة أخرى' },
    otherName: { fr: 'Nom de la plateforme', en: 'Platform name', ar: 'اسم المنصة' },
    add: { fr: 'Ajouter', en: 'Add', ar: 'إضافة' },
    remove: { fr: 'Retirer', en: 'Remove', ar: 'إزالة' },
    house: { fr: 'Livraison maison', en: 'In-house delivery', ar: 'توصيل المطعم' },
    houseP: { fr: 'Votre propre livreur : les prix de la salle, plus des frais de livraison fixes. Le client vous paie directement.', en: 'Your own driver: dine-in prices plus a fixed delivery fee. The customer pays you directly.', ar: 'موصّلك الخاص: أسعار القاعة مع رسوم توصيل ثابتة. يدفع لك الزبون مباشرة.' },
    houseFee: { fr: 'Frais de livraison (MAD)', en: 'Delivery fee (MAD)', ar: 'رسوم التوصيل (درهم)' },
    fill: { fr: 'Remplir les prix', en: 'Fill prices', ar: 'ملء الأسعار' },
    fillP: { fr: 'Calcule le prix de chaque produit depuis son prix en salle, arrondi au dirham. Les prix déjà saisis ne bougent pas.', en: 'Works out each product\'s price from its dine-in price, rounded to the dirham. Prices already set stay as they are.', ar: 'يحسب سعر كل منتج من سعره في القاعة، مقرّبًا إلى الدرهم. الأسعار المحددة تبقى كما هي.' },
    fillGo: { fr: 'Appliquer', en: 'Apply', ar: 'تطبيق' },
    filled: { fr: '{n} prix remplis', en: '{n} prices filled', ar: 'تم ملء {n} سعر' },
    products: { fr: 'Prix des produits', en: 'Product prices', ar: 'أسعار المنتجات' },
    productsP: { fr: 'Une case vide : ce produit n\'est pas proposé sur cette plateforme. « Remplir les prix » remplit les cases vides depuis la salle.', en: 'An empty box: this product is not offered on that platform. « Fill prices » fills empty boxes from the dine-in price.', ar: 'خانة فارغة: هذا المنتج غير معروض على هذه المنصة. «ملء الأسعار» يملأ الخانات الفارغة من سعر القاعة.' },
    prices: { fr: 'Prix par plateforme', en: 'Prices per platform', ar: 'الأسعار حسب المنصة' },
    paneItems: { fr: 'Plats', en: 'Dishes', ar: 'الأطباق' },
    paneFormulas: { fr: 'Formules', en: 'Combos', ar: 'الوجبات' },
    paneChoices: { fr: 'Options', en: 'Options', ar: 'الخيارات' },
    formula: { fr: 'Formule', en: 'Combo', ar: 'وجبة' },
    colItem: { fr: 'Plat', en: 'Dish', ar: 'الطبق' },
    colChoice: { fr: 'Choix', en: 'Choice', ar: 'الاختيار' },
    formulasP: { fr: 'Le supplément de chaque choix d\'une formule. Case vide : le même supplément qu\'en salle.', en: 'The extra charged for each choice in a combo. Empty box: the same extra as dine-in.', ar: 'الإضافة على كل اختيار داخل الوجبة. خانة فارغة: نفس إضافة القاعة.' },
    choicesP: { fr: 'Les options des plats (sauces, cuissons, extras). Case vide : le même prix qu\'en salle.', en: 'Dish options (sauces, doneness, extras). Empty box: the same price as dine-in.', ar: 'خيارات الأطباق (صلصات، طهي، إضافات). خانة فارغة: نفس سعر القاعة.' },
    noPlat: { fr: 'Allumez une plateforme plus haut pour régler ses prix.', en: 'Turn on a platform above to set its prices.', ar: 'فعّل منصة أعلاه لضبط أسعارها.' },
    noneFormulas: { fr: 'Aucune formule sur la carte.', en: 'No combo on the menu.', ar: 'لا توجد وجبات في القائمة.' },
    noneChoices: { fr: 'Aucune option sur la carte.', en: 'No option on the menu.', ar: 'لا توجد خيارات في القائمة.' },
    findFormulas: { fr: 'Rechercher une formule ou un choix', en: 'Search a combo or a choice', ar: 'ابحث عن وجبة أو اختيار' },
    findChoices: { fr: 'Rechercher une option', en: 'Search an option', ar: 'ابحث عن خيار' },
    save: { fr: 'Enregistrer', en: 'Save', ar: 'حفظ' },
    cancel: { fr: 'Annuler', en: 'Cancel', ar: 'إلغاء' },
    saved: { fr: 'Livraison enregistrée', en: 'Delivery saved', ar: 'تم حفظ التوصيل' },
    bare: { fr: 'Aucun plat n’a de prix {n} : la caisse ne peut rien y vendre. « Remplir les prix » les calcule depuis la salle.', en: 'No dish has a {n} price: the till cannot sell anything there. « Fill prices » works them out from dine-in.', ar: 'لا يوجد أي طبق بسعر {n}: لا يمكن للصندوق بيع أي شيء هناك. زر «ملء الأسعار» يحسبها من أسعار القاعة.' },
    errRate: { fr: 'Une commission va de 0 à 60 %.', en: 'A commission is between 0 and 60 %.', ar: 'العمولة بين 0 و60 %.' },
    priceRow: { fr: 'Prix par plateforme', en: 'Price per platform', ar: 'السعر حسب المنصة' },
    notSold: { fr: 'pas vendu', en: 'not sold', ar: 'غير معروض' },
    findPh: { fr: 'Rechercher parmi {n} plats', en: 'Search {n} dishes', ar: 'ابحث في {n} طبق' },
    priceHint: { fr: 'Case vide : ce produit n\'est pas proposé sur cette plateforme.', en: 'Empty box: this product is not offered on that platform.', ar: 'خانة فارغة: هذا المنتج غير معروض على هذه المنصة.' },
  };

  function menuItems() {
    try { return (window.KiwiMenuStore && window.KiwiMenuStore.items && window.KiwiMenuStore.items()) || []; } catch (_) { return []; }
  }
  function menuCats() {
    try { return (window.KiwiMenuStore && window.KiwiMenuStore.categories && window.KiwiMenuStore.categories()) || []; } catch (_) { return []; }
  }
  function optGroups() {
    try { const d = window.KiwiMenuStore && window.KiwiMenuStore.data && window.KiwiMenuStore.data(); return (d && Array.isArray(d.opts)) ? d.opts : []; } catch (_) { return []; }
  }

  /* `host` : l'onglet « Livraison » de Menu & modificateurs pose les mêmes
   * cartes dans la page ; sans hôte, la fenêtre (accueil, ancienne carte). */
  function openSettings(host) {
    const K = window.Kiwi;
    if (!K || (!host && !K.modal)) return;
    const d = doc();
    const plats = platforms(d);
    /* Dans la page Menu : les cartes du gabarit, boutons .sm, « Enregistrer » dans le pied
       (docs/specs/page-template.md). Sur la caisse, la fenêtre garde son dessin. */
    const ghost = host ? 'kb sm' : 'kb ghost';
    const sec = (title, html) => (host ? `<section class="kpg-card"><div class="kpg-card-head"><h2>${esc(title)}</h2></div>${html}</section>` : `<div class="kdl-h">${esc(title)}</div>${html}`);
    const rowFor = (p) => {
      const c = commissionOf(p.id);
      return `<div class="kdl-card${p.on ? ' is-on' : ''}" data-pid="${p.id}">
        <div class="kdl-head">${logoHTML(p.id, 36)}<b>${esc(p.name)}</b>
          ${p.preset ? '' : `<button type="button" class="${host ? 'kb sm' : 'kdl-link'}" data-kdl-del>${esc(tr(S.remove))}</button>`}
          <button type="button" class="kdl-sw${p.on ? ' on' : ''}" role="switch" aria-checked="${p.on}" aria-label="${esc(p.name)}" data-kdl-on></button></div>
        <div class="kdl-body">
          <div class="kdl-grid">
            <div><label class="kf-label">${esc(tr(S.rate))}</label><input class="kf-input" type="number" inputmode="decimal" min="0" max="60" step="0.1" data-kdl-rate value="${c.rate == null ? '' : c.rate}" placeholder="0"></div>
            <div><label class="kf-label">${esc(tr(S.fee))}</label><input class="kf-input" type="number" inputmode="decimal" min="0" step="0.5" data-kdl-fee value="${c.fee == null ? '' : c.fee}" placeholder="0"></div>
          </div>
          <div class="kdl-grid"><div><label class="kf-label">${esc(tr(SP.pay))}</label><input class="kf-input" type="text" inputmode="numeric" maxlength="20" data-kdl-pay value="${esc(payDays(p.id).join(', '))}" placeholder="1, 15"></div></div>
          <div class="kf-help">${esc(tr(SP.payP).split('{n}').join(p.name))}</div>
          <label class="kdl-check"><input type="checkbox" data-kdl-cash${(d.platforms[p.id] || {}).cash ? ' checked' : ''}><span>${esc(tr(SP.cash))}</span></label>
          <div class="kf-help kdl-gap">${esc(tr(SP.cashP).split('{n}').join(p.name))}</div>
          <label class="kf-label">${esc(tr(S.fillLbl))}</label>
          <div class="kdl-fill"><span class="kdl-pct"><input class="kf-input" type="number" inputmode="decimal" step="1" data-kdl-pct placeholder="25" aria-label="${esc(tr(S.fillLbl))}"><span class="kdl-pct-u">%</span></span><button type="button" class="${ghost}" data-kdl-fill>${esc(tr(S.fill))}</button></div>
          <div class="kf-help">${esc(tr(S.fillP))}</div>
        </div>
      </div>`;
    };
    const marks = new Map(brandBook(d).map((o) => [o.name, { ...(o.pic ? { pic: o.pic } : {}), ...(o.ink ? { ink: o.ink } : {}), ...(o.cats ? { cats: o.cats } : {}) }]));
    let marking = '', spread = '';
    const remark = (n, m) => { const own = (marks.get(n) || {}).cats; marks.set(n, { ...m, ...(own ? { cats: own } : {}) }); brandsPaint(); };
    /* Sa carte : une ligne sous le nom ; touchée, les sections du menu à prendre ou à laisser. */
    const brandCard = (n) => {
      const all = menuCats().filter((c) => c && c.id); if (!all.length) return ['', ''];
      const own = new Set((marks.get(n) || {}).cats || []), mine = all.filter((c) => own.has(String(c.id))), names = mine.map((c) => String(c.name || '')).join(', '), on = spread === n;
      const taken = new Set(brandList().flatMap((x) => (marks.get(x) || {}).cats || [])), rest = all.some((c) => !taken.has(String(c.id)));
      return [`<button type="button" class="kdl-brand-sum" data-kdl-brand-cats aria-expanded="${on}" aria-label="${esc(tr(S.brandCats).replace('{n}', n))}"><span>${esc(!mine.length ? tr(S.brandAll) : rest ? tr(S.brandShared).replace('{s}', names) : names)}</span>${ICON_DOWN}</button>`,
        on ? `<div class="kdl-brand-menu"><div>${all.map((c) => `<button type="button" class="kdl-chip" data-kdl-brand-cat="${esc(c.id)}" aria-pressed="${own.has(String(c.id))}">${esc(c.name || '')}</button>`).join('')}</div><p>${esc(tr(S.brandCatsP))}</p></div>` : ''];
    };
    /* Chaque ligne se met à jour sur place : rebâtie, elle perdait un second toucher rapide, et le curseur du clavier. */
    const settle = (a, b) => {
      if (a.nodeType !== b.nodeType || a.nodeName !== b.nodeName) { a.replaceWith(b); return; }
      if (a.nodeType !== 1) { if (a.data !== b.data) a.data = b.data; return; }
      [...a.attributes].forEach((x) => { if (!b.hasAttribute(x.name)) a.removeAttribute(x.name); });
      [...b.attributes].forEach((x) => { if (a.getAttribute(x.name) !== x.value) a.setAttribute(x.name, x.value); });
      const A = [...a.childNodes], B = [...b.childNodes]; B.forEach((x, i) => (A[i] ? settle(A[i], x) : a.append(x))); A.slice(B.length).forEach((x) => x.remove());
    };
    const brandsPaint = () => [].slice.call(root.querySelectorAll('[data-kdl-brand]')).forEach((r) => { const t = document.createElement('template'); t.innerHTML = brandRow(r.getAttribute('data-kdl-brand')); settle(r, t.content.firstElementChild); });
    const brandRow = (n) => `<div class="kdl-brand" data-kdl-brand="${esc(n)}"><button type="button" class="kdl-brand-ic" data-kdl-brand-pic aria-label="${esc(tr(S.brandPic).replace('{n}', n))}">${brandLogoHTML({ name: n, ...marks.get(n) }, 44, true)}<i>${ICON_PHOTO}</i></button><b><bdi>${esc(n)}</bdi>${brandCard(n)[0]}</b><button type="button" class="${host ? 'kb sm' : 'kdl-link'}" data-kdl-brand-bare${(marks.get(n) || {}).pic ? '' : ' hidden'}>${esc(tr(S.brandBare))}</button><button type="button" class="${host ? 'kb sm' : 'kdl-link'}" data-kdl-brand-del aria-label="${esc(tr(S.brandOff).replace('{n}', n))}">${esc(tr(S.remove))}</button>${brandCard(n)[1]}</div>`;
    const brandList = () => [].slice.call(root.querySelectorAll('[data-kdl-brand]')).map((r) => r.getAttribute('data-kdl-brand'));
    /* Un nom tapé sans toucher « Ajouter » compte aussi : « Enregistrer » ne le perd pas. */
    const brandTake = () => {
      const inp = q('[data-kdl-brand-new]'), n = brandName(inp.value);
      if (n && !brandList().some((x) => x.toLowerCase() === n.toLowerCase())) q('[data-kdl-brands]').insertAdjacentHTML('beforeend', brandRow(n)), brandsPaint();
      inp.value = '';
    };
    // Les trois de série apparaissent toujours, allumées ou non.
    const shown = Object.keys(PRESETS).map((id) => plats.find((p) => p.id === id) || { id, kind: 'platform', on: false, preset: true, name: PRESETS[id].name, color: PRESETS[id].color, logo: PRESETS[id].logo })
      .concat(plats.filter((p) => !p.preset));
    const h = house(d);
    /* Trois listes de prix, une par onglet : les plats vendus seuls, les
       suppléments des formules (« Prépare ton plat › Crema +15 ») et les
       options des plats. Tous les plats actifs, rangés par section de la
       carte, même ceux sans prix en salle (Jon's Burgers, 27 nov. 2026) ; un
       plat qui n'existe que dans une formule n'a pas de prix seul, il est sous
       « Formules ». Toutes les options aussi, même à 0 en salle. */
    const all = menuItems().filter((it) => it && it.id && !it.archived);
    const nameOf = new Map(all.map((it) => [String(it.id), String(it.name || '')]));
    const cats = menuCats();
    const catRank = new Map(cats.map((c, i) => [String(c.id), i]));
    const catName = (id) => { const c = cats.find((x) => String(x.id) === String(id)); return c ? String(c.name || '') : ''; };
    const byCat = (list) => list.map((it, i) => ({ it, i, r: catRank.has(String(it.catId)) ? catRank.get(String(it.catId)) : 1e6 }))
      .sort((a, b) => a.r - b.r || a.i - b.i).map((x) => x.it);
    const products = byCat(all.filter((it) => !it.formulaOnly));
    const formulas = byCat(all.filter((it) => it.formula && Array.isArray(it.formula.slots) && it.formula.slots.some((sl) => sl && Array.isArray(sl.choices) && sl.choices.length)));
    const groups = optGroups().filter((g) => g && Array.isArray(g.choices) && g.choices.length);
    const fCount = formulas.reduce((n, f) => n + f.formula.slots.reduce((m, sl) => m + ((sl && sl.choices) || []).filter((c) => nameOf.has(String(c.itemId))).length, 0), 0);
    const oCount = groups.reduce((n, g) => n + g.choices.length, 0);
    const pane = (key, label, n, on) => `<button type="button" ${host ? 'data-kpg-item ' : ''}class="${host ? '' : 'kdl-seg-b'}${on ? ' on' : ''}" role="tab" aria-selected="${on}" data-kdl-pane="${key}">${esc(label)}<span>${n}</span></button>`;
    const body = `<div class="kdl-set">
        ${sec(tr(S.platforms), `<div class="kdl-list" data-kdl-list>${shown.map(rowFor).join('')}</div>
        <div class="kdl-add"><input class="kf-input" type="text" maxlength="30" data-kdl-newname placeholder="${esc(tr(S.otherName))}" aria-label="${esc(tr(S.otherAdd))}"><button type="button" class="${ghost}" data-kdl-add>${esc(tr(S.add))}</button></div>
        <div class="kdl-err" data-kdl-err hidden></div>`)}
        ${sec(tr(S.brands), `<p class="kdl-pane-p">${esc(tr(S.brandsP))}</p><div class="kdl-brands" data-kdl-brands>${brands(d).map((n) => `<i data-kdl-brand="${esc(n)}"></i>`).join('')}</div><input type="file" accept="image/*" hidden data-kdl-brand-file>
        <div class="kdl-add"><input class="kf-input" type="text" maxlength="24" data-kdl-brand-new placeholder="${esc(tr(S.brandNew))}" aria-label="${esc(tr(S.brandNew))}"><button type="button" class="${ghost}" data-kdl-brand-add>${esc(tr(S.add))}</button></div>`)}
        ${sec(tr(S.house), `<div class="kdl-card${h.on ? ' is-on' : ''}" data-house>
          <div class="kdl-head">${logoHTML(HOUSE, 36)}<b>${esc(tr(S.house))}</b>
            <button type="button" class="kdl-sw${h.on ? ' on' : ''}" role="switch" aria-checked="${h.on}" aria-label="${esc(tr(S.house))}" data-kdl-house></button></div>
          <div class="kdl-body">
            <div class="kdl-grid"><div><label class="kf-label">${esc(tr(S.houseFee))}</label><input class="kf-input" type="number" inputmode="decimal" min="0" step="1" data-kdl-housefee value="${h.fee || ''}" placeholder="20"></div></div>
            <div class="kf-help">${esc(tr(S.houseP))}</div>
          </div>
        </div>`)}
        ${sec(tr(S.prices), `<div class="kdl-px">
          <div ${host ? 'data-kpg-lens' : 'class="kdl-seg"'} role="tablist" aria-label="${esc(tr(S.prices))}">${[['items', S.paneItems, products.length], ['formulas', S.paneFormulas, fCount], ['choices', S.paneChoices, oCount]].map(([k, l, n], i) => pane(k, tr(l), n, !i)).join('')}</div>
          <div class="kdl-pane" data-kdl-body="items" data-find-scope><p class="kdl-pane-p">${esc(tr(S.productsP))}</p>${products.length ? `<div class="kdl-find-bar" data-find="delivery-prices" data-find-ph="${esc(tr(S.findPh).replace('{n}', products.length))}"></div>` : ''}<div data-kdl-products></div></div>
          <div class="kdl-pane" data-kdl-body="formulas" data-find-scope hidden><p class="kdl-pane-p">${esc(tr(S.formulasP))}</p>${fCount ? `<div class="kdl-find-bar" data-find="delivery-formulas" data-find-ph="${esc(tr(S.findFormulas))}"></div>` : ''}<div data-kdl-formulas></div></div>
          <div class="kdl-pane" data-kdl-body="choices" data-find-scope hidden><p class="kdl-pane-p">${esc(tr(S.choicesP))}</p>${oCount ? `<div class="kdl-find-bar" data-find="delivery-choices" data-find-ph="${esc(tr(S.findChoices))}"></div>` : ''}<div data-kdl-choices></div></div>
        </div>`)}
      </div>`;
    const saveBtn = `<button class="kb atlas" type="button" data-kdl-save>${esc(tr(S.save))}</button>`;
    let m;
    if (host) {
      host.innerHTML = `<div class="kdl-inline" data-kdl-inline><div data-zone="content"><p class="st-hint">${esc(tr(S.lede))}</p>${body}</div></div>`;
      host.firstElementChild.addEventListener('kdl-save', () => commit(true));
      m = { el: host.firstElementChild, close() {} };
    } else {
      m = K.modal({
        tag: tr(S.title), title: tr(S.title), width: 720,
        desc: esc(tr(S.lede)),
        body,
        foot: `<button class="kb ghost" type="button" data-dismiss>${esc(tr(S.cancel))}</button>${saveBtn}`,
      });
    }
    const root = m.el || document.querySelector('.kiwi-backdrop:last-of-type');
    if (!root) return;
    styleSettings();
    const q = (s) => root.querySelector(s);
    const isOn = (el) => !!el && el.getAttribute('aria-checked') === 'true';
    const pending = {};   // nouvelles plateformes, ajoutées avant d'enregistrer
    const removed = new Set();

    /* Ce qui est tapé survit à un interrupteur qui repeint les listes ; rien
       n'est enregistré avant « Enregistrer ». */
    const typed = {};
    const onIds = () => [].slice.call(root.querySelectorAll('[data-pid]')).filter((r) => isOn(r.querySelector('[data-kdl-on]'))).map((r) => r.getAttribute('data-pid'));
    const platName = (pid) => (pending[pid] && pending[pid].name) || labelOf(pid) || pid;
    /* Une ligne : le nom, le prix en salle, puis une case par plateforme
       allumée. `kind` : item (prix du plat) ou choice (supplément). */
    const money = (kind, key, pid, label, ph, plus) => {
      const k = kind + '|' + key + '|' + pid;
      const v = k in typed ? num(typed[k]) : (kind === 'item' ? priceOf(key, pid) : choicePriceOf(key, pid));
      return `<label class="kdl-money${v == null ? ' is-empty' : ''}"><span class="kdl-money-p" aria-hidden="true">${logoHTML(pid, 16)}</span>${plus ? '<i class="kdl-plus">+</i>' : ''}<input type="number" inputmode="decimal" min="0" step="0.5" data-kdl-${kind}="${esc(key)}" data-p="${pid}" value="${v == null ? '' : v}" placeholder="${esc(ph)}" aria-label="${esc(label + ' · ' + platName(pid))}"><i>MAD</i></label>`;
    };
    const head = (first, on) => `<div class="kdl-row kdl-row-h" aria-hidden="true"><span>${esc(first)}</span><span class="kdl-c">${esc(tr(S.dineIn))}</span>${on.map((pid) => `<span class="kdl-c kdl-c-p">${logoHTML(pid, 18)}<b>${esc(platName(pid))}</b></span>`).join('')}</div>`;
    const row = (name, sub, base, cells) => `<div class="kdl-row" data-find-row data-find-text="${esc(name + ' ' + sub)}"><span class="kdl-nm">${esc(name)}${sub ? `<small>${esc(sub)}</small>` : ''}</span><span class="kdl-c kdl-base" data-l="${esc(tr(S.dineIn))}">${esc(base)}</span>${cells}</div>`;
    const sheet = (on, inner) => on.length ? `<div class="kdl-rows" style="--kdl-n:${on.length}">${inner}</div>` : `<div class="kdl-none">${esc(tr(S.noPlat))}</div>`;
    const fmt = (n) => (n == null ? '·' : String(n).replace('.', ','));
    function paintProducts() {
      const box = q('[data-kdl-products]'), on = onIds();
      let last = null;
      box.innerHTML = sheet(on, head(tr(S.colItem), on) + products.map((it) => {
        const c = String(it.catId == null ? '' : it.catId);
        const g = c !== last && catName(c) ? `<div class="kdl-grp" data-find-group>${esc(catName(c))}</div>` : '';
        last = c;
        return g + row(it.name || '', it.formula ? tr(S.formula) : '', fmt(num(it.price)), on.map((pid) => money('item', it.id, pid, it.name || '', tr(S.notSold), false)).join(''));
      }).join(''));
    }
    function paintFormulas() {
      const box = q('[data-kdl-formulas]'), on = onIds();
      if (!fCount) { box.innerHTML = `<div class="kdl-none">${esc(tr(S.noneFormulas))}</div>`; return; }
      box.innerHTML = sheet(on, head(tr(S.colChoice), on) + formulas.map((f) => `<div class="kdl-grp" data-find-group>${esc(f.name || '')}</div>` + f.formula.slots.map((sl) => ((sl && sl.choices) || []).filter((c) => nameOf.has(String(c.itemId))).map((c) => {
        const key = slotKey(f.id, sl.id, c.itemId), nm = nameOf.get(String(c.itemId)), base = num(c.extra) || 0;
        return row(nm, sl.label || '', '+' + fmt(base), on.map((pid) => money('choice', key, pid, nm, fmt(base), true)).join(''));
      }).join('')).join('')).join(''));
    }
    function paintChoices() {
      const box = q('[data-kdl-choices]'), on = onIds();
      if (!oCount) { box.innerHTML = `<div class="kdl-none">${esc(tr(S.noneChoices))}</div>`; return; }
      box.innerHTML = sheet(on, head(tr(S.colChoice), on) + groups.map((g) => `<div class="kdl-grp" data-find-group>${esc(g.name || '')}</div>` + g.choices.map((ch) => {
        const base = num(ch.price) || 0;
        return row(ch.name || '', '', '+' + fmt(base), on.map((pid) => money('choice', ch.id, pid, ch.name || '', fmt(base), true)).join(''));
      }).join('')).join(''));
    }
    function paintAll() { paintProducts(); paintFormulas(); paintChoices(); }
    paintAll(); brandsPaint();
    /* La barre de recherche (assets/find-bar.mjs) se pose d'elle-même. */
    if (q('[data-find]')) import('/assets/find-bar.mjs?v=2').catch(() => {});
    root.addEventListener('change', (e) => {
      const f = e.target.matches('[data-kdl-brand-file]') && e.target.files[0], n = marking;
      if (!f) return;
      e.target.value = '';
      brandMark(f).then((m) => remark(n, m), () => { try { K.toast(tr(S.brandBad), { type: 'warn' }); } catch (_) {} });
    });
    root.addEventListener('input', (e) => {
      const lab = e.target.closest && e.target.closest('.kdl-money');
      if (lab) lab.classList.toggle('is-empty', num(e.target.value) == null);
    });

    root.addEventListener('click', (e) => {
      const sw = e.target.closest('[data-kdl-on],[data-kdl-house]');
      if (sw) {
        const on = !isOn(sw);
        sw.classList.toggle('on', on);
        sw.setAttribute('aria-checked', String(on));
        const card = sw.closest('.kdl-card');
        if (card) card.classList.toggle('is-on', on);
        if (sw.hasAttribute('data-kdl-on')) { keepTyped(); paintAll(); }
        return;
      }
      const tab = e.target.closest('[data-kdl-pane]');
      if (tab) {
        const key = tab.getAttribute('data-kdl-pane');
        root.querySelectorAll('[data-kdl-pane]').forEach((b) => { const on = b === tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); });
        root.querySelectorAll('[data-kdl-body]').forEach((p) => { p.hidden = p.getAttribute('data-kdl-body') !== key; });
        return;
      }
      const add = e.target.closest('[data-kdl-add]');
      if (add) {
        const inp = q('[data-kdl-newname]');
        const name = String(inp.value || '').trim().slice(0, 30);
        if (!name) { inp.focus(); return; }
        let id = 'pf' + name.toLowerCase().normalize('NFD').replace(/[^a-z]/g, '').slice(0, 16);
        if (id.length < 4) id = 'pf' + Math.random().toString(36).replace(/[^a-z]/g, '').slice(0, 6);
        while (doc().platforms[id] || pending[id] || PRESETS[id]) id = id.slice(0, 20) + String.fromCharCode(97 + Math.floor(Math.random() * 26));
        const color = COLORS[(Object.keys(d.platforms).length + Object.keys(pending).length) % COLORS.length];
        pending[id] = { name, color };
        const tmp = { id, kind: 'platform', on: true, preset: false, name, color, logo: '' };
        // logoHTML lit le document : la nouvelle plateforme n'y est pas encore.
        const html = rowFor(tmp).replace(/<span class="kdl-tile kdl-letter"[^>]*>[^<]*<\/span>/, `<span class="kdl-tile kdl-letter" style="width:36px;height:36px;border-radius:9px;background:${color};font-size:20px">${esc(name.charAt(0).toUpperCase())}</span>`);
        q('[data-kdl-list]').insertAdjacentHTML('beforeend', html);
        inp.value = '';
        keepTyped(); paintAll();
        return;
      }
      if (e.target.closest('[data-kdl-brand-add]')) { brandTake(); q('[data-kdl-brand-new]').focus(); return; }
      const ic = e.target.closest('[data-kdl-brand-pic]'), bare = e.target.closest('[data-kdl-brand-bare]');
      if (ic) { marking = ic.closest('[data-kdl-brand]').getAttribute('data-kdl-brand'); q('[data-kdl-brand-file]').click(); return; }
      if (bare) { remark(bare.closest('[data-kdl-brand]').getAttribute('data-kdl-brand'), {}); return; }
      const off = e.target.closest('[data-kdl-brand-del]');
      if (off) { off.closest('[data-kdl-brand]').remove(); brandsPaint(); return; }
      const sum = e.target.closest('[data-kdl-brand-cats]'), cat = e.target.closest('[data-kdl-brand-cat]'), whose = (sum || cat) && (sum || cat).closest('[data-kdl-brand]').getAttribute('data-kdl-brand');
      if (sum) { spread = spread === whose ? '' : whose; brandsPaint(); return; }
      if (cat) {
        const key = cat.getAttribute('data-kdl-brand-cat'), m = { ...marks.get(whose) }, own = (m.cats || []).filter((x) => x !== key); if (cat.getAttribute('aria-pressed') !== 'true') own.push(key);
        delete m.cats; if (own.length) m.cats = own; marks.set(whose, m); brandsPaint(); return;
      }
      const del = e.target.closest('[data-kdl-del]');
      if (del) { const row = del.closest('[data-pid]'); removed.add(row.getAttribute('data-pid')); row.remove(); keepTyped(); paintAll(); return; }
      const fill = e.target.closest('[data-kdl-fill]');
      if (fill) {
        const row = fill.closest('[data-pid]');
        const pid = row.getAttribute('data-pid');
        const pct = num(String(row.querySelector('[data-kdl-pct]').value).replace(/[+%\s]/g, ''));
        if (pct == null) { row.querySelector('[data-kdl-pct]').focus(); return; }
        commit(false);
        const n = bulkFill(pid, pct, menuItems(), false);
        keepTyped();
        Object.keys(typed).forEach((k) => { if (k.indexOf('item|') === 0) delete typed[k]; });
        paintProducts();
        try { K.toast(tr(S.filled).replace('{n}', n), { type: 'success' }); } catch (_) {}
        return;
      }
      if (e.target.closest('[data-kdl-save]')) { if (commit(true)) m.close(); }
    });

    /* Les prix produits que la grille montre, posés sur le document : une case
       vide retire le produit de cette plateforme, une case non affichée ne
       change rien. */
    function productPrices(next, now) {
      const by = {};
      root.querySelectorAll('[data-kdl-item]').forEach((inp) => {
        const id = inp.getAttribute('data-kdl-item');
        by[id] = by[id] || Object.assign({}, (next.prices[id] && next.prices[id].by) || {});
        const v = num(inp.value);
        if (v == null) delete by[id][inp.getAttribute('data-p')]; else by[id][inp.getAttribute('data-p')] = v;
      });
      next.prices = Object.assign({}, next.prices);
      Object.keys(by).forEach((id) => {
        const before = JSON.stringify((next.prices[id] && next.prices[id].by) || {});
        if (before !== JSON.stringify(by[id])) next.prices[id] = { by: by[id], at: now };
      });
    }
    /* Un interrupteur repeint la grille : ce qui était tapé reste à l'écran,
       rien n'est enregistré avant « Enregistrer ». */
    function keepTyped() {
      root.querySelectorAll('[data-kdl-item]').forEach((inp) => { typed['item|' + inp.getAttribute('data-kdl-item') + '|' + inp.getAttribute('data-p')] = inp.value; });
      root.querySelectorAll('[data-kdl-choice]').forEach((inp) => { typed['choice|' + inp.getAttribute('data-kdl-choice') + '|' + inp.getAttribute('data-p')] = inp.value; });
    }
    /* Enregistre ce que la fenêtre montre. `final` : ferme aussi le volet. */
    function commit(final) {
      const err = q('[data-kdl-err]');
      err.hidden = true;
      const next = doc(), now = Date.now();
      next.platforms = Object.assign({}, next.platforms);
      const com = {};
      let bad = false;
      root.querySelectorAll('[data-pid]').forEach((row) => {
        const pid = row.getAttribute('data-pid');
        const on = isOn(row.querySelector('[data-kdl-on]'));
        const prev = next.platforms[pid] || {};
        const entry = PRESETS[pid] ? { on } : { on, name: (pending[pid] || prev).name, color: (pending[pid] || prev).color };
        /* Les jours de versement sont datés : une vente garde la règle de son jour. */
        const payIn = row.querySelector('[data-kdl-pay]'), days = payParse(payIn && payIn.value), cash = !!(row.querySelector('[data-kdl-cash]') || {}).checked;
        if (payIn && payBad(payIn.value)) { bad = 'pay'; payIn.setAttribute('aria-invalid', 'true'); }
        const hist = Array.isArray(prev.payH) ? prev.payH : [], was = hist.length ? hist[hist.length - 1].days || [] : [];
        entry.payH = was.join(',') === days.join(',') ? hist : hist.concat([{ at: now, days }]).slice(-12);
        entry.cash = cash;
        if (prev.on !== entry.on || !next.platforms[pid] || pending[pid] || entry.payH !== hist || !!prev.cash !== cash) next.platforms[pid] = Object.assign({}, entry, { at: now });
        const rate = num(row.querySelector('[data-kdl-rate]').value);
        const fee = num(row.querySelector('[data-kdl-fee]').value);
        if (rate != null && rate > 60) { bad = true; row.querySelector('[data-kdl-rate]').setAttribute('aria-invalid', 'true'); }
        com[pid] = { rate, fee };
      });
      removed.forEach((pid) => { if (next.platforms[pid]) next.platforms[pid] = { deleted: true, on: false, at: now }; com[pid] = { rate: null, fee: null }; });
      if (bad) { err.textContent = tr(bad === 'pay' ? SP.errPay : S.errRate); err.hidden = false; return false; }
      const hOn = isOn(q('[data-kdl-house]')), hFee = num(q('[data-kdl-housefee]').value);
      if (!!next.house.on !== hOn || num(next.house.fee) !== hFee) next.house = { on: hOn, fee: hFee, at: now };
      if (final) brandTake();
      const list = brandList().map((n) => ({ name: n, ...marks.get(n) }));
      if (JSON.stringify(list) !== JSON.stringify(brandBook(next))) next.brands = { at: now, list };
      const ch = {};
      root.querySelectorAll('[data-kdl-choice]').forEach((inp) => {
        const cid = inp.getAttribute('data-kdl-choice');
        ch[cid] = ch[cid] || Object.assign({}, (next.choices[cid] && next.choices[cid].by) || {});
        const v = num(inp.value);
        if (v == null) delete ch[cid][inp.getAttribute('data-p')]; else ch[cid][inp.getAttribute('data-p')] = v;
      });
      next.choices = Object.assign({}, next.choices);
      Object.keys(ch).forEach((cid) => {
        if (JSON.stringify((next.choices[cid] && next.choices[cid].by) || {}) !== JSON.stringify(ch[cid])) next.choices[cid] = { by: ch[cid], at: now };
      });
      productPrices(next, now);
      Object.keys(pending).forEach((k) => delete pending[k]);
      save(next);
      setCommissions(com);
      const bare = platforms().filter((p) => p.on && !priced(p.id)).map((p) => p.name).join(', ');
      if (final) { try { K.toast(tr(S.saved), bare ? { type: 'warn', desc: tr(S.bare).split('{n}').join(bare) } : { type: 'success' }); } catch (_) {} }
      return true;
    }
  }
  function styleSettings() {
    if (document.getElementById('kdl-set-css')) return;
    const s = document.createElement('style');
    s.id = 'kdl-set-css';
    s.textContent = '.kdl-inline>div{display:grid;grid-template-columns:minmax(0,1fr);gap:16px}'
      + '.kdl-set{display:grid;gap:12px}.kdl-h{font-size:13px;font-weight:600;color:var(--ink);margin-top:10px}'
      + '.kdl-list{display:grid;gap:10px}'
      + '.kdl-card{border:1px solid var(--n-200);border-radius:14px;background:var(--surface);transition:border-color 160ms}'
      + '.kdl-card.is-on{border-color:color-mix(in srgb,var(--atlas) 40%,var(--n-200))}'
      + '.kdl-head{display:flex;align-items:center;gap:12px;padding:12px 14px}.kdl-head>b{flex:1;min-width:0;font-size:15px;font-weight:600;color:var(--ink)}'
      + '.kdl-body{display:none;gap:4px;padding:14px;border-top:1px solid var(--n-200)}.kdl-card.is-on .kdl-body{display:grid}'
      + '.kdl-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:10px}'
      + '.kdl-fill{display:flex;gap:8px;align-items:center}.kdl-pct{position:relative;flex:0 0 120px}.kdl-pct .kf-input{padding-inline-end:32px}'
      + '.kdl-pct-u{position:absolute;inset-inline-end:13px;top:50%;transform:translateY(-50%);font-size:14px;color:var(--n-500);pointer-events:none}'
      /* 44 px de cible (la carte l'impose à tout bouton), 34 × 20 de piste dessinée. */
      + '.kdl-sw{width:44px;height:44px;min-width:44px;min-height:44px;margin:-8px -5px;border:0;padding:0;background:none;position:relative;cursor:pointer;flex:0 0 auto}'
      + '.kdl-sw::before{content:"";position:absolute;top:12px;inset-inline-start:5px;width:34px;height:20px;border-radius:999px;background:var(--n-300);transition:background 160ms}'
      + '.kdl-sw.on::before{background:var(--atlas)}.kdl-sw::after{content:"";position:absolute;top:14px;inset-inline-start:7px;width:16px;height:16px;border-radius:50%;background:var(--surface);transition:transform 160ms}'
      + '.kdl-sw.on::after{transform:translateX(14px)}[dir="rtl"] .kdl-sw.on::after{transform:translateX(-14px)}.kdl-sw:focus-visible{outline:2px solid var(--atlas);outline-offset:2px}'
      + '.kdl-brands{display:grid}.kdl-brand{display:flex;align-items:center;gap:12px;min-height:52px;border-top:1px solid var(--n-100,var(--n-200))}.kdl-brand:first-child{border-top:0}.kdl-brand b{flex:1;min-width:0;font-size:14px;font-weight:600;color:var(--ink);overflow-wrap:anywhere}'
      + '.kdl-brand{min-height:64px}.kdl-brand-ic{position:relative;flex:none;width:48px;height:48px;padding:2px;border:0;background:none;color:var(--ink);font:inherit;cursor:pointer}.kdl-brand-ic i{position:absolute;inset-inline-end:-4px;bottom:-4px;display:grid;place-items:center;width:20px;height:20px;border-radius:50%;background:var(--paper,#F7F5F0);color:var(--n-600);box-shadow:0 0 0 1px var(--n-200)}.kdl-brand-ic i svg{width:13px;height:13px}.kdl-brand-ic:focus-visible{outline:2px solid var(--atlas);outline-offset:2px;border-radius:12px}'
      + '@media (max-width:640px){.kdl-brand:has([data-kdl-brand-bare]:not([hidden])){flex-wrap:wrap;row-gap:8px;padding-block:10px}.kdl-brand:has([data-kdl-brand-bare]:not([hidden])) b{flex:1 1 calc(100% - 60px)}.kdl-brand [data-kdl-brand-bare]{margin-inline-start:60px}}'
      + '.kdl-brand>button[data-kdl-brand-bare][hidden]{display:none}.kdl-brand{flex-wrap:wrap}.kdl-brand b{display:grid;justify-items:start;padding:6px 0}.kdl-brand-sum{display:inline-flex;align-items:center;gap:4px;min-height:32px;margin:0;padding:0;border:0;background:none;color:var(--n-500);font:inherit;font-size:13px;font-weight:400;text-align:start;cursor:pointer}.kdl-brand-sum:hover,.kdl-brand-sum:focus-visible{color:var(--ink)}.kdl-brand-sum svg{flex:none;width:18px;height:18px;transition:transform .2s}.kdl-brand-sum[aria-expanded="true"] svg{transform:rotate(180deg)}'
      + '.kdl-brand-menu{flex:1 1 100%;padding:2px 0 16px 60px}[dir="rtl"] .kdl-brand-menu{padding:2px 60px 16px 0}.kdl-brand-menu>div{display:flex;flex-wrap:wrap;gap:8px}.kdl-brand-menu p{margin:10px 0 0;font-size:13px;color:var(--n-500)}.kdl-chip{min-height:40px;padding:0 14px;border:0;border-radius:999px;background:var(--n-100,rgba(0,0,0,.06));color:var(--ink);font:inherit;font-size:14px;cursor:pointer}.kdl-chip[aria-pressed="true"]{background:var(--atlas);color:var(--paper,#F7F5F0)}.kdl-chip:focus-visible{outline:2px solid var(--atlas);outline-offset:2px}@media (max-width:640px){.kdl-brand-menu,[dir="rtl"] .kdl-brand-menu{padding-inline:0}}'
      + '.kdl-link{background:none;border:0;padding:4px 6px;font:inherit;font-size:13px;color:var(--n-500);cursor:pointer}.kdl-link:hover{color:var(--ink)}'
      + '.kdl-add{display:flex;gap:8px;align-items:center}.kdl-add .kf-input{flex:1}.kdl-err{color:var(--danger,#B42318);font-size:13px}'
      /* Les prix : trois onglets, une feuille par onglet. Une ligne = le nom, le
       * prix en salle en gris, une case par plateforme avec son logo et MAD. */
      + '.kdl-px{display:grid;gap:14px}'
      + '.kdl-seg{display:inline-flex;gap:4px;padding:4px;border-radius:999px;background:var(--n-100,rgba(10,15,13,.05));justify-self:start;max-width:100%;overflow-x:auto}'
      + '.kdl-seg-b{display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:0 16px;border:0;border-radius:999px;background:none;font:inherit;font-size:14px;font-weight:500;color:var(--n-600);cursor:pointer;white-space:nowrap}'
      + '.kdl-seg-b span{font-size:12px;font-variant-numeric:tabular-nums;color:var(--n-500)}'
      + '.kdl-seg-b.on{background:var(--surface);color:var(--ink);box-shadow:0 1px 2px rgba(10,15,13,.08),0 0 0 1px var(--n-200)}.kdl-seg-b:focus-visible{outline:2px solid var(--atlas);outline-offset:2px}'
      + '.kdl-pane{display:grid;gap:12px}.kdl-pane[hidden]{display:none}.kdl-pane-p{margin:0;font-size:13px;line-height:1.5;color:var(--n-600)}'
      + '.kdl-find-bar:empty{height:48px}'
      + '.kdl-rows{border:1px solid var(--n-200);border-radius:14px;background:var(--surface);overflow:hidden}'
      + '.kdl-row{display:grid;grid-template-columns:minmax(0,1fr) 64px repeat(var(--kdl-n,1),minmax(104px,128px));align-items:center;gap:12px;padding:8px 14px;border-top:1px solid var(--n-100,var(--n-200))}'
      + '.kdl-row-h{position:sticky;top:0;z-index:1;padding-block:10px;border-top:0;background:var(--surface);box-shadow:0 1px 0 var(--n-200);font-size:12px;font-weight:500;color:var(--n-500)}'
      + '.kdl-c{text-align:end;font-variant-numeric:tabular-nums}.kdl-c-p{display:inline-flex;align-items:center;justify-content:flex-end;gap:6px;min-width:0}.kdl-c-p b{font-weight:600;color:var(--ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}'
      + '.kdl-grp{padding:16px 14px 6px;border-top:1px solid var(--n-200);background:var(--paper);font-size:12px;font-weight:600;letter-spacing:.02em;color:var(--ink)}.kdl-row-h+.kdl-grp{border-top:0}'
      + '.kdl-grp+.kdl-row{border-top:0}'
      + '.kdl-nm{display:grid;gap:1px;min-width:0;font-size:14px;font-weight:500;color:var(--ink)}.kdl-nm small{font-size:12px;font-weight:400;color:var(--n-500);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}'
      + '.kdl-base{font-size:13px;color:var(--n-500)}'
      + '.kdl-money{display:flex;align-items:center;gap:4px;height:40px;padding:0 10px 0 8px;border:1px solid var(--n-200);border-radius:10px;background:var(--surface);cursor:text;transition:border-color 140ms,box-shadow 140ms}'
      + '.kdl-money:hover{border-color:var(--n-300)}.kdl-money:focus-within{border-color:var(--atlas);box-shadow:0 0 0 3px color-mix(in srgb,var(--atlas) 18%,transparent)}'
      + '.kdl-money.is-empty{border-style:dashed;background:transparent}.kdl-money.is-empty i{opacity:.45}'
      + '.kdl-money-p{display:none}'
      + '.kdl-money input{flex:1;min-width:0;width:100%;height:100%;border:0;padding:0;background:none;font:inherit;font-size:14px;font-weight:600;font-variant-numeric:tabular-nums;text-align:end;color:var(--ink);outline:none;-moz-appearance:textfield}'
      + '.kdl-money input::-webkit-outer-spin-button,.kdl-money input::-webkit-inner-spin-button{-webkit-appearance:none;margin:0}'
      + '.kdl-money input::placeholder{font-weight:400;color:var(--n-400,var(--n-500))}'
      + '.kdl-money i{font-style:normal;font-size:11px;font-weight:500;color:var(--n-500)}.kdl-money .kdl-plus{font-size:13px}'
      + '.kdl-none{padding:28px 16px;border:1px dashed var(--n-200);border-radius:14px;text-align:center;font-size:13px;color:var(--n-500)}'
      /* Téléphone : le nom sur sa ligne, les cases dessous, chacune avec son logo. */
      + '@media (max-width:640px){.kdl-row{grid-template-columns:repeat(var(--kdl-n,1),minmax(0,1fr));row-gap:6px;padding-block:10px}.kdl-nm,.kdl-base{grid-column:1/-1}.kdl-base{text-align:start;font-size:12px}.kdl-base::before{content:attr(data-l) " "}.kdl-row-h{display:none}.kdl-money-p{display:inline-flex}}'
      + '.kdl-prices{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px}.kdl-hint{font-size:11.5px;font-weight:400;color:var(--n-500)}.kdl-prices label{display:grid;gap:4px;font-size:12px}.kdl-prices .kdl-lbl{display:flex;align-items:center;gap:6px}'
      + '.kdl-split{display:flex;flex-wrap:wrap;gap:8px 16px;margin-top:12px;font-size:13px}.kdl-split-i{display:inline-flex;align-items:center;gap:6px}.kdl-split-i b{font-weight:600}.kdl-split-i span{font-variant-numeric:tabular-nums;opacity:.8}'
      + '.kdl-check{display:flex;align-items:center;gap:10px;min-height:44px;margin-top:6px;font-size:14px;color:var(--ink);cursor:pointer}.kdl-check input{width:18px;height:18px;margin:0;accent-color:var(--atlas)}.kdl-gap{margin-bottom:6px}'
      + '.kdl-from{display:flex;flex-wrap:wrap;gap:2px 12px;margin-top:6px;font-size:12.5px;line-height:1.35;color:var(--n-600);font-variant-numeric:tabular-nums}.kdl-from b{font-weight:600;color:var(--ink)}'
      + '.kdl-due{display:flex;flex-basis:100%;flex-wrap:wrap;gap:6px 16px;margin-top:6px;font-size:12.5px;color:var(--n-600)}.kdl-due b{font-weight:600;color:var(--ink)}'
      + '@media (max-width:640px){.kdl-grid{grid-template-columns:1fr}.kdl-pct{flex:1}}'
      + '.kpg .kdl-set{grid-template-columns:minmax(0,1fr);gap:16px}.kpg .kdl-set .kpg-card{margin:0}.kpg .kdl-list{gap:0}'
      + '.kpg .kdl-card{border:0;border-radius:0;background:none}.kpg .kdl-card+.kdl-card{border-top:1px solid var(--n-100)}.kpg .kdl-head{min-height:60px;padding:0}.kpg .kdl-head>b{font-size:14px}.kpg .kdl-body{padding:0 0 20px;border:0}.kpg .kdl-body .kdl-grid{max-width:640px}'
      + '.kpg .kf-label, .kpg .kf-help{font-size:13px}.kpg .kdl-set .kf-input{height:44px;border-radius:12px;font-size:14px}.kpg .kdl-sw{margin:0}.kpg .kdl-add{max-width:420px;margin-top:12px}'
      + '.kpg .kdl-px>[data-kpg-lens]{justify-self:start;max-width:100%}.kpg .kdl-px [data-kpg-item] span{font-size:12px;font-variant-numeric:tabular-nums;color:var(--n-500)}'
      + '.kpg .kdl-rows{border:0;border-radius:0;background:none;overflow:visible}.kpg .kdl-row{padding-inline:0}.kpg .kdl-grp{padding:16px 0 8px;background:none;font-size:13px;letter-spacing:0}.kpg .kdl-none{padding:12px 0;border:0;text-align:start;font-size:14px}'
      + '.kpg .kdl-money{height:44px;border-radius:12px}.kpg .kdl-money i{font-size:12px}.kpg .kdl-money input{font-weight:500}.kpg .kdl-row-h b{font-weight:500}'
      + '[data-kdl-open-tab] .kpg-actions>.atlas:not([data-kdl-save]){display:none}';
    document.head.appendChild(s);
  }

  /* ── La carte : l'onglet « Livraison » et la ligne de prix du produit ──────
   * Ni assets/menu-catalog.js ni ses parties ne lisent ce module : le réglage
   * se pose sur leur écran sans qu'ils aient à le connaître. L'onglet suit les
   * onglets de la carte ; la ligne de prix se pose sous le prix du produit, et
   * s'enregistre quand le patron enregistre le produit. */
  let editingId = null;
  function wireMenuPage() {
    if (wireMenuPage.done || typeof MutationObserver === 'undefined' || !document.body) return;
    wireMenuPage.done = true;
    document.addEventListener('click', (e) => {
      if (!e.target.closest) return;
      /* Quel produit s'ouvre : le dernier clic sur une fiche qui porte son
       * identifiant (carte, menu « … », bouton Modifier). « Nouvel article »
       * repart de zéro. L'éditeur vérifie ensuite le nom avant d'y croire. */
      const arg = e.target.closest('[data-arg]');
      if (arg && menuItems().some((it) => String(it.id) === arg.getAttribute('data-arg'))) editingId = arg.getAttribute('data-arg');
      if (e.target.closest('[data-action="mx-item-add"],[data-action="rmw-item-add"]')) editingId = null;
      const sv = e.target.closest('[data-f-save]');
      if (sv) savePriceRow(sv.closest('.kiwi-modal'));
      const rs = e.target.closest('.rmw-item-workspace [data-save]');
      if (rs) savePriceRow(rs.closest('.rmw-item-workspace'));
      if (e.target.closest && e.target.closest('[data-kdl-open]')) openSettings();
      if (e.target.closest && e.target.closest('.kpg-actions [data-kdl-save]')) { const set = document.querySelector('[data-kdl-inline]'); if (set) set.dispatchEvent(new CustomEvent('kdl-save')); }
      const tab = e.target.closest('[data-kdl-tab]');
      if (tab) { tabOn = true; tabNode = null; tick(); }
    }, true);
    /* Un onglet de la carte s'ouvre : « Livraison » se referme. La carte ne repeint
     * pas un HTML identique (KiwiCatalogUI.replace) : on efface sa mémoire. */
    document.addEventListener('kiwi:menu-tab', () => {
      if (!tabOn) return;
      tabOn = false; tabNode = null;
      const r = document.querySelector('[data-menu-root]');
      if (r) r.__catalogHTML = null;
    });
    let tabOn = false, tabNode = null;
    /* Une mutation de page en appelle cent : un passage par image suffit. */
    let queued = false;
    const obs = new MutationObserver(() => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => { queued = false; tick(); });
    });
    const tick = () => {
      homeSplit();
      /* « Livraison » est un onglet de Menu & modificateurs, à côté de Tags NFC,
       * pour chaque restaurant : un vrai role=tab (le rail est un tablist) dont
       * le panneau porte les cartes des plateformes. Le rendu de la carte
       * reconstruit la page à chaque vente : le panneau garde son nœud, donc ce
       * qui est en cours de saisie. */
      const rail = document.querySelector('[data-menu-root] .rmw-menu-tabs');
      if (rail && !rail.querySelector('[data-kdl-tab]')) {
        const at = rail.querySelector('[data-tab="nfc"]');
        const b = `<button data-kpg-item type="button" role="tab" aria-selected="false" tabindex="-1" data-kdl-tab>${esc(tr(S.tab))}</button>`;
        if (at) at.insertAdjacentHTML('afterend', b); else rail.insertAdjacentHTML('beforeend', b);
      }
      const panel = rail && document.querySelector('[data-menu-root] [data-rmw-panel]');
      if (rail && panel && tabOn) {
        const mine = rail.querySelector('[data-kdl-tab]');
        rail.querySelectorAll('[role="tab"]').forEach((b) => {
          const on = b === mine;
          if (b.classList.contains('on') !== on) { b.classList.toggle('on', on); if (on) { try { b.scrollIntoView({ block: 'nearest', inline: 'center' }); } catch (_) { /* vieux navigateur */ } } }
          if (b.getAttribute('aria-selected') !== String(on)) b.setAttribute('aria-selected', String(on));
          if (b.getAttribute('tabindex') !== (on ? '0' : '-1')) b.setAttribute('tabindex', on ? '0' : '-1');
        });
        if (!mine.id) mine.id = 'kdl-tab';
        if (panel.getAttribute('aria-labelledby') !== mine.id) panel.setAttribute('aria-labelledby', mine.id);
        if (!panel.querySelector('[data-kdl-inline]')) {
          styleSettings();
          if (tabNode) { panel.textContent = ''; panel.appendChild(tabNode); } else { openSettings(panel); tabNode = panel.firstElementChild; }
        }
      } else if (rail && !tabOn) {
        const mine = rail.querySelector('[data-kdl-tab].on');
        if (mine) { mine.classList.remove('on'); mine.setAttribute('aria-selected', 'false'); }
      }
      const menu = document.querySelector('[data-menu-root]');
      if (menu && menu.hasAttribute('data-kdl-open-tab') !== tabOn) menu.toggleAttribute('data-kdl-open-tab', tabOn);
      /* « Enregistrer » est l'action pleine de l'onglet, dans l'en-tête comme ailleurs. */
      const acts = tabOn && menu && menu.querySelector('.kpg-actions');
      if (acts && !acts.querySelector('[data-kdl-save]')) acts.insertAdjacentHTML('beforeend', `<button class="kb atlas" type="button" data-kdl-save>${esc(tr(S.save))}</button>`);
      const old = !rail && document.querySelector('.mx-menu-tabs');
      if (old && !old.querySelector('[data-kdl-open]')) {
        old.insertAdjacentHTML('beforeend', `<button class="mx-menu-tab" type="button" aria-haspopup="dialog" data-kdl-open data-activation=write>${logoHTML(HOUSE, 18)}<span>${esc(tr(S.tab))}</span></button>`);
      }
      const plats = platforms().filter((p) => p.on);
      rmwPriceRow(plats);
      const price = document.querySelector('.kiwi-modal [data-f-price]');
      if (price && plats.length && !document.querySelector('.kiwi-modal [data-kdl-prices]')) {
        const field = price.closest('.mx-field');
        if (!field) return;
        styleSettings();
        const id = editingId;
        field.insertAdjacentHTML('afterend', `<div class="mx-field" data-kdl-prices data-item="${esc(id || '')}"><label>${esc(tr(S.priceRow))}</label><div class="kdl-prices">${plats.map((p) => {
          const v = id ? priceOf(id, p.id) : null;
          return `<label><span class="kdl-lbl">${logoHTML(p.id, 18)}${esc(p.name)}</span><input type="number" inputmode="decimal" min="0" step="1" data-kdl-p="${p.id}" value="${v == null ? '' : v}" placeholder="${esc(tr(S.notSold))}"></label>`;
        }).join('')}</div><span class="mx-opt-note">${esc(tr(S.priceHint))}</span></div>`);
      }
    };
    obs.observe(document.body, { childList: true, subtree: true });
  }
  /* L'éditeur d'article de « Menu & modificateurs » (restaurant-menu-workspace) :
   * la ligne se pose sous Nom et Prix, avec les mêmes champs que le prix. */
  function rmwPriceRow(plats) {
    const root = document.querySelector('.rmw-item-workspace');
    const price = root && root.querySelector('[data-price]');
    if (!price || !plats.length || root.querySelector('[data-kdl-prices]')) return;
    const field = price.closest('.rmw-it-f');
    if (!field) return;
    styleSettings();
    const name = String((root.querySelector('[data-name]') || {}).value || '').trim();
    const hit = editingId != null && menuItems().find((it) => String(it.id) === String(editingId));
    // Une copie d'article porte un autre nom : ses prix ne sont pas ceux de l'original.
    const id = hit && String(hit.name || '').trim() === name ? String(hit.id) : '';
    field.insertAdjacentHTML('afterend', `<div class="rmw-it-f rmw-it-full" data-kdl-prices data-item="${esc(id)}"><span>${esc(tr(S.priceRow))}</span><div class="kdl-prices">${plats.map((p) => {
      const v = id ? priceOf(id, p.id) : null;
      return `<label class="rmw-it-f"><span class="kdl-lbl">${logoHTML(p.id, 18)}${esc(p.name)}</span><span class="rmw-rx-suffix"><input class="rmw-rx-in" type="number" min="0" step="0.5" inputmode="decimal" data-kdl-p="${p.id}" value="${v == null ? '' : v}" placeholder="${esc(tr(S.notSold))}"><i>MAD</i></span></label>`;
    }).join('')}</div><small class="kdl-hint">${esc(tr(S.priceHint))}</small></div>`);
  }
  /* L'accueil du tableau de bord : un anneau par plateforme ; dessous, toute
   * option sans anneau, à son nom (« Glovo 4 000 MAD »), au
   * chiffre brut de la période. Le net, après commission et frais, est sur la
   * page Marges. Rien tant qu'aucune option n'est allumée et qu'aucune vente de
   * livraison n'existe. */
  /* Les livraisons de la période et les versements à venir. L'accueil repasse
   * ici à chaque image qui change (86 fois pendant une ouverture) et relisait
   * toute l'histoire du commerce. KiwiSales.list rend le même tableau figé tant
   * que rien n'a bougé : le compte n'est refait que si le registre, la période,
   * les réglages ou la minute ont changé. */
  let split = null;
  subs.add(() => { split = null; });
  function splitOf(all, from, until) {
    const now = Date.now(), key = [from, until, Math.floor(now / 60000)].join('|');
    if (split && split.all === all && split.key === key) return split;
    const to = until === Infinity ? now + 1 : until, by = {};
    const inside = all.filter((x) => x && !x.voided && +x.amount > 0 && +x.ts >= from && +x.ts < to && isChannel(x.channel));
    inside.forEach((x) => { const k = String(x.channel).toLowerCase(); by[k] = (by[k] || 0) + Math.round(+x.amount * 100); });
    /* La part que la plateforme encaisse à la place du restaurant : dans le chiffre, pas encore dans la caisse. */
    const held = {};
    inside.forEach((x) => { if (String(x.method || '').toLowerCase() === 'platform') { const k = String(x.channel).toLowerCase(); held[k] = (held[k] || 0) + Math.round(+x.amount * 100); } });
    const out = { all, key, by, held, wait: pending(inside, now), due: pending(all, now) };
    if (Object.isFrozen(all)) split = out;
    return out;
  }
  function homeSplit() {
    const host = document.querySelector('.vexel-goals-card .vexel-rings');
    const old = document.querySelector('.vexel-goals-card .kdl-split');
    if (!host) return;
    let by = {}, due = [], held = {}, wait = [];
    try {
      const V = window.KiwiVenue, S = window.KiwiSales, R = window.KiwiDateRange;
      const b = R && R.bounds ? R.bounds() : null;
      const all = S && S.list ? S.list(V && V.getVenue ? V.getVenue() : undefined) || [] : [];
      ({ by, due, held, wait } = splitOf(all, b ? b[0] : -Infinity, b ? b[1] : Infinity));
    } catch (_) { by = {}; }
    homeFrom(held, wait);
    const ids = Object.keys(by).sort((a, b) => by[b] - by[a]);
    const mad = (c) => esc(Math.round(c / 100).toLocaleString('fr-FR')) + '\u00a0MAD';
    const dueHTML = due.length ? `<span class="kdl-due">${due.map((x) => `<span>${esc(tr(SP.due))} · <b>${esc(labelOf(x.id) || x.id)}</b> ${mad(x.cents)} · ${esc(tr(SP.on).replace('{d}', fmtDay(x.at)))}</span>`).join('')}</span>` : '';
    /* Chaque plateforme a son anneau, avec son montant : la ligne ne le répète pas. */
    const ringed = new Set([...host.querySelectorAll('.vexel-ring-item > span')].map((n) => n.textContent.trim()));
    const shown = ids.filter((k) => !ringed.has(labelOf(k) || k));
    const html = (!ids.length && !due.length && !enabled()) ? '' : shown.map((k) => `<span class="kdl-split-i">${logoHTML(k, 18)}<b>${esc(labelOf(k) || k)}</b><span>${mad(by[k])}</span></span>`).join('') + dueHTML;
    if (!html) { if (old) old.remove(); return; }
    if (old && old.getAttribute('data-sig') === html) return;
    styleSettings();
    const el = old || document.createElement('div');
    el.className = 'kdl-split';
    el.setAttribute('data-sig', html);
    el.innerHTML = html;
    if (!old) host.insertAdjacentElement('afterend', el);
  }
  /* Sous le chiffre d'affaires : ce que la plateforme a encaissé à la place du
   * restaurant, à son nom (« dont Glovo 5 214 MAD · versement le 01/01 »). Le chiffre
   * compte toutes les ventes du jour ; cette ligne dit laquelle n'est pas en caisse. */
  function homeFrom(held, wait) {
    const ids = Object.keys(held).sort((a, b) => held[b] - held[a]);
    const mad = (c) => esc(Math.round(c / 100).toLocaleString('fr-FR')) + '\u00a0MAD';
    const line = (k, full) => {
      const w = full && wait.find((x) => x.id === k);
      return `<span>${esc(tr(SP.from))} <b>${esc(labelOf(k) || k)}</b> ${mad(held[k])}${w ? ' · ' + (w.cents === held[k] ? esc(tr(SP.on).replace('{d}', fmtDay(w.at))) : tr(SP.partly).replace('{v}', mad(w.cents))) : ''}</span>`;
    };
    const put = (host, where, full) => {
      if (!host) return;
      const box = where === 'beforeend' ? host : host.parentElement, old = box && box.querySelector('.kdl-from'), html = ids.map((k) => line(k, full)).join('');
      if (!html) { if (old) old.remove(); return; }
      if (old && old.getAttribute('data-sig') === html) return;
      styleSettings();
      const el = old || document.createElement('div');
      el.className = 'kdl-from'; el.setAttribute('data-sig', html); el.innerHTML = html;
      if (!old) host.insertAdjacentElement(where, el);
    };
    put(document.querySelector('[data-kpi-band] [data-kpi="revenue"]'), 'beforeend', false);
    put(document.querySelector('[data-rev-sub]'), 'beforebegin', true);
  }
  function savePriceRow(modal) {
    const row = modal && modal.querySelector('[data-kdl-prices]');
    if (!row) return;
    const by = {};
    row.querySelectorAll('[data-kdl-p]').forEach((inp) => { const v = num(inp.value); if (v != null) by[inp.getAttribute('data-kdl-p')] = v; });
    const known = row.getAttribute('data-item');
    if (known) { keepOff(known, by); return; }
    /* Un produit neuf : son identifiant n'existe qu'APRÈS l'enregistrement de
     * la carte. On le cherche au tour suivant, le seul qui n'était pas là. */
    const before = new Set(menuItems().map((it) => String(it.id)));
    const name = String((modal.querySelector('[data-f-name],[data-name]') || {}).value || '').trim();
    setTimeout(() => {
      const fresh = menuItems().filter((it) => !before.has(String(it.id)));
      const it = fresh.find((x) => String(x.name || '').trim() === name) || fresh[fresh.length - 1];
      if (it) keepOff(it.id, by);
    }, 0);
  }
  /* Les plateformes éteintes gardent leur prix : les rallumer ne doit pas
   * obliger à tout ressaisir. */
  function keepOff(itemId, by) {
    const cur = doc().prices[String(itemId)];
    const keep = {};
    if (cur && cur.by) Object.keys(cur.by).forEach((k) => { const p = platformOf(k); if (p && !p.on) keep[k] = cur.by[k]; });
    setItemPrices(itemId, Object.assign(keep, by));
  }
  if (typeof document !== 'undefined' && document.querySelector) {
    const go = () => { if (window.Kiwi && window.Kiwi.modal) wireMenuPage(); };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go, { once: true }); else go();
  }

  /* Les filtres « Ventes & activité » (pages-pro-spa-starter.js) demandent les
     canaux de livraison par un événement : chaque option allumée devient un
     filtre, et une vente d'un canal éteint depuis garde son nom. */
  if (typeof document !== 'undefined') document.addEventListener('kiwi-sales-channels', (e) => {
    const d = e && e.detail;
    if (!d || !Array.isArray(d.channels)) return;
    options().forEach((o) => d.channels.push({ id: o.id, name: o.name }));
    d.isChannel = isChannel;
    d.labelOf = labelOf;
  });
  const announce = () => { try { if (typeof document !== 'undefined') document.dispatchEvent(new Event('kiwi-delivery-change')); } catch (_) {} };
  subs.add(announce);
  if (typeof setTimeout === 'function') setTimeout(announce, 0);

  if (window.KiwiEscPos) window.KiwiEscPos.marks = brandInk;   /* le ticket de cuisine demande le logo au moment d'imprimer */
  window.KiwiDelivery = {
    HOUSE, PRESETS, COLORS,
    doc, store, merge, blank,
    brands, brandMenu, brandInk, brandLogoHTML, options, option, enabled, platforms, house, labelOf, isChannel,
    priceOf, priced, choicePriceOf, slotKey, formulaExtraOf, setItemPrices, setChoicePrices, bulkFill,
    logoHTML, badgeHTML, ensureCSS,
    commissionOf, setCommissions, openSettings,
    pay: window.KiwiDeliveryPay,   /* versements et espèces par plateforme (plus haut), lus par la caisse à travers KiwiDelivery */
    subscribe: (fn) => { subs.add(fn); return () => subs.delete(fn); },
  };
  window.KiwiChannelSales?.useDelivery(window.KiwiDelivery);   /* un anneau par plateforme : assets/channel-sales.js */
})();
