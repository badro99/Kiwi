
    /* À QUELLE note. Le client est attaché à une addition précise, pas au
       comptoir : passer de la mesa 3 à la mesa 7 avec une fiche encore
       accrochée créditerait le passage à la mauvaise personne. On étiquette
       donc l'attache avec son contexte, et on la lâche dès qu'il change. */
    function saleContextKey() {
      try { return (mode === 'vrap') ? ('vrap:' + (vrapEditingNum == null ? 'new' : vrapEditingNum)) : ('table:' + (selectedId || '')); }
      catch (_) { return ''; }
    }

    function clientsOn() {
      try { return !!(storeIsReal() && window.KiwiClients && window.KiwiClients.bookId()); }
      catch (_) { return false; }
    }
    function clientInitials(name) {
      const p = String(name || '').trim().split(/\s+/).filter(Boolean);
      return ((p[0] || '?')[0] + (p[1] ? p[1][0] : '')).toUpperCase();
    }
    /* « 7/10 » ou « 240 pts » · ce que l'employé doit pouvoir annoncer au client sans ouvrir un autre écran. */
    function clientProgressLabel(rec) {
      try {
        const KC = window.KiwiClients;
        /* Sans programme choisi, « 0/10 » annonçait une carte à tampons que le commerce n'a jamais proposée. */
        if (KC.loyaltyOn && !KC.loyaltyOn()) return '';
        const cfg = (KC.config && KC.config()) || {};
        if (cfg.model === 'amount') return (rec.points || 0) + ' pts';
        const target = (cfg.model === 'product' ? (cfg.product && cfg.product.target) : (cfg.visit && cfg.visit.target)) || 10;
        return (rec.stamps || 0) + '/' + target;
      } catch (_) { return ''; }
    }

    function renderSaleClient() {
      const btn = $('#rp-client');
      if (!btn) return;
      if (saleClient && saleClient.ctx && saleClient.ctx !== saleContextKey()) saleClient = null;
      /* The note keeps its client: a takeaway sent to the kitchen (partner, 27 Oct 2026: the visit was never
         credited once the order had gone), one being typed, a table looked at again (25 Dec 2026). */
      const own = saleClient ? null : window.KiwiCaisseSaleClient.kept();
      if (own) saleClient = { id: own.id, name: own.name || 'Client', phone: '', ctx: saleContextKey() };
      btn.hidden = !clientsOn();
      const lab = $('#rp-client-label');
      const x = $('#rp-client-clear');
      if (saleClient) {
        let rec = null;
        try { rec = window.KiwiClients.get(saleClient.id); } catch (_) {}
        const prog = rec ? clientProgressLabel(rec) : '';
        btn.classList.add('is-on');
        if (lab) lab.textContent = saleClient.name + (prog ? ' · ' + prog : '');
        if (x) x.hidden = false;
      } else {
        btn.classList.remove('is-on');
        if (lab) lab.textContent = (globalThis.window?.KiwiCaisseLang || { tr: s => s }).tr('Client & fidélité');
        if (x) x.hidden = true;
      }
      /* La note d'équipe de la fiche (allergies, préférences, table habituelle) sous le client de la note, sans ouvrir la fiche (item 732) ; texte brut, deux lignes. */
      let teamNote = ''; try { teamNote = saleClient && !btn.hidden ? String((window.KiwiClients.get(saleClient.id) || {}).notes || '').trim() : ''; } catch (_) {} let noteEl = document.getElementById('rp-client-note'); if (!teamNote) { if (noteEl) noteEl.remove(); } else { if (!noteEl) { noteEl = document.createElement('div'); noteEl.id = 'rp-client-note'; noteEl.setAttribute('role', 'note'); noteEl.style.cssText = 'margin:0;padding:6px 10px;border-inline-start:3px solid var(--atlas,#0B6E4F);border-radius:8px;background:rgba(11,110,79,.07);color:var(--ink,#0A0F0D);font-size:12.5px;line-height:1.35;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere'; btn.insertAdjacentElement('afterend', noteEl); } noteEl.textContent = (globalThis.window?.KiwiCaisseLang || { tr: s => s }).tr('Note équipe') + ' · ' + teamNote.slice(0, 280); noteEl.title = teamNote; }
      try { if (window.KiwiSaleReward) { window.KiwiSaleReward.sync(); window.KiwiSaleReward.paint(); } } catch (_) {}
    }

    function creditSaleToClient(entry) {
      const own = window.KiwiCaisseSaleClient, who = saleClient && saleClient.ctx === saleContextKey() ? saleClient : own.kept();   /* le client de CETTE note : une commande envoyée sans payer laissait sa cliente à la personne suivante (25 déc. 2026) */
      if (!who || !clientsOn()) return;
      const id = who.name, cid = entry.clientId = who.id;
      own.pin(null);
      saleClient = null;                       // une note = un passage
      try {
        const had = Number((window.KiwiClients.get?.(cid) || {}).points) || 0;
        /* #0168 · the client page shows what was eaten, on which ticket and how it was paid, like the boutique. */
        const res = window.KiwiClients.recordPurchase(cid, {
          amount: entry.amount, method: entry.method, saleRef: entry.ref,
          saleId: entry.id, eventRef: entry.id, createdAt: +entry.time,
          items: (entry.lines || []).map(l => (l.itemId ? { name: l.name, qty: l.qty, total: l.total, id: l.itemId } : { name: l.name, qty: l.qty, total: l.total })),
        });
        const won = res && res.client && !res.replayed ? (Number(res.client.points) || 0) - had : 0;
        /* A reward given on this note burns the card now that the sale and its visit exist (assets/caisse-loyalty-reward.js). */
        try { if (window.KiwiSaleReward && window.KiwiSaleReward.settle(cid) === false) res.rewardReady = false; } catch (_) {}   // celle de cette note vient d'être donnée, aucune autre n'attend
        attachReceipt(entry, won);
        renderSaleClient();
        if (!res || res.replayed) return;
        toast(res.rewardReady
          ? `${id} · récompense atteinte`
          : `${id} · passage enregistré`);
      } catch (_) { renderSaleClient(); }
    }

    function clRows(q) {
      let list = [];
      try { list = window.KiwiClients.list() || []; } catch (_) {}
      const needle = String(q || '').trim().toLowerCase();
      if (needle) {
        const digits = needle.replace(/\D/g, '');
        list = list.filter(c =>
          String(c.name || '').toLowerCase().indexOf(needle) !== -1 ||
          (digits && String(c.phone || '').replace(/\D/g, '').indexOf(digits) !== -1));
      }
      // Les plus récents d'abord : au comptoir, c'est presque toujours un habitué.
      list = list.slice().sort((a, b) => String(b.lastSeen || '').localeCompare(String(a.lastSeen || ''))).slice(0, 40);
      if (!list.length) {
        return `<div class="cl-empty">${needle
          ? 'Personne à ce nom.<br />Créez la fiche avec « Nouveau client ».'
          : 'Le carnet est vide.<br />Le premier client s\'inscrit ici, au comptoir.'}</div>`;
      }
      return list.map(c => `
        <button type="button" class="cl-row" data-cl-pick="${escTeam(c.id)}">
          <span class="ini">${escTeam(clientInitials(c.name))}</span>
          <span class="who"><b>${escTeam(c.name || 'Sans nom')}</b><span>${escTeam(c.phone || '')}</span></span>
          <span class="pts">${escTeam(clientProgressLabel(c))}</span>
        </button>`).join('');
    }
    function clPaint() {
      const l = $('#cl-list');
      if (l) l.innerHTML = clRows($('#cl-search') ? $('#cl-search').value : '');
      const nw = $('#cl-new'); if (nw) nw.hidden = !clNewMode;
      const ls = $('#cl-list'); if (ls) ls.hidden = clNewMode;
      const sr = $('#cl-search'); if (sr) sr.hidden = clNewMode;
      /* « Salma » cherchée, personne trouvé, « Nouveau client » : le nom ou le numéro tapé passe dans la fiche (la boutique le fait déjà). */
      const typed = sr ? sr.value.trim() : ''; ['#cl-new-name', '#cl-new-phone'].forEach((s, i) => { const b = $(s); if (!b) return; if (!clNewMode) b.value = ''; else if (typed && !b.value && +/^[+\d][\d\s().-]*$/.test(typed) === i) b.value = typed; });
      const cl = $('#cl-confirm-label'); if (cl) cl.textContent = clNewMode ? (globalThis.window?.KiwiCaisseLang || { tr: s => s }).tr('Enregistrer') : (globalThis.window?.KiwiCaisseLang || { tr: s => s }).tr('Nouveau client');
    }
    function openClientModal() {
      if (!clientsOn()) return;
      clNewMode = false;
      const s = $('#cl-search'); if (s) s.value = '';
      ['#cl-new-name', '#cl-new-phone'].forEach(sel => { const el = $(sel); if (el) el.value = ''; });
      const cs = $('#cl-new-consent'); if (cs) cs.checked = false;
      clPaint();
      clientModal.classList.add('is-open');
      // Pas de focus auto : sur tablette le clavier couvrait la liste. La recherche reste au toucher.
    }
    function closeClientModal() { clientModal.classList.remove('is-open'); }
    function attachClient(rec) {
      if (!rec) return;
      saleClient = { id: rec.id, name: rec.name || 'Client', phone: rec.phone || '', ctx: saleContextKey() };
      window.KiwiCaisseSaleClient.pin(saleClient);
      renderSaleClient();
      closeClientModal();
      toast(`${saleClient.name} attaché à la note`);
    }
    /* The Clients page (assets/clients-book.js) puts a client on the note in
       progress from their card, as Shopify and Loyverse do: the same attach as
       the picker above, the same one-note-one-visit rule, and the 2027 bill
       repaints so its header shows who the note is for (owner, 26 Oct 2026). */
    window.KiwiCaisseSaleClient = {
      /* A note to put the client on: À emporter always has one, the floor
         only once a table is open. */
      available() { try { return clientsOn() && (mode === 'vrap' || !!selectedId); } catch (_) { return false; } },
      current() { return saleClient && saleClient.ctx === saleContextKey() ? saleClient.id : (this.kept() || {}).id || null; },
      /* The client the note itself keeps: its table, its board order, or the takeaway being typed (caisse-takeaway-more.js). */
      kept() {
        try {
          const key = saleContextKey(), note = key === 'vrap:new' ? takeawayDraft : key.startsWith('table:') ? tables[key.slice(6)] : this.orderFor(key);
          if (key === 'vrap:new' && !cart.length) takeawayDraft.client = null;   // une note vide n'a plus de client
          return note && !note.paid && note.client && note.client.id ? note.client : null;
        } catch (_) { return null; }
      },
      /* The board order behind a note (the one in progress by default). */
      orderFor(ctx) {
        try {
          const m = /^vrap:(\d+)$/.exec(ctx || saleContextKey());
          return m ? kdsOrders.find(x => x && x.num === Number(m[1])) || null : null;
        } catch (_) { return null; }
      },
      /* The client is kept on the note itself. */
      pin(rec) {
        const key = saleContextKey(), c = rec ? { id: rec.id, name: rec.name || 'Client' } : null, o = this.orderFor(key);
        try {
          if (o) { if (c) o.client = c; else delete o.client; }
          else if (key === 'vrap:new') takeawayDraft.client = c;
          else if (tables[key.slice(6)]) tableSettlement().project(tables[key.slice(6)], c ? { client: c } : {}, c ? [] : ['client']);
          if (c) persistShift();
        } catch (_) {}
      },
      /* A new takeaway becomes board order N (sent to the kitchen, or sent
         on the way to payment): its client and reward follow it. */
      carry(order) {
        const who = saleContextKey() === 'vrap:new' && (saleClient && saleClient.ctx === 'vrap:new' ? saleClient : this.kept()), to = 'vrap:' + (order && order.num);
        if (!who || !order || order.num == null) return;
        order.client = { id: who.id, name: who.name };
        saleClient = Object.assign({ phone: '' }, who, { ctx: to });
        try { takeawayDraft.client = null; } catch (_) {}
        try { if (window.KiwiSaleReward && window.KiwiSaleReward.rekey) window.KiwiSaleReward.rekey('vrap:new', to); } catch (_) {}
      },
      note() { try { return ($('#rp-table').textContent || '').trim(); } catch (_) { return ''; } },
      attach(rec) {
        if (!rec || !this.available()) return false;
        attachClient(rec);
        try { if (typeof tillKitPaint === 'function') tillKitPaint(); } catch (_) {}
        return true;
      },
      detach() {
        saleClient = null;
        this.pin(null);
        renderSaleClient();
        try { if (typeof tillKitPaint === 'function') tillKitPaint(); } catch (_) {}
      },
    };
    /* Ce script s'exécute pendant l'analyse de la page ; clients-store.js est
       `defer` et n'existe pas encore. Le test d'ici ne s'abonnait donc jamais,
       et le bouton « Client & fidélité », masqué au démarrage, ne revenait
       qu'au prochain changement de mode : une caisse ouverte sur À emporter
       ne proposait jamais d'attacher un client. On s'accroche une fois les
       scripts différés chargés. */
    function hookClientBook() {
      /* The shipped « × » on the client button: the order forgets its client
         too, or reopening it would bring the client back. Capture runs before
         the till's own handler (caisse-app.js) empties the note. */
      const btn = document.getElementById('rp-client');
      if (btn && !btn.__kiwiPinClear) {
        btn.__kiwiPinClear = true;
        btn.addEventListener('click', (e) => {
          if (e.target.closest && e.target.closest('#rp-client-clear')) window.KiwiCaisseSaleClient.pin(null);
        }, true);
      }
      /* The loyalty reward (assets/caisse-loyalty-reward.js) is a lazy module
         of the till's registry: it loads with the client book, once. */
      const lazy = document.querySelector('[data-caisse-lazy="loyalty-reward"]');
      if (lazy && !lazy.__kiwiLoaded) {
        lazy.__kiwiLoaded = true;
        const rewardScript = document.createElement('script');
        rewardScript.src = lazy.getAttribute('href');
        document.head.appendChild(rewardScript);
      }
      try {
        if (!window.KiwiClients || !window.KiwiClients.subscribe) return false;
        window.KiwiClients.subscribe(renderSaleClient);
        renderSaleClient();
        return true;
      } catch (_) { return false; }
    } /* Casablanca landline (demo) */
