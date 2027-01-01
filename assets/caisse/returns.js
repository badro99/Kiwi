/* Owner: caisse refunds and voids.
 * Exposes the classic global function declarations below.
 * Requires caisse-app.js shared lexical state and the accounting/floor/kitchen
 * declarations. No startup effects; load before caisse-app.js initializers.
 */


    function refundApprovalExpiry(entry) {
      try {
        const token = String(entry && entry.refundActor && entry.refundActor.approval || '');
        const raw = token.split('.')[0].replace(/-/g, '+').replace(/_/g, '/');
        if (!raw) return 0;
        const padded = raw + '='.repeat((4 - raw.length % 4) % 4);
        const bytes = Uint8Array.from(atob(padded), (ch) => ch.charCodeAt(0));
        const payload = JSON.parse(new TextDecoder().decode(bytes));
        return Number(payload && payload.exp) || 0;
      } catch (_) { return 0; }
    }
    function refundHasCashException(entry) {
      return !!(entry && (entry.cashHandedOut === true || Number(entry.cashHandedOutAt) > 0
        || entry.refundReconciliation === 'cash-handed-out'));
    }
    function applyAcceptedRefund(entry) {
      if (!entry || entry.refundSyncStatus !== 'accepted' || !entry.refundLedgerReversed) return;
      const amount = money(Math.abs(Number(entry.amount) || 0));
      const original = refundOriginalFor(entry);
      if (original) {
        original.refundedAmount = money(refundedSoFar(original) + amount);
        original.refunded = refundableLeft(original) <= 0;
      }
      shift.refunds = money((shift.refunds || 0) + amount);
      delete entry.refundLedgerReversed;
    }
    function markRejectedRefund(entry, status) {
      if (!entry || entry.kind !== 'refund') return;
      entry.refundSyncStatus = 'rejected';
      entry.refundRejectedStatus = Number(status) || 0;
      entry.refundRejectedAt = Date.now();
      entry.refundSyncNeedsApproval = false;
      /* Keep the rejected negative receipt as evidence. If cash really left the
         drawer, retain that exception instead of rewriting the physical fact. */
      if (refundHasCashException(entry)) {
        entry.refundReconciliation = 'cash-handed-out';
        entry.refundLedgerReversed = false;
        return;
      }
      if (entry.refundLedgerReversed) return;
      const amount = money(Math.abs(Number(entry.amount) || 0));
      const original = refundOriginalFor(entry);
      if (original) {
        original.refundedAmount = money(Math.max(0, refundedSoFar(original) - amount));
        original.refunded = refundableLeft(original) <= 0;
      }
      shift.refunds = money(Math.max(0, (shift.refunds || 0) - amount));
      entry.refundLedgerReversed = true;
    }
    function refundRecoveryCandidates() {
      if (!storeIsReal()) return [];
      return journal.filter((entry) => entry && entry.kind === 'refund' && Number(entry.amount) < 0
        && !entry.voided && !entry.refundSynced && entry.refundSyncStatus !== 'rejected'
        && (entry.refundSyncNeedsApproval || refundApprovalExpiry(entry) <= Date.now() + 30000));
    }
    function renderRefundRecovery() {
      const host = $('#rf-recovery');
      if (!host) return;
      const rows = refundRecoveryCandidates();
      host.hidden = rows.length === 0;
      if (!rows.length) { host.innerHTML = ''; return; }
      host.innerHTML = `<div class="rf-recovery-head"><strong>Remboursements à synchroniser</strong>`
        + `<span class="rf-recovery-count mono">${rows.length}</span></div>`
        + `<p>Ils sont déjà déduits de cette caisse, mais pas encore des rapports. Un manager doit confirmer chaque montant.</p>`
        + rows.map((entry) => {
          const original = refundOriginalFor(entry);
          const label = original ? original.label : (entry.refundOf || 'Vente introuvable');
          return `<div class="rf-recovery-row"><span class="rf-recovery-main">`
            + `<b>${escTeam(label)}</b><span>${escTeam(entry.refundOf || '')} · <bdi dir="ltr">−${fmtMAD(Math.abs(Number(entry.amount) || 0))}</bdi></span></span>`
            + `<button type="button" class="ma-btn danger rf-recovery-btn" data-rf-recover="${escTeam(entry.id || entry.ref)}">Autoriser et synchroniser</button></div>`;
        }).join('');
      try { window.KiwiCaisseLang?.apply?.(host); } catch (_) {}
    }

    function recoverRefund(entry) {
      const original = refundOriginalFor(entry);
      if (!original) { toast((globalThis.window?.KiwiCaisseLang || { tr: s => s }).tr('Ticket original introuvable · aucune écriture envoyée')); return; }
      const amountCents = Math.abs(Math.round(Number(entry.amount) * 100));
      const originalSaleId = String(original.serverSaleId || window.KiwiLive?.moneyId?.(original) || '');
      const refundServerId = String(entry.serverSaleId || window.KiwiLive?.moneyId?.(entry) || '');
      if (!amountCents || !originalSaleId || !refundServerId) {
        toast((globalThis.window?.KiwiCaisseLang || { tr: s => s }).tr('Synchronisation impossible · aucune écriture envoyée')); return;
      }
      window.KiwiAuthAct?.({ kind: 'refund', key: 'act.refund', args: { amount: fmtMAD(amountCents / 100) } });
      requireManager('Synchroniser le remboursement · ' + fmtMAD(amountCents / 100), () => {
        const manager = window.KiwiCaissePairing?.lastManager?.() || {};
        if (!manager.approval) { toast((globalThis.window?.KiwiCaisseLang || { tr: s => s }).tr('Autorisation manager non reçue')); return; }
        entry.refundActor = {
          id: String(manager.id || '').slice(0, 96), name: String(manager.name || '').slice(0, 80),
          role: String(manager.role || '').slice(0, 80), approval: String(manager.approval).slice(0, 1400),
        };
        entry.refundSyncNeedsApproval = false;
        entry.refundSyncStatus = 'pending';
        entry.refundRecoveryRequestedAt = Date.now();
        const queued = window.KiwiLive?.postRefund?.(entry, original, manager, { replaceExisting: true }) || null;
        if (queued && queued.id) entry.serverSaleId = queued.id;
        try { persistShift(); } catch (_) {}
        try { saveProvisional(true); } catch (_) {}
        renderRefundRecovery();
        toast(queued && queued.ok !== false
          ? (globalThis.window?.KiwiCaisseLang || { tr: s => s }).tr('Remboursement autorisé · synchronisation en cours')
          : (globalThis.window?.KiwiCaisseLang || { tr: s => s }).tr('Remboursement conservé · synchronisation impossible'));
      }, { kind: 'refund', refundId: refundServerId, originalSaleId, amountCents });
    }

    function refundedSoFar(entry) {
      if (!entry) return 0;
      if (entry.refundedAmount != null) return money(Math.max(0, entry.refundedAmount));
      return entry.refunded ? money(entry.amount) : 0;   // legacy full-refund flag
    }
    function refundableLeft(entry) { return money(Math.max(0, money(entry.amount) - refundedSoFar(entry))); }

    function refundOriginalFor(entry) {
      if (!entry || entry.kind !== 'refund') return null;
      const id = String(entry.refundOfId || '').trim();
      if (id) return journal.find((sale) => sale && sale.kind !== 'refund' && sale.id === id) || null;
      /* Legacy refunds kept only the printed ref. It is not a payment ID:
         split parts share it, so never attach an ambiguous old refund to the
         first matching receipt. */
      const ref = String(entry.refundOf || '').trim();
      if (!ref) return null;
      const matches = journal.filter((sale) => {
        if (!sale || sale.kind === 'refund') return false;
        let cloudId = '';
        try { cloudId = String(window.KiwiLive?.saleIdFor?.(sale, currentMerchantSlug()) || ''); } catch (_) {}
        return [sale.ref, sale.id, sale.serverSaleId, cloudId]
          .some((value) => String(value || '').trim() === ref);
      });
      return matches.length === 1 ? matches[0] : null;
    }

    function refundableJournal() {
      /* Newest first · only real sales (positive, not already refunded), and only
         this till's. A customer who bought at the other till brings a receipt:
         its exact number, typed or scanned, finds that one sale. */
      const asked = String(refundState.search || '').trim().toLowerCase();
      return journal.slice().reverse()
        .filter(e => !e.voided && e.kind !== 'refund' && e.amount > 0
          && (e.otherTill !== true || (asked.length > 1 && String(e.ref || '').trim().toLowerCase() === asked)));
    }
    function renderRefundList() {
      const q    = refundState.search.trim().toLowerCase();
      const list = refundableJournal().filter(e =>
        !q ||
        e.label.toLowerCase().includes(q) ||
        e.ref.toLowerCase().includes(q) ||
        String(e.amount).includes(q)
      );
      const body = $('#rf-list');
      if (!body) return;
      if (list.length === 0) {
        body.innerHTML = '<div class="rf-empty">Walo, aucune transaction ne correspond.</div>';
        return;
      }
      body.innerHTML = list.map(e => {
        const hh = String((globalThis.window?.KiwiDayReport?.wall?.(e.time) || e.time).getHours()).padStart(2, '0');
        const mm = String(e.time.getMinutes()).padStart(2, '0');
        const icon   = e.method === 'cash' ? 'banknote' : 'credit-card';
        const mLabel = e.method === 'cash' ? 'Espèces'  : 'Carte';
        const done   = refundableLeft(e) <= 0;
        return `<button class="rf-entry" data-rf-id="${escTeam(e.id || '')}"${done || !e.id ? ' disabled' : ''}>`
             + `<span class="rf-entry-ic rf-entry-ic--${e.method}"><i data-lucide="${icon}"></i></span>`
             + `<span class="rf-entry-main">`
             +   `<span class="rf-entry-label">${escTeam(e.label)}`
             +     (done ? `<span class="rf-done-tag">remboursé</span>` : '')
             +   `</span>`
             +   `<span class="rf-entry-meta">${hh}:${mm} · ${mLabel} · ${escTeam(e.ref)}</span>`
             + `</span>`
             + `<span class="rf-entry-amount">${fmtMAD(e.amount)}</span>`
             + `</button>`;
      }).join('');
      if (window.lucide) lucide.createIcons();
    }
    function renderRefundPreview() {
      const o  = refundState.orig;
      const pv = $('#rf-preview');
      if (!o) return;
      const amt  = refundState.amount;
      const left = money(refundableLeft(o) - amt);
      pv.innerHTML =
        `<span class="rf-pv-from mono">Vente ${fmtMAD(o.amount)}</span>`
        + `<span class="rf-pv-arrow">→</span>`
        + `<span class="rf-pv-to mono">${left > 0 ? 'Reste ' + fmtMAD(left) : 'Remboursé en entier'}</span>`
        + `<span class="rf-pv-cut mono">−${fmtMAD(amt)}</span>`;
      $('#rf-confirm-label').textContent = 'Rembourser ' + fmtMAD(amt);
    }
    /* « Autre » demande ce qui s'est passé (1er déc. 2026) : un champ s'ouvre
       sous les motifs, et le texte part dans le motif enregistré
       (« Autre · … », 80 caractères au plus côté serveur). Construit ici : la
       page de la caisse est à sa taille maximale. */
    function refundOtherField() {
      let f = $('#rf-reason-other');
      const chips = $('#rf-reasons');
      if (f || !chips) return f || null;
      f = document.createElement('input');
      f.id = 'rf-reason-other';
      f.className = 'cm-custom-input';
      f.type = 'text'; f.maxLength = 70; f.autocomplete = 'off'; f.hidden = true;
      f.setAttribute('enterkeyhint', 'done');
      refundOtherLabel(f);
      f.style.cssText = 'width:100%;margin-top:10px;box-sizing:border-box';
      chips.insertAdjacentElement('afterend', f);
      chips.addEventListener('click', (e) => {
        const b = e.target.closest && e.target.closest('[data-rf-reason]');
        if (!b) return;
        f.hidden = b.dataset.rfReason !== 'Autre';
        if (!f.hidden) setTimeout(() => f.focus(), 0);
      });
      return f;
    }
    /* Dans la langue de la caisse, reposé à chaque ouverture : la langue a pu changer. */
    function refundOtherLabel(f) {
      const tr = (s) => (globalThis.window?.KiwiCaisseLang || { tr: (x) => x }).tr(s);
      f.placeholder = tr('Précisez le motif');
      f.setAttribute('aria-label', tr('Précisez le motif'));
    }
    /* Le motif à enregistrer, ou '' quand « Autre » n'est pas précisé. */
    function refundReasonText() {
      const r = String(refundState.reason || '');
      if (r !== 'Autre' && r.indexOf('Autre · ') !== 0) return r;
      const f = $('#rf-reason-other');
      const txt = f ? f.value.replace(/\s+/g, ' ').trim().slice(0, 70) : '';
      return txt ? 'Autre · ' + txt : '';
    }
    /* ── REMBOURSER DES ARTICLES, PAS TOUT LE TICKET (Jon's Burgers, 18 déc. 2026) ──
     * Le ticket liste ses articles : la caisse touche ceux qui reviennent, le
     * montant se calcule tout seul. Une remise sur l'addition s'applique à chaque
     * article au prorata : on rend ce que le client a payé, jamais le prix plein.
     * Rien de touché : le ticket entier, comme avant. Un montant tapé à la main
     * reste possible et efface le choix des articles.
     * Les articles déjà rendus se lisent dans les remboursements du journal
     * (`refundItems`), donc un remboursement refusé les libère tout seul. */
    function refundTicketItems(orig) {
      const lines = Array.isArray(orig && orig.lines) ? orig.lines : [];
      const cents = (l) => Math.round((+l.total || 0) * 100);
      const gross = lines.reduce((s, l) => s + Math.max(0, cents(l)), 0);
      if (!(gross > 0)) return [];
      const ratio = Math.min(1, Math.round((+orig.amount || 0) * 100) / gross);
      const back = {};
      journal.forEach((e) => {
        if (!e || e.kind !== 'refund' || e.voided || String(e.refundOfId || '') !== String(orig.id) || !Array.isArray(e.refundItems)) return;
        if (e.refundSyncStatus === 'rejected' && !refundHasCashException(e)) return;
        e.refundItems.forEach((r) => { back[r.line] = (back[r.line] || 0) + (+r.qty || 0); });
      });
      return lines.map((l, i) => {
        const qty = +l.qty || 1, left = Math.max(0, Math.round((qty - (back[i] || 0)) * 1000) / 1000);
        return { i, line: l, name: l.name || l.baseName || '', qty, left, step: Number.isInteger(left) ? 1 : left, unitCents: cents(l) * ratio / qty };
      }).filter((x) => x.unitCents > 0);
    }
    function refundPicks() { return refundState.items || {}; }
    /* Le montant des articles choisis. Tout ce qui reste du ticket est choisi :
       on rend exactement le reste, sans centime perdu par les arrondis. */
    function refundPickedAmount(orig) {
      const items = refundTicketItems(orig), picks = refundPicks(), left = refundableLeft(orig);
      const raw = money(items.reduce((s, x) => s + x.unitCents * (picks[x.i] || 0), 0) / 100);
      const all = items.length > 0 && items.every((x) => (picks[x.i] || 0) >= x.left);
      return all && Math.abs(raw - left) <= items.length / 100 ? left : Math.min(raw, left);
    }
    /* Le panier de ce remboursement : { items, lines }. Les lignes portent ce qui
       est rendu, au centime : le reçu tombe juste sur le montant. */
    function refundBasket(orig, amount) {
      const picks = refundPicks();
      const chosen = refundTicketItems(orig).filter((x) => picks[x.i] > 0);
      if (!chosen.length) return { items: null, lines: (amount === orig.amount && Array.isArray(orig.lines)) ? orig.lines : null };
      let rest = Math.round(amount * 100);
      const lines = chosen.map((x, k) => {
        const q = picks[x.i], cents = k === chosen.length - 1 ? rest : Math.min(rest, Math.round(x.unitCents * q));
        rest -= cents;
        const total = cents / 100, part = q / x.qty, full = +x.line.total || 0;
        const out = Object.assign({}, x.line, { qty: q, total, unit: money(total / q), price: money(total / q), soldTotal: money(full * part) });   // soldTotal : au prix du ticket, ce que le rapport retire
        if (Array.isArray(x.line.formulaChoices)) out.formulaChoices = x.line.formulaChoices.map((c) => Object.assign({}, c, {
          qty: Math.round((+c.qty || 1) * part * 1000) / 1000, total: full > 0 ? money((+c.total || 0) * total / full) : 0 }));
        return out;
      });
      /* line et qty : cette caisse, sur ce ticket. i, n, q : ce que le serveur garde
         pour les rapports (une part d'addition ne porte qu'une fraction du plat). */
      return { lines, items: chosen.map((x) => ({ line: x.i, qty: picks[x.i], i: String(x.line.itemId || '').slice(0, 80),
        n: String(x.name).slice(0, 60), q: Math.round(picks[x.i] / (+x.line.shareDen || 1) * 1000) / 1000 })) };
    }
    function renderRefundItems() {
      const orig = refundState.orig, anchor = $('#rf-picked');
      if (!orig || !anchor) return;
      const tr = (s) => (globalThis.window?.KiwiCaisseLang || { tr: (x) => x }).tr(s);
      let host = $('#rf-items');
      if (!host) {
        host = document.createElement('div');
        host.id = 'rf-items';
        host.style.cssText = 'margin:0 0 14px';
        anchor.insertAdjacentElement('afterend', host);
        host.addEventListener('click', (e) => {
          const b = e.target.closest && e.target.closest('[data-rf-item]');
          if (!b || b.disabled || !refundState.orig) return;
          const item = refundTicketItems(refundState.orig).find((x) => x.i === Number(b.dataset.rfItem));
          if (!item) return;
          const picks = refundState.items = Object.assign({}, refundPicks());
          picks[item.i] = Math.max(0, Math.min(item.left, (picks[item.i] || 0) + (b.dataset.rfStep === '-' ? -item.step : item.step)));
          if (!picks[item.i]) delete picks[item.i];
          refundState.amount = Object.keys(picks).length ? refundPickedAmount(refundState.orig) : refundableLeft(refundState.orig);
          $('#rf-amount').value = String(refundState.amount);
          renderRefundItems();
          renderRefundPreview();
        });
        /* Un montant tapé à la main n'est plus la somme d'articles choisis. */
        $('#rf-amount').addEventListener('input', () => { if (Object.keys(refundPicks()).length) { refundState.items = {}; renderRefundItems(); } });
      }
      const items = refundTicketItems(orig), picks = refundPicks();
      host.hidden = !items.length;
      const btn = 'width:44px;height:44px;border-radius:12px;background:var(--paper-mute);color:var(--ink);font-size:20px;line-height:1;flex:0 0 44px';
      host.innerHTML = !items.length ? '' : `<div class="rm-section-label">${escTeam(tr('Articles à rembourser'))}</div>`
        + `<div style="font-size:12px;color:var(--ink-4);margin:2px 0 6px">${escTeam(tr('Sans choix, tout le ticket est remboursé.'))}</div>`
        + `<div style="max-height:236px;overflow-y:auto">` + items.map((x) => {
          const n = picks[x.i] || 0, gone = !(x.left > 0), id = `data-rf-item="${x.i}"`, name = escTeam(x.name);
          const off = (cond) => (cond ? ' disabled style="' + btn + ';opacity:.35"' : ' style="' + btn + '"');
          return `<div class="rf-item" data-rf-row="${x.i}" style="display:flex;align-items:center;gap:8px;padding:4px 0;${gone ? 'opacity:.5' : ''}">`
            + `<button type="button" ${id} data-rf-step="+" ${gone || n >= x.left ? 'disabled' : ''} style="flex:1;min-width:0;min-height:44px;text-align:start;color:var(--ink)">`
            +   `<span style="display:block;font-size:14px;font-weight:600;overflow:hidden;text-overflow:ellipsis" dir="auto">${name}</span>`
            +   `<span style="font-size:12px;color:var(--ink-4)">${gone ? escTeam(tr('Déjà remboursé')) : '<bdi dir="ltr">' + fmtMADcents(money(x.unitCents / 100)) + '</bdi>'}</span></button>`
            + (gone ? '' : `<button type="button" ${id} data-rf-step="-" aria-label="${escTeam(tr('Retirer'))} · ${name}"${off(!n)}>−</button>`
              + `<span class="mono" data-rf-count style="min-width:44px;line-height:44px;text-align:center;font-weight:700;color:${n ? 'var(--danger-mute)' : 'var(--ink-4)'}"><bdi dir="ltr">${n} / ${x.left}</bdi></span>`
              + `<button type="button" ${id} data-rf-step="+" aria-label="${escTeam(tr('Ajouter'))} · ${name}"${off(n >= x.left)}>+</button>`)
            + `</div>`;
        }).join('') + `</div>`;
    }
    function showRefundStep(step) {
      $('#rf-step-pick').hidden    = step !== 'pick';
      $('#rf-step-confirm').hidden = step !== 'confirm';
    }
    function openRefundConfirm(orig) {
      refundState.orig   = orig;
      refundState.amount = refundableLeft(orig);  // default · remaining refundable amount
      refundState.items  = {};
      refundState.reason = 'Erreur de saisie';
      const hh = String((globalThis.window?.KiwiDayReport?.wall?.(orig.time) || orig.time).getHours()).padStart(2, '0');
      const mm = String(orig.time.getMinutes()).padStart(2, '0');
      const icon   = orig.method === 'cash' ? 'banknote' : 'credit-card';
      const mLabel = orig.method === 'cash' ? 'Espèces'  : 'Carte';
      /* Libellé, référence et moyen viennent de la vente enregistrée : échappés (CodeRabbit, 9 déc. 2026). */
      $('#rf-picked').innerHTML =
        `<span class="rf-picked-ic rf-picked-ic--${escTeam(orig.method)}"><i data-lucide="${icon}"></i></span>`
        + `<span class="rf-picked-main">`
        +   `<span class="rf-picked-label">${escTeam(orig.label)}</span>`
        +   `<span class="rf-picked-meta">${hh}:${mm} · ${mLabel} · ${escTeam(orig.ref)}</span>`
        + `</span>`
        + `<span class="rf-picked-amount">${fmtMAD(orig.amount)}</span>`;
      $('#rf-amount').value = String(refundState.amount);
      $('#rf-amount').max   = String(refundableLeft(orig));
      $$('#rf-reasons .rf-reason').forEach(b =>
        b.classList.toggle('is-active', b.dataset.rfReason === 'Erreur de saisie'));
      const other = refundOtherField();
      if (other) { other.value = ''; other.hidden = true; refundOtherLabel(other); }
      renderRefundItems();
      renderRefundPreview();
      showRefundStep('confirm');
      if (window.lucide) lucide.createIcons();
    }
    function openRefund() {
      if (isFeatureOff('remboursement') || isFeatureOff('refund')) {
        toast((globalThis.window?.KiwiCaisseLang || { tr: s => s }).tr('Remboursements désactivés pour cet établissement'));
        return;
      }
      refundState.search = '';
      refundState.orig   = null;
      $('#rf-search-input').value = '';
      renderRefundRecovery();
      renderRefundList();
      showRefundStep('pick');
      refundModal.classList.add('is-open');
      if (window.lucide) lucide.createIcons();
      // A hardware keyboard gets the search focused; a touch screen does not
      // get its keyboard thrown over the list it came to scan.
      if (!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches)) setTimeout(() => { const s = $('#rf-search-input'); if (s) s.focus(); }, 60);
    }
    function closeRefund() { refundModal.classList.remove('is-open'); }

    function clampRefundAmount() {
      const o = refundState.orig;
      if (!o) return;
      let amt = money(parseFloat($('#rf-amount').value) || 0);
      const left = refundableLeft(o);
      amt = left <= 0 ? 0 : Math.max(0.01, Math.min(amt, left));
      refundState.amount = money(amt);
    }
    function confirmRefund() {
      const orig = refundState.orig;
      if (!orig) { showRefundStep('pick'); return; }
      if (refundableLeft(orig) <= 0) { toast((globalThis.window?.KiwiCaisseLang || { tr: s => s }).tr('Transaction déjà remboursée')); return; }
      const reason = refundReasonText();
      if (!reason) {
        toast((globalThis.window?.KiwiCaisseLang || { tr: s => s }).tr('Précisez le motif du remboursement'), 3600, 'warn');   // un refus, pas une réussite : pas de coche verte
        const f = $('#rf-reason-other');
        if (f) { f.hidden = false; f.focus(); }
        return;
      }
      refundState.reason = reason;
      clampRefundAmount();
      const amount = refundState.amount;
      if (amount <= 0) { toast((globalThis.window?.KiwiCaisseLang || { tr: s => s }).tr('Saisissez un montant')); return; }
      const basket = refundBasket(orig, amount);
      const refundLocalId = 'refund-' + Date.now() + '-' + journal.length;
      const originalSaleId = String(orig.serverSaleId || window.KiwiLive?.moneyId?.(orig) || '');
      const refundServerId = String(window.KiwiLive?.moneyId?.({ id: refundLocalId }) || '');
      window.KiwiAuthAct?.({ kind: 'refund', key: 'act.refund', args: { amount: fmtMAD(amount) } });
      requireManager('Remboursement', () => {
        if (refundableLeft(orig) <= 0) { toast((globalThis.window?.KiwiCaisseLang || { tr: s => s }).tr('Transaction déjà remboursée')); return; }
        /* Un autre remboursement du même ticket a pu être accepté pendant la
           validation : le montant validé dépasserait alors ce qui reste. */
        if (Math.round(amount * 100) > Math.round(refundableLeft(orig) * 100)) {
          toast((globalThis.window?.KiwiCaisseLang || { tr: s => s }).tr('Le ticket a changé pendant la validation · relancez le remboursement')); return;
        }
        const manager = window.KiwiCaissePairing?.lastManager?.() || {};
        // NEGATIVE journal entry · NOT via recordSale (it rejects amount<=0).
        const entry = {
          id: refundLocalId,
          time: new Date(),
          label: 'Remboursement · ' + orig.label,
          amount: -amount,
          method: orig.method,
          ref: genRef(),
          kind: 'refund',
          refundOf: orig.ref,
          refundOfId: orig.id,
          reason: refundState.reason,
          refundSyncStatus: 'pending',
          refundLedgerReversed: false,
          cashier: (currentCashier && currentCashier.name) || '',
          refundActor: {
            id: String(manager.id || '').slice(0, 96),
            name: String(manager.name || '').slice(0, 80),
            role: String(manager.role || '').slice(0, 80),
            approval: String(manager.approval || '').slice(0, 1400),
          },
          /* Le panier remboursé : les articles choisis, tout le ticket pour un
             remboursement total, rien pour un montant libre (le montant seul est
             vrai). */
          lines: basket.lines,
        };
        if (basket.items) entry.refundItems = basket.items;
        /* Un remboursement est un reçu comme un autre : le client repart avec.
           Il porte son propre numéro, la référence du ticket d'origine, et il
           se fige au même titre. */
        attachReceipt(entry);
        window.KiwiTillTenant?.stamp(entry);
        journal.push(entry);
        orig.refundedAmount = money(refundedSoFar(orig) + amount);
        orig.refunded = refundableLeft(orig) <= 0;
        shift.refunds = money(shift.refunds + amount); // positive · Clôture renders it as a row
        lastSaleId = entry.id;
        try { persistShift(); } catch (_) {}
        renderShiftStats();
        /* Un remboursement change le TOTAL. Il passe par son endpoint append-only
           (l'endpoint vente continue de refuser les montants ≤ 0), puis le même
           flux alimente Caisse, Dashboard et God Mode avec le contre-mouvement. */
        let refundQueued = null;
        try {
          refundQueued = window.KiwiLive?.postRefund?.(entry, orig, manager) || null;
          if (refundQueued && refundQueued.id) entry.serverSaleId = refundQueued.id;
        } catch (_) {}
        try { persistShift(); } catch (_) {}
        try { saveProvisional(true); } catch (_) {}
        if ($('#journal-drawer').classList.contains('is-open')) renderJournal();
        refreshOpenReconciliationModals();
        closeRefund();
        /* Comme une vente : l'argent sort du tiroir, le client repart avec son reçu. */
        if (entry.method === 'cash') openCashDrawer();
        printSaleTicket(entry);
        if (window.KiwiEnv?.isReal?.() && (!refundQueued || refundQueued.ok === false)) {
          toast((globalThis.window?.KiwiCaisseLang || { tr: s => s }).tr('Remboursement enregistré ici · synchronisation à reprendre'));
        } else toast('Remboursement · −' + fmtMAD(amount));
      }, { kind: 'refund', refundId: refundServerId, originalSaleId, amountCents: Math.round(amount * 100) });
    }

    
