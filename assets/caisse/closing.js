/* Owner: caisse shift close counting pane.
 * Exposes the classic global function declarations below.
 * Requires caisse-app.js shared lexical state and the accounting/floor/kitchen
 * declarations. No startup effects; load before caisse-app.js initializers.
 */


    /* La clôture sur le kit (étape 4 (7), §18.9). Drapeau allumé, Clôturer
       ouvre <k-cash-count> dans une feuille de comptage (k-sheet size count) au
       lieu de la fenêtre livrée. renderCloture() tourne d'abord, fenêtre gardée
       fermée : il calcule l'attendu et le total carte de Kiwi comme avant. Le
       comptage rend le compté, le motif de l'écart hors tolérance et le total
       carte du terminal ; la caisse les pose dans les champs livrés
       (#clo-count, #clo-card-z) et appelle closeRegister() : rapport, Z,
       événement de caisse et fin de poste restent les livrés. Le motif part
       avec l'événement de clôture (gapReason, cash_session_events.gap_reason).
       Billet par billet ou le total tapé : les deux se font dans la feuille.
       « Voir le détail de la journée » rouvre la fenêtre livrée, déjà remplie. */
    /* closeGapReason et tillKitCount sont déclarés avec registerClosed, plus bas,
       là où closeRegisterSteps() les lit. */
    function tillKitOpenCount() {
      if (!tillKitOn() || !customElements.get('k-cash-count') || !customElements.get('k-sheet')) return false;
      renderCloture(false);
      const tot = journalTotals();
      if (tillKitCount) tillKitCount.sheet.remove();
      const sheet = document.createElement('k-sheet');
      sheet.setAttribute('size', 'count');
      const cc = document.createElement('k-cash-count');
      cc.setAttribute('mode', 'close'); cc.setAttribute('start', 'notes');
      if (typeof blindCountSync === 'function' && blindCountSync()) cc.setAttribute('blind', '');   // comptage à l'aveugle (blind-count.js)
      sheet.appendChild(cc);
      document.body.appendChild(sheet);
      tillKitCount = { sheet, cc };
      /* comme tapé : l'écart et le rapprochement de la fenêtre se recalculent (« À saisir » restait écrit à côté du montant) */
      const put = (id, n) => { const el = $(id); el.value = String(n); el.dispatchEvent(new Event('input', { bubbles: true })); };
      sheet.addEventListener('kiwi:action', (e) => {
        const d = e.detail || {};
        if (d.action === 'k.sheet.close') { sheet.removeAttribute('open'); return; }
        const v = d.value || {};
        if (d.action === 'k.cash-count.day') {
          sheet.removeAttribute('open'); $('#cloture-modal').classList.add('is-open');
          if (v.counted != null) put('#clo-count', v.counted);
          return;
        }
        if (d.action !== 'k.cash-count.close') return;
        put('#clo-count', v.counted); put('#clo-card-z', v.cardTotal == null ? clotureCardExpected : v.cardTotal);
        closeGapReason = v.reason || null;
        sheet.removeAttribute('open');
        /* La clôture tourne encore quelques secondes (synchro du jour, Z) :
           sans la fenêtre livrée et son « Clôture en cours… », la caisse
           restait à l'écran comme si le bouton n'avait rien fait. */
        $('#cloture-modal').classList.add('is-open');
        /* Le bouton livré, pas closeRegister() nu : même code du responsable
           (KiwiAuthAct close_till, requireTillOperator) et même « Fermer quand
           même ? » hors horaires que la clôture classique (CodeRabbit #4, #186). */
        const shipped = $('#clo-close');
        if (shipped) shipped.click();
      });
      cc.cardKiwi = clotureCardExpected;
      /* Le même attendu que drawerExpected() (fenêtre de mouvement, clôture, Z) :
         sans l'argent de l'autre caisse, avec les écarts signés des passations.
         Jon's Burgers, 12 déc. 2026 : une passation à −23,20 faisait afficher
         4 121,40 ici et 4 098,20 dans le mouvement de caisse. */
      const otherTill = typeof otherTillCashCents === 'function' ? otherTillCashCents() / 100 : 0;
      cc.count = { opening: openingFloat, cashSales: Math.round((tot.cash - otherTill) * 100) / 100, cashTips: tot.cashTips, cashIn: tot.movesIn, cashOut: tot.movesOut, refundsCash: tot.cashBack,
        handoverGap: typeof handoverGapCents === 'function' ? handoverGapCents() / 100 : 0, day: true };
      sheet.setAttribute('open', '');
      return true;
    }

    
