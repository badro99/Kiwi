/* Kiwi · sales-channel truth.
 *
 * The financial ledger predates its channel field. Older receipts still carry
 * enough operational evidence to classify them safely: a restaurant table is
 * dining-room revenue, a boutique caisse receipt is counter revenue, an
 * "À emporter" receipt is takeaway, and an OrderPro order keeps its origin.
 * Unknown rows stay unknown and remain in the denominator — known channels are
 * never re-normalised around missing money.
 */
(function (root) {
  'use strict';

  /* Dix mille ventes portent les mêmes quelques dizaines de mots : chacun n'est
   * nettoyé qu'une fois (une demi-seconde à chaque ouverture sur un téléphone). */
  var cleaned = new Map();
  function text(value) {
    var raw = String(value == null ? '' : value), known = cleaned.get(raw);
    if (known !== undefined) return known;
    known = raw.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
    if (cleaned.size >= 4000) cleaned.clear();
    cleaned.set(raw, known);
    return known;
  }

  var DIRECT = {
    salle: 'dining', dining: 'dining', surplace: 'dining',
    terrasse: 'terrace', terrace: 'terrace',
    comptoir: 'counter', counter: 'counter',
    emporter: 'takeaway', takeaway: 'takeaway',
    retrait: 'pickup', pickup: 'pickup', clickcollect: 'pickup',
    livraison: 'delivery', delivery: 'delivery', glovo: 'delivery', yassir: 'delivery', kooul: 'delivery',
    boutique: 'store', store: 'store', cabine: 'cabin', cabin: 'cabin',
    domicile: 'home', home: 'home', produit: 'products', products: 'products',
    club: 'club', distance: 'remote', remote: 'remote', direct: 'direct',
    online: 'online', evenement: 'catering', catering: 'catering',
    orderpro: 'orderpro', kiwi: 'orderpro',
    eshop: 'eshop', shopify: 'eshop', woocommerce: 'eshop', boutiqueenligne: 'eshop'
  };
  /* Une commande de boutique en ligne (Shopify, reprise par
   * /api/admin/channel-sales ou reçue par le webhook) n'est jamais un passage au
   * comptoir : sans anneau « Boutique en ligne », elle reste non classée. */
  var ONLINE_STORE = { eshop: 1, shopify: 1, woocommerce: 1, boutiqueenligne: 1 };
  function onlineStore(sale) {
    return !!(sale && (ONLINE_STORE[text(sale.channel)] || ONLINE_STORE[text(sale.salesChannel)] || ONLINE_STORE[text(sale.orderChannel)]));
  }

  /* Restaurants et cafés (propriétaire, 19 décembre 2026) : « Livraison » est un
   * mot de boutique. Chez eux chaque plateforme a son anneau, à son nom, et une
   * commande livrée par la maison est une commande à emporter. */
  var APPS = ['glovo', 'kooul', 'yassir'];
  /* assets/delivery.js, chargé après, dit quelles plateformes sont allumées et leur nom. */
  var delivery = null;
  function appName(id) { return (delivery && delivery.labelOf(id)) || id; }
  function foodTrade(tradeRegistry, tradeId) {
    try { return !!(tradeRegistry && tradeRegistry.base) && tradeRegistry.base(tradeId) === 'restaurant'; } catch (_) { return false; }
  }
  function appOf(sale) {
    var channel = text(sale.channel);
    if (APPS.indexOf(channel) >= 0 || /^pf[a-z]+$/.test(channel)) return channel;
    var found = (text(sale.label) + ' ' + text(sale.method || sale.raw || sale.methods)).match(/glovo|yassir|kooul/);
    return found ? found[0] : '';
  }
  function splitsApps(ids, tradeRegistry, tradeId) {
    return Array.isArray(ids) && ids.indexOf('takeaway') >= 0 && ids.indexOf('delivery') < 0 && foodTrade(tradeRegistry, tradeId);
  }

  function allowed(key, ids) { return key && ids.indexOf(key) >= 0 ? key : ''; }

  function key(sale, channelIds, tradeRegistry, tradeId) {
    sale = sale || {};
    var found = channelOf(sale, channelIds, tradeRegistry, tradeId);
    if (found === 'orderpro' || !splitsApps(channelIds, tradeRegistry, tradeId)) return found;
    var app = appOf(sale);
    if (app) return allowed(app, channelIds);
    return DIRECT[text(sale.channel)] === 'delivery' || /livraison|delivery/.test(text(sale.label)) ? 'takeaway' : found;
  }
  function channelOf(sale, channelIds, tradeRegistry, tradeId) {
    var ids = Array.isArray(channelIds) ? channelIds : [];
    /* Une table ouverte par Order Pro garde son numéro « OP-12 » (« OPD-12 » à
     * emporter) jusqu'au ticket, mais la caisse qui l'encaisse écrit le canal
     * « salle » : l'anneau Order Pro restait à 0 % chez un client qui commande
     * surtout par là (Pasta Corner, « Table 1 #OP-60 »). Le numéro fait foi. */
    if (allowed('orderpro', ids) && /(?:^|[\s#])OPD?-\d+\b/.test(String(sale.label || '') + ' ' + String(sale.orderRef || sale.ref || ''))) return 'orderpro';
    var candidates = [sale.channel, sale.salesChannel, sale.orderChannel];
    for (var i = 0; i < candidates.length; i += 1) {
      var direct = DIRECT[text(candidates[i])] || text(candidates[i]);
      if (allowed(direct, ids)) return direct;
    }

    if (onlineStore(sale)) return '';

    var label = text(sale.label || sale.orderRef || sale.ref);
    var tender = text(sale.method || sale.raw || sale.methods);
    if (/aemporter|takeaway/.test(label) && allowed('takeaway', ids)) return 'takeaway';
    if (/livraison|delivery|glovo|yassir/.test(label + tender) && allowed('delivery', ids)) return 'delivery';
    if (/reservationretrait|clickcollect|pickup/.test(label) && allowed('pickup', ids)) return 'pickup';
    if (/orderpro/.test(label) && allowed('orderpro', ids)) return 'orderpro';
    if (text(sale.origin) === 'orderpro' && allowed('orderpro', ids)) return 'orderpro';

    var tableEvidence = !!(sale.table || sale.tableNo || sale.session)
      || /^visit-/.test(String(sale.id || ''));
    if (tableEvidence) {
      if (text(sale.zone) === 'terrasse' && allowed('terrace', ids)) return 'terrace';
      if (allowed('dining', ids)) return 'dining';
    }

    /* Older till rows were written without a channel. Once explicit fulfilment
     * evidence has been excluded, the remaining path is deterministic for the
     * two established tills: restaurant caisse = dining, boutique caisse =
     * counter. Keep both fallbacks tied to their trade family and registry so a
     * foreign/imported receipt can never be silently relabelled. */
    var base = '';
    try { base = tradeRegistry && tradeRegistry.base ? tradeRegistry.base(tradeId) : ''; } catch (_) {}
    if (base === 'restaurant' && text(sale.origin) === 'caisse' && allowed('dining', ids)) return 'dining';
    if (base === 'boutique' && text(sale.origin) === 'caisse' && allowed('counter', ids)) return 'counter';
    return '';
  }

  /* A refund comes off the channel of the sale it reverses, on the day it is
   * paid back, the way « MAD encaissé » and the day report count money kept.
   * Without it a day with a 20,40 card refund showed Salle on 425 while every
   * other figure on the screen said 404,10. A refund whose sale cannot be found
   * leaves the total and stays unclassified. No channel goes below zero. */
  /* En centimes entiers d'un bout à l'autre : la somme des parts égale le total
   * au centime, sans dérive de flottant. */
  function cents(value) {
    var n = Math.round((+value || 0) * 100);
    return Number.isFinite(n) ? n : 0;
  }

  /* Boutique : « Chèque » est un anneau de règlement posé à côté des canaux
   * (propriétaire, 29 octobre 2026). Seul l'argent d'un passage au comptoir y
   * va : la part en chèque d'un ticket (paymentParts) ou tout le ticket payé
   * par chèque. Une livraison reste une livraison, quel que soit son moyen. */
  function chequeCents(sale, amount) {
    if (text(sale.method) === 'cheque') return amount;
    var parts = Array.isArray(sale.paymentParts) ? sale.paymentParts : [];
    var sum = parts.reduce(function (n, p) {
      return n + (p && text(p.method) === 'cheque' ? Math.max(0, Number.isSafeInteger(+p.amountCents) ? +p.amountCents : cents(p.amount)) : 0);
    }, 0);
    return Math.min(amount, sum);
  }

  /* Une vente partie en livraison vaut son ticket le jour de la vente, même si
   * l'argent arrive plus tard (la part « livraison » de paymentParts, que le
   * serveur garde à 0 MAD encaissé). L'encaissement du livreur, écrit ensuite
   * par /api/receivables (« Livraison reçue · … », canal delivery), règle cette
   * même vente : il ne compte pas une seconde fois. Amira Boutique, 29 octobre
   * 2026 : une livraison du jour laissait l'anneau Livraison à 0 %. */
  function deliveryOwedCents(sale) {
    var parts = Array.isArray(sale.paymentParts) ? sale.paymentParts : [];
    return parts.reduce(function (n, p) {
      return n + (p && text(p.method) === 'delivery' ? Math.max(0, Number.isSafeInteger(+p.amountCents) ? +p.amountCents : cents(p.amount)) : 0);
    }, 0);
  }
  function deliveryCollection(sale) {
    return text(sale.channel) === 'delivery' && /^Livraison reçue · /.test(String(sale.label || ''));
  }

  /* Le flux donne à un remboursement son propre numéro, jamais celui de la
   * vente annulée. Son libellé, lui, est écrit par /api/sale/refund :
   * « Remboursement · » + le libellé du ticket. On reprend donc le dernier
   * ticket du même nom encaissé avant lui. Sans cela, quatre remboursements
   * vidaient les quatre anneaux (Amira Café, 19 décembre 2026). */
  var REFUND_LABEL = 'Remboursement · ';
  function refundedSale(list, refund) {
    var label = String((refund && refund.label) || '');
    if (label.indexOf(REFUND_LABEL) !== 0 || label.length === REFUND_LABEL.length) return null;
    var at = +refund.ts || 0;
    var found = null;
    list.forEach(function (sale) {
      if (!sale || !(+sale.amount > 0) || !((+sale.ts || 0) <= at)) return;
      if ((REFUND_LABEL + String(sale.label || '')).slice(0, 80) !== label) return;
      if (!found || (+sale.ts || 0) > (+found.ts || 0)) found = sale;
    });
    return found;
  }

  function breakdown(rows, channelIds, from, to, tradeRegistry, tradeId, refunds) {
    var amounts = Object.create(null);
    var total = 0;
    var classified = 0;
    var list = Array.isArray(rows) ? rows : [];
    var cheque = Array.isArray(channelIds) && channelIds.indexOf('cheque') >= 0;
    var delivery = Array.isArray(channelIds) && channelIds.indexOf('delivery') >= 0 ? 'delivery' : splitsApps(channelIds, tradeRegistry, tradeId) ? 'takeaway' : '';
    list.forEach(function (sale) {
      var ts = +(sale && sale.ts) || 0;
      if (ts < from || ts >= to) return;
      var amount = Math.max(0, cents(sale && sale.amount));
      var owed = delivery ? deliveryOwedCents(sale) : 0;
      if (owed > 0) { total += owed; amounts[delivery] = (amounts[delivery] || 0) + owed; classified += owed; }
      if (!(amount > 0) || (delivery && deliveryCollection(sale))) return;
      total += amount;
      var channel = key(sale, channelIds, tradeRegistry, tradeId);
      var byCheque = cheque && (channel === 'counter' || !channel) ? chequeCents(sale, amount) : 0;
      if (byCheque > 0) { amounts.cheque = (amounts.cheque || 0) + byCheque; classified += byCheque; amount -= byCheque; }
      if (!channel || !(amount > 0)) return;
      amounts[channel] = (amounts[channel] || 0) + amount;
      classified += amount;
    });
    var byId = null;
    (Array.isArray(refunds) ? refunds : []).forEach(function (refund) {
      var ts = +(refund && refund.ts) || 0;
      if (ts < from || ts >= to) return;
      var amount = Math.abs(cents(refund && refund.amount));
      if (!(amount > 0)) return;
      if (!byId) {
        byId = Object.create(null);
        list.forEach(function (sale) {
          var id = sale && (sale.saleId || sale.id);
          if (id && (+sale.amount || 0) > 0) byId[String(id)] = sale;
        });
      }
      var sale = byId[String(refund.saleId || '')] || refundedSale(list, refund);
      var channel = sale ? key(sale, channelIds, tradeRegistry, tradeId) : key(refund, channelIds, tradeRegistry, tradeId);
      if (cheque && text(refund.method) === 'cheque' && amounts.cheque > 0) channel = 'cheque';   // rendu par chèque : sort de l'anneau Chèque
      total -= amount;
      if (!channel || !(amounts[channel] > 0)) return;
      var take = Math.min(amount, amounts[channel]);
      amounts[channel] -= take;
      classified -= take;
    });
    // A ring cannot represent debt. If unmatched refunds exceed the net,
    // do not invent a channel allocation: show the remaining net as unknown.
    // The revenue headline continues to carry the complete signed amount.
    total = Math.max(0, total);
    classified = Math.max(0, classified);
    if (classified > total) { amounts = Object.create(null); classified = 0; }
    var out = Object.create(null);
    Object.keys(amounts).forEach(function (k) { out[k] = amounts[k] / 100; });
    return { amounts: out, total: total / 100, classified: classified / 100, unknown: Math.max(0, total - classified) / 100 };
  }

  /* Les anneaux d'une boutique suivent ce qu'elle vend vraiment (CHICTRATEC SL,
   * 24 nov. 2026 : comptoir et Shopify). « Boutique en ligne » s'ajoute après
   * Comptoir dès qu'une vente en ligne est dans les livres ; hors du Maroc,
   * « Chèque » s'en va (aucun commerce espagnol n'est réglé par chèque). Les
   * autres métiers ne bougent pas. */
  /* Ce qu'un registre contient (plateformes vues, ventes en ligne) ne change
   * qu'avec lui : KiwiSales.list rend le même tableau, figé, tant qu'il n'a pas bougé. */
  var ledgers = new WeakMap();
  function facts(rows, name, read) {
    if (!Array.isArray(rows)) return read([]);
    if (!Object.isFrozen(rows)) return read(rows);
    var all = ledgers.get(rows);
    if (!all) ledgers.set(rows, all = {});
    return name in all ? all[name] : (all[name] = read(rows));
  }
  function appsIn(rows) {
    var apps = [];
    rows.forEach(function (sale) {
      var app = sale && +sale.amount > 0 ? appOf(sale) : '';
      if (app && apps.indexOf(app) < 0) apps.push(app);
    });
    return apps;
  }
  function sellsOnline(rows) { return rows.some(onlineStore); }
  function rings(ids, rows, country, tradeRegistry, tradeId) {
    var out = Array.isArray(ids) ? ids.slice() : [];
    var place = out.indexOf('delivery');
    if (place >= 0 && out.indexOf('takeaway') >= 0 && foodTrade(tradeRegistry, tradeId)) {
      /* Les plateformes allumées, puis toute autre qui a déjà vendu. */
      var shown = delivery ? delivery.platforms().filter(function (p) { return p.on; }).map(function (p) { return p.id; }) : [];
      facts(rows, 'apps', appsIn).forEach(function (app) { if (shown.indexOf(app) < 0) shown.push(app); });
      out.splice.apply(out, [place, 1].concat(shown));
    }
    var at = out.indexOf('counter');
    if (at < 0 || out.indexOf('cheque') < 0) return out;
    if (out.indexOf('eshop') < 0 && facts(rows, 'online', sellsOnline)) out.splice(at + 1, 0, 'eshop');
    var c = String(country || '').toUpperCase();
    if (c && c !== 'MA') out = out.filter(function (id) { return id !== 'cheque'; });
    return out;
  }

  root.KiwiChannelSales = { key: key, breakdown: breakdown, rings: rings, appName: appName, useDelivery: function (api) { delivery = api; } };
})(window);
