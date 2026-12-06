/* Kiwi Caisse · table réglée, clients encore assis (God mode › tableStaysPaid,
 * « Table réglée, clients encore à table »). Éteint par défaut, allumé par
 * défaut pour Browse ; un réglage écrit dans God mode l'emporte toujours.
 *
 * Browse, 5 déc. 2026 : des clients paient puis restent assis, et commandent
 * souvent une autre tournée quelques minutes après. La caisse effaçait la
 * table trois secondes après le paiement ; elle se lisait « Libre » avec des
 * gens dessus. Allumé :
 *   - après le paiement (caisse ou téléphone serveur), la table reste
 *     « Réglée » (statut `khlass`), couverts gardés, sur tous les appareils ;
 *   - la toucher ouvre la fenêtre « Nouvelle table » avec ses couverts déjà
 *     choisis : « Nouvelle commande » (même groupe, nouvelle addition) ou
 *     « Libérer la table » (ils sont partis) ;
 *   - une commande d'un client par QR la rouvre comme une nouvelle tournée ;
 *   - trente minutes après le paiement sans nouvelle commande, elle se libère
 *     d'elle-même (le serveur applique la même règle à la lecture du plan,
 *     functions/api/_paid-stay.js).
 * Éteint, rien ne change : la table repasse libre trois secondes après le
 * paiement (caisse-floor/bill-panel.js · markPaid).
 *
 * Script classique, chargé après caisse-floor.js (kiwi-caisse.html, liste
 * data-caisse-script), comme kitchen-table-void.js : des déclarations de
 * fonction globales qui lisent l'état de la caisse à l'appel. Sorti ici parce
 * que caisse-floor.js et caisse-app.js sont à leur plafond de taille ; ils
 * n'appellent ce fichier qu'après `typeof … === 'function'`. */

    /* Mêmes règles que functions/api/_paid-stay.js (tools/paid-stay-test.mjs). */
    function paidStayOn() {
      const f = (window.KiwiConfig && window.KiwiConfig.features) || {};
      if (f.tableStaysPaid === true || f.tableStaysPaid === false) return f.tableStaysPaid;
      let slug = '';
      try { slug = String(currentMerchantSlug() || '').trim().toLowerCase(); } catch (_) {}
      return slug === 'browse';
    }

    function paidStayTr(s) {
      return (globalThis.window?.KiwiCaisseLang || { tr: (x) => x }).tr(s);
    }

    /* La même remise à zéro que l'ancien fondu de markPaid, rien de plus. */
    function freePaidTable(id) {
      const t = tables[id];
      if (!t) return;
      tableSettlement().project(t, { status: 'khawya' }, ['discount', 'orderNo', 'paidAt']);
      delete orders[id];
      currentOrder().removeTable(id);
      refreshTableNode(id);
      try { persistShift(); } catch (_) {}
    }

    function openPaidTable(id) {
      const t = tables[id], tr = paidStayTr;
      if (!t) return;
      openNewTableModal(id);
      const mins = Math.max(0, Math.round((Date.now() - (Number(t.paidAt) || Date.now())) / 60000));
      const badge = document.querySelector('#new-table-modal .split-badge');
      const go = document.getElementById('nt-confirm'), free = document.getElementById('nt-free');
      if (badge) badge.textContent = mins < 1 ? tr('Réglée à l’instant') : tr('Réglée il y a {n} min').replace('{n}', mins);
      if (go) go.innerHTML = '<i data-icon="restaurant"></i> ' + tr('Nouvelle commande');
      if (free) {
        free.hidden = false;
        free.onclick = () => {
          document.getElementById('new-table-modal').classList.remove('is-open');
          newTableId = null;
          freePaidTable(id);
        };
      }
      try { lucide.createIcons(); } catch (_) {}
    }

    /* openNewTableModal le rappelle à chaque ouverture : une table libre garde
       sa fenêtre d'avant. */
    function paidTableModalReset() {
      const tr = paidStayTr;
      const badge = document.querySelector('#new-table-modal .split-badge');
      const go = document.getElementById('nt-confirm'), free = document.getElementById('nt-free');
      if (badge) badge.textContent = tr('Nouvelle table');
      if (go) go.innerHTML = '<i data-icon="door_open"></i> ' + tr('Ouvrir la table');
      if (free) { free.hidden = true; free.onclick = null; }
    }

    /* Le filet : trente minutes après le paiement (trois secondes si l'option
       est éteinte : une table restée « Réglée » après un rechargement ne doit
       plus rester bloquée, la toucher ne faisait rien). */
    function paidStaySweep(now = Date.now()) {
      if (typeof tables === 'undefined' || !tables) return;
      const keep = paidStayOn() ? 30 * 60000 : 3000;
      Object.keys(tables).forEach((id) => {
        const t = tables[id];
        if (t && t.status !== 'khlass' && t.paidAt) { tableSettlement().project(t, {}, ['paidAt']); return; }   // rouverte : l'heure du paiement d'avant ne la suit pas
        if (!t || t.status !== 'khlass') return;
        if (!Number(t.paidAt)) { tableSettlement().project(t, { paidAt: now }); return; }
        if (now - Number(t.paidAt) > keep) freePaidTable(id);
      });
    }

    if (!window.__kiwiPaidStaySweep) {
      window.__kiwiPaidStaySweep = setInterval(() => { try { paidStaySweep(); } catch (_) {} }, 30000);
    }

    /* La visite payée se ferme sur le serveur, et la caisse le lit au sondage
       suivant (caisse-app.js · closedSessions). Une table « Réglée » le reste :
       sans ça la caisse la montrait « Libre » quand tous les téléphones la
       montraient « Réglée » (nuit de service, 5 déc. 2026). Une autre fermeture
       (annulée, vide, expirée) la libère comme avant. */
    function paidStayHolds(id, closed) {
      const t = tables[id];
      return !!t && t.status === 'khlass' && paidStayOn()
        && ['settle', 'service-payment', 'service-payment-pending', 'settled-at-till'].includes(String((closed && closed.closed_by) || ''));
    }

    /* LA TABLÉE SUIVANTE NE PAIE PAS LA PRÉCÉDENTE (nuit de chaos, 6 déc. 2026).
       Le téléphone encaisse la table ; avant de le lire, la caisse y saisit
       elle-même la tournée de la tablée suivante. Le serveur ouvre une nouvelle
       visite pour ce bon, l'addition de la caisse la suit, lignes payées
       comprises, et la fermeture de la visite payée était ignorée (« l'addition
       tenue n'est pas la sienne ») : 272 MAD encaissés pour 109, 269 pour 79.
       Elle retire donc de l'addition ce que cette visite a commandé : les
       lignes qu'elle porte (téléphone, QR) et celles que la caisse a envoyées
       sous elle (le bon garde la visite que le serveur a répondue). Le reste
       (la tournée de la nouvelle tablée, ce qui n'est pas encore parti) reste.
       Rend true si l'addition a changé. */
    function dropClosedVisitLines(id, closed) {
      const visit = String((closed && closed.id) || ''), bill = tableOrders[id] || [];
      if (!visit || !bill.length || String((closed && closed.closed_by) || '') === 'empty') return false;
      const sentUnder = new Set();
      const note = (t) => { if (t && String(t.session || '') === visit && Array.isArray(t.relayLines)) t.relayLines.forEach((l) => { if (l && l.uid) sentUnder.add(String(l.uid)); }); };
      try { opTickets.forEach(note); kdsOrders.forEach(note); } catch (_) {}
      const kept = bill.filter((l) => !(l && l.sent && (String(l.orderSession || '') === visit || (!l.orderProLine && sentUnder.has(String(l.uid || ''))))));
      if (kept.length === bill.length) return false;
      currentOrder().replaceTable(id, kept);
      refreshTableNode(id);
      if (selectedId === id) { if (mode === 'order') renderOrderPanel(id); else renderRightPanel(id); }
      try { persistShift(); } catch (_) {}
      return true;
    }
