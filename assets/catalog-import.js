/* ═══════════════════════════════════════════════════════════════════════════
 * Kiwi · CATALOG IMPORT — window.KiwiCatalogImport
 * ---------------------------------------------------------------------------
 * The path OUT of a merchant's old till and INTO Kiwi. Until this file existed
 * there was none: exportCsv could get data out, nothing could bring data in,
 * and a shop switching to Kiwi retyped every article by hand. That is the
 * longest step of an onboarding and the one most likely to lose the client —
 * a boutique with 300 références will not sit and type for two days.
 *
 * Two catalogues, one parser:
 *   · BOUTIQUE (KiwiBoutiqueCatalog) — produit × couleur × taille, code-barres
 *   · CARTE    (KiwiMenuStore)       — article × catégorie × sous-catégorie
 *
 * Round-trip by design: the boutique columns are exactly the ones exportCsv
 * writes, so "exporter → corriger dans Excel → réimporter" is a supported loop,
 * and re-importing an untouched export changes nothing (every product, variant
 * and code-barres already resolves to itself).
 *
 * NOTHING is written before the merchant confirms. parse() → analyse() builds a
 * plan and counts every create / update / skip without touching the catalogue;
 * the modal shows that plan; only apply() writes. A merchant who mis-clicks
 * sees a summary, not a wrecked inventory.
 *
 * Depends on: KiwiBoutiqueCatalog (boutique) · KiwiMenuStore (carte) · Kiwi.modal
 * for the UI, with a fail-soft path if interactive.js has not loaded.
 * ═══════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  /* ───────────────── small helpers ───────────────── */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => (
      { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    ));
  }
  /* Display language: FR is the captured original, EN/AR are looked up here.
     Named tx (not L): open() already holds a local `L` for its LABELS. */
  const lang = () => { try { return (window.KiwiI18n && KiwiI18n.getLang && KiwiI18n.getLang()) || 'fr'; } catch (_) { return 'fr'; } };
  function tx(fr, en, ar) { const l = lang(); return l === 'en' ? en : l === 'ar' ? ar : fr; }
  /* Singular / plural pair: each argument is [one, many]. */
  function plr(n, fr, en, ar) { const i = n === 1 ? 0 : 1; return tx(fr[i], en[i], ar[i]); }
  function toast(msg, opts) {
    try { if (window.Kiwi && Kiwi.toast) Kiwi.toast(msg, opts); } catch (_) {}
  }
  /* Normalise a header cell or a name for MATCHING only — never for display.
     Accents out, case out, punctuation to underscore: "Prix (MAD)" → prix_mad,
     "Code-barres" → code_barres, "Couleur " → couleur. */
  function normKey(s) {
    return String(s == null ? '' : s)
      .normalize('NFD').replace(/[̀-ͯ]/g, '')
      .toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  }
  const keyName = (s) => normKey(s);

  /* A number as a French spreadsheet writes it: "1 234,50" · "1.234,50" · "89".
     Excel FR uses the comma as the decimal separator and a non-breaking space
     as the thousands separator, so a naive parseFloat("1 234,50") returns 1. */
  function num(s) {
    if (s == null) return NaN;
    let t = String(s).trim().replace(/\s*(?:MAD|DHS?|DH|dirhams?|EUR|€|درهم)\.?$/i, '').trim().replace(/[٠-٩۰-۹]/g, c => String(c.charCodeAt(0) - (c <= '٩' ? 0x660 : 0x6f0)))
      .replace(/٫/g, '.').replace(/٬/g, ',');
    // Validate the entire cell before removing valid grouping separators.
    if (/^-?\d{1,3}(?:[ \u00a0\u202f]\d{3})+(?:[,.]\d+)?$/.test(t)) t = t.replace(/[ \u00a0\u202f]/g, '');
    if (/^-?\d{1,3}(?:\.\d{3})+,\d+$/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
    else if (/^-?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(t)) t = t.replace(/,/g, '');
    else if (/^-?\d+(?:[,.]\d+)?$/.test(t)) t = t.replace(',', '.');
    else return NaN;
    const n = Number(t);
    return Number.isFinite(n) ? n : NaN;
  }

  /* Prices go BACK to the merchant in the format they typed them in: 340,50 —
     not the 340.5 a raw JS number stringifies to. Whole dirhams stay whole. */
  function mad(n) {
    if (!isFinite(n)) return '·';
    const dec = Math.round(n * 100) % 100 === 0 ? 0 : 2;
    return (window.KiwiNumber?.format(n, { minimumFractionDigits: dec, maximumFractionDigits: dec }) ?? n.toLocaleString(document.documentElement?.lang === 'en' ? 'en-GB' : 'fr-FR', { minimumFractionDigits: dec, maximumFractionDigits: dec })) + ' MAD';
  }

  /* oui / non as every till and spreadsheet writes it. */
  function bool(s, dflt) {
    const t = normKey(s);
    if (!t) return dflt;
    if (['oui', 'o', 'yes', 'y', '1', 'true', 'vrai', 'dispo', 'disponible', 'actif', 'x'].includes(t)) return true;
    if (['non', 'n', 'no', '0', 'false', 'faux', 'indispo', 'indisponible', 'inactif', 'rupture'].includes(t)) return false;
    return dflt;
  }

  /* ───────────────── decoding ─────────────────────────────────────────────
   * Excel on a French Windows still writes CSV in windows-1252 by default, not
   * UTF-8: "Djellaba brodée" arrives as bytes UTF-8 cannot decode. Decoding it
   * as UTF-8 anyway yields "brod?e" or throws. So: try UTF-8 strictly, and on
   * failure fall back to windows-1252 rather than importing mojibake into a
   * merchant's product names — those names get printed on labels and receipts. */
  function decodeBytes(buf) {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); }
    catch (_) {}
    try { return new TextDecoder('windows-1252').decode(buf); }
    catch (_) {}
    try { return new TextDecoder().decode(buf); } catch (_) { return ''; }
  }

  /* ───────────────── CSV parsing ──────────────────────────────────────────
   * RFC 4180 shape: quoted fields, "" as an escaped quote, newlines inside
   * quotes, CRLF or LF. The delimiter is SNIFFED rather than assumed — Excel FR
   * writes semicolons, Excel EN and every export in this repo write commas, and
   * a tab-separated paste is common too. We parse with each candidate and keep
   * the one that yields the widest header row, which is the shape a real file
   * has under exactly one of them. */
  function parseWith(text, delim) {
    const rows = []; let row = []; let field = ''; let quoted = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quoted) {
        if (c === '"') {
          if (text[i + 1] === '"') { field += '"'; i++; }
          else quoted = false;
        } else field += c;
        continue;
      }
      if (c === '"') { quoted = true; continue; }
      if (c === delim) { row.push(field); field = ''; continue; }
      if (c === '\n') { row.push(field); field = ''; rows.push(row); row = []; continue; }
      if (c === '\r') continue;
      field += c;
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    return rows;
  }

  function parse(text) {
    text = String(text == null ? '' : text);
    if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1); // Excel's UTF-8 BOM
    if (!text.trim()) return { ok: false, error: 'vide' };

    let best = null;
    [',', ';', '\t'].forEach((d) => {
      const rows = parseWith(text, d)
        /* A CSV exported by Kiwi neutralises formula-like text with a
           leading apostrophe (« '=… », assets/pages-pro/catalog-bulk/rules.js
           safeCell); it is taken off here, as the spreadsheet importer does. */
        .map((r) => r.map((c) => String(c).trim().replace(/^'(?=[=+\-@])/, '')))
        .filter((r) => r.some((c) => c !== ''));
      if (!rows.length) return;
      if (!best || rows[0].length > best.rows[0].length) best = { rows, delim: d };
    });
    if (!best) return { ok: false, error: 'vide' };
    if (best.rows.length < 2) return { ok: false, error: 'une-seule-ligne' };

    return {
      ok: true,
      delimiter: best.delim,
      headerRaw: best.rows[0],
      header: best.rows[0].map(normKey),
      rows: best.rows.slice(1),
      all: best.rows,
    };
  }

  /* Les lignes d'un .xlsx (assets/sheet-file.mjs) → la même forme que parse().
     Un nombre reste écrit comme Excel le garde : 6111234567890, 1.875. */
  function fromRows(rows) {
    const all = (rows || []).map((r) => (r || []).map((c) => (c == null ? '' : typeof c === 'number' ? String(c) : String(c).trim())))
      .filter((r) => r.some((c) => c !== ''));
    if (!all.length) return { ok: false, error: 'vide' };
    if (all.length < 2) return { ok: false, error: 'une-seule-ligne' };
    return { ok: true, delimiter: '', headerRaw: all[0], header: all[0].map(normKey), rows: all.slice(1), all };
  }

  /* ───────────────── column mapping ───────────────────────────────────────
   * Real files never use our exact header names. Each canonical column carries
   * the aliases a Moroccan merchant's export actually uses — French, English,
   * and the abbreviations old tills print (qte, pv, gencod, designation). */
  const BOUTIQUE_COLS = {
    produit:     ['produit', 'article', 'articles', 'nom', 'name', 'designation', 'libelle', 'product', 'description_article'],
    categorie:   ['categorie', 'category', 'rayon', 'famille', 'collection', 'type_produit', 'type_de_produit', 'type_d_article'],
    couleur:     ['couleur', 'color', 'coloris', 'couleur_famille'],
    // La nuance telle qu'elle a été SAISIE ou importée à l'origine ("Bleu nuit"),
    // que exportCsv écrit à côté de la famille affichée ("Bleu"). Elle sert à
    // retrouver la variante d'origine à la relecture — voir plus bas.
    couleur_saisie: ['couleur_saisie', 'couleur_origine', 'nuance', 'shade', 'color_source'],
    taille:      ['taille', 'size', 'pointure', 'tailles'],
    /* La correspondance est EXACTE (voir mapColumns), donc chaque orthographe
       doit figurer. « Prix de vente » — sans doute l'en-tête le plus courant
       d'un tableur français — manquait : la colonne n'était pas reconnue et
       tous les articles entraient à 0 MAD.
       « Prix HT » reste volontairement absent : si un fichier ne porte que le
       hors-taxe, mieux vaut un prix vide et visible qu'un prix silencieusement
       20 % trop bas, que personne ne remarque avant la comptabilité. */
    prix_mad:    ['prix_mad', 'prix', 'price', 'pv', 'p_v', 'prix_vente', 'prix_de_vente',
                  'prix_vente_ttc', 'prix_de_vente_ttc', 'prix_ttc', 'prix_unitaire',
                  'prix_unitaire_ttc', 'prix_public', 'prix_detail', 'prix_de_detail',
                  'tarif', 'selling_price', 'sale_price', 'retail_price'],
    /* Le prix d'ACHAT — la colonne d'un tarif fournisseur ou d'un bon de
       livraison. C'est ce qui manquait pour qu'un tel fichier serve vraiment :
       sans coût, stats() valorise le stock au prix de vente et la marge reste
       inconnue. Beaucoup d'orthographes, parce qu'aucun fournisseur n'écrit la
       même — normKey() a déjà ôté les accents avant la comparaison. */
    cout:        ['cout', 'couts', 'prix_achat', 'prix_d_achat', 'cout_achat', 'cout_unitaire',
                  'cost', 'cost_price', 'pa', 'p_a', 'prix_fournisseur', 'tarif_achat', 'achat',
                  'prix_revient', 'prix_de_revient', 'revient', 'buy_price', 'purchase_price',
                  'prix_achat_ht', 'prix_d_achat_ht', 'cout_ht', 'cout_unitaire_ht', 'prix_unitaire_achat'],
    stock:       ['stock', 'quantite', 'qte', 'qty', 'quantity', 'stock_actuel', 'dispo'],
    code_barres: ['code_barres', 'codebarres', 'code_barre', 'barcode', 'ean', 'ean13', 'gencod', 'gencode', 'code', 'upc', 'sku'],
    type:        ['type', 'type_code', 'type_code_barres'],
    /* Supermarché : « kg », « litre » ou « pièce ». Le prix est celui du kilo ou du litre. */
    vendu_par:   ['vendu_par', 'vendu', 'unite', 'unite_de_vente', 'unite_vente', 'sold_by', 'unit'],
    /* Supermarché : « non » = non repris au comptoir. Vide : la règle (au poids, non repris). */
    repris:      ['repris', 'retour', 'retour_possible', 'returnable'],
  };
  let marketShop = false, shelf = null; const market = () => marketShop;   // la page Inventaire le dit à l'ouverture (openBoutique({ market }))
  const noReturnOf = (raw) => { const u = normKey(raw); return /^(non|no|0|false|non_repris|لا)$/.test(u) ? true : /^(oui|yes|1|true|repris|نعم)$/.test(u) ? false : null; };
  const soldByOf = (raw) => { const u = normKey(raw); return /^(kg|kgs|kilo|kilos|kilogramme|kilogrammes|au_kilo|au_kg|au_poids|poids)$/.test(u) ? 'kg' : /^(l|lt|litre|litres|liter|au_litre)$/.test(u) ? 'l' : /^(piece|pieces|pc|pcs|u|unite|unites|a_la_piece|a_l_unite)$/.test(u) ? '' : null; };
  /* Supermarché : la sous-catégorie et le fournisseur, en plus (assets/market-shelf.js les range). */
  const shopCols = () => (market() && shelf ? Object.assign({}, BOUTIQUE_COLS, { sous_categorie: MENU_COLS.sous_categorie, fournisseur: ['fournisseur', 'fournisseurs', 'nom_fournisseur', 'nom_du_fournisseur', 'supplier', 'vendor', 'grossiste', 'distributeur'] }) : BOUTIQUE_COLS);
  const MENU_COLS = {
    article:         ['article', 'produit', 'nom', 'name', 'plat', 'designation', 'libelle', 'item', 'nom_du_plat', 'nom_de_l_article', 'item_name', 'product', 'product_name'],
    categorie:       ['categorie', 'category', 'famille', 'section', 'carte', 'menu'],
    sous_categorie:  ['sous_categorie', 'souscategorie', 'sous_famille', 'subcategory', 'sub_category', 'sous_section', 'sous_menu'],
    prix_mad:        ['prix_mad', 'prix', 'price', 'pv', 'prix_vente', 'prix_de_vente', 'prix_vente_ttc', 'prix_de_vente_ttc', 'prix_ttc',
                      'prix_unitaire', 'prix_unitaire_ttc', 'prix_public', 'tarif', 'selling_price', 'sale_price', 'unit_price'],
    description:     ['description', 'desc', 'details', 'detail', 'ingredients', 'composition'],
    disponible:      ['disponible', 'dispo', 'available', 'actif', 'en_vente', 'statut'],
  };

  /* Trois passes, chacune ne prend qu'une colonne libre :
       1. le nom exact (« Prix ») ;
       2. le nom sans son unité (« Prix (DH) », « Prix TTC (MAD) ») ;
       3. un nom connu suivi d'une précision (« Nom du plat », « Quantité en
          stock », « Désignation article ») : le plus long nom connu gagne, si
          bien que « Prix d'achat HT » va au coût, jamais au prix de vente.
     Un « HT » n'est jamais lu comme prix de vente (voir prix_mad), et une
     colonne de promotion ou d'achat non plus. */
  const UNIT_TAIL = /_(?:mad|dhs?|dirhams?|eur|euros?|ttc|en_mad|en_dh)$/;
  const stripUnit = (h) => { let p; do { p = h; h = h.replace(UNIT_TAIL, ''); } while (h && h !== p); return h; };
  const NOT_PRICE = /achat|revient|fournisseur|promo|solde|remise|barre|ancien|cout|(^|_)ht$/;
  function mapColumns(header, spec) {
    const idx = {}, used = new Set();
    const canons = Object.keys(spec);
    for (const form of [(h) => h, stripUnit]) {
      canons.forEach((canon) => {
        if (idx[canon] != null) return;
        for (let i = 0; i < header.length; i++) {
          if (used.has(i) || !header[i]) continue;
          if (spec[canon].includes(form(header[i]))) { idx[canon] = i; used.add(i); return; }
        }
      });
    }
    for (let i = 0; i < header.length; i++) {
      if (used.has(i) || !header[i]) continue;
      const h = stripUnit(header[i]);
      let best = null, len = 0;
      canons.forEach((canon) => {
        if (idx[canon] != null) return;
        if (canon === 'prix_mad' && NOT_PRICE.test(h)) return;
        spec[canon].forEach((a) => { if (a.length >= 3 && a.length > len && h.startsWith(a + '_')) { best = canon; len = a.length; } });
      });
      if (best) { idx[best] = i; used.add(i); }
    }
    return idx;
  }
  /* Un titre au-dessus des en-têtes (« Carte Jon's Burgers », une ligne vide) :
     la ligne d'en-tête est la première des dix qui nomme la colonne voulue. */
  function withHeader(parsed, spec, must) {
    if (mapColumns(parsed.header, spec)[must] != null || !parsed.all) return parsed;
    for (let k = 1; k < Math.min(parsed.all.length - 1, 10); k++) {
      const header = parsed.all[k].map(normKey);
      if (mapColumns(header, spec)[must] != null) {
        return Object.assign({}, parsed, { headerRaw: parsed.all[k], header, rows: parsed.all.slice(k + 1), skip: k });
      }
    }
    return parsed;
  }
  const cell = (row, i) => (i == null ? '' : String(row[i] == null ? '' : row[i]).trim());

  /* ───────────────── BOUTIQUE: analyse (read-only) ────────────────────────
   * One CSV row describes one (produit, variante, code-barres) triple, exactly
   * as exportCsv writes it — so a product with 2 couleurs × 2 tailles and a code
   * on each occupies 4 lines. Rows are grouped back into products by name. */
  function analyseBoutique(parsed) {
    const CAT = window.KiwiBoutiqueCatalog;
    if (!CAT) return { ok: false, error: 'catalogue-absent' };

    const cols = shopCols(), tree = cols !== BOUTIQUE_COLS;
    parsed = withHeader(parsed, cols, 'produit');
    const idx = mapColumns(parsed.header, cols);
    if (idx.produit == null) {
      return { ok: false, error: 'colonne-produit', headerRaw: parsed.headerRaw };
    }

    const existing = CAT.listProducts({ includeArchived: true });
    const prodByName = new Map(existing.map((p) => [keyName(p.name), p]));
    const catByName = new Map(CAT.listCategories().map((c) => [keyName(c.name), c]));
    const palette = CAT.colors();
    const colorByLabel = new Map(palette.map((c) => [keyName(c.label), c]));

    const issues = [];
    const groups = new Map();     // keyName(produit) → group
    const newCategories = [], newSubs = new Set(), newSuppliers = new Set();
    const seenCodes = new Map();  // code → { line, product }

    parsed.rows.forEach((row, i) => {
      const line = i + 2 + (parsed.skip || 0);   // 1-based, under its header line
      const name = cell(row, idx.produit);
      if (!name) { issues.push({ line, level: 'skip', msg: tx('ligne sans nom d\'article', 'row with no item name', 'سطر بلا اسم صنف') }); return; }

      const gk = keyName(name);
      let g = groups.get(gk);
      if (!g) {
        g = {
          name, existing: prodByName.get(gk) || null,
          categoryName: '', priceMAD: NaN, cost: NaN, variants: [], lines: [],
        };
        groups.set(gk, g);
      }
      g.lines.push(line);

      /* Product-level fields: first non-empty value wins, so repeating the
         price on every line of a product (what most exports do) is fine, and
         leaving it blank on continuation lines is fine too. */
      let catName = cell(row, idx.categorie);
      if (tree) {
        /* « Boissons › Eau » dans une seule colonne, ou deux colonnes. Un nom qui
           est déjà une sous-catégorie retrouve son rayon. */
        let subName = cell(row, idx.sous_categorie); const cut = /^(.+?)\s*[›>]\s*(.+)$/.exec(catName), all = CAT.listCategories();
        if (cut) { catName = cut[1]; subName = subName || cut[2]; }
        if (!catName && subName && !g.categoryName) { const now = g.existing && shelf.topId(CAT, g.existing.categoryId); catName = now ? all.find((c) => c.id === now).name : subName; if (!now) subName = ''; }
        const known = !subName && catName && !shelf.tops(CAT).some((c) => keyName(c.name) === keyName(catName)) && all.find((c) => keyName(c.name) === keyName(catName));
        if (known) { subName = known.name; catName = all.find((c) => c.id === known.parentId).name; }
        if (subName && !g.subName) { g.subName = subName; const top = shelf.tops(CAT).find((c) => keyName(c.name) === keyName(catName)); if (!top || !shelf.kids(CAT, top.id).some((c) => keyName(c.name) === keyName(subName))) newSubs.add(keyName(catName) + '\u0000' + keyName(subName)); }
        const sup = cell(row, idx.fournisseur);
        if (sup && !g.supplierName) { g.supplierName = sup; if (!shelf.supplierList().some((s) => keyName(s.name) === keyName(sup))) newSuppliers.add(keyName(sup)); }
      }
      if (catName && !g.categoryName) {
        g.categoryName = catName;
        if (!catByName.has(keyName(catName)) && !newCategories.some((n) => keyName(n) === keyName(catName))) {
          newCategories.push(catName);
        }
      }
      const rawPrice = cell(row, idx.prix_mad);
      if (rawPrice && !isFinite(g.priceMAD)) {
        const p = num(rawPrice);
        if (isFinite(p)) g.priceMAD = p;
        else issues.push({ line, level: 'warn', code: 'prix', msg: tx('prix illisible (« ' + rawPrice + ' ») · ignoré', 'unreadable price ("' + rawPrice + '") · ignored', 'سعر غير مقروء ("' + rawPrice + '") · تم تجاهله') });
      }
      if (market() && g.soldBy == null && idx.vendu_par != null) g.soldBy = soldByOf(cell(row, idx.vendu_par));
      if (market() && g.noReturn == null && idx.repris != null) g.noReturn = noReturnOf(cell(row, idx.repris));
      const rawCost = cell(row, idx.cout);
      if (rawCost && !isFinite(g.cost)) {
        const c = num(rawCost);
        if (isFinite(c)) g.cost = c;
        else issues.push({ line, level: 'warn', msg: tx('coût d\'achat illisible (« ' + rawCost + ' ») · ignoré', 'unreadable cost price ("' + rawCost + '") · ignored', 'سعر الشراء غير مقروء ("' + rawCost + '") · تم تجاهله') });
      }

      /* Variant: couleur × taille. A shop with no colours or no sizes still
         works — the variant collapses to a single "TU" line. */
      const colorLabel = cell(row, idx.couleur) || 'Sans couleur';
      const hit = colorByLabel.get(keyName(colorLabel));
      const size = cell(row, idx.taille) || 'TU';

      /* IDENTITY, not appearance. The colour column now carries the general
         FAMILY a merchant reads ("Bleu"), while the variant it came from may be
         stored under a finer id ("nuit", "navy"). Matching on the family alone
         would make a re-imported export create a second Bleu variant beside the
         one it was exported from — the catalogue would double on every
         export → corriger dans Excel → réimporter loop.
         So identity is resolved from the most precise thing the row carries:
           1. its code-barres, which names exactly one variant and cannot be
              confused with another;
           2. failing that, the nuance originally saisie, matched against the
              variants of this product at this size;
         and only then the colour family. Each rule demands an exact prior
         match, so two genuinely different variants are never merged. */
      let rowCode = cell(row, idx.code_barres);
      /* « 6,11123E+12 » : Excel a écrit le code-barres en notation scientifique
         et perdu ses derniers chiffres. Importé tel quel, il ne se scannerait
         jamais : on le dit, et la ligne entre sans code. */
      if (/^\d+(?:[.,]\d+)?e[+]?\d+$/i.test(rowCode)) {
        issues.push({ line, level: 'warn', code: 'barcode-scientific', msg: tx('code-barres abîmé par Excel (« ' + rowCode + ' ») · ignoré : mettez la colonne au format Texte, puis enregistrez de nouveau', 'barcode damaged by Excel ("' + rowCode + '") · ignored: set the column to Text format, then save again', 'رمز شريطي أفسده Excel ("' + rowCode + '") · تم تجاهله: اجعل العمود بصيغة نص ثم احفظ من جديد') });
        rowCode = '';
      }
      const rowShade = cell(row, idx.couleur_saisie);
      let colorId = hit ? hit.id : market() && normKey(colorLabel) === 'sans_couleur' ? 'unique' : (normKey(colorLabel) || 'sans_couleur');
      const priorVariants = g.existing ? CAT.listVariants(g.existing.id) : [];
      const sameSize = priorVariants.filter((x) => keyName(x.size) === keyName(size));
      let owned = null;
      if (rowCode) {
        const byCode = CAT.findByBarcode(rowCode);
        if (byCode && byCode.product && keyName(byCode.product.name) === gk) owned = byCode.variant;
      }
      if (!owned && rowShade) {
        owned = sameSize.find((x) => keyName(x.colorSource || '') === keyName(rowShade)) || null;
      }
      if (owned) colorId = owned.colorId;
      const rawStock = cell(row, idx.stock);
      /* Une quantité fractionnaire n'est pas arrondie : la boutique compte en
         unités entières (décision wave Q). La ligne garde son stock actuel et le
         dit, au lieu de faire de 1,5 un 2 sans un mot. */
      const fraction = rawStock !== '' && isFinite(num(rawStock)) && !Number.isInteger(num(rawStock));
      const fractionStock = fraction && !g.soldBy;   // 12,5 kg de tomates : arrondi au kilo, et on le dit
      if (fraction && g.soldBy) issues.push({ line, level: 'warn', code: 'stock-rounded', msg: tx('stock « ' + rawStock + ' » arrondi à ' + Math.round(num(rawStock)), 'stock "' + rawStock + '" rounded to ' + Math.round(num(rawStock)), 'المخزون "' + rawStock + '" قُرّب إلى ' + Math.round(num(rawStock))) });
      if (fractionStock) {
        issues.push({ line, level: 'warn', code: 'stock-fraction', msg: tx('stock fractionnaire (« ' + rawStock + ' ») · refusé, la boutique compte en unités entières ; pour le poids, utilisez le module Épicerie ou Stock', 'fractional stock ("' + rawStock + '") · refused, the shop counts whole units; for weighed goods, use the Grocery or Stock module', 'مخزون كسري ("' + rawStock + '") · مرفوض، المتجر يعدّ وحدات كاملة؛ للمنتجات بالوزن استعمل وحدة البقالة أو المخزون') });
      }
      /* Un compte sous zéro (-1 : une pièce vendue de plus que reçue) se garde
         tel quel, comme l'ancienne caisse l'affiche (owner, 23/11/2026). */
      const stockGiven = rawStock !== '' && !fractionStock && Number.isFinite(num(rawStock));
      const stock = stockGiven ? Math.round(num(rawStock)) : null;
      if (rawStock !== '' && !Number.isFinite(num(rawStock))) {
        issues.push({ line, level: 'warn', msg: tx('stock illisible (« ' + rawStock + ' ») · ignoré', 'unreadable stock ("' + rawStock + '") · ignored', 'مخزون غير مقروء ("' + rawStock + '") · تم تجاهله') });
      }

      const vk = colorId + '\u0000' + keyName(size);
      let v = g.variants.find((x) => x.key === vk);
      if (!v) {
        v = { key: vk, colorId, colorLabel: hit ? hit.label : colorLabel, size, stock, stockGiven, barcodes: [], line };
        g.variants.push(v);
      } else if (stockGiven && !v.stockGiven) {
        v.stock = stock; v.stockGiven = true;
      }

      /* Code-barres. Conflicts are reported and skipped, never reassigned: a
         code already printed on another article's labels must not silently
         start resolving to this one. */
      const code = rowCode;
      if (code) {
        /* The key must name the PRODUCT as well as the variant: two different
           articles both in "Noir · TU" share a variant key, and comparing on
           that alone made a code repeated across them look like the same
           variant twice — dropped without a word to the merchant. */
        const vkFull = gk + '|' + vk;
        const dupInFile = seenCodes.get(code);
        if (dupInFile && dupInFile.vk !== vkFull) {
          issues.push({ line, level: 'warn', msg: tx('code-barres ' + code + ' déjà utilisé ligne ' + dupInFile.line + ' · ignoré ici', 'barcode ' + code + ' already used on row ' + dupInFile.line + ' · ignored here', 'الرمز الشريطي ' + code + ' مستخدم مسبقاً في السطر ' + dupInFile.line + ' · تم تجاهله هنا') });
        } else if (!dupInFile) {
          seenCodes.set(code, { line, vk: vkFull });
          const owner = CAT.findByBarcode(code);
          if (owner) {
            const sameArticle = keyName(owner.product && owner.product.name) === gk
              && owner.variant.colorId === colorId && keyName(owner.variant.size) === keyName(size);
            if (sameArticle) v.barcodes.push({ code, type: cell(row, idx.type), already: true });
            else issues.push({ line, level: 'warn', msg: tx('code-barres ' + code + ' appartient déjà à « ' + ((owner.product && owner.product.name) || '?') + ' » · ignoré', 'barcode ' + code + ' already belongs to "' + ((owner.product && owner.product.name) || '?') + '" · ignored', 'الرمز الشريطي ' + code + ' يخص مسبقاً الصنف "' + ((owner.product && owner.product.name) || '?') + '" · تم تجاهله') });
          } else {
            v.barcodes.push({ code, type: cell(row, idx.type), already: false });
          }
        }
      }
    });

    /* Counts, computed against the real catalogue so the numbers on the
       confirmation screen are the numbers that will actually happen. */
    const products = [...groups.values()];
    let newVariants = 0, updatedVariants = 0, newCodes = 0, missingCodes = 0;
    const priceIssueLines = new Set(issues.filter((x) => x.code === 'prix').map((x) => x.line));
    products.forEach((g) => {
      const have = g.existing ? CAT.listVariants(g.existing.id) : [];
      g.variants.forEach((v) => {
        const found = have.find((x) => x.colorId === v.colorId && keyName(x.size) === keyName(v.size));
        v.isNew = !found;
        if (!g.existing && !isFinite(g.priceMAD)) return; // refusé : rien de lui ne sera écrit, rien de lui n'est annoncé
        if (found) updatedVariants++; else newVariants++;
        v.barcodes.forEach((b) => { if (!b.already) newCodes++; });
        const willHaveCode = v.barcodes.length || (found && found.barcodes && found.barcodes.length);
        if (!willHaveCode) missingCodes++;
      });
      /* Infer the size family so the variant matrix offers the right presets:
         all-numeric 35-48 reads as pointures, a lone TU as an accessory. */
      const sizes = g.variants.map((v) => String(v.size).toUpperCase());
      g.kind = sizes.every((s) => /^\d{2}$/.test(s) && +s >= 35 && +s <= 48) ? 'pointure'
        : (sizes.every((s) => s === 'TU') ? 'tu' : 'taille');
      if (!g.existing && !isFinite(g.priceMAD) && !g.lines.some((line) => priceIssueLines.has(line))) {
        issues.push({ line: g.lines[0], level: 'warn', msg: tx('prix manquant · produit refusé à l’import', 'missing price · item rejected on import', 'السعر مفقود · رُفض الصنف عند الاستيراد') });
      }
    });

    return {
      ok: true, kind: 'boutique', idx, delimiter: parsed.delimiter,
      headerRaw: parsed.headerRaw, products, newCategories, issues,
      counts: {
        rows: parsed.rows.length,
        newProducts: products.filter((g) => !g.existing && isFinite(g.priceMAD)).length,
        refusedProducts: products.filter((g) => !g.existing && !isFinite(g.priceMAD)).length,
        updatedProducts: products.filter((g) => g.existing).length,
        newVariants, updatedVariants, newCodes, missingCodes,
        newCategories: newCategories.length, newSubs: newSubs.size, newSuppliers: newSuppliers.size,
        skipped: issues.filter((x) => x.level === 'skip').length,
      },
    };
  }

  /* ───────────────── BOUTIQUE: apply (writes) ───────────────── */
  function applyBoutique(plan, opts) {
    opts = opts || {};
    const CAT = window.KiwiBoutiqueCatalog;
    const res = { products: 0, variants: 0, codes: 0, generated: 0, failed: [] };
    if (!CAT || !plan || !plan.ok) return res;
    /* One import, one catalogue write and one redraw. Each product, variant
       and barcode used to rewrite the whole catalogue and redraw the till. */
    if (CAT.batch && !opts._inBatch) return CAT.batch(() => applyBoutique(plan, Object.assign({}, opts, { _inBatch: true })));

    // Categories first, so every product can point at a real one.
    const catId = new Map(CAT.listCategories().map((c) => [keyName(c.name), c.id]));
    plan.newCategories.forEach((name) => {
      try { const c = CAT.addCategory(name); if (c) catId.set(keyName(name), c.id); }
      catch (_) { res.failed.push(tx('catégorie ', 'category ', 'الفئة ') + name); }
    });

    /* Où ranger, qui livre : créés une fois, quel que soit le nombre d'articles. */
    const placed = new Map(), once = (k, make) => { if (!placed.has(k)) placed.set(k, make()); return placed.get(k); };
    const shelfOf = (g) => {
      const top = once('a' + keyName(g.categoryName), () => shelf.ensureAisle(CAT, g.categoryName));
      if (g.subName) return once('s' + top + '\u0000' + keyName(g.subName), () => shelf.ensureSub(CAT, top, g.subName));
      return g.existing && shelf.topId(CAT, g.existing.categoryId) === top ? g.existing.categoryId : top;   // le fichier ne dit rien de la sous-catégorie : elle reste
    };
    plan.products.forEach((g) => {
      try {
        const wantCat = !g.categoryName ? null : market() && shelf ? shelfOf(g) : catId.get(keyName(g.categoryName));
        const wantSup = g.supplierName && shelf && (g.existing || isFinite(g.priceMAD)) ? once('f' + keyName(g.supplierName), () => shelf.ensureSupplier(g.supplierName)) : '';
        let prod = g.existing;
        if (prod) {
          const patch = {};
          if (isFinite(g.priceMAD) && +prod.priceMAD !== g.priceMAD) patch.priceMAD = g.priceMAD;
          /* Même discipline que le stock : on n'écrit le coût que si le fichier
             en porte un, sinon un tarif sans colonne de coût remettrait à zéro
             celui que la boutique a déjà saisi. */
          if (isFinite(g.cost) && +prod.cost !== g.cost) patch.cost = g.cost;
          if (wantCat && prod.categoryId !== wantCat) patch.categoryId = wantCat;
          if (wantSup && prod.supplierId !== wantSup) patch.supplierId = wantSup;
          if (g.soldBy != null && g.soldBy !== (prod.soldBy || '')) patch.soldBy = g.soldBy;
          if (g.noReturn != null && g.noReturn !== prod.noReturn) patch.noReturn = g.noReturn;
          if (Object.keys(patch).length) CAT.updateProduct(prod.id, patch);
        } else {
          /* A missing price is not a free product. Explicit 0 remains valid. */
          if (!isFinite(g.priceMAD)) { res.failed.push(g.name + tx(' · prix manquant ou illisible, produit non créé', ' · missing or unreadable price, item not created', ' · السعر مفقود أو غير مقروء، لم يُنشأ الصنف')); return; }
          prod = CAT.addProduct({
            name: g.name,
            categoryId: wantCat || null, ...(wantSup ? { supplierId: wantSup } : {}),
            priceMAD: g.priceMAD,
            cost: isFinite(g.cost) ? g.cost : 0,
            kind: g.kind || 'taille', ...(g.soldBy ? { soldBy: g.soldBy } : {}), ...(g.noReturn != null ? { noReturn: g.noReturn } : {}),
          });
          res.products++;
        }
        if (!prod) { res.failed.push(g.name); return; }

        g.variants.forEach((v) => {
          /* addVariant de-dupes on couleur+taille and only touches the stock
             when we pass one — a file with no stock column must never zero the
             stock the merchant has already counted in Kiwi. */
          const data = { productId: prod.id, colorId: v.colorId, colorLabel: v.colorLabel, size: v.size };
          if (v.stockGiven) data.stock = v.stock;
          const variant = CAT.addVariant(data);
          if (!variant) { res.failed.push(g.name + ' · ' + v.colorLabel + ' ' + v.size); return; }
          if (v.isNew) res.variants++;

          v.barcodes.forEach((b) => {
            if (b.already) return;
            const r = CAT.attachBarcode(variant.id, b.code, { type: b.type || 'imported' });
            if (r && r.ok) res.codes++;
          });
          if (opts.generateMissing && !(variant.barcodes && variant.barcodes.length)) {
            if (CAT.generateBarcode(variant.id)) res.generated++;
          }
        });
      } catch (e) { res.failed.push(g.name); }
    });
    return res;
  }

  /* ───────────────── CARTE: analyse + apply ─────────────────
   * The restaurant carte is flatter than a boutique inventory: no variants, no
   * code-barres. Items are keyed by name within a category, so re-importing a
   * corrected file updates prices instead of duplicating the menu. */
  function analyseMenu(parsed) {
    const MS = window.KiwiMenuStore;
    if (!MS) return { ok: false, error: 'carte-absente' };

    parsed = withHeader(parsed, MENU_COLS, 'article');
    const idx = mapColumns(parsed.header, MENU_COLS);
    if (idx.article == null) return { ok: false, error: 'colonne-article', headerRaw: parsed.headerRaw };

    const cats = MS.categories() || [];
    const catByName = new Map(cats.map((c) => [keyName(c.name), c]));
    const items = MS.items() || [];
    const itemKey = (name, catName) => keyName(name) + '\u0000' + keyName(catName);
    const itemIndex = new Map();
    items.forEach((it) => {
      const c = cats.find((x) => x.id === it.catId);
      itemIndex.set(itemKey(it.name, c ? c.name : ''), it);
    });

    const issues = [];
    const rows = [];
    const newCategories = [];
    const newSubs = [];

    parsed.rows.forEach((row, i) => {
      const line = i + 2 + (parsed.skip || 0);
      const name = cell(row, idx.article);
      if (!name) { issues.push({ line, level: 'skip', msg: tx('ligne sans nom d\'article', 'row with no item name', 'سطر بلا اسم صنف') }); return; }

      const catName = cell(row, idx.categorie);
      const subName = cell(row, idx.sous_categorie);
      const rawPrice = cell(row, idx.prix_mad);
      const price = num(rawPrice);
      const priceUnreadable = !!rawPrice && !isFinite(price);
      /* Un prix illisible n'est pas un prix de 0 : « 12 dh ?? » ne doit ni
         offrir un plat ni écraser le prix qu'il a déjà. Un article existant
         garde son prix ; un article nouveau n'est pas créé (même règle que la
         boutique : jamais un produit gratuit par accident). */
      const existingForPrice = itemIndex.get(itemKey(name, catName)) || null;
      if (priceUnreadable && !existingForPrice) {
        issues.push({ line, level: 'skip', msg: tx('prix illisible (« ' + rawPrice + ' ») · article non créé', 'unreadable price ("' + rawPrice + '") · item not created', 'سعر غير مقروء ("' + rawPrice + '") · لم يُنشأ الصنف') });
        return;
      }
      /* Une case de prix VIDE n'est pas non plus un prix de 0 (le scan de carte
         laisse vide ce qu'il n'a pas su lire) : un nouvel article sans prix
         n'est pas créé ; un 0 écrit explicitement reste valable. */
      if (!rawPrice && !existingForPrice) {
        issues.push({ line, level: 'skip', msg: tx('prix manquant · article non créé', 'missing price · item not created', 'السعر مفقود · لم يُنشأ الصنف') });
        return;
      }
      if (priceUnreadable) {
        issues.push({ line, level: 'warn', msg: tx('prix illisible (« ' + rawPrice + ' ») · prix actuel conservé', 'unreadable price ("' + rawPrice + '") · current price kept', 'سعر غير مقروء ("' + rawPrice + '") · أُبقي السعر الحالي') });
      }
      if (catName && !catByName.has(keyName(catName)) && !newCategories.some((n) => keyName(n) === keyName(catName))) {
        newCategories.push(catName);
      }
      if (catName && subName) {
        const c = catByName.get(keyName(catName));
        const has = c && (c.sub || []).some((s) => keyName(s.name) === keyName(subName));
        const key = keyName(catName) + '\u0000' + keyName(subName);
        if (!has && !newSubs.some((s) => s.key === key)) newSubs.push({ key, catName, subName });
      }

      const existing = itemIndex.get(itemKey(name, catName)) || null;
      rows.push({
        line, name, catName, subName,
        price: isFinite(price) ? Math.max(0, price) : (existing && isFinite(+existing.price) ? +existing.price : 0),
        priceGiven: !!rawPrice && isFinite(price),
        desc: cell(row, idx.description),
        /* Un article existant ne change de disponibilité que si le fichier le
           met EXPLICITEMENT en rupture : un réimport ne rallume jamais ce que
           le commerçant a éteint à la main. */
        avail: existing
          ? (bool(cell(row, idx.disponible), null) === false ? false : existing.avail !== false)
          : bool(cell(row, idx.disponible), true),
        existing,
      });
    });

    return {
      ok: true, kind: 'menu', idx, delimiter: parsed.delimiter,
      headerRaw: parsed.headerRaw, rows, newCategories, newSubs, issues,
      counts: {
        rows: parsed.rows.length,
        newItems: rows.filter((r) => !r.existing).length,
        updatedItems: rows.filter((r) => r.existing).length,
        newCategories: newCategories.length,
        newSubs: newSubs.length,
        skipped: issues.filter((x) => x.level === 'skip').length,
      },
    };
  }

  function applyMenu(plan) {
    const MS = window.KiwiMenuStore;
    const res = { items: 0, updated: 0, cats: 0, subs: 0, failed: [] };
    if (!MS || !plan || !plan.ok) return res;

    /* addCategory / addSubcategory return the whole store document rather than
       the row they created, so the id is read back by name afterwards. */
    plan.newCategories.forEach((name) => {
      try { MS.addCategory(name); res.cats++; } catch (_) { res.failed.push(tx('catégorie ', 'category ', 'الفئة ') + name); }
    });
    const catId = () => new Map((MS.categories() || []).map((c) => [keyName(c.name), c]));

    plan.newSubs.forEach((s) => {
      try {
        const c = catId().get(keyName(s.catName));
        if (c) { MS.addSubcategory(c.id, s.subName); res.subs++; }
      } catch (_) { res.failed.push(tx('sous-catégorie ', 'subcategory ', 'الفئة الفرعية ') + s.subName); }
    });

    const cmap = catId();
    plan.rows.forEach((r) => {
      try {
        const c = r.catName ? cmap.get(keyName(r.catName)) : null;
        const sub = c && r.subName ? (c.sub || []).find((s) => keyName(s.name) === keyName(r.subName)) : null;
        if (r.existing) {
          const patch = {};
          if (r.priceGiven && +r.existing.price !== r.price) patch.price = r.price;
          if (r.desc && r.existing.desc !== r.desc) patch.desc = r.desc;
          if (r.avail === false && r.existing.avail !== false) patch.avail = false;
          if (sub && r.existing.subId !== sub.id) patch.subId = sub.id;
          if (Object.keys(patch).length) { MS.updateItem(r.existing.id, patch); res.updated++; }
        } else {
          MS.addItem({
            name: r.name, price: r.price, desc: r.desc, avail: r.avail,
            catId: c ? c.id : null, subId: sub ? sub.id : null,
          });
          res.items++;
        }
      } catch (_) { res.failed.push(r.name); }
    });
    return res;
  }

  /* ───────────────── templates ─────────────────
   * Handing the merchant a file with the right headers and one filled line is
   * faster than any documentation, and it removes the commonest failure: a file
   * whose columns we cannot recognise. */
  const TEMPLATES = {
    boutique: 'produit,categorie,couleur,taille,prix_mad,stock,code_barres,type\n'
      + 'Chemise en lin,Chemises,Ivoire,M,320,4,,\n'
      + 'Chemise en lin,Chemises,Ivoire,L,320,2,,\n'
      + 'Chemise en lin,Chemises,Noir,M,320,6,3210000001234,imported\n'
      + 'Babouches brodées,Chaussures,Camel,42,180,3,,\n',
    market: 'produit,categorie,sous_categorie,fournisseur,vendu_par,prix_mad,cout,stock,code_barres,repris\n'
      + 'Eau minérale 1.5 L,Boissons,Eau,Grossiste boissons,piece,6,4.6,48,6111000000050,oui\n'
      + 'Cola 1 L,Boissons,Colas et sodas,Grossiste boissons,piece,9,7.4,36,6111000000067,oui\n'
      + 'Huile de table 1 L,Épicerie,Huiles,Grossiste épicerie,piece,21.5,18.2,24,6111000000012,oui\n'
      + 'Lait entier 1 L,Produits laitiers,Lait,Laiterie,piece,9.5,8.1,40,6111000000029,non\n'
      + 'Tomates,Fruits et légumes,Légumes,Marché de gros,kg,8,5.5,30,,non\n'
      + 'Pain rond,Boulangerie,Pain,,piece,1.5,1.1,60,,non\n',
    menu: 'article,categorie,sous_categorie,prix_mad,description,disponible\n'
      + 'Thé à la menthe,Boissons,Chaudes,12,Gunpowder et menthe fraîche,oui\n'
      + 'Orange pressée,Boissons,Froides,18,Pressée minute,oui\n'
      + 'Msemen miel,Petit-déjeuner,,14,Crêpe feuilletée beurre et miel,oui\n',
  };
  /* A real .xlsx, one value per column: a French Excel reads a comma-separated
     CSV as a single column (19 Dec 2026, a merchant saw « no sub-category »).
     Prices and stock go in as numbers, a barcode stays text. If the workbook
     writer cannot be loaded, the CSV goes out with the « ; » French Excel expects. */
  async function downloadTemplate(kind) {
    const rows = parse(kind !== 'menu' && market() ? TEMPLATES.market : TEMPLATES[kind] || TEMPLATES.boutique).all;
    const numeric = rows[0].map((h) => h === 'prix_mad' || h === 'stock' || h === 'cout');
    const cells = rows.map((r, i) => r.map((c, j) => (i && numeric[j] && c !== '' ? Number(c) : c)));
    let bytes = null;
    try { bytes = await (await import('./sheet-file.mjs?v=2')).sheetBytes(cells, kind === 'menu' ? tx('Carte', 'Menu', 'القائمة') : tx('Inventaire', 'Inventory', 'المخزون')); } catch (_) {}
    const blob = bytes ? new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
      : new Blob(['\ufeff' + rows.map((r) => r.join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'modele-import-' + (kind === 'menu' ? 'carte' : 'inventaire') + (bytes ? '.xlsx' : '.csv');
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  /* ───────────────── styles ───────────────── */
  let cssDone = false;
  function ensureCss() {
    if (cssDone) return; cssDone = true;
    const s = document.createElement('style');
    s.id = 'kiwi-catalog-import-css';
    s.textContent = [
      '.kci-drop{border:1.5px dashed var(--n-300,#d7d3ca);border-radius:14px;padding:26px 18px;text-align:center;background:var(--surface,#fff);transition:border-color .18s,background .18s;cursor:pointer;}',
      '.kci-drop:hover,.kci-drop.over{border-color:var(--atlas,#0B6E4F);background:color-mix(in srgb,var(--atlas,#0B6E4F) 4%,transparent);}',
      '.kci-drop h4{margin:0 0 4px;font-size:15px;font-weight:600;color:var(--ink,#0A0F0D);}',
      '.kci-drop p{margin:0;font-size:12.5px;color:var(--n-600,#6f6c65);line-height:1.5;}',
      '.kci-hint{margin:14px 0 0;font-size:12px;color:var(--n-600,#6f6c65);line-height:1.6;}',
      '.kci-hint code{font-family:var(--mono,ui-monospace,monospace);font-size:11.5px;background:var(--n-100,#f2efe9);padding:1px 5px;border-radius:5px;}',
      '.kci-link{background:none;border:0;padding:0;color:var(--atlas,#0B6E4F);font-weight:600;text-decoration:underline;cursor:pointer;font-size:12px;font-family:inherit;}',
      '.kci-sum{display:grid;grid-template-columns:repeat(auto-fit,minmax(96px,1fr));gap:8px;margin:0 0 14px;}',
      '.kci-kpi{background:var(--n-100,#f2efe9);border-radius:11px;padding:10px 12px;}',
      '.kci-kpi b{display:block;font-size:20px;font-weight:600;color:var(--ink,#0A0F0D);line-height:1.15;}',
      '.kci-kpi span{font-size:11px;color:var(--n-600,#6f6c65);}',
      '.kci-kpi.new b{color:var(--atlas,#0B6E4F);}',
      '.kci-tbl{width:100%;border-collapse:collapse;font-size:12.5px;}',
      '.kci-tbl th{text-align:left;font-weight:600;color:var(--n-600,#6f6c65);font-size:11px;text-transform:uppercase;letter-spacing:.04em;padding:0 8px 6px 0;}',
      '.kci-tbl td{padding:5px 8px 5px 0;border-top:1px solid var(--n-200,#e7e3db);color:var(--ink,#0A0F0D);vertical-align:top;}',
      '.kci-tag{display:inline-block;font-size:11px;font-weight:600;padding:1px 6px;border-radius:5px;background:var(--n-200,#e7e3db);color:var(--n-700,#544f48);}',
      '.kci-tag.new{background:color-mix(in srgb,var(--atlas,#0B6E4F) 14%,transparent);color:var(--atlas,#0B6E4F);}',
      '.kci-tag.warn{background:color-mix(in srgb,#B0613F 16%,transparent);color:#8A4A22;}',
      '.kci-scroll{max-height:210px;overflow:auto;margin:0 0 4px;}',
      '.kci-iss{margin:14px 0 0;padding:11px 13px;border-radius:11px;background:color-mix(in srgb,#B0613F 8%,transparent);font-size:12.5px;color:var(--ink,#0A0F0D);line-height:1.6;}',
      '.kci-iss b{font-weight:600;}',
      '.kci-iss ul{margin:6px 0 0;padding-left:17px;}',
      '.kci-check{display:flex;align-items:flex-start;gap:9px;margin:14px 0 0;font-size:12.5px;color:var(--ink,#0A0F0D);cursor:pointer;line-height:1.5;}',
      '.kci-check input{margin-top:2px;accent-color:var(--atlas,#0B6E4F);}',
      '.kci-where{font-size:11.5px;color:var(--n-600,#6f6c65);margin:0 0 12px;}',
    ].join('\n');
    document.head.appendChild(s);
  }

  /* ───────────────── the modal ───────────────── */
  const LABELS = {
    boutique: {
      get tag() { return tx('INVENTAIRE', 'INVENTORY', 'المخزون'); },
      get title() { return tx('Importer un inventaire', 'Import inventory', 'استيراد المخزون'); },
      cols: 'produit, categorie, couleur, taille, prix_mad, stock, code_barres',
      required: 'produit',
    },
    menu: {
      get tag() { return tx('CARTE', 'MENU', 'القائمة'); },
      get title() { return tx('Importer une carte', 'Import a menu', 'استيراد قائمة'); },
      cols: 'article, categorie, sous_categorie, prix_mad, description, disponible',
      required: 'article',
    },
  };

  function venueLine() {
    try {
      const v = window.KiwiVenue && KiwiVenue.getCurrentVenueData && KiwiVenue.getCurrentVenueData();
      if (v && v.name) return tx('Destination : ', 'Destination: ', 'الوجهة: ') + '<b>' + esc(v.name) + '</b>';
    } catch (_) {}
    return '';
  }

  function open(kind, opts) {
    opts = opts || {}; marketShop = kind === 'boutique' && !!opts.market; shelf = (marketShop && opts.shelf) || null;
    kind = kind === 'menu' ? 'menu' : 'boutique';
    const L = marketShop ? { tag: LABELS.boutique.tag, title: LABELS.boutique.title, required: 'produit', cols: 'produit, categorie, sous_categorie, fournisseur, vendu_par, prix_mad, cout, stock, code_barres, repris' } : LABELS[kind];
    ensureCss();

    if (!window.Kiwi || !Kiwi.modal) {
      toast(tx('Import indisponible', 'Import unavailable', 'الاستيراد غير متاح'), { type: 'warn', desc: tx('Rechargez la page.', 'Reload the page.', 'أعد تحميل الصفحة.') });
      return;
    }

    const m = Kiwi.modal({
      tag: L.tag, title: L.title, width: 620,
      body: '<div data-kci-body></div>',
      foot: '<button class="kb atlas" data-kci-go type="button" disabled style="width:100%;justify-content:center;padding:12px;font-size:15px;opacity:.5;">' + tx('Choisir un fichier', 'Choose a file', 'اختيار ملف') + '</button>',
    });
    const body = m.el.querySelector('[data-kci-body]');
    const go = m.el.querySelector('[data-kci-go]');
    let plan = null;

    /* ── step 1 · pick a file ── */
    function renderPick(err) {
      const where = venueLine();
      body.innerHTML = [
        where ? '<p class="kci-where">' + where + '</p>' : '',
        '<div class="kci-drop" data-kci-drop tabindex="0" role="button">',
        '  <h4>' + tx('Déposez votre fichier Excel ou CSV', 'Drop your Excel or CSV file', 'أفلت ملف Excel أو CSV هنا') + '</h4>',
        '  <p>' + tx('ou cliquez pour le choisir · colonnes reconnues :', 'or click to choose one · recognised columns:', 'أو انقر لاختياره · الأعمدة المعروفة:') + '<br><code>' + esc(L.cols) + '</code></p>',
        '</div>',
        '<input type="file" accept=".xlsx,.xlsm,.xls,.csv,.tsv,.txt,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv,text/plain" hidden data-kci-file />',
        err ? '<div class="kci-iss"><b>' + esc(err) + '</b></div>' : '',
        '<p class="kci-hint">' + tx('Seule la colonne <code>' + esc(L.required) + '</code> est obligatoire. ', 'Only the <code>' + esc(L.required) + '</code> column is required. ', 'العمود <code>' + esc(L.required) + '</code> وحده إلزامي. '),
        tx('Les noms de colonnes sont reconnus en français comme en anglais (<code>prix</code>, <code>price</code>, <code>qte</code>…), ',
          'Column names are recognised in French or English (<code>prix</code>, <code>price</code>, <code>qte</code>…), ',
          'تُعرف أسماء الأعمدة بالفرنسية أو الإنجليزية (<code>prix</code>, <code>price</code>, <code>qte</code>…)، '),
        tx('même avec une unité (<code>Prix (DH)</code>) ou une ligne de titre au-dessus. Fichier .xlsx, ou CSV à virgule, point-virgule ou tabulation, accents compris.<br>',
          'even with a unit (<code>Prix (DH)</code>) or a title line above. An .xlsx file, or a CSV with commas, semicolons or tabs, accents included.<br>',
          'حتى مع وحدة (<code>Prix (DH)</code>) أو سطر عنوان فوقها. ملف ‎.xlsx أو CSV بفاصلة أو فاصلة منقوطة أو علامة جدولة، مع الأحرف المعلّمة.<br>'),
        '<button data-activation=money class="kci-link" data-kci-tpl type="button">' + tx('Télécharger un modèle Excel', 'Download an Excel template', 'تنزيل نموذج Excel') + '</button></p>',
      ].join('');
      go.disabled = true; go.style.opacity = '.5'; go.textContent = tx('Choisir un fichier', 'Choose a file', 'اختيار ملف');
    }

    /* ── step 2 · the plan, before anything is written ── */
    function renderPlan(p) {
      const c = p.counts;
      /* Merged hardening: refused rows are not creations — the created
       * count excludes them (they get their own explicit KPI below). */
      const createdCount = c.newProducts;   // newProducts ne compte déjà que les lignes acceptées
      const kpis = kind === 'boutique' ? [
        ['new', createdCount, plr(createdCount, ['article à créer', 'articles à créer'], ['item to create', 'items to create'], ['صنف سيُنشأ', 'أصناف ستُنشأ'])],
        ['warn', c.refusedProducts || 0, plr(c.refusedProducts || 0, ['article refusé', 'articles refusés'], ['item rejected', 'items rejected'], ['صنف مرفوض', 'أصناف مرفوضة'])],
        ['', c.updatedProducts, plr(c.updatedProducts, ['article à mettre à jour', 'articles à mettre à jour'], ['item to update', 'items to update'], ['صنف سيُحدَّث', 'أصناف ستُحدَّث'])],
        ['new', c.newVariants, plr(c.newVariants, ['variante', 'variantes'], ['variant', 'variants'], ['متغيّر', 'متغيّرات'])],
        ['', c.newCodes, plr(c.newCodes, ['code-barres', 'codes-barres'], ['barcode', 'barcodes'], ['رمز شريطي', 'رموز شريطية'])],
        ['', c.newCategories, plr(c.newCategories, ['catégorie', 'catégories'], ['category', 'categories'], ['فئة', 'فئات'])],
        ...(shelf ? [['', c.newSubs, plr(c.newSubs, ['sous-catégorie', 'sous-catégories'], ['subcategory', 'subcategories'], ['فئة فرعية', 'فئات فرعية'])], ['', c.newSuppliers, plr(c.newSuppliers, ['fournisseur', 'fournisseurs'], ['supplier', 'suppliers'], ['مورد', 'موردون'])]] : []),
      ] : [
        ['new', c.newItems, plr(c.newItems, ['article à créer', 'articles à créer'], ['item to create', 'items to create'], ['صنف سيُنشأ', 'أصناف ستُنشأ'])],
        ['', c.updatedItems, plr(c.updatedItems, ['article à mettre à jour', 'articles à mettre à jour'], ['item to update', 'items to update'], ['صنف سيُحدَّث', 'أصناف ستُحدَّث'])],
        ['', c.newCategories, plr(c.newCategories, ['catégorie', 'catégories'], ['category', 'categories'], ['فئة', 'فئات'])],
        ['', c.newSubs, plr(c.newSubs, ['sous-catégorie', 'sous-catégories'], ['subcategory', 'subcategories'], ['فئة فرعية', 'فئات فرعية'])],
      ];

      const rowsHtml = kind === 'boutique'
        ? p.products.slice(0, 60).map((g) => '<tr><td>' + esc(g.name)
            + (g.existing ? '' : ' <span class="kci-tag new">' + tx('nouveau', 'new', 'جديد') + '</span>')
            + (!g.existing && !isFinite(g.priceMAD) ? ' <span class="kci-tag warn">' + tx('prix manquant · refusé', 'missing price · rejected', 'السعر مفقود · مرفوض') + '</span>' : '') + '</td><td>'
            + esc((g.categoryName || '·') + (g.subName ? ' › ' + g.subName : '')) + (shelf ? '</td><td>' + esc(g.supplierName || '·') : '') + '</td><td>' + esc(mad(g.priceMAD))
            + '</td><td>' + g.variants.length + '</td></tr>').join('')
        : p.rows.slice(0, 60).map((r) => '<tr><td>' + esc(r.name)
            + (r.existing ? '' : ' <span class="kci-tag new">' + tx('nouveau', 'new', 'جديد') + '</span>') + '</td><td>'
            + esc(r.catName || '·') + (r.subName ? ' · ' + esc(r.subName) : '') + '</td><td>'
            + esc(mad(r.price)) + '</td><td>' + (r.avail ? tx('oui', 'yes', 'نعم') : tx('non', 'no', 'لا')) + '</td></tr>').join('');

      const head = kind === 'boutique'
        ? '<tr><th>' + tx('Article', 'Item', 'الصنف') + '</th><th>' + tx('Catégorie', 'Category', 'الفئة') + (shelf ? '</th><th>' + tx('Fournisseur', 'Supplier', 'المورد') : '') + '</th><th>' + tx('Prix', 'Price', 'السعر') + '</th><th>' + tx('Var.', 'Var.', 'المتغيّرات') + '</th></tr>'
        : '<tr><th>' + tx('Article', 'Item', 'الصنف') + '</th><th>' + tx('Catégorie', 'Category', 'الفئة') + '</th><th>' + tx('Prix', 'Price', 'السعر') + '</th><th>' + tx('Dispo', 'Avail.', 'متاح') + '</th></tr>';
      const total = kind === 'boutique' ? c.newProducts + c.updatedProducts : p.rows.length;

      const issues = p.issues.slice(0, 12);
      body.innerHTML = [
        venueLine() ? '<p class="kci-where">' + venueLine() + '</p>' : '',
        '<div class="kci-sum">',
        kpis.map(([k, n, lbl]) => '<div class="kci-kpi ' + k + '"><b>' + n + '</b><span>' + esc(lbl) + '</span></div>').join(''),
        '</div>',
        '<div class="kci-scroll"><table class="kci-tbl"><thead>' + head + '</thead><tbody>' + rowsHtml + '</tbody></table></div>',
        total > 60 ? '<p class="kci-hint">' + (total - 60) + ' ' + tx('autres articles non affichés ici, tous seront importés.', 'more items not shown here, all will be imported.', 'أصناف أخرى غير معروضة هنا، وسيتم استيرادها جميعاً.') + '</p>' : '',
        issues.length ? '<div class="kci-iss"><b>' + p.issues.length + (p.issues.length === 1 ? tx(' ligne à signaler', ' row to review', ' سطر للمراجعة') : tx(' lignes à signaler', ' rows to review', ' أسطر للمراجعة'))
          + '</b><ul>' + issues.map((x) => '<li>' + tx('Ligne ', 'Row ', 'السطر ') + x.line + ' · ' + esc(x.msg) + '</li>').join('')
          + '</ul>' + (p.issues.length > issues.length ? '<p style="margin:6px 0 0;">' + tx('et ' + (p.issues.length - issues.length) + ' autres.', 'and ' + (p.issues.length - issues.length) + ' more.', 'و' + (p.issues.length - issues.length) + ' أخرى.') + '</p>' : '') + '</div>' : '',
        kind === 'boutique' && c.missingCodes
          ? '<label class="kci-check"><input type="checkbox" data-kci-gen /><span>' + tx(c.missingCodes === 1 ? 'Générer un code-barres Kiwi pour celui qui n\'en a pas, pour pouvoir imprimer son étiquette tout de suite.' : 'Générer un code-barres Kiwi pour les ' + c.missingCodes + ' variantes qui n\'en ont pas, pour pouvoir imprimer leurs étiquettes tout de suite.',
              c.missingCodes === 1 ? 'Generate a Kiwi barcode for the one that has none, so you can print its label straight away.' : 'Generate a Kiwi barcode for the ' + c.missingCodes + ' variants that have none, so you can print their labels straight away.',
              'إنشاء رمز شريطي من Kiwi للمتغيّرات التي لا تملك رمزاً وعددها ' + c.missingCodes + '، لتتمكن من طباعة ملصقاتها فوراً.') + '</span></label>'
          : '',
        '<p class="kci-hint">' + tx('Rien n\'est encore enregistré. Les articles déjà présents sont mis à jour, jamais dupliqués.', 'Nothing is saved yet. Items already in Kiwi are updated, never duplicated.', 'لم يُحفظ أي شيء بعد. تُحدَّث الأصناف الموجودة ولا تُكرَّر أبداً.') + '</p>',
      ].join('');

      go.disabled = total === 0; go.style.opacity = total ? '1' : '.5';
      go.textContent = total ? tx('Importer ', 'Import ', 'استيراد ') + total + plr(total, [' article', ' articles'], [' item', ' items'], [' صنف', ' أصناف']) : tx('Aucun article importable', 'No importable items', 'لا توجد أصناف قابلة للاستيراد');
    }

    const ERRORS = {
      'vide': tx('Ce fichier est vide.', 'This file is empty.', 'هذا الملف فارغ.'),
      'une-seule-ligne': tx('Ce fichier ne contient qu\'une ligne d\'en-tête, aucun article.', 'This file only has a header row, no items.', 'يحتوي هذا الملف على سطر العناوين فقط، بلا أصناف.'),
      'colonne-produit': tx('Aucune colonne « produit » (ou article, nom, désignation) n\'a été trouvée.', 'No "produit" column (or article, nom, désignation) was found.', 'لم يُعثر على عمود "produit" (أو article أو nom أو désignation).'),
      'colonne-article': tx('Aucune colonne « article » (ou produit, nom, plat) n\'a été trouvée.', 'No "article" column (or produit, nom, plat) was found.', 'لم يُعثر على عمود "article" (أو produit أو nom أو plat).'),
      'catalogue-absent': tx('Le module inventaire n\'est pas chargé.', 'The inventory module is not loaded.', 'وحدة المخزون غير محمّلة.'),
      'carte-absente': tx('Le module carte n\'est pas chargé.', 'The menu module is not loaded.', 'وحدة القائمة غير محمّلة.'),
    };
    const unreadable = () => tx('Fichier illisible.', 'Unreadable file.', 'الملف غير مقروء.');

    /* CSV (fichier ou texte déjà en mémoire) → analyse → plan à l'écran.
     * Partagé entre le dépôt de fichier et l'entrée directe openMenuWithCsv
     * (scan AI d'un menu) : même analyse, même revue, même chemin d'écriture. */
    function usePlan(csvText) { useParsed(parse(csvText)); }
    function useParsed(parsed) {
      if (!parsed.ok) { plan = null; renderPick(ERRORS[parsed.error] || unreadable()); return; }
      const p = kind === 'boutique' ? analyseBoutique(parsed) : analyseMenu(parsed);
      if (!p.ok) {
        plan = null;
        renderPick((ERRORS[p.error] || unreadable())
          + (p.headerRaw ? tx(' Colonnes lues : ', ' Columns read: ', ' الأعمدة المقروءة: ') + p.headerRaw.join(' · ') : ''));
        return;
      }
      if (!(kind === 'boutique' ? p.products.length : p.rows.length)) {
        plan = null; renderPick(tx('Aucun article exploitable dans ce fichier.', 'No usable items in this file.', 'لا توجد أصناف صالحة في هذا الملف.')); return;
      }
      plan = p;
      renderPlan(p);
      if (opts.scanNotices?.length) body.insertAdjacentHTML('afterbegin', '<p role="status" class="kci-hint">' + opts.scanNotices.map(esc).join('<br>') + '</p>');
    }

    function handleFile(file) {
      if (!file) return;
      /* .xlsx et vieux .xls passent par le lecteur de tableur (27 nov. :
         « Kiwi lit le CSV, pas le .xlsx » arrêtait les commerçants qui
         n'avaient que leur fichier Excel). Numbers et OpenOffice restent à
         exporter. */
      if (/\.(numbers|ods)$/i.test(file.name)) {
        renderPick(tx('Enregistrez ce fichier en .xlsx ou en .csv (Fichier → Exporter), puis redéposez-le.',
          'Save this file as .xlsx or .csv (File → Export), then drop it again.',
          'احفظ هذا الملف بصيغة ‎.xlsx أو ‎.csv (ملف ← تصدير) ثم أعد إفلاته.'));
        return;
      }
      if (/\.(xlsx|xlsm|xls)$/i.test(file.name)) {
        import('./sheet-file.mjs?v=2').then((S) => S.readSheetFile(file).then((r) => {
          if (!r.ok) { renderPick(S.errorText(r.error, lang())); return; }
          useParsed(fromRows(r.rows));
        })).catch(() => renderPick(tx('Ce fichier n\'a pas pu être lu.', 'This file could not be read.', 'تعذّرت قراءة هذا الملف.')));
        return;
      }
      const fr = new FileReader();
      fr.onerror = () => renderPick(tx('Ce fichier n\'a pas pu être lu.', 'This file could not be read.', 'تعذّرت قراءة هذا الملف.'));
      fr.onload = () => usePlan(decodeBytes(fr.result));
      fr.readAsArrayBuffer(file);
    }

    /* Delegated so the two steps can re-render the body freely. */
    m.el.addEventListener('click', (e) => {
      if (e.target.closest('[data-kci-tpl]')) { downloadTemplate(kind); return; }
      if (e.target.closest('[data-kci-drop]')) { m.el.querySelector('[data-kci-file]').click(); return; }
      if (e.target.closest('[data-kci-go]')) {
        if (!plan) { m.el.querySelector('[data-kci-file]').click(); return; }
        const genEl = m.el.querySelector('[data-kci-gen]');
        const r = kind === 'boutique'
          ? applyBoutique(plan, { generateMissing: !!(genEl && genEl.checked) })
          : applyMenu(plan);
        m.close();
        const desc = kind === 'boutique'
          ? [r.products + tx(' articles créés', ' items created', ' أصناف مُنشأة'), r.variants + tx(' variantes', ' variants', ' متغيّرات'), r.codes + tx(' codes-barres', ' barcodes', ' رموز شريطية'),
             r.generated ? r.generated + tx(' codes générés', ' codes generated', ' رموز مُنشأة') : ''].filter(Boolean).join(' · ')
          : [r.items + tx(' articles créés', ' items created', ' أصناف مُنشأة'), r.updated + tx(' mis à jour', ' updated', ' مُحدَّثة'),
             r.cats ? r.cats + tx(' catégories', ' categories', ' فئات') : ''].filter(Boolean).join(' · ');
        toast(tx('Import terminé', 'Import complete', 'اكتمل الاستيراد'), { type: 'success', desc });
        if (r.failed.length) {
          setTimeout(() => toast(r.failed.length + tx(' articles non importés', ' items not imported', ' أصناف لم تُستورد'), {
            type: 'warn', desc: r.failed.slice(0, 3).join(' · '),
          }), 400);
        }
        try { if (typeof opts.onDone === 'function') opts.onDone(r); } catch (_) {}
      }
    });
    m.el.addEventListener('change', (e) => {
      if (e.target.matches('[data-kci-file]')) handleFile(e.target.files && e.target.files[0]);
    });
    m.el.addEventListener('keydown', (e) => {
      if ((e.key === 'Enter' || e.key === ' ') && e.target.closest('[data-kci-drop]')) {
        e.preventDefault(); m.el.querySelector('[data-kci-file]').click();
      }
    });
    ['dragenter', 'dragover'].forEach((n) => m.el.addEventListener(n, (e) => {
      const d = e.target.closest('[data-kci-drop]'); if (!d) return;
      e.preventDefault(); d.classList.add('over');
    }));
    m.el.addEventListener('dragleave', (e) => {
      const d = e.target.closest('[data-kci-drop]'); if (d) d.classList.remove('over');
    });
    m.el.addEventListener('drop', (e) => {
      const d = e.target.closest('[data-kci-drop]'); if (!d) return;
      e.preventDefault(); d.classList.remove('over');
      handleFile(e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]);
    });

    renderPick('');
    if (opts.csvText) usePlan(String(opts.csvText));
    else if (opts.file) handleFile(opts.file); // un fichier déjà choisi à l'installation (« vos données »)
    return m;
  }

  /* ───────────────── public API ───────────────── */
  window.KiwiCatalogImport = {
    // parsing / planning — usable headless (and from tools/check.js)
    parse, analyseBoutique, analyseMenu, applyBoutique, applyMenu,
    // UI
    open, openBoutique: (o) => open('boutique', o), openMenu: (o) => open('menu', o),
    /* Entrée directe pour un CSV déjà construit (scan AI d'un menu) : ouvre la
     * même revue « rien n'est écrit avant confirmation » que le dépôt de fichier. */
    openMenuWithCsv: (csvText, o) => open('menu', Object.assign({}, o, { csvText })),
    downloadTemplate, templates: () => Object.assign({}, TEMPLATES),
    // exposed for tests
    _num: num, _normKey: normKey, _bool: bool, _decode: decodeBytes, _fromRows: fromRows, _mapColumns: mapColumns,
  };
})();
