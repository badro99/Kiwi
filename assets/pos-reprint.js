/* ═══════════════════════════════════════════════════════════════════════════
 * Kiwi · RÉIMPRIMER — un bouton, toutes les caisses.
 * ---------------------------------------------------------------------------
 * Le rouleau bourre. Le client s'en va sans son ticket. La caissière a coupé
 * trop tôt. Sur la caisse restaurant on rouvre le journal et on ressort le
 * ticket ; sur les quinze autres métiers il n'y avait rien — pas de bouton, pas
 * d'écran, pas de reprise. Le seul recours était de refaire la vente, ce qui
 * encaisse deux fois la même chose et fausse le Z du soir.
 *
 * Ce module met la même reprise partout. Il se pose à côté de « Verrouiller »
 * (#xx-lock), comme « Rafraîchir » (assets/caisse-refresh.js) : chaque métier a
 * son préfixe, tous ont ce pied de rail, et copier la classe du voisin suffit à
 * ressembler au bouton d'à côté sur seize écrans sans une ligne de CSS par
 * métier.
 *
 * TROIS PROMESSES, tenues par tools/pos-reprint-test.js :
 *
 *  1. UNE RÉIMPRESSION N'EST PAS UNE VENTE. On ne rappelle jamais record(), on
 *     ne consomme jamais un numéro. Le tiroir et le Z ne bougent pas : le seul
 *     effet d'appuyer sur ce bouton est du papier qui sort.
 *  2. LE TICKET EST L'ORIGINAL. Même numéro, même heure, mêmes lignes, même
 *     mode de paiement. Retimbrer la réimpression à l'heure actuelle ferait
 *     d'un ticket de 12 h 40 une pièce de 19 h 05, introuvable au rapprochement.
 *  3. LE DOUBLE SE DIT. `copy` marque chaque réimpression — deux exemplaires du
 *     même reçu qui circulent sans le dire, c'est une pièce qu'on ne peut plus
 *     rapprocher, et la porte ouverte à un retour remboursé deux fois.
 *
 * D'OÙ VIENNENT LES VENTES. Par défaut du journal partagé
 * (KiwiPosSale.today) : quatorze métiers plus le pressing y encaissent, et il
 * survit au rechargement. La boutique tient le sien (SALES + son propre
 * stockage) et fige déjà le VRAI ticket remis dans `sale.rc` ; elle s'annonce
 * donc avec provide() et ce ticket-là ressort tel quel, à l'octet près — c'est
 * mieux qu'un ticket recomposé.
 *
 * JUSQU'OÙ ON REMONTE. Le jour en cours toujours ; les jours d'avant seulement
 * quand la vente porte son ticket figé. Le détail — et pourquoi — est au-dessus
 * de rows().
 *
 * LA DÉMO NE CHANGE PAS. isReal() faux ⇒ aucun bouton n'est posé. Les quinze
 * démos gardent exactement l'écran d'avant, et de toute façon elles n'écrivent
 * rien dans le journal : un bouton y aurait ouvert une liste vide.
 * ═══════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  /* Un seul littéral : le contrôle des écritures visibles lit un balisage
     coupé en deux comme du texte. */
  var ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9V2h12v7"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8" rx="1"/></svg>';

  /* ── les métiers qui tiennent leur propre journal ──
   * id du métier → fonction rendant ses ventes du jour. Sans entrée ici, on lit
   * le journal partagé. */
  var providers = {};
  function provide(vertical, fn) {
    if (vertical && typeof fn === 'function') providers[String(vertical)] = fn;
  }

  function real() {
    try {
      if (window.KiwiPosSale && window.KiwiPosSale.isReal) return !!window.KiwiPosSale.isReal();
      return !!(window.KiwiEnv && window.KiwiEnv.isReal && window.KiwiEnv.isReal());
    } catch (_) { return false; }
  }

  /* Les mots de ce module sont français ; la langue de la caisse vient de son
     dictionnaire (assets/caisse-lang.js). Sans lui, le français reste. */
  function tr(fr) {
    try { return typeof fr === 'string' && window.KiwiCaisseLang ? window.KiwiCaisseLang.tr(fr) : fr; } catch (_) { return fr; }
  }

  function toast(msg) {
    var stack = document.getElementById('toast-stack');
    if (!stack) return;
    var el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    stack.appendChild(el);
    setTimeout(function () { el.classList.add('fade'); }, 3000);
    setTimeout(function () { el.remove(); }, 3300);
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function sameDay(a, b) {
    return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  }

  function mad(n) {
    var v = Math.round((+n || 0) * 100) / 100;
    var dec = Math.round(v * 100) % 100 === 0 ? 0 : 2;
    return v.toLocaleString('fr-FR', { minimumFractionDigits: dec, maximumFractionDigits: dec }) + ' MAD';
  }

  /* Le mode de paiement tel que la caissière le dit. Le serveur garde le code
   * (cash, card, delivery…) ; affiché brut, il se lisait « card · sale-ref-
   * 827e7680… » au milieu d'un écran en français, et le traducteur de la
   * caisse ne pouvait rien en faire. */
  var METHOD_FR = {
    cash: 'Espèces', 'espèces': 'Espèces', especes: 'Espèces', card: 'Carte', carte: 'Carte',
    delivery: 'Livraison', livraison: 'Livraison', wallet: 'Wallet', credit: 'Crédit', 'crédit': 'Crédit',
    split: 'Partagé', mixed: 'Partagé', transfer: 'Virement', virement: 'Virement',
    cheque: 'Chèque', 'chèque': 'Chèque', avoir: 'Avoir', tap: 'Kiwi Tap', qr: 'QR',
  };
  function methodLabel(m) {
    var k = String(m || '').trim();
    return METHOD_FR[k.toLowerCase()] || k || 'mode inconnu';
  }
  /* Le numéro que la caissière a sous les yeux (« Table 9 #99 », « 10392 »),
   * pas l'identifiant interne (« employee-3760…-emp », « sale-ref-4925… »)
   * qui sert à retrouver la vente sur le serveur. */
  function ticketNo(e) { return String((e && (e.ref || e.saleId)) || ''); }

  function hm(ts) {
    var d = new Date(ts);
    if (isNaN(d.getTime())) return '--:--';
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }

  /* ── le jour d'une vente, dit comme au comptoir ───────────────────────────
   * La liste pouvant désormais couvrir plus d'une journée, une heure seule ne
   * suffit plus : « 18:34 » sans le jour, c'est le ticket de mardi qu'on
   * ressort en croyant prendre celui d'aujourd'hui. Chaque groupe porte donc
   * son jour, et le premier groupe dit « Aujourd'hui » plutôt que rien — une
   * liste qui commence sans en-tête se lit comme une liste du jour.
   *
   * Écrit DIRECTEMENT dans la langue du comptoir, et pas en français à faire
   * traduire ensuite : « samedi 25 » porte un quantième, donc la phrase change
   * chaque jour et aucun dictionnaire à correspondance exacte ne peut la
   * rattraper — une caissière arabophone lirait un jour français au milieu de
   * son écran. Les deux mots du dessus (aujourd'hui, hier) suivent la même
   * route, pour que le groupe entier parle d'une seule voix. */
  var DAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
  var LOCALE = { fr: 'fr-FR', en: 'en-GB', ar: 'ar-MA' };
  var WORDS = {
    fr: { today: "Aujourd'hui", yest: 'Hier' },
    en: { today: 'Today', yest: 'Yesterday' },
    ar: { today: 'اليوم', yest: 'أمس' },
  };
  function lang() {
    try {
      var l = window.KiwiCaisseLang && window.KiwiCaisseLang.get();
      return WORDS[l] ? l : 'fr';
    } catch (_) { return 'fr'; }
  }
  function dayLabel(ts) {
    var d = new Date(ts);
    if (isNaN(d.getTime())) return '';
    var L = lang();
    /* The service's day, like the list (bizKey): at 00:08 the 23:59 sale is
       still today's, not « Hier » (final phone audit, 2026-12-03). */
    var k = bizKey(d.getTime()), sod = startOfToday();
    if (k === bizKey(Date.now())) return WORDS[L].today;
    if (k === bizKey(sod - 1)) return WORDS[L].yest;
    try {
      return d.toLocaleDateString(LOCALE[L], { weekday: 'long', day: 'numeric' });
    } catch (_) { return DAYS[d.getDay()] + ' ' + d.getDate(); }
  }

  /* ── ce que la liste montre ───────────────────────────────────────────────
   * Le jour en cours, la vente la plus récente d'abord — PLUS les jours
   * précédents dont on a gardé le ticket exact.
   *
   * La règle a longtemps été « aujourd'hui, point », et elle avait une bonne
   * raison : un ticket RECOMPOSÉ relit l'en-tête, la TVA et l'adresse de la
   * fiche ACTUELLE, si bien qu'un ticket de mardi réimprimé jeudi sortirait
   * avec le pied de page de jeudi. C'est un faux, et on ne le propose pas.
   *
   * Mais la boutique fige le VRAI ticket remis dans `rc`, au moment du paiement
   * (voir pos-boutique.js). Celui-là ressort à l'octet près : l'objection ne le
   * concerne pas. L'interdire quand même privait la caissière de la seule pièce
   * dont elle dispose quand une cliente revient le lendemain — alors que le
   * journal garde une semaine et que l'écran des échanges l'affichait déjà.
   *
   * D'où la règle exacte : le jour en cours toujours, les jours d'avant
   * seulement s'ils portent leur ticket figé. Les quinze autres métiers lisent
   * un journal qui ne tient que la journée (KiwiPosSale.today) : pour eux, la
   * liste est celle d'avant, au ticket près.
   *
   * Le tri est fait ici et pas laissé au journal : le journal partagé pousse en
   * fin de tableau, la boutique empile en tête. Deux ordres, une seule liste. */
  function rows(vertical) {
    var src = [];
    try {
      var p = providers[String(vertical)];
      if (p) src = p() || [];
      else if (window.KiwiPosSale && window.KiwiPosSale.today) src = window.KiwiPosSale.today(vertical) || [];
    } catch (_) { return []; }
    if (!Array.isArray(src)) src = [];

    /* Le lot serveur vient compléter, jamais remplacer : une référence déjà
       connue localement garde sa version locale, seule porteuse du ticket figé. */
    var seen = {}, remoteByRef = {}, localByRef = {};
    var remoteRows = serverDay[String(vertical)] || [];
    remoteRows.forEach(function (e) {
      if (e && e.ref) (remoteByRef[String(e.ref)] ||= []).push(e);
    });
    src.forEach(function (e) {
      if (e && e.ref) localByRef[String(e.ref)] = (localByRef[String(e.ref)] || 0) + 1;
    });
    src.forEach(function (e) {
      if (!e) return;
      var id = String(e.saleId || e.serverSaleId || '');
      var remote = id && remoteRows.find(function (row) { return row && row.saleId === id; });
      /* A printed table ref is not payment identity. A split bill has two
         receipts with the same ref; only a uniquely matching legacy ref may
         borrow a server ID. Otherwise retain both rows rather than putting
         the wrong payment behind an audited void button. */
      var tableRef = /^(?:\d{1,4}|(?:table|mesa|طاولة|t)[\s-]*\d{1,4})$/i.test(String(e.ref || '').trim());
      if (!remote && e.ref && !tableRef && localByRef[e.ref] === 1 && remoteByRef[e.ref] && remoteByRef[e.ref].length === 1) {
        remote = remoteByRef[e.ref][0];
      }
      if (remote && remote.saleId) { e.saleId = remote.saleId; seen[remote.saleId] = true; }
    });
    src = src.concat(remoteRows.filter(function (e) { return e && e.saleId && !seen[e.saleId]; }));

    var now = new Date();
    return src.filter(function (e) {
      if (!e || e.otherTill === true) return false;   /* chaque caisse ses tickets */
      var d = new Date(e.ts);
      if (isNaN(d.getTime())) return false;
      /* Hors du jour : seulement avec le ticket figé. Sans lui, il faudrait le
       * recomposer avec l'en-tête d'aujourd'hui — voir plus haut. */
      if (!sameBusinessDay(d.getTime(), now.getTime()) && !e.rc) return false;
      /* Un montant nul ou négatif n'a pas de ticket à ressortir : un différé
       * n'a rien encaissé, et un remboursement porte son propre reçu. */
      return ((+e.total || 0) > 0 || (e.onAccount && e.rc)) && !e.voided;
    }).sort(function (a, b) { return (+b.ts || 0) - (+a.ts || 0); });
  }

  /* ── l'écriture du journal, retournée en ticket ───────────────────────────
   * PURE et exportée : c'est ici que se tiennent les promesses 1 et 2, et une
   * fonction pure se laisse vérifier (tools/pos-reprint-test.js).
   *
   * `ref` et `ts` sont recopiés TELS QUELS. Ne jamais retomber sur nextRef() ni
   * sur Date.now() en cas d'absence : un numéro fabriqué à la réimpression est
   * un numéro qui n'existe dans aucun livre, et il coûtera plus cher à
   * quelqu'un qu'un champ vide. */
  function docFrom(entry) {
    if (!entry) return null;
    var doc = docBase(entry);
    /* La remise et la promotion suivent le duplicata. Sans elles, une vente
     * boutique sans ticket figé ressortait avec des lignes plus hautes que le
     * total et rien entre les deux que « Espèces ». Le sous-total se remonte
     * depuis ce qui a été PAYÉ (total + remise + promotion), jamais l'inverse. */
    var off = Math.abs(+entry.discount || 0), promo = Math.abs(+entry.promo || 0);
    if (off > 0 || promo > 0) {
      if (off > 0) doc.discount = off;
      if (promo > 0) doc.promo = { amount: promo, label: String(entry.promoLabel || '') };
      doc.subtotal = Math.round((doc.total + off + promo) * 100) / 100;
    }
    return doc;
  }
  function docBase(entry) {
    return {
      ref: String(entry.ref == null ? '' : entry.ref),
      ts: entry.ts,
      label: String(entry.label || ''),
      /* Le mot du métier passe avant le mot normalisé : « espèces » est ce que
       * la caissière a choisi, `cash` est ce que la base en a fait. Le reçu sait
       * traduire les deux (methodLabel), autant lui donner le plus précis. */
      method: entry.raw || entry.method || '',
      total: +entry.total || 0,
      lines: (Array.isArray(entry.lines) ? entry.lines : []).map(function (l) {
        return { name: (l && l.name) || '', qty: (l && +l.qty) || 1, total: (l && +l.total) || 0 };
      }),
    };
  }

  /* ── imprimer ─────────────────────────────────────────────────────────────
   * `copy: true` demande au reçu SON mot de duplicata, dans la langue du
   * ticket. Écrire « DUPLICATA » en dur ici imprimerait du français sur un reçu
   * arabe (voir assets/receipt.js).
   *
   * Rien n'est écrit nulle part : ni record(), ni nextRef(), ni le stock. Le
   * seul effet est le papier. */
  /* La boutique a figé le VRAI ticket remis. Le ressortir bat toute
   * recomposition : c'est le document que la cliente a eu en main, remise
   * comprise, et non une approximation reconstruite depuis les totaux. */
  function ticketDoc(entry, o) {
    var K = window.KiwiReceipt;
    try { return entry && entry.rc && K.fromSnapshot ? K.fromSnapshot(entry.rc, o) : K.build(docFrom(entry), o); } catch (_) { return null; }
  }
  function reprint(vertical, entry) {
    var K = window.KiwiReceipt;
    if (!K || !K.print) { toast(tr("Impression indisponible sur cet appareil")); return Promise.resolve(null); }

    var doc = ticketDoc(entry, { copy: true });
    if (!doc) { toast(tr('Ticket introuvable')); return Promise.resolve(null); }

    toast(tr('Impression du reçu…'));
    return Promise.resolve(K.print(doc)).then(
      function (r) {
        toast(tr(r && r.ok ? 'Duplicata imprimé' : "Impression échouée, le ticket n'est pas sorti"));
        return r;
      },
      function () { toast(tr("Impression échouée, le ticket n'est pas sorti")); return null; }
    );
  }

  /* ── imprimer LA LISTE ────────────────────────────────────────────────────
   * Le même papier que les reçus — logo, en-tête, mentions, largeur de rouleau,
   * langue — parce que c'est KiwiReceipt qui le compose (buildSummary). Le
   * commerçant a choisi son ticket une fois dans le tableau de bord ; ce
   * récapitulatif en hérite au lieu de lui demander une deuxième fois.
   *
   * Ce n'est PAS un duplicata : pas de `copy`, un bandeau qui dit ce que c'est,
   * et aucune ligne d'encaissement. Et comme une réimpression, ça n'écrit rien
   * nulle part — ni vente, ni numéro, ni stock. */
  function printList(list) {
    var K = window.KiwiReceipt;
    if (!K || !K.buildSummary || !K.print) { toast(tr("Impression indisponible sur cet appareil")); return Promise.resolve(null); }
    if (!list || !list.length) { toast(tr('Aucune vente à imprimer')); return Promise.resolve(null); }
    var doc;
    try {
      doc = K.buildSummary(list, {
        /* Les bornes viennent de la liste elle-même, pas de l'horloge : le
           papier doit dire la période qu'il CONTIENT. */
        from: list[list.length - 1].ts,
        to: list[0].ts,
      });
    } catch (_) { doc = null; }
    if (!doc) { toast(tr('Récapitulatif indisponible')); return Promise.resolve(null); }

    toast(tr('Impression de la liste…'));
    return Promise.resolve(K.print(doc)).then(
      function (r) {
        toast(tr(r && r.ok ? 'Liste imprimée' : "Impression échouée, la liste n'est pas sortie"));
        return r;
      },
      function () { toast(tr("Impression échouée, la liste n'est pas sortie")); return null; }
    );
  }

  /* ── le panneau ──────────────────────────────────────────────────────────
   * Le kit modal de la caisse (.modal-veil / .modal), pour ressembler aux
   * fenêtres du métier sans les redéfinir. */
  function css() {
    if (document.getElementById('kx-reprint-css')) return;
    var st = document.createElement('style');
    st.id = 'kx-reprint-css';
    st.textContent = [
      '.kx-reprint { cursor: pointer; }',
      '#kx-rp-veil .modal { max-width: 540px; width: calc(100vw - 32px); }',
      '#kx-rp-veil { --kx-rp-ink: var(--k-ink-1, var(--ink, #0A0F0D)); --kx-rp-ink-3: var(--k-ink-3, var(--ink-3, #6B6F6C));',
      '  --kx-rp-sunk: var(--k-surface-2, var(--paper-mute, #F1EFE9)); --kx-rp-line: var(--k-line, var(--line, #E4E1D8));',
      '  --kx-rp-accent: var(--k-accent, var(--atlas, #0B6E4F)); }',
      '.kx-rp-head { padding: 22px 22px 12px; }',
      '.kx-rp-head h3 { margin: 0 0 6px; font-size: 21px; font-weight: 650; letter-spacing: -0.01em; color: var(--kx-rp-ink); }',
      '.kx-rp-head p { margin: 0; font-size: 14px; color: var(--kx-rp-ink-3); line-height: 1.45; }',
      '.kx-rp-search { display: flex; align-items: center; gap: 10px; margin: 2px 22px 8px; padding: 0 14px; height: 46px;',
      '  border-radius: 12px; background: var(--kx-rp-sunk); color: var(--kx-rp-ink-3); }',
      '.kx-rp-search svg { width: 18px; height: 18px; flex: 0 0 18px; }',
      '.kx-rp-search input { flex: 1; min-width: 0; height: 100%; border: 0; background: transparent; font: inherit; font-size: 15px; color: var(--kx-rp-ink); outline: none; -webkit-appearance: none; appearance: none; }',
      '.kx-rp-search:focus-within { box-shadow: 0 0 0 2px color-mix(in srgb, var(--kx-rp-accent) 45%, transparent); }',
      '.kx-rp-list { max-height: min(56vh, 480px); overflow-y: auto; padding: 4px 14px 12px; }',
      '.kx-rp-day { padding: 14px 8px 6px; font-size: 13px; font-weight: 600; color: var(--kx-rp-ink-3); }',
      '.kx-rp-list > .kx-rp-day:first-child { padding-top: 4px; }',
      '.kx-rp-row { display: flex; align-items: center; gap: 14px; width: 100%; min-height: 64px; padding: 10px 10px;',
      '  border: 0; border-radius: 14px; background: transparent; cursor: pointer; text-align: start;',
      '  font: inherit; color: var(--kx-rp-ink); }',
      '.kx-rp-row[hidden], .kx-rp-day[hidden] { display: none; }',
      '.kx-rp-row + .kx-rp-row { background: linear-gradient(var(--kx-rp-line), var(--kx-rp-line)) no-repeat 64px 0 / calc(100% - 74px) 1px; }',
      '[dir="rtl"] .kx-rp-row + .kx-rp-row { background-position: 10px 0; }',
      '.kx-rp-row:hover, .kx-rp-row:focus-visible { background: var(--kx-rp-sunk); outline: none; }',
      '.kx-rp-ic { display: inline-flex; align-items: center; justify-content: center; flex: 0 0 40px; width: 40px; height: 40px;',
      '  border-radius: 12px; background: var(--kx-rp-sunk); color: var(--kx-rp-ink-3); }',
      '.kx-rp-ic--cash { color: var(--kx-rp-accent); background: color-mix(in srgb, var(--kx-rp-accent) 12%, transparent); }',
      '.kx-rp-ic svg { width: 20px; height: 20px; }',
      '.kx-rp-m { flex: 1; min-width: 0; }',
      '.kx-rp-l { display: block; font-size: 15px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',
      '.kx-rp-r { display: block; margin-top: 2px; font-size: 13px; color: var(--kx-rp-ink-3); font-variant-numeric: tabular-nums;',
      '  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',
      '.kx-rp-a { font-variant-numeric: tabular-nums; font-size: 15px; font-weight: 650; white-space: nowrap; }',
      '.kx-rp-go { display: inline-flex; color: var(--kx-rp-ink-3); }',
      '.kx-rp-go svg { width: 20px; height: 20px; }',
      '[dir="rtl"] .kx-rp-go svg { transform: scaleX(-1); }',
      '.kx-rp-empty { padding: 30px 22px 34px; text-align: center; font-size: 15px; color: var(--kx-rp-ink-3); line-height: 1.5; }',
      '.kx-rp-foot { padding: 12px 22px 20px; display: flex; justify-content: flex-end;',
      '  gap: 8px; flex-wrap: wrap; border-top: 1px solid var(--kx-rp-line); }',
      '.kx-rp-foot .ma-btn { min-height: 46px; padding: 0 20px; border-radius: 12px; font-weight: 600; background: var(--kx-rp-sunk); color: var(--kx-rp-ink); }',
      '.kx-rp-foot [data-kx-rp-close]:only-child { flex: 1; justify-content: center; }',
      '.kx-rp-all { margin-inline-end: auto; display: inline-flex; align-items: center; gap: 7px; }',
      '.kx-rp-all svg { width: 15px; height: 15px; }',
      '.kx-rp-ticket { padding: 4px 20px 18px; }',
      '.kx-rp-ticket-lines { margin: 12px 0 16px; border-top: 1px solid rgba(128,128,128,.18); }',
      '.kx-rp-ticket-line { display:flex;justify-content:space-between;gap:12px;padding:11px 0;',
      '  border-bottom:1px solid var(--kx-rp-line, rgba(128,128,128,.13));font-size:15px; }',
      '.kx-rp-ticket-line b { font-weight:650;font-variant-numeric:tabular-nums; }',
      '.kx-rp-tip { color:var(--kx-rp-ink-3); }',
      '.kx-rp-ticket-actions { display:grid;grid-template-columns:1fr 1fr;gap:8px; }',
      '.kx-rp-ticket-actions .ma-btn:last-child:nth-child(odd) { grid-column:1 / -1; }',
      '.kx-rp-ticket-actions .ma-btn { justify-content:center;min-height:48px;border-radius:12px;font-weight:600;',
      '  background:var(--kx-rp-sunk);color:var(--kx-rp-ink); }',
      '.kx-rp-ticket-actions .kx-rp-cancel { background:color-mix(in srgb, var(--k-danger, #B42318) 10%, transparent); }',
      '.kx-rp-cancel { color:#b53b31!important;border-color:rgba(181,59,49,.35)!important; }',
      '.kx-rp-pin { padding: 0 20px 18px; }',
      '.kx-rp-pin input { box-sizing:border-box;width:100%;padding:13px 14px;border:1px solid rgba(128,128,128,.3);',
      '  border-radius:11px;background:transparent;color:inherit;font:600 20px/1 monospace;text-align:center;letter-spacing:.32em; }',
      '.kx-rp-pin select { box-sizing:border-box;width:100%;padding:12px 14px;border:1px solid rgba(128,128,128,.3);',
      '  border-radius:11px;background:var(--surface,#fff);color:inherit;font:inherit; }',
      '.kx-rp-error { min-height:18px;margin:8px 0 0;color:#b53b31;font-size:12px; }',
      '.kx-rp-methods { display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:0 0 16px; }',
      '.kx-rp-mchip { min-height:56px;border-radius:12px;border:1px solid var(--kx-rp-line);background:transparent;',
      '  font:inherit;font-size:15px;font-weight:600;color:var(--kx-rp-ink);cursor:pointer; }',
      '.kx-rp-mchip[aria-pressed="true"] { border-color:var(--kx-rp-accent);color:var(--kx-rp-accent);',
      '  background:color-mix(in srgb, var(--kx-rp-accent) 10%, transparent);box-shadow:inset 0 0 0 1px var(--kx-rp-accent); }',
      '.kx-rp-mchip:disabled { opacity:.42;cursor:default; }',
      '.kx-rp-label { margin:0 0 8px;font-size:13px;font-weight:600;color:var(--kx-rp-ink-3); }',
      '.kx-rp-ticket-actions .kx-rp-go-fix { background:var(--kx-rp-accent);color:var(--k-on-accent, #fff); }',
    ].join('\n');
    document.head.appendChild(st);
  }

  /* ── LES VENTES DE CETTE CAISSE, ET D'ELLE SEULE ──────────────────────────
   * Du 30 juillet au 30 décembre 2026, la liste réunissait toutes les caisses
   * du magasin : les livraisons de l'étage de Santos Store s'affichaient au
   * comptoir du bas. Le propriétaire a tranché : une caisse ne montre que ce
   * qu'elle a vendu, le tableau de bord seul réunit tout. Le flux marque les
   * ventes des autres caisses (`otherTill`), rows() les écarte.
   *
   * Le serveur reste lu pour les ventes de CE comptoir que cet appareil n'a
   * plus (navigateur vidé) et pour celles de l'app serveur. Deux règles :
   *
   *  · LE LOCAL GAGNE. Une vente présente des deux côtés garde sa version
   *    locale, parce qu'elle seule porte le ticket FIGÉ (`rc`) — le document
   *    réellement remis. La copie serveur, elle, doit être recomposée.
   *  · ÇA NE BLOQUE JAMAIS. La liste s'ouvre immédiatement sur le journal
   *    local ; le serveur complète après. Un bouton de secours qui attend le
   *    réseau n'est pas un secours (c'est aussi pourquoi ce fichier est dans la
   *    coquille hors ligne). */
  var serverDay = {};                             /* le dernier lot serveur, par métier */
  /* The service's day, as on the Z: from the store's cutoff (05:00 by
     default) to the next. At 01:30 the evening's receipts are still today's;
     a calendar midnight dropped them from the list mid-service. Midnight only
     when the day-report module is absent. */
  function bizKey(t) {
    var R = window.KiwiDayReport;
    if (R && typeof R.businessDay === 'function') { try { return R.businessDay(t, merchant() || undefined); } catch (_) {} }
    var d = new Date(t); return d.getFullYear() + '-' + d.getMonth() + '-' + d.getDate();
  }
  function sameBusinessDay(a, b) { return bizKey(a) === bizKey(b); }
  function startOfToday() {
    var R = window.KiwiDayReport;
    if (R && typeof R.dayBounds === 'function' && typeof R.today === 'function') {
      try { var m = merchant() || undefined, b = R.dayBounds(R.today(m), m); if (b && isFinite(b.from)) return b.from; } catch (_) {}
    }
    var d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime();
  }
  function merchant() {
    try {
      if (window.KiwiPlatform && typeof window.KiwiPlatform.pairedMerchant === 'function') {
        var pm = window.KiwiPlatform.pairedMerchant();
        if (pm) return pm;
      }
      var pv = JSON.parse(localStorage.getItem('kiwiPairedVenue') || 'null');
      return String((pv && pv.merchant) || localStorage.getItem('kiwiLiveMerchant') || '');
    } catch (_) { return ''; }
  }
  function fetchDay(vertical) {
    var m = merchant();
    if (!m || typeof fetch !== 'function') return Promise.resolve([]);
    return (window.KiwiPosSale && window.KiwiPosSale.feedDay || function (u, o) { return fetch(u, o).then(function (r) { return r.ok ? r.json() : null; }); })('/api/feed?merchant=' + encodeURIComponent(m) + '&from=' + startOfToday(), {
      credentials: 'same-origin',
    }).then(function (j) {
      var out = ((j && j.sales) || []).filter(function (s) { return s && s.otherTill !== true; }).map(function (s) {
        return {
          saleId: String(s.id || ''),
          ts: +s.ts || 0,
          total: +s.amount || 0,
          ref: String(s.ref || ''),
          label: String(s.label || ''),
          method: String(s.method || ''),
          voided: !!(s.voided || s.voidedAt || s.void_ts),
          lines: Array.isArray(s.lines) ? s.lines : [],
          remote: true,                            /* recomposé : pas de ticket figé */
        };
      });
      serverDay[String(vertical)] = out;
      return out;
    }).catch(function () { return []; });
  }

  var veil = null;
  /* Deux entrées, un seul panneau : « Réimprimer » et « Annuler une vente ».
     Le mode fixe le titre, l'intro et l'action qui mène, pour que le
     caissier qui veut annuler n'arrive pas sous le titre « Réimprimer un
     ticket ». Le flux serveur (cancelSale, code manager) est le même. */
  var mode = 'reprint';

  function close() { if (veil) veil.classList.remove('is-open'); }

  function cancelSale(entry, pin, opts) {
    var m = merchant();
    if (!m || !entry || !entry.saleId || typeof fetch !== 'function') {
      return Promise.reject(new Error('sale-unavailable'));
    }
    return fetch('/api/sale/cancel', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ merchant: m, id: entry.saleId, pin: String(pin || ''), source: 'cashier',
        ...(opts && opts.ownerApproval ? { ownerApproval: String(opts.ownerApproval) } : {}),
        ...(opts && opts.reopen ? { reopen: true, reopenTable: opts.table, covers: opts.covers } : {}) }),
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok || !j.ok) { var err = new Error((j && j.error) || 'cancel-failed'); err.code = j && j.error; throw err; }
        return j;
      });
    });
  }

  /* Le ticket cadeau (God mode › « Ticket cadeau », assets/receipt-gift.js) :
   * le ticket de la vente, sans un seul prix. Boutique et maison seulement :
   * leurs caisses importent receipt-gift.js (pos-boutique/gift-ticket.js, pos-maison.js).
   * Comme le duplicata, rien n'est écrit : le seul effet est le papier. */
  function giftApi() { var K = window.KiwiReceipt; return (K && K.ext && K.ext.gift) || null; }
  /* Le reçu par WhatsApp (assets/receipt-whatsapp.js) : le même ticket, sur la conversation du client si on connaît son numéro. */
  function waApi() { var K = window.KiwiReceipt; return (K && K.ext && K.ext.wa) || null; }
  try { if (document.head) { var waTag = document.createElement('script'); waTag.src = 'assets/receipt-whatsapp.js?v=2'; waTag.async = true; document.head.appendChild(waTag); } } catch (_) {}   // chargé d'ici : la coquille est au plafond de balises
  function giftOk(vertical) {
    var G = giftApi();
    return (vertical === 'boutique' || vertical === 'maison') && !!G && G.enabled();
  }
  function giftPrint(entry) {
    var K = window.KiwiReceipt, G = giftApi(), doc;
    if (!G) return Promise.resolve(null);
    try { doc = entry && entry.rc && K.fromSnapshot ? K.fromSnapshot(entry.rc) : K.build(docFrom(entry)); } catch (_) { doc = null; }
    if (!doc) { toast(tr('Ticket introuvable')); return Promise.resolve(null); }
    toast(tr('Impression du ticket cadeau…'));
    return G.print(doc).then(
      function (r) { toast(tr(r && r.ok ? 'Ticket cadeau imprimé' : "Impression échouée, le ticket n'est pas sorti")); return r; },
      function () { toast(tr("Impression échouée, le ticket n'est pas sorti")); return null; }
    );
  }

  /* La boutique n'annule pas de vente : un retour passe par l'échange ou
     l'avoir. « Réimprimer » ressort un ticket, rien de plus. */
  function canCancel(vertical) { return String(vertical) !== 'boutique'; }

  /* Seul le restaurant garde de quoi rouvrir la note : son instantané. */
  function canReopen(vertical, entry) {
    var bridge = window.KiwiRestaurantReopen;
    if (bridge && bridge.visitOpen && bridge.visitOpen(entry)) return false;   // part d'un partage en cours : la table est encore ouverte
    return vertical === 'restaurant' && !!entry.reopenSnapshot
      && Array.isArray(entry.reopenSnapshot.lines) && entry.reopenSnapshot.lines.length > 0;
  }

  function showTicket(vertical, entry) {
    var box = veil && veil.querySelector('.modal');
    if (!box || !entry) return;
    var lines = (entry.lines || []).map(function (l) {
      return '<div class="kx-rp-ticket-line"><span>' + esc((l.qty || 1) + ' × ' + (l.name || tr('Article')))
        + '</span><b>' + esc(mad(l.total || 0)) + '</b></div>';
    }).join('');
    /* Le total d'un ticket de salle compte le pourboire : sans sa ligne, le
       détail ne tombait pas juste (18 MAD d'articles pour un ticket à 23). */
    var row = function (word, amount, sum) { lines += '<div class="kx-rp-ticket-line' + (sum ? '' : ' kx-rp-tip') + '"><span>' + word + '</span><b>' + esc(amount) + '</b></div>'; };
    /* La remise aussi, quand les lignes disent le prix du rayon : 149,50 + 120 pour un ticket à 242,55. Une vente
       d'avant le 25 déc. 2026 garde ses lignes déjà remisées, elles tombent juste sans rien ajouter. */
    var cents = function (n) { return Math.round(Math.abs(+n || 0) * 100); }, off = cents(entry.discount), promo = cents(entry.promo), tip = cents(entry.tip);
    var sum = (entry.lines || []).reduce(function (s, l) { return s + cents(l.total); }, 0), cut = off + promo > 0 && Math.abs(sum - off - promo + tip - cents(entry.total)) < 2;
    if (lines && cut && promo) row(esc(entry.promoLabel || tr('Promo')), '−' + mad(promo / 100));
    if (lines && cut && off) row(tr('Remise'), '−' + mad(off / 100));
    if (lines && tip) row(tr('Pourboire'), mad(tip / 100));
    if (lines && (cut || tip)) row(tr('Total'), mad(entry.total), true);
    var cancelling = mode === 'cancel';
    var reopenBtn = canReopen(vertical, entry)
        ? '<button type="button" class="ma-btn" data-kx-rp-reopen>' + tr('Annuler et rouvrir la note') + '</button>' : '';
    var cancelBtn = canCancel(vertical) ? '<button type="button" class="ma-btn kx-rp-cancel" data-kx-rp-cancel>' + tr('Annuler la vente') + '</button>' : '';
    /* Annuler une vente : l'annulation mène, on ne propose ni réimpression ni
       facture. Réimprimer : l'ordre d'origine, l'annulation en dernier. */
    var methodBtn = canFixMethod(entry) ? '<button type="button" class="ma-btn" data-kx-rp-method>' + tr('Corriger le paiement') + '</button>' : '';
    var actions = cancelling
      ? '<button type="button" class="ma-btn" data-kx-rp-back>' + tr('Retour') + '</button>' + cancelBtn + reopenBtn
      : '<button type="button" class="ma-btn" data-kx-rp-back>' + tr('Retour') + '</button>'
        + '<button type="button" class="ma-btn" data-kx-rp-print>' + tr('Réimprimer') + '</button>'
        + (waApi() ? '<button type="button" class="ma-btn" data-kx-rp-wa>' + tr('Reçu WhatsApp') + '</button>' : '')
        + (giftOk(vertical) ? '<button type="button" class="ma-btn" data-kx-rp-gift>' + tr('Ticket cadeau') + '</button>' : '')
        + '<button type="button" class="ma-btn" data-kx-rp-invoice>' + tr('Facture PDF') + '</button>' + methodBtn + cancelBtn + reopenBtn;
    box.innerHTML = '<div class="kx-rp-head"><h3>' + esc(entry.label || entry.ref || tr('Ticket')) + '</h3>'
      + '<p>' + esc(dayLabel(entry.ts) + ' · ' + hm(entry.ts) + ' · ' + methodLabel(entry.method || entry.raw))
      + ' · ' + esc(mad(entry.onAccount || entry.total)) + '</p><p>' + tr('Ticket') + ' ' + esc(ticketNo(entry) || tr('identifiant indisponible')) + '</p></div>'
      + '<div class="kx-rp-ticket"><div class="kx-rp-ticket-lines">' + (lines || '<div class="kx-rp-ticket-line">' + tr('Détail indisponible') + '</div>') + '</div>'
      + '<div class="kx-rp-ticket-actions">' + actions + '</div></div>';
    box.setAttribute('data-kx-rp-mode', mode);
    box.querySelector('[data-kx-rp-back]').addEventListener('click', function () { open(vertical, { noFetch: true }); });
    var printBtn = box.querySelector('[data-kx-rp-print]');
    if (printBtn) printBtn.addEventListener('click', function () { close(); reprint(vertical, entry); });
    var waBtn = box.querySelector('[data-kx-rp-wa]');
    if (waBtn) waBtn.addEventListener('click', function () { close(); waApi().send(ticketDoc(entry), { phone: entry.phone, name: entry.who }); });
    var giftBtn = box.querySelector('[data-kx-rp-gift]');
    if (giftBtn) giftBtn.addEventListener('click', function () { close(); giftPrint(entry); });
    var invBtn = box.querySelector('[data-kx-rp-invoice]');
    if (invBtn) {
      invBtn.addEventListener('click', function () {
        if (!window.KiwiInvoice || typeof window.KiwiInvoice.generate !== 'function') {
          toast(tr('Module facture non disponible'));
          return;
        }
        var m = merchant();
        var saleObj = {
          saleId: entry.saleId || (window.KiwiLive && window.KiwiLive.saleIdFor && window.KiwiLive.saleIdFor(entry, m)) || '',
          id: entry.saleId || (window.KiwiLive && window.KiwiLive.saleIdFor && window.KiwiLive.saleIdFor(entry, m)) || '',
          ref: entry.ref || '',
          label: entry.label || '',
          ts: entry.ts || Date.now(),
          amount: entry.total || 0,
          total: entry.total || 0,
          method: entry.method || entry.raw || 'cash',
          lines: entry.lines || [],
        };
        window.KiwiInvoice.generate(saleObj, 'pdf');
      });
    }
    var fixBtn = box.querySelector('[data-kx-rp-method]');
    if (fixBtn) fixBtn.addEventListener('click', function () { showMethod(vertical, entry); });
    var cancel = box.querySelector('[data-kx-rp-cancel]');
    if (!cancel) { /* boutique : pas d'annulation */ }
    else if (!entry.saleId) {
      cancel.disabled = true;
      cancel.title = tr('Synchronisation de la vente en cours');
    } else cancel.addEventListener('click', function () { askOwner(vertical, entry, false); });
    var reopen = box.querySelector('[data-kx-rp-reopen]');
    if (reopen) {
      if (!entry.saleId) reopen.disabled = true;
      else reopen.addEventListener('click', function () { askOwner(vertical, entry, true); });
    }
  }

  /* Accords du patron (assets/owner-approval.js) : quand il l'a demandé, son
     téléphone accepte l'annulation ; sinon, ou sans réponse, le code manager. */
  function askOwner(vertical, entry, reopening) {
    var ask = { kind: 'cancel-sale', ref: String(entry.saleId || ''), handled: false,
      label: (entry.label || entry.ref || tr('Ticket')) + ' · ' + methodLabel(entry.method || entry.raw),
      amountCents: Math.round((Number(entry.total) || 0) * 100),
      onApproved: function (grant) { showPin(vertical, entry, reopening, grant); },
      onFallback: function () { showPin(vertical, entry, reopening); },
      onCancel: function () { showTicket(vertical, entry); } };
    try { document.dispatchEvent(new CustomEvent('kiwi-owner-approval', { detail: ask })); } catch (_) {}
    if (!ask.handled) showPin(vertical, entry, reopening);
  }

  function showPin(vertical, entry, reopening, grant, noShift) {
    if (!canCancel(vertical)) return;
    /* Un gérant ou un propriétaire tient la caisse : sa preuve de poste remplace
       le code (assets/staff-perms-till.js, événement kiwi-shift-code). */
    var shift = { code: '', name: '' };
    if (!grant && !noShift) try { document.dispatchEvent(new CustomEvent('kiwi-shift-code', { detail: shift })); } catch (_) {}
    var box = veil && veil.querySelector('.modal');
    if (!box) return;
    var bridge = window.KiwiRestaurantReopen;
    var originalTable = reopening && bridge && bridge.originalTable ? bridge.originalTable(entry) : '';
    var free = reopening && bridge && bridge.freeTables ? bridge.freeTables(originalTable) : [];
    var candidates = (free || []).slice();
    if (originalTable && candidates.indexOf(originalTable) < 0) candidates.push(originalTable);
    var tableOptions = candidates.map(function (table) {
      var occupied = free.indexOf(table) < 0;
      return '<option value="' + esc(table) + '"' + (table === originalTable && !occupied ? ' selected' : '')
        + '>' + esc(tr('Table ' + table + (occupied ? ' · occupée / reprise existante' : ''))) + '</option>';
    }).join('');
    box.innerHTML = '<div class="kx-rp-head"><h3>' + tr(reopening ? 'Annuler et rouvrir la note' : 'Confirmer l’annulation') + '</h3>'
      + '<p>' + esc((entry.label || entry.ref || tr('Ticket')) + ' · ' + methodLabel(entry.method || entry.raw) + ' · ' + mad(entry.total))
      + '<br>' + tr('Ticket') + ' ' + esc(entry.saleId ? ticketNo(entry) : tr('identifiant indisponible'))
      + '<br>' + (grant ? esc(tr('Accepté par {x}. Confirmez l’annulation.').replace('{x}', (grant.actor && grant.actor.name) || tr('le patron')))
        : shift.code ? esc(tr('Validé par {x}, responsable en poste. Confirmez l’annulation.').replace('{x}', shift.name || tr('le responsable')))
        : tr('Entrez le code manager à 4 chiffres. Cette annulation sera journalisée avec votre nom, le ticket et le montant.')) + '</p></div>'
      + '<div class="kx-rp-pin">' + (grant || shift.code ? '' : '<input data-kx-rp-pin inputmode="numeric" maxlength="4" autocomplete="off" type="password">')
      + (reopening ? '<p>' + tr('Table pour la note rouverte') + '</p><select data-kx-rp-table>'
        + tableOptions + '</select><p class="kx-rp-error" data-kx-rp-occupied>'
        + (free.indexOf(originalTable) < 0 ? tr('table occupée · rouvrir sur une autre table') : '') + '</p>' : '')
      + '<div class="kx-rp-error" data-kx-rp-error></div><div class="kx-rp-ticket-actions">'
      + '<button type="button" class="ma-btn" data-kx-rp-back>' + tr('Retour') + '</button>'
      + '<button type="button" class="ma-btn kx-rp-cancel" data-kx-rp-confirm>'
      + tr(reopening ? 'Annuler et rouvrir' : 'Annuler définitivement') + '</button></div></div>';
    var input = box.querySelector('[data-kx-rp-pin]');
    if (input) input.setAttribute('aria-label', tr('Code manager à 4 chiffres'));
    var tableSelect = box.querySelector('[data-kx-rp-table]');
    if (tableSelect) tableSelect.setAttribute('aria-label', tr('Table pour la note rouverte'));
    var error = box.querySelector('[data-kx-rp-error]');
    var confirm = box.querySelector('[data-kx-rp-confirm]');
    box.querySelector('[data-kx-rp-back]').addEventListener('click', function () { showTicket(vertical, entry); });
    function submit() {
      if (!grant && !shift.code && !/^\d{4}$/.test(input.value)) { error.textContent = tr('Entrez le code manager à 4 chiffres.'); return; }
      var picked = reopening && box.querySelector('[data-kx-rp-table]');
      if (reopening && (!picked || !picked.value)) { error.textContent = tr('Choisissez une table libre.'); return; }
      confirm.disabled = true; error.textContent = '';
      var how = grant ? { ownerApproval: grant.id } : {};
      cancelSale(entry, grant ? '' : (shift.code || input.value), reopening ? Object.assign(how, { reopen: true, table: picked.value,
        covers: Number(entry.reopenSnapshot && entry.reopenSnapshot.covers) || 1 }) : how).then(function (result) {
        if (reopening && result.floorPending) {
          confirm.disabled = false;
          error.textContent = tr('Vente annulée au serveur, mais la salle n’a pas confirmé la note rouverte. N’encaissez pas; réessayez la reprise.');
          return;
        }
        if (reopening && !(bridge && bridge.apply && bridge.apply(result, entry))) {
          confirm.disabled = false;
          error.textContent = tr('Vente annulée au serveur, note non restaurée ici. N’encaissez pas à nouveau; réessayez la reprise.');
          return;
        }
        serverDay[String(vertical)] = (serverDay[String(vertical)] || []).filter(function (e) { return e.saleId !== entry.saleId; });
        close();
        try { document.dispatchEvent(new CustomEvent('kiwi-sales-voided', { detail: { refs: [entry.ref], ids: [entry.saleId], merchant: merchant() } })); } catch (_) {}
        if (reopening) {
          try { document.dispatchEvent(new CustomEvent('kiwi-sale-reopened', { detail: { ...result, entry: entry } })); } catch (_) {}
          toast(tr('Note rouverte · Table ' + result.table + ' · ' + mad(entry.total)));
        } else toast(tr('Vente annulée · ' + (entry.ref || '') + ' · ' + mad(entry.total)));
      }).catch(function (err) {
        confirm.disabled = false;
        /* La preuve de poste n'a pas suffi (expirée, droit retiré) : le pavé, comme avant. */
        if (shift.code && err && /^(shift-expired|bad-pin|manager-required|forbidden-till|permission-denied)$/.test(err.code || '')) { showPin(vertical, entry, reopening, null, true); return; }
        error.textContent = tr(err && err.code === 'owner-approval-invalid' ? 'L’accord du patron a expiré. Refaites la demande.'
          : err && err.code === 'bad-pin' ? 'Code manager incorrect.'
          : err && err.code === 'manager-required' ? 'Code manager requis. Un manager doit valider l’annulation.'
          : err && err.code === 'table-occupied' ? 'table occupée · rouvrir sur une autre table'
          : err && err.code === 'sale-not-current-business-day' ? 'Seules les ventes du jour peuvent rouvrir une note.'
          : err && err.code === 'sale-too-old' ? 'Cette vente est trop ancienne pour être annulée en caisse.'
          : err && err.code === 'already-cancelled' ? 'Cette vente est déjà annulée.'
          : err && err.code === 'sale-has-collections' ? 'Cette livraison a déjà des encaissements. Remboursez les reçus concernés avant de demander une correction au gérant.'
          : err && err.code === 'sale-has-refunds' ? 'Cette vente a déjà été remboursée ou transformée en avoir : l’annuler retirerait cet argent deux fois.'
          : err && err.code === 'gift-card-used' ? 'Cette carte cadeau a déjà servi : sa vente ne s’annule plus.' : err && err.code === 'gift-card-unresolved' ? 'Carte cadeau non reconnue. Annulez d’abord la carte dans « Avoirs », puis sa vente.'
          : err && err.code === 'visit-still-open' ? 'Cette table sert encore. Rouvrez la note sur la même table, ou annulez seulement la vente.'
          : err && err.code === 'floor-table-required' ? 'Cette table n’est plus dans la salle. Choisissez-en une autre.'
          : err && /^(table-visit-required|visit-not-payment-closed)$/.test(err.code || '') ? 'La table de cette vente ne peut pas être rouverte. Annulez la vente, puis refaites la note.'
          : err && err.code ? 'Le serveur n’a pas pu enregistrer l’annulation. Rien n’a changé, réessayez dans un instant.'
          : 'Annulation impossible. Vérifiez la connexion et réessayez.');
      });
    }
    confirm.addEventListener('click', submit);
    if (input) input.addEventListener('keydown', function (e) { if (e.key === 'Enter') submit(); });
    setTimeout(function () { try { (input || confirm).focus(); } catch (_) {} }, 0);
  }

  /* ── CORRIGER LE PAIEMENT ─────────────────────────────────────────────────
   * Un ticket encaissé « carte » que la cliente a payé en espèces (ou
   * l'inverse) : même numéro, mêmes articles, même montant, seul le mode
   * change, au serveur (functions/api/sale/method.js, journalisé avec le nom du
   * responsable) puis dans le journal de cette caisse, pour que le tiroir et le
   * Z disent la même chose que le tableau de bord. Ventes du jour, paiement
   * unique en espèces, carte ou virement ; jamais un chèque, un crédit, une
   * livraison ni un paiement partagé. Le code manager est demandé comme pour
   * une annulation : passer des espèces en carte, c'est vider un tiroir. */
  var FIXABLE = { cash: 'Espèces', card: 'Carte', transfer: 'Virement' };
  var TO_SERVER = { cash: 'cash', 'espèces': 'cash', especes: 'cash', card: 'card', carte: 'card', transfer: 'transfer', virement: 'transfer' };
  /* Le restaurant passe `method` (cash, card…) ; la boutique et la Maison passent
     le mot de leur journal dans `raw` (« carte », « espèces »). */
  function fixMethodOf(entry) { return TO_SERVER[String((entry && (entry.method || entry.raw)) || '').trim().toLowerCase()] || ''; }
  function canFixMethod(entry) {
    if (!real() || !entry || !entry.saleId || !fixMethodOf(entry)) return false;
    if (Array.isArray(entry.parts) && entry.parts.filter(function (p) { return p && +(p.amount != null ? p.amount : p.amountCents) > 0; }).length > 1) return false;
    return sameBusinessDay(+entry.ts || 0, Date.now()) && (+entry.total || 0) > 0;
  }
  function postMethod(entry, method, pin) {
    return fetch('/api/sale/method', {
      method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ merchant: merchant(), id: entry.saleId, method: method, pin: pin || '', source: 'cashier' }),
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok || !j.ok) { var err = new Error((j && j.error) || 'method-failed'); err.code = j && j.error; throw err; }
        return j;
      });
    });
  }
  function showMethod(vertical, entry, noShift) {
    var box = veil && veil.querySelector('.modal');
    var from = fixMethodOf(entry);
    if (!box || !from) return;
    var shift = { code: '', name: '' };
    if (!noShift) try { document.dispatchEvent(new CustomEvent('kiwi-shift-code', { detail: shift })); } catch (_) {}
    var picked = '';
    var chips = Object.keys(FIXABLE).map(function (m) {
      return '<button type="button" class="kx-rp-mchip" data-kx-rp-m="' + m + '" aria-pressed="false"' + (m === from ? ' disabled' : '') + '>'
        + esc(tr(FIXABLE[m])) + '</button>';
    }).join('');
    box.innerHTML = '<div class="kx-rp-head"><h3>' + tr('Corriger le paiement') + '</h3>'
      + '<p>' + esc((entry.label || entry.ref || tr('Ticket')) + ' · ' + mad(entry.total) + ' · ' + tr('encaissé') + ' ' + methodLabel(from))
      + '<br>' + tr('Ticket') + ' ' + esc(ticketNo(entry)) + ' · ' + tr('le numéro et le montant ne changent pas.') + '</p></div>'
      + '<div class="kx-rp-pin"><p class="kx-rp-label">' + tr('Payé en réalité') + '</p><div class="kx-rp-methods" role="group">' + chips + '</div>'
      + (shift.code ? '<p class="kx-rp-label">' + esc(tr('Validé par {x}, responsable en poste.').replace('{x}', shift.name || tr('le responsable'))) + '</p>'
        : '<p class="kx-rp-label">' + tr('Code manager') + '</p><input data-kx-rp-pin inputmode="numeric" maxlength="4" autocomplete="off" type="password">')
      + '<div class="kx-rp-error" data-kx-rp-error></div><div class="kx-rp-ticket-actions">'
      + '<button type="button" class="ma-btn" data-kx-rp-back>' + tr('Retour') + '</button>'
      + '<button type="button" class="ma-btn kx-rp-go-fix" data-kx-rp-confirm disabled>' + tr('Corriger') + '</button></div></div>';
    var input = box.querySelector('[data-kx-rp-pin]');
    if (input) input.setAttribute('aria-label', tr('Code manager à 4 chiffres'));
    var error = box.querySelector('[data-kx-rp-error]');
    var confirm = box.querySelector('[data-kx-rp-confirm]');
    box.querySelector('[data-kx-rp-back]').addEventListener('click', function () { showTicket(vertical, entry); });
    Array.prototype.forEach.call(box.querySelectorAll('[data-kx-rp-m]'), function (chip) {
      chip.addEventListener('click', function () {
        picked = chip.getAttribute('data-kx-rp-m');
        Array.prototype.forEach.call(box.querySelectorAll('[data-kx-rp-m]'), function (c) { c.setAttribute('aria-pressed', c === chip ? 'true' : 'false'); });
        confirm.disabled = false;
        confirm.textContent = tr('Corriger en') + ' ' + tr(FIXABLE[picked]).toLowerCase();
        error.textContent = '';
        if (input) try { input.focus(); } catch (_) {}
      });
    });
    function submit() {
      if (!picked) { error.textContent = tr('Choisissez comment la vente a été payée.'); return; }
      if (!shift.code && !/^\d{4}$/.test(input.value)) { error.textContent = tr('Entrez le code manager à 4 chiffres.'); return; }
      confirm.disabled = true; error.textContent = '';
      postMethod(entry, picked, shift.code || input.value).then(function (result) {
        entry.method = picked; entry.raw = picked;
        (serverDay[String(vertical)] || []).forEach(function (e) { if (e && e.saleId === entry.saleId) e.method = picked; });
        try { if (window.KiwiPosSale && window.KiwiPosSale.setMethod) window.KiwiPosSale.setMethod(vertical, entry.saleId, entry.ref, picked); } catch (_) {}
        try { document.dispatchEvent(new CustomEvent('kiwi-sale-method', { detail: { rows: [{ id: entry.saleId, ref: entry.ref || '', ts: entry.ts, method: picked }], merchant: merchant() } })); } catch (_) {}
        close();
        toast(tr('Paiement corrigé') + ' · ' + (ticketNo(entry) || '') + ' · ' + tr(FIXABLE[picked]) + ' · ' + mad(entry.total));
        return result;
      }).catch(function (err) {
        confirm.disabled = false;
        if (shift.code && err && /^(shift-expired|bad-pin|manager-required|forbidden-till|permission-denied)$/.test(err.code || '')) { showMethod(vertical, entry, true); return; }
        error.textContent = tr(err && err.code === 'bad-pin' ? 'Code manager incorrect.'
          : err && (err.code === 'manager-required' || err.code === 'permission-denied') ? 'Code manager requis. Un manager doit valider la correction.'
          : err && err.code === 'sale-not-current-business-day' ? 'Seules les ventes du jour se corrigent à la caisse.'
          : err && err.code === 'split-payment' ? 'Un paiement partagé ne se corrige pas ici.'
          : err && err.code === 'sale-has-refunds' ? 'Cette vente a déjà un retour ou un avoir : son paiement ne se corrige plus.'
          : err && err.code === 'already-cancelled' ? 'Cette vente est déjà annulée.'
          : err && err.code === 'sale-changed' ? 'La vente vient de changer. Rouvrez-la et réessayez.'
          : err && err.code === 'owner-approval-required' ? 'Le patron valide lui-même ce montant : il corrige depuis son tableau de bord.'
          : 'Correction impossible. Vérifiez la connexion et réessayez.');
      });
    }
    confirm.addEventListener('click', submit);
    if (input) input.addEventListener('keydown', function (e) { if (e.key === 'Enter') submit(); });
    setTimeout(function () { try { (box.querySelector('[data-kx-rp-m]:not([disabled])') || confirm).focus(); } catch (_) {} }, 0);
  }

  function open(vertical, opts) {
    /* Un redessin interne ({ noFetch }) garde le mode en cours ; toute
       ouverture venue d'un bouton le fixe : « cancel » ou, par défaut, « reprint ». */
    if (opts && opts.mode) mode = opts.mode === 'cancel' ? 'cancel' : 'reprint';
    else if (!opts || !opts.noFetch) mode = 'reprint';
    if (!canCancel(vertical)) mode = 'reprint';
    var cancelling = mode === 'cancel';
    css();
    if (!veil) {
      veil = document.createElement('div');
      veil.className = 'modal-veil';
      veil.id = 'kx-rp-veil';
      veil.innerHTML = '<div class="modal" role="dialog" aria-modal="true"></div>';
      veil.addEventListener('click', function (e) { if (e.target === veil) close(); });
      document.body.appendChild(veil);
    }
    var box = veil.querySelector('.modal');
    box.setAttribute('aria-label', tr(cancelling ? 'Annuler une vente' : 'Réimprimer un ticket'));
    box.setAttribute('data-kx-rp-mode', mode);
    var list = rows(vertical);

    var body = '';
    if (list.length) {
      /* Un en-tête quand le jour change, et pas une ligne de plus. La liste
       * étant déjà triée du plus récent au plus ancien, les jours sortent
       * groupés d'eux-mêmes — il n'y a rien à regrouper, juste à annoncer. */
      var day = null;
      list.forEach(function (e, i) {
        var lab = dayLabel(e.ts);
        if (lab !== day) { day = lab; body += '<div class="kx-rp-day">' + esc(lab) + '</div>'; }
        /* Comme Remboursement (owner, 2026-11-10) : le moyen de paiement en
           pastille, une ligne de détail, le montant, un chevron. */
        var m = String(e.method || '').toLowerCase(), kind = m === 'cash' || m === 'espèces' || m === 'especes' ? 'cash' : m === 'card' || m === 'carte' ? 'card' : 'other';
        var meta = hm(e.ts) + ' · ' + methodLabel(e.method || e.raw) + ' · ' + (ticketNo(e) || 'sans numéro');
        body += '<button type="button" class="kx-rp-row" data-kx-rp="' + i + '" data-kx-rp-q="' + esc(((e.label || '') + ' ' + meta + ' ' + mad(e.onAccount || e.total)).toLowerCase()) + '">'
          + '<span class="kx-rp-ic kx-rp-ic--' + kind + '"><i data-icon="' + (kind === 'cash' ? 'payments' : kind === 'card' ? 'credit_card' : 'account_balance_wallet') + '"></i></span>'
          + '<span class="kx-rp-m"><span class="kx-rp-l">' + esc(e.label || 'Vente') + '</span>'
          + '<span class="kx-rp-r">' + esc(meta) + '</span></span>'
          + '<span class="kx-rp-a">' + esc(mad(e.onAccount || e.total)) + '</span><i class="kx-rp-go" data-icon="chevron_right"></i></button>';
      });
    } else {
      /* Dire POURQUOI c'est vide. « Aucun ticket » laisserait croire à une
       * panne le soir d'une bonne journée, alors qu'il s'agit d'une fenêtre. */
      body = cancelling
        ? '<div class="kx-rp-empty">Aucune vente à annuler sur ce terminal.</div>'
        : '<div class="kx-rp-empty">Aucun ticket à ressortir sur ce terminal.<br>'
        + 'La liste tient les ventes du jour, et celles des jours précédents dont '
        + 'le ticket a été gardé.</div>';
    }

    box.innerHTML = '<div class="kx-rp-head"><h3>' + tr(cancelling ? 'Annuler une vente' : 'Réimprimer un ticket') + '</h3>'
      + (cancelling
        ? '<p>' + tr('Choisissez la vente à annuler. Un code manager à 4 chiffres est demandé, et l’annulation est journalisée.') + '</p>'
        : '<p>' + tr('Les ventes encaissées sur ce terminal. Le duplicata garde le numéro '
          + 'et l\'heure d\'origine, et porte la mention « duplicata ».') + '</p>') + '</div>'
      + (list.length > 4 ? `<label class="kx-rp-search"><i data-icon="search"></i><input type="search" data-kx-rp-q autocomplete="off" spellcheck="false"
        placeholder="${tr('Rechercher, table, montant, réf')}" aria-label="${tr('Rechercher une transaction')}"></label>` : '')
      + '<div class="kx-rp-list">' + body + '</div>'
      /* « Imprimer la liste » à gauche, « Fermer » à droite, et seulement quand
         il y a quelque chose à imprimer : un bouton qui sort une feuille vide
         est un bouton qu'on n'ose plus toucher. */
      + '<div class="kx-rp-foot">'
      + (list.length && !cancelling ? '<button type="button" class="ma-btn kx-rp-all" data-kx-rp-all>' + ICON
        + '<span>' + tr('Imprimer la liste') + '</span></button>' : '')
      + '<button type="button" class="ma-btn" data-kx-rp-close>' + tr('Fermer') + '</button></div>';

    box.querySelectorAll('[data-kx-rp]').forEach(function (b) {
      b.addEventListener('click', function () {
        var e = list[+b.getAttribute('data-kx-rp')];
        showTicket(vertical, e);
      });
    });
    /* La recherche masque les lignes, elle ne redessine rien ; un jour sans
       ligne visible cache son en-tête. */
    var q = box.querySelector('input[data-kx-rp-q]');
    if (q) q.addEventListener('input', function () {
      var v = q.value.trim().toLowerCase(), head = null, seen = false;
      box.querySelectorAll('.kx-rp-list > *').forEach(function (el) {
        if (el.classList.contains('kx-rp-day')) { if (head) head.hidden = !seen; head = el; seen = false; return; }
        el.hidden = !!v && String(el.getAttribute('data-kx-rp-q') || '').indexOf(v) < 0;
        if (!el.hidden) seen = true;
      });
      if (head) head.hidden = !seen;
    });
    var x = box.querySelector('[data-kx-rp-close]');
    if (x) x.addEventListener('click', close);
    var all = box.querySelector('[data-kx-rp-all]');
    if (all) all.addEventListener('click', function () { close(); printList(list); });

    veil.classList.add('is-open');
    if (window.lucide) try { window.lucide.createIcons(); } catch (_) {}

    /* La journée du commerce, demandée APRÈS l'ouverture. Si elle apporte
       quelque chose que ce comptoir ne connaissait pas, on redessine — une
       seule fois, et seulement si le panneau est encore ouvert. */
    if (!opts || !opts.noFetch) {
      var before = list.length;
      fetchDay(vertical).then(function () {
        if (!veil || !veil.classList.contains('is-open')) return;
        /* Even with the same row count, the server may have supplied the id
           that turns a local receipt into a cancellable sale. */
        open(vertical, { noFetch: true });
      });
    }
  }

  /* ── le bouton ───────────────────────────────────────────────────────────
   * Même recette que « Rafraîchir » : on se pose avant #xx-lock en copiant sa
   * classe. Idempotent — repasser sur un écran déjà servi ne fait rien. */
  function mount(root, vertical) {
    if (!root || !real()) return null;
    if (root.querySelector('.kx-reprint')) return null;
    css();
    var lock = root.querySelector('button[id$="-lock"]');
    if (!lock || !lock.parentNode) return null;

    var b = document.createElement('button');
    b.type = 'button';
    b.className = ((lock.className || '').replace(/\bkx-reprint\b/g, '').trim() + ' kx-reprint').trim();
    b.title = tr("Ressortir un ticket déjà encaissé, avec son numéro d'origine");
    b.setAttribute('aria-label', tr('Réimprimer un ticket'));
    b.innerHTML = ICON + '<span>' + tr('Réimprimer') + '</span>';
    b.addEventListener('click', function () { open(vertical); });
    lock.parentNode.insertBefore(b, lock);
    return b;
  }

  window.KiwiPosReprint = {
    mount: mount, open: open, openCancel: function (vertical) { return open(vertical, { mode: 'cancel' }); }, rows: rows, docFrom: docFrom,
    reprint: reprint, giftPrint: giftPrint, printList: printList, provide: provide, cancelSale: cancelSale,
  };
})();
