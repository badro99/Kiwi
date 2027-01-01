/* ═══════════════════════════════════════════════════════════════════════════
 * Kiwi · FACTURE DE VENTE — Document A4 légal & numérotation serveur D1
 * ---------------------------------------------------------------------------
 * Règles fondamentales :
 * 1. Une vente = une seule facture, numérotée séquentiellement (F-2026-0001).
 * 2. Horodatage exact : issuedTs est la date de la vente, jamais Date.now().
 * 3. Snapshot figé : les données légales du vendeur et du client sont scellées.
 * 4. Règle comptable : TTC au centime près, HT + TVA = TTC.
 * 5. Si l'ICE est manquant : bandeau d'alerte sur la facture sans bloquer.
 * 6. PDF natif : boîte de dialogue du navigateur pré-titrée F-AAAA-XXXX.
 * ═══════════════════════════════════════════════════════════════════════════ */
(() => {
  'use strict';

  function esc(v) {
    return String(v ?? '').replace(/[&<>'"]/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;',
    }[c]));
  }

  /* Le document A4 (html()) est une facture légale : libellés, montants et dates
     y restent en français, quelle que soit la langue du tableau de bord, comme
     le veut le droit comptable marocain. Seul l'habillage autour d'elle (aperçu,
     messages, fiche client) suit la langue active. FR est le texte d'origine ;
     EN et AR viennent des clés invoice.* de assets/i18n.js. */
  function L(key, fr) {
    try {
      const i18n = window.KiwiI18n;
      return i18n?.T?.[i18n.getLang?.()]?.['invoice.' + key] || fr;
    } catch (_) { return fr; }
  }

  function invoiceErrorText(err) {
    const codes = {
      'invalid-type': ['invalid-type', 'Type de document invalide.'],
      'locked': ['locked', 'Document émis non modifiable.'],
      'credit-exceeds-invoice': ['credit-exceeds-invoice', 'L’avoir dépasse le solde de la facture.'],
      'conflict': ['conflict', 'Émission impossible pour le moment, réessayez.'],
      'invalid-lines': ['invalid-lines', 'Vérifiez les lignes et le total de la facture.'],
      'exempt-mention-required': ['exempt-mention-required', 'Indiquez la base légale d’exonération.'],
      'invalid-reason': ['invalid-reason', 'Le motif de l’avoir est obligatoire.'],
      'not-issued': ['not-issued', 'Le document n’est pas émis.'],
      'ice-digits': ['ice-digits', 'L’ICE ne contient que des chiffres.'],
      'ice-length': ['ice-length', 'L’ICE doit comporter exactement 15 chiffres.'],
      'ice-checksum': ['ice-checksum', 'Vérifiez chaque chiffre de l’ICE.'],

      'invalid-ice': ['iceInvalid', 'ICE client invalide (15 chiffres requis).'],
      'invalid-customer': ['invalidRequest', 'Informations de facturation invalides.'],
      'missing-sale-id': ['invalidRequest', 'Informations de facturation invalides.'],
      'bad-json': ['invalidRequest', 'Informations de facturation invalides.'],
      'forbidden-merchant': ['forbidden', 'Accès à cette facture refusé.'],
    };
    const iceDetails = { digits: 'ice-digits', length: 'ice-length', checksum: 'ice-checksum' };
    const detailKey = iceDetails[err?.reason] || ({
      "L'ICE ne contient que des chiffres.": 'ice-digits',
      "L'ICE doit comporter exactement 15 chiffres.": 'ice-length',
      "Cet ICE ne passe pas le contrôle de ses deux derniers chiffres. Vérifiez chaque chiffre.": 'ice-checksum',
    })[err?.detail];
    const [key, fallback] = codes[detailKey || err?.error || err?.code] || ['serverRefusal', 'Impossible de créer la facture. Réessayez.'];
    return L(key, fallback);
  }

  const NO_VAT = 'Cette facture partira avec une TVA à 0 % : la vôtre n’est pas réglée. Si vous êtes assujetti, réglez-la d’abord dans Paramètres, Ticket de caisse.';

  function round2(n) {
    return Math.round((+n || 0) * 100) / 100;
  }

  function fmtMoney(n) {
    const v = round2(n);
    return v.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' MAD';
  }

  /* ── Le montant en lettres ─────────────────────────────────────────────────
   * Une facture marocaine porte, sous ses totaux, « Arrêtée la présente facture à
   * la somme de : … dirhams et … centimes ». Le montant s'écrit à partir de
   * centimes entiers (jamais d'un flottant), en orthographe traditionnelle :
   * trait d'union entre dizaines et unités, « et » pour 21, 31, 41, 51, 61 et 71,
   * « quatre-vingts » et « cents » seulement quand rien ne suit, « mille »
   * invariable, « million(s) » et « milliard(s) » accordés. Au-delà de
   * 999 999 999 999 ou pour ce qui n'est pas un entier positif, on rend '' :
   * l'appelant omet la ligne plutôt que d'imprimer une somme fausse.
   * Exporté pour les gabarits de assets/invoicing/print.js : KiwiInvoice.amountWords. */
  const UNITS = ['zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix', 'onze', 'douze',
    'treize', 'quatorze', 'quinze', 'seize', 'dix-sept', 'dix-huit', 'dix-neuf'];
  const TENS = ['', '', 'vingt', 'trente', 'quarante', 'cinquante', 'soixante'];
  const MAX = 999999999999;

  /* `last` : rien ne s'accorde après ce nombre (« quatre-vingts » en fin de
     phrase, « quatre-vingt » devant un autre mot). */
  function below100(n, last) {
    if (n < 20) return UNITS[n];
    const t = Math.floor(n / 10), u = n % 10;
    if (t <= 6) return u === 0 ? TENS[t] : u === 1 ? TENS[t] + ' et un' : TENS[t] + '-' + UNITS[u];
    if (t === 7) return u === 1 ? 'soixante et onze' : 'soixante-' + UNITS[10 + u];
    if (t === 8) return u === 0 ? (last ? 'quatre-vingts' : 'quatre-vingt') : 'quatre-vingt-' + UNITS[u];
    return 'quatre-vingt-' + UNITS[10 + u];
  }

  function below1000(n, last) {
    const h = Math.floor(n / 100), r = n % 100;
    if (h === 0) return below100(r, last);
    const head = h === 1 ? 'cent' : UNITS[h] + ' cent';
    if (r === 0) return h === 1 ? 'cent' : (last ? head + 's' : head);
    return head + ' ' + below100(r, last);
  }

  function valid(n) { return typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= MAX; }

  function numberToWordsFr(n) {
    if (!valid(n)) return '';
    if (n === 0) return UNITS[0];
    const milliards = Math.floor(n / 1e9), millions = Math.floor(n / 1e6) % 1000, milliers = Math.floor(n / 1e3) % 1000, rest = n % 1000;
    const out = [];
    if (milliards) out.push(below1000(milliards, true) + ' milliard' + (milliards > 1 ? 's' : ''));
    if (millions) out.push(below1000(millions, true) + ' million' + (millions > 1 ? 's' : ''));
    if (milliers) out.push(milliers === 1 ? 'mille' : below1000(milliers, false) + ' mille');
    if (rest) out.push(below1000(rest, true));
    return out.join(' ');
  }

  /* « deux cent vingt-trois dirhams et quarante-cinq centimes ». Les centimes
     ne s'écrivent que s'il y en a ; « un million de dirhams » prend « de ». */
  function amountInWordsFr(cents) {
    const c = typeof cents === 'string' && /^\d+$/.test(cents) ? Number(cents) : cents;
    if (!valid(c)) return '';
    const dh = Math.floor(c / 100), ct = c % 100;
    const de = dh >= 1e6 && dh % 1e6 === 0 ? ' de' : '';
    const words = numberToWordsFr(dh) + de + ' dirham' + (dh > 1 ? 's' : '');
    return ct ? words + ' et ' + numberToWordsFr(ct) + ' centime' + (ct > 1 ? 's' : '') : words;
  }

  /* La formule de clôture, accordée au document. */
  const FORMULA = { invoice: 'Arrêtée la présente facture', credit_note: 'Arrêté le présent avoir', quote: 'Arrêté le présent devis' };
  function arreteFr(type, cents) {
    const words = amountInWordsFr(cents);
    return words ? (FORMULA[type] || FORMULA.invoice) + ' à la somme de : ' + words + '.' : '';
  }

  /* La ligne légale sous les totaux d'une vente de comptoir : le TTC passe en
     centimes entiers avant d'être écrit en lettres ; illisible, la ligne est omise. */
  function amountWordsLine(ttc) {
    return arreteFr('invoice', Math.round(round2(ttc) * 100));
  }

  /* Le jour et l'heure du commerce, jamais ceux de l'appareil : une vente du 31 décembre à 23 h 30
     portait un numéro F-2026 et la date du 1er janvier sur un ordinateur en avance d'une heure. */
  function shopClock(ts) {
    const t = ts ? +new Date(ts) : NaN;
    if (!Number.isFinite(t)) return null;
    const own = window.KiwiReceipt?.zone?.() || 'Africa/Casablanca';
    const parts = new (globalThis.KiwiZoneLaw?.DateTimeFormat || Intl.DateTimeFormat)('fr-FR', { timeZone: own, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(t);
    return Object.fromEntries(parts.map((x) => [x.type, x.value]));
  }

  function fmtDate(ts) {
    const c = shopClock(ts);
    return c ? `${c.day}/${c.month}/${c.year}` : '·';
  }

  function fmtDateTime(ts) {
    const c = shopClock(ts);
    return c ? `${fmtDate(ts)} à ${c.hour}:${c.minute}` : '·';
  }

  function validIce(v) {
    const digits = String(v == null ? '' : v).replace(/[\s.\u00a0\u202f-]/g, '');
    return /^\d{15}$/.test(digits) ? digits : '';
  }

  function getSellerBusiness(venue) {
    function getLocal(k) {
      try {
        if (typeof localStorage !== 'undefined' && localStorage && typeof localStorage.getItem === 'function') {
          return localStorage.getItem(k);
        }
      } catch (_) {}
      return null;
    }

    const activeVid = venue
      || (window.KiwiVenue && window.KiwiVenue.getVenue && window.KiwiVenue.getVenue())
      || (window.KiwiStore && window.KiwiStore.currentVenue && window.KiwiStore.currentVenue())
      || (window.KiwiLive && window.KiwiLive.merchant && window.KiwiLive.merchant())
      || getLocal('kiwiLiveMerchant')
      || '';

    let raw = {};
    try {
      if (window.KiwiReceipt && typeof window.KiwiReceipt.business === 'function') {
        const b = window.KiwiReceipt.business(activeVid);
        if (b && typeof b === 'object') raw = JSON.parse(JSON.stringify(b));
      }
    } catch (_) {}

    let vd = {};
    try {
      vd = window.KiwiVenue?.getCurrentVenueData?.() || {};
    } catch (_) {}

    let cfg = {};
    try {
      if (window.KiwiReceipt && typeof window.KiwiReceipt.config === 'function') {
        cfg = window.KiwiReceipt.config(activeVid) || {};
      }
    } catch (_) {}

    const rawLegal = (raw.legal && typeof raw.legal === 'object') ? raw.legal : {};
    const vdLegal = (vd.legal && typeof vd.legal === 'object') ? vd.legal : {};
    const legal = Object.assign({}, vdLegal, rawLegal);

    /* Une facture porte l'identité légale de CE commerce, et de lui seul.
     * Les replis balayaient tout le localStorage (chaque `kiwi:business:v1:*`,
     * chaque clé finissant par `:ice`) : un navigateur qui avait connu deux
     * commerces (vue opérateur, changement de compte, démo) imprimait l'ICE,
     * la raison sociale et l'adresse de l'un sur la facture de l'autre. On ne
     * lit plus que les clés de ce commerce, sous ses différents alias. */
    const own = [activeVid, vd.id, vd.slug, vd.merchant,
      window.KiwiLive?.merchant?.(), getLocal('kiwiLiveMerchant')]
      .filter(Boolean).map(String);
    own.slice().forEach((id) => { if (id.indexOf('v-') !== 0) own.push('v-' + id); });
    own.forEach((id) => {
      const rawBiz = getLocal('kiwi:business:v1:' + id);
      if (!rawBiz) return;
      try {
        const parsed = JSON.parse(rawBiz);
        if (!parsed || typeof parsed !== 'object') return;
        const pLegal = parsed.legal || {};
        if (!validIce(legal.ice)) legal.ice = validIce(pLegal.ice || parsed.ice) || legal.ice;
        ['fiscal', 'rc', 'patente', 'address', 'city', 'phone', 'cnss', 'email', 'legalName'].forEach((fk) => {
          if (!legal[fk] && (pLegal[fk] || parsed[fk])) legal[fk] = pLegal[fk] || parsed[fk];
        });
        if (!raw.logo && parsed.logo) raw.logo = parsed.logo;
        if (!raw.name && parsed.name) raw.name = parsed.name;
      } catch (_) {}
    });

    // Legacy per-venue settings slots (kiwiSet:biz:<venue>:<field>).
    const demoVids = ['cafeAtlas', 'maisonMansour', 'spaBahia'];
    const vidsToCheck = [activeVid, 'primary', 'own', 'scoped', 'default'].filter(Boolean);
    if (demoVids.includes(activeVid)) vidsToCheck.push(activeVid);
    if (!validIce(legal.ice)) {
      try {
        for (const vid of vidsToCheck) {
          ['ice', 'fiscal', 'rc', 'patente', 'address', 'city', 'phone', 'cnss', 'email', 'legalName'].forEach((k) => {
            const v = getLocal('kiwiSet:biz:' + vid + ':' + k);
            if (!v) return;
            if (k === 'ice') { if (!validIce(legal.ice) && validIce(v)) legal.ice = validIce(v); }
            else if (!legal[k]) legal[k] = v;
          });
          if (validIce(legal.ice)) break;
        }
      } catch (_) {}
    }

    let meData = {};
    try {
      ['kiwiMe', 'kiwiAccount'].forEach((key) => {
        const meRaw = getLocal(key);
        if (meRaw) {
          try {
            const p = JSON.parse(meRaw);
            if (p && typeof p === 'object') {
              meData = Object.assign({}, p, meData);
              if (!validIce(legal.ice) && validIce(p.ice || p.legal?.ice)) legal.ice = validIce(p.ice || p.legal?.ice);
              ['fiscal', 'rc', 'patente', 'address', 'city', 'phone', 'cnss', 'email', 'legalName'].forEach((fk) => {
                if (!legal[fk] && (p[fk] || p.legal?.[fk])) legal[fk] = p[fk] || p.legal[fk];
              });
              if (!raw.logo && p.logo) raw.logo = p.logo;
            }
          } catch (_) {}
        }
      });
    } catch (_) {}

    const name = raw.name || raw.tradeName || vd.fullDisplay || vd.name || meData.business || window.KiwiMe?.business || 'Kiwi Commerce';
    const legalName = legal.legalName || raw.legalName || vd.legalName || meData.legalName || name;
    const tradeName = raw.tradeName || vd.tradeName || '';
    const address = legal.address || raw.address || vd.address || meData.address || '';
    const city = legal.city || raw.city || vd.city || meData.city || 'Maroc';
    const phone = legal.phone || raw.phone || vd.phone || meData.phone || '';
    /* « · » est le tiret d'affichage d'un champ vide, pas un ICE : le prendre
     * pour tel imprimait « ICE : · » et taisait l'avertissement de mention
     * obligatoire. Un ICE marocain fait 15 chiffres ; tout le reste est absent. */
    const ice = validIce(legal.ice) || validIce(raw.ice) || validIce(raw.legal?.ice) || validIce(vd.ice) || validIce(meData.ice) || '';
    const fiscal = legal.fiscal || legal.if || raw.fiscal || raw.if || vd.fiscal || vd.if || meData.fiscal || meData.if || '';
    const rc = legal.rc || raw.rc || vd.rc || meData.rc || '';
    const patente = legal.patente || raw.patente || vd.patente || meData.patente || '';
    const cnss = legal.cnss || raw.cnss || vd.cnss || meData.cnss || '';
    const email = legal.email || raw.email || vd.email || meData.email || '';
    const logo = raw.logo || cfg?.look?.logo || vd.logo || vd.profileInfo?.logo || meData.logo || '';

    return {
      name,
      legalName,
      tradeName,
      address,
      city,
      phone,
      ice,
      fiscal,
      rc,
      patente,
      cnss,
      email,
      logo,
      legal: {
        legalName,
        address,
        city,
        phone,
        ice,
        fiscal,
        rc,
        patente,
        cnss,
        email,
      },
    };
  }

  function getTvaRate(venue) {
    try {
      if (window.KiwiReceipt && typeof window.KiwiReceipt.config === 'function') {
        const cfg = window.KiwiReceipt.config(venue);
        if (cfg && cfg.vat && cfg.vat.mode !== 'none') {
          const r = Number(cfg.vat.rate);
          return Number.isFinite(r) && r >= 0 ? r : 20;
        }
      }
    } catch (_) {}
    return 0; // Mode 'none' par défaut dans Kiwi
  }

  /* Les genres de notification, nommés une fois : un type n'est pas un libellé. */
  const TOAST = Object.freeze({ warning: 'warning', error: 'error' });

  function toast(msg, type) {
    try {
      if (window.Kiwi && typeof window.Kiwi.toast === 'function') {
        const [toastTitle, ...detail] = String(msg).split('\n');
        window.Kiwi.toast(toastTitle, { type: type || 'info', desc: detail.join('\n') });
        return;
      }
    } catch (_) {}
    if (typeof document === 'undefined' || typeof document.getElementById !== 'function') return;
    const stack = document.getElementById('toast-stack');
    if (!stack) return;
    const el = document.createElement('div');
    el.className = 'toast' + (type ? ' ' + type : '');
    const [toastTitle, ...detail] = String(msg).split('\n');
    el.textContent = toastTitle;
    if (detail.length) { const line = document.createElement('div'); line.textContent = detail.join('\n'); el.appendChild(line); }
    stack.appendChild(el);
    setTimeout(() => el.classList.add('fade'), 3000);
    setTimeout(() => el.remove(), 3300);
  }

  /* ── 1. Construction du document figé ───────────────────────────────────────
   * build(sale, opts) -> doc
   * Garantit :
   *   - issuedTs == sale.ts (date originale de la vente, jamais Date.now())
   *   - Total TTC au centime = montant exact de la vente
   *   - HT + TVA == TTC
   *   - lines null ou vide => ligne unique « Vente <ref> » */
  function build(sale, opts) {
    opts = opts || {};
    const saleTs = Number(sale && sale.ts) || Date.now();
    const rawTotal = sale?.amountCents != null
      ? Number(sale.amountCents) / 100
      : Number(sale?.amount || sale?.total || 0);
    const totalTTC = round2(rawTotal);

    const venue = opts.venue || sale?.venue || sale?.venueId || sale?.store || null;
    const seller = opts.seller ? JSON.parse(JSON.stringify(opts.seller)) : getSellerBusiness(venue);
    if (seller.legal && typeof seller.legal === 'object') {
      ['ice', 'fiscal', 'rc', 'patente', 'cnss', 'address', 'city', 'phone', 'email', 'legalName'].forEach((k) => {
        if (!seller[k] && seller.legal[k]) seller[k] = seller.legal[k];
      });
    }

    const rate = opts.tvaRate != null ? Number(opts.tvaRate) : getTvaRate(venue);
    const tvaRate = Number.isFinite(rate) && rate >= 0 ? rate : 0;

    let ht = totalTTC;
    let tva = 0;
    if (tvaRate > 0) {
      // Arrondi du HT en centimes : aucun flottant ne décide la demi-centime.
      ht = Math.floor((Math.round(totalTTC * 100) * 100 + (100 + tvaRate) / 2) / (100 + tvaRate)) / 100;
      tva = round2(totalTTC - ht);
    }

    const saleRef = String(sale?.ref || sale?.label || '').trim();
    const saleId = String(sale?.saleId || sale?.id || opts.saleId || '').trim();

    let lines = [];
    if (Array.isArray(sale?.lines) && sale.lines.length) {
      lines = sale.lines.map((l) => {
        const name = String(l?.name || l?.n || 'Article').trim();
        const qty = Math.max(0.001, Number(l?.qty ?? l?.q ?? 1) || 1);
        const lineTotal = Number(l?.total ?? l?.t);
        const totalLineTTC = Number.isFinite(lineTotal) && lineTotal >= 0
          ? round2(lineTotal)
          : round2((Number(l?.price) || 0) * qty);
        const unitTTC = round2(totalLineTTC / qty);
        return {
          name,
          qty,
          unitTTC,
          totalTTC: totalLineTTC,
        };
      });
    }

    /* Les lignes portent le prix affiché, le total ce qui a été encaissé. Après
       une remise sur le ticket (ou un arrondi), la facture listait des lignes
       dont la somme dépassait son propre total. Une ligne explicite comble
       l'écart au centime, pour que le détail se lise jusqu'au total. */
    if (lines.length) {
      const gap = Math.round(totalTTC * 100) - lines.reduce((n, l) => n + Math.round(l.totalTTC * 100), 0);
      if (gap) lines.push({ name: gap < 0 ? 'Remise' : 'Ajustement', qty: 1, unitTTC: gap / 100, totalTTC: gap / 100 });
    }

    if (!lines.length) {
      const label = saleRef ? `Vente ${saleRef}` : (sale?.label || 'Vente comptoir');
      lines = [{
        name: label,
        qty: 1,
        unitTTC: totalTTC,
        totalTTC: totalTTC,
      }];
    }

    const sellerIceStr = validIce(seller.ice) || validIce(seller.legal?.ice);
    const missingICE = !sellerIceStr;

    return {
      number: opts.number || null,
      seq: opts.seq || null,
      issuedTs: saleTs,
      seller,
      customer: opts.customer ? {
        name: String(opts.customer.name || '').trim(),
        ice: String(opts.customer.ice || '').trim(),
        if: String(opts.customer.if || '').trim(),
      } : null,
      lines,
      tvaRate,
      totals: {
        ht,
        tva,
        ttc: totalTTC,
      },
      missingICE,
      method: String(sale?.method || 'cash'),
      saleRef,
      saleId,
      createdTs: opts.createdTs || Date.now(),
    };
  }

  /* ── 2. Gabarit HTML A4 Canonical ───────────────────────────────────────────
   * html(doc) -> String
   * Gabarit unique partagé par la surface Ventes, Facturation et les Caisses. */
  function html(doc, options) {
    if (!doc) return '';
    const num = doc.number || 'Facture';
    const liveSeller = getSellerBusiness();

    // Rehydrate seller identity from live store profile whenever fields are missing or empty in snapshot
    let seller = doc.seller ? JSON.parse(JSON.stringify(doc.seller)) : {};
    if (seller.legal && typeof seller.legal === 'object') {
      ['ice', 'fiscal', 'rc', 'patente', 'cnss', 'address', 'city', 'phone', 'email', 'legalName'].forEach((k) => {
        if (!seller[k] && seller.legal[k]) seller[k] = seller.legal[k];
      });
    }
    ['ice', 'fiscal', 'rc', 'patente', 'cnss', 'address', 'city', 'phone', 'email', 'logo', 'legalName', 'name'].forEach((k) => {
      if ((seller[k] == null || String(seller[k]).trim() === '') && liveSeller[k]) {
        seller[k] = liveSeller[k];
      }
    });

    const biz = seller.name || 'Kiwi Commerce';
    const legalName = seller.legalName || biz;
    const tradeName = seller.tradeName || '';
    const lines = doc.lines || [];
    const cust = doc.customer || null;
    const totals = doc.totals || { ht: 0, tva: 0, ttc: 0 };
    const tvaRate = doc.tvaRate || 0;
    const arrete = amountWordsLine(totals.ttc);

    const sellerLogo = seller.logo || '';
    const initials = (String(biz).replace(/\s*·.*$/, '').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('') || 'K').toUpperCase();

    const sellerAddress = [seller.address, seller.city].filter(Boolean).map(esc).join(', ');
    const sellerMeta = [
      sellerAddress,
      seller.phone ? `Tél : ${esc(seller.phone)}` : '',
      seller.email ? `Email : ${esc(seller.email)}` : '',
    ].filter(Boolean).join(' · ');

    const sellerLegalBlock = [
      `<strong>${esc(legalName)}</strong>`,
      tradeName && tradeName !== legalName ? `<em>Enseigne : ${esc(tradeName)}</em>` : '',
      sellerAddress ? `${sellerAddress}` : '',
      seller.phone ? `Tél : ${esc(seller.phone)}` : '',
      seller.email ? `Email : ${esc(seller.email)}` : '',
      validIce(seller.ice) ? `<strong>ICE :</strong> ${esc(validIce(seller.ice))}` : '',
      seller.fiscal ? `<strong>IF :</strong> ${esc(seller.fiscal)}` : '',
      seller.rc ? `<strong>RC :</strong> ${esc(seller.rc)}` : '',
      seller.patente ? `<strong>Patente :</strong> ${esc(seller.patente)}` : '',
    ].filter(Boolean).join('<br>');

    const customerLegal = cust ? [
      `<strong>${esc(cust.name || 'Client')}</strong>`,
      cust.ice ? `<strong>ICE :</strong> ${esc(cust.ice)}` : '',
      cust.if ? `<strong>IF :</strong> ${esc(cust.if)}` : '',
    ].filter(Boolean).join('<br>') : '<strong>Client de passage</strong><br>Vente au comptoir';

    /* Le drapeau du snapshot ne suffit pas : une facture figée avec « · »
     * comme ICE le portait à false. On juge sur l'ICE lui-même. */
    const sellerIceStr = validIce(seller.ice) || validIce(seller.legal?.ice);
    const isMissingICE = !sellerIceStr || Boolean(doc.missingICE);

    const iceBanner = isMissingICE ? `
      <div class="ice-alert">
        <strong>Attention :</strong> Mention obligatoire manquante · L’ICE de votre établissement n’est pas renseigné.
        Veuillez le compléter dans <em>Paramètres → Mes établissements</em> pour une stricte conformité fiscale.
      </div>` : '';

    return `<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <base href="${esc(document.baseURI)}">
  <title>${esc(num)}</title>
  <style>
    @page { size: A4; margin: 16mm 18mm; }
    * { box-sizing: border-box; }
    body { font: 12.5px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color: #1e293b; margin: 0; padding: 0; background: #fff; line-height: 1.45; }
    .top { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2.5px solid #087653; padding-bottom: 18px; }
    .brand-wrap { max-width: 58%; }
    .seller-logo { display: block; max-height: 48px; max-width: 190px; object-fit: contain; border-radius: 4px; margin-bottom: 5px; }
    .logo-fallback { display: inline-flex; align-items: center; margin-bottom: 5px; }
    .brand-initials { display: inline-flex; align-items: center; justify-content: center; width: 36px; height: 36px; border-radius: 8px; background: #f0fdf4; color: #087653; font-weight: 800; font-size: 13.5px; border: 1.5px solid #bbf7d0; }
    .biz-name { font-size: 17px; font-weight: 700; color: #0f172a; margin-top: 4px; letter-spacing: -0.01em; }
    .meta { color: #64748b; font-size: 11px; line-height: 1.45; margin-top: 3px; }
    .doc-head { text-align: right; }
    .doc-title { font-size: 24px; font-weight: 800; color: #087653; margin: 0 0 4px; letter-spacing: -0.02em; }
    .doc-meta { color: #475569; font-size: 12px; line-height: 1.5; }
    .ice-alert { margin-top: 14px; padding: 10px 14px; background: #fef2f2; border: 1px solid #f87171; border-left: 4px solid #dc2626; color: #991b1b; font-size: 11.5px; border-radius: 4px; }
    @media print { .ice-alert { display: none; } } /* rappel pour le commerçant, jamais sur la feuille du client */
    .parties { display: grid; grid-template-columns: 1fr 1fr; gap: 32px; padding: 22px 0 18px; border-bottom: 1px solid #e2e8f0; }
    .label { font-size: 10px; letter-spacing: 0.1em; text-transform: uppercase; color: #64748b; font-weight: 600; margin-bottom: 6px; }
    .party-body { font-size: 12px; color: #334155; line-height: 1.55; }
    table { width: 100%; border-collapse: collapse; margin-top: 18px; }
    th { background: #f8fafc; text-align: left; color: #475569; font-weight: 600; font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; padding: 10px 8px; border-bottom: 1px solid #cbd5e1; }
    td { padding: 11px 8px; border-bottom: 1px solid #e2e8f0; font-size: 12px; color: #1e293b; }
    th.r, td.r { text-align: right; }
    .totals-wrap { display: flex; justify-content: space-between; align-items: flex-start; margin-top: 18px; }
    .payment-info { font-size: 11.5px; color: #64748b; line-height: 1.6; max-width: 320px; }
    .totals { width: 260px; }
    .tot-row { display: flex; justify-content: space-between; padding: 5px 0; font-size: 12px; color: #475569; }
    .tot-row.grand { border-top: 2px solid #087653; margin-top: 6px; padding-top: 10px; font-size: 16px; font-weight: 800; color: #087653; }
    .amount-words { margin: 14px 0 0; font-size: 12px; line-height: 1.5; color: #1e293b; }
    .footer { position: fixed; bottom: 0; left: 0; right: 0; display: flex; justify-content: space-between; align-items: flex-end; color: #94a3b8; font-size: 9.5px; border-top: 1px solid #e2e8f0; padding-top: 8px; background: #fff; }
    .footer-legal { max-width: 68%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; line-height: 1; padding-bottom: 2px; }
    .footer-powered { display: inline-flex; align-items: flex-end; gap: 5px; color: #64748b; font-size: 9.5px; }
    .footer-powered .pw-txt { color: #94a3b8; font-size: 8px; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; line-height: 1; display: inline-block; padding-bottom: 1.5px; }
    .footer-powered .pw-logo { height: 13.5px; width: auto; display: block; }
  </style>
</head>
<body>
  <div class="top">
    <div class="brand-wrap">
      ${sellerLogo ? `
        <div class="logo"><img src="${esc(sellerLogo)}" alt="${esc(biz)}" class="seller-logo"></div>
      ` : `
        <div class="logo-fallback"><span class="brand-initials">${esc(initials)}</span></div>
      `}
      <div class="biz-name">${esc(biz)}</div>
      ${sellerMeta ? `<div class="meta">${sellerMeta}</div>` : ''}
    </div>
    <div class="doc-head">
      <h1 class="doc-title">${esc(num)}</h1>
      <div class="doc-meta">
        <strong>Date d’émission :</strong> ${esc(fmtDate(doc.issuedTs))}<br>
        <strong>Vente du :</strong> ${esc(fmtDateTime(doc.issuedTs))}<br>
        ${doc.saleRef ? `<strong>Réf. ticket :</strong> ${esc(doc.saleRef)}<br>` : ''}
        <strong>Statut :</strong> <span style="color:#047857;font-weight:600;">Payée</span>
      </div>
    </div>
  </div>

  ${iceBanner}

  <div class="parties">
    <div>
      <div class="label">Émetteur</div>
      <div class="party-body">
        ${sellerLegalBlock || `<strong>${esc(biz)}</strong><br>${seller.city || 'Maroc'}`}
      </div>
    </div>
    <div>
      <div class="label">Facturé à</div>
      <div class="party-body">
        ${customerLegal}
      </div>
    </div>
  </div>

  <table>
    <thead>
      <tr>
        <th style="width:50%;">Désignation</th>
        <th class="r" style="width:15%;">Qté</th>
        <th class="r" style="width:17%;">Prix unit. TTC</th>
        <th class="r" style="width:18%;">Total TTC</th>
      </tr>
    </thead>
    <tbody>
      ${lines.map((l) => `
        <tr>
          <td><strong>${esc(l.name)}</strong></td>
          <td class="r">${esc(l.qty)}</td>
          <td class="r">${esc(fmtMoney(l.unitTTC))}</td>
          <td class="r"><strong>${esc(fmtMoney(l.totalTTC))}</strong></td>
        </tr>`).join('')}
    </tbody>
  </table>

  <div class="totals-wrap">
    <div class="payment-info">
      <div><strong>Règlement :</strong> ${esc(doc.method === 'card' ? 'Carte bancaire' : doc.method === 'cash' ? 'Espèces' : doc.method)}</div>
      <div>Document commercial légal émis via Kiwi POS · Vente acquittée.</div>
    </div>
    <div class="totals">
      <div class="tot-row"><span>Total HT</span><span>${esc(fmtMoney(totals.ht))}</span></div>
      <div class="tot-row"><span>TVA (${tvaRate} %)</span><span>${esc(fmtMoney(totals.tva))}</span></div>
      <div class="tot-row grand"><span>Total TTC</span><span>${esc(fmtMoney(totals.ttc))}</span></div>
    </div>
  </div>
  ${arrete ? `<p class="amount-words">${esc(arrete)}</p>` : ''}

  <div class="footer">
    <div class="footer-legal">
      ${esc(biz)}${validIce(seller.ice) ? ` · ICE : ${esc(validIce(seller.ice))}` : ''} · Facture ${esc(num)} · Document généré le ${esc(fmtDate(Date.now()))}
    </div>
    <div class="footer-powered">
      <span class="pw-txt">Propulsé par</span>
      <img src="assets/kiwi-newlogo.svg" alt="Kiwi POS" class="pw-logo">
    </div>
  </div>

  ${(options && options.autoPrint === false) ? '' : `<script>
    addEventListener('load', function() {
      setTimeout(function() { window.print(); }, 150);
    });
  <\/script>`}
</body>
</html>`;
  }

  /* ── 3. Ouverture & Impression / PDF ─────────────────────────────────────────
   * open(doc, mode) -> void
   * mode : 'pdf' | 'print' */
  function nativeInvoice() {
    const p = window.Capacitor?.Plugins?.KiwiPrinterSocket;
    return typeof p?.exportInvoice === 'function' ? p : null;
  }

  function reserveWindow() {
    if (nativeInvoice()) return null;
    try {
      const win = window.open('', '_blank');
      if (win) win.document.write('<!doctype html><title>' + esc(L('doc', 'Facture')) + '</title><p>' + esc(L('preparing', 'Préparation de la facture…')) + '</p>');
      return win;
    } catch (_) { return null; }
  }

  function preview(doc) {
    // Blocked popups / older native shells still get the actual document,
    // never a silent no-op. No invoice number is invented by this viewer.
    const overlay = document.createElement('div');
    overlay.className = 'kiwi-invoice-preview';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', L('doc', 'Facture') + ' ' + (doc.number || ''));
    overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483000;display:flex;flex-direction:column;background:#F7F5F0;color:#10251d;padding:16px;gap:12px;';
    const bar = document.createElement('div');
    bar.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:12px;';
    const title = document.createElement('strong'); title.textContent = doc.number || L('doc', 'Facture');
    const print = document.createElement('button'); print.type = 'button'; print.textContent = L('printPdf', 'Imprimer / PDF');
    const close = document.createElement('button'); close.type = 'button'; close.textContent = L('close', 'Fermer');
    [print, close].forEach(b => { b.style.cssText = 'min-height:44px;padding:8px 14px;font:inherit;'; });
    const frame = document.createElement('iframe');
    frame.title = doc.number || L('doc', 'Facture');
    frame.style.cssText = 'flex:1;width:100%;border:0;min-height:0;';
    frame.setAttribute('sandbox', 'allow-same-origin allow-modals');
    frame.srcdoc = html(doc, { autoPrint: false });
    print.onclick = () => { try { frame.contentWindow.focus(); frame.contentWindow.print(); } catch (_) { toast(L('printUnavailable', 'Impression indisponible sur cet appareil.'), TOAST.warning); } };
    const previousFocus = document.activeElement;
    const dismiss = () => { overlay.remove(); previousFocus?.focus?.(); };
    close.onclick = dismiss;
    overlay.onkeydown = e => { if (e.key === 'Escape') { e.stopPropagation(); dismiss(); } };
    bar.appendChild(title); bar.appendChild(print); bar.appendChild(close);
    overlay.appendChild(bar); overlay.appendChild(frame); document.body.appendChild(overlay); close.focus();
    return true;
  }

  function open(doc, mode, reserved) {
    if (!doc) return false;
    const num = doc.number || 'Facture';
    const native = nativeInvoice();
    if (native) {
      return native.exportInvoice({ html: html(doc, { autoPrint: false }), name: num }).then(() => true).catch(() => {
        toast(L('exportRetry', 'La facture est créée. Réessayez son export PDF.'), TOAST.warning);
        return preview(doc);
      });
    }
    let win = reserved;
    if (!win || win.closed) { try { win = window.open('', '_blank'); } catch (_) {} }
    if (!win) return preview(doc);
    try {
      win.document.open();
      win.document.write(html(doc));
      win.document.close();
      win.document.title = num;
      if (mode === 'pdf') toast(L('choosePdf', 'Choisissez « Enregistrer au format PDF » dans la fenêtre d’impression.'));
      return true;
    } catch (_) { return preview(doc); }
  }

  /* ── 4. Sheet Client léger & Mémorisation ────────────────────────────────────
   * Demande Nom, ICE (15 chiffres), IF avant la première émission. */
  function promptCustomer(saleRef, beforeResolve, noVat) {
    return new Promise((resolve) => {
      const overlay = document.createElement('div');
      overlay.className = 'modal-veil is-open';
      overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.45);z-index:99999;display:flex;align-items:center;justify-content:center;padding:16px;';
      overlay.innerHTML = `
        <div class="modal" role="dialog" style="background:#fff;border-radius:12px;max-width:380px;width:100%;padding:20px;box-shadow:0 20px 25px -5px rgba(0,0,0,0.2);color:#0f172a;font-family:inherit;">
          <h3 style="margin:0 0 6px;font-size:16px;font-weight:700;">${esc(L('forSale', 'Facture pour la vente'))} ${esc(saleRef || '')}</h3>
          <p style="margin:0 0 14px;font-size:12.5px;color:#64748b;line-height:1.45;">${esc(L('custHint', 'Renseignez les informations de facturation du client (facultatif).'))}</p>
          ${noVat ? `<p data-inv-novat role="note" style="margin:0 0 14px;padding:10px 12px;border-radius:10px;background:#FBF3E2;color:#6B4A12;font-size:12.5px;line-height:1.45;">${esc(L('noVat', NO_VAT))}</p>` : ''}
          <div style="display:flex;flex-direction:column;gap:10px;">
            <div>
              <label for="inv-cust-name" style="display:block;font-size:11px;font-weight:600;color:#475569;margin-bottom:4px;">${esc(L('custName', 'Nom ou Raison sociale'))}</label>
              <input id="inv-cust-name" data-inv-cust-name class="st-mb-input" maxlength="80" style="box-sizing:border-box;width:100%;padding:8px 10px;border:1px solid #cbd5e1;border-radius:6px;font-size:13px;" />
            </div>
            <div>
              <label for="inv-cust-ice" style="display:block;font-size:11px;font-weight:600;color:#475569;margin-bottom:4px;">${esc(L('custIce', 'ICE (15 chiffres)'))}</label>
              <input id="inv-cust-ice" data-inv-cust-ice class="st-mb-input mono" placeholder="001234567000062" maxlength="24" inputmode="numeric" style="box-sizing:border-box;width:100%;padding:8px 10px;border:1px solid #cbd5e1;border-radius:6px;font-size:13px;" />
              <div data-inv-ice-error style="color:#dc2626;font-size:11px;margin-top:2px;display:none;">${esc(L('custIceError', "L'ICE doit comporter exactement 15 chiffres."))}</div>
            </div>
            <div>
              <label for="inv-cust-if" style="display:block;font-size:11px;font-weight:600;color:#475569;margin-bottom:4px;">${esc(L('custIf', 'Identifiant Fiscal (IF)'))}</label>
              <input id="inv-cust-if" data-inv-cust-if class="st-mb-input mono" maxlength="30" style="box-sizing:border-box;width:100%;padding:8px 10px;border:1px solid #cbd5e1;border-radius:6px;font-size:13px;" />
            </div>
          </div>
          <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:18px;">
            <button type="button" data-inv-cust-skip class="st-btn" style="padding:7px 12px;border:1px solid #cbd5e1;border-radius:6px;background:transparent;cursor:pointer;font-size:12.5px;">${esc(L('skip', 'Passer'))}</button>
            <button data-activation=write type="button" data-inv-cust-confirm class="st-btn primary" style="padding:7px 14px;border:none;border-radius:6px;background:#087653;color:#fff;font-weight:600;cursor:pointer;font-size:12.5px;">${esc(L('create', 'Créer la facture'))}</button>
          </div>
        </div>`;

      document.body.appendChild(overlay);

      const nameInp = overlay.querySelector('[data-inv-cust-name]');
      const iceInp = overlay.querySelector('[data-inv-cust-ice]');
      const ifInp = overlay.querySelector('[data-inv-cust-if]');
      const iceErr = overlay.querySelector('[data-inv-ice-error]');
      nameInp.setAttribute('placeholder', L('custNameEx', 'Ex. Société Maghreb Tech'));
      ifInp.setAttribute('placeholder', L('custIfEx', 'Ex. 12345678'));

      const finish = (cust) => {
        if (beforeResolve) beforeResolve();
        overlay.remove();
        resolve(cust);
      };

      overlay.querySelector('[data-inv-cust-skip]').onclick = () => finish(null);

      overlay.querySelector('[data-inv-cust-confirm]').onclick = () => {
        const name = nameInp.value.trim().slice(0, 80);
        const ice = iceInp.value.trim();
        const ifNum = ifInp.value.trim().slice(0, 30);

        if (ice && !/^\d{15}$/.test(ice)) {
          iceErr.style.display = 'block';
          iceInp.focus();
          return;
        }

        if (!name && !ice && !ifNum) {
          finish(null);
          return;
        }

        finish({ name, ice, if: ifNum });
      };
    });
  }

  /* ── 5. Cache local & Récupération ─────────────────────────────────────────── */
  const INVOICE_CACHE_KEY = 'kiwi:sale_invoices:v1';
  function cacheKey() { return INVOICE_CACHE_KEY + ':' + (window.KiwiLive?.merchant?.() || window.KiwiVenue?.getVenue?.() || localStorage.getItem('kiwiLiveMerchant') || 'local'); }
  function getCachedInvoices() {
    try {
      const raw = localStorage.getItem(cacheKey());
      return raw ? JSON.parse(raw) : {};
    } catch (_) { return {}; }
  }

  /* Rend true quand la copie est gardée sur l'appareil, false sinon (rating 22,
     invoices#A1 : l'appelant dit alors que la rouvrir demandera le réseau). */
  function setCachedInvoice(saleId, inv) {
    try {
      const cache = getCachedInvoices();
      cache[saleId] = inv;
      localStorage.setItem(cacheKey(), JSON.stringify(cache));
      return true;
    } catch (_) { return false; }
  }

  function requestInvoice(body) {
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    let deadline;
    const read = Promise.resolve().then(() => fetch('/api/invoice', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      credentials: 'include', signal: controller?.signal, body: JSON.stringify(body),
    })).then(async res => ({ res, data: await res.json().catch(() => ({})) }));
    const timeout = new Promise((_resolve, reject) => {
      deadline = setTimeout(() => { reject(new Error('timeout')); controller?.abort(); }, 12000);
    });
    return Promise.race([read, timeout]).finally(() => clearTimeout(deadline));
  }

  /* ── 6. Génération complète (appel serveur + affichage) ──────────────────────
   * generate(sale, mode) -> Promise<doc> */
  async function generate(sale, mode) {
    if (!sale) return null;
    const saleRef = sale.ref || sale.label || '';
    const m = window.KiwiLive?.merchant?.() || window.KiwiVenue?.getVenue?.() || localStorage.getItem('kiwiLiveMerchant') || '';
    const saleId = String(sale.saleId || sale.id || '').trim();

    if (!saleId) {
      toast(L('afterSync', 'Facture disponible après synchronisation de la vente'), TOAST.warning);
      return null;
    }

    // 1. Vérifier si la facture est déjà connue localement
    /* Une facture numérotée est une copie fidèle de ce qui a été émis (rating 22,
       invoices#A0) : la réimpression ne la complète plus avec l'adresse ou l'ICE
       du profil d'aujourd'hui, et ne la réécrit pas. */
    const cached = getCachedInvoices()[saleId];
    if (cached && cached.number) {
      const copy = Object.assign({}, cached, { seller: Object.assign({}, cached.seller || {}) });
      copy.missingICE = !(validIce(copy.seller.ice) || validIce(copy.seller.legal?.ice));
      open(copy, mode);
      return copy;
    }

    // Reserve under the last real click (customer confirmation, or the
    // original click when customer data exists), never after the D1 await.
    // Do not switch tabs before the customer prompt has been answered.
    let reserved = null;
    const abandon = () => { try { if (reserved && !reserved.closed) reserved.close(); } catch (_) {} };

    // 2. Si non connue, demander les infos client (optionnel)
    /* Une TVA jamais réglée part à 0 % : on le dit avant de prendre un numéro, sans bloquer (un commerce peut n'y être pas assujetti). */
    const noVat = getTvaRate(sale.venue || sale.venueId || sale.store || null) === 0;
    let customer = null;
    if (!sale.customer) {
      customer = await promptCustomer(saleRef, () => { reserved = reserveWindow(); }, noVat);
    } else {
      customer = sale.customer;
      reserved = reserveWindow();
      if (noVat) toast(L('noVat', NO_VAT), TOAST.warning);
    }

    if (cacheKey() !== INVOICE_CACHE_KEY + ':' + (m || 'local')) { abandon(); return null; }

    // 3. Préparer le snapshot client
    const docDraft = build(sale, { customer, saleId });

    // 4. Appel serveur obligatoire pour la numérotation séquentielle D1
    toast(L('numbering', 'Numérotation de la facture…'));
    try {
      const { res, data } = await requestInvoice({ merchant: m, saleId, customer, snapshot: docDraft });

      if (!res.ok) {
        const err = data;
        if (err?.error === 'invalid-ice') {
          abandon();
          toast(invoiceErrorText(err), TOAST.error);
          return null;
        }
        if (err?.error === 'unknown-sale' || res.status === 404) {
          abandon();
          toast(L('afterSync', 'Facture disponible après synchronisation de la vente'), TOAST.warning);
          return null;
        }
        abandon();
        toast(invoiceErrorText(err), TOAST.error);
        return null;
      }

      if (cacheKey() !== INVOICE_CACHE_KEY + ':' + (m || 'local')) { abandon(); return null; }
      const invRecord = data?.invoice;
      if (!invRecord?.number || !Number.isInteger(invRecord.seq) || invRecord.seq < 1) throw new Error('invalid-invoice');
      const finalDoc = invRecord?.snapshot || docDraft;
      finalDoc.number = invRecord?.number || finalDoc.number;
      finalDoc.seq = invRecord?.seq || finalDoc.seq;
      if (invRecord?.customer) finalDoc.customer = invRecord.customer;
      
      const liveSeller = getSellerBusiness();
      finalDoc.seller = Object.assign({}, liveSeller, finalDoc.seller || {});
      ['ice', 'fiscal', 'rc', 'patente', 'cnss', 'address', 'city', 'phone', 'email', 'logo', 'legalName'].forEach((k) => {
        const empty = k === 'ice' ? !validIce(finalDoc.seller.ice) : !finalDoc.seller[k];
        if (empty && liveSeller[k]) finalDoc.seller[k] = liveSeller[k];
      });
      const sellerIce = validIce(finalDoc.seller.ice) || validIce(finalDoc.seller.legal?.ice);
      finalDoc.missingICE = !sellerIce;

      if (!setCachedInvoice(saleId, finalDoc)) toast(L('notKept', 'Facture émise, mais pas gardée sur cet appareil : la rouvrir demandera le réseau.'), TOAST.warning);
      await open(finalDoc, mode, reserved);

      try {
        document.dispatchEvent(new CustomEvent('kiwi-invoice-created', { detail: { saleId, invoice: finalDoc } }));
      } catch (_) {}

      return finalDoc;
    } catch (e) {
      abandon();
      toast(L('needConnection', 'Connexion requise pour numéroter la facture'), TOAST.warning);
      return null;
    }
  }

  function makeSaleInvoice(entry, mode) {
    if (!entry) return null;
    // Local journal IDs are NOT D1 IDs: Live Link tenant-hashes them, and
    // duplicate settlement may alias them to a canonical server receipt.
    const live = window.KiwiLive;
    const merchant = live?.merchant?.() || localStorage.getItem('kiwiLiveMerchant') || '';
    let saleId = entry.serverSaleId || entry.saleId || (entry.cursor ? entry.id : '');
    if (!saleId && typeof live?.saleIdFor === 'function') saleId = live.saleIdFor(entry, merchant);
    if (!saleId) saleId = entry.id || '';
    if (typeof live?.canonicalSaleId === 'function') saleId = live.canonicalSaleId(merchant, saleId);
    const ts = entry.ts || (entry.time instanceof Date ? entry.time.getTime() : Date.parse(entry.time));
    const sale = Object.assign({}, entry, { saleId, ts: Number.isFinite(ts) ? ts : entry.ts });
    return generate(sale, mode || 'print');
  }

  // ── L'API publique exportée ────────────────────────────────────────────────
  window.KiwiInvoice = {
    build,
    html,
    open,
    generate,
    makeSaleInvoice,
    getCachedInvoices,
    setCachedInvoice,
    promptCustomer,
    getSellerBusiness,
    amountWords: Object.freeze({ numberToWordsFr, amountInWordsFr, arreteFr }),
  };
})();
