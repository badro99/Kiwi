/* Kiwi Inventory Consumption — turns an accepted sale into idempotent stock
 * movements. Services/tips/taxes never consume stock. Complete recipes consume
 * ingredients; other physical products consume their own item identity. */
(function () {
  'use strict';
  /* GENERATED SHARED KiwiRecipeUnits BEGIN */
  /* Copy of functions/api/_rules-recipe-units.js made by tools/build-shared-rules.mjs. Edit the source, then run the tool. */
  var KiwiRecipeUnits = (function () {
    const UNITS = [
      { id: 'mg', label: 'Milligramme (mg)', family: 'mass', factor: 0.001 },
      { id: 'g', label: 'Gramme (g)', family: 'mass', factor: 1 },
      { id: 'kg', label: 'Kilogramme (kg)', family: 'mass', factor: 1000 },
      { id: 'ml', label: 'Millilitre (ml)', family: 'volume', factor: 1 },
      { id: 'cl', label: 'Centilitre (cl)', family: 'volume', factor: 10 },
      { id: 'L', label: 'Litre (L)', family: 'volume', factor: 1000 },
      { id: 'unité', label: 'Unité', family: 'count', factor: 1 },
      { id: 'douzaine', label: 'Douzaine', family: 'package', factor: 1 },
      { id: 'lot', label: 'Lot', family: 'package', factor: 1 },
      { id: 'paquet', label: 'Paquet', family: 'package', factor: 1 },
      { id: 'sachet', label: 'Sachet', family: 'package', factor: 1 },
      { id: 'sac', label: 'Sac', family: 'package', factor: 1 },
      { id: 'boîte', label: 'Boîte', family: 'package', factor: 1 },
      { id: 'carton', label: 'Carton', family: 'package', factor: 1 },
      { id: 'barquette', label: 'Barquette', family: 'package', factor: 1 },
      { id: 'bouteille', label: 'Bouteille', family: 'package', factor: 1 },
      { id: 'canette', label: 'Canette', family: 'package', factor: 1 },
      { id: 'bocal', label: 'Bocal', family: 'package', factor: 1 },
      { id: 'pot', label: 'Pot', family: 'package', factor: 1 },
      { id: 'bidon', label: 'Bidon', family: 'package', factor: 1 },
      { id: 'seau', label: 'Seau', family: 'package', factor: 1 },
      { id: 'fût', label: 'Fût', family: 'package', factor: 1 },
      { id: 'bac', label: 'Bac', family: 'package', factor: 1 },
      { id: 'botte', label: 'Botte', family: 'package', factor: 1 },
      { id: 'caisse', label: 'Caisse', family: 'package', factor: 1 },
      { id: 'plateau', label: 'Plateau', family: 'package', factor: 1 },
      { id: 'rouleau', label: 'Rouleau', family: 'package', factor: 1 },
    ];
    const key = (value) => String(value == null ? '' : value).trim().toLocaleLowerCase('fr').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '');
    const aliases = {
      mg: 'mg', milligramme: 'mg', milligrammes: 'mg',
      g: 'g', gr: 'g', gramme: 'g', grammes: 'g',
      kg: 'kg', kilo: 'kg', kilos: 'kg', kilogramme: 'kg', kilogrammes: 'kg',
      ml: 'ml', millilitre: 'ml', millilitres: 'ml',
      cl: 'cl', centilitre: 'cl', centilitres: 'cl',
      l: 'L', litre: 'L', litres: 'L',
      unite: 'unité', unites: 'unité', unit: 'unité', units: 'unité', piece: 'unité', pieces: 'unité',
      douzaine: 'douzaine', douzaines: 'douzaine', dozen: 'douzaine',
      lot: 'lot', lots: 'lot', paquet: 'paquet', paquets: 'paquet', pack: 'paquet', packs: 'paquet',
      sachet: 'sachet', sachets: 'sachet', sac: 'sac', sacs: 'sac',
      boite: 'boîte', boites: 'boîte', box: 'boîte', boxes: 'boîte', carton: 'carton', cartons: 'carton',
      barquette: 'barquette', barquettes: 'barquette', bouteille: 'bouteille', bouteilles: 'bouteille',
      canette: 'canette', canettes: 'canette', bocal: 'bocal', bocaux: 'bocal', pot: 'pot', pots: 'pot',
      bidon: 'bidon', bidons: 'bidon', seau: 'seau', seaux: 'seau', fut: 'fût', futs: 'fût',
      bac: 'bac', bacs: 'bac', botte: 'botte', bottes: 'botte', caisse: 'caisse', caisses: 'caisse',
      plateau: 'plateau', plateaux: 'plateau', rouleau: 'rouleau', rouleaux: 'rouleau',
    };
    const byId = new Map(UNITS.map((unit) => [unit.id, unit]));
    function normalize(value, fallback = 'unité') { return aliases[key(value)] || (fallback === '' ? '' : (aliases[key(fallback)] || 'unité')); }
    function info(value) { return byId.get(normalize(value, '')) || null; }
    function convert(qty, from, to) {
      const a = info(from), b = info(to), n = Number(qty);
      if (!Number.isFinite(n) || n < 0 || !a || !b) return null;
      if (a.id === b.id) return n;
      if (!['mass', 'volume'].includes(a.family) || a.family !== b.family) return null;
      return n * a.factor / b.factor;
    }
    function unitCost(cost, pricedBy, wantedUnit) {
      const one = convert(1, wantedUnit, pricedBy), n = Number(cost);
      return one == null || !Number.isFinite(n) ? null : n * one;
    }
    // Movement wire format: authoritative integer milli-units, including signed exits.
    function movementMilli(raw) {
      const qty = Number(raw && (raw.qty ?? raw.quantity));
      return raw && raw.qtyMilli != null ? Math.round(Number(raw.qtyMilli))
        : Math.round((Number.isFinite(qty) ? qty : 0) * 1000);
    }
    function recipeQuantity(line, quantity, yieldQuantity) {
      const number = v => Number.isFinite(+v) ? +v : 0;
      const per = line.stockQty != null ? number(line.stockQty) : number(line.qty);
      return per * quantity / (number(yieldQuantity) > 0 ? number(yieldQuantity) : 1);
    }
    return { UNITS, normalize, info, convert, unitCost, movementMilli, recipeQuantity };
  })();
  /* GENERATED SHARED KiwiRecipeUnits END */


  function hash(s) {
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0).toString(36);
  }
  function n(v) { v = +v; return Number.isFinite(v) ? v : 0; }
  function doc() { try { return window.KiwiCost?.doc?.() || {}; } catch (_) { return {}; } }
  function norm(v) { return String(v == null ? '' : v).trim().toLocaleLowerCase('fr').normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }

  /* Une part d'addition partagée ne porte que le libellé du plat : le partage
   * est indexé par nom, jamais par identifiant. Sans ce repêchage, un ticket
   * partagé en deux sortait l'argent sans sortir la marchandise. */
  function recipeByName(name, d) {
    var want = norm(name);
    if (!want) return '';
    var ids = Object.keys(d.recipes || {});
    for (var i = 0; i < ids.length; i++) {
      if (/^(prep|opt):/.test(ids[i]) || (d.recipes[ids[i]] && d.recipes[ids[i]].kind === 'prep')) continue;  // une préparation ou une option ne se vend pas seule
      if (norm(d.recipes[ids[i]] && d.recipes[ids[i]].name) === want) return ids[i];
    }
    return '';
  }

  /* Les options d'un plat (« Boisson : Coca-Cola », « Supplément cheddar »)
   * sortent leur propre article : une fiche `opt:<choix>` du document des
   * coûts, écrite depuis la carte (assets/menu-option-stock.js). Quelles
   * options d'une ligne en ont une : la règle partagée avec le coût matière. */
  /* GENERATED SHARED KiwiOptionIds BEGIN */
  /* Copy of functions/api/_rules-option-ids.js made by tools/build-shared-rules.mjs. Edit the source, then run the tool. */
  var KiwiOptionIds = (function () {
    /* Quelles options d'une ligne de vente sont reliées au stock : celles qui ont
     * une fiche `opt:<id du choix>` dans le document des coûts
     * (assets/menu-option-stock.js). Une règle, deux lecteurs : le décompte du
     * stock (assets/inventory-consumption.js) et le coût matière (assets/cost.js).
     * Les deux doivent voir les MÊMES options, sinon le stock sort une canette que
     * la marge ne compte pas.
     *
     * Le choix se trouve par son identifiant (caisse : opts[].c ou optionIds ;
     * vente rapide : options[].id ; app serveur : optionChoices[].choiceId). Une
     * commande venue d'ailleurs ne porte plus que le texte « Groupe : Choix » que
     * le serveur a validé : on le relit, et un nom ambigu ne rend rien. */
    const fold = (v) => String(v == null ? '' : v).trim().toLocaleLowerCase('fr').normalize('NFD').replace(/[̀-ͯ]/g, '');
    const listOf = (v) => (Array.isArray(v) ? v : []);

    function optionChoiceIds(line, recipes) {
      const book = recipes || {};
      const out = [];
      const seen = new Set();
      let structured = false;
      const add = (raw) => {
        const id = String(raw == null ? '' : raw);
        if (!id) return;
        structured = true;
        if (!seen.has(id) && book['opt:' + id]) { seen.add(id); out.push(id); }
      };
      if (!line) return out;
      listOf(line.opts).forEach((o) => { if (o) add(o.c || o.choiceId); });
      listOf(line.optionIds).forEach(add);
      listOf(line.options).forEach((o) => { if (o) add(typeof o === 'object' ? o.id : o); });
      listOf(line.optionChoices).forEach((o) => { if (o && (o.choiceId || o.id)) add(o.choiceId || o.id); });
      if (structured) return out;
      const wanted = [];
      listOf(line.optionChoices).forEach((o) => { if (o && o.label) wanted.push({ group: String(o.group || ''), name: fold(o.label) }); });
      const text = typeof line.optionText === 'string' ? line.optionText : (typeof line.options === 'string' ? line.options : '');
      if (!wanted.length && text) {
        text.split(/\s*·\s*/).forEach((part) => {
          const at = part.indexOf(':');
          if (at > 0) wanted.push({ groupName: fold(part.slice(0, at)), name: fold(part.slice(at + 1)) });
        });
      }
      if (!wanted.length) return out;
      const keys = Object.keys(book).filter((k) => k.indexOf('opt:') === 0 && book[k]);
      wanted.forEach((w) => {
        const hits = keys.filter((k) => {
          const r = book[k];
          if (fold(r.name) !== w.name) return false;
          return w.group ? String(r.group || '') === w.group : fold(r.groupName) === w.groupName;
        });
        const id = hits.length === 1 ? hits[0].slice(4) : '';
        if (id && !seen.has(id)) { seen.add(id); out.push(id); }
      });
      return out;
    }
    return { optionChoiceIds };
  })();
  /* GENERATED SHARED KiwiOptionIds END */
  function optionIds(line, d) { return KiwiOptionIds.optionChoiceIds(line, d.recipes || {}); }

  function optionTargets(line, qty, d) {
    var out = [];
    optionIds(line, d).forEach(function (id) {
      var item = String((d.recipes['opt:' + id] || {}).item || '');   // le choix EST un article de la carte : il sort comme lui
      var rows = recipeLines(item || 'opt:' + id, qty, d, 0, []);
      if (!rows && item && ledgerKnows(item)) rows = [{ itemId: item, qty: qty, recipe: 'opt:' + id, trail: [] }];
      if (rows) out = out.concat(rows);
    });
    return out;
  }

  /* Une formule (« Menu burger ») ne se décompte pas elle-même : ce sont ses
   * composants qui sortent, le burger par sa fiche, le Coca-Cola par la sienne
   * ou comme article du stock. La caisse les range dans formulaChoices. */
  function formulaTargets(line, d) {
    var out = [];
    (Array.isArray(line.formulaChoices) ? line.formulaChoices : []).forEach(function (c) {
      var id = String((c && c.itemId) || ''), qty = Math.max(0, n(c && c.qty));
      if (!id || !(qty > 0)) return;
      var rows = recipeLines(id, qty, d, 0, []);
      if (rows) out = out.concat(rows);
      else if (ledgerKnows(id)) out.push({ itemId: id, qty: qty, recipe: '', trail: [] });
    });
    return out;
  }

  /* A recipe line names its ingredient in the costing namespace ("stock:usr-a1"),
   * the ledger keys movements on the bare article id. Left unresolved, every
   * consumed gram lands on a phantom article and the real one never moves. */
  function articleId(ln, d) {
    if (!ln) return '';
    if (ln.stock) return String(ln.stock);
    var id = String(ln.ing || '');
    var known = (d.ingredients || []).find(function (x) { return String(x.id) === id; });
    if (known && known.stockId) return String(known.stockId);
    return id.indexOf('stock:') === 0 ? id.slice(6) : '';
  }

  /* Le coût d'usage est porté par l'ingrédient dans son unité de recette
   * (0,008 MAD le gramme), la sortie de stock est écrite dans l'unité du stock
   * (le kilo). Le rapport qty/stockQty de la ligne fait la conversion sans
   * qu'aucune table d'unités soit nécessaire : 0,008 × 1000 g ÷ 1 kg = 8 MAD/kg.
   * Sans cette valeur, le grand livre compte les quantités mais jamais l'argent,
   * et le coût matière réel n'est plus dérivable d'une seule vente. */
  function lineUnitCost(ln, d) {
    if (!ln) return null;
    var id = String(ln.ing || '');
    var ing = (d.ingredients || []).find(function (x) { return String(x.id) === id; });
    var use = ing && ing.useCost != null ? n(ing.useCost) : null;
    if (use == null || !(use > 0)) return null;
    var recipeQty = n(ln.qty);
    var stockQty = ln.stockQty != null ? n(ln.stockQty) : recipeQty;
    if (!(recipeQty > 0) || !(stockQty > 0)) return null;
    return use * recipeQty / stockQty;
  }

  /* Une fiche « incomplète » l'est pour le COÛT (un ingrédient sans prix) :
   * la quantité, elle, est connue. Elle sort donc du stock comme une fiche
   * complète (coût inconnu = null), sauf la ligne dont la quantité n'a pas pu
   * être ramenée à l'unité de l'article (stockQty absent) : celle-là seule
   * est sautée, jamais le plat entier. Pasta Corner : un prix manquant sur
   * le parmesan faisait sortir zéro gramme de tout le plat (1er déc. 2026). */
  function recipeLines(productId, qty, d, depth, trail) {
    if (!productId || depth > 5) return null;
    var rec = d.recipes && d.recipes[String(productId)];
    if (!rec || (rec.status !== 'complete' && rec.status !== 'incomplete') || !Array.isArray(rec.lines) || !rec.lines.length) return null;
    var partial = rec.status !== 'complete';
    var out = [];
    var yieldQty = n(rec.yield) > 0 ? n(rec.yield) : 1;
    for (var i = 0; i < rec.lines.length; i++) {
      var ln = rec.lines[i]; if (!ln) { if (partial) continue; return null; }
      /* `stockQty: null` (restaurant-recipes.js › convertFor) : l'unité ne se
       * convertit pas. Cette ligne seule est sautée, quelle que soit la fiche,
       * jamais la quantité brute dans la mauvaise unité. Absente d'une fiche
       * complète ancienne, la quantité de la ligne reste la référence. */
      if (ln.ing && !ln.sub && (ln.stockQty === null || (partial && ln.stockQty === undefined))) continue;
      /* Prefer the quantity already expressed in the article's own unit: the
       * till carries no unit table, so 350 g of chicken can only be booked
       * against a stock kept in kilos if the dashboard did the sum. */
      var used = KiwiRecipeUnits.recipeQuantity(ln, qty, yieldQty);
      if (!(used > 0)) continue;
      if (ln.sub) {
        var nested = recipeLines(String(ln.sub), used, d, depth + 1, trail.concat(String(productId)));
        /* Une préparation absente ne coule que la fiche partielle qui la porte
           sur cette ligne ; un cycle, lui, ne sort jamais rien. */
        if (!nested) { if (partial && depth < 5 && trail.concat(String(productId)).indexOf(String(ln.sub)) < 0) continue; return null; }
        out = out.concat(nested);
      } else if (ln.ing) {
        var article = articleId(ln, d);
        /* An ingredient with no article behind it (a note, a garnish nobody
         * counts) simply does not move stock. It must not sink the recipe and
         * send the dish's own identity to the ledger instead. */
        if (article) out.push({ itemId: article, qty: used, unitCost: lineUnitCost(ln, d), recipe: String(productId), trail: trail });
      }
    }
    return partial && !out.length ? null : out;
  }

  function deriveLots(itemId, opts) {
    opts = opts || {};
    var I = window.KiwiInventory;
    if (!I || (!I.history && !I.listMovements)) return [];
    var raw = opts.rows || (I.history
      ? (I.history(itemId, opts.locationId ? { locationId: opts.locationId } : undefined) || [])
      : (I.listMovements ? I.listMovements(itemId) : []));
    var rows = raw.slice().sort(function (a, b) {
      var ta = +a.occurredTs || +a.createdTs || 0;
      var tb = +b.occurredTs || +b.createdTs || 0;
      return ta - tb;
    });
    var lots = [];

    for (var i = 0; i < rows.length; i++) {
      var m = rows[i];
      if (!m || m.itemId !== itemId) continue;
      var q = +m.qty || 0;
      if (!(q !== 0)) continue;

      if (q > 0 && (m.reason === 'opening' || m.reason === 'receipt' || m.reason === 'transfer-in')) {
        var rank = m.meta && m.meta.rank != null ? +m.meta.rank : (m.reason === 'opening' ? 999 : 50);
        var expiresAt = null;
        if (m.meta && m.meta.expiresAt != null) {
          expiresAt = typeof m.meta.expiresAt === 'number' ? m.meta.expiresAt : new Date(m.meta.expiresAt).getTime();
        } else if (m.meta && m.meta.shelfLifeDays != null && Number(m.meta.shelfLifeDays) > 0) {
          expiresAt = (+m.occurredTs || Date.now()) + (Number(m.meta.shelfLifeDays) * 86400000);
        }
        lots.push({
          id: m.id,
          initialQty: q,
          remainingQty: q,
          unitCost: m.unitCost != null && Number.isFinite(+m.unitCost) ? +m.unitCost : null,
          rank: rank,
          ts: +m.occurredTs || 0,
          expiresAt: expiresAt,
          shelfLifeDays: m.meta && m.meta.shelfLifeDays ? Number(m.meta.shelfLifeDays) : null,
          batchNum: (m.meta && (m.meta.batchNum || m.meta.lot)) || null,
          locationId: m.locationId || 'principal',
          meta: m.meta || null,
          supplierName: (m.meta && m.meta.supplierName) || null,
        });
      } else if (q < 0) {
        // FEFO first, then supplier rank and receipt time for deterministic ties.
        var needed = Math.abs(q);
        var active = lots.filter(function (l) { return l.remainingQty > 0; });
        active.sort(function (a, b) {
          var ae = a.expiresAt == null ? Number.MAX_SAFE_INTEGER : a.expiresAt;
          var be = b.expiresAt == null ? Number.MAX_SAFE_INTEGER : b.expiresAt;
          if (ae !== be) return ae - be;
          if (a.rank !== b.rank) return a.rank - b.rank;
          return a.ts - b.ts;
        });
        for (var j = 0; j < active.length && needed > 0; j++) {
          var lot = active[j];
          var take = Math.min(lot.remainingQty, needed);
          lot.remainingQty = Math.round((lot.remainingQty - take) * 1000) / 1000;
          needed = Math.round((needed - take) * 1000) / 1000;
        }
      } else if (q > 0) {
        // Reversal / restitution: restore to lot matching frozen unitCost (or most recently depleted lot)
        var restored = q;
        var candidates = lots.filter(function (l) {
          return l.remainingQty < l.initialQty && (m.unitCost == null || l.unitCost === m.unitCost);
        });
        if (!candidates.length) {
          candidates = lots.filter(function (l) { return l.remainingQty < l.initialQty; });
        }
        candidates.sort(function (a, b) { return b.ts - a.ts; });
        for (var k = 0; k < candidates.length && restored > 0; k++) {
          var cLot = candidates[k];
          var canAdd = Math.min(cLot.initialQty - cLot.remainingQty, restored);
          cLot.remainingQty = Math.round((cLot.remainingQty + canAdd) * 1000) / 1000;
          restored = Math.round((restored - canAdd) * 1000) / 1000;
        }
      }
    }

    // The allocator consumes this order: FEFO, then supplier rank and receipt time.
    lots.sort(function (a, b) {
      var ae = a.expiresAt == null ? Number.MAX_SAFE_INTEGER : a.expiresAt;
      var be = b.expiresAt == null ? Number.MAX_SAFE_INTEGER : b.expiresAt;
      if (ae !== be) return ae - be;
      if (a.rank !== b.rank) return a.rank - b.rank;
      return a.ts - b.ts;
    });

    return lots.filter(function (l) { return l.remainingQty > 0; });
  }

  /* Un commerce tient son compte au catalogue, et ce registre ne porte pas toutes ses ventes : ce qui reste en rayon,
     ce sont les derniers reçus, jamais plus que le stock. */
  function lastReceived(it, rows) {
    var left = Math.max(0, +it.currentStock || 0);
    return rows.filter(function (m) { return m.reason === 'receipt' && +m.qty > 0; })
      .sort(function (a, b) { return (+b.occurredTs || 0) - (+a.occurredTs || 0); })
      .map(function (m) {
        var q = Math.min(left, +m.qty), meta = m.meta || {}; left -= q;
        return { id: m.id, remainingQty: q, unitCost: m.unitCost > 0 ? +m.unitCost : null, ts: +m.occurredTs || 0, expiresAt: +meta.expiresAt || null, supplierName: meta.supplier || meta.supplierName || '' };
      });
  }

  function expiring(opts) {
    opts = opts || {};
    var horizonDays = opts.horizonDays != null ? Number(opts.horizonDays) : 7;
    var now = opts.now != null ? Number(opts.now) : Date.now();
    var horizonMs = now + (horizonDays * 86400000);
    var I = window.KiwiInventory;
    if (!I) return [];
    /* Les articles viennent de l'écran qui demande. La liste était demandée au registre, qui n'en tient pas : elle
       revenait vide, et aucune date limite saisie n'a jamais alerté personne (28 déc. 2026). Le registre est lu une
       seule fois, et seuls les articles dont une entrée porte une date ou une durée sont recomptés. */
    var results = [], byItem = {}, dated = {};
    (I.history ? I.history(null, opts.locationId ? { locationId: opts.locationId } : undefined) || [] : []).forEach(function (m) {
      if (!m || !m.itemId) return;
      (byItem[m.itemId] = byItem[m.itemId] || []).push(m);
      if (m.meta && (m.meta.expiresAt != null || Number(m.meta.shelfLifeDays) > 0)) dated[m.itemId] = true;
    });
    /* `opts.item(id)` : un grand rayon ne donne que les articles datés, pas ses vingt mille fiches. */
    var items = opts.item ? Object.keys(dated).map(opts.item).filter(Boolean) : opts.items || (doc().ingredients || []);

    items.forEach(function (it) {
      if (!it || !it.id || !(dated[it.id] || Number(it.shelfLifeDays) > 0)) return;
      var lots = (it.retail ? lastReceived(it, byItem[it.id] || []) : deriveLots(it.id, { rows: byItem[it.id] || [] })) || [], price = it.cost != null ? it.cost : it.costPerUnit;
      lots.forEach(function (lot) {
        if (!(lot.remainingQty > 0)) return;
        var exp = lot.expiresAt;
        if (!exp && it.shelfLifeDays && Number(it.shelfLifeDays) > 0) {
          exp = lot.ts + (Number(it.shelfLifeDays) * 86400000);
        }
        if (!exp) return;
        if (exp <= horizonMs) {
          var daysLeft = Math.round((exp - now) / 86400000);
          var status = exp <= now ? 'expired' : (exp <= now + (3 * 86400000) ? 'critical' : 'warning');
          results.push({
            itemId: it.id,
            name: it.name || it.label || it.id,
            unit: it.unit || 'unité',
            lotId: lot.id,
            batchNum: lot.batchNum || '',
            remainingQty: lot.remainingQty,
            unitCost: lot.unitCost != null ? lot.unitCost : (price || null),
            totalCostMAD: lot.unitCost != null ? Math.round(lot.remainingQty * lot.unitCost * 100) / 100 : (price ? Math.round(lot.remainingQty * price * 100) / 100 : null),
            expiresAt: exp,
            daysLeft: daysLeft,
            status: status,
            supplierName: lot.supplierName || ''
          });
        }
      });
    });

    results.sort(function (a, b) { return a.expiresAt - b.expiresAt; });
    return results;
  }

  function allocateCost(itemId, reqQty, defaultUnitCost, opts) {
    reqQty = Math.max(0, +reqQty || 0);
    if (!(reqQty > 0)) return defaultUnitCost;
    var lots = opts && opts.lots || deriveLots(itemId, opts || {});
    var remainingReq = reqQty;
    var totalCost = 0;
    var coveredQty = 0;

    for (var i = 0; i < lots.length && remainingReq > 0; i++) {
      var lot = lots[i];
      if (lot.remainingQty <= 0) continue;
      var take = Math.min(lot.remainingQty, remainingReq);
      var cost = lot.unitCost != null ? lot.unitCost : defaultUnitCost;
      if (cost != null) {
        totalCost += take * cost;
        coveredQty += take;
      }
      lot.remainingQty = Math.round((lot.remainingQty - take) * 1000) / 1000;
      remainingReq = Math.round((remainingReq - take) * 1000) / 1000;
    }

    // Terminal fallback for unbacked deficit portion
    if (remainingReq > 0) {
      if (defaultUnitCost != null && Number.isFinite(+defaultUnitCost) && +defaultUnitCost > 0) {
        totalCost += remainingReq * +defaultUnitCost;
        coveredQty += remainingReq;
      } else {
        // Partial coverage with no default rate: return null rather than diluting average
        return null;
      }
    }

    // Le reliquat est arrondi au millième ; la somme flottante peut rester en dessous.
    if (remainingReq === 0 && coveredQty > 0 && reqQty > 0) {
      return Math.round((totalCost / reqQty) * 10000) / 10000;
    }
    return null;
  }

  /* Un taux moyen arrondi à quatre décimales ne porte pas la valeur exacte
   * d'une grosse sortie : 1 unité à 0,01 + 150 à 0,02 = 3,01 MAD, mais
   * 0,0199 × 151 = 3,00. Quand la sortie traverse des lots de taux différents,
   * on la découpe en tranches au taux gelé de chaque lot (lots consécutifs de
   * même taux regroupés) : la somme des tranches vaut exactement le coût sorti.
   * null quand une part n'a pas de coût connu ou qu'une seule tranche suffit :
   * l'appelant garde alors le mouvement unique d'avant. */
  function allocatePieces(itemId, qty, defaultUnitCost, opts) {
    var milli = Math.round(Math.max(0, +qty || 0) * 1000);
    if (!(milli > 0)) return null;
    var lots = opts && opts.lots || deriveLots(itemId, opts || {});
    var fallback = defaultUnitCost != null && Number.isFinite(+defaultUnitCost) && +defaultUnitCost > 0 ? +defaultUnitCost : null;
    var pieces = [];
    function push(takeMilli, cost) {
      var last = pieces[pieces.length - 1];
      if (last && last.unitCost === cost) last.milli += takeMilli;
      else pieces.push({ milli: takeMilli, unitCost: cost });
    }
    var remaining = milli;
    for (var i = 0; i < lots.length && remaining > 0; i++) {
      var available = Math.round(Math.max(0, lots[i].remainingQty) * 1000);
      if (!(available > 0)) continue;
      var take = Math.min(available, remaining);
      var cost = lots[i].unitCost != null ? lots[i].unitCost : fallback;
      if (cost == null) return null;
      push(take, cost);
      remaining -= take;
    }
    if (remaining > 0) {
      if (fallback == null) return null;
      push(remaining, fallback);
    }
    if (pieces.length < 2) return null;
    return pieces.map(function (p) { return { qty: p.milli / 1000, unitCost: p.unitCost }; });
  }

  function movementId(ref, lineIndex, itemId, part) {
    var merchant = window.KiwiInventory?.merchant?.() || '';
    return 'inv-sale-' + hash([merchant, ref, lineIndex, itemId, part || 0].join('|'));
  }

  /* Un article du stock est un article que le registre CONNAÎT : il a au moins
   * un mouvement (solde d'ouverture, réception, inventaire). Un plat de carte
   * sans fiche technique n'en est pas un : lui écrire « -1 » créait un article
   * fantôme au stock, une sortie que personne n'a jamais comptée et que la
   * valorisation prenait pour de la marchandise. Sans recette complète, un plat
   * ne sort rien. */
  function ledgerKnows(itemId) {
    var I = window.KiwiInventory;
    try {
      var snap = I && I.snapshot ? I.snapshot() : null;
      if (!snap) return true;                       // registre sans instantané : ne rien deviner
      var want = String(itemId);
      return Object.keys(snap).some(function (k) { return k.split('|')[0] === want; });
    } catch (_) { return true; }
  }

  /* ── UNE FICHE QUI ARRIVE APRÈS LA VENTE ─────────────────────────────────
   * Une fiche technique enregistrée au tableau de bord met jusqu'à deux minutes à atteindre une caisse
   * ouverte quand le signal en direct manque. Les plats vendus entre-temps ne sortaient jamais leurs
   * ingrédients, et rien ne le disait (28 déc. 2026). La caisse garde ces lignes, et les sort dès que la
   * fiche est là, si le plat a été vendu après elle. Les clés de mouvement sont celles de la vente :
   * rejouer ne sort rien deux fois. */
  var LATE_MAX = 200, LATE_KEEP = 48 * 3600000, LATE_SKEW = 60000;   // deux appareils ne sont jamais à la même seconde
  function lateKey() { return 'kiwi:stockLate:v1:' + ((window.KiwiInventory && window.KiwiInventory.merchant?.()) || 'local'); }
  function readLate() { try { var l = JSON.parse(localStorage.getItem(lateKey()) || '[]'); return Array.isArray(l) ? l : []; } catch (_) { return []; } }
  function writeLate(list) { try { if (list.length) localStorage.setItem(lateKey(), JSON.stringify(list.slice(-LATE_MAX))); else localStorage.removeItem(lateKey()); } catch (_) {} }
  function keepLate(sale, saleKey, ref, locationId, late) {
    var shelf = window.KiwiCost && window.KiwiCost.onShelf;   // un article de rayon n'a pas de fiche à attendre
    late = late.filter(function (x) { return !shelf || !shelf(x[1].itemId || x[1].id); });
    if (!late.length) return;
    var ts = n(sale.ts || (sale.time && new Date(sale.time).getTime())) || Date.now();
    if (Date.now() - ts > LATE_KEEP) return;
    var list = readLate(), has = new Set(list.map(function (e) { return e.k + '|' + e.i; })), added = false;
    late.forEach(function (x) {
      if (has.has(saleKey + '|' + x[0])) return;
      added = true; list.push({ k: saleKey, r: ref, t: ts, o: locationId, i: x[0], l: JSON.parse(JSON.stringify(x[1], function (_, v) { return typeof v === 'string' && v.length > 300 ? undefined : v; })) });
    });
    if (added) writeLate(list);
  }
  /* Quand la fiche de cette ligne est née. 0 : toujours pas de fiche. */
  function recipeBorn(line, d) {
    var ids = String(line.kind || '').toLowerCase() === 'formula' ? (line.formulaChoices || []).map(function (c) { return String((c && c.itemId) || '') || recipeByName(c && c.name, d); })
      : [String(line.itemId || line.id || '') || recipeByName(line.name, d)];
    return ids.reduce(function (at, id) { var rec = id && d.recipes && d.recipes[id]; return rec ? Math.max(at, n(rec.since) || n(rec.at) || 1) : at; }, 0);
  }
  function catchUp() {
    var I = window.KiwiInventory, list = I && I.isReal?.() ? readLate() : [];
    if (!list.length) return 0;
    var d = doc(), now = Date.now(), wait = [], due = new Map(), written = 0;
    list.forEach(function (e) {
      if (!e || !e.l || now - n(e.t) > LATE_KEEP) return;
      var born = recipeBorn(e.l, d);
      if (!born) { wait.push(e); return; }
      if (born > n(e.t) + LATE_SKEW) return;   // vendu avant que la fiche existe : rien à sortir
      if (!due.has(e.k)) due.set(e.k, []); due.get(e.k).push(e);
    });
    due.forEach(function (es, k) {
      var lines = []; es.forEach(function (e) { lines[e.i] = e.l; });
      var out = record({ id: k, stockKey: k, ref: es[0].r, ts: es[0].t, locationId: es[0].o, lines: Array.from(lines, function (x) { return x || null; }), late: true });
      if (out && out.written) written += out.written; else wait = wait.concat(es);
    });
    if (wait.length !== list.length) writeLate(wait);
    return written;
  }
  /* Une vente sortie des livres n'a plus rien à sortir. */
  function dropLate(ref, ids) {
    var list = readLate(), left = list.filter(function (e) { return !(ids.indexOf(e.k) >= 0 || (!ids.length && ref && e.r === String(ref))); });
    if (left.length !== list.length) writeLate(left);
  }
  var catchSoon = 0;
  function catchUpSoon() { if (!catchSoon && typeof setTimeout === 'function') catchSoon = setTimeout(function () { catchSoon = 0; try { catchUp(); } catch (_) {} }, 400) || 1; }
  function followCosts() { try { if (window.KiwiCost && window.KiwiCost.subscribe) { window.KiwiCost.subscribe(catchUpSoon); catchUpSoon(); return true; } } catch (_) {} return false; }
  if (!followCosts() && typeof document !== 'undefined' && document.addEventListener) document.addEventListener('DOMContentLoaded', followCosts, { once: true });

  function record(sale, single, batch) {
    var I = window.KiwiInventory;
    if (!I || !I.isReal?.() || !sale || !Array.isArray(sale.lines)) return { written: 0, skipped: 0 };
    if (!single && !batch && typeof I.addMany === 'function' && typeof I.history === 'function') {
      var result;
      var committed = I.addMany(function (append) { result = record(sale, false, append); });
      // Retry from persisted truth using the original fail-soft path.
      return committed === null ? record(sale, true) : result;
    }
    var d = doc(); var written = 0, skipped = 0;
    var ref = String(sale.ref || sale.id || ('sale-' + n(sale.ts || sale.time))).slice(0, 100);
    /* La clé d'un mouvement est la vente (entry.id, « -split-N » compris), jamais le
       numéro imprimé : le #74 revient chaque lundi et chaque part d'une division le
       partage, et un identifiant répété était ignoré (audit du 26 nov.). */
    /* `stockKey` : l'identifiant de la vente côté serveur (KiwiLive.saleIdFor),
       le même sur la caisse qui encaisse et sur celle qui relit le flux. Deux
       caisses écrivaient la même vente sous deux clés (sale-ord-… et
       sale-ref-…-sale-ord-…) : le stock sortait deux fois (Jon's Burgers). */
    var saleKey = String(sale.stockKey || sale.id || ref).slice(0, 100);
    var locationId = String(sale.locationId || I.locationId?.() || 'principal').slice(0, 80);
    var batched = !!batch;
    var compactionVersion = batch ? batch.compactionVersion : 0;
    var history = batched ? I.history(null, { locationId: locationId }) : [];
    var byItem = new Map(); var states = new Map(); var latest = new Map();
    history.forEach(function (r) {
      if (!byItem.has(r.itemId)) byItem.set(r.itemId, []);
      byItem.get(r.itemId).push(r);
      latest.set(r.itemId, Math.max(latest.get(r.itemId) || 0, r.occurredTs));
    });
    /* L'emballage d'une commande qui sort (KiwiCost.packaging, réglé au
       tableau de bord) part avec ses plats, sous la même clé de vente : une
       ligne de plus, « pk », que l'annulation rend comme les autres. */
    var pack = null, late = [];
    try {
      var P = !sale.late && window.KiwiCost && window.KiwiCost.packaging, pr = P && P.rules();
      /* `all` : règles d'une boutique, que pos-boutique.js sort du catalogue. */
      if (pr && pr.on && !pr.all) {
        var f = P.forSale(pr, sale), all = new Map();
        f.order.concat(f.items).forEach(function (x) { all.set(x.a, Math.round(((all.get(x.a) || 0) + x.q) * 1000) / 1000); });
        if (all.size) pack = { pack: Array.from(all, function (e) { var a = pr.art[e[0]]; return { itemId: e[0], qty: e[1], unitCost: a && a.c > 0 ? a.c : null, pack: true }; }) };
      }
    } catch (_) { pack = null; }
    (pack ? sale.lines.concat([pack]) : sale.lines).forEach(function (line, idx) {
      if (!line) return;
      if (line.pack) { idx = 'pk'; emit(line, idx, line.pack, ''); return; }
      var kind = String(line.kind || '').toLowerCase();
      if (['service', 'tip', 'tax', 'payment', 'class', 'pt'].indexOf(kind) >= 0) { skipped++; return; }
      var itemId = String(line.itemId || line.id || '');
      var qty = Math.max(0, n(line.qty || line.quantity));
      if (!(qty > 0)) { skipped++; return; }
      var extras = (kind === 'formula' ? formulaTargets(line, d) : []).concat(optionTargets(line, qty, d));
      if (kind === 'formula' && !extras.length) { skipped++; late.push([idx, line]); return; }
      var ingredients = kind === 'formula' ? [] : (itemId ? recipeLines(itemId, qty, d, 0, []) : null);
      if (!itemId && kind !== 'formula') {
        /* Ligne sans identifiant : on n'accepte que le repêchage par nom, et
         * seulement s'il aboutit à une vraie recette. Consommer l'article
         * "Tajine poulet citron" lui-même ne voudrait rien dire. */
        var alias = recipeByName(line.name, d);
        ingredients = alias ? recipeLines(alias, qty, d, 0, []) : null;
        if (!ingredients) { skipped++; late.push([idx, line]); return; }
        itemId = alias;
      }
      /* Le plat d'abord, ses options ensuite : les mouvements déjà écrits
         gardent leur numéro de part, une vente rejouée ne sort rien deux fois. */
      var dish = ingredients || (ledgerKnows(itemId) ? [{ itemId: itemId, qty: qty, direct: true }] : []);
      var targets = dish.concat(extras);
      if (!targets.length) { skipped++; late.push([idx, line]); return; }
      emit(line, idx, targets, itemId);
    });
    function emit(line, idx, targets, itemId) {
      targets.forEach(function (x, part) {
        var baseCost = x.direct
          ? (line.unitCost != null ? n(line.unitCost) : null)
          : (x.unitCost != null ? n(x.unitCost) : null);
        if (batched && compactionVersion !== batch.compactionVersion) {
          // Folding acknowledged receipts changes the history the legacy
          // allocator would see. Rebuild only at this exceptional boundary.
          byItem.clear(); states.clear(); latest.clear();
          I.history(null, { locationId: locationId }).forEach(function (r) {
            if (!byItem.has(r.itemId)) byItem.set(r.itemId, []);
            byItem.get(r.itemId).push(r);
            latest.set(r.itemId, Math.max(latest.get(r.itemId) || 0, r.occurredTs));
          });
          compactionVersion = batch.compactionVersion;
        }
        var rows = byItem.get(x.itemId) || [];
        if (batched && !states.has(x.itemId)) states.set(x.itemId, deriveLots(x.itemId, { rows: rows }));
        var lots = batched ? states.get(x.itemId) : null;
        // Cost allocation uses the unrounded recipe quantity; ledger depletion
        // uses clean()'s millesimal quantity. Keep those two operations distinct.
        var realizedCost = allocateCost(x.itemId, x.qty, baseCost, batched
          ? { lots: lots.map(function (l) { return Object.assign({}, l); }) }
          : { locationId: locationId });
        // Arrondir la consommation positive avant le signe : -0,5 ne doit pas devenir zéro.
        var movedQty = Math.round(x.qty * 1000 + 1e-9) / 1000;
        var pieces = allocatePieces(x.itemId, movedQty, baseCost, batched
          ? { lots: lots.map(function (l) { return Object.assign({}, l); }) }
          : { locationId: locationId }) || [{ qty: movedQty, unitCost: realizedCost }];
        // La première tranche garde l'identifiant historique de la ligne.
        var raws = pieces.map(function (piece, k) {
          var tag = k ? part + ':' + k : part;
          return {
            id: movementId(saleKey, idx, x.itemId, tag), itemId: x.itemId,
            variantId: x.direct ? String(line.variantId || '') : '', locationId: locationId, qty: -piece.qty,
            reason: 'sale', refType: 'sale', refId: ref,
            unitCost: piece.unitCost,
            occurredTs: n(sale.ts || sale.time) || Date.now(),
            note: x.pack ? 'Emballage · ' + (String(sale.channel || '') || 'à emporter') : x.direct ? String(line.name || 'Vente') : `Recette · ${line.name || itemId}`,
            meta: x.pack
              ? { saleId: saleKey, unitId: I.unitId?.() || '', pack: 1, channel: String(sale.channel || '').slice(0, 24), line: idx, part: tag, lineQty: 1 }
              : { saleId: saleKey, unitId: I.unitId?.() || '', sourceItemId: itemId, recipe: x.recipe || '', line: idx, part: tag, lineQty: n(line.qty || line.quantity || 1) },
          };
        });
        // Une vente rejouée trouve sa première tranche déjà écrite : rien d'autre ne sort.
        var replayed = batched
          ? batch.has(raws[0].id)
          : raws.length > 1 && typeof I.history === 'function' && I.history(x.itemId).some(function (r) { return r.id === raws[0].id; });
        if (replayed) raws = raws.slice(0, 1);
        if (batched) {
          var appendedRows = [];
          raws.forEach(function (raw) {
            var appended = batch(raw);
            if (appended && appended.qty) { written++; if (!replayed && appended.itemId === x.itemId) appendedRows.push(appended); }
          });
          if (appendedRows.length) {
            var occurredTs = appendedRows[0].occurredTs;
            var roundedQty = appendedRows.reduce(function (sum, r) { return Math.round((sum - r.qty) * 1000) / 1000; }, 0);
            // Backdated sales must be inserted into history before replaying:
            // later receipts/restitutions can change the next allocation.
            if ((latest.get(x.itemId) || 0) > occurredTs) {
              appendedRows.forEach(function (r) { rows.push(r); }); byItem.set(x.itemId, rows);
              states.set(x.itemId, deriveLots(x.itemId, { rows: rows }));
            } else {
              allocateCost(x.itemId, roundedQty, baseCost, { lots: lots });
              appendedRows.forEach(function (r) { rows.push(r); }); byItem.set(x.itemId, rows);
            }
            latest.set(x.itemId, Math.max(latest.get(x.itemId) || 0, occurredTs));
          }
        } else raws.forEach(function (raw) { if (I.add(raw)) written++; });
      });
    }
    if (!sale.late) keepLate(sale, saleKey, ref, locationId, late);
    return { written: written, skipped: skipped };
  }

  /* Avec l'identifiant de la vente : ses seules sorties, plus les lignes écrites
     avant la clé par vente qui ne connaissent que le numéro. */
  /* `saleId` peut être une liste : l'identifiant local de la vente ET sa clé
     serveur (les sorties écrites avant le 1er déc. portent la première, les
     suivantes la seconde). */
  function reverse(ref, note, saleId) {
    var ids = (Array.isArray(saleId) ? saleId : [saleId]).map(function (v) { return v ? String(v) : ''; }).filter(Boolean);
    var I = window.KiwiInventory; if (!I || (!ref && !ids.length)) return 0;
    dropLate(ref, ids);
    var history = I.history() || [];
    var rows = history.filter(function (r) {
      if (r.reason !== 'sale') return false;
      var own = r.meta && r.meta.saleId ? String(r.meta.saleId) : '';
      return ids.length && own ? ids.indexOf(own) >= 0 : !!ref && r.refId === String(ref);
    });
    var nrows = 0;
    rows.forEach(function (r) {
      var id = 'inv-void-' + hash([I.merchant?.() || '', r.id].join('|'));
      // Une annulation cuisine a pu déjà restituer une partie de cette sortie.
      var restored = history.reduce(function (sum, m) { return m.reversalOf === r.id && m.qty > 0 ? sum + m.qty : sum; }, 0);
      var remaining = Math.max(0, Math.round((-r.qty - restored) * 1000) / 1000);
      if (!remaining) return;
      /* Boutique, maison : leur retour, inchangé. */
      if (r.meta && r.meta.module) {
        if (I.reverse(Object.assign({}, r, { qty: -remaining }), 'sale-reversal', note || 'Vente annulée', { id: id })) nrows++;
        return;
      }
      /* Le contre-mouvement ne dépend que de la sortie : même id, même note,
         même date (la sortie + 1 ms), sans auteur ni meta. C'est exactement
         celui qu'écrit l'annulation côté serveur
         (functions/api/_sale-stock-reversal.js) : quand les deux l'écrivent,
         le serveur reconnaît le même mouvement au lieu de le refuser (409). */
      if (I.add({ id: id, itemId: r.itemId, variantId: r.variantId || '', locationId: r.locationId || 'principal',
        qty: remaining, reason: 'sale-reversal', unitCost: r.unitCost, currency: r.currency || 'MAD',
        refType: r.refType, refId: r.refId, note: 'Vente annulée',
        occurredTs: (+r.occurredTs || 0) + 1, reversalOf: r.id })) nrows++;
    });
    return nrows;
  }

  function reverseSaleRows(saleRows, voidRecord, note) {
    var I = window.KiwiInventory;
    if (!I || !Array.isArray(saleRows) || !saleRows.length || !voidRecord) return 0;
    var orderId = String(voidRecord.orderId || voidRecord.order_id || voidRecord.ref || '').slice(0, 100);
    var voidId = String(voidRecord.voidId || voidRecord.void_id || voidRecord.id || '').slice(0, 80);
    var voidQty = Math.max(0, n(voidRecord.qty || voidRecord.quantity || 1));
    var merchant = I.merchant?.() || '';
    var history = (I.history && I.history()) || [];
    var written = 0;

    // Group matching sale rows by itemId so recipe ingredients reverse together
    var byItem = new Map();
    for (var i = 0; i < saleRows.length; i++) {
      var r = saleRows[i];
      if (!r || !r.itemId) continue;
      if (!byItem.has(r.itemId)) byItem.set(r.itemId, []);
      byItem.get(r.itemId).push(r);
    }

    byItem.forEach(function (rowsForItem, itemId) {
      var totalItemSold = rowsForItem.reduce(function (sum, r) { return sum + Math.abs(+r.qty || 0); }, 0);
      var origDishQty = 0;
      if (rowsForItem[0] && rowsForItem[0].meta && rowsForItem[0].meta.lineQty != null) {
        origDishQty = Math.max(0, +rowsForItem[0].meta.lineQty || 0);
      }
      var targetVoidQty = 0;
      if (origDishQty > 0) {
        targetVoidQty = Math.min(totalItemSold, Math.round((totalItemSold * (voidQty / origDishQty)) * 1000) / 1000);
      } else {
        targetVoidQty = Math.min(totalItemSold, voidQty);
      }

      var remainingToReverse = targetVoidQty;
      // Unwind rows for this item in reverse depletion order
      for (var j = rowsForItem.length - 1; j >= 0 && remainingToReverse > 0; j--) {
        var sRow = rowsForItem[j];
        var sQty = Math.abs(+sRow.qty || 0);
        if (!(sQty > 0)) continue;

        var alreadyReversed = history.reduce(function (sum, r) {
          return (r.reversalOf === sRow.id && r.reason === 'sale-reversal') ? sum + (+r.qty || 0) : sum;
        }, 0);
        var availableToReverse = Math.max(0, Math.round((sQty - alreadyReversed) * 1000) / 1000);
        if (!(availableToReverse > 0)) continue;

        var revQty = Math.min(availableToReverse, remainingToReverse);
        // Both local and remote paths hash identical tuple [merchant, voidId, sRow.itemId, part]
        // where part is the recipe-target index persisted in meta.part
        var part = (sRow.meta && sRow.meta.part != null) ? sRow.meta.part : (sRow.meta && sRow.meta.line != null ? sRow.meta.line : 0);
        var voidMvId = 'inv-void-' + hash([merchant, voidId, sRow.itemId, part].join('|'));

        var m = I.add({
          id: voidMvId,
          itemId: sRow.itemId,
          variantId: sRow.variantId || '',
          locationId: sRow.locationId || 'principal',
          qty: revQty,
          reason: 'sale-reversal',
          refType: 'kitchen-void',
          refId: orderId,
          unitCost: sRow.unitCost != null ? sRow.unitCost : null, // Frozen cost from original sale!
          occurredTs: Math.max(Date.now(), (sRow && sRow.occurredTs ? +sRow.occurredTs + 1 : Date.now())),
          note: note || (voidRecord.reason ? `Annulation cuisine · ${voidRecord.reason}` : 'Annulation cuisine'),
          reversalOf: sRow.id,
          meta: Object.assign({}, sRow.meta || {}, { voidId: voidId, voidReason: voidRecord.reason || '' }),
        });
        if (m) {
          written++;
          remainingToReverse = Math.round((remainingToReverse - revQty) * 1000) / 1000;
        }
      }
    });
    return written;
  }

  async function reverseVoid(voidRecord, note) {
    var I = window.KiwiInventory;
    if (!I || !I.isReal?.() || !voidRecord) return 0;
    // Waste voids (is_waste = 1): the loss stands, zero stock movements.
    if (voidRecord.isWaste || voidRecord.is_waste) return 0;

    var orderId = String(voidRecord.orderId || voidRecord.order_id || voidRecord.ref || '').slice(0, 100);
    var voidId = String(voidRecord.voidId || voidRecord.void_id || voidRecord.id || '').slice(0, 80);
    var itemId = String(voidRecord.itemId || voidRecord.item_id || voidRecord.lineId || '');
    var voidQty = Math.max(0, n(voidRecord.qty || voidRecord.quantity || 1));
    if (!voidId || !(voidQty > 0)) return 0;

    var merchant = I.merchant?.() || '';
    var history = (I.history && I.history()) || [];

    // 1. Check local ledger for original sale movements
    var saleRows = history.filter(function (r) {
      if (r.reason !== 'sale' || r.refId !== orderId) return false;
      if (!itemId) return true;
      return r.itemId === itemId || (r.meta && (r.meta.sourceItemId === itemId || r.meta.recipe === itemId));
    });

    if (saleRows.length > 0) {
      return reverseSaleRows(saleRows, voidRecord, note);
    }

    // 2. Remote device path: fetch original frozen sale movements from D1 before estimating
    var remoteRows = null;
    try {
      if (typeof fetch === 'function' && merchant && orderId) {
        var u = '/api/inventory/movements?merchant=' + encodeURIComponent(merchant)
          + '&refId=' + encodeURIComponent(orderId) + '&reason=sale'
          + '&terminalId=' + encodeURIComponent(I.terminalId?.() || '')
          + '&locationId=' + encodeURIComponent(I.locationId?.() || 'principal');
        var res = await fetch(u, { credentials: 'same-origin', cache: 'no-store' });
        if (res.ok) {
          var body = await res.json();
          if (Array.isArray(body && body.movements) && body.movements.length) {
            remoteRows = body.movements.filter(function (r) {
              if (r.reason !== 'sale' || r.refId !== orderId) return false;
              if (!itemId) return true;
              return r.itemId === itemId || (r.meta && (r.meta.sourceItemId === itemId || r.meta.recipe === itemId));
            });
          }
        }
      }
    } catch (_) {}

    if (remoteRows && remoteRows.length > 0) {
      return reverseSaleRows(remoteRows, voidRecord, note);
    }

    /* 3. No recorded sale: nothing to put back. The server voids only an
       UNPAID order and a restaurant consumes its stock at payment
       (record-sale.js), so a void has no consumption to undo. The recipe
       estimate that stood here added ingredients that had never left, and
       the stock grew with every cancelled dish (29 Nov 2026). */
    return 0;
  }

  /* ── LE STOCK DES VENTES RELUES DANS LE FLUX (/api/feed) ─────────────────
   * Une vente ENCAISSÉE PAR UNE CAISSE (id « sale-ref-… », ou l'empreinte
   * hexadécimale d'une vente sans id) a déjà sorti sa marchandise sur la
   * caisse qui l'a encaissée : la relire ici la sortait une seconde fois
   * (Jon's Burgers, deux caisses). Seules les ventes réglées ailleurs (app
   * serveur « employee-…-emp », visite, OrderPro) sortent ici, sous leur
   * identifiant serveur, que le service soit ouvert ou non : une addition
   * réglée au téléphone après le Z sort au prochain passage du flux. Un repère
   * par commerce (kiwiStockFeedFrom) borne la relecture : rien d'antérieur à sa
   * première pose, rien de plus vieux que 48 h, une marge de 6 h pour les
   * ventes arrivées en retard ; les identifiants de mouvement font le reste
   * (une vente relue deux fois ne sort qu'une fois). Appelé par la caisse
   * (caisse-accounting/cloud-sales.js › ingestSettledCloudSales). */
  function recordFeed(rows, merchantSlug) {
    if (!Array.isArray(rows)) return 0;            // une page vide pose quand même le repère d'un appareil neuf
    var key = 'kiwiStockFeedFrom:' + String(merchantSlug || '');
    var now = Date.now(), from = 0, newest = 0, count = 0;
    try { from = Number(localStorage.getItem(key)) || 0; } catch (_) { return 0; }
    if (!(from > 0)) { try { localStorage.setItem(key, String(now)); } catch (_) {} return 0; }
    from = Math.max(from, now - 48 * 3600000);
    rows.forEach(function (sale) {
      var id = String((sale && sale.id) || ''), ts = n(sale && sale.ts);
      if (!id || !(ts >= from) || !(n(sale.amount) > 0) || !Array.isArray(sale.lines) || !sale.lines.length) return;
      if (/^(sale-ref-|hist:|hotel-)/.test(id) || /^[0-9a-f]{64}$/.test(id) || String(sale.channel || '') === 'historique') return;
      newest = Math.max(newest, ts);
      try {
        record({
          id: id, stockKey: id, ref: String(sale.receiptRef || sale.ref || id), time: new Date(ts), channel: String(sale.channel || ''),
          lines: sale.lines.map(function (line) {
            line = line || {};
            var out = { name: String(line.name || 'Article'), qty: Math.max(0, n(line.qty)), total: n(line.total), itemId: String(line.itemId || '') };
            if (line.kind) out.kind = String(line.kind);
            if (Array.isArray(line.formulaChoices) && line.formulaChoices.length) {
              out.formulaChoices = line.formulaChoices.map(function (c) {
                return { name: String((c && c.name) || ''), qty: Math.max(0, n(c && c.qty)), itemId: String((c && c.itemId) || '') };
              });
            }
            if (Array.isArray(line.options) && line.options.length) {
              out.optionIds = line.options.map(function (o) { return String((o && o.id) || ''); }).filter(Boolean);
            }
            return out;
          }),
        });
        count++;
      } catch (_) {}
    });
    if (newest) { try { var next = newest - 6 * 3600000; if (next > (Number(localStorage.getItem(key)) || 0)) localStorage.setItem(key, String(next)); } catch (_) {} }
    return count;
  }

  /* Un plat annulé en cuisine (assets/kitchen-relay.js) rend son stock. */
  try {
    window.addEventListener('kiwi:kitchen-void-reverse', function (e) {
      try { Promise.resolve(reverseVoid(e && e.detail)).catch(function () {}); } catch (_) {}
    });
  } catch (_) {}
  window.KiwiInventoryConsumption = { record: record, recordFeed: recordFeed, reverse: reverse, reverseVoid: reverseVoid, recipeLines: recipeLines, deriveLots: deriveLots, allocateCost: allocateCost, expiring: expiring, catchUp: catchUp };
})();
