import { $, isDemoStore, shelf, MIN, clById, fmtMAD, rayonOf, pad2, fmtHM, DAYS, icons, renderTicket, looseOf, camSupported, $$, commitEan, openCamScan, renderCats, holdStock, renderGrid, renderExchNote, renderCasse, renderScan, renderSuppliers, renderClientes, fmtDT, esc, updateRegistryContribution, useKiwiCl, fmtDay, wireSellSearch, openClientModal } from './pos-maison/sales.js?v=390';
import { avoirExpiryBody, localAvoirUntil, avanceExpiresAt, heldLines, askAvoirHolder } from './retail-avance.js?v=35';
import { rewardDiscount as loyaltyRewardDiscount } from './loyalty-rules.js?v=19'; import { rewardFits, dropEmptyReward } from './retail-reward.js?v=4'; import { sayGone } from './retail-open-tickets.js?v=9'; import { giftTicket } from './pos-boutique/gift-ticket.js?v=6';
import { tillNow } from './pos-boutique/till-clock.js?v=2'; import { repaintCalm } from './pos-boutique/calm-typing.js?v=1'; import { settleBalances } from './retail-settle.js?v=3';
import { lineAvailableQty, lineReturnedQty, renderEchanges, renderNet, toggleOffline, syncNetworkState, injectInvCss, installWedgeScanner, renderAcomptes, openPay } from './pos-maison/checkout.js?v=390';
import { intake, renderMovements, renderInventaire } from './pos-maison/inventory.js?v=390';
import { zFresh, zOther, zMine, zShown, zTill, zElseReturn, zElsewhere, zFloorFrom, zWholeDay, zCounted, zIsDelivery, zSplitParts, zSalesFor, zSentParts, zTicketOpts, zPair, zPrintPair, zStoreHead, zDeliveryRows, zCloseTotals, zIsCollection, zCollected, zDrawerCash, zDrawerMoves, zDrawerRows } from './pos-boutique/z-split.js?v=13'; import { mzLivraisons } from './pos-maison/delivery.js?v=39'; import { relancesView, openOne } from './pos-boutique/relances.js?v=20'; import { webOrdersWatch } from './pos-boutique/web-orders.js?v=5';
import { mzKitRail, mzKitRailPaint, mzKitReady, mzKitFloat } from './pos-maison/kit-2027.js?v=28'; import { mzCashMoveFor, mzMoveTotals, mzReportMoves } from './pos-maison/cash-moves.js?v=30'; import { mzSettle } from './pos-maison/catalog-settle.js?v=1'; import { mzSaleDiscount } from './pos-maison/sale-discount.js?v=3'; import { cardCheckHtml, cardCheckWire, cardCheckValue } from './pos-boutique/card-check.js?v=2';
import { mzOpenDrawerNoSale } from './pos-maison/drawer.js?v=5'; import { outsideWindow } from './pos-boutique/return-window.js?v=30';
import { mzRegister } from './pos-maison/register.js?v=9';
// ticket cadeau, à l'encaissement et dans Réimprimer (God mode › giftReceipt)

  'use strict';

  /* ── real-store detection ── a REAL merchant has paired their boutique (or the
     shared KiwiEnv marks the session real). Demo people (staff roster + seeded
     clientes/ventes/avoirs) are neutralized whenever pvReal() is true so a real
     store never inherits the Maison Mansour cast. Local demo ⇒ pvReal() false. */
  function pvPaired() { try { return window.KiwiPlatform?.pairedVenue?.() || JSON.parse(localStorage.getItem('kiwiPairedVenue') || 'null'); } catch (_) { return null; } }

  /* Prix et coûts saisis par le commerçant. C'était `parseInt(v, 10)`, qui coupe
   * tout ce qui suit la virgule : une chemise à 129,90 était enregistrée à 129 —
   * 0,90 MAD offert à chaque vente, et une marge fausse pour toujours. Le champ
   * est un `type=number` sans `step`, donc il ACCEPTE les décimales : seule la
   * lecture les jetait. On accepte aussi la virgule, que tape un clavier
   * français, et on arrête aux centimes — l'unité réelle du dirham. */
  function bqMoney(v) {
    const n = parseFloat(String(v == null ? '' : v).replace(',', '.'));
    return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0;
  }
  function pvReal()   { try { return !!(window.KiwiEnv && window.KiwiEnv.isReal && window.KiwiEnv.isReal()) || !!pvPaired(); } catch (_) { return !!pvPaired(); } }
  // Product sheet and promotion composer are siblings of mount(), not children.
  // Keep the selected catalogue/policy identity in their shared closure.
  let _bqKey = null;

  /* ── DEUX MAGASINS NE PARTAGENT PAS UN CATALOGUE ───────────────────────────
   * Une session réelle SANS appairage n'a ni venueId ni slug marchand. L'ancien
   * repli était le littéral 'boutique-live' — exactement celui de pos-boutique.js.
   * Deux verticales, et potentiellement deux commerces, écrivaient donc leur
   * stock et leurs prix dans la MÊME clé localStorage : le prêt-à-porter voyait
   * la vaisselle, et une correction de stock d'un côté effaçait celle de
   * l'autre. On se rabat maintenant sur l'identité du compte, et à défaut sur
   * une clé propre à cette verticale — jamais sur un nom partagé. */
  function realFallbackKey() {
    let who = '';
    try { who = String(localStorage.getItem('kiwiAccountKey') || '').trim().toLowerCase(); } catch (_) { who = ''; }
    if (!who) { try { who = String((window.KiwiVenues && window.KiwiVenues.currentSlug && window.KiwiVenues.currentSlug()) || '').trim().toLowerCase(); } catch (_) {} }
    const tag = who.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48);
    return tag ? 'maison-' + tag : 'maison-live';
  }

  /* Reprise du catalogue laissé sous l'ancienne clé partagée. Une seule fois, et
     seulement si la nouvelle clé est encore vierge : on ne recouvre jamais un
     catalogue existant, et l'ancienne copie est laissée en place — si la caisse
     revenait à une version antérieure, elle la retrouverait intacte. */
  function adoptLegacySharedCatalogue(key) {
    if (!key || key === 'boutique-live' || !/^maison-/.test(key)) return;
    try {
      const target = 'kiwiBoutiqueCatalog:v1:' + key;
      if (localStorage.getItem(target)) return;
      const legacy = localStorage.getItem('kiwiBoutiqueCatalog:v1:boutique-live');
      if (!legacy) return;
      localStorage.setItem(target, legacy);
    } catch (_) {}
  }

  function toast(msg, ms, kind, desc) {
    if (typeof window.KiwiCaisseToast === 'function') { window.KiwiCaisseToast(msg, ms, kind, desc); return; }
    const stack = $('#toast-stack');
    if (!stack) return;
    const lower = String(msg || '').toLowerCase();
    kind = kind || (/refus|erreur|illisible|impossible|requis/.test(lower) ? 'danger' : /d'abord|attention|déjà|scannez/.test(lower) ? 'warn' : 'success');
    const el = document.createElement('div');
    el.className = `toast is-${kind}`;
    el.setAttribute('role', kind === 'danger' ? 'alert' : 'status');
    const copy = document.createElement('span'); copy.className = 'toast-copy';
    const title = document.createElement('span'); title.className = 'toast-title'; title.textContent = msg;
    copy.appendChild(title);
    if (desc) { const detail = document.createElement('span'); detail.className = 'toast-desc'; detail.textContent = desc; copy.appendChild(detail); }
    el.appendChild(copy);
    stack.appendChild(el);
    setTimeout(() => el.classList.add('fade'), ms || 2200);
    setTimeout(() => el.remove(), (ms || 2200) + 280);
  }

  /* ───────────────────────── catalogue (base partagée) ─────────────────────────
     Le catalogue est désormais la BASE PARTAGÉE (window.KiwiBoutiqueCatalog) —
     la même que le dashboard lit/écrit. compat() reconstruit la forme
     { RAYONS, P, BY_EAN } que ce module rend déjà : la grille de vente, la fiche
     variante et la douchette parlent tous l’inventaire en direct. La baisse de
     stock à la vente reste en mémoire (démo) ; la saisie de stock et la création
     de produits se font dans la vue Inventaire et persistent dans la base. */
  let RAYONS = [], P = {}, WAS = {}, BY_EAN = {};   // WAS : P d'avant, pour nommer un article qui vient de disparaître
  function rebuildCatalog() {
    WAS = P;
    if (!window.KiwiBoutiqueCatalog) { RAYONS = []; P = {}; BY_EAN = {}; return; }
    const c = window.KiwiBoutiqueCatalog.compat();
    RAYONS = c.RAYONS; P = c.P; BY_EAN = c.BY_EAN;
  }
  rebuildCatalog();

  const sizesOf   = (p) => { const k = Object.keys(p.sizes); return p.sizeList && p.sizeList.length === k.length ? p.sizeList : k; };   // rangées ; un objet, lui, met 38 avant 37,5
  const stockOf   = (p) => sizesOf(p).reduce((s, k) => s + p.sizes[k], 0);
  const stockAdd  = (pid, size, d) => { P[pid].sizes[size] = Math.max(0, (P[pid].sizes[size] || 0) + d); };
  /* Persist a COMMITTED stock movement (real vente / retour / échange) to the SHARED
     catalogue — the same base the owner's dashboard reads. stockAdd() above only moves
     the in-memory projection (live display + oversell guard for the open ticket); that
     projection is rebuilt from the base on the next catalogue sync, so a real store's
     stock never actually moved on a sale. This writes the net change through so stock
     counts, low-stock / rupture alerts and stock valuation stay truthful across reloads
     and on the dashboard. The local pitch demo (pvReal() false) keeps the legacy
     in-memory-only behaviour, so Maison Mansour still resets to full stock each load.
     Resolves the exact variant (produit × couleur × taille); guarded so a miss can never
     break the sale. adjustStock() commit fires the subscribe → rebuildCatalog, which
     re-sets P from the base, so this never double-counts the in-memory hold. */
  /* La vente choisit une FAMILLE ("Bleu"), l'inventaire garde des variantes
     distinctes ("navy" et "blue" restent deux articles, deux stocks, deux codes
     — on ne fusionne jamais dans le dos du commerçant). Il faut donc décider
     laquelle bouge, dans cet ordre : l'identifiant exact s'il correspond, sinon
     la même famille EN AYANT du stock (une sortie ne doit pas creuser une
     variante déjà vide pendant qu'une autre est pleine), sinon la même famille,
     sinon la taille seule. Un retour (delta > 0) revient de préférence sur une
     variante existante de la même famille. */
  /* Le journal des mouvements (assets/maison-stock-movements.js) ne s'allume
     que s'il reconnaît le métier « maison » — par la fiche du magasin ou le
     métier d'onboarding, deux choses qu'une caisse appairée n'a pas en local.
     Sur la tablette du comptoir il restait donc éteint : chaque vente bougeait
     le stock sans écrire sa ligne, et la page « Mouvements de stock » du
     tableau de bord n'affichait aucune sortie. Ce module n'est chargé QUE pour
     une caisse maison : l'allumer ici est exact par construction. */
  function ensureStockJournal() {
    try { if (pvReal() && window.KiwiMaisonStock) window.KiwiMaisonStock.enable(); } catch (_) {}
  }
  function persistStock(pid, size, color, delta, ctx) {
    if (!delta || !pvReal()) return;
    ensureStockJournal();
    ctx = ctx || {};
    try {
      const cat = window.KiwiBoutiqueCatalog;
      if (!cat || !cat.listVariants || !cat.adjustStock) return;
      const sameSize = (cat.listVariants(pid) || []).filter((x) => String(x.size) === String(size));
      const fam = (x) => (cat.colorFamily ? cat.colorFamily(x) : x.colorId);
      const covers = (x) => (x.stock || 0) >= -delta;
      // Sur une SORTIE, « en avoir » passe avant « porter le même identifiant » :
      // sinon une vente de bleu se déduirait d'une variante bleue déjà vide
      // pendant que la variante marine, elle, est pleine — le magasin perdrait la
      // sortie de son stock. Sur un RETOUR, l'identifiant exact suffit.
      const matched = (delta < 0 && sameSize.find((x) => x.colorId === color && covers(x)))
             || (delta < 0 && sameSize.find((x) => fam(x) === color && covers(x)))
             || sameSize.find((x) => x.colorId === color)
             || sameSize.find((x) => fam(x) === color);
      /* Dernier recours : la couleur vendue n'existe pas du tout dans cette
         taille. Ne rien bouger fausserait le total du magasin — la pièce est
         bien sortie. Mais imputer en silence sur `sameSize[0]` écrivait « vente
         de marine » sur un article que personne n'a pris, et creusait au hasard
         une variante peut-être déjà vide pendant qu'une autre était pleine. On
         retient donc d'abord une variante qui a réellement du stock, et on DIT
         dans le motif que la couleur n'a pas été appariée : l'approximation
         reste lisible dans le journal au lieu d'être maquillée en certitude. */
      const v = matched || sameSize.find((x) => covers(x)) || sameSize[0];
      /* Le MOTIF suit le mouvement. Le stock est désormais un journal
         (assets/boutique-catalog.js) : « vente » et « retour » distinguent une
         sortie au comptoir d'une reprise, ce qui rend le journal lisible le jour
         où quelqu'un demande où sont passées douze pièces. */
      /* La RÉFÉRENCE du ticket suit le mouvement jusqu'au registre : c'est elle
         qui permet, six mois plus tard, de relier une sortie de stock à la vente
         qui l'a causée — et à l'employé qui l'a encaissée. */
      if (v) cat.adjustStock(v.id, delta, (ctx.why || (delta < 0 ? 'vente' : 'retour')) + (matched ? '' : ' · couleur non appariée'), {
        ref: ctx.ref || '', actor: ctx.actor || ((window.KiwiStaff && window.KiwiStaff.name) || ''),
      });
    } catch (_) {}
  }
  /* ══════════ UNE VENTE SORTIE DES LIVRES REND SON STOCK ═══════════════════
   * La console opérateur peut retirer une vente d'essai des livres (« god mode » ,
   * functions/api/admin/sales.js) : `void_ts` est daté, /api/feed cesse de servir
   * la ligne, et le tableau de bord recalcule tout à partir de là — recette,
   * panier, classement produits. Impeccable côté argent.
   *
   * Côté MARCHANDISE, rien ne bougeait. La vente d'essai avait décrémenté le
   * stock partagé au moment de l'encaissement (persistStock ci-dessus), et ce
   * mouvement-là restait : le tableau de bord affichait la bonne recette et un
   * stock faux, et l'article manquait à l'inventaire d'une vente qui, selon
   * Kiwi lui-même, n'avait jamais eu lieu. Sur une installation où l'on passe
   * cinq ou six ventes d'essai, c'est tout le comptage d'ouverture qui est
   * décalé.
   *
   * Ce n'est pas le serveur qui peut le réparer. La ligne qu'il détient ne porte
   * que { nom, quantité, total, rayon } — pas l'identifiant du produit, pas la
   * couleur, pas la taille (voir le panier construit dans onPaid). La caisse qui
   * a encaissé, elle, tient tout cela dans son propre journal. C'est donc elle
   * qui rend le stock, et elle seule : une AUTRE caisse du même magasin ne
   * trouvera pas la vente dans son journal et ne fera rien — ce qui est
   * exactement le comportement voulu, sans avoir à se coordonner.
   *
   * Trois règles :
   *  · EXACTEMENT UNE FOIS. La marque `voided` portée par la vente EST le
   *    registre : on ne rend le stock qu'en la posant. Le serveur renvoyant la
   *    liste complète des retraits à chaque passage, tout compteur séparé aurait
   *    fini par gonfler le stock à chaque sondage.
   *  · DANS LES DEUX SENS. « Remettre » fait disparaître la vente de la liste :
   *    la marque tombe et le stock ressort. Une vente d'essai remise en jeu par
   *    erreur ne laisse donc pas de marchandise fantôme.
   *  · LES LIGNES DÉJÀ RENDUES NE LE SONT PAS DEUX FOIS. Un article retourné au
   *    comptoir (restoreLines) a déjà regagné le stock ; le retrait des livres
   *    ne doit pas l'y remettre une seconde fois.
   *
   * Une vente plus ancienne que le journal (RETAIN_DAYS) n'est plus là : on ne
   * fait rien et on ne prétend rien. Rendre à l'aveugle le stock d'une vente de
   * trois semaines, alors que l'inventaire a été recompté depuis, ferait plus de
   * dégâts que le décalage qu'on prétend corriger. */
  function reconcileVoids(refs, authoritative) {
    if (IS_DEMO || !pvReal()) return 0;
    const KP = window.KiwiPosSale;
    const hit = (KP && KP.refMatcher) ? KP.refMatcher(refs) : null;
    let touched = 0;
    const move = (sale, sign) => {
      /* Une copie importée du serveur peut venir d'une AUTRE caisse. Seule la
         caisse qui a réellement décrémenté le stock répare un void God mode ;
         celle-ci marque la vente sortie mais ne rend pas la marchandise deux fois. */
      if (sale.remote) return;
      (sale.lines || []).forEach((ln) => {
        if (!ln) return;
        const remaining = lineAvailableQty(ln);
        if (!remaining) return;                  // déjà rendue au comptoir
        persistStock(ln.pid, ln.size, ln.color, sign * remaining, { ref: sale.num || sale.id, why: sign > 0 ? 'remb' : 'vente' });
      });
    };
    SALES.forEach((sale) => {
      if (!sale || !sale.id) return;
      const out = !!(hit && hit(sale.id));
      if (out === !!sale.voided || (!out && !authoritative)) return;   // remise : seulement sur la liste complète live-link (vide au montage, partielle au comptoir · A4)
      if (out) { move(sale, +1); sale.voided = true; }   // sortie : la marchandise revient
      else { move(sale, -1); sale.voided = false; }      // remise : elle repart
      touched++;
    });
    if (touched && root) {
      persistDay();
      rebuildCatalog();      /* le stock a bougé : la grille de vente le montre */
      pruneTicket();
      refreshOps();
      /* La ligne d'argent, explicitement : renderView() ne la touche pas, et
         c'est LE chiffre que l'opérateur vient de promettre au commerçant de
         faire disparaître. Le stock corrigé sous un total inchangé aurait juste
         déplacé le mensonge. */
      const today = $('#mz-today', root);
      if (today) today.textContent = headSubVente();
    } else if (touched) {
      persistDay();
    }
    return touched;
  }

  const sizeWord  = (p) => p.kind === 'pointure' ? 'Pointure' : p.kind === 'tu' ? 'Pièce unique' : 'Format';
  const firstFree = (p) => sizesOf(p).find((k) => p.sizes[k] > 0) || null;

  /* ───────────────────────── équipe & clientes (Tanger · Centre) ───────────── */
  /* A REAL boutique never inherits Vogue Home's staff — the roster is
     neutralized (« Vendeur N », blank role) while keeping the same shape/length.
     Local demo (pvReal() false) keeps the named cast, byte-identical. */
  const STAFF = pvReal() ? {
    gerante:   { name: 'Vendeur 1', role: '' },
    conseil:   { name: 'Vendeur 2', role: '' },
    caissiere: { name: 'Vendeur 3', role: '' },
  } : {
    gerante:   { name: 'Soraya Lahlou', role: 'Gérante Vogue Home' },
    conseil:   { name: 'Kenza Tazi',     role: 'Conseillère d’art de table' },
    caissiere: { name: 'Yasmine',        role: 'Caisse' },
  };

  /* The person who entered their code owns this session: their name goes on the
     ticket header and on every sale's `by`, so the day's takings are attributable
     to whoever actually rang them. Mutates the existing object rather than
     replacing it, because the render paths read STAFF.caissiere directly — and it
     re-runs on every unlock, so a handover follows the person, not the module's
     first load. Real stores only; the local demo keeps its named cast. */
  function syncTillStaff() {
    if (!pvReal()) return;
    const me = window.KiwiStaff;
    if (!me || !me.name) return;
    STAFF.caissiere.name = me.name;
    STAFF.caissiere.role = me.role || '';
    STAFF.caissiere.id = me.id ? String(me.id) : '';   // l'acteur d'une remise envoyée au serveur (sale-discount.js)
  }

  /* A REAL boutique starts with an empty client book (its own clientes are read
     from KiwiClients / captured at the till). Only the local demo seeds this cast. */
  const CLIENTES = pvReal() ? [] : [
    { id: 'c1', name: 'Lalla Kenza Alami', phone: '0661 42 18 30', points: 1420, taille: 'TU', achats: 8, spent: 16800, vip: true,
      prefs: ['Service Fès Bleu', 'Emballage cadeau systématique'],
      history: [{ when: '24 mai', what: 'Service 18 pcs Fès Bleu', amt: 1450 }, { when: '12 avr.', what: 'Bougie Max 24 Totem', amt: 1850 }] },
    { id: 'c2', name: 'Mme Ghita Benjelloun', phone: '0664 77 02 19', points: 650, taille: 'TU', achats: 5, spent: 5400,
      prefs: ['Liste de mariage en cours', 'Verres Beldi émeraude'],
      history: [{ when: '10 juin', what: 'Verres soufflés Beldi (Lot 6)', amt: 140 }, { when: '18 mai', what: 'Carafe Beldi 1.5L', amt: 120 }] },
    { id: 'c3', name: 'Lalla Meryem Berrada', phone: '0667 31 55 08', points: 2300, taille: 'TU', achats: 12, spent: 28900, vip: true,
      prefs: ['Céramique Majorelle', 'Livraison fragile Marshan'],
      history: [{ when: '28 mai', what: 'Vase céramique émaillée', amt: 650 }, { when: '6 mai', what: 'Service Zellige Vert', amt: 1100 }] },
    { id: 'c4', name: 'Dr. Nabil El Omari', phone: '0650 09 64 12', points: 310, taille: 'TU', achats: 3, spent: 2600,
      prefs: ['Diffuseurs senteurs Tanger'],
      history: [{ when: '30 mai', what: 'Diffuseur Fleur d’Oranger Tanger', amt: 480 }] },
    { id: 'c5', name: 'Mme Sofia Tazi', phone: '0668 23 90 41', points: 450, taille: 'TU', achats: 2, spent: 1800,
      prefs: ['Cadeaux d’affaires & emballages prestige'],
      history: [{ when: '3 juin', what: 'Plateau laiton martelé', amt: 420 }] },
  ];
  const CL = Object.fromEntries(CLIENTES.map((c) => [c.id, c]));
  const initials = (name) => name.split(/\s+/).map((w) => w[0]).filter(Boolean).slice(0, 2).join('').toUpperCase();
  const firstName = (name) => name.replace(/^Lalla\s+|^Mme\s+/i, '').split(/\s+/)[0];
  const IS_DEMO = isDemoStore();  // frozen for this session — gates the seeded demo sales/avoirs/ticket

  /* ───────────────────────── ventes du jour (seed, mi-journée) ──────────── */
  const NOW = Date.now();
  const mkLine = (pid, size, color, qty, remise) => {
    const p = P[pid] || { diffuseur_oranger: { name: 'Diffuseur Fleur d’Oranger Tanger', price: 480 }, coupes_dessert: { name: 'Coupes à dessert dorées', price: 75 }, fes_bleu_service: { name: 'Service 18 pièces Fès Bleu', price: 1450 }, verres_beldi_set: { name: 'Verres soufflés Beldi (Set de 6)', price: 140 }, vase_majorelle: { name: 'Vase céramique émaillée 35cm', price: 650 }, carafe_beldi: { name: 'Carafe soufflée Beldi 1.5L', price: 120 }, plateau_martcle: { name: 'Plateau laiton martelé main', price: 420 } }[pid.slice(3)];
    const rem = remise || 0;
    return { pid, name: p.name, size, color, qty, remise: rem, unit: shelf(p.price * (100 - rem) / 100), returned: false, note: '' };
  };
  const SALES = IS_DEMO ? [
    { id: '1207', at: new Date(NOW - 24 * MIN),  clientId: 'c4', by: 'Rania', kind: 'vente', methods: 'espèces',
      lines: [mkLine('mz_diffuseur_oranger', 'TU', 'unique', 1), mkLine('mz_coupes_dessert', 'TU', 'unique', 2)] },
    { id: '1206', at: new Date(NOW - 57 * MIN),  clientId: 'c3', by: 'Aicha', kind: 'vente', methods: 'carte',
      lines: [mkLine('mz_fes_bleu_service', 'TU', 'unique', 1, 10)] },
    { id: '1205', at: new Date(NOW - 96 * MIN),  clientId: null, by: 'Aicha', kind: 'vente', methods: 'espèces',
      lines: [mkLine('mz_verres_beldi_set', 'TU', 'unique', 1)] },
    { id: '1204', at: new Date(NOW - 135 * MIN), clientId: 'c2', by: 'Salma', kind: 'vente', methods: 'carte',
      lines: [mkLine('mz_vase_majorelle', 'TU', 'unique', 1), mkLine('mz_carafe_beldi', 'TU', 'unique', 1)] },
    { id: '1203', at: new Date(NOW - 170 * MIN), clientId: null, by: 'Rania', kind: 'vente', methods: 'espèces',
      lines: [mkLine('mz_plateau_martcle', 'TU', 'unique', 1)] },
  ] : [];
  SALES.forEach((s) => { s.total = s.lines.reduce((t, l) => t + l.unit * l.qty, 0); });
  /* Jamais une vente sortie des livres : elle a disparu des écrans, mais un
     identifiant retenu dans state.ret / state.exchange peut encore la désigner
     une seconde après le retrait. */
  const findSale = (id) => SALES.find((s) => s.id === id && !s.voided);
  /* Résout la cliente d'une vente. IMPÉRATIF : passer par clById, pas par CL[…].
     Sur une VRAIE boutique, CLIENTES/CL sont vides (le carnet vit dans KiwiClients),
     donc CL[s.clientId] renvoyait toujours undefined et TOUTE vente s'affichait
     « Cliente de passage » à l'écran Échanges & avoirs — alors que checkout() avait
     bien horodaté le bon clientId. clById route vers KiwiClients quand c'est réel et
     garde le comportement démo intact. */
  const saleClient = (s) => (s && s.clientId ? clById(s.clientId) : null);

  /* avoirs actifs — store credit. AV-2031 vient du retour cherbil d'hier. */
  const AVOIRS = IS_DEMO ? [
    { code: 'AV-2031', amount: 350, balance: 350, holderId: 'c2', holderName: 'Mme Ghita Benjelloun',
      motif: 'Retour verres Beldi · lot 6', at: new Date(NOW - 26 * 3600 * 1000), until: new Date(NOW + 182 * 24 * 3600 * 1000), from: '1188' },
  ] : [];
  let avSeq = 2032;
  /* A voucher is spendable only while it has balance and is not expired. Keep
     the rule in one function so list, selection and final deduction agree. */
  const avoirExpired = (a) => !!(a && a.until && new Date(a.until).getTime() < Date.now());
  const activeAvoirs = () => AVOIRS.filter((a) => a.balance > 0 && a.status !== 'cancelled' && a.status !== 'consumed' && !avoirExpired(a));

  /* Les avoirs (bons d'achat) d'une VRAIE boutique doivent survivre à un
     rechargement de la caisse — sinon un bon émis sur un retour disparaît au
     prochain refresh et la cliente ne peut plus le consommer (perte sèche de
     crédit magasin). On les range comme le journal du jour (préfixe `kiwi:`,
     purgé au changement de compte via TENANT_PREFIXES), mais SANS filtre
     « aujourd'hui » : un bon vit jusqu'à sa consommation ou son expiration.
     avSeq repart au-delà du dernier code restauré pour ne pas réémettre un code
     déjà en circulation. La démo reste en mémoire, inchangée. */
  const AVOIR_KEY = 'kiwi:bqAvoirs';
  /* Le cache des avoirs est RANGÉ PAR COMMERCE (`kiwi:bqAvoirs@<slug>`). Une
     seule clé pour tous valait tant qu'un appareil n'avait qu'un commerçant,
     mais une tablette qui change de boutique SANS ré-appairage complet (compte
     multi-établissements, vue opérateur) montrait les bons de la précédente, et
     la caisse proposait de les consommer. On range, on n'efface pas : chaque
     commerce retrouve les siens, personne ne lit ceux d'un autre. L'ancienne
     clé, sans propriétaire connu, n'est plus lue (le registre serveur refait le
     cache au chargement). */
  function avoirKey() { return AVOIR_KEY + '@' + (merchantSlug() || 'local'); }
  function persistAvoirs() {
    if (IS_DEMO) return;
    try {
      const keep = AVOIRS.filter((a) => a && a.balance > 0 && a.status !== 'cancelled'
        && a.status !== 'consumed' && (!a.until || new Date(a.until) > new Date()));
      localStorage.setItem(avoirKey(), JSON.stringify(keep));
    } catch (_) {}
  }
  (function restoreAvoirs() {
    if (IS_DEMO) return;
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(avoirKey()) || '[]'); } catch (_) { return; }
    if (!Array.isArray(saved) || !saved.length) return;
    let maxSeq = avSeq - 1;
    saved.forEach((a) => {
      if (!a || !a.code) return;
      a.at = a.at ? new Date(a.at) : new Date();
      a.until = a.until ? new Date(a.until) : null;
      a.amount = +a.amount || 0;
      a.balance = +a.balance || 0;
      AVOIRS.push(a);
      const n = parseInt(String(a.code).replace(/^\D+/, ''), 10);
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
    });
    if (maxSeq >= avSeq) avSeq = maxSeq + 1;   // le prochain bon ne réutilise pas un code déjà restauré
  })();

  function creditFromServer(row) {
    return {
      id: row.id, code: row.code, amount: Number(row.amountCents || 0) / 100,
      balance: Number(row.balanceCents || 0) / 100, holderId: row.customerId || null,
      holderName: row.customerName || 'Porteur du bon', motif: row.reason || 'Retour',
      at: new Date(Number(row.createdAt || Date.now())), until: new Date(Number(row.expiresAt || 0)),
      from: row.originalRef || row.originalSaleId || null, status: row.status || 'active',
      events: Array.isArray(row.events) ? row.events : [],
    };
  }

  async function creditRequest(body, query) {
    const merchant = merchantSlug();
    if (!merchant) throw new Error('merchant-unavailable');
    const url = '/api/store-credits?merchant=' + encodeURIComponent(merchant) + (query || '');
    const response = await fetch(url, body ? {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...body, merchant }),
    } : { headers: { Accept: 'application/json' } });
    let data = null;
    try { data = await response.json(); } catch (_) {}
    if (!response.ok || !data || data.error) {
      const error = new Error((data && data.error) || `http-${response.status}`);
      error.code = (data && data.error) || `http-${response.status}`;
      throw error;
    }
    return data;
  }

  async function refreshRemoteAvoirs() {
    if (IS_DEMO || typeof fetch !== 'function') return AVOIRS;
    try {
      const data = await creditRequest(null, '');
      AVOIRS.splice(0, AVOIRS.length, ...(data.credits || []).map(creditFromServer));
      persistAvoirs();
      renderBadges();
    } catch (_) { /* cached credits remain visible; redemption still fails closed server-side */ }
    return AVOIRS;
  }

  /* Émettre un avoir CRÉE UNE DETTE : c'est un remboursement dont la somme reste
     chez nous. Il demande donc le même accord qu'un remboursement. Le responsable
     frappe son code, le serveur le vérifie (/api/pin/verify) et rend une capacité
     liée à CETTE émission (ticket, montant, identifiant, moyen « avoir ») ;
     /api/store-credits la relit et refuse sans elle. Le code, lui, ne voyage pas. */
  function avoirApproval(amount, requestId, originalSaleId) {
    return new Promise((resolve, reject) => {
      const refuse = (code) => { const error = new Error(code); error.code = code; reject(error); };
      if (typeof window.requireManager !== 'function') { refuse('manager-required'); return; }
      try { if (window.KiwiAuthAct) window.KiwiAuthAct({ kind: 'refund', key: 'act.credit_note', args: { amount: fmtMAD(amount) } }); } catch (_) {}
      window.requireManager(`Avoir ${fmtMAD(amount)} · ticket ${originalSaleId}`,
        (manager) => resolve((manager && manager.approval) || ''),
        { kind: 'refund', refundId: requestId, originalSaleId, amountCents: Math.round(amount * 100), refundMethod: 'avoir', windowOverride: outsideWindow((findSale(originalSaleId) || {}).at, businessDateKey) },
        { onCancel: () => refuse('manager-cancelled') });
    });
  }

  function creditIntent(prefix) {
    try { if (crypto && crypto.randomUUID) return `${prefix}:${crypto.randomUUID()}`; } catch (_) {}
    return `${prefix}:${Date.now().toString(36)}:${Math.random().toString(36).slice(2, 12)}`;
  }

  function creditErrorDetail(error) {
    const code = error && error.code;
    if (code === 'sale-credit-exceeds-available') {
      return 'Ce ticket n’est pas encore synchronisé, ou il a déjà été remboursé jusqu’à son montant disponible.';
    }
    if (code === 'manager-cancelled') return 'Autorisation du responsable annulée. Rien n’a été remis en stock.';
    if (code === 'holder-cancelled') return 'Aucune cliente choisie. Rien n’a été émis ni remis en stock.';
    if (code === 'manager-required') return 'L’accord d’un responsable est nécessaire pour émettre un avoir. Rien n’a été remis en stock.';
    return 'Connexion au registre des avoirs impossible. Rien n’a été remis en stock.';
  }

  function stableCreditIssueId(sale, quantities, amountCents) {
    const original = String((sale && (sale.serverId || sale.syncId || sale.id)) || 'sale')
      .replace(/[^A-Za-z0-9:._-]/g, '').slice(0, 48);
    const revision = Array.from(quantities.entries()).sort((a, b) => Number(a[0]) - Number(b[0])).map(([idx, qty]) => {
      const line = sale && sale.lines && sale.lines[idx];
      return `${idx}-${lineReturnedQty(line) + Number(qty || 0)}`;
    }).join('_');
    return `credit-issue:${original}:${revision}:${Math.round(Number(amountCents) || 0)}`.slice(0, 96);
  }

  function stableRefundId(sale, quantities, amountCents) {
    const original = String((sale && (sale.serverId || sale.syncId || sale.id)) || 'sale')
      .replace(/[^A-Za-z0-9:._-]/g, '').slice(0, 42);
    const revision = Array.from(quantities.entries()).sort((a, b) => Number(a[0]) - Number(b[0])).map(([idx, qty]) => {
      const line = sale && sale.lines && sale.lines[idx];
      return `${idx}-${lineReturnedQty(line) + Number(qty || 0)}`;
    }).join('_');
    return `refund:${original}:${revision}:${Math.round(Number(amountCents) || 0)}`.slice(0, 64);
  }

  /* Une vente que la file de Live Link refuse est gardée sur la vente et
     renvoyée plus tard, une seule fois (assets/retail-sale-hold.js). */
  let bqHoldKit = null;
  const bqHold = () => bqHoldKit || (bqHoldKit = window.KiwiRetailSaleHold
    ? window.KiwiRetailSaleHold.create({ sales: () => SALES, persist: () => persistDay(), isDemo: IS_DEMO, slug: () => merchantSlug(),
      onLost: () => toast('Vente NON sauvegardée : stockage de la tablette plein et serveur injoignable. Ne rechargez pas la page, notez le ticket.', 15000, 'warn') })
    : null);
  function bqReplayHeld() { const h = bqHold(); return h ? h.replay() : 0; }
  function bqPost(sale, payload) {
    const h = bqHold();
    if (h) return h.post(sale, payload);
    try { return window.KiwiLive.postSale(payload); } catch (_) { return null; }
  }

  /* Rebuild the immutable cloud receipt from the frozen local sale. This is
     also the migration path for tickets sold before gross receipt values were
     stored separately from owner revenue. */
  function originalSalePayload(sale) {
    if (!sale) return null;
    const parts = Array.isArray(sale.parts) ? sale.parts : [];
    const received = parts.filter((part) => part && part.m !== 'avoir' && part.m !== 'livraison' && part.m !== 'compte' && (+part.amount || 0) > 0);
    const methods = received.map((part) => part.m);
    const method = sale.tenderVersion === 2 ? bqPaymentMethod(parts)
      : (methods.includes('carte') ? 'card' : (methods.includes('espèces') ? 'cash' : 'wallet'));
    const creditIn = parts.reduce((sum, part) => sum + (part && part.m === 'avoir' ? (+part.amount || 0) : 0), 0);
    const delivery = parts.some((part) => part && part.m === 'livraison');
    const consigned = Math.max(0, Number(sale.consigned) || (sale.lines || []).reduce((sum, line) => sum + (line && line.consigned ? (+line.unit || 0) * (+line.qty || 0) : 0), 0));
    /* Un ticket à 0 (tout offert) reste à 0 : seul un total absent retombe sur les lignes. */
    const total = Math.max(0, sale.total != null && sale.total !== '' && Number.isFinite(+sale.total) ? +sale.total : (sale.lines || []).reduce((sum, line) => sum + (+line.unit || 0) * (+line.qty || 0), 0));
    const cashIn = sale.remote && sale.receivedAmount != null
      ? Math.max(0, Number(sale.receivedAmount) || 0)
      : Math.max(0, received.reduce((sum, part) => sum + (+part.amount || 0), 0) - consigned);
    const lineTotals = bqLineTotals((sale.lines || []).map((line) => (+line.unit || 0) * Math.max(1, Number(line.qty) || 1)), Number(sale.balanceTotal) || total);
    const lines = bqFoldBasket((sale.lines || []).map((line, i) => ({
      itemId: line.pid || '', variantId: line.variantId || [line.pid || '', line.size || '', line.color || ''].join(':'),
      name: line.name || (P[line.pid] && P[line.pid].name) || 'Article retiré du catalogue',
      qty: Math.max(1, Number(line.qty) || 1), total: lineTotals[i],
      cat: line.category || rayonOf(line.pid) || '', unit: 'piece', kind: 'product', supplierId: (P[line.pid] && P[line.pid].supplierId) || '', ...(P[line.pid] && +P[line.pid].cost > 0 ? { unitCost: Math.round(+P[line.pid].cost * 100) / 100 } : {}), 
    })));
    const payload = {
      id: sale.serverId || sale.syncId || sale.id,
      merchant: merchantSlug(), amount: cashIn, amountCents: Math.round(cashIn * 100),
      ticketAmountCents: Math.round(total * 100), consignedAmountCents: Math.round(consigned * 100),
      method, channel: delivery ? 'delivery' : 'counter', label: (lines[0] && lines[0].name) || 'Vente',
      ref: sale.id, ts: +new Date(sale.at || Date.now()), lines,
      ...(mzSaleDiscount({ amountCents: Math.round(cashIn * 100), totalCents: Math.round(total * 100), remiseCents: Math.round((+sale.discount || 0) * 100), actorId: '' }) || {}),
    };
    if (sale.tenderVersion === 2) payload.paymentParts = bqPaymentParts(parts);
    if (cashIn <= 0 && creditIn > 0 && lines.length) {
      payload.settlementKind = 'store-credit'; payload.creditAmountCents = Math.round(creditIn * 100);
    } else if (cashIn <= 0 && consigned >= total && total > 0 && lines.length) {
      payload.settlementKind = 'consignment';
    } else if (cashIn <= 0 && delivery && lines.length) {
      payload.settlementKind = 'receivable';
    }
    return payload;
  }

  async function ensureOriginalSale(sale) {
    if (IS_DEMO) return sale && (sale.serverId || sale.syncId || sale.id);
    const payload = originalSalePayload(sale);
    if (!payload || !payload.id || !payload.merchant || !payload.lines.length) {
      const error = new Error('sale-unavailable'); error.code = 'sale-unavailable'; throw error;
    }
    const response = await fetch('/api/sale', {
      method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload),
    });
    let data = null; try { data = await response.json(); } catch (_) {}
    if (!response.ok || !data || data.error) {
      const error = new Error((data && data.error) || `http-${response.status}`);
      error.code = (data && data.error) || `http-${response.status}`;
      throw error;
    }
    sale.serverId = String(data.id || payload.id);
    persistDay();
    return sale.serverId;
  }

  refreshRemoteAvoirs();

  /* ───────────────────────── state ───────────────────────── */
  /* Le préfixe ne sert plus qu'à reconnaître les anciens journaux locaux lors
     de leur migration. Les nouveaux tickets réels n'affichent que des chiffres. */
  function ticketPrefix() {
    if (IS_DEMO) return 'MM';
    const pv = pvPaired();
    const ini = String((pv && pv.name) || '')
      .split(/\s+/).filter(Boolean).slice(0, 2)
      .map((w) => w[0]).join('')
      .normalize('NFD').replace(/[^A-Za-z]/g, '')
      .toUpperCase();
    return ini || 'KW';
  }
  const TK = ticketPrefix();
  /* 1000 : quatre chiffres, qui se disent d'un trait au téléphone. Pour une
     vraie boutique ce n'est qu'un plancher de migration : le serveur réserve les
     plages qui font autorité et saleSeq ne peut que le pousser vers le haut. */
  let saleSeq = IS_DEMO ? 1208 : 1000;
  let saleSeqPeriod = new Date().getFullYear();

  /* ── le journal du jour survit à un rechargement (boutiques réelles) ───────
     SALES ne vivait qu'en mémoire : recharger la caisse remettait son en-tête à
     « 0 vente · 0 MAD aujourd'hui » alors que le dashboard, qui lit le serveur,
     affichait toujours la recette du jour. Une caissière et la gérante ne doivent
     jamais lire deux chiffres différents pour la même journée.
     Rangé sous le préfixe `kiwi:` pour qu'un changement de compte le purge (voir
     TENANT_PREFIXES dans identity.js), et filtré sur aujourd'hui au chargement :
     le compteur bascule donc tout seul à minuit. saleSeq est repris au-delà du
     dernier numéro restauré, sinon le ticket suivant réutiliserait un numéro déjà
     encaissé. La démo garde ses ventes en mémoire, inchangée. */
  const DAY_KEY = 'kiwi:bqDay';
  /* « Aujourd'hui » = la journée commerciale (bascule à 5 h), la même que le
     tableau de bord et le rapport journalier. Minuit coupait en deux un service
     de soirée : à 0 h 30 la caisse affichait une vente, le rapport cinq. */
  function businessDayKey(ts) {
    const R = window.KiwiDayReport;
    try { if (R && R.businessDay) return R.businessDay(ts); } catch (_) {}
    const x = new Date(ts - 5 * 3600000);
    return x.getFullYear() + '-' + x.getMonth() + '-' + x.getDate();
  }
  function isToday(d) {
    const t = +new Date(d);
    return !isNaN(t) && businessDayKey(t) === businessDayKey(tillNow());
  }
  /* La même journée, écrite 'YYYY-MM-DD' pour un <input type="date"> : la page
     des retours la compare aux ventes. Elle découpait à minuit, si bien qu'à
     0 h 30 une vente de 23 h quittait « Aujourd'hui » pour « Hier » alors que
     le reste de la caisse la comptait encore dans la journée. */
  function businessDateKey(ts) {
    const t = +new Date(ts);
    const R = window.KiwiDayReport;
    try { if (R && R.businessDay) { const k = R.businessDay(t); if (/^\d{4}-\d{2}-\d{2}$/.test(k)) return k; } } catch (_) {}
    const x = new Date(t - 5 * 3600000);
    return x.getFullYear() + '-' + pad2(x.getMonth() + 1) + '-' + pad2(x.getDate());
  }
  function shiftDateKey(key, days) {
    const p = String(key).split('-').map(Number);
    const x = new Date(Date.UTC(p[0], p[1] - 1, p[2] + days));
    return x.getUTCFullYear() + '-' + pad2(x.getUTCMonth() + 1) + '-' + pad2(x.getUTCDate());
  }

  /* ── « Retour sous 7 jours » — encore faut-il retrouver la vente ────────────
   * L'échange affiche « retour sous 7 jours », mais le journal ne gardait que la
   * journée en cours : une cliente qui revenait le jeudi avec un article acheté
   * le mardi était introuvable, et l'employé n'avait aucun moyen de vérifier le
   * prix payé. La promesse faite au comptoir ne tenait qu'un jour.
   *
   * Le journal garde donc RETAIN_DAYS jours. Deux limites, pour que cet
   * élargissement ne déborde nulle part :
   *
   *  · L'ARGENT RESTE À LA JOURNÉE. caToday() et l'en-tête filtrent
   *    explicitement sur aujourd'hui (voir salesToday) : ils sommaient tout
   *    SALES en se fiant au fait qu'il ne contenait qu'un jour, et garder une
   *    semaine y aurait affiché une recette multipliée par sept sous le mot
   *    « aujourd'hui ». C'est le vrai piège de ce changement.
   *  · LE NUMÉRO DE TICKET NE RECULE JAMAIS. saleSeq repart au-dessus du plus
   *    grand numéro RESTAURÉ, toutes journées confondues — sinon un ticket
   *    d'aujourd'hui réutiliserait le numéro d'hier, et deux ventes
   *    différentes se présenteraient sous la même référence dans les retours.
   *
   * Le rapport journalier n'est pas concerné : build() reçoit « toutes les ventes
   * connues (elles seront filtrées sur la journée) » — voir assets/day-report.js.
   * Le plafond de purge borne aussi la taille du journal ; une boutique très
   * active tient largement dans le quota localStorage sur sept jours. */
  const RETAIN_DAYS = 7;
  function withinRetention(d) {
    const x = new Date(d);
    if (isNaN(x)) return false;
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - (RETAIN_DAYS - 1));       // aujourd'hui inclus
    return x >= start;
  }
  /* Les ventes du JOUR — la seule base admise pour un chiffre d'affaires. Les
     ventes sorties des livres n'en sont plus (voir reconcileVoids). */
  /* LA CLÔTURE EST ABSOLUE (28 nov. 2026, même règle que pos-boutique.js) : rouvrir
     le même jour repart de zéro ; tout chiffre de caisse part de la dernière clôture. */
  const BQ_CLOSED_KEY = 'kiwi:mzClosedAt';
  const bqClosedFloor = () => { try { const c = JSON.parse(localStorage.getItem(BQ_CLOSED_KEY) || 'null'); return c && c.slug === merchantSlug() && +c.at > 0 && isToday(+c.at) ? +c.at : 0; } catch (_) { return 0; } };
  const bqMarkClosed = (at) => { try { localStorage.setItem(BQ_CLOSED_KEY, JSON.stringify({ slug: merchantSlug(), at: +new Date(at) || Date.now() })); return true; } catch (_) { return false; } };
  const inService = (at) => isToday(at) && +new Date(at) > bqClosedFloor();
  const shopToday = () => SALES.filter((s) => s && !s.voided && inService(s.at));   /* tout le magasin : pour le rapport du tableau de bord, jamais à l'écran */
  const salesToday = () => zMine(shopToday());   /* cette caisse seule (z-split.js › zOther) */

  /* Quand une vente a-t-elle eu lieu ? Le journal couvrant maintenant la semaine,
     un libellé « auj. » écrit en dur mentirait sur une vente de mardi. Sur sept
     jours le nom du jour suffit à lever toute ambiguïté. */
  function whenLabel(d) {
    const x = new Date(d);
    if (isToday(x)) return `auj. ${fmtHM(x)}`;
    const y = new Date(); y.setDate(y.getDate() - 1);
    if (x.getFullYear() === y.getFullYear() && x.getMonth() === y.getMonth() && x.getDate() === y.getDate()) {
      return `hier ${fmtHM(x)}`;
    }
    return `${DAYS[x.getDay()]} ${fmtHM(x)}`;
  }

  /* ── À QUI EST CE JOURNAL ─────────────────────────────────────────────────
     Il ne le disait pas. Une caisse ré-appairée d'une enseigne à une autre
     relisait donc les ventes de la PREMIÈRE et les servait sous le nom de la
     SECONDE : « Échanges & avoirs » listait les ventes d'un autre commerce,
     « Réimprimer » proposait leurs tickets, et l'en-tête en comptait une dans
     la recette du jour. Constaté le 30/07/2026 sur une caisse en production —
     le journal local disait CM-15-44 pendant que le comptoir tapait des tickets
     SS-16-44 et que le tableau de bord, lui, comptait juste.

     Deux gardes, parce qu'elles ne couvrent pas la même population :

      · LE TAMPON, pour tout ce qui s'écrit désormais. Le blob porte son
        commerçant ; à la relecture, un autre nom et on n'adopte rien.
      · LE PRÉFIXE DE TICKET, pour les blobs déjà sur les appareils, qui n'ont
        aucun tampon. Une référence porte l'initiale de l'enseigne (voir
        ticketPrefix) : « CM- » relu sous une enseigne qui tape « SS- » n'est
        pas d'ici. C'est la seule preuve que porte l'ancien format, et elle
        suffit à réparer les caisses déjà contaminées sans attendre un
        ré-appairage.

     Une enseigne qui se RENOMME perd ainsi sa semaine de journal — sept jours
     de réimpression et de retours. C'est le prix, et il est plus petit que
     l'inverse : montrer à une commerçante les ventes de quelqu'un d'autre. */
  function merchantSlug() {
    try {
      const pv = pvPaired();
      return String((pv && pv.merchant) || localStorage.getItem('kiwiLiveMerchant') || '');
    } catch (_) { return ''; }
  }
  function persistDay() {
    if (IS_DEMO) return true;
    const hold = window.KiwiRetailSaleHold;
    if (hold && hold.saveDay) return hold.saveDay(DAY_KEY, { v: 1, m: merchantSlug() }, SALES.filter((s) => s && withinRetention(s.at)),
      () => toast((globalThis.window?.KiwiCaisseLang || { tr: s => s }).tr('Stockage de la tablette plein : les nouvelles ventes ne restent plus sur cette caisse. Elles continuent de partir au tableau de bord, vérifiez la connexion.'), 15000, 'warn'));
    try {
      localStorage.setItem(DAY_KEY, JSON.stringify({
        v: 1, m: merchantSlug(), s: SALES.filter((s) => s && withinRetention(s.at)),
      }));
      return true;
    } catch (_) { return false; }
  }
  (function restoreDay() {
    if (IS_DEMO) return;
    let blob = null;
    try { blob = JSON.parse(localStorage.getItem(DAY_KEY) || 'null'); } catch (_) { return; }
    if (!blob) return;

    let saved;
    if (Array.isArray(blob)) {
      /* Ancien format, sans tampon : on juge sur le préfixe des références. Un
         journal dont AUCUNE référence ne commence par le préfixe d'ici vient
         d'ailleurs. On ne juge que sur les références lisibles — un journal sans
         aucune référence exploitable est adopté, faute de preuve du contraire. */
      const refs = blob.map((s) => String((s && s.id) || '')).filter((r) => /^[A-Z]{2,}-/.test(r));
      const mine = refs.filter((r) => r.indexOf(TK + '-') === 0);
      if (refs.length && !mine.length) {
        try { localStorage.removeItem(DAY_KEY); } catch (_) {}
        return;
      }
      saved = blob;
    } else if (blob && Array.isArray(blob.s)) {
      const now = merchantSlug();
      /* Tampon présent et différent : ce journal est celui d'un autre commerce.
         On l'efface plutôt que de le laisser dormir — il ressortirait au
         prochain ré-appairage vers son propriétaire d'origine, avec une semaine
         de retard et des stocks qui ne correspondent plus. */
      if (blob.m && now && blob.m !== now) {
        try { localStorage.removeItem(DAY_KEY); } catch (_) {}
        return;
      }
      saved = blob.s;
    } else return;

    if (!Array.isArray(saved) || !saved.length) return;
    let maxSeq = 0;
    saved.forEach((s) => {
      if (!s || !s.at || !withinRetention(s.at)) return;      // au-delà de la semaine, on oublie
      s.at = new Date(s.at);
      s.lines = Array.isArray(s.lines) ? s.lines : [];
      s.total = +s.total || s.lines.reduce((t, l) => t + (+l.unit || 0) * (+l.qty || 0), 0);
      // Le plus grand numéro TOUTES JOURNÉES CONFONDUES : un numéro déjà encaissé
      // ne doit jamais resservir, même s'il vient d'hier.
      const n = parseInt(String(s.id || '').replace(/^\D+/, ''), 10);
      if (new Date(s.at).getFullYear() === new Date().getFullYear() && n > maxSeq) maxSeq = n;
      SALES.push(s);
    });
    SALES.sort((a, b) => b.at - a.at);                       // le plus récent d'abord, comme unshift
    if (maxSeq >= saleSeq) saleSeq = maxSeq + 1;
    /* Adopté : on le tamponne TOUT DE SUITE. Sinon un journal d'ancien format
       reste jugé sur son préfixe de ticket jusqu'à la prochaine vente — c'est
       la preuve la plus faible dont on dispose, et une enseigne qui se renomme
       la ferait échouer. Une écriture au démarrage, et la garde repose ensuite
       sur le nom du commerçant, qui lui ne se devine pas. */
    if (Array.isArray(blob)) persistDay();
  })();

  /* ── les tickets du magasin, pas seulement ceux de CET écran ─────────────
   * Échanges & avoirs lisait uniquement `kiwi:bqDay`, donc le journal local de
   * cette tablette. Une vente bien présente dans le dashboard (ou encaissée sur
   * la deuxième caisse) restait introuvable au retour client. Le serveur est le
   * registre commun : on relit la journée et on complète SALES. La copie locale
   * gagne toujours, car elle porte la variante exacte et l'état des retours.
   *
   * Les anciennes lignes serveur portent le nom imprimé (« Jean noir M »), pas
   * encore l'id de variante. On les rattache au produit par le plus long nom de
   * catalogue, puis à sa taille. Ce repli rend les ventes déjà faites utilisables
   * immédiatement ; aucune donnée n'est inventée si aucun produit ne correspond. */
  const srvMethod = (m) => ({ cash: 'espèces', card: 'carte', delivery: 'livraison' }[m] || m || 'paiement');
  function remoteLine(line) {
    if (!line) return null;
    const raw = String(line.name || '').trim();
    /* /api/sale garde l'article et la variante exacte (itemId et
       « pid:taille:couleur »). On ne les lisait pas : la ligne était rattachée
       par son nom imprimé, puis au premier modèle de la taille, si bien qu'une
       chemise bleue rendue sur l'autre caisse revenait en stock en blanc. */
    const itemKey = String(line.itemId || line.pid || '');
    let item = itemKey && P[itemKey] ? P[itemKey] : null;
    const vKey = String(line.variantId || '');
    const vRest = item && vKey.indexOf(itemKey + ':') === 0 ? vKey.slice(itemKey.length + 1) : '';
    const vCut = vRest.indexOf(':');
    const vSize = vCut >= 0 ? vRest.slice(0, vCut) : '';
    const vColor = vCut >= 0 ? vRest.slice(vCut + 1) : '';
    if (!item && raw) {
      const low = raw.toLocaleLowerCase('fr');
      const uniq = [];
      Object.keys(P).forEach((k) => { const p = P[k]; if (p && !uniq.includes(p)) uniq.push(p); });
      item = uniq.filter((p) => {
        const n = String(p.name || '').toLocaleLowerCase('fr');
        return low === n || low.indexOf(n + ' ') === 0;
      }).sort((a, b) => String(b.name || '').length - String(a.name || '').length)[0] || null;
    }
    if (!item) {
      const qty = Math.max(1, Number(line.qty) || 1);
      return {
        pid: String(line.itemId || ''), variantId: String(line.variantId || ''), size: String(line.size || 'TU'),
        color: String(line.color || ''), qty, remise: 0,
        unit: Number(line.unit) || ((Number(line.total) || 0) / qty), returned: false, note: '',
        name: raw || 'Article retiré du catalogue', category: String(line.cat || ''), catalogueMissing: true,
      };
    }
    const suffix = raw.slice(String(item.name || '').length).trim();
    const sizes = sizesOf(item);
    const size = String(line.size || vSize || (sizes.includes(suffix) ? suffix : '') || sizes[0] || 'TU');
    const vs = item._variants || [];
    const variant = (vColor && vs.find((v) => String(v.size) === size && String(v.colorId) === vColor))
      || vs.find((v) => String(v.size) === size) || vs[0];
    const qty = Math.max(1, Number(line.qty) || 1);
    return {
      pid: item.id, size, color: String(line.color || vColor || (variant && variant.colorId) || ''), qty,
      remise: 0, unit: Number(line.unit) || ((Number(line.total) || 0) / qty),
      returned: false, note: '', name: item.name,
    };
  }
  /* « Le livreur m'a payé » (page Livraisons) : ses espèces entrent dans ce tiroir, aujourd'hui. Le panier reste sur la vente d'origine. */
  function courierPaid(paid, d) {
    if (SALES.some((s) => s && s.serverId === paid.id)) return;
    const at = new Date(paid.ts || tillNow()), amount = paid.amountCents / 100;
    SALES.unshift({ id: (String(d.ref || d.saleId || 'LIV').replace(/[^\w.-]/g, '').slice(0, 40) || 'LIV') + '-L' + at.getTime(), syncId: paid.id, serverId: paid.id, at, clientId: null, by: STAFF.caissiere.name, kind: 'livraison-reglement', deliveryOf: d.saleId, methods: 'espèces', parts: [{ m: 'espèces', amount }], lines: [], total: amount });
    persistDay(); bqSaveProvisional(true); renderAll();
  }
  function syncReturnSales() {
    if (IS_DEMO || typeof fetch !== 'function') return Promise.resolve(0);
    const merchant = merchantSlug();
    if (!merchant) return Promise.resolve(0);
    const start = new Date(); start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - (RETAIN_DAYS - 1));
    return (window.KiwiPosSale?.feedDay || ((u, o) => fetch(u, o).then((r) => r.ok ? r.json() : null)))('/api/feed?merchant=' + encodeURIComponent(merchant) + '&from=' + start.getTime(), {
      credentials: 'same-origin', headers: { Accept: 'application/json' },
    }).then((data) => {
      let added = 0;
      ((data && data.sales) || []).forEach((row) => {
        const ref = String(row.ref || '');
        if (row.otherTill === true) SALES.forEach((s) => { if (s && s.remote && !s.otherTill && s.id === ref) { s.otherTill = true; added++; } });
        if (!ref || SALES.some((s) => s && (s.id === ref || (s.serverId && s.serverId === String(row.id))))) return;
        const lines = (Array.isArray(row.lines) ? row.lines : []).map(remoteLine).filter(Boolean);
        if (!lines.length) return; // sans article identifiable, aucun échange honnête à proposer
        SALES.push({
          id: ref, serverId: String(row.id || ''), at: new Date(Number(row.ts) || Date.now()),
          clientId: null, by: row.seller || 'Caisse', kind: 'vente', methods: srvMethod(row.method), lines,
          total: lines.reduce((sum, l) => sum + l.unit * l.qty, 0),
          receivedAmount: Number(row.amountCents != null ? row.amountCents / 100 : row.amount) || 0,
          remote: true, ...(row.otherTill === true ? { otherTill: true } : {}),
        });
        added++;
      });
      if (added) {
        SALES.sort((a, b) => new Date(b.at) - new Date(a.at));
        persistDay();
        if (root && state.view === 'echanges') { renderEchanges(); renderBadges(); icons(); }
      }
      return added;
    }).catch(() => 0);
  }
  const freshSales = zFresh(() => syncReturnSales());   /* ce que l'autre caisse vient de vendre : pour le rapport du magasin et un retour demandé par son numéro */
  const state = {
    view: 'vente',
    rayon: 'tous',
    filterAxis: 'rayons',        /* 'rayons' | 'marques' | 'motifs' | 'fragile' */
    selectedMarque: 'tous',
    selectedMotif: 'tous',
    ticket: null,                /* { num, lines:[], client:id|'passage'|null, remiseAuth, giftWrap, delivery } */
    exchange: null,              /* { saleId, idx, qty:1 } pendant le choix du remplacement */
    ret: null,                   /* { saleId, picks:Set, quantities:Map, motif } */
    retQuery: '',
    retDate: businessDateKey(tillNow()),
    clQuery: '',
    registriesQuery: '',
    activeRegistry: null,
    movementDays: 0,
    movementType: '',
    movementCategory: '',
    movementQuery: '',
    movementSyncing: false,
    casseQuery: '',
    scanLog: [],                 /* journal des articles VÉRIFIÉS (onglet Scan) */
    lookup: null,                /* { pid, size, color, ean, at } — dernière vérif affichée */
    scanIdx: 0,
    scanBusy: false,
    offline: (typeof navigator !== 'undefined' && navigator.onLine === false),
    simulatedOffline: false,
    queued: 0,
    syncBlocked: false,
    syncStorageError: false,
    ticketStorageError: false,
  };

  /* Journal partagé des retours. Avant ceci, le stock et l'avoir changeaient
     bien à la caisse, mais le dashboard ne recevait aucun retour et continuait
     d'afficher ses exemples. */
  const RETURN_LOG_KEY = 'kiwi:bqReturns';
  let RETURN_LOG = [];
  let returnCloudHandle = null;
  (function restoreReturnLog() {
    if (IS_DEMO) return;
    try {
      const d = JSON.parse(localStorage.getItem(RETURN_LOG_KEY) || 'null');
      if (d && (!d.m || !merchantSlug() || d.m === merchantSlug()) && Array.isArray(d.list)) RETURN_LOG = d.list;
    } catch (_) {}
  })();
  function persistReturnLog() {
    if (IS_DEMO) return;
    try { localStorage.setItem(RETURN_LOG_KEY, JSON.stringify({ m: merchantSlug(), list: RETURN_LOG })); } catch (_) {}
  }
  function ensureReturnCloud() {
    if (IS_DEMO || returnCloudHandle || !window.KiwiCloudDoc) return returnCloudHandle;
    returnCloudHandle = window.KiwiCloudDoc.attach({
      feature: 'returns', slug: merchantSlug,
      read: () => ({ list: RETURN_LOG }),
      write: (doc) => {
        RETURN_LOG = Array.isArray(doc && doc.list) ? doc.list : [];
        persistReturnLog();
      },
      isEmpty: (doc) => !doc || !Array.isArray(doc.list) || !doc.list.length,
    });
    returnCloudHandle.bind();
    return returnCloudHandle;
  }
  function recordReturn(sale, idxs, amount, reason, kind, reference, quantities) {
    if (IS_DEMO || !sale) return;
    const items = idxs.map((i) => {
      const ln = sale.lines[i];
      if (!ln) return null;
      const qty = quantities && quantities.has(i) ? Number(quantities.get(i)) || 1 : 1;
      return {
        name: (P[ln.pid] && P[ln.pid].name) || ln.name || 'Article', size: ln.size || '',
        qty, amount: Math.sign((Number(ln.unit) || 0) * qty) * Math.round(Number(Math.abs((Number(ln.unit) || 0) * qty).toExponential().replace(/e(.+)$/, (_, e) => 'e' + (+e + 2)))) / 100,
      };
    }).filter(Boolean);
    const now = tillNow();
    const client = saleClient(sale);
    RETURN_LOG.unshift({
      id: `RET-${sale.id}-${now}`, ts: now, till: zTill(), saleRef: sale.id, kind: kind || 'avoir',
      reason: reason || '', amount: Math.sign(Number(amount) || 0) * Math.round(Number(Math.abs(Number(amount) || 0).toExponential().replace(/e(.+)$/, (_, e) => 'e' + (+e + 2)))) / 100, reference: reference || '',
      actor: (STAFF.caissiere && STAFF.caissiere.name) || 'Caisse',
      client: (client && client.name) || 'Cliente de passage', items,
    });
    RETURN_LOG = RETURN_LOG.slice(0, 500); persistReturnLog();
    try { document.dispatchEvent(new CustomEvent('kiwi:returns-changed')); } catch (_) {}   // le registre des retours du tableau de bord se relit sans attendre
    const cloud = ensureReturnCloud();
    if (cloud) cloud.push();
  }
  /* ── LE NUMÉRO DE TICKET : DES CHIFFRES, ET RIEN D'AUTRE ──────────────────
   * Une référence lisible (1000, 1001…) et un identifiant technique sont deux
   * choses différentes. `syncId` est un UUID : deux ventes ne deviennent jamais
   * le même INSERT OR IGNORE, même si un ancien client nous remet un jour une
   * référence erronée. `num` vient d'une plage atomiquement réservée au serveur :
   * deux comptoirs reçoivent des plages disjointes, puis peuvent les consommer
   * hors ligne. Une plage perdue crée un trou ; elle ne revient jamais en vente. */
  const TICKET_LEASE_KEY = 'kiwi:bqTicketLease';
  /* 500 numbers = several busy offline days for a boutique, while staying well
     below the five-digit annual ceiling. The range is persisted immediately. */
  const TICKET_LEASE_SIZE = 500;
  /* Sous ce seuil de numéros restants on réserve la plage suivante. 120 laisse
     une journée chargée d'avance avant même de toucher la réserve. */
  const TICKET_LEASE_LOW = 120;
  let ticketLease = null;
  let ticketLeaseRequest = null;
  let ticketTopUpRequest = null;

  function ticketPeriod() { return new Date().getFullYear(); }
  function syncTicketPeriod() {
    if (!IS_DEMO && saleSeqPeriod !== ticketPeriod()) {
      saleSeq = 1000;
      saleSeqPeriod = ticketPeriod();
      ticketLease = null;
    }
  }

  function newSaleId() {
    try {
      if (crypto && crypto.randomUUID) return 'sale-' + crypto.randomUUID();
      if (crypto && crypto.getRandomValues) {
        const b = new Uint32Array(2); crypto.getRandomValues(b);
        return 'sale-' + Date.now().toString(36) + '-' + b[0].toString(36) + b[1].toString(36);
      }
    } catch (_) {}
    return 'sale-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12);
  }

  /* Une plage réservée est une provision, pas un jeton à usage unique : tant que
     la caisse est en ligne, on garde toujours une plage d'avance en réserve.
     Sans cela, la première panne de réseau qui tombe sur une plage épuisée
     bloque la vente — alors que le hors-ligne est précisément ce que la plage
     est censée couvrir. */
  function cleanLeaseQueue(q) {
    if (!Array.isArray(q)) return [];
    return q.map((r) => (r && Number.isInteger(+r.start) && Number.isInteger(+r.end) && +r.start >= 1000 && +r.end >= +r.start && +r.end <= 99999
      ? { start: +r.start, end: +r.end } : null)).filter(Boolean).slice(0, 4);
  }

  function leaseRemaining(lease) {
    if (!lease) return 0;
    let n = Math.max(0, lease.end - Math.max(+lease.next || 0, saleSeq, 1000) + 1);
    (lease.queue || []).forEach((r) => { n += r.end - r.start + 1; });
    return n;
  }

  function readTicketLease() {
    const m = merchantSlug();
    const period = ticketPeriod();
    if (ticketLease && ticketLease.m === m && ticketLease.period === period) return ticketLease;
    ticketLease = null;
    try {
      const x = JSON.parse(localStorage.getItem(TICKET_LEASE_KEY) || 'null');
      if (x && x.m === m && +x.period === period && Number.isInteger(+x.next) && Number.isInteger(+x.end) && +x.next <= +x.end) {
        ticketLease = { m, period, next: +x.next, end: +x.end, queue: cleanLeaseQueue(x.queue) };
      }
    } catch (_) {}
    return ticketLease;
  }

  function saveTicketLease() {
    try {
      if (ticketLease) localStorage.setItem(TICKET_LEASE_KEY, JSON.stringify(ticketLease));
      state.ticketStorageError = false;
      return true;
    } catch (_) {
      state.ticketStorageError = true;
      return false;
    }
  }

  function takeTicketNumber() {
    if (IS_DEMO) return String(saleSeq);
    syncTicketPeriod();
    const lease = readTicketLease();
    if (!lease) return '';
    let n = Math.max(+lease.next || 0, saleSeq, 1000);
    const previousNext = lease.next;
    const previousEnd = lease.end;
    const previousQueue = (lease.queue || []).slice();
    const previousSeq = saleSeq;
    /* Plage épuisée : on bascule sur la suivante déjà réservée. C'est ce qui
       permet de vendre hors ligne au-delà des 500 premiers numéros. */
    while (n > lease.end && (lease.queue || []).length) {
      const nextRange = lease.queue.shift();
      lease.end = nextRange.end;
      n = Math.max(nextRange.start, saleSeq, 1000);
    }
    if (n > lease.end || n > 99999) {
      lease.end = previousEnd;
      lease.queue = previousQueue;
      return '';
    }
    lease.next = n + 1;
    saleSeq = n + 1;
    /* The number is not claimed until its successor is durable. Otherwise a
       full/private localStorage can reload the old `next` and print the same
       visible receipt number twice. Losing the whole server-reserved range is
       acceptable; reusing one of its numbers is not. */
    if (!saveTicketLease()) {
      lease.next = previousNext;
      lease.end = previousEnd;
      lease.queue = previousQueue;
      saleSeq = previousSeq;
      return '';
    }
    topUpTicketLease();
    return String(n);
  }

  /* Réserve la plage SUIVANTE pendant qu'on est encore en ligne. Appelée après
     chaque numéro pris et à l'ouverture de la caisse : quand le réseau tombe,
     la réserve est déjà sur la tablette. */
  function topUpTicketLease() {
    if (IS_DEMO) return;
    try { if (navigator && navigator.onLine === false) return; } catch (_) {}
    const lease = readTicketLease();
    if (!lease) {
      /* Aucune plage : on en réserve une tout de suite, sans attendre la
         première cliente — sinon la panne de réseau arrive avant la plage. */
      if (!ticketLeaseRequest) { try { ensureTicketLease().catch(() => {}); } catch (_) {} }
      return;
    }
    if (leaseRemaining(lease) > TICKET_LEASE_LOW) return;
    if ((lease.queue || []).length >= 2) return;
    if (ticketLeaseRequest || ticketTopUpRequest) return;
    ticketTopUpRequest = requestTicketRange().then((range) => {
      const live = readTicketLease();
      if (!live || !range) return;
      live.queue = cleanLeaseQueue((live.queue || []).concat([range]));
      saveTicketLease();
    }).catch(() => {}).finally(() => { ticketTopUpRequest = null; });
  }

  function requestTicketRange() {
    const m = merchantSlug();
    if (!m || typeof fetch !== 'function') return Promise.reject(new Error('merchant-unavailable'));
    return fetch('/api/ticket-sequence', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ merchant: m, size: TICKET_LEASE_SIZE, floor: saleSeq, period: ticketPeriod() }),
    }).then((r) => {
      if (!r.ok) throw new Error('ticket-sequence-' + r.status);
      return r.json();
    }).then((j) => {
      const start = +j.start, end = +j.end;
      if (!Number.isInteger(start) || !Number.isInteger(end) || start < 1000 || end < start || end > 99999 || +j.period !== ticketPeriod()) {
        throw new Error('ticket-sequence-invalid');
      }
      return { start, end };
    });
  }

  function ensureTicketLease() {
    if (IS_DEMO) return Promise.resolve(ticketLease);
    syncTicketPeriod();
    const existing = readTicketLease();
    if (existing && Math.max(existing.next, saleSeq) <= existing.end) return Promise.resolve(existing);
    if (ticketLeaseRequest) return ticketLeaseRequest;
    const m = merchantSlug();
    ticketLeaseRequest = requestTicketRange().then(({ start, end }) => {
      const carried = existing && existing.m === m ? cleanLeaseQueue(existing.queue) : [];
      ticketLease = { m, period: ticketPeriod(), next: start, end, queue: carried };
      if (!saveTicketLease()) {
        ticketLease = null;
        throw new Error('ticket-lease-storage');
      }
      return ticketLease;
    }).finally(() => { ticketLeaseRequest = null; });
    return ticketLeaseRequest;
  }

  function withTicketLock(work) {
    /* Two tabs on the SAME till share localStorage. Without a cross-tab lock they
       can both read `next: 1042` before either writes 1043. Web Locks serializes
       that tiny critical section; the fallback still serializes calls in one
       tab, and storage events invalidate the cache in other legacy browsers. */
    try {
      if (navigator && navigator.locks && navigator.locks.request) {
        return navigator.locks.request('kiwi-ticket:' + merchantSlug(), work);
      }
    } catch (_) {}
    return Promise.resolve().then(work);
  }

  function claimTicketNumber() {
    return withTicketLock(() => {
      /* Another tab may have advanced the persisted lease while this tab kept
         its in-memory copy. Always re-read after acquiring the lock. */
      ticketLease = null;
      const ready = takeTicketNumber();
      if (ready) return ready;
      return ensureTicketLease().then(() => {
        ticketLease = null;
        const n = takeTicketNumber();
        if (!n) throw new Error('ticket-sequence-empty');
        return n;
      }).catch((e) => {
        /* LE PANIER N'EST JAMAIS OTAGE DU RÉSEAU.
           Le serveur n'a pas pu réserver de plage : plutôt que d'interdire la
           vente — ce que la bannière hors-ligne promet justement le contraire —
           on émet une référence provisoire dans une bande qui ne peut PAS
           entrer en collision avec une plage serveur (elle n'est pas
           numérique). L'identité technique de la vente reste `syncId`, un UUID,
           donc la synchronisation n'est pas affectée. La vente part au journal
           avec sa marque « hors-ligne » et reste lisible par le comptoir. */
        const fallback = takeOfflineRef();
        if (fallback) return fallback;
        throw e;
      });
    });
  }

  const OFFLINE_REF_KEY = 'kiwi:bqTicketOffline';

  function offlineDeviceTag() {
    /* Deux comptoirs hors ligne ne doivent pas frapper la même référence. */
    try {
      let tag = localStorage.getItem(OFFLINE_REF_KEY + ':tag');
      if (!tag || !/^[A-Z0-9]{3}$/.test(tag)) {
        const pool = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
        tag = '';
        for (let i = 0; i < 3; i++) tag += pool[Math.floor(Math.random() * pool.length)];
        localStorage.setItem(OFFLINE_REF_KEY + ':tag', tag);
      }
      return tag;
    } catch (_) { return 'HL0'; }
  }

  function takeOfflineRef() {
    if (IS_DEMO) return '';
    const m = merchantSlug();
    const period = ticketPeriod();
    try {
      let n = 1;
      const raw = JSON.parse(localStorage.getItem(OFFLINE_REF_KEY) || 'null');
      if (raw && raw.m === m && +raw.period === period && Number.isInteger(+raw.n)) n = +raw.n + 1;
      localStorage.setItem(OFFLINE_REF_KEY, JSON.stringify({ m, period, n }));
      return 'HL-' + offlineDeviceTag() + '-' + n;
    } catch (_) {
      state.ticketStorageError = true;
      return '';
    }
  }

  function isOfflineRef(ref) { return /^HL-/.test(String(ref || '')); }

  function assignTicketNumber(ticket) {
    if (!ticket || ticket.num) return Promise.resolve(ticket && ticket.num);
    ticket.numbering = true;
    ticket.numError = false;
    return claimTicketNumber().then((n) => {
      /* The ticket object, not merely state.ticket, is captured. A reset while
         the request is in flight cannot put the old response on the new cart. */
      if (!ticket.num) { ticket.num = n; ticket.period = ticketPeriod(); }   // un ticket retrouvé après un rechargement garde le sien
      ticket.numbering = false;
      ticket.numError = false;
      if (state.ticket === ticket && root) { renderTicket(); icons(); }
      return n;
    }).catch((e) => {
      ticket.numbering = false;
      /* L'ÉCHEC DOIT SE VOIR TOUT DE SUITE, PAS AU MOMENT DE PAYER.
         Sans marque d'erreur, un ticket sans numéro reste bloqué sur
         « attribution… » : la vendeuse scanne tout le panier, la cliente sort sa
         carte, et c'est seulement là qu'on découvre que la caisse n'a jamais pu
         réserver de série. On distingue donc « en cours » de « échoué », pour
         que la tête du ticket le dise et propose de réessayer. */
      ticket.numError = true;
      if (state.ticket === ticket && root) { renderTicket(); icons(); }
      throw e;
    });
  }

  function nextStandaloneTicketNumber() {
    if (IS_DEMO) return Promise.resolve(String(saleSeq++));
    return claimTicketNumber();
  }

  function freshTicket() {
    const ticket = {
      num: IS_DEMO ? String(saleSeq) : '',
      period: ticketPeriod(),
      syncId: newSaleId(),
      lines: [], client: null, remiseAuth: false, numbering: false, numError: false,
      giftWrap: false, delivery: null,
    };
    state.ticket = ticket;
    if (!IS_DEMO) assignTicketNumber(ticket).catch(() => {
      if (state.ticket !== ticket) return;
      toast('Numéro de ticket indisponible', state.ticketStorageError
        ? 'Le stockage sécurisé de cette tablette est indisponible. Contactez le support.'
        : 'Reconnectez cette caisse pour réserver sa prochaine série.');
    });
  }
  function ticketClient() {
    const t = state.ticket;
    return t.client && t.client !== 'passage' ? clById(t.client) : null;
  }
  /* ── PROMOTIONS ───────────────────────────────────────────────────────────
   * La règle vit dans assets/promos.js ; ici on ne fait que la LIRE, par une
   * seule porte, pour que la grille, la fiche variante, le ticket et le reçu
   * annoncent tous le même prix. Deux lectures indépendantes du même catalogue
   * finissent toujours par diverger d'un arrondi, et c'est l'étiquette en rayon
   * qui contredit alors le ticket, devant la cliente.
   *
   * `stock` compte parce qu'une promotion peut viser « ce qui descend à N
   * pièces » : la projection vivante (celle que le ticket en cours entame) est
   * la bonne référence pour ce que le rayon affiche à cet instant. */
  function promoFor(pid) {
    const p = P[pid];
    if (!p || !window.KiwiPromos) return null;
    try {
      const pr = window.KiwiPromos.priceFor(p, { stock: promoStockOf(p) });
      return pr ? { ...pr, price: shelf(pr.price), was: shelf(pr.was) } : null;
    } catch (_) { return null; }
  }

  /* Promotions are authored against the catalogue unit. A service sold as one
     loose piece has a different unit price, so convert the promotion using its
     own kind instead of comparing a full-service price with a piece price.
     One door for the piece price: the sheet, the ticket and the exchange all
     read it here. `+null` is 0, so a catalogue piece price left empty (null)
     used to read as a free piece on the sheet while the ticket charged the
     set price divided by its pieces. */
  function pieceUnitPrice(p) {
    if (!p) return 0;
    return +p.piecePriceMAD > 0
      ? shelf(p.piecePriceMAD)
      : shelf((+p.price || 0) / Math.max(1, +p.servicePieces || 12));
  }
  function promoForLine(ln) {
    const live = promoFor(ln && ln.pid);
    if (!live || !ln || !ln.isPiece) return live;
    const p = P[ln.pid];
    const base = (ln.customPrice != null && Number.isFinite(+ln.customPrice)) ? shelf(ln.customPrice) : pieceUnitPrice(p);
    const per = Math.max(1, +(ln.servicePieces || (p && p.servicePieces)) || 12);
    const rule = live.promo || {};
    let price;
    if (rule.kind === 'percent') price = base * (100 - (+rule.value || 0)) / 100;
    else if (rule.kind === 'amount') price = base - (+rule.value || 0) / per;
    else if (rule.kind === 'fixed') price = live.price / per;
    else price = base * (live.price / Math.max(1, live.was));
    price = Math.min(base, shelf(price));
    return { ...live, was: base, price, off: base - price };
  }
  function promoStockOf(p) {
    if (!p) return 0;
    return stockOf(p) + sizesOf(p).reduce((sum, size) => sum + looseOf(p.id, size), 0);
  }
  /* ── LE PRIX D'UNE LIGNE : LE MEILLEUR DES DEUX ───────────────────────────
   * Le prix promo est estampillé sur la ligne quand elle entre sur le ticket
   * (voir addToTicket), et la règle est relue à chaque rendu. On retient le PLUS
   * BAS des deux. Les deux moitiés comptent, et pour des raisons opposées :
   *
   *   · la promotion se TERMINE pendant qu'une cliente attend au comptoir —
   *     l'estampille tient, on encaisse le prix annoncé au moment du scan. Une
   *     caisse qui remonte ses prix entre le rayon et le paiement, c'est une
   *     dispute au comptoir, et le magasin a tort.
   *   · la promotion COMMENCE pendant le ticket — la règle du jour prend le
   *     dessus. Sans ça, deux lignes du même article cohabitaient à 2 400 et
   *     2 160 sur le même ticket, et personne n'aurait su expliquer laquelle
   *     était la bonne.
   *
   * Une seule phrase à tenir devant la cliente : « on ne vous facture jamais
   * plus que le prix affiché au moment où l'article a été scanné, ni plus que
   * celui affiché maintenant. » C'est aussi ce qui rend un retour juste trois
   * jours plus tard : la ligne de vente porte le prix réellement payé. */
  function lineDeal(ln) {
    const stamp = (ln && ln.promo && Number.isFinite(+ln.promo.price)) ? { ...ln.promo, price: shelf(ln.promo.price) } : null;
    const live = promoForLine(ln);
    const p = P[ln.pid];
    const full = shelf((ln.customPrice != null && Number.isFinite(+ln.customPrice))
      ? +ln.customPrice
      : (p ? p.price : (ln.unit || 0)));
    let best = { price: full, promo: null };
    if (stamp && stamp.price < best.price) best = { price: stamp.price, promo: stamp };
    if (live && live.price < best.price) best = { price: live.price, promo: { price: live.price, badge: live.badge, name: live.promo.name, id: live.promo.id } };
    return best;
  }
  const linePromo = (ln) => lineDeal(ln).promo;
  const lineBase  = (ln) => lineDeal(ln).price;
  /* Un prix convenu (pos-maison/ticket-remise.js) est gardé tel quel, jamais au-dessus du prix du moment ; sinon le pourcentage. */
  const lineUnit  = (ln) => (+ln.agreed > 0 ? Math.min(lineBase(ln), +ln.agreed) : shelf(lineBase(ln) * (100 - ln.remise) / 100));
  const lineTotal = (ln) => Math.round(lineUnit(ln) * 100) * ln.qty / 100;
  /* Remise fidélité au niveau du TICKET (distincte de la remise gérante par ligne).
     Attachée au client via clientId : si on détache/change la cliente, elle cesse
     de s'appliquer d'elle-même, sans avoir à la retirer partout à la main. */
  function rewardDiscount(t, base) {
    return loyaltyRewardDiscount(t.reward, t.client, base, (t.reward && t.reward.names ? t.lines.filter((ln) => rewardFits(t.reward, ln.pid, P[ln.pid])) : t.lines).map(lineUnit));
  }
  /* Trois baisses, trois lignes séparées, jamais une seule « remise » fourre-tout :
     la promotion est une décision du magasin, la remise un geste de la gérante,
     la récompense un dû de la cliente. Les confondre au total, c'est rendre le
     rapport de clôture incapable de dire ce que les promotions ont coûté. */
  /* ═══════════════════════ DÉPÔT-VENTE (catégorie B) ═══════════════════════
   * Une partie du rayon appartient à des TIERS : le commerce la vend pour eux.
   * La vente est enregistrée normalement — ticket, journal des ventes, stock,
   * traçabilité — mais l'argent n'est pas une recette : il est DÛ au déposant.
   * On ne retire donc rien du journal, on ATTRIBUE.
   *
   * Deux vérités cohabitent, et il faut les deux :
   *   · le TIROIR encaisse le montant plein — la cliente paie ici, et la
   *     clôture doit tomber juste ;
   *   · sa RECETTE exclut ces lignes — ce n'est pas son chiffre d'affaires.
   * C'est exactement la discipline des avoirs plus bas : ce qui rentre en
   * caisse et ce qui compte comme vente ne sont pas le même nombre.
   *
   * Ce que la caisse ne fait PAS, volontairement : tenir le compte de ce qui
   * est dû à chaque déposant. Le reversement se règle ailleurs, hors caisse ;
   * un solde tenu ici serait un second livre à maintenir, jamais consulté et
   * faux dès le premier virement fait à côté. La caisse marque l'article,
   * enregistre la vente en entier, et sort le montant de la recette. */
  /* ── L'INTERRUPTEUR ──────────────────────────────────────────────────────
   * Le dépôt-vente est une option posée par l'opérateur Kiwi, commerce par
   * commerce (kiwi-admin.html › Modules → « Dépôt-vente »), et ÉTEINTE partout
   * ailleurs. La comparaison est stricte (`=== true`) pour la même raison
   * qu'Order Pro : une clé absente, un backend injoignable, une réponse vide —
   * tout cela doit répondre NON. Éteinte, la notion n'existe pas : pas de
   * repère B, pas de choix A/B, et un article resté marqué compte comme
   * n'importe quel autre. Les ventes DÉJÀ encaissées gardent, elles, les
   * montants figés sur leur ticket : allumer ou éteindre l'option ne réécrit
   * jamais le passé. */
  function depotOn() {
    try {
      return !!(window.KiwiConfig && window.KiwiConfig.features
        && window.KiwiConfig.features.depotvente === true);
    } catch (_) { return false; }
  }
  const isConsigned = (ln) => { const p = P[ln.pid]; return depotOn() && !!p && p.ownership === 'consignment'; };
  const isConsignedProduct = (p) => depotOn() && !!p && p.ownership === 'consignment';
  const consignedOf = (lines) => (lines || []).reduce((s, ln) => s + (isConsigned(ln) ? Math.round(lineTotal(ln) * 100) : 0), 0) / 100;
  const lineShelf = (ln) => shelf(ln.customPrice != null ? ln.customPrice : (P[ln.pid] ? P[ln.pid].price : 0));   // le prix du rayon, avant toute baisse
  function ticketTotals(t) {
    /* Tout en centimes entiers, puis redivisé : 249,90 + 0,10 fait 250, pas 249,99999. */
    const c = (v) => Math.round(v * 100);
    const sub = t.lines.reduce((s, ln) => s + c(lineShelf(ln)) * ln.qty, 0) / 100;
    const afterPromo = t.lines.reduce((s, ln) => s + c(lineBase(ln)) * ln.qty, 0) / 100;
    const afterLines = t.lines.reduce((s, ln) => s + c(lineTotal(ln)), 0) / 100;
    const reward = c(rewardDiscount(t, afterLines)) / 100;
    const total = Math.max(0, c(afterLines) - c(reward)) / 100;
    /* `consigned` ≤ `total` : la remise fidélité s'applique au ticket entier,
       donc on borne pour qu'un ticket très remisé ne doive jamais au déposant
       plus que ce que la cliente a réellement payé. */
    const consigned = Math.min(total, consignedOf(t.lines));
    const d = (x, y) => (c(x) - c(y)) / 100;
    return { sub, promo: d(sub, afterPromo), remise: d(afterPromo, afterLines), reward, total, consigned, own: d(total, consigned) };
  }
  /* Le nom à écrire sur le reçu. Une seule promotion en jeu → son nom ; deux ou
     plus → le mot générique, parce qu'en nommer une seule laisserait croire que
     l'autre n'a pas été appliquée. */
  function promoLabelForTicket(t) {
    const names = [];
    t.lines.forEach((ln) => {
      const pr = linePromo(ln);
      if (pr && pr.name && names.indexOf(pr.name) < 0) names.push(pr.name);
    });
    return names.length === 1 ? names[0] : '';
  }
  const ticketCount = (t) => t.lines.reduce((s, ln) => s + ln.qty, 0);
  /* Sur salesToday(), jamais sur SALES : le journal garde une semaine pour les
     retours (voir RETAIN_DAYS), et sommer tout afficherait la recette de sept
     jours sous le mot « aujourd'hui ». */
  /* La recette du jour EXCLUT le dépôt-vente : ces montants sont dans le
     tiroir mais ils appartiennent aux déposants. Les ventes d'avant cette
     fonctionnalité n'ont pas de champ `own` — elles retombent sur `total`,
     ce qui est correct : à l'époque tout le rayon lui appartenait.
     Et l'argent QUI RENTRE, comme le serveur et le tableau de bord
     (originalSalePayload().amount) : la part réglée en avoir consomme une
     dette née d'une vente déjà comptée, et une livraison est une créance que
     le serveur enregistre à 0 (« Livraisons · à recevoir » au Z). Les compter
     ici gonflait l'en-tête « X MAD aujourd'hui ». Une vente relue du serveur
     porte déjà ce qu'il a encaissé. */
  const notCashedOf = (x) => (Array.isArray(x.parts) ? x.parts : [])
    .reduce((s, p) => s + (p && (p.m === 'avoir' || p.m === 'livraison') ? (+p.amount || 0) : 0), 0);
  const cashedOf = (x) => (x.remote && x.receivedAmount != null)
    ? Math.max(0, Number(x.receivedAmount) || 0)
    : Math.max(0, (x.own != null ? +x.own : (+x.total || 0)) - notCashedOf(x));
  const caToday = () => salesToday().reduce((s, x) => s + cashedOf(x), 0);
  function queueIfOffline(label) {
    if (!state.offline) return false;
    try {
      const q = window.KiwiLive && window.KiwiLive.queueStatus && window.KiwiLive.queueStatus();
      if (q) {
        state.queued = +q.pending || 0;
        state.syncStorageError = !!q.storageError;
        state.syncBlocked = state.syncStorageError || (+q.blocked || 0) > 0;
      }
    } catch (_) {}
    renderNet();
    toast(`${label}, enregistré sur cette caisse${state.queued ? ` (${state.queued} vente${state.queued > 1 ? 's' : ''} à synchroniser)` : ''}`);
    return true;
  }

  /* ═══════════════════════ MOUNT ═══════════════════════ */
  let root = null;

  /* Plein écran (mode kiosque) — la caisse resto l'a via le bandeau partagé du
     shell ; la boutique dessine son PROPRE rail, ce bandeau n'y apparaît pas,
     d'où l'absence du bouton signalée en boutique. On repose donc le même geste
     dans le rail boutique. Deux icônes (agrandir / réduire) dont on bascule
     `hidden` — aucun re-rendu lucide nécessaire. L'écouteur `fullscreenchange`
     n'est attaché qu'UNE fois (le rail est reconstruit à chaque montage). */
  function fsIsOn() { return !!(document.fullscreenElement || document.webkitFullscreenElement); }
  function fsToggle() {
    try {
      const r = fsIsOn()
        ? (document.exitFullscreen || document.webkitExitFullscreen || function () {}).call(document)
        : (function () { const el = document.documentElement; return (el.requestFullscreen || el.webkitRequestFullscreen || function () {}).call(el); })();
      if (r && r.catch) r.catch(function () {});   // certains contextes (iframe sandbox) rejettent — on ignore
    } catch (_) {}
  }
  function paintFs() {
    const b = root && $('#mz-fs', root); if (!b) return;
    const on = fsIsOn();
    const en = b.querySelector('[data-fs="enter"]'), ex = b.querySelector('[data-fs="exit"]');
    // `hidden` ne suffit pas ici : un reset `svg { display:block }` bat la règle
    // UA `[hidden]{display:none}` — on force donc le display en inline (spécificité max).
    if (en) en.style.display = on ? 'none' : '';
    if (ex) ex.style.display = on ? '' : 'none';
    const lb = b.querySelector('span'); if (lb) lb.textContent = on ? 'Quitter le plein écran' : 'Plein écran';
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    b.title = on ? 'Quitter le plein écran' : 'Plein écran';
  }
  function setupFullscreenBtn() {
    const b = $('#mz-fs', root); if (!b) return;
    b.addEventListener('click', fsToggle);
    paintFs();
    if (!setupFullscreenBtn._subbed) {
      setupFullscreenBtn._subbed = true;
      document.addEventListener('fullscreenchange', paintFs);
      document.addEventListener('webkitfullscreenchange', paintFs);
    }
  }

  function mount(rootEl) {
    root = rootEl;
    ensureStockJournal();
    syncTillStaff();
    /* On constitue la réserve de numéros DÈS l'ouverture, pendant que le réseau
       est là : c'est ce qui rend la vente hors ligne possible plus tard. */
    try { topUpTicketLease(); } catch (_) {}
    try {
      if (!IS_DEMO && window.addEventListener) window.addEventListener('online', () => { try { topUpTicketLease(); } catch (_) {} });
    } catch (_) {}
    /* A PAIRED caisse shows the real store's name/city (from onboarding); the
       unpaired demo (PIN 0002) keeps the Maison Mansour identity. */
    const _pv = (function () { try { return window.KiwiPlatform?.pairedVenue?.() || JSON.parse(localStorage.getItem('kiwiPairedVenue') || 'null'); } catch (_) { return null; } })();
    const _esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const _vName = (_pv && _pv.name) ? _esc(_pv.name) : 'Vogue Home';
    const _vSub = (_pv && _pv.location) ? _esc(_pv.location) : (_pv ? '' : 'Tanger · Centre');
    root.innerHTML = `
      <aside class="mz-rail">
        <div class="mz-brand"><img class="kiwi-pos-logo" src="assets/kiwi-newlogo-inverse.svg" alt="Kiwi"></div>
        <div class="mz-venue">
          <div class="mz-venue-name">${_vName}</div>
          <div class="mz-venue-sub">${_vSub}${_vSub ? '<br>' : ''}Le même Kiwi, <b>un seul compte</b>.</div>
        </div>
        <nav class="mz-nav" id="mz-nav">
          <button class="mz-nav-it on" data-mz-view="vente"><i data-lucide="shopping-bag"></i><span>Vente</span><b class="mz-nav-badge" id="mz-badge-vente"></b></button>
          <button class="mz-nav-it" data-mz-view="mouvements"><i data-lucide="history"></i><span>Mouvements de stock</span></button>
          <button class="mz-nav-it" data-mz-view="casse"><i data-lucide="shield-alert"></i><span>Déclarer Casse</span></button>
          <button class="mz-nav-it" data-mz-view="inventaire"><i data-lucide="package"></i><span>Inventaire</span><b class="mz-nav-badge" id="mz-badge-inv"></b></button>
          <button class="mz-nav-it" data-mz-view="fournisseurs"><i data-lucide="truck"></i><span>Fournisseurs</span></button>
          <button class="mz-nav-it" data-mz-view="echanges"><i data-lucide="arrow-left-right"></i><span>Échanges &amp; avoirs</span><b class="mz-nav-badge" id="mz-badge-ret"></b></button>
          <button class="mz-nav-it" data-mz-view="vendus"><i data-lucide="chart-no-axes-column-increasing"></i><span>Vendus</span></button>
          <button class="mz-nav-it" data-mz-view="clientes"><i data-lucide="users"></i><span>Clients</span><b class="mz-nav-badge" id="mz-badge-cl"></b></button>
          <button class="mz-nav-it" data-mz-view="acomptes"><i data-icon="payments"></i><span>Acomptes</span></button><button class="mz-nav-it" data-mz-view="livraisons"><i data-icon="local_shipping"></i><span>Livraisons</span></button><button class="mz-nav-it" data-mz-view="whatsapp"><i data-icon="chat"></i><span>WhatsApp</span></button>
        </nav>
        <div class="mz-rail-foot">
          <button class="mz-lock" data-action="printer-connect" title="Configurer les imprimantes"><i data-lucide="printer"></i><span>Imprimantes</span></button>
          <button class="mz-net" id="mz-net" title="${IS_DEMO ? 'Simuler une coupure réseau' : 'État de la synchronisation'}">
            <i class="mz-net-dot"></i><span class="mz-net-label">En ligne</span>
          </button>
          <button class="mz-lock" id="mz-fs" title="Plein écran" aria-label="Basculer le plein écran" aria-pressed="false"><svg data-fs="enter" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/></svg><svg data-fs="exit" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="display:none"><path d="M8 3v3a2 2 0 0 1-2 2H3"/><path d="M21 8h-3a2 2 0 0 1-2-2V3"/><path d="M3 16h3a2 2 0 0 1 2 2v3"/><path d="M16 21v-3a2 2 0 0 1 2-2h3"/></svg><span>Plein écran</span></button>
          <button class="mz-lock" id="mz-open-drawer"><i data-icon="point_of_sale"></i><span>Ouvrir le tiroir</span></button>
          <button class="mz-lock" id="mz-cancel-sale"><i data-icon="block"></i><span>Annuler une vente</span></button>${IS_DEMO ? '' : '<button class="mz-lock" id="mz-cash-move"><i data-icon="swap_horiz"></i><span>Mouvement de caisse</span></button>'}${IS_DEMO ? '' : '<button class="mz-lock" id="mz-close-day"><i data-lucide="power"></i><span>Fin de service</span></button>'}
          <button class="mz-lock" id="mz-lock"><i data-lucide="lock"></i><span>Verrouiller</span></button>
        </div>
      </aside>
      <main class="mz-main">
        <div class="mz-offline-note" id="mz-offline-note" hidden>
          Hors-ligne, les ventes sont enregistrées sur la tablette et synchronisées au retour du réseau.
          <b id="mz-queue-count"></b>
        </div>
        <section class="mz-view is-on" data-mz-panel="vente">
          <div class="mz-sell">
            <header class="mz-head">
              <div><h1>Vente</h1><div class="mz-head-sub" id="mz-today"></div></div>
              <div class="mz-head-hint">Scannez un code-barres, ou touchez un article</div>
            </header>
            <div id="mz-exch-slot"></div>
            <div class="mz-sell-scan">
              <i data-lucide="scan-line"></i>
              <input id="mz-sell-ean" placeholder="Scannez un code-barres pour l'ajouter au ticket…" autocomplete="off" />
              <span class="mz-sell-scan-tag">Entrée</span>
              ${pvReal() && camSupported()
                ? `<button class="mz-sell-cam" id="mz-sell-cam" title="Scanner avec la caméra" aria-label="Scanner avec la caméra"><i data-lucide="camera"></i></button>`
                : ''}
            </div>
            <div class="mz-cats" id="mz-cats"></div>
            <div class="mz-grid-scroll" id="mz-gridwrap"></div>
          </div>
          <aside class="mz-ticket" id="mz-ticket"></aside>
        </section>
        <section class="mz-view" data-mz-panel="mouvements"></section>
        <section class="mz-view" data-mz-panel="casse"></section>
        <section class="mz-view" data-mz-panel="inventaire"></section>
        <section class="mz-view" data-mz-panel="fournisseurs"></section>
        <section class="mz-view" data-mz-panel="echanges"></section>
        <section class="mz-view" data-mz-panel="vendus"></section>
        <section class="mz-view" data-mz-panel="clientes"></section>
        <section class="mz-view" data-mz-panel="acomptes"></section><section class="mz-view" data-mz-panel="livraisons"></section><section class="mz-view" data-mz-panel="whatsapp"></section>
      </main>
      <div class="modal-veil" id="mz-sheet-veil"><div class="modal mz-sheet mz-rel" id="mz-sheetm"></div></div>
      <div class="modal-veil" id="mz-approve-veil"><div class="modal mz-approve mz-rel" id="mz-approvem"></div></div>
      <div class="modal-veil" id="mz-client-veil"><div class="modal mz-client mz-rel" id="mz-clientm"></div></div>
      <div class="modal-veil" id="mz-fiche-veil"><div class="modal mz-fiche mz-rel" id="mz-fichem"></div></div>
      <div class="modal-veil" id="mz-exch-veil"><div class="modal mz-exch mz-rel" id="mz-exchm"></div></div>
      <div class="modal-veil" id="mz-pay-veil"><div class="modal mz-pay mz-rel" id="mz-paym"></div></div>
      <div class="modal-veil" id="mz-inv-veil"><div class="modal mz-invm mz-rel" id="mz-invmm"></div></div>
      <div class="modal-veil" id="mz-avoir-veil"><div class="modal mz-avoirm mz-rel" id="mz-avoirmm"></div></div>
      <div class="modal-veil" id="mz-delivery-veil"><div class="modal mz-delivery-modal mz-rel" id="mz-deliverym"></div></div>`;

    $('#mz-nav', root).addEventListener('click', (e) => {
      const b = e.target.closest('[data-mz-view]');
      if (b) switchView(b.dataset.mzView);
    });
    webOrdersWatch(root, merchantSlug, IS_DEMO, toast);   /* le compteur des commandes en ligne sur « Livraisons » */
    $('#mz-lock', root).addEventListener('click', () => {
      /* La feuille de clôture vit au niveau du body (au-dessus du root) : la
         laisser ouverte pendant le verrouillage la poserait sur l'écran PIN. */
      if (bqCloVeil) bqCloVeil.classList.remove('is-open');
      window.KiwiPosDispatch.lock();
    });
    const closeDay = $('#mz-close-day', root);
    if (closeDay) closeDay.addEventListener('click', bqOpenCloture); const drawerB = $('#mz-open-drawer', root); if (drawerB) drawerB.addEventListener('click', () => mzOpenDrawerNoSale({ real: pvReal, record: (m) => bqCashEvent('movement', m), toast })); const cancelSaleB = $('#mz-cancel-sale', root); if (cancelSaleB) cancelSaleB.addEventListener('click', () => switchView('echanges')); const cashMove = $('#mz-cash-move', root); if (cashMove) cashMove.addEventListener('click', () => { if (bqShift) mzCashMoveFor({ shift: () => bqShift, save: bqShiftPersist, cashToday: () => bqDayTotals('store').cashHere + zDrawerCash(salesToday()), real: pvReal, emit: bqCashEvent, name: () => (STAFF.caissiere && STAFF.caissiere.name) || '', fmt: fmtMAD, toast }); });
    if (window.KiwiShiftNudge) window.KiwiShiftNudge.check({ host: root, scope: 'maison@' + merchantSlug(),
      openedAt: () => bqShift && bqShift.openedAt, open: bqOpenCloture, isBusy: () => state.checkoutBusy });
    $('#mz-net', root).addEventListener('click', toggleOffline);
    if (!mount._netBound) {
      mount._netBound = true;
      const refresh = () => syncNetworkState();
      window.addEventListener('online', () => { refresh(); try { bqReplayHeld(); } catch (_) {} });
      window.addEventListener('offline', refresh);
      window.addEventListener('kiwi:sale-queue', (e) => syncNetworkState(e && e.detail));
      window.addEventListener('storage', (e) => {
        if (!e || e.key === 'kiwiSaleQueue') syncNetworkState();
        if (e && e.key === TICKET_LEASE_KEY) ticketLease = null;
      });
    }
    syncNetworkState();
    setupFullscreenBtn();
    $$('.modal-veil', root).forEach((v) => {
      v.addEventListener('click', (e) => { if (e.target === v) closeVeil(v); });
    });

    /* Vente — scan-to-sell bar : a code scanned or typed here drops the article
       straight onto the ticket, supermarket-style. Commit on Enter only (the USB
       douchette ends every scan with Enter) so a scan is never counted twice. */
    const sellEan = $('#mz-sell-ean', root);
    if (sellEan) sellEan.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      const v = sellEan.value.trim();
      sellEan.value = '';
      if (v) commitEan(v);
    });
    wireSellSearch($('.mz-sell-scan', root), sellEan);   // peau 2027 : la liste qui répond au 1er chiffre
    /* Même barre, sans douchette : la caméra dépose l'article sur le ticket. */
    const sellCam = $('#mz-sell-cam', root);
    if (sellCam) sellCam.onclick = () => openCamScan(commitEan);

    /* live catalogue → the sale grid, the sheet and the douchette track the DB.
       A PAIRED caisse (assets/caisse-pairing.js sets __kiwiPairedBoutiqueVenue)
       uses the real store's own catalogue — the same per-venue key the dashboard
       writes — so a real boutique shows its real stock. Unpaired demo (PIN 0002)
       stays Maison Mansour. When either side edits the inventory, rebuild. */
    if (window.KiwiBoutiqueCatalog) {
      /* A real/paired store keys its OWN catalogue (venueId, else the merchant slug —
         the identity spine) and NEVER falls back to the Maison Mansour demo, even when
         the pairing record carries no venueId (a non-custom merchant). Only the unpaired
         local demo (PIN 0002) stays on Maison Mansour. */
      var _bqPv = pvPaired();
      _bqKey = (pvReal() && _bqPv && _bqPv.merchant)          /* real → merchant slug — SAME key the dashboard uses (pages-pro.js _bqxVenue) */
        || window.__kiwiPairedBoutiqueVenue
        || (_bqPv && (_bqPv.venueId || _bqPv.merchant))
        || (pvReal() ? realFallbackKey() : 'vogueHome');
      adoptLegacySharedCatalogue(_bqKey);
      window.KiwiBoutiqueCatalog.use(_bqKey);
      /* Les promotions suivent EXACTEMENT la même clé que le catalogue : ce sont
         les prix de ce magasin-là. Une promotion rangée sous une autre clé que
         les articles qu'elle vise remiserait le catalogue du voisin — et,
         au retour d'une démo, brader la vraie boutique. */
      if (window.KiwiPromos) {
        window.KiwiPromos.use(_bqKey);
        /* Remontée serveur : le patron pose la promotion depuis le bureau, le
           comptoir doit la voir sans qu'on aille toucher la tablette. Le slug
           est celui du commerce, pas la clé locale (voir localKey dans
           promos.js) — deux surfaces du même magasin rangent leur copie sous
           des noms différents mais parlent au même document. */
        try {
          if (pvReal() && window.KiwiCloudDoc) {
            window.KiwiPromos.cloud(() => window.KiwiCloudDoc.slugFor(_bqKey));
          }
        } catch (_) {}
        if (!mount._promoSubbed) {
          mount._promoSubbed = true;
          window.KiwiPromos.subscribe(() => {
            /* Une promotion qui change repeint les PRIX : la grille, le rayon
               courant, le badge du rail. Le ticket en cours, lui, garde ses prix
               figés — voir linePromo. */
            if (!root || intake.open) return;
            /* renderCats() aussi : le filtre « En promo » n'existe que s'il a
               quelque chose à montrer, donc il apparaît et disparaît AVEC les
               promotions. Le laisser hors du repeint, c'était un onglet qui ne
               s'affichait qu'au prochain changement de rayon. */
            repaintCalm($(`[data-mz-panel="${state.view}"]`, root), () => { renderCats(); renderView(state.view); renderBadges(); icons(); });
          });
        }
      }
    }
    rebuildCatalog();
    injectInvCss();
    /* Langue choisie en pleine page : ce qui s'écrit déjà traduit (tr) se redit, comme sur la caisse du restaurant. */
    { const lang = globalThis.window?.KiwiCaisseLang; if (!mount._langBound && lang?.subscribe) { mount._langBound = true; lang.subscribe(() => { if (!root || intake.open) return; renderAll(); if (state.view !== 'vente') renderView(state.view); icons(); }); } }
    if (window.KiwiBoutiqueCatalog && !mount._subbed) {
      mount._subbed = true;
      settleCatalog = mzSettle(() => refreshAfterCatalog(), window);
      window.KiwiBoutiqueCatalog.subscribe(() => {
        /* Pendant une reprise de stock, la projection de vente (RAYONS / P /
         * BY_EAN) n'est lue par personne : la grille est cachée, et les écrans de
         * saisie interrogent la base directement. La reconstruire à chaque
         * enregistrement — plusieurs fois par article scanné — ne servait qu'à
         * ralentir l'import. On la rebâtit une seule fois, à la fermeture
         * (voir intakeClose), donc la caisse retrouve un catalogue à jour avant
         * la première vente. */
        if (intake.open) return;
        rebuildCatalog();
        if (root) { pruneTicket(); settleCatalog(); }   // un redessin par image, jamais sous le doigt (catalog-settle.js)
      });
    }
    /* Même avertissement que la caisse boutique (assets/pos-boutique.js) : le
       stock n'a pas pris sur cette tablette, la vente continue, la baisse part
       au serveur. Un seul écouteur pour la page, quelle que soit la caisse. */
    if (window.KiwiBoutiqueCatalog && !window.__kiwiCatalogSaveWarn) {
      window.__kiwiCatalogSaveWarn = true;
      let lastWarn = 0;
      window.addEventListener('kiwi:local-save', (e) => {
        const d = (e && e.detail) || {};
        if (d.store !== 'catalog') return;
        if (d.durable) {
          if (lastWarn) { lastWarn = 0; toast('Stock de nouveau enregistré sur cette caisse', 3200, 'success'); }
          return;
        }
        const now = Date.now();
        if (lastWarn && now - lastWarn < 30000) return;
        lastWarn = now;
        toast('Stock non enregistré sur cette caisse', 9000, 'warn',
          'La vente continue et le stock part au serveur dès que le réseau le permet. Libérez du stockage avant de recharger la page.');
      });
      window.addEventListener('kiwi:catalog-conflict', (e) => { if (e.detail && e.detail.store === 'catalog') { e.preventDefault(); toast(e.detail.message, 9000, e.detail.kind); e.detail.sync(); } });
    }
    installWedgeScanner();

    /* Les ventes sorties des livres par la console opérateur. On écoute la
       liste, et on la redemande au montage : la caisse peut avoir été rouverte
       longtemps après le retrait, auquel cas l'annonce est passée sans nous mais
       l'état, lui, est toujours là (assets/live-link.js · voidedRefs). */
    if (!mount._voidsBound) {
      mount._voidsBound = true;
      document.addEventListener('kiwi-sales-voided', (e) => {
        try { if (reconcileVoids((e && e.detail && e.detail.refs) || [], !!(e && e.detail && e.detail.source === 'live-link')) && !IS_DEMO) void refreshRemoteAvoirs(); } catch (_) {}   // une vente payée en avoir le recrédite
      });
    }
    try {
      if (window.KiwiLive && window.KiwiLive.voidedRefs) reconcileVoids(window.KiwiLive.voidedRefs());
    } catch (_) {}

    /* Pitch demo only: a mid-day sale already in progress. A REAL store starts with
       a truly empty ticket and NO client (attached on demand via « Chercher »). */
    freshTicket();
    if (IS_DEMO) seedDemoTicket();

    renderAll();
    syncReturnSales();
    ensureReturnCloud();
    /* Une vente retenue (voir bqHoldPost) repart dès que le commerce est
       résolu, puis à chaque minute tant qu'il en reste. */
    if (!IS_DEMO && !mount._heldTimer) {
      setTimeout(() => { try { bqReplayHeld(); } catch (_) {} }, 4000);
      mount._heldTimer = setInterval(() => {
        try { if (SALES.some((s) => s && s.pendingPost)) bqReplayHeld(); } catch (_) {}
      }, 60000);
    }

    /* Une vraie boutique ouvre son poste comme la caisse restaurant : fond
       d'ouverture d'abord, la vente ensuite. La démo entre directement. */
    mzKitRail(root, $, icons, mzKitReady(), (STAFF.caissiere && STAFF.caissiere.name) || '', () => STAFF.caissiere, renderTicket);   // peau 2027 : le rail de la boutique
    bqMaybeOpenScreen();
  }

  /* Pick the first two in-stock articles from the live catalogue for the
     mid-day demo ticket (ids are the DB's, not the old hard-coded literals). */
  function seedDemoTicket() {
    const picks = [];
    for (const r of RAYONS) {
      for (const it of r.items) {
        const size = firstFree(it);
        if (size) { picks.push({ pid: it.id, size, color: it.colors[0], qty: 1, remise: 0 }); }
        if (picks.length >= 2) break;
      }
      if (picks.length >= 2) break;
    }
    state.ticket.lines = picks;
    picks.forEach((ln) => holdStock(ln.pid, ln.size, ln.qty, ln.isPiece));
  }
  /* Drop ticket lines whose product vanished from the catalogue. */
  function pruneTicket() {
    const gone = state.ticket ? state.ticket.lines.filter((ln) => !P[ln.pid]) : [], tr = (s) => (globalThis.window?.KiwiCaisseLang || { tr: (x) => x }).tr(s); if (!gone.length) return;
    state.ticket.lines = state.ticket.lines.filter((ln) => P[ln.pid]); sayGone(gone.map((ln) => (WAS[ln.pid] || {}).name || tr('Article')), toast, tr);
  }
  let settleCatalog = () => refreshAfterCatalog();
  function refreshAfterCatalog() {
    if (!root) return;
    /* Pendant une reprise de stock, la liste d'inventaire est CACHÉE derrière le
     * formulaire : la redessiner à chaque enregistrement ne montre rien à
     * personne et coûte cher. invRow() et stats() relisent tous les variants pour
     * chaque produit — du O(produits × variants) — donc sur un import de plusieurs
     * milliers d'articles la caisse ralentissait scan après scan, exactement là où
     * elle doit rester vive. On redessine une fois, à la fermeture. */
    if (intake.open) return;
    repaintCalm($(`[data-mz-panel="${state.view}"]`, root), () => { renderCats(); renderView(state.view); renderBadges(); icons(); });
  }

  function onShow() {
    if (!root) return;
    syncTillStaff();                      // a new shift may have unlocked the till
    bqMaybeOpenScreen();                  // re-unlock without a poste open → fond d'ouverture
    const today = $('#mz-today', root);
    if (today) today.textContent = headSubVente();
    renderBadges();
    repaintCalm($(`[data-mz-panel="${state.view}"]`, root), () => { renderView(state.view); icons(); });
  }

  function openVeil(id) { const v = $(id, root); v.classList.add('is-open'); return v; }
  function closeVeil(v) { (typeof v === 'string' ? $(v, root) : v).classList.remove('is-open'); }

  /* ═══════════════════════ NAV / SHELL ═══════════════════════ */
  function switchView(view) {
    state.view = view;
    $$('.mz-nav-it', root).forEach((b) => b.classList.toggle('on', b.dataset.mzView === view));
    $$('.mz-view', root).forEach((p) => p.classList.toggle('is-on', p.dataset.mzPanel === view));
    renderView(view, { top: true });   /* ouvrir une page la montre depuis le haut */
    icons();
    mzKitRailPaint();   // la lentille du rail du kit suit la destination
    /* Le registre local s'affiche tout de suite, puis se rapproche du serveur.
       Une synchronisation lente ne doit jamais bloquer l'ouverture du rayon. */
    if (view === 'mouvements' && !state.movementSyncing && window.KiwiInventory?.sync) {
      state.movementSyncing = true;
      Promise.resolve(window.KiwiInventory.sync()).catch(() => null).then(() => {
        state.movementSyncing = false;
        if (state.view === 'mouvements') { renderMovements(); icons(); }
      });
    }
  }
  function renderView(view, opts) {
    if (view === 'vente') { renderCats(); renderTicket(); renderGrid(); renderExchNote(); }
    if (view === 'mouvements') renderMovements();
    if (view === 'casse') renderCasse();
    if (view === 'inventaire') renderInventaire();
    if (view === 'fournisseurs') renderSuppliers();
    if (view === 'echanges') { renderEchanges(opts); void freshSales(); }
    if (view === 'vendus') {
      const panel = $('[data-mz-panel="vendus"]', root);
      if (window.KiwiSoldInsights) window.KiwiSoldInsights.renderTill(panel);
      else panel.innerHTML = '<div class="mz-empty" style="margin:40px;">Analyse des ventes indisponible.</div>';
    }
    if (view === 'clientes') renderClientes();
    if (view === 'acomptes') renderAcomptes(); if (view === 'whatsapp') { openOne(state.waOne && state.waOne.client, state.waOne && state.waOne.back); state.waOne = null; } if (view === 'whatsapp') relancesView($('[data-mz-panel="whatsapp"]', root), { esc, icons, toast, slug: merchantSlug, demo: IS_DEMO, avoirs: activeAvoirs, clients: () => (useKiwiCl() ? window.KiwiClients.list() : CLIENTES), shop: () => (pvPaired() || {}).name || (($('.mz-venue-name', root) || {}).textContent || '').trim() }); if (view === 'livraisons') mzLivraisons($('[data-mz-panel="livraisons"]', root), { esc, icons, toast, fmtMAD, persistStock: (pid, size, color, delta, ref, why) => persistStock(pid, size, color, delta, { ref, why }), slug: merchantSlug, demo: IS_DEMO, collected: courierPaid });
  }
  function renderBadges() {
    const items = state.ticket ? ticketCount(state.ticket) : 0;
    const avs = activeAvoirs().length;
    const set = (id, n) => {
      const el = $(id, root);
      if (!el) return;
      el.textContent = n || '';
      el.style.display = n ? '' : 'none';
    };
    set('#mz-badge-vente', items);
    set('#mz-badge-ret', avs);
    set('#mz-badge-cl', (window.KiwiClients && KiwiClients.count && KiwiClients.count()) || CLIENTES.length);
    const invBadge = $('#mz-badge-inv', root);
    if (invBadge) { const st = window.KiwiBoutiqueCatalog ? window.KiwiBoutiqueCatalog.stats() : null; const n = st ? st.ruptures + st.low : 0; invBadge.textContent = n || ''; invBadge.style.display = n ? '' : 'none'; }
    mzKitRailPaint();   // le rail du kit lit ses compteurs sur ces pastilles
  }
  function headSubVente() {
    // Le compte de ventes suit la même règle que la recette : la journée, pas la
    // semaine conservée pour les retours.
    const n = salesToday().length;
    return `${fmtDT(new Date())} · ${n} vente${n > 1 ? 's' : ''} · ${fmtMAD(caToday())} aujourd'hui`;
  }
  function renderAll() {
    $('#mz-today', root).textContent = headSubVente();
    renderCats();
    renderGrid();
    renderTicket();
    renderExchNote();
    renderBadges();
    renderNet();
    icons();
  }
  /* merchant-config.js est en `defer` et interroge /api/config : la réponse
     arrive APRÈS le premier rendu. Si l'option s'allume à ce moment-là, la
     caisse redessine — sinon les repères B n'apparaîtraient qu'au prochain
     changement d'écran. */
  let _depotWas = depotOn();
  document.addEventListener('kiwi-config', () => {
    const now = depotOn();
    if (now === _depotWas) return;
    _depotWas = now;
    try { renderAll(); } catch (_) {}
  });

  function refreshOps() {
    renderBadges();
    renderView(state.view);
    icons();
  }

  async function issueAvoir(amount, cliente, motif, fromSaleId, context) {
    if (!cliente) {
      const picked = await askAvoirHolder(openClientModal, amount);   // cliente de passage : lui ouvrir une fiche ? (retail-avance.js)
      if (picked === undefined) { const error = new Error('holder-cancelled'); error.code = 'holder-cancelled'; throw error; }
      cliente = picked;
    }
    if (!IS_DEMO) {
      if (context && context.originalSale) fromSaleId = await ensureOriginalSale(context.originalSale);
      const requestId = (context && context.requestId) || creditIntent('credit-issue');
      const approval = await avoirApproval(amount, requestId, fromSaleId);
      const data = await creditRequest({
        action: 'issue', id: requestId, originalSaleId: fromSaleId, approval,
        originalRef: context && context.originalRef, amountCents: Math.round(amount * 100),
        customerId: cliente && cliente.id, customerName: cliente && cliente.name,
        reason: motif, ...avoirExpiryBody(),   /* Reçu · Validité des bons, au tableau de bord ; vide = sans limite */
        resellable: !context || context.resellable !== false,
        lines: context && context.lines,
      });
      const av = creditFromServer(data.credit);
      const old = AVOIRS.findIndex((item) => item.code === av.code);
      if (old >= 0) AVOIRS.splice(old, 1, av); else AVOIRS.unshift(av);
      persistAvoirs(); renderBadges();
      toast(`${av.code} émis, ${fmtMAD(amount)}`);
      return av;
    }
    const av = {
      code: `AV-${avSeq++}`,
      amount, balance: amount,
      holderId: cliente ? cliente.id : null,
      holderName: cliente ? cliente.name : 'Porteur du bon',
      motif, at: new Date(),
      until: localAvoirUntil(),
      from: fromSaleId || null,
    };
    AVOIRS.unshift(av);
    persistAvoirs();                          // un bon émis doit survivre au rechargement de la caisse
    queueIfOffline(`Avoir ${av.code}`);
    toast(`${av.code} émis, ${fmtMAD(amount)}, pièces remises en stock`);
    renderBadges();
    return av;
  }

  function checkout() {
    const t = state.ticket;
    if (!t.lines.length) return;
    if (state.syncStorageError || state.ticketStorageError) {
      toast('Vente suspendue', 'La tablette ne peut plus sécuriser la file hors-ligne. Contactez le support avant de continuer.');
      return;
    }
    if (!IS_DEMO && t.period !== ticketPeriod()) {
      t.num = '';
      t.period = ticketPeriod();
    }
    if (!t.num) {
      assignTicketNumber(t).then(() => { if (state.ticket === t) checkout(); })
        .catch(() => toast('Numéro de ticket indisponible', state.ticketStorageError
          ? 'Le stockage sécurisé de cette tablette est indisponible. Contactez le support.'
          : 'Reconnectez cette caisse pour réserver sa prochaine série.'));
      return;
    }
    const tot = ticketTotals(t);
    if (dropEmptyReward(t, tot.reward, (rw) => { t.reward = rw; }, toast)) { renderTicket(); icons(); return; }
    const total = tot.total;
    const c = ticketClient();
    const RS = window.KiwiRepeatSale, repeatSig = RS ? RS.signature(t.lines.map(ln => Object.assign({}, ln, { unit: lineUnit(ln) })), total) : '';
    const beginPay = () => openPay({
      amount: total, syncId: t.syncId || (t.syncId = newSaleId()),   // l'id de la vente existe AVANT l'avoir consommé : le registre sait quel ticket l'a pris
      customerId: c ? c.id : null,
      allowAccount: !!window.KiwiRetailBalances && !(tot.consigned > 0),
      beforePaid: () => window.KiwiLoyaltyReserve.create({ isDemo: IS_DEMO, ticket: t, client: c, render: renderTicket, close: () => { state.checkoutBusy = false; closeVeil('#mz-pay-veil'); } }).confirm(),
      title: 'Encaissement', gift: giftTicket({ esc, toast, prefix: 'mz', trade: 'maison' }),
      subtitle: `${t.num} · ${c ? c.name : 'Cliente de passage'}`,
      ref: t.num,
      lines: t.lines.map((ln) => ({
        qty: ln.qty,
        name: (P[ln.pid] ? P[ln.pid].name : 'Article') + (ln.size && ln.size !== 'TU' ? ' ' + ln.size : '') + (ln.isPiece ? ' (À la pièce)' : ''),
        amount: lineUnit(ln) * ln.qty, full: Math.round(lineShelf(ln) * 100) * ln.qty / 100,
        ref: ln.pid,
        barcode: (P[ln.pid] && P[ln.pid].barcode) || '',
        marque: ln.marque || (P[ln.pid] && P[ln.pid].marque) || '',
        motif: ln.motif || (P[ln.pid] && P[ln.pid].motif) || '',
        format: ln.format || (P[ln.pid] && P[ln.pid].format) || 'piece',
      })),
      subtotal: t.lines.reduce((s, ln) => {
        const p = P[ln.pid];
        const orig = shelf((ln.customPrice != null) ? ln.customPrice : (p ? p.price : 0));
        return s + orig * ln.qty;
      }, 0),
      promo: tot.promo ? { amount: tot.promo, label: promoLabelForTicket(t) } : null,
      discount: tot.remise + tot.reward,
      customer: c ? { id: c.id, name: c.name, phone: c.phone, points: c.points, loyalty: (t.reward && t.reward.clientId === t.client) ? t.reward.label : '' } : null,
      waName: c ? firstName(c.name) : null, waPhone: c ? c.phone : null,
      onPaid: (parts, paymentContext) => {
        const isAcompte = !!(paymentContext && paymentContext.partial);
        const onAccount = !!(paymentContext && paymentContext.onAccount);
        const receivedNow = isAcompte ? paymentContext.paidNow : total;
        if (isAcompte && (!c || !c.id || !window.KiwiRetailBalances || tot.consigned > 0)) {
          toast(onAccount ? 'Compte client : cliente requise, hors articles en dépôt-vente' : 'Acompte : cliente requise, hors articles en dépôt-vente'); return { error: 'acompte-not-eligible' };
        }
        /* L'avance garde la pièce jusqu'à une date (Reçu · Validité des bons),
           puis se scanne et se remet en stock (Inventaire › Avances expirées). */
        const avanceUntil = isAcompte && !onAccount ? avanceExpiresAt() : 0;
        const held = isAcompte && !onAccount ? heldLines(t.lines.map((ln) => ({ ...ln,
          name: (P[ln.pid] && P[ln.pid].name) || ln.name || 'Article' })), (ln) => ln.barcode || (P[ln.pid] && P[ln.pid].barcode) || '') : [];
        const rewardUsed = !!(t.reward && c && c.id && t.reward.clientId === c.id);
        const sale = {
          id: t.num, syncId: t.syncId || newSaleId(), tenderVersion: 2, at: new Date(), clientId: c ? c.id : null, by: STAFF.caissiere.name, kind: isAcompte ? 'acompte' : 'vente', onAccount: onAccount || undefined, avanceUntil: avanceUntil || undefined,
          /* Référence provisoire émise hors ligne : le journal doit le dire, la
             vente elle-même est complète et synchronisable. */
          offlineRef: isOfflineRef(t.num) || undefined,
          methods: parts.map((x) => x.m).join(' + '),
          parts: parts.map((x) => ({ m: x.m, amount: Math.round((+x.amount || 0) * 100) / 100 })),
          discount: bqMoney(tot.remise + tot.reward),
          remiseAuth: (t.remiseAuth && typeof t.remiseAuth === 'object')
            ? { by: t.remiseAuth.by || '', role: t.remiseAuth.role || '', at: t.remiseAuth.at, pct: t.remiseAuth.pct, amount: bqMoney(tot.remise), ...(t.remiseAuth.mode ? { mode: t.remiseAuth.mode, value: t.remiseAuth.value } : {}) }
            : null,
          promoOff: bqMoney(tot.promo),
          giftWrap: !!t.giftWrap,
          delivery: t.delivery ? Object.assign({}, t.delivery) : null,
          lines: t.lines.map((ln) => ({
            pid: ln.pid, size: ln.size, color: ln.color, qty: ln.qty, remise: ln.remise, agreed: +ln.agreed > 0 ? +ln.agreed : null, promo: linePromo(ln),
            unit: lineUnit(ln), ...(lineShelf(ln) > lineUnit(ln) ? { was: lineShelf(ln) } : {}), returned: false, note: '', format: ln.format, isPiece: ln.isPiece,
            marque: ln.marque, motif: ln.motif, fragile: ln.fragile, registryId: ln.registryId,
            name: (P[ln.pid] && P[ln.pid].name) || ln.name || 'Article',
            category: rayonOf(ln.pid) || '',
            variantId: [ln.pid, ln.size || '', ln.color || ''].join(':'),
            /* Figé à l'encaissement : si l'article cesse d'être en dépôt-vente
               demain, le journal d'hier doit rester vrai. */
            consigned: isConsigned(ln)
          })),
          reward: rewardUsed ? t.reward.label : null,
          total: receivedNow,
          balanceTotal: isAcompte ? total : null,
          balanceDue: isAcompte ? Math.round((total - receivedNow) * 100) / 100 : 0,
          /* `total` = ce que la cliente a payé (et ce que le tiroir contient).
             `consigned` = la part qui appartient aux déposants. `own` = la
             recette réelle du commerce. Les trois sont écrites : rien n'est
             retiré du journal, tout est attribué. */
          consigned: bqMoney(tot.consigned),
          own: isAcompte ? receivedNow : bqMoney(tot.own),
        };
        const balanceId = isAcompte ? 'rb-' + sale.syncId : '';
        if (isAcompte) {
          const savedBalance = window.KiwiRetailBalances.record(merchantSlug(), {
            id: balanceId, customerId: c.id, ticketRef: sale.id,
            totalCents: Math.round(total * 100), kind: onAccount ? 'credit' : 'avance', expiresAt: avanceUntil, lines: held,
            receipt: onAccount ? undefined : {
              id: sale.syncId, amountCents: Math.round(receivedNow * 100),
              method: bqPaymentMethod(parts), ts: +sale.at,
            },
          });
          if (!savedBalance) { toast('Acompte non conservé : stockage local indisponible'); return { error: 'balance-storage-failed' }; }
          bqOutstandingCents = window.KiwiRetailBalances.read(merchantSlug())
            .reduce((sum, row) => sum + window.KiwiRetailBalances.due(row), 0);
        }
        SALES.unshift(sale);
        persistDay();
        bqSaveProvisional(isAcompte);
        if (IS_DEMO) saleSeq++;
        const outLines = () => sale.lines.forEach((ln) => persistStock(ln.pid, ln.size, ln.color, -(ln.units != null ? ln.units : ln.qty), { ref: sale.num || sale.id, why: 'vente' })); const bc = window.KiwiBoutiqueCatalog; if (bc && bc.batch) bc.batch(outLines); else outLines();   // une vente = UNE écriture du catalogue (3 000 articles chez Vogue : chaque ligne réécrivait 2,8 Mo)
        if (typeof updateRegistryContribution === 'function') updateRegistryContribution(sale);
        try {
          if (window.KiwiLive && window.KiwiLive.isOn()) {
            const received = (parts || []).filter((x) => x && x.m !== 'avoir' && x.m !== 'livraison' && x.m !== 'compte' && (+x.amount || 0) > 0);
            const receivedMethods = received.map((x) => x.m);
            const method = bqPaymentMethod(parts);
            const first = t.lines[0];
            const pieces = t.lines.reduce((n, ln) => n + ln.qty, 0);
            const name = (first && P[first.pid]) ? P[first.pid].name : 'Vente';
            const label = t.lines.length > 1 ? (name + ' +' + (pieces - first.qty) + ' art.') : name;
            /* On remonte l'argent QUI RENTRE, pas la valeur du ticket. Un avoir
               n'est pas un encaissement : c'est la consommation d'une dette née
               d'une vente déjà comptée. Remonter le total, c'est compter deux
               fois — un caftan à 1 200 rendu puis réglé avec l'avoir affichait
               2 400 MAD de recette pour 1 200 MAD réellement pris. Réglé
               entièrement en avoir, il ne reste rien à remonter et postSale
               (montant ≤ 0) passe son tour, ce qui est le bon comptage.
               sale.total garde la valeur du ticket : c'est la vente, pas la caisse. */
            let cashIn = received.reduce((s, x) => s + (+x.amount || 0), 0);
            /* Même raisonnement que l'avoir juste au-dessus, pour une autre
               raison : l'argent du dépôt-vente entre bien dans le tiroir, mais
               il n'est pas à elle. Le remonter gonflerait son chiffre d'affaires
               d'une somme qu'elle doit reverser. La vente reste enregistrée —
               c'est l'ATTRIBUTION qui change, pas l'existence de la vente. */
            cashIn = Math.max(0, bqMoney(cashIn - bqMoney(tot.consigned)));
            /* LE PANIER, qui ne partait pas. On ne remontait que {montant,
               moyen, libellé}, et le libellé est un RÉSUMÉ de ticket
               (« Caftan +3 art. ») : le tableau de bord ne pouvait donc pas dire
               à la patronne combien de jeans noirs elle avait vendus, alors que
               la caisse le savait ligne par ligne. Le rayon voyage avec chaque
               ligne — c'est lui qui fait tenir le « Catégorie : Jeans » du
               rapport de fin de journée même si le rayon est renommé plus tard.
               Bornes identiques à celles de /api/sale : 40 lignes, 60 signes. */
            const lineTotals = bqLineTotals(t.lines.map((ln) => lineUnit(ln) * ln.qty), tot.total);
            const basket = bqFoldBasket(t.lines.map((ln, i) => ({
              itemId: ln.pid,
              variantId: [ln.pid, ln.size || '', ln.color || ''].join(':'),
              name: (P[ln.pid] ? P[ln.pid].name : 'Article') + (ln.size ? ' ' + ln.size : ''),
              qty: ln.qty,
              total: lineTotals[i],
              cat: rayonOf(ln.pid) || '',
              unit: 'piece',
              kind: 'product', supplierId: (P[ln.pid] && P[ln.pid].supplierId) || '', ...(P[ln.pid] && +P[ln.pid].cost > 0 ? { unitCost: Math.round(+P[ln.pid].cost * 100) / 100 } : {}), 
            })));
            /* Réglée entièrement en avoir : aucun argent n'entre, mais la
               marchandise sort. On le DIT, avec le montant d'avoir consommé,
               pour que le panier arrive quand même au serveur — sinon la vente
               n'existe nulle part ailleurs que sur cette tablette. */
            const creditIn = (parts || []).reduce((sum, x) => sum + (x && x.m === 'avoir' ? (+x.amount || 0) : 0), 0);
            const payload = {
              id: sale.syncId,
              amount: cashIn,
              amountCents: Math.round(cashIn * 100),
              /* Sur le compte client, rien n'est reçu mais le ticket entier est attribué à « compte ». */
              ticketAmountCents: Math.round((onAccount ? total : receivedNow) * 100),
              consignedAmountCents: Math.round(tot.consigned * 100),
              method: method,
              paymentParts: bqPaymentParts(parts),
              discountPercents: [...new Set(t.lines.map(ln => Number(ln.remise)).filter(n => n > 0))], agreedMaxPercent: Math.max(0, ...t.lines.filter(ln => +ln.agreed > 0).map(ln => { const b = lineBase(ln); return b > 0 ? Math.min(100, Math.ceil((b - lineUnit(ln)) / b * 100 - 1e-9)) : 0; })) || undefined,
              channel: (parts || []).some((x) => x && x.m === 'livraison') ? 'delivery' : 'counter', deliveryCard: ((parts || []).find((x) => x && x.m === 'livraison' && x.card) || {}).card,
              label: onAccount ? 'Compte client · ' + label : isAcompte ? 'Acompte · ' + label : label,
              ref: sale.id,
              time: sale.at,
              lines: basket,
              /* La remise voyage avec la vente : brut et remise, pas seulement le net (sale-discount.js). */
              ...(mzSaleDiscount({ amountCents: Math.round(cashIn * 100), totalCents: Math.round(total * 100), remiseCents: Math.round(tot.remise * 100), rewardCents: Math.round(tot.reward * 100), actorId: STAFF.caissiere.id }) || {}),
            };
            if (t.remiseAuth && typeof t.remiseAuth.proof === 'string' && t.remiseAuth.proof) payload.actProof = t.remiseAuth.proof;   // qui a validé la remise (droits de l'équipe)
            if (isAcompte) payload.retailBalance = {
              id: balanceId, customerId: c.id, ticketRef: sale.id,
              totalCents: Math.round(total * 100), stage: 'open',
              ...(onAccount ? {} : { kind: 'avance', expiresAt: avanceUntil, lines: held }),
            };
            if (cashIn <= 0 && creditIn > 0 && basket.length) {
              payload.settlementKind = 'store-credit';
              payload.creditAmountCents = Math.round(creditIn * 100);
            } else if (cashIn <= 0 && tot.consigned >= total && basket.length) {
              payload.settlementKind = 'consignment';
            } else if (cashIn <= 0 && (parts || []).some((x) => x && x.m === 'livraison') && basket.length) {
              payload.settlementKind = 'receivable';
            } else if (onAccount && basket.length) {
              payload.settlementKind = 'receivable';
            }
            bqPost(sale, payload);
          }
        } catch (_) {}
        let ptsLine = '', rcLoyalty = null;   /* ce que CE ticket a crédité, pour le reçu (receipt-doc.js › withLoyalty) */
        if (c) {
          // Persist the purchase to the SHARED client book (spend + points + visit)
          // so the owner's dashboard client directory + loyalty reflect it — a real
          // store's sale must attach to the real client, not a throwaway in-memory
          // object. Real store only; the local demo keeps its in-memory client. F5.
          /* Le toast dit les points réellement crédités, comme la boutique : il
             annonçait un point pour 10 MAD, codé en dur, quel que soit le programme. */
          let pts = 0;
          const ptsBefore = Number(c.points) || 0;
          if (useKiwiCl() && window.KiwiClients && window.KiwiClients.recordPurchase && c.id) {
            try { const res = window.KiwiClients.recordPurchase(c.id, {
              amount: Math.max(0, receivedNow - parts.filter((x) => x.m === 'avoir').reduce((sum, x) => sum + (+x.amount || 0), 0)), method: sale.methods, saleRef: sale.id, /* argent neuf seulement, comme la boutique et le serveur : l'avoir a déjà gagné ses points */ saleId: sale.syncId, eventRef: sale.syncId, createdAt: +sale.at,
              items: sale.lines.map((ln) => ({ name: (P[ln.pid] && P[ln.pid].name) || ln.name || 'Article', qty: ln.qty, total: ln.unit * ln.qty, id: ln.pid || '' })),
            }); if (res && res.client && !res.replayed) pts = Math.max(0, (Number(res.client.points) || 0) - ptsBefore); } catch (_) {}
            // La récompense est portée : on retire le seuil (KiwiClients.redeem),
            // après recordPurchase pour que l'achat compte d'abord. Sans réservation,
            // LA VENTE nomme la remise · assets/loyalty-reward.js
            if (rewardUsed && window.KiwiClients.redeem) {
              try { window.KiwiClients.redeem(c.id, null, (t.reward && t.reward.reservation) || { ref: window.KiwiClients.redemptionRef(c.id, sale.syncId || sale.id) }); } catch (_) {}
            }
          }
          if (!useKiwiCl()) {
            const cfg = window.KiwiClients && window.KiwiClients.config ? window.KiwiClients.config() : null;
            pts = cfg && cfg.model === 'amount' ? Math.floor(receivedNow * ((cfg.amount && cfg.amount.perMad) || 1) + 1e-6) : 0;
          }
          c.points = ptsBefore + pts; rcLoyalty = { points: c.points, earned: pts };
          c.achats += 1;
          ptsLine = (pts ? ` · +${pts} pts pour ${firstName(c.name)}` : '') + (rewardUsed ? ` · récompense ${t.reward.label}` : '');
        }
        if (RS) RS.remember('maison', repeatSig, sale.id);
        queueIfOffline(`Vente ${sale.id}`);
        freshTicket();
        $('#mz-today', root).textContent = headSubVente();
        renderTicket(); renderGrid(); renderBadges(); icons();
        const delivery = parts.some((x) => x.m === 'livraison');
        if (!delivery) window.dispatchEvent(new CustomEvent('kiwi:client-paid', { detail: { total, change: (parts.find((x) => x.m === 'espèces') || {}).rendu } }));
        return { ref: sale.id, sale, delivery, loyalty: rcLoyalty, line: delivery
          ? `Vente ${sale.id} en livraison, ${fmtMAD(total)} à recevoir${ptsLine}`
          : `Vente ${sale.id} encaissée, ${fmtMAD(total)}${ptsLine}` };
      },
    });
    if (!(RS && RS.confirmRepeat({ scope: 'maison', sig: repeatSig, el: $('#mz-paym', root), open: () => openVeil('#mz-pay-veil'), close: () => closeVeil('#mz-pay-veil'), busy: () => {}, go: () => state.ticket === t && beginPay(), classes: { x: 'mz-modal-x', foot: 'mz-sheet-foot', no: 'mz-btn secondary', yes: 'cash-confirm' } }))) beginPay();
  }
  /* Acomptes par cliente : une ou plusieurs notes, un seul paiement, un reçu par note (retail-settle.js). */
  function payExistingBalance(sel) {
    const R = window.KiwiRetailBalances;
    settleBalances(sel, { R, merchant: merchantSlug(), clById, esc, firstName, openPay, toast, fmtMAD, newSaleId,
      staffName: STAFF.caissiere.name, payMethod: bqPaymentMethod, payParts: bqPaymentParts, refresh: () => renderAcomptes(),
      addSale: (sale) => SALES.unshift(sale),
      post: (sale, body) => { if (window.KiwiLive && window.KiwiLive.isOn()) bqPost(sale, body); },
      after: () => { bqOutstandingCents = R.read(merchantSlug()).reduce((sum, item) => sum + R.due(item), 0); persistDay(); bqSaveProvisional(true); renderAcomptes(); renderAll(); } });
  }

  /* ═══════════════════════ FIN DE SERVICE ═══════════════════════
     Le cycle de poste de la caisse restaurant, porté à la boutique : fond
     d'ouverture au déverrouillage, clôture avec tiroir-caisse et comptage,
     rapport Z imprimé et classé (KiwiDayReport) — le MÊME document que le
     tableau de bord rouvre le lendemain, rangé sous le même slug. Réservé aux
     VRAIES boutiques : la démo (PIN 0002) garde son entrée directe — elle n'a
     ni tiroir ni comptabilité, et KiwiDayReport refuse de toute façon
     d'archiver une démo. L'écran d'ouverture et la feuille de clôture
     réutilisent les styles .clockin-* / .clo-* de kiwi-caisse.html : même
     geste, même dessin, zéro CSS dupliqué. */

  const BQ_SHIFT_KEY = 'kiwi:bqShift';
  let bqShift = null;               /* { openedAt: ms, openedBy, float } */
  (function bqShiftRestore() {
    if (IS_DEMO) return;
    try {
      const s = JSON.parse(localStorage.getItem(BQ_SHIFT_KEY) || 'null');
      /* Maison annonce ses postes depuis l'ouverture : un poste plus ancien
         que le drapeau openSent l'a déjà été. */
      if (s && +s.openedAt > 0) bqShift = { openedAt: +s.openedAt, openedBy: String(s.openedBy || ''), float: +s.float || 0,
        sid: String(s.sid || ''), openSent: s.openSent !== false, moves: Array.isArray(s.moves) ? s.moves : [] };
    } catch (_) {}
  })();
  /* ── LE RÉCONCILIATEUR DOIT VOIR CE COMPTOIR ───────────────────────────────
   * La caisse maison tenait son poste entièrement pour elle : aucun événement
   * de session n'était émis, donc `cash_session_events` restait vide pour ce
   * commerce et le rapprochement de caisse regardait un terminal qui, pour lui,
   * n'avait jamais ouvert ni fermé. On émet donc les deux bornes du poste —
   * ouverture (fond) et clôture (attendu / compté / écart) — par le MÊME canal
   * durable que les autres verticales (KiwiCashSessions, boîte d'envoi hors
   * ligne comprise). Aucun chiffre n'est recalculé ici : ils viennent du
   * rapport Z, le document qui fait foi. */
  /* L'identifiant est posé à l'ouverture et ne bouge plus : l'ouverture et la
     clôture d'un même poste doivent toujours se retrouver au registre. */
  function bqSessionId() {
    return bqShift && bqShift.sid ? bqShift.sid : 'bq-' + (bqShift && bqShift.openedAt ? bqShift.openedAt : 0);
  }
  /* L'ouverture, annoncée une fois. Sans elle le serveur refuse la clôture
     (session-not-open) et la caisse finit par la mettre de côté. */
  function bqAnnounceOpen() {
    if (!bqShift || bqShift.openSent) return false;
    if (!bqCashEvent('open', { countedCents: bqCents(bqShift.float) })) return false;
    bqShift.openSent = true;
    bqShiftPersist();
    return true;
  }
  function bqActorId() {
    const s = (STAFF && STAFF.caissiere) || {};
    /* Jamais un code : un code de caisse est un secret, pas une identité. */
    return String((window.KiwiStaff && window.KiwiStaff.id) || s.id || s.name || 'caisse').replace(/[^A-Za-z0-9._:-]/g, '').slice(0, 96) || 'caisse';   // même forme que cashActorId (caisse-accounting/cash-identity.js)
  }
  function bqCashEvent(eventType, extra) {
    if (IS_DEMO) return false;
    const CS = window.KiwiCashSessions;
    if (!CS || typeof CS.emit !== 'function' || !bqShift || !bqShift.openedAt) return false;
    try {
      return CS.emit(Object.assign({
        sessionId: bqSessionId(),
        eventType,
        actorId: bqActorId(),
        openedAt: bqShift.openedAt,
        occurredAt: Date.now(),
      }, extra || {}));
    } catch (_) { return false; }
  }
  const bqCents = (v) => Math.round((+v || 0) * 100);

  function bqShiftPersist() {
    try {
      if (bqShift) localStorage.setItem(BQ_SHIFT_KEY, JSON.stringify(bqShift));
      else localStorage.removeItem(BQ_SHIFT_KEY);
    } catch (_) {}
  }

  /* the register day (drawer money, day totals, Z, opening and closing screens) lives in pos-maison/register.js; its context is the getter list below */
  const REG = mzRegister({
    get AVOIRS() { return AVOIRS; }, get IS_DEMO() { return IS_DEMO; }, get P() { return P; }, get SALES() { return SALES; },
    get STAFF() { return STAFF; }, get bqAnnounceOpen() { return bqAnnounceOpen; }, get bqCardZ() { return bqCardZ; }, set bqCardZ(v) { bqCardZ = v; },
    get bqCashEvent() { return bqCashEvent; }, get bqCents() { return bqCents; },
    get bqCloExpected() { return bqCloExpected; }, set bqCloExpected(v) { bqCloExpected = v; },
    get bqCloVeil() { return bqCloVeil; }, set bqCloVeil(v) { bqCloVeil = v; },
    get bqClosedPair() { return bqClosedPair; }, set bqClosedPair(v) { bqClosedPair = v; },
    get bqClosedReport() { return bqClosedReport; }, set bqClosedReport(v) { bqClosedReport = v; }, get bqMarkClosed() { return bqMarkClosed; },
    get bqOutstandingCents() { return bqOutstandingCents; }, set bqOutstandingCents(v) { bqOutstandingCents = v; },
    get bqSessionId() { return bqSessionId; }, get bqShift() { return bqShift; }, set bqShift(v) { bqShift = v; },
    get bqShiftPersist() { return bqShiftPersist; }, get cardCheckHtml() { return cardCheckHtml; }, get cardCheckValue() { return cardCheckValue; },
    get cardCheckWire() { return cardCheckWire; }, get esc() { return esc; }, get fmtDay() { return fmtDay; }, get fmtHM() { return fmtHM; },
    get fmtMAD() { return fmtMAD; }, get icons() { return icons; }, get inService() { return inService; }, get isToday() { return isToday; },
    get lineAvailableQty() { return lineAvailableQty; }, get merchantSlug() { return merchantSlug; }, get mzKitFloat() { return mzKitFloat; },
    get mzKitReady() { return mzKitReady; }, get mzMoveTotals() { return mzMoveTotals; }, get mzReportMoves() { return mzReportMoves; },
    get pad2() { return pad2; }, get pvPaired() { return pvPaired; }, get rayonOf() { return rayonOf; }, get salesToday() { return salesToday; },
    get tillNow() { return tillNow; }, get toast() { return toast; }, get zCloseTotals() { return zCloseTotals; },
    get freshSales() { return freshSales; }, get zElsewhere() { return zElsewhere; }, get shopToday() { return shopToday; }, get RETURN_LOG() { return RETURN_LOG; }, get zOther() { return zOther; }, get zElseReturn() { return zElseReturn; }, get zFloorFrom() { return zFloorFrom; }, get zWholeDay() { return zWholeDay; }, get zCounted() { return zCounted; }, get zDeliveryRows() { return zDeliveryRows; }, get zIsCollection() { return zIsCollection; }, get zCollected() { return zCollected; }, get zDrawerCash() { return zDrawerCash; }, get zDrawerMoves() { return zDrawerMoves; }, get zDrawerRows() { return zDrawerRows; }, get zIsDelivery() { return zIsDelivery; }, get zPair() { return zPair; },
    get zPrintPair() { return zPrintPair; }, get zSalesFor() { return zSalesFor; }, get zSentParts() { return zSentParts; },
    get zSplitParts() { return zSplitParts; }, get zStoreHead() { return zStoreHead; }, get zTicketOpts() { return zTicketOpts; },
  });
  function bqDayTotals(...a) { return REG.bqDayTotals(...a); }
  function bqFoldBasket(...a) { return REG.bqFoldBasket(...a); }
  function bqLineTotals(...a) { return REG.bqLineTotals(...a); }
  function bqMaybeOpenScreen(...a) { return REG.bqMaybeOpenScreen(...a); }
  function bqOpenCloture(...a) { return REG.bqOpenCloture(...a); }
  function bqPaymentMethod(...a) { return REG.bqPaymentMethod(...a); }
  function bqPaymentParts(...a) { return REG.bqPaymentParts(...a); }
  function bqSaveProvisional(...a) { return REG.bqSaveProvisional(...a); }

  /* ── la clôture ── */
  let bqCloVeil = null, bqCloExpected = 0, bqClosedReport = null, bqClosedPair = null, bqCardZ = null;
  let bqOutstandingCents = 0;

  /* La boutique n'encaisse pas dans le journal partagé (KiwiPosSale) : elle
     tient SALES, qui couvre la semaine et porte le ticket figé de chaque vente.
     Elle s'annonce donc au bouton « Réimprimer », qui sinon lirait un journal
     vide et conclurait qu'aucune vente n'a été prise de la journée.
     Traduit vers la forme commune du journal, et `rc` suit : c'est lui qui fait
     ressortir le VRAI ticket remis plutôt qu'une recomposition. */
  try {
    if (window.KiwiPosReprint) {
      /* Le prix vient de la LIGNE (ln.unit, figé à l'encaissement), jamais du
         catalogue actuel : lineUnit() lit P[ln.pid].price et lève sur un article
         supprimé depuis — le cas qui avait déjà vidé la page des échanges — et
         relirait de toute façon un prix qui a pu changer depuis la vente. */
      const lineName = (ln) => ((P[ln.pid] && P[ln.pid].name) || 'Article') + (ln.size ? ' ' + ln.size : '');
      /* TOUTE la fenêtre du journal, pas seulement aujourd'hui. salesToday()
         est fait pour l'ARGENT — la recette du jour ne doit jamais sommer une
         semaine — et la réimpression n'est pas de l'argent : c'est du papier.
         Une cliente qui revient le lendemain sans son ticket ne trouvait donc
         personne pour le lui ressortir, alors que l'écran des échanges affichait
         sa vente juste à côté et que `rc` en garde le document exact.
         C'est pos-reprint.js qui tranche ensuite : au-delà du jour, il n'accepte
         que les ventes portant ce ticket figé. Lui passer la fenêtre entière
         évite de refaire ici un filtre qui vit là-bas. */
      const salesWeek = () => zMine(SALES).filter((s) => !s.voided && withinRetention(s.at)); const reprintSaleId = (s) => { try { return s.serverId ? String(s.serverId) : (s.syncId && window.KiwiLive && window.KiwiLive.saleIdFor ? String(window.KiwiLive.saleIdFor({ id: s.syncId }, merchantSlug()) || '') : ''); } catch (_) { return ''; } };   // le même id que le Z (bqZJournal)
      /* Ticket #0026 · registered under our own vertical id: the dispatcher
       * mounts with id='maison', so 'boutique' here starved our journal AND
       * clobbered the boutique provider on last-mounted-wins. */
      window.KiwiPosReprint.provide('maison', () => salesWeek().map((s) => {
        const lines = (s.lines || []).map((ln) => ({
          name: lineName(ln),
          qty: ln.qty,
          total: Math.round(((s.kind !== 'acompte' && +ln.was) || +ln.unit || 0) * ln.qty * 100) / 100,   // le prix du rayon, la remise suit
        }));
        const pieces = lines.reduce((n, l) => n + l.qty, 0);
        const head = lines[0], who = saleClient(s) || s.delivery || {};
        return {
          ts: (s.at instanceof Date ? s.at : new Date(s.at)).getTime(),
          total: s.total,
          ref: s.id, saleId: reprintSaleId(s), phone: who.phone || '', who: who.name || '',   // l'id serveur : pos-reprint.js fusionne sur lui, jamais sur un numéro court qu'il prendrait pour une table
          label: !head ? 'Vente'
            : (lines.length > 1 ? head.name + ' +' + (pieces - head.qty) + ' art.' : head.name),
          raw: s.methods,
          discount: s.kind === 'acompte' ? 0 : s.discount, promo: s.kind === 'acompte' ? 0 : s.promoOff, rc: s.rc || null,
          lines: lines,
        };
      }));
    }
  } catch (_) {}

  window.KiwiPosDispatch.register({
    id: 'maison',
    greet: {
      line1: 'Bonjour,',
      em: 'bienvenue.',
      sub: 'Vogue Home <em>·</em> art de table & décoration',
    },
    mount,
    onShow,
    /* till-auto-update.js ne recharge la caisse que si ceci répond vrai. */
    idle: () => !(state.ticket && ((state.ticket.lines || []).length || (state.ticket.client && state.ticket.client !== 'passage'))) && !state.exchange && !state.ret,
  });

