/* Kiwi · Boutique et Maison · MOUVEMENTS DE STOCK
 * ═══════════════════════════════════════════════════════════════════════════
 * Le catalogue boutique (assets/boutique-catalog.js) sait déjà COMBIEN il reste :
 * un socle plus des mouvements, fusionnés entre appareils. Ce qu'il ne sait pas
 * dire, c'est POURQUOI. Ses mouvements portent un motif de seize caractères, pas
 * d'employé, pas de source, pas d'avant/après — et ils sont REPLIÉS dans le socle
 * au bout de 45 jours, parce qu'un document de catalogue qui grossit sans fin
 * finit par ne plus passer la synchro. Le jour où un commerçant demande où sont
 * passées douze pièces, il n'y a plus rien à lire.
 *
 * Le registre durable, lui, existe déjà aussi : `inventory_movements` en D1
 * (functions/api/inventory/movements.js), append-only, jamais replié, servi par
 * assets/inventory-ledger.js qui écrit en local d'abord et rejoue ensuite. Ce
 * module est le pont entre les deux :
 *
 *   · le CATALOGUE reste la vérité du stock (la caisse et la fusion en dépendent) ;
 *   · le REGISTRE devient la vérité de l'HISTOIRE — type, quantité avant/après,
 *     employé, source, référence, fournisseur, note, horodatage.
 *
 * Et surtout : le catalogue prévient ce module à CHAQUE changement de stock,
 * quelle qu'en soit l'origine (vente, réception, import, comptage, ±1 au
 * comptoir, correction du tableau de bord). Un stock ne peut donc plus bouger
 * sans laisser d'écriture — c'est le crochet `window.KiwiStockJournal`, pas la
 * discipline des appelants, qui le garantit.
 *
 * Le journal s'allume tout seul pour les deux métiers dont le stock EST ce
 * catalogue, « maison » et « boutique » : au chargement (autoAttach), et à la
 * caisse dès qu'elle ouvre son magasin (pos-boutique.js › mount, pos-maison.js).
 * Il ne s'allumait en boutique qu'à la première vente de la journée : trois
 * pièces reçues avant elle entraient au stock sans date ni auteur (25 déc.
 * 2026). Restaurant, hôtel et pressing n'écrivent rien ici. */
