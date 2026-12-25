/* Kiwi Caisse · une commande à emporter déjà partie, plat par plat (24 déc. 2026).
 *
 * « Envoyé » appartenait à la commande entière : rouverte au comptoir, un plat
 * ajouté passait pour envoyé. Il était sur la note et facturé, mais ni le bon
 * imprimé, ni la tablette de la cuisine, ni le serveur ne l'avaient. Et la
 * commande se relisait par le NOM de ses plats : la rouvrir effaçait les
 * options choisies, annuler un seul plat était refusé.
 *
 * Chaque plat garde maintenant sa ligne (`billItems[].line`) : son identifiant,
 * ses options, et son propre `sent`. Un plat en plus part seul, sous le même
 * numéro (functions/api/order/_queue-more.js). Une commande de téléphone
 * changée au comptoir AVANT la cuisine part telle que la note la dit.
 *
 * Et tout ce que la file de la cuisine doit entendre d'une commande se redit
 * jusqu'à ce qu'elle réponde (opTell, en fin de fichier) : « prêt », « remis »
 * ou « payé » dit une seule fois, réseau coupé, n'y arrivait jamais.
 *
 * Script classique (kiwi-caisse.html, liste data-caisse-script), comme
 * caisse/courses.js : des déclarations qui lisent l'état de la caisse à
 * l'appel. Rien ne s'exécute au chargement. */

    /* ── LES LIGNES QUE LA COMMANDE GARDE ─────────────────────────────────── */
    function takeawayBillLine(l, sent) {
      const line = JSON.parse(JSON.stringify(l));
      ['voidBusy', 'voidPending', 'cancelRequestId'].forEach(key => { delete line[key]; });
      if (sent === true) line.sent = true;
      return line;
    }
    /* Une commande tapée ici naît avec ses lignes (createTakeawayKitchenOrder). */
    function takeawayBill(o, lines) {
      o.billItems = lines.map(l => ({
        q: l.qty, n: l.name, p: l.price, note: (l.note || '').trim(), kind: l.kind || '', formulaUid: l.formulaUid || '',
        formulaChoices: (Array.isArray(l.formulaChoices) ? l.formulaChoices : []).map(c => ({ ...c })),
        stations: l.id === 'libre' ? kdsStations().map(s => s.id) : [kdsStationFor(menuLineFind(x => x.id === l.id))],
        line: takeawayBillLine(l, true),
      }));
      takeawayLink(o);
    }
    /* Une ligne venue de la file : un téléphone, une autre caisse. */
    function takeawayQueueLine(l, orderId, sent) {
      const m = (l.id && menuLineFind(x => String(x.id) === String(l.id))) || menuLineFind(x => x.name === l.name);
      const line = {
        uid: newLineUid(), canonicalUid: String(l.uid || ''), canonicalOrderId: String(orderId || ''),
        id: m ? m.id : (l.id || 'x-' + l.name), name: l.name || '', price: Math.max(0, +l.unitPrice || 0),
        qty: Math.max(1, +l.qty || 1), note: String(l.note || '').trim(), opts: [], optSig: '',
      };
      ['visuals', 'station', 'also', 'promo', 'kind', 'formulaUid', 'formulaName', 'slotLabel', 'formulaSlotId', 'lineId'].forEach(key => {
        if (l[key]) line[key] = JSON.parse(JSON.stringify(l[key]));
      });
      line.options = String(l.options || '') || (l.visuals || []).map(v => v && v.name).filter(Boolean).join(' · ');
      if (sent) line.sent = true;
      return line;
    }
    /* Ce que le client a demandé, pour savoir plus tard ce que le comptoir a changé. */
    function takeawayAsked(lines) {
      const own = (lines || []).filter(l => l && l.kind !== 'formula-part');
      return own.length && own.every(l => l.uid)
        ? own.map(l => ({ uid: String(l.uid), qty: Math.max(1, +l.qty || 1), note: String(l.note || '').trim() })) : undefined;
    }
    /* Une commande enregistrée par la version d'avant reçoit ses lignes une fois,
       avec les identifiants du bon envoyé quand ils sont connus. */
    function takeawayAdopt(o) {
      const has = Array.isArray(o.billItems) && o.billItems.length > 0, sent = o.status !== 'held', used = new Set();
      if (has && o.billItems.every(i => i && i.line)) return;
      const rows = (o.relayLines || []).concat((o.items || []).filter(i => i && i.uid && !i.side)
        .map(i => ({ uid: i.uid, name: i.n, formulaUid: i.formulaUid, note: i.cmt, visuals: i.visuals })));
      o.billItems = (has ? o.billItems : (o.items || []).filter(i => i && !i.side && i.kind !== 'fee')).filter(Boolean).map(i => {
        if (i.line) return i;
        const r = rows.find(x => x && x.uid && !used.has(String(x.uid)) && x.name === i.n
          && String(x.formulaUid || '') === String(i.formulaUid || '')) || {};
        if (r.uid) used.add(String(r.uid));
        const price = i.p != null ? i.p : (menuLineFind(x => x.name === i.n) || {}).price;
        return { ...i, line: takeawayQueueLine({
          ...r, uid: r.uid || i.uid || '', name: i.n, unitPrice: price, qty: i.q,
          note: r.uid ? r.note : (i.cmt != null ? i.cmt : i.note), visuals: r.visuals || i.visuals,
          kind: i.kind, formulaUid: i.formulaUid, formulaName: i.formulaName || r.formulaName,
        }, o.opId, sent) };
      });
    }
    function takeawayLines(o) {
      return (o && Array.isArray(o.billItems) ? o.billItems : [])
        .filter(i => i && i.line && +i.q > 0 && i.line.kind !== 'fee').map(i => ({ ...i.line, qty: +i.q }));
    }
    /* Les plats d'une commande déjà partie que la cuisine n'a pas encore. */
    function takeawayFresh(o) {
      return o && o.status !== 'held' && Array.isArray(o.items) ? takeawayLines(o).filter(l => !l.sent) : [];
    }
    function takeawayFreshLine(o) {   // sur la carte du tableau À emporter
      const fresh = takeawayFresh(o).filter(l => l.kind !== 'formula-part');
      if (!fresh.length) return '';
      return `<div class="vrap-order-note"><strong>${fresh.map(l => `<bdi>+ ${l.qty}× ${kdsEsc(l.name)}</bdi>`).join(' · ')}</strong> · <span>${kdsEsc(counterTr('Pas encore envoyé'))}</span></div>`;
    }
    function takeawayAllSent(o) {
      const open = l => l && !l.sent && l.kind !== 'fee';
      (o && Array.isArray(o.billItems) ? o.billItems : []).forEach(i => { if (i && open(i.line)) i.line.sent = true; });
      /* D'un coup : ligne par ligne, une offre « 2 pour 1 » se recalculerait entre deux. */
      if (o && vrapEditingNum === o.num && cart.some(open)) currentOrder().replaceCart(cart.map(l => (open(l) ? { ...l, sent: true } : l)));
    }

    /* ── LES PLATS DE CUISINE QUI VONT AVEC ───────────────────────────────── */
    function takeawayItems(lines, all) {
      const items = kitchenItemsFromLines(lines, all), rows = kitchenLines(relayLinesFromCaisse(lines, all));
      return rows.length === items.length ? items.map((it, i) => ({ ...it, uid: String(rows[i].uid || '') })) : items;
    }
    function takeawayLink(o) {
      const sent = Array.isArray(o.relayLines) ? kitchenLines(o.relayLines) : [];
      if (sent.length === o.items.length) o.items.forEach((it, i) => { if (!it.uid && sent[i].name === it.n) it.uid = String(sent[i].uid || ''); });
    }
    const takeawayUidOf = (uid, wanted) => wanted.some(w => w && (uid === w || String(uid || '').indexOf(w + '~') === 0));   // « ~ » : un choix servi par un autre poste
    /* Un plat de l'addition, ses choix au bar, et les parts de son menu. */
    function takeawayOwn(items, line) {
      const parts = line.formulaUid ? items.filter(i => i && i.formulaUid === line.formulaUid).map(i => String(i.uid || '')) : [];
      const uids = [String(line.canonicalUid || line.uid || '')].concat(parts);
      return items.filter(i => i && takeawayUidOf(i.uid, uids));
    }
    /* Une commande de téléphone pas encore partie : la cuisine recevra ce que dit la note. */
    function takeawayHeldItems(o) {
      const asked = o.askedItems || (o.askedItems = o.items.map(i => ({ ...i }))), all = takeawayLines(o);
      const kept = all.filter(l => l.canonicalUid).flatMap(l => {
        const note = (l.note || '').trim(), was = (o.asked || []).find(a => a.uid === l.canonicalUid) || { qty: l.qty, note };
        return takeawayOwn(asked, l).map(i => {
          const next = { ...i, q: Math.max(1, Math.round(i.q * l.qty / was.qty)) };
          if (i.uid === l.canonicalUid && note !== was.note) {
            const said = String(i.note || ''), base = was.note && said.endsWith(was.note) ? said.slice(0, -was.note.length).replace(/ · $/, '') : said;
            Object.assign(next, { cmt: note, note: [base, note].filter(Boolean).join(' · ') });
          }
          return next;
        });
      });
      return kept.concat(takeawayItems(all.filter(l => !l.canonicalUid), all));
    }

    /* ── DIRE À LA CUISINE CE QUI CHANGE ──────────────────────────────────── */
    /* Le geste reste sur la commande (`coming`) tant que son sort n'est pas
       connu. Il porte un identifiant : redemandé, il ne s'ajoute pas deux fois. */
    function takeawayTell(o, ticket, after) {
      o.coming = { ...(o.coming || {}), [ticket.id]: { at: Date.now(), ticket } };
      const send = () => {
        const gesture = (o.coming || {})[ticket.id];
        if (gesture) gesture.at = Date.now();
        return window.KiwiKitchenRelay.send(ticket).then(r => takeawayHeard(o, ticket.id, r));
      };
      return Promise.resolve(after).then(send, send).catch(() => null);
    }
    function takeawayHeard(o, id, r) {
      if (r && r.retryLater) {   // hors ligne : la file du relais le rejoue ; pleine, on redemande (takeawayMoreWaits)
        if (r.full) toast(counterTr('Cuisine injoignable et file pleine · annoncez ce bon à la cuisine'), 'danger');
        else if (r.queued === false) toast(counterTr('Bon en attente du réseau · ne rechargez pas la caisse'), 'danger');
        return r;
      }
      const gesture = (o.coming || {})[id];
      if (!gesture) return r;
      const left = { ...o.coming };
      delete left[id];
      o.coming = left;
      if (r && r.ok) {
        o.moreTs = Math.max(Number(o.moreTs) || 0, Number(r.updatedTs) || 0);
        if (r.uncut) toast(counterTr(`Commande ${ticketNo(o)} déjà en cuisine · un plat retiré ici y est encore, annulez-le sur la commande`), 7000, 'warn');   // la note se remet d'accord au relevé
        try { window.KiwiOrderInbox.refresh(); } catch (_) {}   // la carte montrait l'ancien montant jusqu'au relevé suivant
      } else {
        /* Refusé pour de bon : le plat reste sur la note et sur le bon imprimé,
           et la file, qui ne le connaît pas, ne l'efface pas (takeawayAlone). */
        o.solo = (o.solo || []).concat(gesture.ticket.lines.map(l => String(l.uid || '')).filter(Boolean));
        if (r && r.error === 'too-many-lines') tooLongForKitchen(r);
        else if (r && !r.skipped) toast(counterTr('Plat en plus non transmis à l’écran cuisine · annoncez-le à la cuisine'), 6500, 'warn');
      }
      try { persistShift(); } catch (_) {}
      return r;
    }
    /* Les plats que la file ne connaît pas : refusés, ou encore en route. */
    function takeawayAlone(o) {
      const coming = Object.values((o && o.coming) || {}).flatMap(g => ((g.ticket || {}).lines || []).map(l => String(l.uid || '')));
      return ((o && o.solo) || []).concat(coming).filter(Boolean);
    }
    /* Vrai tant qu'un geste d'ici n'est pas arrivé : le relevé dit encore l'état d'avant.
       Sans nouvelles (page rechargée en plein envoi), on redemande. */
    function takeawayMoreWaits(o, rows) {
      const coming = (o && o.coming) || {}, ids = Object.keys(coming);
      if (!ids.length) return false;
      const K = window.KiwiKitchenRelay, left = {};
      ids.forEach(id => {
        const gesture = coming[id];
        if (rows.some(r => r && Array.isArray(r.adds) && r.adds.includes(id))) return;
        left[id] = gesture;
        if (!K || Date.now() - gesture.at < 30000 || (K.waiting && K.waiting(id))) return;
        gesture.at = Date.now();
        K.send(gesture.ticket).then(r => takeawayHeard(o, id, r)).catch(() => null);
      });
      o.coming = left;
      return Object.keys(left).length > 0;
    }

    /* « Envoyer en cuisine » ou « Encaisser » sur une commande de téléphone
       changée au comptoir : rend une promesse s'il y a quelque chose à dire
       avant de l'accepter, sinon null. */
    function takeawayHeldSend(o) {
      const K = window.KiwiKitchenRelay, asked = o.asked;
      let told = null;
      if (Array.isArray(asked) && Array.isArray(o.billItems) && o.billItems.every(i => i && i.line)) {
        const all = takeawayLines(o), fresh = all.filter(l => !l.canonicalUid);
        const keep = all.filter(l => l.canonicalUid).map(l => {
          const was = asked.find(a => a.uid === l.canonicalUid), note = (l.note || '').trim();
          return { uid: l.canonicalUid, qty: l.qty, ...(was && was.note !== note ? { note } : {}) };
        });
        const same = !fresh.length && keep.length === asked.length
          && keep.every(k => k.note === undefined && asked.some(a => a.uid === k.uid && a.qty === k.qty));
        if (!same && all.length && o.opId && K && K.merchant && K.merchant()) {
          told = takeawayTell(o, { id: K.newId(), more: o.opId, mode: 'takeout', keep, lines: relayLinesFromCaisse(fresh, all) });
        }
      }
      takeawayAllSent(o);
      return told;
    }
    /* Les plats en plus d'une commande déjà partie : écran, bon EN PLUS, serveur.
       Rend leur nombre. */
    function sendTakeawayMore(o) {
      const fresh = takeawayFresh(o);
      if (!fresh.length) return 0;
      const at = new Date(), all = takeawayLines(o), relay = relayLinesFromCaisse(fresh, all);
      const hand = o.handNow === true, K = window.KiwiKitchenRelay, done = { stationAccepted: true, stationReady: true };
      const items = takeawayItems(fresh, all).map(i => ({ ...i, ...(hand ? done : {}), plus: true }));
      takeawayLink(o);
      if (!hand && o.status === 'ready') {   // ce qui était prêt le reste, la commande redevient à faire
        o.items = o.items.map(i => ({ ...i, ...done }));
        o.status = 'new'; o.readyAt = null;
      }
      o.items = o.items.concat(items);
      if (Array.isArray(o.relayLines)) o.relayLines = o.relayLines.concat(relay);
      takeawayAllSent(o);
      const online = !!(o.opId && K && K.merchant && K.merchant()), id = online ? K.newId() : 'ici-' + at.getTime().toString(36);
      const after = Promise.resolve(o.canonicalNumberPromise);   // le bon porte le numéro définitif, comme le premier
      if (!hand) {
        const paper = () => printKitchenTickets({ ...o, sentAt: at, following: null, course: '' }, items,
          { head: 'EN PLUS · ', sourceId: (o.opId || 'local-' + o.num) + '-plus-' + id, createdAt: at.getTime() });
        after.then(paper, paper);
      }
      if (online) takeawayTell(o, { id, more: o.opId, mode: 'takeout', lines: relay }, after);
      updateKdsCount();
      if (kdsEl.classList.contains('is-open')) kdsPaint();
      try { persistShift(); } catch (_) {}
      return fresh.filter(l => l.kind !== 'formula-part').reduce((n, l) => n + (+l.qty || 0), 0);
    }

    /* ── LA NOTE SUIT LA COMMANDE ─────────────────────────────────────────── */
    /* Un plat annulé ou ajouté sur une autre caisse (followTicketLines, kitchen-table-void.js).
       `order.own` : l'annulation vient d'ici, celui qui l'a faite remet le panier d'accord. */
    function followTakeawayBill(ticket, order) {
      if (!ticket || ticket.type !== 'takeaway' || ticket.paid || !Array.isArray(ticket.billItems) || !ticket.billItems.every(i => i && i.line)) return;
      const rows = (Array.isArray(order.lines) ? order.lines : []).filter(Boolean);
      if (!rows.length || rows.some(r => !r.uid)) return;
      const home = l => String(l.canonicalUid || l.splitOf || l.uid || ''), known = new Set(rows.map(r => String(r.uid))), alone = takeawayAlone(ticket);
      const theirs = l => l && (l.sent || l.canonicalUid) && l.kind !== 'fee' && !takeawayUidOf(home(l), alone);
      const moves = lines => {   // uid de la ligne → sa nouvelle quantité
        const to = new Map(), sent = lines.filter(theirs);
        sent.forEach(l => { if (!known.has(home(l))) to.set(l.uid, 0); });
        rows.forEach(r => {
          const own = sent.filter(l => home(l) === String(r.uid)), mine = own.filter(l => !(+l.offered > 0)).concat(own.filter(l => +l.offered > 0));   // l'offert en dernier
          let gap = (+r.qty || 0) - mine.reduce((n, l) => n + (+l.qty || 0), 0);
          if (mine.length && gap > 0) to.set(mine[0].uid, +mine[0].qty + gap);
          for (let k = 0; gap < 0 && k < mine.length; k++) {
            const cut = Math.min(+mine[k].qty || 0, -gap);
            to.set(mine[k].uid, +mine[k].qty - cut); gap += cut;
          }
        });
        return to;
      };
      const lines = ticket.billItems.map(i => ({ ...i.line, qty: i.q })), to = moves(lines);
      const added = rows.filter(r => r.kind !== 'formula-part' && !lines.some(l => theirs(l) && home(l) === String(r.uid))).map(r => {
        const line = takeawayQueueLine(r, order.id, true);
        return { q: line.qty, n: line.name, p: line.price, note: line.note, kind: line.kind || '', formulaUid: line.formulaUid || '', formulaName: line.formulaName || '',
          stations: [r.station || kdsStationFor(menuLineFind(x => x.id === line.id))],
          formulaChoices: r.kind === 'formula' ? rows.filter(p => p.kind === 'formula-part' && String(p.formulaUid || '') === String(r.formulaUid || ''))
            .map(p => ({ name: p.name || 'Choix', qty: +p.qty || 1, total: Math.max(0, +p.formulaExtra || 0) * (+p.qty || 1) })) : [], line };
      });
      if (ticket.status === 'held') ticket.billItems.forEach(i => { if (i.line.canonicalUid) i.line.sent = true; });   // acceptée ailleurs
      if (!to.size && !added.length) return;
      ticket.billItems = ticket.billItems.flatMap(i => {
        const q = to.has(i.line.uid) ? to.get(i.line.uid) : i.q;
        return q > 0 ? [{ ...i, q, line: { ...i.line, qty: q } }] : [];
      }).concat(added);
      ticket.total = money(ticket.billItems.reduce((s, i) => s + (+i.p || 0) * i.q, 0) + (+((ticket.delivery || {}).fee) || 0));
      if (order.own) return;
      if (vrapEditingNum === ticket.num) {
        const now = moves(cart);
        now.forEach((q, uid) => { const l = cart.find(x => x.uid === uid); if (l && q > 0) currentOrder().patchLine(l, { qty: q }); });
        currentOrder().replaceCart(cart.filter(l => now.get(l.uid) !== 0)
          .concat(added.filter(i => !cart.some(l => home(l) === home(i.line))).map(i => ({ ...i.line, formulaChoices: i.formulaChoices }))));
        renderMenu(); renderCart();
      }
      toast(counterTr(`Commande ${ticketNo(ticket)} modifiée sur une autre caisse · total ${fmtMAD(ticket.total)}`));
      if (mode === 'vrap' && vrapView === 'board') renderVrapBoard();
    }

    /* Les boutons d'une carte du tableau : encaisser, prête, envoyer en cuisine
       (ou la mise à jour), remettre, retirer du suivi. Rend vrai quand le geste
       est pris (caisse-app.js · clic sur #vrap-board). */
    function takeawayCardTap(e) {
      const draft = e.target.closest('[data-vrap-draft]');
      if (draft) {   /* une commande tapée, pas encore envoyée (caisse/counter-flow.js) */
        const key = draft.dataset.vrapDraft;
        takeawayContinue(key === 'now' ? null : takeawayWaiting.splice(+key, 1)[0]);
        return true;
      }
      const pay = e.target.closest('.vrap-act-pay');
      if (pay) { openVrapOrder(Number(pay.closest('.vrap-order').dataset.vrapNum)); tillKitPayCard(); return true; }
      const rdy = e.target.closest('[data-vrap-ready]');
      if (rdy) { vrapMarkReady(Number(rdy.dataset.vrapReady)); return true; }
      const send = e.target.closest('[data-vrap-send]');
      if (send) {
        const order = kdsOrders.find(x => x && x.num === Number(send.dataset.vrapSend));
        const held = !!order && dispatchHeldTakeaway(order, false, true);
        if (held || (order && sendTakeawayMore(order))) {
          renderVrapBoard();
          toast(counterTr(held ? `Commande ${ticketNo(order)} envoyée en cuisine · paiement en attente` : `Commande ${ticketNo(order)} mise à jour en cuisine`));
        }
        return true;
      }
      const ho = e.target.closest('[data-vrap-handover]');
      if (ho) { vrapHandover(Number(ho.dataset.vrapHandover)); return true; }
      const archive = e.target.closest('[data-vrap-archive]');
      if (archive) { vrapArchivePaid(Number(archive.dataset.vrapArchive)); return true; }
      return false;
    }

    /* « + » sur un plat déjà parti (ou d'une commande de téléphone) : une unité
       de plus, à envoyer. Rien ne se passait à une table, et à emporter elle
       passait pour envoyée. */
    function plusSentLine(lines, line, compose) {
      if (!line || line.kind === 'formula-part') return;
      const own = currentOrder(), open = l => !l.sent && !l.canonicalUid && !(+l.offered > 0) && !l.hold && !l.committed && !l.orderProPending;
      const fresh = (l, uid, qty, more) => {
        const one = JSON.parse(JSON.stringify(l)), deal = one.promo && one.promo.deal;
        if (+one.offered > 0) one.price = +one.offered; else if (deal) one.price = +one.promo.before;   // jamais un second cadeau
        if (deal) delete one.promo;
        ['sent', 'sentQty', 'committed', 'hold', 'voidBusy', 'voidPending', 'cancelRequestId', 'canonicalUid', 'canonicalOrderId', 'orderProLine', 'orderProPending', 'orderProAt',
          'orderSession', 'caisseRecovered', 'reopenedBill', 'splitOf', 'offered', 'offeredBy', 'dealOf', 'dealFull'].forEach(key => { delete one[key]; });
        return Object.assign(one, { uid, qty }, more);
      };
      if (line.options && !(line.opts || []).length) { if (compose) compose(); return; }   // choisi sur un téléphone : la fenêtre des choix
      if (line.kind === 'formula') {
        const twin = lines.find(l => l.kind === 'formula' && l.twinOf === line.uid && open(l));
        if (twin) { applyGroupedLineQtyDelta(lines, twin, 1); return; }
        const parts = lines.filter(l => l.kind === 'formula-part' && l.formulaUid === line.formulaUid), uid = newLineUid(), per = Math.max(1, +line.qty || 1);
        if (!parts.length) { if (compose) compose(); return; }
        own.append(lines, fresh(line, uid, 1, { formulaUid: uid, twinOf: line.uid }), ...parts.map(p => fresh(p, newLineUid(), Math.max(1, Math.round((+p.qty || 1) / per)),
          { formulaUid: uid, lineId: String(p.lineId || '').replace(String(line.formulaUid), uid) })));
        return;
      }
      const twin = lines.find(l => open(l) && !l.kind && String(l.id) === String(line.id) && (l.optSig || '') === (line.optSig || '') && (l.note || '').trim() === (line.note || '').trim());
      if (twin) own.patchLine(twin, { qty: +twin.qty + 1 }); else own.append(lines, fresh(line, newLineUid(), 1));
    }

    /* ── ANNULER UN PLAT ──────────────────────────────────────────────────── */
    /* Le bon ANNULÉ porte le numéro de la commande et le plat tel que la cuisine l'a reçu. */
    function takeawayVoidPaper(line, scope, qtyBefore) {
      const o = (scope.orderId && opTickets.get(scope.orderId)) || kdsOrders.find(x => x && x.num === vrapEditingNum);
      if (!o || !Array.isArray(o.items)) return null;
      takeawayLink(o);
      const per = Math.max(1, +qtyBefore || 1), items = takeawayOwn(o.items, line).map(i => ({ ...i, q: Math.max(1, Math.round(i.q / per)) }));
      return { order: { type: 'takeaway', num: o.num, opId: o.opId, opNum: o.opNum, provisionalNumber: o.provisionalNumber, delivery: o.delivery, service: o.service, pager: o.pager, table: '', sentAt: new Date() },
        items: items.length ? items : null };
    }
    /* La caisse de démonstration n'a pas de serveur pour répondre : la carte suit ici. */
    function takeawayDropUnit(line, qtyBefore) {
      const at = kdsOrders.findIndex(x => x && x.num === vrapEditingNum), o = kdsOrders[at];
      if (!o) return;
      takeawayLink(o);
      const per = Math.max(1, +qtyBefore || 1), mine = new Set(takeawayOwn(o.items, line));
      o.items = o.items.flatMap(i => {
        const q = mine.has(i) ? i.q - Math.max(1, Math.round(i.q / per)) : i.q;
        return q > 0 ? [mine.has(i) ? { ...i, q } : i] : [];
      });
      if (cart.length) saveVrapEdits();
      else { kdsOrders.splice(at, 1); currentOrder().setEditing(null); setVrapView('board'); }
      updateKdsCount();
      if (kdsEl.classList.contains('is-open')) kdsPaint();
    }

    /* ── CE QUE LA FILE N'A PAS ENTENDU ───────────────────────────────────── */
    /* « served » n'est jamais remplacé : la cuisine peut encore dire « prêt » d'une commande payée. */
    function opTell(o, status, extra, first) {
      const station = (extra && extra.station) || '', paid = !!(extra && extra.paid), server = (extra && extra.server) || '', old = (o && o.untold) || [];
      if (!o || !o.opId) return Promise.resolve(null);
      const covered = old.filter(g => g.status !== 'served' && (!station || g.station === station));
      o.untold = old.filter(g => !covered.includes(g)).concat({ status, station, server, paid: paid || covered.some(g => g.paid) });
      const say = () => sayUntold(o);
      return first ? first.then(say, say) : say();
    }
    function sayUntold(o) {
      const g = o.untold && o.untold[0];
      if (!g) return Promise.resolve(null);
      return Promise.resolve(opPush(o, g.status, { ...(g.station ? { station: g.station } : {}), ...(g.server ? { server: g.server } : {}), ...(g.paid ? { paid: true } : {}), retried: true })).then(j => {
        if (!j || !(j.ok || j.httpStatus === 400 || j.error === 'bad-transition')) return j;   // pas entendu : au prochain sondage
        o.untold = (o.untold || []).filter(x => x !== g);
        return o.untold.length ? sayUntold(o).then(() => j) : j;
      });
    }
    function opUntell(o, status, station) {
      const left = (o.untold || []).filter(g => g.status !== status || (station && g.station !== station)), had = (o.untold || []).length;
      o.untold = left;
      return left.length < had;
    }
    /* `all` : ce que la file connaît. Un plat en plus encore en route passe d'abord. */
    function tellUntold(all) {
      (all || []).forEach(row => {
        const t = row && opTickets.get(row.id);
        if (!t || !(t.untold || []).length || (typeof takeawayMoreWaits === 'function' && takeawayMoreWaits(t, row.lines || []))) return;
        sayUntold(t);
      });
    }
