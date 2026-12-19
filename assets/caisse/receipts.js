/* Owner: caisse receipt line projection and hardware printing.
 * Exposes the classic global function declarations below.
 * Requires caisse-app.js shared lexical state and the accounting/floor/kitchen
 * declarations. No startup effects; load before caisse-app.js initializers.
 */

    /* L'ADDITION (pré-note remise à table). Ce n'est pas un reçu : ni numéro, ni
     * ICE, ni TVA · volontairement, parce qu'elle n'est pas une pièce fiscale.
     * Elle garde donc son propre chemin.
     *
     * Ce qu'elle n'avait pas : un repli. KiwiHardware.print() rend
     * « printer-not-configured » dès qu'aucune imprimante THERMIQUE n'est jointe
     * et s'arrête là · sur un restaurant équipé d'une imprimante branchée en
     * USB sous Windows, ce bouton ne sortait donc rien du tout. KiwiPrinter sait
     * pourtant imprimer par le pilote système (browserReceipt) ; personne ne
     * l'appelait. Et le message renvoyait vers « l'imprimante dans Réglages »,
     * un écran qui n'existe pas sur la caisse. */
    function printHardwareTicket(ticket) {
      const KP = window.KiwiPrinter;
      const viaSystem = () => {
        /* browserReceipt() et non printReceipt() : la première peint le ticket
           et le donne au pilote du système, la seconde pousse de l'ESC/POS et
           échoue exactement là où on en est. Même objet en entrée. */
        if (!KP || !KP.browserReceipt) { toast((globalThis.window?.KiwiCaisseLang || { tr: s => s }).tr('Impression indisponible sur cet appareil')); return; }
        try {
          Promise.resolve(KP.browserReceipt({
            shop: ticket && ticket.title, lines: (ticket && ticket.lines) || [],
            total: ticket && ticket.total, method: ticket && ticket.method,
          })).then(
            (r) => toast(r && r.ok ? (r.via === 'pdf' ? (globalThis.window?.KiwiCaisseLang || { tr: s => s }).tr('Addition prête · imprimer ou partager le PDF') : (globalThis.window?.KiwiCaisseLang || { tr: s => s }).tr('Addition ouverte dans l\'impression système')) : (globalThis.window?.KiwiCaisseLang || { tr: s => s }).tr('Impression échouée')),
            () => toast((globalThis.window?.KiwiCaisseLang || { tr: s => s }).tr('Impression échouée'))
          );
        } catch (_) { toast((globalThis.window?.KiwiCaisseLang || { tr: s => s }).tr('Impression échouée')); }
      };
      if (!window.KiwiHardware) { viaSystem(); return; }
      Promise.resolve(window.KiwiHardware.print(ticket)).then(function (res) {
        if (res && res.printed) toast((globalThis.window?.KiwiCaisseLang || { tr: s => s }).tr('Addition imprimée'));
        else if (res && res.mock) toast((globalThis.window?.KiwiCaisseLang || { tr: s => s }).tr('Aperçu de démonstration, aucun ticket physique imprimé'));
        else viaSystem();
      }, viaSystem);
    }
    /* L'ADDITION, MISE EN PAGE. Le même en-tête que le reçu (logo, enseigne,
     * adresse, téléphone), les lignes avec leurs quantités, le total à payer
     * et un bandeau « CECI N'EST PAS UN REÇU » : assets/receipt-prebill.js,
     * chargé au premier tirage. Sans lignes, l'ancienne
     * addition reste le repli (printHardwareTicket). */
    /* Sans options : le reçu prend l'enseigne du commerce (getBusiness), comme receiptOpts() le faisait pour un vrai commerce. */
    function printPreBill(ticket) {
      const lines = (() => { try { return currentSaleLines(); } catch (_) { return []; } })();
      if (!lines.length) { printHardwareTicket(ticket); return; }
      const say = (k) => toast((globalThis.window?.KiwiCaisseLang || { tr: s => s }).tr(k));
      const total = parseFloat(String((ticket && ticket.total) || '').replace(/[^\d.,-]/g, '').replace(',', '.'));
      import(new URL('assets/receipt-prebill.js?v=3', document.baseURI).href)
        .then((m) => m.printPreBill({ lines, total, opts: {}, label: ticket && ticket.title }))
        .then((r) => {
          if (!r || !r.ok) { say('Impression échouée'); return; }
          say(r.via === 'browser' ? 'Addition ouverte dans l\'impression système'
            : r.via === 'pdf' ? 'Addition prête · imprimer ou partager le PDF' : 'Addition imprimée');
        }, () => printHardwareTicket(ticket));
    }
    /* Itemised lines for the receipt of the sale being tendered (non-split).
       Table → generateOrder; vente rapida → the cart. */
    /* La famille d'un plat, en clair ("Tajines", "Boissons"). Elle voyage avec
       la ligne jusqu'au rapport de fin de journée, qui regroupe les ventes par
       famille puis par plat. Résolue au moment de l'encaissement, par identifiant
       d'abord (fiable) puis par nom (les parts d'addition partagée ne portent que
       le libellé). Vide si on ne sait pas : le rapport la repêchera dans la carte,
       et il vaut mieux un plat non classé qu'un plat mal classé. */
    function lineCat(id, name) {
      const m = menuLineFind(x => (id && x.id === id) || (name && x.name === name));
      return (m && catLabels[m.cat]) || '';
    }
    /* L'identifiant du plat voyage avec la ligne. Sans lui, le moteur de
       recettes ne sait pas quoi chercher : il reçoit "Tajine poulet citron"
       et n'a qu'une table indexée par it_3. Toute vente était donc muette
       pour le stock · aucun gramme de poulet ne sortait jamais des livres. */
    function formulaPartSupplement(parent, part) {
      /* New remote orders carry this server-authoritative field. Local orders
         carry the same value from the published formula. The catalogue lookup
         keeps already-open legacy tickets itemised after a hot update. */
      if (part && Object.prototype.hasOwnProperty.call(part, 'formulaExtra')) {
        return Math.max(0, +part.formulaExtra || 0);
      }
      const item = (carteState.formulaItems || []).find(candidate => String(candidate.id) === String(parent && parent.id))
        || menuItems.find(candidate => String(candidate.id) === String(parent && parent.id));
      const slots = item && item.formula && Array.isArray(item.formula.slots) ? item.formula.slots : [];
      const slot = slots.find(candidate => String(candidate.id || '') === String((part && part.formulaSlotId) || ''));
      const choice = slot && Array.isArray(slot.choices)
        ? slot.choices.find(candidate => String(candidate.itemId || '') === String((part && part.id) || '')) : null;
      return Math.max(0, +(choice && choice.extra) || 0);
    }

    function receiptLinesFromOrder(lines) {
      const source = Array.isArray(lines) ? lines.filter(Boolean) : [];
      const partsOf = formulaPartsOf(source);
      return source.filter(line => line.kind !== 'formula-part').map(line => {
        const qty = Math.max(1, +line.qty || 1);
        const total = line.total != null ? +line.total || 0 : (+line.price || +line.unitPrice || 0) * qty;
        const out = {
          itemId: line.id || line.itemId || '', name: lineLabel(line),
          baseName: line.baseName || line.name, qty,
          total, cat: lineCat(line.id || line.itemId, line.name),
          kind: line.kind || '', formulaUid: line.formulaUid || '',
          promo: line.promo || null,
        }; if (+line.offered > 0) Object.assign(out, { offered: +line.offered, offeredBy: String(line.offeredBy || '') });
        /* Les options choisies suivent la ligne jusqu'au stock : par leur
           identifiant quand la caisse les a posées, sinon par le texte
           « Groupe : Choix » d'une commande venue du serveur ou d'OrderPro. */
        const optionIds = (Array.isArray(line.opts) ? line.opts : []).map(o => String((o && o.c) || '')).filter(Boolean);
        if (optionIds.length) out.optionIds = optionIds;
        else if (line.options) out.optionText = String(line.options);
        if (line.kind === 'formula') {
          const parts = partsOf.get(line) || [];
          const saved = Array.isArray(line.formulaChoices) ? line.formulaChoices : [];
          out.formulaChoices = (parts.length ? parts.map(part => {
            const partQty = Math.max(1, +part.qty || qty);
            const unit = formulaPartSupplement(line, part);
            return { name: lineLabel(part), qty: partQty, total: unit * partQty, itemId: String(part.id || '') };
          }) : saved.map(choice => Object.assign({
            name: String((choice && choice.name) || 'Choix'),
            qty: Math.max(1, +(choice && choice.qty) || qty),
            total: Math.max(0, +(choice && choice.total) || 0),
            /* Le composant garde son article : sans lui la formule ne sort rien. */
          }, choice && (choice.itemId || choice.i) ? { itemId: String(choice.itemId || choice.i) } : null)));
        }
        return out;
      });
      function formulaPartsOf(source) {
        /* Chaque composant va à sa formule par formulaUid. Si deux formules
           partagent un uid, ou qu'un composant n'en trouve aucune, l'uid ne dit
           plus rien : le composant va à la formule qui le précède, l'ordre où la
           caisse les a posés (Pasta Corner #94, 5 déc. 2026 : trois plats sous
           le premier après une reprise). */
        const formulas = source.filter(line => line.kind === 'formula');
        const uids = formulas.map(line => String(line.formulaUid || ''));
        const byUid = uids.every((uid, i) => uid && uids.indexOf(uid) === i)
          && source.every(part => part.kind !== 'formula-part' || uids.includes(String(part.formulaUid || '')));
        const partsOf = new Map(formulas.map(line => [line, []]));
        let current = null;
        source.forEach(line => {
          if (line.kind === 'formula') current = line;
          else if (line.kind === 'formula-part') {
            const owner = byUid ? formulas[uids.indexOf(String(line.formulaUid || ''))] : current;
            if (owner) partsOf.get(owner).push(line);
          }
        });
        return partsOf;
      }
    }

    function currentSaleLines() {
      if (mode === 'vrap') return receiptLinesFromOrder(cart);
      if (selectedId && tables[selectedId]) {
        const source = Object.prototype.hasOwnProperty.call(tableOrders, selectedId)
          ? tableOrders[selectedId] : generateOrder(selectedId, tables[selectedId]);
        return receiptLinesFromOrder(source);
      }
      return [];
    }
    

    /* `num` est le compteur de CETTE caisse ; le client, la cuisine et le
       tableau lisent le numéro du serveur. L'écran ne montre jamais le premier
       à la place du second (carte « 26 », addition « #25 », 19 déc. 2026). */
    function ticketNoOf(num) {
      const o = kdsOrders.find(x => x.num === num);
      if (o && o.opNum == null && o.canonicalNumberPromise) return 'L' + String(o.num);   /* parti, pas encore numéroté */
      return o ? ticketNo(o) : String(num);
    }
    /* Le numéro du serveur arrive un instant après l'envoi : on l'attend avant
       de l'annoncer, sinon c'est un numéro local, qui porte son « L ». */
    function whenNumbered(order, say) {
      const tell = () => say(order.opNum == null ? 'L' + String(order.num) : ticketNo(order));
      Promise.race([Promise.resolve(order.canonicalNumberPromise).catch(() => null),
        new Promise(done => setTimeout(done, 2500))]).then(tell);
    }