export { zOther, zShown, AVOIRS, BY_EAN, CL, CLIENTES, IS_DEMO, P, RAYONS, RETAIN_DAYS, SALES, STAFF, _bqKey, activeAvoirs, assignTicketNumber, avoirExpired, bqMoney, bqPaymentMethod, bqPaymentParts, bqPost, bqSaveProvisional, businessDateKey, checkout, closeVeil, creditErrorDetail, creditFromServer, creditIntent, creditRequest, depotOn, ensureOriginalSale, ensureStockJournal, findSale, firstFree, firstName, freshTicket, headSubVente, initials, isConsignedProduct, isOfflineRef, isToday, issueAvoir, lineDeal, linePromo, lineUnit, merchantSlug, newSaleId, nextStandaloneTicketNumber, openVeil, originalSalePayload, payExistingBalance, persistAvoirs, persistDay, persistStock, pieceUnitPrice, promoFor, promoForLine, pruneTicket, pvPaired, pvReal, queueIfOffline, rebuildCatalog, recordReturn, refreshOps, refreshRemoteAvoirs, renderAll, renderBadges, root, saleClient, salesToday, shiftDateKey, sizeWord, sizesOf, stableCreditIssueId, stableRefundId, state, stockAdd, stockOf, switchView, ticketClient, ticketCount, ticketTotals, toast, whenLabel };
