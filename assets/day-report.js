if (typeof module === 'object' && typeof require === 'function') require('./kit/haptics.js');
/* ═══════════════════════════════════════════════════════════════════════════
 * Kiwi · RAPPORT JOURNALIER — window.KiwiDayReport
 * ---------------------------------------------------------------------------
 * Le Z de caisse, écrit UNE fois et lu par les deux surfaces. La caisse
 * l'imprime au moment de la clôture, le tableau de bord le rouvre le lendemain
 * matin — et les deux tombent sur les mêmes chiffres, parce que les deux
 * appellent build() sur la même matière.
 *
 * ── CE QUI EXISTAIT, ET POURQUOI ÇA NE SUFFISAIT PAS ───────────────────────
 * La caisse restaurant avait déjà un écran de clôture (renderCloture) : durée
 * du service, total encaissé, carte/espèces, attendu en caisse, écart. Trois
 * choses manquaient, et ce sont les trois qui comptent pour un patron qui ouvre
 * son téléphone à 8h du matin :
 *   · Le rapport n'existait QUE tant que l'onglet vivait. `closeRegister()`
 *     effaçait le poste et rechargeait la page — le lendemain, plus rien.
 *   · « Imprimer le rapport Z » affichait un toast. Rien ne sortait de
 *     l'imprimante.
 *   · Aucun détail produit. Un total de 2 000 MAD ne dit pas si la journée
 *     s'est faite sur douze jeans ou sur trois manteaux.
 *
 * ── LA RÈGLE QUI REND LA DOUBLE CLÔTURE INOFFENSIVE ────────────────────────
 * Un rapport n'est JAMAIS accumulé, il est RECALCULÉ depuis le journal des
 * ventes. Clôturer deux fois la même journée ne peut donc pas compter les
 * ventes deux fois : la deuxième clôture repart des mêmes lignes et retrouve le
 * même total. Ce qu'elle ajoute, c'est une ligne dans `revisions` — la trace de
 * la réouverture, que la comptabilité exige et que l'écrasement silencieux
 * aurait perdue. Une clôture n'efface et ne modifie AUCUNE vente : le rapport
 * est un document à côté du registre, jamais à sa place.
 *
 * ── LA JOURNÉE COMMERCIALE N'EST PAS LA JOURNÉE CIVILE ─────────────────────
 * Un restaurant qui ouvre à 10h et ferme à 1h du matin fait UNE journée, pas
 * deux. Découper à minuit couperait son service en deux rapports dont aucun ne
 * veut rien dire. `businessDay()` décale donc l'horloge de `cutoff` heures
 * (5h par défaut) avant de prendre la date : une vente à 00h30 appartient à la
 * veille, une vente à 06h00 à aujourd'hui. Le seuil est réglable par
 * établissement — une boîte de nuit le pousse à 7h, une boulangerie le descend
 * à 4h.
 *
 * ── LA CATÉGORIE D'UN PRODUIT, DANS L'ORDRE ────────────────────────────────
 *   1. `c` porté par la ligne de vente elle-même. C'est la vérité : la caisse
 *      la connaissait au moment de l'encaissement. Elle survit au fait que le
 *      commerçant renomme ou supprime la catégorie six mois plus tard.
 *   2. Sinon, le catalogue actuel (rayons boutique, carte restaurant), par nom.
 *      C'est ce qui rattrape TOUT l'historique écrit avant ce fichier.
 *   3. Sinon « Divers ». Jamais zéro, jamais inventé.
 *
 * `coverage` dit quelle part du chiffre portait un panier détaillé. Un rapport
 * dont la moitié des ventes n'ont pas de lignes doit le DIRE, pas afficher un
 * classement produits qui a l'air complet et ne l'est pas.
 *
 * ── OÙ ÇA VIT ──────────────────────────────────────────────────────────────
 * Local : `kiwi:dayreports:v1:<slug>` — le slug du magasin, pas l'identifiant
 * de venue (celui-là est propre au navigateur, cf. cloud-doc.js). Serveur :
 * store_docs, feature `dayreports`, via KiwiCloudDoc — c'est ce qui fait qu'un
 * rapport clôturé sur l'iPad du comptoir s'ouvre le lendemain sur le téléphone
 * du patron. Tout est « fail-soft » : pas de réseau, pas de migration, session
 * expirée — la copie locale reste la vérité de travail et la remontée retente.
 *
 * Chargez-moi APRÈS cloud-doc.js. Aucune dépendance DOM : ce fichier ne dessine
 * rien, il calcule et il range.
 * ═══════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  /* GENERATED SHARED KiwiDayReportModel BEGIN */
  /* Copy of functions/api/_rules-day-report.js made by tools/build-shared-rules.mjs. Edit the source, then run the tool. */
  var KiwiDayReportModel = (function () {
    /* Day-report figures. Callers supply normalized rows and the business-day bounds.
     * The ledger profile preserves the till's historic non-cash bucket and rounding;
     * the report profile preserves detailed tenders and split-tip allocation; both sum in centimes. */
    const num = function (n) { var x = +n; return isFinite(x) ? x : 0; }
    const round2 = function (n) { return Math.round(num(n) * 100) / 100; }
    const minor = function (n) { return Math.round(((Number(n) || 0) + Number.EPSILON) * 100); }
    const major = function (n) { return n / 100; }
    const ledgerFigures = function (journal, cashMovements, sinceMs) {
          const hasSince = typeof sinceMs === 'number' && Number.isFinite(sinceMs);
          let revenueC = 0, cardC = 0, cashC = 0, cashBackC = 0, tipsC = 0, cashTipsC = 0, txns = 0;   // cashBackC : rendu en espèces par CE tiroir, déjà déduit de cashC
          for (const e of journal) {
            if (!e || e.voided) continue;
            if (e.kind === 'refund' && e.refundSyncStatus === 'rejected'
              && !(e.cashHandedOut === true || Number(e.cashHandedOutAt) > 0
                || e.refundReconciliation === 'cash-handed-out')) continue;
            if (hasSince) {
              const t = (e.time instanceof Date ? e.time : new Date(e.time)).getTime();
              if (t < sinceMs) continue;
            }
            /* A refund changes net revenue and the tender balance, but it is not a
               second sale. Counting it in `txns` made one 100 MAD sale followed by
               a 20 MAD refund display 2 transactions and a 40 MAD average basket. */
            if ((e.amount > 0 || e.kind === 'complimentary') && e.kind !== 'refund') txns++;
            revenueC += minor(e.amount);
            if (e.method === 'cash') { cashC += minor(e.amount); if (e.kind === 'refund' && e.otherTill !== true) cashBackC -= minor(e.amount); } else if (e.method !== 'platform' && e.method !== 'acompte') cardC += minor(e.amount);   // une plateforme a encaissé, un acompte de réservation reçu avant : ni espèces ni carte
            const tip = e.tip || 0;
            tipsC += minor(tip);
            if (e.method === 'cash') cashTipsC += minor(tip);
          }
          let movesInC = 0, movesOutC = 0;
          for (const m of cashMovements) {
            if (!m) continue;
            if (hasSince) {
              const t = (m.time instanceof Date ? m.time : new Date(m.time)).getTime();
              if (t < sinceMs) continue;
            }
            if (m.type === 'in') movesInC += minor(m.amount); else movesOutC += minor(m.amount);
          }
          return {
            revenue: major(revenueC),
            card: major(cardC),
            cash: major(cashC), cashBack: major(cashBackC),
            tips: major(tipsC),
            cashTips: major(cashTipsC),
            txns,
            movesIn: major(movesInC),
            movesOut: major(movesOutC),
            revenueC,
            cardC,
            cashC,
            tipsC,
            cashTipsC,
            movesInC,
            movesOutC,
          };
    }
    const reportFigures = function (rows) {
      var grossC = 0, refundC = 0, refundN = 0, cashBackC = 0, txns = 0;
      var methodsC = Object.create(null), tipsC = 0, cashTipsC = 0;
      rows.forEach(function (s) {
          var isRefund = s.kind === 'refund' || s.amount < 0;
          var magC = minor(Math.abs(s.amount)), tipC = minor(s.tip);
          if (isRefund) { refundC += magC; refundN++; if ((s.method || 'cash') === 'cash' && s.otherTill !== true) cashBackC += magC; }
          else { grossC += minor(s.amount); txns++; }
          var m = s.method || 'cash';
          var tenderParts = !isRefund && s.parts && s.parts.length ? s.parts : null;
          if (tenderParts) tenderParts.forEach(function (p) {
            var method = p.method === 'avoir' ? 'credit' : p.method;
            methodsC[method] = num(methodsC[method]) + p.amountCents;
          });
          else methodsC[m] = num(methodsC[m]) + (isRefund ? -magC : minor(s.amount));
          tipsC += tipC;
          cashTipsC += s.tipMethod ? (s.tipMethod === 'cash' ? tipC : 0) : tenderParts ? Math.sign(tipC) * Math.round(Math.abs(tipC) * tenderParts.reduce(function (n, p) { return n + (p.method === 'cash' ? p.amountCents : 0); }, 0) / tenderParts.reduce(function (n, p) { return n + p.amountCents; }, 0) + 1e-9) : m === 'cash' ? tipC : 0;
      });
      var methods = Object.create(null); for (var k in methodsC) methods[k] = major(methodsC[k]);
      return { gross: major(grossC), net: major(grossC - refundC), txns: txns,
        refunds: { count: refundN, amount: major(refundC) }, cashBack: major(cashBackC), methods: methods,
        tips: major(tipsC), cashTips: major(cashTipsC) };
    }
    const expectedCash = function (opening, cash, tips, movesIn, movesOut, gap) {
      return round2(expectedCashCents(opening, cash, tips, movesIn, movesOut, gap));
    }

    const expectedCashCents = function (opening, cash, tips, movesIn, movesOut, gap) {
      return opening + cash + tips + movesIn - movesOut + gap;
    }
    return { ledgerFigures, reportFigures, expectedCash, expectedCashCents };
  })();
  /* GENERATED SHARED KiwiDayReportModel END */

  var VER = 1;
  var LOCAL_PREFIX = 'kiwi:dayreports:v1:';
  var CUTOFF_KEY = 'kiwiDayCutoff';       /* par magasin : kiwiDayCutoff:<slug> */
  var DEFAULT_CUTOFF = 5;                 /* 05:00 — couvre les services de nuit */
  /* ── COMBIEN DE JOURNÉES ON GARDE, ET POURQUOI CES NOMBRES-LÀ ──────────────
   * Le classeur est UN document JSON dans store_docs, et /api/store le passe par
   * un bornage générique (functions/api/store.js) : au plus 400 clés dans un
   * objet, au plus 120 000 nœuds dans tout le document. Dépasser l'un ou
   * l'autre fait REFUSER l'écriture — et un refus ici est le pire des échecs
   * possibles, parce qu'il est silencieux : la copie locale continue de vivre,
   * le commerçant ne voit rien, et le jour où il ouvre Kiwi sur un autre
   * appareil ses rapports n'y sont pas.
   *
   * On reste donc franchement en dessous des deux plafonds. 370 journées, c'est
   * un exercice comptable entier plus un mois de marge, et 30 clés de rab avant
   * la limite du serveur. Le budget de nœuds est le vrai garde-fou : une
   * brasserie qui vend 90 références par jour pèse ~500 nœuds la journée, soit
   * 185 000 sur un an — au-delà du plafond. `pruneToBudget()` retire d'abord
   * le détail par catégorie des anciennes journées (leurs totaux restent),
   * puis seulement les journées les plus ANCIENNES, jamais celles du mois
   * précédent ni du mois en cours. Un magasin ordinaire (20 à 40 références
   * par jour) garde ses 370 journées sans jamais approcher le budget.
   *
   * Le serveur borne AUSSI la taille du texte : `max` de `dayreports`, 1 500 000
   * caractères de JSON. Les nœuds ne la tiennent pas : un produit compte 4 nœuds
   * quelle que soit la longueur de son nom, et une boutique dont les variantes
   * s'appellent « Pantalon chino slim coton stretch bleu marine T42 » dépasse
   * 1,5 Mo bien avant 90 000 nœuds (60 journées de 300 références à 60
   * caractères : 75 000 nœuds, 1,7 Mo). Le refus est le même, aussi muet.
   * `pruneToBudget()` mesure donc aussi le JSON sérialisé, au même 75 %. */
  var KEEP_DAYS = 370;
  var NODE_BUDGET = 90000;                /* 75 % du plafond serveur : la marge est volontaire */
  var BYTE_BUDGET = 1125000;              /* 75 % des 1 500 000 caractères de `max` (functions/api/store.js) */

  /* La clé de regroupement des produits dont on ne connaît pas la catégorie.
     Une clé MACHINE, jamais affichée : le rapport sort avec un vrai libellé
     ("Divers") et un drapeau `uncat`, pour qu'aucun lecteur n'ait à reconnaître
     un fourre-tout en comparant des chaînes. Un commerçant a parfaitement le
     droit d'appeler un rayon « Divers » ; le sien ne doit pas se confondre avec
     celui-ci. */
  var UNCAT = '__kiwi_uncat__';

  /* ─────────────────────────── petits outils ─────────────────────────── */

  function ls(k) { try { return localStorage.getItem(k); } catch (_) { return null; } }
  function lset(k, v) { try { localStorage.setItem(k, v); return true; } catch (_) { return false; } }
  function num(n) { var x = +n; return isFinite(x) ? x : 0; }
  function round2(n) { return Math.round(num(n) * 100) / 100; }
  function pad2(n) { return String(n).padStart(2, '0'); }
  function ymd(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  var DEFAULT_TIMEZONE = 'Africa/Casablanca';

  /* A browser may be in Berlin while the merchant's books are in Casablanca.
     B24 · The store's zone is the one its owner declared (Horaires d'ouverture →
     /api/timezone), read back through /api/config; none declared = Casablanca.
     No device, the till included, imposes its own zone any more. */
  var zoneSeen = null;
  function merchantTimezone(slug) {
    /* Demandé pour chaque ticket : lu une fois par passe (oublié dès que le navigateur reprend la main), relu dès que l'établissement ou le fuseau change. */
    var C = window.KiwiConfig || {}, V = window.KiwiVenue, key = [slug || '', V && V.getVenue ? V.getVenue() : '', C.timezone || C.timeZone || ''].join('|'), candidates = [];
    if (!zoneSeen) { zoneSeen = new Map(); Promise.resolve().then(function () { zoneSeen = null; }); }
    if (zoneSeen.has(key)) return zoneSeen.get(key);
    try {
      var vd = window.KiwiVenue && window.KiwiVenue.getCurrentVenueData && window.KiwiVenue.getCurrentVenueData();
      if (vd && (!slug || vd.slug === slug || vd.merchant === slug || vd.id === slug)) candidates.push(vd.timezone, vd.timeZone, vd.tz);
    } catch (_) {}
    try { candidates.push(window.KiwiConfig && (window.KiwiConfig.timezone || window.KiwiConfig.timeZone)); } catch (_) {}
    try {
      var pv = window.KiwiPlatform && window.KiwiPlatform.pairedVenue && window.KiwiPlatform.pairedVenue();
      candidates.push(pv && (pv.timezone || pv.timeZone || pv.tz));
    } catch (_) {}
    zoneSeen.set(key, candidates.map(function (z) { return String(z || '').trim(); }).find(function (z) { return z && civilFormatter(z); }) || DEFAULT_TIMEZONE);
    return zoneSeen.get(key);
  }
  /* Un formateur Intl par fuseau, construit une fois. null = fuseau refusé par Intl. */
  var FORMATTERS = Object.create(null);
  function civilFormatter(zone) {
    zone = String(zone || ''); if (Object.prototype.hasOwnProperty.call(FORMATTERS, zone)) return FORMATTERS[zone];
    var f = null, o = { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' };
    try { f = new (globalThis.KiwiZoneLaw?.DateTimeFormat || Intl.DateTimeFormat)('en-CA', o); } catch (_) {}
    return (FORMATTERS[zone] = f);
  }
  function intlParts(epoch, zone) {
    var f = civilFormatter(zone), out = {}; if (!f) throw new RangeError('Invalid time zone specified: ' + zone);
    f.formatToParts(new Date(epoch)).forEach(function (p) { if (p.type !== 'literal') out[p.type] = p.value; }); return out;
  }
  /* Le décalage du fuseau, gardé par jour UTC (null = changement d'heure ce jour-là, lu par Intl) : demander à Intl l'heure de 10 000 ventes figeait un téléphone 0,25 s. */
  var SHIFTS = Object.create(null);
  function dayShift(day, zone) {
    var known = SHIFTS[zone] || (SHIFTS[zone] = new Map()), at = function (t) { var p = intlParts(t, zone); return Date.UTC(+p.year, p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - t; };
    if (!known.has(day)) { var a = at(day * 864e5); known.set(day, a === at((day + 1) * 864e5) ? a : null); }
    return known.get(day);
  }
  function civilParts(epoch, timezone) {
    var zone = timezone || DEFAULT_TIMEZONE, t = +epoch, shift = t > 0 && t < 2e14 ? dayShift(Math.floor(t / 864e5), zone) : null;
    if (shift === null) return intlParts(epoch, zone);
    var w = new Date(t + shift).toISOString();
    return { year: w.slice(0, 4), month: w.slice(5, 7), day: w.slice(8, 10), hour: w.slice(11, 13), minute: w.slice(14, 16), second: w.slice(17, 19) };
  }
  function addCivilDays(day, delta) {
    var p = String(day || '').split('-');
    var n = Date.UTC(+p[0], (+p[1] || 1) - 1, +p[2] || 1) + num(delta) * 86400000;
    return new Date(n).toISOString().slice(0, 10);
  }
  function zonedBoundary(day, hour, timezone) {
    /* Convert a merchant wall-clock timestamp to an epoch without ever
       constructing the intermediate Date in the operator's timezone. */
    var target = Date.parse(String(day) + 'T00:00:00Z') + hour * 3600000;
    var guess = target;
    for (var i = 0; i < 6; i++) {
      var p = civilParts(guess, timezone);
      var observed = Date.parse(String(p.year) + '-' + p.month + '-' + p.day + 'T' + p.hour + ':' + p.minute + ':' + p.second + 'Z');
      if (observed === target) return guess;
      guess += target - observed;
    }
    return guess;
  }

  /* Le slug du magasin — la seule clé sur laquelle la caisse et le tableau de
     bord tombent d'accord. Même cascade que clients-store.js bookId(), pour
     qu'un magasin n'ait jamais deux carnets de rapports. */
  function slugStore(name) {
    return String(name == null ? '' : name).toLowerCase().normalize('NFD')
      .replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '').slice(0, 64);
  }
  function storeSlug() {
    /* A paired till can retain the dashboard's last-selected venue from the
     * same browser. Its Z belongs to the terminal's merchant, not that venue.
     * The dashboard never loads caisse-pairing.js, so its own venue selection
     * remains authoritative there. */
    try {
      var paired = window.KiwiCaissePairing && window.KiwiCaissePairing.pairedVenue
        && window.KiwiCaissePairing.pairedVenue();
      if (paired && paired.merchant) return paired.merchant;
    } catch (_) {}
    /* TABLEAU DE BORD : the venue currently on screen takes precedence over
     * kiwiLiveMerchant, which is a single global across multiple venues. */
    try {
      var KV = window.KiwiVenue;
      if (KV && KV.isCustom && KV.isCustom() && KV.getCurrentVenueData) {
        var vd = KV.getCurrentVenueData();
        // Le slug gravé de l'établissement (venues.js › slugOf) plutôt qu'une
        // re-slugification du nom : sinon corriger l'enseigne ouvre un cahier
        // de clôtures vierge à côté de celui qui contient l'année.
        var s = vd && ((vd.slug || '') || (vd.name && slugStore(vd.name)));
        if (s) return s;
      }
    } catch (_) {}
    /* The shared merchant fallback, written on both sides at pairing. */
    var m = ls('kiwiLiveMerchant'); if (m) return m;
    /* Additional caisse pairing fallbacks for older runtimes. */
    try {
      if (window.KiwiPlatform && typeof window.KiwiPlatform.pairedMerchant === 'function') {
        var pm = window.KiwiPlatform.pairedMerchant();
        if (pm) return pm;
      }
      var pv = window.KiwiCaissePairing && window.KiwiCaissePairing.pairedVenue
        && window.KiwiCaissePairing.pairedVenue();
      if (pv && pv.merchant) return pv.merchant;
    } catch (err) {
      if (window.KiwiReportError) window.KiwiReportError(err, 'ledger:day_report_paired_merchant_scope_failed');
    }
    try {
      var pv2 = JSON.parse(ls('kiwiPairedVenue') || 'null');
      if (pv2 && (pv2.merchant || pv2.slug)) return pv2.merchant || pv2.slug;
    } catch (_) {}
    return '';
  }

  /* Vrai commerce ? Même règle que pos-sale.js et cloud-doc.js : une démo ne
     doit ni écrire ni relire de rapports, sinon un terminal qui a servi un vrai
     magasin puis repasse en démo ressort les chiffres du commerçant. */
  function isReal() {
    try {
      if (window.KiwiEnv && window.KiwiEnv.isReal && window.KiwiEnv.isReal()) return true;
      if (window.KiwiPlatform && typeof window.KiwiPlatform.isPaired === 'function' && window.KiwiPlatform.isPaired()) return true;
      if (JSON.parse(ls('kiwiPairedVenue') || 'null')) return true;
    } catch (_) {}
    try { return !!(window.KiwiVenue && window.KiwiVenue.isCustom && window.KiwiVenue.isCustom()); } catch (_) {}
    return false;
  }

  /* ──────────────────── la journée commerciale ──────────────────── */

  function cutoff(slug) {
    var k = CUTOFF_KEY + ':' + (slug || storeSlug());
    var raw = ls(k);
    if (raw == null) raw = ls(CUTOFF_KEY);            /* réglage hérité, tous magasins */
    var h = parseInt(raw, 10);
    if (isFinite(h) && h >= 0 && h <= 12) return h;   /* réglage explicite : il gagne */
    /* Rien d'explicite ? L'établissement sait à quelle heure il ferme — on le
     * lui demande plutôt que de garder un 5 h arbitraire. Un restaurant qui
     * ferme à 03:00 avait ses fins de nuit rangées dans le lendemain ; ses
     * horaires le disent maintenant sans que personne ait à régler quoi que ce
     * soit.
     *
     * derivedCutoff() ne renvoie JAMAIS moins que le plancher qu'on lui passe.
     * C'est délibéré : raccourcir la bascule d'un magasin déjà en service
     * couperait une soirée en cours en deux journées commerciales, et le
     * rapport du soir se retrouverait à cheval. On ne fait que rallonger. */
    try {
      var d = window.KiwiHours && window.KiwiHours.derivedCutoff
        && window.KiwiHours.derivedCutoff(slug || undefined, DEFAULT_CUTOFF);
      /* `typeof d === 'number'` et pas seulement isFinite(d) : derivedCutoff
       * rend null quand l'établissement n'a aucun service de nuit, et
       * isFinite(null) vaut TRUE en JavaScript (Number(null) === 0). Sans ce
       * test, un commerce fermant à 18 h se retrouvait avec une bascule à
       * `null`, et toutes les dates du rapport partaient en NaN. */
      if (typeof d === 'number' && isFinite(d) && d >= 0 && d <= 12) return d;
    } catch (_) {}
    return DEFAULT_CUTOFF;
  }
  function setCutoff(h, slug) {
    var v = parseInt(h, 10);
    if (!isFinite(v) || v < 0 || v > 12) return cutoff(slug);
    lset(CUTOFF_KEY + ':' + (slug || storeSlug()), String(v));
    try { window.dispatchEvent(new CustomEvent('kiwi:business-cutoff-changed')); } catch (_) {}
    return v;
  }

  /* businessDay(ts) → 'YYYY-MM-DD'. Une vente à 00h30 avec un seuil à 5h rend
     la date de la VEILLE : 00h30 − 5h = 19h30 hier. C'est exactement ce qu'un
     patron entend par « la recette d'hier soir ». */
  function businessDay(ts, slug) {
    var t = (ts instanceof Date) ? ts.getTime() : num(ts || nowMs());
    var zone = merchantTimezone(slug);
    var p = civilParts(t, zone);
    var day = p.year + '-' + p.month + '-' + p.day;
    return +p.hour < cutoff(slug) ? addCivilDays(day, -1) : day;
  }
  /* Les bornes réelles d'une journée commerciale, en millisecondes. */
  function dayBounds(day, slug) {
    var zone = merchantTimezone(slug);
    var h = cutoff(slug);
    return { from: zonedBoundary(day, h, zone), to: zonedBoundary(addCivilDays(day, 1), h, zone) };
  }
  var nowMs = function () { try { var t = Number(window.KiwiLive.now()); if (t > 0) return t; } catch (_) {} return Date.now(); };   // l'heure des ventes du comptoir (recalée sur le serveur), sinon l'appareil
  var mergeParts = function (l) { var by = {}; l.forEach(function (p) { by[p.method] = (by[p.method] || 0) + p.amountCents; }); return Object.keys(by).map(function (m) { return { method: m, amountCents: by[m] }; }); };   // tous les règlements comptent ; ceux d'un même mode s'additionnent
  function today(slug) { return businessDay(nowMs(), slug); }
  /* L'heure (0-23) à laquelle une vente a eu lieu, lue dans le fuseau du
     commerce et non dans celui de l'appareil : « heure de pointe » et plage
     d'ouverture se calculent avec ça, pas avec Date#getHours(). */
  function hourOf(ts, slug) {
    var t = (ts instanceof Date) ? ts.getTime() : num(ts);
    return +civilParts(t, merchantTimezone(slug)).hour;
  }
  /* La dernière journée TERMINÉE — celle que le patron regarde le matin. */
  function lastClosedDay(slug) {
    var b = dayBounds(today(slug), slug);
    return businessDay(b.from - 1000, slug);
  }
  function shiftDay(day, delta, slug) {
    return addCivilDays(day, delta);
  }

  /* ──────────────────── le vocabulaire du métier ──────────────────── */

  /* Un restaurant vend des plats rangés en familles, une boutique des articles
     rangés en rayons. Le rapport doit parler la langue du commerce qu'il décrit,
     sinon il a l'air d'un logiciel générique posé par-dessus. */
  var VOCAB = {
    restaurant: {
      fr: { item: 'plat', items: 'plats', cat: 'famille', cats: 'familles', sold: 'vendus' },
      en: { item: 'dish', items: 'dishes', cat: 'section', cats: 'sections', sold: 'sold' },
      ar: { item: 'طبق', items: 'أطباق', cat: 'قسم', cats: 'أقسام', sold: 'مباع' },
    },
    boutique: {
      fr: { item: 'article', items: 'articles', cat: 'rayon', cats: 'rayons', sold: 'vendus' },
      en: { item: 'item', items: 'items', cat: 'department', cats: 'departments', sold: 'sold' },
      ar: { item: 'صنف', items: 'أصناف', cat: 'قسم', cats: 'أقسام', sold: 'مباع' },
    },
    spa: {
      fr: { item: 'prestation', items: 'prestations', cat: 'catégorie', cats: 'catégories', sold: 'réalisées' },
      en: { item: 'service', items: 'services', cat: 'category', cats: 'categories', sold: 'performed' },
      ar: { item: 'خدمة', items: 'خدمات', cat: 'فئة', cats: 'فئات', sold: 'منجزة' },
    },
    hotel: {
      fr: { item: 'prestation', items: 'prestations', cat: 'catégorie', cats: 'catégories', sold: 'vendues' },
      en: { item: 'service', items: 'services', cat: 'category', cats: 'categories', sold: 'sold' },
      ar: { item: 'خدمة', items: 'خدمات', cat: 'فئة', cats: 'فئات', sold: 'مباعة' },
    },
    generic: {
      fr: { item: 'produit', items: 'produits', cat: 'catégorie', cats: 'catégories', sold: 'vendus' },
      en: { item: 'product', items: 'products', cat: 'category', cats: 'categories', sold: 'sold' },
      ar: { item: 'منتج', items: 'منتجات', cat: 'فئة', cats: 'فئات', sold: 'مباع' },
    },
  };
  /* Le libellé du fourre-tout, commun à tous les métiers. */
  var UNCAT_LABEL = { fr: 'Divers', en: 'Other', ar: 'متفرقات' };
  /* Les sous-types (pizzeria, fastfood, epicerie…) retombent sur leur base : le
     vocabulaire d'une pizzeria est celui d'un restaurant. */
  var BASE_OF = {
    pizzeria: 'restaurant', fastfood: 'restaurant', foodtruck: 'restaurant',
    traiteur: 'restaurant', boulangerie: 'restaurant', cafe: 'restaurant',
    epicerie: 'boutique', pharmacie: 'boutique', librairie: 'boutique',
    fleuriste: 'boutique', pressing: 'boutique',
    coiffure: 'spa', gym: 'spa', institut: 'spa',
  };
  function businessType() {
    var t = '';
    try { t = (window.KiwiConfig && window.KiwiConfig.type) || ''; } catch (_) {}
    if (!t) { try { t = (window.KiwiVenue && window.KiwiVenue.getCurrentVenueData && (window.KiwiVenue.getCurrentVenueData() || {}).type) || ''; } catch (_) {} }
    if (!t) { try { var pv = (window.KiwiPlatform && typeof window.KiwiPlatform.pairedVenue === 'function' && window.KiwiPlatform.pairedVenue()) || JSON.parse(ls('kiwiPairedVenue') || 'null'); t = (pv || {}).type || ''; } catch (_) {} }
    t = String(t || '').toLowerCase();
    return BASE_OF[t] || (VOCAB[t] ? t : 'generic');
  }
  function lang() {
    try { return (window.KiwiI18n && window.KiwiI18n.getLang && window.KiwiI18n.getLang()) || 'fr'; } catch (_) { return 'fr'; }
  }
  function vocab(type, l) {
    var base = VOCAB[type || businessType()] || VOCAB.generic;
    var k = l || lang();
    var v = base[k] || base.fr;
    return { item: v.item, items: v.items, cat: v.cat, cats: v.cats, sold: v.sold,
             uncat: UNCAT_LABEL[k] || UNCAT_LABEL.fr };
  }

  /* ──────────────────── produit → catégorie ──────────────────── */

  /* L'index du catalogue ACTUEL, par nom normalisé. Sert de repêchage pour tout
     l'historique écrit avant que les ventes ne portent leur catégorie. */
  function categoryIndex() {
    var idx = Object.create(null);
    var put = function (name, cat) {
      var k = String(name || '').trim().toLowerCase();
      if (k && cat && !idx[k]) idx[k] = String(cat).trim();
    };
    /* Boutique — rayons. */
    try {
      var BC = window.KiwiBoutiqueCatalog;
      if (BC && BC.listProducts) {
        var cats = Object.create(null);
        (BC.listCategories() || []).forEach(function (c) { if (c && c.id) cats[c.id] = c.name; });
        (BC.listProducts({ all: true }) || []).forEach(function (p) { if (p) put(p.name, cats[p.categoryId]); });
      }
    } catch (_) {}
    /* Restaurant / prestations — la carte. */
    try {
      var MS = window.KiwiMenuStore;
      var d = MS && MS.data && MS.data();
      if (d) {
        var mc = Object.create(null);
        (d.cats || []).forEach(function (c) { if (c && c.id) mc[c.id] = c.name; });
        (d.items || []).forEach(function (it) { if (it) put(it.name, mc[it.catId]); });
      }
    } catch (_) {}
    /* La carte de démonstration exposée par venues.js (KiwiMenu.items). */
    try {
      var KM = window.KiwiMenu;
      if (KM && KM.items) (KM.items() || []).forEach(function (it) { if (it) put(it.name, it.category); });
    } catch (_) {}
    return idx;
  }

  /* A receipt keeps chosen options in its label. The Z counts the menu item,
     not every option combination. A new sale carries the name captured at
     payment time; older open-day sales are matched only against an unambiguous
     current menu item. Never guess from parentheses alone: those can be part
     of a real product name. Closed reports are already saved snapshots. */
  function restaurantMenuIndex() {
    var byId = Object.create(null), names = [];
    var add = function (item) {
      var name = String(item && item.name || '').trim();
      if (!name) return;
      if (item.id != null) byId[String(item.id)] = name;
      if (names.indexOf(name) < 0) names.push(name);
    };
    try {
      var store = window.KiwiMenuStore;
      var data = store && store.data && store.data();
      if (data && Array.isArray(data.items)) data.items.forEach(add);
    } catch (_) {}
    try {
      var menu = window.KiwiMenu;
      if (menu && menu.items) (menu.items() || []).forEach(add);
    } catch (_) {}
    names.sort(function (a, b) { return b.length - a.length; });
    return { byId: byId, names: names };
  }
  function reportItemName(line, menu) {
    var label = String(line.name || 'Article').trim();
    if (!menu) return label;
    var base = String(line.baseName || '').trim();
    if (base) return base;
    var lower = label.toLowerCase();
    /* Exact catalogue names (including legitimate parentheses) win. */
    if (menu.names.some(function (name) { return name.toLowerCase() === lower; })) return label;
    var candidate = menu.byId[line.itemId] || '';
    var names = candidate ? [candidate] : menu.names;
    for (var i = 0; i < names.length; i++) {
      var prefix = names[i].toLowerCase();
      if (lower.indexOf(prefix + ' (') === 0 || lower.indexOf(prefix + ' · 1/') === 0) return names[i];
    }
    return label;
  }

  /* ──────────────────── construire le rapport ──────────────────── */

  /* Normalise une vente, d'où qu'elle vienne : le journal de la caisse
     ({time, amount, method, lines:[{name,qty,total}]}) ou KiwiSales côté
     tableau de bord ({ts, amount, method, lines:[{name,qty,total}]}), ou encore
     la ligne brute du serveur ({t, n, q}). Une seule forme ensuite. */
  function normSale(s) {
    if (!s) return null;
    var ts = s.ts != null ? s.ts : (s.time instanceof Date ? s.time.getTime() : +new Date(s.time || 0));
    if (!isFinite(ts) || !ts) return null;
    var amount = num(s.amount != null ? s.amount : s.total);
    var lines = null;
    if (Array.isArray(s.lines) && s.lines.length) {
      lines = s.lines.map(function (l) {
        if (!l || l.share === true) return null;   // une part d'argent rendue, pas un plat
        return {
          name: String(l.name != null ? l.name : (l.n != null ? l.n : 'Article')).slice(0, 60),
          baseName: String(l.baseName != null ? l.baseName : (l.bn != null ? l.bn : '')).slice(0, 60),
          itemId: String(l.itemId != null ? l.itemId : (l.i != null ? l.i : '')).slice(0, 80),
          qty: num(l.qty != null ? l.qty : l.q) || 0,
          total: num(l.soldTotal != null ? l.soldTotal : (l.total != null ? l.total : l.t)) || 0,
          cat: l.cat != null ? String(l.cat) : (l.c != null ? String(l.c) : ''),
          rate: l.taxRate != null ? l.taxRate : l.vatRate, weighed: ({ kg: 'kg', l: 'L' })[String(l.unit != null && isNaN(l.unit) ? l.unit : (l.u || '')).toLowerCase()] || '',
        };
      }).filter(Boolean);
      if (!lines.length) lines = null;
    }
    /* Server rows already carry only money received in amount; credit and
       delivery parts must not be subtracted again as receivables. Local till
       snapshots carry their own accounting basis in parts and stay intact. */
    var paymentSource = Array.isArray(s.parts) ? s.parts :
      (Array.isArray(s.paymentParts) ? s.paymentParts.filter(function (p) {
        return p && p.method !== 'credit' && p.method !== 'delivery' && p.method !== 'compte';
      }) : null);
    return {
      /* Le feed du tableau de bord ne porte PAS d'`id` : l'identifiant du serveur
         y est `saleId`. Retomber sur `ref` donnait au rapport la même identité
         à deux ventes distinctes (« À emporter · part 1 » d'une addition
         partagée, ou n° de ticket repris par une autre caisse) : le dédoublonnage
         par id écartait la seconde, et le rapport journalier du patron perdait
         des ventes que le Z de la caisse comptait. */
      id: String(s.id || s.saleId || s.ref || ('s' + ts)),
      ts: ts,
      amount: amount,
      method: String(s.method === 'platform' && s.channel ? s.channel : (s.method || 'cash')).toLowerCase(),   // une plateforme : son nom, jamais « carte »
      parts: paymentSource ? mergeParts(paymentSource.map(function (p) {
        return { method: String((p && (p.method || p.m)) || '').toLowerCase(),
          amountCents: p && p.amountCents != null ? Math.round(Number(p.amountCents)) : Math.round(num(p && p.amount) * 100) };
      }).filter(function (p) { return p.method && p.amountCents > 0; })) : null,
      label: String(s.label || ''), channel: String(s.channel || '').toLowerCase().slice(0, 24),   /* le canal : une livraison a son bloc au Z (delivery.js) */
      ref: String(s.ref || ''),
      kind: String(s.kind || ''),
      tip: num(s.tip), tipMethod: String(s.tipMethod || s.tip_method || '').toLowerCase(),
      discount: num(s.discount), creditCents: Array.isArray(s.paymentParts) ? s.paymentParts.reduce(function (n, p) { return n + (p && (p.method === 'credit' || p.method === 'avoir') ? Math.max(0, Math.round(num(p.amountCents))) : 0); }, 0) : 0, compteCents: Array.isArray(s.paymentParts) ? s.paymentParts.reduce(function (n, p) { return n + (p && p.method === 'compte' ? Math.max(0, Math.round(num(p.amountCents))) : 0); }, 0) : 0,
      cashier: String(s.cashier || s.seller || ''),   // la caisse dit `cashier`, le flux `seller` (preuve signée du code)
      lines: lines,
      voided: Boolean(s.voided || s.void_ts), otherTill: s.otherTill === true,   // passé par le tiroir d'une autre caisse (two-tills.js)
    };
  }

  /* L'empreinte d'un règlement, indépendante de son id.
   *
   * Le 11 et le 12 septembre 2026, Restaurant MixMax a reçu le même
   * encaissement sous deux ou trois ids différents (une id par session de
   * table) : même ticket, même milliseconde, même montant, mêmes lignes. Le
   * dédoublonnage par id les laissait tous passer, et le rapport comptait
   * 320 MAD de ventes qui n'ont eu lieu qu'une fois. Le Z de la caisse, lui,
   * n'en comptait qu'un.
   *
   * La clé n'écarte que ce qui ne peut PAS être deux ventes : un numéro de
   * ticket identique à la milliseconde près, pour le même montant et le même
   * panier. Deux commandes identiques passées à des moments différents restent
   * deux ventes. Un paiement partagé (`-split-`) garde ses parts, même égales.
   * Sans ticket, pas d'empreinte : on ne devine rien. */
  function settlementKey(s) {
    if (!s) return '';
    var id = String(s.id || '');
    if (/-split-/.test(id) || /^(?:Acompte|Règlement acompte)/i.test(String(s.label || ''))) return '';
    var ref = String(s.ref || '').trim();
    var ts = num(s.ts != null ? s.ts : (s.time instanceof Date ? s.time.getTime() : 0));
    if (!ref || !ts) return '';
    var amount = num(s.amount != null ? s.amount : s.total);
    var lines = (Array.isArray(s.lines) ? s.lines : []).map(function (l) {
      if (!l) return '';
      return [String(l.itemId != null ? l.itemId : (l.i != null ? l.i : '')), String(l.name != null ? l.name : (l.n != null ? l.n : '')),
        num(l.qty != null ? l.qty : l.q), num(l.total != null ? l.total : l.t)].join('~');
    }).join('|');
    return ref + '#' + ts + '#' + round2(amount) + '#' + lines;
  }

  /* Le rapprochement carte reste volontairement indépendant du matériel.
   * `terminal` est le total recopié depuis le Z du TPE ; `kiwi` est la somme
   * des règlements carte du rapport. Plus tard, un ECR pourra remplir le même
   * champ automatiquement sans changer le contrôle de clôture ni l'archive. */
  function cardReconciliation(methods, terminal, source, elsewhere) {   /* elsewhere : les cartes passées sur le TPE d'une autre caisse ; ce Z ne porte que la caisse qui clôture */
    var away = round2(num(elsewhere)), kiwi = round2(num(methods && methods.card) - away);
    var hasTerminal = terminal !== null && terminal !== undefined && terminal !== ''
      && isFinite(Number(terminal)) && Number(terminal) >= 0;
    var tpe = hasTerminal ? round2(Number(terminal)) : null;
    var gap = tpe == null ? null : round2(tpe - kiwi);
    return {
      kiwi: kiwi,
      terminal: tpe,
      gap: gap,
      status: gap == null ? 'unverified' : (Math.abs(gap) < 0.005 ? 'matched' : 'gap'),
      source: String(source || 'manual-z'), ...(away ? { elsewhere: away } : {}),
    };
  }
  function refreshCardReconciliation(report) {
    if (!report) return report;
    var prior = report.cardReconciliation || {};
    report.cardReconciliation = cardReconciliation(report.methods, prior.terminal, prior.source, prior.elsewhere);
    return report;
  }

  /* build({ day, sales, session, store }) → le rapport complet.
   *
   * `sales`   toutes les ventes connues (elles seront filtrées sur la journée)
   * `session` ce que SEULE la caisse sait : fond d'ouverture, mouvements
   *           d'espèces, comptage, qui a ouvert / fermé, remises accordées.
   * `store`   { slug, name, location, type } — l'en-tête du document.
   */
  function build(opts) {
    opts = opts || {};
    var slug = opts.store && opts.store.slug || storeSlug();
    var day = opts.day || today(slug);
    var b = dayBounds(day, slug);
    var sess = opts.session || {};
    var idx = opts.categoryIndex || categoryIndex();
    var type = String((opts.store && opts.store.type) || businessType()).toLowerCase();
    var menu = (type === 'resto' || type === 'snack' || type === 'bakery'
      || type === 'restaurant' || BASE_OF[type] === 'restaurant')
      ? restaurantMenuIndex() : null;
    var uncatLabel = vocab().uncat;

    /* Dédupliquer le journal de caisse et son écho serveur par id.
       Écarter les horodatages hors période avant de recopier les lignes. */
    var seen = Object.create(null), from = num(opts.shiftFrom) > 0 && num(opts.shiftFrom) < b.from ? num(opts.shiftFrom) : b.from;   // le Z d'une caisse couvre son SERVICE, même ouvert avant 5 h : le tiroir tient tout
    var since = Math.max(from, num(opts.since));
    var seenSettlement = Object.create(null);
    var dupN = 0, dupAmt = 0, rows = [];
    (opts.sales || []).forEach(function (raw) {
      if (raw && (raw.voided || raw.void_ts)) return;
      if (raw && Number.isFinite(raw.ts) && (raw.ts < since || raw.ts >= b.to)) return;
      var s = normSale(raw);
      if (!s || s.voided || s.ts < since || s.ts >= b.to) return;
      /* /api/sale can acknowledge the same bill under an earlier server id
         when waiter and till settle concurrently. Use that canonical identity
         before the Z dedup, just as the reconciliation manifest does. */
      try {
        if (window.KiwiLive && window.KiwiLive.canonicalSaleId)
          s.id = window.KiwiLive.canonicalSaleId(slug, String(raw.serverSaleId || s.id));
      } catch (_) {}
      var k = s.id || (s.ts + ':' + s.amount + ':' + s.ref);
      if (seen[k]) return;
      seen[k] = 1;
      /* Même règlement, autre id : voir settlementKey(). Écarté du calcul,
         mais compté et exposé — un doublon caché serait une autre erreur. */
      var fk = settlementKey(s);
      if (fk && seenSettlement[fk]) { dupN++; dupAmt += s.amount; return; }
      if (fk) seenSettlement[fk] = 1;
      rows.push(s);
    });
    rows.sort(function (a, c) { return a.ts - c.ts; });

    /* ── agrégats ──
       Un remboursement est une vente de montant négatif OU une entrée marquée
       kind:'refund'. Les deux existent dans le journal : on compte la MAGNITUDE
       dans `refunds` et on laisse le montant signé peser sur le net. */
    var figures = KiwiDayReportModel.reportFigures(rows);
    var gross = figures.gross, refundAmt = figures.refunds.amount, refundN = figures.refunds.count;
    var txns = figures.txns, methods = figures.methods, tips = figures.tips, cashTips = figures.cashTips;
    var acompteReceived = 0;
    var withLines = 0, totalForCoverage = 0;
    var cats = Object.create(null);
    var first = 0, last = 0, itemsSold = 0;
    /* La courbe horaire, indexée sur l'OFFSET depuis le seuil de journée et non
       sur l'heure de l'horloge : à 5h de seuil, le coup de feu de minuit doit
       tomber APRÈS celui de 22h, pas dix-neuf cases avant lui. L'heure lisible
       repart de l'offset au moment de l'écriture. Tableau creux : un commerce
       ouvre douze heures, pas vingt-quatre, et chaque case coûte au budget. */
    var hours = new Array(25);
    var cut = cutoff(slug);
    /* Le jour où l'on recule l'heure dure 25 heures : sa dernière vente tombe à
       l'offset 24. L'étiquette se lit dans le fuseau du commerce, et les deux
       « 02h » du recul partagent une seule ligne. */
    var slotOf = new Array(25), labelOf = new Array(25), firstOff = Object.create(null);
    /* Qui a encaissé quoi. Ne sort que si les ventes portent un nom — le
       clavier de la caisse en met un, une commande OrderPro non. */
    var byCashier = Object.create(null);

    rows.forEach(function (s) {
      var isRefund = s.kind === 'refund' || s.amount < 0;
      var mag = Math.abs(s.amount);
      if (!isRefund && /^(?:Acompte|Règlement acompte)/i.test(s.label)) acompteReceived += s.amount;
      if (!first || s.ts < first) first = s.ts;
      if (s.ts > last) last = s.ts;
      var off = Math.floor((s.ts - b.from) / 3600000);
      if (off >= 0 && off < 25) {
        if (slotOf[off] == null) {
          var lbl = hourOf(b.from + off * 3600000, slug);
          slotOf[off] = lbl in firstOff ? firstOff[lbl] : (firstOff[lbl] = off);
          labelOf[off] = lbl;
        }
        var H = hours[slotOf[off]] || (hours[slotOf[off]] = { h: labelOf[off], net: 0, txns: 0 });
        H.net += isRefund ? -mag : s.amount;
        if (!isRefund) H.txns++;
      }
      if (s.cashier) {
        var CA = byCashier[s.cashier] || (byCashier[s.cashier] = { name: s.cashier, net: 0, txns: 0 });
        CA.net += isRefund ? -mag : s.amount;
        if (!isRefund) CA.txns++;
      }

      if (!isRefund) {
        totalForCoverage += s.amount;
        if (s.lines) withLines += s.amount;
      }

      /* Détail produit. Un remboursement RETIRE ses lignes du classement —
         sinon un article vendu puis rendu resterait affiché comme vendu. */
      if (s.lines) {
        var sign = isRefund ? -1 : 1;
        s.lines.forEach(function (l) {
          var name = reportItemName(l, menu) + (l.weighed ? ' (' + l.weighed + ')' : ''), pieces = l.weighed ? 1 : l.qty;   // une pesée est un article ; ses kilos restent à sa ligne
          var cat = l.cat || idx[name.trim().toLowerCase()] || UNCAT;
          var C = cats[cat] || (cats[cat] = { name: cat, qty: 0, total: 0, products: Object.create(null) });
          var P = C.products[name] || (C.products[name] = { name: name, qty: 0, total: 0 });
          P.qty += sign * l.qty; P.total += sign * l.total; if (!isRefund) itemsSold += pieces;
          C.qty += sign * pieces; C.total += sign * l.total;
        });
      }
    });

    /* Le tri : la catégorie qui rapporte le plus en premier, « Divers » à la
       fin quoi qu'il arrive — c'est un fourre-tout, pas un rayon. */
    var categories = Object.keys(cats).map(function (k) {
      var C = cats[k];
      var prods = Object.keys(C.products).map(function (p) { return C.products[p]; })
        .filter(function (p) { return p.qty !== 0 || p.total !== 0; })
        .sort(function (a, c) { return c.total - a.total || c.qty - a.qty; })
        .map(function (p) { return { name: p.name, qty: round2(p.qty), total: round2(p.total) }; });
      /* On sort un LIBELLÉ, pas la clé de regroupement, plus un drapeau. Les
         deux lecteurs (page et imprimante) affichent `name` sans rien savoir,
         et `uncat` reste là pour trier et pour retraduire à l'affichage. */
      var isUncat = C.name === UNCAT;
      var out = { name: isUncat ? uncatLabel : C.name, qty: round2(C.qty), total: round2(C.total), products: prods };
      if (isUncat) out.uncat = true;
      return out;
    }).filter(function (c) { return c.products.length; })
      .sort(function (a, c) {
        var ad = !!a.uncat, cd = !!c.uncat;
        if (ad !== cd) return ad ? 1 : -1;
        return c.total - a.total;
      });

    /* ── le tiroir ──
       Attendu = fond d'ouverture + espèces encaissées + pourboires espèces
       + entrées − sorties − remboursements rendus en espèces. Les pourboires
       carte ne tombent pas dans le tiroir, ils ne comptent pas. */
    var moves = (sess.cashMovements || []).map(function (m) {
      return {
        ts: (m.time instanceof Date) ? m.time.getTime() : num(m.ts || m.time),
        type: m.type === 'out' ? 'out' : 'in',
        amount: Math.abs(num(m.amount)),
        reason: String(m.reason || ''), who: String(m.actorName || '').slice(0, 40),
      };
    }).filter(function (m) { return m.amount > 0 && m.ts >= b.from && m.ts < b.to; });
    var movesIn = 0, movesOut = 0;
    moves.forEach(function (m) { if (m.type === 'in') movesIn += m.amount; else movesOut += m.amount; });

    var cashSales = round2(num(methods.cash) - num(sess.otherTillCash));   /* déjà net des remboursements espèces ; sans l'argent (pourboires compris) qu'une autre caisse a rangé dans SON tiroir (two-tills.js otherTillCashCents) */
    var opening = num(sess.openingFloat);
    /* Une passation signée a compté le tiroir : son écart passe dans l'attendu,
       comme sur le tiroir de la caisse (drawerExpected). Sans lui, la caisse
       annonçait 100,01 et le Z 100 pour le même tiroir. */
    var handoverGap = (sess.handovers || []).reduce(function (n, h) { return n + num(h && h.ecart); }, 0);
    var expected = KiwiDayReportModel.expectedCash(opening, cashSales, cashTips, movesIn, movesOut, handoverGap);
    var counted = (sess.countedCash == null || sess.countedCash === '') ? null : round2(sess.countedCash);
    var ecart = counted == null ? null : round2(counted - expected);

    var discounts = round2(sess.discounts);
    var discountsN = num(sess.discountsCount) || 0;
    var cancels = num(sess.cancels) || 0;
    /* Les avoirs, quand la caisse en tient. Émis = dette contractée aujourd'hui,
       consommé = marchandise sortie contre une dette ancienne : aucun des deux
       n'est de l'argent encaissé, et aucun des deux ne doit disparaître du Z.
       Le bloc reste absent si la caisse ne renseigne rien — un rapport de
       restaurant ne doit pas se mettre à imprimer des zéros. */
    /* « Réglé en avoir » relu des parts `credit` du feed (pas d'un instantané figé).
       Boutique et maison seulement : ailleurs `credit` est l'ardoise. */
    var avoirs = null, sa = sess.avoirs || {}, liveAv = { c: 0, n: 0 }, sold = { c: 0, n: 0 };   // sold : les cartes cadeaux vendues, déjà dans le total encaissé
    if (sess.avoirs || type === 'boutique' || type === 'maison' || type === 'epicerie') rows.forEach(function (s) { if (s.kind === 'refund' || s.amount < 0) return; if (s.creditCents > 0) { liveAv.c += s.creditCents; liveAv.n++; } if (/^Carte cadeau CC-/.test(s.label)) { sold.c += s.amount; sold.n++; } });
    var avIss = round2(num(sa.issued)), avUsed = liveAv.c ? round2(liveAv.c / 100) : round2(num(sa.used));
    if (avIss || avUsed || sold.n) avoirs = { issued: avIss, issuedCount: num(sa.issuedCount) || 0, used: avUsed, usedCount: liveAv.c ? liveAv.n : num(sa.usedCount) || 0, ...(sold.n ? { gifts: round2(sold.c), giftsCount: sold.n } : {}) };

    var net = round2(gross - refundAmt);
    /* Ce qui est FACTURÉ mais pas ENCAISSÉ. Une livraison partie en compte et
       un règlement à crédit gonflent `gross` sans qu'un dirham soit entré :
       l'écran de clôture de la boutique les exclut déjà de son « Total
       encaissé », le Z imprimé, lui, les additionnait sous ce même intitulé.
       Deux documents du même service, deux totaux. On ne touche pas à `gross`
       — il sert de base au détail par rayon et au tableau de bord — on expose
       la créance pour que le ticket puisse dire les deux chiffres. */
    var receivable = round2(num(methods.delivery) + num(methods.credit));
    if (receivable < 0) receivable = 0;

    var out = (window.KiwiDayReportVat && window.KiwiDayReportVat.sale ? window.KiwiDayReportVat.sale.apply : function (x) { return x; })({
      v: VER,
      day: day, from: from,   // début de la fenêtre comptée : l'ouverture du service quand elle précède 5 h (le Z la déclare au serveur, z-reconciliation.js)
      cutoff: cutoff(slug),
      store: {
        slug: slug,
        name: (opts.store && opts.store.name) || '',
        location: (opts.store && opts.store.location) || '',
        type: (opts.store && opts.store.type) || businessType(),
      },
      openedAt: num(sess.openedAt) || first || 0,
      /* openedAt retombe sur la première vente quand la caisse n'a rien dit ;
         l'affichage doit savoir lequel des deux il montre. */
      openedKnown: !!num(sess.openedAt),
      sessionId: String(sess.sessionId || ''),
      terminalId: String(sess.terminalId || ''),
      closedAt: num(sess.closedAt) || 0,
      /* La journée est close quand la caisse a posé une heure de fermeture, et
         à ce moment-là seulement. Le drapeau existait déjà côté lecteurs —
         chip de statut, tampon PROVISOIRE du ticket — mais personne ne
         l'écrivait : toute journée clôturée s'affichait « non clôturée » et
         s'imprimait provisoire. */
      closed: !!num(sess.closedAt),
      firstSaleAt: first || 0,
      lastSaleAt: last || 0,
      openedBy: String(sess.openedBy || ''),
      closedBy: num(sess.closedAt) ? String(sess.closedBy || '') : '',
      txns: txns, items: round2(itemsSold), itemsReturned: num(sess.itemsReturned) || 0,
      gross: round2(gross),
      receivable: receivable,
      net: net,
      basket: txns ? round2(gross / txns) : 0,
      refunds: { count: refundN, amount: round2(refundAmt) },
      discounts: { count: discountsN, amount: discounts },
      avoirs: avoirs,
      acomptes: (sess.acomptes || acompteReceived) ? {
        received: round2(acompteReceived || num(sess.acomptes && sess.acomptes.received)),
        outstanding: round2(num(sess.acomptes && sess.acomptes.outstanding)),
      } : null,
      cancels: cancels,
      methods: methods,
      cardReconciliation: cardReconciliation(methods, sess.terminalCardTotal, sess.cardReconciliationSource, sess.otherTillCard),
      tips: round2(tips),
      categories: categories,
      hours: hours.map(function (H) { return { h: H.h, net: round2(H.net), txns: H.txns }; }).filter(Boolean),
      cashiers: Object.keys(byCashier).map(function (k) {
        return { name: byCashier[k].name, net: round2(byCashier[k].net), txns: byCashier[k].txns };
      }).sort(function (a, c) { return c.net - a.net; }),
      coverage: totalForCoverage > 0 ? Math.round(withLines / totalForCoverage * 100) : (txns ? 0 : 100),
      cash: {
        opening: round2(opening),
        sales: cashSales, refunds: figures.cashBack,   // rendu en espèces par ce tiroir, DÉJÀ déduit de sales : dit, jamais retranché
        tips: round2(cashTips),
        movesIn: round2(movesIn),
        movesOut: round2(movesOut),
        movements: moves,
        expected: expected,
        counted: counted,
        ecart: ecart,
      },
      handovers: (sess.handovers || []).map(function (h) {
        return {
          ts: (h.time instanceof Date) ? h.time.getTime() : num(h.ts || h.time),
          from: String(h.fromName || h.from || ''),
          to: String(h.toName || h.to || ''),
          ecart: num(h.ecart), cardGap: h.cardGap == null ? null : num(h.cardGap),
        };
      }),
      closedCount: 0,
      revisions: [],
      builtAt: nowMs(),
      source: String(opts.source || 'caisse'),
      vat: window.KiwiDayReportVat ? window.KiwiDayReportVat.compute(rows) : null,
      duplicates: dupN ? { count: dupN, amount: round2(dupAmt) } : null, deliveries: (function (d) { try { document.dispatchEvent(new CustomEvent('kiwi-delivery-z', { detail: d })); } catch (_) {} return d.out || null; })({ op: 'of', rows: rows }),   /* chaque livraison à part (delivery.js) */
    }, rows, opts, !!(window.KiwiVenue && window.KiwiVenue.revenueAtSale && window.KiwiVenue.revenueAtSale())); /* à la vente (z-reconciliation.js) : CA comme l'ancienne caisse, détaillé */
    if (opts.source === 'caisse') Object.defineProperty(out, 'after', { value: function (ts) { return build(Object.assign({}, opts, { since: ts + 1 })); } });   /* les mêmes ventes, à partir d'un moment plus tardif (joinDay) */
    return out;
  }

  /* ──────────────────── le classeur ──────────────────── */

  function localKey(slug) { return LOCAL_PREFIX + (slug || storeSlug()); }
  function readAll(slug) {
    if (!isReal()) return { days: {} };
    var raw = null;
    try { raw = JSON.parse(ls(localKey(slug)) || 'null'); } catch (_) { raw = null; }
    if (!raw || typeof raw !== 'object' || !raw.days) return { days: {} };
    return raw;
  }
  /* Le coût d'une journée en nœuds, dans la même unité que le compteur du
     serveur : un nœud par valeur et par conteneur. On n'a pas besoin d'être
     exact, seulement de ne jamais SOUS-estimer — d'où les arrondis vers le
     haut sur l'enveloppe. */
  function nodeCost(r) {
    var n = 40;                                   /* enveloppe : totaux, tiroir, méthodes */
    n += (r.cash && r.cash.movements ? r.cash.movements.length : 0) * 5;
    n += (r.handovers || []).length * 5;
    n += (r.revisions || []).length * 7;
    (r.drawerSessions || []).forEach(function (s) { n += 45 + (s.cash && s.cash.movements || []).length * 8; });
    n += (r.hours || []).length * 4;        /* au plus 24 — une par heure ouverte */
    n += (r.cashiers || []).length * 4;
    (r.categories || []).forEach(function (c) {
      n += 5 + (c.products || []).length * 4;
    });
    /* La part des services précédents de la journée (voir addCarried). */
    if (r.carried) {
      n += 40 + (r.carried.sessionIds || []).length;
      n += (r.carried.hours || []).length * 4 + (r.carried.cashiers || []).length * 4;
      (r.carried.categories || []).forEach(function (c) { n += 5 + (c.products || []).length * 4; });
    }
    if (r.duplicates) n += 3;
    return n;
  }
  /* Keep the cloud copy inside the server's limits without losing a recent
     closing. In order: (1) the documented archive span, KEEP_DAYS, oldest
     first; (2) optional category detail, oldest days first, totals kept
     (detailTrimmed); (3) only then whole days, oldest first, but never a day
     of the previous or current month (budgetExceeded says the copy may still
     be refused). Changed days are copies: merge inputs may still be in use. */
  function pruneToBudget(doc) {
    var keys = Object.keys(doc.days || {}).sort();          /* ancien → récent */
    delete doc.budgetExceeded;
    while (keys.length > KEEP_DAYS) { delete doc.days[keys.shift()]; }
    var total = 0;
    keys.forEach(function (k) { total += nodeCost(doc.days[k]); });
    var size = JSON.stringify(doc).length;
    var over = function () { return total > NODE_BUDGET || size > BYTE_BUDGET; };
    keys.forEach(function (k) {
      if (!over()) return;
      var old = doc.days[k];
      if (!old || (!old.categories && !(old.carried && old.carried.categories))) return;
      var compact = Object.assign({}, old);
      delete compact.categories;
      if (old.carried && old.carried.categories) {
        compact.carried = Object.assign({}, old.carried);
        delete compact.carried.categories;
      }
      compact.detailTrimmed = true;
      total += nodeCost(compact) - nodeCost(old);
      size += JSON.stringify(compact).length - JSON.stringify(old).length;
      doc.days[k] = compact;
    });
    /* First day of the month before the newest day: from there on, protected. */
    var last = keys[keys.length - 1] || '';
    var m = /^(\d{4})-(\d{2})/.exec(last), protectFrom = '';
    if (m) {
      var y = +m[1], mo = +m[2] - 1;
      if (mo < 1) { mo = 12; y -= 1; }
      protectFrom = y + '-' + (mo < 10 ? '0' : '') + mo + '-01';
    }
    while (over() && keys.length > 1 && keys[0] < protectFrom) {
      var gone = keys.shift();
      total -= nodeCost(doc.days[gone]);
      size -= JSON.stringify(gone).length + String(JSON.stringify(doc.days[gone]) || '').length + 2;
      delete doc.days[gone];
    }
    if (over()) doc.budgetExceeded = true;
    return doc;
  }

  function writeAll(doc, slug) {
    try { window.dispatchEvent(new CustomEvent('kiwi-day-report-write', { detail: { doc: doc, slug: slug } })); } catch (_) {} try { pruneToBudget(doc); } catch (_) {}   /* l'archive (day-report-archive.js) voit le classeur entier, avant l'élagage */
    try { if (!lset(localKey(slug), JSON.stringify(doc))) return false; } catch (_) { return false; }
    push();
    return true;
  }

  function load(day, slug) {
    var d = readAll(slug);
    return (d.days && d.days[day]) || null;
  }
  function list(slug) {
    var d = readAll(slug);
    return Object.keys(d.days || {}).sort().reverse().map(function (k) { return d.days[k]; });
  }
  function days(slug) { return Object.keys(readAll(slug).days || {}).sort().reverse(); }

  /* Daily sales and a counted drawer have different scopes. Preserve the
     caisse's session evidence when rebuilding daily sales from the feed. */
  function drawerKey(r) {
    return (r && r.terminalId || '') + ':' + (r && r.sessionId || 'legacy:' + (r && r.openedAt || ''));
  }
  // Stable tie-breaks and conflict identities must not depend on pull order.
  function stableSnapshot(value) {
    if (Array.isArray(value)) return '[' + value.map(stableSnapshot).join(',') + ']';
    if (value && typeof value === 'object') return '{' + Object.keys(value).sort().map(function (k) {
      return JSON.stringify(k) + ':' + stableSnapshot(value[k]);
    }).join(',') + '}';
    return JSON.stringify(value);
  }
  function tiedSnapshot(a, b) {
    return stableSnapshot(a) >= stableSnapshot(b) ? a : b;
  }
  function preferDrawer(a, b) {
    if (!a) return b;
    if (!b) return a;
    if (!a.closedAt && b.closedAt) return b;
    if (a.closedAt && !b.closedAt) return a;
    if (num(a.closedAt) !== num(b.closedAt)) return num(a.closedAt) > num(b.closedAt) ? a : b;
    /* A closure actor is evidence that this is the completed state. Do not
       let a clock-skewed snapshot with a later builtAt erase it. */
    if (!a.closedBy && b.closedBy) return b;
    if (a.closedBy && !b.closedBy) return a;
    if (num(b.builtAt) !== num(a.builtAt)) return num(b.builtAt) > num(a.builtAt) ? b : a;
    return tiedSnapshot(a, b);
  }
  function drawerSessions(report) {
    if (!report) return [];
    var rows = (report.drawerSessions || []).slice();
    if (report.cash && report.openedAt && !report.live && !report.drawerRebuilt) rows.push({
      sessionId: report.sessionId || '', terminalId: report.terminalId || '', openedAt: report.openedAt,
      closedAt: report.closedAt || 0, openedBy: report.openedBy || '',
      closedBy: report.closedAt ? report.closedBy || '' : '', cash: report.cash,
      gross: report.gross, net: report.net, txns: report.txns, builtAt: report.builtAt || 0,
    });
    var byId = Object.create(null);
    rows.forEach(function (r) {
      if (!r || !r.cash || !r.openedAt) return;
      var key = drawerKey(r);
      var old = byId[key];
      byId[key] = preferDrawer(old, r);
    });
    return Object.keys(byId).map(function (key) { return byId[key]; })
      .sort(function (a, b) { return a.openedAt - b.openedAt; });
  }
  function closureRevisions(report) {
    var seen = Object.create(null);
    return (report && report.revisions || []).filter(function (r) {
      if (!r || r.note === 'en cours' || r.closed === false) return false;
      if (!(r.closedAt || r.closed === true || r.note === 'clôture' || r.note === 'réouverture')) return false;
      var key = r.sessionId && r.closedAt ? (r.terminalId || '') + ':' + r.sessionId + ':' + r.closedAt : r.at;
      if (!key || seen[key]) return false;
      seen[key] = true; return true;
    });
  }
  /* `opts` (celles du build) : le dernier tiroir encore OUVERT suit les ventes vivantes de sa fenêtre, l'instantané a pu partir avant le dernier ticket.
     Un tiroir clos reste figé ; deux tiroirs ouverts ensemble aussi : le flux ne dit pas dans lequel l'argent est entré. */
  function inheritDrawers(built, snap, opts) {
    if (!built || !snap) return built;
    built.sessionId = snap.sessionId || '';
    built.terminalId = snap.terminalId || '';
    built.cash = snap.cash;
    var rows = built.drawerSessions = drawerSessions(snap), open = rows[rows.length - 1], live, c;
    if (opts && open && !open.closedAt && rows.every(function (r) { return r === open || (r.closedAt && num(r.closedAt) <= num(open.openedAt)); }) && (live = build(Object.assign({}, opts, { since: open.openedAt, session: {} })))) {
      c = Object.assign({}, open.cash); live = live.cash;
      c.expected = round2(num(c.expected) - num(c.sales) - num(c.tips) + live.sales + live.tips); c.sales = live.sales; c.refunds = live.refunds; c.tips = live.tips; if (c.counted != null) c.ecart = round2(c.counted - c.expected);
      rows[rows.length - 1] = Object.assign({}, open, { cash: c }); if (drawerKey(snap) === drawerKey(open)) built.cash = c;
    }
    built.drawerRebuilt = true;
    built.closedCount = snap.closedCount || 0;
    built.revisions = snap.revisions || [];
    built.closedBy = snap.closedAt ? snap.closedBy || '' : '';
    return built;
  }

  function revisionKey(r) {
    return r && (r.sessionId && r.closedAt ? (r.terminalId || '') + ':' + r.sessionId + ':' + r.closedAt : r.at);
  }
  function mergedRevisions(m, t) {
    var seen = Object.create(null);
    return ((m && m.revisions || []).concat(t && t.revisions || [])).filter(function (r) {
      var key = revisionKey(r);
      if (!key || seen[key]) return false;
      seen[key] = 1; return true;
    }).sort(function (x, y) { return num(x.at) - num(y.at); });
  }
  function snapshotEvidence(r) {
    var rows = drawerSessions(r), revs = closureRevisions(r), latest = 0, opened = 0;
    rows.forEach(function (s) {
      latest = Math.max(latest, num(s.closedAt));
      opened = Math.max(opened, num(s.openedAt));
    });
    return {
      revisions: revs.length,
      closedRows: rows.filter(function (s) { return !!s.closedAt; }).length,
      latestClosedAt: latest,
      latestOpenedAt: opened,
      builtAt: num(r && r.builtAt),
    };
  }
  function preferSnapshot(a, b) {
    var x = snapshotEvidence(a), y = snapshotEvidence(b);
    if (y.revisions !== x.revisions) return y.revisions > x.revisions ? b : a;
    if (y.closedRows !== x.closedRows) return y.closedRows > x.closedRows ? b : a;
    if (y.latestClosedAt !== x.latestClosedAt) return y.latestClosedAt > x.latestClosedAt ? b : a;
    if (y.latestOpenedAt !== x.latestOpenedAt) return y.latestOpenedAt > x.latestOpenedAt ? b : a;
    if (y.builtAt !== x.builtAt) return y.builtAt > x.builtAt ? b : a;
    return tiedSnapshot(a, b);
  }
  function cashMetric(row, key) {
    return row && row.cash && row.cash[key] != null ? num(row.cash[key]) : null;
  }
  function snapshotConflicts(m, t) {
    var left = Object.create(null), out = [];
    drawerSessions(m).forEach(function (r) { left[drawerKey(r)] = r; });
    drawerSessions(t).forEach(function (r) {
      var old = left[drawerKey(r)];
      /* Two open snapshots are normal progress, not an irreconcilable
         closure. Their expected/count values will be replaced by the more
         recent row selected by preferDrawer(). */
      if (!old || (!old.closedAt && !r.closedAt) || [old, r].some(function (x) { return !x.closedAt && cashMetric(x, 'counted') == null; })) return;   /* ni fermé ni compté : la photo du service en cours, pas une clôture */
      if (num(old.closedAt) === num(r.closedAt) && String(old.closedBy || '') === String(r.closedBy || '') &&
          cashMetric(old, 'expected') === cashMetric(r, 'expected') &&
          cashMetric(old, 'counted') === cashMetric(r, 'counted') &&
          cashMetric(old, 'ecart') === cashMetric(r, 'ecart')) return;
      out.push({
        key: drawerKey(r),
        left: {
          closedAt: num(old.closedAt), closedBy: String(old.closedBy || ''),
          expected: cashMetric(old, 'expected'), counted: cashMetric(old, 'counted'), ecart: cashMetric(old, 'ecart'),
        },
        right: {
          closedAt: num(r.closedAt), closedBy: String(r.closedBy || ''),
          expected: cashMetric(r, 'expected'), counted: cashMetric(r, 'counted'), ecart: cashMetric(r, 'ecart'),
        },
      });
    });
    return out;
  }
  function mergeDaySnapshots(m, t) {
    if (!m) return t;
    if (!t) return m;
    var keep = preferSnapshot(m, t), revs = mergedRevisions(m, t);
    var conflictMap = Object.create(null);
    (m.snapshotConflicts || []).concat(t.snapshotConflicts || [], snapshotConflicts(m, t)).forEach(function (c) {
      var sides = [c.left, c.right].sort(function (a, b) { var x = stableSnapshot(a), y = stableSnapshot(b); return x < y ? -1 : x > y ? 1 : 0; });
      var normalized = { key: c.key, left: sides[0], right: sides[1] };
      conflictMap[stableSnapshot(normalized)] = normalized;
    });
    var conflicts = Object.keys(conflictMap).sort().slice(-12).map(function (k) { return conflictMap[k]; });
    keep = Object.assign({}, keep, {
      drawerSessions: drawerSessions({ drawerSessions: drawerSessions(m).concat(drawerSessions(t)) }),
      revisions: revs,
      closedCount: Math.max(num(m.closedCount), num(t.closedCount), closureRevisions({ revisions: revs }).length),
      snapshotConflicts: conflicts,
    });
    /* If the chosen aggregate is old but the matching drawer row has the
       surviving closure evidence, retain its actor rather than showing an
       anonymous final drawer. */
    if (keep.closedAt && !keep.closedBy) {
      var row = drawerSessions(keep).filter(function (s) {
        return drawerKey(s) === drawerKey(keep) && num(s.closedAt) === num(keep.closedAt);
      })[0];
      var rev = revs.filter(function (r) {
        return drawerKey(r) === drawerKey(keep) && num(r.closedAt) === num(keep.closedAt);
      })[0];
      keep.closedBy = String((row && row.closedBy) || (rev && rev.by) || '');
    }
    return keep;
  }

  /* ── Plusieurs services dans la même journée commerciale ──
   *
   * Le 12 septembre 2026 (MixMax), un premier service a été clôturé à 23:24
   * avec 89 ventes et 15 209 MAD. Un second service a été ouvert à 01:36, donc
   * dans la MÊME journée commerciale (seuil 5 h), et clôturé à 01:43 avec
   * 5 ventes et 587 MAD. Le journal de la caisse repart à zéro à chaque
   * service ; le rapport du second service ne voyait donc que ses 5 ventes, et
   * save() le rangeait à la place du premier : la journée affichait 587 MAD.
   *
   * Règle : quand le jour porte déjà un service CLÔTURÉ, et que le nouveau
   * rapport vient d'un AUTRE service entièrement postérieur à cette clôture,
   * les deux périmètres sont disjoints dans le temps — on les ADDITIONNE. Le
   * rapport du jour garde, dans `carried`, la part des services précédents, si
   * bien qu'une réouverture ou une sauvegarde intermédiaire du dernier service
   * se recalcule sur la même base, sans jamais l'ajouter deux fois. */
  var CARRY_KEYS = ['txns', 'gross', 'receivable', 'net', 'tips'];
  function carryPart(r) {
    if (!r) return null;
    return {
      sessionIds: (r.carried && r.carried.sessionIds || []).concat(r.sessionId ? [r.sessionId] : []),
      openedAt: num(r.openedAt), dayOpenedAt: num(r.dayOpenedAt), openedBy: String(r.openedBy || ''),
      firstSaleAt: num(r.firstSaleAt), lastSaleAt: num(r.lastSaleAt),
      closedAt: num(r.closedAt),
      txns: num(r.txns), gross: round2(r.gross), receivable: round2(r.receivable), net: round2(r.net), tips: round2(r.tips), terminal: r.cardReconciliation && r.cardReconciliation.terminal != null ? round2(r.cardReconciliation.terminal) : null,   // terminal : le Z du TPE de CE service (clôture absolue)
      cardKiwi: round2(r.cardReconciliation ? r.cardReconciliation.kiwi : r.methods && r.methods.card), cardAway: round2(r.cardReconciliation && r.cardReconciliation.elsewhere), refunds: { count: num(r.refunds && r.refunds.count), amount: round2(r.refunds && r.refunds.amount) },
      discounts: { count: num(r.discounts && r.discounts.count), amount: round2(r.discounts && r.discounts.amount) },
      acomptes: r.acomptes ? { received: round2(r.acomptes.received), outstanding: round2(r.acomptes.outstanding) } : null,
      cancels: num(r.cancels), items: round2(r.items), itemsReturned: num(r.itemsReturned), avoirs: r.avoirs || null,
      duplicates: r.duplicates ? { count: num(r.duplicates.count), amount: round2(r.duplicates.amount) } : null, deliveries: r.deliveries || null,
      methods: Object.assign({}, r.methods || {}),
      categories: JSON.parse(JSON.stringify(r.categories || [])),
      hours: JSON.parse(JSON.stringify(r.hours || [])),
      cashiers: JSON.parse(JSON.stringify(r.cashiers || [])), handovers: (r.handovers || []).slice(),
      coverage: num(r.coverage), coverageBase: round2(r.gross), vat: r.vat || null,
    };
  }
  function addCarried(report, carried) {
    if (!report || !carried) return report;
    var own = carryPart(report);
    CARRY_KEYS.forEach(function (k) { report[k] = round2(num(carried[k]) + num(own[k])); });
    report.txns = num(carried.txns) + num(own.txns);
    report.basket = report.txns ? round2(report.gross / report.txns) : 0;
    report.refunds = { count: carried.refunds.count + own.refunds.count, amount: round2(carried.refunds.amount + own.refunds.amount) };
    report.discounts = { count: carried.discounts.count + own.discounts.count, amount: round2(carried.discounts.amount + own.discounts.amount) };
    if (carried.acomptes || own.acomptes) report.acomptes = {
      received: round2(num(carried.acomptes && carried.acomptes.received) + num(own.acomptes && own.acomptes.received)),
      outstanding: round2(num(own.acomptes && own.acomptes.outstanding)),
    };
    report.cancels = carried.cancels + own.cancels; report.items = round2(num(carried.items) + num(own.items)); report.itemsReturned = num(carried.itemsReturned) + num(own.itemsReturned); if (carried.avoirs || own.avoirs) report.avoirs = ['issued', 'issuedCount', 'used', 'usedCount'].concat((carried.avoirs || {}).giftsCount || (own.avoirs || {}).giftsCount ? ['gifts', 'giftsCount'] : []).reduce(function (o, k) { o[k] = round2(num((carried.avoirs || {})[k]) + num((own.avoirs || {})[k])); return o; }, {});   /* deux services : les pièces et les avoirs du premier aussi */
    if (window.KiwiDayReportVat && (carried.vat || own.vat)) report.vat = window.KiwiDayReportVat.merge(carried.vat, own.vat);
    var dN = num(carried.duplicates && carried.duplicates.count) + num(own.duplicates && own.duplicates.count);
    report.duplicates = dN ? { count: dN, amount: round2(num(carried.duplicates && carried.duplicates.amount) + num(own.duplicates && own.duplicates.amount)) } : null;
    var methods = Object.assign({}, carried.methods);
    Object.keys(own.methods).forEach(function (m) { methods[m] = round2(num(methods[m]) + num(own.methods[m])); });
    report.methods = methods; if (carried.deliveries || own.deliveries) report.deliveries = (function (d) { try { document.dispatchEvent(new CustomEvent('kiwi-delivery-z', { detail: d })); } catch (_) {} return d.out || null; })({ op: 'merge', a: carried.deliveries, b: own.deliveries }) || own.deliveries || null;   /* les livraisons du service précédent aussi */
    /* Chaque clôture saisit le Z TPE de SON service (Browse, 7 déc. 2026 : clôture absolue) ; la journée compare
       la somme des Z TPE à la somme carte, un service sans Z la laisse non vérifiée. */ if (report.cardReconciliation) report.cardReconciliation.terminal = carried.terminal == null || own.terminal == null ? null : round2(carried.terminal + own.terminal);
    if (report.cardReconciliation && (own.cardAway || carried.cardAway)) report.cardReconciliation.elsewhere = round2(num(report.methods.card) - (carried.cardKiwi == null ? num(carried.methods.card) : carried.cardKiwi) - own.cardKiwi); refreshCardReconciliation(report);   /* deux caisses : chaque Z TPE contre les cartes de SA caisse, puis la somme */
    var cats = Object.create(null), order = [];
    carried.categories.concat(own.categories).forEach(function (c) {
      var C = cats[c.name];
      if (!C) { C = cats[c.name] = { name: c.name, qty: 0, total: 0, products: [], _p: Object.create(null) }; if (c.uncat) C.uncat = true; order.push(c.name); }
      C.qty = round2(C.qty + num(c.qty)); C.total = round2(C.total + num(c.total));
      (c.products || []).forEach(function (p) {
        var P = C._p[p.name];
        if (!P) { P = C._p[p.name] = { name: p.name, qty: 0, total: 0 }; C.products.push(P); }
        P.qty = round2(P.qty + num(p.qty)); P.total = round2(P.total + num(p.total));
      });
    });
    report.categories = order.map(function (k) {
      var C = cats[k]; delete C._p;
      C.products.sort(function (a, c) { return c.total - a.total || c.qty - a.qty; });
      return C;
    }).sort(function (a, c) { if (!!a.uncat !== !!c.uncat) return a.uncat ? 1 : -1; return c.total - a.total; });
    var hours = Object.create(null);
    carried.hours.concat(own.hours).forEach(function (h) {
      var H = hours[h.h] || (hours[h.h] = { h: h.h, net: 0, txns: 0 });
      H.net = round2(H.net + num(h.net)); H.txns += num(h.txns);
    });
    /* Ordre de journée commerciale : les heures après le seuil d'abord. */
    var cut = num(report.cutoff);
    report.hours = Object.keys(hours).map(function (k) { return hours[k]; })
      .sort(function (a, c) { return ((a.h - cut + 24) % 24) - ((c.h - cut + 24) % 24); });
    report.handovers = (carried.handovers || []).concat(own.handovers);   // les passations des services d'avant, le même jour
    var cashiers = Object.create(null);
    carried.cashiers.concat(own.cashiers).forEach(function (c) {
      var X = cashiers[c.name] || (cashiers[c.name] = { name: c.name, net: 0, txns: 0 });
      X.net = round2(X.net + num(c.net)); X.txns += num(c.txns);
    });
    report.cashiers = Object.keys(cashiers).map(function (k) { return cashiers[k]; }).sort(function (a, c) { return c.net - a.net; });
    var base = num(carried.coverageBase) + num(own.coverageBase);
    report.coverage = base > 0 ? Math.round((num(carried.coverage) * num(carried.coverageBase) + num(own.coverage) * num(own.coverageBase)) / base) : report.coverage;
    if (carried.firstSaleAt && (!report.firstSaleAt || carried.firstSaleAt < report.firstSaleAt)) report.firstSaleAt = carried.firstSaleAt;
    if (carried.lastSaleAt > num(report.lastSaleAt)) report.lastSaleAt = carried.lastSaleAt;
    /* `openedAt` reste celui de CE service : drawerSessions() en tire la
       ligne de tiroir du service. Le début de la journée a son propre champ. */
    var dayOpened = num(carried.dayOpenedAt) || num(carried.openedAt);
    if (dayOpened && (!report.openedAt || dayOpened < report.openedAt)) report.dayOpenedAt = dayOpened;
    report.carried = carried;
    return report;
  }
  /* Un rapport de caisse couvre tout le magasin, mais depuis l'ouverture de SON
     service. Quand le jour connaît une vente plus ancienne (service clôturé, ou
     autre caisse ouverte avant), joinDay garde ce qu'il savait et n'ajoute que ce
     qui a suivi sa dernière vente : rien d'oublié, rien deux fois. Trois jours à
     deux caisses de novembre 2026 y avaient perdu leur matinée. */
  function joinDay(prev, report, after) {
    if (!prev || !prev.sessionId || !report.sessionId || report.carried) return report;
    var part = prev.sessionId === report.sessionId ? prev.carried : carryPart(prev), mine = num(report.firstSaleAt), old = num(part && part.firstSaleAt);
    if (!part || (old && [mine, num(report.openedAt)].some(function (t) { return t && t <= old; })) || (!old && !(num(part.closedAt) && num(report.openedAt) >= num(part.closedAt)))) return report;
    var overlap = mine && mine <= num(part.lastSaleAt), had = part.sessionIds.indexOf(report.sessionId) !== -1;
    if (overlap && !after) return report;
    if (overlap) { var full = num(report.methods.card), card, mineCard = report.cardReconciliation; Object.assign(report, after(num(part.lastSaleAt)), { cash: report.cash }); card = report.cardReconciliation; if (mineCard && (mineCard.elsewhere || part.cardAway)) report.cardReconciliation = mineCard; else if (card && card.terminal != null) card.terminal = round2(card.terminal - full + num(report.methods.card)); }   /* l'écart carte du service entier, reporté sur ce qui suit */
    /* Ce que la part compte déjà ne s'ajoute pas deux fois : les remises de ce poste, les retours, avoirs et acomptes du magasin. */
    var more = function (o, seen) { Object.keys(o || {}).forEach(function (k) { o[k] = round2(Math.max(0, num(o[k]) - num(seen && seen[k]))); }); return o; };
    if (had) { more(report.discounts, part.discounts); report.cancels = Math.max(0, num(report.cancels) - num(part.cancels)); }
    if (overlap || had) { report.itemsReturned = Math.max(0, num(report.itemsReturned) - num(part.itemsReturned)); var seen = part.avoirs || {}; more(report.avoirs, overlap ? seen : { issued: seen.issued, issuedCount: seen.issuedCount }); if (overlap && part.acomptes) more(report.acomptes, { received: part.acomptes.received }); }
    return addCarried(report, part);
  }

  /* Même consolidation que save(), sans aucune écriture. La clôture s'en sert
     pour montrer le vrai total carte de la journée AVANT que l'opérateur ne
     valide le Z terminal. */
  function preview(report) {
    if (!report || !report.day) return report;
    var out; try { out = JSON.parse(JSON.stringify(report)); } catch (_) { return report; }
    Object.defineProperty(out, 'after', { value: report.after });
    return refreshCardReconciliation(isReal() ? joinDay(load(out.day, (out.store && out.store.slug) || storeSlug()), out, report.after) : out);
  }

  /* save(report, {by, note, reopen}) — LA règle de la double clôture.
   *
   * Le rapport entrant a été RECALCULÉ depuis le journal : il est déjà juste.
   * On ne fusionne donc pas des totaux, on remplace le document et on hérite
   * de son historique. `closedCount` et `revisions` sont la mémoire de la
   * journée — combien de fois on l'a fermée, et ce que chaque fermeture a vu.
   * Sans ça, une réouverture pour corriger un écart de caisse effacerait la
   * trace de la première clôture, ce qu'aucun comptable n'accepte. */
  function save(report, meta) {
    if (!report || !report.day) return null;
    if (!isReal()) return report;               /* la démo ne classe rien */
    meta = meta || {};
    var slug = (report.store && report.store.slug) || storeSlug();
    var doc = readAll(slug);
    if (!doc.days) doc.days = {};
    var prev = doc.days[report.day] || null;

    /* Plusieurs services ou plusieurs caisses, une journée : voir joinDay(). preview()
       peut déjà avoir posé `carried` pour la modale : jamais ré-ajouté ici. */
    refreshCardReconciliation(joinDay(prev, report, report.after));

    report.drawerSessions = drawerSessions({ drawerSessions: drawerSessions(prev).concat(drawerSessions(report)) });
    var closedEvent = !!report.closedAt && meta.reopen !== false;
    var sameClose = prev && closureRevisions(prev).some(function (r) {
      return r.closedAt === report.closedAt && (r.sessionId || '') === (report.sessionId || '') && (r.terminalId || '') === (report.terminalId || '');
    });
    report.closedCount = (prev ? num(prev.closedCount) : 0) + (closedEvent && !sameClose ? 1 : 0);
    report.revisions = (prev && Array.isArray(prev.revisions) ? prev.revisions.slice() : []);
    if (closedEvent && !sameClose) report.revisions.push({
      at: report.closedAt,
      closed: true, closedAt: report.closedAt, sessionId: report.sessionId || '', terminalId: report.terminalId || '',
      by: String(meta.by || report.closedBy || ''),
      gross: report.gross,
      txns: report.txns,
      ecart: report.cash ? report.cash.ecart : null,
      cardGap: report.cardReconciliation ? report.cardReconciliation.gap : null,
      /* « Réouverture » veut dire : on rouvre une journée DÉJÀ CLÔTURÉE. Pas
         « il existait un document ». Les autosauvegardes de mi-service en
         écrivent un dès l'ouverture du poste, si bien que la vraie première
         clôture de la journée arrivait toujours avec un `prev` et se retrouvait
         classée « réouverture » au journal — le contraire de ce qui s'est
         passé. Ce qui compte, c'est `prev.closed`. */
      note: String(meta.note || (prev && prev.closed ? 'réouverture' : 'clôture')),
    });
    if (prev && prev.openedAt && !report.openedAt) report.openedAt = prev.openedAt;
    if (prev && prev.openedBy && !report.openedBy) report.openedBy = prev.openedBy;

    doc.days[report.day] = report;
    if (!writeAll(doc, slug)) return false;
    notify(report.day);
    return report;
  }

  /* ──────────────────── la copie serveur ──────────────────── */

  var docHandle = null;
  function cloud() {
    if (docHandle || !window.KiwiCloudDoc) return docHandle;
    docHandle = window.KiwiCloudDoc.attach({
      feature: 'dayreports', onRefused: function (why) { try { window.dispatchEvent(new CustomEvent('kiwi-day-report-refused', { detail: { why: String(why || 'too-large') } })); } catch (_) {} },
      slug: function () { return storeSlug(); },
      read: function () { return readAll(); },
      write: function (d) {
        if (!d || !d.days) return;
        try { lset(localKey(), JSON.stringify(d)); } catch (_) {}
        notify(null);
      },
      isEmpty: function (d) { return !d || !d.days || !Object.keys(d.days).length; },
      /* FUSION — la seule qui ne perde rien. Deux caisses du même magasin
         clôturent chacune de leur côté : on garde LES DEUX journées, et si
         elles décrivent la MÊME journée on garde celle qui a été clôturée en
         dernier (elle a vu plus de ventes), avec les révisions des deux. Deux clôtures
         qui se croisent portaient le même numéro : l'archive gardait la première, et la fusion lui est renvoyée. */
      merge: function (mine, theirs) {
        var out = { days: {} }, met = {};
        var a = (mine && mine.days) || {}, c = (theirs && theirs.days) || {};
        Object.keys(a).forEach(function (k) { out.days[k] = a[k]; });
        Object.keys(c).forEach(function (k) {
          var m = out.days[k], t = c[k];
          if (!m) { out.days[k] = t; return; }
          out.days[k] = mergeDaySnapshots(m, t); if (out.days[k].closedCount > Math.max(num(m.closedCount), num(t.closedCount)) && num(out.days[k].gross) >= Math.max(num(m.gross), num(t.gross))) met[k] = JSON.parse(JSON.stringify(out.days[k]));
        });
        /* La fusion de deux classeurs peut dépasser le budget que chacun
           respectait séparément — c'est le résultat de la fusion qui repart au
           serveur, donc c'est lui qu'il faut borner. */
        try { pruneToBudget(out); } catch (_) {}
        try { if (Object.keys(met).length) window.dispatchEvent(new CustomEvent('kiwi-day-report-write', { detail: { doc: { days: met }, slug: storeSlug() } })); } catch (_) {}
        return out;
      },
    });
    return docHandle;
  }
  function push() { try { var c = cloud(); if (c && c.push) c.push(); } catch (_) {} }
  function pull(wait) { var c, p; try { c = cloud(); p = c && c.pull && c.pull(); } catch (_) {} p = Promise.resolve(p); return wait ? Promise.race([p, new Promise(function (ok) { setTimeout(ok, wait, false); })]) : p; }   /* relit ce que les autres caisses ont classé ; `wait` borne l'attente, sans réseau on fait avec ce qu'on sait */
  /* La clôture recharge la page juste après. push() est débattu (il attend un
     temps mort pour grouper les écritures) : sans flush(), le rapport partirait
     APRÈS que l'onglet soit mort, c'est-à-dire jamais. */
  function flush() { try { var c = cloud(); if (c && c.flush) c.flush(); } catch (_) {} }

  /* ──────────────────── abonnements ──────────────────── */

  var subs = new Set();
  function notify(day) { subs.forEach(function (fn) { try { fn(day); } catch (_) {} }); }
  /* Un autre onglet (la caisse à côté du tableau de bord) qui clôture. */
  window.addEventListener('storage', function (e) {
    if (e && e.key && e.key.indexOf(LOCAL_PREFIX) === 0) notify(null);
  });

  /* LIVRAISONS À PART · Santos, 19 nov. 2026 : l'argent des livraisons (Rabat et Casablanca) n'est ni dans Ventes ni dans
     le Rapport journalier, jamais, même confirmé ; il vit dans « Boutique en ligne » (une page pour les deux) et à l'accueil. */
  var APART = { 'santos-store': 'Rabat', 'santos-store-casablanca': 'Casablanca' };
  var isDlvPart = function (p) { return !!p && /^(delivery|livraison)$/i.test(String(p.method || p.m || '')); };
  var isDlv = function (s) { return !!s && (s.channel === 'delivery' || isDlvPart(s) || (s.paymentParts || []).some(isDlvPart)); };
  var deliveryApart = {
    on: function (m) { return Object.prototype.hasOwnProperty.call(APART, m); },
    stores: function (m) { return deliveryApart.on(m) ? Object.keys(APART) : [m]; }, city: function (m) { return deliveryApart.on(m) ? APART[m] : ''; },
    /* Au magasin : rien d'une livraison ni de « Livraison reçue », seulement les espèces d'un acompte (elles sont au tiroir). */
    shopPart: function (s) {
      if (!isDlv(s) || s.kind === 'refund') return s;
      var parts = (s.paymentParts || []).filter(function (p) { return p && !isDlvPart(p); }), paid = parts.reduce(function (n, p) { return n + Math.max(0, Math.round(+p.amountCents || 0)); }, 0);
      if (!(paid > 0) || !(+s.amount > 0)) return null;
      return Object.assign({}, s, { channel: 'counter', paymentParts: parts, method: parts.length === 1 ? parts[0].method : s.method, amount: Math.min(+s.amount, paid / 100), amountCents: Math.min(Math.round(+s.amount * 100), paid) });
    },
  };

  window.KiwiDayReport = {
    /* journée commerciale */
    businessDay: businessDay, dayBounds: dayBounds, today: today, now: nowMs, hourOf: hourOf,
    lastClosedDay: lastClosedDay, shiftDay: shiftDay,
    cutoff: cutoff, setCutoff: setCutoff,
    timezone: merchantTimezone, civilParts: civilParts, wall: (at) => { if (!isFinite(+at)) return at; const p = civilParts(+at, merchantTimezone()); return new Date(+p.year, p.month - 1, +p.day, +p.hour, +p.minute, +p.second); },   /* l'heure du magasin dans une Date à écrire avec getHours() : Chrome 109 (Windows 7) garde l'ancienne heure du Maroc et imprimait 09:39 à 08:39 · pour AFFICHER seulement, jamais pour calculer ni enregistrer */
    /* langue du métier */
    vocab: vocab, businessType: businessType,
    /* calcul · model is the single browser copy of the shared figures */
    model: KiwiDayReportModel, build: build, preview: preview, categoryIndex: categoryIndex, normSale: normSale, settlementKey: settlementKey,
    drawerSessions: drawerSessions, closureRevisions: closureRevisions, inheritDrawers: inheritDrawers,
    mergeDaySnapshots: mergeDaySnapshots,
    /* classeur */
    save: save, load: load, list: list, days: days,
    storeSlug: storeSlug, isReal: isReal,
    deliveryApart: deliveryApart, /* l'écart compté aux passations, compris dans l'attendu : la ligne sans laquelle le tiroir ne s'additionne pas */ drawerGap: function (c) { return !c || c.expected == null ? 0 : round2(num(c.expected) - KiwiDayReportModel.expectedCash(num(c.opening), num(c.sales), num(c.tips), num(c.movesIn), num(c.movesOut), 0)); },
    /* serveur */
    push: push, pull: pull, flush: flush,
    subscribe: function (fn) { subs.add(fn); return function () { subs.delete(fn); }; },
  };
  try { window.dispatchEvent(new CustomEvent('kiwi-day-report-ready')); } catch (_) {}

  /* Hydrate au chargement : sans ça, un navigateur neuf a un classeur vide et
     le premier `push()` effacerait les rapports du serveur (règle 3 de
     cloud-doc.js — ne jamais pousser avant d'avoir lu). */
  if (window.KiwiCloudDoc) { try { pull(); } catch (_) {} }
})();