(function () {
  'use strict';

  var LEDGER = function () { return window.KiwiInventory || null; };
  var CAT = function () { return window.KiwiBoutiqueCatalog || null; };
  // The same catalog callback also journals Boutique sales and returns. The
  // module field identifies the vertical; it must never label clothing as Maison.
  var moduleType = 'maison';

  /* ── LE VOCABULAIRE ───────────────────────────────────────────────────────
   * Chaque type dit trois choses : le SENS (entrée/sortie), le motif du registre
   * serveur (`reason`, contraint par la liste fermée de movements.js) et le mot
   * que lit le commerçant. `why` est ce que le catalogue écrit dans son propre
   * journal court — c'est par lui qu'on retrouve le type d'un mouvement venu du
   * catalogue (une vente écrite par la caisse, par exemple).
   * `manual: true` = un humain décide. Ces gestes-là demandent une autorisation
   * (voir `may()`), les autres sont la conséquence d'une vente ou d'un scan. */
  var TYPES = [
    // ── entrées ──────────────────────────────────────────────────────────
    { id: 'initial',        dir: 1,  reason: 'opening',         why: 'initial',   label: 'Stock initial',         entry: true },
    { id: 'reception',      dir: 1,  reason: 'receipt',         why: 'reception', label: 'Réception fournisseur', entry: true, supplier: true, manual: true },
    { id: 'reassort',       dir: 1,  reason: 'receipt',         why: 'reassort',  label: 'Réassort',              entry: true, supplier: true, manual: true },
    { id: 'retour-client',  dir: 1,  reason: 'sale-reversal',   why: 'retour',    label: 'Retour client',         entry: true },
    { id: 'remboursement',  dir: 1,  reason: 'sale-reversal',   why: 'remb',      label: 'Remboursement',         entry: true },
    { id: 'transfert-in',   dir: 1,  reason: 'transfer-in',     why: 'transf-in', label: 'Transfert reçu',        entry: true, manual: true },
    { id: 'correction-in',  dir: 1,  reason: 'manual',          why: 'corr+',     label: 'Correction · entrée',   entry: true, manual: true },
    { id: 'comptage-in',    dir: 1,  reason: 'count',           why: 'comptage',  label: 'Comptage · écart positif', entry: true },
    // ── sorties ──────────────────────────────────────────────────────────
    { id: 'vente',          dir: -1, reason: 'sale',            why: 'vente',     label: 'Vente' },
    { id: 'emballage',      dir: -1, reason: 'sale',            why: 'emballage', label: 'Emballage' },   // le sac qui part avec une vente (pos-boutique.js › packOut)
    { id: 'casse',          dir: -1, reason: 'loss',            why: 'casse',     label: 'Article abîmé',         manual: true },
    { id: 'perte',          dir: -1, reason: 'loss',            why: 'perte',     label: 'Perte',                 manual: true },
    { id: 'echantillon',    dir: -1, reason: 'gift',            why: 'echant',    label: 'Échantillon',           manual: true },
    { id: 'usage-interne',  dir: -1, reason: 'staff-meal',      why: 'interne',   label: 'Usage interne',         manual: true },
    { id: 'retour-fourn',   dir: -1, reason: 'supplier-return', why: 'retour-f',  label: 'Retour fournisseur',    supplier: true, manual: true },
    { id: 'transfert-out',  dir: -1, reason: 'transfer-out',    why: 'transf-out', label: 'Transfert envoyé',     manual: true },
    { id: 'correction-out', dir: -1, reason: 'manual',          why: 'corr-',     label: 'Correction · sortie',   manual: true },
    { id: 'comptage-out',   dir: -1, reason: 'count',           why: 'comptage',  label: 'Comptage · écart négatif' },
    { id: 'retrait',        dir: -1, reason: 'manual',          why: 'retrait',   label: 'Supprimé du catalogue' },   // une taille supprimée emporte ses pièces (boutique-catalog-parts.js › tomb)
  ];
  /* Display language: the French `label` above is the captured original; EN and
   * AR come from this table. `label` becomes a live getter so every reader
   * (list rows, search haystack, the manager prompt) follows the current language. */
  /* Le tableau de bord a KiwiI18n ; la caisse écrit sa langue sur la page (caisse-lang.js). */
  var lang = function () { try { return (window.KiwiI18n && window.KiwiI18n.getLang && window.KiwiI18n.getLang()) || String(document.documentElement.lang || 'fr').slice(0, 2); } catch (_) { return 'fr'; } };
  function tx(fr, en, ar) { var l = lang(); return l === 'en' ? en : l === 'ar' ? ar : fr; }
  var LABELS_I18N = {
    'initial':        ['Opening stock', 'المخزون الافتتاحي'],
    'reception':      ['Supplier delivery', 'استلام من المورد'],
    'reassort':       ['Restock', 'إعادة التزويد'],
    'retour-client':  ['Customer return', 'إرجاع من الزبون'],
    'remboursement':  ['Refund', 'استرداد'],
    'transfert-in':   ['Transfer received', 'تحويل مستلم'],
    'correction-in':  ['Correction · in', 'تصحيح · إدخال'],
    'comptage-in':    ['Stocktake · surplus', 'الجرد · فائض'],
    'vente':          ['Sale', 'بيع'],
    'emballage':      ['Packaging', 'تغليف'],
    'casse':          ['Damaged item', 'صنف تالف'],
    'perte':          ['Loss', 'فقدان'],
    'echantillon':    ['Sample', 'عيّنة'],
    'usage-interne':  ['Internal use', 'استخدام داخلي'],
    'retour-fourn':   ['Return to supplier', 'إرجاع إلى المورد'],
    'transfert-out':  ['Transfer sent', 'تحويل مرسل'],
    'correction-out': ['Correction · out', 'تصحيح · إخراج'],
    'comptage-out':   ['Stocktake · shortfall', 'الجرد · عجز'],
    'retrait':        ['Removed from the catalogue', 'حُذف من الكتالوج'],
  };
  TYPES.forEach(function (t) {
    var fr = t.label, tr = LABELS_I18N[t.id];
    if (!tr) return;
    Object.defineProperty(t, 'label', {
      enumerable: true, configurable: true,
      get: function () { return tx(fr, tr[0], tr[1]); },
    });
  });
  var BY_ID = Object.create(null);
  var BY_WHY = Object.create(null);
  TYPES.forEach(function (t) {
    BY_ID[t.id] = t;
    if (!BY_WHY[t.why]) BY_WHY[t.why] = t;
  });

  /* Les mouvements que le catalogue écrit sous un motif à lui. Une réservation
   * de paiement n'est PAS un mouvement de marchandise : elle tient le stock le
   * temps du terminal bancaire et se transforme en vente ou se relâche. Elle
   * n'entre donc pas au registre — sinon chaque paiement carte y laisserait
   * deux lignes contradictoires. */
  var TRANSIENT = { reserve: 1, release: 1 };

  function typeById(id) { return BY_ID[String(id || '')] || null; }
  function types() { return TYPES.slice(); }

  /* Les mêmes gestes sous un autre mot : la page Stock passe au catalogue le
   * motif du registre serveur (assets/stock/state.js), le serveur les siens
   * (comptage approuvé, transfert), l'encaissement au scan le sien. Sans eux,
   * une perte déclarée au tableau de bord se lisait « Correction ». */
  var ALIAS = {
    receipt: 'reception', 'return': 'retour', 'supplier-return': 'retour-fourn', loss: 'perte', expiry: 'perte', gift: 'echantillon',
    'staff-meal': 'usage-interne', count: 'comptage', inventaire: 'comptage', 'vente-scan': 'vente',
  };

  /* Le type d'un mouvement venu du catalogue : le motif d'abord (« vente »,
   * « reception »…), le SENS ensuite. Un motif inconnu reste une correction —
   * jamais une vente, qui mentirait sur la recette. */
  function typeForMove(why, delta) {
    var w = String(why || '').split(' ')[0];
    w = ALIAS[w] || w;
    if (w === 'transfert') return delta > 0 ? BY_ID['transfert-in'] : BY_ID['transfert-out'];
    var t = BY_WHY[w] || BY_ID[w];
    if (t && (delta === 0 || (delta > 0) === (t.dir > 0))) return t;
    if (w === 'comptage') return delta > 0 ? BY_ID['comptage-in'] : BY_ID['comptage-out'];
    if (w === 'reception' && delta < 0) return BY_ID['retour-fourn'];
    return delta > 0 ? BY_ID['correction-in'] : BY_ID['correction-out'];
  }

  /* ── QUI A LE DROIT ───────────────────────────────────────────────────────
   * Le serveur tranche pour de bon (movements.js n'accepte un motif
   * discrétionnaire que du propriétaire, d'un opérateur nommé, ou d'une caisse
   * qui présente un code manager vérifié). Ici on ne fait que ne pas proposer un
   * bouton qui serait refusé. */
  function staff() {
    try { return window.KiwiStaff || null; } catch (_) { return null; }
  }
  function actorName() {
    var p = staff();
    if (p && p.name) return String(p.name).slice(0, 64);
    try {
      var o = window.KiwiCaissePairing && window.KiwiCaissePairing.lastOperator && window.KiwiCaissePairing.lastOperator();
      if (o && o.name) return String(o.name).slice(0, 64);
    } catch (_) {}
    return '';
  }

  function onDashboard() { return !!(window.Kiwi && window.Kiwi.appPage); }
  function may(typeId) {
    var t = typeById(typeId);
    if (!t) return false;
    if (!t.manual) return true;
    if (onDashboard()) return true;             // session propriétaire au tableau de bord
    /* Au comptoir, un gérant peut agir seul ; un caissier peut le demander et
       faire autoriser par un responsable (voir `requestManual`). */
    return true;
  }
  /* Au comptoir, TOUT motif discrétionnaire demande la capacité signée — y
   * compris quand c'est la gérante qui tient la caisse. Ce n'est pas une
   * méfiance : le serveur ne connaît qu'un cookie de caisse, il ne peut pas
   * distinguer qui est devant l'écran, et une écriture qu'il refuserait
   * resterait coincée dans la file. Le code frappé est ce qui prouve la
   * personne, et il ne quitte jamais D1. */
  function needsApproval(typeId) {
    var t = typeById(typeId);
    return !!(t && t.manual && !onDashboard());
  }

  /* ── ÉCRITURE AU REGISTRE ─────────────────────────────────────────────────
   * Un mouvement de catalogue et sa ligne de registre partagent le MÊME id :
   * rejouer deux fois (deux onglets, une fusion, un retour de synchro) n'écrit
   * qu'une ligne, côté navigateur comme côté D1. */
  function ledgerId(moveId) { return 'mz-' + String(moveId || '').slice(0, 70); }

  /* Un produit créé sans couleur (l'écran des tailles, boutique-sizes.js)
   * porte la couleur neutre « unique », rangée sous le libellé « Gris ». La
   * caisse et les étiquettes la taisent ; l'historique l'écrivait (« TU · Gris »,
   * Elham Brand, 22 novembre 2026). Il la tait aussi. */
  function variantLabel(v) {
    if (!v) return '';
    var bits = [];
    if (v.size) bits.push(String(v.size));
    if (v.colorLabel && String(v.colorId || '') !== 'unique') bits.push(String(v.colorLabel));
    return bits.join(' · ');
  }

  /* Ce que le registre garde en propre : tout ce que le serveur ne modélise pas
   * en colonnes (avant/après, type lisible, source, fournisseur, libellés). Les
   * libellés sont recopiés à l'instant du mouvement — un produit renommé ou
   * supprimé six mois plus tard laisse quand même une ligne lisible. */
  function metaFor(entry) {
    var meta = {
      module: moduleType, type: entry.type, before: entry.before, after: entry.after,
      source: entry.source || 'dashboard',
    };
    if (entry.product) meta.product = String(entry.product).slice(0, 80);
    if (entry.categoryId) meta.categoryId = String(entry.categoryId).slice(0, 40);
    if (entry.category) meta.category = String(entry.category).slice(0, 60);
    if (entry.variant) meta.variant = String(entry.variant).slice(0, 60);
    if (entry.size) meta.size = String(entry.size).slice(0, 24);
    if (entry.color) meta.color = String(entry.color).slice(0, 40);
    if (entry.supplier) meta.supplier = String(entry.supplier).slice(0, 80);
    if (entry.wasteReason) meta.wasteReason = String(entry.wasteReason).slice(0, 24);
    if (+entry.expiresAt > 0) meta.expiresAt = Math.round(+entry.expiresAt);   // la date limite du lot reçu
    return meta;
  }

  /* Le crochet du catalogue. Il reçoit TOUT changement de stock — y compris ceux
   * qu'aucun appel de ce module n'a provoqués — et en fait une ligne de registre.
   * Il ne relance jamais le catalogue : pas de boucle possible. */
  function fromCatalog(change) {
    var L = LEDGER();
    if (!L || !change || !change.variant) return null;
    var delta = Math.round(+change.delta || 0);
    if (!delta) return null;
    if (TRANSIENT[String(change.why || '').split(' ')[0]]) return null;
    var cat = CAT();
    var v = change.variant;
    /* getProduct() rend une FICHE (produit + variantes + catégorie), pas le
       produit : lire `.name` dessus donnait une ligne sans nom et sans rayon. */
    var card = null, p = null, c = null;
    try { card = cat && cat.getProduct ? cat.getProduct(v.productId) : null; } catch (_) {}
    p = card ? card.product : null;
    c = card ? card.category : null;
    var t = change.type ? typeById(change.type) : null;
    if (!t) t = typeForMove(change.why, delta);
    var occurred = Math.max(1, Math.round(+change.at || Date.now()));
    var row = {
      id: ledgerId(change.id || ('cat-' + occurred + '-' + v.id)),
      itemId: v.productId, variantId: v.id,
      qty: delta, reason: t.reason,
      unitCost: p && p.cost != null ? +p.cost : null,
      refType: change.refType || (change.ref ? 'sale' : t.id),
      refId: change.ref || '',
      note: String(change.note || '').slice(0, 500),
      actor: String(change.actor || '').slice(0, 100),
      occurredTs: occurred,
      reversalOf: change.reversalOf || '',
      meta: metaFor({
        wasteReason: change.wasteReason,
        type: t.id, before: change.before, after: change.after,
        source: change.source || (onDashboard() ? 'dashboard' : 'caisse'),
        product: p ? p.name : '', categoryId: p ? p.categoryId : '', category: c ? c.name : '',
        variant: variantLabel(v), size: v.size, color: v.colorLabel, supplier: change.supplier, expiresAt: change.until,
      }),
    };
    if (gathered) { gathered.push(row); return row; }
    return L.add(row);
  }

  /* UN GESTE GROUPÉ ÉCRIT SES LIGNES D'UN COUP. Le registre de l'appareil se
   * réécrit en entier à chaque ligne : l'import de deux mille articles aurait figé
   * la page. Le catalogue dit quand un lot commence et finit (batch()). */
  var gathered = null;
  function gather(on) {
    var rows = gathered, L = LEDGER();
    gathered = on ? (rows || []) : null;
    if (on || !rows || !rows.length || !L) return;
    if (!L.addMany(rows)) rows.forEach(function (r) { L.add(r); });
  }

  /* ── LE GESTE MÉTIER ──────────────────────────────────────────────────────
   * Un seul chemin pour « je sors trois pièces pour casse » : on bouge le
   * catalogue, il rappelle `fromCatalog`, le registre reçoit la ligne complète.
   * L'appelant ne compose jamais la ligne lui-même — c'est ce qui empêche un
   * mouvement d'exister sans que le stock ait bougé, et l'inverse. */
  function findVariant(cat, opts) {
    var v = null;
    try { v = (cat.listVariants(opts.productId) || []).find(function (x) { return x.id === opts.variantId; }) || null; } catch (_) {}
    if (!v && opts.variantId && cat._doc) {
      try { v = (cat._doc().variants || []).find(function (x) { return x.id === opts.variantId; }) || null; } catch (_) {}
    }
    return v;
  }

  function record(opts) {
    opts = opts || {};
    var cat = CAT();
    var t = typeById(opts.type);
    if (!cat || !t) return { ok: false, reason: 'type' };
    var qty = Math.abs(Math.trunc(+opts.qty || 0));
    if (!qty) return { ok: false, reason: 'quantite' };
    if (!may(t.id)) return { ok: false, reason: 'non-autorise' };
    var v = findVariant(cat, opts);
    if (!v) return { ok: false, reason: 'variante-introuvable' };
    /* Le vrai compte, sous zéro compris (une pièce vendue « quand même ») : la
     * page disait « 0 → 3 » pour une réception qui menait de −1 à 2.
     * `negative` · une perte constatée s'enregistre même quand le stock affiché
     * ne la couvre pas : la pièce est cassée, le compte passe à −1 et se voit. */
    var before = Math.round(+(v.ledgerStock == null ? v.stock : v.ledgerStock) || 0);
    if (!opts.negative && t.dir < 0 && Math.max(0, before) < qty) return { ok: false, reason: 'stock-insuffisant', before: Math.max(0, before) };
    pending = {
      type: t.id, note: opts.note || '', supplier: opts.supplier || '',
      source: opts.source || (onDashboard() ? 'dashboard' : 'caisse'),
      actor: opts.actor || actorName(), refType: opts.refType || t.id,
      wasteReason: opts.wasteReason || '', reversalOf: opts.reversalOf || '',
    };
    if (opts.negative) { pending.before = before; pending.after = before + t.dir * qty; }
    lastRow = null;
    try {
      cat.adjustStock(v.id, t.dir * qty, t.why, { actor: pending.actor, ref: opts.ref || '' });
    } finally { pending = null; }
    return { ok: true, before: before, after: before + t.dir * qty, type: t.id, row: lastRow };
  }

  /* Le même geste depuis un écran qui n'a pas branché le registre (le journal
   * des pertes du tableau de bord) : branché le temps d'une ligne, puis remis
   * comme il était, pour que la page produits garde son comportement. */
  function recordOnce(vertical, opts) {
    var journal = window.KiwiStockJournal, was = moduleType;
    enable(vertical);
    try { return record(opts); }
    finally { window.KiwiStockJournal = journal; moduleType = was; }
  }

  /* Ce que le geste en cours veut dire, le temps d'un aller-retour dans le
   * catalogue. Le crochet est synchrone : il lit ceci et le repose aussitôt. */
  /* D'où vient le mouvement. « livraison » et « en-ligne » : le serveur les écrit
   * lui-même (functions/api/_stock-lines.js). */
  var SOURCES = {
    caisse: ['Caisse', 'Till', 'الصندوق'], dashboard: ['Tableau de bord', 'Dashboard', 'لوحة القيادة'],
    import: ['Import', 'Import', 'استيراد'], livraison: ['Livraison', 'Delivery', 'التوصيل'], 'en-ligne': ['En ligne', 'Online', 'عبر الإنترنت'],
  };
  function sourceLabel(id) { var s = SOURCES[id]; return s ? tx(s[0], s[1], s[2]) : String(id || ''); }
  /* Sous le nom de l'employé : qui a compté quand un autre a validé, si ce nom est
   * celui que la caisse a écrit sans que le serveur ait pu le vérifier, et si la
   * ligne est arrivée après un comptage plus récent (functions/api/_stock-author.js). */
  function asideOf(by, actor, meta) {
    return [by && by !== actor ? tx('Compté par ', 'Counted by ', 'قام بالجرد: ') + by : '',
      meta.late ? tx('Reçue en retard, non vérifiée', 'Arrived late, not verified', 'وصلت متأخرة ولم يُتحقَّق منها')
        : meta.unproven ? tx('Nom non vérifié', 'Name not verified', 'اسم غير مؤكَّد') : ''].filter(Boolean).join(' · ');
  }
  var pending = null;
  var lastRow = null;   // la ligne de registre que le dernier geste vient d'écrire

  /* ── LECTURE ──────────────────────────────────────────────────────────────
   * Le registre local contient tous les métiers d'un même établissement
   * (l'économat d'un restaurant écrit dans la même table). On ne rend donc que
   * les lignes de ce module. */
  function decorate(row) {
    var meta = (row && row.meta) || {};
    var t = typeById(meta.type) || typeForMove('', +row.qty || 0);
    /* La référence qu'une personne peut lire : le ticket, la commande, l'autre
     * boutique. Le numéro interne d'un comptage ou d'une commande ne dit rien. */
    var ref = String(meta.refLabel || row.refId || '');
    if (!meta.refLabel && /^(?:count:|cnt[_-]|trf[_-]|shopify:|workspace:|manual-count-|import-)|^[0-9a-f]{8}-[0-9a-f]{4}-/.test(ref)) ref = '';
    return {
      id: row.id, at: +row.occurredTs || 0, qty: +row.qty || 0,
      type: t ? t.id : 'correction-in', typeLabel: t ? t.label : '—',
      dir: (+row.qty || 0) >= 0 ? 1 : -1,
      before: meta.before == null ? null : +meta.before,
      after: meta.after == null ? null : +meta.after,
      productId: row.itemId, product: meta.product || '',
      categoryId: meta.categoryId || '', category: meta.category || '',
      variantId: row.variantId, variant: meta.variant || '',
      size: meta.size || '', color: meta.color || '',
      actor: row.actor || '', source: meta.source || '', sourceLabel: sourceLabel(meta.source), supplier: meta.supplier || '',
      ref: ref, note: row.note || '', reason: row.reason,
      by: meta.by || '',              // qui a compté ; `actor` est qui a validé
      unproven: !!meta.unproven,      // un nom que la caisse a écrit et que le serveur n'a pas pu vérifier
      aside: asideOf(meta.by, row.actor, meta),
      pending: !(+row.cursor > 0),
      refused: !!row.blocked,   // le serveur l'a refusée : elle ne quittera jamais cet appareil
    };
  }

  /* `module` est une LECTURE seule : un écran qui veut les lignes d'un autre
   * vertical les nomme ici, sans toucher à `moduleType` et donc sans jamais
   * poser le crochet d'écriture. C'est par là que le tableau de bord boutique
   * lit ce que sa caisse a écrit. Sans argument, rien ne change. */
  function all(module) {
    var L = LEDGER();
    if (!L) return [];
    var want = module || moduleType;
    return L.history().filter(function (r) {
      return r && r.meta && r.meta.module === want;
    }).map(decorate);
  }

  function list(filter) {
    filter = filter || {};
    var q = String(filter.q || '').trim().toLowerCase();
    return all(filter.module).filter(function (m) {
      /* `shared` · LE MIROIR. Une ligne que le serveur a refusée reste sur la
       * tablette qui l'a écrite et n'atteindra jamais le tableau de bord : un
       * écran qui doit montrer la même chose des deux côtés ne la compte pas. */
      if (filter.shared && m.refused) return false;
      if (filter.from && m.at < +filter.from) return false;
      if (filter.to && m.at > +filter.to) return false;
      if (filter.productId && m.productId !== filter.productId) return false;
      if (filter.variantId && m.variantId !== filter.variantId) return false;
      if (filter.categoryId && m.categoryId !== filter.categoryId) return false;
      if (filter.type && m.type !== filter.type) return false;
      if (filter.dir && m.dir !== +filter.dir) return false;
      if (filter.actor && m.actor !== filter.actor) return false;
      if (filter.supplier && m.supplier !== filter.supplier) return false;
      if (filter.source && m.source !== filter.source) return false;
      if (q) {
        var hay = [m.product, m.variant, m.actor, m.supplier, m.ref, m.note, m.typeLabel].join(' ').toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    }).sort(function (a, b) { return b.at - a.at; });
  }

  function productHistory(productId, limit, module) {
    var rows = list({ productId: productId, module: module });
    return limit ? rows.slice(0, limit) : rows;
  }

  /* Les valeurs proposées par les filtres : celles qui existent VRAIMENT dans le
   * journal de ce magasin, jamais une liste théorique. */
  function facets(module, shared) {
    var rows = all(module).filter(function (m) { return !(shared && m.refused); });
    var out = { actors: [], suppliers: [], types: [], categories: [] };
    var seen = { actors: {}, suppliers: {}, types: {}, categories: {} };
    rows.forEach(function (m) {
      if (m.actor && !seen.actors[m.actor]) { seen.actors[m.actor] = 1; out.actors.push(m.actor); }
      if (m.supplier && !seen.suppliers[m.supplier]) { seen.suppliers[m.supplier] = 1; out.suppliers.push(m.supplier); }
      if (m.type && !seen.types[m.type]) { seen.types[m.type] = 1; out.types.push(m.type); }
      if (m.categoryId && !seen.categories[m.categoryId]) {
        seen.categories[m.categoryId] = 1; out.categories.push({ id: m.categoryId, name: m.category || m.categoryId });
      }
    });
    out.actors.sort(); out.suppliers.sort();
    return out;
  }

  function totals(rows) {
    var t = { entries: 0, exits: 0, count: rows.length, pieces: 0 };
    rows.forEach(function (m) {
      if (m.qty > 0) t.entries += m.qty; else t.exits += -m.qty;
      t.pieces += Math.abs(m.qty);
    });
    return t;
  }

  /* ── BRANCHEMENT ──────────────────────────────────────────────────────────
   * Le catalogue n'appelle ce journal que s'il est posé. On ne le pose que pour
   * « maison » et « boutique » : les autres métiers gardent leur comportement. */
  function isBoutique() {
    try { return /^(boutique|epicerie)$/.test(String((window.KiwiStoreTemplates && window.KiwiStoreTemplates.currentTrade && window.KiwiStoreTemplates.currentTrade()) || '').trim().toLowerCase()); } catch (_) { return false; }
  }
  function isMaison() {
    try {
      if (window.KiwiStoreTemplates && window.KiwiStoreTemplates.currentTrade
          && String(window.KiwiStoreTemplates.currentTrade()) === 'maison') return true;
    } catch (_) {}
    try {
      var v = window.KiwiVenue && KiwiVenue.getCurrentVenueData && KiwiVenue.getCurrentVenueData();
      if (v && String(v.subtype || '') === 'maison') return true;
    } catch (_) {}
    try { return String(localStorage.getItem('kiwiBizType') || '') === 'maison'; } catch (_) { return false; }
  }

  function attach() {
    if (window.KiwiStockJournal && window.KiwiStockJournal.__maison) return true;
    window.KiwiStockJournal = {
      __maison: true, gather: gather,
      /* Appelé par assets/boutique-catalog.js APRÈS que le stock a bougé. */
      record: function (change) {
        try {
          if (pending) {
            change = Object.assign({}, change, {
              type: pending.type, note: change.note || pending.note,
              supplier: pending.supplier, source: pending.source,
              actor: change.actor || pending.actor, refType: pending.refType,
              wasteReason: pending.wasteReason, reversalOf: pending.reversalOf,
            }, pending.before == null ? null : { before: pending.before, after: pending.after });
          }
          /* Un geste sans nom est celui de la personne en poste. Au tableau de
             bord, c'est le serveur qui la connaît (_stock-author.js). */
          if (!change.actor) change = Object.assign({}, change, { actor: actorName() });
          /* `record()` lit cette ligne juste après son adjustStock : c'est elle
             que requestManual fait autoriser puis envoie. Rendue sans être
             retenue, le comptoir ne demandait jamais le code responsable et
             chaque mouvement déclaré restait refusé sur la tablette. */
          lastRow = fromCatalog(change);
          return lastRow;
        } catch (_) { return null; }
      },
    };
    return true;
  }
  function enable(vertical) {
    moduleType = vertical === 'boutique' ? 'boutique' : 'maison';
    return attach();
  }
  /* Un tableau de bord peut passer d'une boutique (qui a branché le registre en
     « boutique ») à une Maison : le registre doit alors reparler « maison ». */
  function autoAttach() { if (isMaison() || isBoutique()) { moduleType = isMaison() ? 'maison' : 'boutique'; attach(); } }

  /* ── LE COMPTOIR QUI DÉCLARE UNE CASSE ────────────────────────────────────
   * La file du registre (inventory-ledger.js) poste sans autorisation : un motif
   * discrétionnaire envoyé par une caisse reviendrait en 403 et resterait coincé
   * à retenter toutes les vingt secondes. Un mouvement déclaré au comptoir part
   * donc TOUT DE SUITE, avec la capacité signée par le code du responsable, et
   * on acquitte la file avec le curseur rendu par le serveur.
   * Hors ligne, on refuse : une déclaration de perte qu'on ne peut pas faire
   * autoriser n'est pas une déclaration, et on préfère le dire à l'employé
   * plutôt que de bouger le stock sur la foi d'un accord jamais vérifié. */
  /* `row` peut être une liste : plusieurs lignes, un seul code (requestManualBatch). */
  function pushApproved(row, approval) {
    var L = LEDGER();
    var rows = (Array.isArray(row) ? row : [row]).filter(Boolean);
    if (!L || !rows.length) return Promise.resolve({ ok: false, reason: 'registre' });
    return fetch('/api/inventory/movements', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        merchant: L.merchant(), movements: rows, approval: approval || '',
        terminalId: L.terminalId(),
      }),
    }).then(function (r) { return r.json().then(function (j) { return { status: r.status, j: j }; }); })
      .then(function (res) {
        if (res.status !== 200 || !res.j || !res.j.ok) {
          return { ok: false, reason: (res.j && res.j.error) || ('http-' + res.status) };
        }
        var acc = res.j.accepted || [];
        L.acknowledge(rows.map(function (x, i) {
          var a = acc.find(function (y) { return y && y.id === x.id; }) || acc[i];
          return Object.assign({}, x, { cursor: a ? a.cursor : 1, actor: (a && a.actor) || x.actor });
        }));
        return { ok: true };
      })
      .catch(function () { return { ok: false, reason: 'reseau' }; });
  }

  /* Le geste complet, côté caisse : on prépare le mouvement, on le fait
   * autoriser s'il le faut, on l'envoie. `undo` existe parce que le stock a
   * déjà bougé quand le serveur refuse — on remet alors la marchandise là où
   * elle était, avec un contre-mouvement qui se raconte lui aussi. */
  function undo(result, typeId) {
    var t = typeById(typeId);
    if (!result || !result.ok || !t) return '';
    var r = record({
      variantId: result.row && result.row.variantId, type: t.dir > 0 ? 'correction-out' : 'correction-in',
      qty: Math.abs(result.after - result.before), reversalOf: (result.row && result.row.id) || '',
      note: 'Annulation · autorisation refusée', source: 'caisse',
    });
    return (r.row && r.row.id) || '';
  }

  function requestManual(opts) {
    opts = opts || {};
    var res = record(opts);
    if (!res.ok) return Promise.resolve(res);
    if (!needsApproval(opts.type) || !res.row) return Promise.resolve(res);
    if (typeof window.requireManager !== 'function') return Promise.resolve(res);
    var t = typeById(opts.type);
    return approve(t.label + ' · ' + Math.abs(res.after - res.before) + tx(' pièce(s)', ' piece(s)', ' قطعة'),
      (res.row && (res.row.name || res.row.label)) || t.label, [res.row],
      function () { return [undo(res, opts.type)]; },
      function (who) { return Object.assign({}, res, { approvedBy: who }); });
  }

  /* Le code responsable, une fois, pour les lignes `rows` déjà écrites au
   * catalogue. Refusé, pavé refermé ou serveur qui dit non : `back()` remet la
   * marchandise où elle était. On surveille la fermeture du pavé plutôt qu'un
   * délai fixe — le responsable prend le temps qu'il prend. Pendant ce temps la
   * file les retient : parties seules, elles porteraient le nom du caissier.
   * Un non laisse la paire ici, elle s'annule. Une panne la laisse partir :
   * la première ligne a pu arriver, son annulation doit la suivre. */
  function approve(label, item, rows, back, done) {
    var L = LEDGER(), ids = rows.map(function (r) { return r.id; });
    if (L && L.hold) L.hold(ids);
    function cancel(reason) {
      var undone = (back() || []).filter(Boolean);
      var said = /^(?:non-autorise|reason-forbidden|permission-denied)$/.test(reason);
      if (L && L.release) L.release(ids.concat(undone), said ? 'non-autorise' : '');
      return { ok: false, reason: reason };
    }
    return new Promise(function (resolve) {
      var settled = false;
      if (window.KiwiAuthAct) window.KiwiAuthAct({ kind: 'stock_adjust', key: 'act.stock_adjust', args: { item: item } });
      window.requireManager(label, function () {
        settled = true;
        var mgr = null;
        try { mgr = window.KiwiCaissePairing && window.KiwiCaissePairing.lastManager(); } catch (_) {}
        pushApproved(rows, (mgr && mgr.approval) || '').then(function (out) {
          if (!out.ok) { resolve(cancel(out.reason)); return; }
          if (L && L.release) L.release(ids);
          resolve(done((mgr && mgr.name) || ''));
        });
      }, { kind: 'inventory', movementIds: ids });
      var watch = setInterval(function () {
        if (settled) { clearInterval(watch); return; }
        var modal = document.getElementById('manager-modal');
        if (modal && modal.classList.contains('is-open')) return;
        clearInterval(watch);
        settled = true; resolve(cancel('non-autorise'));
      }, 400);
    });
  }

  /* PLUSIEURS LIGNES, UN SEUL CODE (propriétaire, 2026-11-26) : une réception
   * de douze tailles ne demande pas douze fois le responsable. Tout est vérifié
   * AVANT de toucher au stock (une ligne impossible n'en laisse pas d'autres à
   * moitié faites), puis chaque ligne s'écrit comme `record`, et la capacité
   * signée couvre toutes leurs ids d'un coup (stockProofScope côté serveur).
   * Réponse : { ok, count, pieces, results } ou { ok:false, reason, index }. */
  function requestManualBatch(list) {
    var cat = CAT();
    list = (list || []).filter(function (o) { return o && Math.abs(Math.trunc(+o.qty || 0)) > 0; });
    if (!list.length) return Promise.resolve({ ok: false, reason: 'quantite' });
    var need = Object.create(null);
    for (var i = 0; i < list.length; i++) {
      var o = list[i], t = typeById(o.type);
      if (!cat || !t || !t.manual) return Promise.resolve({ ok: false, reason: 'type', index: i });
      var v = findVariant(cat, o);
      if (!v) return Promise.resolve({ ok: false, reason: 'variante-introuvable', index: i });
      if (t.dir < 0) {
        need[v.id] = (need[v.id] || 0) + Math.abs(Math.trunc(+o.qty));
        var have = Math.max(0, +v.stock || 0);
        if (have < need[v.id]) return Promise.resolve({ ok: false, reason: 'stock-insuffisant', index: i, before: have });
      }
    }
    var done = [];
    for (var j = 0; j < list.length; j++) {
      var r = record(list[j]);
      if (!r.ok) {
        done.forEach(function (x) { undo(x.res, x.type); });
        return Promise.resolve(Object.assign({}, r, { index: j }));
      }
      done.push({ res: r, type: list[j].type });
    }
    var pieces = done.reduce(function (s, x) { return s + Math.abs(x.res.after - x.res.before); }, 0);
    var out = { ok: true, count: done.length, pieces: pieces, results: done.map(function (x) { return x.res; }) };
    var rows = done.map(function (x) { return x.res.row; }).filter(Boolean);
    var asks = list.some(function (x) { return needsApproval(x.type); });
    if (!rows.length || !asks || typeof window.requireManager !== 'function') return Promise.resolve(out);
    var one = list.every(function (x) { return x.type === list[0].type; });
    var label = (one ? typeById(list[0].type).label : tx('Mouvement de stock', 'Stock movement', 'حركة مخزون'))
      + ' · ' + pieces + tx(' pièce(s)', ' piece(s)', ' قطعة');
    return approve(label, label, rows,
      function () { return done.map(function (x) { return undo(x.res, x.type); }); },
      function (who) { return Object.assign({}, out, { approvedBy: who }); });
  }

  window.KiwiMaisonStock = {
    types: types, typeById: typeById, typeForMove: typeForMove,
    record: record, recordOnce: recordOnce, requestManual: requestManual, requestManualBatch: requestManualBatch, pushApproved: pushApproved,
    needsApproval: needsApproval, list: list, all: all, productHistory: productHistory,
    facets: facets, totals: totals, may: may, actorName: actorName,
    enable: enable, isMaison: isMaison, variantLabel: variantLabel, _decorate: decorate, _fromCatalog: fromCatalog,
  };

  autoAttach();
  try {
    if (window.KiwiVenue && window.KiwiVenue.subscribe) window.KiwiVenue.subscribe(autoAttach);
  } catch (_) {}
}());
