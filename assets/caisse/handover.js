/* Owner: caisse cashier handover and accounting API helpers.
 * Exposes the classic global function declarations below.
 * Requires caisse-app.js shared lexical state and the accounting/floor/kitchen
 * declarations. No startup effects; load before caisse-app.js initializers.
 */


    /* ===========================================================
       PASSATION DE CAISSE · cashier shift handover
       -----------------------------------------------------------
       Two cashiers share a business day. At the shift change the
       OUTGOING cashier counts the drawer; the INCOMING cashier
       recounts to verify; only when the two counts agree does the
       handover go through. Both names land on a printable "bon de
       passation" so any end-of-day shortfall is bracketed to the
       right poste · the mutual count IS the control (no manager PIN).
       =========================================================== */
    function cashierInitials(name) {
      return (name || '?').trim().split(/\s+/)
             .map(w => w[0] || '').join('').slice(0, 2).toUpperCase();
    }
    function fmtEcart(e) {
      e = money(e);
      if (e === 0) return '0 MAD';
      return (e > 0 ? '+ ' : '− ') + fmtMAD(Math.abs(e));
    }
    function pad2HO(n) { return String(n).padStart(2, '0'); }
    function durHO(min) { const h = Math.floor(min / 60), m = min % 60; return h > 0 ? `${h}h ${pad2HO(m)}` : `${m} mn`; }   // le format de fmtDur, tenu ici

    /* Roll up journal + cash movements for ONE poste (entries since `sinceMs`). */
    function posteRollup(sinceMs) {
      return rollupLedger(sinceMs);
    }

    /* Apply the live cashier identity to the sidebar card. */
    function renderCashierCard() {
      const nameEl = document.querySelector('.cashier-name');
      const roleEl = document.querySelector('.cashier-role');
      if (nameEl) nameEl.textContent = currentCashier.name;
      if (roleEl) roleEl.textContent = currentCashier.role
        + (handovers.length > 0 ? ' · poste ' + (handovers.length + 1) : '');
    }

    
    /* The pill only means something once the till is paired: until then it
       hid a dead control (tap → "must be paired first"). Once paired it shows
       the id's tail so support can read it off the screen. */
    function syncTerminalIdButton() {
      if (!terminalIdButton) return;
      const id = window.KiwiCaisseContext.current().terminalId;
      terminalIdButton.hidden = !id;
      if (id) terminalIdButton.textContent = 'ID · ' + id.slice(-6).toUpperCase();
    }
    

    function showHandoverStep(step) {
      $('#ho-step-count').hidden  = step !== 'count';
      $('#ho-step-verify').hidden = step !== 'verify';
      $('#ho-step-done').hidden   = step !== 'done';
    }

    /* Le tiroir a un responsable : qui a ouvert le service, puis qui a repris la
       caisse à la dernière passation. La personne au clavier peut être une autre
       (caisse partagée, verrou automatique : son code a rouvert l'écran, pas le
       tiroir). Le caissier ENTRANT peut donc avoir déverrouillé la caisse avant
       de lancer la passation : il se choisit lui-même, et le sortant est alors
       le responsable du tiroir (Browse, 28 déc. 2026). */
    function drawerHolder() {
      const last = handovers.length ? handovers[handovers.length - 1] : null;
      const name = String((last && last.toName) || (typeof shiftOpenedBy === 'string' ? shiftOpenedBy : '') || '').trim();
      if (!name || handoverIdentity(name) === handoverIdentity(currentCashier.name)) return currentCashier;
      const known = CASHIER_ROSTER.find(c => handoverIdentity(c.name) === handoverIdentity(name));
      if (!known) return currentCashier;   /* parti de l'équipe : la personne au clavier rend la caisse */
      return { id: known.id, name: known.name, role: known.role, actor: (last && last.confirmedById) || known.name };
    }
    function handoverOutgoing(inc) {
      const holder = drawerHolder();
      return inc && handoverIdentity(inc.name) === handoverIdentity(currentCashier.name) ? holder : currentCashier;
    }

    /* Step 1 · outgoing cashier's poste recap + drawer reconciliation. */
    function renderHandoverCount(preserveCount = false) {
      const now      = new Date();
      const openedAt = posteOpenedAt || shiftOpenedAt || now;
      const durMin   = Math.max(0, Math.floor((now - openedAt) / 60000));
      const r        = posteRollup(openedAt.getTime());
      handoverState.expected = major(minor(posteOpeningFloat) + r.cashC + r.cashTipsC + r.movesInC - r.movesOutC);

      const blind = typeof blindCountSync === 'function' && blindCountSync();   // comptage à l'aveugle (blind-count.js)
      $('#ho-count-sub').textContent =
        drawerHolder() === currentCashier ? `${currentCashier.name} termine son poste et compte le tiroir.` : 'Le caissier sortant compte le tiroir.';

      const recap = [
        ['Poste ouvert à', `${pad2HO((globalThis.window?.KiwiDayReport?.wall?.(openedAt) || openedAt).getHours())}:${pad2HO(openedAt.getMinutes())}`],
        ['Durée du poste', durHO(durMin)],
        ['Transactions',   String(r.txns)],
        ...(blind ? [] : [['Encaissé',       fmtMAD(r.revenue)]]),
      ];
      $('#ho-recap').innerHTML = recap.map(x =>
        `<div class="ho-recap-row"><span class="k">${x[0]}</span><span class="v">${x[1]}</span></div>`
      ).join('');

      const lines = [
        ['Fond du poste',      fmtMAD(posteOpeningFloat), ''],
        ['Espèces encaissées', '+ ' + fmtMAD(r.cash),     ''], ...(r.cashBack > 0 ? [['Remboursé en espèces, déjà déduit', fmtMAD(r.cashBack), 'is-sub']] : []),
      ];
      if (r.cashTips > 0) lines.push(['Pourboires espèces', '+ ' + fmtMAD(r.cashTips), '']);
      if (r.movesIn  > 0) lines.push(['Entrées de caisse',  '+ ' + fmtMAD(r.movesIn),  '']);
      if (r.movesOut > 0) lines.push(['Sorties de caisse',  '− ' + fmtMAD(r.movesOut), '']);
      lines.push(['Attendu en caisse', fmtMAD(handoverState.expected), 'is-total']);
      $('#ho-recon').innerHTML = lines.map(l =>
        `<div class="ho-recon-line ${l[2]}"><span>${l[0]}</span><span class="mono">${l[1]}</span></div>`
      ).join('');

      if (!preserveCount) {
        const inp = $('#ho-count');
        if (inp) inp.value = '';
      }
      updateHandoverEcart();
      renderHandoverCard(preserveCount);
    }

    /* Le terminal de paiement à la passation (propriétaire, 22 nov. 2026),
       comme à la clôture : le caissier sortant recopie le total carte du TPE
       et Kiwi le compare au sien. Le TPE cumule depuis son dernier Z, tiré à la
       clôture précédente : Kiwi compare la carte de tout le SERVICE (même
       chiffre que la clôture, Browse, 7 déc. 2026), pas du seul poste, ni de la
       journée : un second service demandait les cartes du premier, déjà closes.
       Facultatif, comme à la boutique : vide, la passation passe et le bon ne
       dit rien de la carte. Le bloc est dessiné ici, sous l'écart du tiroir.
       Pas une carte du service : rien à rapprocher, le bloc ne vient pas
       (la clôture, elle, compare toujours). */
    function handoverCardKiwi() {
      let rep = null;
      try { if (typeof buildDayReport === 'function') rep = buildDayReport(null, 0, true); } catch (_) {}
      const c = rep && rep.methods ? Number(rep.methods.card) : NaN;   /* Number(null) vaut 0 : sans rapport, on retombe sur le journal */
      return money(Number.isFinite(c) ? c : rollupLedger().card);
    }
    function renderHandoverCard(preserve) {
      let box = $('#ho-card');
      if (!box) {
        const anchor = $('#ho-ecart');
        if (!anchor || !anchor.insertAdjacentElement) return;
        box = document.createElement('div');
        box.id = 'ho-card';
        anchor.insertAdjacentElement('afterend', box);
      }
      const keep = preserve && $('#ho-card-z') ? $('#ho-card-z').value : '';
      handoverState.cardKiwi = handoverCardKiwi();
      box.hidden = minor(handoverState.cardKiwi) === 0;
      if (box.hidden) { box.innerHTML = ''; handoverState.cardTerminal = null; return; }
      const tr = (x) => (globalThis.window?.KiwiCaisseLang || { tr: (y) => y }).tr(x);
      box.innerHTML = `<div class="rm-section-label">${tr('Rapprochement carte')}</div>`
        + `<div class="ho-recon"><div class="ho-recon-line is-total"><span>${tr('Cartes encaissées')}</span><span class="mono">${fmtMAD(handoverState.cardKiwi)}</span></div></div>`
        + `<div class="cash-input-row" style="margin-bottom:6px;"><label class="cash-input-label" for="ho-card-z">${tr('Total carte du terminal')}</label>`
        + `<input class="cash-input mono" id="ho-card-z" type="number" inputmode="decimal" min="0" step="0.01" placeholder="0" /></div>`
        + `<p class="modal-subtle">${tr('Imprimez les totaux du terminal sans faire le Z, puis recopiez le total carte.')}</p>`
        + `<div class="ho-ecart" id="ho-card-ecart"><span>${tr('Résultat')}</span><span class="mono" id="ho-card-ecart-val">${tr('À saisir')}</span></div>`;
      box.oninput = updateHandoverCard;
      const inp = $('#ho-card-z');
      if (inp) inp.value = keep;
      updateHandoverCard();
    }
    function updateHandoverCard() {
      const box = $('#ho-card-ecart'), out = $('#ho-card-ecart-val'), inp = $('#ho-card-z');
      if (!box || !out) return;
      const tr = (x) => (globalThis.window?.KiwiCaisseLang || { tr: (y) => y }).tr(x);
      box.classList.remove('is-ok', 'is-off');
      handoverState.cardTerminal = null;
      const raw = String(inp ? inp.value : '').trim().replace(',', '.');
      if (!raw) { out.textContent = tr('À saisir'); return; }
      const n = Number(raw);
      if (!Number.isFinite(n) || n < 0 || Math.abs(n * 100 - Math.round(n * 100)) > 1e-6) {
        out.textContent = tr('Montant invalide');
        box.classList.add('is-off');
        return;
      }
      handoverState.cardTerminal = money(n);
      const gap = major(minor(n) - minor(handoverState.cardKiwi));
      if (gap === 0) { out.textContent = tr('Rapproché') + ' · ' + fmtMAD(0); box.classList.add('is-ok'); return; }
      out.textContent = tr((gap > 0 ? 'Terminal + ' : 'Kiwi + ') + fmtMAD(Math.abs(gap)));
      box.classList.add('is-off');
    }

    function updateHandoverEcart() {
      const box = $('#ho-ecart'), out = $('#ho-ecart-val'), inp = $('#ho-count');
      if (!box || !out) return;
      box.classList.remove('is-ok', 'is-off');
      const raw = inp ? inp.value : '';
      if (raw === '' || raw == null) { out.textContent = (globalThis.window?.KiwiCaisseLang || { tr: (y) => y }).tr('À saisir'); return; }
      /* Le comptage physique se fait à la pièce : il y a des 5 et des 10
         centimes dans le tiroir. Arrondir au dirham fabriquait jusqu'à 0,50 MAD
         d'écart sur un tiroir pourtant juste · et le caissier repartait chercher
         une erreur qui n'existait pas. On garde le centime. */
      handoverState.counted = money(parseFloat(raw) || 0);
      const ecart = major(minor(handoverState.counted) - minor(handoverState.expected));
      out.textContent = fmtEcart(ecart);
      box.classList.add(Math.abs(ecart) <= 5 ? 'is-ok' : 'is-off');
    }

    /* Step 2 · incoming cashier picker + verification recount. */
    function renderHandoverVerify() {
      const holder = drawerHolder();
      const list = CASHIER_ROSTER.filter(c => c.id !== holder.id);
      /* Sans repreneur enregistré, la passation ne peut aboutir : on le dit et on
         indique où ajouter un poste, plutôt que de laisser une liste vide. */
      $('#ho-cashiers').innerHTML = list.length ? list.map(c =>
        `<button class="ho-cashier" data-ho-cashier="${c.id}">`
        + `<span class="ho-cashier-av">${escTeam(cashierInitials(c.name))}</span>`
        + `<span class="ho-cashier-main">`
        +   `<span class="ho-cashier-name">${escTeam(c.name)}</span>`
        +   `<span class="ho-cashier-role">${escTeam(c.role)}</span>`
        + `</span>`
        + `<span class="ho-cashier-tick"><i data-lucide="check-circle-2"></i></span>`
        + `</button>`
      ).join('') : '<div class="ho-empty">Aucun autre poste enregistré sur cette caisse. Ajoutez un caissier depuis le tableau de bord (Équipe) avant de passer la main.</div>';
      if (handoverState.incoming) {
        const card = $(`#ho-cashiers [data-ho-cashier="${handoverState.incoming.id}"]`);
        if (card) card.classList.add('is-active');
      }
      $('#ho-takeover-val').textContent = fmtMAD(handoverState.counted);
      $('#ho-verify').value = '';
      handoverState.verifyCount = 0;
      updateHandoverVerdict();
    }

    function updateHandoverVerdict() {
      const v   = $('#ho-verdict');
      const btn = $('#ho-verify-confirm');
      if (!v || !btn) return;
      v.classList.remove('is-idle', 'is-ok', 'is-warn');
      const raw = $('#ho-verify') ? $('#ho-verify').value : '';
      let icon, msg, cls, enabled = false;
      if (!handoverState.incoming) {
        cls = 'is-idle'; icon = 'info';
        msg = 'Choisissez le caissier entrant.';
      } else if (raw === '' || raw == null) {
        cls = 'is-idle'; icon = 'calculator';
        msg = `<b>${escTeam(handoverState.incoming.name)}</b> recompte le tiroir pour vérifier.`;
      } else {
        handoverState.verifyCount = money(parseFloat(raw) || 0);
        if (minor(handoverState.verifyCount) === minor(handoverState.counted)) {
          cls = 'is-ok'; icon = 'shield-check'; enabled = true;
          msg = `Les deux comptes concordent, <b>${fmtMAD(handoverState.counted)}</b>. Caisse vérifiée.`;
        } else {
          cls = 'is-warn'; icon = 'alert-triangle';
          const diff = major(minor(handoverState.verifyCount) - minor(handoverState.counted));
          msg = `Écart de <b>${fmtEcart(diff)}</b> avec le sortant, recomptez ensemble.`;
        }
      }
      v.classList.add(cls);
      v.innerHTML = `<i data-lucide="${icon}"></i><span>${msg}</span>`;
      btn.disabled = !enabled;
      if (window.lucide) lucide.createIcons();
    }

    /* Step 3 · the printable handover slip. */
    function renderHandoverSlip(rec) {
      const shop     = (at) => globalThis.window?.KiwiDayReport?.wall?.(at) || at;   // l'heure du magasin, pas celle de l'appareil
      const d        = shop(new Date(rec.time));
      const opened   = shop(new Date(rec.posteOpenedAt));
      const ecartCls = Math.abs(rec.ecart) <= 5 ? 'is-ok' : 'is-off', blind = typeof blindCountOn === 'function' && blindCountOn();   // le bon ne dit que le compté
      $('#ho-done-sub').textContent =
        `${rec.toName} reprend la caisse, ${rec.fromName} est dégagé de toute responsabilité sur la suite.`;
      $('#ho-slip').innerHTML =
          `<div class="ho-slip-head">`
        +   `<div class="ho-slip-title">Bon de passation</div>`
        +   `<div class="ho-slip-date">${storeName()} · ${pad2HO(d.getDate())}/${pad2HO(d.getMonth()+1)}/${d.getFullYear()} · ${pad2HO(d.getHours())}:${pad2HO(d.getMinutes())}</div>`
        + `</div>`
        + `<div class="ho-slip-row"><span class="k">Poste ouvert à</span><span class="v mono">${pad2HO(opened.getHours())}:${pad2HO(opened.getMinutes())}</span></div>`
        + (blind ? '' : `<div class="ho-slip-row"><span class="k">Attendu en caisse</span><span class="v mono">${fmtMAD(rec.expected)}</span></div>`)
        + `<div class="ho-slip-row"><span class="k">Espèces comptées</span><span class="v mono">${fmtMAD(rec.counted)}</span></div>`
        + (blind ? '' : `<div class="ho-slip-ecart ${ecartCls}"><span>Écart constaté</span><span class="mono">${fmtEcart(rec.ecart)}</span></div>`)
        + `<div class="ho-slip-row" style="margin-top:8px;"><span class="k">Caisse transmise</span><span class="v mono">${fmtMAD(rec.counted)}</span></div>`
        + (rec.cardTerminal == null ? '' :
            (blind ? '' : `<div class="ho-slip-row" style="margin-top:8px;"><span class="k">Cartes encaissées</span><span class="v mono">${fmtMAD(rec.cardKiwi)}</span></div>`)
          + `<div class="ho-slip-row"><span class="k">Total carte du terminal</span><span class="v mono">${fmtMAD(rec.cardTerminal)}</span></div>`
          + (blind ? '' : `<div class="ho-slip-ecart ${rec.cardGap === 0 ? 'is-ok' : 'is-off'}"><span>Résultat</span><span class="mono">${rec.cardGap === 0 ? 'Rapproché' : (rec.cardGap > 0 ? 'Terminal + ' : 'Kiwi + ') + fmtMAD(Math.abs(rec.cardGap))}</span></div>`))
        + `<div class="ho-slip-sign">`
        +   `<div class="ho-slip-sign-col"><div class="ho-slip-sign-name">${rec.fromName}</div><div class="ho-slip-sign-role">Caissier sortant</div></div>`
        +   `<div class="ho-slip-sign-col"><div class="ho-slip-sign-name">${rec.toName}</div><div class="ho-slip-sign-role">Caissier entrant</div></div>`
        + `</div>`;
    }

    function openHandover() {
      if (isFeatureOff('passation')) {
        toast((globalThis.window?.KiwiCaisseLang || { tr: s => s }).tr('Passation de caisse désactivée pour cet établissement'));
        return;
      }
      handoverState.counted = 0;
      handoverState.incoming = null;
      handoverState.verifyCount = 0;
      renderHandoverCount(false);
      showHandoverStep('count');
      handoverModal.classList.add('is-open');
      if (window.lucide) lucide.createIcons();
      setTimeout(() => { const i = $('#ho-count'); if (i) i.focus(); }, 80);
    }
    function closeHandover() { handoverModal.classList.remove('is-open'); }

    function handoverIdentity(value) {
      return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    }

    /* Qui peut confirmer une passation : le caissier entrant, avec SON code. Le
       pavé l'applique (requireTillOperator › validate) avant de se fermer ;
       confirmHandover la rejoue pour tout appelant qui ne passe pas par le pavé. */
    function handoverApprovalRefusal(who) {
      if (!storeIsReal()) return null;
      const inc = handoverState.incoming;
      if (!who || !who.actorProof) return 'Le caissier entrant doit confirmer avec son code personnel';
      if (!inc || !handoverIdentity(who.name) || handoverIdentity(who.name) !== handoverIdentity(inc.name)) {
        return 'Code différent de celui du caissier entrant';
      }
      return null;
    }

    function confirmHandover(who) {
      const inc = handoverState.incoming;
      if (!inc) { toast((globalThis.window?.KiwiCaisseLang || { tr: s => s }).tr('Choisissez le caissier entrant')); return; }
      const refusal = handoverApprovalRefusal(who);
      if (refusal) { toast(refusal); return false; }
      if ($('#ho-verify').value === '' ||
          minor(handoverState.verifyCount) !== minor(handoverState.counted)) {
        toast((globalThis.window?.KiwiCaisseLang || { tr: s => s }).tr('Les deux comptes doivent concorder')); return false;
      }
      const now = new Date();
      const openedAt = posteOpenedAt || shiftOpenedAt || now;
      const r = posteRollup(openedAt.getTime());
      const freshExpected = major(minor(posteOpeningFloat) + r.cashC + r.cashTipsC + r.movesInC - r.movesOutC);
      handoverState.expected = freshExpected;
      const ecart = major(minor(handoverState.counted) - minor(freshExpected));
      const cardKiwi = handoverCardKiwi(), cardTerminal = handoverState.cardTerminal == null ? null : handoverState.cardTerminal;
      const out = handoverOutgoing(inc);
      const rec = {
        id: 'ho-' + Date.now(),
        time: now,
        fromName: out.name,
        toName: inc.name,
        posteOpenedAt: openedAt,
        expected: freshExpected,
        counted: handoverState.counted,
        ecart: ecart,
        confirmedById: (who && who.id) || inc.id,
        confirmedByName: (who && who.name) || inc.name,
        cardKiwi, cardTerminal, cardGap: cardTerminal == null ? null : major(minor(cardTerminal) - minor(cardKiwi)),
      };
      handovers.push(rec);
      emitCashSession({
        sessionId: cashSessionId(), eventType: 'handover',
        expectedCents: minor(rec.expected), countedCents: minor(rec.counted),
        gapCents: minor(rec.ecart), actorId: out === currentCashier ? cashActorId(currentCashier.id) : cashActorRef(out.actor),
        counterpartyActorId: cashActorRef((who && who.id) || inc.id), openedAt: shiftOpenedAt.getTime(), occurredAt: now.getTime()
      });
      // The incoming cashier takes the counted drawer over as their float.
      currentCashier    = { id: inc.id, name: inc.name, role: inc.role };
      /* La caisse change de PERSONNE, pas seulement de nom à l'écran : le code vient de prouver qui
         arrive. Sans cela les ventes restaient au sortant, et son nom revenait seul au rafraîchissement
         suivant, sans aucun code (Jon's Burgers, 26 et 27 déc. 2026 : tout le soir sous le premier). */
      if (who && who.actorProof && storeIsReal()) { try { document.dispatchEvent(new CustomEvent('kiwi:till-handover', { detail: who })); } catch (_) {} }   // staff-perms-till.js › onHandover
      posteOpenedAt     = now;
      posteOpeningFloat = handoverState.counted;
      renderCashierCard();
      renderHandoverSlip(rec);
      showHandoverStep('done');
      persistShift();
      if (window.lucide) lucide.createIcons();
      toast('Passation enregistrée · ' + inc.name + ' prend la caisse');
      return true;
    }

    

    /* Les fiches techniques arrivent par un autre document, `costs`, que rien
       n'ouvrait avant la PREMIÈRE vente : c'est inventory-consumption.js qui le
       lisait, au moment d'encaisser. Une caisse sans copie locale (tablette
       neuve, stockage vidé) vendait donc ce premier article avec une copie
       vide, et ne consommait aucun ingrédient. Tant qu'il n'est pas ouvert, le
       relevé toutes les 30 s de caisse-refresh.js (KiwiCloudDoc.pullAll) ne le
       connaît pas non plus. On l'ouvre au démarrage et à chaque appairage :
       get() lit la copie serveur une fois, puis pullAll() la tient à jour. */
    function bindRecipes() {
      try { window.KiwiCost && window.KiwiCost.store && window.KiwiCost.store.get(); } catch (_) {}
    }
    
